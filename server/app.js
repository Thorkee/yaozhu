import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createSessions, createThrottle, hashPassword, MIN_PASSWORD, passwordMatches, sameText } from './auth.js';
import { checkPreset, checkPrizes, checkSettings, decide, presetIssues, remaining, replaceNames, RuleError } from './draw.js';
import { changeLook, lookId, pictureType } from './look.js';
import { fillPage } from './page.js';
import { openStore } from './store.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const PAGES = { '/': 'index.html', '/watch': 'index.html', '/admin': 'admin.html' };
const TYPES = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp',
};
const HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex', // an event's page, perhaps with names and photos, does not belong in search results
  'Referrer-Policy': 'same-origin',
};
const PICTURE_LIMIT = 1_500_000;

/** Something the visitor should know about. code is a key of `problems` in public/words.js. */
class HttpError extends Error {
  constructor(status, code, values = {}) {
    super(code);
    this.status = status;
    this.values = values;
  }
}

/**
 * presetsAllowed: false takes the choosing of results in advance out of the app altogether.
 * nearby: this computer's address for phones on the same network, for a host who has opened it as localhost.
 */
export function createApp({ dataFile, setupCode, presetsAllowed = true, nearby, log = console.error }) {
  const store = openStore(dataFile);
  if (!presetsAllowed && store.state.look.presets) store.update({ look: { ...store.state.look, presets: false } });
  const sessions = createSessions({ read: () => store.state.sessions, write: (value) => store.update({ sessions: value }) });
  const throttle = createThrottle();
  const listeners = new Set();
  const files = new Map(); // static files that were read before, with their compressed copy

  // ---- Who is asking ----
  const cookie = (req) => /(?:^|;\s*)yaozhu=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  const isAdmin = (req) => sessions.valid(cookie(req));
  const isLocal = (req) => {
    const address = req.socket.remoteAddress ?? '';
    const loopback = address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.');
    const proxied = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip'].some((h) => h in req.headers);
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    return loopback && !proxied && ['localhost', '127.0.0.1', '[::1]'].includes(host);
  };
  // The first password is set on this very computer, or with the one-time code chosen at deployment.
  const canSetup = (req, code) => isLocal(req) || Boolean(setupCode && typeof code === 'string' && sameText(code, setupCode));
  // Behind a proxy: the address the proxy itself added is the last one. The ones before it can be forged.
  const visitor = (req) => (req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim().replace(/:\d+$/, '') || req.socket.remoteAddress;
  // This computer can draw straight away. Every other device signs in first.
  const canOperate = (req) => isLocal(req) || isAdmin(req);
  const isSecure = (req) => req.headers['x-forwarded-proto'] === 'https';

  const signIn = (req, res) => {
    res.setHeader('Set-Cookie',
      `yaozhu=${sessions.open()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessions.ttl / 1000}${isSecure(req) ? '; Secure' : ''}`);
  };

  // ---- Two views of the same state. The public one never mentions results chosen in advance ----
  const publicView = (req, allowed = canOperate(req)) => {
    const { settings, draws, names, former, prizes, look } = store.state;
    const base = { settings, next: draws.length + 1, remaining: remaining(store.state), canOperate: allowed, look: lookId(look), ...(allowed && { fresh: !store.state.admin, nearby }) }; // fresh: nobody has opened the settings yet
    if (!allowed && !look.watch) return { ...base, closed: true, draws: [], names: [], former: [], prizes: [] };
    return { ...base, draws: draws.map(({ index, numbers, at, prize }) => ({ index, numbers, at, prize })), names, former, prizes };
  };
  const adminView = () => {
    const { settings, draws, presets, names, former, prizes, look } = store.state;
    return {
      settings, draws, names, former, prizes, look, lookId: lookId(look), next: draws.length + 1, remaining: remaining(store.state), presetsAllowed,
      presets: !look.presets ? {} : Object.fromEntries(Object.entries(presets)
        .filter(([key]) => Number(key) > draws.length)
        .map(([key, numbers]) => [key, { numbers, issues: presetIssues(store.state, key) }])),
    };
  };

  const announce = ({ adminOnly = false } = {}) => {
    // The result itself is in the message, so hundreds of phones need not all come back to ask for it.
    const [forHost, forCrowd] = [true, false].map((allowed) => `event: changed\ndata: ${JSON.stringify(publicView(null, allowed))}\n\n`);
    for (const { res, admin, watching } of listeners) if (admin || !adminOnly) res.write(watching ? forCrowd : forHost);
  };

  // The host's windows hear how many people are watching. Many arrivals at once are counted together.
  let counting;
  const announceCrowd = () => {
    counting ??= setTimeout(() => {
      counting = undefined;
      const all = [...listeners];
      const watching = all.filter((l) => l.watching).length;
      for (const { res, watching: w } of all) if (!w) res.write(`event: crowd\ndata: ${watching}\n\n`);
    }, 300);
    counting.unref();
  };

  const reset = (clearPresets) => {
    store.update({ draws: [], former: [], ...(clearPresets ? { presets: {} } : {}) });
    announce();
  };

  const requirePassword = (value) => {
    if (typeof value !== 'string' || value.length < MIN_PASSWORD || value.length > 200) throw new HttpError(400, 'password_short', { least: MIN_PASSWORD });
    return value;
  };
  const verify = (req, password) => {
    const key = visitor(req);
    const seconds = throttle.waitSeconds(key);
    if (seconds) throw new HttpError(429, 'password_wait', { seconds });
    if (typeof password !== 'string' || password.length > 200 || !passwordMatches(password, store.state.admin)) {
      throttle.fail(key);
      throw new HttpError(403, 'password_wrong');
    }
    throttle.clear(key);
  };

  const operator = (handler) => (req, res, body) => {
    if (!canOperate(req)) throw new HttpError(401, 'sign_in_device');
    return handler(req, res, body);
  };
  const admin = (handler) => (req, res, body, params) => {
    if (!isAdmin(req)) throw new HttpError(401, 'sign_in');
    return handler(req, res, body, params);
  };

  // ---- Photos for the dancers: kept next to the data file, named after their content ----
  const facePath = (id) => join(dirname(dataFile), `face-${id}`);
  const setFace = (side, face) => {
    const { look } = store.state;
    const people = look.people.map((p, i) => (i === side ? { ...p, face } : p));
    store.update({ look: { ...look, people } });
    for (const { face: old } of look.people) if (old && !people.some((p) => p.face === old)) rmSync(facePath(old), { force: true });
    announce();
    return adminView();
  };

  const routes = {
    'GET /api/state': (req) => publicView(req),

    'POST /api/draw': operator((req, res, { index, requestId, settings: shown }) => {
      const { draws, settings, prizes, names } = store.state;
      const answer = ({ index: at, numbers, prize }) => ({ index: at, numbers, prize, names: names.filter(([n]) => numbers.includes(n)) });
      // Tried again after a lost connection, or pressed twice: the same result as before.
      const same = requestId && draws.find((d) => d.requestId === requestId);
      if (same) return answer(same);
      if (index !== draws.length + 1) throw new HttpError(409, 'drawn_elsewhere');
      // What the screen shows is what gets drawn: if its settings are out of date, nothing is drawn.
      if (shown && Object.entries(settings).some(([key, value]) => shown[key] !== value)) throw new HttpError(409, 'settings_changed');
      const draw = {
        ...decide(store.state), prize: prizes[index - 1], at: new Date().toISOString(),
        requestId: typeof requestId === 'string' ? requestId.slice(0, 64) : undefined,
      };
      store.update({ draws: [...draws, draw] });
      announce();
      return answer(draw);
    }),
    'PUT /api/settings': operator((req, res, body) => {
      // Only the fields that were sent change, so this never undoes a change made elsewhere.
      store.update({ settings: checkSettings({ ...store.state.settings, ...body }, store.state.names.length) });
      announce();
      return publicView(req);
    }),
    'POST /api/reset': operator((req) => {
      reset(false);
      return publicView(req);
    }),

    'GET /api/admin/state': (req) => {
      if (!store.state.admin) return { signedIn: false, needsSetup: true, canSetup: isLocal(req) };
      if (!isAdmin(req)) return { signedIn: false, needsSetup: false };
      return { signedIn: true, ...adminView() };
    },
    'POST /api/admin/setup': (req, res, { password, code }) => {
      if (store.state.admin) throw new HttpError(409, 'password_set');
      if (!canSetup(req, code)) throw new HttpError(403, 'setup_link');
      store.update({ admin: hashPassword(requirePassword(password)) });
      signIn(req, res);
      return { ok: true };
    },
    'POST /api/admin/login': (req, res, { password }) => {
      if (!store.state.admin) throw new HttpError(409, 'password_none');
      verify(req, password);
      signIn(req, res);
      return { ok: true };
    },
    'POST /api/admin/logout': (req, res) => {
      sessions.close(cookie(req));
      res.setHeader('Set-Cookie', 'yaozhu=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return { ok: true };
    },
    'POST /api/admin/password': admin((req, res, { current, next }) => {
      requirePassword(next);
      verify(req, current);
      store.update({ admin: hashPassword(next) });
      sessions.closeAll();
      signIn(req, res);
      return { ok: true };
    }),
    'PUT /api/admin/names': admin((req, res, { list }) => {
      const { settings, names: before } = store.state;
      const change = replaceNames(store.state, list);
      const some = change.names.length > 0;
      // A first list takes the place of the numbers and cards: whoever types in names expects names to come out.
      const on = some && !before.length ? { names: true, numbers: false, cards: false }
        : !some ? { names: false, numbers: settings.numbers || !settings.cards } : {};
      store.update({ ...change, settings: { ...settings, ...on } });
      announce();
      return adminView();
    }),
    'PUT /api/admin/prizes': admin((req, res, { list }) => {
      store.update({ prizes: checkPrizes(list) });
      announce();
      return adminView();
    }),
    'PUT /api/admin/look': admin((req, res, change) => {
      if (change.presets && !presetsAllowed) throw new HttpError(403, 'presets_off');
      store.update({ look: changeLook(store.state.look, change) });
      announce();
      return adminView();
    }),
    'PUT /api/admin/face/:index': admin((req, res, bytes, { index }) => {
      if (index > 1) throw new HttpError(404, 'not_found');
      if (!pictureType(bytes)) throw new HttpError(415, 'face_type');
      const id = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
      mkdirSync(dirname(dataFile), { recursive: true });
      writeFileSync(facePath(id), bytes, { mode: 0o600 });
      return setFace(index, id);
    }),
    'DELETE /api/admin/face/:index': admin((req, res, body, { index }) => setFace(index, null)),
    'PUT /api/admin/presets/:index': admin((req, res, { numbers }, { index }) => {
      if (!store.state.look.presets) throw new HttpError(403, 'presets_off');
      const clean = checkPreset(store.state, index, numbers);
      const { [index]: _, ...rest } = store.state.presets;
      store.update({ presets: clean ? { ...rest, [index]: clean } : rest });
      announce({ adminOnly: true });
      return adminView();
    }),
    'POST /api/admin/reset': admin((req, res, { clearPresets }) => {
      reset(Boolean(clearPresets));
      return adminView();
    }),
  };

  async function readBytes(req, limit) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) throw new HttpError(413, 'too_long');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async function readBody(req, route) {
    const type = req.headers['content-type'] ?? '';
    if (route === 'PUT /api/admin/face/:index') {
      if (!type.startsWith('image/') || !isAdmin(req)) throw new HttpError(isAdmin(req) ? 415 : 401, isAdmin(req) ? 'face_type' : 'sign_in');
      return readBytes(req, PICTURE_LIMIT);
    }
    if (!type.startsWith('application/json')) throw new HttpError(415, 'bad_format');
    const text = (await readBytes(req, route === 'PUT /api/admin/names' ? 500_000 : 20_000)).toString('utf8');
    try {
      const body = JSON.parse(text || '{}');
      if (body && typeof body === 'object' && !Array.isArray(body)) return body;
    } catch { /* answered below */ }
    throw new HttpError(400, 'bad_format');
  }

  function sendJson(res, status, value) {
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  }

  function openStream(req, res, watchOnly) {
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const listener = { res, admin: isAdmin(req) && !watchOnly, watching: watchOnly || !canOperate(req) };
    const beat = setInterval(() => res.write('event: beat\ndata: \n\n'), 15_000);
    listeners.add(listener);
    announceCrowd();
    // Listen to the response, not the request: a request can count as closed once it has been read, with the phone still connected.
    res.on('close', () => { clearInterval(beat); listeners.delete(listener); announceCrowd(); });
  }

  /** Browsers ask every time whether there is a newer version, and get a short "no" when there is not. */
  function sendBytes(req, res, { tag, data, zipped, type, vary = 'Accept-Encoding', cache = 'no-cache' }) {
    const headers = { ...HEADERS, 'Content-Type': type, 'Cache-Control': cache, ETag: tag, Vary: vary };
    if (req.headers['if-none-match']?.includes(tag)) {
      res.writeHead(304, headers);
      return res.end();
    }
    const zip = zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    if (zip) headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    return res.end(req.method === 'HEAD' ? undefined : zip ? zipped : data);
  }

  async function sendPage(req, res, name) {
    const html = fillPage(await readFile(join(PUBLIC, name), 'utf8'), store.state.look, {
      accepts: req.headers['accept-language'], origin: `${isSecure(req) ? 'https' : 'http'}://${req.headers.host ?? ''}`,
    });
    const tag = `"${createHash('sha256').update(html).digest('base64url').slice(0, 16)}"`;
    return sendBytes(req, res, { tag, data: html, zipped: gzipSync(html), type: 'text/html; charset=utf-8', vary: 'Accept-Encoding, Accept-Language' });
  }

  async function sendFace(req, res, id) {
    const known = store.state.look.people.some(({ face }) => face === id);
    const data = known && await readFile(facePath(id)).catch(() => null);
    if (!data) throw new HttpError(404, 'not_found');
    return sendBytes(req, res, { tag: `"${id}"`, data, type: pictureType(data) ?? 'application/octet-stream', cache: 'max-age=31536000, immutable' });
  }

  async function sendFile(req, res, pathname) {
    let name;
    try {
      name = decodeURIComponent(pathname);
    } catch {
      throw new HttpError(404, 'not_found');
    }
    const path = normalize(join(PUBLIC, name));
    const type = TYPES[extname(path)];
    if (!path.startsWith(PUBLIC.endsWith(sep) ? PUBLIC : PUBLIC + sep) || !type) throw new HttpError(404, 'not_found');
    try {
      const { mtimeMs, size } = await stat(path);
      const tag = `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`;
      if (files.get(path)?.tag !== tag) {
        const data = await readFile(path);
        files.set(path, { tag, data, type, zipped: type.includes('charset') || type.includes('svg') ? gzipSync(data) : undefined });
      }
    } catch {
      throw new HttpError(404, 'not_found');
    }
    return sendBytes(req, res, files.get(path));
  }

  const server = createServer(async (req, res) => {
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://x');
      if (pathname === '/api/events' && req.method === 'GET') return openStream(req, res, searchParams.has('watch'));
      if (pathname.startsWith('/api/')) {
        const numbered = /^(\/api\/admin\/(?:presets|face))\/(\d{1,5})$/.exec(pathname);
        const route = `${req.method} ${numbered ? `${numbered[1]}/:index` : pathname}`;
        const handler = Object.hasOwn(routes, route) && routes[route];
        if (!handler) throw new HttpError(404, 'not_found');
        let body = {};
        if (req.method !== 'GET') {
          // Changes are only taken from this app's own pages.
          const { origin, host } = req.headers;
          if (origin && URL.parse(origin)?.host !== host) throw new HttpError(403, 'wrong_origin');
          body = await readBody(req, route);
          store.refresh();
        }
        return sendJson(res, 200, await handler(req, res, body, { index: Number(numbered?.[2]) }));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'not_found');
      if (Object.hasOwn(PAGES, pathname)) return await sendPage(req, res, PAGES[pathname]);
      const face = /^\/faces\/([0-9a-f]{24})$/.exec(pathname);
      return face ? await sendFace(req, res, face[1]) : await sendFile(req, res, pathname);
    } catch (error) {
      const expected = error instanceof RuleError || error instanceof HttpError;
      if (!expected) log(error);
      if (res.headersSent) return res.end();
      return sendJson(res, error instanceof RuleError ? 422 : error.status ?? 500, expected ? { error: error.message, ...error.values } : { error: 'server' });
    }
  });
  const stopWatching = store.watch((before) => {
    const same = (key) => JSON.stringify(before[key]) === JSON.stringify(store.state[key]);
    announce({ adminOnly: ['settings', 'draws', 'names', 'prizes', 'look'].every(same) });
  });
  server.on('close', () => { stopWatching(); listeners.clear(); });
  return { server, store, endStreams: () => listeners.forEach(({ res }) => res.end()) };
}
