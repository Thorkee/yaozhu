// Small color helpers, shared by the server and the pages. Lightness is changed in OKLab, so a custom
// color gets lighter and darker partners that still look like the same color.

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v) => Math.min(1, Math.max(0, v));

export const isHex = (text) => typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text);

/** '#d8321b' → [r, g, b] as linear light, 0 to 1. */
export const linear = (hex) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(clamp(toSrgb(clamp(v))) * 255).toString(16).padStart(2, '0')).join('')}`;

function toLab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** The same hue at another lightness (0 black, 1 white). chroma: how much of the colorfulness to keep. */
export function atLightness(hex, lightness, chroma = 1) {
  const [, a, b] = toLab(linear(hex));
  // Too colorful for the screen at this lightness: fade it until it fits.
  for (let k = chroma; ; k -= 0.05) {
    const rgb = fromLab([lightness, a * k, b * k]);
    if (k <= 0 || rgb.every((v) => v > -0.002 && v < 1.002)) return hexOf(rgb);
  }
}

export const lightnessOf = (hex) => toLab(linear(hex))[0];
const luminance = (hex) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/** WCAG contrast, 1 to 21. */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Whichever of the candidates is easiest to read on this background. */
export const readable = (on, ...candidates) => candidates.reduce((best, c) => (contrast(c, on) > contrast(best, on) ? c : best));
