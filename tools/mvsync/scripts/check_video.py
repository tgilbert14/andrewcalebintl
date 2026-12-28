#!/usr/bin/env python3
"""check_video.py  MAP.json  VFEAT.npz  REPORT.json  [--const-bpm 134.78 --const-first 0.15]

Scores a finished (or draft) video against the timing map. Input is the .npz from
video_features.py. Prints a summary and writes every number to REPORT.json.

Scores:
  motion   where movement peaks sit against the beat (signed ms; negative = picture early),
           share inside the tolerance window (picture up to 83 ms early .. 42 ms late),
           vector strength R (0 = unrelated to the beat, 1 = locked), per section, and the
           movement's own tempo (period in beats). Chance level is stated beside each score.
  changes  hard cuts and big visual changes against downbeats and section starts; and for each
           section start in the song, how far away the nearest visual change is.
  pans     camera pan direction reversals, with time and bar.beat.
  waves    on the performer shots: share of sung time with a visible wave, colour against voice,
           waves showing while nobody sings, how well wave height follows loudness, and the
           wave layer's lag against the audio.
If --const-bpm is given, the motion score is also computed against that constant grid, to show
what the makers were aiming at versus where the beat really is.
"""
import sys, json, argparse, numpy as np, scipy.signal as ss, scipy.ndimage as ndi
from scipy.stats import spearmanr

EARLY, LATE = -0.083, 0.042     # picture may lead by 2 frames, lag by 1 (ITU-R BT.1359 detectability)

def beat_offsets(times, beats):
    """signed offset (s) of each time from its nearest beat, and the beat period there"""
    i = np.clip(np.searchsorted(beats, times), 1, len(beats) - 1)
    lo, hi = beats[i - 1], beats[i]
    off = np.where(times - lo < hi - times, times - lo, times - hi)
    return off, hi - lo

def lock_stats(times, beats, div=1):
    if len(times) < 5: return None
    if div != 1:
        idx = np.arange(0, len(beats) - 1 + 1e-9, 1 / div)
        beats = np.interp(idx, np.arange(len(beats)), beats)
    off, per = beat_offsets(np.asarray(times), beats)
    ph = 2 * np.pi * off / per
    R = float(np.hypot(np.cos(ph).mean(), np.sin(ph).mean()))
    mean_off = float(np.angle(np.exp(1j * ph).mean()) / (2 * np.pi) * per.mean())
    return {"n": int(len(off)), "median_abs_ms": round(1000 * float(np.median(np.abs(off)))),
            "chance_median_abs_ms": round(1000 * float(per.mean()) / 4),
            "in_window_pct": round(100 * float(((off >= EARLY) & (off <= LATE)).mean())),
            "chance_in_window_pct": round(100 * (LATE - EARLY) / float(per.mean())),
            "vector_strength": round(R, 2), "R_needed_for_significance": round(float(np.sqrt(3 / len(off))), 2),
            "mean_signed_ms": round(1000 * mean_off)}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("map"); ap.add_argument("vfeat"); ap.add_argument("report")
    ap.add_argument("--const-bpm", type=float); ap.add_argument("--const-first", type=float, default=0.0)
    a = ap.parse_args()
    m = json.load(open(a.map)); v = np.load(a.vfeat); fps = float(v["fps"])
    n = len(v["diff"]); tv = np.arange(n) / fps
    beats = np.array(m["beats"]); db = int(round((m["grid"]["first_downbeat"] - beats[0]) / m["grid"]["beat_period"]))
    downs = beats[db::4]; secs = m["sections"]
    def barbeat(t):
        b = round(float(np.interp(t, beats, np.arange(len(beats)))) - db, 1)
        return f"bar {int(b // 4) + 1} beat {b % 4 + 1:.1f}"
    rep = {"video_frames": n, "fps": fps}
    # ---------- cuts ----------
    hd = v["hist_d"]
    cut = np.nonzero((hd > 0.5) & (hd > 4 * ndi.median_filter(hd, 25) + 0.2))[0]
    notcut = np.ones(n, bool)
    for c in cut: notcut[max(0, c - 1):c + 2] = False
    # big visual changes: half-second sums of histogram change, peaks well above the local norm
    if "hist" in v:
        # slow changes (dissolves, morphs, a new place): colour histogram now vs one second later
        hh = v["hist"].astype(np.float32); k1 = int(fps)
        acc = np.r_[np.zeros(k1 // 2), np.abs(hh[k1:] - hh[:-k1]).sum(1), np.zeros(k1 - k1 // 2)]
        for c in cut: acc[max(0, c - k1):c + k1] = 0
        pk, pr = ss.find_peaks(acc, height=0.8, prominence=0.4, distance=int(2 * fps))
    else:
        acc = ndi.uniform_filter1d(np.where(notcut, hd, 0), 12) * 12
        pk, pr = ss.find_peaks(acc, prominence=max(0.6, 3 * np.median(acc)), distance=int(fps))
    changes = sorted([(float(tv[c]), "hard cut") for c in cut] + [(float(tv[p]), "soft change") for p in pk])
    ch_t = np.array([c[0] for c in changes])
    def near(x, arr): return float(arr[np.argmin(np.abs(arr - x))] - x) if len(arr) else None
    sec_t = np.array([s["start"] for s in secs[1:]])
    rep["changes"] = [{"t": round(t, 2), "kind": k, "bar_beat": barbeat(t),
                       "to_nearest_downbeat_ms": round(-1000 * near(t, downs)),
                       "to_nearest_section_start_s": round(-near(t, sec_t), 2)} for t, k in changes]
    rep["sections_vs_picture"] = [{"section": s["index"], "start": s["start"], "bar": s["start_bar"], "level": s["level"],
                                   "nearest_visual_change_s": (round(near(s["start"], ch_t), 2) if len(ch_t) else None)} for s in secs[1:]]
    d = np.array([abs(x["nearest_visual_change_s"]) for x in rep["sections_vs_picture"] if x["nearest_visual_change_s"] is not None])
    bp = m["grid"]["beat_period"]
    rep["section_starts_with_visual_change_within_1_beat_pct"] = round(100 * float((d <= bp).mean())) if len(d) else 0
    rep["visual_changes_within_2_frames_of_a_downbeat_pct"] = round(100 * float(np.mean([abs(c["to_nearest_downbeat_ms"]) <= 84 for c in rep["changes"]]))) if changes else 0
    # ---------- motion ----------
    mag = np.where(notcut, v["flow_mag"], np.nan)
    mag = np.where(np.isnan(mag), np.interp(tv, tv[notcut], v["flow_mag"][notcut]), mag)
    imp = np.where(notcut, v["impact"], 0)
    def peaks(x, win=int(fps * 2)):
        base = ndi.median_filter(x, win); sd = np.sqrt(ndi.uniform_filter1d((x - base) ** 2, win)) + 1e-6
        z = (x - base) / sd
        p, _ = ss.find_peaks(z, height=1.2, prominence=1.0, distance=3)
        # sub-frame peak time by parabola through the 3 points
        p = p[(p > 0) & (p < len(x) - 1)]
        dlt = 0.5 * (x[p - 1] - x[p + 1]) / (x[p - 1] - 2 * x[p] + x[p + 1] - 1e-12)
        return tv[p] + np.clip(dlt, -0.5, 0.5) / fps - 0.5 / fps     # flow at frame i describes i-1 -> i
    speed_pk, hit_pk = peaks(mag), peaks(imp)
    c_hit = peaks(np.where(notcut, v["c_impact"], 0)) if "c_impact" in v else None
    rep["motion"] = {"speed_peaks_vs_beat": lock_stats(speed_pk, beats), "stops_vs_beat": lock_stats(hit_pk, beats),
                     "speed_peaks_vs_half_beat": lock_stats(speed_pk, beats, 2), "stops_vs_half_beat": lock_stats(hit_pk, beats, 2)}
    if c_hit is not None: rep["motion"]["performer_region_stops_vs_beat"] = lock_stats(c_hit, beats)
    if a.const_bpm:
        cb = np.arange(a.const_first, tv[-1] + 1, 60 / a.const_bpm)
        rep["motion"]["stops_vs_constant_grid"] = lock_stats(hit_pk, cb)
        rep["motion"]["speed_peaks_vs_constant_grid"] = lock_stats(speed_pk, cb)
    per_sec = []
    for s in secs:
        sel = lambda p: p[(p >= s["start"]) & (p < s["end"])]
        seg = (tv >= s["start"]) & (tv < s["end"])
        x = mag[seg] - ndi.uniform_filter1d(mag[seg], int(fps * 2)); row = {"section": s["index"], "start": s["start"], "bars": s["bars"], "level": s["level"]}
        if seg.sum() > fps * 4 and x.std() > 0:
            # movement's own period: strongest autocorrelation peak between 0.5 and 8 beats
            ac = np.correlate(x, x, "full")[len(x) - 1:]; ac /= ac[0]
            lags = np.arange(len(ac)) / fps / bp
            ok = (lags >= 0.5) & (lags <= 8)
            pk2, _ = ss.find_peaks(np.where(ok, ac, -1))
            if len(pk2):
                best = pk2[np.argmax(ac[pk2])]
                row.update({"movement_period_beats": round(float(lags[best]), 2), "periodicity_strength": round(float(ac[best]), 2)})
        row["mean_speed_px"] = round(float(mag[seg].mean()), 2) if seg.any() else 0
        st = lock_stats(sel(c_hit if c_hit is not None else hit_pk), beats); sp = lock_stats(sel(speed_pk), beats)
        if st: row.update({"stops_n": st["n"], "stops_in_window_pct": st["in_window_pct"], "stops_R": st["vector_strength"], "stops_mean_ms": st["mean_signed_ms"]})
        if sp: row.update({"speed_R": sp["vector_strength"], "speed_mean_ms": sp["mean_signed_ms"]})
        per_sec.append(row)
    rep["motion"]["per_section"] = per_sec
    # energy match: does the picture move more when the song is louder? (bar level)
    bar_t = np.r_[downs, downs[-1] + 4 * bp]
    bar_speed = np.array([mag[(tv >= x) & (tv < y)].mean() if ((tv >= x) & (tv < y)).any() else np.nan for x, y in zip(bar_t[:-1], bar_t[1:])])
    en = np.array([b["energy"] for b in m["bars_detail"]]); k = min(len(en), len(bar_speed)); okb = ~np.isnan(bar_speed[:k])
    rep["motion"]["song_energy_vs_picture_motion_spearman"] = round(float(spearmanr(en[:k][okb], bar_speed[:k][okb])[0]), 2)
    # ---------- pans ----------
    dx = ndi.uniform_filter1d(np.where(notcut, v["flow_dx"], 0), int(fps))
    strong = np.abs(dx) > 0.25; sign = np.sign(dx); pans = []; last = 0; last_i = 0
    for i in range(n):
        if strong[i]:
            if last != 0 and sign[i] != last and (i - last_i) < fps * 3:
                tt = float(tv[(i + last_i) // 2])
                pans.append({"t": round(tt, 2), "bar_beat": barbeat(tt), "from": "right" if last > 0 else "left", "to": "right" if sign[i] > 0 else "left",
                             "at_section_start": bool(len(sec_t) and np.abs(sec_t - tt).min() <= bp)})
            last, last_i = sign[i], i
    rep["pan_reversals"] = pans
    # ---------- waves ----------
    def okbox(x, y, w): c = x + w / 2; return (w >= 50) & (c > 380) & (c < 900) & (y < 420)
    ab = np.where(okbox(v["bx"], v["by"], v["bw"]), v["amp_blue"], 0); apk = np.where(okbox(v["px"], v["py"], v["pw"]), v["amp_pink"], 0)
    has_box = okbox(v["bx"], v["by"], v["bw"]) | okbox(v["px"], v["py"], v["pw"])
    perf = ndi.uniform_filter1d(has_box.astype(float), int(fps * 2)) > 0.5
    TH = 0.015
    B = ndi.maximum_filter1d(ab, 7) > TH; Pk = ndi.maximum_filter1d(apk, 7) > TH
    env = m["envelopes"]; k = min(n, len(env["lead"]))
    lead = np.zeros(n); ans = np.zeros(n); lead[:k] = env["lead"][:k]; ans[:k] = env["answer"][:k]
    sung = (lead > 0.02) | (ans > 0.02); lead_only = (lead > 0.05) & (ans <= 0.02); ans_on = ans > 0.05
    quiet = ndi.maximum_filter1d(sung.astype(float), int(fps)) == 0       # nobody detected within +-0.5 s
    blind = np.zeros(n, bool)
    for s in secs:
        if s.get("voice_detection", "ok") != "ok": blind |= (tv >= s["start"]) & (tv < s["end"])
    pct = lambda x: round(100 * float(x.mean())) if len(x) else None
    wamp = np.maximum(ab, apk)
    w = {"voice_source": m["voices"]["source"], "performer_shot_seconds": round(float(perf.sum() / fps), 1),
         "sung_seconds_in_performer_shots": round(float((perf & sung).sum() / fps), 1),
         "sung_time_with_a_wave_pct": pct((B | Pk)[perf & sung]),
         "lead_only_time_showing_blue_pct": pct(B[perf & lead_only]), "lead_only_time_showing_pink_pct": pct(Pk[perf & lead_only]),
         "answer_time_showing_pink_pct": pct(Pk[perf & ans_on]), "answer_time_showing_only_blue_pct": pct((B & ~Pk)[perf & ans_on]),
         "detected_silence_showing_a_wave_pct": pct((B | Pk)[perf & quiet & ~blind]),
         "wave_seconds_total": round(float((perf & (B | Pk)).sum() / fps), 1)}
    sel = perf & sung
    if sel.sum() > 50:
        a_env = np.maximum(lead, ans)
        w["wave_height_vs_loudness_spearman"] = round(float(spearmanr(wamp[sel], a_env[sel])[0]), 2)
        w["wave_height_variation_cv"] = round(float(wamp[sel].std() / (wamp[sel].mean() + 1e-9)), 2)
        w["loudness_variation_cv"] = round(float(a_env[sel].std() / (a_env[sel].mean() + 1e-9)), 2)
        lags = np.arange(-8, 9); x = wamp * perf; cc = []
        for L in lags:
            y = np.roll(a_env, L); cc.append(np.corrcoef(x[perf], y[perf])[0, 1])
        w["wave_lag_corr"] = round(float(max(cc)), 2)
        if max(cc) >= 0.3 and 0 < int(np.argmax(cc)) < len(lags) - 1:      # only report a lag that is real
            w["wave_lag_frames"] = int(lags[int(np.argmax(cc))]); w["wave_lag_ms"] = round(1000 * w["wave_lag_frames"] / fps)
        else: w["wave_lag_ms"] = "not measurable (wave height does not follow the measured loudness closely enough)"
    # sung phrases with no wave at all (the owner's "missing waves" complaint), performer shots only
    miss = []
    for p in m["voices"]["phrases"]:
        s_ = (tv >= p["start"]) & (tv <= p["end"]) & perf
        if s_.sum() >= 4 and (B | Pk)[s_].mean() < 0.3:
            miss.append({"start": p["start"], "end": p["end"], "voice": p["voice"], "bar_beat": barbeat(p["start"]), "wave_share_pct": pct((B | Pk)[s_])})
    w["phrases_checked"] = int(sum(((tv >= p["start"]) & (tv <= p["end"]) & perf).sum() >= 4 for p in m["voices"]["phrases"]))
    w["phrases_missing_wave"] = miss
    rep["waves"] = w
    # ---------- brightness pulses ----------
    lum = v["luma"] - ndi.uniform_filter1d(v["luma"], int(fps)); lp, _ = ss.find_peaks(np.where(notcut, lum, 0), prominence=2.0, distance=3)
    rep["brightness_pulses_vs_beat"] = lock_stats(tv[lp], beats)
    json.dump(rep, open(a.report, "w"), indent=1)
    mo = rep["motion"]
    print("MOTION vs beat  (chance: median |offset| %d ms, in-window %d%%)" % (mo["stops_vs_beat"]["chance_median_abs_ms"], mo["stops_vs_beat"]["chance_in_window_pct"]))
    for kx in ("performer_region_stops_vs_beat", "stops_vs_beat", "speed_peaks_vs_beat", "stops_vs_half_beat", "speed_peaks_vs_half_beat", "stops_vs_constant_grid", "speed_peaks_vs_constant_grid"):
        if mo.get(kx): print("  %-30s" % kx, mo[kx])
    print("  song energy vs picture motion (Spearman):", mo["song_energy_vs_picture_motion_spearman"])
    for r in per_sec: print("  ", r)
    print("CHANGES", len(rep["changes"]), "| within 2 frames of a downbeat: %d%% | section starts with a change within 1 beat: %d%%" % (
        rep["visual_changes_within_2_frames_of_a_downbeat_pct"], rep["section_starts_with_visual_change_within_1_beat_pct"]))
    for c in rep["changes"]: print("  ", c)
    for s in rep["sections_vs_picture"]: print("  ", s)
    print("PAN REVERSALS", len(pans)); [print("  ", p) for p in pans]
    print("WAVES"); [print("  ", k_, x) for k_, x in w.items()]
    print("BRIGHTNESS PULSES", rep["brightness_pulses_vs_beat"])

if __name__ == "__main__":
    main()
