# Prompting performance clips

How to prompt a clip of a costumed singer so he moves like a real person and lands on the song.
Read `README.md` first for the order of work; this file is the craft for the "generate" step.

Status: the wording rules come from what the owner accepted and rejected over about 40
generations, and from measuring the approved and the failed footage. The outside prompting advice
was gathered from search summaries only (no source page could be opened). The example prompts at
the end have not been generated yet, and nothing here has been tried on the draft model.

Two facts to keep in view, because they cut against simple rules:

- The one turn-and-nod take the owner called "great!" came from a prompt with a timeline in
  seconds (seven lines for 14 s), one "does not sway, rock, bounce, step or shift" line, a full
  description of the set, and the words "two short sharp nods". It gave 7-frame, human-shaped
  nods, and its moves came within 0.3 s of the seconds asked.
- The failed take also had a timeline (ten lines for 10 s), with "sharp", "crisply", "freezes"
  and "perfectly still" on every line, a wide locked-off shot and a click track.

So a short timeline and one robot word did not make a puppet. Robot words on every move,
freezes between them, ten segments and a small figure did.

## 1. The goal

A real person in a costume, performing in a music video that shows off the song. Not a character
study, not a dance routine, not a robot. The viewer should believe someone is inside the suit,
and should feel the picture belongs to the song because the few moves he makes arrive with the
words.

The division of labour:

- **The model** gives a believable person: calm, breathing, a few slow moves in the right order.
- **Post** gives the precision: exact timing (`retime_moves.py`), voice waves on the helmet
  (`voice_wave.py`), light pulses.

Do not ask the model for precision. Do not ask post for humanity.

## 2. What went wrong before

| What was tried | Verdict | Why |
|---|---|---|
| Story and personality acting | "corny... you are doing wayyy to much... the simpler the more real it feels" | A music video shows off the song |
| Groove on every beat | too frantic | Whole-body time-keeping |
| "One sway per second", pasted into every clip | "robotic like it just goes back and forth" | A rate makes a metronome |
| Subtle sway | "the more I see the sway the more off putting he looks" | Any repeating body motion gets noticed |
| Planted, composed, two or three slow gestures | "this is right direction!!" | |
| Slow quarter turn "like looking up at a balcony", then nods on the shouts (timeline prompt, see Status) | "great!" | Slow lead-in, one image, small size, screen kept visible |
| Overhead clap from a still figure; changing grip on the mic | "questionable"; "grips the mic weird" | Showy accent out of stillness |
| Light and place changing inside the prompt | "feels disconnected from song like a separate clip" | |
| A new camera move per clip | "the pan changes directions... it should still be going same direction" | |
| Model-drawn voice wave | "each word is the same big spike" | The model cannot hear |
| First sync test: "sharp, small, quick nod", "stops crisply and freezes exactly at 1.8 s", "perfectly still", ten timed segments, locked camera, wide shot | "why is his head so jerky too?? isn't it suppose to feel like real person moving??" | The prompt described a machine and the model obeyed |
| Same test: hit times guessed, clip cut up and frames held, one nod replayed, no waves | "it wasnt even close... no voice waves... a huge failure" | See README, "What is not proven yet" |

Measured difference between the failed and the approved footage (helmet widths = hw):

| | Approved | Failed |
|---|---|---|
| Nod down | 7 frames (0.29 s), human bell curve | 4 to 5 frames, 60 to 80% of travel in two frames |
| Before each nod | a slow 0.7 s turn, then a short live hold | nothing: every move starts from dead still |
| Head between moves | drifting, 36% of rest frames visibly moving | frozen, 61% of all frames dead, 1.1 s dead runs |
| Body between moves | 0.12 hw/s | 0.02 hw/s |
| Pattern | turn, hold, nod pair, settle | one identical snap per bar |
| Helmet in frame | 19% of frame width | 11% (small life is under a pixel) |

## 3. Motion rules

1. **Planted is the base.** Feet planted, weight even, one hand resting on the mic in the same
   hold. No sway, groove, bounce, bob or time-keeping, ever. State the pose ("standing tall,
   weight even on both feet, hips steady"). One plain "does not sway, rock, bounce or shift" line
   is allowed: both approved prompts carried it. Do not stack further negatives.
2. **Calm, alive, breathing between moves.** This replaces every "still", "frozen" and "still beat
   before the hit". Chest rises and falls, shoulders drop on the breath out, tiny balance
   corrections. A freeze reads as a paused frame; the breath is what proves a person is in the suit.
   It is also the only place the retimer may stretch or squeeze time.
3. **Anticipation.** A breath in before a move. Nothing fast ever starts from nothing: a nod is
   led in by the turn and a short live hold.
   **The lead-up to a nod is quick, then slow, then a settle** (owner's note on the second test:
   "people don't usually move at one speed then nod.. they would probably move a little faster
   then slow down and hold the head for a tiny bit to build up the nod"). A turn that drifts at
   one slow speed right up to the nod reads as unnatural. Ask for it in the turn's line: "he
   turns briskly, slows as he arrives, and settles there for a beat" and open the nod line with
   "after that short settle". Plan about one second for the turn and about half a second of
   settle before the first nod; during the settle he is alive (chin still easing up, breathing),
   not frozen. On the second test this shape was put onto an even-speed take with a speed curve
   (quiet singing 0.9x, the turn up to 2x, then easing to about 1.1x into the nods) and the owner
   preferred it; a speed curve can only move when he turns, so ask for the shape in the prompt.
4. **Ease in, ease out.** Every move starts gently, travels, and settles. Say "eases into",
   "arrives and settles", never "starts" and "stops".
5. **Overlap.** The head leads; the shoulders follow a moment later and not as far. Head-only
   motion on a locked torso is the puppet look.
6. **Weight.** Say once that the helmet is big and heavy and he carries it with care. It gives the
   model a physical reason for slow starts and soft stops.
7. **Apex on the word, preparation before it.** Plan backwards from the arrival. The top of a turn
   lands on the last word of the line, so the turn starts a second earlier. The bottom of a nod is
   the hit, so the chin starts down about a third of a second earlier.
8. **Follow-through.** After a nod pair he eases back toward centre on the breath out and keeps
   drifting. No return to a pose and stop.
9. **One plain human image per move, no story.** "Like singing up to a balcony." One clause.
10. **Never a rate, never the same movement sentence in two clips in a row.**

Targets (from the approved footage; check a take against them before any retime):

| Item | Target | Reject if |
|---|---|---|
| Helmet width in frame | 17 to 22% of frame width (waist-up) | under 15% |
| Nod down | 6 to 8 frames (0.25 to 0.33 s), 0.20 to 0.35 hw deep (about 5 to 9 cm) | under 5 frames |
| Nod peak speed | 1.3 to 2.3 hw/s | over 2.5 |
| Share of a nod's travel in its fastest two frames | 0.45 to 0.56 | over 0.60 |
| Turn | 0.5 to 1.1 s, peak 0.2 to 0.6 hw/s, about a quarter turn, screen still facing camera | screen turns away |
| Turn arrival | on the measured beat just before the sung word (the approved take topped out about a quarter second before "off" began), then a live hold of 0.3 to 0.6 s through the word | later than the word's start |
| Head between moves | visibly drifting on at least 35% of rest frames | dead on more than 35% of the clip, or a dead run over 0.9 s |
| Fast moves out of stillness | none | any |
| Same gesture on every bar | never | |

## 4. Prompt skeleton, in order

Keep costume and set to one or two short lines: what kind of footage it is, and what must look
the same throughout. The approved prompts described them at length without harm; the outside
advice says the start image already carries them. Early words count most.

1. **Base state** (first 50 words): planted, hand on the mic, heavy helmet carried with care,
   chest rising and falling the whole time.
2. **The performance**, as one or two flowing sentences in the order things happen, joined with
   "then", "as", "breathing in", "breathing out". Each move tied to the **sung word** it arrives
   on, with size in real units ("a quarter turn", "about five centimetres") and pace in soft
   adverbs and plain durations ("takes about a second"). A duration must agree with the plan: two
   shouts 0.44 s apart need "the whole double nod takes about a second", not a third of a second
   per dip.
3. **Overlap and settle** clause inside those sentences (shoulders follow; settles at the top).
4. **Camera**: one sentence, one move.
5. **What stays the same**: room, light, "his gloss black helmet and its dark screen look the
   same throughout", "the front of the helmet screen stays clearly visible to the camera", and
   "the thin line on the screen stays one thin flat line" in the colour the start image shows
   (post needs that line to track the screen; naming another colour makes the model redraw it).
   Do not write that the helmet "rises" or "lifts": one take lit the helmet up orange. Say he
   lifts his chin.

Length: about 200 to 300 words, always under 1800 characters. Directions are frame directions:
his right is **the left side of the frame**.

## 5. Words

**Use:** slowly, gently, unhurried, easy, relaxed, eases, settles, arrives, drifts, carries, with
care, breathes in, breathes out, chest rises and falls, shoulders follow, a moment later, not as
far, a quarter turn, a little, about five centimetres, takes about a second, calm and alive,
planted.

**Banned for the performer:** sharp, crisp, snap, quick, sudden, abrupt, precise, exact, exactly
at, staccato, pop, lock, hit (as a verb), freeze, frozen, perfectly still, motionless, statue,
rigid, stiff, robotic, mechanical, jerky (naming the fault invites it), sway, groove, dance,
bounce, bob, vibe, on the beat, per second, and mood stacks (confident, mysterious, intense).

**Banned forms:**

- Lists of negatives. Outside advice says the model may draw the thing named; here one
  "does not sway..." line did no harm in the approved takes. So: at most that one line, and never a
  negative that names a fault of motion (jerky, robotic).
- Fine-grained timelines and frame numbers. A coarse timeline is allowed as one of the two draft
  approaches: at most six lines for 10 s, no line shorter than about a second, the seconds taken
  from the audited plan. Seconds set the order and the rough place only (approved take: within
  0.3 s; failed take: 1 of 6 hits inside the window). The retimer does the rest.
- "left" or "right" without "of the frame" or "his own".

"Statue" wording is allowed only where the owner asked for no head movement at all.

## 6. How many actions

- About one visible action per 2 to 3 seconds: **three to five per 10 s clip**, counting a return
  to centre only if it is its own move. Fold a return into the next move ("back through centre and
  on round to the other side").
- **Two hits closer than half a second: ask for two named nods inside one timeline line.** What
  worked on the draft model (2 takes of 2): "he nods twice: two separate clear nods one after the
  other, down-up, down-up, like nodding "yes, yes" along with two shouts from the crowd. Both
  nods are the same size, small but clearly visible, about half a second apart." "One relaxed
  double nod" gave a single nod in the timeline prompt and a late pair in the prose prompt.
- A coarse timeline in plan seconds places moves far better than prose: the first nod of a pair
  came within one frame of its shout as generated, where the prose prompt was a second late.
- If a pair still comes back single, do not add emphasis words. Take another take. The retimer
  will not invent a missing move.
- Put the last move at least 1.5 s before the end of the clip, or the retime runs out of footage.
- Leave about half a second of calm between phrases. That is the retime slack.

## 7. Camera and frame

- One slow move per song section, the same direction and speed across clip joins: "continues the
  same very slow push in, in the same direction and at the same speed".
- A moving camera keeps the frame alive without the body moving. A locked camera exposes every
  twitch.
- Waist-up for any clip with head moves, helmet 17 to 22% of frame width. Start from a clean,
  planted start frame; a mid-move start frame leaves a residual sway.
- "The front of the helmet screen stays clearly visible to the camera." (Approved wording. One
  earlier take turned so far the screen faced away.)
- Describe the mic hand as the start frame shows it and say it keeps "the same simple hold".
- The place and the light do not change in the prompt. Pulses, dims and blooms are post.

## 8. Leave to post

| Thing | Tool | Why |
|---|---|---|
| Exact timing of each move | `scripts/retime_moves.py` | The model cannot hear the song. Ask for the right move in roughly the right place; the retimer lands each apex half a frame early by easing the calm stretches. No cuts, no held frames, no replayed moves |
| Voice waves on the helmet | `scripts/voice_wave.py` | Drawn from the vocal stem: blue lead, pink answers, height follows loudness. Every clip gets them, tests included |
| Light pulses, flickers | from `envelopes` / `hit_points` in the map | |
| Whether a hit time is real | `scripts/words.py audit` | Before generating, not after |

A cue track as audio reference (ticks on the measured beats, claps on the hits) is not part of
the first drafts. The one take made with a click track put no motion on the beat and moved once
per bar like a metronome; whether the click caused that is not known, but a tick on every beat is
an invitation to keep time, which the owner rejects. If it is ever tried, do not write "claps" in
the prompt (he may clap). Never send the song as a reference; the copyright filter rejects it.

## 9. Model choice

1. **Draft on Seedance 2.6 Flash** (`seedance_2_6_flash`, about 15 credits for 10 s at 720p).
   One take each of two prompt approaches, then more takes of the better one.
2. **Measure the draft** (post-flight list below). A draft passes when the moves exist, in order,
   human-shaped, and the retime accepts it.
3. **Only then the full model** (Seedance 2.6, about 70 credits), with the prompt that passed,
   unchanged. Never debug a prompt on the full model.
4. If timing cannot be held by retime, the next thing to try is a muted driving video cut to the
   measured word times (untested here).

## 10. Pre-flight checklist ("best clip on the first try")

- [ ] `words.py hits` printed for the window; every hit in the plan is a verified word or a
      measured beat; no word hit inside an unaligned stretch.
- [ ] `words.py audit` passes on the plan (exit 0).
- [ ] The clip is whole bars plus handles; song second of clip time 0 written down.
- [ ] Three to five actions; any two hits under half a second apart are written as one gesture.
- [ ] Each move planned backwards from its arrival word; half a second of calm between phrases.
- [ ] Prompt read against the banned list: no robot words, at most the one "does not sway" line,
      seconds only as a coarse timeline from the audited plan, no bare left/right, no rate.
- [ ] Every duration in the prompt agrees with the plan; under 1800 characters.
- [ ] Base state in the first 50 words; breath, weight and overlap each stated once.
- [ ] One camera move, same direction as the neighbouring clips.
- [ ] "Thin flat line" asked for in the colour the start frame shows; helmet, room and light
      stated as unchanged; screen stays visible to the camera.
- [ ] Start frame: planted pose, waist-up, helmet 17 to 22% of frame width.
- [ ] No song audio in the references.
- [ ] Draft model selected, credits checked.
- [ ] Owner's standing rules: 10 s clips, extended 10 s at a time; three stills of a section for
      approval before building it; no repeated footage.

## 11. Post-flight checklist and pass marks

In this order. Stop at the first failure and take another take (or change the prompt if two takes
fail the same way).

1. **Watch it once at full speed with no sound.** Does it read as a person? Any twitch, freeze or
   metronome pattern fails it.
2. **Moves exist.** `retime_moves.py` lists the moves it found. Every planned hit has a move of
   the right type, in order. `FAILED TAKE` = regenerate. Surplus moves that would read as hits on
   nothing = regenerate.
3. **Moves are human-shaped.** Against the targets in section 3: nod down 6 to 8 frames and never
   under 5; no fast move out of stillness; calm stretches visibly alive. (The measuring scripts for
   peak speed and dead frames are still scratch tools, not in this folder; until they are, judge
   nod length from the retimer's move list and the rest by eye.)
4. **Retime accepts it.** No `REJECT`; speed 0.85 to 1.18 inside moves; every hit lands 0 to 2
   frames early and never more than 1 frame late; smoothness ratio 1.5 or less.
5. **Waves.** `voice_wave.py` exit 0: line found on every frame, a wave on 98% or more of sung
   time, lag within one frame, every answer shout pink and big.
6. **Ears.** Watch the result with the song, then the `render_check.py` preview with the click.
   Stills cannot show a late hit or a jerk.
7. Only then show the owner.

## 12. Worked example: first chorus of "Nobody Turned Me Off"

Measured (from `words.py hits work/map.json --from 52 --to 66`):

| Song s | What | Status |
|---|---|---|
| 51.17 to 54.92 | pre-chorus singing | unaligned: no word hit allowed |
| 55.07 to 57.59 | "Nobody turned me off" | sung words unverified (wall of voices) |
| 56.702 | beat 4 of bar 32, just before the sung "off" | measured beat |
| 57.591, 58.032 | "Off! Off!" | verified, on measured beats |
| 59.06 to 61.16 | "Nobody turned me off" | unverified |
| 60.262 | beat 4 of bar 34, just before the sung "off" | measured beat |
| 61.155, 61.596 | "Off! Off!" | verified, on measured beats |

Choreography (the owner's): slow turn to his right and slightly up through "nobody...", top of the
turn on "off"; a nod on each of the two "Off!"s; the same to the other side for the repeat.

Plan: 10 s clip, clip 0 = song 53.0, planned cut bars 31 to 35 (in 0.586, out 9.489).

| Clip s | Song s | Move | Claim |
|---|---|---|---|
| 3.702 | 56.702 | turn toward the left of the frame reaches its top | beat |
| 4.591 | 57.591 | nod bottom | word "Off!" |
| 5.032 | 58.032 | nod bottom | word "Off!" |
| 7.262 | 60.262 | turn toward the right of the frame reaches its top | beat |
| 8.155 | 61.155 | nod bottom | word "Off!" |
| 8.596 | 61.596 | nod bottom | word "Off!" |

`words.py audit` passes this plan 6 of 6.

About "the top of the turn on 'off'": the sung "off" is not a verified word, so the turn cannot
claim it. It tops out on the measured beat about a quarter second before "off" begins (56.98 and
60.50 in the map) and is held through the word. It cannot go later: the first nod has to start
down about 0.3 s before its shout at 57.59. This is where the approved take put it:
`retime_moves.py` reads that take's two turn tops at song 56.74 and 60.26, 40 ms and 4 ms from
these beats, and its two nods 13 and 23 ms early.

That is four actions (turn, double nod, turn with the return folded in, double nod) after about
two and a half seconds of calm singing, plus an ease back to centre in the tail handle.

Prompt A (prose, the moves in order, no seconds, no audio reference):

```
Real live-action footage on 35mm film: a real man in a costume singing at a vintage microphone.
He is planted and composed, standing tall with his weight even on both feet and his hips steady,
one gloved hand keeping the same simple hold on the microphone stand, carrying the big heavy
helmet with care and breathing quietly. For the first few seconds he simply stands and sings,
calm and alive. Then, as he sings the line "Nobody turned me off", he slowly turns his face a
small amount, about a quarter turn, toward the left side of the frame while lifting his chin
slightly, like singing up to a balcony, his shoulders following a moment later and not as far;
the turn eases in, takes about a second and settles at the top on the last word. He holds that
raised look for a breath, then gives one relaxed double nod, down-up-down-up, small but clearly
visible, the whole double nod taking about a second. His face then comes back through centre and
on round toward the right side of the frame, the mirror image and the same small size, chin
lifted slightly, settling at the top on the last word of the repeated line; he holds for a
breath, gives the same easy double nod, then eases back to centre and level. The front of the
helmet screen stays clearly visible to the camera the whole time. The camera pushes in very
slowly throughout, one continuous shot. The stage, the wall of old televisions and the lighting
stay the same from start to end. His gloss black helmet and its dark screen look the same
throughout, and the thin blue line on the screen stays one thin flat line.
```

Prompt B (the structure of the approved prompt: a coarse timeline from the plan, soft words,
no audio reference):

```
Real live-action footage on 35mm film, one continuous shot. A real man in a costume sings at a
vintage microphone, one gloved hand keeping the same simple hold on the microphone stand. He is
planted and composed, standing tall, weight even on both feet, hips steady, breathing quietly,
carrying the big heavy helmet with care. Only his head moves, his shoulders following a little,
in this order:
0 to 2.7 seconds: he stands calm and sings.
2.7 to 3.7 seconds: he turns his face a small amount, about a quarter turn, toward the left
side of the frame while lifting his chin slightly, like singing up to a balcony. The turn begins
briskly, slows as he arrives, and settles at its highest point at 3.7 seconds.
3.7 to 4.3 seconds: he holds that raised look for a beat, breathing.
4.3 to 5.4 seconds: after that short settle, he nods twice: two separate clear nods one after
the other, down-up, down-up, like nodding "yes, yes" along with two shouts from the crowd. Both
nods are the same size, small but clearly visible, about half a second apart.
5.6 to 7.3 seconds: his face comes back through centre and on round to the mirror image on the
right side of the frame, the same small size, chin lifted slightly. Again brisk at first, slowing
as he arrives, settling at its highest point at 7.3 seconds.
7.3 to 7.9 seconds: he holds that raised look for a beat, breathing.
7.9 to 9.0 seconds: after that short settle, he nods twice again, the same two separate
"yes, yes" nods, down-up, down-up.
9.2 to 10 seconds: his face eases back toward centre.
The front of the helmet screen stays clearly visible to the camera at all times. Camera: one very
slow push in, the whole time. The stage, the wall of old televisions and the lighting stay the
same from start to end. His gloss black helmet and its dark screen look the same throughout, and
the thin blue line on the screen stays one thin flat line.
```

Send each prompt as one paragraph (join the lines with spaces; in B keep the timeline lines on
their own lines). B's seconds come from the plan: turn tops 3.702 and 7.262, nod bottoms
4.591/5.032 and 8.155/8.596, each double nod given half a second of room around its two bottoms.

Prompt B above is the current best wording and has not been generated yet. The draft that passed
used the same nod lines but an even "slowly turns ... one smooth rising move" turn with no settle
line; its lead-up was then reshaped in post as described in section 3, rule 3. It was retimed on the four
shouts only: `retime_moves.py take.mp4 --track line --hits 4.591:nod,5.032:nod,8.155:nod,8.596 --in 0.586 --out 9.05 --allow-surplus --write shot.mp4`,
then
`voice_wave.py shot.mp4 shot-wave.mp4 --song-start 53.586 --vocals <stereo vocal stem> --map work/map.json --overrides songs/nobody-turned-me-off.wave-overrides.json --mux work/song.wav`
(53.586 = clip 0 plus the 0.586 s handle the retime trimmed off).
