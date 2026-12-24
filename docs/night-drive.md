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
drive described below is the full fallback. A machine is on it when
`ACI.GL.supported()` says no (no WebGL2, `?gl=0`, 3D benched before it got
here), when the set will not build or a frame fails, while a lost context is
away, and when the film could not keep a watchable pace at its smallest
size: then the app strikes (`ACI.GL.strike('b3d')`, so Side A does not find
that out again), gives the context back and goes flat where it stands. A page
that is only being prerendered paints the flat drive and starts the 3D set
when it is opened. On a rig, `ACI.dbg.ndState()`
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
- **The track keeps its place.** A rotation or a change of window height lays
  the track out again and puts the page back at the same journey time; on the
  end card it keeps the distance past the track instead. On touch, a
  height-only resize (the URL bar sliding away) does not re-lay the track.
  `tapeEnd` is the page's true end (`scrollHeight - innerHeight`), measured at
  ignition, on every resize and rotation, when the fonts arrive, on reaching
  the end and at each press that starts the cruise.
- **The six tracks form one story.** The Call → The City → The Deadline → The
  Signal → Off-Map → First Light. The HUD names the track (`TRK 01 · THE
  CALL`), the tracklist is the progress bar (each segment fills with its own
  track), the dash carries the speedo and the keys, and each card carries its
  own time and place. From `T` 5.7 the final whiteout clears the chrome
  (`html.at-end`) so the contact card becomes the last frame; the dash comes
  back once the page has run out (`html.end-in`, within 16 px of `tapeEnd`).
- **The world is one fixed canvas** rendered from `T` + wall-clock: sky ramps
  interpolate between per-scene keyframes; buildings/palms are pre-rendered
  offscreen sprites (shadowBlur only at build time, never in the frame loop);
  the grid floor and road are canvas perspective-divide math — deliberately NOT
  the CSS `rotateX` + background-position approach (see the hero-grid GPU
  landmine note in `src/01-style-a.html`).
- **The camera** in the 3D world is one smoothed path (a desktop and a phone
  one, `CAM` and `CAMP` in `world3d.js`) arcing round the car; sky, fog and
  mood ride the same smoothing. Places hand over through haze and the tunnel,
  never by a cut. Where the car sits in the frame is the layout contract,
  below.
- **The camera swap** in the 2D fallback (side view → rear view) happens under a scroll-driven
  static-drift tent centered at `T≈4.8` — the same slow analog handoff grammar
  as the Operator's feed on Side A. The rear car is the same wedge from behind:
  stacked bands, louvred red tail bar, one high mirror, `ACI-86` plate. It
  pulls away by `scale = 1/z` toward a vanishing point inside the sun, then the
  whiteout takes the frame and the end card scrolls up in normal flow. The 3D
  film has no swap and no static: its camera is already behind the car.
- **Each track is read, then watched.** Scene copy is fixed DOM, shown by
  journey time (`SHOW` in `03-app.html`). In the 3D film a card comes up as
  its track begins (n+.03 to n+.15) and is gone by n+.59, and the track's set
  piece lands in the second half, between n+.58 and n+.94, at any scroll
  speed, in Cruise and on a deep link. The title card stands from load and
  leaves by `T` 0.58; the finale's headline is up from 5.16 to 5.55 and its
  last line comes in over 5.27 to 5.38, once the car has pulled out of that
  band toward the sun. The flat film has no set pieces, so there the words
  keep the frame for most of the track (`SHOW_FLAT`: out over n+.80 to n+.93,
  and track 05 by 4.62, ahead of the static that crosses into the finale).
  With motion off a card is the caption for its whole track (`SHOW_RM`). A
  hidden card loses its opacity and nothing else, so all six stay in the
  accessibility tree; the title card's Play key leaves the tab order with its
  card. With JS off the scenes read as a normal page over a static sunset
  (`html:not(.js)` hides the machinery).
- **The score follows the road.** One record, `DRIVE`, in the format of Side
  A's records and played through the same desk (`src/shared/desk.js`): 146
  BPM, six eight-bar sections, one to a track. The road decides where the song
  is and the bar line decides when the band hears about it. A border driven
  across gets a fill, a rise and a cymbal; a jump along the tracklist brings
  the band in on the half bar; and while the deck drives, the bars left in a
  place are stretched or squeezed a little (a sixteenth of 0.94 to 1.07 times
  its length) so the last one ends on the border. First Light is a whole tone
  up and plays the cold open's tune through. Past `T` 5.82 (`RUNOUT`) the tape
  runs out: one B major chord, the whoosh of the leader tape, and the sea
  carries the end card. The car is in the mix too (engine, road, wind, the
  tunnel's room, the set pieces' foley). Sections, levels and measurements:
  `docs/sound.md`, Side B.
- **Sound is opt-in**, and it is the same radio as Side A's, with the same
  stored choice (`aci_audio`: `'1'` on, `'0'` off). It starts from the radio
  key on the dash (`FM 99.9 [Tune]`), from Press Play, or from a tape that was
  already playing when it was turned over, and from nothing else. Scrolling
  never starts it. For a visitor who chose sound earlier in the visit (a
  reload, a flip, a phone call) scrolling arms the intent and the first press
  after it brings the record back; where the browser still wants a press, the
  radio key says `Tap for sound`. Somebody who has not chosen gets one blink
  of the radio key on their first scroll (`acib_fmhint`). Turning the radio
  off here turns it off on Side A too, until a sound door is pressed again.
  The rule for both sides: `docs/immersion.md`, The sound rule.
- **Reduced motion** is dual-path, per house law: the `@media` block and
  `html.rm` both kill every animation, and the canvas renders one static
  postcard per scene (repainting whenever the canvas was cleared,
  `lastDrawnT === -9`, not just on scene change). The FX key shares `aci_fx`
  with Side A: one tape, one FX law. Every key is listed in
  `docs/immersion.md`, What the tape remembers.

## Deep links + capture rig

- `#trk04` or `?trk=4`: land mid-track N. `#t=5.9` or `?t=5.9`: land at a
  journey time. These work for everybody.
- The rest of this list is for a rig: a debug switch in the address (`?gl=1`,
  `?gl=0`, `?diag=1`, `?debug=1`) or a driven browser, never a visitor (Debug
  switches in `docs/immersion.md`). Plain headless Chrome is a visitor, so a
  capture command carries one of the switches; `&debug=1` changes nothing
  else.
- `?vt=5.9`: PIN the journey time without scrolling. This exists because
  headless `--virtual-time-budget` screenshots break on any load that scrolls
  (hash and `?t=` captures come out as identical blank frames). Capture with:
  `chrome --headless=new --screenshot=<ABSOLUTE path> --window-size=1600,1000
  --virtual-time-budget=5000 "http://localhost:8137/drive/?vt=5.5&debug=1"`.
- `&audio=1`: tune in without a gesture; only obeys where autoplay policy
  allows (add `--autoplay-policy=no-user-gesture-required` in headless). Pair
  with `--enable-logging=stderr` to smoke-test the scheduler for exceptions.
- `ACI.dbg.ndSeek(T, metres)` (also `window.__ndSeek`): pin the tape and roll
  the car, for filmstrips.
- `ACI.dbg.ndState()` (also `window.__ndState`): engine state dump (ctx state,
  whether sound is on, wanted or being asked for, T, scene, lift, runout, the
  renderer, the band's bar and tempo, speed and gear).
- `ACI.dbg.b3d` `{camAt(T, portrait), moodAt(T), count()}`: the shot and the
  light at any journey time, and how full the instance buffers are.
  `ACI.B3D.pose`, `.clock` and `.nitro` pin the camera, the garnish clock and
  the boost for stills.
- Konami code (or triple-tap the speedo): TURBO. This one is for everybody.


## Cruise (Press Play, Auto Drive)

The deck can run the tape itself. Two keys start it, and both toggle a rAF
loop that only ever writes `scrollTo()`: scroll stays the single source of
truth, so bands, linger, the band's place in the song, and the capture rig
are untouched.

- **Press Play** (`#playCue`, on the title card) is the shared Play key
  (`class="pk pk--row"`, `data-pk="floor"`; `src/shared/playkey.js`, and The
  Play key in `docs/immersion.md`): the amber medallion, Press Play beside
  it, and under that `Sound on · hands off`. The quiet line below the key
  reads The tape drives itself · or scroll to steer. While the key is on
  offer (`html.pk-first`: the title card is up and the tape is not running)
  it is the one amber thing on the screen: the dash keys and the two corner
  exits wait in white, and take their amber back when the tape runs or the
  card has been left behind.
- **Auto Drive** (`#cruiseBtn`, on the dash) is the quiet way in: the same
  drive, from anywhere on the tape, and not a sound door.

- **Pace.** Top speed covers the track's scroll length in `CRUISE_SECS`
  (85 s). At that speed a track takes 13 to 15 s and the finale 20, so the
  six tracks take just under a minute and a half, and the end card follows.
  Under the recording it is 97 s, trimmed to the song's phrases
  (`docs/sound.md`, The recording).
  The car pulls away over a second and a bit and brakes for the end of the
  tape. It stops and switches itself off at `tapeEnd`, the page's true end,
  with the end card up, and that holds after a rotation or a resize
  mid-drive. Pressed at the very end, it rewinds first.
- **Sound.** Press Play is a sound door: a real press on it turns the radio
  on, even after an earlier off. Auto Drive is not one: it drives with
  whatever sound there already is, and at most resumes a radio the visitor
  chose earlier. With the radio already playing, a press on the Play key
  starts the drive and nothing else, and the key does not ask twice: its
  line reads `On air · hands off` and its spoken name says the radio is
  on. The words change 400 ms late and never during a drive, so they do not
  move under a finger.
- **The press.** The key answers a press that starts the tape itself: the
  cap goes down, PLAY is printed by the track read-out and the desk plays
  `play`. The key latches down for as long as the deck drives, is seen to go
  down for a third of a second and then leaves the picture with its quiet
  line, while the card stays up a few seconds more. A keyboard still on the
  key keeps it in view, and there a second press stops the tape: that press
  is a key like any other (`key`, no PLAY).
- **Showtime's press.** When Play the Whole Tape turns the tape over,
  `src/flip/flip.js` presses `#playCue` (or `#cruiseBtn` if there is no key)
  1.6 s after the page has opened, unless a hand got there first, the tab is
  hidden or motion is off. That press is not a real one: it starts the
  drive and gets the key's answer, but it is not a sound door, so the radio
  is whatever choice came across with the tape.
- **Hands win.** Any real input (wheel, touch, a press anywhere but the dash
  and the Play key, the scroll keys, Escape, grabbing the scrollbar)
  disengages at once. Hiding the tab disengages. The one press that does
  not take the wheel is the tap the radio key is asking for (`Tap for
  sound`): it is for the radio, and the deck keeps driving.
- **While it drives** `html.cruising` is set and `aria-pressed` is true on
  both keys. The screen is held awake (a wake lock, where the browser grants
  one). After 2.5 s without a hand the chrome steps back (`html.quiet`: HUD,
  exits and dash fade, the tracklist dims): not with FX off, and not while a
  control holds keyboard focus or the radio key is asking for a tap. Any
  pointer movement, key or focus brings it back, and for 450 ms
  (`html.waking`) the touch that woke it presses nothing.
- Engaging forces `scroll-behavior: auto` for the duration (per-frame
  `scrollTo` under CSS smooth scrolling cancels itself to zero movement).

## The end card

`#end` scrolls up in normal flow after the whiteout: The Line Is Open. Its
amber key, Make Contact, is a link to `../#contact`: the flip carries the
hash, so it turns the tape over and lands on Side A's contact desk (CH 06),
which works without a mail app. Replay rewinds to the top and Side A flips
the tape. Under the keys, Or write to, with the address as a `mailto:`.

## The layout contract

The frame is shared between the page and the picture, and `world3d.js` frames
its shots by these rules (`camAt()`, `CAM` for landscape, `CAMP` for
portrait):

- **Landscape.** The copy has the lower-left third. Until the finale the car
  is kept right of centre and the cast is staged in the upper two-thirds, to
  the right. A frame under 480 px tall (a phone on its side) gives its bottom
  quarter to the tracklist and the dash, which is where the finale parks the
  car, so there the car is lifted (`sy` + .10) as the finale comes in, over
  `T` 4.7 to 5.0.
- **Portrait.** The copy is anchored at the bottom and the picture owns the
  top 62%. While a card is up the car's centre rides at 34 to 40% of the
  height. In the watch half of tracks 01 to 04 no card is up, so the car
  eases down to the middle of the frame (down over n+.56 to n+.68, back up
  over n+.92 to n+1) and the sky above it is the cast's. From `T` 4.7 it
  stays low for the constellation and the finale, where the sun needs the
  room.
- **The title card's Play key** stands under the card's own lettering, so
  the amber it throws lands on the road and never on the lines above and
  below it.

## Set pieces

`src/drive/fx/acts.js` holds the cast, one unforgettable thing per track, and
registers with `world3d.js` (`ACI.B3D_ACTS`), which hands it the road's tools
and owns the frame; the road is written to run without it.

| track | the set piece |
|---|---|
| 01 | the lit bridge that lets you into town, and a fighter that comes over your shoulder on it |
| 02 | the Caller, forty metres of hologram, strides down the avenue; a rival to pace you |
| 03 | a helicopter puts its light on you, right up to the tunnel; weather over the town you left |
| 04 | a whale made of plankton leaves the sea; the lighthouse finds you |
| 05 | the valley rolls itself up, the car forgets its paint, and the stars shake hands |
| 06 | birds, rays and petals of light, and the sun takes it from there |

Everything is a function of `T`, distance and time, and nothing is
remembered: each act's big moment is cued to the journey and lands between
n+.58 and n+.94 at any scroll speed. The clock is only garnish (a burner's
flicker, a hologram's scanlines). With motion off every act holds the pose it
would be photographed in. Things with no address on the road (the whale) are
staged in the frame, where the shot has left room for them. `ACI.B3D.cue` is
the cue sheet the acts fill each frame, which the app scores its foley from;
`ACI.B3D.clock` and `.nitro` pin the garnish clock and the boost for stills.

The extras follow measured headroom. When the film's governor holds less than
60% of its budget (`head()`), the set pieces and the rival leave the wet
road's mirror, the spray goes, the particles and the birds thin out and the
finale keeps its rays with thinner petals; they walk back on above 78%, they
do not pop. A phone starts one step down from a desktop. The top read-outs
clear at `T` 5.7 so the whiteout stays clean.
