#!/usr/bin/env python3
"""Synthetic proof that conform.py works: a ball that bounces (hard stop at the floor) every
0.47 s or 0.50 s, starting late; the plan wants a hit on every beat (0.4452 s, 134.78 BPM).
0.47 s needs a 5.6% speed-up and must end with every hit in the window. 0.50 s needs 12.3%:
at the default +-10% limit it only partly fits (hits slide across the window), and with
--max-stretch 0.15 it fits fully. The output clip is measured again to confirm."""
import os, sys, subprocess, numpy as np, cv2
os.makedirs("work", exist_ok=True)
def make(path, period, first, secs=10, fps=24):
    w = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), fps, (640, 360))
    rng = np.random.default_rng(0); tex = rng.integers(0, 60, (360, 640, 3), dtype=np.uint8)
    for i in range(int(secs * fps)):
        t = i / fps; ph = ((t - first) / period) % 1.0
        y = 300 - int(220 * 4 * ph * (1 - ph))             # parabola: hits the floor at ph = 0
        fr = tex.copy(); cv2.circle(fr, (320, y), 28, (255, 255, 255), -1); w.write(fr)
    w.release()
P = 60 / 134.78; hits = ",".join(f"{0.89 + k * P:.3f}" for k in range(16))
for period, extra in ((0.47, []), (0.50, []), (0.50, ["--max-stretch", "0.15"])):
    make("work/synth.mp4", period, 1.13)
    print(f"\n=== bouncer period {period} s {' '.join(extra)}")
    r = subprocess.run([sys.executable, "scripts/conform.py", "work/synth.mp4", "--hits", hits, "--in", "0.89", "--out", str(0.89 + 16 * P), "--roi", "full", "--write", "work/synth_out.mp4"] + extra, capture_output=True, text=True)
    print(r.stdout[-900:], r.stderr[-300:])
    if r.returncode == 0:
        r2 = subprocess.run([sys.executable, "scripts/conform.py", "work/synth_out.mp4", "--hits", ",".join(f"{k * P:.3f}" for k in range(1, 15)), "--in", "0", "--out", str(15.9 * P), "--roi", "full", "--max-stretch", "0"], capture_output=True, text=True)
        print("re-measured output:", [l for l in r2.stdout.splitlines() if l.startswith("as generated")])
