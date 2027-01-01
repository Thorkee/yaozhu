import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARDS, cardOf, DECK, FIRST_NAME, isCard, isName } from '../public/cards.js';
import { learn, nameOf, speak } from '../public/entries.js';
import { LANGUAGES } from '../public/words.js';
import { checkPreset, checkPrizes, checkSettings, decide, defaultSettings, LIMITS, pickOne, poolOf, presetIssues, remaining, replaceNames } from '../server/draw.js';

const people = (...names) => names.map((name, i) => [FIRST_NAME + i, name]);
const make = ({ settings, ...over } = {}) => ({
  settings: { numbers: true, min: 1, max: 100, cards: false, names: false, count: 1, unique: true, ...settings },
  look: { presets: true }, draws: [], presets: {}, names: [], former: [], nextName: FIRST_NAME, ...over,
});
const past = (...lists) => lists.map((numbers, i) => ({ index: i + 1, numbers }));
const sorted = (list) => [...list].sort((a, b) => a - b);
const broken = (code, values) => (error) => { assert.equal(error.message, code); for (const [key, value] of Object.entries(values ?? {})) assert.equal(error.values[key], value, key); return true; };
const drawAll = (state, times) => { for (let n = 0; n < times; n++) state = { ...state, draws: [...state.draws, decide(state)] }; return state; };

test('a raffle from 1 to 100, nothing else in the ball, to begin with', () => {
  const state = make({ settings: defaultSettings() });
  assert.deepEqual([state.settings.min, state.settings.max, remaining(state)], [1, 100, 100]);
});

test('only what is switched on can come out', () => {
  const names = people('Ann', 'Bob', 'Cleo');
  const kinds = { numbers: (n) => n >= 1 && n <= 10, cards: isCard, names: isName };
  for (const on of [['numbers'], ['cards'], ['names'], ['numbers', 'cards'], ['cards', 'names'], ['numbers', 'cards', 'names']]) {
    const state = make({ settings: { numbers: false, max: 10, count: 3, unique: false, ...Object.fromEntries(on.map((k) => [k, true])) }, names });
    const seen = new Set();
    for (let i = 0; i < 400; i++) {
      for (const n of decide(state).numbers) {
        const kind = Object.keys(kinds).find((k) => kinds[k](n));
        assert.ok(on.includes(kind), `${n} came out of ${on}`);
        seen.add(kind);
      }
    }
    assert.deepEqual([...seen].sort(), [...on].sort());
  }
});

test('everything comes out exactly once until nothing is left', () => {
  const names = people('Ann', 'Bob', 'Cleo', 'Ann');
  const everything = sorted([...CARDS, 1, 2, 3, 4, 5, 6, ...names.map(([n]) => n)]);
  for (let i = 0; i < 60; i++) {
    const state = drawAll(make({ settings: { max: 6, cards: true, names: true }, names }), everything.length);
    assert.deepEqual(sorted(state.draws.flatMap((d) => d.numbers)), everything);
    assert.equal(remaining(state), 0);
    assert.throws(() => decide(state), broken('all_drawn'));
  }
});

test('a number, a card and a name all have the same chance', () => {
  const names = people('Ann', 'Bob', 'Cleo', 'Dan');
  const gone = new Set([3, 6, -1, -54, FIRST_NAME + 1]);
  const pool = poolOf(make({ settings: { max: 8, cards: true, names: true }, names }));
  const seen = new Map();
  const size = 54 + 8 + 4 - gone.size;
  for (let i = 0; i < size * 2000; i++) {
    const n = pickOne(pool, gone);
    seen.set(n, (seen.get(n) ?? 0) + 1);
  }
  assert.equal(seen.size, size);
  assert.ok([...gone].every((n) => !seen.has(n)));
  for (const [n, count] of seen) assert.ok(Math.abs(count - 2000) < 300, `${n} came ${count} times`);
});

test('pickOne reaches every entry that is not excluded, and no other', () => {
  const names = people('Ann', 'Bob', 'Cleo');
  const pool = poolOf(make({ settings: { min: 0, max: 9, cards: true, names: true }, names }));
  const excluded = new Set([0, 1, 5, 9, -2, -53, FIRST_NAME + 1, 77]);
  const got = Array.from({ length: 60 }, (_, k) => pickOne(pool, excluded, () => k));
  assert.deepEqual(got, [...CARDS.filter((n) => n !== -2 && n !== -53), 2, 3, 4, 6, 7, 8, FIRST_NAME, FIRST_NAME + 2]);
  assert.equal(pickOne(poolOf(make({ settings: { max: 2 } })), new Set([1, 2])), null);
});

test('a range of a million numbers is drawn from without writing it out', () => {
  const state = make({ settings: { min: 0, max: LIMITS.highest, count: 10 } });
  assert.equal(remaining(state), 1_000_000);
  assert.equal(new Set(decide(state).numbers).size, 10);
});

test('not enough left for a whole draw: nothing is drawn', () => {
  const state = make({ settings: { max: 4, count: 3 }, draws: past([1, 2]) });
  assert.throws(() => decide(state), broken('too_few', { left: 2, count: 3 }));
});

test('with repeats allowed, the same entry can win again', () => {
  const state = make({ settings: { max: 2, unique: false }, draws: past([1], [2]) });
  assert.equal(remaining(state), 2);
  const seen = new Set(Array.from({ length: 60 }, () => decide(state).numbers[0]));
  assert.deepEqual(sorted(seen), [1, 2]);
});

test('settings are checked', () => {
  const check = (change, count) => checkSettings({ ...defaultSettings(), ...change }, count);
  assert.throws(() => check({ min: 5, max: 5 }), broken('range_order'));
  assert.throws(() => check({ count: 11 }), broken('count_limits', { most: 10 }));
  assert.throws(() => check({ count: 0 }), broken('count_limits'));
  assert.throws(() => check({ min: 1.5 }), broken('whole_numbers'));
  assert.throws(() => check({ max: 1_000_000 }), broken('range_limits', { highest: 999_999 }));
  assert.throws(() => check({ numbers: false }), broken('pool_empty'));
  assert.throws(() => check({ numbers: false, names: true }, 0), broken('pool_empty'), 'names are on, but there are none');
  assert.equal(check({ numbers: false, names: true }, 2).names, true);
  assert.deepEqual(check({ unique: 1, extra: 'x' }), { ...defaultSettings(), unique: true });
});

test('a deck is 54 cards, and every entry has a name in both languages', () => {
  assert.equal(CARDS.length, DECK);
  assert.equal(CARDS.filter((n) => cardOf(n).red).length, 27);
  assert.ok(![0, -55, 1, -1.5, null, FIRST_NAME].some(isCard));
  learn([[FIRST_NAME + 900, 'Ann']]);
  const expected = { en: ['Ace of spades', 'King of hearts', 'Jack of clubs', 'King of diamonds', 'Black joker', 'Red joker', '7', 'Ann'], zh: ['黑桃A', '红桃K', '梅花J', '方块K', '小王', '大王', '7', 'Ann'] };
  for (const [lang, names] of Object.entries(expected)) {
    speak(LANGUAGES[lang]);
    assert.equal(new Set(CARDS.map(nameOf)).size, 54);
    assert.deepEqual([-1, -26, -37, -52, -53, -54, 7, FIRST_NAME + 900].map(nameOf), names);
  }
});

// ---------- The list of names ----------

test('names are tidied up, and the same name twice has two chances', () => {
  const state = { ...make(), ...replaceNames(make(), ['  Ann ', '', 'Bob\tB.', 'Ann', '   ']) };
  assert.deepEqual(state.names, [[FIRST_NAME, 'Ann'], [FIRST_NAME + 1, 'Bob B.'], [FIRST_NAME + 2, 'Ann']]);
  assert.throws(() => replaceNames(state, ['x'.repeat(41)]), broken('names_limit', { longest: 40 }));
  assert.throws(() => replaceNames(state, Array(2001).fill('x')), broken('names_limit', { most: 2000 }));
  assert.throws(() => replaceNames(state, [7]), broken('bad_format'));
  assert.deepEqual(checkPrizes([' Third prize ', '', 'Grand prize']), ['Third prize', 'Grand prize']);
});

test('editing the list keeps everybody who stays, and remembers who has already won', () => {
  let state = { ...make({ settings: { numbers: false, names: true } }), ...replaceNames(make(), ['Ann', 'Bob', 'Cleo', 'Dan']) };
  const [ann, bob, cleo, dan] = state.names.map(([n]) => n);
  state = { ...state, draws: past([bob]), presets: { 2: [cleo], 3: [dan] } };
  state = { ...state, ...replaceNames(state, ['Dan', 'Eve', 'Ann']) };
  assert.deepEqual(state.names, [[dan, 'Dan'], [FIRST_NAME + 4, 'Eve'], [ann, 'Ann']]);
  assert.deepEqual(state.former, [[bob, 'Bob']], 'only who has won, never who was merely chosen for later');
  assert.deepEqual(state.presets, { 2: [null], 3: [dan] });
  assert.equal(remaining(state), 3);
  state = { ...state, ...replaceNames(state, ['Bob', 'Ann']) };
  assert.notEqual(state.names[0][0], bob, 'a name that comes back is a new entry');
});

// ---------- Results chosen in advance ----------

test('a chosen result comes out in its own draw, and not before', () => {
  const names = people('Ann', 'Bob');
  const everything = sorted([...CARDS, 1, 2, 3, 4, 5, 6, ...names.map(([n]) => n)]);
  for (let i = 0; i < 80; i++) {
    const state = drawAll(make({ settings: { max: 6, cards: true, names: true }, names, presets: { 4: [3], 30: [-54], 50: [FIRST_NAME], 62: [-14] } }), 62);
    const got = state.draws.flatMap((d) => d.numbers);
    assert.deepEqual([got[3], got[29], got[49], got[61]], [3, -54, FIRST_NAME, -14]);
    assert.deepEqual(state.draws[3].sources, ['preset']);
    assert.deepEqual(sorted(got), everything);
  }
});

test('switched off, nothing that was chosen has any effect', () => {
  const state = make({ settings: { max: 50 }, presets: { 1: [7], 2: [8] }, look: { presets: false } });
  assert.deepEqual(presetIssues(state, 1), []);
  const seen = new Map();
  for (let i = 0; i < 5000; i++) {
    const { numbers: [n], sources: [source] } = decide(state);
    assert.equal(source, 'random');
    seen.set(n, (seen.get(n) ?? 0) + 1);
  }
  assert.equal(seen.size, 50, 'not even 8, which was kept for draw 2');
  for (const [n, count] of seen) assert.ok(Math.abs(count - 100) < 60, `${n} came ${count} times`);
});

test('in a draw of several, a chosen one keeps its place and the others are random', () => {
  for (let i = 0; i < 300; i++) {
    const { numbers } = decide(make({ settings: { max: 6, count: 5 }, presets: { 1: [null, 4, null, 2] } }));
    assert.deepEqual([numbers[1], numbers[3]], [4, 2]);
    assert.equal(new Set(numbers).size, 5);
  }
});

test('what is kept for later is only used when there is nothing else', () => {
  const { numbers } = decide(make({ settings: { max: 3 }, draws: past([1]), presets: { 3: [2], 5: [3] } }));
  assert.ok([2, 3].includes(numbers[0]));
});

test('a choice that has become impossible turns random and says why', () => {
  const state = make({ settings: { max: 10, count: 6 }, draws: past([5]), presets: { 2: [88, 5, 7, 7, -3, FIRST_NAME] } });
  assert.deepEqual(presetIssues(state, 2), ['range', 'drawn', null, 'repeat', 'cards', 'names']);
  const { numbers, sources } = decide(state);
  assert.equal(numbers[2], 7);
  assert.deepEqual(sources, ['random', 'random', 'preset', 'random', 'random', 'random']);
  assert.ok(numbers.every((n) => n >= 1 && n <= 10 && n !== 5));
});

test('choices are checked when they are saved', () => {
  const state = make({ settings: { cards: true, names: true }, names: people('Ann'), draws: past([9]), presets: { 5: [20] } });
  assert.deepEqual(checkPreset(state, 2, [null, 7, null]), [null, 7]);
  assert.deepEqual(checkPreset(state, 2, [FIRST_NAME]), [FIRST_NAME]);
  assert.equal(checkPreset(state, 2, [null]), null);
  assert.throws(() => checkPreset(state, 1, [3]), broken('draw_done', { index: 1 }));
  assert.throws(() => checkPreset(state, 2, [101]), broken('preset_out_of_range', { entry: 101, min: 1, max: 100 }));
  assert.throws(() => checkPreset(state, 2, [FIRST_NAME + 5]), broken('preset_not_listed'));
  assert.throws(() => checkPreset(state, 2, [9]), broken('preset_drawn', { entry: 9 }));
  assert.throws(() => checkPreset(state, 2, [20]), broken('preset_kept', { index: 5 }));
  assert.throws(() => checkPreset(state, 2, ['7']), broken('preset_whole'));
  assert.throws(() => checkPreset(state, 0, [7]), broken('no_such_draw'));
  const two = make({ settings: { count: 2, unique: false } });
  assert.throws(() => checkPreset(two, 1, [3, 3]), broken('preset_twice', { slot: 1 }));
  assert.throws(() => checkPreset(two, 1, [-3]), broken('preset_cards_off'));
  const off = make({ settings: { count: 2 }, presets: { 1: [-54] } });
  assert.deepEqual(checkPreset(off, 1, [-54, 66]), [-54, 66], 'one that is stuck does not block the others');
});
