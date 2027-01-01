// The settings page: what is in the ball, what it looks like, and (if switched on) results chosen in advance.
import { CARDS, SUITS } from './cards.js';
import { chip } from './chip.js';
import { learn, nameOf, speak } from './entries.js';
import { drawHead } from './faces.js';
import * as sound from './sound.js';
import { cssOf, THEMES, themeFor } from './themes.js';
import { LANGUAGES, problemText } from './words.js';

const $ = (id) => document.getElementById(id);
const AHEAD = 6; // how many later draws are listed
const TYPED = ['min', 'max', 'count']; // the settings one types in
const SWITCHED = ['numbers', 'cards', 'names', 'unique'];

const facts = JSON.parse($('facts').textContent);
const words = LANGUAGES[facts.lang];
speak(words);

let data;
let setup = false;
const setupCode = new URLSearchParams(location.hash.slice(1)).get('setup') ?? undefined;
const backToStage = new URLSearchParams(location.search).has('host');
if (backToStage) document.title = words.host;
let pastShown = 10;
const pinned = new Set(); // draws that were added to the list by hand
const notes = new Map(); // draw → what was just saved, or went wrong

async function call(method, path, payload) {
  const raw = payload instanceof Blob;
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: payload && { 'Content-Type': raw ? payload.type : 'application/json' },
      body: raw ? payload : payload && JSON.stringify(payload),
    });
  } catch {
    throw new Error(words.offline);
  }
  const body = await response.json().catch(() => ({ error: 'server' }));
  if (!response.ok) {
    if (response.status === 401) load();
    throw Object.assign(new Error(problemText(words, { ...body, value: body.entry === undefined ? body.value : nameOf(body.entry) })), { status: response.status });
  }
  return body;
}

const digits = (text) => text.replace(/[０-９]/g, (c) => c.charCodeAt(0) - 0xff10).replace(/\D/g, '');
const element = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};

/** "Saved" next to a heading, for a moment. */
const timers = new Map();
function flash(id, text) {
  clearTimeout(timers.get(id));
  $(id).textContent = text;
  timers.set(id, setTimeout(() => { $(id).textContent = ''; }, 2500));
}

/** Saves one change after the other and only sends what changed, so it never undoes what was changed elsewhere. */
function saver(send, { error, saved }) {
  let unsaved;
  let sending;
  let line = Promise.resolve();
  return {
    pending: () => ({ ...sending, ...unsaved }),
    save(change) {
      unsaved = { ...unsaved, ...change };
      line = line.then(async () => {
        if (!unsaved) return;
        [sending, unsaved] = [unsaved, undefined];
        let trouble = '';
        try { await send(sending); } catch (e) { trouble = e.message; }
        sending = undefined;
        $(error).textContent = trouble;
        if (trouble) $(saved).textContent = ''; else flash(saved, words.saved);
        if (!trouble) notes.clear();
        await load().catch((e) => { $(error).textContent = trouble || e.message; });
      });
      return line;
    },
  };
}

// ---------- Signing in ----------

function showGate({ needsSetup, canSetup }) {
  setup = needsSetup;
  document.body.dataset.view = 'gate';
  const blocked = needsSetup && !canSetup && !setupCode;
  $('gate-title').textContent = needsSetup ? words.setPassword : backToStage ? words.host : words.adminTitle;
  $('gate-note').textContent = blocked ? words.setPasswordBlocked : needsSetup ? words.setPasswordNote : '';
  $('password').hidden = blocked;
  $('password').autocomplete = needsSetup ? 'new-password' : 'current-password';
  const button = $('gate').querySelector('button');
  button.hidden = blocked;
  button.textContent = needsSetup ? words.setPasswordGo : words.signIn;
  if (!blocked) $('password').focus();
}

$('gate').onsubmit = async (event) => {
  event.preventDefault();
  const button = $('gate').querySelector('button');
  button.disabled = true;
  try {
    await call('POST', setup ? '/api/admin/setup' : '/api/admin/login', { password: $('password').value, code: setup ? setupCode : undefined });
    $('password').value = '';
    if (setup) window.history.replaceState(null, '', '/admin');
    if (backToStage) return location.replace('/');
    $('gate-error').textContent = '';
    await load();
  } catch (error) {
    $('gate-error').textContent = error.message;
    $('password').select();
  }
  button.disabled = false;
};
$('logout').onclick = async () => { await call('POST', '/api/admin/logout', {}); load(); };

// ---------- Two tabs ----------

const TABS = ['draw', 'look'];
function openTab(name, { focus } = {}) {
  for (const tab of TABS) {
    const open = tab === name;
    $(`tab-${tab}`).setAttribute('aria-selected', open);
    $(`tab-${tab}`).tabIndex = open ? 0 : -1;
    $(`panel-${tab}`).hidden = !open;
    if (open && focus) $(`tab-${tab}`).focus();
  }
  window.history.replaceState(null, '', `${location.pathname}${location.search}${name === 'look' ? '#look' : ''}`);
}
for (const tab of TABS) {
  $(`tab-${tab}`).onclick = () => openTab(tab);
  $(`tab-${tab}`).onkeydown = (e) => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) openTab(TABS.find((t) => t !== tab), { focus: true }); };
}
if (!setupCode) openTab(location.hash === '#look' ? 'look' : 'draw'); else for (const tab of TABS) $(`panel-${tab}`).hidden = tab !== 'draw';

// ---------- Places for a chosen result ----------

const placeName = (index, position) => words.slotOf(index, position + 1, data.settings.count > 1);

function makeSlot(index, position) {
  const { numbers = [], issues = [] } = data.presets[index] ?? {};
  const value = numbers[position] ?? null;
  const slot = element('span', `slot${value === null ? '' : ' set'}${issues[position] ? ' stale' : ''}`);
  const open = element('button', 'pick', value === null ? (index === data.next ? words.random : words.randomShort) : undefined);
  open.type = 'button';
  open.id = `slot-${index}-${position}`;
  open.setAttribute('aria-label', words.slotLabel(placeName(index, position), value === null ? undefined : nameOf(value)));
  open.onclick = () => openPicker(index, position);
  slot.append(open);
  if (value !== null) {
    open.append(chip(value));
    const clear = element('button', 'clear');
    clear.type = 'button';
    clear.setAttribute('aria-label', words.unpick(nameOf(value)));
    clear.innerHTML = '<svg viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></svg>';
    clear.onclick = async () => {
      const error = await savePreset(index, position, null);
      if (error) { notes.set(index, { text: error, bad: true }); render(); }
    };
    slot.append(clear);
  }
  return slot;
}

let picking; // the place a result is being chosen for

/** What cannot go here: already drawn, used in another place of this draw, or kept for another draw. */
function takenFor(index, position) {
  const { settings: { unique, count }, draws, presets, next } = data;
  const taken = new Map();
  (presets[index]?.numbers ?? []).slice(0, count).forEach((n, i) => { if (n !== null && i !== position) taken.set(n, words.takenHere); });
  if (!unique) return taken;
  for (const { index: nth, numbers } of draws) for (const n of numbers) taken.set(n, words.takenBefore(nth));
  for (const [key, { numbers }] of Object.entries(presets)) {
    if (Number(key) === index || Number(key) < next) continue;
    for (const n of numbers.slice(0, count)) if (n !== null) taken.set(n, words.takenLater(key));
  }
  return taken;
}

function openPicker(index, position) {
  const { settings: { min, max, numbers, cards, names }, presets } = data;
  const now = presets[index]?.numbers[position] ?? null;
  const taken = takenFor(index, position);
  picking = { index, position };
  $('picker-title').textContent = placeName(index, position);
  $('picker-number').value = now !== null && now >= 0 && now <= 999_999 ? now : '';
  $('picker-number').placeholder = words.range(min, max);
  $('picker-error').textContent = '';
  $('picker-random').hidden = now === null;
  $('by-number').hidden = $('picker-use').hidden = !numbers;
  $('picker-cards').hidden = !cards;
  $('picker-people').hidden = !names;
  const button = (n) => {
    const el = element('button');
    el.type = 'button';
    el.append(chip(n));
    el.setAttribute('aria-label', nameOf(n));
    el.setAttribute('aria-pressed', n === now);
    el.disabled = taken.has(n);
    el.title = taken.get(n) ?? nameOf(n);
    el.onclick = () => choose(n);
    return el;
  };
  $('picker-deck').replaceChildren(...!cards ? [] : [...SUITS.map((_, i) => CARDS.slice(i * 13, i * 13 + 13)), CARDS.slice(52)].map((list) => {
    const row = element('div', 'suit');
    row.append(...list.map(button));
    return row;
  }));
  const find = $('picker-find');
  find.value = '';
  find.hidden = data.names.length <= 24;
  find.oninput = () => {
    const text = find.value.trim().toLowerCase();
    $('picker-names').replaceChildren(...data.names.filter(([, name]) => name.toLowerCase().includes(text)).slice(0, 60).map(([n]) => button(n)));
  };
  find.oninput();
  if (!$('picker').open) $('picker').showModal();
  $('picker').scrollTop = 0;
  // On phones the keyboard stays away at first, or it would cover the cards
  if (numbers && matchMedia('(hover: hover)').matches) $('picker-number').select(); else $('picker-title').focus();
}

async function choose(value) {
  const { index, position } = picking;
  const error = await savePreset(index, position, value);
  if (error) { $('picker-error').textContent = error; return; }
  $('picker').close();
  $(`slot-${index}-${position}`)?.focus({ preventScroll: true });
}
$('picker-number').oninput = (e) => { e.target.value = digits(e.target.value); $('picker-error').textContent = ''; };
$('picker').querySelector('form').onsubmit = (event) => {
  event.preventDefault();
  if (!data.settings.numbers) return;
  if ($('picker-number').value === '') { $('picker-error').textContent = words.pickFirst; return; }
  choose(Number($('picker-number').value));
};
$('picker-random').onclick = () => choose(null);
$('picker').onclick = (e) => { if (e.target === $('picker') || e.target.closest('.close')) $('picker').close(); };

/** Returns nothing when it was saved, or the reason why not. */
async function savePreset(index, position, value) {
  const numbers = [...(data.presets[index]?.numbers ?? [])];
  while (numbers.length <= position) numbers.push(null);
  numbers[position] = value;
  pinned.add(index);
  try {
    take(await call('PUT', `/api/admin/presets/${index}`, { numbers }));
    notes.set(index, { text: value === null ? words.randomAgain : words.willDraw(nameOf(value)) });
  } catch (error) {
    return error.message;
  }
  render();
  return undefined;
}

const slotsFor = (index) => Array.from({ length: data.settings.count }, (_, i) => makeSlot(index, i));

function statusOf(index) {
  const note = notes.get(index);
  if (note) return note;
  const preset = data.presets[index];
  const issues = (preset?.issues ?? []).map((issue, i) => issue && words.staleLine(nameOf(preset.numbers[i]), words.stale[issue])).filter(Boolean);
  if (issues.length) return { text: issues.join('; '), bad: true };
  return { text: '', chosen: preset?.numbers.slice(0, data.settings.count).some((n) => n !== null) };
}

// ---------- The whole page ----------

function drawTitle(index, prize) {
  const title = element('span', '', prize ?? words.drawN(index));
  if (prize) title.append(element('small', '', words.drawN(index)));
  return title;
}

function render() {
  const focused = document.activeElement?.id;
  const { next, settings, draws, remaining, presets, prizes, look } = data;
  const choosing = look.presets;

  const [before, n, after] = words.nth(next);
  $('now-title').replaceChildren(...(prizes[next - 1] ? [prizes[next - 1]] : [before, element('b', '', n), after]));
  $('now-slots').hidden = !choosing;
  $('now-slots').classList.toggle('many', settings.count > 3);
  $('now-slots').replaceChildren(...(choosing ? slotsFor(next) : []));
  const now = statusOf(next);
  $('now-note').classList.toggle('plain', !choosing);
  $('now-note').textContent = remaining < settings.count ? words.tooFew(remaining) : !choosing ? words.left(remaining)
    : now.text || (now.chosen ? words.asChosen : words.nowHint);

  const indexes = new Set(Array.from({ length: AHEAD }, (_, i) => next + 1 + i));
  for (const key of [...pinned, ...Object.keys(presets).map(Number)]) if (key > next) indexes.add(key);
  $('choosing-section').hidden = !data.presetsAllowed;
  $('choosing').hidden = !choosing;
  $('presets').checked = choosing;
  $('later').replaceChildren(...!choosing ? [] : [...indexes].sort((a, b) => a - b).map((index) => {
    const row = element('li');
    const slots = element('span', 'slots');
    slots.append(...slotsFor(index));
    const { text, bad, chosen } = statusOf(index);
    row.append(drawTitle(index, prizes[index - 1]), slots, element('span', `status${bad ? ' bad' : ''}`, text || (chosen ? words.chosen : '')));
    return row;
  }));

  $('past-section').hidden = !draws.length;
  $('past').replaceChildren(...draws.toReversed().slice(0, pastShown).map(({ index, numbers, sources, at, prize }) => {
    const row = element('li');
    const balls = element('span', 'balls');
    balls.append(...numbers.map((entry, i) => chip(entry, sources[i] === 'preset' ? 'chosen' : '')));
    const chosen = sources.filter((s) => s === 'preset').length;
    const time = new Date(at).toLocaleTimeString(words.locale, { hour: '2-digit', minute: '2-digit' });
    const how = !chosen ? words.howRandom : chosen === numbers.length ? words.howChosen : words.howSome(chosen);
    row.append(drawTitle(index, prize), balls, element('span', 'status', words.howAt(how, time)));
    return row;
  }));
  $('older').hidden = draws.length <= pastShown;
  $('older').textContent = words.older(Math.min(20, draws.length - pastShown));

  if (!TYPED.includes(focused)) for (const key of TYPED) $(key).value = settings[key]; // not while somebody is typing
  for (const key of SWITCHED) $(key).checked = settings[key];
  $('names-line').hidden = !data.names.length;
  $('names-label').textContent = words.namesCount(data.names.length);
  for (const list of Object.values(lists)) list.show();
  renderLook();
  if (focused?.startsWith('slot-')) $(focused)?.focus();
}

function take(next) {
  data = next;
  learn([...data.names, ...data.former]);
  Object.assign(data.settings, rules.pending());
  Object.assign(data.look, looks.pending());
}

async function load() {
  const next = await call('GET', '/api/admin/state');
  if (!next.signedIn) { closeStream(); return showGate(next); }
  // Once a draw has run, what was noted about the draws is out of date
  if (data && data.next !== next.next) notes.clear();
  // Whoever came from the big screen to sign in goes straight back to it. Nothing of this page is shown there.
  if (backToStage) return location.replace('/');
  if (facts.look.lang !== next.look.lang) return location.reload(); // the page has to be written in another language
  take(next);
  document.body.dataset.view = 'desk';
  openStream();
  render();
  return undefined;
}

let stream;
function openStream() {
  if (stream) return;
  stream = new EventSource('/api/events');
  for (const type of ['changed', 'open']) stream.addEventListener(type, () => load().catch(() => {}));
}
function closeStream() { stream?.close(); stream = undefined; }

// ---------- What is in the ball ----------

const rules = saver((change) => call('PUT', '/api/settings', change), { error: 'rules-error', saved: 'rules-saved' });
function saveRules(change) {
  Object.assign(data.settings, change);
  return rules.save(change);
}
for (const key of TYPED) {
  $(key).oninput = (e) => { e.target.value = digits(e.target.value); };
  $(key).onfocus = (e) => e.target.select();
  $(key).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
  // Going from one of them to the next saves nothing yet. Leaving the group does, and so does another window.
  $(key).onblur = (e) => {
    if (TYPED.includes(e.relatedTarget?.id)) return;
    const change = Object.fromEntries(TYPED.map((k) => [k, $(k).value === '' ? data.settings[k] : Number($(k).value)]).filter(([k, v]) => v !== data.settings[k]));
    if (Object.keys(change).length) saveRules(change);
    else render();
  };
}
$('rules').onsubmit = (event) => event.preventDefault();
for (const key of SWITCHED) $(key).onchange = (e) => saveRules({ [key]: e.target.checked });

/** A list one types, one entry on each line, with its own button to save it. */
function listBox(name, current, note) {
  const box = $(`${name}-list`);
  const button = $(`save-${name}`);
  let shown = '';
  const list = {
    show() {
      const text = current().join('\n');
      if (box.value === shown && shown !== text) box.value = text; // never over something that is being typed
      shown = text;
      button.disabled = box.value === shown;
    },
    async save() {
      button.disabled = true;
      try {
        take(await call('PUT', `/api/admin/${name}`, { list: box.value.split('\n') }));
        $(`${name}-error`).textContent = '';
        box.value = shown = current().join('\n'); // as the server tidied it
        flash(`${name}-saved`, note());
        notes.clear();
        render();
      } catch (error) {
        $(`${name}-error`).textContent = error.message;
        button.disabled = false;
      }
    },
  };
  box.oninput = () => { button.disabled = box.value === shown; };
  button.onclick = list.save;
  return list;
}
const lists = {
  names: listBox('names', () => data.names.map(([, text]) => text), () => words.namesSaved(data.names.length)),
  prizes: listBox('prizes', () => data.prizes, () => words.saved),
};
addEventListener('beforeunload', (e) => { if (!$('save-names').disabled || !$('save-prizes').disabled) e.preventDefault(); });

// ---------- Look and sound ----------

const looks = saver((change) => call('PUT', '/api/admin/look', change), { error: 'look-error', saved: 'look-saved' });
function saveLook(change) {
  Object.assign(data.look, change);
  renderLook();
  return looks.save(change);
}

$('themes').append(...Object.entries(THEMES).map(([id, { name }]) => {
  const card = element('label', 'theme');
  const input = Object.assign(element('input'), { type: 'radio', name: 'theme', value: id });
  const picture = Object.assign(element('img'), { src: `/themes/${id}.webp`, alt: '', width: 640, height: 400 });
  input.onchange = () => saveLook({ theme: id, main: null, accent: null, symbol: '' }); // a new theme starts with its own colors
  card.append(input, picture, element('span', '', name[facts.lang] ?? name.en));
  return card;
}));
$('lang').append(...Object.entries(LANGUAGES).map(([id, { name }]) => new Option(name, id)));
$('music').append(...Object.entries(words.tunes).map(([id, name]) => new Option(name, id)));

function renderLook() {
  const { look } = data;
  const theme = themeFor(look);
  const plain = themeFor({ ...look, main: null, accent: null, symbol: '' });
  $('theme').textContent = `:root{${cssOf(theme, facts.lang)}}`; // this page wears it too
  for (const input of $('themes').querySelectorAll('input')) input.checked = input.value === look.theme;
  if (document.activeElement !== $('title')) $('title').value = look.title;
  if (document.activeElement !== $('symbol')) $('symbol').value = look.symbol;
  $('symbol').placeholder = plain.symbol ?? '';
  $('symbol-line').hidden = !theme.symbol;
  for (const key of ['lang', 'music']) $(key).value = look[key];
  for (const input of $('panel-look').querySelectorAll('[name="pace"]')) input.checked = input.value === look.pace;
  for (const key of ['watch', 'flashes']) $(key).checked = look[key];
  $('main').value = look.main ?? plain.back.base;
  $('accent').value = look.accent ?? plain.accent;
  $('own-colors').hidden = !look.main && !look.accent;
  $('listen').disabled = look.music === 'off';
  const dancing = look.dancers ?? theme.dancers ?? false;
  $('dancers').checked = dancing;
  $('people').hidden = $('face-hint').hidden = !dancing;
  if (dancing) people.forEach((person) => person.show());
}

$('panel-look').onsubmit = (event) => event.preventDefault();
for (const key of ['title', 'symbol']) {
  $(key).onchange = (e) => saveLook({ [key]: e.target.value.trim() });
  $(key).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } };
}
for (const key of ['lang', 'music']) $(key).onchange = (e) => saveLook({ [key]: e.target.value });
for (const key of ['main', 'accent']) $(key).onchange = (e) => saveLook({ [key]: e.target.value });
for (const key of ['watch', 'flashes', 'dancers']) $(key).onchange = (e) => saveLook({ [key]: e.target.checked });
for (const input of $('panel-look').querySelectorAll('[name="pace"]')) input.onchange = () => saveLook({ pace: input.value });
$('own-colors').onclick = () => saveLook({ main: null, accent: null });
$('presets').onchange = (e) => saveLook({ presets: e.target.checked }).then(() => render());
$('listen').onclick = async () => {
  await sound.wakeSound();
  const { music } = data.look;
  sound.triumph(music === 'theme' ? themeFor(data.look).music : music);
};

// ---------- The dancers ----------

const people = [0, 1].map((index) => {
  const root = $('person').content.cloneNode(true).firstElementChild;
  const part = (selector) => root.querySelector(selector);
  const fields = ['wear', 'skin', 'hair'].map((name) => [name, part(`[name="${name}"]`)]);
  const [canvas, file] = [part('canvas'), part('[type="file"]')];
  part('h3').textContent = index ? words.person2 : words.person1;
  $('people').append(root);

  for (const [name, input] of fields) {
    input.onchange = () => saveLook({ people: data.look.people.map((p, i) => (i === index ? { ...p, [name]: input.value } : p)) });
  }
  const send = async (method, picture) => {
    try {
      take(await call(method, `/api/admin/face/${index}`, picture));
      $('face-error').textContent = '';
      flash('look-saved', words.saved);
      render();
    } catch (error) { $('face-error').textContent = error.message; }
  };
  part('.add-face').onclick = () => file.click();
  part('.remove-face').onclick = () => send('DELETE', {});
  file.onchange = async () => {
    const [chosen] = file.files;
    file.value = '';
    if (!chosen) return;
    $('face-error').textContent = '';
    const picture = await cutFace(chosen).catch(() => { $('face-error').textContent = words.faceBad; });
    if (picture) await send('PUT', picture);
  };

  let shown;
  return {
    async show() {
      const person = data.look.people[index];
      for (const [name, input] of fields) input.value = person[name];
      part('.remove-face').hidden = !person.face;
      const key = JSON.stringify(person);
      if (key === shown) return;
      shown = key;
      let head = drawHead(person, 'smile').image;
      if (person.face) {
        const photo = Object.assign(new Image(), { src: `/faces/${person.face}` });
        if (await photo.decode().then(() => true, () => false)) head = photo;
        if (key !== shown) return;
      }
      const g = canvas.getContext('2d');
      const scale = Math.min(canvas.width / head.width, canvas.height / head.height);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(head, (canvas.width - head.width * scale) / 2, (canvas.height - head.height * scale) / 2, head.width * scale, head.height * scale);
    },
  };
});

const FACE = 480; // how tall a saved head is, in pixels
const toFile = (canvas) => new Promise((done, failed) => { canvas.toBlob((blob) => (blob ? done(blob) : failed()), 'image/webp', 0.9); });

/** Makes a head out of a picture. A cut-out is used as it is; from any other photo the host picks an oval. */
async function cutFace(file) {
  const image = await createImageBitmap(file);
  const shrink = Math.min(1, 1600 / Math.max(image.width, image.height));
  const [w, h] = [image.width, image.height].map((v) => Math.max(1, Math.round(v * shrink)));
  const whole = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = whole.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, w, h);
  const alpha = g.getImageData(0, 0, w, h).data;
  let [left, top, right, bottom, clear] = [w, h, -1, -1, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[(y * w + x) * 4 + 3] < 24) { clear++; continue; }
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) throw new Error('empty');
  if (clear < w * h * 0.05) return pickOval(whole);
  const [width, height] = [right - left + 1, bottom - top + 1];
  const scale = Math.min(1, FACE / height);
  const out = Object.assign(document.createElement('canvas'), { width: Math.round(width * scale), height: Math.round(height * scale) });
  out.getContext('2d').drawImage(whole, left, top, width, height, 0, 0, out.width, out.height);
  return toFile(out);
}

function pickOval(picture) {
  const box = $('crop');
  const view = $('crop-view');
  const g = view.getContext('2d');
  const { width: w, height: h } = view;
  const oval = { x: w / 2, y: h / 2, rx: h * 0.37, ry: h * 0.46 };
  const fit = Math.max((oval.rx * 2) / picture.width, (oval.ry * 2) / picture.height);
  const at = { x: picture.width / 2, y: picture.height * 0.42, zoom: 1 };
  const draw = (to, k) => {
    const scale = fit * at.zoom * k;
    to.drawImage(picture, to.canvas.width / 2 - at.x * scale, to.canvas.height / 2 - at.y * scale, picture.width * scale, picture.height * scale);
  };
  const show = () => {
    // The oval always stays inside the picture
    const [hx, hy] = [oval.rx, oval.ry].map((r) => r / (fit * at.zoom));
    at.x = Math.min(Math.max(at.x, hx), picture.width - hx);
    at.y = Math.min(Math.max(at.y, hy), picture.height - hy);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    draw(g, 1);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.ellipse(oval.x, oval.y, oval.rx, oval.ry, 0, 0, Math.PI * 2, true);
    g.fillStyle = '#ffffffc4';
    g.fill();
  };
  view.onpointerdown = (e) => view.setPointerCapture(e.pointerId);
  view.onpointermove = (e) => {
    if (!view.hasPointerCapture(e.pointerId)) return;
    const pixel = w / view.clientWidth / (fit * at.zoom);
    at.x -= e.movementX * pixel;
    at.y -= e.movementY * pixel;
    show();
  };
  view.onwheel = (e) => { e.preventDefault(); $('crop-zoom').value = at.zoom * Math.exp(-e.deltaY * 0.002); $('crop-zoom').oninput(); };
  $('crop-zoom').value = 1;
  $('crop-zoom').oninput = () => { at.zoom = Number($('crop-zoom').value); show(); };
  show();
  box.showModal();
  return new Promise((done) => {
    let result;
    box.querySelector('.cancel').onclick = () => box.close();
    box.querySelector('form').onsubmit = (event) => {
      event.preventDefault();
      const k = FACE / (oval.ry * 2);
      const out = Object.assign(document.createElement('canvas'), { width: Math.round(oval.rx * 2 * k), height: FACE });
      const o = out.getContext('2d');
      o.ellipse(out.width / 2, FACE / 2, out.width / 2, FACE / 2, 0, 0, Math.PI * 2);
      o.clip();
      draw(o, k);
      result = toFile(out);
      box.close();
    };
    box.onclose = () => done(result);
  });
}

// ---------- The rest ----------

$('jump-to').oninput = (e) => { e.target.value = digits(e.target.value); };
$('jump').onsubmit = (event) => {
  event.preventDefault();
  const index = Number($('jump-to').value);
  const fine = index >= data.next && index <= 9999;
  $('jump-error').textContent = fine ? '' : index && index < data.next ? words.problems.draw_done({ index }) : words.badJump;
  if (!fine) return;
  pinned.add(index);
  $('jump-to').value = '';
  render();
  $(`slot-${index}-0`).scrollIntoView({ block: 'center', behavior: 'smooth' });
  openPicker(index, 0);
};
$('older').onclick = () => { pastShown += 20; render(); };

$('open-reset').onclick = () => {
  $('clear-presets').checked = false;
  $('clear-line').hidden = !data.look.presets;
  $('reset-box').returnValue = '';
  $('reset-box').showModal();
};
$('reset-box').onclose = async () => {
  if ($('reset-box').returnValue !== 'yes') return;
  const clearPresets = $('clear-presets').checked;
  try {
    take(await call('POST', '/api/admin/reset', { clearPresets }));
  } catch (error) { $('rules-error').textContent = error.message; return; }
  if (clearPresets) pinned.clear();
  notes.clear();
  render();
  scrollTo({ top: 0, behavior: 'smooth' });
};

const passwordForm = $('password-box').querySelector('form');
$('open-password').onclick = () => { passwordForm.reset(); $('password-error').textContent = ''; $('password-box').showModal(); };
$('password-box').querySelector('.cancel').onclick = () => $('password-box').close();
passwordForm.onsubmit = async (event) => {
  event.preventDefault();
  try {
    await call('POST', '/api/admin/password', { current: $('old-password').value, next: $('new-password').value });
    $('password-box').close();
  } catch (error) { $('password-error').textContent = error.message; }
};

load().catch((error) => {
  showGate({ needsSetup: false });
  $('gate-error').textContent = error.message;
});
