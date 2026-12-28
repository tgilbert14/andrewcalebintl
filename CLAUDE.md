# Notes for anyone working in this repository

- The site is built from `src/` by `node build.js`; the built pages are committed. Run
  `node build.js` and then `node build.js --check` before every commit. See `README.md`.
- **Music videos:** before generating any clip for a music video, read `tools/mvsync/README.md`
  and `tools/mvsync/PROMPTING.md` and follow them. Together they are the method for matching video to a song's beat and words (timing map,
  shot plan in whole bars, conform each clip, check preview). Never time anything from a
  song's BPM; use the measured beat times.
  Hits come only from measured words or beats (`words.py audit` must pass), every clip gets
  voice waves, and prompts are drafted on the cheap model first.
