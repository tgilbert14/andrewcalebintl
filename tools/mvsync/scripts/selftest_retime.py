#!/usr/bin/env python3
"""Synthetic proof that retime_moves.py works. A textured "head" on a textured wall makes five
eased moves (turn, nod, turn, nod, nod) at known times; the plan wants them somewhere else.

  1. retime: every hit must land 0-1 frame early, the output must be as smooth as the source,
     and the in-between frames must match the true picture at that instant (the synthetic clip
     can be drawn at any time) far better than blending two frames does: no ghosting.
  2. a plan with one more hit than the take has moves must come back FAILED TAKE (exit 2) and
     write nothing: a missing move is never invented by repeating footage.
  3. a plan that needs more than 2x between two moves must come back REJECT (exit 1).
  4. slow turns and two nods back to back (the chorus pattern) must be read as six moves and land.
  5. wrong inputs are refused: a nod offered for an arrive, moves the plan did not ask for, a hit
     outside the shot, --out before --in.
Run from tools/mvsync:  python scripts/selftest_retime.py"""
import os, sys, json, subprocess, numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(HERE, "..", "work"); os.makedirs(WORK, exist_ok=True)
FPS, W, H, SECS = 24, 640, 360, 10
rng = np.random.default_rng(1)
wall = cv2.GaussianBlur(rng.integers(40, 150, (H, W, 3)).astype(np.float32), (0, 0), 2.5)
wall = np.clip((wall - wall.mean()) * 4 + 95, 0, 255)
head = cv2.GaussianBlur(rng.integers(0, 110, (140, 140, 3)).astype(np.float32), (0, 0), 1.5)
head = np.clip((head - head.mean()) * 4 + 50, 0, 255)
cv2.rectangle(head, (30, 50), (110, 100), (120, 110, 60), -1); cv2.line(head, (36, 75), (104, 75), (255, 190, 60), 2)
yy, xx = np.mgrid[0:140, 0:140]; alpha = np.clip((66 - np.hypot(xx - 70, yy - 70)) / 2, 0, 1).astype(np.float32)[..., None]
ease = lambda u: 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5           # minimum-jerk
MOVES = [("turn", 1.25, 0.40, (-30, -10)), ("nod", 3.05, 0.50, (0, 34)), ("turn", 4.80, 0.45, (48, 8)),
         ("nod", 6.55, 0.45, (0, 32)), ("nod", 8.35, 0.50, (0, 30))]
TRUE_APEX = [1.25 + 0.40 * 0.80, 3.05 + 0.25, 4.80 + 0.45 * 0.80, 6.55 + 0.225, 8.35 + 0.25]   # turn: about 90% of the travel

def pos(t):
    x, y = 250.0, 110.0
    for kind, t0, d, (dx, dy) in MOVES:
        u = float(np.clip((t - t0) / d, 0, 1))
        k = ease(u) if kind == "turn" else np.sin(np.pi * ease(u)) ** 2
        x += dx * k; y += dy * k
    return x, y

def draw(t):
    x, y = pos(t); M = np.float32([[1, 0, x], [0, 1, y]])
    hd = cv2.warpAffine(head, M, (W, H), flags=cv2.INTER_LINEAR); al = cv2.warpAffine(alpha, M, (W, H), flags=cv2.INTER_LINEAR)[..., None]
    return np.clip(wall * (1 - al) + hd * al + 0.5, 0, 255).astype(np.uint8)

def frames(path):
    cap = cv2.VideoCapture(path); out = []
    while True:
        ok, f = cap.read()
        if not ok: break
        out.append(f)
    return out

src = os.path.join(WORK, "synth_moves.mp4"); out = os.path.join(WORK, "synth_moves_out.mp4"); js = os.path.join(WORK, "synth_moves.json")
def write_clip(path):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-an", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", path], stdin=subprocess.PIPE)
    for i in range(SECS * FPS): p.stdin.write(draw(i / FPS).tobytes())
    p.stdin.close(); p.wait()
write_clip(src)
tool = [sys.executable, os.path.join(HERE, "retime_moves.py"), src, "--roi", "0.30,0.20,0.75,0.80"]
fails = []

print("=== 1. five moves, five hits moved by up to 0.2 s")
hits = [1.78, 3.12, 5.34, 6.68, 8.46]; t_in = 0.30
for f in (out, js):
    if os.path.exists(f): os.remove(f)
r = subprocess.run(tool + ["--hits", ",".join(f"{h}:{k}" for h, k in zip(hits, ("arrive", "nod", "arrive", "nod", "nod"))),
                           "--in", str(t_in), "--out", "9.60", "--write", out, "--json", js], capture_output=True, text=True)
print(r.stdout, r.stderr[-400:])
if r.returncode != 0: fails.append(f"case 1 exit code {r.returncode}, expected 0")
else:
    res = json.load(open(js)); offs = res["offsets_ms"]; frame = 1000 / FPS
    if not all(-1.25 * frame <= o <= 0.25 * frame for o in offs): fails.append(f"case 1 offsets {offs} not within 0-1 frame early")
    det = [m["apex"] for m in res["moves"]]
    if len(det) != 5 or max(abs(a - b) for a, b in zip(det, TRUE_APEX)) > 0.03: fails.append(f"case 1 detected apexes {det} vs true {TRUE_APEX}")
    # ghosting: draw the in-between frames again (before video compression) and compare with the true picture
    sys.path.insert(0, HERE); import retime_moves
    S = res["map"]["source_seconds"]; sf = frames(src); it = retime_moves.Interp(src); e_mc, e_bl, e_still = [], [], []
    for s in S:
        i = int(s * FPS); a = s * FPS - i
        if i + 1 >= len(sf): continue
        got = it.at(s * FPS).astype(np.float32)
        truth = draw(s).astype(np.float32); x, y = pos(s); box = np.s_[int(y) + 15:int(y) + 125, int(x) + 15:int(x) + 125]   # inside the head
        if np.abs(sf[i].astype(np.float32) - sf[i + 1])[box].mean() < 0.1: e_still.append(np.abs(sf[i].astype(np.float32) - truth)[box].mean())
        elif 0.2 < a < 0.8:
            e_mc.append(np.abs(got - truth)[box].mean()); e_bl.append(np.abs(cv2.addWeighted(sf[i], 1 - a, sf[i + 1], a, 0).astype(np.float32) - truth)[box].mean())
    base = float(np.median(e_still)); e_mc = np.array(e_mc); e_bl = np.array(e_bl)
    fast = e_bl > base + 1.0                                 # frames where blending two source frames visibly ghosts
    print(f"in-between frames where blending would ghost ({int(fast.sum())} of {len(fast)} moving frames): error against the true picture "
          f"{e_mc[fast].mean():.2f} (worst {e_mc.max():.2f}); a still source frame scores {base:.2f} (compression only); blending scores {e_bl[fast].mean():.2f} (worst {e_bl.max():.2f})")
    if fast.sum() < 5: fails.append("case 1 ghosting test has too few fast frames")
    elif e_mc.max() > base + 2.5 or e_mc[fast].mean() > 0.75 * e_bl[fast].mean(): fails.append("case 1 in-between frames differ from the true picture (ghosting or warp error)")

print("\n=== 2. six hits, five moves: must be FAILED TAKE, nothing written")
if os.path.exists(out): os.remove(out)
r = subprocess.run(tool + ["--hits", "1.78:arrive,3.12:nod,3.565:nod,5.34:arrive,6.68:nod,8.46:nod", "--in", "0.30", "--out", "9.60", "--write", out], capture_output=True, text=True)
print("\n".join(r.stdout.splitlines()[-9:]))
if r.returncode != 2 or os.path.exists(out): fails.append(f"case 2 exit code {r.returncode} (expected 2) or a file was written")

print("\n=== 3. two hits 0.95 s apart for moves 1.76 s apart: must be REJECT")
r = subprocess.run(tool + ["--hits", "3.30:nod,4.25:arrive", "--in", "0.30", "--out", "9.0", "--write", out], capture_output=True, text=True)
print("\n".join(r.stdout.splitlines()[-4:]))
if r.returncode != 1 or os.path.exists(out): fails.append(f"case 3 exit code {r.returncode} (expected 1) or a file was written")

print("\n=== 4. slow turns and two nods back to back, six hits (the chorus pattern): must ACCEPT, every hit 0-1 frame early")
MOVES[:] = [("turn", 1.2, 1.0, (-30, -10)), ("nod", 2.75, 0.42, (0, 30)), ("nod", 3.17, 0.42, (0, 30)),
            ("turn", 4.4, 1.0, (48, 8)), ("nod", 6.2, 0.44, (0, 30)), ("nod", 6.66, 0.42, (0, 30))]
write_clip(src)
r = subprocess.run(tool + ["--hits", "1.783:arrive,3.12:nod,3.565:nod,5.345:arrive,6.68:nod,7.125:nod", "--in", "0.892", "--out", "8.015", "--write", out, "--json", js], capture_output=True, text=True)
print("\n".join(r.stdout.splitlines()[-10:]), r.stderr[-400:])
if r.returncode != 0: fails.append(f"case 4 exit code {r.returncode}, expected 0")
else:
    res = json.load(open(js)); kinds = [m["kind"] for m in res["moves"]]
    if kinds != ["arrive", "nod", "nod", "arrive", "nod", "nod"]: fails.append(f"case 4 moves read as {kinds}")
    if not all(-1.25 * 1000 / FPS <= o <= 0.25 * 1000 / FPS for o in res["offsets_ms"]): fails.append(f"case 4 offsets {res['offsets_ms']}")

print("\n=== 5. same clip, wrong inputs: nothing may be accepted")
def code(*args):
    r = subprocess.run(tool + list(args), capture_output=True, text=True)
    print("  ", " ".join(args[:2]), "-> exit", r.returncode, "|", (r.stdout.strip().splitlines() or r.stderr.strip().splitlines() or [""])[-1][:150])
    return r.returncode
c4 = "1.783:arrive,3.12:nod,3.565:nod,5.345:arrive,6.68:nod,7.125:nod"
if code("--hits", c4.replace("3.565:nod", "3.565:arrive"), "--in", "0.892", "--out", "8.015") != 2: fails.append("case 5a: a nod was accepted for a hit planned as an arrive")
if code("--hits", "1.783:arrive,3.12:nod,3.565:nod", "--in", "0.892", "--out", "8.015") != 2: fails.append("case 5b: three unplanned moves inside the shot were accepted")
if code("--hits", c4 + ",9.5:nod", "--in", "0.892", "--out", "8.015") != 1: fails.append("case 5c: a hit outside the shot was accepted")
if code("--hits", c4, "--in", "8.015", "--out", "0.892") != 1: fails.append("case 5d: --out before --in was accepted")

print("\nSELFTEST", "FAILED: " + "; ".join(fails) if fails else "PASSED")
sys.exit(1 if fails else 0)
