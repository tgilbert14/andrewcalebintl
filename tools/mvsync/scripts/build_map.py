#!/usr/bin/env python3
"""build_map.py  SONG.wav  OUT.json  [--lyrics words.json] [--lead lead.wav --answer answer.wav]

Builds the single timing map for a song. Everything downstream (shot plan, conform, reactive
layers, check) reads this file and nothing else.

What it measures, and how:
  grid      constant-tempo beat grid by comb search on the onset envelope (machine-made pop keeps a
            fixed tempo; a comb fit is more exact than a beat tracker, which read 136 BPM here
            against the true 134.78). Drift is checked in 16-bar windows and reported.
  downbeat  which of the 4 beat phases is "1": harmonic change + low-end weight + section novelty.
  bars      loudness, low end, brightness, onset density per bar; energy 0..1.
  sections  bar-level agglomerative segmentation, so every boundary is a downbeat; energy level.
  voices    WITHOUT stems (fallback used here): Silero VAD on the mix for "someone is singing"
            (high precision, low recall in dense choruses) and stereo side energy to tell the wide
            answer/choir voice from the centred lead. WITH stems (--lead/--answer): plain RMS
            gating of each stem, which is the reliable route.
  words     only if --lyrics gives aligned words (from stable-ts on the lead stem); otherwise the
            map carries sung phrases and vocal onsets (syllable candidates) with no text.
  hits      ranked "hit points": section starts, energy jumps, stops, answer entries, big accents.
  envelopes per-video-frame (24 fps) loudness of each voice, 0..1, for the wave layers.
"""
import sys, json, argparse, numpy as np, librosa, scipy.ndimage as ndi

FPS = 24.0

def comb_fit(env, t, lo, hi):
    def score(bpm, ph):
        return np.interp(np.arange(ph, t[-1], 60 / bpm), t, env).mean()
    best = (-1, 0, 0)
    for bpm in np.arange(lo, hi, 0.05):
        for ph in np.arange(0, 60 / bpm, 0.01):
            s = score(bpm, ph)
            if s > best[0]: best = (s, bpm, ph)
    _, b0, p0 = best
    for bpm in np.arange(b0 - 0.06, b0 + 0.06, 0.005):
        for ph in np.arange(p0 - 0.015, p0 + 0.015, 0.001):
            s = score(bpm, ph)
            if s > best[0]: best = (s, bpm, ph)
    return best[1], best[2] % (60 / best[1])

def hysteresis(x, hi, lo):
    on = np.zeros(len(x), bool); state = False
    for i, v in enumerate(x):
        state = (v >= hi) or (state and v >= lo)
        on[i] = state
    return on

def segments(mask, t, min_len=0.12, min_gap=0.18):
    segs = []; start = None
    for i, m in enumerate(mask):
        if m and start is None: start = t[i]
        if (not m or i == len(mask) - 1) and start is not None:
            segs.append([start, t[i]]); start = None
    merged = []
    for s in segs:
        if merged and s[0] - merged[-1][1] < min_gap: merged[-1][1] = s[1]
        else: merged.append(s)
    return [s for s in merged if s[1] - s[0] >= min_len]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("song"); ap.add_argument("out")
    ap.add_argument("--lyrics"); ap.add_argument("--lead"); ap.add_argument("--answer")
    ap.add_argument("--bpm-range", default="60,190"); ap.add_argument("--title", default="")
    a = ap.parse_args()

    y2, sr = librosa.load(a.song, sr=22050, mono=False)
    L, R = y2; y = (L + R) / 2; dur = len(y) / sr
    # ---------- grid ----------
    hop = 64
    oenv = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    t_o = np.arange(len(oenv)) * hop / sr
    coarse = float(np.atleast_1d(librosa.feature.tempo(onset_envelope=oenv, sr=sr, hop_length=hop))[0])
    lo, hi = [float(v) for v in a.bpm_range.split(",")]
    lo, hi = max(lo, coarse - 6), min(hi, coarse + 6)
    bpm, ph = comb_fit(oenv, t_o, lo, hi)
    P = 60 / bpm
    # A single BPM is only the starting point. Generated songs drift: follow the beat by re-fitting
    # the phase of the comb in 16-beat windows, each search centred on the previous answer.
    g = np.arange(ph, dur, P); cent, vals, prev = [], [], 0.0
    for c in range(8, len(g) - 8, 4):
        ds = np.arange(prev - 0.03, prev + 0.03, 0.001)
        sc = [np.interp(g[c - 8:c + 8] + d, t_o, oenv).mean() for d in ds]
        if max(sc) > 0.25 * oenv.mean(): prev = float(ds[int(np.argmax(sc))])   # hold through silence
        cent.append(c); vals.append(prev)
    shift = np.interp(np.arange(len(g)), cent, ndi.uniform_filter1d(np.array(vals), 3))
    beats = g + shift - 0.012          # spectral flux peaks ~12 ms after the attack starts
    beats = beats[beats >= 0]; shift = shift[-len(beats):]
    drift_ms = 1000 * shift            # how far the real beat is from the constant-BPM grid
    local_bpm = 60 / ndi.uniform_filter1d(np.diff(beats), 32)
    # ---------- per-beat features ----------
    n_fft, hop2 = 2048, 512
    SL = librosa.stft(L, n_fft=n_fft, hop_length=hop2); SR_ = librosa.stft(R, n_fft=n_fft, hop_length=hop2)
    M = np.abs(SL + SR_) / 2; Sd = np.abs(SL - SR_) / 2
    f = librosa.fft_frequencies(sr=sr, n_fft=n_fft); t = np.arange(M.shape[1]) * hop2 / sr
    rms = librosa.feature.rms(S=M, frame_length=n_fft)[0]
    low = M[f < 150].sum(0); cen = (M * f[:, None]).sum(0) / (M.sum(0) + 1e-9)
    chroma = librosa.feature.chroma_stft(S=M ** 2, sr=sr)
    mfcc = librosa.feature.mfcc(S=librosa.power_to_db(librosa.feature.melspectrogram(S=M ** 2, sr=sr)), n_mfcc=13)
    def per(edges, x, fn=np.mean):
        idx = np.searchsorted(t, edges)
        return np.array([fn(x[..., i:j], axis=-1) if j > i else np.zeros(x.shape[:-1]) for i, j in zip(idx[:-1], idx[1:])])
    bedges = np.r_[beats, beats[-1] + P]
    b_rms, b_low = per(bedges, rms), per(bedges, low)
    b_chroma = per(bedges, chroma); b_chroma /= (np.linalg.norm(b_chroma, axis=1, keepdims=True) + 1e-9)
    b_on = per(np.r_[beats, beats[-1] + P], np.interp(t, t_o, oenv), np.max)
    # ---------- downbeat phase ----------
    chg = np.r_[0, 1 - (b_chroma[1:] * b_chroma[:-1]).sum(1)]         # harmonic change into each beat
    nov4 = np.r_[0, np.abs(np.diff(np.log(b_rms + 1e-6)))]
    scores = []
    for k in range(4):
        idx = np.arange(k, len(beats), 4)
        scores.append(float(chg[idx].mean() / (chg.mean() + 1e-9) + 0.5 * b_low[idx].mean() / (b_low.mean() + 1e-9)
                            + nov4[idx].mean() / (nov4.mean() + 1e-9)))
    scores[0] *= 1.05                       # mild prior: produced pop usually starts on a downbeat
    db = int(np.argmax(scores))
    conf = float((sorted(scores)[-1] - sorted(scores)[-2]) / sorted(scores)[-1])
    first_down = beats[db]
    # bar 1 may be a pickup bar: bars are numbered from the first downbeat; earlier beats are bar 0
    bar_t = beats[db::4]
    if (len(beats) - db) % 4 == 0: bar_t = np.r_[bar_t, beats[-1] + P]
    n_bars = len(bar_t) - 1
    bar_feat = lambda x, fn=np.mean: per(bar_t, x, fn)
    B_rms, B_low, B_cen = bar_feat(rms), bar_feat(low), bar_feat(cen)
    B_on = bar_feat(np.interp(t, t_o, oenv))
    loud = librosa.amplitude_to_db(B_rms, ref=B_rms.max())
    energy = np.clip((loud - np.percentile(loud, 5)) / (np.percentile(loud, 95) - np.percentile(loud, 5) + 1e-9), 0, 1)
    # ---------- sections (boundaries are downbeats by construction) ----------
    X = np.vstack([bar_feat(mfcc).T, bar_feat(chroma).T * 3, loud[None] / 6, (B_low / B_low.max())[None] * 3])
    X = (X - X.mean(1, keepdims=True)) / (X.std(1, keepdims=True) + 1e-9)
    # novelty at each bar line: how different the 2 bars after are from the 2 bars before
    nov = np.zeros(n_bars)
    for c in range(2, n_bars - 1):
        nov[c] = np.linalg.norm(X[:, c:c + 2].mean(1) - X[:, c - 2:c].mean(1))
    thr_n = np.median(nov) + 0.75 * nov.std()
    fixed = [0, n_bars]
    for c in np.argsort(-nov):
        if nov[c] < thr_n: break
        w = nov[c] * (1.25 if c % 4 == 0 else 1.0)              # prefer 4-bar phrase lines
        gap = 2 if nov[c] > np.median(nov) + 2.5 * nov.std() else 4
        if all(abs(c - q) >= gap for q in fixed): fixed.append(int(c))
    fixed.sort()
    # no section longer than 16 bars: split on the strongest 4-bar line inside
    changed = True
    while changed:
        changed = False
        for s0, e0 in zip(fixed[:-1], fixed[1:]):
            if e0 - s0 > 16:
                cands = [c for c in range(s0 + 4, e0 - 3) if (c - s0) % 4 == 0]
                fixed.append(max(cands, key=lambda c: nov[c] * (1.3 if (c - s0) % 8 == 0 else 1.0))); fixed.sort(); changed = True; break
    # ---------- voices ----------
    vb = (f >= 300) & (f < 3400)
    side_v, mid_v = Sd[vb].sum(0), M[vb].sum(0)
    if a.lead and a.answer:
        src = "stems"
        def stem_env(p):
            s, _ = librosa.load(p, sr=sr, mono=True)
            r = librosa.feature.rms(y=s, frame_length=n_fft, hop_length=hop2)[0]
            return np.interp(t, np.arange(len(r)) * hop2 / sr, r)
        lead_env, ans_env = stem_env(a.lead), stem_env(a.answer)
        gate = lambda e: hysteresis(e / (np.percentile(e, 99) + 1e-9), 0.08, 0.04)
        lead_on, ans_on = gate(lead_env), gate(ans_env)
    else:
        src = "fallback: Silero VAD on the mix + stereo side energy (no stems)"
        import torch
        from silero_vad import load_silero_vad
        vad_m = load_silero_vad(onnx=True)
        y16 = librosa.resample(y, orig_sr=sr, target_sr=16000)
        pr = np.array([float(vad_m(torch.tensor(y16[i:i + 512], dtype=torch.float32), 16000)) for i in range(0, len(y16) - 512, 512)])
        vad = np.interp(t, np.arange(len(pr)) * 512 / 16000, ndi.uniform_filter1d(pr, 5))
        sung = hysteresis(vad, 0.12, 0.05)
        # wide (side-heavy) singing = answer/choir; centred = lead. Threshold by Otsu on sung frames.
        ls = np.log(ndi.uniform_filter1d(side_v, 9) + 1e-6); v = ls[sung]
        cands = np.quantile(v, np.linspace(0.05, 0.95, 91))
        thr = max(cands, key=lambda c: (v < c).mean() * (v >= c).mean() * (v[v < c].mean() - v[v >= c].mean()) ** 2)
        wide = ls >= thr
        lead_on, ans_on = sung & ~wide, sung & wide
        lead_env = np.where(sung, mid_v, 0); ans_env = np.where(sung, side_v, 0)
    def norm(e, on):
        e = np.where(on, e, 0.0); e = ndi.uniform_filter1d(e, 3)
        return np.clip(e / (np.percentile(e[on], 95) + 1e-9), 0, 1) if on.any() else e
    lead_n, ans_n = norm(lead_env, lead_on), norm(ans_env, ans_on)
    def where(tt):
        b = round(float(np.interp(tt, beats, np.arange(len(beats)))) - db, 2)   # round first: a downbeat is beat 1.0, not 4.99
        return {"bar": int(np.floor(b / 4)) + 1, "beat": round(float(b % 4) + 1, 2)}
    phrases = []
    for voice, on in (("lead", lead_on), ("answer", ans_on)):
        for s, e_ in segments(on, t):
            sel = (t >= s) & (t <= e_)
            env = (lead_n if voice == "lead" else ans_n)[sel]
            phrases.append({"voice": voice, "start": round(float(s), 3), "end": round(float(e_), 3), **where(s),
                            "peak": round(float(env.max()), 2)})
    phrases.sort(key=lambda p: p["start"])
    # vocal onsets inside sung time = syllable candidates
    venv = librosa.onset.onset_strength(S=librosa.amplitude_to_db(M[vb] + 1e-6), sr=sr, hop_length=hop2)
    von = librosa.onset.onset_detect(onset_envelope=venv, sr=sr, hop_length=hop2, units="time", delta=0.07, wait=3)
    any_on = lead_on | ans_on
    syll = [{"t": round(float(o), 3), "voice": "answer" if ans_on[np.searchsorted(t, o) - 1] else "lead",
             "amp": round(float(max(lead_n[np.searchsorted(t, o) - 1], ans_n[np.searchsorted(t, o) - 1])), 2)}
            for o in von if any_on[min(np.searchsorted(t, o), len(t) - 1)]]
    words = json.load(open(a.lyrics)) if a.lyrics else []
    # ---------- sections out ----------
    B_sung = bar_feat(any_on.astype(float)); B_ans = bar_feat(ans_on.astype(float))
    secs = []
    for i, (s, e_) in enumerate(zip(fixed[:-1], fixed[1:])):
        en = float(energy[s:e_].mean())
        secs.append({"index": i + 1, "start_bar": s + 1, "bars": e_ - s, "start": round(float(bar_t[s]), 3),
                     "end": round(float(bar_t[e_]), 3), "energy": round(en, 2),
                     "level": "low" if en < 0.4 else "mid" if en < 0.75 else "high",
                     "sung_fraction": round(float(B_sung[s:e_].mean()), 2), "answer_fraction": round(float(B_ans[s:e_].mean()), 2)})
    # ---------- hit points ----------
    hits = []
    for sct in secs[1:]:
        j = sct["start_bar"] - 1
        jump = float(loud[j] - loud[j - 1])
        hits.append({"t": sct["start"], "type": "section_start", "strength": round(min(1, 0.5 + abs(jump) / 12), 2),
                     "note": f"energy {'up' if jump > 0 else 'down'} {abs(jump):.1f} dB"})
    for j in range(1, n_bars):
        jump = float(loud[j] - loud[j - 1])
        if jump > 4 and not any(abs(h["t"] - bar_t[j]) < P for h in hits):
            hits.append({"t": round(float(bar_t[j]), 3), "type": "energy_jump", "strength": round(min(1, jump / 10), 2), "note": f"+{jump:.1f} dB"})
        if jump < -6 and not any(abs(h["t"] - bar_t[j]) < P for h in hits):
            hits.append({"t": round(float(bar_t[j]), 3), "type": "stop", "strength": round(min(1, -jump / 12), 2), "note": f"{jump:.1f} dB"})
    prev_voice = None
    for p in phrases:
        if p["voice"] == "answer" and prev_voice == "lead":
            hits.append({"t": p["start"], "type": "answer_entry", "strength": 0.6, "note": "answer voice replies to lead"})
        prev_voice = p["voice"]
    acc_thr = np.percentile(b_on, 97)
    for i, v in enumerate(b_on):
        if v >= acc_thr and not any(abs(h["t"] - beats[i]) < P / 2 for h in hits):
            hits.append({"t": round(float(beats[i]), 3), "type": "accent", "strength": 0.5, "note": "strong transient on this beat"})
    for h in hits: h.update(where(h["t"]))
    hits.sort(key=lambda h: h["t"])
    # the biggest moment: the section start with the largest climb out of the quietest recent bars
    big = max(secs[1:], key=lambda s: energy[s["start_bar"] - 1:s["start_bar"] + 3].mean() - energy[max(0, s["start_bar"] - 9):s["start_bar"] - 1].min()
              + 0.5 * s["energy"])
    for s_ in secs:
        s_["voice_detection"] = "unreliable (dense mix, no stems)" if (src.startswith("fallback") and s_["level"] == "high" and s_["sung_fraction"] < 0.2) else "ok"
    # ---------- envelopes at video frame rate ----------
    ft = np.arange(int(dur * FPS)) / FPS
    env_out = {"fps": FPS, "lead": [round(float(v), 3) for v in np.interp(ft, t, lead_n)],
               "answer": [round(float(v), 3) for v in np.interp(ft, t, ans_n)],
               "loud": [round(float(v), 3) for v in np.interp(ft, t, rms / rms.max())],
               "kick": [round(float(v), 3) for v in np.interp(ft, t, np.clip(low / np.percentile(low, 99), 0, 1))]}
    out = {
        "title": a.title, "duration": round(dur, 3),
        "grid": {"bpm": round(float(bpm), 3), "beat_period": round(P, 5), "first_beat": round(float(beats[0]), 3),
                 "first_downbeat": round(float(first_down), 3), "beats_per_bar": 4, "bars": int(n_bars),
                 "downbeat_phase_scores": [round(s, 3) for s in scores], "downbeat_confidence": round(conf, 3),
                 "tempo_is_constant": bool(np.abs(drift_ms).max() < 20),
                 "max_offset_from_constant_grid_ms": round(float(np.abs(drift_ms).max()), 1),
                 "local_bpm_every_8_bars": [round(float(v), 2) for v in local_bpm[::32]],
                 "offset_from_constant_grid_ms_every_8_bars": [round(float(v)) for v in drift_ms[::32]],
                 "frames_per_beat_24fps": round(P * 24, 3), "coarse_tracker_bpm": round(coarse, 2)},
        "beats": [round(float(b), 3) for b in beats],
        "bars_detail": [{"bar": i + 1, "t": round(float(bar_t[i]), 3), "energy": round(float(energy[i]), 2),
                         "loud_db": round(float(loud[i]), 1), "low": round(float(B_low[i] / B_low.max()), 2),
                         "bright": round(float(B_cen[i]), 0), "sung": round(float(B_sung[i]), 2),
                         "answer": round(float(B_ans[i]), 2)} for i in range(n_bars)],
        "sections": secs, "biggest_moment": {"t": big["start"], "bar": big["start_bar"], "section": big["index"]},
        "voices": {"source": src, "phrases": phrases, "vocal_onsets": syll, "words": words},
        "hit_points": hits, "envelopes": env_out,
    }
    json.dump(out, open(a.out, "w"), indent=1)
    g = out["grid"]
    print(f"bpm {g['bpm']} (tracker said {g['coarse_tracker_bpm']}), first beat {g['first_beat']} s, first downbeat {g['first_downbeat']} s, "
          f"{g['bars']} bars, local bpm {g['local_bpm_every_8_bars']}, offset from constant grid (ms) {g['offset_from_constant_grid_ms_every_8_bars']}, phase scores {g['downbeat_phase_scores']} conf {g['downbeat_confidence']}")
    for s in secs: print(f"  sec {s['index']:2d} bar {s['start_bar']:3d} +{s['bars']:2d}  {s['start']:7.2f}-{s['end']:7.2f}  {s['level']:4s} e={s['energy']} sung={s['sung_fraction']} ans={s['answer_fraction']}")
    print(f"phrases {len(phrases)} (lead {sum(p['voice']=='lead' for p in phrases)}, answer {sum(p['voice']=='answer' for p in phrases)}), "
          f"vocal onsets {len(syll)}, hits {len(hits)}, biggest moment bar {big['start_bar']} at {big['start']} s")

if __name__ == "__main__":
    main()
