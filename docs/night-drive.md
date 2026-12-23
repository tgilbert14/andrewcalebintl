# Night Drive — Side B (`/drive/`)

Side B of the master tape: one continuous scroll-driven mission called **The
Long Way West**. A late-night call becomes a deadline, a signal on the coast,
an off-map turn, and the ACI promise at first light: **Go Anywhere. Meet
Anyone.** Everything is procedural — no video, no images, no external
requests. Sources live in `src/drive/`, and `node build.js` emits
`drive/index.html` alongside the main page.

## Two renderers

`src/drive/fx/world3d.js` (`ACI.B3D`) is the primary world: real-time WebGL2,
every prop hashed from its distance slot so the same `T` always draws the same
place. `03-app.html` picks it at ignition; `html.gl-pending` covers the compile
and `html.gl-drive` hides the 2D canvas and DOM car once it is live. The 2D
drive described below is the full fallback. On a rig, `ACI.dbg.ndState()`
reports `gl`, `v`, `bass`, and `ACI.B3D.pose = {sx, sy, az, el, dist, fov, ty,
tz}` overrides any field of the camera for stills (`sx`, `sy`: where the car
sits in the frame, in NDC). Headless captures of the 3D world need `&gl=1`.
The share card (`drive/og.jpg`) is cut this way by `node tools/og.js`.

## How it works

- **Scroll is the accelerator.** An empty spacer `#track` provides the scroll
  length. One continuous pace table (`paceY`, `tOf()` / `yOf()`) maps it to a
  journey time `T ∈ [0,6]`: slower where there is something to read, never a
  step at a border. A critically damped spring (`follow()`) carries `T`, so
  flicks have weight and nothing bounces. Scroll is never
  hijacked — native scrollbar, keyboard, and anchors all work.
- **The six tracks form one story.** The Call → The City → The Deadline → The
  Signal → Off-Map → First Light. Time, distance, route status, and the tape
  counter advance together in the HUD; the final whiteout clears the chrome so
  the contact card becomes the last frame.
- **The world is one fixed canvas** rendered from `T` + wall-clock: sky ramps
  interpolate between per-scene keyframes; buildings/palms are pre-rendered
  offscreen sprites (shadowBlur only at build time, never in the frame loop);
  the grid floor and road are canvas perspective-divide math — deliberately NOT
  the CSS `rotateX` + background-position approach (see the hero-grid GPU
  landmine note in `src/01-style-a.html`).
- **The camera** in the 3D world is one smoothed path (a desktop and a phone
  one) arcing round the car; sky, fog and mood ride the same smoothing. Places
  hand over through haze and the tunnel, never by a cut.
- **The camera swap** in the 2D fallback (side view → rear view) happens under a scroll-driven
  static-drift tent centered at `T≈4.8` — the same slow analog handoff grammar
  as the Operator's feed on Side A. The rear car is the same wedge from behind:
  stacked bands, louvred red tail bar, one high mirror, `ACI-86` plate. It
  pulls away by `scale = 1/z` toward a vanishing point inside the sun, then the
  whiteout takes the frame and the end card scrolls up in normal flow.
- **Scene copy** is fixed DOM choreographed on the scrub-engine constants:
  first scene greets at load and fades by 62% of its band, middles tent at 50%,
  the finale holds then yields to the whiteout. With JS off the scenes read as
  a normal page over a static sunset (`html:not(.js)` hides the machinery).
- **The score builds with the drive.** One data-driven record (`DRIVE`, same
  format as Side A's `TRACK_DEFS`, same look-ahead scheduler) whose layers are
  walked in and out over a bar as the road asks for them, phrases on bar lines: pad+arp at ignition → drums/bass in the city → gated-reverb
  snare on the expressway → melody on the coast → full lead on the grid → a
  +2-semitone lift for TRK 06 (applied at loop boundaries). Past `T≈5.82` the
  tape runs out: a final major chord falls off pitch, hiss swells, and a
  procedural ocean (LFO-swept noise) carries the end card. Sidechain pump is a
  scheduled duck on a `pumpBus` (WebAudio has no sidechain input); the gated
  snare is a shared convolver with a generated decaying-noise IR and a hard
  130 ms gate.
- **The music starts on scroll** — as close to it as browsers allow. Touch
  scrolling starts it on the swipe itself (touchend carries activation). For
  wheel scrolling (which carries none), any earlier tap or keypress silently
  pre-unlocks the context so the scroll alone starts the record; a wheel-only
  visitor who has never touched the page gets a blinking FM chip until their
  first tap anywhere. Side B keeps its own dial (`acib_audio`): turning the
  radio off on Side A doesn't silence the drive.
- **Reduced motion** is dual-path, per house law: the `@media` block and
  `html.rm` both kill every animation, and the canvas renders one static
  postcard per scene (repainting whenever the canvas was cleared —
  `lastDrawnT === -9` — not just on scene change). The FX chip shares `aci_fx`
  with Side A: one tape, one FX law. The radio chip does not share a key: it
  keeps `acib_audio`, as above. Every key is listed in `docs/immersion.md`,
  What the tape remembers.

## Deep links + capture rig

- `#trk04` or `?trk=4` — land mid-track N. `?t=5.9` — land at a journey time.
- `?vt=5.9` — PIN the journey time without scrolling. This exists because
  headless `--virtual-time-budget` screenshots break on any load that scrolls
  (hash and `?t=` captures come out as identical blank frames). Capture with:
  `chrome --headless=new --screenshot=<ABSOLUTE path> --window-size=1600,1000
  --virtual-time-budget=5000 "http://localhost:8137/drive/?vt=5.5"`.
- `&audio=1` — tune in without a gesture; only obeys where autoplay policy
  allows (add `--autoplay-policy=no-user-gesture-required` in headless). Pair
  with `--enable-logging=stderr` to smoke-test the scheduler for exceptions.
- `ACI.dbg.ndSeek(T, metres)` (also `window.__ndSeek`) — pin the tape and roll
  the car, for filmstrips.
- `ACI.dbg.ndState()` (also `window.__ndState`) — engine state dump (ctx state,
  T, scene, lift, runout).
- Both are rig hooks: they exist only under a debug switch in the address
  (`?gl=1`, `?gl=0`, `?diag=1`, `?debug=1`) or in a driven browser, never for
  a visitor. See Debug switches in `docs/immersion.md`.
- Konami code (or triple-tap the speedo) — TURBO.


## Cruise (Press Play)

The deck can run the tape itself: `#playCue` on the title card and the
`#cruiseBtn` dash chip (Auto Drive) toggle a rAF loop that only ever writes
`scrollTo()` — scroll stays the single source of truth, so bands,
linger, music arming, and the capture rig are untouched. Pace: the full
journey in ~85s of track (measured ~94s wall including the tail), which
is ~12–14s of reading per band and ~25s across the finale linger.
Engaging forces `scroll-behavior: auto` for the duration (per-frame
scrollTo under CSS smooth scrolling self-cancels to zero movement — the
trap), and pressing Play also starts the radio (real activation; a
prior explicit FM-off wins). Any real input — wheel, touch, scroll
keys, Escape, grabbing the scrollbar — disengages instantly; dash
chips and the Play keys themselves don't count. Tab-hide disengages.

## Set pieces

`src/drive/fx/acts.js` holds the cast (jet, The Caller, rival, helicopter, whale, folding valley, constellation) and registers with `world3d.js`; the road is written to run without it. Everything is a function of T, distance and time. `ACI.B3D.cue`, `.clock` and `.nitro` are its inputs. The low quality tier drops set-piece reflections, sun rays, petals, flare and spray first. The top readouts clear at T 5.7 so the whiteout stays clean.
