// The parts of the animation that can be checked without a graphics card.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fits, MOVES } from '../public/dancers.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem() {} }, configurable: true });
const { Sparks } = await import('../public/celebration.js');

// The same test as in the shader: which sparks are drawn at this moment
const shown = (sparks, now) => {
  const span = sparks.fields[3];
  const list = [];
  for (let i = 0; i < span.count; i++) {
    const t = now - span.getX(i);
    const age = t / span.getY(i);
    if (t >= 0 && age >= 0 && age <= 1) list.push(i);
  }
  return list;
};
const at = { x: 0, y: 0, z: 0 };
const white = { r: 1, g: 1, b: 1 };

test('after the stage is cleared, no spark of the last draw ever shows again', () => {
  const sparks = new Sparks(8);
  for (let i = 0; i < 6; i++) sparks.add(at, at, { born: 10 + i, life: 2, hue: white, size: 1 });
  assert.ok(shown(sparks, 12).length > 0);
  sparks.clear();
  for (const now of [0, 12, 60, 3600, 86400]) assert.deepEqual(shown(sparks, now), []);
  for (const v of sparks.fields[3].array) assert.ok(v >= 0);
  sparks.add(at, at, { born: 70, life: 2, hue: white, size: 1 });
  assert.deepEqual(shown(sparks, 71), [6]);
});

test('every dance step gives sensible numbers on every beat', () => {
  for (const [name, move] of Object.entries(MOVES)) {
    for (let b = 0; b < 40; b += 0.13) {
      for (const value of Object.values(move(b)).flat()) assert.ok(Number.isFinite(value) && Math.abs(value) < 100, `${name} at beat ${b}: ${value}`);
    }
  }
});

test('the dancers are only as large as the numbers and buttons allow', () => {
  const half = (s) => s * (232 * 0.42 / 258);
  const ball = { x: 300, y: 300, r: 100 };
  const size = fits(ball, 200, 600, 400);
  assert.ok(size > 100 && size < 400);
  const dx = ball.x - Math.min(Math.max(ball.x, 200 - half(size)), 200 + half(size));
  const dy = ball.y - Math.min(Math.max(ball.y, 600 - size * 1.14), 600);
  assert.ok(Math.hypot(dx, dy) >= ball.r - 1);
  assert.equal(fits({ left: 900, right: 1000, top: 0, bottom: 600 }, 200, 600, 300), 300, 'far away does not matter');
  assert.ok(fits({ left: 150, right: 250, top: 500, bottom: 700 }, 200, 600, 300) < 1, 'nobody stands on a button');
});
