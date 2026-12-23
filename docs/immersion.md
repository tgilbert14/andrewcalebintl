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
   *why*, names prefixed per module (`.dk-`, `.ar-`, `.gb-`, `.fd-`, `.bt-`).
   Palette and fonts from the CSS variables in `src/01-style-a.html`. Copy voice:
   dry, confident, 1986 operator. Fictional track/artist names only; no invented
   facts, clients, numbers or testimonials about the real company.

## Files and build

`node build.js`: `src/fx/NAME.css` joins the page stylesheet, `src/fx/NAME.html`
replaces `<!--FX:NAME-->` in `src/03-body.html`, `src/fx/NAME.js` is emitted in its
own `<script>` after the house script. `src/drive/fx/*` does the same for Side B
(loaded with `00-gl.js` *before* `03-app.html`). `{{SITE}}` expands to the served
URL. `src/flip/flip.css` + `flip.js` are the exception: they go into the `<head>`
of both pages whole (see The flip). Placeholders of the form double-underscore CAPS double-underscore are reserved.

## `window.ACI` (Side A)

| member | what |
|---|---|
| `on(ev, fn)` | `fx` (motion toggled), `radio` (on/off), `track` (record changed), `log` (fleet log line), `boot` (curtain gone) |
| `holdBoot(ms)` / `endBoot()` | move the curtain's deadline / lift it now. Only there while the curtain is up; `bootShow` is true once `src/fx/boot.js` runs it |
| `score` | the cold open's cue sheet and its offline renderer; the picture reads its times from here |
| `emit(ev, data)` | same bus |
| `rm()` | motion currently reduced? |
| `addTask(fn)` | shared rAF loop |
| `audio()` | `{on, level, bass, mid, high, beat, spectrum[512], wave[1024]}`, 0..1 smoothed; idles gently with the radio off |
| `radio` | `on() set(bool) cue(when) tracks[{title,bpm}] index() tune(i) intercept()`; `cue` starts the record with its first beat at `when` on the shared audio clock; `set(true)` must run inside a real gesture |
| `wake()` | inside a gesture: `{ctx, bus, noise}` for a module's own sounds, independent of the radio; the context may suspend when the radio is turned off or the tab hides, so call it again on each start |
| `claim(who, held)` / `claimed` | GPU arbitration |
| `burst(ch, name, done, rideMs)` | channel-change static, one swell; `rideMs` keeps the channel label up for a trip |
| `gliding` | true while a nav scroll is in flight |
| `log(msg)` | write to the fleet log (`'VERB, PLACE'`) |
| `hubs` | the seven hubs `{key,title,status,lat,lon}` once the map has built |
| `store` | sessionStorage facade; `daySeed()` UTC day int |
| `GL` | the engine, see `src/fx/00-gl.js` |

## `ACI.GL`

`supported() create(canvas,{alpha,antialias,onLost,onRestored}) prog(gl,vs,fs)
quad(gl) QUAD_VS mesh(gl,prog,attrs,idx) box() post(gl,opts) governor(opts) m4 NOISE
mulberry coarse force`. Scenes render through `post` (MSAA, HDR when available,
bloom pyramid, aberration/grain/vignette grade). Build shaders with `GL.warm(gl, GL.POST.concat([[vs, fs, attribs?], ...]), done)`
so the page never freezes on a compile, and hand back to the fallback when
`governor.beaten()` says the device can't keep up. Canvas sizing always goes through
`governor`, which trades resolution for frame rate.

## The cold open (`src/fx/boot.js`)

Standby (press Play; rolls silent by itself after 7 s) → 7.4 s film on the audio
clock → the hero, on the radio's first downbeat. Any press is the gesture that
unlocks sound; Skip, Escape, or any key once it is rolling leaves at once, and the
operators' code typed at the curtain opens it. While it is up the curtain owns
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

## Debug switches

`?fl=1.2` freeze the flip at that second (0 to 1.52 leaving this side, up to 2.2
arriving on it), then `ACI_FLIP(t)` in the console moves it ·

`__aciShow(9)` start Showtime at that cue ·

`?gl=1` force 3D on (software renderers, screenshots) · `?gl=0` force the fallback ·
`?glq=0.5` pin render scale ·
`?gl=1&bt=2.1` freeze the cold open at that second, `bt=-3` standby; `__bt = 5` moves it.

## Title and finale notes

- `html.gl-title` is on while the chrome hero name (`src/fx/title.js`) is drawing. The h1's first child must stay a `<span>` reading ANDREW CALEB: the letters are measured from it, and only A N D R E W C L B have outlines.
- `world.js` listens for `ACI.on('show', fn)` and brings each place's set piece forward. Stills: `ACI.world.pin(t, sc, lean)`, `ACI.title.at(t)`, `ACI.title.look(x, y)` under `?gl=1`.
- `html.gl-world` adds 46vh of open sky above the footer; the ACI fireworks size themselves to the gap between `#arcade .ar-cab` and `footer.footer`.
- Desktop drops the extras tier at two GPU claims, not one.
