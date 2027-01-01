// What can be in the ball, and how it is written down. Every entry is one whole number, so a draw is just a list of numbers:
//   0 and up        the number itself
//   -1 to -54       a playing card: spades A to K, hearts, clubs, diamonds, then the black and the red joker
//   1,000,000 up    a name from the host's list
// Shared by the server and the pages.

export const DECK = 54;
export const FIRST_NAME = 1_000_000;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// Drawn on a 100 × 100 grid
export const SUITS = [
  { red: false, path: 'M50 3C74 29 97 44 97 63C97 76 87 84 76 84C67 84 59 80 55 72C56 82 60 90 68 97L32 97C40 90 44 82 45 72C41 80 33 84 24 84C13 84 3 76 3 63C3 44 26 29 50 3Z' },
  { red: true, path: 'M50 95C20 69 3 51 3 31C3 15 14 5 28 5C38 5 46 11 50 20C54 11 62 5 72 5C86 5 97 15 97 31C97 51 80 69 50 95Z' },
  { red: false, path: 'M50 3A22 22 0 1 1 49.99 3ZM25 37A22 22 0 1 1 24.99 37ZM75 37A22 22 0 1 1 74.99 37ZM50 38A14 14 0 1 1 49.99 38ZM45 50L55 50C55 76 59 89 68 97L32 97C41 89 45 76 45 50Z' },
  { red: true, path: 'M50 2C59 21 73 37 90 50C73 63 59 79 50 98C41 79 27 63 10 50C27 37 41 21 50 2Z' },
];
const CROWN = 'M12 74L4 26L30 48L50 12L70 48L96 26L88 74ZM13 82L87 82L87 94L13 94Z';

export const CARDS = Array.from({ length: DECK }, (_, i) => -1 - i);
export const isCard = (n) => Number.isInteger(n) && n < 0 && n >= -DECK;
export const isName = (n) => Number.isInteger(n) && n >= FIRST_NAME;

/** Entry → rank, color and shape of the card. suit is undefined for the jokers. */
export function cardOf(n) {
  if (n <= -53) return { rank: null, red: n === -54, path: CROWN, joker: -53 - n };
  const suit = Math.floor((-n - 1) / 13);
  return { rank: RANKS[(-n - 1) % 13], suit, red: SUITS[suit].red, path: SUITS[suit].path };
}
