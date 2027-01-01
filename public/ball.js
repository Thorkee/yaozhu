// What a ball looks like: its colors and stripes, and the number or name on it. A card's ball has the pattern of a card
// back with the card itself in the middle. Painted as an equirectangular picture that is wrapped around the sphere.
import { cardOf, isCard, isName } from './cards.js';
import { faceOf, nameOf } from './entries.js';
import { CanvasTexture, SRGBColorSpace } from './vendor/three.js';

const IVORY = '#fff3df';
let styles = [{ base: IVORY, ink: '#d42a16', plain: true }];
let figures = '"Alfa Slab One"';
let letters = figures;

/** Takes the balls and the font from the theme. */
export function dressBalls({ balls, font }) {
  styles = balls;
  figures = `"${font}"`;
  letters = `"${font}", "Yaozhu Black", "Yaozhu Black All", "PingFang SC", "Microsoft YaHei", sans-serif`;
}

export const styleFor = (n) => styles[Math.abs((n * 2654435761) >>> 0) % styles.length];

/** Numbers that would read as another number upside down get a line under them, as on real lottery balls. */
export const needsBar = (text) => /^[01689]+$/.test(text) && /[69]/.test(text);

/**
 * A round patch on the ball, `rx` by `ry` radians from its middle. In the flat picture a circle on a sphere is not a
 * circle, so the outline is worked out point by point. squareness 2 is an ellipse; more gives flatter sides.
 */
function patch(g, cx, cy, perRadian, rx, ry = rx, squareness = 2) {
  const bulge = (v) => Math.sign(v) * Math.abs(v) ** (2 / squareness);
  g.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const [x, y] = [Math.sin(rx) * bulge(Math.cos(a)), Math.sin(ry) * bulge(Math.sin(a))];
    const lat = Math.asin(y);
    const lon = Math.asin(Math.min(Math.max(x / Math.cos(lat), -1), 1));
    g.lineTo(cx + lon * perRadian, cy - lat * perRadian);
  }
  g.closePath();
  g.fill();
}

/** A card, face up and flat: rank above, suit below. */
function cardFace(card, width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const g = canvas.getContext('2d');
  const { red, path, joker } = card;
  const word = joker !== undefined;
  const text = faceOf(card);
  const line = height * 0.022;
  g.fillStyle = '#fffaf0';
  g.beginPath();
  g.roundRect(0, 0, width, height, height * 0.12);
  g.fill();
  g.strokeStyle = red ? '#d42a1659' : '#1f3d7a59';
  g.lineWidth = line;
  g.beginPath();
  g.roundRect(line * 2, line * 2, width - line * 4, height - line * 4, height * 0.09);
  g.stroke();

  g.fillStyle = red ? '#d3220f' : '#17171d';
  const share = word ? 0.36 : 0.43;
  const measure = () => { const m = g.measureText(text); return { m, wide: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, tall: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent }; };
  g.font = `100px ${letters}`;
  const first = measure();
  g.font = `${100 * Math.min((height * share) / first.tall, (width * 0.8) / first.wide)}px ${letters}`;
  const { m, tall } = measure();
  // The tail of the Q hangs below the line: centre on the whole shape.
  const top = height * (word ? 0.17 : 0.095) + (height * share - tall) / 2;
  g.textBaseline = 'alphabetic';
  g.fillText(text, width / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, top + m.actualBoundingBoxAscent);

  const icon = height * (word ? 0.3 : 0.35);
  g.translate(width / 2 - icon / 2, height * 0.56);
  g.scale(icon / 100, icon / 100);
  g.fill(new Path2D(path));
  return canvas;
}

const BACKS = { red: ['#c8200e', '#ffd9a8'], black: ['#1f4a93', '#d9e8ff'], joker: ['#f0a010', '#fff3c9'] };

/** Hearts and diamonds have a red back, spades and clubs a blue one, jokers a golden one. */
function paintCard(g, card, width, height) {
  const unit = height / Math.PI;
  const [base, lace] = BACKS[card.joker !== undefined ? 'joker' : card.red ? 'red' : 'black'];
  g.fillStyle = base;
  g.fillRect(0, 0, width, height);
  const step = width / 40;
  g.strokeStyle = lace;
  g.globalAlpha = 0.5;
  g.lineWidth = height * 0.0042;
  g.beginPath();
  for (let x = -height; x < width + height; x += step) {
    g.moveTo(x, 0); g.lineTo(x + height, height);
    g.moveTo(x, 0); g.lineTo(x - height, height);
  }
  g.stroke();
  g.globalAlpha = 1;

  // The flat card is laid on the sphere row by row: the further from the equator, the more longitude the same width takes.
  const halfHigh = 0.76;
  const halfWide = 0.56;
  const face = cardFace(card, Math.round(halfWide * 2 * unit), Math.round(halfHigh * 2 * unit));
  const first = Math.round(height / 2 - face.height / 2);
  for (const u of [0.25, 0.75]) {
    for (let row = 0; row < face.height; row++) {
      const wide = face.width / Math.cos((first + row + 0.5 - height / 2) / unit);
      g.drawImage(face, 0, row, face.width, 1, width * u - wide / 2, first + row, wide, 1);
    }
  }
}

/** Every sensible way to break a name into at most three lines. */
export function waysToBreak(text) {
  const words = text.split(' ');
  if (words.length > 1) {
    const ways = [[text]];
    for (let i = 1; i < words.length; i++) {
      ways.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
      for (let j = i + 1; j < words.length; j++) ways.push([words.slice(0, i).join(' '), words.slice(i, j).join(' '), words.slice(j).join(' ')]);
    }
    return ways;
  }
  const marks = [...text];
  // Chinese, Japanese and Korean can break anywhere. A single long Latin word stays whole until it is really long.
  const anywhere = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(text);
  if (marks.length <= (anywhere ? 4 : 14)) return [[text]];
  return [1, 2, 3].map((rows) => { const per = Math.ceil(marks.length / rows); return Array.from({ length: rows }, (_, i) => marks.slice(i * per, i * per + per).join('')).filter(Boolean); });
}

/** Writes a name as large as it fits into the box, on one to three lines. */
function writeName(g, text, cx, cy, width, height) {
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `100px ${letters}`;
  const best = waysToBreak(text).map((lines) => {
    const widest = Math.max(...lines.map((line) => g.measureText(line).width));
    return { lines, size: 100 * Math.min(width / widest, height / (100 * (0.86 + (lines.length - 1) * 1.06))) };
  }).reduce((a, b) => (b.size > a.size * 1.04 ? b : a));
  g.font = `${best.size}px ${letters}`;
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = g.measureText(best.lines.length > 1 ? 'H' : text);
  const step = best.size * 1.06;
  best.lines.forEach((line, i) => g.fillText(line, cx, cy + (up - down) / 2 + (i - (best.lines.length - 1) / 2) * step));
}

function writeNumber(g, label, cx, mid, unit, { plain, disc }) {
  const room = unit * disc * (plain ? 2 : 1.56);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `100px ${figures}`;
  const box = g.measureText(label);
  const size = Math.min((room / (box.actualBoundingBoxLeft + box.actualBoundingBoxRight)) * 100, unit * disc * (plain ? 1.72 : 1.42));
  g.font = `${size}px ${figures}`;
  const fit = g.measureText(label);
  const tall = fit.actualBoundingBoxAscent + fit.actualBoundingBoxDescent;
  const bar = needsBar(label) ? size * 0.1 : 0;
  g.fillText(label, cx + (fit.actualBoundingBoxLeft - fit.actualBoundingBoxRight) / 2, mid + tall / 2 - fit.actualBoundingBoxDescent - bar * 1.1);
  if (bar) g.fillRect(cx - size * 0.3, mid + tall / 2 + bar * 0.3, size * 0.6, bar);
}

export function paintBall(n, height = 512) {
  const canvas = Object.assign(document.createElement('canvas'), { width: height * 2, height });
  const { width } = canvas;
  const g = canvas.getContext('2d');
  const unit = height / Math.PI;
  const mid = height / 2;
  const done = () => {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  };
  if (isCard(n)) { paintCard(g, cardOf(n), width, height); return done(); }

  const { base, band, stripe, ink, plain } = styleFor(n);
  const person = isName(n);
  g.fillStyle = base;
  g.fillRect(0, 0, width, height);
  if (band) {
    g.fillStyle = band;
    g.fillRect(0, mid - unit * 0.72, width, unit * 1.44);
  }
  if (stripe) { // like a candy cane
    g.fillStyle = stripe;
    const wide = width / 20;
    for (let x = -height; x < width + height; x += wide * 2) {
      g.beginPath();
      g.moveTo(x, 0); g.lineTo(x + wide, 0); g.lineTo(x + wide + height * 0.45, height); g.lineTo(x + height * 0.45, height);
      g.fill();
    }
  }

  const disc = 0.58;
  for (const u of [0.25, 0.75]) {
    const cx = width * u;
    if (!plain) {
      g.fillStyle = IVORY;
      if (person) patch(g, cx, mid, unit, 1, 0.5, 3); else patch(g, cx, mid, unit, disc);
    }
    g.fillStyle = ink;
    if (person) writeName(g, nameOf(n), cx, mid, unit * 1.62, unit * 0.74);
    else writeNumber(g, String(n), cx, mid, unit, { plain, disc });
  }
  return done();
}
