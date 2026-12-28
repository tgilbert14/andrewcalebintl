#!/usr/bin/env python3
"""video_features.py  VIDEO OUT.npz
One pass over a video. Per frame it stores:
  flow_mag   mean optical-flow speed (Farneback, 320 px wide), px/frame
  flow_dx/dy mean flow vector (camera pan direction)
  impact     Davis-style "visual impact": summed deceleration over 8 flow-direction bins
  c_mag, c_impact  the same two, but only for the middle 40% of the frame width (the performer),
             so background TV flicker and haze count for less
  hist       8x8x8 colour histogram per frame (for slow visual changes: dissolves, morphs)
  diff       mean abs luma difference to previous frame (for cut detection)
  hist_d     colour-histogram distance to previous frame (for cut detection)
  luma       mean brightness (for light-pulse checks)
  wave_*     thin bright blue / pink line ("voice wave") measurements:
             n_blue, n_pink pixel counts, amp_blue, amp_pink (mean |y - baseline| / width)
"""
import sys, cv2, numpy as np

def wave_measure(bgr):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    # thin bright structures only: vertical top-hat removes blurry TVs and haze
    th = cv2.morphologyEx(v, cv2.MORPH_TOPHAT, np.ones((21, 1), np.uint8))
    line = (th > 45) & (v > 120)
    out = {}
    for name, lo, hi in (("blue", 92, 128), ("pink", 138, 178)):
        m = (line & (h >= lo) & (h <= hi) & (s > 70)).astype(np.uint8)
        n = int(m.sum()); amp = 0.0; box = (0, 0, 0, 0)
        if n > 25:
            big = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 41), np.uint8))
            k, lab, st, _ = cv2.connectedComponentsWithStats(big, 8)
            if k > 1:
                i = 1 + int(np.argmax(st[1:, cv2.CC_STAT_WIDTH]))
                x, y, w, hh = st[i, :4]
                ys, xs = np.nonzero(m[y:y + hh, x:x + w])
                if len(ys) > 25 and w > 30:
                    # fit a straight baseline through the line (the helmet may be tilted), then
                    # take each column's furthest lit pixel from it. A flat line gives its own
                    # half-thickness everywhere, so subtract the thin end (10th percentile):
                    # flat = 0, a filled waveform = its mean height, as a fraction of line width.
                    a, b = np.polyfit(xs, ys, 1)
                    dev = np.abs(ys - (a * xs + b))
                    ext = np.zeros(w); np.maximum.at(ext, xs, dev)
                    ext = ext[ext > 0]
                    amp = float((ext.mean() - np.percentile(ext, 10)) / w)
                    box = (int(x), int(y), int(w), int(hh)); n = len(ys)
        out[name] = (n, amp, box)
    return out

def main(path, outp):
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS)
    rows = []; hists = []; prev_g = None; prev_hist = None; prev_bins = None; prev_cb = None
    while True:
        ok, fr = cap.read()
        if not ok: break
        small = cv2.resize(fr, (320, 180), interpolation=cv2.INTER_AREA)
        g = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        hist = cv2.calcHist([small], [0, 1, 2], None, [8, 8, 8], [0, 256] * 3).ravel()
        hist /= hist.sum()
        if prev_g is None:
            mag = dx = dy = imp = d = hd = cmag = cimp = 0.0; bins = np.zeros(8); cb = np.zeros(8)
        else:
            fl = cv2.calcOpticalFlowFarneback(prev_g, g, None, 0.5, 3, 21, 3, 5, 1.1, 0)
            m, a = cv2.cartToPolar(fl[..., 0], fl[..., 1])
            mag = float(m.mean()); dx = float(fl[..., 0].mean()); dy = float(fl[..., 1].mean())
            bins = np.bincount((a / (2 * np.pi) * 8).astype(int).ravel() % 8, weights=m.ravel(), minlength=8) / m.size
            imp = float(np.maximum(prev_bins - bins, 0).sum()) if prev_bins is not None else 0.0
            d = float(cv2.absdiff(g, prev_g).mean()); hd = float(np.abs(hist - prev_hist).sum())
            mc, ac = m[:, 96:224], a[:, 96:224]
            cmag = float(mc.mean())
            cb = np.bincount((ac / (2 * np.pi) * 8).astype(int).ravel() % 8, weights=mc.ravel(), minlength=8) / mc.size
            cimp = float(np.maximum(prev_cb - cb, 0).sum()) if prev_cb is not None else 0.0
        w = wave_measure(fr)
        hists.append(hist.astype(np.float16))
        rows.append([mag, dx, dy, imp, d, hd, float(g.mean()), cmag, cimp,
                     w["blue"][0], w["blue"][1], w["pink"][0], w["pink"][1], *w["blue"][2], *w["pink"][2]])
        prev_g, prev_hist, prev_bins, prev_cb = g, hist, bins, cb
    a = np.array(rows, dtype=np.float32)
    names = "flow_mag flow_dx flow_dy impact diff hist_d luma c_mag c_impact n_blue amp_blue n_pink amp_pink bx by bw bh px py pw ph".split()
    np.savez_compressed(outp, fps=fps, hist=np.array(hists), **{n: a[:, i] for i, n in enumerate(names)})
    print("frames", len(a), "fps", fps)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
