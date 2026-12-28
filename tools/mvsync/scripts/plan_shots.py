#!/usr/bin/env python3
"""plan_shots.py  MAP.json  PLAN.json  [--fps 24 --max-clip 12 --handle-beats 2]

Turns the timing map into a shot plan. Rules (sources in the playbook):
  * every shot is a whole number of bars, starts and ends on a downbeat
  * the cut itself goes 1 frame BEFORE the downbeat (picture may lead, must not lag)
  * shot length follows energy: low 4-8 bars, mid 4 bars, high 2-4 bars
  * each clip is generated with a handle (default 2 beats) before and after, so the conform
    step can slip it; "gen_seconds" is the length to ask the model for
  * inside a section the camera move keeps its direction and each clip starts from the last
    frame of the one before; direction and setup change only at section starts
  * 1-3 hit points per shot, taken from the map, given as beat numbers and clip seconds
  * the largest visual change is reserved for map["biggest_moment"]
Outputs PLAN.json and prints a prompt skeleton per shot.
"""
import sys, json, argparse, math, numpy as np

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("map"); ap.add_argument("plan")
    ap.add_argument("--fps", type=float, default=24); ap.add_argument("--max-clip", type=float, default=12)
    ap.add_argument("--handle-beats", type=int, default=2)
    a = ap.parse_args()
    m = json.load(open(a.map)); beats = np.array(m["beats"]); P = m["grid"]["beat_period"]
    db = int(round((m["grid"]["first_downbeat"] - beats[0]) / P))
    downs = list(beats[db::4]); downs.append(downs[-1] + 4 * P)
    bar_len = 4 * P
    max_bars = max(2, int((a.max_clip - 2 * a.handle_beats * P) // bar_len))
    shots = []; direction = "left to right"; big_bar = m["biggest_moment"]["bar"]
    for s in m["sections"]:
        want = {"low": 8, "mid": 4, "high": 4}[s["level"]]
        want = min(want, max_bars); n = s["bars"]; chunks = []
        while n > 0:
            c = want if n >= want else n
            if n - c == 1: c += 1 if c + 1 <= max_bars else -1       # never leave a 1-bar shot
            chunks.append(c); n -= c
        if s["level"] == "high" and len(chunks) >= 2 and chunks[-1] == 4: chunks[-1:] = [2, 2]   # faster cutting into the end of a peak
        bar = s["start_bar"]
        direction = "right to left" if direction == "left to right" else "left to right"       # flips only here
        for i, c in enumerate(chunks):
            t0, t1 = downs[bar - 1], downs[bar - 1 + c]
            hb = a.handle_beats
            b_idx = db + (bar - 1) * 4                           # index of this shot's first beat
            clip_beats = beats[max(0, b_idx - hb): b_idx + c * 4 + hb + 1]
            gen_start = clip_beats[0] if b_idx - hb >= 0 else t0 - hb * P
            ev = []
            for h in m["hit_points"]:
                if t0 - 1e-3 <= h["t"] < t1 - 1e-3:
                    ev.append({"what": h["type"], "note": h["note"], "song_t": h["t"], "beat_in_shot": round((h["bar"] - bar) * 4 + h["beat"], 2),
                               "clip_seconds": round(h["t"] - gen_start, 2), "strength": h["strength"]})
            ev = sorted(ev, key=lambda e: -e["strength"])[:3]; ev.sort(key=lambda e: e["song_t"])
            voices = [{"voice": p["voice"], "beat_in_shot": round((p["bar"] - bar) * 4 + p["beat"], 2), "clip_seconds": round(p["start"] - gen_start, 2),
                       "seconds": round(p["end"] - p["start"], 2)} for p in m["voices"]["phrases"] if t0 <= p["start"] < t1 and p["end"] - p["start"] > 0.25]
            cut_frame = int(math.floor(t0 * a.fps + 1e-6)) - 1       # one frame early
            end_frame = int(math.floor(t1 * a.fps + 1e-6)) - 1
            shots.append({
                "shot": len(shots) + 1, "section": s["index"], "level": s["level"], "bars": c, "start_bar": bar,
                "song_in": round(float(t0), 3), "song_out": round(float(t1), 3),
                "cut_in_frame": max(0, cut_frame), "cut_out_frame": end_frame, "frames": end_frame - max(0, cut_frame),
                "gen_seconds": math.ceil((t1 - t0) + 2 * hb * P), "handle_seconds": round(hb * P, 3),
                "beat_times_in_clip": [round(float(b - gen_start), 3) for b in beats[b_idx: b_idx + c * 4 + 1]],
                "new_setup": i == 0, "start_from_previous_last_frame": i > 0,
                "camera": {"direction": direction, "note": "new move, may reverse" if i == 0 else "continue the same move, same direction and speed"},
                "movement": {"low": "slow sway once per bar; one nod on beat 1 of each bar",
                             "mid": "nod on every beat; arm gestures every 2 beats; sway once per bar",
                             "high": "nod on every beat, bigger; arm hit on beats 1 and 3; hold still for the last beat before a hit"}[s["level"]],
                "hits": ev, "voices": voices,
                "biggest_moment": bool(bar <= big_bar < bar + c),
                "planned_hit_seconds_in_clip": [e["clip_seconds"] for e in ev] or [round(hb * P, 2)]})
            bar += c
    json.dump({"fps": a.fps, "handle_beats": a.handle_beats, "shots": shots}, open(a.plan, "w"), indent=1)
    lens = [s["bars"] for s in shots]
    print(f"{len(shots)} shots; bars per shot: {dict((b, lens.count(b)) for b in sorted(set(lens)))}; generation seconds total {sum(s['gen_seconds'] for s in shots)}")
    for s in shots:
        print(f"\nSHOT {s['shot']}  section {s['section']} ({s['level']})  bars {s['start_bar']}-{s['start_bar'] + s['bars'] - 1}  song {s['song_in']:.2f}-{s['song_out']:.2f} s"
              f"  frames {s['cut_in_frame']}-{s['cut_out_frame']}  ask the model for {s['gen_seconds']} s" + ("   << BIGGEST MOMENT: save the largest visual change for this shot" if s["biggest_moment"] else ""))
        bt = s["beat_times_in_clip"]
        print(f"  prompt timing: the music's beat 1 is at {bt[0]:.1f} s of the clip; beats are {P:.2f} s apart; bar lines at " + ", ".join(f"{x:.1f}" for x in bt[::4]) + " s")
        print(f"  camera: {s['camera']['direction']}; {s['camera']['note']}." + (" Start frame = last frame of the previous shot." if s["start_from_previous_last_frame"] else " New setup."))
        print(f"  movement: {s['movement']}")
        for e in s["hits"]: print(f"  HIT at {e['clip_seconds']:.1f} s (beat {e['beat_in_shot']}): {e['what']} ({e['note']}). Wind up over the beat before; the pose lands here.")
        for vv in s["voices"][:6]: print(f"  voice: {vv['voice']} sings from {vv['clip_seconds']:.1f} s (beat {vv['beat_in_shot']}) for {vv['seconds']:.1f} s")

if __name__ == "__main__":
    main()
