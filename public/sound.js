// Every sound is made on the spot. There are no audio files.
let ctx;
let out;
let wind;
let noise;
let party; // everything that belongs to the celebration goes through here
let hall; // the echo of a hall
let lastKnock = 0;
let enabled = localStorage.getItem('yaozhu-sound') !== 'off';

export const soundOn = () => enabled;

export function setSound(on) {
  enabled = on;
  localStorage.setItem('yaozhu-sound', on ? 'on' : 'off');
  if (out) out.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.03);
}

/** Browsers only allow sound after a press, so this is called when a button is pressed. */
export function wakeSound() {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = enabled ? 0.8 : 0;
    const limit = ctx.createDynamicsCompressor();
    Object.assign(limit.threshold, { value: -16 });
    Object.assign(limit.ratio, { value: 8 });
    out.connect(limit).connect(ctx.destination);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 420;
    band.Q.value = 0.5;
    wind = ctx.createGain();
    wind.gain.value = 0;
    source.connect(band).connect(wind).connect(out);
    source.start();
    openParty();
  }
  ctx.resume();
}

function tone(freq, { at = 0, length = 0.2, gain = 0.2, type = 'sine', bend = 1, pan = 0 } = {}) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  const side = ctx.createStereoPanner();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * bend, t + length);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(gain, t + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, t + length);
  side.pan.value = pan;
  osc.connect(env).connect(side).connect(out);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

export function blow(amount) {
  if (wind) wind.gain.setTargetAtTime(amount * 0.16, ctx.currentTime, 0.12);
}

export function knock(speed, x, onGlass) {
  if (!ctx || !enabled) return;
  const now = performance.now();
  if (now - lastKnock < 16 + Math.random() * 26) return;
  lastKnock = now;
  const hit = Math.min(speed / 9, 1);
  const pan = Math.max(-1, Math.min(1, x * 0.5));
  tone((onGlass ? 2100 : 1250) * (0.85 + Math.random() * 0.4), { length: 0.035, gain: 0.02 + hit * 0.07, type: 'triangle', bend: 0.6, pan });
}

export function drop() {
  if (!ctx) return;
  tone(190, { length: 0.16, gain: 0.34, bend: 0.45 });
  tone(900, { length: 0.05, gain: 0.08, type: 'triangle', bend: 0.5 });
}

// ---------- Drums, gongs, strings, bells and bangs: worked out once, then played back ----------

const RATE = 44_100;
const wave = (seconds, at) => {
  const buffer = new AudioBuffer({ length: Math.ceil(seconds * RATE), sampleRate: RATE, numberOfChannels: 1 });
  const data = buffer.getChannelData(0);
  const sample = at();
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] = sample(i / RATE, i);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  // Fade the end so it does not click, and bring everything to the same loudness
  const end = Math.min(data.length, 900);
  for (let i = 0; i < data.length; i++) data[i] *= Math.min((data.length - i) / end, 1) / peak;
  return buffer;
};
const hiss = () => Math.random() * 2 - 1;
const TAU = Math.PI * 2;

/** Overtones that are not multiples of each other: that is what metal sounds like. */
const metal = (base, partials, { bend = 0, bloom = 30, decay, noise, hush }) => () => {
  const phase = partials.map(() => Math.random() * TAU);
  let last = 0;
  return (t) => {
    let sum = 0;
    const slide = 1 + bend * Math.exp(-t * 5);
    partials.forEach((ratio, i) => {
      phase[i] += (TAU * base * ratio * slide) / RATE;
      const grow = i < 2 ? 1 : 1 - Math.exp(-t * bloom / Math.sqrt(i));
      sum += Math.sin(phase[i]) * grow * Math.exp(-t * decay * (1 + i * 0.22)) / (1 + i * 0.12);
    });
    const raw = hiss();
    const bright = raw - last; // only the hiss
    last = raw;
    return sum + bright * noise * Math.exp(-t * hush);
  };
};

const recipes = {
  drum: () => wave(0.75, () => {
    let phase = 0;
    let tap = 0;
    return (t) => {
      phase += (TAU * (94 + 130 * Math.exp(-t * 30))) / RATE;
      // The body of the drum, the overtones of the skin and the tap of the stick, so small speakers carry it too
      const skin = Math.sin(phase * 1.59) * 0.75 * Math.exp(-t * 13) + Math.sin(phase * 2.3) * 0.6 * Math.exp(-t * 19) + Math.sin(phase * 3.6) * 0.4 * Math.exp(-t * 28);
      tap += (hiss() - tap) * 0.45;
      return Math.tanh(Math.sin(phase) * 1.25 * Math.exp(-t * 9) + skin + tap * 1.5 * Math.exp(-t * 62));
    };
  }),
  gong: () => wave(3.4, metal(208, [1, 1.51, 2.04, 2.63, 3.17, 3.92, 4.71, 5.83, 7.1, 8.6], { bend: 0.045, bloom: 16, decay: 1.05, noise: 0.5, hush: 9 })),
  cymbal: () => wave(0.9, metal(1180, [1, 1.34, 1.79, 2.21, 2.87, 3.41, 4.27, 5.2, 6.1], { bloom: 400, decay: 4.2, noise: 1.5, hush: 5.5 })),
  swell: () => wave(1.15, () => {
    let last = 0;
    return (t) => {
      const raw = hiss();
      const bright = raw - last;
      last = raw;
      return bright * (t / 1.15) ** 2.6 * (0.75 + 0.25 * Math.sin(t * TAU * 17));
    };
  }),
  crack: () => wave(0.16, () => (t) => hiss() * (Math.exp(-t * 190) + 0.16 * Math.exp(-t * 34))),
  boom: () => wave(1.5, () => {
    let low = 0;
    let phase = 0;
    return (t) => {
      low += (hiss() - low) * (0.02 + 0.1 * Math.exp(-t * 9));
      phase += (TAU * (40 + 46 * Math.exp(-t * 9))) / RATE;
      return low * 2.6 * Math.exp(-t * 4.2) + Math.sin(phase) * 0.7 * Math.exp(-t * 6);
    };
  }),
  sizzle: () => wave(1.1, () => {
    let spark = 0;
    return (t) => {
      if (Math.random() < 0.006 * Math.exp(-t * 2.2)) spark = Math.random();
      spark *= 0.975;
      return hiss() * spark;
    };
  }),
  // A plucked string: a burst of noise runs round and round and gets smoother each time
  string: () => wave(2, () => {
    const line = Array.from({ length: Math.round(RATE / 523.25) }, hiss);
    const mean = line.reduce((a, b) => a + b) / line.length;
    line.forEach((v, i) => { line[i] = v - mean; });
    return (_, i) => {
      const k = i % line.length;
      const out = line[k];
      line[k] = (out + line[(k + 1) % line.length]) * 0.4985;
      return out;
    };
  }),
  // Two struck partials an octave and a bit apart, ringing down at their own speed
  bell: () => wave(1.9, () => (t) => Math.sin(TAU * 1046.5 * t) * Math.exp(-t * 2.6) + Math.sin(TAU * 1046.5 * 2.76 * t) * 0.42 * Math.exp(-t * 6.5) + Math.sin(TAU * 1046.5 * 5.4 * t) * 0.2 * Math.exp(-t * 15)),
  jingle: () => wave(0.3, metal(3900, [1, 1.17, 1.39, 1.58, 1.83], { bloom: 900, decay: 15, noise: 0.7, hush: 20 })),
  hall: () => { // the echo needs the sample rate of the device
    const buffer = ctx.createBuffer(2, ctx.sampleRate * 1.7, ctx.sampleRate);
    for (const side of [0, 1]) {
      const data = buffer.getChannelData(side);
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        soft += (hiss() - soft) * 0.5;
        data[i] = soft * Math.exp((-i / ctx.sampleRate) * 3.6);
      }
    }
    return buffer;
  },
};
const made = {};
const sampleOf = (name) => (made[name] ??= recipes[name]());
// Done while nothing else is going on, so the first press does not have to wait
if (typeof AudioBuffer !== 'undefined') {
  const rest = Object.keys(recipes).filter((name) => name !== 'hall');
  const next = () => { if (rest.length) { sampleOf(rest.shift()); setTimeout(next, 60); } };
  setTimeout(next, 1200);
}

function hit(name, { at = 0, gain = 0.5, rate = 1, pan = 0, echo = 0.25, length, to = party } = {}) {
  const t = ctx.currentTime + at;
  const source = ctx.createBufferSource();
  const level = ctx.createGain();
  const side = ctx.createStereoPanner();
  source.buffer = sampleOf(name);
  source.playbackRate.value = rate;
  level.gain.setValueAtTime(gain, t);
  if (length) level.gain.setTargetAtTime(0, t + length, 0.05);
  side.pan.value = Math.max(-1, Math.min(1, pan));
  source.connect(level).connect(side).connect(to);
  if (echo) {
    const send = ctx.createGain();
    send.gain.value = echo;
    side.connect(send).connect(hall);
  }
  source.start(t);
}

/** One path for the whole celebration, so all of it can be ended together. */
function openParty() {
  party = ctx.createGain();
  // What is too low to hear only makes speakers boom
  const clean = ctx.createBiquadFilter();
  clean.type = 'highpass';
  clean.frequency.value = 55;
  hall = ctx.createConvolver();
  hall.buffer = sampleOf('hall');
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  hall.connect(wet).connect(party);
  party.connect(clean).connect(out);
}

export function hush() {
  if (!ctx) return;
  const old = party;
  old.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  setTimeout(() => old.disconnect(), 900);
  openParty();
}

// ---------- Instruments ----------

const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const pluck = (freq, at, gain, pan = 0, echo = 0.3) => hit('string', { at, gain, rate: freq / 523.25, pan, echo });
const bell = (freq, at, gain, pan = 0) => hit('bell', { at, gain, rate: freq / 1046.5, pan, echo: 0.4 });

/** One note from an oscillator, shaped by `set`, through filters, with some echo. */
function play(type, freq, at, length, gain, { attack, filters, set, echo = 0.3, detune = 0 }) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.detune.value = detune;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(gain, t + attack);
  env.gain.setValueAtTime(gain * 0.9, t + Math.max(length * 0.8, attack));
  env.gain.linearRampToValueAtTime(0, t + length + 0.02);
  let last = osc;
  for (const [kind, frequency, Q = 0.7] of filters) {
    const filter = ctx.createBiquadFilter();
    filter.type = kind;
    filter.frequency.value = frequency;
    filter.Q.value = Q;
    last = last.connect(filter);
  }
  last.connect(env).connect(party);
  const send = ctx.createGain();
  send.gain.value = echo;
  env.connect(send).connect(hall);
  set?.(osc, last, t);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

/** Suona, a loud Chinese oboe: every note slides up to its pitch and trembles a little. */
function reed(freq, at, length, gain) {
  play('sawtooth', freq, at, length, gain, {
    attack: 0.022, filters: [['bandpass', 1250, 0.9], ['lowpass', 3600]],
    set(osc, _, t) {
      osc.frequency.setValueAtTime(freq * 0.94, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.045);
      const wobble = ctx.createOscillator();
      const depth = ctx.createGain();
      wobble.frequency.value = 6.2;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(length > 0.3 ? freq * 0.011 : 0, t + Math.min(length, 0.4));
      wobble.connect(depth).connect(osc.frequency);
      wobble.start(t);
      wobble.stop(t + length + 0.05);
    },
  });
}

/** Two slightly different sawtooths whose brightness opens with the attack: brass. */
function brass(freq, at, length, gain) {
  for (const detune of [-6, 6]) {
    play('sawtooth', freq, at, length, gain * 0.5, {
      attack: 0.03, detune, echo: 0.35, filters: [['lowpass', 900, 1.1], ['highpass', 160]],
      set(osc) { osc.frequency.value = freq; },
    });
  }
  play('sawtooth', freq, at + 0.02, length, gain * 0.28, { attack: 0.05, filters: [['lowpass', 3000]], echo: 0.3 });
}

/** Soft strings underneath. */
const pad = (freq, at, length, gain) => { for (const detune of [-5, 5]) play('sawtooth', freq, at, length, gain * 0.5, { attack: 0.18, detune, echo: 0.5, filters: [['lowpass', 1100, 0.5]] }); };

/** Drum patterns, one character for each step: capitals are loud. */
function beatOut(name, pattern, start, step, { loud, soft, rates = [1, 1.25], length }) {
  [...pattern].forEach((mark, i) => {
    if (mark === '.') return;
    const big = mark === mark.toUpperCase();
    hit(name, { at: start + i * step, gain: big ? loud : soft, rate: rates[big ? 0 : 1], echo: 0.15, length: big ? 0 : length });
  });
}

// ---------- While the draw runs ----------

const SCALE = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760];
let voice = 'zither';
export const setVoice = (next) => { voice = next; };

/** With several winners: a note for each ball that comes out, every one a little higher. */
export function chime(step) {
  if (!ctx) return;
  const freq = SCALE[(step + 3) % SCALE.length];
  if (voice === 'bell') { bell(freq * 2, 0, 0.3); return; }
  pluck(freq, 0, 0.42, 0, voice === 'harp' ? 0.6 : 0.3);
  pluck(freq * 2, 0.03, 0.16);
}

export function drum(strength) {
  if (ctx) hit('drum', { gain: 0.5 * strength, rate: 1.12 + Math.random() * 0.1, pan: (Math.random() - 0.5) * 0.3, echo: 0.18 });
}

/** The ball lands in the dish: a small gong. */
export function land() {
  if (!ctx) return;
  drop();
  hit('cymbal', { gain: 0.14, rate: 0.72, echo: 0.3 });
}

/** A roll that gets faster and ends exactly when the winner appears, `seconds` from now. */
export function rise(seconds) {
  if (!ctx) return;
  hit('swell', { gain: 0.85, rate: 1.15 / seconds });
  for (let t = 0, n = 0; t < seconds - 0.04; n++) {
    const k = t / seconds;
    hit('drum', { at: t, gain: 0.07 + 0.38 * k * k, rate: 1.35 + (n % 2) * 0.06, pan: n % 2 ? 0.2 : -0.2, echo: 0.15 });
    t += 0.15 - 0.1 * k;
  }
}

/** The drums stop: one deep beat, and then only a heartbeat. */
export function hold() {
  if (!ctx) return;
  hit('drum', { gain: 0.8, rate: 0.62, echo: 0.5 });
  for (const at of [0.62, 0.84, 1.5, 1.72]) hit('drum', { at, gain: at === 0.62 || at === 1.5 ? 0.3 : 0.2, rate: 0.5, echo: 0.2 });
}

// ---------- Music for a winner. Melodies are our own, or old enough to belong to everybody ----------

/** [beat, MIDI note, beats]: 60 is the C in the middle of the piano. */
const sing = (notes, start, beat, each) => { for (const [at, note, beats] of notes) each(hertz(note), start + at * beat, beats * beat, beats); };
/** 'C4 E4:2 -:1' as notes one after the other. */
function line(text, from = 0) {
  const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let at = from;
  return text.trim().split(/\s+/).flatMap((word) => {
    const [, name, sharp, octave, beats] = /^([A-G-])(#?)(\d?)(?::([\d.]+))?$/.exec(word);
    const long = Number(beats ?? 1);
    const note = name === '-' ? [] : [[at, 12 * (Number(octave) + 1) + STEPS[name] + (sharp ? 1 : 0), long]];
    at += long;
    return note;
  });
}

const gongs = () => { hit('gong', { gain: 0.62, echo: 0.3 }); hit('cymbal', { gain: 0.34, rate: 0.9 }); hit('drum', { gain: 0.75, rate: 0.9 }); };
const crash = (gain = 0.5) => { hit('cymbal', { gain, rate: 0.62, echo: 0.5 }); hit('drum', { gain: 0.8, rate: 0.6, echo: 0.4 }); };
const sweep = (play, notes, gain) => notes.forEach((freq, i) => play(freq, 0.06 + i * 0.042, gain + i * 0.01, i / 10 - 0.65));

const TUNES = {
  /** Gongs, a run on the zither, then drums and suona: a procession fetching the bride. */
  procession() {
    gongs();
    sweep(pluck, SCALE, 0.34);
    const [start, beat] = [0.95, 0.158];
    sing(line('A4 B4 D5 E5 F#5:2 E5 F#5 A5:2 F#5 E5 D5:2 E5 F#5 A5 A5 B5 A5 D6:6'), start, beat, (freq, at, length, beats) => {
      reed(freq, at, length * 0.96, 0.34);
      pluck(freq, at, 0.5, -0.25);
      if (beats > 1) pluck(freq * 2, at + beat, 0.24, 0.3);
    });
    beatOut('drum', 'D.d.D.ddD.d.D.ddD.D.DdddD', start, beat, { loud: 0.36, soft: 0.2 });
    beatOut('cymbal', '..c...c...c...c...c.c...C', start, beat, { loud: 0.4, soft: 0.22, rates: [1.05, 1.05], length: 0.12 });
    hit('gong', { at: start + 24 * beat, gain: 0.42, rate: 1.06, echo: 0.3 });
  },

  /** Lion dance drums with a lively tune on top. */
  festival() {
    gongs();
    const [start, beat] = [0.7, 0.13];
    beatOut('drum', 'D.ddD.ddDdDdD.d.D.ddD.ddDdDdD.ddD.D.DdddD', start, beat, { loud: 0.5, soft: 0.26, rates: [0.95, 1.3] });
    beatOut('cymbal', 'c.c.c.c.ccc.c.c.c.c.c.c.ccc.c.c.c.c.cc..C', start, beat, { loud: 0.44, soft: 0.2, rates: [1, 1.15], length: 0.09 });
    sing(line('D5:2 E5 G5 A5:2 G5 E5 G5 A5 B5 A5 G5:4 B5:2 A5 G5 E5:2 G5 E5 D5 E5 G5 A5 B5:2 A5:2 B5 D6 B5 A5 G5:6'), start, beat, (freq, at, length) => {
      reed(freq, at, length * 0.94, 0.3);
      pluck(freq * 2, at, 0.3, 0.25);
    });
    hit('gong', { at: start + 40 * beat, gain: 0.5, rate: 1.1, echo: 0.3 });
  },

  /** Trumpets and kettledrums. */
  fanfare() {
    crash(0.55);
    const [start, beat] = [0.12, 0.2];
    sing(line('G4 G4:0.5 G4:0.5 C5:3 C5 C5:0.5 C5:0.5 E5:3 E5:0.5 F5:0.5 G5 E5 G5 C6:7'), start, beat, (freq, at, length) => brass(freq, at, length * 0.93, 0.34));
    sing(line('E4 E4:0.5 E4:0.5 G4:3 G4 G4:0.5 G4:0.5 C5:3 C5:0.5 D5:0.5 E5 C5 E5 G5:7'), start, beat, (freq, at, length) => brass(freq, at, length * 0.93, 0.22));
    sing(line('C3:5 C3:5 G2:2 G2:2 C3:7'), start, beat, (freq, at, length) => brass(freq, at, length * 0.95, 0.24));
    for (const at of [0, 2, 5, 7, 10, 11, 12, 13, 13.25, 13.5, 13.75, 14]) hit('drum', { at: start + at * beat, gain: 0.5, rate: at === 14 ? 0.62 : 0.72, echo: 0.35 });
    hit('cymbal', { at: start + 14 * beat, gain: 0.5, rate: 0.66, echo: 0.5 });
    [84, 88, 91, 96, 91, 88, 91, 96, 100, 103].forEach((note, i) => bell(hertz(note), start + (14.5 + i * 0.5) * beat, 0.16, (i % 3) * 0.4 - 0.4));
  },

  /** Jingle Bells, James Lord Pierpont, 1857. */
  sleigh() {
    crash(0.3);
    const [start, beat] = [0.3, 0.19];
    for (let i = 0; i < 33; i++) hit('jingle', { at: start + i * beat, gain: i % 2 ? 0.14 : 0.26, rate: 1 + (i % 4) * 0.03, pan: -0.3, echo: 0.2 });
    sing(line('E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:0.5 E5:4 F5 F5 F5:1.5 F5:0.5 F5 E5 E5 E5:0.5 E5:0.5 G5 G5 F5 D5 C5:4'), start, beat, (freq, at, length) => {
      bell(freq * 2, at, 0.3);
      pluck(freq, at, 0.34, 0.2);
      if (length > beat * 3) bell(freq * 4, at + beat, 0.12, 0.4);
    });
    sing(line('C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 F3:2 C4:2 C3:2 G3:2 G3:2 B3:2 C3:4'), start, beat, (freq, at) => pluck(freq, at, 0.34, -0.2));
  },

  /** For He's a Jolly Good Fellow, a French tune from the 18th century. */
  parade() {
    crash(0.42);
    const [start, beat] = [0.35, 0.155];
    const tune = line('C5 E5:2 E5 E5 D5 E5 F5:3 E5:2 E5 D5:2 D5 D5 C5 D5 E5:3 C5:2 C5 E5:2 E5 E5 D5 E5 F5:3 A5:2 A5 G5:2 G5 G5 F5 D5 C5:5');
    sing(tune, start, beat, (freq, at, length) => { bell(freq * 2, at, 0.22, 0.2); pluck(freq, at, 0.4); brass(freq, at, length * 0.8, 0.13); });
    [48, 53, 55, 48, 48, 53, 55, 48].forEach((root, bar) => {
      pluck(hertz(root), start + (1 + bar * 6) * beat, 0.5, -0.2);
      for (const up of [4, 7]) pluck(hertz(root + 12 + up), start + (4 + bar * 6) * beat, 0.24, 0.1);
      hit('drum', { at: start + (1 + bar * 6) * beat, gain: 0.34, rate: 1.05, echo: 0.1 });
      hit('cymbal', { at: start + (4 + bar * 6) * beat, gain: 0.1, rate: 1.6, length: 0.06, echo: 0.05 });
    });
    hit('cymbal', { at: start + 43 * beat, gain: 0.34, rate: 0.8 });
  },

  /** Canon in D, Johann Pachelbel, before 1706. */
  canon() {
    sweep((freq, at, gain, pan) => pluck(freq, at, gain, pan, 0.6), SCALE, 0.24);
    const [start, beat] = [0.75, 0.62];
    const chords = [[50, 57, 62, 66], [45, 57, 61, 64], [47, 54, 59, 62], [42, 54, 57, 61], [43, 55, 59, 62], [50, 54, 57, 62], [43, 55, 59, 62], [45, 57, 61, 64], [50, 57, 62, 66]];
    chords.forEach((notes, i) => {
      const at = start + i * beat;
      const last = i === chords.length - 1;
      notes.forEach((note, k) => pluck(hertz(note), at + (last ? k * 0.05 : (k * beat) / 4), 0.36 - k * 0.03, k * 0.2 - 0.3, 0.6));
      for (const note of notes.slice(1)) pad(hertz(note), at, last ? 2.6 : beat * 1.02, 0.045);
    });
    sing(line('F#5 E5 D5 C#5 B4 A4 B4 C#5 D5:4'), start, beat, (freq, at, length) => { pad(freq, at, length, 0.13); bell(freq * 2, at, 0.13, 0.2); });
  },

  /** One bright chord, for when the room should do the cheering. */
  chord() {
    hit('drum', { gain: 0.5, rate: 0.6, echo: 0.4 });
    [62, 69, 74, 78, 81, 85, 88].forEach((note, i) => bell(hertz(note + 12), i * 0.05, 0.3 - i * 0.02, i * 0.2 - 0.6));
    for (const note of [50, 57, 62, 66, 69]) pad(hertz(note), 0, 2.4, 0.08);
  },
};

/** The winner is here. name: a tune, or 'off' for no music. */
export function triumph(name) {
  if (!ctx) return;
  hush(); // if the animation was skipped, drum beats may still be on their way
  TUNES[name]?.();
}

export function crack(pan) {
  if (!ctx || !enabled) return;
  hit('crack', { gain: 0.16 + Math.random() * 0.2, rate: 0.55 + Math.random() * 0.8, pan, echo: 0.12 });
}

/** One firework: up, a bang, and crackling away. Each is quieter than the one before, so the host can speak. */
export function firework(climb, pan, index) {
  if (!ctx) return;
  const loud = 1 / (1 + index * 0.22);
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.frequency.setValueAtTime(720, t);
  osc.frequency.exponentialRampToValueAtTime(2100, t + climb);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.018 * loud, t + climb * 0.5);
  env.gain.linearRampToValueAtTime(0, t + climb);
  osc.connect(env).connect(party);
  osc.start(t);
  osc.stop(t + climb);
  hit('boom', { at: climb, gain: 0.34 * loud, rate: 0.85 + Math.random() * 0.4, pan, echo: 0.3 });
  hit('sizzle', { at: climb + 0.22, gain: 0.3 * loud, rate: 0.9 + Math.random() * 0.3, pan, echo: 0.3 });
}
