// The big screen, and the page guests watch on their phones.
import { chip } from './chip.js';
import { Couple } from './dancers.js';
import { learn, nameOf, speak } from './entries.js';
import * as sound from './sound.js';
import { themeFor } from './themes.js';
import { LANGUAGES, problemText } from './words.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
const MOST = 10; // winners in one draw
const PACE = { quick: 0.45, normal: 1, slow: 1.7 };
const watchOnly = location.pathname === '/watch'; // from the QR code: only watching, even for someone who is signed in
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Written into the page by the server: what this event looks like
const facts = JSON.parse($('facts').textContent);
const { look } = facts;
const theme = themeFor(look);
const words = LANGUAGES[facts.lang];
speak(words);

// Three small cards next to the switch for the deck
$('deck').querySelector('.fan').append(...[-1, -54, -26].map((n) => chip(n)));

let state;
let stage;
let couple; // the dancers
let showing = 1; // how many winners the running draw has
let phase = 'loading';
let seen; // the last draw this window has played
let wasStuck = false; // saying that there are not enough left

const setPhase = (next) => {
  phase = next;
  body.dataset.phase = next;
  if (next === 'idle') couple?.feel('idle');
  if (next === 'result') couple?.feel('party');
};

async function call(method, path, payload) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: payload && { 'Content-Type': 'application/json' },
      body: payload && JSON.stringify(payload),
    });
  } catch {
    throw Object.assign(new Error(words.offline), { offline: true });
  }
  const data = await response.json().catch(() => ({ error: 'server' })); // a proxy in between may answer with something else
  if (!response.ok) throw Object.assign(new Error(problemText(words, data)), { status: response.status });
  return data;
}

let problemTimer;
function problem(message, { stay = false } = {}) {
  clearTimeout(problemTimer);
  $('problem').textContent = message;
  if (message && !stay) problemTimer = setTimeout(() => { $('problem').textContent = ''; }, 4500);
}

// ---------- What is on the page ----------

/** The prize of a draw, or its number. */
function heading(index, prize) {
  $('nth').classList.toggle('prize', Boolean(prize));
  if (prize) return $('nth').replaceChildren(prize);
  const number = document.createElement('b');
  const [before, n, after] = words.nth(index);
  number.textContent = n;
  return $('nth').replaceChildren(before, number, after);
}

// Both ends of the range use one size: the largest at which the longer one still fits.
const ruler = document.createElement('canvas').getContext('2d');
function sizeEnds() {
  ruler.font = `100px "${theme.font}"`;
  const room = Math.min($('min').clientWidth, $('max').clientWidth);
  if (!room) return;
  const widths = [$('min'), $('max')].map((input) => ruler.measureText(input.value || '0').width / 100);
  const tallest = innerWidth <= 760 ? 64 : Math.min(innerHeight * 0.27, 240);
  const size = Math.min(tallest, (room * 0.94) / Math.max(...widths));
  body.style.setProperty('--end-size', `${size}px`);
  [$('min'), $('max')].forEach((input, i) => input.parentElement.style.setProperty('--line', `${Math.max(widths[i] * size, 40)}px`));
}

function show() {
  const { settings, next, remaining, canOperate, draws, names, prizes, closed } = state;
  body.classList.toggle('no-numbers', !settings.numbers);
  // While the range is being typed, both ends are left alone
  if (!['min', 'max'].includes(document.activeElement?.id)) for (const key of ['min', 'max']) $(key).value = settings[key];
  for (const key of ['min', 'max', 'unique', 'cards', 'names']) $(key).disabled = !canOperate;
  $('count').textContent = settings.count;
  $('fewer').disabled = !canOperate || settings.count <= 1;
  $('more').disabled = !canOperate || settings.count >= MOST;
  for (const key of ['unique', 'cards', 'names']) $(key).checked = settings[key];
  // Only what this event uses: a raffle with nothing but names needs no switches
  $('deck').hidden = !settings.cards && !settings.numbers;
  $('people').hidden = !names.length || (settings.names && !settings.cards && !settings.numbers);
  $('deck-label').textContent = canOperate ? words.addDeck : words.deckOf54;
  $('people-count').textContent = words.namesCount(names.length);
  $('left').textContent = settings.unique && draws.length ? words.left(remaining) : '';
  $('total').textContent = (settings.numbers ? settings.max - settings.min + 1 : 0) + (settings.cards ? 54 : 0) + (settings.names ? names.length : 0);
  $('rest').textContent = remaining;
  $('open-qr').hidden = !look.watch;
  $('open-settings').hidden = !state.fresh;
  sizeEnds();

  if (phase !== 'result' && phase !== 'drawing') heading(next, prizes[next - 1]);
  // Visitors who are not signed in see the same screen without its controls, and the draws play here too.
  body.classList.toggle('viewer', !canOperate);
  body.classList.toggle('watch', watchOnly);
  body.classList.toggle('closed', Boolean(closed));
  const empty = remaining < settings.count;
  $('draw').disabled = !canOperate || empty;
  $('draw').textContent = closed ? words.problems.watching_off()
    : !canOperate ? (phase === 'result' ? words.waitingNext : words.waiting)
      : empty ? words.allGone : phase === 'result' ? words.again : words.start;
  $('synced').hidden = Boolean(closed);
  const stuck = canOperate && empty && phase !== 'result';
  if (stuck) problem(remaining ? words.problems.too_few({ left: remaining, count: settings.count }) : words.widen, { stay: true });
  else if (wasStuck) problem('');
  wasStuck = stuck;

  const last = !canOperate && phase !== 'result' && draws.at(-1);
  $('last').replaceChildren(...(last ? [last.prize ?? words.drawN(last.index), ...last.numbers.map((n) => chip(n))] : []));

  $('history-list').replaceChildren(...draws.toReversed().map(({ index, numbers, prize }) => {
    const row = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = prize ?? words.drawN(index);
    if (prize) title.append(Object.assign(document.createElement('small'), { textContent: words.drawN(index) }));
    const balls = document.createElement('span');
    balls.className = 'balls';
    balls.append(...numbers.map((n) => chip(n)));
    row.append(title, balls);
    return row;
  }));
  $('history-empty').hidden = draws.length > 0;
  $('reset').hidden = !draws.length || !canOperate;
  if (phase === 'idle') couple?.place();
}

/** Where the dancers can stand without covering a number, a button or the glass. Where it is crowded they stay away. */
function room(mood) {
  const w = innerWidth;
  const h = innerHeight;
  const narrow = w <= 760;
  const box = (id) => $(id).getBoundingClientRect();
  // When the winner appears, "Back" is not there yet. Measure as if it were, or the two would have to shrink later
  const early = narrow && mood === 'party' && phase !== 'result' && !document.body.classList.contains('viewer');
  if (early) $('back').style.display = 'block';
  const blocks = ['draw', 'back', 'synced', 'host', 'last', 'nth'].map(box);
  const wide = (left, right, top, bottom) => blocks.push({ left, right, top, bottom });
  const button = box('draw');
  $('back').style.display = '';
  if (mood === 'party') {
    blocks.push(...(stage.spots?.(showing).map((s) => ({ ...s, r: s.r * 1.03 })) ?? [...document.querySelectorAll('#flat .ball')].map((el) => el.getBoundingClientRect())));
    return narrow
      ? { most: Math.min(w * 0.46, h * 0.24), least: 84, floors: [button.top - 8], blocks, across: [0.27, 0.24, 0.2, 0.17, 0.14, 0.12].map((k) => k * w) }
      : { most: Math.min(h * 0.42, w * 0.22, 400), least: 96, floors: [h - 16], blocks, across: [0.15, 0.13, 0.11, 0.09, 0.07, 0.17, 0.2].map((k) => k * w) };
  }
  // On phones the glass fills the screen during a draw, and several winners would fly right across them: they leave and come back for the party
  if ((narrow && mood !== 'idle') || (mood === 'hold' && showing > 1)) return { most: 0, least: 1, floors: [], blocks, across: [] };
  for (const end of document.querySelectorAll('.end')) {
    const { left, right, top, bottom } = end.getBoundingClientRect();
    if (right === left) continue;
    const half = end.classList.contains('tally') ? Math.max(...[...end.children].map((el) => el.offsetWidth)) / 2 + 12 : parseFloat(end.style.getPropertyValue('--line')) / 2 + 12;
    wide((left + right) / 2 - half, (left + right) / 2 + half, top, bottom + 8);
  }
  blocks.push(...[...document.querySelectorAll('.setting, #deck, #people')].map((el) => el.getBoundingClientRect()));
  const machine = box('machine');
  const middle = machine.left + machine.width / 2;
  if (narrow) {
    const unit = Math.min(machine.height / 5.52, machine.width / 3.3);
    const top = machine.top + machine.height / 2 - 2.76 * unit;
    blocks.push({ x: middle, y: top + 1.9 * unit, r: 1.55 * unit });
    wide(middle - 1.32 * unit, middle + 1.32 * unit, top, h);
    return { most: w * 0.34, least: 76, floors: [top + 5.1 * unit, top + 4.9 * unit], blocks, across: [0.145, 0.135, 0.125, 0.115].map((k) => k * w) };
  }
  wide(w * 0.2, w * 0.8, 0, h); // as wide as the machine gets when the camera comes closer
  if (mood !== 'idle' && showing > 1) {
    const strip = box('strip');
    const half = Math.min(strip.width, strip.height * showing) / 2;
    wide(middle - half, middle + half, strip.top, h);
  }
  return { most: Math.min(h * 0.42, w * 0.22, 400), least: 96, floors: [h - 16], blocks, across: [0.105, 0.09, 0.12, 0.075, 0.06].map((k) => k * w) };
}

const pool = ({ settings, draws, names }) => ({ ...settings, names: settings.names ? names.map(([n]) => n) : [], gone: new Set(settings.unique ? draws.flatMap((d) => d.numbers) : []) });

// ---------- A draw ----------

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

async function draw() {
  if (phase === 'drawing' || $('draw').disabled) return;
  document.activeElement?.blur(); // saves a range that is still being typed
  sound.wakeSound();
  if (!saveEnds()) return;
  problem('');
  const from = phase;
  const before = failures;
  setPhase('drawing');
  await saving; // nothing is drawn before the last change has been saved
  if (failures !== before) { setPhase(from); return show(); }
  const request = { index: state.next, requestId: newId(), settings: state.settings };
  try {
    let result;
    for (let attempt = 0; !result; attempt++) {
      try {
        result = await call('POST', '/api/draw', request);
      } catch (error) {
        // Tried again under the same id, so the server never draws twice.
        if (!error.offline || attempt >= 2) throw error;
        await new Promise((done) => setTimeout(done, 400 * (attempt + 1)));
      }
    }
    await perform(result);
  } catch (error) {
    setPhase(from);
    await refresh();
    problem(error.message);
  }
}

async function perform({ index, numbers, prize, names = [] }) {
  learn(names);
  qrBox.close();
  setPhase('drawing');
  seen = index;
  showing = numbers.length;
  heading(index, prize);
  // First the last winners leave, then the glass is filled with what can come out now.
  const before = pool(state);
  stage.beforePlay = () => stage.fill(before);
  await stage.play(numbers);
  $('spoken').textContent = words.spoken(prize ?? words.drawN(index), numbers.map(nameOf));
  setPhase('result');
  await sync();
  couple?.place(); // the button has moved to make room for "Back"
}

async function back() {
  if (phase !== 'result') return;
  setPhase('idle');
  stage.beforePlay = () => stage.fill(pool(state));
  show();
  await stage.clear();
  renew();
}

async function refresh(pushed) {
  const next = pushed ?? await call('GET', '/api/state');
  if (watchOnly) next.canOperate = false;
  if (phase === 'drawing') return; // it is asked again when the draw has played
  learn([...next.names, ...next.former]);
  await readyFonts(next.names);
  if (phase === 'drawing') return;
  // Somebody else has drawn: play it here too. A phone that slept through several only plays the latest.
  if (stage && next.draws.length > seen) {
    state = { ...fromServer(next), draws: next.draws.slice(0, -1) };
    return perform(next.draws.at(-1));
  }
  seen = next.closed ? undefined : next.draws.length;
  next.settings = fromServer(next).settings;
  const same = (key) => JSON.stringify(state[key]) === JSON.stringify(next[key]);
  const changed = !state || !['settings', 'draws', 'names'].every(same);
  state = next;
  if (renew()) return;
  if (phase === 'result' && !state.draws.length) back();
  if (changed && stage && phase === 'idle') stage.fill(pool(state));
  show();
}

/** The host has changed the theme: load the page again, but never while a result is on the big screen. */
function renew() {
  if (state.look === facts.id || phase === 'drawing' || (phase === 'result' && state.canOperate)) return false;
  // Only once for each look, in case something between here and the server keeps old pages
  if (sessionStorage.getItem('look') === state.look) return false;
  sessionStorage.setItem('look', state.look);
  location.reload();
  return true;
}

/** Balls are painted once, so their letters must be there first. The full set of Chinese characters is large and only fetched if a name needs it. */
let lettersReady;
async function readyFonts(names) {
  const text = [look.symbol, ...names.map(([, name]) => name)].join('');
  if (!/\p{Script=Han}/u.test(text)) return;
  lettersReady ??= document.fonts.load('900 100px "Yaozhu Black All"', '名').catch(() => { lettersReady = undefined; });
  await lettersReady;
}

// ---------- Settings ----------

// A change shows at once and is then saved, one after the other, only the fields that changed. A draw waits for them.
let confirmed; // what the server has
let unsaved; // changed here, not sent yet
let sending; // on its way
let saving = Promise.resolve();
let failures = 0;

function fromServer(next) {
  confirmed = next.settings;
  return { ...next, settings: { ...confirmed, ...sending, ...unsaved } };
}

function save(change) {
  unsaved = { ...unsaved, ...change };
  state = { ...state, settings: { ...state.settings, ...change } };
  stage.fill(pool(state));
  show();
  saving = saving.then(sendChanges);
}

async function sendChanges() {
  if (!unsaved) return; // went along with the change before it
  [sending, unsaved] = [unsaved, undefined];
  let trouble = '';
  try {
    const next = await call('PUT', '/api/settings', sending);
    sending = undefined;
    state = { ...state, ...fromServer(next) };
  } catch (error) {
    sending = undefined;
    failures++;
    trouble = error.message;
    state = { ...state, settings: { ...confirmed, ...unsaved } };
  }
  problem(trouble);
  stage.fill(pool(state));
  show();
  if (trouble) problem(trouble);
}

/** Saves the range if it was changed. Returns false, and puts the old one back, if it makes no sense. */
function saveEnds() {
  const [min, max] = ['min', 'max'].map((key) => ($(key).value === '' ? state.settings[key] : Number($(key).value)));
  if (min === state.settings.min && max === state.settings.max) { show(); return true; }
  if (min >= max) { show(); problem(words.problems.range_order()); return false; }
  save({ min, max });
  return true;
}

for (const key of ['min', 'max']) {
  const input = $(key);
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    input.value = input.value.replace(/[０-９]/g, (c) => c.charCodeAt(0) - 0xff10).replace(/\D/g, '').slice(0, 6);
    sizeEnds();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') { input.value = state.settings[key]; input.blur(); }
    e.stopPropagation();
  });
  input.addEventListener('blur', (e) => {
    // On the way to the other end nothing is saved yet: both ends belong together.
    if (e.relatedTarget !== $(key === 'min' ? 'max' : 'min')) saveEnds();
  });
}
$('fewer').onclick = () => save({ count: state.settings.count - 1 });
$('more').onclick = () => save({ count: state.settings.count + 1 });
$('unique').onchange = (e) => save({ unique: e.target.checked });
$('cards').onchange = (e) => save({ cards: e.target.checked });
$('names').onchange = (e) => save({ names: e.target.checked });
// A switch that was clicked gives up the focus. Otherwise the space bar, meant to draw, would flip it again
for (const setting of document.querySelectorAll('.setting, #deck, #people')) {
  setting.addEventListener('click', () => { if (!document.activeElement.matches(':focus-visible')) document.activeElement.blur(); });
}

// ---------- Buttons and keys ----------

$('draw').onclick = draw;
$('back').onclick = back;
$('sound').onclick = () => {
  sound.setSound(!sound.soundOn());
  $('sound').setAttribute('aria-pressed', sound.soundOn());
};
$('sound').setAttribute('aria-pressed', sound.soundOn());
$('full').hidden = !document.fullscreenEnabled;
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

// The QR code is made right here, without any outside service.
const qrBox = $('qr');
async function openQr() {
  if (!state?.canOperate || !look.watch || qrBox.open) return;
  const { default: encode } = await import('./vendor/qr.js');
  const onlyHere = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); // a phone cannot open "localhost"
  const address = `${onlyHere && state.nearby ? state.nearby : location.origin}/watch`;
  const code = encode(0, 'M');
  code.addData(address);
  code.make();
  const n = code.getModuleCount();
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
  const inEye = (x, y) => eyes.some(([ex, ey]) => x >= ex && x < ex + 7 && y >= ey && y < ey + 7);
  let dots = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x) && !inEye(x, y)) dots += `M${x} ${y}h1v1h-1z`;
  const eye = ([x, y]) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.7" fill="none" stroke="currentColor"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".9"/>`;
  $('qr-code').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="${words.qrLabel}" shape-rendering="geometricPrecision"><path d="${dots}" shape-rendering="crispEdges"/>${eyes.map(eye).join('')}</svg>`;
  $('qr-link').textContent = onlyHere && !state.nearby ? words.localOnly : address.replace(/^https?:\/\//, '');
  qrBox.showModal();
}
$('open-qr').onclick = openQr;
qrBox.onclick = (e) => { if (e.target === qrBox || e.target.closest('.close')) qrBox.close(); };

const history = $('history');
let sure;
const calmReset = () => { clearTimeout(sure); $('reset').classList.remove('sure'); $('reset').textContent = words.startOver; };
$('open-history').onclick = () => { calmReset(); history.showModal(); };
history.onclick = (e) => { if (e.target === history || e.target.closest('.close')) history.close(); };
$('reset').onclick = async () => {
  if (!$('reset').classList.contains('sure')) {
    $('reset').classList.add('sure');
    $('reset').textContent = words.sureReset;
    sure = setTimeout(calmReset, 4000);
    return;
  }
  calmReset();
  history.close();
  try {
    await call('POST', '/api/reset', {});
    await refresh();
  } catch (error) { problem(error.message); }
};

addEventListener('keydown', (e) => {
  if (history.open || qrBox.open || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const onControl = e.target.closest?.('button, input, a');
  if (phase === 'drawing' && [' ', 'Enter', 'Escape'].includes(e.key)) { e.preventDefault(); stage.skip(); return; }
  if ((e.key === ' ' || e.key === 'Enter') && !onControl) { e.preventDefault(); draw(); }
  if (e.key === 'Escape') back();
  if (e.key === 'f' && !onControl) $('full').click();
  if (e.key === 'q' && !onControl) openQr();
});
$('scene').addEventListener('click', () => { if (phase === 'drawing') stage.skip(); });
addEventListener('resize', sizeEnds);
// Guests have no button to press: a tap anywhere allows sound.
addEventListener('pointerdown', () => sound.wakeSound(), { once: true });

// ---------- Staying in step ----------

// Phones in a hall go to sleep, change networks and lose the signal: ask again after two seconds, and connect again when nothing is heard.
let retry;
async function sync(pushed) {
  clearTimeout(retry);
  if (phase === 'drawing') return;
  try { await refresh(pushed); } catch { retry = setTimeout(sync, 2000); }
}

function stayInSync() {
  let events;
  let heard;
  const connect = () => {
    events?.close();
    heard = Date.now();
    events = new EventSource(`/api/events${watchOnly ? '?watch' : ''}`);
    const on = (type, run) => events.addEventListener(type, (e) => { heard = Date.now(); run?.(e); });
    on('open', () => sync());
    on('changed', ({ data }) => sync(JSON.parse(data)));
    on('beat');
    on('crowd', ({ data }) => { $('crowd').textContent = data === '0' ? '' : words.crowd(Number(data)); });
  };
  const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
  connect();
  awake();
  setInterval(() => { if (Date.now() - heard > 40_000 || events.readyState === EventSource.CLOSED) connect(); }, 5000);
  addEventListener('online', connect);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    awake(); // keep the screen on while watching
    sync();
  });
}

// ---------- Start ----------

function flatStage() {
  // No WebGL in this browser: show the result with the balls of the page.
  const box = $('flat');
  box.hidden = false;
  return {
    fill() {}, skip() {},
    async clear() { box.replaceChildren(); this.beforePlay?.(); },
    async play(numbers) {
      await this.clear();
      box.classList.toggle('many', numbers.length > 1);
      for (const n of numbers) {
        await new Promise((done) => setTimeout(done, 700));
        box.append(chip(n, 'in'));
      }
    },
  };
}

const fonts = [[`100px "${theme.font}"`, '0123456789'], ['900 100px "Yaozhu Black"', '大小王']];
await Promise.all([...fonts.map(([font, text]) => document.fonts.load(font, text)), refresh()]).catch((error) => problem(error.message, { stay: true }));
if (state) {
  try {
    const { Stage3D } = await import('./scene.js');
    stage = new Stage3D($('scene'), { machine: $('machine'), hero: $('hero'), strip: $('strip') }, {
      theme, calm, pace: PACE[look.pace], flashes: look.flashes, music: look.music === 'theme' ? theme.music : look.music,
    });
    stage.fill(pool(state), { settled: true });
  } catch (error) {
    console.warn('The 3D stage does not work here, using the flat one', error);
    stage = flatStage();
  }
  setPhase('idle');
  show();
  stayInSync();
  if (look.dancers ?? theme.dancers ?? false) {
    couple = new Couple($('dancers'), room, { calm, people: look.people, ribbon: theme.ribbon, shade: theme.shade });
    stage.cue = (what) => (what === 'hop' ? couple.hop() : couple.feel(what));
    couple.load().catch((error) => console.warn('The dancers stay away', error)); // the draw works without them
  }
  if (location.hash === '#debug') Object.assign(window, { yaozhu: stage, couple });
}
