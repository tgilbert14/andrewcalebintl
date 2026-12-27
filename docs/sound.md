# Sound — the desk (`src/shared/desk.js`)

Everything either side of the tape plays leaves through one desk. It is
inlined into both pages by `build.js` (every `src/shared/NAME.js` is), before
any page script, and exposes `ACI.desk`. It makes no AudioContext and plays
nothing until a page calls it from inside a real press.

Both sides are on it. Side A: the radio (`src/05-app.html`), the cold open's
score (`src/fx/boot.js`), the deck's knobs (`src/fx/deck.js`), the arcade
(`src/fx/arcade.js`). Side B: the record, the car and the set pieces
(`src/drive/03-app.html`). The flip between them (`src/flip/flip.js`) plays
through it too.

## Laws

1. **Four songs, and nothing else from a file.** Every other sound is
   oscillators, one reel of generated noise and two generated impulse
   responses. The unlock element on old iPhones is a blob built in memory.
   A song (`audio/`, see The songs) is asked
   for only after a sound choice, and the radio is whole without it.
2. **Deterministic.** The desk has one seeded generator (1986). The same
   record renders to the same loudness and true peak every time (to a
   thousandth of a decibel; two renders differ by under 0.004 of full scale
   at their worst sample), so a measurement means something.
3. **Sound is opt-in, and it is one radio.** Music starts only from an
   explicit sound choice: a press anywhere on the cold open (during a
   silent film too), a radio key on either side, Play the Whole Tape,
   Side B's Press Play. Side B's Auto Drive is not one, and Play silent is an
   off. `sessionStorage.aci_audio` is that choice for both sides (`'1'` on,
   `'0'` off, absent while nobody has chosen) and the listener's latest word
   wins. Nothing else may start a record; the scroll primer only resumes one.
   The rule door by door: The sound rule in `docs/immersion.md`.
4. **One level.** Records are mastered to about -16 LUFS integrated with the
   true peak under -1 dBFS. Anything that plays beside them (score, effects,
   UI) is placed against that, not against its own taste.
5. **A page says On Air only while the context is running.**

## Signal flow

```
 records ── strip ─┬─ D.music ─ room LP ─ air ─ presence ─ wow/flutter ─ stop ─┐
 (one per record)  ├─ plate A or B (records take turns)  ──────────────────────┤
                   └─ gated room ─────────────────────────────────────────────┤
 D.sfx   (page effects, arcade, the car, the score while it is developed) ────┤
 hiss    (tape floor, only while a record plays) ─────────────────────────────┤
                                                                              v
          sum (0.15) ─ HP 30 Hz ─ tape saturation ─ glue 2.5:1 ─ limiter 20:1 ─ trim (0.98)
                                                                              │
 D.tape  (a tape already mastered on this desk: the cold open) ───────────────┤   D.tap (analyser)
 D.uiIn  (the UI kit: a key press never ducks the record) ────────────────────┤   hangs off the limiter
                                                                              v
                       bass shelf ─ treble shelf ─ volume ─ ceiling (-1.5 dBFS) ─ out
```

- **Air and presence** on the records' dry path only: a +3.5 dB shelf from
  7 kHz, and +3 dB around 3.2 kHz (Q 0.8). Synths made of filtered saws
  leave a hole between the filters' corners and the hats, and that band is
  where a lead is near or far and where a small speaker is loudest.
- **Sum and trim** the bus is fed quietly (0.15) and made up afterwards
  (0.98), so a drum hit does not pull the whole mix down with it. Both are
  options of `create()` (`sum`, `trim`), and what the quiet feed buys is
  measured where it is heard, against the same records fed at 0.27 and made
  up at 0.67: a hit stands 6 to 7 dB over the bed (4 to 6 fed hot), crest
  factor is 16 dB (13 to 14), and a record's quietest and loudest sections
  are 5 to 8 LU apart (3 to 6). The compressors still work: over
  Chrome Horizon's last five blocks the chain sits 3.8 dB under its
  small-signal gain half the time, 6.2 dB a tenth of the time and 12 dB on
  the loudest hit. A record that drifts from the others is corrected with
  its own `level`, never here.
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
| `sound(on)` | tell the desk the listener's sound choice. The UI kit is silent without it, unless `sessionStorage.aci_audio` is `'1'` (see the UI kit) |
| `ui(name, {delay, dur, roll})` | play a UI sound (below), `delay` seconds from now. Returns its length in seconds, 0 if it stayed silent |
| `vol(v)` | master volume 0..1, `0.8` is 0 dB (gain is `(v/0.8)^2`, less 0.45 dB for every dB a shelf is boosted, so a boosted box does not live on the ceiling). Called bare, returns the setting. Kept in `localStorage.aci_vol` |
| `tone(bass, treble)` | each -1..1, +/- 8 dB shelves at 110 Hz and 6 kHz; pass `null` to leave one alone. Returns `[bass, treble]`. Kept in `aci_bass`, `aci_treble` |
| `offline(seconds, {rate})` | `{ctx, desk, render(cb)}`: the same desk in an OfflineAudioContext, knobs flat. For measuring, and for developing a tape ahead of time |
| `create(ctx, opts)` | the constructor itself, for a context you own. `opts.flat` ignores the knobs, `opts.out` replaces the destination, `opts.sum` and `opts.trim` replace the bus feed and its make-up |
| `freq('A#4')` | note name to Hz |

Volume and tone are in `localStorage` on purpose: they describe the listener's
speakers, not the visit. The sound choice stays in `sessionStorage`.

## The desk object

| | |
|---|---|
| `ctx`, `live`, `noise` | the context, whether it is a real one, the shared 2 s noise reel |
| `sfx` | input for effects: through the dynamics, not through the tape transport. Each page puts a bus of its own in front of it: Side A's `sfxBus` at 1.5, Side B's at 2 (`SFX`) |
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
| `strip(spb, level)` | a channel for one record (below); `level` is that record's own fader, dry and reverb sends together |
| `player(def, {block})` | reads a record and books it (below) |
| `ident(when, [hz, hz, hz], spb)` | the station ident, in the incoming record's key |
| `kit` | the UI sounds, by name: `kit.key(when)` |

### A strip

`desk.strip(secondsPerSixteenth, level)` is one record's channel: its own
sidechain bus, pad chorus, ping-pong echo on the dotted eighth, and its turn
on a plate.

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
quarter second: the sidechain is scheduled, not detected. A kick that lands
while the last duck is still letting go picks the fader up from where it has
got to, so two kicks close together do not snap back to full level between
them. Where the fader has got to is worked out in `kick()` rather than asked
of the browser (`cancelAndHoldAtTime`), which Firefox does not have.

Every voice unplugs itself from the strip when its last source stops. This
is not tidiness: see "What it costs".

### A record

A record is data. `desk.player(def)` returns `{book(t), n, total, progress(),
strip}`; the page owns the clock and calls `book(t)` once per sixteenth,
a little ahead of the audio. `book` returns false when the record is over.

```js
{ title: '"Chrome Horizon" · Vela Nova', bpm: 102, swing: 0.5,   // swing 0.5 straight .. 0.66 triplet
  level: 1,                                                        // the record's own fader (optional): how the four are held to one loudness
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

`D` is every record's last chorus: the chorus again with the lead, pad, arp
and bass each leaning in (`leadLv` 1.15, `padLv` 1.25, `arp` 1.15, `bassLv`
1.1) and bells on the tune (`shine` 0.9), so a record ends 0.5 to 0.8 LU
over its first chorus instead of level with it.

The player adds what a drummer would: in the last bar before the letter
changes, a fill replaces the back half and a riser climbs into the next
section if that one has a kick.

The spare record (it plays only when a song can not be had):

| | bpm | key | form (4 bars each) | bass / arp / lead | groove |
|---|---|---|---|---|---|
| Chrome Horizon · Vela Nova | 102 | A minor | I V V C C B D D (32 bars, 75 s) | saw / pluck / saw | four on the floor. The hook is the cold open's theme (E A C, D falling through B to A) grown into a chorus; the break plays the theme plain over the film's own F and G |

#### The songs

Four MP3s in `audio/` (190 kbit/s, each file as it was made, only its tags
removed). The list is `defs` in `ACI.desk.song` (`src/shared/desk.js`), in the
order the song list and the deck show them:

| | Song | BPM | Length |
|---|---|---|---|
| 1 | The Long Way West (remix) | 132 | 3:50 |
| 2 | Call Me From Tokyo | 136 | 3:10 |
| 3 | Nobody Turned Me Off | 135 | 3:17 |
| 4 | Leave the Summer On | 134 | 4:43 |

**The running order is a new shuffle every visit.** It never opens with a song
marked `late` (Leave the Summer On, which is still in the mix), nor with the
one the last visit opened with (`localStorage.aci_first`). All four play before
one comes round again. Both sides use the one order (`aci_song`):
**turning the tape over fades the song out and opens the other side with the
next one, from its top.** `song.next()` and `song.prev()` walk
it. The cold open, the tour and Side B's drive play whatever is on.

**The song key** (`src/shared/songs.js`, `ACI.songKeys`) stands beside the
radio's key on both sides while the radio is on, in the tour's own strip, and
as a ghost while Side B drives itself. A press plays the next song and shows
the list for four seconds, to pick by name; a mouse resting on it shows the
list and changes nothing. It never stops the tour or takes the wheel, and it
makes no click. Headphones and a phone's player skip too (Media Session).

The rule: **a song just plays.** One media element, streamed from the file's
first second to its last. It joins the desk at `tape`, after the dynamics, the
wow and the room, so only the listener's volume and tone touch it. The songs
are -14 to -15.7 LUFS as they came, near enough to need no fader.

- **Nothing sounds over it by itself.** Moving down the page is silent (no
  spool, tuner blip or channel hiss), the numbers station waits, and Side B's
  car, road and sea stay shut. A key somebody presses still clicks.
- **The tour and hands-free.** `ACI.desk.hush(true)` shuts the key and effects
  buses for the length of the tour.
- **Off and on** goes on from where it was. Picking a song starts it from the
  top; the one that was on fades for 90 ms first, so changing never clicks.
- **Turning the tape over.** The song fades as the tape leaves the deck
  (`song.turn`), the next one in the running order is stored, and the other
  side opens with it from its top as soon as its script runs, under the flip.
  The flip makes no noises of its own while a song is on.
- **When one is fetched.** `song.load()`, from a sound door or the radio going
  on. Never before a sound choice, and only the song that is wanted. If it
  can not be had, Chrome Horizon, the spare, plays once on Side A and the next
  song is tried; on Side B the band takes over.
- **The picture follows it.** `grid` holds the time of every sixteenth beat,
  measured from the audio; `song.tick()` reads the element's clock and gives
  the next sixteenth, so the tour cuts on the song's real beats and turns the
  tape over on a phrase. Side B's cruise takes eight bars to a place
  (`songSecs`) and `paced()` trims the car's speed so borders fall on phrase
  lines. A new file needs a new grid.
- `node build.js --check` allows these files by name (`SONG_FILES`), and holds
  each to 7000 KB.

A record plays its whole form once and the station puts the next one on at
the following sixteenth, under the ident. Titles and artists are fictional.

## The UI kit

`ACI.desk.ui(name)`. Silent unless the listener has chosen sound and the
context is running (or is being woken by the very press that asked). It does
not need the radio's scheduler and it does not duck the record.

"Has chosen sound" is what the page told `sound()`, or
`sessionStorage.aci_audio === '1'`, the key both sides keep and only a sound
door writes. The second half is there for one press: the cold open's
press stores the choice and wakes the desk, but says nothing to
`sound()` until it hands over to the radio seconds later, and the Play key's
own press has to be heard before that. `'0'`, or no key at all, is silence.
Two consequences. After a reload with `'1'` stored, a kit sound can play as
soon as anything has woken the desk, before the radio itself is back: that
is the listener's own choice, and the page resumes the record on the same
kind of press. And where `sessionStorage` cannot be read, the stored half
says nothing: the kit is silent until the page tells `sound()`, so the cold
open's own press goes unheard.

| name | what | where Side A uses it |
|---|---|---|
| `key` | a transport key | deck Prev/Next/record buttons, every remote key but Play the Whole Tape (delegated); on Side B the dash keys but the radio's, and the Play key when it stops the tape |
| `clunk` | the cassette door, the head carriage | deck Play and Stop |
| `blip` | the tuner landing on a channel | channel changes, the deck's dial finding a station |
| `page` | a teletext page | teletext |
| `tick` | the lightest touch | knob detents on the deck, Side B's counter crossing into the next place |
| `ff` / `rew` | tape spooling, `{dur}` seconds, ends in a key | flights between channels, down / up the page |
| `eject` | the door spring and the clunk | the contact card download |
| `on` / `off` | the relay and the tube | the FM chip |
| `play` | Play going down: the key bottoming, the latch, and with `{roll: true}` the transport taking up the slack | the Play key (`answer()` in `src/shared/playkey.js`), both sides. With the transport: The intro's press and Turn sound on at the cold open, `#heroPlay`, Side B's `#playCue`. Without it: `#playMini`, the Remote's Play the Whole Tape and `P` |
| `desk.ident()` | three notes of the incoming record | every change of record |

Measured alone through the desk: peaks at -3 to -12 dBFS (the tick at -21),
and the loudest 400 ms of each reads -18.9 to -21.6 LUFS, 4 to 7 LU under a
record's chorus (the tick -41). `play` is not in those ranges: it is placed
7 dB lower on purpose and has its own section below.

Alone is not how they are heard. Over Chrome Horizon, a press every 0.37 s
through a verse and a chorus, the loudest 30 ms after each press against the
record's 95th percentile over the 1.5 s before it:

| | 1.2 to 4.5 kHz, verse / chorus | 80 to 400 Hz, verse / chorus |
|---|---|---|
| `key` | +5.4 / +3.7 dB | +2.2 / +2.3 |
| `blip`, `page` | +8.2 to +8.9 / +6.4 to +7.0 | nothing |
| `clunk`, `eject`, `on`, `off` | nothing | +3.1 to +3.7 / +3.6 to +4.0 |
| `ff`, `rew` | under 1 dB: a texture, heard as the record thinning | nothing |
| `tick` | nothing | nothing |

The key is the one that has to be heard on every press and has 50 ms to do
it in, which is why it is the hottest sound in the kit. The tick adds
nothing measurable over a record; it is for a knob turned with the radio
off. The kit plays after the dynamics, so these figures do not move with
how hard the record is working the compressors.

### Play

`ui('play', {roll: true})` is the Play key going down, three sounds in
0.6 s. `{roll: false}`, or no option, stops after the second and returns
0.1.

One caller, one sound a press. Only the key component asks for it: `answer()`
in `src/shared/playkey.js`, on a zero-delay timer after the click, so the
page's own handler has opened the desk first. At the cold open the gate
takes every press in capture on the window, so the click that reaches the
key is one the gate sends it (`answer()` in `src/fx/boot.js`), whether the
door was the key itself, a press on the picture, Enter or Space; the gate
does not call the desk for it. The delegated key click on each side leaves
these presses alone: Side A's `.rc-key` handler skips a `.pk` and a
`data-pk-echo` button, and Side B's skips `#playCue` unless the deck is
driving, where the press stops the tape and is a `key` like any other.

At the cold open the press is heard twice over: the kit's `play` on the
press, and the score's own `press` cue (two ticks and a thump falling from
190 to 90 Hz) at the film's time zero. With the score ready the film rolls
on the press and the two land together. A film that waits for its score
(`HOLD` in `src/fx/boot.js`) hears the kit first, and a score that joins a
rolling film comes in on a beat, past its own press.

Rendered alone from the built page through the offline desk at 48 kHz:

| part | at | made of | peak | loudest 20 ms | the same through a 300 Hz high-pass |
|---|---|---|---|---|---|
| the key bottoming | 0 ms | a sine thump falling 120 to 55 Hz, a knock two octaves up (480 to 210 Hz), 10 ms of noise at 2.5 kHz | -9.1 dBFS | -18.9 dB | -23.1 |
| the latch | 70 ms | 8 ms of noise at 4 kHz | -15.8 | -31.3 | -31.6 |
| the transport (`roll`) | 90 to 600 ms | a saw climbing 40 to 110 Hz and noise, both under a 700 Hz low-pass, swelling to 0.42 s and out by 0.6; the gated room behind it, 11 dB under, the only room in the kit | -20.3 | -28.2 | -33.3 |

The whole press: loudest 400 ms -26.8 LUFS with the transport, -28.3
without; over -60 dB for 0.87 s with it (the room's tail) and 0.12 s
without.

Where it sits. The first full hit of a record reads -11.0 to -12.2 dB over
its loudest 20 ms (the four synthesized records this was measured on) and the first hit of the score -11.9
(FULL) and -12.1 (BLUE): the bottoming is 7 to 8 dB under a record's first
hit and 7 under the score's. It is 7 dB under the kit's own key and clunk
(-12.3 and -11.7). Play is pressed into silence and what it starts is its
answer, so it is the one sound in the kit that does not have to win against
a chorus.

On a phone, with a 4th-order high-pass at 300 Hz standing in for the
speaker, the bottoming keeps -23.1 dB of its -18.9 (4.2 dB lost; the key
loses 5.9, the clunk 13.7). Three quarters of its energy is the thump at 60
to 120 Hz, 15% is the knock at 300 to 700 Hz, 1% the tick. The latch is all
above 300 Hz. The transport loses 5.1 dB: 32% of it is above 300 Hz.

Against a record that is already playing (a later press, the radio on), the
press's loudest 30 ms over the record's median 30 ms, by section across the
four records:

| | 80 to 400 Hz | 1.2 to 4.5 kHz | all of it |
|---|---|---|---|
| intros | +5.2 to +8.9 dB | +10.5 to +11.5 | +0.8 to +7.6 |
| verses | +2.8 to +5.2 | +5.6 to +7.3 | -1.4 to +3.0 |
| choruses | +1.8 to +3.9 | -1.5 to +4.3 | -2.5 to -0.6 |

In its own two bands it stands over the bed everywhere but one chorus's
upper band (Chrome Horizon's); taken whole it is level with a verse and
under a chorus. It does not stand over a record's own hits: pressed every
0.37 s through a verse or a chorus it lifts the record's loudest 30 ms by
under 2 dB in either band (+3.6 to +8.0 in an intro). The key is the sound
for that job.

Its noise is its own. Every other kit sound, like every drum, starts
somewhere in the noise reel that the desk's generator picks, so one press
of a key moves which stretch of noise every later drum gets. `play` puts
the generator aside while it is made and uses three fixed places in the
reel, because it is the one sound that always comes just before the score
or a record. Measured: 40 presses on one desk are the same press (peak
-9.3 to -9.1 dBFS, every other figure equal to 0.1 dB), and the cold open
taken through the page's own code with and without the press is the same
take from one second after the press to the hand-off, the arrival included
(the difference is at or under -96 dB in every quarter second, both cuts;
the FULL cut's arrival reads -1.09 dBTP both ways). Drawing from the
generator like the rest of the kit, the press moves that arrival to
-0.72 dBTP, over the house's -1.

Landing on what it starts (the page's own code in audio time, 48 kHz, a
real click, the call on a zero-delay timer after it):

| press | true peak of the first 1.2 s, with / without the press | the worst the press could do anywhere in the first 1.5 s |
|---|---|---|
| Play the Whole Tape, from `#heroPlay` (ident, record at 0.25 s) | -6.16 / -6.81 dBTP | -2.99, on a hit of the record |
| Side B's Press Play | -9.20 / -9.37 | -4.15 |
| The intro's press, FULL cut | -7.25 / -8.46 | -3.17, on the score's first hit |
| The intro's press, BLUE cut | -6.08 / -6.07 | -1.50, only if it fell on the slam 1.3 s later |

The last column slides the press, a millisecond at a time, across the take
without it and adds the two under the ceiling's own curve, which is what
the desk does (checked against the real takes: the same peaks to 0.01 dB
on Side A, within 0.2 dB on Side B, where the car starts under the press).
The rows are the full press. `#playMini` and the Remote's Play the Whole
Tape start the same tour on the press without the transport (the bottoming
and the latch, `roll` false).

The first press is heard. In Chromium with its default autoplay policy, a
fresh context made by the press itself, a real click, tap or key, and the
call made on a zero-delay timer after the page's own handler:

| door | what the timer found | result |
|---|---|---|
| The intro's press (`/?gl=0`, `gl=1`; mouse, touch at 390x844 and 360x640, Enter, Space, and the late "Turn sound on") | context running, `sound()` not yet told, `aci_audio` `'1'` | 0.6, on the kit bus and the only thing at the destination for its first 85 ms (the kit bus times 1.000, -120 dB left over) |
| Play the Whole Tape, from `#heroPlay` (mouse, touch, Enter; 1440x900 to 844x390) | running, `sound(true)` told | 0.6; the ident is already sounding under it |
| Side B's Press Play (mouse, touch, Space) | running, told | 0.6 |
| any of them with a context that starts suspended and takes 300 ms to resume (the Safari and Firefox behaviour, emulated) | suspended, woken 10 to 20 ms ago | 0.6; the press sounds in the first 5 ms the context runs |
| Play silent, Skip, Side B's Auto Drive | no desk | 0, nothing made |
| a module waking the desk with no sound choice, or after `'0'` | running, not told, key absent or `'0'` | 0, kit bus silent |
| 200 ms after the radio is switched off, context still running | not told, `'0'` | 0 |

The call in those runs was made by the test, standing in for the key
script. On the pages as built the key script makes it. Each door pressed
with a real click or key in headless Chromium under the default autoplay
policy (`?gl=0`), with the desk's `ui` logged: the intro's press by a click on
the key, a click on the picture and Enter, the late Turn sound on,
`#heroPlay` and Side B's `#playCue` each asked for `play` with the transport
and got 0.6; `#playMini`, the Remote's Play the Whole Tape and `P` asked for
it without and got 0.1, and no `key` beside it. Play silent, Skip, the film
rolling by itself and Auto Drive asked for nothing that sounded.

From a click or tap to the timer was 90 to 350 ms on this machine (software
rendering, a shared CPU), and 570 ms for a press made with the cold open's
film already rolling: nearly all of it the page's own first-press work in
the click (the context and the desk are built there). The sound starts 5 ms
of audio time after the call. That lag is the house's, not the kit's, and
it was not measured on real hardware.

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
  25 ms interval drives the render. The two ways agree: with the bus fed
  at 0.27 and made up at 0.67, the first 38 s of Chrome Horizon read
  -16.7 LUFS through the page and -16.7 LUFS from the isolated render, and
  the station changed records by itself at 75.28 s (the form is 75.29 s).
  That comparison was made at that feed only. The effects tables below were
  made this way.

### Records (whole form, 48 kHz)

| | Chrome Horizon | Customs After Dark | Tradewind Runner | Open Water Drive |
|---|---|---|---|---|
| integrated loudness, LUFS | -15.5 | -15.7 | -15.6 | -15.9 |
| true peak, dBTP | -1.6 | -1.8 | -1.5 | -1.5 |
| crest factor, dB | 16.0 | 15.9 | 16.3 | 16.8 |
| L/R correlation | 0.85 | 0.84 | 0.87 | 0.78 |
| side/mid, dB | -10.9 | -10.6 | -11.4 | -9.1 |
| 4 kHz octave re 1 kHz, dB | -4.0 | -7.6 | -6.9 | -7.4 |
| 8 kHz octave re 1 kHz, dB | -6.9 | -8.5 | -6.7 | -5.7 |
| share of energy at 2 to 5 kHz | 7.0% | 4.1% | 4.8% | 3.3% |
| lost through 300 Hz high-pass, LU | -2.3 | -2.4 | -2.1 | -1.7 |
| first chorus, hits over the bed, dB | +6.4 | +6.0 | +6.8 | +7.2 |
| quietest to loudest section, LU | 7.6 | 4.9 | 6.5 | 7.8 |
| last chorus over the first, LU | +0.75 | +0.78 | +0.52 | +0.77 |
| bars before it repeats | 32 | 28 | 32 | 28 |

The four sit within 0.5 LU of each other. "Hits over the bed" is the 99th
percentile of 20 ms windows over their median across the first chorus: how
far a drum stands out of the mix (fed at 0.27 and made up at 0.67, the same
four read +4.1 to +5.9 dB). Tradewind Runner carries `level: 0.92`, because
at 1 it reads 0.4 LU hotter than the others.

Drums, one hit each: the kick keeps 18% of its energy above 300 Hz
(-7.4 dB). The snare's gated tail sits 12 to 17 dB under the hit for 300 ms
and is 34 dB down 80 ms later.

### Side A's effects, over a record

Everything on `D.sfx` shares the compressors with the music, so a figure
measured alone is not where an effect sits: under a chorus the chain is
3.8 dB down half the time (see Sum and trim), and the effect goes down with
it. These were therefore measured twice: alone, and over Chrome Horizon.

Each set piece from the SFX section of `src/05-app.html`, rendered through
the desk (loudest 400 ms, K-weighted), and what it adds to the momentary
loudness of the record at that moment:

| | alone, LUFS | over a verse | over a chorus |
|---|---|---|---|
| the cheat's thump | -19.7 | +2.1 LU | +1.0 |
| the horn | -15.9 | +3.3 | +2.5 |
| Press Rec's tone | -16.0 | +5.7 (on a bar where the verse is at -21) | +2.7 |
| the drive-by | -16.0 | +5.1 (on a bar at -20) | +2.5 |

The horn, the tone and the drive-by are set level with a record. Set 3 to
5 dB hotter (-11.3, -12.0, -13.0 alone) they lift a verse 6 to 9 LU and are
the loudest things on the page.

Through the page's own code, in the stepped rig, each event against the
record it landed on (momentary loudness before, and the most in the 2.5 s
after):

| | verse | chorus |
|---|---|---|
| a channel change (static and the tuner's blip) | +2.1 LU, +8.5 dB at 1.2 to 4.5 kHz | +0.5 LU, +6.9 dB |
| the cheat code (thump, static, horn, drive-by) | +3.9 LU | +2.2 LU |
| Press Rec (dial tones and the tone) | +3.3 LU | +1.9 LU |
| the numbers station | | -0.8 LU: it ducks the record and talks under it |

A channel change barely moves the loudness and is plainly there in its own
band, which is what an effect over music should do.

### The cold open

The score's own fader is `mix.gain.value` in `build()` (`src/fx/boot.js`),
0.84, and the finished reel plays back at unity (`LEVEL = 1`) on the desk's
tape input. The FULL cut (7.36 s) through the page at that setting:

| | FULL cut |
|---|---|
| the bed before the slam | -24.3 dB |
| the slam over that bed | +15.5 dB |
| last two beats before arrival, momentary LUFS | -15.6 |
| the record 2 to 5 s after arrival, LUFS | -14.7 |
| step across the hand-off | 0.9 LU |
| true peak of score plus record at arrival | -1.1 dBTP |

The BLUE cut (3.63 s) has no table at this setting. What is measured of it
is its first hit and its first 1.2 s under the Play key's press (Play,
above).

The arrival itself (the last hit of the film and the record's first
downbeat together) is meant to be the loudest moment, and it is what the
ceiling is for.

The score is developed through the same bus as everything else, so its
level moves with `sum` and `trim` as well as with its own fader.

The film's dynamics are written by one fader on the music (`mus` in
`build()`): 40% under the machine noises, 5% for the tenth of a second
before the slam, back to 60% in 0.9 s and to full by the time the tape
plays. Machine noises are placed against the music stem by the `FOLEY`
table.

### A skip

Measured with the bus fed at 0.27 and made up at 0.67. The cut is made on
the strip, before the bus, so the feed is not part of it.

Chrome Horizon's chorus cut at 8.000 s with nothing after it, relative to
the second before: -15 dB at 60 to 100 ms, -28 dB at 100 to 180 ms, -53 dB
at 180 to 300 ms (the next record's first beat lands at 180 ms), silence by
600 ms.

Through the page's own scheduler, Next pressed at 8.0 s (A minor to
D minor): the old record's E4 is 24 dB under its level before the skip
across the first second and 39 dB under across the next, while the new
record's F4 plays 24 dB above it. Left to ring at its level, that E4
beside the F4 would be a held minor second.

Two skips inside two seconds leave the third record dry for about a
second, because its plate is still being emptied. That is the right way
round.

### Knobs at maximum

Worked from the flat bounce of Chrome Horizon (the ceiling is a known curve,
so it can be undone, the shelves and the volume law applied, and put back).
At any setting no sample leaves above -1.5 dBFS: that is the ceiling.
Between samples a reconstruction filter can read higher:

| | true peak, dBTP |
|---|---|
| as mastered (volume at 8, tone flat) | -1.6 |
| volume 100% | +0.3 |
| volume 100%, bass +8 | -0.8 |
| volume 100%, treble +8 | +2.0 |
| volume 100%, bass +8, treble +8 | -0.1 |

The last fifth of the volume knob is past 0 dB on purpose (a box turned all the
way up leans into its shoulder); what it costs is these inter-sample
readings, not clipped samples.

### What it costs

Rendering a whole record offline takes 11 to 16% of its own length on one
shared core of the build container, of which the empty desk is about 7 and
the two reverbs about half of that. Two things keep it there:

- **Dead notes are unplugged.** A finished voice stays wired to the mix
  until the garbage collector finds it, and the browser walks every wire on
  every 128-sample block. Left wired, the same record costs 43%. If you add
  a voice to a strip, patch it in with `plug()` and end it with
  `over(lastSource)`.
- **Filter sweeps are k-rate.** Coefficients once a block instead of once a
  sample.

In the stepped rig (page and rig overhead included), 40 s of Chrome Horizon
take 12.5 to 13.4 s of wall clock.

On a busy four-core container (load average 6 to 9, so not comparable with
the percentages above), Customs After Dark, 84 s, three runs: 28 to 40 s.
The presence filter, the last chorus and the per-record fader cost nothing
that shows above the noise between runs (34 to 39 s without them).

Not measured on a real phone. If a low-end Android stutters, the first thing
to shorten is the plate impulse (1.8 s), then the pad (eight saws a chord).
Neither has been cut: nothing here can show that the difference would not
be heard.

## Putting a page on the desk

What a page that plays sound has to do. Side B (`src/drive/03-app.html`,
`buildAudio`) is the worked example:

1. Take the context and the master from `ACI.desk.open({expect, lost})`;
   `lost` is where the page's own handling of an interruption goes. Call
   `ACI.desk.wake()` in the press that starts sound and `ACI.desk.sound(on)`
   when the listener's choice (`aci_audio`) changes.
2. A record: either describe it as a record (above) and let
   `desk.player()` book it, or keep a sequencer of its own and send its
   voices to a `desk.strip(spb)`: `strip.drums` for drums, `strip.pump` for
   everything the kick should duck. Side B does the second.
3. A room on the record (Side B's tunnel) is `desk.room`: sweep
   `desk.room.frequency`.
4. Engine, tyres, wind, horn: `desk.sfx`, through a bus of the page's own.
   Check their level against the record; `sfx` at unity is hot.
5. The flip: `desk.tapeStop(0.62)` going out, `desk.tapeBack()` coming back.
6. Interface sounds: `ACI.desk.ui('key')` and friends, so both sides click
   alike.
7. Knobs: `ACI.desk.vol()` and `tone()` persist for both sides.
8. Render it with `ACI.desk.offline()` and hold it to the same table:
   -16 LUFS, true peak under -1 dBTP, within 1.5 LU of Side A's records.

## Side B

Night Drive is one record and a band that watches the road
(`src/drive/03-app.html`, "NIGHT DRIVE FM"). Everything it plays goes
through `ACI.desk`: the record into a strip, the car and the set pieces into
`desk.sfx`, the machine's clicks through `ACI.desk.ui()`. Side B has no
master, reverb or drum kit of its own.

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
hair apart, a saw and a triangle an octave up and a little square an octave
down, through a one-sided valve, a filter the throttle opens, an 8 dB cut
below 150 Hz, and a band of exhaust noise chopped by the firing. Most of
its energy is between 200 Hz and 1 kHz on purpose: a phone has nothing
under 200, and what is down there only leans on the desk's compressors. It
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
  Press Play (a real press on the Play key: "Sound on, hands off"), or
  arriving on a tape that was already playing. Auto Drive is not a sound
  choice, and neither is the Play that Showtime presses on arrival, which is
  not a real press. A first scroll blinks the radio key once
  (`acib_fmhint`).
- Press Play is the listener's latest word: it brings the radio in even
  after an earlier off. With the radio already playing it starts the drive
  and nothing else, and the key says so (`On air`, where it said
  `Sound on`).
- It is the same radio as Side A's and the same stored choice
  (`aci_audio`: `'1'` on, `'0'` off). The listener's latest word wins, on
  whichever side it was said; a page that was away reads the key again when
  it comes back.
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

| | 3D set, as heard |
|---|---|
| the record, integrated loudness, LUFS | -15.5 |
| the film, integrated loudness, LUFS | -15.9 |
| true peak, dBTP | -1.55 |
| crest factor, dB | 15.7 |
| L/R correlation | 0.83 |
| side/mid, dB | -10.4 |
| 4 kHz octave re 1 kHz, dB | -5 |
| 8 kHz octave re 1 kHz, dB | -7 |
| lost through 300 Hz high-pass, LU | -2.2 |
| quietest to loudest section, LU | 5.5 |

That is within 0.4 LU of every record on Side A. The flat drive (FX off)
was played with the bus fed at 0.27 and made up at 0.67 only: there it read
within 0.2 LU of the 3D set on every row.

Section by section, 3D set (LUFS): The Call -19.3, The City -15.3, The
Deadline -14.1, The Signal -15.8, Off-Map -17.9, First Light -13.8.

The car and the set pieces, played through the page without the record
(the record's fader pulled down, nothing pressed; loudest 400 ms,
K-weighted). The bed of engine, road and wind, median by place: The Call
-24.2, The City -23.4, The Deadline -22.2, The Signal -24.3, Off-Map -24.7.
Through a 300 Hz high-pass, which is a phone speaker, The City reads -25.4
and The Deadline -24.0, and 6% of the bed's energy is under 60 Hz. City
traffic reaches -21.2 on its loudest pass; thunder over the helicopter
-18.6; in the tunnel the car -20.6; the whale -22.1; its splash -21.2; the
jet -17.5. The turbo needs a press and was measured on the car alone,
rendered along the same drive: -16.3, which makes it the loudest thing in
the film that is not the record. The horn (a press too) was measured at
the 0.27 feed only: -17.8. The record they sit under is at
-15.5. The constants are `LEVEL`, `SFX`, `ENG`, `ROAD`, `WIND`, `SEA` and
the foley table (`HORN` ... `REV`). The helicopter and thunder share a
stretch of road and were not separated.

## The flip

`src/flip/flip.js` scores the turn through the desk's key bus (`desk.uiIn`:
after the dynamics, under the ceiling and the volume knob). Leaving, that is
the page's own desk, which is playing; the record is wound down by
`desk.tapeStop(0.62)` on both sides. Arriving, the page has no desk yet and
may not be allowed one, so the flip makes its own with `ACI.desk.create()`
on a small context and closes it after 3.2 s. It does not call
`ACI.desk.open()`, which would leave the page's own `expect` and `lost`
unheard. Its own fader into the key bus is `LEVEL` in `src/flip/flip.js`
(1.15), set so that the clunk into the bay lands where the kit's does.

Measured on Side B through the page with the key bus at 0.9 (loudest
400 ms): key down -27.5, latch and spring -27.4, the clunk into the bay
-23.1, motor -29; peak -6.6 dBFS alone, true peak -5.4 dBTP over the record
winding down. The key bus stands at 1.1, and the path from it to the
ceiling is a wire at these levels, so each of those is 1.7 dB higher as
shipped (-25.8, -25.7, -21.4, -27.3, peak -4.9 dBFS); that is arithmetic,
not a new render. The flip's clunk matches the kit's (-21.6). Its key down
is 4 dB under the kit's `key` (-21.6): the kit's has to be heard over a
record at full level, the flip's plays as the record winds down.

While a flip is in the air Side B books no new notes; a flip that comes
back (`phase: 'back'`) finds the record where it was.

## The arcade

The cabinet respects the sound choice: it makes no sound, and no audio
context, until the visitor has chosen sound for the site (`aci_audio` =
`'1'`) or pressed the cabinet's own speaker key, which is that choice for
the cabinet alone (`aci_arcade_snd`, this session; the radio is left as it
is). Until then the key shows the speaker off. Switching the radio off
silences the cabinet too.

Levels, from a copy of the cabinet's sound code with its level numbers as
shipped, rendered through the desk: each effect alone (loudest 400 ms,
K-weighted), and over Chrome Horizon from its first chorus (the most a
100 ms window gains in the effect's own band, and what the effect adds to
the momentary loudness):

| | alone, LUFS | over a chorus |
|---|---|---|
| coin, ring, handshake, shield, port, sign, game over | -24.6 to -23.0 | +3.5 to +8.2 dB in band, under +0.7 LU |
| near miss, boost, strike | -25.4 to -24.9 | +2.6, +5.7, +2.6 dB in band, under +0.7 LU |
| hit, smash | -17.4, -17.2 | +1.2, +1.4 LU |
| immunity spent | -21.8 | +9 dB at 4.5 to 10 kHz, +0.6 LU |
| death | -13.7 | +4.7 LU |
| chain dropped, initials tick | -29.2, -32.8 | +3.6 dB at 150 to 400 Hz; the tick +1.0 dB |
| engine, engine under boost | -26.6, -20.9 | +1.3 dB at 150 to 400 Hz; +10 dB at 4.5 to 10 kHz |

The spread from the quietest reward to a hull hit is 7.2 dB. Over a record
the rewards stand 3.5 to 8 dB out of the music in their own band. The death
is the one thing here that jumps: louder than a chorus.

The engine's lowest oscillator is a square at the saws' own pitch (55 Hz,
0.2) and not an octave below it. Down there, at twice the level, 46% of the
engine's energy sits under 60 Hz (33% under boost), where no laptop or
phone plays and the compressors still pay for it; at the saws' pitch none
does, and the engine reads 1.0 dB louder alone (0.3 under boost).

## The transmission

`src/shared/tx.js` and `tx.css`, on both sides. The station has one picture: the video for "Nobody Turned Me Off" (`video/nobody-turned-me-off.mp4`, 720p, about 25 MB, declared in `VIDEO_FILES` in `build.js` and held to `VIDEO_KB`). It is the second and last kind of file a page may send for, and only on a press.

- The tag (`.tx-tag`) shows while that song is the one on and the radio is playing (`ACI.desk.song.on()` and `.at()`, read every 700 ms), placed above the row the radio's key stands in, and above Side B's rail. It is a small set of its own: a canvas that tunes in through static and then draws the song's two voices (blue and pink) swelling on the beat (134.78 BPM, from `song.pos()`), beside the words Incoming Signal and then Watch the Video. A phone gets the set alone, with a play mark and LIVE under it.
- A press on the tag while Side A's tour is running stops the tour and is let through (`hand()` in `src/fx/show.js`); any other press there is still only "enough".
- The big set grows out of whatever was pressed (`transform-origin` from the key's place).
- A press, or any `[data-tx]` button (Side B's end card has one, hidden until the script runs), opens the set: static on a canvas until the video is playing, then the video under scan lines.
- The video carries its own sound through its own element, not through the desk. The radio is switched off by a click on its own key first, and switched back on the same way afterwards if it was on, so each side's radio keeps its own state.
- It ends by itself when the video does, or on Esc, or on Back to the Tape: the set collapses to a line and a dot. With reduced motion it simply goes.
- `ACI.tx.open()` and `ACI.tx.close()` are there for the console.

## Not verified

Nobody has listened to any of this: every claim above is a measurement or a
code path. No real phone, Safari or Firefox was available. The
"Tap for sound" path was exercised in Chromium with an `AudioContext` that
refuses to start without a live user activation, which is the Safari and
Firefox rule as documented, not those browsers. The engine, the Doppler and
the arrangement are the things most in need of ears, and after them: whether
the records breathe too much or too little with the bus fed at 0.15,
whether the key click is right or sharp on a laptop, and whether the car is
there on a phone speaker. `play` was never heard either: whether three
sounds read as one key going down, whether 7 dB under a record's hit is a
satisfying press or a timid one, and whether the transport is there at all
on a laptop are for ears, and so is whether the kit's `play` and the
score's own press cue, sounding together at the start of a film somebody
chose to hear, read as one press. Its first-press proof is Chromium only.
The kick's sidechain takes a path in Firefox that no test here ran in
Firefox; it is plain arithmetic on the gain's own schedule and uses nothing
Firefox lacks.

