#!/usr/bin/env python3
"""conform.py  CLIP.mp4  --hits 0.9,2.7,4.5  --in 0.89 --out 8.01  [--fps 24] [--max-stretch 0.10]
               [--roi centre] [--write OUT.mp4]

Fits a generated clip to its plan. "--hits" are the clip-seconds at which the plan wants a motion
hit (from PLAN.json "planned_hit_seconds_in_clip", or every beat for a dance-like shot);
"--in/--out" are the clip-seconds of the planned cut points (handle .. handle + shot length).

  1. measure: optical flow per frame -> "impact" curve (sudden stops) -> motion hit times
  2. fit: find slip (shift, limited by the handles) and speed (limited by --max-stretch) that put
     the most hits inside the tolerance window (picture 83 ms early .. 42 ms late)
  3. verdict: ACCEPT (slip only), ACCEPT WITH RETIME, or REJECT (regenerate); prints the ffmpeg
     command, and runs it with --write. Output has exactly the planned number of frames.
A retime beyond +-10% on a person looks wrong; camera-only or abstract shots tolerate +-20%.
"""
import sys, argparse, subprocess, shlex, numpy as np, cv2, scipy.signal as ss, scipy.ndimage as ndi

EARLY, LATE = -0.083, 0.042

def motion_hits(path, roi="centre"):
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS); prev = None; pb = None; imp = []; mag = []
    while True:
        ok, fr = cap.read()
        if not ok: break
        g = cv2.cvtColor(cv2.resize(fr, (320, 180), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        if prev is None: imp.append(0.0); mag.append(0.0)
        else:
            fl = cv2.calcOpticalFlowFarneback(prev, g, None, 0.5, 3, 21, 3, 5, 1.1, 0)
            m, a = cv2.cartToPolar(fl[..., 0], fl[..., 1])
            if roi == "centre": m, a = m[:, 96:224], a[:, 96:224]
            b = np.bincount((a / (2 * np.pi) * 8).astype(int).ravel() % 8, weights=m.ravel(), minlength=8) / m.size
            imp.append(float(np.maximum(pb - b, 0).sum()) if pb is not None else 0.0); mag.append(float(m.mean())); pb = b
        prev = g
    x = np.array(imp); n = len(x); tv = np.arange(n) / fps
    base = ndi.median_filter(x, int(fps * 2) | 1); sd = np.sqrt(ndi.uniform_filter1d((x - base) ** 2, int(fps * 2))) + 1e-9
    z = (x - base) / sd
    p, pr = ss.find_peaks(z, height=1.2, prominence=1.0, distance=3)
    p = p[(p > 0) & (p < n - 1)]
    d = 0.5 * (x[p - 1] - x[p + 1]) / (x[p - 1] - 2 * x[p] + x[p + 1] - 1e-12)
    # flow at frame i is the change from i-1 to i; a stop detected there happened half a frame back
    return tv[p] + (np.clip(d, -0.5, 0.5) - 0.5) / fps, z[p], fps, n

def score(hits_t, weights, planned, slip, speed):
    """clip time t shows at (t - slip) / speed on the planned timeline"""
    mapped = (hits_t - slip) / speed
    tot = 0.0; errs = []
    for pl in planned:
        d = mapped - pl
        j = np.argmin(np.abs(d))
        errs.append(d[j])
        if EARLY <= d[j] <= LATE: tot += 1 + 0.1 * min(weights[j], 5) - abs(d[j] + 0.02)   # aim 20 ms early
    return tot, np.array(errs)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("clip"); ap.add_argument("--hits", required=True)
    ap.add_argument("--in", dest="t_in", type=float, required=True); ap.add_argument("--out", dest="t_out", type=float, required=True)
    ap.add_argument("--fps", type=float, default=24); ap.add_argument("--max-stretch", type=float, default=0.10)
    ap.add_argument("--roi", default="centre"); ap.add_argument("--write")
    a = ap.parse_args()
    planned = np.array([float(v) for v in a.hits.split(",")])
    hits_t, w, fps, n = motion_hits(a.clip, a.roi); dur = n / fps
    if len(hits_t) == 0: print("REJECT: no motion hits found in the clip"); sys.exit(2)
    need = a.t_out - a.t_in
    best = None
    for speed in np.r_[1.0, np.arange(1 - a.max_stretch, 1 + a.max_stretch + 1e-9, 0.005)]:
        lo = -a.t_in; hi = dur - a.t_out * speed            # slip range that keeps the shot inside the clip
        for slip in np.arange(min(lo, 0), max(hi, 0) + 1e-9, 1 / (2 * fps)):
            if a.t_in * speed + slip < 0 or a.t_out * speed + slip > dur: continue
            sc, errs = score(hits_t, w, planned, slip, speed)
            sc -= 2.0 * abs(speed - 1)                       # prefer no retime when equal
            if best is None or sc > best[0]: best = (sc, slip, speed, errs)
    if best is None: print("REJECT: clip too short for the planned shot"); sys.exit(2)
    _, slip, speed, errs = best
    _, errs0 = score(hits_t, w, planned, 0.0, 1.0)
    inwin = lambda e: int(((e >= EARLY) & (e <= LATE)).sum())
    print(f"motion hits found: {len(hits_t)} at {np.round(hits_t, 2).tolist()}")
    print(f"as generated : {inwin(errs0)}/{len(planned)} planned hits in window; offsets ms {np.round(1000 * errs0).astype(int).tolist()}")
    print(f"after conform: {inwin(errs)}/{len(planned)} in window; offsets ms {np.round(1000 * errs).astype(int).tolist()}  slip {slip:+.3f} s, speed x{speed:.3f}")
    ok = inwin(errs) >= max(1, int(np.ceil(0.6 * len(planned))))
    verdict = "REJECT (regenerate: hits cannot be placed within limits)" if not ok else ("ACCEPT (slip only)" if abs(speed - 1) < 1e-6 else "ACCEPT WITH RETIME")
    print("verdict:", verdict)
    src_in = a.t_in * speed + slip; src_len = need * speed; frames = int(round(need * a.fps))
    vf = f"trim=start={src_in:.4f}:duration={src_len:.4f},setpts=(PTS-STARTPTS)/{speed:.4f}"
    if abs(speed - 1) > 1e-6 and speed < 1: vf += f",minterpolate=fps={a.fps:g}:mi_mode=mci"      # slow-down: synthesise in-between frames
    vf += f",fps={a.fps:g}"
    cmd = f"ffmpeg -v error -y -i {shlex.quote(a.clip)} -vf \"{vf}\" -frames:v {frames} -an -c:v libx264 -crf 16 {shlex.quote(a.write or 'OUT.mp4')}"
    print(cmd)
    if a.write and ok: subprocess.run(shlex.split(cmd), check=True)
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
