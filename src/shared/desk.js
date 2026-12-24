/* ============================================================
   THE DESK (ACI.desk). One mixing desk for both sides of the tape: the
   radio, the cold open's score and Side B's record all leave through this
   chain, so they come out at one loudness and with one sound. Contract and
   measurements: docs/sound.md.

     strips -> music -> room -> tape wow --+
                              sfx ---------+-> sum -> 30 Hz -> tape saturation
                                               -> glue -> limiter -> trim --+
                         tape (already mastered) ---------------------------+
                         ui kit ------------------------------------------- +
                               -> bass / treble -> volume -> ceiling -> out

   Sound is opt-in. Nothing here makes a context, and nothing plays, until
   a page calls open() / wake() from inside a real press.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {};

  /* What the listener set on the box. localStorage, so both sides and the
     next visit find the knobs where they were left. */
  var mem = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
  };
  function knob(k, d, lo, hi) { var v = parseFloat(mem.get(k)); return v >= lo && v <= hi ? v : d; }
  var user = { vol: knob('aci_vol', 0.8, 0, 1), bass: knob('aci_bass', 0, -1, 1), treble: knob('aci_treble', 0, -1, 1) };
  var UNITY = 0.8, SHELF = 8; /* the volume knob sits at 8 for 0 dB and has a little left; tone is +/- 8 dB */

  /* Same noise, same reverb tails, every visit: a record is data, not luck. */
  function rng(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function freq(n) {
    var m = /^([A-G]#?)(\d)$/.exec(n);
    return 440 * Math.pow(2, ((NOTE[m[1]] + (parseInt(m[2], 10) + 1) * 12) - 69) / 12);
  }

  /* ------------------------------------------------------------
     make(ctx, opts): build the whole desk into any BaseAudioContext.
     Live or offline, it is the same graph, which is what lets a record
     be rendered and measured exactly as it will be heard.
     ------------------------------------------------------------ */
  function make(c, o) {
    o = o || {};
    var sr = c.sampleRate, rnd = rng(o.seed || 1986), live = typeof c.startRendering !== 'function', D = { ctx: c, live: live, freq: freq }, i;
    function G(v) { var g = c.createGain(); g.gain.value = v; return g; }
    /* Filter sweeps are worked out once a block (2.7 ms), not once a sample:
       inaudible on these envelopes and less than half the processor. */
    function F(type, f, q) {
      var b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q === undefined ? 0.7 : q;
      try { b.frequency.automationRate = 'k-rate'; } catch (e) {}
      return b;
    }
    /* Safari before 14.1 has no StereoPanner: the mix folds to the middle and still plays */
    function P(p) { if (!c.createStereoPanner) return G(1); var s = c.createStereoPanner(); s.pan.value = p; return s; }
    function wire() { for (var k = 0; k < arguments.length - 1; k++) arguments[k].connect(arguments[k + 1]); return arguments[arguments.length - 1]; }
    /* a -> b, and hand back a: for patching a source into something on the way to somewhere */
    function into(a, b) { a.connect(b); return a; }
    function curve(n, fn) { var a = new Float32Array(n); for (var k = 0; k < n; k++) a[k] = fn(k / (n - 1) * 2 - 1); return a; }
    function squeeze(th, knee, ratio, att, rel) {
      var d = c.createDynamicsCompressor();
      d.threshold.value = th; d.knee.value = knee; d.ratio.value = ratio; d.attack.value = att; d.release.value = rel;
      return d;
    }
    /* envelope: [[time, level, exponential?], ...] */
    function env(p, pts) {
      for (var j = 0; j < pts.length; j++) {
        var q = pts[j];
        if (!j) p.setValueAtTime(q[1], q[0]);
        else if (q[2]) p.exponentialRampToValueAtTime(Math.max(1e-4, q[1]), q[0]);
        else p.linearRampToValueAtTime(q[1], q[0]);
      }
    }
    function EG(pts) { var g = G(0); env(g.gain, pts); return g; }
    function osc(type, f, a, b, dest, cents) {
      var s = c.createOscillator(); s.type = type; s.frequency.value = f; if (cents) s.detune.value = cents;
      s.connect(dest); s.start(a); s.stop(b); return s;
    }
    /* unplug a one-shot when its source stops (see "plug", in the strip, for why) */
    function fin(src, node) { src.onended = function () { try { node.disconnect(); } catch (e) {} }; return src; }

    /* one reel of noise for every drum, breath and hiss */
    D.noise = c.createBuffer(1, sr * 2, sr);
    var nd = D.noise.getChannelData(0);
    for (i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;
    function hiss(t, dur, dest) { var s = c.createBufferSource(); s.buffer = D.noise; s.loop = true; s.connect(dest); s.start(t, rnd() * 1.6); s.stop(t + dur); return s; }

    /* ---------------- THE MASTER ---------------- */
    /* Tape saturation rounds the peaks off before the compressors see them;
       the glue (2.5:1, slow) makes one record out of the parts; the limiter
       (20:1, 2 ms) catches what is left; the ceiling is a wire up to -3 dBFS
       and a shoulder that can not pass -1.5, so no sum of record, score and
       key click can clip the converter. Tone and volume sit after the
       dynamics and before the ceiling: the knobs reach everything, and a
       box turned all the way up leans into its shoulder like a real one.
       The bus is fed quietly on purpose (sum) and made up after (trim): a
       chorus rides the glue by a few decibels, so a drum hit stands over the
       bed instead of pulling the whole mix down with it. Feed it hotter and
       the two compressors flatten every bar to one level. */
    var sum = G(o.sum === undefined ? 0.15 : o.sum), hp = F('highpass', 30, 0.5), sat = c.createWaveShaper();
    var glue = squeeze(-16, 10, 2.5, 0.03, 0.2), lim = squeeze(-8, 4, 20, 0.002, 0.12), trim = G(o.trim === undefined ? 0.98 : o.trim);
    var post = G(1), lo = F('lowshelf', 110), hi = F('highshelf', 6000), vol = G(1), pre = G(0.5), top = c.createWaveShaper();
    sat.curve = curve(1025, function (x) { return Math.tanh(x * 1.4) / Math.tanh(1.4); }); sat.oversample = '2x';
    top.curve = curve(4097, function (x) { var a = Math.abs(x * 2); return (x < 0 ? -1 : 1) * (a < 0.7 ? a : 0.7 + 0.14 * Math.tanh((a - 0.7) / 0.14)); });
    wire(sum, hp, sat, glue, lim, trim, post, lo, hi, vol, pre, top, o.out || c.destination);
    D.bus = sum;
    /* the room listens here: after the limiter, before any knob, so the
       picture reacts to the record and not to how loud the visitor has it */
    if (live) { D.tap = c.createAnalyser(); D.tap.fftSize = 1024; D.tap.smoothingTimeConstant = 0.78; lim.connect(D.tap); }

    /* ---------------- INPUTS ---------------- */
    D.sfx = G(1); D.sfx.connect(sum);        /* foley and effects: through the dynamics, not through the tape */
    D.tape = G(1); D.tape.connect(post);     /* a tape that was mastered on this desk already (the cold open) */
    D.uiIn = G(1.1); D.uiIn.connect(post);   /* the key clicks: after the dynamics, so a press never ducks the record */
    /* Records: one gain to fade or duck them, the room filter (wide open
       except in a tunnel), then the transport. A cassette never runs at
       exactly one speed: 0.6 Hz of wow, 6.3 Hz of flutter, a few cents. */
    D.music = G(live ? 0.0001 : 1); D.room = F('lowpass', 20000, 0.4);
    /* synths made of filtered saws have little above 6 kHz: a shelf gives the records back the air a tape machine's head bump took away */
    var air = F('highshelf', 7000); air.gain.value = 3.5;
    /* and the band between the filters' corners and the hats, 2 to 5 kHz, is where a lead is near or far and where a small speaker is loudest */
    var pres = F('peaking', 3200, 0.8); pres.gain.value = 3;
    var wow = c.createDelay(0.1), stopAt = G(1);
    wow.delayTime.value = 0.012;
    [[0.6, 0.00032], [6.3, 0.00003]].forEach(function (w) { var l = c.createOscillator(), g = G(w[1]); l.frequency.value = w[0]; l.connect(g); g.connect(wow.delayTime); l.start(0); });
    wire(D.music, D.room, air, pres, wow, stopAt, sum);
    /* the hiss floor every tape has, under everything */
    var hs = c.createBufferSource(), hg = G(0); hs.buffer = D.noise; hs.loop = true; wire(hs, F('lowpass', 6000), hg, sum); hs.start(0);
    D.hiss = function (on, t) { hg.gain.setTargetAtTime(on ? 0.004 : 0, t === undefined ? c.currentTime : t, 0.1); };

    /* ---------------- SENDS ---------------- */
    function ir(len, k, e) {
      var n = Math.floor(sr * len), b = c.createBuffer(2, n, sr);
      for (var ch = 0; ch < 2; ch++) {
        var d = b.getChannelData(ch), lp = 0;
        for (var j = 0; j < n; j++) { var q = j / n; lp += ((rnd() * 2 - 1) - lp) * k(q); d[j] = lp * e(q, j / sr); }
      }
      return b;
    }
    /* The plate: two decorrelated sides, darker as it dies. There are two
       of them and records take turns, because a reverb can not be told to
       forget: the only way to cut a record dead without its key ringing on
       under the next one is to turn down the room it was playing in. A
       plate nobody is playing into costs nothing. */
    var plateIR = ir(1.8, function (q) { return 0.5 * Math.pow(1 - q, 1.5) + 0.06; }, function (q, s) { return Math.pow(1 - q, 2.6) * Math.min(1, s / 0.012); });
    var turn = 0, plates = [0, 1].map(function () {
      var cv = c.createConvolver(), P2 = { inp: G(1), ret: G(0.9), send: G(live ? 0.0001 : 1) };
      cv.buffer = plateIR; wire(P2.send, P2.inp, F('highpass', 250), cv, P2.ret, sum);
      return P2;
    }), plateIn = plates[0].inp;
    /* the gated room, because it is 1986. The impulse IS the gate: 0.3 s of
       dense room that barely decays, then shut in 25 ms. Nothing to schedule
       per hit, and it can not open late. */
    var gate = c.createConvolver(), gateIn = G(1), mGate = G(live ? 0.0001 : 1);
    gate.buffer = ir(0.33, function () { return 0.45; }, function (q, s) { return s < 0.30 ? 1 - 0.45 * s / 0.30 : Math.max(0, 0.55 * (1 - (s - 0.30) / 0.025)); });
    wire(gateIn, gate, F('highpass', 280), G(2.1), sum); mGate.connect(gateIn);
    D.plate = plateIn; D.gate = gateIn; /* for whoever is not a record: the score's sends */
    /* Fade or duck the records, reverb sends included (the numbers station
       talks over the record this way). */
    D.fade = function (v, t, tau) {
      t = t === undefined ? c.currentTime : t;
      [D.music, plates[0].send, plates[1].send, mGate].forEach(function (g) { g.gain.setTargetAtTime(Math.max(0.0001, v), t, tau || 0.12); });
    };

    /* ---------------- THE KNOBS ---------------- */
    /* Boosting a shelf takes a little off the top, or bass at +8 would be
       eight more decibels into the ceiling instead of more bass. */
    function level(u) { return Math.pow(u.vol / UNITY, 2) * Math.pow(10, -(Math.max(0, u.bass) + Math.max(0, u.treble)) * SHELF * 0.45 / 20); }
    D.set = function (u) {
      var t = c.currentTime;
      lo.gain.setTargetAtTime(u.bass * SHELF, t, 0.03); hi.gain.setTargetAtTime(u.treble * SHELF, t, 0.03); vol.gain.setTargetAtTime(level(u), t, 0.03);
    };
    /* a measuring desk, or one developing a tape, is flat: the knobs are applied once, on playback */
    if (!o.flat) { lo.gain.value = user.bass * SHELF; hi.gain.value = user.treble * SHELF; vol.gain.value = level(user); }

    /* ---------------- TAPE STOP ---------------- */
    /* A delay that lengthens faster and faster plays the record slower and
       slower, so what winds down is the song itself. */
    var reel = null;
    D.tapeStop = function (dur) {
      if (reel) return false;
      var t = c.currentTime + 0.005, cu = new Float32Array(33), g = G(1);
      for (var k = 0; k < 33; k++) cu[k] = dur / 2 * (k / 32) * (k / 32);
      reel = c.createDelay(1); reel.delayTime.setValueCurveAtTime(cu, t, dur);
      g.gain.setValueAtTime(1, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur);
      stopAt.disconnect(); wire(stopAt, reel, g, sum); D.hiss(false, t);
      return true;
    };
    D.tapeBack = function () { if (!reel) return false; stopAt.disconnect(); stopAt.connect(sum); reel = null; return true; };

    /* ============================================================
       A STRIP: one record's channel. Its own pump bus, chorus and echo, so
       when the station changes records the old one can be cut in 30 ms
       (kill) or left to ring out (end) without the two keys smearing.
       Every instrument below plays into a strip.
       ============================================================ */
    var kcv = curve(513, function (x) { return Math.tanh(x * 2.2); });
    /* the bass valve bends one way more than the other: even harmonics as well as odd, the octave above every note */
    var bcv = curve(1025, function (x) { return (Math.tanh(x * 1.6 + 0.25) - Math.tanh(0.25)) / 0.86; });
    D.strip = function (spb, lv) {
      lv = lv || 1; /* the record's own fader: dry and both reverb sends together */
      var S = { spb: spb }, out = G(lv), toPlate = G(lv), toGate = G(lv), nodes = [out, toPlate, toGate], room = plates[turn++ & 1];
      out.connect(D.music); toPlate.connect(room.send); toGate.connect(mGate);
      S.drums = G(1); S.drums.connect(out);
      S.pump = G(1); S.pump.connect(out); /* everything tonal: the kick ducks it (the sidechain, scheduled) */
      var duck = null; /* the last kick's duck: when, how deep, how long */
      /* A note that has finished is still wired to the mix, and a browser
         walks every wire on every block until its garbage collector gets
         round to it: a chorus's worth of dead notes costs more than the live
         ones (docs/sound.md, "What it costs"). So every voice remembers what
         it plugged into the strip, and pulls those plugs when its last
         source stops. */
      var mine = [];
      function plug(node, dest) { node.connect(dest); mine.push(node); return node; }
      function over(src) {
        var m = mine; mine = [];
        src.onended = function () { for (var k = 0; k < m.length; k++) { try { m[k].disconnect(); } catch (e) {} } };
      }
      function plateSend(node, amt) { var g = G(amt); node.connect(g); plug(g, toPlate); }
      function gateSend(node, amt) { var g = G(amt); node.connect(g); plug(g, toGate); }
      /* Juno chorus on the pads: two short delays swept in opposite phase, hard left and right */
      var padBus = G(1), cl = c.createDelay(0.05), cr = c.createDelay(0.05), lfo = c.createOscillator(), la = G(0.0035), lb = G(-0.0035);
      cl.delayTime.value = 0.011; cr.delayTime.value = 0.014; lfo.frequency.value = 0.55;
      lfo.connect(la); lfo.connect(lb); la.connect(cl.delayTime); lb.connect(cr.delayTime); lfo.start(0);
      wire(padBus, G(0.75), S.pump); wire(padBus, cl, P(-0.9), G(0.6), S.pump); wire(padBus, cr, P(0.9), G(0.6), S.pump);
      wire(padBus, G(0.3), toPlate);
      /* ping-pong echo on the dotted eighth of this record's own tempo */
      var dIn = G(1), dL = c.createDelay(1.5), dR = c.createDelay(1.5), fbL = G(0.42), fbR = G(0.42), dWet = G(0.38);
      dL.delayTime.value = dR.delayTime.value = Math.min(1.4, spb * 3);
      wire(dIn, F('highpass', 450), F('lowpass', 4200), dL); wire(dL, fbL, dR); wire(dR, fbR, dL);
      wire(dL, P(-0.75), dWet); wire(dR, P(0.75), dWet); dWet.connect(S.pump); wire(dWet, G(0.25), toPlate);
      function echo(node, amt) { var g = G(amt); node.connect(g); plug(g, dIn); }

      function gone() { try { lfo.stop(); } catch (e) {} nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} }); }
      /* skipped: out in 30 ms, before the next record's first beat */
      S.kill = function (t) {
        nodes.forEach(function (n) { n.gain.setTargetAtTime(0, t, 0.03); });
        /* and its plate with it, handed back once the tail inside has died */
        room.ret.gain.cancelScheduledValues(t); /* a skip on top of a skip: the earlier hand-back must not open it early */
        room.ret.gain.setTargetAtTime(0, t, 0.03); room.ret.gain.setValueAtTime(0.9, t + 1.9);
        if (live) setTimeout(gone, Math.max(600, (t - c.currentTime) * 1000 + 600));
      };
      /* played out: stop feeding it and let the tails finish under the ident */
      S.end = function () { if (live) setTimeout(gone, 9000); };

      /* ---------------- DRUMS ---------------- */
      /* Kick: body, a knock at 420 -> 130 Hz that a phone speaker can
         actually move, and the beater. Body and knock share a saturator. */
      S.kick = function (t, v) {
        var sh = c.createWaveShaper(), og = G(0.62 * v); sh.curve = kcv; sh.connect(og); plug(og, S.drums);
        var b = EG([[t, 0], [t + 0.0015, 0.7], [t + 0.08, 0.32, 1], [t + 0.24, 0.001, 1]]), o1 = osc('sine', 165, t, t + 0.3, b);
        o1.frequency.setValueAtTime(165, t); o1.frequency.exponentialRampToValueAtTime(56, t + 0.06); o1.frequency.exponentialRampToValueAtTime(46, t + 0.24); b.connect(sh);
        var k = EG([[t, 1], [t + 0.03, 0.5, 1], [t + 0.09, 0.001, 1]]), o2 = osc('triangle', 760, t, t + 0.1, k);
        o2.frequency.setValueAtTime(760, t); o2.frequency.exponentialRampToValueAtTime(190, t + 0.045); k.connect(sh);
        var cf = F('bandpass', 2600, 0.8), cg = EG([[t, 0.9], [t + 0.016, 0.001, 1]]); wire(cf, cg, og); hiss(t, 0.03, cf);
        /* The duck: down in 12 ms, back over a quarter second. A kick that
           lands while the last one is still letting go picks the fader up
           where it has got to. Worked out here rather than asked of the
           browser (cancelAndHoldAtTime), which Firefox does not have. */
        var p = S.pump.gain, rel = Math.min(0.26, spb * 1.9), to = 1 - 0.45 * v, d = duck;
        p.cancelScheduledValues(t);
        if (d && t < d.t + d.rel + 0.001) p.linearRampToValueAtTime(Math.max(d.to, Math.min(1, d.to + (1 - d.to) * (t - d.t - 0.012) / (d.rel - 0.012))), t);
        else p.setValueAtTime(1, t);
        p.linearRampToValueAtTime(to, t + 0.012); p.linearRampToValueAtTime(1, t + rel);
        duck = { t: t, to: to, rel: rel };
        over(o1);
      };
      /* Snare: a tuned shell, a band of wires, and the gated room behind it */
      S.snare = function (t, v) {
        var bus = G(1.5 * v); plug(bus, S.drums); gateSend(bus, 0.8);
        var g = EG([[t, 0.6], [t + 0.15, 0.001, 1]]), s = osc('triangle', 250, t, t + 0.17, g);
        s.frequency.setValueAtTime(250, t); s.frequency.exponentialRampToValueAtTime(175, t + 0.06); g.connect(bus);
        var bp = F('bandpass', 2700, 0.5), ng = EG([[t, 0.8], [t + 0.05, 0.24, 1], [t + 0.24, 0.001, 1]]);
        wire(bp, F('highpass', 650), ng, bus); over(hiss(t, 0.26, bp));
      };
      /* a stick across the rim, for the record that keeps its voice down */
      S.rim = function (t, v) {
        var bus = G(0.5 * v); plug(bus, S.drums); plateSend(bus, 0.35);
        var g = EG([[t, 0.9], [t + 0.035, 0.001, 1]]); osc('triangle', 1720, t, t + 0.05, g); over(osc('sine', 430, t, t + 0.06, g)); g.connect(bus);
        var bp = F('bandpass', 3400, 2), ng = EG([[t, 0.5], [t + 0.02, 0.001, 1]]); wire(bp, ng, bus); hiss(t, 0.03, bp);
      };
      S.clap = function (t, v) {
        var bus = G(2 * v), pp = P(0.15), last; bus.connect(pp); plug(pp, S.drums); gateSend(bus, 0.5);
        [0, 0.011, 0.024].forEach(function (d, j) {
          var b2 = F('bandpass', 1250, 1.2), g2 = EG([[t + d, 0.5], [t + d + (j === 2 ? 0.16 : 0.012), 0.001, 1]]);
          wire(b2, g2, bus); last = hiss(t + d, 0.18, b2);
        });
        over(last);
      };
      S.hat = function (t, open, v, pan) {
        var f = F('highpass', 5600), b = F('peaking', 9500, 1.2), g = EG([[t, 0.44 * v], [t + (open ? 0.24 : 0.045), 0.001, 1]]);
        b.gain.value = 6; plug(wire(f, b, g, P(pan)), S.drums); over(hiss(t, open ? 0.26 : 0.06, f));
      };
      S.tom = function (t, f0, v, pan) {
        var g = EG([[t, 0], [t + 0.002, 0.7 * v], [t + 0.22, 0.001, 1]]), pp = P(pan), s = osc('sine', f0, t, t + 0.25, g);
        s.frequency.setValueAtTime(f0 * 1.6, t); s.frequency.exponentialRampToValueAtTime(f0, t + 0.05);
        g.connect(pp); plug(pp, S.drums); gateSend(pp, 0.9);
        var bp = F('bandpass', f0 * 6, 0.7), ng = EG([[t, 0.25 * v], [t + 0.08, 0.001, 1]]); wire(bp, ng, pp); hiss(t, 0.1, bp);
        over(s);
      };
      S.crash = function (t, v) {
        var f = F('highpass', 4200), g = EG([[t, 0.3 * v], [t + 0.25, 0.12 * v, 1], [t + 1.6, 0.001, 1]]);
        wire(f, g); plateSend(g, 0.6); [-0.5, 0.5].forEach(function (p) { plug(wire(g, P(p)), S.drums); }); over(hiss(t, 1.7, f));
      };
      /* the lift into a section: a band of noise climbing, and a cymbal played backwards under it */
      S.rise = function (t, dur, v) {
        var last;
        [-0.6, 0.6].forEach(function (p) {
          var f = F('bandpass', 500, 1.2), g = EG([[t, 0.001], [t + dur - 0.02, 0.16 * v, 1], [t + dur, 0]]);
          f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(7000, t + dur);
          plug(wire(f, g, P(p)), out); plateSend(g, 0.4); hiss(t, dur + 0.02, f);
          var f2 = F('highpass', 5200), g2 = EG([[t + dur * 0.4, 0.001], [t + dur - 0.01, 0.13 * v, 1], [t + dur + 0.005, 0]]);
          plug(wire(f2, g2, P(-p)), out); last = hiss(t + dur * 0.4, dur * 0.6 + 0.03, f2);
        });
        over(last);
      };

      /* ---------------- BASS ---------------- */
      /* No octave-below sub: nothing with a speaker under five inches can
         play it, and it only drives the compressor. The pitch is carried by
         harmonics at 200-900 Hz, opened by the filter on every note. */
      var BASS = {
        saw: { o: [['sawtooth', -6, 0.55], ['sawtooth', 6, 0.55]], sub: 0.12, q: 4, f: [300, 1700, 620], a: 0.004, lv: 0.36, sus: 0.62 },
        pluck: { o: [['sawtooth', 0, 0.6], ['square', 7, 0.3]], sub: 0.1, q: 6, f: [400, 2600, 480], a: 0.003, lv: 0.36, sus: 0.45 },
        round: { o: [['triangle', 0, 0.8], ['sawtooth', 5, 0.55]], sub: 0.12, q: 1.5, f: [300, 1500, 850], a: 0.012, lv: 0.4, sus: 0.8, glide: 0.03 },
        slap: { o: [['square', 0, 0.42], ['sawtooth', -8, 0.4]], sub: 0.1, q: 7, f: [500, 3400, 520], a: 0.002, lv: 0.34, sus: 0.4 }
      }, lastBass = 0;
      /* One valve for the whole bass line: driving it puts back, as harmonics
         a phone can play, the weight the missing sub would have carried. */
      var bassIn = G(2.2), valve = c.createWaveShaper(), thin = F('lowshelf', 110); valve.curve = bcv; thin.gain.value = -5; wire(bassIn, valve, thin, G(0.42), S.pump);
      S.bass = function (t, f, len, v, kind) {
        var B = BASS[kind] || BASS.saw, lv = B.lv * v, lp = F('lowpass', B.f[0], B.q);
        var g = EG([[t, 0], [t + B.a, lv], [t + 0.09, lv * (0.4 + 0.6 * B.sus)], [t + len, lv * B.sus], [t + len + 0.04, 0]]);
        lp.frequency.setValueAtTime(B.f[0], t); lp.frequency.exponentialRampToValueAtTime(B.f[1] + 700 * v, t + 0.008); lp.frequency.exponentialRampToValueAtTime(B.f[2], t + 0.16);
        function tune(s, mul) { if (B.glide && lastBass) { s.frequency.setValueAtTime(lastBass * mul, t); s.frequency.setTargetAtTime(f * mul, t, B.glide); } }
        B.o.forEach(function (d) { tune(osc(d[0], f, t, t + len + 0.06, into(G(d[2]), lp), d[1]), 1); });
        var sub = osc('sine', f, t, t + len + 0.07, into(G(B.sub), g)); tune(sub, 1);
        wire(lp, F('lowpass', 2400), g); plug(g, bassIn); over(sub); lastBass = f;
      };

      /* ---------------- PAD ---------------- */
      /* Two saws a sixth of a semitone apart beat, and each has its own few
         cents of drift on top; one of each pair sits left, one right, so the
         chord is as wide as the room before the chorus even starts. */
      S.pad = function (t, notes, len, cut, lv) {
        var g = EG([[t, 0], [t + 0.5, 0.46 * lv], [t + len - 0.1, 0.4 * lv], [t + len + 1.2, 0]]), last;
        [-1, 1].forEach(function (side) {
          var lp = F('lowpass', cut, 0.8), mix = G(0.15);
          lp.frequency.setValueAtTime(cut * 0.55, t); lp.frequency.linearRampToValueAtTime(cut * 1.25, t + len * 0.7); lp.frequency.linearRampToValueAtTime(cut * 0.8, t + len + 1.2);
          notes.forEach(function (f, q) { last = osc('sawtooth', f, t, t + len + 1.3, mix, side * (q % 2 ? 8 : -9) + (rnd() * 4 - 2)); });
          wire(mix, lp, P(side * 0.55), g);
        });
        plug(g, padBus); over(last);
      };

      /* ---------------- ARPS ---------------- */
      S.arp = function (t, f, v, pan, open, kind) {
        var pp = P(pan), g;
        if (kind === 'bell') {
          /* two sines a hair off the twelfth, and a strike partial that dies at once: glass */
          g = EG([[t, 0], [t + 0.002, 0.34 * v], [t + 0.30, 0.001, 1]]);
          over(osc('sine', f, t, t + 0.32, g)); osc('sine', f * 3.01, t, t + 0.2, into(EG([[t, 0.36], [t + 0.16, 0.001, 1]]), g));
          osc('sine', Math.min(9000, f * 5.43), t, t + 0.07, into(EG([[t, 0.3], [t + 0.05, 0.001, 1]]), g));
          g.connect(pp); plug(pp, S.pump); echo(pp, 0.4); plateSend(pp, 0.35); return;
        }
        if (kind === 'mute') {
          /* a palm on the strings: all attack, no ring */
          var m = F('lowpass', 700 + 2200 * open, 2.5); g = EG([[t, 0], [t + 0.002, 0.55 * v], [t + 0.07, 0.001, 1]]);
          m.frequency.setValueAtTime(900 + 2600 * open, t); m.frequency.exponentialRampToValueAtTime(420, t + 0.06);
          osc('square', f, t, t + 0.09, m); over(osc('sawtooth', f, t, t + 0.1, into(G(0.5), m), 9));
          wire(m, g, pp); plug(pp, S.pump); echo(pp, 0.25); return;
        }
        var lp = F('lowpass', 900, 3.5); g = EG([[t, 0], [t + 0.003, 0.42 * v], [t + 0.15, 0.001, 1]]);
        lp.frequency.setValueAtTime(900 + 4600 * open, t); lp.frequency.exponentialRampToValueAtTime(600 + 700 * open, t + 0.12);
        osc('sawtooth', f, t, t + 0.17, lp); over(osc('square', f / 2, t, t + 0.18, into(G(0.5), lp)));
        wire(lp, g, pp); plug(pp, S.pump); echo(pp, 0.45);
      };

      /* ---------------- LEADS ---------------- */
      /* Four singers. Each glides from the note before it, so a line is a
         line and not a row of key presses. */
      var lastLead = 0;
      function glide(s, f, mul, t, tau) { if (lastLead) { s.frequency.setValueAtTime(lastLead * mul, t); s.frequency.setTargetAtTime(f * mul, t, tau); } }
      function vibrato(t, len, rate, cents, after) {
        var l = c.createOscillator(), g = G(0); l.frequency.value = rate;
        g.gain.setValueAtTime(0, t + after); g.gain.linearRampToValueAtTime(cents, t + after + 0.24);
        l.connect(g); l.start(t); l.stop(t + len + 0.3); return g;
      }
      S.lead = function (t, f, len, v, kind) {
        var g, lp, vib, pp = P(0.08), last;
        if (kind === 'pan') {
          /* struck steel: fundamental, octave and a twelfth that dies first, a touch sharp on the hit */
          g = EG([[t, 0], [t + 0.003, 0.44 * v], [t + 0.22, 0.14 * v, 1], [t + Math.max(0.5, len + 0.3), 0.001, 1]]);
          [[1, 0.8, 0], [2, 0.5, 0.25], [3.01, 0.3, 0.12], [4.02, 0.2, 0.08], [6.3, 0.14, 0.04]].forEach(function (h) {
            var s = osc('sine', f * h[0], t, t + Math.max(0.55, len + 0.35), into(h[2] ? EG([[t, h[1]], [t + h[2], h[1] * 0.25, 1]]) : G(h[1]), g));
            s.detune.setValueAtTime(18, t); s.detune.linearRampToValueAtTime(0, t + 0.05); last = s;
          });
          g.connect(pp); plug(pp, S.pump); echo(g, 0.38); plateSend(g, 0.5); over(last); lastLead = f; return;
        }
        if (kind === 'whistle') {
          /* breath and a pure tone, sliding between notes */
          g = EG([[t, 0], [t + 0.06, 0.2 * v], [t + len, 0.165 * v], [t + len + 0.25, 0]]);
          vib = vibrato(t, len, 5.2, 14, 0.2);
          [['sine', 1, 1], ['triangle', 1, 0.2], ['sine', 2, 0.14], ['sine', 3, 0.06]].forEach(function (d) {
            var s = osc(d[0], f * d[1], t, t + len + 0.28, into(G(d[2]), g)); glide(s, f, d[1], t, 0.045); vib.connect(s.detune); last = s;
          });
          var breath = F('bandpass', Math.min(9000, f * 4), 1.2), ag = EG([[t, 0], [t + 0.03, 0.22 * v], [t + 0.2, 0.09 * v, 1], [t + len + 0.1, 0.001, 1]]);
          wire(breath, ag, g); hiss(t, len + 0.15, breath);
          g.connect(pp); plug(pp, S.pump); echo(g, 0.3); plateSend(g, 0.6); over(last); lastLead = f; return;
        }
        if (kind === 'reed') {
          /* hollow, slow to speak, and a vibrato that takes its time */
          lp = F('lowpass', 900, 1.6); g = EG([[t, 0], [t + 0.045, 0.40 * v], [t + 0.25, 0.32 * v], [t + len, 0.28 * v], [t + len + 0.2, 0]]);
          lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(3800, t + 0.09); lp.frequency.exponentialRampToValueAtTime(2500, t + 0.6);
          vib = vibrato(t, len, 4.8, 13, 0.28);
          [['square', 0, 0.5], ['sawtooth', 5, 0.22]].forEach(function (d) { var s = osc(d[0], f, t, t + len + 0.24, into(G(d[2]), lp), d[1]); glide(s, f, 1, t, 0.03); vib.connect(s.detune); last = s; });
          var br = F('bandpass', 3600, 1), bg = EG([[t, 0.12 * v], [t + 0.09, 0.03 * v, 1], [t + len, 0.001, 1]]); wire(br, bg, g); hiss(t, len + 0.05, br);
          wire(lp, g, pp); plug(pp, S.pump); echo(g, 0.3); plateSend(g, 0.6); over(last); lastLead = f; return;
        }
        /* the big one: two saws eight cents apart and a square underneath, filter snapping open on every note */
        lp = F('lowpass', 1200, 2.2); g = EG([[t, 0], [t + 0.012, 0.40 * v], [t + 0.2, 0.30 * v], [t + len, 0.27 * v], [t + len + 0.22, 0]]);
        lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(5200, t + 0.05); lp.frequency.exponentialRampToValueAtTime(3000, t + 0.5);
        vib = vibrato(t, len, 5.6, 11, 0.16);
        [[-8, 'sawtooth', 1, 0.5], [8, 'sawtooth', 1, 0.5], [0, 'square', 0.5, 0.3]].forEach(function (d) {
          var s = osc(d[1], f * d[2], t, t + len + 0.25, into(G(d[3]), lp), d[0]); glide(s, f, d[2], t, 0.018); vib.connect(s.detune); last = s;
        });
        wire(lp, g, pp); plug(pp, S.pump); echo(g, 0.4); plateSend(g, 0.45); over(last); lastLead = f;
      };
      return S;
    };

    /* ============================================================
       THE PLAYER: reads a record (docs/sound.md, "A record") and books it
       one sixteenth at a time. The page owns the clock: live, a scheduler
       calls book() a little ahead of the audio; offline, a loop books the
       whole record before rendering. Same notes either way.
       ============================================================ */
    var ACC = [1, 0.55, 0.8, 0.55], FILL = '..........aabbcd', TOMS = [210, 210, 165, 165, 125, 98];
    /* a pattern is one bar, or a list of bars taken in turn from where the section began */
    function pat(p, sb, s) { return p ? (typeof p === 'string' ? p : p[sb % p.length]).charAt(s) || '.' : '.'; }
    D.player = function (def, opt) {
      opt = opt || {};
      var spb = 60 / def.bpm / 4, S = D.strip(spb, def.level), form = def.form, K = def.kit || {}, run = [], b;
      /* a section is a run of blocks with the same letter; chords and tunes count from where it began */
      for (b = 0; b < form.length; b++) run[b] = b && form[b - 1] === form[b] ? run[b - 1] : b * 4;
      var first = (opt.block || 0) * 64, sw = ((def.swing || 0.5) - 0.5) * 2 * spb, toms = def.toms || TOMS;
      var Pl = { def: def, strip: S, spb: spb, n: first, total: form.length * 64 };
      Pl.progress = function () { return (Pl.n - first) / (Pl.total - first); };
      /* book the next sixteenth at grid time t; false once the record is over */
      Pl.book = function (t) {
        if (Pl.n >= Pl.total) return false;
        var n = Pl.n++, bar = n >> 4, s = n & 15, blk = bar >> 2, sec = form[blk], L = def.sec[sec], nxt = form[blk + 1], prv = blk ? form[blk - 1] : null;
        var sb = bar - run[blk], prog = L.prog || def.prog, lb = sb % prog.length, name = prog[lb], ch = def.chords[name];
        var last = (bar & 3) === 3 && nxt !== sec, fill = last && s >= 8 && (L.kick || L.fill), q = ((bar & 3) * 16 + s) / 64, acc = ACC[s & 3], j;
        if (s & 1) t += sw;

        var c1 = pat(L.kick, sb, s), c2 = pat(L.snare, sb, s), c3 = pat(L.hat, sb, s);
        if (fill) {
          /* the bar that hands over: the kick stands back, the toms (or a roll) walk down into the next section */
          var fc = (def.fill || FILL).charAt(s);
          if (fc >= 'a' && fc <= 'f') S.tom(t, toms[fc.charCodeAt(0) - 97], 0.8 + s * 0.02, 0.5 - (s - 10) * 0.2);
          else if (fc === 's') S.snare(t, 0.3 + (s - 8) * 0.085);
          if (s >= 12) c1 = '.';
          if (fc !== '.') c2 = '.';
        }
        if (c1 === 'x') S.kick(t, 1); else if (c1 === 'o') S.kick(t, 0.7);
        if (c2 === 'x') { S.snare(t, 1); if (L.clap) S.clap(t, 1); } else if (c2 === 'g') S.snare(t, 0.28); else if (c2 === 'r') S.rim(t, 1);
        if (c3 === 'x') S.hat(t, false, acc, 0.3); else if (c3 === 'c') S.hat(t, false, acc * 0.55, 0.3); else if (c3 === 'o') S.hat(t, true, 1, -0.3);

        var bc = pat(L.bass, sb, s);
        if (bc !== '.' && bc !== '_') {
          var len = 1; while (s + len < 16 && pat(L.bass, sb, s + len) === '_') len++;
          var mul = bc === 'R' ? 2 : bc === 'f' ? 1.5 : bc === 's' ? Math.pow(2, (ch.sev || 10) / 12) : 1;
          S.bass(t, freq(ch.root) * mul, spb * (len - 0.15), (L.bassLv || 1) * (0.72 + 0.28 * acc) * (mul > 1 ? 0.9 : 1), K.bass);
        }
        if (s === 0 && L.pad && (sb === 0 || name !== prog[(lb + prog.length - 1) % prog.length])) {
          var hold = 1; while (hold < 4 && prog[(lb + hold) % prog.length] === name && form[(bar + hold) >> 2] === sec) hold++;
          S.pad(t, ch.pad.map(freq), spb * 16 * hold, L.pad, L.padLv || 1);
        }
        if (L.arp) {
          var ap = L.arpPat ? pat(L.arpPat, sb, s) : String(s % 8);
          if (ap !== '.') S.arp(t, freq(def.arps[name][+ap]), L.arp * acc, s & 1 ? 0.45 : -0.45, typeof L.open === 'object' ? L.open[0] + (L.open[1] - L.open[0]) * q : L.open === undefined ? 0.6 : L.open, K.arp);
        }
        if (L.lead) {
          var tune = def.tunes[L.lead], tb = sb % 8;
          for (j = 0; j < tune.length; j++) if (tune[j][0] === tb && tune[j][1] === s) {
            S.lead(t, freq(tune[j][2]), tune[j][3] * spb, (tune[j][4] || 1) * (L.leadLv || 1), K.lead);
            if (L.shine) S.arp(t, freq(tune[j][2]) * 2, L.shine, -0.2, 1, 'bell'); /* the last chorus, with the lights on */
          }
        }
        if (s === 0 && (bar & 3) === 0 && L.crash && (n === first || prv !== sec)) S.crash(t, L.crash);
        if (s === 0 && last && nxt && def.sec[nxt].kick && L.rise !== 0) S.rise(t, spb * 16, 1);
        return Pl.n < Pl.total;
      };
      return Pl;
    };

    /* The station ident: three notes in the incoming record's key over a
       rising breath, so a change of record is the station doing it. */
    D.ident = function (t, notes, spb) {
      var bp = F('bandpass', 400, 1.2), g = EG([[t, 0], [t + 0.08, 0.3], [t + 0.55, 0.001, 1]]);
      bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(3600, t + 0.45);
      wire(bp, g, D.uiIn); fin(hiss(t, 0.6, bp), g);
      notes.forEach(function (f, j) {
        var a = t + 0.1 + j * spb * 2, lp = F('lowpass', 2800, 1.5), e = EG([[a, 0], [a + 0.006, 0.2], [a + 0.25, 0.05, 1], [a + 0.6, 0.001, 1]]);
        osc('sawtooth', f, a, a + 0.62, lp, -6); fin(osc('sawtooth', f, a, a + 0.63, lp, 6), e);
        wire(lp, e, P((j - 1) * 0.5), D.uiIn); wire(e, G(0.7), plates[(turn + 1) & 1].inp); /* the room of the record coming in */
      });
    };

    /* ============================================================
       THE UI KIT: what the machine sounds like when it is touched. One bus,
       one level: alone, each sound's loudest moment reads 4 to 7 LU under a
       record's chorus. The key has a twentieth of a second to be heard in
       over a record that is busiest where it clicks (1 to 5 kHz), so it is
       the hottest thing here and its first contact the longest. Every sound
       returns its own length in seconds.
       ============================================================ */
    function tick(t, amp, f, dest, len) {
      len = len || 0.022;
      var b = F('bandpass', f, 2.2), g = EG([[t, 0], [t + 0.0012, amp], [t + len, amp * 0.03, 1], [t + len + 0.008, 0]]);
      wire(b, g, dest || D.uiIn); fin(hiss(t, len + 0.013, b), g);
    }
    function thud(t, f0, f1, d, amp, dest) {
      var g = EG([[t, 0], [t + 0.003, amp], [t + d, 0.004, 1], [t + d + 0.02, 0]]), s = osc('sine', f0, t, t + d + 0.03, g);
      s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + d * 0.6); g.connect(dest || D.uiIn); fin(s, g);
    }
    function blips(t, notes, d, amp) {
      notes.forEach(function (f, j) {
        var a = t + j * d, lp = F('lowpass', 5200, 0.7), g = EG([[a, 0], [a + 0.003, amp], [a + d * 0.8, amp * 0.5], [a + d, 0]]);
        fin(osc('square', f, a, a + d + 0.01, lp), g); wire(lp, g, D.uiIn);
      });
      return notes.length * d;
    }
    /* tape spooling: a band of noise and a whine chopped by the reel spokes */
    function spool(t, d, up) {
      var a = up ? [600, 2400, 700] : [2400, 500, 500], bp = F('bandpass', a[0], 1.1), g = EG([[t, 0], [t + 0.04, 0.25], [t + d - 0.06, 0.25], [t + d, 0]]);
      bp.frequency.setValueAtTime(a[0], t); bp.frequency.exponentialRampToValueAtTime(a[1], t + d * 0.6); bp.frequency.exponentialRampToValueAtTime(a[2], t + d);
      wire(bp, g, D.uiIn); fin(hiss(t, d + 0.02, bp), g);
      var w = EG([[t, 0], [t + 0.04, 0.075], [t + d - 0.06, 0.075], [t + d, 0]]), am = G(0.5), sq = c.createOscillator(), sg = G(0.5), s = osc('triangle', up ? 300 : 900, t, t + d + 0.02, am);
      s.frequency.setValueAtTime(up ? 300 : 900, t); s.frequency.exponentialRampToValueAtTime(up ? 900 : 300, t + d);
      sq.type = 'square'; sq.frequency.value = 18; sq.connect(sg); sg.connect(am.gain); sq.start(t); sq.stop(t + d + 0.02);
      wire(am, w, D.uiIn); fin(s, w);
      UI.key(t + d);
      return d + 0.1;
    }
    var UI = D.kit = {
      /* a transport key: two plastic contacts and the mechanism under them */
      key: function (t) { tick(t, 1.5, 1900, null, 0.034); tick(t + 0.055, 0.75, 2700); thud(t, 190, 90, 0.07, 0.45); return 0.1; },
      /* something heavy seating: the cassette door, the head carriage */
      clunk: function (t) { tick(t, 0.35, 1050); thud(t, 104, 52, 0.2, 0.38); thud(t, 320, 150, 0.06, 0.2); tick(t + 0.07, 0.2, 2100); return 0.25; },
      /* the tuner landing on a channel */
      blip: function (t) { tick(t, 0.45, 3200); return blips(t, [1320, 1760], 0.045, 0.18); },
      /* a teletext page turning over */
      page: function (t) { return blips(t, [1318.5, 1760], 0.04, 0.2); },
      /* the lightest touch there is: a knob detent, the counter turning over */
      tick: function (t) { tick(t, 0.3, 2600); return 0.03; },
      ff: function (t, o) { return spool(t, Math.max(0.25, o.dur || 0.6), true); },
      rew: function (t, o) { return spool(t, Math.max(0.25, o.dur || 0.6), false); },
      /* the door spring, then the clunk */
      eject: function (t) {
        [523, 1310, 2140].forEach(function (f, j) { var g = EG([[t, 0], [t + 0.004, 0.07 / (j + 1)], [t + 0.3 - j * 0.07, 0.001, 1]]), s = osc('triangle', f * 0.86, t, t + 0.34, g); s.frequency.exponentialRampToValueAtTime(f, t + 0.3); g.connect(D.uiIn); fin(s, g); });
        UI.clunk(t + 0.02); return 0.35;
      },
      /* power: the relay and the tube coming up */
      on: function (t) { tick(t, 0.32, 1500); thud(t, 112, 48, 0.3, 0.34); thud(t, 300, 180, 0.08, 0.16); return 0.35; },
      off: function (t) { tick(t, 0.38, 1200); thud(t, 150, 40, 0.22, 0.38); return 0.25; },
      /* Play going down, in three parts. The key bottoms on the chassis: a
         thump too low for a phone, so a knock two octaves up and a tick
         carry it there. 70 ms later the latch catches, higher and quieter:
         the second click is what makes it a deck and not a mouse. With
         o.roll the transport then takes up the slack until 0.6 s: a soft saw
         climbing from 40 to 110 Hz under low-passed noise, swelling a little
         and ducking out under the first beat of whatever the press started,
         with a touch of the gated room behind it (the only room in the kit).
         It sits 7 to 8 dB under a record's first hit, where the key sits
         level with one: Play is pressed into silence and the record is its
         answer, the key has to be heard over a chorus.
         It brings its own noise, the same three places in it every press,
         and takes nothing from the desk's generator: Play goes down just
         before the score or a record starts, and one number drawn here
         would deal every drum after it a different stretch of noise
         (measured: the cold open's arrival moved 0.4 dB in true peak). */
      play: function (t, o) {
        var desk = rnd, a = t + 0.09, lp, g, s;
        rnd = rng(2);
        try {
          thud(t, 120, 55, 0.1, 0.15); thud(t, 480, 210, 0.045, 0.12); tick(t, 0.8, 2500, null, 0.01);
          tick(t + 0.07, 0.45, 4000, null, 0.008);
          if (!o || !o.roll) return 0.1;
          lp = F('lowpass', 700); g = EG([[a, 0], [a + 0.08, 0.13], [a + 0.33, 0.17], [a + 0.51, 0]]); s = osc('sawtooth', 40, a, a + 0.53, into(G(0.3), lp));
          s.frequency.setValueAtTime(40, a); s.frequency.exponentialRampToValueAtTime(110, a + 0.45);
          hiss(a, 0.53, into(G(0.7), lp)); wire(lp, g, D.uiIn); wire(g, G(2), gateIn); fin(s, g);
          return 0.6;
        } finally { rnd = desk; }
      }
    };
    return D;
  }

  /* ------------------------------------------------------------
     THE LIVE DESK. One per page, made inside a gesture.
     ------------------------------------------------------------ */
  var LIVE = null, mute = null;
  /* iPhones play Web Audio in the "ambient" session, which the ring switch
     silences: the screen says On Air and nothing comes out. Asking for the
     playback session fixes it where the API exists (iOS 16.4 and later).
     Before that, a media element that is playing puts the whole page in the
     playback session, so we loop half a second of silence beside the
     context. A blob, not a file: nothing is fetched. */
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));
  function session() {
    try { if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return true; } } catch (e) {}
    return false;
  }
  function unlock() {
    if (session() || !IOS) return;
    try {
      if (!mute) {
        var n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), s = 'RIFF    WAVEfmt ', k;
        for (k = 0; k < 16; k++) b[k] = s.charCodeAt(k);
        v.setUint32(4, 36 + n, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
        b[36] = 100; b[37] = 97; b[38] = 116; b[39] = 97; v.setUint32(40, n, true);
        for (k = 44; k < b.length; k++) b[k] = 128; /* 8-bit silence is the middle, not zero */
        mute = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
        mute.loop = true; mute.preload = 'auto'; mute.setAttribute('playsinline', ''); mute.setAttribute('x-webkit-airplay', 'deny');
        try { mute.disableRemotePlayback = true; } catch (e) {}
      }
      var p = mute.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
  function rest() { try { if (mute) mute.pause(); } catch (e) {} }

  /* A call, Siri or a pulled headphone suspends the context with no
     visibilitychange. One polite resume; if the phone says no, tell the page
     so its controls stop claiming to play. */
  function watch(D) {
    var c = D.ctx, busy = false;
    c.onstatechange = function () {
      if (c.state === 'running' || busy || document.hidden || !D.expect || !D.expect()) return;
      busy = true;
      var done = false, give = function () {
        if (done) return; done = true; busy = false;
        if (c.state !== 'running' && !document.hidden && D.expect && D.expect() && D.lost) D.lost();
      }, p;
      try { p = c.resume(); } catch (e) {}
      if (p && p.then) p.then(give, give); else give();
      setTimeout(give, 1500); /* some Safaris leave that promise hanging for the length of the call */
    };
  }

  /* the listener's sound choice as both sides of the tape keep it: '1' is on, and only a sound door writes it */
  function stored() { try { return sessionStorage.getItem('aci_audio') === '1'; } catch (e) { return false; } }

  /* ------------------------------------------------------------
     THE RECORDING (docs/sound.md). Both sides of the tape start with it.
     It is the one file a page sends for, and only once sound has been
     chosen. It streams: the first 25 seconds are decoded and playing while
     the rest is still arriving, and each longer decode takes over from the
     last one mid-note, on the same samples.
     grid is where its beats fall, in seconds, one entry every sixteen beats
     and the last at `beats`: it was not cut to a machine's clock.
     ------------------------------------------------------------ */
  var SONG = (function () {
    var def = { title: '"The Long Way West" \u00b7 Night Drive', bpm: 128, ident: ['E5', 'A5', 'C6'], reel: 1, level: 1.75, beats: 374,
      grid: [0.03, 7.542, 15.059, 22.545, 30.045, 37.53, 45.024, 52.504, 59.987, 67.475, 74.938, 82.397, 89.938, 97.368, 104.665, 112.072, 119.488, 126.924, 134.279, 141.695, 149.05, 156.451, 163.879, 171.208, 173.985] };
    var CUTS = [4e5, 12e5], RATE = 16000, KEEP = 'aci_song'; /* RATE: bytes to a second */
    var state = 0, never = false, parts = [], got = 0, had = 0, busy = false, buf = null, secs = 0, full = false, now = null; /* state: 0 not asked, 1 on its way, 2 all here, 3 not to be had */
    function fail() { state = 3; parts = []; got = had = 0; }
    function load() {
      if (state === 1 || state === 2) return decode();
      var nc = navigator.connection;
      if (never || nc && nc.saveData || navigator.deviceMemory && navigator.deviceMemory < 2) { never = true; state = 3; return; }
      state = 1;
      fetch((/\/drive\//.test(location.pathname) ? '../' : '') + 'audio/the-long-way-west.mp3').then(function (r) {
        if (!r.ok) throw r.status;
        function add(b) { parts.push(b); got += b.length; }
        function all() { state = 2; decode(); }
        if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (b) { add(new Uint8Array(b)); all(); });
        var rd = r.body.getReader();
        return (function more() { return rd.read().then(function (x) { if (x.done) return all(); add(x.value); decode(); return more(); }); })();
      }).catch(fail);
    }
    function decode() {
      if (busy || !got) return;
      var whole = state === 2, n = whole ? got : got >= CUTS[1] ? CUTS[1] : got >= CUTS[0] ? CUTS[0] : 0;
      if (n <= had) return;
      var a = new Uint8Array(n), k = 0, i, p;
      for (i = 0; k < n; i++) { p = parts[i].subarray(0, n - k); a.set(p, k); k += p.length; }
      busy = true;
      function bad() { busy = false; had = n; if (whole) fail(); else decode(); }
      try {
        /* a page with no context yet (just turned over) borrows an offline one: no press is needed to decode */
        (LIVE ? LIVE.ctx : new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 48000)).decodeAudioData(a.buffer, function (b) {
          busy = false; had = n; buf = b; full = whole; secs = whole ? b.duration : Math.min(b.duration, n / RATE - 0.3);
          if (whole) parts = []; else decode();
          if (now) now.grow();
        }, bad);
      } catch (e) { bad(); }
    }
    /* sound was chosen earlier this session, on this side or the other: have it ready by the time the tape is seated */
    function early() { if (stored()) load(); }
    if (document.prerendering) document.addEventListener('prerenderingchange', early, { once: true }); else setTimeout(early, 0);
    return {
      def: def, load: load,
      ready: function (at) { return !!buf && secs > (at || 0) + 8; },
      lost: function () { return state === 3; },
      /* A held chord in its key on a strip of its own, for the seconds between the press and the song */
      lead: function (D, t) {
        var S = D.strip(60 / def.bpm / 4);
        S.pad(t, ['A2', 'E3', 'A3', 'C4', 'E4'].map(freq), 4.5, 1500, 1.1);
        return S;
      },
      /* where it was when the tape was turned over: the other side takes it once */
      keep: function (s) { try { sessionStorage.setItem(KEEP, s.toFixed(2) + ' ' + Date.now()); } catch (e) {} },
      take: function () {
        try {
          var v = (sessionStorage.getItem(KEEP) || '0 0').split(' '); sessionStorage.removeItem(KEEP);
          return Date.now() - v[1] < 12e4 && +v[0] < def.grid[def.grid.length - 1] - 15 ? +v[0] : 0;
        } catch (e) { return 0; }
      },
      /* The same handle as a desk's player, so a page's clock need not know
         which kind is on. at: seconds into the song; it starts on the
         nearest bar. The air and presence the desk gives its own records
         are taken off first: this one is mastered already. */
      player: function (D, S, at) {
        var c = D.ctx, g = def.grid, from = 0, src = null, vol = null, kill, end = false;
        S = S || D.strip(60 / def.bpm / 4, def.level); kill = S.kill;
        var air = c.createBiquadFilter(), pres = c.createBiquadFilter();
        air.type = 'highshelf'; air.frequency.value = 7000; air.gain.value = -3.5;
        pres.type = 'peaking'; pres.frequency.value = 3200; pres.Q.value = 0.8; pres.gain.value = -3;
        air.connect(pres); pres.connect(S.drums);
        var Pl = { def: def, strip: S, n: 0, spb: 0, total: def.beats * 4 };
        function time(n) { /* seconds into the song at sixteenth n */
          var i = Math.min(n >> 6, g.length - 2);
          Pl.spb = (g[i + 1] - g[i]) / (i === g.length - 2 ? Pl.total - i * 64 : 64);
          return g[i] + (n - i * 64) * Pl.spb;
        }
        function needle(t, off, ramp) { /* two decodes of one file are the same samples: a straight crossfade between them is silent */
          var s = c.createBufferSource(), v = c.createGain();
          s.buffer = buf; s.connect(v); v.connect(air);
          v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(1, t + ramp);
          s.start(t, off);
          if (src) { vol.gain.setValueAtTime(1, t); vol.gain.linearRampToValueAtTime(0, t + ramp); src.stop(t + ramp + 0.01); }
          src = s; vol = v;
        }
        if (at > g[0]) { var i = 0; while (g[i + 1] <= at) i++; time(i * 64); Pl.n = Math.round((i * 64 + (at - g[i]) / Pl.spb) / 16) * 16; }
        S.kill = function (t) { kill(t); end = true; if (now === Pl) now = null; try { src.stop(t + 0.5); } catch (e) {} };
        Pl.on = function () { return !!src; };
        Pl.when = function () { return from + time(Pl.n); };
        Pl.pos = function (t) { return src ? Math.max(0, t - from) : 0; };
        Pl.progress = function () { return Pl.n / Pl.total; };
        Pl.dry = function () { return !!src && !full && time(Pl.n) > secs - 1; };
        Pl.grow = function () { var t = c.currentTime + 0.12; if (src && !end && t - from < secs) needle(t, t - from, 0.02); };
        Pl.book = function (t) {
          if (!src) {
            var a = time(Pl.n); from = t - a;
            t = Math.max(c.currentTime, Pl.n ? t : t - g[0]);
            needle(t, Math.max(0, t - from), 0.004);
            if (D === LIVE) now = Pl;
          }
          Pl.n++;
          return Pl.n < Pl.total;
        };
        time(Pl.n);
        return Pl;
      }
    };
  })();

  ACI.desk = {
    song: SONG,
    create: make, freq: freq,
    /* the page's live desk; null until open() */
    live: function () { return LIVE; },
    /* Inside a gesture: make (once) the context and the desk. opts.expect()
       says whether the page currently means to be heard, opts.lost() is
       called when the system took the sound away and would not give it back. */
    open: function (o) {
      if (LIVE) return LIVE;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      session();
      try { LIVE = make(new AC(), o); } catch (e) { LIVE = null; return null; }
      LIVE.expect = o && o.expect; LIVE.lost = o && o.lost; LIVE.chosen = false; LIVE.woke = 0;
      watch(LIVE);
      return LIVE;
    },
    /* Inside a gesture: everything a press has to do before sound can follow it */
    wake: function () {
      if (!LIVE) return null;
      unlock(); LIVE.woke = performance.now();
      try { LIVE.ctx.resume(); } catch (e) {}
      return LIVE;
    },
    unlock: unlock, rest: rest,
    /* the listener's sound choice, as the page knows it: the UI kit keeps quiet without it */
    sound: function (on) { if (LIVE) LIVE.chosen = !!on; if (!on) rest(); },
    /* A context with the same desk in it, for measuring a record or
       developing a tape ahead of time: {ctx, desk, render(cb)} */
    offline: function (secs, o) {
      var O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!O) return null;
      o = o || {}; o.flat = true;
      var sr = o.rate || 44100, c = new O(2, Math.ceil(secs * sr), sr), D = make(c, o);
      return {
        ctx: c, desk: D,
        render: function (cb) {
          c.oncomplete = function (e) { cb(e.renderedBuffer); };
          try { var p = c.startRendering(); if (p && p.catch) p.catch(function () { cb(null); }); } catch (e) { cb(null); }
        }
      };
    },
    /* volume 0..1 (0.8 is 0 dB); returns the current setting */
    vol: function (v) {
      if (v !== undefined) { user.vol = Math.max(0, Math.min(1, +v || 0)); mem.set('aci_vol', user.vol); if (LIVE) LIVE.set(user); }
      return user.vol;
    },
    /* bass and treble, each -1..1 (+/- 8 dB); returns [bass, treble] */
    tone: function (b, t) {
      if (b !== undefined && b !== null) { user.bass = Math.max(-1, Math.min(1, +b || 0)); mem.set('aci_bass', user.bass); }
      if (t !== undefined && t !== null) { user.treble = Math.max(-1, Math.min(1, +t || 0)); mem.set('aci_treble', user.treble); }
      if (LIVE) LIVE.set(user);
      return [user.bass, user.treble];
    },
    /* Play one of the kit's sounds, now (or o.delay seconds from now). Silent
       unless the listener has chosen sound and the context is awake, or is
       being woken by the very press that asked. The choice is what the page
       told sound(), or the one both sides keep in sessionStorage: the cold
       open's sound door stores it and wakes the desk, but says nothing to
       sound() until it hands over to the radio seconds later, and the Play
       key's own press has to be heard before that. Returns its length in
       seconds. */
    ui: function (name, o) {
      var D = LIVE; o = o || {};
      if (!D || !(D.chosen || stored()) || !D.kit[name]) return 0;
      if (D.ctx.state !== 'running' && performance.now() - D.woke > 500) return 0;
      try { return D.kit[name](D.ctx.currentTime + 0.005 + (o.delay || 0), o) || 0; } catch (e) { return 0; }
    }
  };
})();
