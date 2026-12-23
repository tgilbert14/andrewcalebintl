# Immersion — the 3D layer (`src/fx/`, `src/drive/fx/`)

The tape is now a place. A shared, dependency-free WebGL2 core drives every 3D
surface; the original CSS/SVG/2D site stays underneath as the complete
fallback. This file is the contract modules build against.

## Laws

1. **Zero external requests, zero libraries, zero binary assets.** Everything is
   procedural: shaders, generated geometry, WebAudio.
2. **Fallback is the original site.** `ACI.GL.supported()` false (no WebGL2,
   software renderer, `?gl=0`), a compile throw, or a lost context means the
   CSS/SVG version shows, untouched. A module only hides what it replaces AFTER
   its first good frame, via its own class on `<html>` (`gl-world`, `gl-globe`…)
   and removes that class when the context is lost.
3. **FX off / reduced motion** (`ACI.rm()`, `ACI.on('fx', fn)`, also CSS
   `html.rm` + `@media (prefers-reduced-motion: reduce)`): render ONE static
   frame and stop, repainting only on resize or scroll position change. No
   camera moves, no flashes, no autonomous motion. Toggling back must resume.
4. **Flash safety (WCAG 2.3.1):** no full-field luminance flash more than 3/s;
   beat reactions are glows, never strobes.
5. **Only render what's visible.** IntersectionObserver plus `document.hidden`.
   Use the shared ticker `ACI.addTask(fn)`: `fn(tMs)` per frame, return `false`
   to leave the loop. Never leave an idle rAF running. No allocation-heavy
   frame loops, no layout reads inside a frame.
6. **One claim on the GPU.** A module running a heavy canvas calls
   `ACI.claim('name', true)` while visible and `false` after; the world throttles.
7. **Text stays readable, controls stay real.** Real buttons/links, visible
   focus, labelled, keyboard reachable, touch targets of 44px on phones, canvases
   `aria-hidden` or `role="img"` + label. No keyboard capture unless the module
   is active; never steal page scroll (globe drag = `touch-action: pan-y`).
8. **House style.** ES5-flavoured `var`/`function` IIFEs, comments that explain
   *why*, names prefixed per module (`.ar-` arcade, `.bt-` boot, `.dk-` deck,
   `.fd-` feeds, `.gb-` globe, `.sw-` show, `.tl-` title, `.wd-` world, `.fl-`
   the flip; `html.gl-NAME` is a module's "my picture is up" class).
   Palette and fonts from the CSS variables in `src/01-style-a.html`. Copy voice:
   dry, confident, 1986 operator. Fictional track/artist names only; no invented
   facts, clients, numbers or testimonials about the real company.

## Files and build

`node build.js` joins the parts. `node build.js --check` writes nothing and
holds the result to the laws a machine can test (every script parses, no
placeholder left, nothing that would make a request, no duplicate id, each page
inside its size budget, disk matches the build); it exits 1 when one is broken.
The README lists everything it looks at.

- `src/fx/NAME.css` joins the page stylesheet, `src/fx/NAME.html` replaces
  `<!--FX:NAME-->` in `src/03-body.html`, `src/fx/NAME.js` is emitted in its own
  `<script>` after the house script.
- **Script order is the only dependency system.** A numeric prefix means "load
  order matters": `00-gl.js` (the engine), then `01-kit.js` (`ACI.kit`, the prop
  department `boot.js` and `deck.js` read while they are being parsed). After
  them `boot`, `title`, `world` (what a first visit needs to roll the cold open
  and land on the hero), then the rest by name, `arcade` last. Nothing else may
  read another module at parse time: reach for `ACI.other` inside a function,
  and expect it to be missing. A new module needs no entry in `build.js`.
- `src/drive/fx/*` does the same for Side B, loaded with `00-gl.js` *before*
  `03-app.html`.
- `src/shared/NAME.js` goes into **both** pages as its own `<script>`, after
  the body markup and before any page or fx script, so a page script may rely
  on it; `src/shared/NAME.css` joins both stylesheets. Today: `desk.js`
  (`ACI.desk`, the one mixing desk every sound on either side leaves through)
  and `print.css` (either side on paper). `ONLY=` never filters these.
- `src/flip/flip.css` + `flip.js` go into the `<head>` of both pages whole (see
  The flip).
- Both `<head>`s come from `page()` and the `SIDES` table in `build.js`: one
  viewport (`viewport-fit=cover`, so `env(safe-area-inset-*)` is live on both
  sides and fixed chrome has to respect it), the share tags, the icons. The
  share pictures are cut by `node tools/og.js`.
- The operator portraits are assigned by a last `<script>` at the very end of
  Side A; their `<img>`s sit in the feed without a `src` until it runs, and the
  silhouette holds the screen until then.
- `{{SITE}}` expands to the served URL. Placeholders of the form
  double-underscore CAPS double-underscore are reserved.

## `window.ACI` (Side A)

| member | what |
|---|---|
| `on(ev, fn)` | `fx` (motion toggled), `radio` (on/off), `track` (record changed), `log` (fleet log line), `boot` (curtain gone), `stage` (the cold open has let go of the machine), `show` (Showtime on/off) |
| `onStage(fn)` / `stage()` | heavy start-up work for screens nobody can see yet queues behind the cold open: `fn` runs when the film is standing or over, when the curtain goes, or at once when there is no curtain. `stage()` is the show saying so |
| `holdBoot(ms)` / `endBoot()` | move the curtain's deadline / lift it now. Only there while the curtain is up; `bootShow` is true once `src/fx/boot.js` runs it |
| `score` | the cold open's cue sheet and its offline renderer; the picture reads its times from here |
| `emit(ev, data)` | same bus |
| `rm()` | motion currently reduced? |
| `addTask(fn)` | shared rAF loop |
| `audio()` | `{on, level, bass, mid, high, beat, spectrum[512], wave[1024]}`, 0..1 smoothed; idles gently with the radio off |
| `radio` | `on() set(bool) cue(when) tracks[{title,bpm}] index() tune(i) progress() vol(v) tone(bass, treble) bounce(i, cb, o) beatIn(ms, sixteenths) intercept()`; `cue` starts the record with its first beat at `when` on the shared audio clock; `set(true)` must run inside a real gesture; `vol` and `tone` are the listener's knobs, kept by the desk for both sides |
| `desk` | `src/shared/desk.js`, on both sides: the chain every sound leaves through, so the radio, the cold open's score and Side B's record come out at one loudness. Makes no context and plays nothing until a page calls it from inside a real press |
| `kit` | `src/fx/01-kit.js`: the geometry builder and lighting rig shared by the cold open and the deck |
| `wake()` | inside a gesture: `{ctx, bus, noise}` for a module's own sounds, independent of the radio; the context may suspend when the radio is turned off or the tab hides, so call it again on each start |
| `claim(who, held)` / `claimed` | GPU arbitration |
| `burst(ch, name, done, rideMs)` | channel-change static, one swell; `rideMs` keeps the channel label up for a trip |
| `gliding` | true while a nav scroll is in flight |
| `log(msg)` | write to the fleet log (`'VERB, PLACE'`) |
| `picked(where)` | a place was picked on the map (globe or flat): the key under it names the place and carries it to the desk |
| `travel(el)` / `halt()` | the house glide to an element (returns ms) / stop it where it is |
| `hubs` | the seven hubs `{key,title,status,lat,lon}` once the map has built |
| `store` | sessionStorage facade (`get`, `set`; never throws); `daySeed()` UTC day int |
| `dbg` | rig only: see Debug switches |
| `GL` | the engine, see `src/fx/00-gl.js` |

## `ACI.GL`

`supported() create(canvas,{name,alpha,antialias,power,onLost,onRestored})
prog(gl,vs,fs) quad(gl) QUAD_VS mesh(gl,prog,attrs,idx) box() post(gl,opts)
governor(opts) warm(gl,list,done) POST m4 NOISE mulberry`, and what the machine
is: `force coarse mobile tablet low debug`, `TIERS` (pixel budgets per picture
and class of machine). Scenes render through `post` (MSAA, HDR when available,
bloom pyramid, aberration/grain/vignette grade). Build shaders with
`GL.warm(gl, GL.POST.concat([[vs, fs, attribs?], ...]), done)` so the page never
freezes on a compile, and hand back to the fallback when `governor.beaten()`
says the device can't keep up. Canvas sizing always goes through `governor`,
which trades resolution for frame rate and keeps what it learned for the visit.

- `live(fn)`: run now, or when a prerendered page is actually opened. The other
  side is prerendered on hover in the same GPU process; nothing heavy starts
  there until somebody is looking (`warm` holds itself the same way).
- `tooSoon(t, last)`: true on the frames a 120 or 144 Hz display adds; a
  decorative loop skips them.
- `busy(d)` / `strain()`: tell the governors a compile is in flight / ask how
  hard the pictures on screen are being pushed before spending on extras.
- `strike(who)`: a full-screen picture could not hold a watchable pace at its
  smallest size, so 3D is benched (five minutes, then for the visit) and the
  painted site shows on both sides.
- `note(who, what, detail)` / `oops(who, error)` / `log`: the logbook. Tier
  changes, retirements, context events and every swallowed error, the last 80.
  Use `oops` in a `catch` instead of swallowing.
- `hook(name, value, oldGlobal)`: register a debug hook (Debug switches).
- `report(fps)`: the text `?diag=1` shows.

## The cold open (`src/fx/boot.js`)

Standby → the film on the audio clock → the hero, on the radio's first downbeat.
Sound is a choice: the curtain offers two doors, Play with sound (also any press
on the picture, and Enter) and Play silent, and after `WAIT` (3.5 s) the film
rolls silent by itself; a press at any point brings the score in on the next
beat. Skip and Escape leave at once from anywhere, and so does a scroll, a swipe
or a scroll key; the operators' code typed at the curtain opens it. It is a door
for the first visit: seen once, it stays away for the session and for a week on
that device (`aci_boot`), and Replay Intro in the footer brings it back. While it is up the curtain owns
pointers, Tab and the radio primer. `html.bt-on` holds back hero, nav and HUD,
`html.bt-land` settles them for 2.2 s: run no other hero entrance in that window.
If `world.js` moves the hero's horizon or sun, the matching numbers are `uF` in
`boot.js`. Loudness is `LEVEL` in the same file.

## Showtime (`src/fx/show.js`)

"Play the Whole Tape" (hero, Remote, `P` while the Remote is open): the site
performs Side A in about 100 s, flips the tape, and Side B drives to its end card.

- **One list** of cues, `write()`, and one timer. `d` is the hold in seconds, `when`
  skips a cue whose module is not up, `cap` is the lower third (existing facts only).
  Waits are rounded to half a bar with `ACI.radio.beatIn(ms, sixteenths)`.
- **It performs, it does not reimplement.** Hooks: `ACI.travel(el)` (the house
  glide, returns ms), `ACI.halt()`, `ACI.globe {ready fly hub close}`,
  `ACI.feeds {ready open tune flip shut}`, `ACI.arcade {ready warm demo}`.
- **Hands win.** Any trusted wheel, touch, press or key stops it where it stands,
  closes the feed, ends the demo game and finishes a half-dialled page number. The
  press that stops it opens nothing. The radio stays on. A hidden tab stops it too.
- `ACI.emit('show', bool)` for anyone who wants to put on more of a show;
  `html.sw-on` for the duration, `html.sw-can` when the door is offered.
- **To Side B:** `aci_play` (a timestamp) in sessionStorage; `flip.js` consumes it
  once and presses that page's own Play.
- FX off / reduced motion: not offered; the hero shows Track the Fleet instead.

## The flip (`src/flip/`)

Side A and Side B are two documents and one tape. Any plain click on a link to
the other side pulls the page back into a cassette window, lifts the tape, turns
it over and seats it; the new page swells out of the window. About 2.2 s.

- **One clock.** The leaving page writes `aci_flip` `{to, at, ink, snd}` to
  sessionStorage at 0.66 s (page fully covered) and navigates. The arriving page
  reads it in `<head>`, mounts the same cassette at `now - at` and carries on. A
  slow network just means the old page finishes the turn itself and rests at
  1.52 s, reels running, which is where a late page joins. No View Transition:
  it would freeze mid-turn while the page loads, and Firefox has none.
- **The arriving page opens** once it is parsed and `gl-world` / `gl-drive` (or
  the fallback) is up, 1.5 s after its first script at the latest. A module that
  renames those classes must update `ready()` in `flip.js`.
- **Page layers** (children of `<body>`, and Side B's `.scene`s) are scaled one by
  one with `translate` / `scale`, never by transforming `<body>`, which would
  re-anchor every fixed layer. A new fixed layer nested in a static parent needs
  the same treatment in `layers()`.
- **Labels are outlines**, not fonts: the page faces are not parsed yet.
- **Sound** plays only if the radio was on, from its own small context.
  `aci:flip` fires on `window`, `detail` `{phase, to, snd}`: `'out'` (cancelable:
  both pages call `preventDefault()` and tape-stop their own record with a
  lengthening delay; unhandled, the flip flicks the FM switch off and restores the
  stored choice), `'in'` when the page is open (`snd`: the other side was playing,
  so this one tunes in unless its own dial is off), `'back'` when the page got its
  picture back (Escape, no network, back/forward cache).
- **Back** relies on the page being unshrunk before the document changes: the
  browser files the scroll position by a landmark element (see `letGo()`).
- FX off / reduced motion: a dissolve through ink, 0.2 s each way. Storage
  blocked, no JS, modified clicks, `target`: an ordinary link. Escape while waiting
  on the network, or 12 s, puts the page back. Back/forward cuts, no tape.

## What the tape remembers

Everything goes through a facade that never throws (`ACI.store` on Side A,
`store` on Side B, `ss` in the flip): storage can be blocked, and the site has
to behave as a first visit then. New keys start with `aci_`.

**sessionStorage** (this tab, this visit; one origin, so both sides read it):

| key | written by | holds |
|---|---|---|
| `aci_fx` | both house scripts | `'0'` FX off, `'1'` on. Unset: follow the OS reduced-motion setting. One law for both sides |
| `aci_audio` | Side A's radio | `'0'` the listener switched it off, `'1'` on. Only `'0'` is ever tested |
| `acib_audio` | Side B's radio | the same for Side B's own dial: off on one side does not silence the other |
| `aci_boot` | the cold open | seen in this tab (see localStorage for the week) |
| `aci_gl` | `GL.strike` | `'0@<ms>'`: 3D benched until that time (five minutes); `'0'`: for the rest of the visit |
| `aci_q` | the governors | JSON, the render scale each picture settled on, so the next page and the flip start there |
| `aci_globe` | `globe.js` | `'0'` flat map chosen, `'1'` globe |
| `aci_desk` | the CH 06 desk | JSON `{m, f}`: the message draft, so a reload does not eat it |
| `aci_fmhint` | the house script | the one-time FM hint has been shown |
| `aci_flip` | `flip.js` | `{to, at, ink, snd}`: a flip in flight, good for 15 s |
| `aci_flips` | `flip.js` | flips so far this visit (the first plays in full, later ones faster) |
| `aci_play` | `show.js` | a timestamp: Showtime is crossing to Side B. `flip.js` consumes it once |

**localStorage** (this device, kept between visits; nothing personal, nothing sent anywhere):

| key | written by | holds |
|---|---|---|
| `aci_boot` | the cold open | when it was last seen; it stays away for a week. Replay Intro clears both |
| `aci_vol` `aci_bass` `aci_treble` | `src/shared/desk.js` | the listener's knobs, for both sides |
| `aci_arcade_log` | `arcade.js` | Night Courier's logbook, top eight |
| `aci_arcade_me` | `arcade.js` | the last initials entered |
| `aci_arcade_mute` | `arcade.js` | `'1'` cabinet muted |

## Debug switches

A visitor never gets a debug hook. They exist only for a rig: a switch in the
address (`?gl=1`, `?gl=0`, `?diag=1`, `?debug=1`) or a driven browser
(`navigator.webdriver`). Modules register them with
`ACI.GL.hook(name, value, oldGlobal)`; they land in one drawer, `ACI.dbg`, and
under the old global name where a capture script still calls one.

In the address:

- `?gl=1` force 3D on (software renderers, screenshots). It switches the real
  gates off, so it says nothing about a real device · `?gl=0` force the fallback
- `?glq=0.5` pin the render scale
- `?diag=1` an on-screen readout of the gates as they fell on this machine
  (tiers, scales, retirements, errors), made to be screenshotted on a phone
- `?debug=1` the hooks and the logbook in the console, nothing else changed
- `?gl=1&bt=2.1` freeze the cold open at that second, `bt=-3` standby; `__bt = 5`
  moves it. `?gl=1&gates=1` forces the context but keeps every gate real
- `?fl=1.2` freeze the flip at that second (0 to 1.52 leaving this side, up to
  2.2 arriving on it), then `ACI_FLIP(t)` in the console moves it
- Side B: `?vt=`, `?t=`, `?trk=`, `&audio=1` (`docs/night-drive.md`)

In `ACI.dbg` (old global in brackets):

- `gl` `{report(), govs(), ctx(), learned(), busy()}`: the engine's state
- `world`, `title`: `ACI.world.pin(t, sc, lean)`, `ACI.title.at(t)`,
  `ACI.title.look(x, y)` for stills (these two objects exist under `?gl=1` only)
- `arcade` `{state(), start(seed), step(s), god(b), auto(b)}` (`__acArcade`)
- `skipTrack()` (`__aciSkipTrack`), `log(msg)` (`__aciLog`), `intercept()`
  (`__aciIntercept`): next record, a fleet log line, the numbers station now
- Side B: `ndSeek(T, metres)` (`__ndSeek`), `ndState()` (`__ndState`);
  `ACI.B3D.pose = {sx, sy, az, el, dist, fov, ty, tz}` overrides the camera

`__aciShow(9)` starts Showtime at that cue (always there: it only does what the
button does).

Stills for the share cards and icons: `node tools/og.js`.

## Title and finale notes

- `html.gl-title` is on while the chrome hero name (`src/fx/title.js`) is drawing. The h1's first child must stay a `<span>` reading ANDREW CALEB: the letters are measured from it, and only A N D R E W C L B have outlines.
- `world.js` listens for `ACI.on('show', fn)` and brings each place's set piece forward. Stills: see Debug switches.
- `html.gl-world` adds 46vh of open sky above the footer; the ACI fireworks size themselves to the gap between `#arcade .ar-cab` and `footer.footer`.
- Desktop drops the extras tier at two GPU claims, not one.
