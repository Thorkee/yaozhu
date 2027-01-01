# Making a theme

A theme is one block of plain data in [`public/themes.js`](../public/themes.js). No drawing code is needed: the machine, the balls, the decorations, the effects and the settings page all read from it.

## In five steps

1. Copy a block in `THEMES` that comes close, and give it a new key, for example `harbor`.
2. Change its `name` in both languages, then the colors.
3. Restart the app, open `/admin`, and pick the theme under **Look and sound**. After that, a restart is needed for each change to the file.
4. Take a picture of the big screen before a draw, 960 × 600, and save it as `public/themes/harbor.webp`. It is used on the settings page and when a link to the raffle is shared.
5. If you used new Chinese characters in `name` or `symbol`, run `sh tools/subset-font.sh`.

Then run `npm test`. It checks that nothing is missing and that all text can be read on its background.

To see one moment of the animation for longer, open `/#debug` and use `window.yaozhu` in the browser's console.

## Colors

All colors are written as `#rrggbb`.

| Field | What it colors |
|---|---|
| `back` | The background: `lit` in the middle, `base`, and `dark` at the edges. |
| `on` | Text on the background. |
| `onNight` | Text while a winner is shown, if `on` would be too dark for it. Optional. |
| `night` | How much of each color, red, green and blue, is left when the room darkens for a draw. 0 to 1. |
| `paper`, `ink` | Dialogs and the text in them. |
| `main`, `accent` | The theme's two main colors. The host can replace both. |
| `button` | `face`, `text` and `edge` of the large button. |
| `machine` | `body`, `trim` and `dish`. |
| `glow`, `beam` | The rays behind a winner, and the spotlights. |
| `ribbon` | The bow on the dancers' clothes. Optional. |

In `balls`, `hang`, `crackers`, `fireworks`, `confetti` and `rain` you can write `'main'` or `'accent'` in place of a color. It then follows the colors the host picks. With `tied: true` the machine follows the main color too.

## Balls

`balls` is a list of designs that are dealt out in turn.

```js
{ base: '#fff3df', ink: 'main', plain: true }        // one color, with the number straight on it
{ base: 'accent', ink: '#2b0d08' }                   // the number in a light circle
{ base: '#fff3df', band: 'main', ink: '#2b0d08' }    // the same, with a band around the ball
```

Playing cards always look like cards.

## Decorations

`hang` is what hangs beside the machine.

| `kind` | Its colors |
|---|---|
| `'lantern'` | `symbol`, `shade` (three colors, dark to light), `rib`, `print`, `tassel` |
| `'bauble'` | `color`, `stripe`, `leaf`, `berry`, `bow` |
| `'balloons'` | `colors` (three), `string` |
| `'mirror'` | `color` |
| `'flowers'` | `colors`, `leaf`, `ribbon` |
| `'none'` | |

`halo` adds a soft light around it, and works with every kind.

## When somebody wins

| Field | |
|---|---|
| `symbol` | One or two characters, or an emoji. It falls with the confetti wherever `rain` has a `'symbol'`. |
| `fireworks` | A list of colors. Leave it out for no fireworks. |
| `crackers` | Firecrackers: `body` and `shreds`. Leave it out for none. |
| `confetti` | Colors of the paper. |
| `poppers` | How many pieces are shot from the corners. 150 if left out. |
| `foil` | `false` leaves out the golden pieces. |
| `rain` | What falls, or rises, afterwards. |

Each entry in `rain` has a `kind` (`'petal'`, `'foil'`, `'paper'`, `'coin'`, `'snow'`, `'balloon'` or `'symbol'`), a `count`, `from` (when it begins, in seconds) and `seconds` (how long it goes on). `colors` or `color` is optional.

## Sound

`music` is the tune for a winner: `'procession'`, `'festival'`, `'fanfare'`, `'sleigh'`, `'parade'`, `'canon'` or `'chord'`. The host can choose another one.

`voice` is the instrument for the small sounds: `'zither'`, `'bell'` or `'harp'`.

The tunes are written as notes in `public/sound.js`, under `TUNES`. A new one also needs a name in both languages, under `tunes` in `public/words.js`.

## Font

`font` is a key of `FONTS`: `alfa`, `limelight`, `abril`, `bagel`, `sansita` or `archivo`. To add a font:

1. Put `your-font.woff2` and `your-font.LICENSE.txt` into `public/fonts/`.
2. Declare it with `@font-face` in `public/theme.css`.
3. Add it to `FONTS`.

Pick one whose figures all have the same height. Old-style figures look small and uneven on a ball.

## Dancers

`dancers: true` shows the couple unless the host says otherwise.
