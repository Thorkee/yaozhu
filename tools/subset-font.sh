#!/bin/sh
# Rebuilds public/fonts/yaozhu-black.woff2: only the Chinese characters that the app itself shows.
# Run it after changing Chinese words in public/words.js or a symbol in public/themes.js. Needs fonttools with brotli:
#   pip install fonttools brotli
cd "$(dirname "$0")/.." || exit 1
pyftsubset public/fonts/noto-sans-sc-black.woff2 --text-file=public/words.js --text="$(cat public/themes.js)囍福禄寿喜乐安康" \
  --flavor=woff2 --layout-features='' --output-file=public/fonts/yaozhu-black.woff2 && ls -l public/fonts/yaozhu-black.woff2
