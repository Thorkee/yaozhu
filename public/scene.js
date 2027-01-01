// The 3D stage: the machine, the balls, the lights, the camera, and a whole draw from the first spin to the winner.
import {
  AdditiveBlending, BackSide, CircleGeometry, Color, CubeCamera, CustomBlending, CylinderGeometry, DirectionalLight, DoubleSide, FrontSide,
  HalfFloatType, LatheGeometry, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NeutralToneMapping, NoBlending, OneFactor, OneMinusSrcAlphaFactor, VSMShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Quaternion, Scene, ShaderMaterial, ShadowMaterial, SphereGeometry, Vector2, Vector3, Vector4, WebGLCubeRenderTarget,
  WebGLRenderer, WebGLRenderTarget,
} from './vendor/three.js';
import { dressBalls, paintBall } from './ball.js';
import { CARDS, isCard, isName } from './cards.js';
import { Celebration, Sparks } from './celebration.js';
import { linear } from './color.js';
import { Ornaments } from './ornaments.js';
import { Drum } from './physics.js';
import * as sound from './sound.js';

const R = 1.5;
const FLOOR = -2.75;
const PIPE_Y = FLOOR + 0.68;
const PIPE_R = 0.37;
const PIPE_END = 1.34;
const DISH_Z = 2.06;
const MAX_BALLS = 64;
const TOP = 1.9;
const BOTTOM = -3.62;
const WIDTH = 3.3;
const TILT = (7 * Math.PI) / 180;
const FRONT = 1; // the winning balls and the celebration are on this layer, drawn in front of the blurred background

// Camera positions. zoom: how close, y: the height it looks at, yaw: how far around the side, drop: on tall screens, how far towards the middle
const WIDE = { zoom: 1, y: (TOP + BOTTOM) / 2, yaw: 0, drop: 0 };
const GLOBE = { zoom: 1.48, y: -0.08, yaw: 0, drop: 1 };
const PULL = { zoom: 1.72, y: -0.95, yaw: -0.12, drop: 1 };
const MOUTH = { zoom: 2.05, y: -2.2, yaw: 0.3, drop: 1 };
const QUEUE = { zoom: 1.3, y: -1.35, yaw: 0.12, drop: 1 };
const HIDE = Math.PI / 2; // the number is turned to the side and cannot be seen from the front
const MAX_NEAR = 10;

/** A color as GLSL: linear light, scaled. */
const glsl = (hex, power = 1) => `vec3(${linear(hex).map((v) => (v * power).toFixed(4)).join(', ')})`;
const vec = (values) => `vec3(${values.map((v) => v.toFixed(4)).join(', ')})`;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = {
  linear: (k) => k,
  in: (k) => k * k,
  out: (k) => 1 - (1 - k) ** 3,
  inOut: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  settle: (k) => 1 - 2 ** (-9 * k) * Math.cos(k * Math.PI * 2.4) * (1 - k),
};
const X_AXIS = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const m4 = new Matrix4();
const v1 = new Vector3();
const v2 = new Vector3();
const q1 = new Quaternion();

const ballRadius = (count) => clamp(R * Math.cbrt(0.25 / Math.max(count, 1)), 0.2, 0.34);

/**
 * The gloss of a ball. Balls nearby block some of the light, the closer the more, and lend some of the room's color: that is what gives a heap of balls its weight.
 * near: where the neighbours are in camera space, and how big. Updated every frame.
 */
function glossy(map, near, smear, bounce) {
  const material = new MeshPhysicalMaterial({ map, roughness: 0.2, ior: 1.7, clearcoat: 1, clearcoatRoughness: 0.03 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.near = { value: near };
    shader.uniforms.smear = smear;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 near[${MAX_NEAR}];\nuniform float smear;`)
      .replace('#include <map_fragment>', `
        vec4 paint = texture2D(map, vMapUv);
        if (smear > .0008) { // spinning fast: average what passed through this pixel
          paint = vec4(0.);
          float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
          for (int i = 0; i < 24; i++) paint += texture2D(map, vMapUv + vec2(((float(i) + grain) / 24. - .5) * smear, 0.)) / 24.;
        }
        diffuseColor *= paint;`)
      .replace('#include <aomap_fragment>', `
        float open = 1.;
        for (int i = 0; i < ${MAX_NEAR}; i++) {
          if (near[i].w <= 0.) break;
          vec3 d = near[i].xyz + vViewPosition;
          float l = length(d);
          float h = near[i].w / l;
          float lean = clamp((dot(normal, d / l) + h) / (1. + h), 0., 1.);
          open *= 1. - lean * lean * h * h;
        }
        open = clamp(open, 0., 1.);
        vec3 shade = pow(vec3(open), ${vec(bounce)});
        reflectedLight.indirectDiffuse *= shade;
        reflectedLight.directDiffuse *= mix(vec3(1.), shade, .6);
        reflectedLight.indirectSpecular *= shade;
        // What faces the viewer is the number. Reflections are kept low there so it can be read, and bright at the edge so it still shines
        float front = smoothstep(.45, .85, dot(normal, normalize(vViewPosition)));
        float shine = mix(.75, .13, front);
        reflectedLight.indirectSpecular *= shine;
        reflectedLight.directSpecular *= shine * .5;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= open * shine;
          clearcoatSpecularDirect *= shine * .5;
        #endif`);
  };
  material.customProgramCacheKey = () => 'yaozhu-ball';
  return material;
}

/** Spotlights behind the machine. They sweep while the balls fly and meet at the mouth when one comes out. */
class Beams {
  constructor(scene, color) {
    const shape = new PlaneGeometry(1, 1).translate(0, -0.5, 0);
    this.list = [-3.3, -1.25, 1.25, 3.3].map((x, i) => {
      const mesh = new Mesh(shape, new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
        uniforms: { power: { value: 0 } },
        vertexShader: `varying vec2 at; void main(){
          at = vec2(uv.x * 2. - 1., 1. - uv.y);
          vec3 p = position; p.x *= mix(.12, 1., at.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
        fragmentShader: `uniform float power; varying vec2 at; void main(){
          float side = exp(-at.x * at.x * 3.4) * max(1. - at.x * at.x, 0.);
          float down = smoothstep(0., .08, at.y) * pow(clamp(1. - at.y, 0., 1.), 1.3);
          gl_FragColor = vec4(${glsl(color)} * side * down * power, 1.); }`,
      }));
      mesh.position.set(x, 3.5, -1.9);
      mesh.scale.set(1.9, 6.6, 1);
      mesh.renderOrder = -6;
      scene.add(mesh);
      return { mesh, x, i, angle: 0 };
    });
  }

  step({ night, blur, drum, clock, calm }, dt) {
    const power = calm ? 0 : night * (1 - blur) * 0.42;
    for (const beam of this.list) {
      beam.mesh.visible = power > 0.004;
      if (!beam.mesh.visible) continue;
      const sweep = Math.sin(clock * (1.1 + beam.i * 0.17) + beam.i * 1.9) * 0.55 - beam.x * 0.06;
      const mouth = Math.atan2(-beam.x, 3.5 - PIPE_Y);
      const to = drum.stir > 0.5 ? sweep : mouth;
      beam.angle += (to - beam.angle) * (1 - Math.exp(-dt * (drum.stir > 0.5 ? 3 : 5)));
      beam.mesh.rotation.z = beam.angle;
      beam.mesh.material.uniforms.power.value = power;
    }
  }
}

export class Stage3D {
  /** theme: from themeFor(). pace: how long a draw takes, 1 is normal. flashes: fireworks and firecrackers. music: a tune from sound.js, or 'off'. */
  constructor(canvas, boxes, { theme, calm = false, pace = 1, flashes = true, music = theme.music }) {
    Object.assign(this, { boxes, theme, calm, pace });
    dressBalls(theme);
    sound.setVoice(theme.voice);
    this.spark = new Color(theme.glow).multiplyScalar(1.6);
    // Light that bounces off a colored room keeps that color: the deeper between the balls, the more of it.
    const room = linear(theme.back.base);
    const most = Math.max(...room, 0.02);
    this.bounce = room.map((v) => 0.95 + 0.62 * (1 - Math.cbrt(v / most)));
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = VSMShadowMap;
    this.renderer.autoClear = false;

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(30, 1, 0.1, 60);
    this.scene.add(this.camera);

    this.drum = new Drum(R * 0.985, (speed, p, glass) => sound.knock(speed, p.x, glass));
    this.sphere = new SphereGeometry(1, 64, 48);
    this.heroes = [];
    this.jobs = new Set();
    this.rate = 1;
    this.blur = 0;
    this.night = 0; // how far the lights in the hall have gone down
    this.lens = 0; // how blurred the edges are in a close-up
    this.tempo = 1; // how fast time passes for the balls, slower when one comes out
    this.shot = { ...WIDE };
    this.pointer = new Vector2();
    this.look = new Vector2();
    this.dirty = true;
    this.clock = 0;

    this.buildLight();
    this.buildBackdrop();
    this.buildMachine();
    const font = `"Yaozhu Black", "Yaozhu Black All", "${theme.font}", "PingFang SC", "Microsoft YaHei", sans-serif`;
    this.ornaments = new Ornaments(this.scene, this.metal, theme.hang, { font });
    this.beams = new Beams(this.scene, theme.beam);
    this.celebration = new Celebration(this.camera, theme, { calm, flashes, music, font });
    if (!calm) {
      this.dust = new Sparks(600);
      this.scene.add(this.dust.mesh);
    }
    this.buildPost();

    new ResizeObserver(() => this.fit()).observe(canvas);
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || calm) return;
      this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    });
    this.fit();
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ---------- The set ----------

  buildLight() {
    const { back, glow } = this.theme;
    // A photo studio: a colored room with a few softboxes. Every highlight on the balls and the glass comes from them.
    const studio = new Scene();
    const room = new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: new Color(back.base).multiplyScalar(0.3), side: BackSide }));
    studio.add(room);
    const panel = (w, h, power, x, y, z, tint = '#ffffff') => {
      // Bright in the middle and fading at the edges, as a softbox does
      const mesh = new Mesh(new PlaneGeometry(w, h), new ShaderMaterial({
        side: DoubleSide, transparent: true, uniforms: { light: { value: new Color(tint).multiplyScalar(power) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform vec3 light; varying vec2 vUv;
          void main(){ vec2 e = smoothstep(1., .55, abs(vUv)); gl_FragColor = vec4(light * mix(.45, 1., smoothstep(-1., 1., vUv.y)), e.x * e.y); }`,
      }));
      mesh.position.set(x, y, z);
      mesh.lookAt(0, 0, 0);
      studio.add(mesh);
    };
    panel(11, 8, 9, -2, 12, 3);
    panel(4.6, 11, 8, -11, 3, 6);
    panel(2, 10, 5, 11.5, 2, 4);
    panel(12, 5, 1.5, 0, 1, 14, '#fff0e2');
    for (const x of [-8, 8]) { // the two ornaments, reflected in the balls and the glass
      const lamp = new Mesh(new SphereGeometry(1.3, 24, 16), new MeshBasicMaterial({ color: new Color(this.theme.hang.halo ?? glow).multiplyScalar(this.theme.hang.kind === 'none' ? 0.5 : 7) }));
      lamp.position.set(x, 4.2, 6.5);
      studio.add(lamp);
    }
    const floor = new Mesh(new CircleGeometry(14, 32), new MeshBasicMaterial({ color: new Color(back.base).multiplyScalar(0.62) }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -7;
    studio.add(floor);

    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(studio, 0.015).texture;
    pmrem.dispose();
    this.reflections = new WebGLCubeRenderTarget(512, { type: HalfFloatType, generateMipmaps: false });
    new CubeCamera(0.1, 50, this.reflections).update(this.renderer, studio);

    const key = new DirectionalLight('#fffaf3', 2.8);
    key.position.set(-2.9, 9, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4.2, bottom: -4.2, near: 1, far: 18 });
    key.shadow.radius = 13;
    key.shadow.blurSamples = 25;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.layers.enableAll();
    this.scene.add(key);
    // The winning ball is large, and its lower half would look gray without a light of its own
    const fill = new DirectionalLight('#fff3e6', 1.5);
    fill.position.set(1.5, -3, 6);
    fill.layers.set(FRONT);
    this.scene.add(fill);
    this.scene.environmentIntensity = 1.25;
  }

  buildBackdrop() {
    this.backdrop = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        center: { value: new Vector2(0.5, 0.5) }, aspect: { value: 1 }, unit: { value: 1 },
        lit: { value: new Color(this.theme.back.lit) }, base: { value: new Color(this.theme.back.base) }, dark: { value: new Color(this.theme.back.dark) },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: `varying vec2 vUv; uniform vec2 center; uniform float aspect, unit; uniform vec3 lit, base, dark;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 d = (vUv - center) * vec2(aspect, 1.) / unit;
          float glow = exp(-dot(d, d) * .55);
          vec3 c = mix(base, lit, glow);
          c = mix(c, dark, smoothstep(.5, 3.6, length(d * vec2(.8, 1.)) ) * .62);
          c += (hash(gl_FragCoord.xy) - .5) * .006;
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -10;
    this.scene.add(this.backdrop);

    const ground = new Mesh(new PlaneGeometry(30, 30), new ShadowMaterial({ color: this.theme.shade, opacity: 0.5 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = FLOOR;
    ground.receiveShadow = true;
    ground.renderOrder = -9;
    this.scene.add(ground);

    // The soft shadow where the base touches the ground
    const contact = new Mesh(new PlaneGeometry(6, 6), new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vUv;
        void main(){
          float a = smoothstep(.72, .3, length(vUv)) * .55 + smoothstep(.34, .17, length(vUv - vec2(0., -.69))) * .4;
          gl_FragColor = vec4(${glsl(this.theme.shade)}, a);
        }`,
    }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = FLOOR + 0.004;
    contact.renderOrder = -8;
    this.scene.add(contact);
  }

  buildMachine() {
    const { body: paint, trim, dish: china } = this.theme.machine;
    const lacquer = new MeshPhysicalMaterial({ color: paint, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08 });
    const metal = this.metal = new MeshStandardMaterial({ color: trim, metalness: 1, roughness: 0.16 });
    const cream = new MeshPhysicalMaterial({ color: china, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
    const solid = (geometry, material, shadow = true) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    };
    const turned = (points, segments = 96) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), segments);

    // The base: a lacquered drum with a waist
    const body = [[0, FLOOR], [1.14, FLOOR], [1.19, FLOOR + 0.03], [1.2, FLOOR + 0.08]];
    for (let i = 0; i <= 28; i++) {
      const k = i / 28;
      body.push([mix(1.18, 0.74, 1 - (1 - k) ** 1.7) + Math.sin(k * Math.PI) * 0.06, mix(FLOOR + 0.12, -1.42, k)]);
    }
    body.push([0.72, -1.39], [0.66, -1.37], [0, -1.37]);
    solid(turned(body), lacquer);

    const ring = (radius, thick, y, material) => {
      const points = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        points.push([radius + Math.cos(a) * thick, y + Math.sin(a) * thick * 1.15]);
      }
      return solid(turned(points), material);
    };
    ring(0.67, 0.075, -1.345, metal);

    // The mouth: a short pipe to the front, dark inside
    const pipe = [[0, 0.9], [0, PIPE_END - 0.06], [0.015, PIPE_END - 0.02], [0.045, PIPE_END], [0.075, PIPE_END - 0.02], [0.09, PIPE_END - 0.06], [0.09, 0.8]]
      .map(([x, y]) => [PIPE_R + x, y]);
    const mouth = solid(turned(pipe), metal);
    mouth.material = metal.clone();
    mouth.material.side = DoubleSide;
    mouth.rotation.x = Math.PI / 2;
    mouth.position.y = PIPE_Y;
    const dark = new Mesh(new CylinderGeometry(PIPE_R * 0.985, PIPE_R * 0.985, 0.3, 48, 1, true), new ShaderMaterial({
      side: BackSide,
      vertexShader: 'varying float k; void main(){ k = position.y / .3 + .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying float k; void main(){ gl_FragColor = vec4(mix(${glsl(this.theme.shade, 0.3)}, ${glsl(trim, 0.28)}, k * k), 1.); }`,
    }));
    dark.rotation.x = Math.PI / 2;
    dark.position.set(0, PIPE_Y, PIPE_END - 0.19);
    this.scene.add(dark);
    const end = new Mesh(new CircleGeometry(PIPE_R, 48), new MeshBasicMaterial({ color: new Color(this.theme.shade).multiplyScalar(0.35) }));
    end.position.set(0, PIPE_Y, PIPE_END - 0.24);
    this.scene.add(end);

    // The shallow dish that catches the ball
    const dish = [[0, 0.05], [0.3, 0.055], [0.46, 0.09], [0.56, 0.17], [0.6, 0.23], [0.63, 0.25], [0.66, 0.235], [0.66, 0.2], [0.6, 0.08], [0.5, 0.01], [0, 0]];
    const plate = solid(turned(dish), cream);
    plate.material.side = DoubleSide;
    plate.castShadow = false;
    plate.position.set(0, FLOOR, DISH_Z);

    // The glass: only reflections and an edge, no real refraction, so the numbers inside stay readable
    const rim = linear(this.theme.back.lit).map((v, _, all) => 0.45 + (0.55 * v) / Math.max(...all));
    const glass = (side) => new ShaderMaterial({
      transparent: true, depthWrite: false, side,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { env: { value: this.reflections.texture }, inner: { value: side === BackSide ? 1 : 0 } },
      vertexShader: `varying vec3 vN, vW; void main(){
        vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform samplerCube env; uniform float inner; varying vec3 vN, vW;
        void main(){
          vec3 v = normalize(vW - cameraPosition);
          vec3 n = normalize(vN) * (inner > .5 ? -1. : 1.);
          float facing = clamp(-dot(v, n), 0., 1.);
          float f = .07 + .93 * pow(1. - facing, 4.);
          vec3 r = reflect(v, n);
          vec3 light = textureCube(env, vec3(-r.x, r.yz)).rgb;
          float edge = pow(1. - facing, 3.);
          vec3 c = light * f * (inner > .5 ? .35 : .95);
          float a = inner > .5 ? edge * .28 : clamp(edge * .42 + f * .25, 0., .8);
          c += ${vec(rim)} * edge * (inner > .5 ? .05 : .16);
          gl_FragColor = vec4(c, a);
        }`,
    });
    const globe = new SphereGeometry(R, 96, 64);
    const back = new Mesh(globe, glass(BackSide));
    back.renderOrder = 1;
    const front = new Mesh(globe, glass(FrontSide));
    front.renderOrder = 5;
    this.scene.add(back, front);

    // The small cap on top
    solid(turned([[0, 1.72], [0.1, 1.715], [0.16, 1.68], [0.17, 1.63], [0.14, 1.58], [0.1, 1.555], [0.24, 1.53], [0.3, 1.49], [0.31, 1.455], [0.2, 1.47], [0, 1.48]]), metal);
  }

  buildPost() {
    const options = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter };
    this.sharp = new WebGLRenderTarget(1, 1, { ...options, samples: 4 });
    this.soft = [0, 1].map(() => new WebGLRenderTarget(1, 1, { ...options, depthBuffer: false }));
    this.quad = new Mesh(new PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene = new Scene();
    this.quadScene.add(this.quad);
    const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    const plain = { depthTest: false, depthWrite: false, blending: NoBlending, vertexShader };
    this.gauss = new ShaderMaterial({
      ...plain,
      uniforms: { map: { value: null }, step: { value: new Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 step;
        void main(){
          vec3 c = texture2D(map, vUv).rgb * .2270270270;
          c += (texture2D(map, vUv + step * 1.3846153846).rgb + texture2D(map, vUv - step * 1.3846153846).rgb) * .3162162162;
          c += (texture2D(map, vUv + step * 3.2307692308).rgb + texture2D(map, vUv - step * 3.2307692308).rgb) * .0702702703;
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    this.compose = new ShaderMaterial({
      ...plain,
      uniforms: { sharp: { value: this.sharp.texture }, soft: { value: null }, blur: { value: 0 }, lens: { value: 0 }, night: { value: 0 }, center: { value: new Vector2(0.5, 0.5) }, aspect: { value: 1 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D sharp, soft; uniform float blur, lens, night, aspect; uniform vec2 center;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float off = length((vUv - center) * vec2(min(aspect, 1.6), 1.));
          float haze = max(smoothstep(0., .22, blur), smoothstep(.2, .62, off) * lens);
          vec3 c = mix(texture2D(sharp, vUv).rgb, texture2D(soft, vUv).rgb, haze);
          // While the balls fly, the edges go dark and only the machine stays lit; for the winner the whole background goes down so the light can shine
          float around = smoothstep(.12, .85, length((vUv - center) * vec2(aspect, 1.)));
          c *= mix(vec3(1.), ${vec(this.theme.night)}, night * mix(around, .92, blur));
          c += (hash(gl_FragCoord.xy) - .5) * .004;
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  // ---------- Framing: the machine goes exactly where the page has left room for it ----------

  fit() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(5.2e6 / (w * h)));
    const turned = this.size && Math.abs(w / this.size.w - 1) > 0.1;
    this.size = { w, h };
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
    this.sharp.setSize(pw, ph);
    this.soft.forEach((t) => t.setSize(Math.ceil(pw / 4), Math.ceil(ph / 4)));

    const box = this.boxes.machine.getBoundingClientRect();
    const perUnit = Math.min(box.height / (TOP - BOTTOM), box.width / WIDTH);
    this.half = Math.tan((this.camera.fov * Math.PI) / 360);
    this.perUnit = perUnit;
    this.middle = box.top + box.height / 2;
    this.spare = Math.max(h / 2 - this.middle, 0) * 0.8;
    this.widest = (w * 0.98) / (2 * R * perUnit);
    this.distance = h / (2 * this.half * perUnit);
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    const u = this.backdrop.material.uniforms;
    u.center.value.set(cx / w, 1 - (cy - ((TOP + BOTTOM) / -2) * perUnit * 1) / h);
    u.aspect.value = w / h;
    u.unit.value = (perUnit * 2.4) / h;
    this.compose.uniforms.center.value.x = cx / w;
    this.compose.uniforms.aspect.value = w / h;
    this.ornaments.hang(Math.min(box.width / 2 + 14, w / 2 - 6) / perUnit, (TOP + BOTTOM) / 2 + box.height / 2 / perUnit);
    this.aim(0);
    if (turned && this.heroes.length) this.celebration.refit(this.size, this.heroFrame(this.heroes.length, this.heroes[0].ball.r));
    this.dirty = true;
  }

  aim(dt) {
    const follow = 1 - Math.exp(-dt * 3.5);
    const before = this.look.x + this.look.y * 7;
    this.look.lerp(this.pointer, follow);
    if (Math.abs(before - this.look.x - this.look.y * 7) > 1e-5) this.dirty = true;
    const { zoom, yaw: orbit, drop } = this.shot;
    const aimY = this.shot.y + (drop * this.spare) / (this.perUnit * zoom);
    this.compose.uniforms.center.value.y = 1 - (this.middle + drop * this.spare) / this.size.h;
    const yaw = this.look.x * 0.11 + orbit;
    const pitch = TILT + this.look.y * 0.045;
    const d = this.distance / zoom;
    this.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, aimY + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
    this.camera.lookAt(0, aimY, 0);
    this.camera.updateMatrixWorld();
  }

  /** Where in space a ball must be to appear at (x, y) on the screen with a radius of px pixels. */
  place(x, y, px, radius, target) {
    const { w, h } = this.size;
    const depth = (h * radius) / (2 * this.half * px);
    target.set((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const forward = this.camera.getWorldDirection(v2);
    return target.multiplyScalar(depth / target.dot(forward)).add(this.camera.position);
  }

  // ---------- Timeline ----------

  tween(seconds, step, curve = ease.inOut) {
    return new Promise((resolve) => this.jobs.add({ t: 0, seconds, step, curve, resolve }));
  }

  /** Moves the camera to another position. */
  move(to, seconds, curve = ease.inOut) {
    const from = { ...this.shot };
    // On narrow screens, never so close that the glass is cut off
    const narrow = Math.min(this.size.w / this.size.h, 1);
    to = { ...to, yaw: to.yaw * narrow, zoom: Math.min(to.zoom, Math.max(1, this.widest * (to === GLOBE ? 1 : 1.3))) };
    const turn = (this.turn = {}); // a new move replaces the one before
    return this.tween(seconds, (k) => {
      if (turn !== this.turn) return;
      for (const key in to) this.shot[key] = mix(from[key], to[key], k);
    }, curve);
  }

  slide(key, to, seconds) {
    const from = this[key];
    return this.tween(seconds, (k) => { this[key] = mix(from, to, k); });
  }

  wait(seconds) {
    return this.tween(seconds, () => {}, ease.linear);
  }

  runJobs(dt) {
    for (const job of [...this.jobs]) {
      job.t += dt * this.rate;
      const k = clamp(job.t / job.seconds);
      job.step(job.curve(k), k);
      if (k >= 1) {
        this.jobs.delete(job);
        job.resolve();
      }
    }
    if (this.jobs.size) this.dirty = true;
  }

  // ---------- Balls ----------

  makeBall(number, r) {
    const map = paintBall(number, 256);
    const near = Array.from({ length: MAX_NEAR }, () => new Vector4());
    const smear = { value: 0 };
    const mesh = new Mesh(this.sphere, glossy(map, near, smear, this.bounce));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    mesh.scale.setScalar(r);
    this.scene.add(mesh);
    return { number, r, mesh, near, smear, p: mesh.position, q: mesh.quaternion, v: new Vector3(), w: new Vector3(), seed: Math.random() * 6.28, held: false };
  }

  relabel(ball, number, texture) {
    ball.mesh.material.map.dispose();
    ball.mesh.material.map = texture ?? paintBall(number, 256);
    ball.number = number;
  }

  dispose(ball) {
    this.scene.remove(ball.mesh);
    ball.mesh.material.map.dispose();
    ball.mesh.material.dispose();
  }

  /**
   * Makes the balls in the glass match what can still come out. entries: { numbers, min, max, cards, names, gone }.
   * When there are too many, 64 stand in for all of them, with some of every kind.
   */
  fill({ numbers, min, max, cards, names, gone }, { settled = false } = {}) {
    const people = new Set(names);
    const has = (n) => !gone.has(n) && (isCard(n) ? cards : isName(n) ? people.has(n) : numbers && n >= min && n <= max);
    const kindOf = (n) => (isCard(n) ? 'cards' : isName(n) ? 'names' : 'numbers');
    let figures = numbers ? max - min + 1 : 0;
    for (const n of gone) if (!isCard(n) && !isName(n) && n >= min && n <= max) figures -= numbers ? 1 : 0;
    const lists = { cards: CARDS.filter(has), names: names.filter(has) };
    const size = { cards: lists.cards.length, names: lists.names.length, numbers: figures };
    const total = size.cards + size.names + size.numbers;
    const target = Math.min(MAX_BALLS, total);
    const r = ballRadius(target);
    // Everybody gets a fair share of the 64 places, but never fewer than 14 if there are that many.
    const want = { cards: 0, names: 0, numbers: 0 };
    const kinds = Object.keys(want).filter((kind) => size[kind] > 0).sort((a, b) => size[a] - size[b]);
    let left = target;
    let rest = total;
    for (const kind of kinds) {
      want[kind] = Math.min(size[kind], left, Math.max(Math.round((left * size[kind]) / rest), Math.min(14, Math.floor(target / kinds.length))));
      left -= want[kind];
      rest -= size[kind];
    }

    const keep = [];
    for (const ball of this.drum.balls) {
      const kind = kindOf(ball.number);
      if (has(ball.number) && Math.abs(ball.r - r) < 0.03 && want[kind] > 0) { keep.push(ball); want[kind]--; } else this.dispose(ball);
    }
    this.drum.balls = keep;
    const shown = new Set(keep.map((b) => b.number));
    const fresh = [];
    const take = (list, count) => { for (; count > 0; count--) fresh.push(list.splice(Math.floor(Math.random() * list.length), 1)[0]); };
    for (const kind of ['cards', 'names']) take(lists[kind].filter((n) => !shown.has(n)), want[kind]);
    if (figures <= MAX_BALLS * 2) {
      const all = [];
      if (numbers) for (let n = min; n <= max; n++) if (has(n) && !shown.has(n)) all.push(n);
      take(all, want.numbers);
    } else {
      for (let missing = want.numbers; missing > 0;) {
        const n = min + Math.floor(Math.random() * (max - min + 1));
        if (!has(n) || shown.has(n)) continue;
        shown.add(n);
        fresh.push(n);
        missing--;
      }
    }
    // Shuffled first, so that the kinds are mixed in the glass
    while (fresh.length) this.drum.add(this.makeBall(fresh.splice(Math.floor(Math.random() * fresh.length), 1)[0], keep[0]?.r ?? r));
    this.drum.wake();
    if (settled) {
      this.drum.settle(2.5);
      this.warm();
    }
    this.dirty = true;
  }

  /** Draws everything once before the picture is shown, so nothing has to be prepared at the moment of the winner. */
  warm() {
    if (!this.size) return;
    const ball = this.makeBall(8, 0.3);
    this.toFront(ball);
    this.face(ball);
    const hide = this.celebration.rehearse();
    const shown = [this.dust?.mesh, ...this.beams.list.map((b) => b.mesh)].filter(Boolean);
    for (const mesh of shown) mesh.visible = true;
    this.blur = 0.5;
    this.aim(0);
    this.draw();
    this.blur = 0;
    for (const mesh of shown) mesh.visible = false;
    hide();
    this.dispose(ball);
    this.dirty = true;
  }

  // ---------- One draw ----------

  /** Where on the screen the winning balls come to rest. */
  spots(n) {
    const { cols, rows, cell, x, y, px } = this.heroGrid(n);
    return Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - cols * (rows - 1) : cols;
      return { x: x + ((i % cols) - (inRow - 1) / 2) * cell, y: y + (row - (rows - 1) / 2) * cell, r: px };
    });
  }

  skip() {
    if (this.playing) this.rate = 7;
  }

  async play(numbers) {
    this.playing = true;
    this.rate = 1;
    const many = numbers.length > 1;
    const faces = numbers.map((n) => paintBall(n, many ? 1024 : 2048));
    await this.clear();

    this.cue?.('roll');
    sound.blow(1);
    this.slide('night', this.calm ? 0.4 : 0.8, 1.2);
    const wind = { level: 0 };
    const setWind = (to, seconds) => {
      const from = wind.level;
      return this.tween(seconds, (k) => {
        wind.level = mix(from, to, k);
        this.drum.stir = wind.level < 0.01 ? 0 : wind.level;
        this.drum.wake();
      }, ease.inOut);
    };
    setWind(1, 0.5);
    this.move(this.calm ? WIDE : GLOBE, many ? 1.6 : 2);
    await this.roll(this.calm ? 0.9 : (many ? 2.1 : 2.4) * this.pace);

    if (many) {
      const flights = [];
      for (let i = 0; i < numbers.length; i++) {
        const last = i === numbers.length - 1;
        if (i === 0 && !this.calm) this.move(QUEUE, 0.8);
        if (last) { setWind(0, 0.8); sound.blow(0); }
        const ball = await this.release(numbers[i], faces[i], 0.34);
        await this.emerge(ball, { quick: true });
        this.cue?.('hop');
        flights.push(this.collect(ball, i, numbers.length));
      }
      await Promise.all(flights);
      await this.wait(0.3);
      this.cue?.('hold');
      sound.rise(0.95);
      this.celebration.ready(this.size, this.heroFrame(numbers.length, this.heroes[0].ball.r));
      this.slide('night', 1, 0.9);
      this.move(WIDE, 0.95);
      await this.tween(0.95, (k) => {
        this.blur = k;
        for (const hero of this.heroes) hero.merge = k;
      });
      this.celebrate();
    } else {
      setWind(0, 0.9);
      sound.blow(0);
      if (!this.calm) { // the drums stop, time slows down, the camera follows that one ball
        this.slide('tempo', 0.28, 0.35);
        this.slide('lens', 0.7, 0.8);
        this.move(PULL, 0.95);
        sound.hold();
        this.cue?.('hold');
      }
      const ball = await this.release(numbers[0], faces[0], this.calm ? 0.6 : 1.05);
      this.slide('tempo', 1, 0.6);
      if (!this.calm) this.move(MOUTH, 0.75);
      await this.emerge(ball, { quick: false });
      await this.wait(this.calm ? 0.1 : 0.25);
      await this.unveil(ball);
    }
    this.rate = 1;
    this.playing = false;
  }

  celebrate() {
    this.celebration.reveal();
    this.cue?.('party');
  }

  /** The drum gets faster and faster until the ball comes out. */
  roll(seconds) {
    let next = 0;
    return this.tween(seconds, (_, t) => {
      if (t < next || t >= 1) return;
      sound.drum(0.3 + t * 0.55);
      this.ornaments.nudge(0.03 + t * 0.05);
      next = t + mix(0.21, 0.065, Math.sqrt(t)) / seconds;
    }, ease.linear);
  }

  /** The ball lands in the dish and a handful of sparks fly up. */
  glint(count) {
    if (!this.dust) return;
    const at = new Vector3(0, FLOOR + 0.28, DISH_Z);
    const v = new Vector3();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 0.6 + Math.random() * 1.9;
      v.set(Math.cos(a) * out, 1.4 + Math.random() * 3.4, Math.sin(a) * out * 0.6);
      this.dust.add(at, v, { born: this.clock, life: 0.4 + Math.random() * 0.6, hue: this.spark, size: 0.03 + Math.random() * 0.03, drag: 1.6, fall: 7, tail: 0.07 });
    }
  }

  /** Golden dust flies around with the balls. */
  swirl(dt) {
    if (!this.dust) return;
    if (this.drum.stir > 0.3) {
      this.due = (this.due ?? 0) + dt * 190 * this.drum.stir;
      const at = new Vector3();
      const v = new Vector3();
      for (; this.due >= 1; this.due--) {
        at.randomDirection().multiplyScalar(R * 0.82 * Math.cbrt(Math.random()));
        v.set(-at.z, 0.2 + Math.random() * 0.7, at.x).multiplyScalar(1.1);
        this.dust.add(at, v, { born: this.clock, life: 0.25 + Math.random() * 0.4, hue: this.spark, size: 0.035 + Math.random() * 0.05, drag: 1.5, tail: 0.06 });
      }
    }
    if (this.dust.step(this.clock)) this.dirty = true;
  }

  /** Picks the winner out of the flying balls and draws it into the hole at the bottom. */
  async release(number, face, seconds) {
    const { balls } = this.drum;
    let ball = balls.find((b) => b.number === number);
    if (!ball) {
      // Only some of the entries are in the glass. The ball furthest back becomes the winner.
      ball = balls.reduce((far, b) => (b.p.z < far.p.z ? b : far), balls[0]) ?? this.makeBall(number, ballRadius(1));
    }
    this.relabel(ball, number, face);
    ball.held = true;
    ball.v.set(0, 0, 0);
    const from = ball.p.clone();
    const to = v1.set(0, -R + ball.r * 0.9, 0).clone();
    const loose = ball.q.clone();
    // First to the front of the glass, then along it down to the bottom: everybody can see which one it is
    const front = this.calm || seconds < 0.5 ? from.clone().lerp(to, 0.5) : new Vector3(from.x * 0.5 + 0.25, -0.35, 2.5);
    await this.tween(seconds, (k, t) => {
      ball.p.set(0, 0, 0).addScaledVector(from, (1 - k) ** 2).addScaledVector(front, 2 * k * (1 - k)).addScaledVector(to, k * k);
      ball.p.clampLength(0, R * 0.985 - ball.r);
      this.face(ball, t * 5, null, HIDE); // the number looks sideways, so nobody can read it early
      ball.q.slerpQuaternions(loose, ball.q.clone(), Math.min(t * 4, 1));
      this.trail(ball);
      ball.mesh.material.emissive.copy(this.spark).multiplyScalar(0.16 * Math.sin(t * Math.PI));
    });
    this.drum.remove(ball);
    for (const v of ball.near) v.w = 0;
    await this.tween(0.2, (k) => { ball.p.y = mix(to.y, to.y - ball.r * 2.6, k); }, ease.in);
    sound.drop();
    return ball;
  }

  /** The chosen ball trails golden dust. */
  trail(ball) {
    if (!this.dust) return;
    const at = new Vector3();
    const v = new Vector3();
    for (let i = 0; i < 6; i++) {
      at.randomDirection().multiplyScalar(ball.r * 1.05).add(ball.p);
      v.randomDirection().multiplyScalar(0.5);
      this.dust.add(at, v, { born: this.clock, life: 0.35 + Math.random() * 0.5, hue: this.spark, size: 0.035 + Math.random() * 0.045, drag: 1.5, tail: 0.08 });
    }
  }

  /** Turns a ball to the camera. turn: how far it has rolled forwards; spin: how far it is turned sideways, at HIDE the number is out of sight. */
  face(ball, turn, tilt = this.look, spin = 0) {
    ball.mesh.updateMatrixWorld();
    m4.lookAt(this.camera.position, ball.p, UP);
    ball.q.setFromRotationMatrix(m4);
    if (tilt) ball.q.multiply(q1.setFromAxisAngle(v1.set(tilt.y, tilt.x, 0).normalize(), tilt.length() * 0.2));
    if (turn) ball.q.multiply(q1.setFromAxisAngle(X_AXIS, turn));
    if (spin) ball.q.multiply(q1.setFromAxisAngle(UP, spin));
  }

  /** Out of the pipe and into the dish, the number still to the side. */
  async emerge(ball, { quick }) {
    const { r } = ball;
    const pipe = PIPE_Y - PIPE_R + r;
    const rest = FLOOR + 0.055 + r;
    const turnAt = (z) => (z - DISH_Z) / r;
    const move = (z, y) => {
      ball.p.set(0, y, z);
      this.face(ball, turnAt(z), null, HIDE);
      ball.turn = turnAt(z);
    };
    move(0.7, pipe);
    await this.wait(quick ? 0.08 : 0.3);
    await this.tween(quick ? 0.26 : 0.5, (k) => move(mix(0.7, PIPE_END + 0.06, k), pipe), ease.in);
    await this.tween(quick ? 0.16 : 0.24, (k, t) => move(mix(PIPE_END + 0.06, DISH_Z - 0.08, t), mix(pipe, rest, t * t)), ease.linear);
    sound.land();
    this.glint(quick ? 16 : 34);
    if (quick) return;
    await this.tween(0.55, (k, t) => {
      const sway = Math.exp(-t * 4) * Math.cos(t * 13) * -0.08;
      move(DISH_Z + sway * (1 - t), rest + Math.abs(Math.sin(t * Math.PI * 2)) * 0.07 * (1 - t) ** 2);
    }, ease.linear);
  }

  toFront(ball) {
    ball.mesh.layers.enable(FRONT);
    ball.inFront = true;
  }

  /** How to arrange the numbers: try every number of columns and take the one with the largest balls, full rows first. */
  heroGrid(n) {
    const box = this.boxes.hero.getBoundingClientRect();
    let best = { score: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const cell = Math.min(box.width / cols, box.height / rows);
      const score = cell * (n % cols ? 1 : 1.15);
      if (score > best.score) best = { cols, rows, cell, score };
    }
    return { ...best, x: box.left + box.width / 2, y: box.top + box.height / 2, px: best.cell * (n === 1 ? 0.47 : 0.41) };
  }

  heroSpot(i, n, target, radius) {
    const { x, y, r } = this.spots(n)[i];
    return this.place(x, y, r, radius, target);
  }

  /** The room the numbers take up on the screen, and how close to the camera the celebration may come. */
  heroFrame(n, radius) {
    const { cols, rows, cell, x, y, px } = this.heroGrid(n);
    const wide = n === 1 ? px : (cols * cell) / 2;
    return {
      x, y, left: x - wide, right: x + wide, unit: n === 1 ? px : Math.max(rows * cell * 0.5, px * 1.3),
      near: (this.size.h * radius) / (2 * this.half * px) + radius * 1.1,
    };
  }

  stripSpot(i, n, target, radius) {
    const box = this.boxes.strip.getBoundingClientRect();
    const cell = Math.min(box.width / n, box.height);
    return this.place(box.left + box.width / 2 + (i - (n - 1) / 2) * cell, box.top + box.height / 2, cell * 0.43, radius, target);
  }

  /** One number: it spins up from the dish to the front while the background blurs, and can only be read when it slows down. */
  async unveil(ball) {
    const from = ball.p.clone();
    const startTurn = ball.turn;
    const seconds = this.calm ? 0.7 : 2.3 * (0.6 + 0.4 * this.pace);
    const hit = 0.8; // the number stops here, exactly when the cymbal roll ends
    const wind = this.calm ? 0.1 : 0.4; // first it starts spinning in the dish
    const laps = this.calm ? 0 : Math.PI * 14;
    const top = (laps * 1.25) / (seconds * hit); // how fast it spins when it leaves the dish, radians per second
    const smear = (speed) => { ball.smear.value = Math.min((speed * 1.5) / 60 / (Math.PI * 2), 0.2); };
    sound.rise(wind + seconds * hit);
    this.celebration.ready(this.size, this.heroFrame(1, ball.r));
    this.slide('night', 1, 0.9);
    this.slide('lens', 0, 0.9 + wind);
    this.move(WIDE, wind + seconds * 0.6);
    const whirl = (top * wind) / 2;
    await this.tween(wind, (_, t) => {
      ball.p.y = from.y + t * t * 0.16;
      if (!this.calm) ball.smear.value = Math.max((top * t * 1.5) / 60 / (Math.PI * 2), Math.min(t * 4, 1) * 0.13);
      this.face(ball, startTurn, null, HIDE + whirl * t * t);
    }, ease.linear);
    const lifted = ball.p.clone();
    this.toFront(ball);
    let landed = null;
    const turned = HIDE + whirl;
    const total = this.calm ? turned : laps + Math.PI - (turned % Math.PI); // ends with the number to the front
    await this.tween(seconds, (k, t) => {
      if (t > 0.35) ball.mesh.castShadow = false;
      const go = ease.inOut(clamp(t / 0.62));
      this.blur = ease.inOut(clamp(t / 0.55));
      const spot = this.heroSpot(0, 1, v1.clone(), ball.r);
      ball.p.lerpVectors(lifted, spot, go);
      const rest = 1 - clamp(t / hit);
      let spin = -total * rest ** 1.25;
      if (rest > 0) smear((total * 1.25 * rest ** 0.25) / (seconds * hit));
      else {
        // A sudden stop, then two small swings
        ball.smear.value = 0;
        const after = (t - hit) * seconds;
        if (!this.calm) spin = 0.2 * Math.sin(after * 11) * Math.exp(-after * 6.5);
      }
      if (landed === null && spin > -0.5) { landed = t; this.celebrate(); }
      this.face(ball, startTurn * (1 - go), this.look, spin);
    }, ease.linear);
    ball.smear.value = 0;
    this.heroes.push({ ball, i: 0, n: 1, merge: 1, turn: 0, arrive: this.clock });
  }

  /** Several numbers: each ball flies to the row at the bottom, and when all are there they grow together. */
  async collect(ball, i, n) {
    const from = ball.p.clone();
    const startTurn = ball.turn;
    this.toFront(ball);
    let rung = false;
    await this.tween(0.62, (k, t) => {
      if (t > 0.3) ball.mesh.castShadow = false;
      const spot = this.stripSpot(i, n, v1.clone(), ball.r);
      ball.p.lerpVectors(from, spot, ease.inOut(t));
      // A little up at first, over the rim of the dish
      ball.p.y += Math.sin(t * Math.PI) * 0.25;
      this.face(ball, startTurn * (1 - t), this.look, -(HIDE + Math.PI * 2) * (1 - ease.out(t)));
      if (!rung && t > 0.7) { rung = true; sound.chime(i); }
    }, ease.linear);
    this.heroes.push({ ball, i, n, merge: 0, turn: 0, arrive: this.clock });
  }

  holdHeroes() {
    const a = new Vector3();
    const b = new Vector3();
    for (const { ball, i, n, merge, leave = 0 } of this.heroes) {
      this.stripSpot(i, n, a, ball.r);
      this.heroSpot(i, n, b, ball.r);
      ball.p.lerpVectors(a, b, merge);
      const size = this.camera.position.distanceTo(ball.p);
      if (!this.calm) ball.p.addScaledVector(UP, Math.sin(this.clock * 1.5 + i * 0.9) * 0.006 * size * merge);
      ball.p.addScaledVector(UP, -leave * size * 1.1);
      this.face(ball, leave * 2);
    }
    if (this.heroes.length) this.dirty = true;
  }

  /** Puts the last result away. */
  async clear() {
    if (!this.heroes.length) return;
    const from = this.blur;
    sound.hush();
    this.move(WIDE, 0.5);
    this.lens = 0;
    this.tempo = 1;
    this.slide('night', 0, 0.5);
    await this.tween(0.5, (k, t) => {
      for (const hero of this.heroes) hero.leave = ease.in(clamp(t * 1.25 - hero.i * 0.03));
      this.blur = from * (1 - k);
      this.celebration.leave(t);
    });
    for (const { ball } of this.heroes) this.dispose(ball);
    this.heroes = [];
    this.beforePlay?.();
  }

  // ---------- Every frame ----------

  frame(dt) {
    if (!this.size) return;
    this.clock += dt;
    this.runJobs(dt);
    this.aim(dt);
    if (!this.drum.asleep) {
      this.drum.advance(dt * this.tempo);
      this.dirty = true;
    }
    this.holdHeroes();
    this.beams.step(this, dt);
    this.swirl(dt);
    if (this.ornaments.step(dt, this.drum.stir, this.clock, this.night)) this.dirty = true;
    if (this.celebration.step(dt)) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
  }

  /** Tells every ball which others are closest, so they can shade each other. */
  crowd() {
    const { balls } = this.drum;
    const view = this.camera.matrixWorldInverse;
    const eyes = balls.map(({ p }) => new Vector3().copy(p).applyMatrix4(view));
    balls.forEach((a, i) => {
      let used = 0;
      for (let j = 0; j < balls.length && used < MAX_NEAR; j++) {
        const reach = (a.r + balls[j].r) * 1.5;
        if (j === i || eyes[i].distanceToSquared(eyes[j]) > reach * reach) continue;
        a.near[used++].set(eyes[j].x, eyes[j].y, eyes[j].z, balls[j].r);
      }
      for (; used < MAX_NEAR; used++) a.near[used].w = 0;
    });
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.camera);
  }

  draw() {
    const { renderer, scene, camera, heroes } = this;
    const lead = scene.children.filter((o) => o.isMesh && o.layers.isEnabled(FRONT));

    // In this pass the winning balls only leave their shadows
    for (const mesh of lead) mesh.material.colorWrite = mesh.material.depthWrite = false;
    camera.layers.set(0);
    renderer.shadowMap.autoUpdate = true;
    this.crowd();
    renderer.setRenderTarget(this.sharp);
    renderer.clear();
    renderer.render(scene, camera);

    const haze = Math.max(this.blur, this.lens * 0.22);
    if (haze > 0.001) {
      const [a, b] = this.soft;
      const { width, height } = a;
      const u = this.gauss.uniforms;
      let source = this.sharp.texture;
      for (const spread of [0.8, 1.5, 2.6, 4]) {
        const reach = spread * (0.15 + haze);
        u.map.value = source;
        u.step.value.set(reach / width, 0);
        this.pass(this.gauss, a);
        u.map.value = a.texture;
        u.step.value.set(0, reach / height);
        this.pass(this.gauss, b);
        source = b.texture;
      }
      this.compose.uniforms.soft.value = b.texture;
    }
    this.compose.uniforms.blur.value = this.blur;
    this.compose.uniforms.lens.value = this.lens;
    this.compose.uniforms.night.value = this.night;
    renderer.setRenderTarget(null);
    renderer.clear();
    this.pass(this.compose, null);

    if (lead.length || heroes.length) {
      for (const mesh of lead) {
        mesh.material.colorWrite = mesh.material.depthWrite = true;
        mesh.receiveShadow = false;
      }
      renderer.shadowMap.autoUpdate = false;
      renderer.clearDepth();
      camera.layers.set(FRONT);
      renderer.render(scene, camera);
      camera.layers.set(0);
    }
  }
}
