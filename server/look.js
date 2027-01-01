// How the event looks and sounds: the theme and everything the host can change about it.
import { createHash } from 'node:crypto';
import { isHex } from '../public/color.js';
import { DEFAULT_THEME, THEMES } from '../public/themes.js';
import { LANGUAGES } from '../public/words.js';
import { RuleError } from './draw.js';

const person = (wear, skin, hair) => ({ wear, skin, hair, face: null });
export const defaultLook = () => ({
  theme: DEFAULT_THEME, title: '', lang: 'auto', main: null, accent: null, symbol: '', pace: 'normal', music: 'theme',
  flashes: true, watch: true, dancers: null, people: [person('gown', '#f2c9b2', '#2a1c18'), person('suit', '#ebba9a', '#1d1a1c')],
  presets: false,
});

const oneOf = (...values) => (v) => values.includes(v);
const isBool = (v) => typeof v === 'boolean';
const shortText = (most) => (v) => typeof v === 'string' && [...v].length <= most;
const TUNES = Object.keys(LANGUAGES.en.tunes);
const RULES = {
  theme: (v) => Object.hasOwn(THEMES, v),
  title: shortText(40),
  lang: oneOf('auto', ...Object.keys(LANGUAGES)),
  main: (v) => v === null || isHex(v),
  accent: (v) => v === null || isHex(v),
  symbol: shortText(8), // an emoji can take several code points
  pace: oneOf('quick', 'normal', 'slow'),
  music: oneOf('theme', 'off', ...TUNES),
  flashes: isBool, watch: isBool, presets: isBool,
  dancers: (v) => v === null || isBool(v), // null: whatever suits the theme
  people: (v) => Array.isArray(v) && v.length === 2 && v.every((p) => p && oneOf('gown', 'suit')(p.wear) && isHex(p.skin) && isHex(p.hair)),
};

/** Puts the changes into the look. Unknown or unusable values are refused by name. */
export function changeLook(look, change) {
  const next = { ...look };
  for (const [field, value] of Object.entries(change ?? {})) {
    if (!Object.hasOwn(RULES, field) || !RULES[field](value)) throw new RuleError('look_invalid', { field });
    next[field] = typeof value === 'string' ? value.normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim() : value;
  }
  // Photos are added and removed on their own, never by this route.
  next.people = next.people.map(({ wear, skin, hair }, i) => ({ wear, skin, hair, face: look.people[i].face }));
  return next;
}

/** What anyone may see of it: everything except whether results can be chosen in advance. */
export function publicLook({ presets, ...look }) {
  return look;
}

/** Changes whenever the pages would look different; open windows then load themselves again. */
export const lookId = (look) => createHash('sha256').update(JSON.stringify(publicLook(look))).digest('hex').slice(0, 12);

const KINDS = [
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))],
  ['image/webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
];
/** What a picture really is, judged by its first bytes and not by what the sender says. */
export const pictureType = (bytes) => KINDS.find(([, test]) => test(bytes))?.[0];
