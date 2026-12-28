# mvsync: making a music video land on the song

Development only; nothing here ships with the site. This is the method for matching
generated video to a song's beat and words. Use it for every music video, before the
first clip is generated. The research and the measurements behind it are in `PLAYBOOK.md`.

## Why it exists

The first video ("Nobody Turned Me Off") was timed by eye, clip by clip. Measured afterwards:

- The song does not hold one tempo: 134.78 BPM at the start, about 135.6 to 135.9 from 1:40.
  A fixed-tempo grid is a quarter of a second late by the final chorus.
- Movement landed on the beat no more often than chance (29% against 28%).
- Voice-wave height barely followed how loud the singing was.

A video model that cannot hear the song will not place motion on a beat because a prompt
names a second. So: measure the song, plan to the measurement, fix each clip after it is
generated, and check before anyone watches.

## The rules

1. Never do tempo arithmetic. Use the measured beat times in the timing map.
2. Every shot is a whole number of bars and cuts one frame before a downbeat.
3. A visual hit goes 0 to 2 frames early, never more than 1 frame late.
4. One clear move per hit, with a still beat before it. Nod per beat only in short runs,
   arm moves every 2 beats, sway and camera drift once per bar.
5. The camera changes direction only where the song changes section.
6. Voice waves, light pulses and any looping animation are driven from the map, not by hand
   and not by a fixed frame count.
7. Save the biggest visual change for the song's biggest moment.

## The steps

Run everything from this folder.

```bash
pip install numpy scipy librosa soundfile opencv-python-headless torch silero-vad onnxruntime
```

1. **Audio.** Strip tags and convert:
   `ffmpeg -i song.mp3 -map_metadata -1 -ac 2 -ar 44100 work/song.wav`.
   If stems can be separated (lead vocal, answering vocal), do it; the map is far better with them.
2. **Timing map.** `python scripts/build_map.py work/song.wav work/map.json`
   (add `--lead lead.wav --answer answer.wav` with stems, `--lyrics words.json` with aligned words).
3. **Shot plan.** `python scripts/plan_shots.py work/map.json work/plan.json --max-clip 12 --handle-beats 2`.
   It prints the prompt timing for every shot.
4. **Generate** two to four takes of any shot with a hit, each with the handles the plan asks for.
5. **Conform** each take:
   `python scripts/conform.py take.mp4 --hits <seconds from the plan> --in <handle> --out <handle + shot length> --write shot_NN.mp4`.
   Keep the take that needs the least change; regenerate on REJECT.
6. **Reactive layers** from `envelopes` and `hit_points` in the map.
7. **Check.** `python scripts/video_features.py cut.mp4 work/vfeat.npz`, then
   `python scripts/check_video.py work/map.json work/vfeat.npz work/report.json` for the scores and
   `python scripts/render_check.py work/map.json cut.mp4 work/song.wav work/preview.mp4 --vfeat work/vfeat.npz`
   for the preview with a click track and a beat counter.

Pass marks: 60% or more of motion hits in the window on shots with planned hits; a visual change
within one beat of every section start; every hard cut within 2 frames of a downbeat; a wave on
98% or more of sung time.

`python scripts/selftest_conform.py` proves the conform step on a synthetic clip.

## What is not proven yet

- The conform step has only been run on a synthetic clip, not on a generated one.
- Word-level timing needs a speech model; where this was written its download hosts were blocked,
  so the map carried sung phrases without words. `PLAYBOOK.md` names the tools and hosts.
- Two shortcuts are untested: giving the video model a short audio reference, and driving the
  character's motion from a reference video cut to a click track.
