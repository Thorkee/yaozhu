// The moment a winner appears: rays of light, fireworks, firecrackers, and whatever the theme lets fall.
// All of it hangs in front of the camera but behind the winning balls, so nothing ever covers a number.
import {
  AdditiveBlending, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedMesh, Mesh, mergeGeometries, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight,
  ShaderMaterial, Vector3,
} from './vendor/three.js';
import { balloonGeometry, clamp, coinGeometry, fitText, paint, petalGeometry, rand } from './shapes.js';
import * as sound from './sound.js';

const FRONT = 1;
const bright = (hex, power = 1) => new Color(hex).multiplyScalar(power);

// ---------- Sparks: one small square each, their flight is worked out on the graphics card ----------

export class Sparks {
  constructor(capacity, layers = [0]) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.fields = Object.entries({ origin: 3, speed: 3, hue: 3, span: 2, look: 4 }).map(([name, size]) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      geometry.setAttribute(name, attribute);
      return attribute;
    });
    geometry.instanceCount = capacity;
    this.capacity = capacity;
    this.next = 0;
    this.until = -1;
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      uniforms: { now: { value: 0 }, power: { value: 1 } },
      vertexShader: `
        attribute vec3 origin, speed, hue; attribute vec2 span; attribute vec4 look;
        uniform float now; varying vec2 vAt; varying float vLong, vAge; varying vec3 vHue;
        vec3 spot(float t){
          float e = (1. - exp(-look.y * t)) / look.y;
          return origin + speed * e - vec3(0., look.z * (t - e) / look.y, 0.);
        }
        void main(){
          float t = now - span.x;
          vAge = t / span.y;
          if (!(t >= 0. && vAge >= 0. && vAge <= 1.)) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec4 a = modelViewMatrix * vec4(spot(t), 1.);
          vec4 b = modelViewMatrix * vec4(spot(max(t - look.w, 0.)), 1.);
          vec2 d = a.xy - b.xy;
          float len = length(d);
          vec2 along = len > 1e-5 ? d / len : vec2(0., 1.);
          float size = look.x * (1. - vAge * .45);
          vLong = len * .5 / size;
          vAt = vec2(position.x, position.y * (vLong + 1.));
          vHue = hue;
          vec4 p = mix(a, b, .5);
          p.xy += vec2(-along.y, along.x) * vAt.x * size + along * vAt.y * size;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform float power; varying vec2 vAt; varying float vLong, vAge; varying vec3 vHue;
        void main(){
          float d = length(vec2(vAt.x, max(abs(vAt.y) - vLong, 0.)));
          float tail = clamp(vAt.y / (vLong + 1.) * .5 + .5, 0., 1.);
          float glow = (exp(-d * d * 7.) * .34 + exp(-d * d * 70.) * 1.5) * max(1. - d, 0.);
          glow *= mix(tail * tail, 1., exp(-vLong)) * (1. - vAge * vAge * vAge);
          gl_FragColor = vec4((vHue + exp(-d * d * 90.) * .5) * glow * power, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.mesh.layers.disableAll();
    layers.forEach((n) => this.mesh.layers.enable(n));
  }

  add(at, speed, { born, life, hue, size, drag = 2, fall = 0, tail = 0.1 }) {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    const [origin, velocity, color, span, look] = this.fields;
    origin.setXYZ(i, at.x, at.y, at.z);
    velocity.setXYZ(i, speed.x, speed.y, speed.z);
    color.setXYZ(i, hue.r, hue.g, hue.b);
    span.setXY(i, born, life);
    look.setXYZW(i, size, drag, fall, tail);
    this.until = Math.max(this.until, born + life);
    this.changed = true;
  }

  step(now) {
    this.mesh.material.uniforms.now.value = now;
    this.mesh.visible = now < this.until;
    if (this.changed) for (const field of this.fields) field.needsUpdate = true;
    this.changed = false;
    return this.mesh.visible;
  }

  clear() {
    // Born in the far future means never drawn. A negative life would bring every old spark back at once, as one white flash.
    this.fields[3].array.fill(1e9);
    this.until = -1;
    this.changed = true;
  }
}

// ---------- Small things that flutter: paper, foil, petals, coins, snow, symbols, balloons ----------

class Flock {
  constructor(camera, geometry, material, capacity, colors) {
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.bits = Array.from({ length: capacity }, () => ({ alive: false, p: new Vector3(), v: new Vector3(), axis: new Vector3() }));
    this.next = 0;
    this.pose = new Object3D();
    if (colors) this.bits.forEach((_, i) => this.mesh.setColorAt(i, colors[i % colors.length]));
    this.mesh.layers.set(FRONT);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    camera.add(this.mesh);
  }

  /** turn: 'tumble' any way, 'upright' only around its own height, 'facing' always towards the viewer. */
  add(at, speed, { size, reach, drag = 1.7, fall = 1.5, sway = 0.12, spin = rand(4, 13), turn = 'tumble' }) {
    const bit = this.bits[this.next];
    this.next = (this.next + 1) % this.bits.length;
    bit.p.copy(at);
    bit.v.copy(speed);
    if (turn === 'upright') bit.axis.set(rand(-0.25, 0.25), 1, rand(-0.12, 0.12)).normalize();
    else if (turn === 'facing') bit.axis.set(0, 0, 1);
    else bit.axis.randomDirection();
    Object.assign(bit, { alive: true, size, reach, drag, fall, sway, spin, phase: Math.random() * 9 });
    this.mesh.visible = true;
  }

  step(dt, clock, scale = 1) {
    if (!this.mesh.visible) return false;
    let alive = 0;
    this.bits.forEach((b, i) => {
      if (b.alive) {
        b.v.multiplyScalar(Math.exp(-dt * b.drag));
        b.v.y -= b.fall * b.reach * dt;
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(clock * 2.6 + b.phase) * b.sway * b.reach * dt;
        if (b.fall < 0 ? b.p.y > b.reach * 1.5 : b.p.y < -b.reach * 1.25) b.alive = false;
        else alive++;
      }
      this.pose.position.copy(b.p);
      this.pose.quaternion.setFromAxisAngle(b.axis, clock * b.spin + b.phase);
      this.pose.scale.setScalar(b.alive ? b.size * scale : 0);
      this.pose.updateMatrix();
      this.mesh.setMatrixAt(i, this.pose.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = alive > 0;
    return true;
  }

  clear() {
    for (const b of this.bits) b.alive = false;
    this.mesh.visible = false;
  }
}

const foilOf = (color = '#ffc44d') => new MeshStandardMaterial({ side: DoubleSide, color, metalness: 1, roughness: 0.22 });
const sheet = () => new PlaneGeometry(1, 1.45);
const paper = () => new MeshStandardMaterial({ side: DoubleSide, roughness: 0.6 });

/** What can fall, and how: its shape, its material, its size and its way through the air. All sizes are shares of the screen. */
const FALLING = {
  petal: () => ({ geometry: petalGeometry(), material: new MeshStandardMaterial({ side: DoubleSide, vertexColors: true, roughness: 0.55 }), size: [0.055, 0.1], air: { drag: 2.6, fall: 0.95, sway: 0.26 }, spin: [1, 3.2] }),
  foil: ({ color }) => ({ geometry: sheet(), material: foilOf(color), size: [0.022, 0.044], air: { drag: 2.4, fall: 1.15, sway: 0.2 }, spin: [2, 7] }),
  paper: () => ({ geometry: sheet(), material: paper(), size: [0.026, 0.05], air: { drag: 2.4, fall: 1.15, sway: 0.24 }, spin: [2, 7] }),
  coin: ({ color }) => ({ geometry: coinGeometry(), material: Object.assign(foilOf(color ?? '#ffc247'), { roughness: 0.26, emissive: new Color('#7a4200'), emissiveIntensity: 0.55 }), size: [0.06, 0.1], air: { drag: 1.6, fall: 1.5, sway: 0.06 }, spin: [2, 5.5] }),
  snow: () => ({
    geometry: new PlaneGeometry(1, 1), size: [0.018, 0.06], air: { drag: 2.8, fall: 0.62, sway: 0.3, turn: 'facing' }, spin: [0, 0.4],
    material: new MeshBasicMaterial({
      transparent: true, depthWrite: false, alphaMap: paint(64, 64, (g) => {
        const soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        for (const [at, c] of [[0, '#fff'], [0.35, '#d8d8d8'], [1, '#000']]) soft.addColorStop(at, c);
        g.fillStyle = soft;
        g.fillRect(0, 0, 64, 64);
      }, { color: false }),
    }),
  }),
  balloon: () => ({
    geometry: balloonGeometry(28).scale(0.5, 0.5, 0.5), size: [0.16, 0.26], rises: true, air: { drag: 1.4, fall: -0.62, sway: 0.09, turn: 'upright' }, spin: [0.2, 0.7],
    material: new MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 }),
  }),
  // Like cut paper: the symbol itself, in foil. It is glowing a little, so it still looks golden with the light behind it.
  symbol: ({ color = '#ffc44d' }, { symbol, font }) => {
    const gold = color === '#ffc44d';
    const alphaMap = paint(256, 256, (g) => {
      const { dx, dy } = fitText(g, symbol, 236, 236, font);
      g.fillStyle = '#fff';
      g.fillText(symbol, 128 + dx, 128 + dy);
      g.globalCompositeOperation = 'source-in'; // an emoji brings its own colors: keep only its outline
      g.fillRect(0, 0, 256, 256);
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = '#000';
      g.fillRect(0, 0, 256, 256);
    }, { color: false });
    const material = Object.assign(foilOf(color), gold ? { roughness: 0.28, emissive: new Color('#a85a08'), emissiveIntensity: 0.6 } : { metalness: 0.3, roughness: 0.4, emissive: new Color(color), emissiveIntensity: 0.45 });
    Object.assign(material, { alphaMap, alphaTest: 0.5 });
    return { geometry: new PlaneGeometry(1, 1), material, size: [0.1, 0.15], air: { drag: 1.8, fall: 0.9, sway: 0.1, turn: 'upright' }, spin: [1, 2.4] };
  },
};

// ---------- Firecrackers ----------

const PAIRS = 30;

class Crackers {
  constructor(camera, color) {
    const body = new CylinderGeometry(0.17, 0.17, 0.84, 18);
    const ends = mergeGeometries([-0.44, 0.44].map((y) => new CylinderGeometry(0.182, 0.182, 0.14, 18).translate(0, y, 0)));
    const skin = new MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    const gold = new MeshStandardMaterial({ color: '#ffcb62', metalness: 1, roughness: 0.24, emissive: '#6a3a00', emissiveIntensity: 0.35 });
    this.parts = [[body, skin], [ends, gold]].map(([geometry, material]) => {
      const mesh = new InstancedMesh(geometry, material, PAIRS * 4);
      mesh.frustumCulled = false;
      return mesh;
    });
    this.cords = [0, 1].map(() => new Mesh(new CylinderGeometry(1, 1, 1, 8).translate(0, -0.5, 0), gold));
    this.group = new Group();
    this.group.add(...this.parts, ...this.cords);
    this.group.traverse((o) => o.layers.set(FRONT));
    this.group.visible = false;
    camera.add(this.group);
    this.pose = new Object3D();
    this.pose.rotation.order = 'ZYX';
    this.strings = [];
  }

  /** They come down from the upper edge of the screen. */
  drop(strings, now) {
    this.strings = strings.map((s) => {
      const pairs = Math.min(PAIRS, Math.floor(s.length / (s.size * 0.44)));
      return { ...s, pairs, step: s.length / pairs, fired: new Uint8Array(pairs * 2), when: null, kick: 0, lean: 0 };
    });
    this.start = now;
    this.group.visible = true;
  }

  /** The lowest one goes off first, then on upwards. */
  light(now, seconds) {
    for (const s of this.strings) {
      s.when = Array.from({ length: s.pairs * 2 }, (_, i) => now + (1 - (Math.floor(i / 2) + 1) / s.pairs) * seconds + rand(0, 0.13));
    }
  }

  step(dt, now, pop) {
    if (!this.group.visible) return false;
    const { pose, parts: [body, ends] } = this;
    const fall = clamp((now - this.start) / 0.55);
    const down = 1 - (1 - fall) ** 3 * Math.cos(fall * 5);
    let left = 0;
    this.strings.forEach((s, side) => {
      s.kick += (-s.lean * 60 - s.kick * 2.4) * dt;
      s.lean += s.kick * dt;
      let lowest = 0;
      for (let i = 0; i < PAIRS * 2; i++) {
        const id = side * PAIRS * 2 + i;
        const row = Math.floor(i / 2);
        const along = (row + 0.6) * s.step;
        const k = along / s.length;
        const hand = i % 2 ? 1 : -1;
        pose.position.set(
          s.at.x + s.lean * s.size * k * k * 3 + Math.sin(now * 7 + k * 5) * s.size * 0.05 * k,
          s.at.y + (1 - down) * s.length * 1.15 - along,
          s.at.z,
        );
        if (i < s.pairs * 2 && !s.fired[i] && s.when && now >= s.when[i]) {
          s.fired[i] = 1;
          s.kick += rand(-5, 5);
          pop(pose.position, s, side);
        }
        const shown = i < s.pairs * 2 && !s.fired[i];
        if (shown) { left++; lowest = Math.max(lowest, along); }
        const turn = row * 1.25;
        pose.rotation.set(0, turn, hand * 0.62 + s.lean * k * 0.12);
        pose.scale.setScalar(shown ? s.size : 0);
        // Tied to the cord at the top, pointing outwards at the bottom
        pose.position.x += hand * Math.sin(0.62) * s.size * 0.5 * (0.62 + 0.38 * Math.cos(turn));
        pose.position.y -= Math.cos(0.62) * s.size * 0.42;
        pose.position.z += hand * Math.sin(turn) * s.size * 0.18;
        pose.updateMatrix();
        body.setMatrixAt(id, pose.matrix);
        ends.setMatrixAt(id, pose.matrix);
      }
      const cord = this.cords[side];
      cord.position.set(s.at.x, s.at.y + (1 - down) * s.length * 1.15, s.at.z);
      cord.scale.set(s.size * 0.035, Math.max(lowest, 0.001), s.size * 0.035);
      cord.rotation.z = (s.lean * s.size * 2) / s.length;
      cord.visible = lowest > 0;
    });
    body.instanceMatrix.needsUpdate = ends.instanceMatrix.needsUpdate = true;
    if (!left) this.group.visible = false;
    return true;
  }

  clear() { this.group.visible = false; this.strings = []; }
}

// ---------- All of it together ----------

export class Celebration {
  /** calm: only the rays. flashes: whether fireworks and firecrackers are welcome. */
  constructor(camera, theme, { calm, flashes, music, font }) {
    Object.assign(this, { camera, theme, calm, music, clock: 0, plan: [], fade: 1 });

    const glow = [1, 3, 5].map((i) => parseInt(theme.glow.slice(i, i + 2), 16) / 255);
    const dim = 0.34 + 0.16 * (Math.max(...glow) - Math.min(...glow));
    const vec = (values) => `vec3(${values.map((v) => v.toFixed(3)).join(', ')})`;
    this.rays = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { age: { value: 0 }, power: { value: 0 }, far: { value: 7 } },
      vertexShader: 'uniform float far; varying vec2 vAt; void main(){ vAt = (uv * 2. - 1.) * far; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float age, power, far; varying vec2 vAt;
        float beam(float a, float n, float turn, float sharp){ return pow(.5 + .5 * cos(a * n + turn), sharp); }
        void main(){
          float r = length(vAt);
          float a = atan(vAt.y, vAt.x);
          float open = 1. - exp(-age * 2.6);
          float reach = mix(.6, 3.1, open);
          float beams = beam(a, 16., age * .5, 5.) * .6 + beam(a, 10., 1.4 - age * .36, 7.) * .7 + beam(a, 7., age * .22, 3.) * .25;
          float fall = exp(-max(r - .95, 0.) / reach * 2.1) * smoothstep(.05, .95, r);
          float core = exp(-max(r - .9, 0.) * 2.3);
          float wave = exp(-pow((r - 1. - 5. * (1. - exp(-age * 1.7))) * 2.6 / (1. + age * 1.6), 2.)) * exp(-age * 2.1);
          // These are colors on the screen, not amounts of light: added as light, gold turns orange
          vec3 c = ${vec(glow.map((v) => v * dim))} * (beams * fall * .62 * open + core * .4) + ${vec(glow.map((v) => 0.35 + v * 0.65))} * (wave * .5 + core * exp(-age * 6.) * .5);
          gl_FragColor = vec4(c * (1. - smoothstep(far * .55, far, r)) * power, 1.);
        }`,
    }));
    this.rays.layers.set(FRONT);
    this.rays.visible = false;
    camera.add(this.rays);

    if (calm) return;
    const fire = flashes ? theme.fireworks : null;
    this.fire = fire?.map((hex) => bright(hex, 1.65));
    this.sparks = new Sparks(2600, [0, FRONT]); // also drawn into the blurred background, which gives everything a soft glow
    camera.add(this.sparks.mesh);
    const colors = theme.confetti.map((c) => new Color(c));
    this.paper = new Flock(camera, sheet(), paper(), 300, colors);
    this.flocks = [this.paper];
    this.rain = theme.rain.map((kind) => {
      const { geometry, material, ...how } = FALLING[kind.kind](kind, { symbol: theme.symbol, font });
      const flock = new Flock(camera, geometry, material, kind.count + 10, kind.colors?.map((c) => new Color(c)));
      this.flocks.push(flock);
      return { ...kind, ...how, flock };
    });
    if (theme.foil !== false) {
      this.foil = new Flock(camera, sheet(), foilOf(), 200);
      this.flocks.push(this.foil);
    }
    if (flashes && theme.crackers) {
      this.crackers = new Crackers(camera, theme.crackers.body);
      this.shreds = new Flock(camera, sheet(), paper(), 300, theme.crackers.shreds.map((c) => new Color(c)));
      this.flocks.push(this.shreds);
      this.lights = [-1, 1].map(() => {
        const light = new PointLight('#ffb45a', 0);
        light.layers.set(FRONT);
        camera.add(light);
        return light;
      });
    }
  }

  /** A point of the screen, `depth` away from the camera. */
  at(x, y, depth, out = new Vector3()) {
    const { w, h } = this.size;
    out.set((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).applyMatrix4(this.camera.projectionMatrixInverse);
    return out.multiplyScalar(-depth / out.z);
  }

  /** The ball is about to appear: the firecrackers come down. frame: where on the screen the winners will be. */
  ready(size, frame) {
    this.size = size;
    this.frame = frame;
    this.half = Math.tan((this.camera.fov * Math.PI) / 360);
    if (this.calm) return;
    this.clear();
    if (!this.crackers) return;
    const { w, h } = size;
    const { left, right, near } = frame;
    const depth = near * 1.12;
    const px = (2 * this.half * depth) / h;
    const room = Math.min(left, w - right);
    const roomy = room > 130;
    const cracker = clamp(h * 0.052, 28, 54);
    const inset = roomy ? room * 0.62 : w > 760 ? Math.max(room * 0.5, cracker * 1.1) : w * 0.265;
    const length = h * (roomy ? 0.64 : w > 760 ? 0.5 : 0.34);
    this.crackers.drop([inset, w - inset].map((x) => ({
      at: this.at(x, -4, depth), px: x, length: length * px, size: cracker * px, reach: this.half * depth,
    })), this.clock);
    this.lights.forEach((light, i) => {
      this.at(i ? w - inset : inset, h * 0.4, near * 0.4, light.position);
      light.intensity = 0;
    });
  }

  placeRays() {
    const { x, y, unit, near } = this.frame;
    const depth = near * 1.5;
    const { far } = this.rays.material.uniforms;
    this.at(x, y, depth, this.rays.position);
    this.rays.scale.setScalar(((2 * this.half * depth) / this.size.h) * unit * far.value);
    this.rays.visible = true;
  }

  /** The screen was turned in the middle of it: every position is wrong now, so only the rays stay. */
  refit(size, frame) {
    this.size = size;
    this.frame = frame;
    this.clear();
    this.placeRays();
  }

  reveal() {
    const { w, h } = this.size;
    const { near } = this.frame;
    this.born = this.clock;
    this.fade = 1;
    this.placeRays();
    sound.triumph(this.music);
    if (this.calm) return;

    this.crackers?.light(this.clock + 0.12, 2.9);
    this.poppers(near);
    if (this.fire) {
      const spots = w < h
        ? [[0.2, 0.15], [0.83, 0.19], [0.12, 0.74], [0.88, 0.7], [0.5, 0.12], [0.2, 0.17], [0.8, 0.76], [0.84, 0.15], [0.16, 0.72]]
        : [[0.15, 0.3], [0.86, 0.24], [0.27, 0.17], [0.76, 0.5], [0.09, 0.52], [0.92, 0.42], [0.22, 0.36], [0.8, 0.19], [0.14, 0.22]];
      const times = [0.25, 0.85, 1.5, 2.1, 2.8, 3.5, 4.3, 5.2, 6.2];
      spots.forEach(([sx, sy], i) => this.firework(sx * w + rand(-0.02, 0.02) * w, sy * h, near * rand(1.7, 2.2), times[i], i));
    }
    // Thick at first, then thinner and thinner
    for (const kind of this.rain) {
      for (let i = 0; i < kind.count; i++) this.plan.push({ at: this.clock + kind.from + kind.seconds * (i / kind.count) ** 1.4, run: () => this.let(kind, near) });
    }
    this.plan.sort((a, b) => a.at - b.at);
  }

  /** A burst of confetti from each side. */
  poppers(near) {
    const { w, h } = this.size;
    const count = this.theme.poppers ?? 150;
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const depth = near * rand(1.12, 2);
      const reach = this.half * depth;
      const from = this.at(side < 0 ? rand(-0.3, -0.08) * w : rand(1.08, 1.3) * w, rand(0.8, 1.1) * h, depth);
      const angle = rand(0.95, 1.5);
      const speed = rand(2.6, 5.8) * reach;
      const wide = Math.min(w / h, 1.9);
      const v = new Vector3(-side * Math.cos(angle) * speed * wide * 0.8, Math.sin(angle) * speed, rand(-0.15, 0.15));
      (this.foil && i % 5 < 3 ? this.foil : this.paper).add(from, v, { size: rand(0.026, 0.05) * reach, reach });
    }
  }

  /** Lets one thing fall, or rise. */
  let({ flock, size, air, spin, rises }, near) {
    const { w, h } = this.size;
    const depth = near * rand(rises ? 1.35 : 1.16, rises ? 2.3 : 2);
    const reach = this.half * depth;
    const from = this.at(rand(-0.02, 1.02) * w, rises ? 1.2 * h : -0.08 * h, depth);
    const speed = new Vector3(rand(-0.1, 0.1) * reach, (rises ? 1 : -1) * rand(0.2, 0.7) * reach, 0);
    flock.add(from, speed, { size: rand(...size) * reach * (size[1] > 0.05 ? clamp(w / h, 0.62, 1) : 1), reach, spin: rand(...spin), ...air });
  }

  firework(x, y, depth, after, index) {
    const { w, h } = this.size;
    const { fire } = this;
    const gold = fire[0];
    const reach = this.half * depth;
    const scale = clamp((w / h) * 1.05, 0.52, 1);
    const from = this.at(x + rand(-0.03, 0.03) * w, h * 1.02, depth);
    const to = this.at(x, y, depth);
    const born = this.clock + after;
    const climb = 0.55;
    const drag = 2.2;
    const lift = to.clone().sub(from).multiplyScalar(drag / (1 - Math.exp(-drag * climb)));
    this.sparks.add(from, lift, { born, life: climb, hue: gold, size: 0.02 * reach, drag, tail: 0.2 });
    this.plan.push({ at: born, run: () => sound.firework(climb, (x / w) * 1.6 - 0.8, index) });

    const open = born + climb - 0.02;
    const dir = new Vector3();
    this.sparks.add(to, new Vector3(), { born: open, life: 0.28, hue: fire.at(-1), size: 0.36 * reach * scale, tail: 0 });
    const willow = index % 3 === 2;
    const main = fire[index % fire.length];
    const inner = main === gold ? fire[1] : gold;
    const count = willow ? 110 : 150;
    for (let i = 0; i < count; i++) {
      // Spread evenly over a sphere, then shaken a little
      const up = 1 - (2 * (i + 0.5)) / count;
      const turn = i * 2.39996 + rand(-0.1, 0.1);
      dir.set(Math.cos(turn) * Math.sqrt(1 - up * up), up, Math.sin(turn) * Math.sqrt(1 - up * up));
      if (willow) {
        this.sparks.add(to, dir.multiplyScalar(rand(0.72, 1) * 0.95 * reach * scale), {
          born: open, life: rand(1.5, 2.5), hue: gold, size: 0.011 * reach, drag: 1.7, fall: 0.42 * reach, tail: 0.42,
        });
      } else {
        const core = i % 4 === 0;
        this.sparks.add(to, dir.multiplyScalar((core ? rand(0.4, 0.5) : rand(0.93, 1.04)) * 1.5 * reach * scale), {
          born: open, life: rand(0.9, 1.5), hue: core ? inner : main, size: (core ? 0.013 : 0.016) * reach, drag: 2.7, fall: 0.3 * reach, tail: 0.17,
        });
      }
    }
  }

  /** One firecracker goes off: a flash, a few sparks, some scraps of paper. */
  pop(at, string, side) {
    const { reach, px } = string;
    const v = new Vector3();
    this.sparks.add(at, new Vector3(), { born: this.clock, life: rand(0.09, 0.17), hue: this.fire.at(-1), size: rand(0.1, 0.2) * reach, tail: 0 });
    for (let i = 0; i < 6; i++) {
      v.randomDirection().multiplyScalar(rand(0.8, 2.6) * reach);
      this.sparks.add(at, v, { born: this.clock, life: rand(0.18, 0.42), hue: this.fire[0], size: rand(0.008, 0.014) * reach, drag: 5, fall: reach, tail: 0.06 });
    }
    for (let i = 0; i < 4; i++) {
      v.randomDirection().multiplyScalar(rand(0.4, 2) * reach);
      v.y += 0.4 * reach;
      this.shreds.add(at, v, { size: rand(0.014, 0.034) * reach, reach, drag: 2.6, fall: 1.9, sway: 0.16 });
    }
    this.lights[side].intensity = rand(0.5, 1.2) * (this.frame.near * 0.6) ** 2; // the further the lamp, the weaker: on the ball it always looks the same
    sound.crack((px / this.size.w) * 1.6 - 0.8);
  }

  /** Shows everything once, so that it is ready on the graphics card. Returns a function that hides it again. */
  rehearse() {
    const all = [this.rays];
    if (!this.calm) all.push(this.sparks.mesh, ...this.flocks.map((flock) => flock.mesh));
    if (this.crackers) all.push(this.crackers.group);
    for (const thing of all) thing.visible = true;
    return () => { for (const thing of all) thing.visible = false; };
  }

  /** The end of it: k goes from 0 to 1. */
  leave(k) {
    this.fade = 1 - k;
    if (k >= 1) this.clear();
  }

  clear() {
    this.plan = [];
    this.rays.visible = false;
    if (this.calm) return;
    this.sparks.clear();
    this.crackers?.clear();
    for (const flock of this.flocks) flock.clear();
    for (const light of this.lights ?? []) light.intensity = 0;
    this.fade = 1;
  }

  step(dt) {
    this.clock += dt;
    let moving = this.rays.visible;
    if (this.rays.visible) {
      const u = this.rays.material.uniforms;
      u.age.value = this.calm ? 3 : this.clock - this.born;
      u.power.value = this.fade;
    }
    if (this.calm) return moving;
    while (this.plan.length && this.plan[0].at <= this.clock) this.plan.shift().run();
    if (this.crackers) moving = this.crackers.step(dt, this.clock, (...args) => this.pop(...args)) || moving;
    for (const light of this.lights ?? []) light.intensity *= Math.exp(-dt * 16);
    this.sparks.mesh.material.uniforms.power.value = this.fade;
    moving = this.sparks.step(this.clock) || moving;
    for (const flock of this.flocks) moving = flock.step(dt, this.clock, this.fade) || moving;
    return moving || this.plan.length > 0;
  }
}
