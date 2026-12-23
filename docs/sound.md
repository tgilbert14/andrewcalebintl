# Sound — the desk (`src/shared/desk.js`)

Everything either side of the tape plays leaves through one desk. It is
inlined into both pages by `build.js` (every `src/shared/NAME.js` is), before
any page script, and exposes `ACI.desk`. It makes no AudioContext and plays
nothing until a page calls it from inside a real press.

Side A is on it: the radio (`src/05-app.html`), the cold open's score
(`src/fx/boot.js`), the deck's knobs (`src/fx/deck.js`). Side B is not yet;
"Porting Side B" at the end of this file is the list of what to do.

## Laws

1. **No samples, no files, no network.** Every sound is oscillators, one reel
   of generated noise and two generated impulse responses. The unlock element
   on old iPhones is a blob built in memory.
2. **Deterministic.** The desk has one seeded generator (1986). The same
   record renders to the same samples every time, so a measurement means
   something.
3. **Sound is opt-in.** Music starts only from an explicit sound choice (Press
   Play on the cold open, the FM chip, the deck, Play the Whole Tape, Side B's
   Play). `sessionStorage.aci_audio === '1'` is that choice on Side A. Nothing
   else may start a record; the scroll primer only resumes one.
4. **One level.** Records are mastered to about -16 LUFS integrated with the
   true peak under -1 dBFS. Anything that plays beside them (score, effects,
   UI) is placed against that, not against its own taste.
5. **A page says On Air only while the context is running.**

## Signal flow

```
 records ── strip ─┬─ D.music ─ room LP ─ air shelf ─ wow/flutter ─ tape-stop ─┐
 (one per record)  ├─ plate A or B (records take turns)  ──────────────────────┤
                   └─ gated room ─────────────────────────────────────────────┤
 D.sfx   (page effects, arcade, the score while it is being developed) ───────┤
 hiss    (tape floor, only while a record plays) ─────────────────────────────┤
                                                                              v
                 sum ─ HP 30 Hz ─ tape saturation ─ glue 2.5:1 ─ limiter 20:1 ─ trim
                                                                              │
 D.tape  (a tape already mastered on this desk: the cold open) ───────────────┤   D.tap (analyser)
 D.uiIn  (the UI kit: a key press never ducks the record) ────────────────────┤   hangs off the limiter
                                                                              v
                       bass shelf ─ treble shelf ─ volume ─ ceiling (-1.5 dBFS) ─ out
```

- **Saturation** `tanh(1.4x)`, 2x oversampled: rounds peaks before the
  compressors see them.
- **Glue** threshold -16 dB, knee 10, 2.5:1, 30 ms / 200 ms.
- **Limiter** threshold -8 dB, knee 4, 20:1, 2 ms / 120 ms.
- **Ceiling** a wire up to -3 dBFS, then a shoulder that cannot pass
  -1.5 dBFS. Tone and volume sit before it and after the dynamics: the knobs
  reach everything, and a box turned all the way up leans into the shoulder
  instead of clipping.
- **Plate** 1.8 s generated impulse, two decorrelated sides. There are two
  plates and records alternate, because a skip has to silence the old
  record's reverb as well as its notes (see "A skip" under Measuring).
- **Gated room** a 0.33 s impulse that barely decays for 0.30 s and shuts in
  25 ms. The impulse is the gate: nothing is scheduled per hit.
- **Wow and flutter** 0.6 Hz and 6.3 Hz on a 12 ms delay, records only.

## `ACI.desk` (the page's handle)

| | |
|---|---|
| `open({expect, lost})` | Inside a gesture. Makes the AudioContext and the live desk once, asks for the `playback` audio session, returns the desk (or null). `expect()` says whether the page currently means to be heard; `lost()` is called when the system took the sound and would not give it back |
| `live()` | the live desk, or null before `open` |
| `wake()` | Inside a gesture: playback session, the silent-element unlock where needed, `ctx.resume()`. Call it on every press that should lead to sound |
| `unlock()` / `rest()` | start / pause the silent element by hand (hidden tab, radio off). No-ops where it is not needed |
| `sound(on)` | tell the desk the listener's sound choice. The UI kit is silent without it |
| `ui(name, {delay, dur})` | play a UI sound (below). Returns its length in seconds, 0 if it stayed silent |
| `vol(v)` | master volume 0..1, `0.8` is 0 dB (gain is `(v/0.8)^2`, less 0.45 dB for every dB a shelf is boosted, so a boosted box does not live on the ceiling). Called bare, returns the setting. Kept in `localStorage.aci_vol` |
| `tone(bass, treble)` | each -1..1, +/- 8 dB shelves at 110 Hz and 6 kHz; pass `null` to leave one alone. Returns `[bass, treble]`. Kept in `aci_bass`, `aci_treble` |
| `offline(seconds, {rate})` | `{ctx, desk, render(cb)}`: the same desk in an OfflineAudioContext, knobs flat. For measuring, and for developing a tape ahead of time |
| `create(ctx, opts)` | the constructor itself, for a context you own. `opts.flat` ignores the knobs, `opts.out` replaces the destination |
| `freq('A#4')` | note name to Hz |

Volume and tone are in `localStorage` on purpose: they describe the listener's
speakers, not the visit. The sound choice stays in `sessionStorage`.

## The desk object

| | |
|---|---|
| `ctx`, `live`, `noise` | the context, whether it is a real one, the shared 2 s noise reel |
| `sfx` | input for effects: through the dynamics, not through the tape transport. Unity is hot: Side A feeds it through a gain of about 1.5 because its effects were written for the old quiet bus |
| `tape` | input for audio that was already mastered on this desk. After the dynamics, before the knobs |
| `uiIn` | where the UI kit plays. After the dynamics |
| `plate`, `gate` | reverb sends for whoever is not a record |
| `tap` | AnalyserNode after the limiter and before the knobs (live only): the picture hears the record, not the volume knob |
| `music` | the records' fader. Use `fade`, not this |
| `fade(level, when, tau)` | fade or duck the records, their reverb sends included |
| `room` | a lowpass on the records, 20 kHz open. Side B's tunnel closes it |
| `hiss(on, when)` | the tape floor |
| `tapeStop(seconds)` | the record itself winds down. Returns true if it started |
| `tapeBack()` | undo it. Returns true if there was one to undo |
| `strip(spb)` | a channel for one record (below) |
| `player(def, {block})` | reads a record and books it (below) |
| `ident(when, [hz, hz, hz], spb)` | the station ident, in the incoming record's key |
| `kit` | the UI sounds, by name: `kit.key(when)` |

### A strip

`desk.strip(secondsPerSixteenth)` is one record's channel: its own sidechain
bus, pad chorus, ping-pong echo on the dotted eighth, and its turn on a plate.

- `kill(when)` cut it dead in 30 ms, reverb included. For a skip.
- `end()` stop feeding it and let the tails ring. For a record that played out.
- Drums: `kick(t, v)` `snare(t, v)` `rim(t, v)` `clap(t, v)`
  `hat(t, open, v, pan)` `tom(t, hz, v, pan)` `crash(t, v)` `rise(t, dur, v)`.
- Bass: `bass(t, hz, seconds, v, kind)`, kind `saw` `pluck` `round` `slap`.
- Pad: `pad(t, [hz...], seconds, cutoff, level)`.
- Arp: `arp(t, hz, v, pan, open, kind)`, kind `pluck` `bell` `mute`.
- Lead: `lead(t, hz, seconds, v, kind)`, kind `saw` `pan` `whistle` `reed`.
  Leads glide from the note before.

Every kick ducks everything tonal on the strip by up to 45% for under a
quarter second: the sidechain is scheduled, not detected.

Every voice unplugs itself from the strip when its last source stops. This
is not tidiness: see "What it costs".

### A record

A record is data. `desk.player(def)` returns `{book(t), n, total, progress(),
strip}`; the page owns the clock and calls `book(t)` once per sixteenth,
a little ahead of the audio. `book` returns false when the record is over.

```js
{ title: '"Chrome Horizon" · Vela Nova', bpm: 102, swing: 0.5,   // swing 0.5 straight .. 0.66 triplet
  ident: ['E5', 'A5', 'C6'],                                       // what the station plays as it comes on
  form: ['I', 'V', 'V', 'C', 'C', 'B', 'D', 'D'],                  // one letter per four bars
  cue: 3,                                                          // the block a cued start drops the needle on
  kit: { bass: 'saw', arp: 'pluck', lead: 'saw' },
  prog: ['Am7', 'Am7', 'Fmaj7', ...],                              // a chord a bar; a section may have its own
  chords: { 'Am7': { pad: ['A2', 'G3', 'C4', 'E4'], root: 'A1', sev: 10 } },
  arps:   { 'Am7': [eight notes] },
  tunes:  { hook: [[bar, sixteenth, 'E5', lengthInSixteenths, velocity?], ...] },   // bars count from where the section began, mod 8
  sec: { C: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.o.',
              bass: 'rrRrrrRrrrRrrrRr', arp: 1, open: 1, pad: 2600, lead: 'hook', crash: 1, clap: 1 } },
  fill: '..........aabbcd', toms: [210, 210, 165, 165, 125, 98] }
```

Patterns are sixteen characters, or a list of them taken a bar at a time from
where the section began.

| layer | characters |
|---|---|
| `kick` | `x` hit, `o` soft |
| `snare` | `x` hit (with `clap: 1`, a clap on top), `g` ghost, `r` rim |
| `hat` | `x` closed, `c` soft, `o` open |
| `bass` | `r` root, `R` octave, `f` fifth, `s` seventh, `_` hold the note before, `.` rest |
| `arpPat` | digits index the chord's arp list; default is `01234567` twice a bar |
| `fill` | `a`-`f` toms high to low, `s` a snare roll that gets louder |

Section keys: `arp` (level), `open` (filter, a number or `[from, to]` across
the four bars), `pad` (cutoff in Hz), `padLv`, `bassLv`, `lead` (a tune's
name), `leadLv`, `shine` (bells doubling the lead an octave up), `crash`
(level, on the first beat of the section), `fill: 1` (a section with no kick
still gets the fill), `rise: 0` (no riser), `prog`.

The player adds what a drummer would: in the last bar before the letter
changes, a fill replaces the back half and a riser climbs into the next
section if that one has a kick.

The four records:

| | bpm | key | form (4 bars each) | bass / arp / lead | groove |
|---|---|---|---|---|---|
| Chrome Horizon · Vela Nova | 102 | A minor | I V V C C B D D (32 bars, 75 s) | saw / pluck / saw | four on the floor. The hook is the cold open's theme (E A C, D falling through B to A) grown into a chorus; the break plays the theme plain over the film's own F and G |
| Customs After Dark · The Passport Club | 84 | D minor | I V C C B C C (28 bars, 80 s) | round, sliding / bell / reed | half time, swung 54%, rim and one big snare a bar |
| Tradewind Runner · Lena Meridian | 118 | E minor | I V V C C B D D (32 bars, 65 s) | pluck, galloping / bell / steel pan | double tresillo hook, open hats on the off-beat, snare-roll fills |
| Open Water Drive · Konvoy 86 | 96 | G minor | I V C C B D D (28 bars, 70 s) | slap / muted pluck / whistle | swung 58%, syncopated kick |

A record plays its whole form once and the station puts the next one on at
the following sixteenth, under the ident. Titles and artists are fictional
and were kept from the old station.

## The UI kit

`ACI.desk.ui(name)`. Silent unless the listener has chosen sound and the
context is running (or is being woken by the very press that asked). It does
not need the radio's scheduler and it does not duck the record.

| name | what | where Side A uses it |
|---|---|---|
| `key` | a transport key | deck Prev/Next/record buttons, every remote key (delegated) |
| `clunk` | the cassette door, the head carriage | deck Play and Stop |
| `blip` | the tuner landing on a channel | channel changes, the deck's dial finding a station |
| `page` | a teletext page | teletext |
| `tick` | the lightest touch | hover on anything pressable (mouse only, delegated), knob detents |
| `ff` / `rew` | tape spooling, `{dur}` seconds, ends in a key | flights between channels, down / up the page |
| `eject` | the door spring and the clunk | the contact card download |
| `on` / `off` | the relay and the tube | the FM chip |
| `desk.ident()` | three notes of the incoming record | every change of record |

Measured through the desk: peaks at -8 to -13 dBFS (the hover tick at -22),
and the loudest 400 ms of each sits 6 to 9 LU under a record's chorus (the
key click, being 70 ms long, 13 under).

## Phones, interruptions, hidden tabs

- **Muted iPhone.** Web Audio defaults to the ambient session, which the ring
  switch silences. `open()` and `wake()` set
  `navigator.audioSession.type = 'playback'` where it exists (iOS 16.4+).
  Before that, on iOS only, `wake()` plays a looping half second of 8-bit
  silence from a blob in an `<audio>` element, which puts the page in the
  playback session. `rest()` pauses it; pages call that when sound stops or
  the tab hides.
- **Interruption** (a call, Siri, a pulled headphone): `ctx.onstatechange`
  tries `resume()` once. If the context is not running 1.5 s later, `lost()`
  fires. Side A's `lost` turns the radio off, takes On Air down, leaves
  `aci_audio` alone and arms the primer, so the next press anywhere brings
  the record back.
- **Hidden tab.** Side A suspends the context, pauses the silent element and
  clears the scheduler's interval; all three come back on return.
- **Small speakers.** Nothing leans on sub bass. The kick has a knock at
  760 to 190 Hz and a beater at 2.6 kHz; the bass line goes through one shared
  valve that adds the octave and above, then a shelf takes 5 dB off the
  bottom. Check: high-pass a render at 300 Hz and compare loudness (below).

## Measuring

Nobody can listen in CI, so the desk is built to be measured. Every number
here comes from the real code rendered through `ACI.desk.offline()` in
headless Chromium, then analysed with numpy/scipy: BS.1770 K-weighted
integrated loudness, true peak by 4x oversampling, crest factor, L/R
correlation, side/mid ratio, octave bands relative to the 1 kHz octave, and
loudness lost through a 4th-order 300 Hz high-pass (a phone speaker).

- In the page: `ACI.radio.bounce(i, cb, {block, rate})` gives record `i` as
  an AudioBuffer, exactly as it will be heard.
- The live scheduler (rotation, skip) was checked separately by replacing
  `AudioContext` with a stepped OfflineAudioContext, so the page's own
  25 ms interval drives the render. The first 38 s of Chrome Horizon came
  out at -16.7 LUFS that way and at -16.7 LUFS from the isolated render, and
  the station changed records by itself at 75.28 s (the form is 75.29 s).

### Records (whole form, 48 kHz)

| | before | Chrome Horizon | Customs After Dark | Tradewind Runner | Open Water Drive |
|---|---|---|---|---|---|
| integrated loudness, LUFS | -33.5 | -16.0 | -15.6 | -15.8 | -16.0 |
| true peak, dBTP | -19.7 | -4.1 | -3.0 | -3.9 | -4.1 |
| crest factor, dB | 14.2 | 13.7 | 13.1 | 13.9 | 14.3 |
| L/R correlation | 1.00 (mono) | 0.83 | 0.84 | 0.84 | 0.76 |
| side/mid, dB | none | -10.4 | -10.5 | -10.7 | -8.7 |
| 4 kHz octave re 1 kHz, dB | -11 | -6 | -10 | -10 | -10 |
| 8 kHz octave re 1 kHz, dB | -12 | -8 | -10 | -8 | -7 |
| lost through 300 Hz high-pass, LU | -4.0 | -2.7 | -2.9 | -2.6 | -1.9 |
| quietest to loudest section, LU | 0 (one loop) | 5.4 | 2.9 | 4.7 | 7.5 |
| bars before it repeats | 8 | 32 | 28 | 32 | 28 |

"Before" is the old engine's "Chrome Horizon"; its other three records
measured -33.2 to -33.5 LUFS, all mono, all one eight-bar loop.

Drums, one hit each: the kick keeps 18% of its energy above 300 Hz
(-7.4 dB). The snare's gated tail sits 12 to 17 dB under the hit for 300 ms
and is 34 dB down 80 ms later.

### The cold open

| | before (FULL) | FULL cut, 7.36 s | BLUE cut, 3.63 s |
|---|---|---|---|
| score as heard, LUFS | -34.3 | -18.4 | -17.6 |
| the slam over the half second before it | +2.3 dB | +13.2 dB | +10.3 dB |
| last two beats before arrival, momentary LUFS | | -15.9 | -15.4 |
| the record 2 to 5 s after arrival, LUFS | | -15.1 | -15.1 |
| step across the hand-off | | 0.8 LU | 0.3 LU |
| true peak of score plus record at arrival | | -1.7 dBTP | -1.15 dBTP |

The arrival itself (the last hit of the film and the record's first
downbeat together) reads -11.5 LUFS over 400 ms: it is meant to be the
loudest moment, and it is what the ceiling is for.

The film's dynamics are written by one fader on the music (`mus` in
`build()`): 40% under the machine noises, 5% for the tenth of a second
before the slam, back to 60% in 0.9 s and to full by the time the tape
plays. Machine noises are placed against the music stem by the `FOLEY`
table. Cue times were not touched.

### A skip

Chrome Horizon's chorus cut at 8.000 s with nothing after it, relative to
the second before: -15 dB at 60 to 100 ms, -28 dB at 100 to 180 ms, -53 dB
at 180 to 300 ms (the next record's first beat lands at 180 ms), silence by
600 ms.

Through the page's own scheduler, Next pressed at 8.0 s (A minor to
D minor): the old record's E4 is 24 dB under its level before the skip
across the first second and 39 dB under across the next, while the new
record's F4 plays 24 dB above it. In the old engine the E4 stayed within
3 dB of its level before the skip for four seconds, beside the F4: a held
minor second.

Two skips inside two seconds leave the third record dry for about a
second, because its plate is still being emptied. That is the right way
round.

### Knobs at maximum

Volume 100%, bass +8 dB, treble +8 dB, loudest chorus: true peak -2.3 dBTP.

### What it costs

Rendering a whole record offline takes 11 to 16% of its own length on one
shared core of the build container, of which the empty desk is about 7 and
the two reverbs about half of that. Two things keep it there:

- **Dead notes are unplugged.** A finished voice stays wired to the mix
  until the garbage collector finds it, and the browser walks every wire on
  every 128-sample block. Before voices unplugged themselves the same record
  cost 43%. If you add a voice to a strip, patch it in with `plug()` and end
  it with `over(lastSource)`.
- **Filter sweeps are k-rate.** Coefficients once a block instead of once a
  sample.

Against the old engine, in the stepped rig (page and rig overhead included
in both): 40 s of Chrome Horizon took 8.7 s of wall clock before and 12.5 to
13.4 s now. The old engine was mono, had no reverb and about a third of the
voices.

Not measured on a real phone. If a low-end Android stutters, the first thing
to shorten is the plate impulse (1.8 s), then the pad (eight saws a chord).

## Porting Side B

Done: see "Side B" below. The list is kept as the record of what moving a
page onto the desk takes. Side B (`src/drive/03-app.html`, `buildAudio`)
had its own master and its own voices; to move it over:

1. Replace its context and master with `ACI.desk.open({expect, lost})`;
   keep its `onstatechange` logic by passing it as `lost`. Call
   `ACI.desk.wake()` in the press that starts sound and `ACI.desk.sound(on)`
   when the listener's choice (`acib_audio`) changes.
2. Its record: either describe it as a record (above) and let
   `desk.player()` book it, or keep its sequencer and send its voices to a
   `desk.strip(spb)`: `strip.drums` for drums, `strip.pump` for everything
   the kick should duck. Its own `pumpBus` and `gateConv` become the
   strip's.
3. Tunnel: its `roomLp` is `desk.room` (sweep `desk.room.frequency`).
4. Engine, tyres, wind, horn: `desk.sfx`. Check their level against the
   record after the move; `sfx` at unity is much hotter than the old bus.
5. The flip: `desk.tapeStop(0.62)` going out, `desk.tapeBack()` coming back.
6. Interface sounds: `ACI.desk.ui('key')` and friends, so both sides click
   alike.
7. Knobs: `ACI.desk.vol()` and `tone()` already persist for both sides.
8. Render it with `ACI.desk.offline()` and hold it to the same table:
   -16 LUFS, true peak under -1 dBTP, within 1.5 LU of Side A's records.

The flip module (`src/flip/flip.js`) and the arcade's levels followed in the
same pass as Side B: "The flip" and "The arcade", below.

## Side B

Night Drive is one record and a band that watches the road
(`src/drive/03-app.html`, "NIGHT DRIVE FM"). Everything it plays goes
through `ACI.desk`: the record into a strip, the car and the set pieces into
`desk.sfx`, the machine's clicks through `ACI.desk.ui()`. Side B has no
master, reverb or drum kit of its own any more.

### The record

Six tracks of tape are six sections of one song, eight bars each, at 146 BPM
and felt at 73 wherever the drums play half time. At the deck's own pace one
place lasts about eight bars, which is why that tempo.

| place | section | what changes |
|---|---|---|
| 01 The Call | pad and far-apart bells in A minor, a soft pulse from bar 5 | sparse night |
| 02 The City | half-time kit, slapped bass, muted pluck, a reed tune | the groove |
| 03 The Deadline | four on the floor down the Andalusian steps, saw lead | urgent; the tunnel closes over it |
| 04 The Signal | half time, one big snare a bar, bells, a whistle on E A C | wide, moonlit |
| 05 Off-Map | no drums for six bars, then a pulse walking up F#7 | weightless, and the door to the new key |
| 06 First Light | a whole tone up (B minor), everybody in, the cold open's tune complete | the finale |

The tune it is heading for is the cold open's (E A C, then D falling through
B home to A). The Call rings two notes of it, The Signal whistles three, and
First Light plays all of it a tone up. At journey time 5.82, where the light
takes the frame, the last note lands on a B major chord; a bar later the
tape stops (`desk.tapeStop(2)`) and what is left is the sea.

The patterns use the record alphabet above. Chords, tunes and sections are
the `DRIVE` table; levels per section are in it too.

### The band follows the road

- A section changes **on a bar line**, never between. `barLine()` asks where
  the road is, and whether a border is coming.
- While the deck drives (Play), arrival at the next border is known exactly
  (`eta()`: scroll left at the cruise speed, plus the lag of the pull-away
  and of the car's spring). The band rounds that to whole bars and leans on
  the tempo, 6% at most, so the last bar ends on the border. It also counts
  the form back from the border, so the fill is always the eighth bar; a
  place with bars to spare vamps on its first two.
- The bar before a border is the hand-over: toms or a snare roll, a riser,
  the kick standing back. A cymbal marks a border driven across.
- By hand there is no schedule. The band plays at 146, predicts a border
  from the last half second of scrolling, changes section on the next bar
  line, and comes in on the half bar when the tape was jumped (the
  tracklist). Parked in a place it loops the eight bars; the second time
  round The City and The Deadline stretch out.
- Scrolled back from the end, the tape runs again where the road is.
- The picture's beat clock (`beatsNow()`) counts the felt pulse, 73.

Measured in the stepped rig over a full cruise, 3D set, 640 x 400, picture
at 20 frames a second:

| border | picture crosses, s | band's bar line, s |
|---|---|---|
| 01 to 02 | 15.45 | 15.41 |
| 02 to 03 | 28.55 | 28.50 |
| 03 to 04 | 41.65 | 41.65 |
| 04 to 05 | 54.75 | 54.75 |
| 05 to 06 | 67.95 | 67.91 |
| the tape runs out (5.82) | 84.40 | 84.35 |

The picture is sampled once a frame there (50 ms), so these agree to within
a frame. Tempo over that cruise: 139.5 to 141.2 in The Call (it is the long
place, nine bars and a pull-away), 144.4 to 148.6 everywhere else.

### The car

One engine, built once and left running under the radio switch: two saws a
hair apart and a square an octave down through a one-sided valve, a filter
the throttle opens, and a band of exhaust noise chopped by the firing. It
follows the number on the dash through a six-speed gearbox, so revs climb,
fall at a change and kick down under the turbo code. Road noise (stereo)
and wind are bands of the desk's noise reel by speed; concrete sings on the
expressway; off the map the tyres go quiet and the wind comes up; the sea
arrives with the coast and is all that is left at the end.

In the tunnel (place 2.63 to 3.03) the record loses its top through
`desk.room` and gains a long plate, and the car comes back off the tiles
through a 90 ms slap. Measured across the tunnel on the full mix: the 4 kHz
octave goes from -5 to -15 dB re 1 kHz and the 8 kHz octave from -6 to -22,
loudness rises 1.5 LU inside, and both are back by the first bar of The
Signal.

Set pieces are scored from the picture's cue sheet (`B3D.cue`), each on the
side of the frame it is on: the jet (roar plus turbines that fall most of an
octave as it goes over), thunder a second after its bolt, the helicopter
(blades slow in the ear as it peels away), the whale and its two splashes.

Passing traffic is a pass as geometry (`goBy()`): loudness as one over the
distance, pitch by the closing speed (Doppler), panned across as it goes.
**The 3D set publishes no cue for traffic**, so `traffic()` repeats the set's
own sum (the "traffic" loop in `src/drive/fx/world3d.js`: sixteen cars, each
a 900 m lap, positions pure clock and odometer) to know when a car is
alongside. If that loop changes, `traffic()` must follow. A `B3D` cue for
passes would remove the copy.

With FX off the car is silent (nothing moves) and the record plays.

### Sound is opt-in here too

- Nothing is made or played until the visitor chooses sound: the radio key,
  Play (a real press: "Sound on, hands off"), or arriving on a tape that was
  already playing. A first scroll blinks the radio key once (`acib_fmhint`).
- The radio key off is remembered (`acib_audio` = `'0'`) and beats Play and
  a flip. `acib_audio` = `'1'` means chosen this session.
- **Tap for sound.** When sound was chosen and this document may not make
  any yet (Safari and Firefox want a press on every new page: after a flip,
  after Play the Whole Tape, after a reload), the radio key says
  "Tap for sound" and the dash stays up while it does, even during a
  cruise. The first press anywhere starts the record. While the deck is
  driving, that press does not take the wheel (`AE.ask`, called from
  `grab()`); a finger that travels still does. The next press is an
  ordinary one.
- A call or Siri taking the audio away leaves the same state, not a key
  that claims On Air.
- Hidden tab: the context is suspended, the timer stopped, and both resume
  on return.

### Side B, measured

Method as above, with one addition: the page itself is played. `AudioContext`
is replaced by a stepped `OfflineAudioContext` whose `startRendering` is
hidden (so the desk takes its live path), and `performance.now` and
`requestAnimationFrame` are driven from the audio clock, so the page's own
cruise, sequencer and frame loop run in audio time. Play is pressed with a
real click and the whole film is recorded: "the record" is from that press
to the last chord, "the film" includes the sea.

| | Side B before | 3D set, as heard | flat drive, as heard |
|---|---|---|---|
| the record, integrated loudness, LUFS | -34.8 to -33.4 | -15.8 | -15.9 |
| the film, integrated loudness, LUFS | | -16.1 | -16.2 |
| true peak, dBTP | | -4.3 | -4.5 |
| crest factor, dB | | 12.9 | 13.1 |
| L/R correlation | 1.00 (mono) | 0.81 | 0.81 |
| side/mid, dB | none | -9.7 | -9.9 |
| 4 kHz octave re 1 kHz, dB | | -7 | -7 |
| 8 kHz octave re 1 kHz, dB | | -8 | -8 |
| lost through 300 Hz high-pass, LU | | -2.7 | -2.7 |
| quietest to loudest section, LU | | 4.5 | 4.8 |

Section by section, 3D set (LUFS): The Call -18.9, The City -15.7, The
Deadline -14.8, The Signal -15.6, Off-Map -17.3, First Light -14.4.

The car and the set pieces, rendered without the record through the same
desk (loudest 400 ms, K-weighted): the bed of engine, road and wind -27.8;
city traffic -26.0 typical and -23.3 for the loudest pass; the helicopter
-24.2 typical, with thunder over it reaching -19.4; in the tunnel the car
-21.4; the whale -21.9; its splash -20.9; the turbo -18.9; the horn -17.8;
the jet -16.7, the loudest thing in the film that is not the record. The
record they sit under is at -16. The constants are `LEVEL`, `SFX`, `ENG`,
`ROAD`, `WIND`, `SEA` and the foley table (`HORN` ... `REV`). The
helicopter and thunder share a stretch of road and were not separated.

Before: the old engine opened on pad and arpeggio at -42 LUFS and had no
engine.

## The flip

`src/flip/flip.js` scores the turn through the desk's key bus (`desk.uiIn`:
after the dynamics, under the ceiling and the volume knob). Leaving, that is
the page's own desk, which is playing; the record is wound down by
`desk.tapeStop(0.62)` on both sides. Arriving, the page has no desk yet and
may not be allowed one, so the flip makes its own with `ACI.desk.create()`
on a small context and closes it after 3.2 s. It does not call
`ACI.desk.open()`, which would leave the page's own `expect` and `lost`
unheard.

Measured on Side B through the page (loudest 400 ms): key down -27.5 (the
kit's `key` is -27.8), latch and spring -27.4, the clunk into the bay -23.1
(the kit's `clunk` is -23.3), motor -29; peak -6.6 dBFS alone, true peak
-5.4 dBTP over the record winding down. Before, the flip played straight to
the output at 0.16 of full scale, which would have sat about 14 dB under
this.

While a flip is in the air Side B books no new notes; a flip that comes
back (`phase: 'back'`) finds the record where it was.

## The arcade

The cabinet respects the sound choice: it makes no sound, and no audio
context, until the visitor has chosen sound for the site (`aci_audio` =
`'1'`) or pressed the cabinet's own speaker key, which is that choice for
the cabinet alone (`aci_arcade_snd`, this session; the radio is left as it
is). Until then the key shows the speaker off. Switching the radio off
silences the cabinet too.

Levels, each effect alone through the desk (loudest 400 ms, K-weighted):

| | before | now |
|---|---|---|
| coin, ring, handshake, shield, port, sign, game over | -31.2 to -24.1 | -22.8 to -21.2 |
| near miss, boost, strike | -31.2 to -27.2 | -23.6 to -23.1 |
| hit, smash, immunity spent | -20.0 to -18.3 | unchanged |
| death | -13.6 | -14.1 |
| chain dropped, initials tick | -35.8, -42.4 | -27.4, -31.0 |
| engine, engine under boost | -25.8, -19.5 | unchanged |

Rewards now sit within 2 LU of each other and of the kit's `blip` (-22.1);
the spread from the quietest reward to a hull hit was 13 dB and is 4.5.

## Not verified

Nobody has listened to any of this: every claim above is a measurement or a
code path. No real phone, Safari or Firefox was available. The
"Tap for sound" path was exercised in Chromium with an `AudioContext` that
refuses to start without a live user activation, which is the Safari and
Firefox rule as documented, not those browsers. The engine, the Doppler and
the arrangement are the things most in need of ears.

