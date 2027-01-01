# Yaozhu 摇珠

A raffle machine for the big screen. Glass balls tumble in a 3D globe, one rolls out, and the winner appears with fireworks and music. Draw numbers, playing cards or names, in seven themes, while every guest watches live on their own phone.

[中文说明](README.zh-CN.md)

![One draw in the red wedding theme](docs/images/draw.webp)

## Start

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install and nothing to build.

```bash
git clone https://github.com/Thorkee/yaozhu.git
cd yaozhu
npm start
```

Open <http://localhost:4780> on the big screen and press **Start**, or the space bar.

Open <http://localhost:4780/admin> to change everything else. The first visit asks you to choose a password.

To let phones on the same Wi-Fi watch, start it with `npm run lan` instead. The QR code button on the big screen then shows the address for your guests.

## What it does

- **Numbers, cards, names.** Any range from 0 to 999,999, a deck of 54 cards, a list of up to 2,000 names, or all of them in the same globe.
- **Up to 10 winners at once**, with or without repeats.
- **Prizes.** Write them in the order you draw them. The big screen shows the prize, and each result keeps the prize it was for.
- **Live on every phone.** Guests scan the QR code and see the same draw at the same moment. They can only watch.
- **Safe to run in front of people.** A result is saved before the animation starts. Reloading the page, a second press or a lost connection never draws twice.
- **English and Chinese**, following each visitor's browser, or fixed to one.
- **Works offline.** Fonts, music and 3D all come from your own computer. The music is played by the browser itself, so there are no sound files.
- **Calm when it should be.** It respects "reduce motion", fireworks can be switched off, and without WebGL it still draws with flat balls.

## Themes

| | | |
|---|---|---|
| ![Red wedding](docs/images/wedding.webp) Red wedding | ![Lunar New Year](docs/images/spring.webp) Lunar New Year | ![Midnight gala](docs/images/gala.webp) Midnight gala |
| ![Christmas](docs/images/christmas.webp) Christmas | ![Birthday party](docs/images/party.webp) Birthday party | ![Garden wedding](docs/images/garden.webp) Garden wedding |
| ![Studio](docs/images/studio.webp) Studio | | |

Every theme has its own machine, balls, decorations, effects, font and tune. To make another one, see [docs/themes.md](docs/themes.md).

## Make it yours

![The settings page](docs/images/settings.webp)

- The name of the event, and its language
- Your own two colors. Text stays readable whatever you pick
- The symbol on the lanterns and in the confetti: one or two characters, or an emoji
- How long a draw takes, and which of seven tunes plays for a winner
- A dancing couple, with outfits, hair and skin of your choice, or your own photos

Changes appear on the big screen and on every phone straight away. If a winner is on the screen, they wait until you go back.

## Results chosen in advance

The settings page can fix the result of a coming draw, for example for a magic act, a rehearsal or a surprise. This is **off** until you switch it on.

The big screen does not say that a result was chosen. So do not use it where people expect a fair draw, and never where they have paid to take part. Many places have laws about raffles.

To run a raffle where this cannot be used at all, start it with `PRESETS=off`. The option then disappears, and anything chosen earlier is ignored. Everything else is drawn with Node's `crypto.randomInt`, and every ball has the same chance.

## Put it on a server

| Variable | Default | |
|---|---|---|
| `PORT` | `4780` | |
| `HOST` | `127.0.0.1` | `0.0.0.0` accepts other devices. `npm run lan` does the same |
| `DATA_FILE` | `data/yaozhu.json` | Settings, names and results. Photos are kept next to it |
| `SETUP_CODE` | | Lets you set the first password from another device |
| `PRESETS` | | `off` removes results chosen in advance |
| `PHONES_URL` | found by itself | The address in the QR code when you open the raffle as `localhost` |

On the computer it runs on, you can draw without signing in. Every other device has to sign in at `/admin` first. Until then it can only watch.

Behind a proxy, use HTTPS, pass on the `Host`, `X-Forwarded-For` and `X-Forwarded-Proto` headers, and do not buffer `/api/events`. Without `X-Forwarded-For` the app cannot tell visitors from the computer it runs on.

With Docker:

```bash
docker build -t yaozhu .
```

```bash
docker run -p 4780:4780 -v yaozhu:/data -e SETUP_CODE=choose-a-code yaozhu
```

Then open `/admin`, and enter the code together with your new password. Run one container only: all data is in one file.

Forgot the password? Stop the app, run `npm run forget-password`, and start it again.

## Change the code

The server is plain Node, the pages are plain HTML, CSS and JavaScript, and no step turns one into the other. Edit a file and reload. Changes to `public/words.js`, `public/themes.js` or `server/` need a restart.

```
server/           rules of the draw, storage, sign-in, pages
public/scene.js   the machine and the balls
public/celebration.js   fireworks, confetti, rays of light
public/sound.js   every sound and tune
public/themes.js  the themes
public/words.js   every sentence, in both languages
tools/            rebuilds the 3D library and the Chinese font
```

```bash
npm test
```

## License

[MIT](LICENSE). The fonts and libraries in this repository have their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
