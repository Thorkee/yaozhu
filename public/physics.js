// The balls in the glass: gravity, wind, and collisions with each other and the glass. Solved with impulses; easy work for a few dozen balls.
import { Quaternion, Vector3 } from './vendor/three.js';

const GRAVITY = 15;
const STEP = 1 / 120;
const n = new Vector3();
const rel = new Vector3();
const arm = new Vector3();
const tangent = new Vector3();
const spin = new Quaternion();

export class Drum {
  constructor(radius, onKnock) {
    this.radius = radius;
    this.onKnock = onKnock;
    this.balls = [];
    this.stir = 0;
    this.time = 0;
    this.carry = 0;
    this.quiet = 0;
    this.still = 0; // seconds since the wind stopped
  }

  get asleep() {
    return this.stir === 0 && (this.quiet > 40 || this.still > 6);
  }

  wake() {
    this.quiet = 0;
    this.still = 0;
  }

  add(ball, { fromTop = true } = {}) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * this.radius * 0.55;
    ball.p.set(Math.cos(a) * d, this.radius * (fromTop ? 0.25 + Math.random() * 0.5 : Math.random() - 0.5), Math.sin(a) * d);
    ball.v.set(0, 0, 0);
    ball.w.randomDirection().multiplyScalar(3);
    ball.q.random();
    ball.held = false;
    this.balls.push(ball);
    this.wake();
  }

  remove(ball) {
    this.balls = this.balls.filter((b) => b !== ball);
    this.wake();
  }

  advance(dt) {
    if (this.asleep) return;
    this.carry = Math.min(this.carry + dt, 0.05);
    while (this.carry >= STEP) {
      this.step();
      this.carry -= STEP;
    }
  }

  settle(seconds) {
    for (let t = 0; t < seconds; t += STEP) this.step(true);
  }

  step(silent = false) {
    const { balls, radius, stir } = this;
    this.time += STEP;
    const t = this.time;
    let fastest = 0;
    // The last bit of trembling is taken out slowly, or the picture would never come to rest
    this.still = stir > 0 ? 0 : this.still + STEP;
    const tired = Math.min(Math.max(this.still - 2, 0) * 6, 24);

    for (const b of balls) {
      if (b.held) continue;
      const { p, v } = b;
      let ax = 0;
      let ay = -GRAVITY;
      let az = 0;
      if (stir > 0) {
        const flat = Math.hypot(p.x, p.z);
        const core = Math.exp(-((flat / (radius * 0.36)) ** 2));
        const height = (p.y + radius) / (2 * radius);
        ay += stir * (core * 78 * (1.15 - height * 0.75) + 5);
        const turn = stir * 11 * Math.sin(t * 0.9);
        ax += -p.z * turn;
        az += p.x * turn;
        const gust = stir * 17;
        ax += gust * Math.sin(p.y * 3.1 + t * 5.3 + b.seed);
        az += gust * Math.cos(p.x * 2.7 - t * 4.7 + b.seed * 1.7);
        ay += gust * 0.5 * Math.sin(p.z * 2.9 + t * 6.1 + b.seed * 2.3);
      }
      const drag = 1 - (0.25 + stir * 0.9 + tired) * STEP;
      v.x = (v.x + ax * STEP) * drag;
      v.y = (v.y + ay * STEP) * drag;
      v.z = (v.z + az * STEP) * drag;
      b.w.multiplyScalar(1 - ((stir > 0 ? 0.6 : 2.2) + tired) * STEP);
      p.addScaledVector(v, STEP);
      const s = b.w.length();
      if (s > 1e-4) b.q.premultiply(spin.setFromAxisAngle(arm.copy(b.w).divideScalar(s), s * STEP)).normalize();
      fastest = Math.max(fastest, v.lengthSq(), s * s * 0.02);
    }

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          const reach = a.r + b.r;
          n.subVectors(a.p, b.p);
          const d2 = n.lengthSq();
          if (d2 >= reach * reach || d2 < 1e-9) continue;
          const d = Math.sqrt(d2);
          this.collide(a, b, n.divideScalar(d), reach - d, silent);
        }
        const d = a.p.length();
        if (!a.held && d > radius - a.r) this.collide(a, null, n.copy(a.p).divideScalar(-d), d - (radius - a.r), silent);
      }
    }
    this.quiet = fastest < 0.006 && stir === 0 ? this.quiet + 1 : 0;
  }

  /** normal points to a. Without b it is the glass. A ball that is held cannot be pushed. */
  collide(a, b, normal, overlap, silent) {
    const massA = a.held ? 0 : 1;
    const massB = !b || b.held ? 0 : 1;
    const mass = massA + massB;
    if (mass === 0) return;

    rel.copy(a.v).addScaledVector(arm.crossVectors(a.w, normal), -a.r);
    if (b) rel.sub(b.v).addScaledVector(arm.crossVectors(b.w, normal), -b.r);
    const closing = rel.dot(normal);
    if (closing < 0) {
      const bounce = closing < -0.7 ? (b ? 0.52 : 0.42) : 0;
      const push = (-(1 + bounce) * closing) / mass;
      a.v.addScaledVector(normal, push * massA);
      if (b) b.v.addScaledVector(normal, -push * massB);

      tangent.copy(rel).addScaledVector(normal, -closing);
      const slide = tangent.length();
      if (slide > 1e-4) {
        tangent.divideScalar(slide);
        // A solid ball: the effective mass along the surface is 1 / (1 + 5/2)
        const grip = Math.min(slide / (3.5 * mass), 0.28 * push);
        a.v.addScaledVector(tangent, -grip * massA);
        a.w.addScaledVector(arm.crossVectors(normal, tangent), (grip * 2.5 * massA) / a.r);
        if (b) {
          b.v.addScaledVector(tangent, grip * massB);
          b.w.addScaledVector(arm, (grip * 2.5 * massB) / b.r);
        }
      }
      if (!silent && -closing > 1.1) this.onKnock?.(-closing, a.p, !b);
    }
    const fix = Math.max(overlap - 0.002, 0) * (b ? 0.55 : 1) / mass;
    a.p.addScaledVector(normal, fix * massA);
    if (b) b.p.addScaledVector(normal, -fix * massB);
  }
}
