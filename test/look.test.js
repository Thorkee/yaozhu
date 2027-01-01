// Themes, colors and wording: everything that can be wrong without anyone noticing until the evening itself.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contrast } from '../public/color.js';
import { cssOf, FONTS, THEMES, themeFor } from '../public/themes.js';
import { languageFor, LANGUAGES, problemText } from '../public/words.js';
import { changeLook, defaultLook, lookId, publicLook } from '../server/look.js';
import { fillPage } from '../server/page.js';

const file = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(file(path), 'utf8');
const fontFile = (name) => `public/fonts/${name.toLowerCase().replaceAll(' ', '-')}`;
const values = (css) => Object.fromEntries(css.split(';').map((line) => [line.slice(2, line.indexOf(':')), line.slice(line.indexOf(':') + 1)]));

test('every theme is complete, and its text can be read', () => {
  for (const id of Object.keys(THEMES)) {
    const theme = themeFor({ ...defaultLook(), theme: id });
    assert.ok(theme.name.en && theme.name.zh, id);
    assert.ok(existsSync(file(`${fontFile(theme.font)}.woff2`)), `${id}: ${theme.font}`);
    assert.ok(existsSync(file(`public/themes/${id}.webp`)), `${id} needs a picture`);
    assert.ok(LANGUAGES.en.tunes[theme.music], `${id}: no tune ${theme.music}`);
    const css = values(cssOf(theme, 'en'));
    assert.ok(Object.values(css).every((v) => v && v !== 'undefined'), id);
    for (const [text, ground, least] of [['on', 'back', 4.3], ['button-text', 'button', 4.3], ['ink', 'paper', 7], ['strong', null, 4]]) {
      const c = contrast(css[text], ground ? css[ground] : '#ffffff');
      assert.ok(c >= least, `${id}: ${text} on ${ground ?? 'white'} is only ${c.toFixed(1)}`);
    }
    for (const ball of theme.balls) assert.ok(contrast(ball.ink, ball.plain ? ball.base : '#fff6e8') >= 3.5, `${id}: a ball's number cannot be read`);
    assert.ok(!JSON.stringify(theme).match(/"(main|accent)"(?!:)/), `${id}: a color was not filled in`);
  }
});

test('any color the host picks still gives readable text', () => {
  const picks = ['#000000', '#ffffff', '#ffff00', '#0000ff', '#ff0000', '#00ff00', '#808080', '#f2c9d8', '#123524', '#7a5cff'];
  for (const theme of Object.keys(THEMES)) {
    for (const main of picks) {
      const css = values(cssOf(themeFor({ ...defaultLook(), theme, main, accent: '#00aaff' }), 'en'));
      for (const [text, ground, least] of [['on', css.back, 3], ['button-text', css.button, 3.9], ['strong', '#ffffff', 4]]) {
        const c = contrast(css[text], ground);
        assert.ok(c >= least, `${theme} in ${main}: ${text} ${css[text]} on ${ground} is only ${c.toFixed(1)}`);
      }
    }
  }
});

test('both languages say the same things', () => {
  const shape = (value) => (typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)])) : typeof value);
  assert.deepEqual(shape(LANGUAGES.zh), shape(LANGUAGES.en));
  assert.equal(languageFor('zh-TW,zh;q=0.9,en;q=0.8'), 'zh');
  assert.equal(languageFor('fr-FR,en;q=0.5'), 'en');
  assert.equal(languageFor(undefined), 'en');
  for (const words of Object.values(LANGUAGES)) {
    assert.equal(problemText(words, { error: 'nobody_knows' }), words.problems.server(), 'an unknown code still gives a sentence');
  }
});

test('the pages and the server only use words that exist', () => {
  for (const name of ['index.html', 'admin.html']) {
    for (const lang of Object.keys(LANGUAGES)) {
      const html = fillPage(read(`public/${name}`), { ...defaultLook(), lang, title: '</title><script>alert("hi")</script>' }, { origin: 'https://x.example' });
      assert.ok(!html.includes('{{') && !html.includes('undefined'), name);
      assert.ok(!html.includes('<script>alert'), 'the name of the event is only ever text');
      const facts = JSON.parse(/id="facts">(.*?)<\/script>/s.exec(html)[1]);
      assert.equal(facts.lang, lang);
      assert.ok(!('presets' in facts.look), 'the page does not say whether results can be chosen');
    }
  }
  for (const name of readdirSync(file('server'))) {
    for (const [, code] of read(`server/${name}`).matchAll(/(?:RuleError|HttpError)\((?:\d+, )?'(\w+)'/g)) assert.ok(LANGUAGES.en.problems[code], `${name}: ${code}`);
  }
  for (const name of ['stage.js', 'admin.js']) {
    for (const [, key] of read(`public/${name}`).matchAll(/\bwords\.(?!js\b)(\w+)/g)) assert.ok(key in LANGUAGES.en, `${name}: words.${key}`);
  }
});

test('every font is declared, and comes with its license', () => {
  const css = read('public/theme.css');
  for (const font of Object.values(FONTS)) {
    assert.ok(css.includes(`font-family: "${font}"`), font);
    assert.ok(existsSync(file(`${fontFile(font)}.LICENSE.txt`)), font);
  }
});

test('the look is checked, one field at a time', () => {
  const look = defaultLook();
  const next = changeLook(look, { theme: 'gala', title: '  Harbor   dinner ', main: '#112233', symbol: '🎉' });
  assert.deepEqual([next.theme, next.title, next.main, next.symbol], ['gala', 'Harbor dinner', '#112233', '🎉']);
  for (const [field, value] of [['theme', 'nope'], ['theme', '__proto__'], ['main', 'red'], ['main', '#12345'], ['pace', 'never'], ['music', '../x'], ['title', 'x'.repeat(41)], ['flashes', 'yes'], ['what', 1], ['people', []]]) {
    assert.throws(() => changeLook(look, { [field]: value }), (error) => error.message === 'look_invalid' && error.values.field === field, `${field} ${value}`);
  }
  const people = look.people.map((p) => ({ ...p, face: 'f'.repeat(24) }));
  assert.ok(changeLook(look, { people }).people.every((p) => p.face === null), 'photos cannot be set this way');
  assert.equal(lookId({ ...look, presets: true }), lookId(look), 'switching results in advance on or off must not show anywhere');
  assert.ok(!('presets' in publicLook(look)));
});
