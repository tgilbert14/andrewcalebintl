# Immersion — the 3D layer (`src/fx/`, `src/drive/fx/`)

The tape is a place. A shared, dependency-free WebGL2 core drives every 3D
surface; the original CSS/SVG/2D site stays underneath as the complete
fallback. This file is the contract modules build against.

## Laws

1. **Zero external requests, zero libraries, zero binary assets.** Everything is
   procedural: shaders, generated geometry, WebAudio.
2. **Fallback is the original site.** `ACI.GL.supported()` false (no WebGL2,
   software renderer, `?gl=0`, or 3D benched on this machine: see `strike`), a
   compile throw, or a lost context means the CSS/SVG version shows, untouched.
   A module only hides what it replaces AFTER its first good frame, via its own
   class on `<html>` (`gl-world`, `gl-globe`…) and removes that class when the
   context is lost. A picture that only starts when somebody presses its key
   (the arcade) asks `supported(true)` and creates with `always: true`: the
   bench does not hold it; a missing WebGL2 and `?gl=0` still do.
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
   Comments cost nothing shipped: the build strips them from the pages
   (README, The strip), and one that has to reach the browser starts with `/*!`.
   Palette and fonts from the CSS variables in `src/01-style-a.html`. Copy voice:
   dry, confident, 1986 operator. Fictional track/artist names only; no invented
   facts, clients, numbers or testimonials about the real company.

## Files and build

`node build.js` joins the parts and strips the comments and the leading
indentation out of the inlined scripts and stylesheets; the sources stay as
written, and `KEEP_COMMENTS=1` ships them as written. `node build.js --check`
writes nothing and holds the result to the laws a machine can test (every
script parses, every stylesheet's braces balance, no placeholder left, nothing
that would make a request, no duplicate id, the strip touched nothing outside
scripts and stylesheets, each page inside its size budget, disk matches the
build); it exits 1 when one is broken. `package.json` names the two as
`npm run build` and `npm run check`, and `npm run prove`
(`tools/strip-proof.js`) proves that stripped and as written are the same
pages. The README lists everything the check looks at, what the strip leaves
alone, and the budgets.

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
  on it; `src/shared/NAME.css` joins both stylesheets. They are `desk.js`
  (`ACI.desk`, the one mixing desk every sound on either side leaves through),
  `playkey.css` and `playkey.js` (`ACI.playKey`: see The Play key) and
  `print.css` (either side on paper). `ONLY=` never filters these.
- `print.css` is written against the structure, not the modules: the copy lives
  in `#page` on Side A and in `<main>` on Side B, decoration is `aria-hidden`,
  a control is a button or a form. A module that keeps to that needs no print
  rule. It drops all generated content on `html`, `body`, `#page`, `main` and
  everything inside them, and every text stroke, so a pseudo-element hung on a
  container needs no rule of its own, and generated content that has to print
  needs an explicit exception there.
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
| `radio` | `on() set(bool) cue(when) tracks[{title,bpm}] index() tune(i) progress() vol(v) tone(bass, treble) bounce(i, cb, o) beatIn(ms, sixteenths) intercept()`; `set` is the radio's own switch, so it stores the listener's choice (`aci_audio`, see The sound rule) and `set(true)` must run inside a real gesture; `cue` starts the record with its first beat at `when` on the shared audio clock; `vol` and `tone` are the listener's knobs, kept by the desk for both sides |
| `desk` | `src/shared/desk.js`, on both sides: the chain every sound leaves through, so the radio, the cold open's score and Side B's record come out at one loudness. Makes no context and plays nothing until a page calls it from inside a real press |
| `kit` | `src/fx/01-kit.js`: the geometry builder and lighting rig shared by the cold open and the deck |
| `playKey` | `src/shared/playkey.js`, on both sides: dresses the page's Play buttons and gives a press its answer. See The Play key |
| `wake()` | inside a gesture: `{ctx, bus, noise, desk}` (or `null`) for a module's own sounds, independent of the radio; the context may suspend when the radio is turned off or the tab hides, so call it again on each start |
| `claim(who, held, cover)` / `claimed` / `cover` | GPU arbitration: the world throttles while `claimed` is above zero. A claim made with `cover` says the claimant is opaque and fills the screen, and the world stops drawing until it lets go (`ACI.cover`) |
| `burst(ch, name, done, rideMs)` | channel-change static, one swell; `rideMs` keeps the channel label up for a trip |
| `gliding` | true while a nav scroll is in flight |
| `log(msg)` | write to the fleet log (`'VERB, PLACE'`) |
| `picked(where)` | a place was picked on the map (globe or flat): the key under it names the place and carries it to the desk |
| `ask({cls, line})` | for a module that ends in a next step (the globe's landing, the feed viewer, Showtime's last card): route the CH 06 desk, start the message with `line` (never over anything the visitor wrote) and fly there the way a Contact key does |
| `travel(el)` / `halt()` | the house glide to an element / stop it where it is. `travel` returns its length in ms, `min(1900, 380 + 470 * sqrt(screens travelled))`, or 0 for the plain cut that FX off gets |
| `hubs` | the seven hubs `{key,title,status,lat,lon}` once the map has built |
| `store` | sessionStorage facade (`get`, `set`; never throws); `daySeed()` UTC day int |
| `dbg` | rig only: see Debug switches |
| `GL` | the engine, see `src/fx/00-gl.js` |

## `ACI.GL`

`supported(always) why() create(canvas,{name,alpha,antialias,power,always,onLost,onRestored})
prog(gl,vs,fs) quad(gl) QUAD_VS mesh(gl,prog,attrs,idx) box() post(gl,opts)
governor(opts) warm(gl,list,done) POST m4 NOISE mulberry NEAR`, and what the
machine is: `force coarse mobile tablet low debug`, `TIERS` (pixel budgets per
picture and class of machine). `mobile`, `tablet` and `low` are the class the
budgets start from; nothing on the page reads them, they are exported so a rig
can check the classing. Scenes render through `post` (MSAA, HDR when available,
bloom pyramid, aberration/grain/vignette grade). Build shaders with
`GL.warm(gl, GL.POST.concat([[vs, fs, attribs?], ...]), done)` so the page never
freezes on a compile, and hand back to the fallback when `governor.beaten()`
says the device can't keep up. Canvas sizing always goes through `governor`,
which trades resolution for frame rate and keeps what it learned for the visit.

- `supported(always)` / `why()`: may a picture start here. False under `?gl=0`,
  without WebGL2 or on a software renderer, and while 3D is benched (`strike`).
  `always` is for a picture that only starts on a press: the bench does not
  hold it, the other two still do. `create` takes the same `always` and returns
  `null` where `supported` says no; `power` is the GPU it asks for,
  `'high-performance'` unless the caller says otherwise. `why()` is the reason
  as text (`gl=0`, `benched for five minutes`, `benched for this visit`,
  `no WebGL2, or a software renderer`), empty when 3D is on.
- `governor(name)`: a name from `TIERS`, or `{name, max, min, px, pxMax, floor,
  lead}`. `fit(canvas, w, h)` sizes the backing store, `tick(ms)` goes in every
  drawn frame, `scale()` is canvas pixels per CSS pixel, `head()` the share of
  its budget this machine holds, `beaten()` the verdict. It judges a window of
  frames (24, fewer by the clock when they are slow) by the median, so a
  compile, an upload or a collection never reads as a slow GPU; a governor
  that is not one of the two full-screen leads (`world`, `b3d`) reads a window
  that has long frames in it by the mean of all but its longest eighth. Slower
  than 21.5 ms a frame it asks a question instead of trusting the number: a
  quarter of the pixels for about half a second. If that bought nothing, the
  pace is the loop's own and the picture goes back; if it did, the picture
  walks down in 0.8 steps to the first size that keeps pace, and tries a step
  back up now and then. `world`, `b3d` and `deck` have a painted version to
  hand over to, so they stop shrinking at 42% of the budgeted scale (`floor`).
  `beaten()` turns true at three counts, never in a picture's first six
  seconds, and a window that keeps pace clears the count. A picture at its
  floor and still over 36 ms a frame counts 1 a window, 2 over 100 ms. A pace
  that no picture size changes counts 0.25 a window over 45 ms and 1 over
  100 ms: that is as likely the page or the display loop as the GPU, so it
  takes about four times as long to retire a picture. While shaders compile,
  only a slideshow counts (over 100 ms at the floor).
- `m4`: `ident persp mul look trans scale rotX rotY rotZ chain pt cross norm`
  return a new matrix or vector; `perspTo mulTo lookTo` write into one the
  caller already owns, which is what a frame loop uses.
- `live(fn)`: run now, or when a prerendered page is actually opened. The other
  side is prerendered on hover in the same GPU process; nothing heavy starts
  there until somebody is looking (`warm` holds itself the same way).
- `tooSoon(t, last)`: true on the frames a 120 or 144 Hz display adds; a
  decorative loop skips them.
- `busy(d)` / `strain()`: tell the governors a compile is in flight / ask how
  hard the pictures on screen are being pushed before spending on extras.
- `strike(who)`: a full-screen picture could not hold a watchable pace at its
  smallest size, so 3D is benched: `supported()` is false on both sides and the
  painted site shows, for five minutes the first time and for the rest of the
  visit the second (`aci_gl`). The bench stops the pictures that run unasked;
  one that starts on a press (`always`) may still start, and its own governor
  decides. Does nothing under `?gl=1` or a pinned scale (`?glq=`).
- `note(who, what, detail)` / `oops(who, error)` / `log` / `errs`: the logbook.
  Tier changes, retirements, context events and every swallowed error, the last
  80, and a count of the errors. Use `oops` in a `catch` instead of swallowing.
  A retirement or a bench is printed to the console for everybody; the rest
  only for a rig.
- `hook(name, value, oldGlobal)`: register a debug hook (Debug switches).
- `report(fps)`: the text `?diag=1` shows, repainted once a second. In order:
  the header (`ACI DIAG`, frames a second, the viewport and its pixel ratio);
  the device class, memory and cores, with `FX OFF` when motion is off; the
  `gl` line, which reads `gl on`, `gl BENCHED for five minutes (press-to-start
  only)`, `gl BENCHED for this visit (press-to-start only)` or `gl OFF
  (reason)`, plus `FORCED`, a pinned scale and a loop cap where they apply; the
  `html` classes that say which pictures are up; the sound desk, `audio <state>
  <rate>Hz  sound on|off` or `audio not open`, plus `session <type>` where the
  browser has an audio session; the GPU claims; one line per governor (size,
  scale, budget, pace, `BEATEN` or `asking`); one per context; an estimate of
  the render chains' memory; the 2D canvases that are doing the work; the
  logbook's tail, which is the cold open's last 6 lines (context `boot`) and
  the last 7 of everything else, in time order; and the error count.
- Retirement is not a cut. When the world's governor is beaten, `world.js`
  strikes, takes `html.gl-world` off and holds `html.gl-world-was`: the last
  frame flown stays up while the painted set fades back in over it (`wd-back`
  in `world.css`, .7 s), and the class goes and the context is released when
  that fade has run, or after 3 s on a page where it never does. A retirement
  by an error or a lost context does not use it.

## The cold open (`src/fx/boot.js`)

Standby → the film on the audio clock → the hero, on the radio's first downbeat.
Sound is a choice, and the curtain offers it as three keys. Amber is the Play
key and nothing else; the two quiet controls are white, and what the visitor
is told is cyan.

- **Play with sound** (`#bootPlay`, a Play key, stacked bottom centre on the
  television's axis; also any press on the picture, Enter and Space). Stores
  the choice (`aci_audio` `'1'`), wakes the desk inside the press and rolls
  the film with its score. The film is not delayed for the press; it waits
  only for a score that is still developing, up to `HOLD` (2.5 s, 3.5 s on
  touch), and past that it goes and the score joins it on a beat. The film
  hands over to the first record on its downbeat (`ACI.radio.cue`) and the
  radio stays on.
- **Or play silent** (`#bootQuiet`, a white underlined line under the key).
  Rolls the film without the score and tells the house "off"
  (`ACI.radio.set(false)`), so the radio stays off behind it, on both sides,
  whatever it was before.
- **Skip intro** (`#bootSkip`, top right), Escape, a scroll key (Arrow Down,
  Page Down, End), or enough wheel or swipe travel towards the page: leave at
  once, from anywhere, and store no sound choice. The operators' code typed
  at the curtain opens it too.

**What the key says.** Play with sound, and under it `N second intro · radio
stays on`. `bill()` reads N off the score that will play, to the nearest
second: 7 for the room's film (the FULL cut, 7.36 s), 4 for the blue screen's
cut (3.63 s), 1 with motion off (the one bar that goes under the still card).
The markup carries the 7 for the moment before the script runs, and the same
number is in the key's spoken name.

**The press.** Whichever way the sound door was chosen, the key itself
answers. The gate lets no click through to the page, so it sends the key one
of its own (`answer()`): the cap goes down, the phone buzzes and the desk
plays `play`. Nothing is printed on the picture (`nostamp`). The curtain then
keeps the pressed key up for `SEEN` (800 ms: down for a third of a second,
then its fade) as `bt-seen`, with the silent door hidden in its place so the
key does not drop under the finger. The status line (Cueing tape, then Tap
to skip, or Any key to skip where there is a mouse) is written and read out
at once and shown when the key has gone. During a film somebody chose to
hear, a second press after a moment's grace leaves, and leaving early after
the sound door starts the record from its top.

**The silent film.** For as long as a silent film runs the Play key stays,
small and bottom centre (the compact form), as Turn sound on (`bt-mute`). A
press brings the score in on the next beat, or the record if the film is too
far gone for the score.

**The wait.** Left alone, the film rolls silent by itself after `WAIT` (8 s
of standby) and stores nothing. The last `COUNT` (5) of those seconds are
counted: a lamp walks once round the key's ring (`ACI.playKey.count`) and a
line under the silent door (`#bootCount`) reads Starts silent in 0:05, down
to 0:01. That line is for the eye only (`aria-hidden`): read out, five
numbers would be all anybody heard. `reaching()` stops the clock for anybody
plainly on the way to a door: a mouse within the key's reach, a finger or a
button held down (for ten seconds at most, in case the release is never
heard), the keyboard's focus on one of the keys, a tab that is not showing.
It runs again `AFTER` (1.5 s) after the last of them lets go. Focus may hold
it for as long as it likes; a mouse parked by the key may not, and the film
has it by `CAP` (20 s of standby) at the latest.

**Small screens and motion off.** In a window under 520 px tall the key lies
down and the two doors share one line; the count stays under the silent door.
With motion off there is no film to roll: the still card leaves after 3.5 s,
nothing is counted and a mouse nearby holds nothing, but focus on a gate key,
a press and a hidden tab still hold the clock, and Play with sound plays the
last bar of the score under the card.

**The room.** The standby shot is framed from the key, not the other way
round: `lay()` measures the top of the key's disc and whether it stands on
the picture's axis, and `shot()` stands the set above it. Resize or move the
key in `boot.css` and the camera follows; the canvas is never moved by CSS.

It is a door for the first visit: seen once, it stays away for the session and
for a week on that device (`aci_boot`), and Replay Intro in the footer brings
it back. While it is up the page behind is `inert` and the curtain owns
pointers, Tab and the radio primer. `html.bt-on` holds back hero, nav and HUD,
`html.bt-land` settles them for 2.2 s (0.9 s after a skip, `html.bt-fast`): run
no other hero entrance in that window. If `world.js` moves the hero's horizon
or sun, the matching numbers are `uF` in `boot.js`. Loudness is the score's own
mix (`mix.gain`) and `LEVEL`, the gain it is played back at, in the same file;
the figures are in `docs/sound.md`.

## Showtime (`src/fx/show.js`)

"Play the Whole Tape": the site performs Side A, flips the tape, and Side B
drives to its end card.

**The doors.**

- `#heroPlay`, the Play key at the hero's vanishing point, first thing after
  the name: Play the whole tape, and under it `80 seconds · sound on ·
  hands free`. Everything under it is quiet: while the key has its offer to
  make, Make Contact is the same key in white outline.
- `#playMini`, the small key that follows the visitor down the page. It
  lives in the HUD's bottom row and is on show only as `html.sw-dock`: the
  hero's key is off screen, the tape is unplayed, nothing is rolling and
  motion is on. From 1280 px wide it stands top left, where a deck prints
  PLAY, and the CH readout steps aside for it; below that it is a round key,
  in the same corner down to 880 px and at the head of the bottom row on
  anything narrower, without a tag, which would lie across the copy. A
  press on it presses the hero's key (`data-pk-for`).
- The Remote's key (`.rc-show.sw-go`), with the same amber dome at its head
  and the same answer on the picture (`data-pk-echo`), and `P` while the
  Remote is open, which presses that key. Its small print is cut to the
  hand: a keyboard is told about P, a touch screen that it is hands free.

**The seconds on the keys** are never typed in. `runtime()` adds up the cue
sheet the way the Stop clock does, leaves out the cues whose pictures cannot
light on this machine (`gl: 1` needs a 3D picture that runs behind the page,
`gl: 2` the cabinet's, which starts on a press) and rounds to ten. The sheet
is 83.7 s with every picture, 77.9 s with 3D benched and 68.5 s without
WebGL, so the keys read 80, 80 and 70 (`80 sec · sound on` on the small
one). The markup carries 80 for the moment before the script runs. The
trips between channels are estimated, so a run takes a little more or less.

**Played.** A tour that has stopped, by any route, has been played
(`aci_toured`, `html.sw-played`). The hero's key comes back up quiet as Play
it again (`ACI.playKey.spent`), the amber goes back to Make Contact, and the
small key has done its job for the visit.

**Continue.** A hand on the wheel stops the tour; it does not end it.
`#goOn` stands bottom right in the HUD's row (`html.sw-held`) and picks up at
the first stop the visitor has not had: past the one the tour was stopped at,
and past anything they have scrolled down to since. It names that stop, and
after the last one it is Side B. A keyboard that was on Stop is handed to it.
It is not a sound door: a record that is on plays straight through, a radio
that was turned off stays off (Side B then rolls by Auto Drive, not Play), and it
never changes the record. The tour's own music is the station's recording
(`ACI.radio.feature()`, `docs/sound.md`); only without it does the deck stop
put on the next record. Cues that open a stop
carry `to` (where it lands) and `as` (its name on the key).

**Motion off.** With FX off or reduced motion there is no tour. The hero's
key stays, still, as Play the radio (`Sound on · Skywave 99.9 FM`): a press
goes through the radio's own switch, and the key is spent while the radio
is on. The Remote's copy and the small key are not shown, and Pick a Place
(`.sw-else`) stands beside Make Contact, as it does without script.

- **One list** of cues, `write()`, and one timer. `d` is the hold in seconds, `when`
  skips a cue whose module is not up, `gl` marks a cue that needs a 3D picture,
  `k` and `cap` name the stop for a screen reader (existing facts only) and are
  not drawn: the page says it already, and a card on the picture stands on the
  thing it describes. `ask` marks the last stop, where the footer's own Make
  Contact is the answer. Waits are rounded to half a bar with
  `ACI.radio.beatIn(ms, sixteenths)`. The last stop is the ask and holds 10 s.
  Stop carries the time left on this side.
- **It performs, it does not reimplement.** Hooks: `ACI.travel(el)` (the house
  glide, returns ms; it brings the channel's title into frame whenever most of
  `el` still fits under it), `ACI.halt()`, `ACI.burst`, `ACI.ask()`,
  `ACI.globe {ready fly close}`, `ACI.feeds {ready open tune shut}`,
  `ACI.arcade {ready warm demo}`. (`ACI.globe.hub(key)` and `ACI.feeds.flip`
  are there for a cue that wants them; the sheet calls neither.)
- **It is a sound door.** The press stores the choice (`aci_audio` `'1'`) and
  turns the radio on inside the gesture.
- **The key while it rolls.** The hero's key latches down for as long as the
  tour lasts and leaves the picture (`latch`, `gone`); the quiet row under it
  steps out of the title shot with it.
- **Hands win.** Any trusted wheel, touch, press or key stops it where it stands,
  closes the feed, ends the demo game and finishes a half-dialled page number. The
  press that stops it opens nothing, with one exception: on the last stop, a
  press on a link to `#contact` or on a link in `.foot-cta` is the answer to
  the question, so the show steps aside and the link's own click runs. The
  radio stays on. A hidden tab stops it too.
- A cue that throws goes in the logbook (`ACI.GL.oops('show', e)`) and the
  show goes on to the next.
- `ACI.emit('show', bool)` for anyone who wants to put on more of a show;
  `html.sw-on` for the duration (the big channel label sits it out),
  `html.sw-idle` while the pointer rests, `html.sw-can` when the script is
  up and the door is offered.
- **To Side B:** `aci_play` (a timestamp) in sessionStorage; `flip.js` consumes it
  once, within 30 s, and presses that page's own Play key 1.6 s after the
  page has opened, unless a hand got there first, the tab is hidden or
  motion is off. That press is not a real one, so it is not a sound door:
  Side B plays whatever choice came across with the tape.

## The Play key (`src/shared/playkey.css`, `src/shared/playkey.js`)

One key for the whole tape, on both sides: a medallion (a neon tube, a tape
reel turning inside it, a domed amber key with a play triangle) with a title
in the chrome face and one line in the machine's lettering. Amber is the key
and nothing else. The component is shared; what a key plays, and what it is
called, belongs to the page that owns the button.

- **It dresses, it never replaces.** The key is the page's own
  `<button class="pk">`. `ACI.playKey` puts the medallion inside it
  (`aria-hidden`) and adds `.pk-on`; the id, the listeners, `aria-label` and
  `aria-pressed` stay where the page put them, so every press still goes to
  the page's own handler, and the script never writes an accessible name.
  Until it runs, and without script, `.pk` is a plain outlined amber key
  showing the words inside the button. Every `.pk` in the document is dressed
  when the script runs (`scan()`), which is before any page script.
- **Markup.** `data-pk-title` (default: the button's own words) and
  `data-pk-line` become the lockup. A button that already holds a `.pk-text`
  (a `.pk-title`, perhaps a `.pk-line`) keeps it and only gains the medallion:
  the form for a title another script writes into. `data-pk` takes options:
  `count` (build the countdown dial and lamp), `floor` (light on the floor
  under the key), `nopool`, `noshade`, `nostamp` (a press prints nothing on
  the picture), `dry` (the clunk without the transport). On a mini,
  `data-pk-for="ID"` makes a press on it press that key, and
  `data-pk-tag="(query)"` has it wear its label as a tag while the media query
  matches. `data-pk-echo` on any other button that plays the tape gives its
  click the same answer (`nostamp` to print nothing, `roll` for the
  transport). A page sizes a key with `--pk-d` on the button (also `--pk-gap`,
  `--pk-title-size`, `--pk-line-size`) and says where PLAY is printed with
  `--pk-stamp-left` and `--pk-stamp-top` on `html`; it does not restyle the
  parts, and it reads state from the `pk-` classes, which only the script
  sets.
- **Forms**, by class: `.pk--stack` (medallion over title and line; 132 px
  across unless `--pk-d` says otherwise), `.pk--row`, `.pk--compact` (a 64 px
  key and its title), `.pk--mini` (a 44 px dome and two short lines),
  `.pk--mini.pk--tag` (a 48 px dome in a 56 px target, its lines a tag over
  it). A viewport under 520 px tall lays every lockup down as a row. A bare
  `.pk-dome` is the same amber dome for a key that is not a `.pk`.
- **The press and its answer.** The cap goes down on the frame a finger or
  Enter/Space lands, and a click holds it down for `PRESS_MS` (1400 ms) unless
  the page latches it. The answer, once per 400 ms however many clicks: PLAY
  printed on the picture, a tracking bar down it, a short buzz where the
  device has one, and the desk's `play` sound (`ACI.desk.ui('play')`, on a
  zero-delay timer so the page's own handler has opened the desk first). The
  desk keeps quiet unless the listener has chosen sound (`docs/sound.md`). A
  mini that presses a dressed key lets that key answer, dry.
- **`ACI.playKey`**: `dress(button, options)`, `scan()`,
  `form(button, 'stack' | 'row' | 'compact' | 'mini')`,
  `text(button, title, line)` (null leaves a part alone), `latch(button, on)`
  (hold the key down for as long as what it started lasts),
  `spent(button, on)` (the tape has been played: no attract, quieter light),
  `gone(button, on)` (the press has been seen and the key leaves the picture),
  `count(button, left, total)` (the lamp shows `left` seconds of `total`, 5
  by default; `count(button, null)` puts it out), `near(button)` (0..1, how
  close a mouse is), `onNear(button, fn)`, `onView(button, fn)`, `stamp()`,
  `mirror(mini, main)`, `tag(button, ms)`, `echo(button, options)`, `still()`,
  and the constants `REACH` (260 px), `PRESS_MS` (1400), `SEEN_MS` (340),
  `TAG_MS` (4000). `html.pk-first` is kept by the script: set while a lockup
  that is neither mini, spent nor gone is on screen, so a page can keep amber
  for the one key.

The laws it keeps:

- **A real button.** Keyboard, focus and name are the button's own. Focus
  draws a 3 px white ring on a dark seat round the medallion and underlines
  the title; under forced colours it is the system outline. No target is
  smaller than 44 px, and a key that has faded (`.pk-gone`) comes back for as
  long as it holds the focus.
- **It rests when unseen.** An IntersectionObserver and `visibilitychange` set
  `.pk-off`, which pauses every loop. The approach is one passive
  `pointermove` listener, on machines with a mouse only, and it asks for no
  frame unless the mouse moved.
- **Still under reduced motion and FX off.** Every loop is declared once, at
  the foot of the stylesheet, inside `@media (prefers-reduced-motion:
  no-preference)` and under `html:not(.rm)`. What is written above that is the
  still key: tube lit, highlight parked, a fixed glint on the dome.
  `still()` says which it is. With motion off PLAY is still printed, the
  tracking bar is not run, the countdown lamp shows nothing and the approach
  stands down.
- **Compositor only.** Only `transform` and `opacity` animate; gradients and
  shadows are painted once.

Where it stands:

| key | form and options | what it says | a press |
|---|---|---|---|
| `#bootPlay`, the cold open | `pk--stack`, `count floor nostamp`; compact while a silent film runs | Play with sound, `7 second intro · radio stays on`; then Turn sound on | the sound door (The cold open) |
| `#heroPlay`, the hero | `pk--stack` | Play the whole tape, `80 seconds · sound on · hands free`; Play it again once played; Play the radio with motion off | Showtime, or the radio with motion off (Showtime) |
| `#playMini`, the HUD | `pk--mini`, a tag below 1280 px, `data-pk-for="heroPlay"` | Play the tape, `80 sec · sound on` | presses the hero's key |
| Play the Whole Tape, the Remote | not a `.pk`: a `.pk-dome` at its head and `data-pk-echo` | Play the Whole Tape, Sound on | Showtime |
| `#playCue`, Side B's title card | `pk--row`, `floor` | Press Play, `Sound on · hands off`; `On air · hands off` while the radio plays | the cruise, and a sound door (`docs/night-drive.md`) |

**One amber thing.** While a key with its offer still to make is on screen
(`html.pk-first`), the chrome leaves the amber to it. On Side A the radio's
key in the HUD (unless the radio is on) and the bar's Contact key are white,
and take their colour back once the visitor has scrolled past the key or
played the tape; Make Contact in the hero is white until the tape has been
played (`html.sw-played`). On Side B the dash keys and the two corner exits
are white while the title card's key is on offer. That card leaves by
opacity, which the observer cannot see, so Side B's app tells the component
itself (`gone`).

**One press, one sound.** The delegated key click on each side
(`.rc-key` on Side A, the dash and the Play key on Side B) leaves a Play key
and a `data-pk-echo` button to their own answer. The exception is a press
that stops Side B's cruise, which is a key like any other.

## The flip (`src/flip/`)

Side A and Side B are two documents and one tape. Any plain click on a link to
the other side pulls the page back into a cassette window, lifts the tape, turns
it over and seats it; the new page swells out of the window. About 2.2 s.

- **One clock.** The leaving page writes `aci_flip` `{to, at, ink, snd, k}` to
  sessionStorage at 1.52 s, when the turn is over and the tape is seated, and
  only then navigates: a document change never falls inside the movement. The
  arriving page reads it in `<head>`, mounts the same resting picture and opens
  it once frames are arriving steadily (a second at most). The other side is
  prefetched at the press, so the turn covers the download. A slow network is a
  longer rest, reels running. The first turn of a
  visit plays at full length; later ones run the same clock 1.7 times faster
  (`k`, about 1.3 s). No View Transition: it would freeze mid-turn while the
  page loads, and not every browser has one.
- **The arriving page opens** once it is parsed and `gl-world` / `gl-drive` (or
  the fallback) is up, 1.5 s after its first script at the latest (8 s for a
  document that is still downloading). A module that renames those classes
  must update `ready()` in `flip.js`.
- **Page layers** (children of `<body>`, and Side B's `.scene`s) are scaled one by
  one with `translate` / `scale`, never by transforming `<body>`, which would
  re-anchor every fixed layer. A new fixed layer nested in a static parent needs
  the same treatment in `layers()`.
- **Labels are outlines**, not fonts: the page faces are not parsed yet.
- **Sound** plays only if the radio was on (`snd`). Both pages score the turn
  through the house desk's key bus: the leaving page on its own desk, the
  arriving page on a desk it brings on a small context of its own and takes
  away afterwards. `aci:flip` fires on `window`, `detail` `{phase, to, snd}`:
  `'out'` (cancelable: both pages call `preventDefault()` and tape-stop their
  own record; unhandled, the flip flicks the FM switch off and puts the stored
  choice back, because turning the tape over is not turning the radio off),
  `'in'` when the page is open, `'back'` when the page got its picture back
  (Escape, no network, back/forward cache). On `'in'` with `snd` the other
  side was playing, so this one tunes in; on `'in'` without it, and on
  `'back'`, the page reads `aci_audio` again (`retune()`), because the dial may
  have been turned on the other side while this document was away.
- **Back** relies on the page being unshrunk before the document changes: the
  browser files the scroll position by a landmark element (see `letGo()`).
- FX off / reduced motion: a dissolve through ink, 0.2 s each way. Storage
  blocked, no JS, modified clicks, `target`: an ordinary link. Escape while waiting
  on the network, or 12 s, puts the page back. Back/forward cuts, no tape.

## The sound rule

Sound is opt-in, and it is one radio for both sides of the tape. The
listener's choice is one key, `aci_audio` in sessionStorage: `'1'` on, `'0'`
off, absent while nobody has chosen. The latest explicit act wins, on
whichever side it was made.

- **Doors that turn it on** (each stores `'1'`, inside the press): Play with
  sound at the cold open, and Turn sound on during a silent film; a radio key
  (the FM key in the HUD, the Remote's, the deck's play key, the feed viewer's,
  Side B's); Play the Whole Tape; Side B's Press Play.
- **Acts that turn it off** (each stores `'0'`): a radio key pressed while the
  radio plays, and Play silent at the cold open, which means off even after an
  earlier on.
- **Not doors**, so they store nothing: Skip, the film rolling by itself, a
  scroll, Auto Drive on Side B (it drives with whatever sound there already
  is), and the arcade's speaker key, which is a choice for the cabinet alone
  (`aci_arcade_snd`).
- **Resuming is not choosing.** With `'1'` stored and no sound yet (a reload,
  the trip back from the other side, a call that took the phone's audio),
  the radio key says `Tap for sound` and the first press anywhere brings the
  record back. With `'0'` or nothing stored, no audio context is made; once
  the Play key has been used, the first scroll gets one blink of the radio
  key.
- **A flip carries a playing radio across**, and nothing else: see The flip.
- **Only a door writes the key.** A module's own sounds go through
  `ACI.desk.ui(name)` (the machine's noises, silent until sound is chosen) or
  `ACI.wake()` inside a press. `ACI.radio.set(bool)` is the radio's switch, and
  is for a control that says it is one.

The mechanics, the levels and the measurements are in `docs/sound.md`.

## What the tape remembers

Everything goes through a facade that never throws (`ACI.store` on Side A,
`store` on Side B, `ss` in the flip): storage can be blocked, and the site has
to behave as a first visit then. New keys start with `aci_`.

**sessionStorage** (this tab, this visit; one origin, so both sides read it):

| key | written by | holds |
|---|---|---|
| `aci_fx` | both house scripts | `'0'` FX off, `'1'` on. Unset: follow the OS reduced-motion setting. One law for both sides |
| `aci_audio` | a sound door, on either side | the listener's sound choice, one radio for both sides: `'1'` on, `'0'` off, absent while nobody has chosen. See The sound rule |
| `aci_boot` | the cold open | seen in this tab (see localStorage for the week) |
| `aci_gl` | `GL.strike` | `'0@<ms>'`: 3D benched until that time (five minutes); `'0'`: for the rest of the visit |
| `aci_q` | the governors | JSON, the render scale each picture settled on, so the next page and the flip start there |
| `aci_globe` | `globe.js` | `'0'` flat map chosen, `'1'` globe |
| `aci_desk` | the CH 06 desk | JSON `{m, f, c}`: the draft's message, name and subject class, so a reload does not eat it |
| `aci_fmhint` | Side A's house script | the one-time blink of the radio key has been shown on Side A (held back while the Play key has its offer to make) |
| `acib_fmhint` | Side B's app | the same for Side B's radio key |
| `aci_arcade_snd` | `arcade.js` | `'1'`: the cabinet's own speaker key was pressed, a sound choice for the cabinet alone |
| `aci_flip` | `flip.js` | `{to, at, ink, snd, k}`: a flip in flight, good for 15 s |
| `aci_flips` | `flip.js` | flips so far this visit (the first plays in full, later ones faster) |
| `aci_play` | `show.js` | a timestamp: Showtime is crossing to Side B. `flip.js` consumes it once |
| `aci_toured` | `show.js` | `'1'`: the tape has been played this visit (`html.sw-played`) |

**localStorage** (this device, kept between visits; nothing personal, nothing sent anywhere):

| key | written by | holds |
|---|---|---|
| `aci_boot` | the cold open | when it was last seen; it stays away for a week. Replay Intro clears both |
| `aci_vol` `aci_bass` `aci_treble` | `src/shared/desk.js` | the listener's knobs, for both sides |
| `aci_arcade_log` | `arcade.js` | Night Courier's logbook, top eight |
| `aci_arcade_me` | `arcade.js` | the last initials entered |
| `aci_arcade_mute` | `arcade.js` | `'1'` the cabinet's speaker key is off, `'0'` on |

## Debug switches

A visitor never gets a debug hook. They exist only for a rig: a switch in the
address (`?gl=1`, `?gl=0`, `?diag=1`, `?debug=1`, in the query or the hash) or
a driven browser (`navigator.webdriver`). That test is `ACI.GL.debug`. Modules
register hooks with `ACI.GL.hook(name, value, oldGlobal)`; they land in one
drawer, `ACI.dbg`, and under the old global name where a capture script still
calls one. Plain headless Chrome is a visitor, so a capture command carries
one of the four; `&debug=1` is the one that changes nothing else.

In the address, for anybody:

- `?gl=0` force the fallback
- `?gl=1` force 3D on (software renderers, screenshots). It switches the real
  gates off (the bench, the retirements, the cold open's deadlines), so it
  says nothing about a real device. `?gl=1&gates=1` forces the context but
  keeps every gate real
- `?glq=0.5` pin the render scale (0.1 to 2); nothing is learned or benched
  while it is pinned
- `?diag=1` an on-screen readout of the gates as they fell on this machine
  (tiers, scales, retirements, the sound desk, errors), made to be
  screenshotted on a phone. `ACI.GL.report()` lists its lines
- `?debug=1` the hooks and the logbook in the console, nothing else changed
- Side B: `?t=5.9` and `?trk=4` (or `#t=5.9`, `#trk04`) are deep links, not
  switches (`docs/night-drive.md`)

Only on a rig (`ACI.GL.debug`); in a visitor's link these do nothing:

- `?gl=1&bt=2.1` freeze the cold open at that second, `bt=-3` standby; `__bt = 5`
  moves it. This one needs `?gl=1` itself, and `ACI.cold` (the film's clock and
  state, read-only) is there with it
- `?fl=1.2` freeze the flip at that second (0 to 1.52 leaving this side, up to
  2.2 arriving on it); it also registers `ACI.dbg.flip(t)` (`ACI_FLIP`), which
  moves it. Without `?fl=` in the address there is no flip hook
- Side B: `?vt=4.7` pins the film at that journey time without scrolling,
  `&audio=1` tunes in without a gesture where the browser's autoplay policy
  allows it (`docs/night-drive.md`)

In `ACI.dbg` (old global in brackets):

- `gl` `{report(), govs(), ctx(), learned(), busy()}`: the engine's state
- `world`, `title`: `ACI.world.pin(t, sc, lean)`, `ACI.title.at(t)`,
  `ACI.title.look(x, y)` for stills (these two objects exist under `?gl=1` only)
- `arcade` `{state(), start(seed), step(s), god(b), auto(b)}` (`__acArcade`)
- `show(n)` (`__aciShow`): start Showtime at cue `n`
- `flip(t)` (`ACI_FLIP`): hold the flip at that second, with `?fl=` only
- `skipTrack()` (`__aciSkipTrack`), `log(msg)` (`__aciLog`), `intercept()`
  (`__aciIntercept`): next record, a fleet log line, the numbers station now
- Side B: `ndSeek(T, metres)` (`__ndSeek`), `ndState()` (`__ndState`);
  `b3d` `{camAt(T, portrait), moodAt(T), count()}`: the shot and the light at
  any journey time, and how full the instance buffers are.
  `ACI.B3D.pose = {sx, sy, az, el, dist, fov, ty, tz}` overrides the camera
  (a property anybody can set; it is what the stills rig frames a shot with)

Stills for the share cards and icons: `node tools/og.js`.

## Title and finale notes

- `html.gl-title` is on while the chrome hero name (`src/fx/title.js`) is drawing. The h1's first child must stay a `<span>` reading ANDREW CALEB: the letters are measured from it, and only A N D R E W C L B have outlines.
- `world.js` listens for `ACI.on('show', fn)` and brings each place's set piece forward. Stills: see Debug switches.
- `html.gl-world` adds 46vh of open sky above the footer; the ACI fireworks size themselves to the gap between `#arcade .ar-cab` and `footer.footer`.
- The world's extras follow measured headroom: they are drawn while its governor holds more than 60% of its budget (`head()`), `ACI.GL.strain()` is above 0.6, and fewer than two modules hold a GPU claim.
- The blimp over the hero on a landscape screen is placed from page measurements of `.tapenav`, `.hero-h1` and `.hero-eyebrow` (`measure()` in `world.js`): rename one of those classes and it has nothing to steer by.
- `world.js` keeps its per-frame uniform objects at module level and writes them in place. Nothing may hold on to one or expect a fresh object each frame.
