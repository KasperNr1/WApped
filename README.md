# WApped: WhatsApp Wrapped, fully offline

**▶ Use it now: https://kaspernr1.github.io/WApped/** (nothing to install, your chat never leaves your browser)

Turn an exported WhatsApp chat into up to 30 shareable, story-sized cards (1080×1920 PNG) in the spirit of Spotify Wrapped: streaks, ghosts, double texters, running gags, chat personas and more.

Everything runs locally in your browser. There is no server and no tracking, and a Content-Security-Policy (`connect-src 'none'`) blocks the page from making any network request.

## Installation

None. WApped is plain HTML and JavaScript with no dependencies and no build step.

**Requirements:** a current browser (Chrome/Edge 103+, Safari 16.4+ or Firefox 113+). Older browsers may not be able to open `.zip` exports. Unzip the export first and drop the `.txt` instead.

### Option 1: run it locally

```bash
git clone https://github.com/KasperNr1/WApped.git
cd WApped
open index.html          # macOS
# xdg-open index.html    # Linux
# start index.html       # Windows
```

You can also just double-click `index.html`. It works from `file://`, so no local web server is needed. You can also [download the ZIP](../../archive/refs/heads/main.zip) from GitHub, unzip it and open `index.html`.

### Option 2: host it on GitHub Pages

1. Push the repository to GitHub.
2. Go to **Settings → Pages → Build and deployment**, set **Source: Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. After a minute the page is live at `https://KasperNr1.github.io/WApped/`.

Hosting it is still private: the page only serves the files, and chats are processed entirely in the visitor's browser.

## Usage

1. Export a chat from WhatsApp, **without media** (smaller file, same result):
   - **iPhone:** open the chat → tap the name at the top → *Export Chat* → *Without Media*. Save the `.zip` to Files.
   - **Android:** open the chat → ⋮ → *More* → *Export chat* → *Without media*.
2. Open WApped and drop the `.txt` or `.zip` onto the page, or click to pick the file. *Try it with a demo chat* shows an invented example.
3. Pick a year or *All time*, edit the chat name if you like, and turn off *Show message quotes* before sharing if the cards shouldn't contain message text.
4. Tap a card to view it full-screen (arrow keys or swipe to browse), then *Save PNG* or *Share* (mobile). *Download all (.zip)* gets every card at once.
5. Click the **WApped** logo to go back to the start and load another chat.

## Cards

Origin story · By the numbers · Streak & the great silence · Your era (peak month) · The day the chat exploded · Chat clock · Weekly heatmap · Yapper ranking · Novelist vs. dry texter · Speed demon vs. ghost · Double texter & in-a-row record · Icebreaker & last word · The comedian (whose messages get laughs) · Words only you say · Running gags · Emoji DNA · Mood ring · Topic bubbles · The soft side · Left on read · Punctuation personality · Media moguls · Secrets & regrets · Rituals & bedtimes · Plans vs. reality · Power duo · The marathon · Chat personas · Summary

A card only appears when the chat has enough data for it. 1:1 chats skip the group-only cards.

## Supported exports

- iOS (`[18.12.26, 14:03:22] Name: …`) and Android (`18/12/2026, 14:03 - Name: …`)
- 12h and 24h clocks. D/M/Y vs. M/D/Y order is detected automatically.
- Media, deleted, edited and system markers in English and German, plus partial Dutch and Spanish
- Keyword lists (laughs, love, topics, sentiment, …) cover English and German. Add your language in `js/lexicon.js`.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Page, styles, CSP |
| `js/parser.js` | Export text → message list |
| `js/analyze.js` | All statistics, signature words (weighted log-odds), personas |
| `js/cards.js` | Canvas renderer for every card |
| `js/lexicon.js` | Keyword lists (stopwords, laughs, topics, sentiment, …) |
| `js/zip.js` | ZIP reader (exports) and writer (*Download all*) |
| `js/demo.js` | Invented demo chat |
| `js/app.js` | UI glue |

## Development & tests

Only needed if you change the code. The tests require [Node.js](https://nodejs.org) 18+ and use no npm packages.

```bash
node test/run.js                  # parser fixtures + stats dump of the demo chat
node test/run.js path/to/chat.txt # stats dump of a real export (stays local)
node test/edge.js                 # draws every card for group / 1:1 / tiny / solo / US-format chats, tests ZIP reading
```

`test/shoot.sh OUTDIR` renders all demo cards to PNG with headless Chromium, and `test/sheet.sh OUTDIR` builds contact sheets from them. By default they look for a Playwright Chromium. Point them at another binary with `CHROME=/path/to/chrome test/shoot.sh out`.

Never commit real chat exports: they contain other people's messages.

## License

[MIT](LICENSE): free for everyone to use, modify and share.
