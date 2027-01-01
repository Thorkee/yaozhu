// The small balls, cards and name tags inside the pages: past draws, the settings page and the version without 3D.
// Their look is in theme.css.
import { cardOf, isCard, isName } from './cards.js';
import { faceOf, nameOf } from './entries.js';

const FITS = [0.5, 0.46, 0.37, 0.29, 0.235, 0.2]; // the size of the digits for each length, as a share of the ball

export function chip(n, extra = '') {
  const el = document.createElement('span');
  if (isName(n)) {
    el.className = `ball name ${extra}`.trim();
    el.textContent = nameOf(n);
    return el;
  }
  if (!isCard(n)) {
    el.className = `ball ${extra}`.trim();
    el.textContent = n;
    el.style.setProperty('--fit', FITS[String(n).length - 1]);
    return el;
  }
  const card = cardOf(n);
  el.className = `ball card ${card.red ? 'red' : 'black'} ${card.joker === undefined ? '' : 'joker'} ${extra}`.replace(/\s+/g, ' ').trim();
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', nameOf(n));
  const top = document.createElement('b');
  top.textContent = faceOf(card);
  el.append(top);
  el.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${card.path}"/></svg>`);
  return el;
}
