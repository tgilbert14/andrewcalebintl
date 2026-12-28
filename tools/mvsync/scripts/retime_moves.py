#!/usr/bin/env python3
"""retime_moves.py  CLIP.mp4  --hits 1.78:arrive,3.12:nod,3.565:nod  --in 0.89 --out 8.01  --write OUT.mp4
                    [--fps 24] [--roi x0,y0,x1,y1] [--lead-frames 0.5] [--allow-missing] [--allow-surplus] [--json OUT.json]

Smooth per-move retimer. It replaces cutting a take into pieces and holding stills.

"--hits" are clip-seconds on the planned timeline (the same numbers conform.py takes); each may
carry a type: "arrive" (a move must reach its end/apex on the hit) or "nod" (the lowest point of a
nod on the hit). No type = any move. "--in/--out" are the planned cut points in clip-seconds; the
output shows hit h at h - in and has exactly round((out - in) * fps) frames. "--roi" is a box in
fractions of the frame; without it the strongest moving region is used.

  a. track   optical flow in the ROI -> velocity and position trace -> moves as (start, apex, end)
  b. match   moves to hits in order (monotone), nod to nod and arrive to arrive only. A hit with no
             move of its type is a FAILED TAKE: nothing is duplicated to invent it. A full-size move
             the plan did not ask for, inside the shot, is a FAILED TAKE too (--allow-surplus keeps it).
             Every hit must lie inside --in/--out.
  c. map     output time -> source time, monotone and smooth: each matched apex lands
             "--lead-frames" (default half a frame) before its hit; the speed change is spread over
             the calm stretches and eased. Limits: 0.85-1.18x inside a move, 0.5-2.0x between moves,
             no freeze, no jump. Outside the limits = REJECT, with the numbers.
  d. render  motion-compensated in-between frames (optical-flow warp of the two neighbouring source
             frames; where the two warps disagree the nearer one is used, where the flow is unreliable
             the nearest source frame). No frame blending of unaligned frames, no duplicated frames.
  e. verify  re-track the output: offset of every hit in ms, and a smoothness score against the source.

Exit code 0 = done, 1 = REJECT (limits) or bad input, 2 = FAILED TAKE (a hit has no move, or an
unplanned move), 3 = verify failed.
"""
import sys, json, argparse, subprocess, numpy as np, cv2
import scipy.ndimage as ndi, scipy.signal as ss
from scipy.optimize import lsq_linear

IN_MOVE = (0.85, 1.18)      # speed limits inside a move
CALM = (0.5, 2.0)           # speed limits between moves
MAX_DV = 0.10               # largest allowed speed change from one output frame to the next
TW = 480                    # tracking width in pixels


# ---------------------------------------------------------------- a. track
def read_gray(path):
    cap = cv2.VideoCapture(path); fps = cap.get(cv2.CAP_PROP_FPS); out = []
    while True:
        ok, fr = cap.read()
        if not ok: break
        h, w = fr.shape[:2]
        out.append(cv2.cvtColor(cv2.resize(fr, (TW, int(round(TW * h / w / 2)) * 2), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY))
    cap.release()
    return out, fps

TRACK = "flow"             # "flow" = optical flow in the ROI; "line" = the screen line on the helmet (far better for head turns)

def track_line(path):
    """head pose from the thin screen line on the helmet (the tracker in voice_wave.py): the line's
    centre moves sideways with a turn and up/down with a nod, where mean optical flow on a round
    helmet barely moves. Returns the same (vel, fps, roi) as track(), in tracking-size pixels."""
    import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import voice_wave as vw
    W, H, fps, _ = vw.probe(path); P, bad = vw.track(path, W, H, "auto")
    if bad.mean() > 0.25: sys.exit(f"--track line: the screen line was lost on {int(bad.sum())} of {len(bad)} frames; use --track flow")
    c = np.stack([(P[:, 0] + P[:, 2]) / 2, (P[:, 1] + P[:, 3]) / 2], 1) * (TW / W)
    c = ndi.gaussian_filter1d(c, 0.7, axis=0)
    return np.vstack([[0.0, 0.0], np.diff(c, axis=0)]), fps, (0.0, 0.0, 1.0, 1.0)

def track(path, roi=None):
    if TRACK == "line": return track_line(path)
    return track_flow(path, roi)

def track_flow(path, roi=None):
    """returns vel (n,2) px/frame at tracking size (vel[i] = motion from frame i-1 to i, with the
    background's motion taken off so a slow camera move does not count), fps, roi box (fractions)"""
    gray, fps = read_gray(path); n = len(gray); H, W = gray[0].shape
    flows = [np.zeros((H, W, 2), np.float32)]
    for i in range(1, n):
        flows.append(cv2.calcOpticalFlowFarneback(gray[i - 1], gray[i], None, 0.5, 3, 21, 3, 5, 1.1, 0))
    if roi is None:
        acc = np.zeros((H, W), np.float32)
        for f in flows: acc += np.hypot(f[..., 0], f[..., 1])
        acc = cv2.GaussianBlur(acc, (0, 0), W / 40)
        lab, k = ndi.label(acc > 0.5 * acc.max())
        best = 1 + int(np.argmax(ndi.sum(acc, lab, range(1, k + 1))))
        ys, xs = np.where(lab == best)
        roi = (xs.min() / W, ys.min() / H, (xs.max() + 1) / W, (ys.max() + 1) / H)
    x0, y0, x1, y1 = int(roi[0] * W), int(roi[1] * H), max(int(roi[2] * W), int(roi[0] * W) + 4), max(int(roi[3] * H), int(roi[1] * H) + 4)
    out = np.ones((H, W), bool); out[y0:y1, x0:x1] = False      # everything outside the box = background / camera drift
    vel = np.array([f[y0:y1, x0:x1].reshape(-1, 2).mean(0) - np.median(f[out], axis=0) for f in flows])
    return vel, fps, roi

def find_moves(vel, fps):
    """moves from the velocity and position trace. Each: start, apex, end (seconds), kind, size (px).
    The trace is cut into strokes (one direction each, split where the speed dips). A stroke answered
    straight away by one going back is a "nod": apex = the far point. A stroke alone is an "arrive"
    (goes and stays): apex = the moment 90% of the travel is done (the eye reads that as the stop)."""
    n = len(vel); v = ndi.gaussian_filter1d(vel, 0.8, axis=0); sp = np.hypot(v[:, 0], v[:, 1])
    pos = np.cumsum(vel, axis=0)                           # pos[i] = position at frame i
    noise = 2 * np.percentile(sp, 15); top = np.percentile(sp, 99.5)     # the calmest 15% of the clip sets the floor
    hi = max(4 * noise, 0.12 * top, 1e-3); lo = max(2.5 * noise, 0.04 * top, 1e-3)
    lab, k = ndi.label(sp > lo); strokes = []
    for s in ndi.find_objects(lab):
        a, b = s[0].start, s[0].stop                        # frames a..b-1 are moving
        if sp[a:b].max() <= hi: continue
        seg = sp[a:b]; pk, _ = ss.find_peaks(np.r_[0, seg, 0]); pk = pk - 1; cuts = [a]
        for p0, p1 in zip(pk[:-1], pk[1:]):
            m = p0 + int(np.argmin(seg[p0:p1 + 1]))
            turned = float(v[a + p0] @ v[a + p1]) < -0.5 * seg[p0] * seg[p1]     # direction reversed between the two peaks
            if turned or seg[m] < 0.35 * min(seg[p0], seg[p1]): cuts.append(a + m)
        cuts.append(b)
        for c0, c1 in zip(cuts[:-1], cuts[1:]):                 # positions f0 (before the stroke) .. f1 (after it)
            f0 = c0 if c0 > a else max(a - 1, 0)                # the slowest frame closes one stroke and opens the next
            f1 = c1 if c1 < b else b - 1
            D = pos[f1] - pos[f0]
            if f1 > f0: strokes.append([f0, f1, D, float(np.hypot(*D))])
    if not strokes: return [], sp
    big = max(s[3] for s in strokes); strokes = [s for s in strokes if s[3] >= 0.2 * big and s[3] >= 2 * hi]
    moves = []; i = 0
    while i < len(strokes):
        f0, f1, D, size = strokes[i]; pair = None
        if i + 1 < len(strokes):
            g0, g1, E, size2 = strokes[i + 1]
            if g0 - f1 <= 3 and float(D @ E) < -0.5 * size * size2 and 0.4 <= size2 / size <= 2.5: pair = (g0, g1)
        if pair:                                            # there and back: the far point is the apex
            e = pair[1]; dd = np.hypot(*(pos[f0:e + 1] - pos[f0]).T); m = int(np.argmax(dd)); ap = float(m)
            if 0 < m < len(dd) - 1:
                den = dd[m - 1] - 2 * dd[m] + dd[m + 1]
                if abs(den) > 1e-9: ap = m + float(np.clip(0.5 * (dd[m - 1] - dd[m + 1]) / den, -0.5, 0.5))
            kind = "nod"; disp = pos[f0 + m] - pos[f0]; i += 2
        else:                                               # goes and stays
            e = f1; pl = np.r_[0.0, np.cumsum(np.hypot(*vel[f0 + 1:e + 1].T))]
            j = int(np.argmax(pl >= 0.9 * pl[-1])); ap = j - (pl[j] - 0.9 * pl[-1]) / (pl[j] - pl[j - 1]) if j > 0 and pl[j] > pl[j - 1] else float(j)
            kind = "arrive"; disp = D; i += 1
        moves.append(dict(start=float(f0 / fps), apex=float((f0 + ap) / fps), end=float(e / fps), kind=kind,
                          size=float(np.hypot(*disp)), dx=float(disp[0]), dy=float(disp[1])))
    return moves, sp


# ---------------------------------------------------------------- b. match
def match(moves, hits):
    """monotone assignment of hits to moves; returns list (hit index -> move index or None)"""
    nh, nm = len(hits), len(moves)
    if nh == 0: return []
    if nm == 0: return [None] * nh
    SKIP_HIT, SKIP_MOVE = 4.0, 0.4
    def pair(k, j):
        if hits[k][1] and hits[k][1] != moves[j]["kind"]: return 1e6      # a nod is never passed off as a turn, or the reverse
        return 0.15 * abs(moves[j]["apex"] - hits[k][0])
    def step(k0, j0, k, j):
        dh = hits[k][0] - hits[k0][0]; dm = moves[j]["apex"] - moves[j0]["apex"]
        if dh <= 0 or dm <= 0: return 1e6
        r = abs(np.log(dm / dh))
        return 2.0 * r + (50.0 if r > np.log(CALM[1]) else 0.0)
    INF = 1e9; D = np.full((nh, nm), INF); B = {}
    for k in range(nh):
        for j in range(nm):
            best, arg = SKIP_HIT * k + SKIP_MOVE * 0 + pair(k, j), None       # first matched pair
            for k0 in range(k):
                for j0 in range(j):
                    if D[k0, j0] >= 1e5: continue
                    c = D[k0, j0] + step(k0, j0, k, j) + pair(k, j) + SKIP_HIT * (k - k0 - 1) + SKIP_MOVE * (j - j0 - 1)
                    if c < best: best, arg = c, (k0, j0)
            D[k, j] = best; B[k, j] = arg
    end = D + SKIP_HIT * (nh - 1 - np.arange(nh))[:, None]
    if end.min() >= min(SKIP_HIT * nh, 1e5): return [None] * nh
    k, j = np.unravel_index(np.argmin(end), end.shape); out = [None] * nh
    while True:
        out[k] = int(j)
        if B[k, j] is None: break
        k, j = B[k, j]
    return out


# ---------------------------------------------------------------- c. time map
def in_move_mask(S, moves, fps):
    a, b = S[:-1], S[1:]; m = np.zeros(len(a), bool)
    for mv in moves: m |= (b > mv["start"]) & (a < mv["end"])
    return m

def build_map(anchors, moves, n_out, fps, src_dur):
    """anchors: (output seconds, source seconds). Returns S (source seconds per output frame), speeds, info."""
    dt = 1.0 / fps; nv = n_out - 1
    anchors = sorted(anchors)
    oa = np.array([a[0] for a in anchors]); sa = np.array([a[1] for a in anchors])
    grid = np.arange(n_out) * dt
    if len(anchors) >= 2: S = np.interp(grid, oa, sa) + np.where(grid < oa[0], grid - oa[0], 0) + np.where(grid > oa[-1], grid - oa[-1], 0)
    elif len(anchors) == 1: S = sa[0] + grid - oa[0]
    else: S = grid + 0.0
    last = src_dur - dt
    def solve(mask, extra):
        rows, rhs = [], []
        def row(): return np.zeros(nv + 1)
        for o, s in list(anchors) + extra:                   # anchors, held hard by weight
            r = row(); r[0] = 1; k = int(np.floor(o * fps + 1e-9)); fr = o * fps - k
            r[1:1 + min(k, nv)] = dt
            if k < nv: r[1 + k] = dt * fr
            rows.append(3000 * r); rhs.append(3000 * s)
        for i in range(nv):                                   # stay near 1x, most of all inside a move
            r = row(); w = 1.0 if mask[i] else 0.12; r[1 + i] = w; rows.append(r); rhs.append(w)
        for i in range(nv - 1):                               # eased: small first and second differences
            r = row(); r[1 + i] = -6; r[2 + i] = 6; rows.append(r); rhs.append(0)
        for i in range(1, nv - 1):
            r = row(); r[i] = 10; r[1 + i] = -20; r[2 + i] = 10; rows.append(r); rhs.append(0)
        lo = np.r_[0.0, np.where(mask, IN_MOVE[0] + 0.01, CALM[0] + 0.02)]
        hi = np.r_[max(last, 1e-6), np.where(mask, IN_MOVE[1] - 0.01, CALM[1] - 0.05)]
        x = lsq_linear(np.array(rows), np.array(rhs), bounds=(lo, hi), method="bvls" if nv < 120 else "trf", tol=1e-12, max_iter=400).x
        return x[0] + dt * np.r_[0.0, np.cumsum(x[1:])], x[1:]
    extra = []; v = np.ones(nv)
    for _ in range(8):
        mask = in_move_mask(S, moves, fps)
        S2, v = solve(mask, extra)
        if S2[-1] > last + 1e-6 and not extra:
            extra = [((n_out - 1) * dt, last)]; continue      # ran out of footage: pin the last frame
        done = np.array_equal(in_move_mask(S2, moves, fps), mask); S = S2
        if done: break
    mask = in_move_mask(S, moves, fps); v = np.diff(S) * fps
    resid = np.array([np.interp(o, grid, S) - s for o, s in anchors]) if anchors else np.zeros(0)
    info = dict(resid_ms=(1000 * resid).tolist(),
                move_speed=(float(v[mask].min()), float(v[mask].max())) if mask.any() else (1.0, 1.0),
                calm_speed=(float(v[~mask].min()), float(v[~mask].max())) if (~mask).any() else (1.0, 1.0),
                max_dv=float(np.abs(np.diff(v)).max()) if nv > 1 else 0.0,
                src_range=(float(S[0]), float(S[-1])), last=last)
    return S, v, info

def limit_problems(info, fps):
    p = []; e = 1e-3; half = 500.0 / fps
    if info["move_speed"][0] < IN_MOVE[0] - e or info["move_speed"][1] > IN_MOVE[1] + e:
        p.append(f"speed inside a move {info['move_speed'][0]:.3f}-{info['move_speed'][1]:.3f}x (limit {IN_MOVE[0]}-{IN_MOVE[1]})")
    if info["calm_speed"][0] < CALM[0] - e or info["calm_speed"][1] > CALM[1] + e:
        p.append(f"speed between moves {info['calm_speed'][0]:.3f}-{info['calm_speed'][1]:.3f}x (limit {CALM[0]}-{CALM[1]})")
    if min(info["move_speed"][0], info["calm_speed"][0]) <= 0: p.append("freeze (speed 0)")
    if info["max_dv"] > MAX_DV: p.append(f"jump: speed changes {info['max_dv']:.3f} in one frame (limit {MAX_DV})")
    bad = [round(r) for r in info["resid_ms"] if abs(r) > half]
    if bad: p.append(f"hits cannot be reached inside the speed limits: off by {bad} ms (limit {half:.0f})")
    if info["src_range"][0] < -e or info["src_range"][1] > info["last"] + e:
        p.append(f"needs source {info['src_range'][0]:.2f}-{info['src_range'][1]:.2f} s, the take has 0-{info['last']:.2f} s")
    return p


# ---------------------------------------------------------------- d. render
class Interp:
    def __init__(self, path):
        self.cap = cv2.VideoCapture(path); self.idx = -1; self.buf = {}
        self.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM) if hasattr(cv2, "DISOpticalFlow_create") else None
        if self.dis is not None:                                # large patches: a thin bright line on the screen stays whole
            self.dis.setPatchSize(16); self.dis.setPatchStride(4); self.dis.setFinestScale(1)
        self.pair = None; self.grid = None; self.stats = dict(exact=0, warped=0, fallback_px=0.0, select_px=0.0)
    def frame(self, i):
        while self.idx < i + 1:
            ok, fr = self.cap.read()
            if not ok: break
            self.idx += 1; self.buf[self.idx] = fr
            for k in [k for k in self.buf if k < self.idx - 2]: del self.buf[k]
        return self.buf.get(i)
    def flow(self, g0, g1):
        if self.dis is not None: return self.dis.calc(g0, g1, None)
        return cv2.calcOpticalFlowFarneback(g0, g1, None, 0.5, 4, 25, 3, 7, 1.5, 0)
    def at(self, t_frames):
        i = int(np.floor(t_frames + 1e-6)); a = np.float32(t_frames - i)
        I0 = self.frame(i); I1 = self.frame(i + 1)
        if I0 is None: raise RuntimeError(f"source frame {i} missing")
        if a < 0.02 or I1 is None: self.stats["exact"] += 1; return I0
        if a > 0.98: self.stats["exact"] += 1; return I1
        if self.pair != i:
            g0 = cv2.cvtColor(I0, cv2.COLOR_BGR2GRAY); g1 = cv2.cvtColor(I1, cv2.COLOR_BGR2GRAY)
            self.F01 = self.flow(g0, g1); self.F10 = self.flow(g1, g0); self.pair = i
            h, w = g0.shape
            if self.grid is None: self.grid = np.dstack(np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)))
            back = cv2.remap(self.F10, self.grid + self.F01, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            err = np.linalg.norm(self.F01 + back, axis=2)       # forward-backward check
            self.bad = cv2.GaussianBlur((err > 1.5 + 0.15 * np.linalg.norm(self.F01, axis=2)).astype(np.float32), (0, 0), 3)
        G = self.grid
        def to_frame(F, s):                                     # flow from the in-between frame back to a source frame
            s = np.float32(s); Ft = -s * F
            for _ in range(2): Ft = -s * cv2.remap(F, G + Ft, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            return Ft
        W0 = cv2.remap(I0, G + to_frame(self.F01, a), None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        W1 = cv2.remap(I1, G + to_frame(self.F10, 1 - a), None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
        near_w, near_raw = (W0, I0) if a < 0.5 else (W1, I1)
        diff = cv2.GaussianBlur(np.abs(W0 - W1).mean(2), (0, 0), 1.5)
        sel = np.clip((diff - 10) / 16, 0, 1)[..., None]        # warps disagree -> nearer warp only, no ghost
        out = (1 - sel) * ((1 - a) * W0 + a * W1) + sel * near_w
        fb = np.clip(self.bad * 2.5 - 0.5, 0, 1)[..., None] * sel   # flow unreliable and warps disagree -> nearest frame
        out = (1 - fb) * out + fb * near_raw.astype(np.float32)
        self.stats["warped"] += 1; self.stats["select_px"] += float(sel.mean()); self.stats["fallback_px"] += float(fb.mean())
        return np.clip(out + 0.5, 0, 255).astype(np.uint8)

def render(src, S, fps, out_path, crf=16):
    it = Interp(src); first = it.frame(0); h, w = first.shape[:2]
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", f"{fps:g}",
                          "-i", "-", "-an", "-c:v", "libx264", "-crf", str(crf), "-pix_fmt", "yuv420p", out_path], stdin=subprocess.PIPE)
    for s in S: p.stdin.write(it.at(s * fps).tobytes())
    p.stdin.close()
    if p.wait() != 0: raise RuntimeError("ffmpeg failed")
    return it.stats


# ---------------------------------------------------------------- e. verify
def jerk(vel):
    v = ndi.gaussian_filter1d(vel, 0.8, axis=0)
    return float(np.hypot(*np.diff(v, axis=0).T).max())

def verify(out_path, roi, hits_out, matched, fps, src_vel, lead):
    vel, _, _ = track(out_path, roi); moves, _ = find_moves(vel, fps); offs = []; taken = set()
    print(f"  output re-tracked: {len(moves)} moves")
    for (h, typ), ok in zip(hits_out, matched):
        if not ok: print(f"  hit {h:6.3f} s  no move (missing in the take)"); offs.append(None); continue
        if not moves: print(f"  hit {h:6.3f} s  MOVE NOT FOUND in output"); offs.append(None); continue
        cand = [j for j, m in enumerate(moves) if j not in taken and (not typ or m["kind"] == typ)]
        if not cand: print(f"  hit {h:6.3f} s {typ or 'any':7s} NO {typ or 'separate'} MOVE LEFT in output"); offs.append(None); continue
        j = min(cand, key=lambda j: abs(moves[j]["apex"] - h)); d = 1000 * (moves[j]["apex"] - h); taken.add(j)
        offs.append(d)
        print(f"  hit {h:6.3f} s {typ or 'any':7s} apex at {moves[j]['apex']:6.3f} s  offset {d:+5.0f} ms ({'early' if d < 0 else 'late'})")
    js, jo = jerk(src_vel), jerk(vel); ratio = jo / max(js, 1e-9)
    print(f"  smoothness: largest frame-to-frame speed change {jo:.3f} px (source {js:.3f}); ratio {ratio:.2f} (1.0 = as smooth as the source, limit 1.5)")
    frame = 1000 / fps; lo, hi = -(lead + 1.5) * frame, 1.0 * frame
    bad = [o for o, ok in zip(offs, matched) if ok and (o is None or not lo <= o <= hi)]
    return offs, ratio, (not bad) and ratio <= 1.5


def parse_hits(s):
    out = []
    for part in s.split(","):
        part = part.strip()
        if not part: continue
        t, _, typ = part.partition(":"); typ = typ.strip().lower() or None
        if typ not in (None, "arrive", "nod"): sys.exit(f"hit type must be arrive or nod, got {typ!r}")
        out.append((float(t), typ))
    return sorted(out)

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clip"); ap.add_argument("--hits", required=True)
    ap.add_argument("--in", dest="t_in", type=float, required=True); ap.add_argument("--out", dest="t_out", type=float, required=True)
    ap.add_argument("--fps", type=float, default=0, help="output frame rate (default: the clip's)")
    ap.add_argument("--roi"); ap.add_argument("--lead-frames", type=float, default=0.5)
    ap.add_argument("--allow-missing", action="store_true", help="still render when a hit has no move (the hit stays empty)")
    ap.add_argument("--write"); ap.add_argument("--json"); ap.add_argument("--crf", type=int, default=16)
    ap.add_argument("--allow-surplus", action="store_true", help="accept a take that has a full-size move the plan did not ask for")
    ap.add_argument("--track", choices=["flow", "line"], default="flow", help="line = follow the helmet's screen line (use for head turns and nods)")
    a = ap.parse_args()
    global TRACK; TRACK = a.track
    hits = parse_hits(a.hits)
    if not hits: sys.exit("no hits given: a shot with no planned hit needs no retime")
    if not a.t_out > a.t_in: sys.exit(f"--out ({a.t_out}) must be later than --in ({a.t_in})")
    if any(not np.isfinite(h) for h, _ in hits): sys.exit("a hit time is not a number")
    if any(b[0] - c[0] <= 0 for c, b in zip(hits[:-1], hits[1:])): sys.exit("two hits share one time: a hit is one move")
    roi = tuple(float(v) for v in a.roi.split(",")) if a.roi else None

    vel, sfps, roi = track(a.clip, roi); fps = a.fps or sfps; n_src = len(vel); src_dur = n_src / sfps
    if abs(fps - sfps) > 1e-6: sys.exit("output fps must equal the clip's fps")
    n_out = int(round((a.t_out - a.t_in) * fps)); lead = a.lead_frames / fps
    if n_out < 2: sys.exit("the shot is shorter than two frames")
    outside = [h for h, _ in hits if not 0 <= h - a.t_in - lead <= (n_out - 1) / fps]
    if outside: sys.exit(f"hit(s) at {outside} s are outside the shot ({a.t_in:.3f} to {a.t_out:.3f} s): a hit the shot does not show cannot be placed. Fix the plan.")
    moves, _ = find_moves(vel, sfps)
    print(f"clip {src_dur:.2f} s, {n_src} frames at {sfps:g} fps; ROI {', '.join(f'{v:.2f}' for v in roi)}")
    print(f"a. moves found: {len(moves)}")
    for i, m in enumerate(moves):
        print(f"   {i + 1}: {m['kind']:6s} start {m['start']:.3f}  apex {m['apex']:.3f}  end {m['end']:.3f}  size {m['size']:.1f} px (dx {m['dx']:+.1f}, dy {m['dy']:+.1f})")

    asg = match(moves, hits); used = {j for j in asg if j is not None}
    print("b. match:")
    for (h, typ), j in zip(hits, asg):
        if j is None: print(f"   hit {h:.3f} {typ or 'any'}: NO MOVE")
        else: print(f"   hit {h:.3f} {typ or 'any':6s} <- move {j + 1} ({moves[j]['kind']}, apex {moves[j]['apex']:.3f}); as generated {1000 * (moves[j]['apex'] - h):+.0f} ms"
                    + ("  [type differs]" if typ and typ != moves[j]["kind"] else ""))
    surplus = [i + 1 for i in range(len(moves)) if i not in used]
    if surplus: print(f"   surplus moves (kept, not timed): {surplus}")
    missing = [h for (h, _), j in zip(hits, asg) if j is None]
    result = dict(moves=moves, hits=[dict(t=h, type=t, move=(None if j is None else j + 1)) for (h, t), j in zip(hits, asg)], surplus=surplus)
    def finish(code, verdict):
        result["verdict"] = verdict; print("verdict:", verdict)
        if a.json: json.dump(result, open(a.json, "w"), indent=1, default=float)
        sys.exit(code)
    if missing and not a.allow_missing:
        finish(2, f"FAILED TAKE: no move for the hit(s) at {missing} s. Nothing is duplicated to fill them; generate another take.")

    anchors = [(h - a.t_in - lead, moves[j]["apex"]) for (h, _), j in zip(hits, asg) if j is not None]
    S, v, info = build_map(anchors, moves, n_out, fps, src_dur)
    print(f"c. time map: {n_out} output frames from source {info['src_range'][0]:.3f}-{info['src_range'][1]:.3f} s")
    print(f"   speed inside moves {info['move_speed'][0]:.3f}-{info['move_speed'][1]:.3f}x, between moves {info['calm_speed'][0]:.3f}-{info['calm_speed'][1]:.3f}x, "
          f"largest change per frame {info['max_dv']:.4f}, anchor error {[round(r, 1) for r in info['resid_ms']]} ms")
    result.update(map=dict(source_seconds=[round(float(s), 5) for s in S], **info))
    probs = limit_problems(info, fps)
    if probs: finish(1, "REJECT: " + "; ".join(probs))
    # a full-size move the plan did not ask for lands wherever it falls: an off-beat hit on screen
    ref = min([moves[j]["size"] for j in used] or [0.0]); grid = np.arange(n_out) / fps; stray = []
    for i in surplus:
        mv = moves[i - 1]
        if mv["size"] >= 0.5 * ref and S[0] <= mv["apex"] <= S[-1]:
            stray.append((i, float(np.interp(mv["apex"], S, grid))))
    result["unplanned"] = [dict(move=i, shot_seconds=t) for i, t in stray]
    if stray:
        txt = ", ".join(f"move {i} ({moves[i - 1]['kind']}) at shot second {t:.2f}" for i, t in stray)
        print(f"   unplanned full-size moves inside the shot: {txt}")
        if not a.allow_surplus:
            finish(2, f"FAILED TAKE: the take has moves the plan did not ask for ({txt}); they would land off the plan. "
                      "Use another take, or pass --allow-surplus if the extra move is wanted.")
    if not a.write: finish(0, "ACCEPT (not rendered: no --write)" + (" with missing hits" if missing else ""))

    st = render(a.clip, S, fps, a.write, a.crf)
    tot = max(st["warped"], 1)
    print(f"d. rendered {a.write}: {st['exact']} source frames used as they are, {st['warped']} motion-compensated in-betweens "
          f"(nearer-warp-only on {100 * st['select_px'] / tot:.2f}% of pixels, nearest-frame fallback on {100 * st['fallback_px'] / tot:.3f}%)")
    print("e. verify:")
    offs, ratio, ok = verify(a.write, roi, [(h - a.t_in, t) for h, t in hits], [j is not None for j in asg], fps, vel, a.lead_frames)
    result.update(offsets_ms=offs, smoothness_ratio=ratio, render=st)
    if not ok: finish(3, "VERIFY FAILED: a hit is outside the window or the output is jerkier than the source; look at the numbers above")
    finish(2 if missing else 0, ("FAILED TAKE (rendered with --allow-missing; the hit(s) at %s s stay empty)" % missing) if missing else "ACCEPT")

if __name__ == "__main__":
    main()
