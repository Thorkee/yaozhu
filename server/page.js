// Fills in an HTML page before it is sent: the words in the visitor's language, and the theme's colors and font.
// The very first thing on screen is already right, with no flash of another theme.
import { cssOf, themeFor } from '../public/themes.js';
import { languageFor, LANGUAGES } from '../public/words.js';
import { lookId, publicLook } from './look.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text) => text.replace(/[&<>"]/g, (c) => ESCAPES[c]);
const fontFile = (name) => `/fonts/${name.toLowerCase().replaceAll(' ', '-')}.woff2`;

/** html: the file, with {{key}} where a word from public/words.js goes. */
export function fillPage(html, look, { accepts = '', origin = '' } = {}) {
  const lang = look.lang === 'auto' ? languageFor(accepts) : look.lang;
  const words = LANGUAGES[lang];
  const theme = themeFor(look);
  const title = look.title || words.brand;
  const values = {
    lang: words.locale, title, origin,
    themeId: look.theme, themeColor: theme.back.base,
    font: fontFile(theme.font),
    style: `:root{${cssOf(theme, lang)}}`,
  };
  // Inside a script element only "<" can do harm.
  const facts = JSON.stringify({ id: lookId(look), lang, title, look: publicLook(look) }).replaceAll('<', '\\u003c');
  return html.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (key === 'facts') return facts;
    if (key === 'style') return values.style;
    const text = values[key] ?? words[key];
    if (text === undefined) throw new Error(`No word for {{${key}}}`);
    return escape(text);
  });
}
