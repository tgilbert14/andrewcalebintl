#!/usr/bin/env python3
"""render_check.py  MAP.json  VIDEO.mp4  SONG.wav  OUT.mp4  [--start 0 --dur 30] [--vfeat VFEAT.npz]
                   [--waves-demo]

The check preview: the video at half size with a data strip under it, and the song with a click
track (high click on beat 1 of each bar, low click on the other beats). Watch it once with sound:
anything that is off the beat is obvious against the click.

Strip, left to right / top to bottom:
  bar.beat counter (flashes white on beat 1, grey on other beats) and section number + energy level
  scrolling 8-second timeline centred on "now": beat ticks, bar lines, section starts (yellow),
  hit points (red diamonds), lead voice (blue band), answer voice (pink band), and, if --vfeat is
  given, the measured motion hits of the picture (green ticks) so they can be compared to the beats
  current word (if the map has words)
--waves-demo draws the map-driven voice waves (blue lead, pink answer, flat when silent) in the
corner, as produced by the reactive-layer rule in the playbook.
"""
import sys, json, argparse, subprocess, numpy as np, cv2, soundfile as sf, scipy.signal as ss, scipy.ndimage as ndi

def click_track(beats, db, dur, sr):
    out = np.zeros(int(dur * sr) + sr)
    for i, b in enumerate(beats):
        hi = (i - db) % 4 == 0
        n = int(0.03 * sr); t = np.arange(n) / sr
        c = np.sin(2 * np.pi * (1760 if hi else 1100) * t) * np.exp(-t * 160) * (0.9 if hi else 0.55)
        k = int(b * sr)
        if 0 <= k < len(out) - n: out[k:k + n] += c
    return out

def wave_shape(w, amp, seed):
    """a filled voice wave: amp 0 = flat line. Shape varies per frame, envelope tapers to the ends."""
    x = np.linspace(-1, 1, w); rng = np.random.default_rng(seed)
    body = sum(rng.uniform(0.3, 1) * np.sin(x * rng.uniform(6, 28) + rng.uniform(0, 6.28)) for _ in range(5)) / 3
    return np.abs(body) * np.exp(-(x * 1.6) ** 2) * amp

def main():
    ap = argparse.ArgumentParser(); [ap.add_argument(x) for x in ("map", "video", "song", "out")]
    ap.add_argument("--start", type=float, default=0); ap.add_argument("--dur", type=float, default=30)
    ap.add_argument("--vfeat"); ap.add_argument("--waves-demo", action="store_true")
    a = ap.parse_args()
    m = json.load(open(a.map)); beats = np.array(m["beats"]); P = m["grid"]["beat_period"]
    db = int(round((m["grid"]["first_downbeat"] - beats[0]) / P))
    y, sr = sf.read(a.song); y = y.mean(1) if y.ndim > 1 else y
    mix = y[:len(y)] * 0.8; ck = click_track(beats, db, len(y) / sr, sr)[:len(y)]; mix = mix + ck
    i0, i1 = int(a.start * sr), int((a.start + a.dur) * sr); sf.write(a.out + ".wav", mix[i0:i1], sr)
    hits_v = None
    if a.vfeat:
        v = np.load(a.vfeat); x = v["c_impact"] if "c_impact" in v else v["impact"]; f = float(v["fps"])
        base = ndi.median_filter(x, 49); sd = np.sqrt(ndi.uniform_filter1d((x - base) ** 2, 48)) + 1e-9
        p, _ = ss.find_peaks((x - base) / sd, height=1.2, prominence=1.0, distance=3); hits_v = (p - 0.5) / f
    cap = cv2.VideoCapture(a.video); fps = cap.get(cv2.CAP_PROP_FPS); cap.set(cv2.CAP_PROP_POS_FRAMES, int(round(a.start * fps)))
    W, H, SH = 960, 540, 150
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H + SH}", "-r", str(fps), "-i", "-",
                           "-i", a.out + ".wav", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", a.out], stdin=subprocess.PIPE)
    env = m["envelopes"]; secs = m["sections"]; words = m["voices"].get("words", [])
    span = 8.0; px = lambda t, now: int(W / 2 + (t - now) / span * W)
    font = cv2.FONT_HERSHEY_SIMPLEX
    for k in range(int(a.dur * fps)):
        ok, fr = cap.read()
        if not ok: break
        now = a.start + k / fps
        img = np.zeros((H + SH, W, 3), np.uint8); img[:H] = cv2.resize(fr, (W, H), interpolation=cv2.INTER_AREA)
        bi = float(np.interp(now, beats, np.arange(len(beats)))) - db; bar, beat = int(bi // 4) + 1, int(bi % 4) + 1
        since = now - beats[min(len(beats) - 1, max(0, int(np.floor(bi + db))))]
        flash = max(0.0, 1 - since / 0.12); col = (255, 255, 255) if beat == 1 else (150, 150, 150)
        cv2.rectangle(img, (0, H), (150, H + 48), tuple(int(c * flash) for c in col), -1)
        cv2.putText(img, f"{bar}.{beat}", (10, H + 36), font, 1.1, (0, 0, 0) if flash > 0.5 else (255, 255, 255), 2, cv2.LINE_AA)
        sec = next((s for s in secs if s["start"] <= now < s["end"]), secs[-1])
        cv2.putText(img, f"section {sec['index']}  {sec['level']}  energy {sec['energy']:.2f}   {now:6.2f}s", (165, H + 20), font, 0.5, (200, 200, 200), 1, cv2.LINE_AA)
        w_now = next((w for w in words if w["start"] <= now <= w["end"]), None)
        if w_now: cv2.putText(img, w_now["word"], (165, H + 44), font, 0.7, (255, 180, 80) if w_now.get("voice") == "lead" else (200, 120, 255), 2, cv2.LINE_AA)
        y0 = H + 56
        for s in secs:
            if abs(s["start"] - now) < span / 2: cv2.line(img, (px(s["start"], now), y0), (px(s["start"], now), H + SH), (0, 220, 255), 2)
        for i, b in enumerate(beats):
            if abs(b - now) < span / 2:
                d = (i - db) % 4 == 0; cv2.line(img, (px(b, now), y0), (px(b, now), y0 + (26 if d else 12)), (255, 255, 255) if d else (120, 120, 120), 2 if d else 1)
        for p in m["voices"]["phrases"]:
            if p["end"] > now - span / 2 and p["start"] < now + span / 2:
                yy = y0 + (34 if p["voice"] == "lead" else 50); c = (255, 150, 40) if p["voice"] == "lead" else (190, 80, 255)
                cv2.rectangle(img, (max(0, px(p["start"], now)), yy), (min(W, px(p["end"], now)), yy + 12), c, -1)
        for h in m["hit_points"]:
            if abs(h["t"] - now) < span / 2:
                x = px(h["t"], now); cv2.drawMarker(img, (x, y0 + 74), (60, 60, 255), cv2.MARKER_DIAMOND, 12, 2)
        if hits_v is not None:
            for t in hits_v[(hits_v > now - span / 2) & (hits_v < now + span / 2)]: cv2.line(img, (px(t, now), y0 + 82), (px(t, now), y0 + 94), (80, 255, 80), 2)
        cv2.line(img, (W // 2, y0), (W // 2, H + SH), (0, 0, 255), 1)
        if a.waves_demo:
            fi = min(len(env["lead"]) - 1, int(round(now * env["fps"]))); bx, by, bw, bh = W - 250, 20, 230, 90
            cv2.rectangle(img, (bx, by), (bx + bw, by + bh), (20, 20, 20), -1)
            for val, c, seed in ((env["lead"][fi], (255, 150, 40), 1), (env["answer"][fi], (190, 80, 255), 2)):
                hgt = wave_shape(bw - 20, val * (bh / 2 - 8), seed * 100000 + k // 2)
                for j, hh in enumerate(hgt):
                    cv2.line(img, (bx + 10 + j, int(by + bh / 2 - hh)), (bx + 10 + j, int(by + bh / 2 + hh)), c, 1)
        ff.stdin.write(img.tobytes())
    ff.stdin.close(); ff.wait(); print("wrote", a.out)

if __name__ == "__main__":
    main()
