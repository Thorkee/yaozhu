// What the entries are called in this window: its language, and the host's list of names.
import { cardOf, isCard, isName } from './cards.js';

let words;
const names = new Map();

export function speak(next) { words = next; }

/** people: [[entry, 'Alex'], …]. Names that were taken off the list stay, so old draws can still show them. */
export function learn(people) { for (const [n, text] of people) names.set(n, text); }

/** What is written on a card: its rank, or the word for a joker. */
export const faceOf = ({ rank, joker }) => rank ?? words.jokers[joker];

/** What an entry is called in a sentence: 7, Ace of spades, Alex. */
export function nameOf(n) {
  if (isCard(n)) {
    const { rank, suit, joker } = cardOf(n);
    return joker === undefined ? words.card(suit, rank) : words.card(undefined, words.jokerNames[joker]);
  }
  return isName(n) ? names.get(n) ?? '…' : String(n);
}
