/* ============================================================
   THE SCORE (ACI.score). One cue sheet for the cold open: the picture reads
   its times from the same table the sound does, so a clunk can not drift off
   its slam. Everything is counted in beats at 102 bpm, because beat zero of
   the station's first record ("Chrome Horizon", Am7) lands on `arr`, the
   moment we go through the glass.

   build() writes the cues onto a desk (ACI.desk, src/shared/desk.js). The
   show renders it once, offline, while the visitor is still looking at
   standby, and plays the finished tape: that costs a phone one buffer source
   instead of two hundred nodes, and it can be dropped in at any second of
   the film. The dynamics are the story: a small bed, a hole, the slam, then
   a climb to the level of the record that takes over.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {}, BEAT = 60 / 102;
  function sheet(m0, n, o) {
    var b = function (k) { return m0 + k * BEAT; };
    var T = { m0: m0, n: n, beat: BEAT, power: b(0), arr: b(n), at: b };
    for (var k in o) T[k] = o[k](b);
    /* How badly the picture is tearing at t, 0..1. The tracking noise is the
       same curve, heard. */
    T.tear = function (t) {
      var v = 0;
      T.bursts.forEach(function (r) { var u = (t - r[0]) / r[2]; if (u > 0 && u < 1) v = Math.max(v, r[1] * Math.min(1, u * 9) * Math.pow(1 - u, 1.4)); });
      return v;
    };
    /* What the light does to the music: the arpeggio's plucks over the swell
       of the pad. A glow, never a strobe: it moves a lamp by a few percent. */
    T.glow = function (t) {
      if (t <= m0) return 0;
      var u = Math.min(1, (t - m0) / (n * BEAT)), p = ((t - m0) / BEAT * 2) % 1;
      return (0.25 + 0.75 * u) * (0.45 + 0.55 * Math.exp(-p * 2.6) * Math.min(1, p * 9));
    };
    return T;
  }
  var FULL = sheet(0.30, 12, {
    whoosh: function () { return 1.42; }, tip: function () { return 3.02; },
    slam: function (b) { return b(6); }, pull: function () { return 4.02; }, seat: function (b) { return b(7); },
    play: function (b) { return b(8); },
    bursts: function (b) { return [[b(6) + 0.015, 0.40, 0.26], [b(7), 0.30, 0.22], [b(8), 1, 0.62], [b(9), 0.42, 0.34], [b(9.5), 0.20, 0.22]]; }
  });
  /* The blue screen's cut: the same picture language in half the time */
  var BLUE = sheet(0.10, 6, {
    whoosh: function () { return 0.80; }, tip: function (b) { return b(2) - 0.42; },
    slam: function (b) { return b(2); }, pull: function (b) { return b(2.4); }, seat: function (b) { return b(3); },
    play: function (b) { return b(4); },
    bursts: function (b) { return [[b(2) + 0.015, 0.7, 0.30], [b(3), 0.4, 0.24], [b(4), 1, 0.55], [b(5), 0.3, 0.25]]; }
  });

  var MUSIC = { drone: 1, brass: 1, theme: 1, arp: 1, heart: 1, toms: 1, riser: 1, arrive: 1 };
  /* The foley mix: how far each of the machine's noises is pushed up so it
     is heard over the bed (measured against the music stem: docs/sound.md). */
  var FOLEY = { whoosh: 2.5, rattle: 3, sparks: 1.5, motor: 1.5, seat: 1.5, thread: 2, capstan: 2, play: 1.5, tracking: 1.4, glass: 1.5 };
  function build(c, desk, T, t0, only) {
    var rnd = ACI.GL && ACI.GL.mulberry ? ACI.GL.mulberry(1986) : Math.random, sr = c.sampleRate, u = T.n / 12, B = BEAT;
    var hz = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
    /* one house noise reel, long enough that nobody hears it loop */
    var nb = c.createBuffer(1, sr * 3, sr), nd = nb.getChannelData(0), i;
    for (i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;

    /* ---- the desk ----
       The station's own (src/shared/desk.js, docs/sound.md): the film is
       mastered on the chain the records play through, plate and gated room
       included, so the hand-off is one tape changing subject and not two
       machines. Foley goes straight in. The music has a fader of its own. */
    var mix = c.createGain(), send = c.createGain(), mus = c.createGain(), musSend = c.createGain(), room = c.createGain();
    mix.gain.value = 0.84; send.gain.value = 0.38;
    mix.connect(desk.sfx); send.connect(desk.plate); room.connect(desk.gate); mus.connect(mix); musSend.connect(send);
    /* The music's fader writes the story. A bed under the machine while the
       tape flies in; a hole a tenth of a second long for the slam to land in
       (a loud thing is loud because of what it follows); then the climb, to
       the level of the record that takes over, by the time the tape plays. */
    [mus, musSend].forEach(function (g) {
      var s = t0 + T.slam;
      g.gain.setValueAtTime(0.4, t0); g.gain.setValueAtTime(0.4, s - 0.14); g.gain.linearRampToValueAtTime(0.05, s - 0.02);
      g.gain.setValueAtTime(0.05, s + 0.10); g.gain.linearRampToValueAtTime(0.6, s + 0.9); g.gain.linearRampToValueAtTime(1, Math.max(s + 0.95, t0 + T.play));
    });
    var bus = mix, wetBus = send; /* where the cue being written plays: set per cue, below */

    /* ---- patch leads ---- */
    function pan(p) {
      if (!c.createStereoPanner) return null;
      var s = c.createStereoPanner(); if (typeof p === 'number') s.pan.value = p; else p.forEach(function (v, j) { if (j) s.pan.linearRampToValueAtTime(v[1], v[0]); else s.pan.setValueAtTime(v[1], v[0]); });
      return s;
    }
    /* env: [[time, level], ...]; ramps are exponential unless they touch zero */
    function env(e) {
      var g = c.createGain(); g.gain.value = 0;
      e.forEach(function (v, j) {
        if (!j) { g.gain.setValueAtTime(v[1], v[0]); return; }
        if (v[1] > 0 && e[j - 1][1] > 0) g.gain.exponentialRampToValueAtTime(v[1], v[0]); else g.gain.linearRampToValueAtTime(v[1], v[0]);
      });
      return g;
    }
    function lead(g, amt, p) {
      var o = g, s = p === undefined ? null : pan(p); if (s) { g.connect(s); o = s; }
      o.connect(bus); if (amt) { var w = c.createGain(); w.gain.value = amt; o.connect(w); w.connect(wetBus); }
      return o;
    }
    function filt(type, f, qv) { var b = c.createBiquadFilter(); b.type = type; b.Q.value = qv || 0.7; if (typeof f === 'number') b.frequency.value = f; else f.forEach(function (v, j) { if (j) b.frequency.exponentialRampToValueAtTime(v[1], v[0]); else b.frequency.setValueAtTime(v[1], v[0]); }); return b; }
    function osc(type, f, a, b, dest, cents) {
      var o = c.createOscillator(); o.type = type; if (cents) o.detune.value = cents;
      if (typeof f === 'number') o.frequency.value = f; else f.forEach(function (v, j) { if (j) o.frequency.exponentialRampToValueAtTime(v[1], v[0]); else o.frequency.setValueAtTime(v[1], v[0]); });
      o.connect(dest); o.start(a); o.stop(b); return o;
    }
    function hiss(a, b, dest) { var s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.connect(dest); s.start(a, rnd() * 2.5); s.stop(b); }
    /* filtered noise with an envelope: most of the foley is one of these */
    function puff(e, type, f, qv, wet, p) { var g = env(e), b = filt(type, f, qv); hiss(e[0][0], e[e.length - 1][0] + 0.02, b); b.connect(g); return lead(g, wet, p); }
    function tone(type, f, e, wet, p, cents) { var g = env(e); osc(type, f, e[0][0], e[e.length - 1][0] + 0.02, g, cents); return lead(g, wet, p); }
    /* a small hard plastic thing touching another one */
    function tick(t, amp, f, p) { puff([[t, 0], [t + 0.0012, amp], [t + 0.022, amp * 0.03], [t + 0.03, 0]], 'bandpass', f, 2.2, 0.10, p); }

    /* VI - VII - i: F, G, and the station's own Am7 waiting on the far side */
    var CH = [[45, 52, 57, 60, 64], [41, 53, 57, 60, 67], [43, 55, 59, 62, 69]], AM = [45, 55, 60, 64];
    var end = T.arr, h = T.at, L = T.n / 3;

    var cue = {
      /* ---------------- FOLEY ---------------- */
      press: [0, function (t) { tick(t, 0.8, 1900, 0); tick(t + 0.055, 0.4, 2700, 0); tone('sine', [[t, 190], [t + 0.05, 90]], [[t, 0], [t + 0.003, 0.20], [t + 0.07, 0.004], [t + 0.09, 0]]); }],
      power: [T.power, function (t) {
        /* relay, then the yoke: a tube coming up is a thud and a hum that sags */
        tick(t, 0.42, 1500, 0);
        tone('sine', [[t, 112], [t + 0.10, 48], [t + 0.5, 40]], [[t, 0], [t + 0.004, 0.62], [t + 0.12, 0.22], [t + 0.52, 0.004], [t + 0.56, 0]], 0.10);
        var g = env([[t, 0], [t + 0.02, 0.17], [t + 0.20, 0.10], [t + 0.75, 0.002], [t + 0.8, 0]]), f = filt('lowpass', [[t, 900], [t + 0.7, 160]], 1.5);
        osc('sawtooth', [[t, 104], [t + 0.7, 99]], t, t + 0.82, f); osc('sawtooth', [[t, 101], [t + 0.7, 100]], t, t + 0.82, f); f.connect(g); lead(g, 0.15);
        puff([[t + 0.05, 0], [t + 0.12, 0.035], [t + 0.55, 0.002], [t + 0.6, 0]], 'highpass', 5200, 0.7, 0.05);
        /* flyback: present if you listen for it, gone before it can annoy */
        tone('sine', 15625, [[t + 0.05, 0], [t + 0.5, 0.0045], [t + 1.6 * u, 0.0030], [t + 3.0 * u, 0]]);
      }],
      whoosh: [T.whoosh, function (t) {
        /* t is where the tape is moving fastest: the breath peaks there */
        var w = 0.85 * (0.4 + 0.6 * u);
        [[0.62, [[t - w, 260], [t, 1150], [t + w, 320]], 0.9], [0.17, [[t - w, 900], [t, 4200], [t + w, 1200]], 0.7]].forEach(function (r) {
          puff([[t - w, 0], [t - w * 0.45, r[0] * 0.22], [t, r[0]], [t + w * 0.5, r[0] * 0.18], [t + w, 0]], 'bandpass', r[1], r[2], 0.35, [[t - w, 0.75], [t, 0.1], [t + w, -0.35]]);
        });
      }],
      rattle: [T.tip, function (t) {
        /* reels loose in their wells as the shell tips over */
        [0, 0.045, 0.075, 0.16, 0.19, 0.31, 0.335, 0.47].forEach(function (d, j) { tick(t + d, 5.2 * [0.20, 0.12, 0.15, 0.11, 0.13, 0.08, 0.10, 0.07][j], 1700 + rnd() * 2300, 0.2 - j * 0.07); });
        puff([[t, 0], [t + 0.10, 0.060], [t + 0.5, 0.012], [t + 0.6, 0]], 'bandpass', 2600, 1.4, 0.1, -0.1);
      }],
      thrust: [T.slam - 0.17, function (t) { puff([[t, 0.001], [T.slam - 0.012, 0.7], [T.slam, 0]], 'bandpass', [[t, 420], [T.slam, 2100]], 0.8, 0.1, -0.2); }],
      slam: [T.slam, function (t) {
        /* five parts: chest, cabinet, contact, chassis ring, then the latch.
           The chest rings on for most of a second and the cabinet goes to the
           gated room, so the loudest thing in the film is also the longest. */
        tone('sine', [[t, 128], [t + 0.05, 58], [t + 0.60, 34]], [[t, 0], [t + 0.002, 2.0], [t + 0.10, 0.85], [t + 0.90, 0.004], [t + 0.95, 0]], 0.18, -0.08);
        var cab = puff([[t, 0], [t + 0.0015, 2.6], [t + 0.045, 0.52], [t + 0.16, 0.003], [t + 0.18, 0]], 'bandpass', 330, 0.9, 0.30, -0.12), toRoom = c.createGain();
        toRoom.gain.value = 0.5; cab.connect(toRoom); toRoom.connect(room);
        puff([[t, 0], [t + 0.0008, 1.7], [t + 0.012, 0.15], [t + 0.05, 0.002], [t + 0.06, 0]], 'highpass', 2300, 0.7, 0.25, -0.12);
        [[417, 0.22, 0.42], [1183, 0.14, 0.38], [1846, 0.09, 0.50], [2957, 0.05, 0.30], [4210, 0.024, 0.2]].forEach(function (r, j) { tone('sine', r[0], [[t, 0], [t + 0.0015, r[1]], [t + r[2], r[1] * 0.004], [t + r[2] + 0.03, 0]], 0.5, j % 2 ? 0.25 : -0.3); });
        tick(t + 0.048, 0.36, 1250, 0.05); tone('sine', [[t + 0.048, 150], [t + 0.09, 80]], [[t + 0.048, 0], [t + 0.051, 0.24], [t + 0.12, 0.004], [t + 0.14, 0]]);
        [0.13, 0.17, 0.235].forEach(function (d, j) { tick(t + d, 0.12 - j * 0.03, 2300 + j * 500, -0.2); });
      }],
      sparks: [T.slam, function (t) {
        /* crackle thins out as the sparks do */
        for (var j = 0; j < 40; j++) { var q = Math.pow(j / 40, 1.7) * 1.05 + (j ? rnd() * 0.02 : 0.004); tick(t + q, (0.14 + 0.34 * rnd()) * Math.exp(-q * 2.6), 3200 + rnd() * 4200, rnd() * 1.4 - 0.9); }
        puff([[t, 0], [t + 0.02, 0.12], [t + 0.8, 0.003], [t + 0.9, 0]], 'highpass', 6000, 0.7, 0.2, -0.2);
      }],
      motor: [T.pull, function (t) {
        /* the carriage takes it: a small geared motor under load, then home */
        var e = T.seat, f = filt('bandpass', 620, 1.1), g = env([[t, 0], [t + 0.05, 0.40], [e - 0.05, 0.40], [e + 0.02, 0.001], [e + 0.05, 0]]);
        osc('sawtooth', [[t, 62], [t + 0.12, 118], [e, 104]], t, e + 0.06, f); osc('square', [[t, 124], [t + 0.12, 237], [e, 209]], t, e + 0.06, f); f.connect(g); lead(g, 0.12, -0.12);
        for (var q = t + 0.03; q < e - 0.03; q += 0.041) tick(q, 0.32, 2500 + rnd() * 500, -0.12);
      }],
      seat: [T.seat, function (t) {
        tick(t, 0.36, 1050, -0.05); tone('sine', [[t, 104], [t + 0.12, 52]], [[t, 0], [t + 0.003, 0.52], [t + 0.20, 0.004], [t + 0.22, 0]], 0.15); tick(t + 0.07, 0.18, 2100, 0.1);
      }],
      thread: [T.seat + 0.10, function (t) {
        var e = T.play - 0.02, f = filt('bandpass', [[t, 380], [e, 950]], 1.4), g = env([[t, 0], [t + 0.06, 0.30], [e - 0.06, 0.34], [e, 0]]);
        osc('sawtooth', [[t, 74], [e, 172]], t, e + 0.02, f); f.connect(g); lead(g, 0.12, 0.05);
        for (var q = t + 0.05, s = 0.070; q < e; q += s, s *= 0.94) tick(q, 0.27, 3100, 0.05);
      }],
      capstan: [T.play - 0.24, function (t) {
        /* the head drum coming up to speed, and the wow that comes with it */
        var g = env([[t, 0], [t + 0.24, 0.13], [t + 0.62, 0.05], [t + 1.1, 0]]), f = filt('lowpass', 900, 3), lfo = c.createOscillator(), lg = c.createGain();
        var o = osc('triangle', [[t, 38], [t + 0.42, 220], [t + 0.6, 208], [t + 1.1, 210]], t, t + 1.12, f); osc('sawtooth', [[t, 19], [t + 0.42, 110], [t + 1.1, 105]], t, t + 1.12, f);
        lfo.frequency.value = 7; lg.gain.setValueAtTime(60, t); lg.gain.linearRampToValueAtTime(0, t + 1); lfo.connect(lg); lg.connect(o.detune); lfo.start(t); lfo.stop(t + 1.12);
        f.connect(g); lead(g, 0.2, 0.05);
      }],
      play: [T.play, function (t) { tick(t, 0.40, 1350, 0.12); tone('sine', [[t, 160], [t + 0.06, 72]], [[t, 0], [t + 0.003, 0.34], [t + 0.11, 0.004], [t + 0.13, 0]], 0.1, 0.1); }],
      tracking: [T.bursts[0][0], function (t) {
        /* sampled off the same curve that tears the picture */
        var g = c.createGain(), f = filt('bandpass', 2700, 0.5), a = c.createGain(), last = T.bursts[T.bursts.length - 1], N = 160, D = last[0] + last[2] - T.bursts[0][0], cu = new Float32Array(N);
        for (var j = 0; j < N; j++) cu[j] = T.tear(T.bursts[0][0] + D * j / (N - 1)) * 0.8;
        cu[0] = cu[N - 1] = 0; g.gain.value = 0; g.gain.setValueCurveAtTime(cu, t, D);
        /* 30 Hz head-switching flutter keeps it a video fault, not surf */
        a.gain.value = 0.7; var lf = c.createOscillator(), lg = c.createGain(); lf.type = 'square'; lf.frequency.value = 29.97; lg.gain.value = 0.3; lf.connect(lg); lg.connect(a.gain); lf.start(t); lf.stop(t + D);
        hiss(t, t + D, f); f.connect(a); a.connect(g); lead(g, 0.10, 0);
      }],
      glass: [end, function (t) {
        /* through the glass: air splits either side of the head */
        var w = 1.15 * (0.5 + 0.5 * u);
        [-1, 1].forEach(function (s) { puff([[t - w, 0.0006], [t - 0.02, 0.50], [t + 0.10, 0.34], [t + 0.75, 0.002], [t + 0.9, 0]], 'bandpass', [[t - w, 240], [t, 1700 + s * 260], [t + 0.9, 420]], 0.6, 0.35, [[t - w, s * 0.1], [t, s * 0.9], [t + 0.9, s]]); });
        [84, 88, 91, 96].forEach(function (m, j) { tone('sine', hz(m), [[t + j * 0.035, 0], [t + j * 0.035 + 0.006, 0.055], [t + j * 0.035 + 1.2, 0.0005], [t + j * 0.035 + 1.25, 0]], 0.9, j % 2 ? 0.6 : -0.6); });
      }],

      /* ---------------- MUSIC ---------------- */
      drone: [T.m0, function (t) {
        [33, 29, 31].forEach(function (m, j) {
          var a = h(j * L), b = h((j + 1) * L), f = filt('lowpass', [[a, 170], [b, 260 + j * 90]], 0.7);
          var g = env([[a, 0], [a + (j ? 0.05 : 0.9 * u), 0.085 + j * 0.01], [b - 0.05, 0.085 + j * 0.01], [b + 0.05, 0]]);
          osc('sine', hz(m), a, b + 0.07, g); osc('sawtooth', hz(m), a, b + 0.07, f, 5); osc('sawtooth', hz(m), a, b + 0.07, f, -6); f.connect(g); lead(g, 0.04);
        });
      }],
      brass: [T.m0, function (t) {
        /* the big polysynth: three saws a note, filter swelling per chord. At
           PLAY it dips flat and pulls up to pitch, like everything on a tape. */
        CH.forEach(function (ch, j) {
          var a = h(j * L), b = h((j + 1) * L), top = [500, 1100, 3200][j], v = [0.16, 0.30, 0.74][j];
          var f = filt('lowpass', [[a, 240 + j * 160], [a + (b - a) * 0.75, top], [b, top * (j === 2 ? 1.15 : 0.75)]], 1.1);
          var g = env([[a, 0], [a + (j ? 0.10 : 1.3 * u), v], [b - 0.04, v * 0.92], [b + (j === 2 ? 0.12 : 0.30), 0]]);
          ch.forEach(function (m, q) {
            var s = pan(q % 2 ? 0.45 : -0.45), ng = c.createGain(); ng.gain.value = 0.15; if (s) { ng.connect(s); s.connect(f); } else ng.connect(f);
            [-9, 0, 8].forEach(function (ct) {
              var o = osc('sawtooth', hz(m), a, b + 0.32, ng, ct);
              if (j === 2) { o.detune.setValueAtTime(ct - 85, a); o.detune.linearRampToValueAtTime(ct + 6, a + 0.34); o.detune.linearRampToValueAtTime(ct, a + 0.55); }
            });
          });
          f.connect(g); lead(g, 0.34);
        });
      }],
      theme: [h(2 * u), function () {
        /* E A | C | D - B: a climb that wants the A it gets on arrival */
        [[2, 2, 64, 0.8], [4, 2, 69, 0.9], [6, 2, 72, 1], [8, 2.6, 74, 1], [10.6, 1.4, 71, 0.95]].forEach(function (r) {
          var a = h(r[0] * u), b = h((r[0] + r[1]) * u), f = filt('lowpass', [[a, 700], [a + 0.16, 2600], [b, 1500]], 1.3), g = env([[a, 0], [a + 0.05, 0.20 * r[3]], [b - 0.05, 0.155 * r[3]], [b + 0.16, 0]]);
          var lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = 5.2; lg.gain.setValueAtTime(0, a); lg.gain.linearRampToValueAtTime(9, b); lf.connect(lg); lf.start(a); lf.stop(b + 0.2);
          [-6, 6].forEach(function (ct) { lg.connect(osc('sawtooth', hz(r[2]), a, b + 0.2, f, ct).detune); }); osc('square', hz(r[2] - 12), a, b + 0.2, f);
          f.connect(g); lead(g, 0.55, 0.08);
        });
      }],
      arp: [h(2 * u), function () {
        /* sixteenths, the filter opening all the way to the glass */
        var ech = c.createDelay(1), fb = c.createGain(), eg = c.createGain(), ef = filt('highpass', 500); ech.delayTime.value = B * 0.75; fb.gain.value = 0.36; eg.gain.value = 0.34;
        ech.connect(ef); ef.connect(fb); fb.connect(ech); ef.connect(eg); lead(eg, 0.35, 0.3);
        for (var s = Math.round(2 * u * 4); s < T.n * 4; s++) {
          var a = h(s / 4), q = s / (T.n * 4), ch = CH[Math.min(2, Math.floor(s / 4 / L))], m = ch[1 + [0, 1, 2, 3, 2, 3, 1, 2][s % 8]] + (s % 8 > 3 ? 12 : 0) + 12;
          var g = env([[a, 0], [a + 0.003, (0.10 + 0.14 * q) * (s % 4 ? 0.82 : 1)], [a + 0.13, 0.002], [a + 0.15, 0]]), f = filt('lowpass', 380 * Math.pow(9.5, q), 3.5);
          osc('sawtooth', hz(m), a, a + 0.16, f); osc('square', hz(m - 12), a, a + 0.16, f); f.connect(g); lead(g, 0.12, s % 2 ? 0.4 : -0.4); g.connect(ech);
        }
      }],
      heart: [h(8 * u), function () {
        /* four on the floor, felt before it is heard: the record's own pulse, early */
        for (var k = Math.ceil(8 * u); k < T.n; k++) { var a = h(k), v = 0.20 + 0.34 * (k - 8 * u) / (4 * u); tone('sine', [[a, 105], [a + 0.09, 46]], [[a, 0], [a + 0.004, v], [a + 0.17, 0.004], [a + 0.2, 0]]); }
      }],
      toms: [h(T.n - 2), function () {
        /* the fill, in a gated room, because it is 1986 */
        [[0, 200, 0.5], [0.75, 200, 0.42], [1, 158, 0.55], [1.25, 158, 0.44], [1.5, 122, 0.6], [1.75, 96, 0.66]].forEach(function (r, j) {
          var a = h(T.n - 2 + r[0]), p = 0.55 - j * 0.22;
          tone('sine', [[a, r[1] * 1.6], [a + 0.05, r[1]], [a + 0.24, r[1] * 0.82]], [[a, 0], [a + 0.002, r[2]], [a + 0.20, r[2] * 0.12], [a + 0.26, 0]], 0.12, p);
          puff([[a, 0], [a + 0.002, r[2] * 0.42], [a + 0.13, r[2] * 0.16], [a + 0.15, 0]], 'bandpass', r[1] * 7, 0.6, 0.15, p);
        });
      }],
      riser: [h(T.n - 4 * u), function (t) {
        /* a cymbal played backwards into the glass */
        [-0.6, 0.6].forEach(function (p) { puff([[t, 0.0008], [end - 0.25, 0.085], [end - 0.008, 0.20], [end + 0.004, 0]], 'highpass', [[t, 5200], [end, 2400]], 0.6, 0.18, p); });
      }],
      arrive: [end, function (t) {
        /* The downbeat is the RECORD's: its kick lands on this exact sample. So
           no drum here, only what goes round one: sub, wash, and the Am7
           letting go slowly while the station's own pad fades up under it. */
        tone('sine', [[t, 82], [t + 0.35, 44], [t + 1.4, 41]], [[t, 0], [t + 0.012, 0.42], [t + 0.40, 0.20], [t + 1.5, 0.003], [t + 1.6, 0]], 0.06);
        [-0.5, 0.5].forEach(function (p) { puff([[t, 0], [t + 0.004, 0.15], [t + 0.35, 0.050], [t + 1.9, 0.001], [t + 2.0, 0]], 'highpass', [[t, 3600], [t + 1.8, 6000]], 0.5, 0.35, p); });
        var f = filt('lowpass', [[t, 3200], [t + 2.4, 420]], 0.9), g = env([[t, 0], [t + 0.012, 0.70], [t + 0.9, 0.38], [t + 2.7, 0.002], [t + 2.8, 0]]);
        AM.concat([69, 76]).forEach(function (m, q) { var s = pan(q % 2 ? 0.5 : -0.5), ng = c.createGain(); ng.gain.value = q > 3 ? 0.10 : 0.15; if (s) { ng.connect(s); s.connect(f); } else ng.connect(f); [-8, 7].forEach(function (ct) { osc('sawtooth', hz(m), t, t + 2.82, ng, ct); }); });
        f.connect(g); lead(g, 0.5);
      }]
    };
    var list = {};
    for (var name in cue) {
      if (only && only.indexOf(name) < 0) continue;
      bus = MUSIC[name] ? mus : mix; wetBus = MUSIC[name] ? musSend : send;
      if (FOLEY[name]) { bus = c.createGain(); bus.gain.value = FOLEY[name]; bus.connect(mix); }
      cue[name][1](t0 + cue[name][0]); list[name] = cue[name][0];
    }
    return list;
  }

  ACI.score = {
    FULL: FULL, BLUE: BLUE, build: build,
    /* the finished tape as an AudioBuffer, mastered (null if this browser can't) */
    render: function (T, cb) {
      var off = ACI.desk && ACI.desk.offline(T.arr + 3.6, { rate: 44100 });
      if (!off) { cb(null); return; }
      try { build(off.ctx, off.desk, T, 0); } catch (e) { if (ACI.GL) ACI.GL.oops('score', e); cb(null); return; }
      off.render(cb);
    }
  };
})();

/* ============================================================
   THE PICTURE (ACI.reelOne). A dark room, a television, one tape.
   Only draws: given a second of the film and a second of standby, it paints
   that frame, and nothing in it remembers the one before. When to start,
   what is heard and who may leave are the show's business, further down.

   The move, in one breath: the blue boot screen is the television's own
   (the camera starts on the glass and backs away), and it ends by going back
   in through the same glass, onto the real page.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI;
  if (!ACI || !ACI.GL || !ACI.kit || !ACI.score) return;
  var GL = ACI.GL, K = ACI.kit, M = GL.m4, root = document.documentElement, T = ACI.score.FULL;

  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var seg = function (t, a, b) { return clamp((t - a) / (b - a)); };
  var io = function (x) { return x * x * (3 - 2 * x); };
  /* same shape, but the acceleration starts and ends at nothing too: every
     move that has to look heavy uses this one */
  var io5 = function (x) { return x * x * x * (x * (x * 6 - 15) + 10); };
  var out3 = function (x) { return 1 - Math.pow(1 - x, 3); };
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var mix3 = function (a, b, t) { return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; };

  /* the picture tube: x, y, w, h, z, corner */
  var TUBE = [0, 2.86, 3.84, 2.88, 0.90, 0.26], SLOT = [-0.85, 0.52, 2.26, 0.36], LCD = [1.62, 0.52, 1.24, 0.34];

  var FS_LIT = [
    'in vec3 vP,vL,vN;in vec4 vC;flat in vec4 vK;out vec4 o;',
    'uniform vec3 uEye,uCrt;uniform float uMir,uTime,uHit;uniform vec4 uGa;uniform vec4 uH[2];uniform sampler2D uTex;uniform vec4 uPan;uniform float uFz;',
    'void main(){vec3 N=normalize(vN),V=normalize(uEye-vP);int k=int(vK.w+.5);vec3 b=vC.rgb;float rg=vK.y,mt=vK.x;vec3 em=vec3(0.);',
    ' if(k==1){',
    '  if(abs(vL.z)>uFz)for(int i=0;i<2;i++){vec2 d=abs(vL.xy-uH[i].xy)-uH[i].zw+.06;if(length(max(d,0.))+min(max(d.x,d.y),0.)<.06)discard;}',
    '  if(vL.z>uFz){vec4 t=texture(uTex,(vL.xy-uPan.xy)/uPan.zw+.5);b=mix(b,t.rgb/max(t.a,.01)*.66,t.a);rg=mix(rg,.62,t.a);mt=mix(mt,0.,t.a);}',
    ' }else if(k==4){float r=length(vL.xy),a=atan(vL.y,vL.x);b*=.8+.25*sin(r*150.)*smoothstep(.03,.008,fwidth(r));em+=mix(vec3(1.,.1,.7),vec3(.1,.6,1.),.5+.5*sin(a))*pow(abs(cos(a-.7)),12.)*.5;}',
    ' else if(k>=10){em+=b*uGa[k-10];b*=.2;}',
    ' vec3 c=lit(b,mt,rg,N,V,vC.a)+em;',
    /* the tube is a real lamp: it throws its colour on whatever faces it */
    ' vec3 L=vec3(clamp(vP.x,-1.7,1.7),clamp(vP.y,1.6,4.1),1.05)-vP;float d2=dot(L,L);L/=sqrt(d2+.001);',
    ' float f=max(dot(N,L),0.);c+=(b*(1.-mt)+.05)*uCrt*f*2.2/(1.+d2*.55);c+=uCrt*pow(max(dot(reflect(-V,N),L),0.),mix(60.,10.,rg))*.55/(1.+d2*.35)*step(k<10?0.:1.,.5);',
    /* and so is the slam */
    ' vec3 S=vec3(-.85,.55,1.35)-vP;float s2=dot(S,S);c+=(b+.10)*vec3(1.,.42,.72)*uHit*max(dot(N,normalize(S)),0.)*3./(1.+s2*3.);',
    ' if(uMir>0.)c*=.60*exp(-vP.y*.55);o=vec4(c,1.);}'
  ].join('\n');

  var FS_TUBE = [
    'in vec2 v;out vec4 o;uniform vec4 uP;uniform float uTime,uAsp;uniform sampler2D uTex;uniform vec4 uQ;',
    'float rr(vec2 p,vec2 h,float r){vec2 d=abs(p)-h+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}',
    /* uP: x line width, y raster height, z tracking, w picture
       uQ: xy the tube's size, z its corner, w how far the foot of the caption
           page (standby's chevron) has sunk, in page heights
       uS: x which caption page, y caption level, z how live the picture is, w raster level
       uF: the picture is drawn in PAGE space, so that when the live page
           fades up behind the glass its sun is already standing in this one:
           x horizon, y sun height, z sun radius, w page heights per tube height */
    'uniform vec4 uS,uF;',
    'vec3 pic(vec2 q){vec2 p=vec2((q.x-.5)*uAsp,q.y-.5)*uF.w+vec2(0.,.5);float hz=uF.x,h=clamp((p.y-hz)/(1.-hz),0.,1.);',
    ' vec3 c=mix(vec3(.98,.16,.50),vec3(.66,.03,.60),smoothstep(0.,.42,h));c=mix(c,vec3(.24,.02,.42),smoothstep(.36,.86,h));',
    ' float cl=smoothstep(.42,.80,fbm(vec2(p.x*1.7+uTime*.02,p.y*4.6)));c=mix(c,mix(vec3(.86,.16,.52),vec3(.70,.13,.50),h),cl*.62*smoothstep(.12,.7,h));',
    ' vec2 s=p-vec2(0.,uF.y);float r=length(s)/uF.z,t=clamp(s.y/uF.z*.5+.5,0.,1.);c+=vec3(1.,.18,.42)*exp(-max(r-1.,0.)*3.2)*.26;',
    ' vec3 sc=mix(vec3(1.,.22,.42),vec3(1.,.62,.13),smoothstep(.10,.80,t));c=mix(c,sc,smoothstep(1.015,.985,r)*step(hz,p.y));',
    ' float col=floor(p.x*46.),bh=hz+.05+.12*hash2(vec2(col,4.))*smoothstep(.05,.55,abs(p.x))*(.6+hash2(vec2(floor(p.x*13.),9.)));c=mix(c,mix(vec3(.62,.05,.42),vec3(.30,.02,.36),smoothstep(hz,bh,p.y)),step(p.y,bh)*.62);',
    ' if(p.y<hz){float d=hz-p.y,z=.06/(d+.006);vec2 g=vec2(p.x*z*4.2,z*4.+uTime*1.1),f=fwidth(g),l=smoothstep(f*1.5+.03,f*.3,abs(fract(g-.5)-.5));',
    '  float w=smoothstep(.10+d*2.6,.06+d*2.0,abs(p.x)-d*.35),wv=vnoise(vec2(p.x*22.,z*30.+uTime));vec3 road=mix(vec3(.98,.28,.42),vec3(1.,.46,.34),wv);',
    '  c=mix(vec3(.17,.01,.17),road*(.78+.3*wv),w)*mix(1.,.72,smoothstep(0.,.28,d));c+=vec3(1.,.18,.72)*max(l.x,l.y)*.5*mix(.35,1.,w);}',
    ' return c;}',
    'void main(){vec2 p=(v-.5)*uQ.xy;float d=rr(p,uQ.xy*.5,uQ.z);if(d>0.)discard;',
    ' vec2 c0=v-.5;vec2 q=.5+c0*(1.+dot(c0,c0)*.16*(1.-uS.z));',
    ' float row=floor(q.y*96.),bq=(fract(q.y*.8+uTime*.95)-.5)*5.,band=exp(-bq*bq);float tr=uP.z;',
    ' q.x+=(hash2(vec2(row,floor(uTime*30.)))-.5)*.16*tr*band+sin(q.y*30.+uTime*22.)*.006*tr;',
    ' vec3 blue=vec3(.085,.010,.80);float cy=clamp(q.y,.01,.99);cy=min(cy+step(cy,.41)*uQ.w,.99);vec2 tq=vec2(q.x,(cy+2.-uS.x)/3.);blue=mix(blue,vec3(.96,.95,1.)*mix(1.75,1.,uS.w),texture(uTex,tq).a*uS.y);',
    ' float wipe=smoothstep(uP.w*1.25-.2,uP.w*1.25,1.-q.y+(hash2(vec2(row,3.))-.5)*.16);vec3 c=mix(pic(q),blue,uP.w<=0.?1.:wipe);',
    ' float sn=hash2(floor(q*vec2(170.,96.))+floor(uTime*28.)*7.);c=mix(c,vec3(.52,.48,.60)*sn+.05,tr*(.18+.68*band)*step(.28,hash2(vec2(row*.5,floor(uTime*18.)))));',
    ' float y=abs(v.y-.5)*2.,x=abs(v.x-.5)*2.;float open=smoothstep(uP.y+.015,uP.y-.015,y);',
    ' c*=open*uS.w;float wide=smoothstep(uP.x+.02,uP.x-.12,x);',
    ' float ln=exp(-abs(y-uP.y)*mix(150.,30.,uP.y))*wide*(1.-smoothstep(.35,1.,uP.y));c+=vec3(.86,.90,1.)*ln*1.7;',
    ' c*=1.-(1.-uS.z)*(.14-.14*sin(v.y*uQ.y*92.));c*=1.-dot(c0,c0)*.9*(1.-uS.z);',
    /* glass even when the tube is cold */
    ' c+=vec3(.55,.40,.95)*.035*smoothstep(.1,1.,v.y+v.x*.35)*(1.-uS.z)+vec3(.02,.008,.04)*(1.-uS.z);c*=smoothstep(0.,-.05,d);',
    ' o=vec4(c,1.);}'
  ].join('\n');
  /* The way out. Drawn last, multiplying what is already on the canvas: inside
     the tube the film turns to nothing, and the page is simply there. An iris
     with a wide soft edge, held inside whatever the page can cover (uL). */
  var FS_IRIS = [
    'in vec2 v;out vec4 o;uniform vec4 uQ,uL;uniform float uK;',
    'float rr(vec2 p,vec2 h,float r){vec2 d=abs(p)-h+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}',
    'void main(){vec2 p=(v-.5)*uQ.xy;float m=smoothstep(0.,-.16,rr(p,uQ.xy*.5,uQ.z));',
    ' vec2 e=uL.xy-abs(p);m*=smoothstep(0.,1.,min(e.x/uL.z,e.y/uL.w));',
    ' float r=length(p/uQ.xy)*1.42;m*=smoothstep(0.,1.,uK*1.9-r*.9);o=vec4(0.,0.,0.,1.-m);}'
  ].join('\n');
  var VS_RECT = 'out vec2 v;uniform mat4 uVP;uniform vec4 uR;uniform float uZ,uMir;void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1);vec3 p=vec3(uR.xy+(v-.5)*uR.zw,uZ);if(uMir>0.)p.y=-p.y;gl_Position=uVP*vec4(p,1.);}';
  var FS_LCD = 'in vec2 v;out vec4 o;uniform sampler2D uTex;uniform float uRow,uOn;void main(){float a=texture(uTex,vec2(v.x,(v.y+uRow)/3.)).a;vec3 c=vec3(.0,.030,.045)+mix(vec3(0.,.9,1.),vec3(.45,1.,1.),a)*a*1.5*uOn;c*=.8+.2*sin(v.y*70.);o=vec4(c,1.);}';
  /* the room: hot light through venetian blinds on the back wall, wet floor */
  var FS_ROOM = [
    'in vec2 v;out vec4 o;uniform vec3 uEye,uX,uY,uZ;uniform vec2 uTan;uniform vec3 uCrt;uniform float uOn,uTime,uFloor;',
    'float sq(float x){return x*x;}void main(){vec2 n=v*2.-1.;vec3 d=normalize(uX*n.x*uTan.x+uY*n.y*uTan.y-uZ);vec3 c;',
    ' if(d.y<-.0005&&uEye.z+d.z*(uEye.y/-d.y)>-5.){vec3 p=uEye+d*(uEye.y/-d.y);float r=length(p.xz-vec2(0.,1.6));',
    '  c=vec3(.016,.004,.036)+uCrt*.42*exp(-r*.62)*smoothstep(.9,1.6,p.z)+vec3(.55,.04,.45)*.18*uOn*exp(-sq((p.x+4.6)*.5))+vec3(.0,.35,.5)*.16*uOn*exp(-sq((p.x-4.8)*.5));o=vec4(c,mix(.55,1.,smoothstep(3.,7.,r)));',
    '  if(uFloor<.5)discard;return;}',
    ' if(uFloor>.5)discard;',
    ' vec3 p=uEye+d*((-5.-uEye.z)/min(d.z,-.01));vec2 q=p.xy;c=mix(vec3(.030,.006,.070),vec3(.012,.003,.034),smoothstep(0.,7.,q.y));',
    ' vec2 w=vec2(q.x+q.y*.22,q.y);float sl=smoothstep(.30,.42,abs(fract(w.y*1.7)-.5))*-1.+1.;',
    ' float a=smoothstep(-5.9,-5.5,w.x)*smoothstep(-2.0,-2.6,w.x)*smoothstep(.8,1.4,w.y)*smoothstep(7.2,6.6,w.y),b=smoothstep(3.3,3.8,w.x)*smoothstep(7.2,6.6,w.x)*smoothstep(.8,1.4,w.y)*smoothstep(7.2,6.6,w.y);',
    ' c+=(mix(vec3(1.,.08,.62),vec3(.62,.05,.95),smoothstep(1.,6.,q.y))*a+vec3(.02,.55,.85)*b)*sl*uOn*.62;c+=uCrt*.16*exp(-length(q-vec2(0.,2.8))*.42);',
    ' o=vec4(c,1.);}'
  ].join('\n');
  var VS_DOT = [
    'in vec4 s;out vec2 v;out vec3 vC;uniform mat4 uVP;uniform vec3 uX,uY;uniform float uTime,uAge,uOn;',
    'void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec3 p,c;float z;',
    /* the first 130 are sparks off the slot, the rest is dust in the light */
    ' if(gl_InstanceID<130){float a=(s.x-.5)*2.9,sp=1.8+6.4*s.y*s.y;vec3 vel=vec3(sin(a)*sp,1.0+s.z*5.6,.9+s.w*5.6);float t=max(uAge,0.),k=(1.-exp(-t*2.2))/2.2;',
    '  p=vec3(-.85+(s.x-.5)*2.1,.55,1.25)+vel*k+vec3(0.,-4.6*t*t,0.);p.y=abs(p.y);float life=1.-t/(.35+.6*s.w);z=.038*step(0.,uAge)*max(life,0.);c=mix(vec3(1.,.2,.75),vec3(1.,.86,.62),max(life,0.))*3.*max(life,0.)*uOn;',
    '  vec3 dir=normalize(vel+vec3(0.,-9.2*t,0.));p+=dir*(v.y*.10*max(life,0.)*(1.-t));p+=uX*v.x*z+uY*v.y*z;',
    ' }else{p=vec3((s.x-.5)*11.,fract(s.y+uTime*.02*(s.w-.4))*6.,mix(-3.,8.5,s.z));p.x+=sin(uTime*.5+s.w*30.)*.25;z=mix(.010,.034,s.w*s.w);c=mix(vec3(1.,.3,.85),vec3(.35,.75,1.),s.x)*.42*uOn;p+=(uX*v.x+uY*v.y)*z;}',
    ' vC=c;gl_Position=uVP*vec4(p,1.);}'
  ].join('\n');
  var FS_DOT = 'in vec2 v;in vec3 vC;out vec4 o;void main(){float r=dot(v,v);o=vec4(vC*exp(-r*2.6)*step(r,1.),0.);}';

  var LIT = GL.NOISE + K.ENV + FS_LIT, LIST = [[K.VS, LIT], [VS_RECT, GL.NOISE + FS_TUBE], [VS_RECT, FS_LCD], [GL.QUAD_VS, FS_ROOM], [VS_DOT, FS_DOT], [VS_RECT, FS_IRIS]];
  ACI.reelOne = function (boot, ready, bad, begun) {
    K.fonts(function () {
      var cv = document.createElement('canvas'), gl = null, dead = false;
      function strike() {
        if (dead) return; dead = true;
        ACI.claim('boot', false);
        if (cv.parentNode) cv.parentNode.removeChild(cv);
        var x = gl && !gl.isContextLost() && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
        cv.width = cv.height = 1;
      }
      function fail(e) { if (dead) return; if (e) GL.oops('boot', e); strike(); bad(); }
      if (!boot.isConnected || boot.classList.contains('out')) return;
      cv.className = 'bt-gl'; cv.setAttribute('aria-hidden', 'true');
      boot.insertBefore(cv, boot.firstChild);
      /* alpha: the glass becomes a real hole at the end, not a picture of one */
      gl = GL.create(cv, { name: 'boot', alpha: true, onLost: function () { fail(); } });
      if (!gl) { fail(); return; }
      GL.warm(gl, GL.POST.concat(LIST), function () {
        if (dead) return;
        if (!boot.isConnected || boot.classList.contains('out')) { strike(); return; }
        var film; try { film = shoot(gl, cv); film.draw(0, 0, 0); } catch (e) { fail(e); return; }
        film.strike = strike;
        /* nobody can see the world until the glass opens: let it rest until then */
        ACI.claim('boot', true);
        ready(film);
      });
      if (begun) begun(); /* the shaders are with the driver; the main thread is free for a moment */
    });
  };

  function shoot(gl, cv) {
    var made = LIST.map(function (d) { return GL.prog(gl, d[0], d[1]); }), pLit = made[0], pTube = made[1], pLcd = made[2], pRoom = made[3], pDot = made[4], pIris = made[5];
    var post = GL.post(gl), va = gl.createVertexArray(), I4 = M.ident();
    var PLA = { c: [0.15, 0.125, 0.23], m: 0.12, r: 0.30 }, CHR = { c: [0.92, 0.92, 0.98], m: 1, r: 0.10 }, GUN = { c: [0.30, 0.28, 0.40], m: 0.85, r: 0.30 };
    var SHL = { c: [0.045, 0.036, 0.075], m: 0.1, r: 0.24, k: 1 }, DRK = { c: [0.012, 0.008, 0.022], m: 0, r: 0.9 };

    /* ---- the set: a television parked on a VCR ---- */
    var s = new K.Geo(), cy = TUBE[1], i;
    s.slab(0, cy, -1.3, 0.62, 4.75, 3.72, 0.34, 0.12, PLA, 6);
    s.sweep(0, cy, 4.75, 3.72, 0.34, [[0.46, TUBE[4] - 0.07, 0.4], [0.34, 1.02], [0.24, 1.06], [0.08, 1.06], [0.02, 1.02], [0, 0.95], [0, 0.5]], PLA, 8);
    s.sweep(0, cy, 4.75, 3.72, 0.34, [[0.355, 1.022], [0.35, 1.045], [0.325, 1.045], [0.32, 1.03]], CHR, 8);
    s.disc(2.05, 1.14, 0.045, [[0.045, 1.085], [0.01, 1.08], [0, 1.05]], { c: [1, 0.08, 0.25], k: 10 }, 5);
    for (i = 0; i < 5; i++) s.slab(1.45 + i * 0.1, 1.14, 1.0, 1.085, 0.06, 0.10, 0.02, 0.012, GUN, 2);
    s.bar([0.55, 4.6, -0.5], [2.0, 6.5, -0.9], 0.028, 0.014, CHR, 8); s.bar([-0.55, 4.6, -0.5], [-1.7, 6.6, -0.9], 0.028, 0.014, CHR, 8);
    s.slab(0, 4.74, -0.75, -0.25, 1.4, 0.14, 0.05, 0.03, PLA, 3);
    s.sweep(0, 0.52, 5.3, 0.86, 0.09, [[0.42, 1.20], [0.05, 1.20], [0.015, 1.185], [0, 1.15], [0, -1.3], [0.06, -1.36], [0.42, -1.36]], { c: [0.36, 0.33, 0.48], m: 0.8, r: 0.30, k: 1 }, 5);
    s.sweep(0, 0.235, 5.3, 0.03, 0.01, [[0.015, 1.212], [0.004, 1.212], [0, 1.19]], { c: [1, 0.06, 0.72], k: 11 }, 2);
    [[SLOT, 0.9], [LCD, 0.06]].forEach(function (h) {
      var r = h[0];
      s.sweep(r[0], r[1], r[2] + 0.08, r[3] + 0.08, 0.07, [[0.05, 1.12], [0.04, 1.215], [0.02, 1.225], [0.005, 1.22], [0, 1.19]], CHR, 4);
      s.sweep(r[0], r[1], r[2] + 0.02, r[3] + 0.02, 0.06, [[r[3] / 2, 1.2 - h[1], 0.3], [0, 1.2 - h[1], 0.3], [0, 1.2, 1]], DRK, 4);
    });
    for (i = -1; i < 2; i += 2) s.slab(i * 2.1, 0.06, -0.9, 0.9, 0.5, 0.12, 0.04, 0.03, DRK, 2);
    var mSet = s.mesh(gl, pLit);

    /* ---- the tape, modelled at 3 x 1.65 and shot at 0.72 ---- */
    var v = new K.Geo(), WL = [-1.02, 0.10, 0.31, 0.42], WR = [1.02, 0.10, 0.31, 0.42];
    v.slab(0, 0, -0.21, 0.21, 3.0, 1.65, 0.07, 0.03, SHL, 4);
    [WL, WR].forEach(function (w) { v.sweep(w[0], w[1], w[2] * 2 + 0.05, w[3] * 2 + 0.05, 0.08, [[0.03, 0.14], [0.03, 0.212], [0.012, 0.224], [0, 0.205]], { c: [0.4, 0.36, 0.55], m: 0.6, r: 0.2 }, 4); });
    for (i = 0; i < 9; i++) v.slab(-1.34 + i * 0.335, -0.755, 0.1, 0.222, 0.24, 0.045, 0.01, 0.008, { c: [0.03, 0.025, 0.05], m: 0, r: 0.3 }, 2);
    v.slab(0, 0.835, -0.15, 0.15, 2.4, 0.02, 0.004, 0.004, { c: [0.86, 0.82, 0.95], m: 0, r: 0.6 }, 1); /* spine label */
    var mTape = v.mesh(gl, pLit);
    function reel(r) {
      var h = new K.Geo(), wh = { c: [0.92, 0.90, 0.98], m: 0, r: 0.35 };
      h.disc(0, 0, r, [[r - 0.24, 0.10], [0.01, 0.10], [0, 0.08], [0, -0.1]], { c: [0.13, 0.05, 0.11], m: 0.4, r: 0.22, k: 4 }, 16);
      h.disc(0, 0, 0.25, [[0.10, 0.125], [0.02, 0.125], [0, 0.10]], wh, 8);
      for (var a = 0; a < 6; a++) h.bar([Math.cos(a * 1.0472) * 0.17, Math.sin(a * 1.0472) * 0.17, 0.11], [Math.cos(a * 1.0472) * 0.07, Math.sin(a * 1.0472) * 0.07, 0.11], 0.03, 0.022, wh, 5);
      return h.mesh(gl, pLit);
    }
    var mReel = [reel(0.46), reel(0.33)];
    var rnd = GL.mulberry(1986), d = new Float32Array(230 * 4);
    for (i = 0; i < d.length; i++) d[i] = rnd();
    var mDot = GL.mesh(gl, pDot, { s: { data: d, size: 4, div: 1 } });

    /* ---- print ---- */
    var tTape = K.tex(gl, K.paper(1200, 660, function (g, w, h) {
      /* centre label only; everything transparent stays shell */
      g.save(); g.beginPath(); if (g.roundRect) g.roundRect(330, 66, 540, 476, 12); else g.rect(330, 66, 540, 476); g.clip();
      g.fillStyle = '#f7f1ff'; g.fillRect(330, 66, 540, 476);
      var gr = g.createLinearGradient(330, 0, 870, 0); gr.addColorStop(0, '#ff00c8'); gr.addColorStop(0.5, '#a020ff'); gr.addColorStop(1, '#00c8f0');
      g.fillStyle = gr; g.fillRect(330, 66, 540, 96); g.fillRect(330, 470, 540, 26); g.fillRect(330, 505, 540, 12); g.fillRect(330, 526, 540, 5);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff'; g.font = '66px Audiowide'; g.fillText('ACI', 600, 118);
      g.fillStyle = '#25084a'; K.fit(g, 'Master Tape 001', 'Yellowtail', 92, 490); g.save(); g.translate(600, 240); g.rotate(-0.02); g.fillText('Master Tape 001', 0, 0); g.restore();
      g.strokeStyle = 'rgba(60,20,120,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(364, 296); g.lineTo(836, 296); g.stroke();
      g.strokeStyle = g.fillStyle = '#e00048'; g.lineWidth = 6; g.strokeRect(380, 326, 440, 92); g.font = '64px VT323'; g.fillText('DO NOT ERASE', 600, 375);
      g.restore();
      g.fillStyle = 'rgba(190,180,230,.75)'; g.font = '30px VT323'; g.textAlign = 'left'; g.fillText('VHS  T-120', 50, 590);
      g.textAlign = 'right'; g.fillText('SP  HI-FI', 1150, 590);
    }));
    /* three captions, one above the other: standby, waiting, swallowing */
    var tOsd = K.tex(gl, K.paper(1024, 2304, function (g) {
      function page(i, fn) { g.save(); g.translate(0, i * 768); fn(); g.restore(); }
      function corners() { g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.font = '84px VT323'; g.fillText('CH 01', 96, 150); g.textAlign = 'right'; g.font = '64px VT323'; g.fillText('ACI VIDEO', 928, 676); }
      g.fillStyle = '#fff';
      /* Standby has no play triangle of its own: the amber key under the
         set holds the only one on the curtain. The tube says what to do and
         a chevron points down at the key. The chevron is the foot of the
         page (everything below .41 of its height), which FS_TUBE lets sink
         and rise with the tube's slow breath (uQ.w). */
      page(0, function () {
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.font = '176px VT323'; g.fillText('PRESS PLAY', 512, 336);
        g.font = '68px VT323'; g.fillText('SOUND ON', 512, 432);
        g.strokeStyle = '#fff'; g.lineWidth = 18; g.lineJoin = 'miter'; g.lineCap = 'butt';
        g.beginPath(); g.moveTo(440, 486); g.lineTo(512, 544); g.lineTo(584, 486); g.stroke();
      });
      page(1, function () { corners(); g.textAlign = 'center'; g.font = '118px VT323'; g.fillText('INSERT TAPE', 512, 424); });
      page(2, function () { corners(); g.textAlign = 'center'; g.font = '118px VT323'; g.fillText('LOADING', 512, 424); });
    }));
    var tLcd = K.tex(gl, K.paper(512, 420, function (g) {
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '118px VT323';
      ['-- : --', 'LOAD', 'PLAY  \u25B6'].forEach(function (t, i) { g.fillText(t, 256, 70 + i * 140); });
    }));

    var hSet = new Float32Array([SLOT[0], SLOT[1], SLOT[2] / 2 + 0.01, SLOT[3] / 2 + 0.01, LCD[0], LCD[1], LCD[2] / 2 + 0.01, LCD[3] / 2 + 0.01]);
    var hTape = new Float32Array(WL.concat(WR));

    /* Where the tape is at t. It never stops for a corner: hover, one lazy
       turn into the light, square up and be read, tip, hang back for half a
       beat, and then it goes in. Each leg starts and ends at rest (io5), and
       the legs overlap a little so it never quite parks. */
    var MOUTH = 2.36, BITE = 0.93, HOME = 0.55;
    function pose(t, s, wide, half, yaw) {
      var hov = wide ? [Math.min(2.65, half - 1.35), 2.80, 4.0] : [0.15, 6.15, 3.2], hold = wide ? [0.45, 2.45, 6.9] : [0, 2.55, 11.2];
      var a = io5(seg(t, 0.42, 2.42)), b = io5(seg(t, 2.70, 3.60)), wait = io5(seg(t, 3.50, 3.72)), c = Math.pow(seg(t, 3.70, T.slam), 2.2), e = io(seg(t, T.pull, T.seat - 0.03));
      var live = 1 - b, p = mix3(hov, hold, a);
      /* it hangs on the camera's line, not the set's, or the slow orbit would
         carry it out of a narrow frame */
      p[0] += Math.sin(yaw) * (p[2] - 0.9);
      /* standby's drift is under everything until the tape has a job to do */
      p[0] += Math.sin(s * 0.47) * 0.09 * live; p[1] += (Math.sin(s * 0.93) * 0.10 * mix(1, 0.35, a) + Math.sin(a * Math.PI) * 0.35) * live;
      p[2] += io(seg(t, 2.2, 3.0)) * 0.22;
      p = mix3(p, [SLOT[0], SLOT[1], MOUTH], b); p[1] += Math.sin(b * Math.PI) * 0.42;
      p[2] += wait * 0.24;
      p[2] = mix(p[2], BITE, c); p[2] = mix(p[2], HOME, e); p[1] -= 0.035 * io(seg(t, T.seat - 0.03, T.seat + 0.03));
      /* knocked, not stopped: a small rattle in the slot after the hit */
      var k = t > T.slam ? Math.exp(-(t - T.slam) * 13) : 0; p[2] += Math.sin((t - T.slam) * 62) * 0.045 * k;
      var rx = (0.16 + Math.sin(s * 0.41) * 0.10) * (1 - a) + Math.sin(s * 0.8) * 0.02 * live - b * Math.PI / 2;
      var ry = mix(-0.38 + Math.sin(s * 0.52) * 0.72, -Math.PI * 2, a) + Math.sin(s * 0.7) * 0.05 * a * live, rz = -0.13 * (1 - a) + Math.sin((t - T.slam) * 47) * 0.02 * k;
      return M.chain(M.trans(p[0], p[1], p[2]), M.rotX(rx), M.rotY(ry), M.rotZ(rz), M.scale(0.72, 0.72, 0.72));
    }

    /* ---- the camera, as numbers, so its curves can be checked without it ---- */
    /* While the doors are on offer the Play key stands at the foot of the
       picture on the television's axis, and the set has to stand above it.
       `need` is how much of the frame's height the doors take, from the
       foot up (the show measures it, see lay()). The standby camera is
       framed so that the television's foot comes no lower than that: the
       key sits on the deck and clears the glass. With `deck` the deck
       stands clear as well (the key is lying beside the axis, not on it).
       First the camera aims under its MARK. If that would carry the
       television's head into the name (above HEAD of the frame's height),
       it also stands further back, so the set fits between the two. A
       frame with floor to spare is left alone. Both ease in as the camera
       backs out of the glass and are gone 1.4 s into the film, which is
       framed as it always was. */
    var F = 0.62, TN = Math.tan(F / 2), PUSH = 4.62, MARK = 2.42, TOP = TUBE[1] + 1.86, HEAD = 0.865;
    function shot(t, s, asp, need, deck) {
      var fit = Math.max(7.0, 6.1 / asp) / 2 / TN, wide = asp > 1;
      /* out of the glass at the top of standby */
      var back = io5(seg(s, 0.10, 2.3)), near = Math.min(TUBE[3], TUBE[2] / asp) * 0.80 / 2 / TN;
      /* V: the frame's height in the room, at the set, in standby */
      var V = Math.max(7.0, 6.1 / asp) * 1.04, foot = deck ? 0.09 : TOP - 3.72, at = foot - V * ((need = need || 0) - 0.5), room = 1, ease = back * (1 - io5(seg(t, 0, 1.4)));
      if (at >= MARK) at = MARK;
      else if (0.5 + (TOP - at) / V > HEAD) { room = (TOP - foot) / (HEAD - need) / V; at = foot - V * room * (need - 0.5); }
      var set = io5(seg(t, 0.2, PUSH)), far = fit * mix(1.04 + 0.012 * Math.sin(s * 0.31), 0.965, set) * (1 + (room - 1) * ease);
      /* and back in. The dolly works in log space, so what grows on screen is
         the exponent: from rest, gathering all the way through the glass. The
         stop happens a beat later, behind the page, where nobody can see it */
      var u = seg(t, PUSH, T.arr + 0.7), v = Math.pow(u, 2.5), k = Math.pow((T.arr - PUSH) / (T.arr + 0.7 - PUSH), 2.5);
      var dist = Math.exp(mix(Math.log(near), Math.log(far), back) + (Math.log(3.25) - Math.log(fit * 0.965)) * v / k);
      return { wide: wide, dist: dist, back: back, yaw: (0.17 + Math.sin(s * 0.29) * 0.10) * back * (1 - io5(seg(t, 0.1, PUSH + 0.7))), aim: Math.max(1 - back, io5(seg(t, T.slam + 0.2, PUSH + 1.0))), v: u * u, low: (MARK - at) * ease };
    }

    /* The page behind the glass is shrunk to the size of the glass and grows
       with it, so it reads as what is ON the television. It lets go of the
       tube as it nears full size and settles there: the soft landing. */
    var layer = null, stuck = false;
    function live(s, off) {
      if (!layer && !off) layer = root.classList.contains('gl-world') ? document.getElementById('wdCanvas') : scrollY < 40 ? document.getElementById('top') : null;
      if (!layer) return;
      if (off || s >= 0.9995) { if (stuck) { layer.style.transform = layer.style.transformOrigin = layer.style.willChange = ''; stuck = false; } return; }
      if (!stuck) { stuck = true; layer.style.willChange = 'transform'; layer.style.transformOrigin = '50% ' + innerHeight / 2 + 'px'; }
      layer.style.transform = 'scale(' + s.toFixed(4) + ')';
    }

    var film = { live: live, shot: shot, pose: pose };
    function fitD(asp) { return Math.max(7.0, 6.1 / asp) / 2 / TN; }
    film.draw = function (t, s, dt) {
      var W = innerWidth, H = innerHeight, k = Math.min(GL.coarse ? 1.25 : 1.5, devicePixelRatio || 1, Math.sqrt((GL.coarse ? 1.0e6 : 1.9e6) / (W * H)));
      var w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k)), asp = w / h, wide = asp > 1;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      /* ---- the timeline ---- */
      /* pressing Play is a power key too: the standby raster folds to a line,
         and the tube comes up properly on the first downbeat */
      var on = t > 0 ? 1 : 0, fold = io(seg(t, 0, 0.13)), open = io(seg(t, T.power, T.power + 0.34));
      var line = 1 - 0.55 * fold + 0.55 * out3(seg(t, 0.13, T.power)), rast = on ? Math.max(1 - fold, open) : 1;
      var gl_ = T.glow(t), breath = 0.5 + 0.5 * Math.sin(s * 1.9);
      var track = T.tear(t), pict = seg(t, T.play + 0.03, T.play + 0.72);
      var hit = t > T.slam ? Math.exp(-(t - T.slam) * 8) : 0, lamp = mix(0.84 + 0.05 * breath, 1, io(seg(t, T.power, 1.5)));
      var level = mix(mix(0.74, 0.84, breath), 1, seg(t, 0.12, T.power)), intro = 1 - io(seg(s, 0.2, 1.6));
      level = Math.max(level, intro);
      var crt = mix3([0.20 * level * rast, 0.10 * level * rast, 1.25 * level * rast], [1.05, 0.12, 0.62], pict).map(function (x) { return x * (0.92 + 0.22 * gl_) * (1 - 0.35 * track); });
      /* ---- camera ---- */
      var f = F, tn = TN, cam = shot(t, s, asp, film.need, film.deck), dist = cam.dist, yaw = cam.yaw, push = cam.v;
      var look = mix3([0, MARK, 0.9], [TUBE[0], TUBE[1], TUBE[4]], cam.aim);
      /* the hit is felt through the floor: down first, then a dying wobble */
      var sh = t > T.slam ? 0.085 * Math.exp(-(t - T.slam) * 7) : 0;
      var eye = [look[0] + Math.sin(yaw) * dist + Math.sin((t - T.slam) * 51) * sh * 0.5, look[1] + 0.55 * (1 - cam.aim) - Math.sin((t - T.slam) * 43) * sh, look[2] + Math.cos(yaw) * dist];
      look[1] -= cam.low; /* a tilt: the eye stays where it is */
      var VW = M.look(eye, look), VP = M.mul(M.persp(f, asp, 0.08, 60), VW);
      var uX = [VW[0], VW[4], VW[8]], uY = [VW[1], VW[5], VW[9]], uZ = [VW[2], VW[6], VW[10]];
      var beat = 0.9 + 0.2 * gl_ * on, rig = [0.14 + 0.72 * lamp, (0.10 + 1.15 * lamp) * beat, (0.10 + 1.1 * lamp) * beat, 0.7 * lamp];
      var Tm = pose(t, s, wide, (fitD(asp) - 3.1) * tn * asp, yaw), spin = s * 0.5 + 5 * io5(seg(t, 0.42, 2.6)) + 9 * Math.pow(seg(t, T.seat, T.play + 1), 2);
      var R = [M.mul(Tm, M.mul(M.trans(-1.02, 0.10, 0.02), M.rotZ(-spin))), M.mul(Tm, M.mul(M.trans(1.02, 0.10, 0.02), M.rotZ(-spin * 1.42)))];
      /* ---- the page behind the glass ---- */
      var ppu = H / (2 * tn * dist), cover = Math.max(TUBE[2] * ppu / W, TUBE[3] * ppu / H), pg = cover * mix(Math.pow(1 + Math.pow(cover, 8), -1 / 8), 1 / cover, io(seg(t, 6.75, T.arr - 0.1)));
      var iris = io(seg(t, 5.92, 6.92)), calm = io(seg(t, 5.6, 6.7));
      if (iris > 0) { if (!film.open) { film.open = true; ACI.claim('boot', false); } live(pg); }

      var sunk = io(seg(asp, 0.5, 1.5));
      post.begin(w, h);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      pTube.use().tex('uTex', 2, tOsd).set({ uVP: VP, uR: [TUBE[0], TUBE[1], TUBE[2], TUBE[3]], uZ: TUBE[4], uP: [line * 1.15, rast * 1.05, track, pict], uTime: s, uS: [t < T.power - 0.02 ? 0 : t < T.slam + 0.05 ? 1 : 2, 1 - intro, calm, level * (0.94 + 0.10 * gl_)], uF: [mix(0.283, 0.272, sunk), mix(0.414, 0.369, sunk), mix(0.133, 0.214, sunk), TUBE[3] * ppu / (H * pg)], uAsp: TUBE[2] / TUBE[3], uQ: [TUBE[2], TUBE[3], TUBE[5], t > 0 ? 0 : 0.02 * breath] });
      pLcd.use().tex('uTex', 3, tLcd).set({ uVP: VP, uR: LCD, uZ: 1.15, uRow: t > T.play ? 0 : t > T.slam + 0.04 ? 1 : 2, uOn: t > T.slam && t < T.play ? 0.55 + 0.45 * Math.cos((t - T.slam) * 10.68) : 1 });
      pRoom.use().set({ uEye: eye, uX: uX, uY: uY, uZ: uZ, uTan: [tn * asp, tn], uCrt: crt, uOn: lamp * beat, uTime: s });
      /* reflection first, wet floor glazed over it, then a clean depth buffer
         for the real set: the floor never has to know what is standing on it */
      for (var mir = 1; mir >= 0; mir--) {
        pTube.use().set({ uMir: mir }); gl.bindVertexArray(va); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        pLcd.use().set({ uMir: mir }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        pLit.use().tex('uTex', 0, tTape).set({ uVP: VP, uM: I4, uMir: mir, uTime: 0, uEye: mir ? [eye[0], -eye[1], eye[2]] : eye, uCrt: crt, uRig: rig, uHit: hit * 1.6, uGa: [1.6, 0.25 + lamp * (0.55 + 0.75 * gl_) + hit, 0, 0], uPan: [0, -50, 1, 1], uFz: 1.195 });
        gl.uniform4fv(pLit.u('uH[0]'), hSet); mSet.draw();
        if (t < T.seat + 0.4) {
          gl.uniform4fv(pLit.u('uH[0]'), hTape);
          pLit.set({ uM: Tm, uPan: [0, 0, 3.0, 1.65], uFz: 0.2 }); mTape.draw();
          for (i = 0; i < 2; i++) { pLit.set({ uM: R[i] }); mReel[i].draw(); }
        }
        if (mir) {
          pRoom.use().set({ uFloor: 1 });
          gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
          GL.quad(gl);
          gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
        }
      }
      gl.depthMask(false);
      pRoom.use().set({ uFloor: 0 }); gl.depthRange(1, 1); GL.quad(gl); gl.depthRange(0, 1);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      pDot.use().set({ uVP: VP, uX: uX, uY: uY, uTime: s, uAge: t - T.slam, uOn: lamp * (0.8 + 0.5 * gl_) }); mDot.draw(gl.TRIANGLE_STRIP, 230, 4);
      gl.disable(gl.BLEND); gl.depthMask(true);
      /* the fly-through leaves warp streaks at the rim and a hot tube edge */
      post.end({ bloom: 0.50 - 0.2 * calm, thresh: 0.82, aberr: 0.005 + hit * 0.016 + track * 0.006 + push * 0.018, vig: mix(0.75, 0.30, calm) * mix(1, 0.4, intro), grain: 0.035, t: s });

      /* ---- the glass opens ---- */
      if (iris > 0) {
        var slack = (1 - pg) * 0.62 + 0.0001;
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
        pIris.use().set({ uVP: VP, uR: [TUBE[0], TUBE[1], TUBE[2], TUBE[3]], uZ: TUBE[4], uMir: 0, uQ: [TUBE[2], TUBE[3], TUBE[5], 0], uL: [W * pg / 2 / ppu, H * pg / 2 / ppu, W * slack / ppu, H * slack / ppu], uK: iris });
        gl.bindVertexArray(va); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);
      }
    };
    return film;
  }
})();

/* ============================================================
   THE SHOW. Runs the curtain from first paint to the live page:

     warm   blue screen while the film is being developed (or refused)
     stand  standby: everything lit, two doors on offer
     roll   the film, on its clock, with or without its score
     done   curtain down

   Sound is a choice, and browsers will not make any before a real press, so
   the curtain offers two doors: Play with sound (the Play key, also any
   press on the picture, and Enter) and Play silent. Nobody has to choose:
   after WAIT seconds the film rolls silent, the last five of them counted
   down on the key, and the clock waits for anybody who is reaching for a
   door (the wait, below). The key stays for the whole silent film, small,
   as "Turn sound on": a press at any point brings the score in on the next
   beat. Skip and Escape leave at once from anywhere; so does a scroll, a
   swipe or a scroll key, because somebody reaching for the page should get
   the page. The house's own deadline (ACI.holdBoot) lifts the curtain even
   if everything in here dies.

   The Play key is the shared one (ACI.playKey, src/shared/playkey.js): it
   owns its look and its answer to a press. This file tells it what the
   score promises, turns its lamp, and passes it the press.

   The film gets the stage to itself: nothing else heavy on the page starts
   until it is standing and has been judged (ACI.stage), and its score goes
   into the bath as soon as its shaders are with the driver, not on a press.

   Two pictures share these controls: the 3D room below, and the plain blue
   screen for browsers without WebGL. Reduced motion gets a still card.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {}, boot = document.getElementById('boot'), root = document.documentElement;

  /* The way back in: once per session is right for a door, not for a film. */
  (function () {
    var by = document.getElementById('rewBtn');
    if (!by || !by.parentNode) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'rewind bt-again'; b.innerHTML = '<span aria-hidden="true">\u25B6&nbsp;</span>Replay Intro';
    b.addEventListener('click', function () {
      try { sessionStorage.removeItem('aci_boot'); } catch (e) {}
      try { localStorage.removeItem('aci_boot'); } catch (e) {} /* the week's memory of having seen it, too */
      /* top of the tape: no #channel left in the address, and no browser
         putting the old scroll position back (handed back to it on arrival) */
      try { history.replaceState(history.state, '', location.pathname + location.search); history.scrollRestoration = 'manual'; } catch (e) {}
      root.style.scrollBehavior = 'auto'; window.scrollTo(0, 0);
      location.reload();
    });
    by.parentNode.insertBefore(b, by.nextSibling);
    addEventListener('load', function () { setTimeout(function () { try { history.scrollRestoration = 'auto'; } catch (e) {} }, 400); });
  })();

  if (!boot || !boot.isConnected || boot.classList.contains('out') || !ACI.endBoot) return;
  ACI.bootShow = true;

  var GL = ACI.GL, S = ACI.score, RM = !!(ACI.rm && ACI.rm()), PK = ACI.playKey || null;
  var el = function (id) { return document.getElementById(id); };
  var stage = el('bootStage') || boot, play = el('bootPlay'), quiet = el('bootQuiet'), skip = el('bootSkip'), note = el('bootNote'), stat = el('bootStatus'), playText = el('bootPlayText'), countEl = el('bootCount');
  /* The capture rig (?gl=1) may hold one frame for minutes, so it switches the
     gates off. ?gl=1&gates=1 forces the context and keeps every gate real. */
  var RIG = !!(GL && GL.force) && !/[?&]gates=1/.test(location.search);
  /* WAIT      seconds of standby before the film rolls silent by itself:
               three of plain invitation, then COUNT counted down. With
               motion off there is no film to roll and nothing is counted:
               the card goes after 3.5 s, as it always has.
     COUNT     the last seconds of the wait, shown: a lamp walks once round
               the key's ring and the line under the doors counts them.
     CAP       a mouse left lying by the key can not keep the wait open past
               this many seconds of standby in all.
     AFTER     seconds the clock stays stopped once whatever held it lets go.
     SEEN      ms the pressed key stays on the curtain: down for a third of
               a second (playkey.js), then its fade.
     PATIENCE  how long the plain blue screen waits for the room before it
               offers its own doors; a phone links shaders slower than a desk.
               A room that turns up later is still swapped in (trial, below).
     HOLD      how long a press for sound will wait for the score's reel: a
               phone develops it slower, and a film somebody chose to hear
               is worth a longer standby than a silent one. */
  var TOUCH = !!(GL && GL.coarse), WAIT = RM ? 3.5 : 8, COUNT = 5, CAP = 20, AFTER = 1.5, SEEN = (PK ? PK.SEEN_MS : 340) + 460;
  var HOLD = TOUCH ? 3500 : 2500, PATIENCE = RIG ? 60000 : TOUCH ? 4000 : 2600;
  /* ?bt=2.1 holds the film on one second, ?bt=-3 holds standby (capture rig) */
  var fz = GL && GL.force && /[?&]bt=(-?[0-9.]+)/.exec(location.search); fz = fz ? parseFloat(fz[1]) : null;

  var T = S.FULL, state = 'warm', film = null, want = false, asked = false, wantT = 0, born = performance.now();
  var idle = 0, t = 0, last = 0;             /* seconds of standby, seconds of film */
  /* idle is the camera's clock and never jumps: a slow frame moves it a
     quarter second at most. stood is the visitor's clock, and it does not
     lie: every decision about how long they have waited is taken on it, or a
     machine at three frames a second would wait three times as long. */
  var stood = 0;
  /* left is what remains of WAIT, and it is stood with the seconds somebody
     was reaching for a door taken out (the wait, below) */
  var left = WAIT, since = 1e9, capped = false, finger = -1e9, shown = 0;
  var A = null, reel = {}, src = null, vol = null, zero = 0, loud = 0, dry = 0, handed = false, stalled = 0;

  function up() { return boot.isConnected && !boot.classList.contains('out'); }
  function hold(ms) { if (ACI.holdBoot) ACI.holdBoot(ms); }
  function say(text) { if (note) note.textContent = text; }
  /* asked only of somebody who pressed the sound door (want). Anything but
     a stored "off" counts: with storage disabled there is nothing to read
     back, and the press itself was the choice. */
  function radioWanted() { return ACI.store.get('aci_audio') !== '0'; }
  /* the cue the rest of the page is waiting for: the stage is free */
  var cued = false;
  function staged() { if (cued) return; cued = true; if (ACI.stage) ACI.stage(); }

  /* ---------------- sound ---------------- */
  /* Developed during standby, off the main thread; one take per cut. */
  function develop(sheet, key) {
    if (reel[key] !== undefined) return;
    reel[key] = null;
    S.render(sheet, function (b) { reel[key] = b || false; });
  }
  /* Only ever called from inside a press: this is what unlocks the audio. */
  function arm() {
    want = true;
    try { A = A || ACI.wake(); if (A) A.ctx.resume(); } catch (e) { A = null; if (GL) GL.oops('boot sound', e); }
  }
  function lag() { var c = A.ctx, l = c.outputLatency || c.baseLatency || 0; return l > 0 && l < 0.4 ? l : 0; }
  /* Put the needle down at the current second of the film. */
  function drop() {
    var c = A.ctx, buf = reel[T === S.FULL ? 'full' : 'blue'];
    if (!buf || c.state !== 'running' || src) return;
    var at = c.currentTime + 0.03, off = t + 0.03 + lag();
    if (off > T.arr - 0.2) return;
    vol = c.createGain(); vol.gain.setValueAtTime(0, at);
    vol.gain.linearRampToValueAtTime(LEVEL, at + (off < 0.25 ? 0.004 : 0.18)); /* mid-film it swells in rather than bursting in */
    src = c.createBufferSource(); src.buffer = buf; src.connect(vol); vol.connect(A.desk.tape); src.start(at, off);
    zero = at - off; loud = performance.now();
    src.onended = function () { try { vol.disconnect(); } catch (e) {} };
  }
  /* The reel was mastered on the station's desk when it was developed: it
     plays at unity on the desk's tape input, level with the record it leads into. */
  var LEVEL = 1;
  function hush() {
    if (handed) return;
    if (src) {
      var c = A.ctx, g = vol.gain, n = c.currentTime;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(n); else { g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); }
      g.setTargetAtTime(0, n, 0.055);
      try { src.stop(n + 0.4); } catch (e) {}
    }
    /* woken by a press, with or without a needle down: asleep again, unless the record is about to take over */
    if (A && !(want && radioWanted())) rest(700);
  }
  /* The curtain went before the film was over (Skip, Escape, a scroll, a
     second press, the house's own deadline). Somebody who asked for sound
     and then for the page gets both: the record starts from its top. */
  function early() {
    hush(); root.classList.add('bt-fast');
    if (handed) return;
    handed = true;
    if (want && A && radioWanted()) ACI.radio.set(true);
  }
  /* Radio off and nobody else playing: let the audio hardware sleep. */
  function rest(ms) {
    setTimeout(function () { if (A && !ACI.radio.on() && !ACI.claimed && !document.hidden) try { A.ctx.suspend(); ACI.desk.rest(); } catch (e) {} }, ms);
  }
  /* The record's first beat is booked on the audio clock while the film is
     still running, so no frame, however late, can move it. */
  function hand() {
    handed = true;
    if (!want || !A) return;
    if (!radioWanted()) { rest(5000); return; }
    if (src) ACI.radio.cue(zero + T.arr); else ACI.radio.set(true);
  }

  /* ---------------- clock ---------------- */
  /* With a score, the film IS the audio clock: a slow machine drops frames and
     never drifts. currentTime moves in steps on some phones, so it steers a
     smooth clock instead of being one. Without a score it is a stopwatch. */
  function tick(dt) {
    var nt = t + Math.min(dt, 0.5);
    if (src && !handed || src && t < T.arr + 1) {
      if (A.ctx.state === 'running') {
        var heard = A.ctx.currentTime - lag() - zero, e = heard - nt; stalled = 0;
        nt += Math.abs(e) > 0.04 || dt > 0.045 ? e : e * 0.2; /* nothing smooth to protect at a slow frame rate */
      } else if ((stalled += dt) < 0.6) nt = t; /* interrupted: wait for it, briefly */
    }
    t = Math.max(t, nt);
  }

  /* ---------------- the wait ---------------- */
  /* The clock that rolls the film silent waits for anybody who is plainly
     on their way to a door: a mouse within the Play key's reach, a finger
     or a mouse button that is down, the keyboard's focus on any of the
     three keys, a tab that is not showing. It runs again AFTER seconds
     after the last of them lets go. Focus may hold it for as long as it
     likes. A mouse may not: it stops counting once the seconds still on
     the clock are all that is left of CAP, so a pointer parked by the key
     has the film by CAP at the latest. A press counts for ten seconds, in
     case its release is never heard. With motion off nothing is counted
     and a mouse nearby holds nothing, but focus, a press and a hidden tab
     still do: three seconds is no time to reach a key by keyboard. */
  function reaching() {
    var a = document.activeElement;
    if (document.hidden || performance.now() - finger < 1e4 || (a && a !== boot && boot.contains(a))) return true;
    if (RM || capped || !PK || !(PK.near(play) > 0)) return false;
    if (stood + left < CAP) return true;
    capped = true; since = AFTER; /* out of time: what is left runs now, not a second and a half from now */
    return false;
  }
  function wait(dt) {
    if (reaching()) { since = 0; hold((left + 14) * 1000); } /* the house's deadline waits with it */
    else if ((since += dt) >= AFTER) left -= dt;
    tally();
  }
  /* The last COUNT seconds, on the key (its lamp) and in words. The words
     are for the eye only: read out, five numbers would be all anybody heard. */
  function tally() {
    var n = !RM && state === 'stand' && !asked && left <= COUNT ? Math.max(1, Math.ceil(left)) : 0;
    if (PK && play) { if (n) PK.count(play, Math.max(0, left), COUNT); else if (shown) PK.count(play, null); }
    if (n === shown) return;
    shown = n; if (countEl) countEl.textContent = n ? 'Starts silent in 0:0' + n : '';
  }
  /* What the key promises is read off the score that will play: the room's
     film, the blue screen's cut, or with motion off the one bar that goes
     under the still card. To the nearest second; the markup carries the
     room's figure for the moment before this runs. */
  function bill() {
    if (!play || asked) return;
    var n = Math.max(1, Math.round(T.arr - (RM ? T.at(4) : 0))), line = n + ' second intro \u00B7 radio stays on', l;
    if (PK) PK.text(play, null, line); else if ((l = play.querySelector('.pk-line'))) l.textContent = line;
    play.setAttribute('aria-label', 'Play with sound: a ' + n + ' second intro ' + (RM ? '' : 'film ') + 'with music, then the radio stays on');
  }
  /* How much of the picture the doors take: from its foot to the top of
     the key's disc and a little air, as a fraction of its height. The
     room's standby camera stands the set above that (shot(), in the
     picture); where the key lies beside the axis and not on it, the deck
     is to stand clear too. Measured once the doors are laid out and again
     whenever the window changes, while they are on offer. */
  var need = 0, deck = false, laid = false;
  function lay() {
    laid = true;
    var d = play && play.querySelector('.pk-disc'), r = d && d.getBoundingClientRect();
    if (!r || !r.height || !innerHeight) return;
    need = Math.min(0.6, Math.max(0, (innerHeight - r.top) / innerHeight + 0.014));
    deck = Math.abs(r.left + r.width / 2 - innerWidth / 2) > r.width / 2;
  }
  addEventListener('resize', function () { laid = false; });
  /* The curtain is going: the lamp goes out, and the key says it has
     nothing more to offer (playkey.js keeps html.pk-first by that). */
  function retire() { tally(); if (PK && play) PK.gone(play, true); }

  /* ---------------- states ---------------- */
  function standby() {
    if (state !== 'warm' || !up()) return;
    state = 'stand'; idle = stood = 0; last = 0; /* the wait starts now, not at the last frame before the room was built */
    left = WAIT; since = 1e9; capped = false;
    hold((WAIT + 14) * 1000);
    boot.classList.add('bt-stand');
    if (stat) stat.textContent = RM ? 'Ready' : 'Standby';
    if (asked) roll(); /* a door was chosen while the picture was still developing */
  }
  /* A door has been chosen: the offer comes down, and the wait gets a name. */
  function chosen() {
    asked = true; boot.classList.remove('bt-ask'); boot.classList.add('bt-cue');
    if (stat) stat.textContent = 'Loading';
    say('Cueing tape'); tally();
  }
  function roll() {
    if (state !== 'stand' || !up()) return;
    /* Sound was asked for and its reel is still in the bath: hold the first
       frame for it, briefly. Past that the film goes without, and the score
       joins it on a beat (due, in the loop). */
    if (want && reel[T === S.FULL ? 'full' : 'blue'] === null && performance.now() - wantT < HOLD) return;
    if (cand) { cand.strike(); cand = null; } /* a late room has missed its chance */
    boot.classList.remove('bt-stand', 'bt-ask', 'bt-cue');
    if (RM) { if (want) card(); else leave(false); return; }
    state = 'roll'; asked = true; t = 0; dry = 0; hold((T.arr + 5) * 1000);
    boot.classList.add('bt-roll');
    if (stat) stat.textContent = 'Loading';
    caption(); tally(); staged();
  }
  /* With sound, any press is a way out. Silent, the offer of sound stays up
     for as long as there is a film to put it to: the same key, small, bottom
     centre, under a new name. (A key that was pressed for sound is on its
     way out and keeps the name it was pressed under.) */
  function caption() {
    say(want ? (TOUCH ? 'Tap to skip' : 'Any key to skip') : '');
    if (!want && play) {
      if (playText) playText.textContent = 'Turn sound on';
      play.setAttribute('aria-label', 'Turn sound on');
      if (PK) PK.form(play, 'compact');
    }
    boot.classList.toggle('bt-mute', !want);
  }
  /* Reduced motion: no film to score, so just the last bar of it under a still
     card, and the record on its beat. */
  function card() {
    state = 'roll'; asked = true; t = T.at(4); hold(6000); boot.classList.add('bt-play');
    if (stat) stat.textContent = 'Play';
    say('');
  }
  function leave(skipped) {
    if (state === 'done') return;
    state = 'done'; retire();
    if (skipped) early();
    if (film && film.live) film.live(1, true);
    boot.classList.add(skipped ? 'bt-cut' : 'bt-end');
    staged();
    ACI.endBoot();
    land();
    setTimeout(strike, 700);
  }
  /* The hero takes its place: once, on the downbeat. After a skip it is
     simply there (bt-fast): they asked for the page, not for a reveal. */
  var landed = false;
  function land() {
    if (landed) return; landed = true;
    root.classList.remove('bt-on');
    free();
    if (RM) return;
    root.classList.add('bt-land');
    setTimeout(function () { root.classList.remove('bt-land', 'bt-fast'); }, root.classList.contains('bt-fast') ? 900 : 2200);
  }
  function strike() {
    if (cand) { cand.strike(); cand = null; }
    if (film) { var f = film; film = null; f.strike(); }
    root.classList.remove('gl-boot');
  }

  /* ---------------- the page behind ---------------- */
  /* Nothing behind the curtain can be seen, so nothing behind it may take
     focus or be read out. inert does both where the browser has it; where it
     does not, the Tab rule in the key handler still keeps focus up here. */
  var veiled = [];
  function veil() {
    [].forEach.call(document.body.children, function (n) {
      if (n === boot || n.inert || /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(n.tagName)) return;
      n.inert = true; veiled.push(n);
    });
  }
  function free() {
    if (!veiled) return;
    veiled.forEach(function (n) { n.inert = false; }); veiled = null;
    /* Focus goes back to the top of the document, not to where the curtain
       stood in it: the next Tab finds the skip link, as on any page. */
    var a = document.activeElement, b = document.body;
    if (a && a !== b && !boot.contains(a)) return;
    try {
      var had = b.hasAttribute('tabindex');
      if (!had) b.setAttribute('tabindex', '-1');
      b.focus({ preventScroll: true });
      if (!had) b.removeAttribute('tabindex');
    } catch (e) {}
  }

  /* ---------------- presses ---------------- */
  /* Which door a press is: the amber key, the picture itself and Enter are
     "with sound"; Play silent is its own key. The visitor's choice of sound
     is stored only here, by the door that says so. The silent door tells
     the house "off" (ACI.radio.set), so the radio stays off behind it
     whatever it was before, on this side of the tape and the other; Skip
     and the film rolling by itself store nothing. */
  function sound() {
    if (!want) wantT = performance.now();
    ACI.store.set('aci_audio', '1');
    arm();
    if (ACI.radio && ACI.radio.reel) ACI.radio.reel(); /* the recording has the length of the film to arrive */
    if (ACI.desk) ACI.desk.sound(true); /* said outright: where storage is blocked the desk has nothing else to go by */
    answer();
  }
  /* The sound door has been chosen, by the key itself, a press on the
     picture or Enter: the Play key answers for all of them. It goes down
     and latches, a ring leaves its tube, the phone buzzes and the deck
     clunks (ACI.playKey; the clunk is the desk's 'play', heard because
     arm() has just woken the desk inside this same press). The key gives
     that answer to a click, and the gate lets no click through to the
     page, so it is sent one of its own (relay; see the listeners below).
     Then it is kept on the curtain for SEEN ms (bt-seen), so the press is
     seen to land, while playkey.js fades it. */
  var relay = false, seenT = 0;
  function answer() {
    if (!PK || !play) return;
    boot.classList.add('bt-seen');
    relay = true; try { play.click(); } catch (e) {} relay = false;
    PK.gone(play, true);
    clearTimeout(seenT); seenT = setTimeout(function () { boot.classList.remove('bt-seen'); }, SEEN);
  }
  function press(silent) {
    var n = performance.now();
    if (state === 'warm' || state === 'stand') {
      if (!silent) { if (!want) sound(); }
      else if (asked) return;
      else { ACI.radio.set(false); quietT = n; }
      if (!asked) chosen();
      if (state === 'stand') roll();
      return;
    }
    if (state !== 'roll' || silent) return;
    if (!want) {
      if (n - quietT < 900) return; /* the second half of a double press on Or play silent: Turn sound on has just appeared under it */
      sound(); loud = n; caption(); if (handed) hand(); return; /* too late for the score is not too late for the record */
    }
    if (n - Math.max(loud, pressed) > 700) leave(true); /* a moment's grace, so a double click is not a skip */
  }
  var ours = false, keyT = -1e9, pressed = -1e9, quietT = -1e9;
  function which(n) { return n && n.closest ? (n.closest('#bootSkip') ? 'skip' : n.closest('#bootQuiet') ? 'quiet' : 'sound') : 'sound'; }
  function act(door) {
    if (door === 'skip') { leave(true); return; }
    var n = performance.now(); press(door === 'quiet');
    if (state !== 'done' && n - pressed > 700) pressed = n;
  }
  /* Pointers act on click, the one event every browser counts as a gesture.
     Capture on the window: nothing on the page behind may hear any of it.
     The one exception is the Play key, which hears a press that lands on
     it (it goes down on that frame, not on the click) and the click the
     gate sends it (answer, above). Both stop at the key. */
  addEventListener('pointerdown', function (e) {
    /* to the end of its fade: a press aimed at Skip as the film ends on its
       own must not land on the link that was behind the button */
    ours = boot.isConnected; if (!ours) return;
    finger = performance.now(); /* the clock waits while it is down (the wait) */
    if (!(play && play.contains(e.target))) e.stopPropagation();
    if (!boot.contains(e.target)) e.preventDefault();
  }, true);
  ['pointerup', 'pointercancel'].forEach(function (ev) { addEventListener(ev, function () { finger = -1e9; }, true); });
  if (play) ['pointerdown', 'click'].forEach(function (ev) { play.addEventListener(ev, function (e) { e.stopPropagation(); }); });
  addEventListener('click', function (e) {
    if (relay) return;
    var u = up(); if (!u && !(ours && e.detail)) return;
    ours = false; e.preventDefault(); e.stopPropagation();
    /* a key press on a focused button also arrives here as a click */
    if (u && !(e.detail === 0 && performance.now() - keyT < 1200)) act(which(e.target));
  }, true);
  addEventListener('keydown', function (e) {
    if (!up() || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key, go = k === 'Enter' || k === ' ' || k === 'Spacebar', scroll = /^(Page(Up|Down)|Home|End|Arrow(Up|Down))$/.test(k);
    if (go || scroll) e.preventDefault(); /* Space also pages the document */
    /* nothing behind the curtain can be seen, so nothing there takes focus:
       Tab walks the keys that are on offer, and only those */
    if (k === 'Tab') {
      e.preventDefault();
      var keys = [play, quiet, skip].filter(function (b) { return b && b.offsetParent && !b.classList.contains('pk-gone'); }), i = keys.indexOf(document.activeElement), n = keys.length;
      if (n) keys[(i < 0 ? (e.shiftKey ? n - 1 : 0) : i + (e.shiftKey ? n - 1 : 1)) % n].focus();
      return;
    }
    if (e.repeat || /^(Shift|CapsLock|F\d+)$/.test(k)) return;
    /* reaching for the page is asking for the page */
    if (k === 'Escape' || k === 'ArrowDown' || k === 'PageDown' || k === 'End') { leave(true); return; }
    if (go) { keyT = performance.now(); act(which(e.target)); return; }
    /* "any key" is only an offer while there is something to interrupt */
    if (state === 'roll' && want) act('sound');
  }, true);
  /* The page behind must still be at the top when we get there, so the
     curtain swallows the scroll itself. What it keeps is the intent: enough
     travel towards the page lifts the curtain. Counted in bursts, and not in
     the first half second, so the tail of a fling that started on the page
     before this one opens nothing; a film somebody chose takes a firmer pull. */
  var away = 0, awayT = 0, fingerY = null;
  function reach(px) {
    var n = performance.now();
    if (px <= 0 || n - born < 500 || state === 'done') return;
    if (n - awayT > 500) away = 0;
    awayT = n; away += px;
    if (away >= (state === 'roll' && want ? 260 : 90)) leave(true);
  }
  boot.addEventListener('wheel', function (e) {
    if (!up()) return;
    if (e.cancelable) e.preventDefault();
    reach(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1));
  }, { passive: false });
  boot.addEventListener('touchstart', function (e) { fingerY = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
  boot.addEventListener('touchmove', function (e) {
    if (!up()) return;
    if (e.cancelable) e.preventDefault();
    if (fingerY === null || e.touches.length !== 1) { fingerY = null; return; }
    var y = e.touches[0].clientY; reach(fingerY - y); fingerY = y; /* finger up the glass = page down */
  }, { passive: false });
  document.addEventListener('visibilitychange', function () {
    /* the house suspends the shared context with the tab, and only wakes it for the radio */
    if (!document.hidden) { last = 0; since = 0; if (src && state === 'roll') try { A.ctx.resume(); } catch (e) {} }
  });
  if (ACI.on) {
    ACI.on('fx', function () { if (state !== 'done' && ACI.rm() && !RM) leave(true); });
    ACI.on('boot', free); /* however the curtain went, the page is theirs again */
  }

  /* ---------------- the loop ---------------- */
  /* Is this machine fast enough for the room? Asked once, over the film's own
     first second, while it has the stage to itself: the rest of the page does
     not start until this verdict is in, so a slow frame here is the film's
     and not somebody else's start-up. The median frame, because one hitch is
     not a slideshow and a slideshow is not a cold open.
     The cue for the rest of the page goes out a little later still, when the
     camera has finished backing out of the glass: a dropped frame in a held
     shot is nothing, in the middle of the opening move it is everything. */
  var paces = [], judged = false;
  function slow(a) { a.sort(function (x, y) { return x - y; }); return a[a.length >> 1] > 0.11 && !RIG; }
  function judge(dt) {
    if (stood < 0.5 || asked) return; /* a door has been chosen: the film goes, and its start-up work is not the film's pace */
    if (!judged) {
      paces.push(dt);
      if (stood < 1.3) return;
      judged = true;
      if (slow(paces)) { flat(); return; }
    }
    if (stood > 2) staged();
  }
  /* The room that misses PATIENCE is not thrown away. Until somebody has
     chosen a door they are looking at a blue standby screen, and the film
     opens on that same blue glass, so it can still be swapped in under them.
     It runs unseen for a few frames first: a machine that was late because it
     is slow keeps the blue screen, and nobody sees the picture change twice. */
  var cand = null, tries = [];
  function trial(dt) {
    cand.draw(0, 0, dt); tries.push(dt);
    if (tries.length < 14) return;
    var f = cand; cand = null;
    if (slow(tries.slice(4))) { f.strike(); staged(); return; }
    film = f; T = S.FULL; idle = stood = 0; judged = true;
    left = WAIT; since = 1e9; capped = false; bill(); /* a new picture, a new wait, and the longer film on the key */
    root.classList.add('gl-boot'); boot.classList.remove('bt-blue'); hold((WAIT + 14) * 1000);
  }
  /* A score that turns up after the film has started comes in the way a band
     does, on the beat, not on whatever sample its render happened to finish. */
  var joinK = null;
  function due() {
    if (t < 0.25 || RM) return true;
    var k = Math.floor((t + 0.06 - T.m0) / T.beat);
    if (joinK === null) joinK = k;
    return k > joinK;
  }
  function frame(now) {
    if (state === 'done') return false;
    if (!up()) { state = 'done'; retire(); early(); staged(); land(); setTimeout(strike, 700); return false; } /* the house got there first: its deadline, or the operators' code */
    var dt = last ? (now - last) / 1000 : 0; last = now;
    if (state === 'stand') {
      var step = Math.min(dt, 1);
      idle += Math.min(dt, 0.25); stood += step;
      if (!laid && !asked) lay();
      if (film) { film.need = need; film.deck = deck; film.draw(0, idle, dt); judge(dt); }
      else if (cand) trial(dt);
      if (!asked) wait(step);
      if (asked || left <= 0) roll();
    } else if (state === 'roll') {
      if (want && A && !src && reel[T === S.FULL ? 'full' : 'blue'] && A.ctx.state === 'running' && due()) drop();
      /* the opening key click is worth holding the first frame for, not long */
      if (t === 0 && want && A && !src && dry < 0.3) { dry += dt; dt = 0; }
      idle += Math.min(dt, 0.25);
      tick(dt);
      if (!handed && t > T.arr - 0.6) hand();
      if (film) film.draw(t, idle, dt); else blue(t);
      if (t > T.play) boot.classList.add('bt-play');
      if (t > T.arr - 1.1) boot.classList.add('bt-hush');
      if (film && t > T.arr - 0.14) land();
      if (t >= T.arr + (film ? 0.08 : 0)) { leave(false); return false; }
    }
  }
  /* The blue screen's film: the tape goes in, the picture tears, it plays. */
  function blue(t) {
    var hit = t > T.slam ? Math.exp(-(t - T.slam) * 8) : 0;
    stage.style.setProperty('--tear', T.tear(t).toFixed(3));
    stage.style.setProperty('--glow', T.glow(t).toFixed(3));
    stage.style.setProperty('--kick', (hit * Math.cos((t - T.slam) * 60)).toFixed(3));
    if (stat && t > T.slam) stat.textContent = t > T.play ? 'Play' : t > T.seat ? 'Tracking...' : 'Loading';
  }
  function flat() { /* back to the blue screen, mid-standby, without a cut in what is on offer */
    strike(); T = S.BLUE; develop(S.BLUE, 'blue'); boot.classList.add('bt-blue'); bill(); staged();
  }

  /* ---------------- opening the doors ---------------- */
  if (fz !== null) hold(1e9); else hold(PATIENCE + 12000);
  if (!RM) root.classList.add('bt-on');
  veil(); boot.classList.add('bt-ask');
  var can = !RM && ACI.reelOne && GL && GL.supported();
  if (!can) { T = S.BLUE; develop(S.BLUE, 'blue'); if (!RM) boot.classList.add('bt-blue'); bill(); standby(); staged(); }
  else {
    bill();
    var settled = false, plain = function () { /* no picture in time: the blue screen was always a show of its own */
      if (settled) return; settled = true;
      /* no cue for the rest of the page yet: the room may still be on its
         way, and it is late because this machine has enough to do */
      T = S.BLUE; develop(S.BLUE, 'blue'); boot.classList.add('bt-blue'); bill(); standby();
    };
    setTimeout(plain, PATIENCE);
    ACI.reelOne(boot, function (f) {
      if (!up()) { f.strike(); return; }
      if (settled) { /* late: worth a trial only while the blue standby is still all they have */
        if (state === 'stand' && !asked && !film && !cand) { cand = f; tries = []; } else f.strike();
        return;
      }
      settled = true; film = f; root.classList.add('gl-boot'); develop(S.FULL, 'full');
      if (fz !== null) {
        staged(); /* the rig wants the page behind the glass, and has all day */
        ACI.addTask(function () {
          if (!film) return false;
          var v = window.__bt === undefined ? fz : window.__bt, tt = Math.max(0, v);
          if (!laid && v < 0 && boot.classList.contains('bt-ask')) lay();
          film.need = need; film.deck = deck;
          film.draw(tt, v < 0 ? -v : 8 + v, 0.016);
          boot.classList.toggle('bt-stand', v < 0); boot.classList.toggle('bt-ask', v < 0); boot.classList.toggle('bt-play', v > T.play); boot.classList.toggle('bt-hush', v > T.arr - 1.1);
          root.classList.toggle('bt-on', v < T.arr - 0.14); boot.style.opacity = v > T.arr + 0.08 ? 0 : '';
        });
        return;
      }
      standby();
    }, function () { /* never developed, or the context was lost */
      cand = null;
      if (!settled) plain();
      else if (film && state === 'stand') flat();
      else if (film && state === 'roll') { film = null; root.classList.remove('gl-boot'); leave(true); }
      if (!film) staged();
    }, function () {
      /* The score goes into the bath now, behind the shaders, not when the
         picture is ready: both develop off the main thread, and somebody who
         presses Play the moment they can should hear the film they chose. */
      develop(S.FULL, 'full');
    });
  }
  if (fz === null) ACI.addTask(frame);
  if (GL && GL.force) ACI.cold = { get t() { return t; }, get state() { return state; }, get reel() { return reel; }, get idle() { return idle; }, get src() { return src; }, get zero() { return zero; }, get want() { return want; }, get film() { return film; }, get A() { return A; }, get left() { return left; }, lag: function () { return lag(); } };
})();
