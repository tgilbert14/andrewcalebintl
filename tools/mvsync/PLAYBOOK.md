# Music-video sync playbook: the full report

The research report behind `README.md`, kept as written (December 2026). Run the commands from `tools/mvsync/`. Figures it marks as unverified are leads, not facts.

## Part 1: findings, pipeline, tools

## 0. The three findings that matter most

1. **The song does not hold one tempo.** "Nobody Turned Me Off" starts at 134.78 BPM, but from about 1:40 it speeds up to roughly 135.6-135.9 BPM. Measured against a constant 134.78 grid, the real beat is 39 ms early at bar 65 (1:54), 94 ms at bar 73, 182 ms at bar 81, 273 ms at bar 89 (the final chorus), 360 ms at bar 97 and over 500 ms (more than a whole beat) by the end. Two independent beat trackers agree with the drifting grid to within 5 ms median. Anything timed by "134.78 BPM x beat number" is wrong in the last third: half a beat out at the final chorus. Never do tempo arithmetic; use a measured list of beat times. (The site's transmission tag also draws from 134.78 BPM, per docs/sound.md, so it will pulse off the beat late in the song.)
2. **In the finished video, movement is not tied to the beat at all.** 567 motion "stops" measured in the performer region sit a median 118 ms from the nearest beat; pure chance would be 111 ms. 29% fall in the acceptable window against 28% by chance. This is the same whether scored against the true beats or the constant grid. No section reaches a meaningful lock. So the per-clip trial and error never got above chance overall: prompt timestamps alone do not place motion on beats.
3. **The picture does not change when the song does.** None of the 14 section starts has a detectable visual change within one beat. The two hard cuts: 66.04 s lands 11 ms from a downbeat (good) but three bars before the next section; 116.54 s lands on beat 2.5 of bar 66, 2.5 s after the section started (this is a "felt like a separate clip" join). Nothing detectable happens in the picture at the song's biggest moment (bar 88, 154.8 s, where the final chorus slams in).

## 1. Recommended pipeline (numbered, for a future session)

Scripts named here are in `scripts/`. All run on CPU; the whole analysis of a 3:17 song takes under a minute, the video pass about 3 minutes.

**Step 1. Prepare audio (once per song).**
`ffmpeg -i song.mp3 -map_metadata -1 -ac 2 -ar 44100 song.wav` (the `-map_metadata -1` drops tags). Separate stems with the best tool the environment allows (see section 2): vocals, then lead vs backing. Save `lead.wav` and `answer.wav`.

**Step 2. Build the timing map.** `python scripts/build_map.py song.wav timing_map.json --lead lead.wav --answer answer.wav --lyrics words.json`
The map holds: `beats` (measured time of every beat, tempo-following), `grid` (base BPM, first downbeat, local BPM every 8 bars, offset from a constant grid), `bars_detail` (energy 0-1, loudness, low end, sung share per bar), `sections` (always start on a downbeat; energy level low/mid/high), `voices.phrases` (start/end/voice), `voices.vocal_onsets` (syllable candidates), `voices.words` (when aligned lyrics are supplied), `hit_points` (section starts, energy jumps, stops, answer entries, accents, each with bar and beat), `biggest_moment`, and `envelopes` (per video frame: lead, answer, loudness, kick; these drive the reactive layers).
Then confirm the downbeat by ear once with the click preview (step 7 on the raw song): the downbeat phase is the least certain automatic decision (confidence here 0.17 on a 0-1 scale; it chose the first beat, which sounds right structurally because every big energy change lands on its bar lines).
Word timings: run stable-ts `align()` then `refine()` with the known lyrics on the LEAD stem, and again with the answer lyrics on the ANSWER stem; write `[{"word","start","end","voice"}]` to words.json. Cross-check against a second aligner (ctc-forced-aligner) and flag words where they differ by more than 150 ms; fix those by hand in the check preview. Syllables: snap to `vocal_onsets` inside each word's span.

**Step 3. Plan shots from the map.** `python scripts/plan_shots.py timing_map.json shot_plan.json --max-clip 12 --handle-beats 2`
Every shot is a whole number of bars, starts and ends on a downbeat, with the cut placed one frame before the downbeat. Length follows energy (low: up to 5-8 bars, mid: 4, high: 2-4, faster into the end of a peak). Each clip is requested with a 2-beat handle at both ends (at this tempo: 4 bars = 7.1 s shot, ask for 9 s). Inside a section the camera keeps its direction and each clip starts from the previous clip's last frame; direction and setup change only at section starts. Each shot lists at most three hits as clip seconds and beat numbers, the voice entries, the movement rule for its energy level, and whether it carries the biggest moment. For this song it gives 29 shots (18 of 4 bars), 255 s of generation in total. The printed text is the prompt skeleton ("beat 1 is at 0.9 s of the clip; HIT at 4.5 s (beat 9) ...").

**Step 4. Generate, with these prompt rules.**
- One clear motion event per hit, described as wind-up then landing ("raises the arm over one beat, it snaps down at 4.5 s"). Do not ask for continuous bouncing at an exact rate; ask for one nod per beat only in short runs, and sway once per bar (1.8 s). At 135 BPM whole-body moves on every beat read as frantic and half-speed sway reads as robotic unless it is exactly bar-length.
- Ask for the last beat before a hit to be still: a hold makes the hit read and gives the conform step a clean peak.
- Generate 2-4 takes of any shot with a hit; step 5 picks the take.
- If the model accepts an end frame, give it (next shot's start frame) so joins are exact.
- Options worth one cheap test each when credits are available (not tested here): Seedance 2.x audio reference input (reported to accept up to about 15 s of audio and follow it loosely), and a driving-video route (Kling Motion Control) where a simple reference performance cut to the click track transfers its timing to the character. A driving video is the only route research calls reliable for body timing.

**Step 5. Conform every clip.** `python scripts/conform.py clip.mp4 --hits <planned_hit_seconds_in_clip> --in <handle_seconds> --out <handle_seconds + shot length> --write shot_NN.mp4`
It measures where motion actually stops (optical flow, deceleration peaks), then finds the slip (within the handles) and speed change (default limit plus or minus 10%) that put the hits inside the window: up to 83 ms early, at most 42 ms late, aiming 20 ms early. Verdict ACCEPT (slip only), ACCEPT WITH RETIME, or REJECT; it prints and runs the exact ffmpeg trim/retime and outputs exactly the planned frame count. Run it on every take and keep the one that needs the least change. Use `--max-stretch 0.2` only for camera-only or abstract shots. For slow-downs it interpolates frames (ffmpeg minterpolate; RIFE is cleaner if available).

**Step 6. Reactive layers from the map, never by hand.**
- Voice waves: height = `envelopes.lead` / `envelopes.answer` at that frame (blue / pink), flat line when the value is 0, both drawn when both sing. With real stems this follows each syllable. Draw the wave 1 frame early rather than late.
- Light pulses: `envelopes.kick` for per-beat flicker of the TV wall; a larger flash on each `hit_point` scaled by its strength.
- Words (when aligned) can trigger events: see creative ideas.

**Step 7. Check before anyone sees it.**
`python scripts/video_features.py video.mp4 vfeat.npz`, then `python scripts/check_video.py timing_map.json vfeat.npz report.json` for the numbers, and `python scripts/render_check.py timing_map.json video.mp4 song.wav preview.mp4 --start 0 --dur 200 --vfeat vfeat.npz` for the preview: click track over the song, bar.beat counter that flashes, a scrolling timeline of beats, bar lines, section starts, hit points, blue/pink voice bands and green ticks where the picture's motion actually hits. Pass marks to aim for: motion stops in window 60% or more on shots with planned hits (chance is 28%); every section start has a visual change within one beat; every hard cut within 2 frames of a downbeat; sung time with a wave 98% or more; wave height against loudness correlation 0.6 or more; no pan reversal inside a section.

## 2. Tools chosen and why

Every research figure below came from search-result summaries: the research agents could not open most pages in full (arxiv.org and several vendor sites are blocked here), so treat vendor specifics as leads to verify.

| Job | First choice | Why | What ran here |
|---|---|---|---|
| Beat grid | Comb fit for base tempo + local phase tracking (in build_map.py); cross-check with Beat This! | Follows drift; a plain tracker reported 135.1-136 BPM as one number and hid the change | Own code + librosa + essentia. Beat This! weights blocked |
| Downbeats | Beat This! (or all-in-one), then confirm by ear with the click | Downbeat phase is the fragile part of every tracker | Harmonic change + low end + novelty heuristic |
| Sections | all-in-one (gives verse/chorus labels) | Only tool with functional labels | Bar-level novelty segmentation (boundaries always on bar lines) |
| Vocal stem | Mel-Band / BS-RoFormer via audio-separator, or Demucs htdemucs | Best separation quality; Demucs is about 1.5x real time on CPU | Blocked; fell back to Silero VAD on the mix |
| Lead vs answer | Karaoke RoFormer model on the vocal stem; stereo side energy as a second opinion | Lead SDR about 10 dB, backing about 5 dB: check the result | Stereo side energy (the choir is wide, the lead is centred) |
| Words | stable-ts align()+refine() on the lead stem with known lyrics; ctc-forced-aligner as cross-check; AudioShake alignment API if paying is acceptable | stable-ts is the one published work chose for sung lyrics; expect 50-150 ms median, worse on held notes and repeated refrains | Not possible (no model, and no lyrics text in the repo) |
| Motion in video | OpenCV Farneback flow, Davis-style deceleration ("visual impact") | Fast on CPU; the standard from "Visual Rhythm and Beat" | Used |
| Retime | ffmpeg trim + setpts, minterpolate or RIFE for slow-downs | Frame-exact, scriptable | Used (ffmpeg only) |

Links. Alignment: https://github.com/jianfch/stable-ts , https://github.com/m-bain/whisperX , https://github.com/MahmoudAshraf97/ctc-forced-aligner , https://developer.audioshake.ai/lyrics/alignment , https://arxiv.org/pdf/2505.18614 (stable-ts chosen for lyrics), https://arxiv.org/pdf/2306.07744 (about 0.2 s word error state of the art on Jamendo), https://pypi.org/project/lyric-align/ (8/20 lines matched on the mix vs 19/20 on a separated vocal). Beats and structure: https://github.com/CPJKU/beat_this , https://arxiv.org/html/2407.21658v1 , https://github.com/mir-aidj/all-in-one , https://pypi.org/project/all-in-one-infer/ , https://librosa.org/doc/latest/_modules/librosa/beat.html . Separation: https://github.com/adefossez/demucs , https://pypi.org/project/audio-separator/ , https://huggingface.co/jarredou/aufr33-viperx-karaoke-melroformer-model/tree/main , https://mvsep.com/algorithms/76 , https://www.soundonsound.com/techniques/extract-vocals-stereo-mix . Sync tolerance: ITU-R BT.1359-1 https://www.itu.int/dms_pubrec/itu-r/rec/bt/R-REC-BT.1359-1-199811-I!!PDF-E.pdf (detectable from 45 ms sound-early to 125 ms sound-late), https://en.wikipedia.org/wiki/Audio-to-video_synchronization . Editing craft: https://arxiv.org/pdf/2108.00970 (about two thirds of official music videos sync cuts at beat level), https://wikis.utexas.edu/display/rtf318/Murch%27s+Rule+of+Six , https://artofcomposing.com/how-to-spot-a-film (hit points), https://en.wikipedia.org/wiki/Mickey_Mousing , https://jyx.jyu.fi/bitstream/123456789/79777/1/mp.2022.39.3.249.pdf (bounce at 1 beat, limbs at 2, sway at 4), https://www.clistudios.com/blog/posts/what-is-an-8-count-in-dance/ , https://animationapprentice.blogspot.com/2022/04/why-lipsync-should-be-two-frames-ahead.html , https://nofilmschool.com/how-to-do-a-whip-pan . AI video sync: https://openaccess.thecvf.com/content_cvpr_2018_workshops/papers/w49/Davis_Visual_Rhythm_and_CVPR_2018_paper.pdf , https://github.com/abedavis/visbeat , https://arxiv.org/abs/2506.18881 (MVAA: shift motion keyframes onto beats, the closest research match to step 5), https://arxiv.org/pdf/2101.08779 (beat alignment score), https://seed.bytedance.com/en/blog/seedance-2-0-official-launch (audio reference input), https://lumalabs.ai/learning-center/articles/how-to-prompt-seedance-2.0 , https://www.mindstudio.ai/blog/timeline-prompting-seedance-2-cinematic-ai-video (timestamp prompts are approximate), https://kling.ai/blog/ai-motion-transfer-video-tutorial , https://higgsfield.ai/blog/kling-motion-control-3 , https://higgsfield.ai/help-center/ai-models/how-do-i-use-lipsync-voiceover-and-aspect-ratios , https://higgsfield.ai/@denworlds/blogs/how-to-edit-an-ai-film-to-a-beat-grid-so-every-cut-feels-right , https://the-decoder.com/sunos-new-visuals-feature-pairs-ai-generated-music-with-ai-generated-video/ (Suno Visuals: lip-synced clips up to 15 s from a song section), https://github.com/TNTwise/rife-ncnn-vulkan , https://trac.ffmpeg.org/wiki/How%20to%20speed%20up%20/%20slow%20down%20a%20video .

Reliable: beat times (with drift tracking), bar-level energy, onset and loudness curves, optical-flow motion peaks, slip and small retime, post compositing driven by data, the click preview. Fragile: downbeat phase, section labels, lead/backing separation on stacked harmonies, word timing on held notes and repeated refrains, any syllable timing, prompt timestamps, retimes over 10% on people, motion-peak detection when the background flickers (measure the performer region, not the whole frame).

Python packages that installed here (Python 3.13): librosa 1.1.0, essentia, scipy, opencv-python-headless, soundfile, torch 2.16 (from PyPI), silero-vad with onnxruntime (its model ships inside the wheel, which is why it worked), torchcrepe, pocketsphinx. madmom does not build on Python 3.13.


---

## Part 2: measurements on the existing video, limits, creative ideas

## 3. What was measured (song: audio/nobody-turned-me-off.mp3; video: video/nobody-turned-me-off.mp4, 1280x720, 24 fps, 4723 frames)

**Song**
- Video audio and the site's song file are the same recording with zero offset (correlation 0.995).
- Base tempo 134.78 BPM confirmed; first beat (and first downbeat) at 0.169 s by attack time. 110 bars. 10.68 frames per beat at 24 fps, so beats never sit on whole frames: always place by time, then round.
- Tempo drift (see finding 1). Local BPM every 8 bars: 134.8, 134.9, 134.7, 134.8, 134.8, 134.8, 134.8, 134.9, 135.2, 135.6, 135.7, 135.6, 135.9, 135.8. Measured bar-line times: bar 1 0.169 s, bar 9 14.396, bar 17 28.647, bar 25 42.895, bar 33 57.147, bar 41 71.396, bar 49 85.639, bar 57 99.875, bar 65 114.086, bar 73 128.277, bar 81 142.434, bar 89 156.588, bar 97 170.747, bar 105 184.852.
- Sections found (start bar, length, time, energy): 1 (bar 1, 6 bars, 0.17 s, low) / 2 (7, 8, 10.84, low) / 3 (15, 10, 25.08, low, lead vocal enters) / 4 (25, 8, 42.90, mid, answers appear) / 5 (33, 8, 57.15, mid) / 6 (41, 12, 71.40, mid) / 7 (53, 8, 92.76, mid) / 8 (61, 4, 106.99, mid) / 9 (65, 8, 114.09, mid) / 10 (73, 6, 128.28, low: the drop-out) / 11 (79, 4, 138.89, low) / 12 (83, 5, 145.97, low, build from 149.5) / 13 (88, 10, 154.82, high: biggest moment) / 14 (98, 8, 172.51, high, loudest) / 15 (106, 5, 186.62, low, outro). Labels like verse/chorus were not assigned (no model for it).
- 43 hit points, 44 sung phrases (fallback detector, see limits).

**Video against the map**
- Motion vs beat, whole video: performer-region stops n=567, median distance to beat 118 ms (chance 111), in window 29% (chance 28%), vector strength 0.02 (needs 0.07 to be distinguishable from chance). Whole-frame stops and speed peaks give the same picture (0.02 and 0.04). Against the half-beat it is also chance.
- Per section, the best lock anywhere is 0.26 (outro, 21 events, not significant); verses 0.10-0.19; final choruses 0.05 and 0.01.
- The picture's own rhythm: in several sections the strongest repeat in the motion is every 0.56 or 0.75 beats (6 and 8 frames), and in 128-146 s (the drop-out) there is a very regular visual pulse every 8 frames (strength 0.87 of 1) while a beat is 10.7 frames. Something there (most likely a looping line or flicker animation) pulses at a fixed frame rate that fights the song's tempo. Fixed-frame-count loops should be replaced by map-driven ones.
- Brightness pulses do lean toward the beat: 44% in window against 28% chance, average 30 ms early. That is the one layer already partly synced.
- Song energy against amount of picture motion, bar by bar: correlation 0.46. The picture does get busier when the song does, moderately.
- Visual changes: 2 hard cuts in 3:17 (66.04 s, 116.54 s; details in finding 3) and 7 abrupt soft changes, 11% of all changes within 2 frames of a downbeat, 0 of 14 section starts with a change within a beat. The detector sees changes that complete within about a second; slow fly-through morphs (most of 125-176 s) register as continuous, which is also how they feel against the section changes at 128.3, 138.9, 146.0, 154.8 and 172.5 s.
- Camera pan reversals: none found in this cut at the sensitivity used (average whole-frame drift above 0.25 px per frame at 320 px width, reversing within 3 s).
- Voice waves (performer shots only, 128 s of the video; voice timing from the fallback detector, so treat as indicative): 89% of detected sung time shows a wave; 2 detected phrases show none (31.56-31.86 s, bar 18 beat 3.5, an answer; 147.82-148.10 s, bar 84). When the detector says "lead only", blue shows 60% of the time and pink 47%; when it says "answer", pink shows 69% and blue alone 15%. Wave height against measured loudness: correlation 0.13, and the wave height varies about three times more than the loudness does (1.07 against 0.31), which matches the "same big spike regardless of the word" complaint. In the choruses blue and pink are both on almost continuously (51-64 s), so they carry no call-and-response information there.

**Tool validation**
- conform.py on synthetic clips (a ball bouncing every 0.47 s, plan wants every 0.445 s): 5 of 16 hits in window as generated, 16 of 16 after slip +1.09 s and speed x1.055; re-measuring the output file confirmed 14 of 14. A 0.50 s bouncer at the 10% limit reached 14 of 16; with a 15% limit, 16 of 16.
- plan_shots.py output for this song: 29 shots, bars per shot 2 (x5), 3 (x1), 4 (x18), 5 (x5).
- render_check.py: a 30 s preview with click track and overlay renders in 12 s.
- A voice-activity cross-check: where the fallback detector says someone sings, the finished video shows a wave 96-99% of the time, but it only fires on about half the time the video shows waves, and almost never in the dense choruses. High precision, low recall.

## 4. Not done or not verified here

- Blocked hosts, not worked around: download.pytorch.org (used PyPI torch instead), dl.fbaipublicfiles.com (Demucs weights), huggingface.co (faster-whisper, MMS aligner, RoFormer models, Demucs 4.1 weights), openaipublic.azureedge.net (Whisper weights, so stable-ts could not run), cloud.cp.jku.at (Beat This! weights). The research agents also could not open arxiv.org, replicate.com, kling.ai and others, so research figures come from search summaries.
- No stems and no transcription: there are no word timings in the map. The lyrics text is not in the repository and none arrived during the session. `voices.words` is empty; phrases come from Silero VAD on the full mix plus stereo width. That detector misses most chorus singing, so every wave number above is a partial sample, "silence showing a wave" (60%) is not trustworthy and is not reported as a defect, and lead/answer labels are guesses outside the verses. With real stems build_map.py takes `--lead` and `--answer` and these scores become exact; that path is written but was not run.
- The specific "nod on off ... off" complaint could not be scored without word times.
- Downbeat phase and section boundaries were not confirmed by ear (nothing here can listen). Sections 10-12 boundaries inside the drop-out are the least certain.
- Motion detection measures all movement in the middle 40% of the frame; it cannot tell a nod from a hand raise or from the wave animation on the visor. A pose tracker would allow per-gesture scoring; none was installable with weights.
- conform.py was proven on synthetic clips only, not on a real generated clip with handles (none exist here and nothing was generated). Speed limits (10% for people, 20% for camera/abstract) are rules of thumb; no published threshold exists.
- Seedance audio reference, Kling Motion Control, Higgsfield lip-sync and Suno Visuals claims are from the web and untested; no credits were spent and no Higgsfield tool was called.
- To reproduce: `pip install numpy scipy librosa soundfile opencv-python-headless torch silero-vad onnxruntime`, then steps 1, 2, 7 of the pipeline.

## 5. Creative uses of a precise map

1. **Call and response you can see.** Lead lines in blue on the helmet; every answer ("Off! Off!") fires on the TV wall behind him instead, pink, one bank of sets per answer syllable, sweeping left to right. The 20-plus answer entries are already hit points in the map.
2. **The word "off" switches things off.** Each sung "off" kills something for exactly one beat: a bank of TVs, the key light, the visor line. On the last chorus the whole wall goes dark on "off" and returns on the answer. Needs word times.
3. **Save the wall.** Hold back: verses use the visor only, the first chorus wakes the nearest TVs, and the full wall, colour and camera move are kept for bar 88 (154.8 s). The map's `biggest_moment` marks it; the shot plan flags the shot.
4. **Use the drop-out.** Bars 73-87 (128-155 s) are the quietest stretch, with the build starting at 149.5 s. Go to near black with only the flat line, let it start to tremble with the build (drive it from `envelopes.loud`), then cut hard, one frame early, on bar 88.
5. **Cutting rate follows energy.** 4-bar shots in verses, 2-bar and then 1-bar shots in the last 4 bars before a section change, a held shot through the first 2 bars of a chorus so the hit lands, then faster. Hold longer before a drop: the stillness makes the hit.
6. **Anticipation built in.** For each hit, freeze him for the beat before (the map gives the time), then release on the hit. A still beat is easy to get from a video model and reads as intent.
7. **Tempo-true loops.** Any repeating element (sweeping spotlights, scan lines, the sound-wave ribbons on the road) gets its period from the measured beats, so it speeds up with the song after 1:40 instead of sliding against it.
8. **Syllable-true waves.** Wave height per syllable from the lead stem, wave width from pitch, so a held note is a long steady swell and a clipped word is a spike. Quiet words visibly smaller.
9. **Two voices, two places.** When both sing, split the visor: blue top half, pink bottom half. When they alternate quickly, the helmet turns toward the answering side on each answer entry (prompt the turn, conform it to the entry time).
10. **Section colour script.** One dominant colour per section taken from the plan, changed only on section downbeats, with a one-beat whip or flash covering each change (a transition no longer than one beat, landing on the downbeat).
11. **Light as percussion.** Flash strength per hit point from its `strength`; kick-driven flicker at low opacity under everything, so even shots with loose motion feel locked.
12. **Lyric typography on the TVs.** Each word appears on a set in the wall on its start time, lead words blue, answers pink, cleared at the phrase end. Cheap in post and fully map-driven.
13. **End on the beat that is really there.** The outro starts at bar 106 (186.6 s); the last strong accent is at 192.4 s. Land the final blackout there, one frame early.


---

## Addendum: with the lyrics in hand

Still no word timings: no alignment model could be downloaded where this was written, so this places lines by song structure and the detected sung phrases only. Treat every time below as approximate (within about a bar) until an aligner runs on a real lead stem.

**Correction to finding 3.** With the lyrics, chorus 1 is 8 bars from bar 30 (about 51.8 s) and ends at the bar 38 line, 66.07 s. The hard cut at 66.04 s is therefore ON a real song boundary (end of chorus 1), 11 ms from the downbeat: that cut is well placed. My automatic section finder missed that boundary (it put lines at bars 33 and 41). So "0 of 14 section starts have a visual change" should read "at most 1 of the real boundaries", and it shows that section boundaries from audio alone need the lyrics structure as a second input. The 116.54 s cut (bar 66 beat 2.5) is still off the beat and off any boundary.

**Line map (approximate)**
- Intro "This is a live transmission" x2 (vocoder): 8.2-13.4 s, bars 5-8. The video shows pink waves here: correct.
- Verse 1 (4 lines): 29.7-43.7 s, bars 17-24, about 2 bars per line (line starts near 28.6, 32.2, 35.8, 39.3 s).
- Pre-chorus 1: bars 25-29. "(rain again)" answers detected at 43.68-45.09 and 47.23-48.65 s; "I've read the weather" between them (45.1-47.2); "since way back when!" 49.4-50.9 s.
- Chorus 1: bars 30-37, 51.8-66.1 s. The detector cannot see individual lines or the "(Off! Off!)" answers inside the dense chorus.
- "This is a live transmission" (vocoder): about 72.2-75.4 s, bars 41-42, after 3 instrumental bars.
- Verse 2 and pre-chorus 2: 75.4 to about 93 s, bars 43-52. Answers detected at 84.8, 88.4 and 92.1 s (three, where the written lyrics have two "(once again)"): the recording may repeat a line here, or one of these is the lead. Needs ears or an aligner.
- Chorus 2: from bar 53 (92.8 s) to about bar 60 (107 s). Bars 61-72 (107-128 s): not resolved; the written lyrics have nothing here, the audio has choir-like singing in places (116.7, 124.6-129.2 s). Flag as a possible repeat not in the text.
- Bridge: "And if you're out there, all alone" 132.5-136.0 s (bar 75); "I kept the kettle by the phone" 139.6-144.4 s (bar 79); silence; "Hello?" at 147.82-148.10 s (bar 84, beat 1.2). The vocoder "Hello" answer was not detected separately; expect it within the next 1-2 bars.
- Final chorus: bar 88, 154.82 s, to bar 105. Choir detected 169.6-174.3 s.
- Outro "This is a live transmission": 191.2-194.8 s; dead stop near 195.5 s.

**What this adds to the check and the ideas**
- The check flagged a sung phrase with no wave at 147.82-148.10 s. That is the lone "Hello?" in the silence, the most exposed line in the song. Worth looking at that moment by eye: if nothing answers it on screen, it is the best single fix available. Idea: black frame, flat line, one small blue blip on "Hello?", a beat of nothing, then a faint pink blip for the vocoder "Hello", then the build to bar 88.
- The owner treats "I've read the weather" as the deep male voice (blue) and the answers as pink. In the pre-chorus windows above the video shows blue with pink joining on the answer times (seen at bars 25-28), which agrees. The colour mix-ups the scores point at are in the choruses, where both colours stay on continuously instead of pink appearing only on "(Off! Off!)".
- "Off" events (creative idea 2) need the six "Nobody turned me off! (Off! Off!)" lines timed: chorus 1 lines 1-2 should fall in bars 30-33 (51.8-58.9 s), chorus 2 in bars 53-56, final chorus in bars 88-91. With 2 bars per line, the "(Off! Off!)" answers would land on beats 3 and 4 of each line's second bar; verify with the click preview before building on it.
- To get real word times next time: allow huggingface.co and openaipublic.azureedge.net (and dl.fbaipublicfiles.com for Demucs), or run stem separation where it already works, then `stable_whisper.load_model("medium").align("lead.wav", lyrics_text, language="en")` followed by `.refine()`, lead lines and answer lines aligned separately against their own stems. Strip the square-bracket tags and parentheses first, and expect the repeat around bars 47-52 and 61-72 to need manual handling.
