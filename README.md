# Andrew Caleb International

Retro VHS / Vice City site for [Andrew Caleb International](https://tgilbert14.github.io/andrewcalebintl/): "Go Anywhere, Meet Anyone."

Two self-contained pages, one tape: Side A (`index.html`, the company) and Side B (`drive/`, Night Drive). Zero external requests: fonts, world map, music, and FX are all embedded in each page. Vanilla HTML/CSS/JS and hand-written WebGL2, no frameworks, no libraries.

## The 3D layer

- **Play the Whole Tape**: one press and the site performs itself, both sides, cut to the radio. Touch anything to take the wheel
- **The World**: one continuous WebGL flight behind the whole of Side A. Scroll is the throttle: sunset bay, orbit, wireframe canyon, neon city, rain, radio masts, teletext tunnel, dawn
- **The Cold Open**: a master tape tumbles into the deck and the camera goes through the glass
- **The Globe** (CH 02): a live 3D earth with real day/night. Drag it, fly to a hub, or tap anywhere and an asset goes there. The flat map is one button away
- **Live Broadcasts** (CH 04): six shader-driven feeds on curved glass, each tunable to fullscreen
- **The Skywave Deck** (CH 08): the radio gets a body: a 3D boombox whose landscape is the live spectrum
- **Night Courier** (CH 09): a complete 3D arcade game through seven cities, with a local logbook
- **Night Drive** (Side B): the whole drive in real-time 3D, wet-road reflections included

All of it falls back to the original CSS/SVG/2D site where WebGL2 isn't available. Contract, laws and debug switches: `docs/immersion.md`.

## Features

- CRT boot screen, scanlines, channel-change static
- Operations Fleet Tracker: real world map (Natural Earth data) with live planes, boats, a satellite, hub tooltips, and a transmission log
- ACI Skywave 99.9 FM: four original synthwave tracks synthesized in WebAudio (own tempo, key, drums, and lead per track), rotating under a station-ident sting (toggle in the corner HUD)
- CH 07 &middot; ACI TEXT: a working Ceefax-style teletext service — the company pages (capabilities, engagement terms, the operator) dialed by page number, colour keys, or keyboard, with a date-seeded HUBS TODAY page and a certain page that isn't in the index
- CH 06 &middot; The Traffic Desk: contact as a working answering machine — traffic-class routing, message-as-tape with a TAPE REMAINING counter, spinning reels + VU meter, a live-composed mailto with the day's REF number, co-equal copy-transmission fallback, and an ejectable vCard contact card
- Skywave Intercept: leave the radio on long enough and a numbers station cuts in — five two-figure groups that decode against TEXT P888 into the broadcast day's codeword (the desk knows the word)
- The Remote: a Popover-API VCR remote in the HUD (`Remote` chip) — punch channels 1–9, transport keys, FX/FM, share-a-channel, and the cheat index
- Tape Remaining: a zero-JS CSS scroll-driven reel gauge in the HUD — scroll position is tape position (`animation-timeline: scroll()`)
- The flip: a link to the other side pulls the page back into a cassette window, turns the tape over and seats it, and the other page opens out of the window. Same in every browser (no View Transition); Speculation Rules bring the other side up in the background where the browser has them. FX off: a short dissolve. See `docs/immersion.md`, The flip
- Side B cruise control: an obvious &#9654; Press Play on the Night Drive title card (plus an Auto Drive dash chip) — the deck drives the whole journey itself in ~90 seconds, radio on; touching anything hands the wheel straight back
- Cheat code, and a certain car: the footer tells you; the Remote's CODES card tells you more

See `docs/broadcast-day.md` for how the daily seed, the teletext service, the desk, and the numbers station interlock.

## Develop

Edit files in `src/`, then:

```
node build.js           # writes index.html, drive/index.html, 404.html, robots.txt, sitemap.xml
node build.js --check   # writes nothing; exits 1 if the result breaks a house law
```

The outputs are committed (GitHub Pages serves the repo root), so a source edit without a rebuild ships nothing. `fragment.html` (headless Side A for artifact embeds) is built too and gitignored.

`--check` builds in memory and fails on:

- a `<script>` that does not parse. Every module is its own script, so a syntax error is otherwise silent: the module never runs and its fallback shows
- an unreplaced placeholder (`{{SITE}}`, a font marker, an `<!--FX:NAME-->` slot)
- anything that would make a network request (the zero-request law)
- a duplicate `id`, or a module's `.html` with no slot to land in
- share text that quotes a line the page no longer says
- a page over its budget (`budget` in `build.js`, KB raw and gzip -9; raise it there on purpose, never by accident)
- built files on disk that differ from a fresh build
- a share picture that is missing, not 1200x630, or over 200 KB

It prints raw and gzip size per page. Run it before every commit.

Work on one 3D module in isolation: `OUT=/tmp/x ONLY=globe node build.js`. `OUT` writes there and leaves the served files alone; `ONLY` keeps just the named `src/fx` modules (numbered files and `src/shared` always stay).

### Sources

| where | what |
|---|---|
| `src/01-style-a.html` to `src/05-app.html` | Side A: styles, body, map data, house script |
| `src/fx/` | Side A's 3D modules, `NAME.css` / `NAME.html` / `NAME.js` (contract: `docs/immersion.md`) |
| `src/drive/` | Side B: styles, body, app, and its own modules in `src/drive/fx/` (`docs/night-drive.md`) |
| `src/shared/` | Goes into both pages: every `.css` joins the stylesheet, every `.js` is its own script ahead of the page's. `desk.js` is the one mixing desk both sides play through; `print.css` is either side on paper |
| `src/flip/` | The tape flip, inlined whole into both `<head>`s |
| `src/404.html` | The not-found page (self-contained: Pages serves it at any path depth) |
| `src/fonts/`, `src/04-mapdata.js`, `src/profile*.b64` | Embedded data |

Both `<head>`s come from one function (`page()` in `build.js`) and one table (`SIDES`). The served address lives in one place, `SITE`; canonical, social, sitemap, 404 and vCard URLs all derive from it.

Script order is the only dependency system: numbered files in `src/fx/` first (`00-gl.js`, the engine; `01-kit.js`, parts other modules read at parse time), then what the cold open and the hero need, the rest by name, the arcade last. A new module needs no entry in `build.js`.

### Share kit

What a link looks like before anyone presses Play: title, description, canonical, Open Graph and Twitter tags, icons, theme colour, and Organization JSON-LD on Side A (name and URL only). All of it is in `SIDES` in `build.js`, and every sentence there is lifted from the page it describes; `--check` holds it to that.

The pictures are cut from the running site:

```
node tools/og.js
```

builds privately, serves it, and writes `og.jpg` and `drive/og.jpg` (1200x630, under 200 KB, everything that matters inside the centre square that messengers crop to) plus `icon-192.png` and `apple-touch-icon.png` for each side. Development only: it needs Playwright with its Chromium, and renders in software, so the result is the same on any machine. Re-run it when the hero, the Side B street, or the favicon changes, and commit the pictures. `--out DIR` writes elsewhere, `--url http://host/` shoots a build that is already being served.

The pictures and `sitemap.xml` are fetched by link scrapers, home screens and crawlers only, never by the page itself: the zero-request rule holds at runtime. `robots.txt` is emitted for the day the site has a host of its own; crawlers ignore it on a project site (`host/andrewcalebintl/`), where it is not at the host root.

### Paper

`src/shared/print.css`: printing either side gives its words in ink, in reading order, and nothing else. The teletext company pages print in full; the radio and the arcade print as their headings.

### Embedded data

Operator portraits: drop base64-encoded webp at `src/profile.b64` (feed A) and `src/profile_alt.b64` (feed B) and the build inlines them into the CH 05 feed, at the very end of the document so nothing above waits for them. 560x700 at quality 60 is enough (the feed is never wider than 434 CSS px and plays under scanlines); about 34 KB each:

```
python3 -c "from PIL import Image; Image.open('in.png').convert('RGB').resize((560, 700), Image.LANCZOS).save('out.webp', quality=60, method=6)"
base64 -w0 out.webp > src/profile.b64
```
 First scroll-in plays the "signal acquisition" reveal; with both feeds present, tap/Enter retunes between A and B, and the tape's tracking occasionally slips to the other frame for a blink. Without the files, the classified silhouette ships and all of it stays dormant.

Map geometry is derived from [Natural Earth](https://www.naturalearthdata.com/) (public domain) via `world-atlas` 110m, pre-baked into `src/04-mapdata.js`.

Fonts (Audiowide, Yellowtail, VT323, all OFL) are embedded as base64 woff2 latin subsets in `src/fonts/`.
