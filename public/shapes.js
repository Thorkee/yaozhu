// Shapes and textures that more than one decoration uses.
import {
  CanvasTexture, CatmullRomCurve3, Float32BufferAttribute, LatheGeometry, mergeGeometries, PlaneGeometry, Shape, ShapeGeometry,
  SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from './vendor/three.js';

export const TAU = Math.PI * 2;
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** A shape turned on a lathe: points are [distance from the axis, height]. */
export const turned = (points, segments = 48) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), segments);

export function paint(width, height, draw, { color = true } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d'), width, height);
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Sets the font so that `text` fills a box, and returns where to write it so that it sits in the exact middle. */
export function fitText(g, text, width, height, font) {
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `900 100px ${font}`;
  const box = g.measureText(text);
  const size = 100 * Math.min(width / (box.actualBoundingBoxLeft + box.actualBoundingBoxRight), height / (box.actualBoundingBoxAscent + box.actualBoundingBoxDescent));
  g.font = `900 ${size}px ${font}`;
  const m = g.measureText(text);
  return { size, dx: (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, dy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 };
}

/** A petal: narrow below, wide above, its edge curling outwards. shade: how much darker it is at the base. */
export function petalGeometry(segments = 10, shade = 0.28) {
  const geometry = new PlaneGeometry(1, 1, segments, segments);
  const p = geometry.attributes.position;
  const color = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2;
    const t = p.getY(i) + 0.5;
    const wide = 0.16 + 0.42 * Math.sin(Math.min(t * 1.12, 1) * Math.PI * 0.56) ** 1.2;
    const tip = 1 - 0.13 * x * x - 0.06 * Math.exp(-x * x * 18); // a shallow notch at the top
    const curl = 0.2 * x * x + 0.26 * (t - 0.35) ** 2 - 0.16 * Math.max(t - 0.75, 0) * (1 + x * x);
    p.setXYZ(i, x * wide, (t * tip - 0.5) * 1.12, curl);
    const k = 1 - shade + shade * t;
    color.push(k, k * k, k * k);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A balloon with its knot, about 2 high, its middle at the origin. */
export const balloonGeometry = (segments = 40) => turned([
  [0.001, -1.2], [0.12, -1.19], [0.05, -1.08], [0.07, -1.02], [0.2, -0.93], [0.42, -0.7], [0.62, -0.42], [0.77, -0.1], [0.83, 0.2], [0.8, 0.5], [0.66, 0.78], [0.42, 0.97], [0.18, 1.05], [0, 1.065],
], segments);

/** An old Chinese coin: round, with a square hole. */
export function coinGeometry() {
  const coin = new Shape();
  coin.absarc(0, 0, 0.5, 0, TAU);
  const hole = new Shape();
  for (const [i, [x, y]] of [[-1, -1], [-1, 1], [1, 1], [1, -1], [-1, -1]].entries()) hole[i ? 'lineTo' : 'moveTo'](x * 0.15, y * 0.15);
  coin.holes.push(hole);
  return new ShapeGeometry(coin, 28);
}

/** One loop of a ribbon bow, pointing to +x. */
export function bowLoop(size, thick) {
  const points = [[0, 0], [0.45, 0.34], [0.95, 0.3], [1.05, 0], [0.9, -0.26], [0.42, -0.2], [0, 0]].map(([x, y]) => new Vector3(x * size, y * size, 0));
  return new TubeGeometry(new CatmullRomCurve3(points), 40, thick, 10).scale(1, 1, 2.6);
}

/** A rose seen from above: three rings of petals, opening outwards. */
export function roseGeometry() {
  const petals = [];
  for (const [count, out, open, size] of [[3, 0.05, 0.18, 0.5], [4, 0.13, 0.62, 0.66], [5, 0.22, 1.08, 0.8]]) {
    for (let i = 0; i < count; i++) {
      petals.push(petalGeometry(4, 0.5).translate(0, 0.5, 0).scale(size, size * 0.72, size).rotateX(open).translate(0, 0, out).rotateY((i / count) * TAU + out * 9));
    }
  }
  return mergeGeometries(petals);
}
