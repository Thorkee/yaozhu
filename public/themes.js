// Every theme is plain data: colors, decorations, effects, music, font. To add one, copy a block and change it;
// docs/themes.md explains each field. Shared by the server and the pages, so nothing here may touch the DOM.
import { atLightness, contrast, lightnessOf, readable } from './color.js';

export const IVORY = '#fff3df';

export const FONTS = {
  alfa: 'Alfa Slab One', limelight: 'Limelight', abril: 'Abril Fatface', bagel: 'Bagel Fat One', sansita: 'Sansita Swashed', archivo: 'Archivo Black',
};

// In `balls`, `confetti`, `fireworks` and the decorations, 'main' and 'accent' stand for the event's own colors when the host picks them.
export const THEMES = {
  wedding: {
    name: { en: 'Red wedding', zh: '中式婚礼' },
    font: 'alfa',
    back: { lit: '#f0482c', base: '#d8321b', dark: '#a81f0d' },
    on: IVORY, paper: IVORY, ink: '#2b0d08', accent: '#ffb01a',
    button: { face: IVORY, text: '#d8321b', edge: '#e9b98a' },
    machine: { body: '#d5301a', trim: '#ffd9a0', dish: '#ffefd8' },
    tied: true,
    glow: '#ffb437', beam: '#ffcf94', night: [0.4, 0.2, 0.2],
    main: '#d42a16',
    balls: [
      { base: IVORY, ink: 'main', plain: true }, { base: 'accent', ink: '#2b0d08' }, { base: IVORY, band: 'main', ink: '#2b0d08' },
      { base: '#ff9db0', ink: '#2b0d08' }, { base: IVORY, ink: 'main', plain: true }, { base: '#6a0e14', ink: '#6a0e14' },
      { base: IVORY, band: 'accent', ink: '#2b0d08' }, { base: '#9fd0f2', ink: '#2b0d08' },
    ],
    hang: { kind: 'lantern', symbol: '囍', shade: ['#8f140a', '#c9230f', '#ff5a26'], rib: '#7a0f06', print: '#ffc64a', tassel: '#ffb52e', halo: '#ff5719' },
    symbol: '囍',
    crackers: { body: '#c9150a', shreds: ['#ff3a22', '#e3210f', '#ff5a3c', '#ffb01a'] },
    fireworks: ['#ff9a2c', '#ff5b3a', '#ff8fa8', '#fff1cf'],
    confetti: [IVORY, '#ffb01a', '#ff5a3c', '#ff9db0', '#ff3a22', '#ffd58a'],
    rain: [
      { kind: 'petal', count: 130, from: 0.3, seconds: 12, colors: ['#ff3348', '#ff6f8c', '#e8182f', '#ffb3c1', '#ff4a60'] },
      { kind: 'symbol', count: 34, from: 0.5, seconds: 9 },
      { kind: 'foil', count: 90, from: 0.9, seconds: 10 },
    ],
    ribbon: '#e5281a',
    music: 'procession', voice: 'zither',
    dancers: true,
  },

  spring: {
    name: { en: 'Lunar New Year', zh: '春节' },
    font: 'alfa',
    back: { lit: '#ffcb55', base: '#f4a81f', dark: '#cf770c' },
    on: '#6d0c08', onNight: '#fff1cf', paper: '#fff6e0', ink: '#3a0a06', accent: '#d8210f',
    button: { face: '#c81e10', text: '#ffeec2', edge: '#7d0d06' },
    machine: { body: '#c41a0f', trim: '#ffcf6b', dish: '#fff0d0' },
    glow: '#ffc14a', beam: '#ffe0a0', night: [0.34, 0.15, 0.09],
    main: '#c81e10',
    balls: [
      { base: '#fff3d6', ink: 'main', plain: true }, { base: 'main', ink: 'main' }, { base: '#fff3d6', band: 'main', ink: '#3a0a06' },
      { base: '#ffb01a', ink: '#3a0a06' }, { base: '#fff3d6', ink: 'main', plain: true }, { base: '#8c0f0a', ink: '#8c0f0a' },
      { base: '#fff3d6', band: '#ffb01a', ink: '#3a0a06' }, { base: '#f47a56', ink: '#3a0a06' },
    ],
    hang: { kind: 'lantern', symbol: '福', shade: ['#8f0f08', '#c81c0e', '#ff4a20'], rib: '#6f0a05', print: '#ffd469', tassel: '#e0210f', halo: '#ff5a10' },
    symbol: '福',
    crackers: { body: '#c9150a', shreds: ['#ff3a22', '#e3210f', '#ff5a3c', '#ffb01a'] },
    fireworks: ['#ffae2c', '#ff4a2e', '#ffd76a', '#fff1cf'],
    confetti: ['#fff3df', '#ffb01a', '#ff4a2e', '#e3210f', '#ffd58a'],
    rain: [
      { kind: 'coin', count: 110, from: 0.3, seconds: 11 },
      { kind: 'symbol', count: 30, from: 0.5, seconds: 9 },
      { kind: 'petal', count: 70, from: 0.8, seconds: 11, colors: ['#ff8fa3', '#ffc2cc', '#ff5f7c', '#fff0f0'] },
    ],
    ribbon: '#d8210f',
    music: 'festival', voice: 'zither',
  },

  gala: {
    name: { en: 'Midnight gala', zh: '星夜晚宴' },
    font: 'limelight',
    back: { lit: '#2a4488', base: '#131f47', dark: '#060a1e' },
    on: '#f7ecd4', paper: '#f8f1e3', ink: '#12162b', accent: '#e9bd6a',
    button: { face: '#eec274', text: '#12162b', edge: '#a2762b' },
    machine: { body: '#0e1634', trim: '#f4ca80', dish: '#f3e7cf' },
    tied: true,
    glow: '#ffd27a', beam: '#ffe7bd', night: [0.34, 0.35, 0.42],
    main: '#1c2c63',
    balls: [
      { base: '#f8f1e3', ink: '#12162b', plain: true }, { base: 'accent', ink: '#12162b' }, { base: '#0c1020', ink: '#0c1020' },
      { base: '#f8f1e3', band: 'accent', ink: '#12162b' }, { base: 'main', ink: 'main' }, { base: '#f8f1e3', ink: '#12162b', plain: true },
      { base: '#8f97b8', ink: '#12162b' }, { base: '#f8f1e3', band: '#0c1020', ink: '#12162b' },
    ],
    hang: { kind: 'mirror', color: '#dfe6ff', halo: '#ffd9a0' },
    symbol: '★',
    fireworks: ['#ffb84a', '#ffe2a8', '#9fb8ff', '#fff6e2'],
    confetti: ['#f7ecd4', '#e9bd6a', '#fff8e6', '#b98a3c', '#cdd6f5'],
    rain: [
      { kind: 'foil', count: 190, from: 0.3, seconds: 12 },
      { kind: 'symbol', count: 44, from: 0.5, seconds: 10 },
    ],
    music: 'fanfare', voice: 'bell',
  },

  christmas: {
    name: { en: 'Christmas', zh: '圣诞' },
    font: 'sansita',
    back: { lit: '#1f7d4f', base: '#0e5a37', dark: '#05331e' },
    on: '#fff6e6', paper: '#fffaf0', ink: '#0c2a1b', accent: '#f0b93e',
    button: { face: '#fff6e6', text: '#b3191c', edge: '#d3b48a' },
    machine: { body: '#c0141b', trim: '#ffdca0', dish: '#fffaf0' },
    glow: '#ffe2ae', beam: '#fff0d4', night: [0.24, 0.36, 0.3],
    main: '#c0161c',
    balls: [
      { base: '#fffaf0', ink: 'main', plain: true }, { base: 'main', ink: 'main' }, { base: '#fffaf0', stripe: 'main', ink: '#0c2a1b' },
      { base: '#0f6a40', ink: '#0c4a2d' }, { base: '#fffaf0', band: '#0f6a40', ink: '#0c2a1b' }, { base: 'accent', ink: '#0c2a1b' },
      { base: '#fffaf0', ink: '#0f6a40', plain: true }, { base: '#fffaf0', band: 'main', ink: '#0c2a1b' },
    ],
    hang: { kind: 'bauble', color: 'main', stripe: '#ffdca0', leaf: '#11633c', berry: '#e0222a', bow: '#e9c069', halo: '#ffcf8a' },
    symbol: '❄',
    fireworks: ['#ffc25a', '#ff4a44', '#7fe0a0', '#ffffff'],
    confetti: ['#fffaf0', '#e0222a', '#f0b93e', '#2c9a62', '#ffffff'],
    rain: [
      { kind: 'snow', count: 230, from: 0.1, seconds: 13 },
      { kind: 'symbol', count: 40, from: 0.4, seconds: 10, color: '#ffffff' },
      { kind: 'foil', count: 60, from: 0.8, seconds: 9 },
    ],
    ribbon: '#d0212a',
    music: 'sleigh', voice: 'bell',
  },

  party: {
    name: { en: 'Birthday party', zh: '生日派对' },
    font: 'bagel',
    back: { lit: '#9468f5', base: '#7140d8', dark: '#4520a0' },
    on: '#ffffff', paper: '#fff8fd', ink: '#2a1355', accent: '#ffd23f',
    button: { face: '#ffd23f', text: '#3a1a78', edge: '#cf9410' },
    machine: { body: '#ff4d8d', trim: '#ffe6a8', dish: '#fff8fd' },
    glow: '#ffe27a', beam: '#ffe0f4', night: [0.34, 0.26, 0.46],
    main: '#7140d8',
    balls: [
      { base: '#ffffff', ink: 'main', plain: true }, { base: '#ff6fa3', ink: '#2a1355' }, { base: 'accent', ink: '#2a1355' },
      { base: '#4fd1c5', ink: '#2a1355' }, { base: '#ffffff', band: '#ff6fa3', ink: '#2a1355' }, { base: '#ffffff', stripe: '#4aa8ff', ink: '#2a1355' },
      { base: '#ff9a4d', ink: '#2a1355' }, { base: '#ffffff', band: '#4fd1c5', ink: '#2a1355' },
    ],
    hang: { kind: 'balloons', colors: ['#ff4d8d', '#ffd23f', '#3fc9bd'], string: '#ffffff' },
    symbol: '♥',
    fireworks: ['#ffcf4a', '#ff6fa3', '#6fe0ff', '#ffffff'],
    confetti: ['#ff6fa3', '#ffd23f', '#4fd1c5', '#4aa8ff', '#ffffff', '#ff9a4d'],
    poppers: 260, foil: false,
    rain: [
      { kind: 'balloon', count: 26, from: 0.2, seconds: 8, colors: ['#ff4d8d', '#ffd23f', '#3fc9bd', '#4aa8ff', '#ff8a3d'] },
      { kind: 'paper', count: 170, from: 0.4, seconds: 12 },
    ],
    ribbon: '#ff4d8d',
    music: 'parade', voice: 'bell',
  },

  garden: {
    name: { en: 'Garden wedding', zh: '花园婚礼' },
    font: 'abril',
    back: { lit: '#d3dfc7', base: '#afc2a1', dark: '#7f9875' },
    on: '#22352a', onNight: '#fdf6ec', paper: '#fdf8f0', ink: '#22352a', accent: '#d57f7a',
    button: { face: '#2f4a38', text: '#fdf6ec', edge: '#17281e' },
    machine: { body: '#f6efe3', trim: '#f2c4a6', dish: '#fdf8f0' },
    glow: '#ffe3c2', beam: '#fff2df', night: [0.22, 0.29, 0.25],
    main: '#2f4a38',
    balls: [
      { base: '#fdf8f0', ink: 'main', plain: true }, { base: '#f1b9b2', ink: '#22352a' }, { base: '#fdf8f0', band: '#a9bf9b', ink: '#22352a' },
      { base: '#fdf8f0', ink: 'main', plain: true }, { base: 'accent', ink: '#4a2220' }, { base: 'main', ink: 'main' },
      { base: '#fdf8f0', band: '#f1b9b2', ink: '#22352a' }, { base: '#f5dca6', ink: '#22352a' },
    ],
    hang: { kind: 'flowers', colors: ['#fff6ee', '#f7cfc8', '#fbe6da', '#eaa9a2'], leaf: '#5f7f5a', ribbon: '#fbeadd' },
    symbol: '♥',
    fireworks: ['#ffcf9a', '#ffb3a8', '#fff3dc', '#d8ecc8'],
    confetti: ['#fdf8f0', '#f1b9b2', '#f5dca6', '#cfe0c2', '#ffffff'],
    rain: [
      { kind: 'petal', count: 190, from: 0.1, seconds: 13, colors: ['#fff4ee', '#f9cfc9', '#f4aaa4', '#fde7dc', '#ffffff'] },
      { kind: 'foil', count: 60, from: 0.8, seconds: 10 },
      { kind: 'symbol', count: 18, from: 0.6, seconds: 9 },
    ],
    music: 'canon', voice: 'harp',
    dancers: true,
  },

  studio: {
    name: { en: 'Studio', zh: '简约' },
    font: 'archivo',
    back: { lit: '#ffffff', base: '#eceae6', dark: '#c4c0b9' },
    on: '#1b1b1d', onNight: '#ffffff', paper: '#ffffff', ink: '#1b1b1d', accent: '#ff5a1f',
    button: { face: '#1b1b1d', text: '#ffffff', edge: '#000000' },
    machine: { body: '#17171a', trim: '#e4e4e8', dish: '#ffffff' },
    glow: '#ffffff', beam: '#ffffff', night: [0.09, 0.09, 0.105],
    main: '#1b1b1d',
    balls: [
      { base: '#ffffff', ink: '#1b1b1d', plain: true }, { base: 'accent', ink: '#1b1b1d' }, { base: '#ffffff', ink: '#1b1b1d', plain: true },
      { base: '#1b1b1d', ink: '#1b1b1d' }, { base: '#ffffff', band: 'accent', ink: '#1b1b1d' }, { base: '#ffffff', ink: '#1b1b1d', plain: true },
      { base: '#b9bbc2', ink: '#1b1b1d' }, { base: '#ffffff', band: '#1b1b1d', ink: '#1b1b1d' },
    ],
    hang: { kind: 'none' },
    symbol: '●',
    confetti: ['#ffffff', 'accent', '#1b1b1d', '#d8d8dc', 'accent'],
    poppers: 240, foil: false,
    rain: [{ kind: 'paper', count: 150, from: 0.5, seconds: 10 }],
    music: 'chord', voice: 'bell',
  },
};

export const DEFAULT_THEME = 'wedding';

/**
 * The theme as it will be drawn for this event: the host's own colors and symbol put in, and everything that follows
 * from them worked out. look: { theme, main, accent, symbol }, where main and accent are '#rrggbb' or null.
 */
export function themeFor(look) {
  const base = THEMES[look.theme] ?? THEMES[DEFAULT_THEME];
  const theme = structuredClone(base);
  const { main, accent, symbol } = look;
  if (accent) theme.accent = accent;
  if (main) {
    const at = lightnessOf(main);
    theme.back = { base: main, lit: atLightness(main, Math.min(at + 0.1, 0.99)), dark: atLightness(main, at * 0.72) };
    theme.on = contrast('#fffaf2', main) >= 3.6 ? '#fffaf2' : readable(main, '#fffaf2', atLightness(main, 0.22, 0.6));
    theme.onNight = '#fffaf2';
    if (theme.tied) theme.machine.body = main;
    theme.main = at > 0.72 ? atLightness(main, 0.5) : main; // it is also used for figures on white
    const face = contrast(theme.button.face, main) >= 2.2 ? theme.button.face : readable(main, theme.paper, theme.ink);
    theme.button = { face, text: contrast(theme.main, face) >= 4 ? theme.main : readable(face, theme.ink, '#ffffff'), edge: atLightness(face, lightnessOf(face) * 0.8) };
    // The air darkens towards the color itself.
    theme.night = [1, 3, 5].map((i) => 0.24 + 0.2 * (parseInt(main.slice(i, i + 2), 16) / 255));
  }
  theme.onNight ??= theme.on;
  theme.ribbon = accent ?? theme.ribbon ?? theme.accent;
  if (symbol) {
    theme.symbol = symbol;
    if (theme.hang.symbol) theme.hang.symbol = symbol;
  }
  theme.shade = atLightness(theme.back.base, 0.24, 0.55);
  theme.font = FONTS[theme.font];
  // 'main' and 'accent' become the real colors everywhere else.
  const named = { main: theme.main, accent: theme.accent };
  const fill = (value) => (typeof value === 'string' ? named[value] ?? value
    : Array.isArray(value) ? value.map(fill)
      : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'kind' || k === 'symbol' ? v : fill(v)])) : value);
  for (const key of ['balls', 'hang', 'crackers', 'fireworks', 'confetti', 'rain']) if (theme[key]) theme[key] = fill(theme[key]);
  return theme;
}

/** The same colors for the pages, as CSS custom properties. */
export function cssOf(theme, lang) {
  const { back, on, onNight, paper, ink, accent, button, shade, font } = theme;
  const numerals = `"${font}", "Yaozhu Black", "Yaozhu Black All", "PingFang SC", "Microsoft YaHei", sans-serif`;
  const strong = contrast(theme.main, '#ffffff') >= 4 ? theme.main : readable('#ffffff', ink, '#1b1b1d');
  const values = {
    back: back.base, 'back-lit': back.lit, 'back-dark': back.dark, on, 'on-night': onNight, paper, ink, accent, shade, strong,
    button: button.face, 'button-text': button.text, 'button-edge': button.edge,
    numerals, display: lang === 'zh' ? `"Yaozhu Black", "Yaozhu Black All", "PingFang SC", "Microsoft YaHei", "${font}", sans-serif` : numerals,
  };
  return Object.entries(values).map(([key, value]) => `--${key}:${value}`).join(';');
}
