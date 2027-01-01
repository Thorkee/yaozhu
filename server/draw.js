// The rules of a draw. Pure functions only: no network, no disk, easy to test.
import { randomInt } from 'node:crypto';
import { DECK, FIRST_NAME, isCard, isName } from '../public/cards.js';

export const LIMITS = { lowest: 0, highest: 999_999, maxCount: 10, maxIndex: 9_999, names: 2_000, nameLength: 40, prizes: 50 };

export const defaultSettings = () => ({ numbers: true, min: 1, max: 100, cards: false, names: false, count: 1, unique: true });

const isInt = (n) => Number.isInteger(n);

/** A rule that was broken. code is a key of `problems` in public/words.js; values fill in the sentence. */
export class RuleError extends Error {
  constructor(code, values = {}) {
    super(code);
    this.values = values;
  }
}

/** people: how many names are on the list. */
export function checkSettings(input, people = 0) {
  const { min, max, count, numbers, cards, names, unique } = input ?? {};
  if (!isInt(min) || !isInt(max)) throw new RuleError('whole_numbers');
  if (min < LIMITS.lowest || max > LIMITS.highest) throw new RuleError('range_limits', { lowest: LIMITS.lowest, highest: LIMITS.highest });
  if (min >= max) throw new RuleError('range_order');
  if (!isInt(count) || count < 1 || count > LIMITS.maxCount) throw new RuleError('count_limits', { most: LIMITS.maxCount });
  if (!numbers && !cards && !(names && people)) throw new RuleError('pool_empty');
  return { numbers: Boolean(numbers), min, max, cards: Boolean(cards), names: Boolean(names), count, unique: Boolean(unique) };
}

/** Lines of text, tidied up: no blanks at the ends, no empty lines. */
function tidy(list, code, most, longest) {
  if (!Array.isArray(list) || list.some((text) => typeof text !== 'string')) throw new RuleError('bad_format');
  const clean = list.map((text) => text.normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim()).filter(Boolean);
  if (clean.length > most || clean.some((text) => [...text].length > longest)) throw new RuleError(code, { most, longest });
  return clean;
}
export const checkPrizes = (list) => tidy(list, 'prizes_limit', LIMITS.prizes, LIMITS.nameLength);

/**
 * A new list of names. Someone who was already on it keeps the same entry, so past draws and results chosen in advance
 * still point at the right person. Returns the parts of the state that change.
 */
export function replaceNames({ names, former, nextName, draws, presets }, list) {
  const clean = tidy(list, 'names_limit', LIMITS.names, LIMITS.nameLength);
  const known = new Map();
  for (const [n, text] of names) known.set(text, [...(known.get(text) ?? []), n]);
  let next = nextName;
  const now = clean.map((text) => [known.get(text)?.shift() ?? next++, text]);
  const kept = new Set(now.map(([n]) => n));
  const drawn = drawnEntries(draws);
  return {
    names: now, nextName: next,
    former: [...former, ...names.filter(([n]) => !kept.has(n) && drawn.has(n))],
    // A result that was chosen for someone who is no longer on the list goes back to random.
    presets: Object.fromEntries(Object.entries(presets).map(([key, chosenList]) => [key, chosenList.map((n) => (isName(n) && !kept.has(n) ? null : n))])),
  };
}
export const firstName = FIRST_NAME;

// ---------- The ball: numbers in the range, then the deck of cards, then the names, each of them optional ----------

export function poolOf({ settings: { numbers, min, max, cards, names }, names: people = [] }) {
  const list = names ? people.map(([n]) => n) : [];
  return { min, span: numbers ? max - min + 1 : 0, deck: cards ? DECK : 0, list, places: new Map(list.map((n, i) => [n, i])) };
}
const sizeOf = ({ span, deck, list }) => span + deck + list.length;
const holds = ({ min, span, deck, places }, n) => (isCard(n) ? deck > 0 : isName(n) ? places.has(n) : n >= min && n < min + span);

export const drawnEntries = (draws) => new Set(draws.flatMap((d) => d.numbers));

export function remaining(state, pool = poolOf(state)) {
  if (!state.settings.unique) return sizeOf(pool);
  let used = 0;
  for (const n of drawnEntries(state.draws)) if (holds(pool, n)) used++;
  return sizeOf(pool) - used;
}

/**
 * Takes one entry that is not in `excluded`; every entry has exactly the same chance.
 * The whole pool is thought of as one long row, cards first, then numbers, then names. Picking a place in that row
 * means a range of a million numbers never has to be written out.
 */
export function pickOne(pool, excluded, random = randomInt) {
  const { min, span, deck, list, places } = pool;
  const placeOf = (n) => (isCard(n) ? -n - 1 : isName(n) ? deck + span + places.get(n) : deck + n - min);
  const skip = [...excluded].filter((n) => holds(pool, n)).map(placeOf).sort((a, b) => a - b);
  const free = sizeOf(pool) - skip.length;
  if (free <= 0) return null;
  let place = random(free);
  for (const s of skip) {
    if (s <= place) place++;
    else break;
  }
  if (place < deck) return -1 - place;
  return place < deck + span ? min + place - deck : list[place - deck - span];
}

// ---------- Results chosen in advance. Off unless the host switches them on ----------

const chosen = ({ look, presets }) => (look.presets ? presets : {});

/** For each place of a chosen draw: null when it will come out, or the reason it cannot. */
export function presetIssues(state, index, pool = poolOf(state)) {
  const { settings, draws } = state;
  const wanted = (chosen(state)[index] ?? []).slice(0, settings.count);
  const drawn = settings.unique ? drawnEntries(draws) : new Set();
  const seen = new Set();
  return wanted.map((n) => {
    if (n === null) return null;
    if (!holds(pool, n)) return isCard(n) ? 'cards' : isName(n) ? 'names' : 'range';
    if (drawn.has(n)) return 'drawn';
    if (seen.has(n)) return 'repeat';
    seen.add(n);
    return null;
  });
}

/** Decides the next draw: what was chosen in advance goes in first, everything else is random. */
export function decide(state, random = randomInt) {
  const { settings: { count, unique }, draws } = state;
  const index = draws.length + 1;
  const pool = poolOf(state);

  const left = remaining(state, pool);
  if (left < count) throw left === 0 ? new RuleError('all_drawn') : new RuleError('too_few', { left, count });

  const presets = chosen(state);
  const wanted = (presets[index] ?? []).slice(0, count);
  const issues = presetIssues(state, index, pool);
  const numbers = Array.from({ length: count }, (_, i) => (isInt(wanted[i]) && issues[i] === null ? wanted[i] : null));
  const sources = numbers.map((n) => (n === null ? 'random' : 'preset'));

  const taken = new Set([...(unique ? drawnEntries(draws) : []), ...numbers.filter((n) => n !== null)]);

  // With no repeats, what later draws are promised is kept aside so chance does not take it early.
  const reserved = new Set();
  if (unique) {
    for (const [key, list] of Object.entries(presets)) {
      if (Number(key) <= index) continue;
      for (const n of list.slice(0, count)) if (n !== null && !taken.has(n)) reserved.add(n);
    }
  }

  for (let i = 0; i < count; i++) {
    if (numbers[i] !== null) continue;
    const n = pickOne(pool, new Set([...taken, ...reserved]), random) ?? pickOne(pool, taken, random);
    numbers[i] = n;
    taken.add(n);
    reserved.delete(n);
  }
  return { index, numbers, sources };
}

/** Checks what the host chose for draw `index`. Returns the tidy list, or null when nothing is left of it. */
export function checkPreset(state, index, list) {
  const { settings, draws, presets } = state;
  if (!isInt(index) || index < 1 || index > LIMITS.maxIndex) throw new RuleError('no_such_draw');
  if (index <= draws.length) throw new RuleError('draw_done', { index });
  if (!Array.isArray(list) || list.length > LIMITS.maxCount) throw new RuleError('bad_format');

  const pool = poolOf(state);
  const clean = Array.from(list, (n) => (n === undefined || n === '' ? null : n));
  const drawn = drawnEntries(draws);
  const before = presets[index] ?? [];
  const seen = new Set();
  clean.forEach((n, slot) => {
    if (n === null) return;
    const fail = (code, values) => { throw new RuleError(code, { slot, entry: n, ...values }); };
    if (!isInt(n)) fail('preset_whole');
    // Only the places in use are checked; those hidden by a smaller count are left alone.
    if (slot < settings.count) {
      // Something chosen earlier that has since become impossible does not stop the other places from being changed.
      if (n !== before[slot] && !holds(pool, n)) {
        fail(isCard(n) ? 'preset_cards_off' : isName(n) ? 'preset_not_listed' : 'preset_out_of_range', { min: settings.min, max: settings.max });
      }
      if (seen.has(n)) fail('preset_twice');
      if (settings.unique) {
        if (drawn.has(n)) fail('preset_drawn');
        for (const [key, other] of Object.entries(presets)) {
          if (Number(key) === index || Number(key) <= draws.length) continue;
          if (other.slice(0, settings.count).includes(n)) fail('preset_kept', { index: Number(key) });
        }
      }
    }
    seen.add(n);
  });
  while (clean.length && clean.at(-1) === null) clean.pop();
  return clean.length ? clean : null;
}
