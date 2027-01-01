import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { FIRST_NAME } from '../public/cards.js';
import { createApp } from '../server/app.js';
import { createThrottle } from '../server/auth.js';

const dir = mkdtempSync(join(tmpdir(), 'yaozhu-'));
const dataFile = join(dir, 'data.json');
let app;
let base;
let cookie = '';

const start = async (options) => {
  const made = createApp(options);
  await new Promise((done) => made.server.listen(0, '127.0.0.1', done));
  return { ...made, url: `http://127.0.0.1:${made.server.address().port}`, stop() { made.endStreams(); made.server.closeAllConnections(); made.server.close(); } };
};
before(async () => { app = await start({ dataFile, setupCode: 'one-time-code', nearby: 'http://192.168.1.5:4780' }); base = app.url; });
after(() => { app.stop(); rmSync(dir, { recursive: true }); });

async function api(method, path, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(base + path, {
    method, headers: { ...(body ? { 'Content-Type': raw ? 'image/png' : 'application/json' } : {}), cookie, ...headers }, body: raw ? body : body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') };
}
const remote = { 'X-Forwarded-For': '203.0.113.9' };
const asGuest = async (run) => { const saved = cookie; cookie = ''; try { return await run(); } finally { cookie = saved; } };
const listen = async (path, headers) => {
  const response = await fetch(base + path, { headers });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  return { stop: () => reader.cancel(), async until(pattern) {
    while (!pattern.test(text)) text += (await reader.read()).value;
    return text;
  } };
};

test('from the first password to starting over', async () => {
  assert.equal((await api('GET', '/api/admin/state')).body.needsSetup, true);
  assert.equal((await api('GET', '/api/state')).body.fresh, true, 'the big screen points to the settings until somebody has opened them');
  assert.equal((await api('POST', '/api/admin/setup', { password: 'from-away' }, remote)).status, 403);
  assert.equal((await api('POST', '/api/admin/setup', { password: 'from-away', code: 'guess' }, remote)).status, 403);
  assert.equal((await api('POST', '/api/admin/setup', { password: '123', code: 'one-time-code' }, remote)).status, 400);
  assert.equal((await api('POST', '/api/admin/setup', { password: '123' })).status, 400);
  const made = await api('POST', '/api/admin/setup', { password: 'test-pass' });
  assert.match(made.cookie, /HttpOnly; SameSite=Strict/);
  assert.equal((await api('POST', '/api/admin/setup', { password: 'again-again' })).status, 409);
  assert.equal((await api('PUT', '/api/admin/presets/2', { numbers: [42] })).status, 401);
  cookie = made.cookie.split(';')[0];
  assert.equal((await api('GET', '/api/state')).body.fresh, false);

  const first = await api('POST', '/api/draw', { index: 1, requestId: 'a' });
  assert.equal(first.status, 200);
  assert.deepEqual((await api('POST', '/api/draw', { index: 1, requestId: 'a' })).body, first.body, 'a retry gives the same result');
  assert.equal((await api('POST', '/api/draw', { index: 1, requestId: 'b' })).status, 409);
  assert.equal((await api('POST', '/api/admin/reset', {})).body.next, 1);
});

test('choosing results is off until the host switches it on, and never shows in public', async () => {
  assert.equal((await api('PUT', '/api/admin/presets/2', { numbers: [42] })).body.error, 'presets_off');
  const quiet = (await api('GET', '/api/state')).body.look;
  await api('PUT', '/api/admin/look', { presets: true });
  assert.equal((await api('PUT', '/api/admin/presets/2', { numbers: [42] })).body.presets[2].numbers[0], 42);
  const open = (await api('GET', '/api/state')).body;
  assert.equal(open.look, quiet);
  const page = await (await fetch(`${base}/`)).text();
  for (const text of [JSON.stringify(open), page]) assert.ok(!/preset|source|chosen/i.test(text));

  await api('POST', '/api/draw', { index: 1, requestId: 'c' });
  const second = await api('POST', '/api/draw', { index: 2, requestId: 'd' });
  assert.deepEqual(second.body, { index: 2, numbers: [42], names: [] });
  const after = JSON.stringify((await api('GET', '/api/state')).body);
  assert.ok(!/preset|source|requestId/.test(after), after);
  assert.deepEqual((await api('GET', '/api/admin/state')).body.draws[1].sources, ['preset']);
  assert.equal((await api('POST', '/api/admin/reset', { clearPresets: false })).body.presets[2].numbers[0], 42);
  assert.deepEqual((await api('POST', '/api/admin/reset', { clearPresets: true })).body.presets, {});
  await api('PUT', '/api/admin/look', { presets: false });
});

test('PRESETS=off takes it out for good, whatever the data file says', async () => {
  const file = join(dir, 'fair.json');
  writeFileSync(file, JSON.stringify({ look: { presets: true }, presets: { 1: [7] } }));
  const fair = await start({ dataFile: file, presetsAllowed: false });
  assert.equal(fair.store.state.look.presets, false);
  const post = (method, path, body, headers) => fetch(fair.url + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const session = (await post('POST', '/api/admin/setup', { password: 'test-pass' })).headers.get('set-cookie').split(';')[0];
  assert.equal((await post('PUT', '/api/admin/look', { presets: true }, { cookie: session })).status, 403);
  assert.equal((await post('PUT', '/api/admin/presets/1', { numbers: [7] }, { cookie: session })).status, 403);
  fair.stop();
});

test('other devices sign in before they can draw; until then they only watch', () => asGuest(async () => {
  const { body } = await api('GET', '/api/state', undefined, remote);
  assert.deepEqual([body.canOperate, 'fresh' in body, 'nearby' in body], [false, false, false]);
  const calls = [['POST', '/api/draw'], ['PUT', '/api/settings'], ['POST', '/api/reset'], ['POST', '/api/admin/reset'], ['PUT', '/api/admin/names'], ['PUT', '/api/admin/prizes'],
    ['PUT', '/api/admin/look'], ['DELETE', '/api/admin/face/0'], ['POST', '/api/admin/password']];
  for (const [method, path] of calls) assert.equal((await api(method, path, { index: 1, list: [] }, remote)).status, 401, path);
  assert.equal((await api('PUT', '/api/admin/face/0', Buffer.from('x'), remote)).status, 401);
}).then(async () => assert.equal((await api('GET', '/api/state', undefined, remote)).body.canOperate, true)));

test('watching: results arrive at once, the host sees how many watch, nobody who watches can draw', async () => {
  await api('PUT', '/api/admin/look', { presets: true });
  const host = await listen('/api/events', { cookie });
  const phone = await listen('/api/events?watch', remote);
  await host.until(/event: crowd\ndata: 1/);
  const { next } = (await api('GET', '/api/state')).body;
  assert.equal((await asGuest(() => api('POST', '/api/draw', { index: next, requestId: 'phone' }, remote))).status, 401);
  await api('PUT', `/api/admin/presets/${next + 3}`, { numbers: [77] });
  await api('POST', '/api/draw', { index: next, requestId: 'host' }, remote);
  const heard = await phone.until(/event: changed/);
  // Only what is public is sent (searching for 77 itself would also find it in a time stamp)
  const pushed = JSON.parse(/event: changed\ndata: (.*)/.exec(heard)[1]);
  assert.deepEqual(Object.keys(pushed).sort(), ['canOperate', 'draws', 'former', 'look', 'names', 'next', 'prizes', 'remaining', 'settings']);
  assert.deepEqual(Object.keys(pushed.draws.at(-1)).sort(), ['at', 'index', 'numbers']);
  assert.equal(pushed.canOperate, false);
  assert.ok(!/crowd|preset|source/.test(heard));
  assert.equal(heard.match(/event: changed/g).length, 1, 'choosing a result must not be noticeable');
  await phone.stop();
  await host.until(/event: crowd\ndata: 0/);
  await host.stop();
  await api('PUT', '/api/admin/look', { presets: false });
});

test('with watching switched off, guests learn nothing', async () => {
  await api('PUT', '/api/admin/names', { list: ['Ann', 'Bob'] });
  const { body: { lookId } } = await api('PUT', '/api/admin/look', { watch: false });
  const { body } = await asGuest(() => api('GET', '/api/state', undefined, remote));
  assert.deepEqual([body.closed, body.draws, body.names, body.look], [true, [], [], lookId]);
  assert.equal((await api('GET', '/api/state')).body.names.length, 2);
  await api('PUT', '/api/admin/look', { watch: true });
  await api('PUT', '/api/admin/names', { list: [] });
});

test('a first list of names replaces the numbers; an emptied one brings them back', async () => {
  await api('PUT', '/api/settings', { numbers: true, cards: true, names: false });
  let { body } = await api('PUT', '/api/admin/names', { list: ['Ann', 'Bob', 'Cleo'] });
  assert.deepEqual([body.settings.names, body.settings.numbers, body.settings.cards, body.remaining], [true, false, false, 3]);
  await api('PUT', '/api/settings', { cards: true });
  ({ body } = await api('PUT', '/api/admin/names', { list: ['Ann', 'Bob'] }));
  assert.equal(body.settings.cards, true, 'later changes to the list leave the switches alone');
  await api('PUT', '/api/settings', { cards: false });
  ({ body } = await api('PUT', '/api/admin/prizes', { list: ['Third prize', 'Grand prize'] }));
  const { body: drawn } = await api('POST', '/api/draw', { index: body.next, requestId: 'name' });
  assert.deepEqual(drawn.names, [[drawn.numbers[0], drawn.names[0][1]]], 'the answer brings the name along');
  assert.ok(drawn.numbers[0] >= FIRST_NAME && ['Ann', 'Bob'].includes(drawn.names[0][1]));
  ({ body } = await api('PUT', '/api/admin/names', { list: [] }));
  assert.deepEqual([body.settings.names, body.settings.numbers], [false, true]);
  assert.deepEqual((await api('GET', '/api/state')).body.former.map(([, name]) => name), [drawn.names[0][1]], 'past draws still know who it was');
  assert.equal((await api('PUT', '/api/settings', { numbers: false })).body.error, 'pool_empty');
});

test('each draw keeps the prize it was for', async () => {
  await api('POST', '/api/admin/reset', {});
  const first = await api('POST', '/api/draw', { index: 1, requestId: 'p1' });
  assert.equal(first.body.prize, 'Third prize');
  await api('PUT', '/api/admin/prizes', { list: ['Something else'] });
  assert.equal((await api('GET', '/api/state')).body.draws[0].prize, 'Third prize');
  const second = await api('POST', '/api/draw', { index: 2, requestId: 'p2' });
  assert.ok(!('prize' in second.body), 'more draws than prizes');
  await api('PUT', '/api/admin/prizes', { list: [] });
});

test('photos for the dancers: only pictures, deleted when replaced, and no other file can be reached', async () => {
  const png = (n) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`picture ${n}`)]);
  const faces = () => readdirSync(dir).filter((name) => name.startsWith('face-'));
  assert.equal((await api('PUT', '/api/admin/face/0', Buffer.from('<svg onload=alert(1)>'))).status, 415);
  assert.equal((await api('PUT', '/api/admin/face/2', png(1))).status, 404);
  assert.equal((await api('PUT', '/api/admin/face/0', Buffer.alloc(1_500_001))).status, 413);
  const { body: { look } } = await api('PUT', '/api/admin/face/0', png(1));
  const id = look.people[0].face;
  const picture = await fetch(`${base}/faces/${id}`);
  assert.deepEqual([picture.status, picture.headers.get('content-type')], [200, 'image/png']);
  await api('PUT', '/api/admin/look', { people: look.people.map((p) => ({ ...p, hair: '#123456', face: null })) });
  assert.equal((await api('GET', '/api/admin/state')).body.look.people[0].face, id, 'changing the hair keeps the photo');
  await api('PUT', '/api/admin/face/0', png(2));
  assert.equal(faces().length, 1);
  assert.equal((await fetch(`${base}/faces/${id}`)).status, 404);
  await api('DELETE', '/api/admin/face/0', {});
  assert.equal(faces().length, 0);
});

test('the page arrives in the theme and language it will have', async () => {
  const { body: { lookId } } = await api('PUT', '/api/admin/look', { theme: 'christmas', title: 'Tom & Jerry’s <party>' });
  const get = async (lang) => (await fetch(`${base}/`, { headers: { 'Accept-Language': lang } })).text();
  const [en, zh] = await Promise.all([get('en-GB,en;q=0.9'), get('zh-CN,zh;q=0.9')]);
  assert.ok(en.includes('<html lang="en">') && en.includes('>Start<') && zh.includes('<html lang="zh-CN">') && zh.includes('>开始抽奖<'));
  assert.ok(en.includes('<title>Tom &amp; Jerry’s &lt;party&gt;</title>'));
  assert.equal(JSON.parse(/id="facts">(.*?)<\/script>/.exec(en)[1]).id, lookId);
  assert.equal((await api('GET', '/api/state')).body.look, lookId);
  await api('PUT', '/api/admin/look', { theme: 'wedding', title: '' });
});

test('during an update the old and the new process run side by side: nothing is lost, every phone hears it', async () => {
  const other = await start({ dataFile });
  const response = await fetch(`${other.url}/api/events?watch`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  await reader.read();
  const { next } = (await api('GET', '/api/state')).body;
  const mine = (await api('POST', '/api/draw', { index: next, requestId: 'one' })).body;
  let text = '';
  while (!text.includes('event: changed')) text += (await reader.read()).value;
  assert.deepEqual(JSON.parse(/event: changed\ndata: (.*)/.exec(text)[1]).draws.at(-1).numbers, mine.numbers);

  const post = (index, requestId) => fetch(`${other.url}/api/draw`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ index, requestId }),
  });
  await api('POST', '/api/draw', { index: next + 1, requestId: 'two' });
  assert.equal((await post(next + 1, 'late')).status, 409, 'the other process knows that this one is taken');
  assert.equal((await post(next + 2, 'three')).status, 200);
  assert.equal(JSON.parse(readFileSync(dataFile, 'utf8')).draws.length, next + 2);
  await reader.cancel();
  other.stop();
});

test('another website cannot press the buttons', async () => {
  assert.equal((await api('POST', '/api/reset', {}, { Origin: 'https://evil.example' })).status, 403);
  const response = await fetch(`${base}/api/reset`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(response.status, 415);
});

test('wrong passwords lead to a pause', async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await api('POST', '/api/admin/login', { password: 'nope-nope' })).status);
  assert.deepEqual(codes, [403, 403, 403, 403, 403, 429]);
});

test('every further guess waits longer, up to an hour, and each visitor on their own', () => {
  let time = 0;
  const throttle = createThrottle({ now: () => time });
  const waits = [];
  for (let i = 0; i < 14; i++) {
    throttle.fail('a');
    waits.push(throttle.waitSeconds('a'));
    time += throttle.waitSeconds('a') * 1000;
  }
  assert.deepEqual(waits, [0, 0, 0, 0, 30, 60, 120, 240, 480, 960, 1920, 3600, 3600, 3600]);
  assert.equal(throttle.waitSeconds('b'), 0);
});

test('nothing outside the public folder can be read', async () => {
  const raw = (path) => new Promise((done) => request(`${base}/`, { path }, (res) => { res.resume(); done(res.statusCode); }).end());
  for (const path of ['/../server/app.js', '/%2e%2e/server/app.js', '/..%2fdata/yaozhu.json', '/../package.json', '/%00', '/%zz', '/faces/../data.json', '/index.html']) {
    assert.ok([400, 404].includes(await raw(path)), path);
  }
  for (const path of ['/', '/watch', '/admin', '/themes/gala.webp']) assert.equal(await raw(path), 200, path);
});

test('files are compressed, and not sent again when nothing has changed', async () => {
  for (const path of ['/stage.js', '/']) {
    const first = await fetch(base + path);
    assert.equal(first.headers.get('content-encoding'), 'gzip');
    assert.equal((await fetch(base + path, { headers: { 'If-None-Match': first.headers.get('etag') } })).status, 304);
  }
});

test('only the settings that were sent change; a screen that is out of date cannot draw', async () => {
  await api('PUT', '/api/settings', { min: 1, max: 140, count: 1, unique: false, cards: true });
  await api('PUT', '/api/settings', { min: 1, max: 10 });
  const { body: now } = await api('PUT', '/api/settings', { cards: false });
  assert.deepEqual(now.settings, { numbers: true, min: 1, max: 10, cards: false, names: false, count: 1, unique: false });
  assert.equal((await api('PUT', '/api/settings', { max: 0 })).status, 422);

  const refused = await api('POST', '/api/draw', { index: now.next, requestId: 'old-screen', settings: { ...now.settings, max: 140 } });
  assert.deepEqual([refused.status, refused.body.error], [409, 'settings_changed']);
  assert.equal((await api('GET', '/api/state')).body.next, now.next, 'nothing was drawn');
  const { body: drawn } = await api('POST', '/api/draw', { index: now.next, requestId: 'new-screen', settings: now.settings });
  assert.ok(drawn.numbers[0] >= 1 && drawn.numbers[0] <= 10);
  await api('PUT', '/api/settings', { max: 150, unique: true });
});

test('a new password signs every other device out', async () => {
  const other = (await api('POST', '/api/admin/login', { password: 'test-pass' }, { 'X-Forwarded-For': '198.51.100.7' })).cookie.split(';')[0];
  const changed = await api('POST', '/api/admin/password', { current: 'test-pass', next: 'another-pass' }, { 'X-Forwarded-For': '198.51.100.8' });
  assert.equal(changed.status, 200);
  cookie = other;
  assert.equal((await api('GET', '/api/admin/state')).body.signedIn, false);
  cookie = changed.cookie.split(';')[0];
  assert.equal((await api('GET', '/api/admin/state')).body.signedIn, true);
});

test('data and sign-ins survive a restart; a damaged file stops the app and is left as it is', async () => {
  const again = await start({ dataFile });
  assert.equal(again.store.state.settings.max, 150);
  const response = await fetch(`${again.url}/api/admin/state`, { headers: { cookie } });
  assert.equal((await response.json()).signedIn, true);
  again.stop();
  assert.ok(!/test-pass|another-pass/.test(readFileSync(dataFile, 'utf8')));
  const broken = join(dir, 'broken.json');
  writeFileSync(broken, '{oops');
  assert.throws(() => createApp({ dataFile: broken }), /Cannot read the data file/);
  assert.equal(readFileSync(broken, 'utf8'), '{oops');
});
