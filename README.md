# Andrew Caleb International

Retro VHS / Vice City site for [Andrew Caleb International](https://tgilbert14.github.io/andrewcalebintl/): "Go Anywhere, Meet Anyone."

Two self-contained pages, one tape: Side A (`index.html`, the company) and Side B (`drive/`, Night Drive). Fonts, world map, synth music and FX are all embedded in each page; the only files a page sends for are the radio's recording, once sound is on, and the station's one video, on a press of its key, both from this same site. Vanilla HTML/CSS/JS and hand-written WebGL2, no frameworks, no libraries.

## The 3D layer

- **Play the Whole Tape**: one press on the Play key and the site performs itself, both sides, sound on, cut to the radio. Touch anything to take the wheel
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
- CH 02 &middot; Fleet Simulation: a real world map (Natural Earth data) with simulated planes, boats and a satellite, hub tooltips, and a transmission log
- ACI Skywave 99.9 FM: four songs (`audio/`) in a new order every visit, on both sides, with a small key beside the radio's to skip or pick one at any time; streamed only once sound is chosen (toggle in the corner HUD), with a synthesized record standing by if a file can't be had
- The Live Transmission: while "Nobody Turned Me Off" is on the radio a small tag blinks above the radio's row; a press cuts the whole screen to static and then to the song's video (`video/`) on the set's own glass, with the radio standing down for as long as it plays. Side B's end card offers it too (One More Transmission). Esc or Back to the Tape switches the set off
- CH 07 &middot; ACI TEXT: a working Ceefax-style teletext service — the company pages (capabilities, engagement terms, the operator) dialed by page number, colour keys, or keyboard, with a date-seeded HUBS TODAY page and a certain page that isn't in the index
- CH 06 &middot; The Traffic Desk: contact as a working answering machine. The message is the tape, with a TAPE REM counter, spinning reels and a VU meter; a subject, a name and the radio's codeword fold away as optional; Press Rec is a live-composed mailto carrying the day's REF number, with Open in Gmail, Open in Outlook and Copy Message beside it for a machine with no mail app, and a vCard contact card to save
- Skywave Intercept: leave the radio on long enough and a numbers station cuts in — five two-figure groups that decode against TEXT P888 into the broadcast day's codeword (the desk knows the word)
- The Remote: a Popover-API VCR remote in the HUD (`Remote` chip) — punch channels 1–9, transport keys, FX/FM, share-a-channel, and the cheat index
- Tape Remaining: a zero-JS CSS scroll-driven reel gauge in the HUD — scroll position is tape position (`animation-timeline: scroll()`)
- The flip: a link to the other side pulls the page back into a cassette window, turns the tape over and seats it, and the other page opens out of the window. Same in every browser (no View Transition); Speculation Rules bring the other side up in the background where the browser has them. FX off: a short dissolve. See `docs/immersion.md`, The flip
- Side B cruise control: a Play key on the Night Drive title card (Press Play: sound on, hands off) and an Auto Drive key on the dash. Either one has the deck drive the whole journey itself, about a minute and a half across the six tracks and then the end card; Press Play also turns the radio on, Auto Drive leaves the radio as it is; touching anything hands the wheel straight back
- Cheat code, and a certain car: the footer tells you; the Remote's CODES card tells you more

See `docs/broadcast-day.md` for how the daily seed, the teletext service, the desk, and the numbers station interlock.

## Develop

Edit files in `src/`, then:

```
node build.js           # writes index.html, drive/index.html, 404.html, robots.txt, sitemap.xml
node build.js --check   # writes nothing; exits 1 if the result breaks a house law
```

`npm run build` and `npm run check` are the same two commands (`package.json`). There is nothing to install: the build needs Node and no packages.

The outputs are committed (GitHub Pages serves the repo root), so a source edit without a rebuild ships nothing. `fragment.html` (headless Side A for artifact embeds) is built too and gitignored.

`--check` builds in memory and fails on:

- a `<script>` that does not parse, or a JSON block (JSON-LD, speculation rules) that does not. Every module is its own script, so a syntax error is otherwise silent: the module never runs and its fallback shows
- a stylesheet whose braces do not balance, named by source file and line. A lost brace is silent too: the browser drops every rule after it
- an unreplaced placeholder (`{{SITE}}`, a font marker, an `<!--FX:NAME-->` slot)
- anything that would make a network request (the zero-request law): a `url()` that is not `data:` or a same-document `#`, `@import`, `fetch`, `import`, a socket, a worker or a beacon, a `src`, `srcset`, `poster` or `href` on anything that loads, in the markup or assigned from a script, a form `action` that is not a `mailto:`. Links a visitor follows are not requests, and neither are the canonical link and the icon links
- a duplicate `id`, or a module's `.html` with no slot to land in
- share text that quotes a line the page no longer says
- a page over its budget (`budget` in `SIDES` in `build.js`, in KB as the page ships: 1300 raw and 500 gzip -9 for Side A, 490 and 196 for Side B; raise it there on purpose, never by accident)
- the strip (below) changing anything outside a script or a stylesheet, or a script that parses as written and not as shipped
- built files on disk that differ from a fresh build
- a share picture that is missing, not 1200x630, or over 200 KB

It prints raw and gzip size and the script count per page, and when everything holds, one line: `ok: scripts parse, stylesheets balance, no leftovers, no requests, inside budget, disk matches the build`. Run it before every commit.

Work somewhere private: `OUT=/tmp/x node build.js` writes there (the share pictures are copied along) and leaves the served files alone, and `OUT=/tmp/x node build.js --check` holds that folder to the same laws. One 3D module in isolation: `OUT=/tmp/x ONLY=globe,deck node build.js`. `ONLY` keeps just the named `src/fx` modules (numbered files and `src/shared` always stay).

### The strip

The pages ship without their comments. At build time every inline `<script>` and `<style>` loses its comments and its leading indentation, and nothing else: the sources are never touched, nothing is renamed and no lines are joined, so a line of a shipped script is still a line of its source. A comment in `src/` therefore costs nothing shipped, and the place to explain *why* is still the source.

What the stripper leaves alone:

- markup, HTML comments and the JSON blocks
- strings, template literals (the shaders) and regular expressions, copied byte for byte
- in a stylesheet, custom-property values and unquoted `url()`, kept to the letter, and a comment that is all that separates two tokens
- a comment that has to reach the browser: one that starts with `/*!`, or that names a licence, a copyright or the public domain. The map data's attribution is the one that ships
- a block it cannot follow, which ships as written; the build prints a `note:` line naming the file and the line

`KEEP_COMMENTS=1 node build.js` ships scripts and stylesheets as written. Build and check with the same setting, or the check says the disk differs. With it set the sizes are printed and not held to the budget: as written, both pages are over it.

```
npm run prove           # node --expose-internals tools/strip-proof.js
```

proves that stripped and as written are the same pages. It builds twice into a temporary folder and compares them block by block: everything outside scripts and stylesheets byte for byte; each pair of scripts as the same tokens in the same order and the same syntax tree, positions aside; each pair of stylesheets as the same rule list read back through the CSSOM. It exits 0 only when all three hold. Development only, and it has two prerequisites: the script half uses the copy of the acorn parser that Node carries inside itself, which is what `--expose-internals` is for, and the style half needs Playwright with its Chromium, as `tools/og.js` does. A half that cannot run is reported as NOT PROVEN and the exit code is 1. Run it after any change to the strip, and before a release.

### Sources

| where | what |
|---|---|
| `src/01-style-a.html` to `src/05-app.html` | Side A: styles, body, map data, house script |
| `src/fx/` | Side A's 3D modules, `NAME.css` / `NAME.html` / `NAME.js` (contract: `docs/immersion.md`) |
| `src/drive/` | Side B: styles, body, app, and its own modules in `src/drive/fx/` (`docs/night-drive.md`) |
| `src/shared/` | Goes into both pages: every `.css` joins the stylesheet, every `.js` is its own script ahead of the page's. `desk.js` is the one mixing desk both sides play through (`docs/sound.md`); `playkey.css` and `playkey.js` are the Play key both sides wear (`docs/immersion.md`); `tx.css` and `tx.js` are the live transmission (`docs/sound.md`, The transmission); `print.css` is either side on paper |
| `src/flip/` | The tape flip, inlined whole into both `<head>`s |
| `src/404.html` | The not-found page (self-contained: Pages serves it at any path depth) |
| `src/fonts/`, `src/04-mapdata.js`, `src/profile*.b64` | Embedded data |
| `build.js`, `package.json` | The build, and its three scripts (`build`, `check`, `prove`). No dependencies |
| `tools/` | Development only, nothing here ships: `og.js` cuts the share pictures, `strip-proof.js` proves the strip, `mvsync/` is the method and scripts for matching a music video to its song (`tools/mvsync/README.md`) |
| `docs/` | The contracts: `immersion.md` (the 3D layer, the build, storage, debug switches), `sound.md`, `night-drive.md`, `broadcast-day.md`, `radio-style.md` |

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
