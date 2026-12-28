#!/usr/bin/env python3
"""voice_wave.py  CLIP.mp4  OUT.mp4  --song-start SECONDS  --vocals VOCALS_STEREO
                 [--map map.json] [--overrides song-wave.json] [--line-color auto|cyan|blue|pink|green|red|white]
                 [--mux song.wav] [--search x,y,r] [--check-only] [--frames DIR]

Erases the generated line on the helmet screen and draws the real voice waves from the vocal stem.

  blue = lead voice, pink = chorus / answer voices, both drawn (weaving) when both sing,
  one flat calm blue line when nobody sings. Height follows loudness, shape follows 3 frequency
  bands, fast attack and soft release. The wave follows the screen: position, length, tilt and
  bow of the generated line are tracked on every frame, and the wave is kept inside the glass.

Inputs
  --song-start   song second that clip time 0 shows (take it from the plan / timing map; measured, never BPM)
  --vocals       stereo vocal stem: mid (L+R) = lead voice, side (L-R) = chorus / answer stack.
                 Or give two mono stems with --lead and --answer instead.
  --map          timing map JSON; words are read from "words" (or "voices"."words"):
                 {"start","end","text","voice"}; voice "lead" or "answer"/"chorus". A sung word always
                 gets a wave in its voice's colour, also where the stem lost it.
  --overrides    per-song hand corrections, all in measured song seconds (see OVERRIDES below)
  --mux          put this song on the output, starting at --song-start

OVERRIDES (JSON, every key optional)
  {"gate_db": -40, "side_bleed": 0.6, "deep_lead": true, "chorus_gain": 1.6,
   "lead_gain":   [[from, to, gain], ...],          lift (or cut) the lead line in a span
   "chorus_gain_spans": [[from, to, gain], ...],
   "lead_copy":   [{"from": [a, b], "to": [start, start, ...]}],   stem lost a repeat: redraw it from span a..b
   "other_voice": [[from, to], ...],                centre voice that is NOT the lead: draw it pink, no blue
   "answer_shouts": [t, ...] or [[from, to], ...]   shouted answers that sit in the centre: pink and big
  }

Output
  OUT.mp4, OUT.mp4.wave.json (track, levels, drawn heights, report). The report is always printed:
  frames where the line was not found, % of sung time with a visible wave, correlation of wave height
  with loudness, lag in frames (cross-correlation of drawn height against the vocal level; must be
  within +-1), and colour of every answer shout. --check-only re-measures an existing OUT.mp4.
Exit code 0 = all checks pass, 2 = a check failed, 1 = could not run.
"""
import sys, os, json, argparse, subprocess, tempfile
import numpy as np, cv2
from scipy.signal import butter, sosfiltfilt
from scipy.ndimage import gaussian_filter1d, median_filter

SR = 12000
BLUE_CORE, BLUE_GLOW = (255, 215, 120.), (255, 130, 30.)      # BGR
PINK_CORE, PINK_GLOW = (205, 120, 255.), (165, 45, 255.)
ANSWER_NAMES = ("answer", "chorus", "backing", "other", "choir")


# ------------------------------------------------------------------ video in / out
def probe(path):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height,r_frame_rate", "-of", "json", path], capture_output=True, text=True)
    s = json.loads(o.stdout)["streams"][0]; a, b = s["r_frame_rate"].split("/")
    return int(s["width"]), int(s["height"]), float(a) / float(b), s["r_frame_rate"]

def frames(path, W, H):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-an", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
                         stdout=subprocess.PIPE)
    n = W * H * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 3)
    p.wait()

def audio(path, ch):
    o = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"],
                       capture_output=True)
    if o.returncode or not o.stdout: sys.exit(f"cannot read audio {path}: {o.stderr.decode()[:200]}")
    return np.frombuffer(o.stdout, np.float32).reshape(-1, ch)


# ------------------------------------------------------------------ voices -> per-frame levels
def levels(a, N, fps, t0):
    """Per-frame levels on a grid that is exact for this clip: grid frame k shows song time tg0 + k/fps and
    its level is the RMS of the audio that plays while that frame is on screen. Returns dict of clip arrays."""
    ov = json.load(open(a.overrides)) if a.overrides else {}
    if a.lead and a.answer:
        MID, SIDE = audio(a.lead, 1)[:, 0], audio(a.answer, 1)[:, 0]
        n = min(len(MID), len(SIDE)); MID, SIDE = MID[:n], SIDE[:n]; split = True
    else:
        st = audio(a.vocals, 2); MID = (st[:, 0] + st[:, 1]) / 2; SIDE = (st[:, 0] - st[:, 1]) / 2; split = False
    k0 = int(np.floor(t0 * fps)); tg0 = t0 - k0 / fps                      # grid frame k0 = clip frame 0
    K = max(int((len(MID) / SR - tg0) * fps), k0 + N) + 2
    edges = np.round((tg0 + np.arange(K + 1) / fps) * SR).astype(np.int64)
    def env(x):
        c = np.concatenate([[0.0], np.cumsum(x.astype(np.float64) ** 2)])
        e = np.clip(edges, 0, len(x)); d = np.maximum(e[1:] - e[:-1], 1)
        return np.sqrt(np.maximum(c[e[1:]] - c[e[:-1]], 0) / d)
    band = lambda x, lo, hi: sosfiltfilt(butter(4, (lo, hi), "bandpass", fs=SR, output="sos"), x)   # zero phase: no delay
    def follow(e):                                                          # quick to open, soft to close
        o = np.zeros_like(e); v = 0.0
        for i, x in enumerate(e):
            v += (x - v) * (a.attack if x > v else a.release); o[i] = v
        return o
    ix = lambda t: int(round((t - tg0) * fps))                              # song second -> grid frame
    span = lambda p, q: slice(max(0, ix(p)), max(0, ix(q)))

    em, es = env(MID), env(SIDE)
    gate = 10 ** (ov.get("gate_db", -40) / 20)
    loud = em[em > 10 ** (-38 / 20)]
    ref = float(np.percentile(loud, 96)) if len(loud) else 1e-3
    if split:
        lead = em.copy(); lead[em < gate] = 0
    else:
        lead = np.clip(em - ov.get("side_bleed", 0.6) * es, 0, None); lead[em < gate] = 0
        if ov.get("deep_lead", True):       # a low lead voice doubled wide is lost by centre-minus-sides: catch its low end
            lo = lambda x: env(band(x, 80, 260))
            deep = np.clip(lo(MID) - 1.25 * lo(SIDE), 0, None)
            lead = np.maximum(lead, np.where(es > .3 * em, np.minimum(14 * deep, 1.15 * ref), 0))
    for p, q, g in ov.get("lead_gain", []): lead[span(p, q)] *= g
    for c in ov.get("lead_copy", []):
        s = span(*c["from"]); n = s.stop - s.start
        for t in c["to"]:
            d = ix(t); m = min(n, len(lead) - d)
            if m > 0: lead[d:d + m] = np.maximum(lead[d:d + m], lead[s.start:s.start + m])
    cho = ov.get("chorus_gain", 1.6 if not split else 1.0) * es; cho[es < gate * .6] = 0
    for p, q, g in ov.get("chorus_gain_spans", []): cho[span(p, q)] *= g

    words = []
    if a.map:
        m = json.load(open(a.map))
        for w in (m.get("words") or (m.get("voices") or {}).get("words") or []):
            if isinstance(w, dict): words.append((float(w["start"]), float(w["end"]), str(w.get("text", w.get("word", ""))), str(w.get("voice", "lead")).lower()))
            else: words.append((float(w[0]), float(w[1]), str(w[2]), str(w[3]).lower() if len(w) > 3 and isinstance(w[3], str) else "lead"))
    shouts = []                                                             # answers that sit in the centre: pink, big
    for s in ov.get("answer_shouts", []):
        shouts.append((s - .06, s + .27, s) if np.isscalar(s) else (s[0], s[1], s[0]))
    for p, q, tx, v in words:
        if v in ANSWER_NAMES: shouts.append((p - .03, q, p))
    for p, q, _ in shouts:
        w = span(p, q); cho[w] = np.maximum(cho[w], np.minimum(1.6 * em[w], 1.2 * ref)); lead[w] *= .25
    for p, q in ov.get("other_voice", []):
        w = span(p, q); cho[w] = np.maximum(cho[w], 1.25 * em[w]); lead[w] = 0

    def cut(e):                                                             # grid frames k0 .. k0+N-1; before the song = silence
        e = np.pad(e, (max(0, -k0), max(0, k0 + N - len(e)))); s0 = max(k0, 0)
        return e[s0:s0 + N]
    def voice(sig, lv):
        B = [cut(follow(env(band(sig, *b)))) for b in ((90, 400), (400, 1500), (1500, 5000))]
        S = sum(B) + 1e-9
        return [b / S for b in B], np.clip(cut(follow(lv)) / ref, 0, 1.25), np.clip(cut(lv) / ref, 0, 1.25)
    BL, FL, RL = voice(MID, lead); BC, FC, RC = voice(SIDE, cho)
    # sung words: a word always shows, in its voice's colour, also where the stem lost it
    wl, wc = np.zeros(N, bool), np.zeros(N, bool); tt = t0 + (np.arange(N) + .5) / fps
    for p, q, tx, v in words:
        (wc if v in ANSWER_NAMES else wl)[(tt >= p) & (tt <= q)] = True
    return dict(BL=BL, BC=BC, FL=FL, FC=FC, RL=RL, RC=RC, wl=wl, wc=wc, words=words, ref=ref,
                shouts=[s for s in shouts if t0 <= s[2] < t0 + N / fps])

def amplitude(F, word, floor):
    """0..1 height from the followed level: big only where the voice is big, but never invisible while sung."""
    A = (F / 1.25) ** 1.5
    A = np.maximum(A, floor * np.clip(F / .04, 0, 1))
    return np.where(word, np.maximum(A, floor), A)


# ------------------------------------------------------------------ find and track the line
def colour_score(f, mode):
    b, g, r = [f[..., k].astype(np.int16) for k in range(3)]
    if mode in ("cyan", "blue"): s = b - r
    elif mode == "pink": s = (r - g) + (b - g) // 2
    elif mode == "green": s = g - np.maximum(r, b)
    elif mode == "red": s = r - np.maximum(g, b)
    elif mode == "white": s = np.minimum(np.minimum(b, g), r)
    else: s = np.maximum(np.maximum(b, g), r) - np.minimum(np.minimum(b, g), r)      # any saturated colour
    return np.clip(s, 0, 255).astype(np.uint8)

def lineness(f, mode, k=9):
    """Thin (in height) bright saturated structure: white top-hat of the colour score with a tall kernel."""
    return cv2.morphologyEx(colour_score(f, mode), cv2.MORPH_TOPHAT, np.ones((k, 1), np.uint8))

def find(f, mode, c=None, rad=None, Lprev=None, minlen=12):
    H, W = f.shape[:2]
    if c is None: x0, y0, x1, y1 = 0, 0, W, H
    else: x0, x1, y0, y1 = [int(z) for z in (max(0, c[0] - rad), min(W, c[0] + rad), max(0, c[1] - rad * .7), min(H, c[1] + rad * .7))]
    if x1 - x0 < 8 or y1 - y0 < 8: return None
    k = 9 if Lprev is None else int(np.clip(Lprev * .12, 7, 31)) | 1
    th = lineness(f[y0:y1, x0:x1], mode, k)
    thr = max(14, .35 * float(np.percentile(th, 99.9)))
    m = (th > thr).astype(np.uint8)
    n, l, s, _ = cv2.connectedComponentsWithStats(cv2.dilate(m, np.ones((3, 9), np.uint8)))
    best = None
    for j in range(1, n):
        if s[j, 2] < minlen or s[j, 3] > max(8, s[j, 2] * .6): continue
        sub = (slice(s[j, 1], s[j, 1] + s[j, 3]), slice(s[j, 0], s[j, 0] + s[j, 2]))
        ys, xs = np.where((l[sub] == j) & (m[sub] > 0))
        if len(xs) < minlen: continue
        ys = ys + s[j, 1]; xs = xs + s[j, 0]; wt = th[ys, xs].astype(float)
        xa, xb = np.percentile(xs, 1), np.percentile(xs, 99); w = xb - xa
        if w < minlen: continue
        xm = (xa + xb) / 2
        p = np.polyfit(xs - xm, ys, 2, w=wt)
        res = np.sqrt(np.average((np.polyval(p, xs - xm) - ys) ** 2, weights=wt))
        ya, yb, ym = np.polyval(p, xa - xm), np.polyval(p, xb - xm), np.polyval(p, 0)
        if res > max(1.6, .035 * w) or abs(yb - ya) > w: continue          # not a thin line, or steeper than 45 degrees
        sc = w * wt.mean()
        if c is not None:
            d2 = (xm + x0 - c[0]) ** 2 + (ym + y0 - c[1]) ** 2
            sc *= np.exp(-d2 / (2 * (.6 * (Lprev or rad)) ** 2))
        if best is None or sc > best[-1]:
            best = (xa + x0, ya + y0, xb + x0, yb + y0, ym - (ya + yb) / 2, sc)
    return best

def track(path, W, H, mode, search=None):
    P, c, L, miss = [], None, None, 0
    minlen = max(12, int(W * .015)); keep = []
    def step(f, c, L, miss):
        if c is None:
            if search: r = find(f, mode, (search[0] * W, search[1] * H), search[2] * W, None, minlen)
            else: r = find(f, mode, None, None, None, minlen)
            if r is not None and r[-1] < 600: r = None                     # too weak to trust as a first catch
        else:
            r = find(f, mode, c, L * min(.8 + .1 * miss, 1.6), L, minlen)
            if r is not None and abs(np.hypot(r[2] - r[0], r[3] - r[1]) - L) > (.22 + .04 * min(miss, 8)) * L: r = None
        return r
    for f in frames(path, W, H):
        r = step(f, c, L, miss)
        if r is None: P.append([np.nan] * 5); miss += 1
        else:
            P.append(r[:5]); c = ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2); L = np.hypot(r[2] - r[0], r[3] - r[1]); miss = 0
        if len(keep) < 240 and c is None: keep.append(f.copy())           # frames before the first catch
    P = np.array(P, float).reshape(-1, 5); N = len(P)
    good = np.where(~np.isnan(P[:, 0]))[0]
    if not len(good): return P, np.ones(N, bool)
    if good[0] > 0:                                                         # follow it backwards from the first catch
        r = P[good[0]]; c = ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2); L = np.hypot(r[2] - r[0], r[3] - r[1]); miss = 0
        for i in range(min(good[0], len(keep)) - 1, -1, -1):
            r = step(keep[i], c, L, miss)
            if r is None: miss += 1
            else: P[i] = r[:5]; c = ((r[0] + r[2]) / 2, (r[1] + r[3]) / 2); L = np.hypot(r[2] - r[0], r[3] - r[1]); miss = 0
    bad = np.isnan(P[:, 0]); g = np.where(~bad)[0]
    for k in range(5):
        q = P[:, k]; q[bad] = np.interp(np.where(bad)[0], g, q[g])
        P[:, k] = gaussian_filter1d(median_filter(q, 3, mode="nearest"), .6, mode="nearest")
    return P, bad


# ------------------------------------------------------------------ geometry on one frame
def patch_geom(P, W, H, pad=.85):
    xa, ya, xb, yb, sag = P
    L = float(np.hypot(xb - xa, yb - ya)); cx, cy = (xa + xb) / 2, (ya + yb) / 2
    R = int(L * pad) + 4
    x0, y0, x1, y1 = max(0, int(cx) - R), max(0, int(cy) - R), min(W, int(cx) + R), min(H, int(cy) + R)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    ex, ey = (xb - xa) / L, (yb - ya) / L
    u = (xx - cx) * ex + (yy - cy) * ey
    w = -(xx - cx) * ey + (yy - cy) * ex
    w = w - sag * np.clip(1 - (2 * u / L) ** 2, 0, None)                   # w = 0 on the bowed line
    return L, cx, cy, ex, ey, sag, (x0, y0, x1, y1), u, w

def glass_mask(p, u, w, L):
    """The screen glass around the line: pixels close in colour to the glass next to the line, connected to it."""
    sm = cv2.GaussianBlur(p, (0, 0), 1.2).astype(np.float32)
    near = (np.abs(u) < .4 * L) & (np.abs(w) > max(3, .05 * L)) & (np.abs(w) < max(6, .13 * L))
    if near.sum() < 20: return None
    ref = np.median(sm[near], 0)
    lum = sm.mean(2); dark = np.percentile(lum, 8)
    tol = np.clip(.55 * np.linalg.norm(ref - dark), 28, 90)
    m = (np.linalg.norm(sm - ref, axis=2) < tol) & (np.abs(u) < .8 * L) & (np.abs(w) < .8 * L)
    m |= (np.abs(u) < .5 * L) & (np.abs(w) < max(3, .05 * L))             # the line itself lies on the glass
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    seed = (np.abs(u) < .3 * L) & (np.abs(w) < max(4, .08 * L))
    n, l = cv2.connectedComponents(m)
    ids = np.unique(l[seed & (m > 0)])
    if not len(ids): return None
    m = np.isin(l, ids)
    return m if m.sum() > .1 * L * L else None

def room(m, u, w, L):
    """How far the glass reaches above and below the line (px, measured across the line)."""
    ins = []
    for sgn in (-1, 1):
        d = []
        for s in np.linspace(-.7, .7, 15):
            col = (np.abs(u - s * L / 2) < 1.0) & (w * sgn > 0)
            out = col & ~m
            d.append(np.abs(w[out]).min() if out.any() else (np.abs(w[col]).max() if col.any() else 0))
        ins.append(float(np.percentile(d, 20)))
    return ins


# ------------------------------------------------------------------ draw
def render(a, W, H, fps, fpsr, N, P, lv, t0, tmp_out):
    # pass A: glass on every frame -> how tall the wave may be
    G = []; rooms = np.zeros((N, 2))
    for i, f in enumerate(frames(a.clip, W, H)):
        if i >= N: break
        L, cx, cy, ex, ey, sag, (x0, y0, x1, y1), u, w = patch_geom(P[i], W, H)
        m = glass_mask(f[y0:y1, x0:x1], u, w, L)
        if m is None: rooms[i] = np.nan
        else: rooms[i] = room(m, u, w, L)
        G.append(m)
    Ls = np.hypot(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1])
    noglass = np.isnan(rooms[:, 0]); rooms[noglass] = (.3 * Ls[noglass])[:, None]
    rm = median_filter(np.minimum(rooms[:, 0], rooms[:, 1]), 7, mode="nearest")
    amp = gaussian_filter1d(np.clip(.8 * rm, .10 * Ls, .34 * Ls), 1.5, mode="nearest")   # px, peak wave height
    floor = np.clip(3.0 / amp, .12, .5)
    AL = amplitude(lv["FL"], lv["wl"], floor); AC = amplitude(lv["FC"], lv["wc"], floor)

    wr = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", fpsr,
                           "-i", "-", "-c:v", "libx264", "-crf", "11", "-preset", "fast", "-pix_fmt", "yuv420p", tmp_out],
                          stdin=subprocess.PIPE)
    rng = np.random.default_rng(1); SS = 4
    BL, BC = lv["BL"], lv["BC"]
    for i, f in enumerate(frames(a.clip, W, H)):
        if i >= N: break
        L, cx, cy, ex, ey, sag, (x0, y0, x1, y1), u, w = patch_geom(P[i], W, H)
        p = f[y0:y1, x0:x1].copy(); ph, pw = p.shape[:2]
        gm = G[i] if G[i] is not None else (np.abs(u) < .56 * L) & (np.abs(w) < .36 * L)
        # ---- erase the generated line (and anything line-like the model drew on the glass)
        zone = (np.abs(u) < .62 * L) & (np.abs(w) < max(.30 * L, 6)) & cv2.dilate(gm.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
        th = lineness(p, a.line_color, int(np.clip(L * .12, 7, 31)) | 1)
        m = ((th > 9) & zone) | ((np.abs(w) < 2.2) & (np.abs(u) < .53 * L))
        m = cv2.dilate(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * max(2, int(L * .035)) + 1,) * 2))
        cl = cv2.inpaint(p, m, 4, cv2.INPAINT_TELEA); sm = cv2.GaussianBlur(cl, (0, 0), max(1.5, L * .04))
        al = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)[..., None]
        base = cl * (1 - al) + (sm + rng.normal(0, 1.4, (ph, pw))[..., None]) * al
        out = base.copy()
        # ---- the new lines
        s = np.linspace(-1, 1, 400); win = np.cos(s * np.pi / 2) ** 2.2; X = s * L / 2 * .97
        t = t0 + i / fps                                                    # song time: the ripple runs on across cuts
        fq = float(np.clip(L / 260, .42, 1))                                # fewer ripples on a small screen, so they read
        thick = max(1.6, L * .02)
        def line(y, core, glow, alpha, out):
            y = y + sag * (1 - s ** 2)
            px = cx - x0 + X * ex - y * ey; py = cy - y0 + X * ey + y * ex
            can = np.zeros((ph * SS, pw * SS), np.uint8)
            cv2.polylines(can, [np.round(np.stack([px, py], 1) * SS).astype(np.int32)], False, 255, max(2, int(round(thick * SS))), cv2.LINE_AA)
            ln = cv2.resize(can, (pw, ph), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
            g1 = cv2.GaussianBlur(ln, (0, 0), max(1.0, L * .02)); g2 = cv2.GaussianBlur(ln, (0, 0), max(2.5, L * .06))
            k = np.clip(cv2.GaussianBlur(ln, (0, 0), .5) * 1.1, 0, 1)[..., None] * alpha
            out = out + (g1 * .5 + g2 * .7)[..., None] * np.array(glow) * (1 - k) * alpha
            return out * (1 - k) + np.array(core) * k
        sn = lambda cyc, spd, ph0: np.sin(2 * np.pi * (cyc * fq * s + spd * t) + ph0)
        yc = (BC[0][i] * sn(2.6, .9, .7) + BC[1][i] * sn(4.6, -1.3, 2.1) + BC[2][i] * .8 * sn(7.5, 1.9, 0)) * win
        yl = (BL[0][i] * sn(4.0, -1.1, 0) + BL[1][i] * sn(7.0, 1.7, 1) + BL[2][i] * .9 * sn(12, -2.3, 2)) * win
        # the tallest peak is exactly the loudness: height says how loud, the bands only say what shape
        yc = yc / max(np.abs(yc).max(), .25) * AC[i] * amp[i]
        yl = yl / max(np.abs(yl).max(), .25) * AL[i] * amp[i]
        ac = float(np.clip(AC[i] / (floor[i] * .6), 0, 1))                  # the pink line only exists while the chorus sings
        if ac > 0: out = line(yc, PINK_CORE, PINK_GLOW, ac, out)
        out = line(yl, BLUE_CORE, BLUE_GLOW, 1.0, out)
        # ---- keep everything on the glass
        ga = cv2.GaussianBlur(cv2.erode(gm.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 1.0)
        ga = np.maximum(ga, ((np.abs(w) < 2.5) & (np.abs(u) < .5 * L)).astype(np.float32))
        ga = (ga * ((np.abs(u) < .62 * L) & (np.abs(w) < amp[i] / .8 + 2)))[..., None]
        out = base + (out - base) * ga
        o = f.copy(); o[y0:y1, x0:x1] = np.clip(out, 0, 255).astype(np.uint8); wr.stdin.write(o.tobytes())
    wr.stdin.close(); wr.wait()
    return amp, AL, AC, int(noglass.sum())


# ------------------------------------------------------------------ measure what was drawn, from the written file
def measure(path, W, H, N, P):
    """Per frame: height (px across the line) reached by the blue line and by the pink line."""
    hb, hp = np.zeros(N), np.zeros(N)
    for i, f in enumerate(frames(path, W, H)):
        if i >= N: break
        L, cx, cy, ex, ey, sag, (x0, y0, x1, y1), u, w = patch_geom(P[i], W, H)
        p = f[y0:y1, x0:x1].astype(np.int16); b, g, r = p[..., 0], p[..., 1], p[..., 2]
        zone = (np.abs(u) < .5 * L) & (np.abs(w) < .45 * L)
        for mask, wt, store in ((zone & (b - r > 60) & (b > 150) & (g > r), b - r, hb), (zone & (r - g > 60) & (r > 150) & (b > g), r - g, hp)):
            if mask.sum() < 4: continue
            col = np.round(u[mask]).astype(int); col -= col.min(); ww = wt[mask].astype(float)
            cen = np.bincount(col, w[mask] * ww) / np.maximum(np.bincount(col, ww), 1e-9)
            cnt = np.bincount(col)
            if (cnt > 0).any(): store[i] = float(np.percentile(np.abs(cen[cnt > 0]), 97))
    return hb, hp

def xlag(h, e, maxlag=6):
    """Lag (frames, + = picture late) at which drawn height h best matches level e; sub-frame by parabola."""
    if h.std() < 1e-6 or e.std() < 1e-6: return None, None
    lags = np.arange(-maxlag, maxlag + 1); c = []
    for d in lags:
        x, y = (h[d:], e[:len(e) - d]) if d >= 0 else (h[:d], e[-d:])
        c.append(np.corrcoef(x, y)[0, 1])
    c = np.array(c); j = int(np.argmax(c)); off = 0.0
    if 0 < j < len(c) - 1:
        den = c[j - 1] - 2 * c[j] + c[j + 1]
        if abs(den) > 1e-9: off = .5 * (c[j - 1] - c[j + 1]) / den
    return float(lags[j] + off), float(c[j])

def report(a, fps, t0, N, bad, lv, hb, hp, amp, extra):
    RL, RC = lv["RL"], lv["RC"]
    sung_l = (RL > .05) | lv["wl"]; sung_c = (RC > .05) | lv["wc"]; sung = sung_l | sung_c
    vis_px = 1.0
    seen = np.where(sung_l & sung_c, np.maximum(hb, hp), np.where(sung_c, np.maximum(hp, hb), hb)) > vis_px
    cover = 100 * (seen & sung).sum() / max(1, sung.sum())
    scale = np.maximum(np.asarray(amp, float), 1.0) / max(float(np.median(amp)), 1.0)   # a camera push changes the size of the screen:
    hbn, hpn = hb / scale, hp / scale                                                    # compare heights at one screen size
    tot = np.maximum(hbn, hpn); lvl = np.maximum(RL, RC) ** 1.5
    corr = float(np.corrcoef(tot, lvl)[0, 1]) if tot.std() > 0 and lvl.std() > 0 else 0.0
    lag, lagc = xlag(tot, lvl)                                              # per voice only where that voice really sings
    lagb = xlag(hbn, RL ** 1.5)[0] if (RL > .15).sum() >= 12 else None
    lagp = xlag(hpn, RC ** 1.5)[0] if (RC > .15).sum() >= 12 else None
    quiet = ~sung & (np.maximum(lv["FL"], lv["FC"]) < .02)
    flat = float(np.percentile(np.maximum(hb, hp)[quiet], 95)) if quiet.any() else None
    rep = dict(frames=N, line_not_found=int(bad.sum()), line_not_found_frames=np.where(bad)[0].tolist()[:200],
               sung_frames=int(sung.sum()), sung_with_wave_pct=round(cover, 1),
               height_loudness_corr=round(corr, 3), lag_frames=None if lag is None else round(lag, 2),
               lag_frames_lead=None if lagb is None else round(lagb, 2), lag_frames_chorus=None if lagp is None else round(lagp, 2),
               flat_when_silent_px=None if flat is None else round(flat, 2), **extra)
    print(f"frames {N}   line not found on {bad.sum()} ({100 * bad.mean():.1f}%)" + (f"  first: {np.where(bad)[0][:12].tolist()}" if bad.any() else ""))
    print(f"sung time with a visible wave: {cover:.1f}%  ({int((seen & sung).sum())} of {int(sung.sum())} sung frames)")
    miss = np.where(sung & ~seen)[0]
    if len(miss):
        runs = np.split(miss, np.where(np.diff(miss) > 1)[0] + 1)
        print("  no wave at song s: " + ", ".join(f"{t0 + r[0] / fps:.2f}-{t0 + (r[-1] + 1) / fps:.2f}" for r in runs[:12]))
    print(f"wave height vs loudness: r = {corr:.2f}")
    print(f"lag, drawn height against vocal level: {lag if lag is None else round(lag, 2)} frames (lead {lagb if lagb is None else round(lagb, 2)}, chorus {lagp if lagp is None else round(lagp, 2)}); + means picture late")
    if flat is not None: print(f"silent frames: line stays within {flat:.1f} px of flat")
    run = 0; longest = 0                                                    # a wave drawn blind for long is not on the screen
    for b in bad:
        run = run + 1 if b else 0; longest = max(longest, run)
    rep["line_not_found_longest_run"] = int(longest)
    if longest > 3: print(f"  line lost for {longest} frames in a row: the wave there is drawn on a guessed position")
    ok = bad.mean() <= .05 and longest <= 3 and cover >= 98 and corr >= .6 and lag is not None and abs(lag) <= 1.0
    sh = []
    for p, q, tm in lv["shouts"]:
        i0, i1 = max(0, int(round((tm - t0) * fps))), min(N, int(round((tm - t0 + .22) * fps)) + 1)
        if i1 <= i0: continue
        pk, bl = float(hp[i0:i1].max()), float(hb[i0:i1].max()); big = .5 * float(amp[i0:i1].mean())   # half the room on that frame
        good = pk >= big and pk > bl
        sh.append(dict(song_s=round(tm, 2), pink_px=round(pk, 1), blue_px=round(bl, 1), ok=bool(good)))
        print(f"answer shout at song {tm:.2f} s: pink {pk:.1f} px, blue {bl:.1f} px (big means >= {big:.1f} px) -> {'OK' if good else 'WRONG'}")
        ok = ok and good
    rep["answer_shouts"] = sh; rep["pass"] = bool(ok)
    print("RESULT:", "PASS" if ok else "FAIL  (need: line found on 95%+ of frames and never lost for more than 3 in a row, wave on 98%+ of sung time, r >= 0.6, lag within +-1 frame, shouts pink and big)")
    return rep


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clip"); ap.add_argument("out")
    ap.add_argument("--song-start", type=float, required=True, help="song second shown at clip time 0")
    ap.add_argument("--vocals", help="stereo vocal stem (mid = lead, side = chorus)")
    ap.add_argument("--lead"); ap.add_argument("--answer")
    ap.add_argument("--map"); ap.add_argument("--overrides")
    ap.add_argument("--line-color", default="auto", choices=["auto", "cyan", "blue", "pink", "green", "red", "white"])
    ap.add_argument("--search", help="x,y,r as fractions of frame width/height/width: where to look for the first catch")
    ap.add_argument("--mux", help="song file to put on the output from --song-start")
    ap.add_argument("--attack", type=float, default=.9); ap.add_argument("--release", type=float, default=.45)
    ap.add_argument("--check-only", action="store_true", help="re-measure an existing OUT and print the report")
    ap.add_argument("--frames", help="folder for close-up check stills of the helmet (every 12th frame)")
    a = ap.parse_args()
    if not a.vocals and not (a.lead and a.answer): sys.exit("give --vocals (stereo stem) or --lead and --answer")
    W, H, fps, fpsr = probe(a.clip); t0 = a.song_start; side = a.out + ".wave.json"
    extra = {}
    if a.check_only:
        sc = json.load(open(side)); P = np.array(sc["track"]); bad = np.array(sc["not_found"], bool); N = len(P)
        amp = np.array(sc["amp_px"]); lv = levels(a, N, fps, t0)
    else:
        search = [float(x) for x in a.search.split(",")] if a.search else None
        P, bad = track(a.clip, W, H, a.line_color, search); N = len(P)
        if bad.all(): sys.exit("no line found on the helmet screen in any frame; try --line-color or --search x,y,r")
        lv = levels(a, N, fps, t0)
        tmp = a.out if not a.mux else tempfile.mktemp(suffix=".mp4", dir=os.path.dirname(os.path.abspath(a.out)))
        amp, AL, AC, noglass = render(a, W, H, fps, fpsr, N, P, lv, t0, tmp)
        extra["glass_not_found_frames"] = noglass
        if a.mux:
            r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-ss", f"{t0:.6f}", "-t", f"{N / fps:.6f}", "-i", a.mux,
                                "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", a.out])
            os.remove(tmp)
            if r.returncode: sys.exit("mux failed")
        L = np.hypot(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1]); tilt = np.degrees(np.arctan2(P[:, 3] - P[:, 1], P[:, 2] - P[:, 0]))
        print(f"{W}x{H} {fps:g} fps; line length {L.min():.0f}-{L.max():.0f} px, tilt {tilt.min():+.1f} to {tilt.max():+.1f} deg, "
              f"wave room {amp.min():.0f}-{amp.max():.0f} px; glass not found on {noglass} frames")
    hb, hp = measure(a.out, W, H, N, P)
    rep = report(a, fps, t0, N, bad, lv, hb, hp, amp, extra)
    json.dump(dict(clip=a.clip, song_start=t0, fps=fps, track=np.round(P, 2).tolist(), not_found=bad.astype(int).tolist(),
                   amp_px=np.round(amp, 2).tolist(), lead_level=np.round(lv["RL"], 3).tolist(), chorus_level=np.round(lv["RC"], 3).tolist(),
                   blue_px=np.round(hb, 2).tolist(), pink_px=np.round(hp, 2).tolist(), report=rep), open(side, "w"))
    if a.frames:
        os.makedirs(a.frames, exist_ok=True)
        for i, f in enumerate(frames(a.out, W, H)):
            if i % 12: continue
            L, cx, cy = np.hypot(P[i, 2] - P[i, 0], P[i, 3] - P[i, 1]), (P[i, 0] + P[i, 2]) / 2, (P[i, 1] + P[i, 3]) / 2
            R = int(L * 1.3); c = f[max(0, int(cy) - R):int(cy) + R, max(0, int(cx) - R):int(cx) + R]
            cv2.imwrite(os.path.join(a.frames, f"f{i:04d}_song{t0 + i / fps:.2f}.png"), cv2.resize(c, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC))
    sys.exit(0 if rep["pass"] else 2)

if __name__ == "__main__":
    main()
