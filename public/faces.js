// Drawn heads for the dancers, in four moods: smile, pout, laugh and cool. Chin at (0, 0), the top of the hair at about -137.
// A photo can take their place: see "Dancing couple" on the settings page.
import { atLightness, lightnessOf } from './color.js';

const TAU = Math.PI * 2;
const SCALE = 3.4; // pixels for each unit
const HALF = 76;
const UP = 146;
const DOWN = 30;

const oval = (x, y, rx, ry, turn = 0) => { const p = new Path2D(); p.ellipse(x, y, rx, ry, turn, 0, TAU); return p; };

/** Returns { image, x, y, unit }: the picture, where the chin is in it, and how large one of its pixels is drawn. */
export function drawHead({ skin, hair, wear }, mood) {
  const canvas = Object.assign(document.createElement('canvas'), { width: HALF * 2 * SCALE, height: (UP + DOWN) * SCALE });
  const g = canvas.getContext('2d');
  g.setTransform(SCALE, 0, 0, SCALE, HALF * SCALE, UP * SCALE);
  g.lineCap = g.lineJoin = 'round';
  const fill = (path, color) => { g.fillStyle = color; g.fill(typeof path === 'string' ? new Path2D(path) : path); };
  const line = (path, color, width) => { g.strokeStyle = color; g.lineWidth = width; g.stroke(typeof path === 'string' ? new Path2D(path) : path); };
  const at = lightnessOf(hair);
  const deep = atLightness(hair, at * 0.78);
  const sheen = atLightness(hair, Math.min(at + 0.16, 0.97));
  const shade = atLightness(skin, lightnessOf(skin) * 0.9);
  const lines = atLightness(skin, lightnessOf(skin) * 0.5, 0.9);
  const gown = wear === 'gown';

  // Hair behind the head
  if (gown) {
    fill('M0 -136C-46 -138 -66 -104 -64 -66C-63 -38 -70 -18 -58 2C-44 14 -30 4 -24 -8L24 -8C30 4 44 14 58 2C70 -18 63 -38 64 -66C66 -104 46 -138 0 -136Z', deep);
  } else {
    fill('M0 -134C-38 -136 -58 -110 -56 -74C-55 -58 -52 -48 -48 -42L48 -42C52 -48 55 -58 56 -74C58 -110 38 -136 0 -134Z', deep);
  }

  // Ears and face
  for (const s of [-1, 1]) {
    fill(oval(s * 49, -52, 8.5, 11), skin);
    line(`M${s * 51} -58C${s * 47} -56 ${s * 47} -48 ${s * 50} -46`, shade, 2);
  }
  const face = new Path2D('M0 0C-20 0 -38 -12 -46 -32C-54 -56 -50 -92 -28 -106C-12 -114 12 -114 28 -106C50 -92 54 -56 46 -32C38 -12 20 0 0 0Z');
  fill(face, skin);
  g.save();
  g.clip(face);
  fill('M-60 -116L60 -116L60 -84C30 -92 -30 -92 -60 -84Z', shade); // the shadow of the fringe
  for (const s of [-1, 1]) {
    const cheek = g.createRadialGradient(s * 31, -31, 0, s * 31, -31, 14);
    cheek.addColorStop(0, '#ff5d6a66');
    cheek.addColorStop(1, '#ff5d6a00');
    fill(oval(s * 31, -31, 14, 11), cheek);
  }
  g.restore();

  // Brows and eyes
  const lift = mood === 'laugh' ? -4 : mood === 'pout' ? -2 : 0;
  for (const s of [-1, 1]) line(`M${s * 29} ${-69 + lift}Q${s * 20} ${-75 + lift + (mood === 'pout' ? 2 : 0)} ${s * 11} ${-70 + lift + (mood === 'pout' ? -3 : 0)}`, deep, gown ? 2.6 : 4);
  if (mood === 'laugh') {
    for (const s of [-1, 1]) line(`M${s * 29} -48Q${s * 20} -60 ${s * 11} -48`, '#2a1713', 4.2);
  } else if (mood !== 'cool') {
    for (const s of [-1, 1]) {
      const x = s * 20;
      fill(oval(x, -50, 8.2, 10.6), '#2a1713');
      fill(oval(x, -45.5, 5.6, 4.6), '#7a4a34');
      fill(oval(x + 2.8, -54, 3.1, 3.7), '#ffffff');
      fill(oval(x - 3, -45, 1.5, 1.7), '#ffffffd0');
      if (gown) line(`M${s * 10.5} -57Q${s * 20} -65 ${s * 30} -56L${s * 33.5} -59.5`, '#2a1713', 2.8);
    }
  }
  line('M-3 -36Q0 -33.5 3 -36', lines, 2);

  // Mouth
  const lip = gown ? '#d8344a' : '#a8483f';
  if (mood === 'laugh') {
    const mouth = new Path2D('M-15 -28Q0 -25 15 -28C14 -12 6 -7 0 -7C-6 -7 -14 -12 -15 -28Z');
    fill(mouth, '#6d1420');
    g.save();
    g.clip(mouth);
    fill('M-16 -30H16V-23Q0 -20 -16 -23Z', '#ffffff');
    fill(oval(0, -7, 8, 6), '#f0707a');
    g.restore();
  } else if (mood === 'pout') {
    fill('M-6.5 -20C-6 -25 -2 -25.5 0 -23.4C2 -25.5 6 -25 6.5 -20C6 -14.5 3 -13 0 -13C-3 -13 -6 -14.5 -6.5 -20Z', lip);
    fill(oval(0, -18.6, 2.4, 1.5), '#6d1420');
  } else if (mood === 'cool') line('M-8 -19Q4 -14 14 -25', lip, 3.4);
  else {
    line('M-13 -24Q0 -11 13 -24', lip, 3.6);
    for (const s of [-1, 1]) line(`M${s * 12} -25.5L${s * 15} -24`, lip, 2.4);
  }

  // Hair in front
  if (gown) {
    fill('M0 -136C-44 -137 -62 -106 -58 -66C-52 -60 -48 -62 -46 -70C-42 -88 -24 -96 -8 -106C10 -96 38 -92 46 -70C48 -62 52 -60 58 -66C62 -106 44 -137 0 -136Z', hair);
    for (const s of [-1, 1]) fill(`M${s * 55} -76C${s * 50} -54 ${s * 52} -34 ${s * 58} -14C${s * 66} -24 ${s * 65} -56 ${s * 62} -76Z`, hair);
    line('M-40 -112C-28 -124 -12 -127 2 -125', sheen, 6);
    line('M-8 -106C-4 -116 0 -126 -2 -133', deep, 2.2);
  } else {
    fill('M2 -137C-36 -140 -60 -112 -56 -74C-52 -70 -48 -72 -47 -78C-46 -88 -42 -94 -36 -98C-16 -88 14 -88 30 -101C38 -96 44 -90 47 -78C48 -72 52 -70 56 -74C61 -114 36 -140 2 -137Z', hair);
    fill('M-34 -104C-30 -122 -8 -142 18 -140C36 -138 46 -128 48 -120C34 -128 20 -124 30 -101C10 -92 -16 -92 -34 -104Z', hair);
    line('M-22 -117C-10 -127 4 -130 18 -128', sheen, 6);
    line('M30 -101C22 -112 24 -122 34 -126', deep, 2.2);
  }

  if (mood === 'cool') { // sunglasses
    const lens = (s) => new Path2D(`M${s * 5} -62H${s * 36}C${s * 38} -46 ${s * 31} -39 ${s * 21} -39C${s * 10} -39 ${s * 5} -48 ${s * 5} -62Z`);
    line('M-48 -58L-34 -60M48 -58L34 -60M-6 -60Q0 -64 6 -60', '#15151b', 4.4);
    for (const s of [-1, 1]) {
      const dark = g.createLinearGradient(0, -62, 0, -39);
      dark.addColorStop(0, '#15151b');
      dark.addColorStop(1, '#4b3a5e');
      fill(lens(s), dark);
      line(lens(s), '#15151b', 2.6);
      line(`M${s * 20 - 8} -56L${s * 20 - 2} -47`, '#ffffffb0', 3.2);
    }
  }
  return { image: canvas, x: HALF * SCALE, y: UP * SCALE, unit: 1 / SCALE };
}
