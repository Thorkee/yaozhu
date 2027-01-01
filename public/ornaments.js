// What hangs to the left and right of the machine: lanterns, baubles, balloons, a mirror ball, balls of flowers, or nothing.
// Each kind is a function that builds one; the swinging, the glow and the placing are the same for all of them.
import {
  AdditiveBlending, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, TubeGeometry, Vector3,
} from './vendor/three.js';
import { balloonGeometry, bowLoop, clamp, fitText, paint, petalGeometry, roseGeometry, TAU, turned } from './shapes.js';

const ROPE = 3.4; // from the point it swings around to its middle

const cord = (metal) => new Mesh(new CylinderGeometry(0.018, 0.018, 9, 8).translate(0, 5.3, 0), metal);
const ring = () => turned([[0, 0.98], [0.07, 0.96], [0.1, 0.9], [0.07, 0.84], [0, 0.83]]);

/** Many copies of one shape: each(pose, i) puts number i in its place. */
function many(geometry, material, count, each, colors) {
  const mesh = new InstancedMesh(geometry, material, count);
  const pose = new Object3D();
  for (let i = 0; i < count; i++) {
    pose.position.set(0, 0, 0);
    pose.rotation.set(0, 0, 0);
    pose.scale.setScalar(1);
    each(pose, i);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    if (colors) mesh.setColorAt(i, colors[i % colors.length]);
  }
  return mesh;
}

/** Spread evenly over a sphere. */
function spread(i, count, radius, out = new Vector3()) {
  const y = 1 - (2 * (i + 0.5)) / count;
  const turn = i * 2.39996;
  return out.set(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y)).multiplyScalar(radius);
}

const BUILD = {
  lantern({ symbol, shade: [deep, mid, lit], rib, print, tassel }, { metal, font }) {
    const skin = paint(2048, 1024, (g) => {
      const glow = g.createLinearGradient(0, 0, 0, 1024);
      for (const [at, color] of [[0, deep], [0.2, mid], [0.5, lit], [0.8, mid], [1, deep]]) glow.addColorStop(at, color);
      g.fillStyle = glow;
      g.fillRect(0, 0, 2048, 1024);
      for (let i = 0; i < 20; i++) {
        const x = ((i + 0.5) / 20) * 2048;
        const line = g.createLinearGradient(x - 14, 0, x + 14, 0);
        for (const [at, alpha] of [[0, '00'], [0.5, 'b0'], [1, '00']]) line.addColorStop(at, rib + alpha);
        g.fillStyle = line;
        g.fillRect(x - 14, 0, 28, 1024);
      }
      g.fillStyle = print;
      for (const y of [236, 778]) g.fillRect(0, y, 2048, 10);
      for (const u of [0.25, 0.75]) {
        g.save();
        g.translate(2048 * u, 512);
        g.scale(1, 1.2); // the lantern is flatter than the picture
        const { dx, dy } = fitText(g, symbol, 420, 320, font);
        g.fillText(symbol, dx, dy);
        g.restore();
      }
    });
    // The silk bulges between the ribs
    const shape = new SphereGeometry(1, 160, 40);
    const p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.95 + 0.05 * Math.abs(Math.cos(shape.attributes.uv.getX(i) * TAU * 10)) ** 0.6;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.83, p.getZ(i) * k);
    }
    shape.computeVertexNormals();
    const silk = new MeshStandardMaterial({ map: skin, emissiveMap: skin, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.5 });
    const cap = turned([[0, 0.86], [0.16, 0.85], [0.36, 0.83], [0.42, 0.8], [0.44, 0.74], [0.43, 0.7], [0, 0.7]]);
    const foot = new Mesh(cap, metal);
    foot.rotation.x = Math.PI;
    const strands = new CylinderGeometry(0.075, 0.13, 0.86, 40, 1, true);
    const s = strands.attributes.position;
    for (let i = 0; i < s.count; i++) {
      const k = 1 + 0.14 * Math.cos((i % 41) * Math.PI);
      s.setXYZ(i, s.getX(i) * k, s.getY(i), s.getZ(i) * k);
    }
    strands.computeVertexNormals();
    const threads = new MeshStandardMaterial({ color: tassel, roughness: 0.65, side: DoubleSide });
    const knot = new Mesh(turned([[0, 0.06], [0.06, 0.1], [0.1, 0], [0.06, -0.1], [0, -0.06]], 24), metal);
    knot.position.y = -0.3;
    const fringe = new Mesh(strands, threads);
    fringe.position.y = -0.8;
    const tail = new Group();
    tail.position.y = -0.82;
    tail.add(new Mesh(new CylinderGeometry(0.02, 0.02, 0.3, 8).translate(0, -0.12, 0), threads), knot, fringe);
    return { parts: [new Mesh(shape, silk), new Mesh(cap, metal), new Mesh(ring(), metal), cord(metal), foot, tail], tail, glow: (k) => { silk.emissiveIntensity = 0.5 + k * 0.75; } };
  },

  bauble({ color, stripe, leaf, berry, bow }, { metal }) {
    const coat = paint(2048, 1024, (g) => {
      g.fillStyle = color;
      g.fillRect(0, 0, 2048, 1024);
      g.fillStyle = stripe;
      g.strokeStyle = stripe;
      g.lineWidth = 12;
      for (const y of [392, 620]) g.fillRect(0, y, 2048, 11);
      for (let i = 0; i < 16; i++) {
        const x = (i + 0.5) * 128;
        g.beginPath(); // a row of diamonds with dots between them
        g.moveTo(x, 430); g.lineTo(x + 46, 512); g.lineTo(x, 594); g.lineTo(x - 46, 512); g.closePath();
        g.stroke();
        for (const [cx, cy, r] of [[x, 512, 13], [x + 64, 446, 9], [x + 64, 578, 9], [x + 64, 340, 8], [x + 64, 672, 8]]) { g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); }
      }
    });
    const ball = new Mesh(new SphereGeometry(0.86, 96, 64), new MeshPhysicalMaterial({ map: coat, metalness: 0.25, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 }));
    const cap = new Mesh(turned([[0, 1.0], [0.15, 1.0], [0.17, 0.97], [0.18, 0.82], [0.2, 0.8]]), metal);
    const loop = new Mesh(ring().translate(0, 0.16, 0), metal);
    const rope = cord(metal);
    // A sprig of fir behind the bow
    const branches = [[-1.02, 0.1], [-0.55, 0.34], [0.55, 0.34], [1.02, 0.1], [-1.3, -0.16], [1.3, -0.16]].map(([x, y]) => new Vector3(x, y, 0.05));
    const each = 62;
    const greens = [leaf, new Color(leaf).multiplyScalar(1.5), new Color(leaf).multiplyScalar(0.62)].map((c) => new Color(c));
    const aim = new Vector3();
    const needles = many(new ConeGeometry(0.02, 0.3, 5).translate(0, 0.15, 0), new MeshStandardMaterial({ roughness: 0.7 }), branches.length * each, (pose, i) => {
      const branch = branches[Math.floor(i / each)];
      const t = (i % each) / each;
      const a = i * 2.4;
      const along = aim.copy(branch).normalize();
      const sideways = new Vector3(-along.y * Math.cos(a), along.x * Math.cos(a), Math.sin(a));
      pose.position.copy(branch).multiplyScalar(t * 0.86);
      pose.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along.multiplyScalar(0.72).add(sideways).normalize());
      pose.scale.setScalar(1.05 - t * 0.55);
    }, greens);
    const satin = new MeshPhysicalMaterial({ color: bow, roughness: 0.32, metalness: 0.45, clearcoat: 0.4 });
    const sprig = new Group();
    sprig.position.y = 1.0;
    sprig.add(needles);
    for (const side of [0, Math.PI]) {
      const half = new Mesh(bowLoop(0.52, 0.045), satin);
      half.rotation.set(0, side, 0.16);
      half.position.z = 0.24;
      sprig.add(half);
      const end = new Mesh(new PlaneGeometry(0.15, 0.62, 1, 8).translate(0, -0.34, 0), satin);
      end.material = satin.clone();
      end.material.side = DoubleSide;
      end.rotation.z = side ? 0.42 : -0.42;
      end.position.z = 0.22;
      sprig.add(end);
    }
    const red = new MeshPhysicalMaterial({ color: berry, roughness: 0.2, clearcoat: 1 });
    sprig.add(many(new SphereGeometry(0.085, 20, 14), red, 3, (pose, i) => pose.position.set([-0.1, 0.1, 0][i], [0.06, 0.05, -0.1][i], 0.36)));
    return { parts: [ball, cap, loop, rope, sprig] };
  },

  balloons({ colors, string }, { side }) {
    const shape = balloonGeometry(56);
    const line = new MeshStandardMaterial({ color: string, roughness: 0.6 });
    const end = new Vector3(0, -2.5, 0.1);
    const parts = [[-0.62, -0.1, 0, 0.2, 0.82], [0.55, -0.24, 0.2, -0.17, 0.74], [-0.02, 0.62, -0.34, 0.02, 0.92]].flatMap(([x, y, z, lean, size], i) => {
      const color = colors[(i + (side > 0 ? 1 : 0)) % colors.length];
      const skin = new Mesh(shape, new MeshPhysicalMaterial({ color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, emissive: color, emissiveIntensity: 0.12 }));
      skin.position.set(x * side, y, z);
      skin.rotation.z = lean * side;
      skin.scale.setScalar(size);
      const from = new Vector3(0, -1.2, 0).applyEuler(skin.rotation).multiplyScalar(size).add(skin.position);
      const path = new CatmullRomCurve3([from, from.clone().lerp(end, 0.45).add(new Vector3(0.1 * side * (i - 1), 0, 0)), end]);
      return [skin, new Mesh(new TubeGeometry(path, 24, 0.014, 6), line)];
    });
    const curl = new CatmullRomCurve3(Array.from({ length: 26 }, (_, i) => new Vector3(Math.cos(i * 0.9) * 0.1, -2.5 - i * 0.045, 0.1 + Math.sin(i * 0.9) * 0.1)));
    parts.push(new Mesh(new TubeGeometry(curl, 90, 0.018, 6), line));
    return { parts, floats: true };
  },

  mirror({ color }, { metal }) {
    const rows = 17;
    const tile = Math.PI / rows;
    const places = [];
    for (let row = 0; row < rows; row++) {
      const lat = ((row + 0.5) / rows - 0.5) * Math.PI;
      const count = Math.max(Math.round((TAU * Math.cos(lat)) / tile), 4);
      for (let i = 0; i < count; i++) places.push([lat, (i / count) * TAU]);
    }
    const glass = new MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.05, envMapIntensity: 1.5 });
    // Real mirrors would mostly show the dark room, so some tiles catch more light than others
    const shades = [0.5, 1.5, 0.25, 0.9, 2.4, 0.4, 0.7].map((k) => new Color(color).multiplyScalar(k));
    Object.assign(glass, { emissive: new Color(color), emissiveIntensity: 0.1 });
    const tiles = many(new PlaneGeometry(tile * 0.82, tile * 0.82), glass, places.length, (pose, i) => {
      const [lat, lon] = places[i];
      pose.position.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)).multiplyScalar(0.9);
      pose.lookAt(pose.position.clone().multiplyScalar(2));
      // No tile sits quite straight; that is what makes the ball glitter
      pose.rotateX((((i * 0.618) % 1) - 0.5) * 0.34);
      pose.rotateY((((i * 0.414) % 1) - 0.5) * 0.34);
    }, shades);
    const core = new Mesh(new SphereGeometry(0.885, 64, 40), new MeshStandardMaterial({ color: '#2a2f45', metalness: 0.9, roughness: 0.4 }));
    const turning = new Group();
    turning.add(core, tiles);
    const cap = new Mesh(turned([[0, 1.05], [0.1, 1.05], [0.2, 0.98], [0.26, 0.86], [0, 0.86]]), metal);
    return { parts: [turning, cap, new Mesh(ring().translate(0, 0.14, 0), metal), cord(metal)], turning };
  },

  flowers({ colors, leaf, ribbon }) {
    const tints = colors.map((c) => new Color(c));
    const count = 84;
    const up = new Vector3(0, 1, 0);
    const roses = many(roseGeometry(), new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.62 }), count, (pose, i) => {
      spread(i, count, 0.68, pose.position);
      pose.quaternion.setFromUnitVectors(up, pose.position.clone().normalize());
      pose.rotateY(i * 1.7);
      pose.scale.setScalar(0.42 + 0.12 * ((i * 0.618) % 1));
    }, tints);
    const leaves = many(petalGeometry(6, 0.35).translate(0, 0.45, 0), new MeshStandardMaterial({ color: leaf, vertexColors: true, side: DoubleSide, roughness: 0.6 }), 46, (pose, i) => {
      spread(i, 46, 0.62, pose.position);
      pose.quaternion.setFromUnitVectors(up, pose.position.clone().normalize());
      pose.rotateY(i * 2.1);
      pose.rotateX(0.5);
      pose.scale.set(0.3, 0.46, 0.34);
    });
    const core = new Mesh(new SphereGeometry(0.66, 32, 20), new MeshStandardMaterial({ color: leaf, roughness: 0.9 }));
    const silk = new MeshPhysicalMaterial({ color: ribbon, roughness: 0.4, sheen: 1, side: DoubleSide });
    const rope = new Mesh(new PlaneGeometry(0.11, 9, 1, 1).translate(0, 5.4, 0), silk);
    const tail = new Group();
    tail.position.y = -0.8;
    for (const [x, long, bend] of [[-0.09, 1.35, 0.16], [0.1, 1.6, -0.2], [0, 1.1, 0.08]]) {
      const strip = new PlaneGeometry(0.12, long, 1, 24).translate(0, -long / 2, 0);
      const p = strip.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = -p.getY(i) / long;
        p.setX(i, p.getX(i) + x * (1 + t * 2) + bend * Math.sin(t * 4.2));
        p.setZ(i, 0.16 * Math.sin(t * 6 + x * 20));
      }
      strip.computeVertexNormals();
      tail.add(new Mesh(strip, silk));
    }
    return { parts: [core, leaves, roses, rope, tail], tail };
  },
};

export class Ornaments {
  /** font: for a symbol painted on them. */
  constructor(scene, metal, spec, { font }) {
    this.list = [];
    if (!BUILD[spec.kind]) return;
    const halo = spec.halo && new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { power: { value: 0.3 }, tint: { value: new Color(spec.halo) } },
      vertexShader: 'varying vec2 vAt; void main(){ vAt = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float power; uniform vec3 tint; varying vec2 vAt; void main(){ float r = length(vAt); gl_FragColor = vec4(tint * exp(-r * r * 4.5) * max(1. - r, 0.) * power, 1.); }',
    });
    this.halo = halo;
    this.list = [-1, 1].map((side) => {
      const made = BUILD[spec.kind](spec, { metal, font, side });
      const arm = new Group(); // it swings around the far end of its rope
      const body = new Group();
      body.add(...made.parts);
      if (halo) {
        const light = new Mesh(new PlaneGeometry(5.2, 5.2), halo);
        light.position.z = -1.1;
        light.renderOrder = -5;
        body.add(light);
      }
      arm.add(body);
      scene.add(arm);
      return { side, arm, body, tail: made.tail, turning: made.turning, glow: made.glow, rope: made.floats ? -2.9 : ROPE, angle: 0, speed: 0, trail: 0 };
    });
  }

  /** half: from the middle of the machine to the edge of its column. They hang in the gap between the glass and that edge. */
  hang(half, top) {
    const size = clamp((half - 0.95) * 0.34, 0.2, 0.5);
    for (const { arm, body, side, rope } of this.list) {
      arm.position.set(side * (half - size * 1.16), top - size * (rope < 0 ? 1.35 : 1.12) + rope * size * 2, -0.3);
      body.position.y = -rope * size * 2;
      body.scale.setScalar(size * (rope < 0 ? 0.8 : 1));
      body.rotation.y = -side * 0.12;
    }
  }

  step(dt, wind, clock, glow) {
    let moving = wind > 0;
    for (const l of this.list) {
      const gust = wind * Math.sin(clock * 2.3 + l.side * 0.8) * 0.5 + wind * l.side * 0.16;
      l.speed += (gust - l.angle * 9 - l.speed * 0.7) * dt;
      l.angle += l.speed * dt;
      l.trail += (l.angle - l.trail) * (1 - Math.exp(-dt * 5));
      l.arm.rotation.z = l.rope < 0 ? -l.angle : l.angle;
      if (l.tail) l.tail.rotation.z = (l.trail - l.angle) * 3.2;
      if (l.turning && glow > 0.01) { l.turning.rotation.y += dt * 0.7 * glow; moving = true; }
      if (Math.abs(l.angle) > 4e-4 || Math.abs(l.speed) > 1e-3) moving = true;
      l.glow?.(glow);
    }
    if (this.halo) this.halo.uniforms.power.value = 0.3 + glow * 0.5;
    return moving && this.list.length > 0;
  }

  nudge(push) {
    for (const l of this.list) l.speed += push * l.side;
  }
}
