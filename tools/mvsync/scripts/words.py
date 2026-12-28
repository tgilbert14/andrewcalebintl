#!/usr/bin/env python3
"""words.py  -- measured words and hits, so a hit is never guessed.

  words.py snap  MAP.json WORDS_RAW.json (--lead lead.wav --answer answer.wav | --vocal vox.mp3)
                 [--lyrics lyrics.txt] [--model medium.en] [--tol 0.20] [--out MAP.json]
  words.py hits  MAP.json (--from 53 --to 64 | --bars 31-36) [--json out.json]
  words.py audit MAP.json (--plan plan.json | --hits 57.59:word:off,60.71:beat) [--offset T0] [--tol 0.08]
                 [--assume word|beat|any]
  words.py selftest

WHY. A plan once put an "(Off! Off!)" pair in a bar where nobody sings it, because word times were
read off a rough onset curve. From now on a word hit may only be placed on a word this script
marks VERIFIED, and "audit" stops the job (exit 1) when a plan breaks that.

GETTING WORDS_RAW.json (the speech model step)
  This container cannot download speech models. The Higgsfield cloud sandbox (tool: sandbox_exec)
  has internet and faster-whisper preinstalled. It costs no credits. Procedure:
    1. Strip the vocal stem so nothing identifies the song, mono, small file:
         ffmpeg -i lead_plus_answer_or_vocals.wav -map_metadata -1 -ac 1 -ar 16000 -b:a 64k vox.mp3
       (use the separated vocal, never the full mix: drums wreck word timing).
    2. Upload it: media_upload -> curl PUT the file to the returned URL -> media_confirm.
       In the sandbox, curl the confirmed media URL to vox.mp3.
    3. Put the lyrics, as sung, in lyrics.txt in the sandbox (one line per sung line, answers in
       brackets). They go in as initial_prompt, which fixes most wrong words.
    4. Run in the sandbox (small.en first; then medium.en if the time limit allows; keep both):
         python3 - <<'PY'
         import json
         from faster_whisper import WhisperModel
         prompt = open("lyrics.txt").read()[:900]          # the prompt is cut at about 224 tokens
         out = {}
         for name in ("small.en", "medium.en"):
             try:
                 m = WhisperModel(name, device="cpu", compute_type="int8")
                 segs, _ = m.transcribe("vox.mp3", language="en", word_timestamps=True,
                                        initial_prompt=prompt, vad_filter=False,
                                        condition_on_previous_text=False, beam_size=5)
                 out[name] = [[round(w.start, 2), round(w.end, 2), w.word.strip(), round(w.probability, 2)]
                              for s in segs for w in s.words]
             except Exception as e:
                 print(name, "failed:", e)
             json.dump(out, open("words_raw.json", "w"))
         PY
         cat words_raw.json
    5. Copy the printed JSON to work/words_raw.json: {"small.en": [[start, end, word, prob], ...], ...}
    6. python scripts/words.py snap work/map.json work/words_raw.json --lead work/lead.wav --answer work/answer.wav
  Whisper word starts are only good to about +-100 ms (worse on held notes, and a word after a
  silence is often started inside the silence), and it can skip whole sung stretches. That is why
  the next step exists.

SNAP (what it does)
  onsets    vocal onsets from the stems: spectral-flux peaks of each stem plus every point where
            the voice starts after silence. Each has a strength.
  snap      each word start moves to a real vocal onset; words keep their order and never share
            one. Tried in this order: a strong onset within 120 ms; the point where the voice
            starts after a silence, inside the word's own whisper interval (whisper often starts a
            word in the silence before it); one hard attack inside the interval that towers over
            its neighbours (whisper glues a shout to the end of the word before it; trusted for
            one-syllable words only, in a longer word it may be a later syllable); a strong onset
            within --tol; any onset within --tol. The correction is kept.
  flags     low_prob (prob < 0.5, unless the lyrics file or a second model confirms the word),
            far_snap (moved more than 120 ms to an onset that is not unmistakable),
            weak_onset (only a faint onset nearby: in a wall of held voices there is one every
            80 ms, so it proves nothing), no_onset, zero_length,
            models_disagree (two models put the word more than 150 ms apart).
            Any flag = confidence "low" = NOT verified.
  unaligned stretches with vocal energy and no word (whisper gaps). Nothing may be hit on a word
            there; run the bigger model or accept beat-only hits in those bars.
  written   map["words"] (start, end, text, bar, beat, confidence, verified, voice, loud, ...),
            map["unaligned"], map["words_info"]; map["voices"]["words"] is pointed at the same list.
            voice = lead / answer / both from side-against-mid energy (unknown with a mono vocal).
            All other keys of the map are kept.
  bar/beat  from the measured beat times in the map, never from a BPM.

HITS prints the words in a window with bar.beat, loudness, voice, and proposes accent points:
  shout (a short repeat of the word before it, or a bracketed word in the lyrics), line-final,
  long (held a beat or more), loud. Each is marked verified or UNVERIFIED. Plan only on verified.

AUDIT takes hit times (song seconds; --offset adds a clip's start) and fails with exit 1 unless
  every hit is within --tol (80 ms) of what it claims: "word" = a verified word onset (and the text,
  if given), "beat" = a measured beat, "any" = either. A hit with no claim fails: a plan must say
  what each hit lands on (--assume sets the claim for bare numbers). A word hit inside an unaligned
  stretch fails with that reason.
  Plan JSON: {"t0": 50.9, "hits": [{"t": 6.68, "claim": "word", "word": "off"}, {"t": 9.8, "claim": "beat"}]}
  t0 = the clip's start in the song; required (or --offset), so clip seconds are never read as song
  seconds. Optional "in"/"out" (or "duration"), clip seconds: a hit outside them fails.
  --hits on the command line are song seconds unless --offset is given. --tol cannot exceed 0.08.
"""
import sys, json, argparse, re, difflib
import numpy as np

SR = 22050
HOP = 128
FAR_MS = 120.0          # a word moved further than this is not trusted
STRONG = 0.60           # onset strength (1.0 = the 99th percentile of the stem's spectral flux)
HARD = 0.85             # an attack this strong, 1.5x anything within a quarter second: a shout, a first word
LOW_PROB = 0.5


# ------------------------------------------------------------------ audio
def load_stems(a):
    import librosa
    if a.lead:
        lead, _ = librosa.load(a.lead, sr=SR, mono=True)
        ans = librosa.load(a.answer, sr=SR, mono=True)[0] if a.answer else np.zeros_like(lead)
    else:
        y, _ = librosa.load(a.vocal, sr=SR, mono=False)
        if y.ndim == 2 and y.shape[0] == 2:
            lead, ans = (y[0] + y[1]) / 2, (y[0] - y[1]) / 2          # mid = lead, side = answer
        else:
            lead = np.atleast_2d(y)[0]; ans = np.zeros_like(lead)
    n = min(len(lead), len(ans))
    return lead[:n].astype(np.float32), ans[:n].astype(np.float32)


def hysteresis(x, hi, lo):
    on = np.zeros(len(x), bool); state = False
    for i, v in enumerate(x):
        state = (v >= hi) or (state and v >= lo)
        on[i] = state
    return on


def analyse(lead, ans):
    """-> dict with frame times, rms of each stem, voice gate, onsets [(t, strength, kind)]."""
    import librosa, scipy.ndimage as ndi, scipy.signal as ss
    def rms(y):
        return librosa.feature.rms(y=y, frame_length=1024, hop_length=HOP)[0]
    rl, ra = rms(lead), rms(ans)
    t = np.arange(len(rl)) * HOP / SR
    both = np.sqrt(rl ** 2 + ra ** 2)
    sm = ndi.uniform_filter1d(both, 9)                                  # ~50 ms
    ref = np.percentile(sm[sm > 0.02 * sm.max()], 90) if sm.max() > 0 else 1.0
    gate = hysteresis(sm, 0.16 * ref, 0.08 * ref)
    # close holes shorter than 90 ms, drop blips shorter than 60 ms
    gate = ndi.binary_closing(gate, np.ones(int(0.09 * SR / HOP)))
    gate = ndi.binary_opening(gate, np.ones(int(0.06 * SR / HOP)))
    flux = np.zeros(len(t))
    for y in (lead, ans):
        if not np.any(y): continue
        f = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP, n_fft=1024, n_mels=64, fmax=8000)
        f = f[:len(t)] / (np.percentile(f, 99) + 1e-9)
        flux[:len(f)] = np.maximum(flux[:len(f)], f)
    flux = ndi.gaussian_filter1d(flux, 1.0)
    pk, _ = ss.find_peaks(flux, height=0.12, distance=int(0.07 * SR / HOP), prominence=0.06)
    lag = 0.012                                                         # flux peaks just after the attack starts
    ons = [(float(t[i]) - lag, float(min(1.0, flux[i])), "flux") for i in pk if gate[min(i + 4, len(gate) - 1)] or gate[i]]
    rises = np.flatnonzero(gate[1:] & ~gate[:-1]) + 1
    for i in rises:
        tr = float(t[i])
        near = [k for k, o in enumerate(ons) if abs(o[0] - tr) < 0.07]
        if near:
            k = min(near, key=lambda k: abs(ons[k][0] - tr)); ons[k] = (ons[k][0], max(ons[k][1], 0.6), "start")
        else:
            ons.append((tr, 0.6, "start"))
    ons.sort()
    return {"t": t, "rl": rl, "ra": ra, "both": both, "gate": gate, "onsets": ons, "ref": float(ref),
            "bal": float(np.sqrt((ra[gate] ** 2).mean() / ((rl[gate] ** 2).mean() + 1e-12))) if gate.any() else 0.0}


# ------------------------------------------------------------------ grid
def bar_beat(m, x):
    """bar number and beat position (1.00 .. 4.99) of time x, from the measured beats."""
    beats = np.asarray(m["beats"], float); bpb = int(m["grid"].get("beats_per_bar", 4))
    db = int(np.argmin(np.abs(beats - m["grid"]["first_downbeat"])))
    i = int(np.searchsorted(beats, x, side="right")) - 1
    if i < 0:
        step = beats[1] - beats[0]; pos = (x - beats[0]) / step
    elif i >= len(beats) - 1:
        step = beats[-1] - beats[-2]; pos = len(beats) - 1 + (x - beats[-1]) / step
    else:
        pos = i + (x - beats[i]) / (beats[i + 1] - beats[i])
    rel = pos - db
    bar = int(np.floor(rel / bpb)) + 1
    return bar, round(float(rel - (bar - 1) * bpb) + 1, 2)


def nearest_beat(m, x):
    beats = np.asarray(m["beats"], float)
    i = int(np.argmin(np.abs(beats - x)))
    return float(beats[i]), 1000.0 * (x - float(beats[i]))


# ------------------------------------------------------------------ lyrics
def norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower())

STEM = lambda w: re.sub(r"(ed|s|ing|in')$", "", w) if len(w) > 4 else w

def syllables(w):
    w = norm(w)
    if not w or re.search(r"\d", w): return 9
    return max(1, len(re.findall(r"[aeiouy]+", re.sub(r"(?<=[^aeiouy])e$", "", w))))


def read_lyrics(path):
    """-> list of (token, line_no, is_last_in_line, in_brackets, line_text)."""
    toks = []
    for ln, line in enumerate(l.strip() for l in open(path, encoding="utf-8") if l.strip() and not l.strip().startswith("#")):
        if re.fullmatch(r"\[.*\]", line): continue                      # [Chorus] style headings
        depth = 0; cur = []
        for piece in re.findall(r"[()\[\]]|[^\s()\[\]]+", line):
            if piece in "([": depth += 1; continue
            if piece in ")]": depth = max(0, depth - 1); continue
            if norm(piece): cur.append((norm(piece), depth > 0))
        for k, (w, br) in enumerate(cur):
            toks.append((w, ln, k == len(cur) - 1, br, line))
    return toks


def label_with_lyrics(words, toks):
    a = [STEM(norm(w["text"])) for w in words]; b = [STEM(t[0]) for t in toks]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    for i, j, n in sm.get_matching_blocks():
        for k in range(n):
            w, tk = words[i + k], toks[j + k]
            w["line"] = tk[1]; w["line_text"] = tk[4]; w["line_final"] = bool(tk[2]); w["bracket"] = bool(tk[3])
            w["lyrics_match"] = True


# ------------------------------------------------------------------ snap
def snap_words(raw, an, tol):
    """raw: [[start, end, word, prob], ...] -> list of word dicts with snapped starts."""
    t, gate, ons = an["t"], an["gate"], an["onsets"]
    ot = np.array([o[0] for o in ons]) if ons else np.zeros(0)
    def gate_at(x):
        return bool(gate[min(max(int(round(x * SR / HOP)), 0), len(gate) - 1)])
    def others(i):                       # strongest other onset near onset i (same attack excluded)
        return max([ons[j][1] for j in range(len(ot)) if 0.12 < abs(ot[j] - ot[i]) <= 0.25] or [0.0])
    out = []; last = -1.0
    for k, (s, e, txt, p) in enumerate(raw):
        s, e, p = float(s), float(e), float(p)
        flags = []; snapped = None; kind = None; strength = 0.0
        nxt = float(raw[k + 1][0]) if k + 1 < len(raw) else e + 1.0
        if e - s <= 0.011: flags.append("zero_length")
        free = [i for i in range(len(ot)) if ot[i] > last + 0.04]
        def take(i, how):
            return float(ot[i]), how, ons[i][1]
        def after_silence():             # the voice starts inside the word's own interval
            c = [i for i in free if s - 0.12 <= ot[i] <= min(max(e, s + 0.3), nxt + 0.12) and ons[i][2] == "start"]
            return take(c[0], "after_silence") if c else None
        def strong(lim):
            c = [i for i in free if abs(ot[i] - s) <= lim and ons[i][1] >= STRONG]
            return take(min(c, key=lambda i: abs(ot[i] - s) - 0.05 * ons[i][1]), "strong") if c else None
        def hard():                      # one attack that towers over its neighbours, inside the interval
            c = [i for i in free if s - 0.12 <= ot[i] <= min(e, nxt) - 0.08 and ons[i][1] >= HARD and ons[i][1] >= 1.5 * others(i)]
            return take(c[0], "hard") if c else None
        def weak():
            c = [i for i in free if abs(ot[i] - s) <= tol]
            return take(min(c, key=lambda i: abs(ot[i] - s) - 0.05 * ons[i][1]), "weak") if c else None
        silent = len(ot) and not gate_at(s) and not gate_at(s + 0.05)
        order = (after_silence, lambda: strong(FAR_MS / 1000), hard, lambda: strong(tol), weak)
        if not silent: order = (order[1], order[0]) + order[2:]
        for f in order:
            r = f()
            if r: snapped, kind, strength = r; break
        if snapped is None:
            flags.append("no_onset"); snapped = max(s, last + 0.02)
        if kind == "weak": flags.append("weak_onset")
        corr = 1000.0 * (snapped - s)
        # a hard attack far from whisper's start is the word only if the word is one syllable;
        # in a longer word it may be a later, stressed syllable
        trusted = kind == "after_silence" or (kind == "hard" and syllables(txt) == 1)
        if not trusted and abs(corr) > FAR_MS: flags.append("far_snap")
        if p < LOW_PROB: flags.append("low_prob")
        last = snapped
        out.append({"start": round(snapped, 3), "end": e, "text": txt.strip(), "word": txt.strip(),
                    "raw_start": round(s, 3), "raw_end": round(e, 3), "correction_ms": round(corr),
                    "prob": round(p, 2), "snap": kind or "none", "onset_strength": round(strength, 2), "flags": flags})
    # ends: the voice falling silent, or the next word, whichever is first; never before the start
    for k, w in enumerate(out):
        nxt = out[k + 1]["start"] if k + 1 < len(out) else w["start"] + 4.0
        i0 = int(w["start"] * SR / HOP); i1 = min(int(nxt * SR / HOP), len(gate))
        off = np.flatnonzero(~gate[i0 + 3:i1])
        e = float(t[i0 + 3 + off[0]]) if len(off) else nxt
        w["end"] = round(max(min(e, nxt), w["start"] + 0.03), 3)
    return out


def measure_words(words, an, m):
    t, rl, ra, both = an["t"], an["rl"], an["ra"], an["both"]
    peak = np.percentile(both[an["gate"]], 99) if an["gate"].any() else 1.0
    for w in words:
        i0 = int(w["start"] * SR / HOP); i1 = max(i0 + 4, int(min(w["end"], w["start"] + 0.6) * SR / HOP))
        i0, i1 = min(i0, len(t) - 1), min(i1, len(t))
        r = float(np.sqrt((both[i0:i1] ** 2).mean())) if i1 > i0 else 0.0
        l = float(np.sqrt((rl[i0:i1] ** 2).mean())) if i1 > i0 else 0.0
        a = float(np.sqrt((ra[i0:i1] ** 2).mean())) if i1 > i0 else 0.0
        w["loud"] = round(float(min(1.0, r / (peak + 1e-9))), 2)
        w["loud_db"] = round(float(20 * np.log10(r / (peak + 1e-9) + 1e-6)), 1)
        side = a / (l + 1e-9) / (an["bal"] + 1e-9) if an["bal"] > 0 else 0.0   # 1.0 = the song's usual balance
        w["side_ratio"] = round(side, 2)
        w["voice"] = "unknown" if an["bal"] <= 0 else "answer" if side > 1.6 else "lead" if side < 0.7 else "both"
        w["bar"], w["beat"] = bar_beat(m, w["start"])
        bt, off = nearest_beat(m, w["start"])
        w["beat_offset_ms"] = round(off)
        w["confidence"] = "low" if w["flags"] else "ok"
        w["verified"] = not w["flags"]


def find_unaligned(words, an, m, min_len=0.4, pad=0.15):
    t, gate = an["t"], an["gate"]
    cov = np.zeros(len(t), bool)
    for w in words:
        e = max(w["end"], min(w["raw_end"], w["start"] + 2.5))
        cov[max(0, int((w["start"] - pad) * SR / HOP)):int((e + pad) * SR / HOP) + 1] = True
    un = gate & ~cov; out = []; st = None
    for i, v in enumerate(un):
        if v and st is None: st = i
        if (not v or i == len(un) - 1) and st is not None:
            s, e = float(t[st]), float(t[i])
            if e - s >= min_len:
                b0, k0 = bar_beat(m, s); b1, k1 = bar_beat(m, e)
                out.append({"start": round(s, 2), "end": round(e, 2), "from_bar": b0, "from_beat": k0, "to_bar": b1, "to_beat": k1,
                            "note": "voice present, no aligned word: no word hit may be placed here"})
            st = None
    # merge pieces separated by less than a breath
    merged = []
    for u in out:
        if merged and u["start"] - merged[-1]["end"] < 0.6 and not any(merged[-1]["end"] <= w["start"] <= u["start"] for w in words):
            merged[-1]["end"] = u["end"]; merged[-1]["to_bar"], merged[-1]["to_beat"] = u["to_bar"], u["to_beat"]
        else: merged.append(u)
    return merged


def cross_check(words, other, tag):
    """A second model's words: agreement clears low_prob, disagreement adds a flag."""
    for w in words:
        key = STEM(norm(w["text"]))
        c = [o for o in other if abs(float(o[0]) - w["raw_start"]) < 0.6 and STEM(norm(o[2])) == key]
        if not c: continue
        o = min(c, key=lambda o: abs(float(o[0]) - w["raw_start"]))
        if abs(float(o[0]) - w["raw_start"]) <= 0.15:
            w["agrees_with"] = tag
            if "low_prob" in w["flags"] and float(o[3]) >= LOW_PROB: w["flags"].remove("low_prob")
        else:
            w["flags"].append("models_disagree")


def cmd_snap(a):
    m = json.load(open(a.map)); rawd = json.load(open(a.raw))
    if isinstance(rawd, list): rawd = {"model": rawd}
    names = list(rawd)
    main = a.model or next((n for n in ("large-v3", "medium.en", "medium", "small.en", "small") if n in rawd), names[-1])
    if not rawd[main]: print(f"words_raw has no words for {main}: the speech model step failed; nothing written"); return 1
    lead, ans = load_stems(a)
    an = analyse(lead, ans)
    words = snap_words(sorted(rawd[main], key=lambda w: w[0]), an, a.tol)
    for n in names:
        if n != main: cross_check(words, rawd[n], n)
    if a.lyrics:
        label_with_lyrics(words, read_lyrics(a.lyrics))
        for w in words:                       # the lyrics confirm WHAT is sung; the onset confirms WHEN
            if w.get("lyrics_match") and "low_prob" in w["flags"]: w["flags"].remove("low_prob")
    measure_words(words, an, m)
    un = find_unaligned(words, an, m)
    for w in words:
        if not w.get("lyrics_match"): w.pop("lyrics_match", None)
    m["words"] = words; m["unaligned"] = un
    m["words_info"] = {"model": main, "other_models": [n for n in names if n != main], "lyrics": bool(a.lyrics),
                       "snap_tolerance_s": a.tol, "verified": sum(w["verified"] for w in words), "total": len(words),
                       "rule": "a word hit may only use a word with verified=true; nothing in 'unaligned' may carry a word hit"}
    m.setdefault("voices", {})["words"] = words
    text = json.dumps(m, default=float)        # serialise first: a failure must not empty the map
    open(a.out or a.map, "w").write(text)
    nv = m["words_info"]["verified"]
    print(f"{len(words)} words from {main}: {nv} verified, {len(words) - nv} low confidence")
    cs = np.array([abs(w["correction_ms"]) for w in words])
    print(f"snap correction: median {np.median(cs):.0f} ms, 90% under {np.percentile(cs, 90):.0f} ms, max {cs.max():.0f} ms")
    for f in ("low_prob", "far_snap", "weak_onset", "no_onset", "zero_length", "models_disagree"):
        n = sum(f in w["flags"] for w in words)
        if n: print(f"  {f}: {n}")
    print(f"unaligned (voice but no words): {len(un)} stretches, {sum(u['end'] - u['start'] for u in un):.1f} s")
    for u in un:
        print(f"  {u['start']:7.2f} - {u['end']:7.2f}   bar {u['from_bar']}.{u['from_beat']:.2f} to bar {u['to_bar']}.{u['to_beat']:.2f}")
    return 0


# ------------------------------------------------------------------ hits
def beat_seconds(m, x):
    beats = np.asarray(m["beats"], float); i = int(np.clip(np.searchsorted(beats, x), 1, len(beats) - 1))
    return float(beats[i] - beats[i - 1])


def accents(m, words):
    """Proposed accent points among `words` (a list in time order). Returns {index: [reasons]}."""
    out = {}
    louds = sorted(w["loud"] for w in words) or [0]
    loud_cut = louds[int(0.75 * (len(louds) - 1))]
    for k, w in enumerate(words):
        why = []; prev = words[k - 1] if k else None; nxt = words[k + 1] if k + 1 < len(words) else None
        dur = w["end"] - w["start"]; bs = beat_seconds(m, w["start"])
        same_prev = prev is not None and norm(prev["text"]) == norm(w["text"]) and w["start"] - prev["start"] < 3 * bs
        same_next = nxt is not None and norm(nxt["text"]) == norm(w["text"]) and nxt["start"] - w["start"] < 3 * bs
        if w.get("bracket") or (same_prev and abs(w["beat_offset_ms"]) <= 80 and w["start"] - prev["start"] < 2.5 * bs):
            why.append("shout")
        gap_after = (nxt["start"] - w["end"]) if nxt else 9.0
        if w.get("line_final") or (gap_after >= 0.35 and not same_next) or re.search(r"[.!?]$", w["text"]):
            if "shout" not in why: why.append("line-final")
        if dur >= bs: why.append("long")
        if w["loud"] >= max(loud_cut, 0.5) and len(words) >= 4: why.append("loud")
        if why and (set(why) - {"loud"} or abs(w["beat_offset_ms"]) <= 80):
            out[k] = why
    return out


def window(m, a):
    if a.bars:
        b0, b1 = [int(v) for v in a.bars.split("-")] if "-" in a.bars else (int(a.bars), int(a.bars))
        ws = [w for w in m["words"] if b0 <= w["bar"] <= b1]
        return ws, f"bars {b0}-{b1}", None, None
    ws = [w for w in m["words"] if a.t0 <= w["start"] < a.t1]
    return ws, f"{a.t0:g}-{a.t1:g} s", a.t0, a.t1


def cmd_hits(a):
    m = json.load(open(a.map))
    if "words" not in m: print("map has no words: run 'words.py snap' first"); return 1
    ws, label, t0, t1 = window(m, a)
    if t0 is None and ws: t0, t1 = ws[0]["start"] - 0.5, ws[-1]["end"] + 0.5
    allw = m["words"]; acc_all = accents(m, allw); pos = {id(w): k for k, w in enumerate(allw)}
    acc = {k: acc_all[pos[id(w)]] for k, w in enumerate(ws) if pos[id(w)] in acc_all}
    print(f"WORDS {label}   (model {m.get('words_info', {}).get('model', '?')}; times are snapped vocal onsets)")
    print(f"{'start':>7} {'end':>7}  {'bar.beat':>8} {'beat±ms':>7}  {'loud':>4} {'voice':<6} {'prob':>4} {'moved':>6}  {'state':<10} {'word':<14} accent")
    rows = []
    for k, w in enumerate(ws):
        state = "verified" if w["verified"] else "UNVERIFIED"
        note = ", ".join(acc.get(k, []))
        if not w["verified"]: note = (note + "  " if note else "") + "[" + ",".join(w["flags"]) + "]"
        print(f"{w['start']:7.2f} {w['end']:7.2f}  {w['bar']:>4}.{w['beat']:<4.2f}{w['beat_offset_ms']:>+7d}  {w['loud']:4.2f} {w['voice']:<6} {w['prob']:4.2f} {w['correction_ms']:>+5d}ms  {state:<10} {w['text']:<14} {note}")
        rows.append(dict(w, accent=acc.get(k, [])))
    un = [u for u in m.get("unaligned", []) if t0 is not None and u["end"] > t0 and u["start"] < t1]
    if un:
        print("\nUNALIGNED in this window (voice, but no words: no word hit allowed)")
        for u in un: print(f"  {u['start']:7.2f} - {u['end']:7.2f}   bar {u['from_bar']}.{u['from_beat']:.2f} to bar {u['to_bar']}.{u['to_beat']:.2f}")
    ok = [(k, w) for k, w in enumerate(ws) if k in acc and w["verified"]]
    bad = [(k, w) for k, w in enumerate(ws) if k in acc and not w["verified"]]
    print("\nACCENT POINTS a plan may use (verified)")
    for k, w in ok:
        bt, off = nearest_beat(m, w["start"])
        on = f"on measured beat {bt:.3f}" if abs(off) <= 80 else f"off the beat by {off:+.0f} ms"
        print(f"  {w['start']:7.3f} s  bar {w['bar']}.{w['beat']:.2f}  \"{w['text']}\"  {'/'.join(acc[k])}  ({on})")
    if not ok: print("  none")
    if bad:
        print("ACCENT CANDIDATES NOT usable until verified")
        for k, w in bad: print(f"  {w['start']:7.3f} s  \"{w['text']}\"  {'/'.join(acc[k])}  flags: {','.join(w['flags'])}")
    if a.json:
        json.dump({"window": label, "words": rows, "unaligned": un,
                   "accents_verified": [{"t": w["start"], "text": w["text"], "bar": w["bar"], "beat": w["beat"], "why": acc[k]} for k, w in ok]},
                  open(a.json, "w"), indent=1)
    return 0


# ------------------------------------------------------------------ audit
def parse_hits(a):
    """-> (hits in song seconds, problems). A problem stops the audit."""
    hits = []; t0 = a.offset; probs = []; lo = hi = None
    if a.plan:
        p = json.load(open(a.plan))
        if isinstance(p, dict):
            if t0 is None and "t0" in p: t0 = float(p["t0"])
            items = p.get("hits", [])
            lo = p.get("in", 0.0); hi = p.get("out", p.get("duration"))
        else: items = p
        if t0 is None:
            # clip seconds read as song seconds land on some beat by luck about one time in three
            probs.append('the plan does not say where the clip starts in the song: add "t0" (0 if the times are song seconds) or pass --offset')
        for k, h in enumerate(items):
            if isinstance(h, dict):
                if "t" not in h: probs.append(f'hit {k + 1} has no "t" (clip seconds from t0)'); continue
                hits.append({"t": float(h["t"]), "claim": h.get("claim") or ("word" if h.get("word") else None), "word": h.get("word")})
            else: hits.append({"t": float(h), "claim": None, "word": None})
        for h in hits:
            if lo is not None and h["t"] < float(lo) or hi is not None and h["t"] >= float(hi):
                probs.append(f'hit at clip second {h["t"]:.3f} is outside the shot ({float(lo or 0):.3f} to {"end" if hi is None else format(float(hi), ".3f")})')
        ts = sorted(h["t"] for h in hits)
        if any(b - c < 1e-3 for c, b in zip(ts[:-1], ts[1:])): probs.append("two hits share one time")
    if a.hits:
        for s in a.hits.split(","):
            p = s.strip().split(":")
            hits.append({"t": float(p[0]), "claim": p[1] if len(p) > 1 and p[1] else None, "word": p[2] if len(p) > 2 else None})
    for h in hits: h["t"] += (t0 or 0.0)
    return hits, probs


def audit(m, hits, tol=0.08, assume=None):
    """-> (ok, lines). Pure function, used by the self-test."""
    words = m.get("words", []); beats = np.asarray(m["beats"], float); un = m.get("unaligned", [])
    ok = True; lines = []
    for h in hits:
        x, claim, want = h["t"], h["claim"] or assume, h.get("word")
        if claim is None:
            ok = False; lines.append(f"FAIL {x:8.3f}  no claim: every hit must say what it lands on, word or beat"); continue
        if claim not in ("word", "beat", "any"):
            ok = False; lines.append(f"FAIL {x:8.3f}  unknown claim '{claim}' (use word or beat)"); continue
        bi = int(np.argmin(np.abs(beats - x))); bd = x - float(beats[bi])
        near = sorted(words, key=lambda w: abs(w["start"] - x))[:3]
        fits = lambda w: abs(x - w["start"]) <= tol and w["verified"] and (not want or STEM(norm(want)) == STEM(norm(w["text"])))
        w = next((w for w in near if fits(w)), near[0] if near else None); wd = (x - w["start"]) if w else 9.0
        word_ok = bool(w) and fits(w)
        beat_ok = abs(bd) <= tol
        bar, bt = bar_beat(m, float(beats[bi]))
        if claim == "beat":
            good = beat_ok; what = f"beat {bar}.{bt:.0f} at {beats[bi]:.3f} ({1000 * bd:+.0f} ms)"
        elif claim == "word":
            good = word_ok; what = f"word \"{w['text']}\" at {w['start']:.3f} ({1000 * wd:+.0f} ms)" if w else "no words in map"
        else:
            good = word_ok or beat_ok
            what = (f"word \"{w['text']}\" at {w['start']:.3f} ({1000 * wd:+.0f} ms)" if word_ok
                    else f"beat {bar}.{bt:.0f} at {beats[bi]:.3f} ({1000 * bd:+.0f} ms)")
        if good:
            lines.append(f"ok   {x:8.3f}  {what}")
            continue
        ok = False; why = []
        if claim != "beat":
            u = next((u for u in un if u["start"] - tol <= x <= u["end"] + tol), None)
            if u: why.append(f"inside an UNALIGNED stretch {u['start']:.2f}-{u['end']:.2f} (no word is known here)")
            elif w and abs(wd) <= tol and not w["verified"]: why.append(f"nearest word \"{w['text']}\" is UNVERIFIED ({','.join(w['flags'])})")
            elif w and abs(wd) <= tol and want: why.append(f"the word there is \"{w['text']}\", not \"{want}\"")
            elif w: why.append(f"nearest word onset is \"{w['text']}\" at {w['start']:.3f}, {1000 * wd:+.0f} ms away")
            else: why.append("map has no words")
        if claim != "word": why.append(f"nearest measured beat is {beats[bi]:.3f}, {1000 * bd:+.0f} ms away")
        lines.append(f"FAIL {x:8.3f}  claims {'word or beat' if claim == 'any' else claim}{' \"' + want + '\"' if want else ''}: " + "; ".join(why))
    return ok, lines


def cmd_audit(a):
    m = json.load(open(a.map))
    if not 0 < a.tol <= 0.08: print("AUDIT FAILED: --tol may not be wider than 0.08 s (two frames); a wider window lets a guessed time through"); return 1
    hits, probs = parse_hits(a)
    if probs:
        print("AUDIT FAILED: the plan cannot be read as written\n  " + "\n  ".join(probs)); return 1
    if not hits: print("AUDIT FAILED: no hits given"); return 1
    if any((h["claim"] or a.assume) != "beat" for h in hits) and "words" not in m:
        print("AUDIT FAILED: map has no words; run 'words.py snap' first"); return 1
    ok, lines = audit(m, hits, a.tol, a.assume)
    print("\n".join(lines))
    n_bad = sum(l.startswith("FAIL") for l in lines)
    print(f"\nAUDIT {'PASSED' if ok else 'FAILED'}: {len(hits) - n_bad}/{len(hits)} hits within {1000 * a.tol:.0f} ms of what they claim")
    if not ok: print("Do not generate. Move each failed hit to a verified word onset or a measured beat (words.py hits).")
    return 0 if ok else 1


# ------------------------------------------------------------------ self-test
def selftest():
    """Synthetic vocal: tone bursts at known times; whisper-like times with errors; one burst
    with no word. Checks snapping, flags, the unaligned stretch and the audit."""
    rng = np.random.default_rng(1); dur = 12.0
    y = np.zeros(int(dur * SR), np.float32)
    true = [1.00, 1.50, 2.00, 3.00, 3.50, 9.00]; mystery = (5.0, 7.0)       # mystery = sung, no words
    def burst(s, e, f):
        i0, i1 = int(s * SR), int(e * SR); n = i1 - i0; tt = np.arange(n) / SR
        env = np.minimum(1, tt / 0.01) * np.minimum(1, (n / SR - tt) / 0.03)
        y[i0:i1] += (0.4 * env * (np.sin(2 * np.pi * f * tt) + 0.5 * np.sin(2 * np.pi * 2 * f * tt))).astype(np.float32)
    for k, s in enumerate(true): burst(s, s + (0.5 if k == 3 else 0.3), 220 + 90 * k)   # 'four' runs into 'five'
    burst(*mystery, 300)
    y += 0.0005 * rng.standard_normal(len(y)).astype(np.float32)
    beats = [round(0.5 * k, 3) for k in range(24)]
    m = {"beats": beats, "grid": {"first_downbeat": 0.0, "beats_per_bar": 4}}
    raw = [[1.06, 1.30, "one", 0.9],      # 60 ms late -> snaps, verified
           [1.45, 1.80, "two", 0.9],      # 50 ms early -> snaps, verified
           [2.03, 2.30, "two", 0.3],      # low prob -> unverified
           [2.60, 3.30, "four", 0.9],     # started in silence -> moved to 3.00, verified
           [3.34, 3.42, "five", 0.9],     # 160 ms early, voice still sounding -> far_snap, unverified
           [9.00, 9.00, "six", 0.9]]      # zero length -> unverified
    an = analyse(y, np.zeros_like(y))
    words = snap_words(raw, an, 0.20); measure_words(words, an, m)
    m["words"] = words; m["unaligned"] = find_unaligned(words, an, m)
    fails = []
    def check(name, cond):
        print(("pass  " if cond else "FAIL  ") + name)
        if not cond: fails.append(name)
    for w, tr in zip(words, true):
        check(f"'{w['text']}' snapped to {w['start']:.3f} (true {tr:.2f})", abs(w["start"] - tr) <= 0.025)
    check("verified flags are one,two,four only", [w["verified"] for w in words] == [True, True, False, True, False, False])
    check("flags: low_prob, far_snap, zero_length", "low_prob" in words[2]["flags"] and "far_snap" in words[4]["flags"] and "zero_length" in words[5]["flags"])
    check("'four' was moved out of the silence", words[3]["snap"] == "after_silence")
    check("bar and beat from measured beats", (words[0]["bar"], words[0]["beat"]) == (1, 3.0) or abs(words[0]["beat"] - 3.0) < 0.06)
    un = m["unaligned"]
    check(f"one unaligned stretch near 5-7 s (got {[(u['start'], u['end']) for u in un]})",
          len(un) == 1 and abs(un[0]["start"] - 5.0) < 0.2 and abs(un[0]["end"] - 7.0) < 0.2)
    H = lambda t, c=None, w=None: {"t": t, "claim": c, "word": w}
    check("audit passes verified word + beat", audit(m, [H(1.02, "word", "one"), H(3.0, "word"), H(4.5, "beat"), H(1.5, "any")])[0])
    check("audit fails a hit that claims nothing", not audit(m, [H(4.5)])[0])
    check("audit fails a hit in the unaligned stretch", not audit(m, [H(6.2, "word")])[0])
    check("audit fails an unverified word", not audit(m, [H(2.0, "word", "two")])[0])
    check("audit fails the wrong word", not audit(m, [H(1.0, "word", "four")])[0])
    check("audit fails a beat claim off the beat", not audit(m, [H(4.7, "beat")])[0])
    check("audit fails a guessed time", not audit(m, [H(7.74, "any")])[0])
    check("audit takes the verified word when an unverified one is as near", audit(m, [H(1.52, "word", "two")])[0])
    import tempfile, os
    def plan(obj, **kw):
        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(obj, f); f.close()
        r = parse_hits(argparse.Namespace(plan=f.name, hits=None, offset=kw.get("offset"))); os.remove(f.name); return r
    check("a plan without t0 is refused", bool(plan({"hits": [{"t": 1.0, "claim": "beat"}]})[1]))
    check("a plan with t0 is read in song seconds", plan({"t0": 0.5, "hits": [{"t": 0.5, "claim": "beat"}]}) == ([{"t": 1.0, "claim": "beat", "word": None}], []))
    check("a hit outside the shot is refused", bool(plan({"t0": 0, "out": 2.0, "hits": [{"t": 3.0, "claim": "beat"}]})[1]))
    check("a hit before the clip is refused", bool(plan({"t0": 2.0, "hits": [{"t": -1.0, "claim": "beat"}]})[1]))
    acc = accents(m, words)
    check("repeat of 'two' on a beat is proposed as a shout", "shout" in acc.get(2, []))
    print("SELF-TEST " + ("PASSED" if not fails else f"FAILED ({len(fails)})"))
    return 0 if not fails else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0], formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("snap"); s.add_argument("map"); s.add_argument("raw")
    s.add_argument("--lead"); s.add_argument("--answer"); s.add_argument("--vocal")
    s.add_argument("--lyrics"); s.add_argument("--model"); s.add_argument("--tol", type=float, default=0.20); s.add_argument("--out")
    h = sub.add_parser("hits"); h.add_argument("map")
    h.add_argument("--from", dest="t0", type=float); h.add_argument("--to", dest="t1", type=float)
    h.add_argument("--bars"); h.add_argument("--json")
    u = sub.add_parser("audit"); u.add_argument("map"); u.add_argument("--plan"); u.add_argument("--hits")
    u.add_argument("--offset", type=float); u.add_argument("--tol", type=float, default=0.08)
    u.add_argument("--assume", choices=["word", "beat", "any"], help="claim for hits that state none (default: such hits fail)")
    sub.add_parser("selftest")
    a = ap.parse_args()
    if a.cmd == "snap":
        if not (a.lead or a.vocal): ap.error("snap needs --lead [--answer] or --vocal")
        return cmd_snap(a)
    if a.cmd == "hits":
        if not a.bars and (a.t0 is None or a.t1 is None): ap.error("hits needs --from and --to, or --bars")
        return cmd_hits(a)
    if a.cmd == "audit": return cmd_audit(a)
    return selftest()


if __name__ == "__main__":
    sys.exit(main())
