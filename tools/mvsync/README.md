# mvsync: making a music video land on the song

Development only; nothing here ships with the site. This is the method for matching
generated video to a song's beat and words. Use it for every music video, before the
first clip is generated. `PROMPTING.md` is the craft guide for the prompt itself;
`PLAYBOOK.md` is the research behind the method.

## Why it exists

The first video ("Nobody Turned Me Off") was timed by eye, clip by clip. Measured afterwards:

- The song does not hold one tempo: 134.78 BPM at the start, about 135.6 to 135.9 from 1:40.
  A fixed-tempo grid is a quarter of a second late by the final chorus.
- Movement landed on the beat no more often than chance (29% against 28%).
- Voice-wave height barely followed how loud the singing was.

A video model cannot hear the song, and seconds written in a prompt come back a few tenths of a
second off at best. So: measure
the song and its words, plan only on what was measured, ask the model for a believable person
doing the right moves in the right order, place the moves afterwards, draw the voice waves from
the vocal, and check with ears before anyone watches.

## The rules

1. Never do tempo arithmetic. Use the measured beat times in the timing map.
2. Every shot is a whole number of bars and cuts one frame before a downbeat.
3. A visual hit goes 0 to 2 frames early, never more than 1 frame late.
4. A hit is the arrival of a move, not a snap. Each move has a preparation, eases in, arrives on
   the word and settles; before it the performer is calm, alive and breathing, never frozen.
   Three to five moves per 10 s clip. Two hits closer than half a second are one gesture (a
   double nod). No sway, bounce or other time-keeping. Wording: `PROMPTING.md`.
5. The camera changes direction only where the song changes section.
6. Voice waves, light pulses and any looping animation are driven from the map and the vocal
   stem, not by hand and not by a fixed frame count. Every clip gets voice waves, tests included.
7. Save the biggest visual change for the song's biggest moment.
8. A hit may only sit on a verified word or a measured beat. A plan that has not passed
   `words.py audit` is not generated.
9. Timing is fixed by easing the calm stretches. Never cut a take into pieces, hold a frame,
   blend frames or replay a move. A take that lacks a planned move is a failed take.
10. Draft on the cheap model. The full model only gets a prompt whose draft passed.

## The steps

Run everything from this folder.

```bash
pip install numpy scipy librosa soundfile opencv-python-headless torch silero-vad onnxruntime
```

1. **Audio.** Strip tags and convert:
   `ffmpeg -i song.mp3 -map_metadata -1 -ac 2 -ar 44100 work/song.wav`.
   Separate the stems (lead vocal, answering vocal, or one stereo vocal stem). The words step and
   the voice waves need them.
2. **Timing map.** `python scripts/build_map.py work/song.wav work/map.json --lead work/lead.wav --answer work/answer.wav`
3. **Words (mandatory).** Get `work/words_raw.json` from a speech model run on the vocal stem
   (procedure in the `words.py` docstring), then
   `python scripts/words.py snap work/map.json work/words_raw.json --lead work/lead.wav --answer work/answer.wav`
   (add `--lyrics lyrics.txt` when there is a lyric sheet). It snaps each word to a real vocal
   onset, marks it verified or not, and lists sung stretches the speech model skipped.
4. **Shot plan.** `python scripts/plan_shots.py work/map.json work/plan.json --max-clip 12 --handle-beats 2`
   for bars, cut points and handles. Choose the hits yourself from
   `python scripts/words.py hits work/map.json --bars 31-36`: verified accent points and measured
   beats only. Write them as `{"t0": <song second of clip 0>, "hits": [{"t": 4.591, "claim": "word", "word": "off"}, {"t": 3.702, "claim": "beat"}]}`.
5. **Audit.** `python scripts/words.py audit work/map.json --plan shot.json` must exit 0.
6. **Prompt** per `PROMPTING.md`, including its pre-flight checklist.
7. **Generate** drafts on the cheap model (two prompt approaches: prose, and a coarse timeline
   from the plan; then more takes of the better).
8. **First look.** `python scripts/conform.py take.mp4 --hits <clip seconds> --in <handle> --out <handle + shot length>`
   shows how far a single slip gets. It scores sudden stops, so do not use it to choose between
   takes and do not use its retime.
9. **Retime.**
   `python scripts/retime_moves.py take.mp4 --track line --hits 3.702:arrive,4.591:nod,5.032:nod --in <handle> --out <handle + shot length> --allow-surplus --write shot_NN.mp4`
   (`--track line` follows the helmet's screen line and is the one to use for head turns and nods;
   plain optical flow under-reads a turning round helmet and missed whole moves.)
   Exit 2 (`FAILED TAKE`, a hit has no move) or 1 (`REJECT`, needs too much speed change):
   use another take or regenerate.
10. **Voice waves.**
    `python scripts/voice_wave.py shot_NN.mp4 shot_NN_wave.mp4 --song-start <song second of the shot's first frame> --vocals vocals-stereo.wav --map work/map.json --overrides songs/<song>.wave-overrides.json --mux work/song.wav`
    Draw them after the retime. Exit 2 means a check failed.
11. **Other reactive layers** (light pulses) from `envelopes` and `hit_points` in the map.
12. **Check.** `python scripts/video_features.py cut.mp4 work/vfeat.npz`, then
    `python scripts/check_video.py work/map.json work/vfeat.npz work/report.json` and
    `python scripts/render_check.py work/map.json cut.mp4 work/song.wav work/preview.mp4 --vfeat work/vfeat.npz`.
    Watch the preview with sound. Stills are not a check.

## Pass marks

- Audit: every hit within 80 ms of a verified word or measured beat.
- Take: every planned hit has a move of the right type; nod down 6 to 8 frames, never under 5;
  no fast move out of stillness; calm stretches visibly alive (full table in `PROMPTING.md`).
- Retime: every hit 0 to 2 frames early, never more than 1 late; speed 0.85 to 1.18 inside a
  move; smoothness ratio 1.5 or less.
- Waves: line found on every frame; a wave on 98% or more of sung time; lag within one frame;
  answer shouts in the answer colour and big.
- Cut: a visual change within one beat of every section start; every hard cut within 2 frames of
  a downbeat.

Self-tests: `python scripts/words.py selftest`, `python scripts/selftest_retime.py` (about two
minutes), `python scripts/selftest_conform.py`.

## What is not proven yet

- **The first real test failed** (one 10 s clip of the first chorus, full model). The owner's
  verdict: not even close, no voice waves, jerky head. Causes, each now covered by a rule:
  - Hit times were guessed from an onset curve; an "(Off! Off!)" was planned in a bar where nobody
    sings it. (Rule 8, steps 3 to 5.)
  - The prompt asked for "sharp, quick" nods that "freeze", second by second, in a wide locked-off
    shot, following the old rule 4 ("a still beat before the hit"). The model delivered exactly
    that: 4 to 5 frame nods out of a frozen figure, once per bar. (Rule 4, `PROMPTING.md`.)
  - Prompt seconds were not honoured: 1 of 6 hits in the window as generated, and one nod came
    where two were asked. (The approved earlier take, also prompted in seconds, came within
    0.3 s of them. Seconds place a move roughly; they are never the timing.)
  - The fix-up cut the clip into pieces at seven different speeds, blended 69% of frames and
    replayed a nod. (Rule 9.)
  - No voice waves were drawn. (Rule 6.)
- **Second test (four drafts on Seedance 2.6 Flash, 15 credits each, same chorus).** One take
  passed and was sent to the owner; their verdict is not in yet.
  - Prose prompt (no seconds): real double nods, but about a second late. Coarse-timeline prompt
    ("one relaxed double nod"): first nod of each pair within one frame of its shout as generated,
    but one nod per pair. Timeline prompt with "he nods twice: two separate clear nods, down-up,
    down-up, like nodding 'yes, yes'": two takes, both with real double nods; one had every move.
  - That take, retimed with `--track line` on the four shouts only: speed 0.98 to 1.22, no cuts,
    nod bottoms 26, 18 and 20 ms early and 27 ms late (measured again on the output from the
    screen line). The turns were left where the take put them (tops about 0.3 s before "off").
  - `retime_moves.py`'s own verify step reported failure on that output although the nods were
    on time: its move finder labels a nod that runs into the return as "arrive". Measure the
    output from the line track until that is fixed.
  - Voice waves: line found on every frame, wave on 99% of sung time, shouts pink and big. The
    height-against-loudness score read 0.28 (limit 0.6) because the shouts are drawn from the
    overrides file, not from the stem level; the score needs to count overrides.
  - The shot had to end 0.4 s before the planned bar line: the take ran out after its last nod.
    Ask for the last move at least 1.5 s before the end of the clip.
- **The retimer on the approved raw take** (slow drifting camera, real slow turns): it found both
  turns and both nods, the turn tops 40 and 4 ms from the planned beats, and accepted the take
  with speeds of 0.92 to 1.01. But its own check on the rendered output did not find the first
  slow turn again and reported `VERIFY FAILED`. Slow turns sit near the move finder's threshold;
  a verify failure on an `arrive` hit has to be looked at by eye until this is fixed.
- **"Top of the turn on 'off'"** is planned on the measured beat about a quarter second before
  the sung word and held through it, because the sung word is unverified and the nod that follows
  needs its lead-in. The approved take did the same. It has not been shown to the owner as a
  choice.
- **Two nods 0.4 s apart.** "One double nod" returned one nod (2 takes of 2) or a late pair;
  "nods twice: two separate clear nods ... 'yes, yes'" returned two (2 takes of 2). Four takes is
  not proof.
- **Sung words inside a dense chorus stay unverified** (only the shouted answers verified in the
  first chorus), and the speech model skipped whole stretches (for example 42 to 55 s). Only the
  small speech model has been run; no lyric sheet was used. Moves on those lines go on measured
  beats.
- **The head-motion numbers** (peak speed, dead frames) are measured by scratch scripts that need
  a hand-set helmet box. They are not in this folder and not part of any accept/reject yet.
- `plan_shots.py` does not write claims; hits are written by hand. `conform.py` and
  `check_video.py` still score sudden stops as hits, which favours snappy motion.
- `retime_moves.py` has been rendered on one moving-camera take only (above); give `--roi` on a
  moving shot. It
  leaves a small kink in the thin screen line on the fastest frames, which the wave step redraws.
- Untested shortcuts: a cue track as audio reference (the one click-track take put nothing on
  the beat and moved once per bar; it is left out of the first drafts), and a muted driving video
  cut to the measured word times.
- The outside prompting advice in `PROMPTING.md` comes from search summaries; no source page
  could be opened.
