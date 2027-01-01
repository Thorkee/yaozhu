// A dancing couple: big heads on small drawn bodies, like two stickers that can dance. The heads are drawn too, or cut from
// photos the host has added. They sway while nothing happens, bob to the drums, hold their cheeks while everybody waits, and dance for the winner.

import { atLightness, lightnessOf } from './color.js';
import { drawHead } from './faces.js';

const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, k) => a + (b - a) * k;
const { sin, cos, abs, PI } = Math;

const TALL = 258; // their own unit of height: the feet are at 0, up is negative
const WIDE = 232;
const SKY = 92; // room above the head for jumping
const EDGE = 4.2; // the white edge of the sticker

// ---------- Steps: b counts beats. The dancer on the right is the mirror image of the one on the left ----------
// Arms are measured from hanging straight down, positive outwards and up; the second number bends the forearm further. inner is the hand towards the middle of the stage.

const REST = { lift: 0, down: 0, lean: 0, hip: 0, squash: 0, head: 0, nod: 0, turn: 0, inner: [0.32, -0.5], outer: [0.32, -0.5], kickIn: 0, kickOut: 0, flare: 0, front: 0 };

export const MOVES = {
  /** Nothing going on: swaying slowly, as if to a song. */
  sway: (b) => ({
    lean: 0.045 * sin(b * PI / 2), hip: 3 * sin(b * PI / 2), head: 0.09 * sin(b * PI / 2 - 0.5), nod: 2 * abs(sin(b * PI / 2)),
    squash: 0.018 * sin(b * PI), inner: [0.42 + 0.06 * sin(b * PI), -0.7], outer: [0.5 + 0.06 * cos(b * PI), 0.5],
  }),
  /** A wave now and then. */
  wave: (b) => ({
    lean: 0.05 * sin(b * PI / 2), head: 0.12 + 0.05 * sin(b * PI), squash: 0.02 * sin(b * PI),
    inner: [0.4, -0.7], outer: [1.75, 0.95 + 0.5 * sin(b * TAU)],
  }),
  /** Bobbing to the drums, one fist up after the other. */
  bop: (b) => ({
    down: 12 * abs(sin(b * PI)), lean: 0.07 * sin(b * PI), hip: 6 * sin(b * PI), head: -0.12 * sin(b * PI), nod: 6 * abs(cos(b * PI)),
    inner: [0.9 + 0.5 * sin(b * PI), 1.5], outer: [0.9 - 0.5 * sin(b * PI), 1.5], flare: 6 * abs(sin(b * PI)),
  }),
  /** Waiting for the number: hands on the cheeks, trembling. */
  nervous: (b) => ({
    down: 9, lean: 0.11, head: 0.1, nod: 5 + 1.2 * sin(b * TAU * 2.3), hip: 1.6 * sin(b * TAU * 2.6),
    inner: [2.36, 0.92], outer: [2.36, 0.92], front: 1, squash: 0.02,
  }),
  /** The winner is here: a jump into the air. */
  hooray: (b) => {
    const t = clamp(b / 1.5);
    const up = sin(t * PI);
    return { lift: 46 * up, squash: -0.09 * up, inner: [2.55, 0.25 * sin(b * 18)], outer: [2.55, -0.25 * sin(b * 18)], kickIn: 16 * up, kickOut: 16 * up, flare: 16 * up, head: 0.16 * sin(b * 9) };
  },
  /** The floss: hips to one side, both hands to the other. */
  floss: (b) => {
    const s = sin(b * PI);
    return { hip: 15 * s, lean: -0.07 * s, head: 0.14 * s, down: 5 * abs(s), inner: [0.15 - 1.05 * s, 0], outer: [0.15 + 1.05 * s, 0], flare: 5 };
  },
  /** Noodle arms, waving joint by joint above the head. */
  noodle: (b) => ({
    hip: 9 * sin(b * PI), lean: 0.1 * sin(b * PI), head: -0.2 * sin(b * PI), lift: 7 * abs(sin(b * PI)), squash: 0.03 * cos(b * TAU),
    inner: [2.1 + 0.45 * sin(b * PI), 0.9 * sin(b * PI + 1.2)], outer: [2.1 - 0.45 * sin(b * PI), -0.9 * sin(b * PI + 1.2)],
  }),
  /** The chicken: flapping elbows, lower and lower. */
  chicken: (b) => {
    const flap = sin(b * TAU);
    return { down: 10 + 9 * sin(b * PI / 2) ** 2, hip: 7 * sin(b * PI / 2), head: 0.13 * sin(b * PI), nod: 5 * flap, inner: [1.15 + 0.42 * flap, 2.05], outer: [1.15 + 0.42 * flap, 2.05], flare: 7 };
  },
  /** Disco: one hand on the hip, the other pointing up and down. */
  disco: (b) => {
    const s = sin(b * PI / 2);
    const k = clamp(s * 2.4 + 0.5);
    return { hip: -11 * (k - 0.5) * 2, lean: 0.07 * (k - 0.5) * 2, head: 0.15 * (k - 0.5) * 2, down: 4 + 4 * cos(b * TAU), inner: [0.95, -1.75], outer: [mix(0.5, 2.5, k), 0], kickOut: 8 * (1 - k), flare: 4 };
  },
  /** Kicks. */
  kick: (b) => {
    const s = sin(b * PI);
    return { lift: 9 * abs(s), lean: 0.1 * s, head: -0.14 * s, kickIn: 24 * Math.max(s, 0), kickOut: 24 * Math.max(-s, 0), inner: [1.35, 0.5 * s], outer: [1.35, -0.5 * s], flare: 11 * abs(s) };
  },
  /** A turn, flat as a piece of paper. */
  spin: (b) => {
    const t = clamp((b % 4) / 2.6);
    const e = t * t * (3 - 2 * t);
    return { turn: e * TAU, lift: 20 * sin(t * PI), inner: [1.5, 0.3], outer: [1.5, 0.3], flare: 18 * sin(t * PI), head: 0.08 * sin(b * PI), down: t >= 1 ? 6 * abs(sin(b * PI)) : 0 };
  },
};
const PARTY = ['floss', 'noodle', 'spin', 'chicken', 'disco', 'kick'];
// The face for each dance. Where nothing is written it is the smile.
const FACES = {
  gown: { floss: 'pout', spin: 'cool', chicken: 'laugh', disco: 'cool', kick: 'pout' },
  suit: { hooray: 'laugh', floss: 'pout', noodle: 'laugh', spin: 'cool', chicken: 'pout', disco: 'cool', kick: 'laugh' },
};

// ---------- One dancer ----------

class Doll {
  /** person: { wear: 'gown' or 'suit', skin, hair }. heads: one for each mood. colors: { ribbon, shade }. */
  constructor(person, side, heads, colors) {
    Object.assign(this, person, colors);
    this.side = side; // -1 stands on the left, 1 on the right
    this.heads = heads;
    this.el = Object.assign(document.createElement('canvas'), { className: 'doll' });
    this.g = this.el.getContext('2d');
    this.pose = flat(REST);
    this.speed = Object.fromEntries(Object.keys(this.pose).map((k) => [k, 0]));
    this.hem = 0; // skirt and veil follow half a beat behind
    this.hemSpeed = 0;
    this.face = 'smile';
    this.spot = null;
  }

  /** Every joint hangs on a spring, so one step runs into the next by itself, with a little wobble. */
  follow(want, dt) {
    const target = flat({ ...REST, ...want });
    for (const key in this.pose) {
      if (key === 'turn') { this.pose.turn = target.turn; continue; }
      this.speed[key] += ((target[key] - this.pose[key]) * 420 - this.speed[key] * 27) * dt;
      this.pose[key] += this.speed[key] * dt;
    }
    const drift = this.pose.hip * 1.5 + this.pose.lean * 60;
    this.hemSpeed += ((drift - this.hem) * 90 - this.hemSpeed * 7) * dt;
    this.hem += this.hemSpeed * dt;
  }

  draw(scale, clock) {
    const { g, el, pose: p } = this;
    const { width, height } = el;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width, height);
    // The shadow on the floor, fainter the higher the jump
    const ground = height - 7 * scale;
    g.setTransform(scale, 0, 0, scale, width / 2, ground);
    const high = clamp(p.lift / 60);
    g.fillStyle = `${this.shade}${Math.round((0.36 - high * 0.2) * 255).toString(16).padStart(2, '0')}`;
    g.beginPath();
    g.ellipse(p.hip * 0.4, 0, (this.wear === 'gown' ? 70 : 40) * (1 - high * 0.35), 6.5 * (1 - high * 0.35), 0, 0, TAU);
    g.fill();

    // The one on the right is a mirror image, so the two move as a pair. Faces are never mirrored: they are turned back when drawn
    const flip = -this.side;
    const paper = cos(p.turn);
    const thin = Math.sign(paper || 1) * Math.max(abs(paper), 0.04);
    g.translate(0, -p.lift);
    g.rotate(p.lean * flip);
    g.scale(flip * thin * (1 + p.squash * 0.7), 1 - p.squash);
    g.lineCap = g.lineJoin = 'round';
    for (const edge of [true, false]) {
      this.edge = edge;
      if (this.wear === 'gown') this.gown(p, clock, flip); else this.suit(p, flip);
    }
  }

  // ---------- Brushes: first a white edge around everything, then the figure itself ----------

  fill(path, color) {
    const { g } = this;
    if (this.edge) { g.strokeStyle = '#fff'; g.lineWidth = EDGE * 2; g.stroke(path); } else { g.fillStyle = color; g.fill(path); }
  }

  /** Details on the figure only, without an edge. */
  ink(path, color, width) {
    if (this.edge) return;
    const { g } = this;
    if (width) { g.strokeStyle = color; g.lineWidth = width; g.stroke(path); } else { g.fillStyle = color; g.fill(path); }
  }

  /** Arms and legs like rubber hose. */
  tube(a, b, c, color, width) {
    const path = new Path2D();
    path.moveTo(a[0], a[1]);
    // A curve does not pass through its control point: push it out so the elbow ends up in the right place
    path.quadraticCurveTo(b[0] * 1.5 - (a[0] + c[0]) * 0.25, b[1] * 1.5 - (a[1] + c[1]) * 0.25, c[0], c[1]);
    const { g } = this;
    g.strokeStyle = this.edge ? '#fff' : color;
    g.lineWidth = width + (this.edge ? EDGE * 2 : 0);
    g.stroke(path);
  }

  reach(s, x, y, a, b, upper, lower) {
    const shoulder = [x, y];
    const elbow = [x + s * sin(a) * upper, y + cos(a) * upper];
    const hand = [elbow[0] + s * sin(a + b) * lower, elbow[1] + cos(a + b) * lower];
    return { shoulder, elbow, hand, angle: a + b };
  }

  hand({ hand: [x, y], angle }, s, size) {
    const { skin } = this;
    this.fill(circle(x, y, size), skin);
    this.fill(circle(x - s * cos(angle) * size * 0.75, y + sin(angle) * size * 0.75, size * 0.42), skin); // the thumb
  }

  /** Moves to the neck. The body can squash and stretch, the head always keeps its size. */
  neck(x, y, p) {
    this.g.translate(x, y + p.nod * 0.5);
    this.g.scale(1 / (1 + p.squash * 0.7), 1 / (1 - p.squash));
    this.g.rotate(p.head);
  }

  head(x, y, p, flip) {
    const { g } = this;
    const spec = this.heads[this.face] ?? this.heads.smile;
    g.save();
    this.neck(x, y, p);
    g.scale(flip, 1); // a face is never mirrored
    g.scale(spec.unit, spec.unit);
    g.drawImage(this.edge ? spec.edge : spec.image, -spec.x - (this.edge ? spec.pad : 0), -spec.y - (this.edge ? spec.pad : 0));
    g.restore();
  }

  // ---------- Suit: black, with a bow tie and a bouquet in hand ----------

  suit(p, flip) {
    const hipY = -58 + p.down;
    const x = p.hip;
    const air = clamp(p.lift / 30);
    const black = '#22232b';
    for (const [s, kick] of [[1, p.kickIn], [-1, p.kickOut]]) {
      const foot = [s * (15 + kick * 0.9), -6 - kick * 0.85 + air * 3];
      const knee = [(x + s * 11 + foot[0]) / 2 + s * (p.down * 0.75 + kick * 0.1), (hipY + foot[1]) / 2];
      this.tube([x + s * 11, hipY], knee, foot, '#1a1b22', 21);
      const shoe = new Path2D();
      shoe.ellipse(foot[0] + s * 5, foot[1] + 2.5, 14, 6.6, -s * kick * 0.02, 0, TAU);
      this.fill(shoe, '#0d0d12');
      this.ink(ellipse(foot[0] + s * 8, foot[1] - 0.5, 5, 1.6), '#6d7080');
    }

    const top = -116 + p.down;
    const lx = x * 0.55; // the shoulders move less than the hips
    const jacket = new Path2D(`M${lx - 15} ${top - 3} C${lx - 32} ${top} ${lx - 38} ${top + 8} ${lx - 37} ${top + 20} C${lx - 34} ${top + 38} ${x - 30} ${hipY - 12} ${x - 32} ${hipY + 9} Q${x} ${hipY + 15} ${x + 32} ${hipY + 9} C${x + 30} ${hipY - 12} ${lx + 34} ${top + 38} ${lx + 37} ${top + 20} C${lx + 38} ${top + 8} ${lx + 32} ${top} ${lx + 15} ${top - 3} Z`);
    this.fill(jacket, black);
    const neck = new Path2D(`M${lx - 10} ${top - 18} L${lx + 10} ${top - 18} L${lx + 12} ${top} L${lx - 12} ${top} Z`);
    this.fill(neck, atLightness(this.skin, lightnessOf(this.skin) * 0.88));
    if (!this.edge) {
      const wx = mix(lx, x, 0.5);
      this.ink(new Path2D(`M${lx - 15} ${top - 4} L${lx + 15} ${top - 4} L${wx} ${top + 34} Z`), '#fff');
      this.ink(new Path2D(`M${lx - 15} ${top - 5} L${lx - 21} ${top + 4} L${lx - 15} ${top + 13} L${wx - 1} ${top + 36} L${lx - 9} ${top + 8} Z`), '#3b3d49');
      this.ink(new Path2D(`M${lx + 15} ${top - 5} L${lx + 21} ${top + 4} L${lx + 15} ${top + 13} L${wx + 1} ${top + 36} L${lx + 9} ${top + 8} Z`), '#3b3d49');
      this.ink(new Path2D(`M${wx} ${top + 36} Q${wx + 2} ${hipY - 6} ${x - 3} ${hipY + 12}`), '#0f1016', 1.6);
      for (const dy of [41, 50]) this.ink(circle(mix(lx, x, 0.7) + 4, top + dy, 1.9), '#0b0b10');
      // Bow tie
      this.ink(new Path2D(`M${lx} ${top + 3} L${lx - 12} ${top - 3} Q${lx - 14} ${top + 3} ${lx - 12} ${top + 10} Z M${lx} ${top + 3} L${lx + 12} ${top - 3} Q${lx + 14} ${top + 3} ${lx + 12} ${top + 10} Z`), '#0b0b10');
      this.ink(circle(lx, top + 3.4, 3.1), '#2c2d38');
      // A white flower on a ribbon
      const fx = lx - 23;
      const fy = top + 19;
      this.ink(new Path2D(`M${fx - 1} ${fy} L${fx - 7} ${fy + 17} L${fx - 2} ${fy + 14} L${fx + 1} ${fy + 18} L${fx + 2} ${fy} Z`), this.ribbon);
      this.ink(circle(fx, fy, 6.4), this.ribbon);
      for (let i = 0; i < 5; i++) this.ink(circle(fx + cos(i * 1.257) * 3, fy + sin(i * 1.257) * 3, 2.5), '#fff6ea');
      this.ink(circle(fx, fy, 1.7), '#ffc247');
    }

    const arms = [[1, p.innerA, p.innerB], [-1, p.outerA, p.outerB]].map(([s, a, b]) => [s, this.reach(s, lx + s * 31, top + 15, a, b, 27, 27)]);
    const flowers = ({ hand, angle }) => this.bouquet(hand[0] - sin(angle) * 8, hand[1] + cos(angle) * 8, (angle - PI) * 0.45);
    const drawArms = () => arms.forEach(([s, arm]) => {
      const { shoulder, elbow, hand, angle } = arm;
      const cuff = [hand[0] - s * sin(angle) * 5, hand[1] - cos(angle) * 5];
      this.tube(shoulder, elbow, hand, '#fff', 13);
      this.tube(shoulder, [elbow[0], elbow[1]], cuff, s > 0 ? '#2b2c36' : '#272831', 17);
      this.hand({ hand: [hand[0] + s * sin(angle) * 4, hand[1] + cos(angle) * 4], angle }, s, 8);
      if (s < 0 && p.front < 0.5) flowers(arm);
    });
    if (p.front < 0.5) drawArms();
    else flowers(arms[1][1]); // with both hands on the cheeks, the bouquet goes behind the head
    this.head(lx, top - 9, p, flip);
    if (p.front >= 0.5) drawArms();
  }

  bouquet(x, y, turn) {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(clamp(turn, -1.2, 1.2));
    this.tube([0, 9], [0, 2], [0, -6], '#5b8f3f', 6);
    for (let i = 0; i < 9; i++) {
      const a = -PI / 2 + (i - 4) * 0.46;
      const leaf = new Path2D();
      leaf.ellipse(cos(a) * 17, -13 + sin(a) * 15, 9, 3.8, a, 0, TAU);
      this.fill(leaf, i % 2 ? '#7fb356' : '#5b9642');
    }
    for (const [fx, fy, r] of [[-11, -12, 7.5], [10, -13, 7.5], [-5, -22, 7.5], [6, -23, 7], [0, -13, 8.2]]) {
      this.fill(circle(fx, fy, r), '#fff8ec');
      this.ink(new Path2D(`M${fx - r * 0.45} ${fy} a${r * 0.45} ${r * 0.45} 0 1 1 ${r * 0.5} ${r * 0.45} M${fx - r * 0.1} ${fy + 0.6} a${r * 0.2} ${r * 0.2} 0 1 1 ${r * 0.25} 0`), '#e6c9a0', 1.1);
    }
    g.restore();
  }

  // ---------- Gown: a wide skirt, a veil and pearls ----------

  gown(p, clock, flip) {
    const { g, hem } = this;
    const x = p.hip;
    const waist = -84 + p.down;
    const top = -110 + p.down;
    const lx = x * 0.5;
    const air = clamp(p.lift / 24);
    const { skin, ribbon } = this;
    const headY = top - 12;

    // The veil comes last, half a beat behind the body
    if (!this.edge) {
      const vx = lx - hem * 0.55;
      const veil = new Path2D(`M${lx - 22} ${headY - 92} C${lx - 74} ${headY - 62} ${vx - 76} ${headY + 20} ${vx - 66} ${headY + 88} Q${vx - 40} ${headY + 98 + 4 * sin(clock * 3)} ${vx - 14} ${headY + 82} L${vx + 20} ${headY + 82} Q${vx + 46} ${headY + 94 - 4 * sin(clock * 3)} ${vx + 62} ${headY + 74} C${vx + 68} ${headY + 10} ${lx + 66} ${headY - 62} ${lx + 22} ${headY - 92} Z`);
      const sheer = g.createLinearGradient(0, headY - 90, 0, headY + 95);
      sheer.addColorStop(0, '#fffffff2');
      sheer.addColorStop(1, '#ffffffa6');
      this.ink(veil, sheer);
      this.ink(veil, '#ffffffd9', 1.6);
    }

    for (const s of [1, -1]) {
      // The shoes only show in a jump
      const kick = s > 0 ? p.kickIn : p.kickOut;
      const fx = s * (13 + kick * 0.6);
      const fy = -5 + air * 11 - kick * 0.3;
      this.tube([fx, -26], [fx, -16], [fx, fy], skin, 8);
      this.fill(new Path2D(`M${fx - 7} ${fy - 2} Q${fx} ${fy - 5} ${fx + 7} ${fy - 2} L${fx + 8} ${fy + 4} Q${fx} ${fy + 7} ${fx - 8} ${fy + 4} Z`), ribbon);
    }

    const tier = (y0, half0, y1, half1, shift, waves, color, shade) => {
      const path = new Path2D();
      path.moveTo(x - half0, y0);
      path.bezierCurveTo(x - half0 - 12, y0 + (y1 - y0) * 0.28, shift - half1 - 1, y0 + (y1 - y0) * 0.55, shift - half1, y1);
      for (let i = 0; i < waves; i++) {
        const a = shift - half1 + (2 * half1 * i) / waves;
        const b = shift - half1 + (2 * half1 * (i + 1)) / waves;
        const dip = 6 + 2 * sin(clock * 5 + i * 1.7) * clamp(abs(this.hemSpeed) / 60, 0.15, 1);
        path.quadraticCurveTo((a + b) / 2, y1 + dip, b, y1);
      }
      path.bezierCurveTo(shift + half1 + 1, y0 + (y1 - y0) * 0.55, x + half0 + 12, y0 + (y1 - y0) * 0.28, x + half0, y0);
      path.closePath();
      this.fill(path, color);
      for (let i = 1; i < waves; i++) {
        const k = (2 * i) / waves - 1;
        this.ink(new Path2D(`M${x + k * half0 * 0.8} ${y0 + 5} Q${mix(x, shift, 0.5) + k * half1 * 0.78} ${mix(y0, y1, 0.5)} ${shift + k * half1} ${y1 - 1}`), shade, 1.5);
      }
    };
    const silk = g.createLinearGradient(0, waist, 0, 0);
    silk.addColorStop(0, '#ffffff');
    silk.addColorStop(0.6, '#fbf3f4');
    silk.addColorStop(1, '#ecd9df');
    const wide = 68 + p.flare + p.down * 0.5;
    tier(waist, 16, -7 + air * 2, wide, hem, 8, silk, '#dcc5cd');
    if (!this.edge) {
      // Little sparkles on the skirt
      for (let i = 0; i < 16; i++) {
        const k = ((i * 0.7549) % 1) * 2 - 1;
        const t = 0.6 + ((i * 0.5698) % 1) * 0.32;
        this.ink(circle(mix(x, hem, t) + k * wide * t * 0.9, mix(waist, -7, t), 0.9 + 0.7 * abs(sin(clock * 2.4 + i * 2))), i % 3 ? '#ffffff' : '#f3c9a6');
      }
    }
    const upper = g.createLinearGradient(0, waist, 0, waist + 44);
    upper.addColorStop(0, '#ffffff');
    upper.addColorStop(1, '#f6e9ec');
    tier(waist, 15, waist + 36 - p.down * 0.3, 42 + p.flare * 0.8, mix(x, hem, 0.55), 6, upper, '#e4d0d7');

    // Shoulders, neck, bodice
    this.fill(new Path2D(`M${lx - 9} ${top - 20} L${lx + 9} ${top - 20} L${lx + 10} ${top - 8} Q${lx + 27} ${top - 6} ${lx + 27} ${top + 6} L${lx + 20} ${top + 14} L${lx - 20} ${top + 14} L${lx - 27} ${top + 6} Q${lx - 27} ${top - 6} ${lx - 10} ${top - 8} Z`), skin);
    this.fill(new Path2D(`M${lx - 23} ${top + 2} Q${lx - 11} ${top - 5} ${lx} ${top + 3} Q${lx + 11} ${top - 5} ${lx + 23} ${top + 2} Q${lx + 22} ${top + 16} ${x + 16} ${waist + 3} L${x - 16} ${waist + 3} Q${lx - 22} ${top + 16} ${lx - 23} ${top + 2} Z`), '#ffffff');
    if (!this.edge) {
      this.ink(new Path2D(`M${lx} ${top + 4} L${x} ${waist}`), '#eadbe0', 1.4);
      this.ink(new Path2D(`M${x - 16} ${waist} Q${x} ${waist + 4} ${x + 16} ${waist}`), ribbon, 4.4); // the sash
      this.ink(new Path2D(`M${x} ${waist + 2} q-11 -8 -11 0 q0 7 11 0 q11 -8 11 0 q0 7 -11 0 Z`), ribbon);
      for (let i = 0; i < 9; i++) {
        const a = PI * (0.14 + (0.72 * i) / 8);
        this.ink(circle(lx + cos(a) * 13.5, top - 12 + sin(a) * 9, 1.9), '#fffdf8');
      }
    }

    const arms = [[1, p.innerA, p.innerB], [-1, p.outerA, p.outerB]].map(([s, a, b]) => [s, this.reach(s, lx + s * 23, top + 2, a, b, 25, 26)]);
    const drawArms = () => arms.forEach(([s, arm]) => {
      const { shoulder, elbow, hand, angle } = arm;
      this.tube(shoulder, elbow, hand, skin, 11);
      if (!this.edge) {
        const glove = new Path2D();
        glove.moveTo(mix(elbow[0], hand[0], 0.12), mix(elbow[1], hand[1], 0.12));
        glove.lineTo(hand[0], hand[1]);
        this.ink(glove, '#ffffffc4', 11.6);
      }
      this.hand({ hand: [hand[0] + s * sin(angle) * 3, hand[1] + cos(angle) * 3], angle }, s, 6.8);
    });
    if (p.front < 0.5) drawArms();
    this.head(lx, headY, p, flip);
    // White flowers in the hair
    if (!this.edge) {
      g.save();
      this.neck(lx, headY, p);
      for (const [fx, fy, r] of [[-38, -93, 6.4], [-44, -80, 5.2], [-28, -103, 5.2]]) {
        for (let i = 0; i < 5; i++) this.ink(circle(fx + cos(i * 1.257) * r * 0.62, fy + sin(i * 1.257) * r * 0.62, r * 0.52), '#ffffff');
        this.ink(circle(fx, fy, r * 0.34), '#ffc247');
      }
      g.restore();
    }
    if (p.front >= 0.5) drawArms();
  }
}

const circle = (x, y, r) => ellipse(x, y, r, r);
function ellipse(x, y, rx, ry) {
  const path = new Path2D();
  path.ellipse(x, y, Math.max(rx, 0), Math.max(ry, 0), 0, 0, TAU);
  return path;
}
const flat = ({ inner, outer, ...rest }) => ({ ...rest, innerA: inner[0], innerB: inner[1], outerA: outer[0], outerB: outer[1] });

const MOODS = ['smile', 'pout', 'laugh', 'cool'];
const HEAD = 137; // how tall a head is, hair included

/** A photo the host has added: one picture for every mood, its lower edge is the chin. */
async function photoHead(id) {
  const image = new Image();
  image.src = `/faces/${id}`;
  await image.decode();
  return { image, x: image.width / 2, y: image.height, unit: HEAD / image.height };
}

function withEdge(spec) {
  const { image } = spec;
  // The white edge of a head: its outline pushed out in every direction and filled with white, once
  const out = (EDGE / spec.unit);
  const pad = Math.ceil(out) + 2;
  const edge = Object.assign(document.createElement('canvas'), { width: image.width + pad * 2, height: image.height + pad * 2 });
  const g = edge.getContext('2d');
  for (let i = 0; i < 40; i++) g.drawImage(image, pad + cos((i / 40) * TAU) * out, pad + sin((i / 40) * TAU) * out);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#fff';
  g.fillRect(0, 0, edge.width, edge.height);
  return { ...spec, image, edge, pad };
}

// ---------- The two of them ----------

export class Couple {
  /** box: the layer they live in. room(mood): the page says where they can stand and what they must not cover. people: see look.js on the server. */
  constructor(box, room, { calm, people, ribbon, shade }) {
    Object.assign(this, { box, room, calm, people, colors: { ribbon, shade } });
    this.beat = 0;
    this.mood = 'idle';
    this.since = 0; // beats since this mood began
    this.clock = 0;
    this.pace = 1.25; // beats per second
    this.last = 0;
    this.tick = this.tick.bind(this);
  }

  async load() {
    this.dolls = await Promise.all(this.people.map(async (person, i) => {
      // Without its photo a head is simply drawn
      const photo = person.face && await photoHead(person.face).then(withEdge).catch(() => null);
      const heads = photo ? { smile: photo } : Object.fromEntries(MOODS.map((mood) => [mood, withEdge(drawHead(person, mood))]));
      return new Doll(person, i ? 1 : -1, heads, this.colors);
    }));
    this.box.append(...this.dolls.map((d) => d.el));
    this.place();
    addEventListener('resize', () => { clearTimeout(this.soon); this.soon = setTimeout(() => this.place(), 60); });
    requestAnimationFrame(this.tick);
  }

  /** Another mood: idle, roll while the balls fly, hold while everybody waits, party. */
  feel(mood) {
    if (!this.dolls || this.mood === mood) return;
    this.mood = mood;
    this.since = 0;
    for (const doll of this.dolls) this.wear(doll, mood === 'party' ? 'hooray' : '');
    this.place();
    if (this.calm) this.still();
  }

  wear(doll, move) {
    doll.face = FACES[doll.wear][move] ?? 'smile';
  }

  /** Another ball is out: a small hop. */
  hop() {
    for (const doll of this.dolls ?? []) doll.speed.lift += 260;
  }

  /** Finds an open spot for each, as large as it will go. Where there is too little room they stay away. */
  place() {
    if (!this.dolls) return;
    const { most, least, floors, blocks, across } = this.room(this.mood);
    const dpr = Math.min(devicePixelRatio, 2);
    const spots = this.dolls.map((doll) => {
      let best = null;
      for (const floor of floors) {
        for (const reach of across) {
          const x = doll.side < 0 ? reach : innerWidth - reach;
          let size = Math.min(most, (Math.min(x, innerWidth - x) - 2) / (WIDE * 0.5 / TALL));
          for (const b of blocks) size = Math.min(size, fits(b, x, floor, size));
          if (size >= least && size > (best?.size ?? 0) + 6) best = { x, floor, size };
        }
      }
      return best;
    });
    // Both the same height. If one does not fit, neither comes out
    const size = spots.every(Boolean) ? Math.min(...spots.map((s) => s.size)) : 0;
    this.dolls.forEach((doll, i) => {
      const { el } = doll;
      const best = size ? { ...spots[i], size } : null;
      if (best) {
        const scale = best.size / TALL;
        if (doll.scale !== scale || doll.dpr !== dpr) {
          doll.scale = scale;
          doll.dpr = dpr;
          el.width = Math.round(WIDE * 1.3 * scale * dpr); // the arms reach further than the body
          el.height = Math.round((TALL + SKY) * scale * dpr);
          el.style.width = `${el.width / dpr}px`;
          el.style.height = `${el.height / dpr}px`;
          doll.draw(scale * dpr, this.clock); // a new size empties the canvas: draw at once, or it would flicker
        }
        el.style.left = `${best.x - el.width / dpr / 2}px`;
        el.style.top = `${best.floor - el.height / dpr + 7 * scale}px`;
      }
      el.classList.toggle('here', Boolean(best));
      doll.spot = best;
    });
    if (this.calm) this.still();
  }

  dance(doll) {
    const b = this.beat;
    const mate = doll.side > 0 ? 1 : 0;
    if (this.mood === 'party') {
      if (this.since < 1.5) { this.wear(doll, 'hooray'); return MOVES.hooray(this.since); }
      const t = this.since - 1.5;
      const which = PARTY[Math.floor(t / 8) % PARTY.length];
      this.wear(doll, which);
      return MOVES[which](which === 'spin' ? t % 8 : t);
    }
    if (this.mood === 'roll') return MOVES.bop(b);
    if (this.mood === 'hold') return MOVES.nervous(b);
    // Every so often a wave, in turns
    const round = b % 32;
    const from = 12 + mate * 12;
    return round > from && round < from + 5 ? MOVES.wave(b) : MOVES.sway(b + mate);
  }

  /** For reduced motion: one pose, no movement. */
  still() {
    for (const doll of this.dolls) {
      const want = this.mood === 'party' ? { inner: [2.4, 0.2], outer: [2.4, 0.2] } : this.mood === 'hold' ? MOVES.nervous(0) : {};
      doll.pose = flat({ ...REST, ...want });
      if (doll.spot) doll.draw(doll.scale * doll.dpr, 0);
    }
  }

  tick(now) {
    requestAnimationFrame(this.tick);
    if (this.calm) return;
    // 30 pictures a second are enough while nothing happens, and kind to phone batteries
    const gap = now - this.last;
    if (this.mood === 'idle' && gap < 30) return;
    this.last = now;
    if (!this.dolls.some((d) => d.spot)) return;
    const dt = Math.min(gap / 1000, 0.05);
    this.clock += dt;
    const want = { idle: 1.25, roll: 3.2 + Math.min(this.since * 0.25, 2.4), hold: 3, party: 3.165 }[this.mood];
    this.pace += (want - this.pace) * Math.min(dt * 5, 1);
    this.beat += dt * this.pace;
    this.since += dt * this.pace;
    for (const doll of this.dolls) {
      if (!doll.spot) continue;
      const pose = this.dance(doll);
      // The springs are stiff, so each picture takes several small steps
      for (let i = 0; i < 4; i++) doll.follow(pose, dt / 4);
      doll.draw(doll.scale * doll.dpr, this.clock);
    }
  }
}

/** How tall someone standing at (x, floor) can be without touching this block. */
export function fits(block, x, floor, size) {
  const hit = (s) => {
    const half = s * (WIDE * 0.42 / TALL);
    const [l, r, t, b] = [x - half, x + half, floor - s * 1.14, floor]; // some air above the head for jumping
    if (block.r) {
      const dx = block.x - clamp(block.x, l, r);
      const dy = block.y - clamp(block.y, t, b);
      return dx * dx + dy * dy < block.r * block.r;
    }
    return l < block.right && r > block.left && t < block.bottom && b > block.top;
  };
  if (!hit(size)) return size;
  let lo = 0;
  let hi = size;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (hit(m)) hi = m; else lo = m; }
  return lo;
}
