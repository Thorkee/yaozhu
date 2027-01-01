import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const DAY = 24 * 60 * 60 * 1000;
export const MIN_PASSWORD = 8;

export function hashPassword(password) {
  const salt = randomBytes(16);
  return { salt: salt.toString('hex'), hash: scryptSync(password, salt, 32).toString('hex') };
}

export function passwordMatches(password, record) {
  const expected = Buffer.from(record.hash, 'hex');
  return timingSafeEqual(scryptSync(password, Buffer.from(record.salt, 'hex'), 32), expected);
}

export function sameText(a, b) {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

const fingerprint = (token) => createHash('sha256').update(token ?? '').digest('hex');

/** Sign-ins live in the data file (fingerprints only), so the host stays signed in when the server restarts. */
export function createSessions({ read, write, ttl = 7 * DAY }) {
  const live = () => Object.fromEntries(Object.entries(read()).filter(([, until]) => until > Date.now()));
  return {
    ttl,
    open() {
      const token = randomBytes(32).toString('base64url');
      write({ ...live(), [fingerprint(token)]: Date.now() + ttl });
      return token;
    },
    valid: (token) => Boolean(token) && (read()[fingerprint(token)] ?? 0) > Date.now(),
    close(token) {
      const { [fingerprint(token)]: _, ...rest } = live();
      write(rest);
    },
    closeAll: () => write({}),
  };
}

/** Five wrong passwords in a row mean 30 seconds of waiting, doubling with every further mistake, up to an hour. */
export function createThrottle({ tries = 5, pause = 30_000, longest = 60 * 60_000, now = Date.now } = {}) {
  const seen = new Map();
  return {
    waitSeconds(key) {
      const entry = seen.get(key);
      return entry && entry.until > now() ? Math.ceil((entry.until - now()) / 1000) : 0;
    },
    fail(key) {
      for (const [k, { last }] of seen) if (now() - last > DAY) seen.delete(k);
      const entry = seen.get(key) ?? { count: 0, until: 0 };
      entry.count++;
      entry.last = now();
      if (entry.count >= tries) entry.until = now() + Math.min(pause * 2 ** (entry.count - tries), longest);
      seen.set(key, entry);
    },
    clear: (key) => seen.delete(key),
  };
}
