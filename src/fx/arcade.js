/* ============================================================
   CH 09 — NIGHT COURIER. A complete arcade game on ACI.GL.

   Three layers, deliberately separate:
     SIM    fixed 1/60 s steps, seeded RNG, no DOM, no GL. Same seed and
            input give the same flight at 5 fps or 144.
     VIEW   reads two sim states and interpolates; owns every particle,
            shake and colour. Nothing in here can change a score.
     CAB    DOM, keys, sound, high scores, the coin slot.
   Colour law of the game: cyan and gold pay, red costs. No scenery is
   ever allowed to be red.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, cab = document.getElementById('arCab');
  if (!ACI || !ACI.GL || !cab) return;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('arStage'), canvas = $('arCanvas');
  var GL = ACI.GL, M = GL.m4, root = document.documentElement;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smooth(a, b, v) { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }

  /* ============================================================
     THE SEVEN PORTS. Same hubs as the fleet map, in flying order:
     bay, canyon, pass, storm, sunrise, then two encores.
     g = ground [relief, plateau, street, jungle]
     ============================================================ */
  var PORTS = [
    { name: 'NEW YORK', note: 'The bay, golden hour', g: [0, 0, 0, 0], ink: '#ffcc00',
      top: [.07, .015, .24], mid: [.46, .02, .56], hor: [1, .2, .46], glow: [1, .36, .2], sunA: [1, .86, .3], sunB: [1, .1, .55], line: [0, .8, 1],
      p: [.06, .085, .235, .45, .35, 0, 1, .15, 1] }, /* sun x, y, r, stars, cloud, aurora, stripes, mountains, skyline */
    { name: 'LONDON', note: 'City canyon, no fog delay', g: [0, 0, 1, 0], ink: '#d9a6ff',
      top: [.025, .015, .15], mid: [.2, .03, .5], hor: [.56, .12, .86], glow: [.4, .16, .75], sunA: [.86, .93, 1], sunB: [.72, .66, 1], line: [1, .1, 1],
      p: [-.24, .27, .085, .7, .5, 0, 0, 0, 1] },
    { name: 'DUBAI', note: 'Mountain pass, no toll', g: [1, 0, 0, 0], ink: '#ffcc00',
      top: [.14, .01, .32], mid: [.72, .03, .52], hor: [1, .4, .3], glow: [1, .5, .12], sunA: [1, .93, .5], sunB: [1, .3, .36], line: [1, .28, .72],
      p: [-.04, .12, .3, .3, .15, 0, 1, 1, 0] },
    { name: 'TOKYO', note: 'Storm. Umbrella advised', g: [0, 0, 1, 0], ink: '#00f2ff',
      top: [.015, .012, .1], mid: [.09, .035, .32], hor: [.3, .12, .72], glow: [.05, .3, .6], sunA: [.5, .3, .9], sunB: [.3, .2, .8], line: [0, .9, 1],
      p: [.1, .2, 0, 0, 1, 0, 0, 0, 1] },
    { name: 'SYDNEY', note: 'Sunrise. Breakfast is waiting', g: [0, 0, 0, 0], ink: '#ff9bff',
      top: [.22, .12, .62], mid: [.7, .16, .68], hor: [1, .4, .5], glow: [.7, .3, .16], sunA: [.95, .82, .42], sunB: [1, .46, .36], line: [.55, 1, 1],
      p: [.03, .13, .2, .05, .55, 0, 1, .35, 0] },
    { name: 'CAPE TOWN', note: 'Table for one', g: [1.25, 46, 0, 0], ink: '#7ffbff',
      top: [.01, .03, .2], mid: [.04, .13, .5], hor: [.1, .62, .88], glow: [.12, .4, .7], sunA: [.95, 1, 1], sunB: [.7, .9, 1], line: [.1, .95, 1],
      p: [.27, .3, .07, 1, .15, .7, 0, 1, 0] },
    { name: 'AMAZONIA', note: 'No runway. No problem', g: [.5, 0, 0, 1], ink: '#8dffc8',
      top: [.02, .02, .16], mid: [.1, .07, .4], hor: [.52, .1, .74], glow: [.5, .1, .6], sunA: [1, .6, 1], sunB: [.8, .1, .9], line: [.1, 1, .66],
      p: [-.12, .11, .16, .5, .6, 1, 1, .8, 0] }
  ];
  var PALKEYS = ['top', 'mid', 'hor', 'glow', 'sunA', 'sunB', 'line', 'p'];

  /* ============================================================
     SIM
     ============================================================ */
  var DT = 1 / 60, VIEW = 640, XMAX = 13, YMIN = 2.2, YMAX = 17;
  var G = null, fx = function () {};
  var inp = { l: 0, r: 0, u: 0, d: 0, boost: 0, gx: 0, gy: 0, mb: 0 };

  function newGame(seed, attract) {
    var R = GL.mulberry(seed >>> 0);
    G = {
      seed: seed, R: R, attract: !!attract, auto: !!attract, god: !!attract,
      t: 0, D: 0, pD: 0, x: 0, y: 8, px: 0, py: 8, vx: 0, vy: 0, tx: 0, ty: 8,
      v: 56, boost: .5, boosting: false, score: 0, hull: 3, inv: 0, shield: 0,
      combo: 0, bestChain: 0, hands: 0, rings: 0, near: 0, nearCd: 0, ports: 1,
      dying: 0, dead: false, over: false,
      way: [{ d: -100, x: 0, y: 8 }, { d: 60, x: 0, y: 8 }],
      ring: [], hand: [], box: [], drone: [], bolt: [], sec: [], secI: 0,
      wave: 0, nextWave: 230, nextChunk: 0, boxRev: 0
    };
    G.sec.push({ d0: 0, d1: secLen(), p: 0 });
    moreSectors();
    generate();
    return G;
  }
  /* Attract mode shows the whole brochure, so its ports go by quicker */
  function secLen() { return G.attract ? 1150 : G.v * 1.06 * 38; }
  function moreSectors() {
    var last = G.sec[G.sec.length - 1];
    while (last.d1 < G.D + VIEW * 2.5) {
      last = { d0: last.d1, d1: last.d1 + secLen(), p: (last.p + 1) % 7 };
      G.sec.push(last);
    }
  }
  function secAt(d) { var s = G.sec; for (var i = G.secI; i < s.length; i++) if (d < s[i].d1) return s[i]; return s[s.length - 1]; }

  /* THE ROUTE is the fairness guarantee: a flyable line laid down before
     anything else, that no hazard is allowed to touch. Rings sit on it,
     the attract pilot follows it, and a player on it can never be boxed in. */
  var RP = { x: 0, y: 0 };
  function route(d) {
    var w = G.way, i = w.length - 2;
    while (i > 0 && w[i].d > d) i--;
    var a = w[i], b = w[i + 1], k = smooth(a.d, b.d, d);
    RP.x = lerp(a.x, b.x, k); RP.y = lerp(a.y, b.y, k);
    return RP;
  }

  function bx(x, y, d, w, h, l, mat, c, taper, rot, solid) {
    var o = { x: x, y: y, d: d, w: w, h: h, l: l, m: mat, c: c, t: taper === undefined ? 1 : taper, r: rot || 0, s: G.R(), solid: !!solid, hit: false, passed: false };
    G.box.push(o); G.boxRev++;
    return o;
  }
  var RED = [1, .1, .16];
  function hazard(x, y, d, w, h, l) { return bx(x, y, d, w, h, l, 1, RED, 1, 0, true); }

  function generate() {
    var R = G.R;
    while (G.nextChunk < G.D + VIEW) { chunk(G.nextChunk); G.nextChunk += 26; }
    while (G.nextWave < G.D + VIEW - 60) {
      var n = G.wave++, d = G.nextWave, diff = clamp(n / 34, 0, 1);
      var prev = G.way[G.way.length - 1];
      /* lateral reach is limited by how long the player has to get there */
      var reach = lerp(9, 17, diff), gx = clamp(prev.x + (R() * 2 - 1) * reach, -10.5, 10.5);
      if (Math.abs(gx - prev.x) < 4) gx = clamp(prev.x + (prev.x > 0 ? -1 : 1) * (4 + R() * 5), -10.5, 10.5);
      var gy = clamp(prev.y + (R() * 2 - 1) * 8, 4.4, 14.5);
      var w = { d: d, x: gx, y: gy };
      /* hold the line until the last hazard of the set is astern, so
         threading it is about position rather than about hitting a tangent */
      /* the demo shows the world more than the hazards */
      var gap = lerp(6.2, 4.1, diff), hold = n > 1 && !(G.attract && R() < .65) ? pattern(d + 8, gx, gy, gap, n, diff) + 18 : 16;
      G.way.push(w, { d: d + hold, x: gx, y: gy });
      goodies(prev.d, prev.x, prev.y, w, n, diff);
      G.nextWave += hold - 16 + Math.max(74, G.v * lerp(2.5, 1.55, diff) * (.9 + R() * .25));
    }
  }

  function pattern(d, gx, gy, gap, n, diff) {
    var R = G.R, port = secAt(d).p, storm = port === 3 || port === 6, r = R(), i, x, w, len = 4;
    if (n < 5) r = r * .5; /* the first few are honest towers and arches */
    if (r < .34) { /* towers, with a lane left open */
      var c = 1 + Math.round(R() * (.7 + diff * 2)), side = R() < .5 ? -1 : 1;
      len = c * 5;
      for (i = 0; i < c; i++, side = -side) {
        w = 4 + R() * 3;
        x = gx + side * (gap + w / 2 + (i > 1 ? 7 : 0) + R() * 2.5);
        if (Math.abs(x) > 19) continue;
        var h = 22 + R() * 16;
        hazard(x, h / 2, d + i * 5, w, h, w);
      }
    } else if (r < .5) { /* customs arch: the gap is the gate */
      w = 2.4;
      var top = Math.min(gy + gap, 19);
      hazard(gx - gap - w / 2, (top + w) / 2, d, w, top + w, w);
      hazard(gx + gap + w / 2, (top + w) / 2, d, w, top + w, w);
      hazard(gx, top + w / 2, d, gap * 2, w, w);
      if (R() < .6) ring(gx, gy, d + 1);
    } else if (r < .64) { /* full-width beam: duck it or climb it */
      if (gy > 9.5) hazard(0, (gy - gap) / 2, d, 44, gy - gap, 3);
      else {
        var by = gy + gap + 1.5;
        hazard(0, by, d, 40, 3, 3);
        hazard(-21, 14, d, 3, 28, 4); hazard(21, 14, d, 3, 28, 4);
      }
    } else if (r < .84 || !storm) { /* customs drones, patrolling beside the lane */
      var k = 1 + Math.round(R() * (1 + 2 * diff));
      len = k * 13 - 10;
      for (i = 0; i < k; i++) {
        var s = i % 2 ? -1 : 1, off = gap + 1.4 + R() * 3, a = Math.min(off - gap + .2, 2.4);
        G.drone.push({ x0: gx + s * off, y0: clamp(gy + (R() * 2 - 1) * 4, 3, 16), d: d + i * 13, a: a, w: 1.6 + R(), ph: R() * 6.28, x: gx + s * off, y: gy, dead: false, passed: false });
      }
    } else { /* lightning: columns that announce themselves on the water */
      len = 27;
      for (i = 0; i < 2 + diff * 2; i++) {
        x = -14 + R() * 28;
        if (Math.abs(x - gx) < gap + 1) x = gx + (x < gx ? -1 : 1) * (gap + 1.4);
        G.bolt.push({ x: x, d: d + i * 9, s: R() * 99, on: 0, passed: false, hit: false });
      }
    }
    return len;
  }
  function ring(x, y, d) { G.ring.push({ x: x, y: y, d: d, got: 0, miss: false }); }
  function goodies(d0, x0, y0, w, n, diff) {
    var R = G.R, len = w.d - d0, i, p, c;
    if (len < 40) return;
    var kind = n < 2 ? 0 : n < 3 ? 1 : R();
    if (n === 0) d0 = 120, len = w.d - d0;
    if (kind < .56) {
      c = n < 2 ? 3 : 2 + (R() * 3 | 0);
      for (i = 0; i < c; i++) { p = route(d0 + 14 + (len - 14) * (i + .5) / c); ring(p.x, p.y, d0 + 14 + (len - 14) * (i + .5) / c); }
    } else if (kind > .95 && n > 6) {
      p = route(d0 + len * .5);
      G.hand.push({ x: p.x, y: p.y, d: d0 + len * .5, k: 1, got: false });
    } else {
      /* handshakes drift off the safe line as it gets harder: greed is the difficulty setting */
      c = 3 + (R() * 3 | 0);
      var ox = (R() * 2 - 1) * diff * 5, oy = (R() * 2 - 1) * diff * 3;
      for (i = 0; i < c; i++) {
        var dd = d0 + len * .2 + i * 9; if (dd > w.d - 8) break;
        p = route(dd);
        G.hand.push({ x: clamp(p.x + ox, -12, 12), y: clamp(p.y + oy + Math.sin(i * .9) * 1.2, 3, 16), d: dd, k: 0, got: false });
      }
    }
  }

  /* ---------- scenery: never solid, always outside the corridor ---------- */
  var NEON = [[1, 0, 1], [0, .95, 1], [1, .8, 0], [.69, .15, 1], [1, .35, .75], [.2, .6, 1]];
  function chunk(d) {
    var R = G.R, S = secAt(d), P = S.p, i, s, w, h, x, c;
    for (s = -1; s <= 1; s += 2) {
      if (PORTS[P].g[2]) { /* canyon: three ranks, rising with distance from the road */
        for (i = 0; i < 3; i++) {
          w = 15 + R() * 8; h = (P === 3 ? 26 : 20) + R() * R() * 90 + i * 24; x = s * (25 + w / 2 + i * 25 + R() * 4);
          c = NEON[(R() * 6) | 0];
          bx(x, h / 2, d + R() * 5, w, h, 17 + R() * 6, 0, c, R() < .18 ? .55 : 1);
          if (i < 2 && R() < .4) bx(x, h + 5, d, .5, 12, .5, 2, c, .2);
          if (i === 0 && R() < (P === 3 ? .95 : .35)) {
            var sh = 9 + R() * 13;
            bx(s * (23.6), 9 + R() * 10 + sh / 2, d + R() * 8, 2.6, sh, .7, 3, NEON[(R() * 6) | 0]);
          }
        }
      } else if (P === 0 || P === 4) { /* open water: far skyline, near channel markers */
        if (P === 0) for (i = 0; i < 2; i++) {
          w = 16 + R() * 20; h = 20 + R() * R() * 95; x = s * (85 + R() * 45 + i * 60);
          bx(x, h / 2 - 1, d + R() * 14, w, h, 20, 0, NEON[(R() * 6) | 0], R() < .25 ? .5 : 1);
        }
        if (R() < .55) bx(s * (22 + R() * 3), 1.4, d, .8, 2.8, .8, 2, s < 0 ? [0, 1, .75] : [1, .8, 0], .4);
        if (P === 4 && R() < .5) { bx(s * (46 + R() * 50), .4, d, 22 + R() * 22, 2.4, 20, 5, [.5, .1, .55], .7); palms(s, 40 + R() * 40, d, 3); }
        else if (P === 0 && R() < .3) { bx(s * 40, .4, d, 16, 2, 16, 5, [.4, .05, .5], .7); palms(s, 38, d, 2); }
      } else {
        if (R() < .7) palms(s, 21.5 + R() * 4, d + R() * 12, 1 + (P === 6 ? 2 : 0));
        if (R() < .3) bx(s * 21, 1.6, d, .6, 3.2, .6, 2, [0, .95, 1], .4);
      }
    }
    /* landmarks at fixed fractions of the port, so each city always shows its face */
    var f0 = (d - S.d0) / (S.d1 - S.d0), f1 = (d + 26 - S.d0) / (S.d1 - S.d0);
    [.16, .4, .64, .88].forEach(function (f, k) { if (f0 <= f && f1 > f) landmark(P, k, d); });
    if (d <= S.d0 && d + 26 > S.d0 && S.d0 > 0) G.hand.push({ x: 0, y: 9, d: S.d0, k: 2, got: false });
  }
  function palms(s, x, d, n) {
    for (var i = 0; i < n; i++) G.hand.push({ x: s * (x + G.R() * 9 * i), y: 0, d: d + i * 6, k: 3, s: .8 + G.R() * .6, a: G.R() * 6.28 });
  }
  function landmark(P, k, d) {
    var s = k % 2 ? 1 : -1, W = [.95, .85, 1], Pk = [1, .15, .9], Cy = [0, .9, 1], Am = [1, .75, .1], i, a, x, y;
    function L(x, y, w, h, l, c, t, r) { bx(x, y, d, w, h, l, 4, c, t, r); }
    function strut(x0, y0, x1, y1, w, c, m) { /* a beam between two points: everything curved is made of these */
      bx((x0 + x1) / 2, (y0 + y1) / 2, d, w, Math.hypot(x1 - x0, y1 - y0) + w * .4, w, m || 2, c, 1, -Math.atan2(x1 - x0, y1 - y0));
    }
    if (P === 0) {
      if (k === 0 || k === 2) { L(s * 58, 26, 26, 54, 24, Am, 1); L(s * 58, 64, 18, 26, 18, Am, 1); L(s * 58, 84, 11, 14, 11, W, .8); L(s * 58, 106, 3, 32, 3, Pk, 0); }
      else { /* the bridge: fly under it */
        [-1, 1].forEach(function (q) {
          L(q * 34, 33, 5, 70, 7, W, .8); L(q * 46, 33, 5, 70, 7, W, .8); L(q * 40, 62, 15, 4, 6, Pk, 1); L(q * 40, 40, 15, 4, 6, Pk, 1);
          for (i = 0; i < 7; i++) { var u = i / 7, v = (i + 1) / 7; strut(q * 34 * (1 - u), 34 + 32 * u * 0 + 32 * (1 - u) * (1 - u), q * 34 * (1 - v), 34 + 32 * (1 - v) * (1 - v), .7, Cy); strut(q * (46 + 70 * u), 66 - 40 * Math.sqrt(u), q * (46 + 70 * v), 66 - 40 * Math.sqrt(v), .7, Cy); }
          for (i = 1; i < 7; i++) bx(q * 34 * i / 7, (30 + 34 + 32 * (i / 7) * (i / 7)) / 2, d, .25, 4 + 32 * (i / 7) * (i / 7), .25, 2, [.4, .3, .9]);
        });
        L(0, 29, 250, 2.6, 8, Pk, 1);
      }
    } else if (P === 1) {
      if (k === 0 || k === 2) { x = s * 31; L(x, 25, 9, 52, 9, Am, 1); L(x, 57, 11.500, 12, 11.500, Am, 1); bx(x, 57, d - 5.9, 8, 8, .3, 2, [1, .92, .6]); L(x, 71, 11, 17, 11, Pk, 0); }
      else if (k === 1) { /* twin-towered bridge */
        [-1, 1].forEach(function (q) { L(q * 27, 24, 11, 50, 11, [.6, .7, 1], 1); L(q * 27, 57, 11, 17, 11, Cy, 0); [-1, 1].forEach(function (e) { L(q * 27 + e * 5, 53, 2.4, 13, 2.4, Am, 0); }); strut(q * 32, 46, q * 80, 24, 1.1, Cy); });
        L(0, 41, 46, 2.4, 5, Pk, 1); L(0, 35.500, 46, 2, 5, Pk, 1);
      } else wheel(-66, 40, 34, d);
    } else if (P === 2) {
      if (k === 0 || k === 2) { x = s * 52; for (i = 0; i < 7; i++) L(x + (i % 2 ? 1 : -1) * (7 - i) * .5, 12 + i * 22, 22 - i * 2.9, 24, 20 - i * 2.6, i % 2 ? Am : W, .9); L(x, 178, 1.8, 46, 1.8, Cy, 0); }
      else if (k === 1) { x = 46; for (i = 0; i < 9; i++) { a = i / 9; y = 78 * a; strut(x + 20 * Math.sin(a * 1.57), y, x + 20 * Math.sin((a + .111) * 1.57), y + 8.7, 1.4, Cy); } L(x + 22, 42, 5, 92, 9, W, .7); for (i = 0; i < 6; i++) L(x + 20 - (6 - i) * 1.2, 7 + i * 12, (6 - i) * 3.2, 1.2, 8, Pk, 1); }
      else { [-1, 1].forEach(function (q) { L(q * 24, 20, 7, 44, 7, Am, .6); }); for (i = 0; i < 8; i++) { a = Math.PI * i / 8; var b = Math.PI * (i + 1) / 8; strut(-24 * Math.cos(a), 40 + 18 * Math.sin(a), -24 * Math.cos(b), 40 + 18 * Math.sin(b), 2, Am); } }
    } else if (P === 3) {
      if (k === 0 || k === 2) { x = s * 44; [-1, 1].forEach(function (q) { strut(x + q * 17, 0, x + q * 7, 40, 2, Pk); strut(x + q * 7, 40, x + q * 2, 92, 1.6, W); }); for (i = 0; i < 7; i++) { y = 10 + i * 12; a = y < 40 ? 17 - y / 4 : 7 - (y - 40) / 10.4; strut(x - a, y, x + a * .85, y + 11, .7, i % 2 ? W : Pk); strut(x + a, y, x - a * .85, y + 11, .7, i % 2 ? W : Pk); } L(x, 42, 20, 5, 18, Am, 1); L(x, 84, 9, 4, 9, Cy, 1); L(x, 112, 1.6, 42, 1.6, W, .1); }
      else { [-1, 1].forEach(function (q) { bx(q * 21.500, 16, d, 3, 34, 3, 2, [.95, .08, .8], .85); }); bx(0, 34, d, 60, 3, 4, 2, [1, .15, .85]); bx(0, 37, d, 68, 1.6, 5, 2, [.4, .1, .9]); bx(0, 27, d, 48, 2, 2.4, 2, [.95, .08, .8]); bx(0, 30.500, d, 4, 5, 2, 2, Am); }
    } else if (P === 4) {
      if (k === 0 || k === 2) { x = s * 52; L(x, 2, 62, 5, 30, W, .95); [[-19, 24, .5], [-9, 32, .42], [3, 27, .38], [13, 20, -.45], [21, 15, -.5]].forEach(function (q) { L(x + q[0], 4 + q[1] / 2, 15, q[1], 11, [1, .9, 1], 0, -q[2]); }); }
      else { var H = function (u) { return 62 * (1 - u * u); }; for (i = -7; i < 7; i++) { a = i / 7; b = (i + 1) / 7; strut(a * 80, H(a) + 4, b * 80, H(b) + 4, 1.800, Cy); strut(a * 80, H(a) * .78 + 4, b * 80, H(b) * .78 + 4, 1, Pk); if (i > -7) strut(a * 80, 27, a * 80, H(a) + 4, .5, [.5, .6, 1]); } L(0, 26, 220, 2.6, 8, Pk, 1); [-1, 1].forEach(function (q) { L(q * 80, 22, 11, 46, 11, W, .9); }); }
    } else if (P === 5) {
      x = s * 25; for (i = 0; i < 5; i++) L(x, 3.5 + i * 7, 6.4 - i * .7, 7, 6.4 - i * .7, i % 2 ? Pk : W, .9); bx(x, 37.500, d, 3.4, 3.6, 3.4, 2, Am); L(x, 41.500, 5, 4.4, 5, Pk, 0);
    } else {
      if (k % 2) { x = s * 44; for (i = 0; i < 7; i++) L(x, 4 + i * 7.500, 42 - i * 5.4, 7.500, 42 - i * 5.4, i % 2 ? [.1, .9, .65] : [.75, .3, 1], .96); bx(x, 57, d, 5, 5, 5, 2, Am); }
      else { [-1, 1].forEach(function (q) { L(q * 25, 24, 7, 52, 7, [.1, .8, .6], .6); }); for (i = -5; i < 5; i++) { a = i / 5; b = (i + 1) / 5; strut(a * 25, 27 + 14 * a * a, b * 25, 27 + 14 * b * b, .8, [.2, 1, .75]); } }
    }
  }
  function wheel(x, y, r, d) {
    for (var i = 0; i < 24; i++) {
      var a = i / 24 * 6.2832, b = (i + 1) / 24 * 6.2832, ca = Math.cos(a), sa = Math.sin(a);
      var x1 = x + r * ca, y1 = y + r * sa, x2 = x + r * Math.cos(b), y2 = y + r * Math.sin(b);
      bx((x1 + x2) / 2, (y1 + y2) / 2, d, 1, Math.hypot(x2 - x1, y2 - y1) + .4, 1, 2, [0, .9, 1], 1, -Math.atan2(x2 - x1, y2 - y1));
      if (i % 2 === 0) bx(x + r * ca / 2, y + r * sa / 2, d, .3, r, .3, 2, [.6, .1, .8], 1, -Math.atan2(ca, sa));
      bx(x + (r + 2) * ca, y + (r + 2) * sa, d, 2, 2.6, 2, 2, [1, .3, .9]);
    }
    bx(x - 9, y / 2 - 2, d, 1.6, y + 6, 1.6, 2, [.4, .2, .9], 1, -.45); bx(x + 9, y / 2 - 2, d, 1.6, y + 6, 1.6, 2, [.4, .2, .9], 1, .45);
  }

  function award(n) { G.score += Math.round(n); }
  function mult() { return Math.min(9, 1 + Math.floor(G.combo / 2)); }
  function hurt(x, y, d) {
    if (G.inv > 0 || G.dying) return false;
    if (G.shield > 0) { G.shield = 0; G.inv = 1.2; fx('shieldhit', x, y, d); return true; }
    if (G.god) { G.inv = .6; return true; }
    G.hull--; G.inv = 2.2; G.combo = 0; G.boosting = false; G.v *= .72;
    fx('hit', x, y, d);
    if (G.hull <= 0) { G.dying = 1.7; G.dead = true; fx('die', G.x, G.y, G.D); }
    return true;
  }
  function nearMiss(x, y, d) {
    if (G.nearCd > 0 || G.dying || G.inv > 0) return;
    G.nearCd = .6; G.near++; G.boost = Math.min(1, G.boost + .16); award(150 * mult());
    fx('near', x, y, d);
  }

  function step() {
    var g = G, i, o, k, dx, dy;
    g.t += DT; g.px = g.x; g.py = g.y; g.pD = g.D;
    if (g.over) { g.v += (16 - g.v) * DT; g.D += g.v * DT; return tidy(); }
    if (g.dying) {
      g.dying -= DT; g.v *= .985; g.vy -= 14 * DT; g.D += g.v * DT;
      g.x += g.vx * DT; g.y = Math.max(.4, g.y + g.vy * DT);
      if (g.dying <= 0) { g.dying = 0; g.over = true; fx('over'); }
      return tidy();
    }
    var want;
    if (g.auto) {
      var p = route(g.D + g.v * .3);
      g.tx = p.x; g.ty = p.y;
      want = g.t % 13 > 9.500 && g.boost > .05;
    } else {
      /* keys push the aim point; the jet is on a spring to it, and the aim
         may only lead by so much, or letting go would overshoot */
      dx = clamp(inp.r - inp.l + inp.gx, -1, 1); dy = clamp(inp.u - inp.d + inp.gy, -1, 1);
      if (dx) g.tx = clamp(clamp(g.tx + dx * 34 * DT, g.x - 5, g.x + 5), -XMAX, XMAX);
      if (dy) g.ty = clamp(clamp(g.ty + dy * 26 * DT, g.y - 4, g.y + 4), YMIN, YMAX);
      want = inp.boost || inp.mb;
    }
    if (want && (g.boosting ? g.boost > 0 : g.boost > .12)) { if (!g.boosting) { g.boosting = true; fx('boost'); } }
    else g.boosting = false;
    if (g.boosting) g.boost = Math.max(0, g.boost - .34 * DT); else g.boost = Math.min(1, g.boost + .012 * DT);
    var cruise = 56 + 52 * (1 - Math.exp(-g.t / 105)) + Math.min(24, g.t * .02), goal = cruise * (g.boosting ? 1.5 : 1);
    if (g.attract) goal = g.boosting ? 100 : 68;
    g.v += (goal - g.v) * Math.min(1, DT * (g.boosting ? 4 : 1.8));
    g.vx += ((g.tx - g.x) * 58 - g.vx * 13.500) * DT; g.vy += ((g.ty - g.y) * 58 - g.vy * 13.500) * DT;
    g.vx = clamp(g.vx, -42, 42); g.vy = clamp(g.vy, -34, 34);
    g.x += g.vx * DT; g.y += g.vy * DT; g.D += g.v * DT;
    g.inv = Math.max(0, g.inv - DT); g.shield = Math.max(0, g.shield - DT); g.nearCd = Math.max(0, g.nearCd - DT);
    award(0); g.score += g.v * DT * (g.boosting ? 1 : .5);

    /* The hitbox is a good deal smaller than the wings. Players forgive
       a game for being generous and never for the opposite. */
    for (i = 0; i < g.box.length; i++) {
      o = g.box[i];
      if (!o.solid || o.passed) continue;
      if (o.d - o.l / 2 - 1.2 > g.D) continue;
      if (o.d + o.l / 2 + 1.2 < g.D) {
        o.passed = true;
        if (!o.hit) { k = Math.max(Math.abs(g.x - o.x) - o.w / 2 - 1.1, Math.abs(g.y - o.y) - o.h / 2 - .4); if (k < 1.5) nearMiss(o.x + clamp(g.x - o.x, -o.w / 2, o.w / 2), o.y + clamp(g.y - o.y, -o.h / 2, o.h / 2), o.d); }
        continue;
      }
      if (!o.hit && Math.abs(g.x - o.x) < o.w / 2 + 1.1 && Math.abs(g.y - o.y) < o.h / 2 + .4) { o.hit = true; hurt(g.x, g.y, g.D); }
    }
    for (i = 0; i < g.drone.length; i++) {
      o = g.drone[i];
      o.x = o.x0 + Math.sin(g.t * o.w + o.ph) * o.a; o.y = o.y0 + Math.sin(g.t * o.w * 1.7 + o.ph) * .7;
      if (o.dead || o.passed) continue;
      if (o.d < g.D - 2) { o.passed = true; k = Math.hypot(g.x - o.x, g.y - o.y); if (k < 4) nearMiss(o.x, o.y, o.d); continue; }
      if (Math.abs(o.d - g.D) < 2 && Math.abs(g.x - o.x) < 2.3 && Math.abs(g.y - o.y) < 1.6) {
        o.dead = true;
        /* boost turns the hunted into the hunter; it is why you save meter */
        if (g.boosting || g.shield > 0) { award(300 * mult()); fx('smash', o.x, o.y, o.d); }
        else { fx('dronehit', o.x, o.y, o.d); hurt(o.x, o.y, o.d); }
      }
    }
    for (i = 0; i < g.bolt.length; i++) {
      o = g.bolt[i];
      if (!o.on && o.d - g.D < g.v * 1.7) { o.on = 1; fx('strike', o.x, 10, o.d); }
      if (o.passed) continue;
      if (o.d < g.D - 1.500) { o.passed = true; k = Math.abs(g.x - o.x); if (!o.hit && k < 3) nearMiss(o.x, g.y, o.d); continue; }
      if (!o.hit && Math.abs(o.d - g.D) < 1.500 && Math.abs(g.x - o.x) < 1.700) { o.hit = true; hurt(o.x, g.y, o.d); }
    }
    for (i = 0; i < g.ring.length; i++) {
      o = g.ring[i];
      if (o.got) { o.got += DT; continue; }
      if (o.miss || o.d > g.D) continue;
      if (Math.hypot(g.x - o.x, g.y - o.y) < 3.900) {
        o.got = DT; g.rings++; g.combo++; g.bestChain = Math.max(g.bestChain, g.combo);
        g.boost = Math.min(1, g.boost + .09); award(100 * mult());
        fx('ring', o.x, o.y, o.d);
      } else { o.miss = true; if (g.combo > 1) fx('drop', g.x, g.y, g.D); g.combo = 0; }
    }
    for (i = 0; i < g.hand.length; i++) {
      o = g.hand[i];
      if (o.k > 1 || o.got) continue;
      if (Math.abs(o.d - g.D) < 2.4 && Math.hypot(g.x - o.x, g.y - o.y) < 3.2) {
        o.got = true;
        if (o.k === 1) { g.shield = 8; award(500); fx('shield', o.x, o.y, o.d); }
        else { g.hands++; g.boost = Math.min(1, g.boost + .05); award(250 * mult()); fx('hand', o.x, o.y, o.d); }
      }
    }
    if (g.D >= g.sec[g.secI].d1) {
      g.secI++; g.ports++;
      if (g.hull < 3) { g.hull++; g.patched = true; } else g.patched = false;
      award(1000); moreSectors(); fx('port', g.x, g.y, g.D);
    }
    generate(); tidy();
  }
  /* drop what is behind the camera; order-preserving, no per-step garbage */
  function sweep(a, back) { var j = 0; for (var i = 0; i < a.length; i++) if (a[i].d > G.D - back) a[j++] = a[i]; var ch = j !== a.length; a.length = j; return ch; }
  var tidyN = 0;
  function tidy() {
    if (++tidyN % 20) return;
    if (sweep(G.box, 44)) G.boxRev++;
    sweep(G.ring, 24); sweep(G.hand, 40); sweep(G.drone, 24); sweep(G.bolt, 24);
    while (G.way.length > 6 && G.way[2].d < G.D - 60) G.way.shift();
    if (G.over) { while (G.nextChunk < G.D + VIEW) { chunk(G.nextChunk); G.nextChunk += 26; } if (G.D >= G.sec[G.secI].d1) { G.secI++; moreSectors(); } }
  }

  /* ============================================================
     VIEW — shaders. Colours are display-referred; >1 blooms.
     World space: x right, y up, z = -(distance - jet distance).
     ============================================================ */
  /* The whole world droops away and sways, so the horizon reveals things
     and the straight corridor reads as a road that turns. Collisions
     happen at z=0 where the bend is zero, so it can never lie. */
  var BEND = 'uniform mat4 uVP;uniform vec2 uBend;uniform float uD,uT;vec3 bend(vec3 p){float z=max(0.,-p.z);z*=z;p.y-=z*uBend.y;p.x+=z*uBend.x;return p;}';
  /* Sky without its furniture: also the fog colour and the reflection
     colour, which is why horizon, haze and water always agree. */
  var SKY = [
    'uniform vec3 uTop,uMid,uHor,uGlow,uSunA,uSunB,uSun,uCam;uniform vec4 uFlash;uniform float uFog;',
    'vec3 skyBase(vec3 d){float e=max(d.y+.05,0.);vec3 c=mix(uHor,uMid,smoothstep(0.,.27,e));c=mix(c,uTop,smoothstep(.14,.72,e));',
    'float s=max(dot(d,uSun),0.);c+=uGlow*(pow(s,7.)*.22+pow(s,48.)*.4);',
    'c+=vec3(.62,.55,1.)*uFlash.w*pow(max(dot(d,normalize(uFlash.xyz)),0.),5.);return c;}',
    'vec3 fog(vec3 c,vec3 w){vec3 r=w-uCam;float z=length(r);float f=1.-exp(-pow(z*uFog,1.7));return mix(c,skyBase(r/z),f);}',
    ''
  ].join('\n');

  var SKY_VS = 'out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,1.,1.);}';
  var SKY_FS = [
    'in vec2 v;out vec4 o;uniform vec3 uR,uU,uF;uniform vec2 uTan;uniform float uT,uD,uBeat;uniform vec4 uP1,uP2;', /* r,stars,cloud,aurora | stripes,mount,skyline,yaw */
    'float disc(vec2 q,float r,float w){return smoothstep(r+w,r-w,length(q));}',
    'void main(){vec2 n=v*2.-1.;vec3 d=normalize(uF+uR*n.x*uTan.x+uU*n.y*uTan.y);vec3 c=skyBase(d);',
    'float e=d.y+.05,az=atan(d.x,-d.z)-uP2.w;',
    /* stars: one jittered point per cell */
    'if(uP1.y>.01){vec2 p=vec2(az,d.y)*46.;vec2 i=floor(p);float h=hash2(i);vec2 f=fract(p)-.5-(vec2(hash2(i+7.),hash2(i+13.))-.5)*.7;float s=smoothstep(.09,.0,length(f))*step(.72,h);',
    'c+=mix(vec3(1.,.8,1.),vec3(.6,1.,1.),hash2(i+3.))*s*uP1.y*(.6+.4*sin(uT*2.+h*40.))*smoothstep(.05,.3,e)*1.5;}',
    /* aurora: two slow curtains with vertical striation */
    'if(uP1.w>.01){for(int k=0;k<2;k++){float q=float(k);float b=.3+q*.14+.09*sin(az*2.3+uT*.12+q*2.)+.05*vnoise(vec2(az*4.+q*9.,uT*.15));float g=e-b;',
    'float a=smoothstep(-.015,.03,g)*exp(-max(g,0.)*8.)*(.45+.55*vnoise(vec2(az*34.+q*5.,uT*.5)));c+=mix(vec3(0.,1.,.72),vec3(.75,.1,1.),clamp(g*4.,0.,1.))*a*uP1.w*.62;}}',
    /* sun / moon */
    'if(uP1.x>.004){vec3 rt=normalize(cross(vec3(0,1,0),-uSun)),up=cross(-uSun,rt);vec2 q=vec2(dot(d,rt),dot(d,up));float r=uP1.x,w=fwidth(q.y)*1.2;',
    'float y=q.y/r;float m=disc(q,r,w)*step(0.,dot(d,uSun));',
    'float st=fract(-y*4.6+uT*.09),gw=clamp(.42-y*.42,0.,.62)*step(y,.42);m*=mix(1.,smoothstep(gw-.05,gw+.03,st),uP2.x);',
    'vec3 sc=mix(uSunB,uSunA,smoothstep(-.75,.65,y))*(1.35+.12*uBeat);c=mix(c,sc,m);',
    'c+=mix(uSunB,uSunA,.4)*exp(-max(length(q)-r,0.)*9./(r+.12))*.2;}',
    /* clouds: planar projection, lit from the glow side */
    'if(uP1.z>.01&&e>.045){vec2 p=vec2(d.x,d.z)/(e+.12)*1.15+vec2(uT*.012,-uD*.00045);float a=fbm(p*vec2(1.,1.9)),b=fbm(p*vec2(1.,1.9)+uSun.xz*.22+3.*a*.2);',
    'float k=smoothstep(.72-uP1.z*.34,.98-uP1.z*.22,a+.08);vec3 cc=mix(uMid*.45+uTop*.4,uHor*.9+uGlow*.35,clamp((a-b)*3.+.28,0.,1.));',
    'cc+=vec3(.7,.6,1.)*uFlash.w*pow(max(dot(d,normalize(uFlash.xyz)),0.),12.)*a*1.6;c=mix(c,cc,k*smoothstep(.045,.24,e)*.88);}',
    /* painted distance: mountains, then a skyline in front with its lights on */
    'float hz=e-.012;if(hz<.2){float mo=uP2.y*(.03+.13*fbm(vec2(az*3.4+4.,1.)));if(hz<mo){float q=hz/max(mo,.001);c=mix(uHor*.72+uMid*.2,uMid*.62+uTop*.3,q);}',
    'if(uP2.z>.01){for(int k=0;k<2;k++){float q=float(k),cs=q<.5?52.:34.;float u=az*cs+q*31.;float i=floor(u),h=hash(i*1.7+q*9.);float ht=uP2.z*(.018+.085*h*h*h+q*.004)*smoothstep(.02,.16,abs(az+uP2.w)+.02);',
    'if(hz<ht&&fract(u)<.93){c=mix(uHor*.62,uMid*.5,.35+.65*q);vec2 g=vec2(fract(u)*5.,hz*(q<.5?300.:240.));float l=step(.62,hash2(floor(g)+i*3.1))*step(.25,fract(g.x))*step(.3,fract(g.y));',
    'c+=mix(vec3(1.,.55,.9),vec3(.4,1.,1.),step(.5,hash(i+4.)))*l*(.45+.4*q);}}}}',
    'o=vec4(c,0.);}'
  ].join('\n');

  var GROUND_VS = [
    'in vec2 a;uniform vec4 uGA,uGB;uniform float uEdge;out vec3 w,vb;out vec4 vg;out float vk;',
    'float relief(vec2 p,vec4 g){float s=p.x<0.?-1.:1.;float ax=abs(p.x)+(vnoise(vec2(p.y*.021,s*5.))-.5)*16.;',
    'float m=smoothstep(27.,128.,ax);float r=1.-abs(vnoise(p*.017+s*9.)*2.-1.),q=vnoise(p*.058+3.);float far=smoothstep(110.,330.,ax);',
    'float h=m*(9.+64.*r*r+26.*q*m)*g.x+far*70.*r*g.x;if(g.y>0.)h=min(h,g.y*(.86+.3*far)+q*4.);',
    'h=mix(h,m*(16.+30.*q+26.*r)*g.x*1.5,g.w);return h+smoothstep(27.,31.,ax)*1.6*min(g.x*2.,1.);}',
    'void main(){float z0=floor(uD/8.)*8.;float d=z0+a.y;vec2 p=vec2(a.x,d);float k=smoothstep(-34.,34.,d-uD-uEdge);',
    'float h=mix(relief(p,uGA),relief(p,uGB),k);vg=mix(uGA,uGB,k);vk=k;w=vec3(a.x,h,d);vec3 q=vec3(a.x,h,-(d-uD));vb=bend(q);gl_Position=uVP*vec4(vb,1.);}'
  ].join('\n');
  var GROUND_FS = [
    'in vec3 w,vb;in vec4 vg;in float vk;out vec4 o;uniform float uD,uT,uBeat,uRain;uniform vec3 uLine,uJet;uniform vec4 uP1;',
    'float ln(float x,float w0){float f=fwidth(x);float g=abs(fract(x-.5)-.5);return (1.-smoothstep(w0,w0+f*1.4,g))*clamp(w0*3./f+.12,0.,1.);}',
    'void main(){vec3 V=vb-uCam;float z=length(V);V/=z;float near=exp(-z*.012);vec3 c;float a=0.;',
    'if(w.y>.35){',                                                           /* land: flat facets, contour grid */
      'vec3 n=normalize(cross(dFdx(vb),dFdy(vb)));n*=sign(n.y+1e-5);float l=max(dot(n,normalize(vec3(uSun.x*2.,.55,-.6))),0.);',
      'float hi=clamp(w.y/80.,0.,1.);vec3 b=mix(uTop*.55+vec3(.02,0.,.05),uMid*.6,l*.8+hi*.25);b+=(uHor*.3+uGlow*.16)*pow(l,3.);',
      'b=mix(b,b*vec3(.35,.9,.95)+vec3(0.,.05,.06)*l,vg.w);',
      'float g=max(ln(w.x/8.,.012),ln(w.z/8.,.012));b+=uLine*g*(.5+.9*near+.25*uBeat)*mix(1.,.6,vg.w);',
      'b+=uLine*smoothstep(1.6,.35,w.y)*1.1;c=b;',
    '}else{',
      'float st=smoothstep(.45,.55,vg.z);vec2 p=vec2(w.x,-w.z);',
      /* swell as summed slopes; it flattens with distance or it aliases to noise */
      'vec2 s=vec2(0.);float t=uT;s+=vec2(.8,.6)*cos(dot(p,vec2(.21,.16))+t*1.3)*.34;s+=vec2(-.5,.86)*cos(dot(p,vec2(-.24,.43))+t*1.9)*.36;s+=vec2(.2,.98)*cos(dot(p,vec2(.13,.92))+t*2.6+2.*vnoise(p*.12))*.38;',
      's+=(vec2(vnoise(p*1.1+t),vnoise(p*1.1+40.-t))-.5)*1.2*near;s*=mix(.21,.035,st)*(.25+.75*near);',
      'vec3 n=normalize(vec3(-s.x,1.,-s.y));vec3 r=reflect(V,n);r.y=abs(r.y);float f=.06+.94*pow(1.-clamp(-dot(V,n),0.,1.),4.);',
      'vec3 rf=skyBase(r);',
      /* the sun road: a wide column broken into glints */
      'vec2 q=vec2(r.x/max(-r.z,.05)-uSun.x/max(-uSun.z,.05),(r.y-uSun.y)*.42);float rd=uP1.x+.02;float col=exp(-dot(q,q)/(rd*rd*.55))*step(.01,uP1.x);',
      'float gl=smoothstep(.42,.75,vnoise(vec2(p.x*.55,p.y*.16/(1.+z*.006))+vec2(0.,t*1.4)));rf+=mix(uSunB,uSunA,.55)*col*(.45+1.1*gl);',
      'vec3 deep=uTop*.7+uMid*.16;vec3 wa=mix(deep,rf,clamp(f*1.05+.1,0.,1.));',
      'wa+=uLine*max(ln(w.x/8.,.01),ln(w.z/16.,.012))*(.42*near+.05);',      /* chart grid: gives water a speed */
      'wa+=vec3(.8,.9,1.)*smoothstep(.86,1.,s.y/.21*.8+vnoise(p*.35)*.55)*near*.35;',
      'if(st>0.){',                                                           /* wet asphalt */
        'vec3 as=mix(uTop*.35+vec3(.012,.0,.03),rf,f*.75+.03);float ax=abs(w.x);',
        'as+=uLine*(smoothstep(.34,.1,abs(ax-20.5))*1.8+smoothstep(.2,.05,abs(ax-7.))*step(.45,fract(w.z/14.))*1.1*near);',
        'as+=vec3(1.,.8,.2)*smoothstep(.2,.05,abs(ax-.45))*.9*near;as+=uLine*.35*ln(w.z/104.,.006)*near;',
        /* traffic: gold ahead of you on one side, cyan coming the other way */
        'for(int k=0;k<2;k++){float lx=k==0?3.6:11.5,sp=k==0?26.:17.;float sd=sign(w.x),ph=fract((w.z+(sd>0.?-1.:1.)*uT*sp)/(k==0?46.:62.)+hash(sd*3.+float(k)));float dx=abs(ax-lx);',
        'float m=exp(-dx*dx*1.6)*smoothstep(0.,.02,ph)*exp(-ph*9.);as+=(sd>0.?vec3(1.,.72,.2):vec3(.4,.95,1.))*m*(1.3*near+.35);}',
        'as+=(uSunB+uLine)*.1*uRain*smoothstep(.93,1.,vnoise(p*1.7+floor(uT*9.)*3.7))*near*3.;',
        'if(ax>21.)as=mix(as,uTop*.4,.7);wa=mix(wa,as,st);a=mix(.0,.2,st);}',
      /* wake: the closer you skim, the more the water notices */
      'float lo=smoothstep(6.5,1.5,uJet.y),bk=vb.z+1.;if(bk>0.&&lo>0.){float wd=.7+bk*.26;float x=abs(w.x-uJet.x);wa+=vec3(.75,.95,1.)*lo*(1.-st*.6)*smoothstep(.5,.0,abs(x-wd))*exp(-bk*.07)*1.1;}',
      'a+=(1.-st)*(.12+.3*f);c=wa;',
    '}',
    'o=vec4(fog(c,vb),a);}'
  ].join('\n');

  /* Boxes: all buildings, landmarks and hazards. taper pinches the top so
     one primitive gives spires, pyramids, sails and shells. */
  var BOX_VS = [
    'in vec3 pos,nrm;in vec4 iA,iB,iC,iD;uniform float uMir;out vec3 vL,vN,vb,vC;flat out vec3 vS;flat out vec2 vM;',
    'void main(){vec3 p=pos*iB.xyz;p.xz*=mix(1.,iC.w,pos.y+.5);vL=vec3(pos*iB.xyz);vS=iB.xyz;vC=iC.rgb;vM=vec2(iB.w,iD.x);',
    'float c=cos(iA.w),s=sin(iA.w);p.xy=mat2(c,s,-s,c)*p.xy;vN=nrm;p+=vec3(iA.x,iA.y,-(iA.z-uD));p.y*=uMir;vb=bend(p);gl_Position=uVP*vec4(vb,1.);}'
  ].join('\n');
  var BOX_FS = [
    'in vec3 vL,vN,vb,vC;flat in vec3 vS;flat in vec2 vM;out vec4 o;uniform float uT,uMir,uBeat,uJz,uFlashK;uniform vec3 uLine;',
    'void main(){',
    /* anything between the lens and the jet dissolves instead of blocking the view */
    'if(vb.z>1.5){float q=(vb.z-1.5)/(uJz-5.);if(hash2(floor(gl_FragCoord.xy/2.))<q)discard;}',
    'if(uMir<0.&&vL.y<-vS.y*.5-.01)discard;',
    'vec3 an=abs(vN);vec2 f,hs;if(an.x>.5){f=vL.zy;hs=vS.zy;}else if(an.y>.5){f=vL.xz;hs=vS.xz;}else{f=vL.xy;hs=vS.xy;}hs*=.5;',
    'float dist=length(vb-uCam),px=dist*.0016;vec2 ed=hs-abs(f);float e=min(ed.x,ed.y);vec3 c;int m=int(vM.x+.5);',
    'float side=an.x>.5?.5+.5*sign(vN.x*uSun.x-vb.x*.02):.35;vec3 body=uTop*.42+uMid*.16*side+vec3(.012,0.,.03);',
    'if(uMir<0.)f.x+=sin(vb.y*1.7+uT*3.)*.35;',
    'if(m==0){',
      'c=body;if(an.y<.5){vec2 g=vec2(1.7,2.7);if(vM.y>.6)g=vec2(3.6,1.9);vec2 u=f/g+vec2(.5,0.);vec2 id=floor(u),q=fract(u);float fw=max(fwidth(u.x),fwidth(u.y));float dt=clamp(1.6-fw*2.2,0.,1.);',
      'float h=hash2(id+floor(vM.y*97.));float on=step(.56,h);float win=smoothstep(.1,.18,q.x)*smoothstep(.9,.82,q.x)*smoothstep(.18,.26,q.y)*smoothstep(.86,.78,q.y);',
      'vec3 wc=mix(vC,h>.84?vec3(1.,.86,.5):vC*.7+vec3(.3,.22,.4),step(.7,h));c+=mix(vC*.1,wc*on*win*(.55+.75*h),dt);',
      'c+=vC*smoothstep(.9,0.,ed.x)*.05;}',
      'c+=vC*(1.-smoothstep(.12+px,.24+px*2.,e))*(an.y>.5?1.5:.75);',
    '}else if(m==1){',                                                        /* HAZARD. Red, striped, unmistakable */
      'c=vec3(.13,.005,.04)+vC*.08;float s=fract((f.x+f.y)*.22-uT*.55);float band=smoothstep(.0,.06,s)*smoothstep(.5,.44,s);c+=vec3(1.,.05,.16)*band*.55*(an.y>.5?.4:1.);',
      'c+=vec3(1.,.13,.2)*(1.-smoothstep(.2+px,.4+px*2.5,e))*2.3;',
    '}else if(m==2){c=vC*1.75*(.92+.16*uBeat);',
    '}else if(m==3){',                                                        /* neon signage in no particular language */
      'vec2 u=vec2(f.x/hs.x*.5+.5,f.y/2.4);vec2 id=floor(u);vec2 q=fract(u);q.x=u.x;float bl=step(.12,fract(sin(id.y*7.3+vM.y*50.)*9.+uT*.23));c=vC*.1+vec3(.02,0.,.05);',
      'vec2 g=floor(q*vec2(5.,5.));float on=step(.42,hash2(g+id.y*7.+floor(vM.y*91.)))*step(.5,g.x)*step(g.x,3.5)*step(.5,g.y)*step(g.y,3.5);if(an.y<.5)c+=mix(vC,vec3(1.),.25)*on*bl*1.35;',
      'c+=vC*(1.-smoothstep(.12+px,.24+px*2.,e))*1.7;',
    '}else if(m==4){',                                                        /* landmark: floodlit from its feet */
      'float h=f.y/max(hs.y*2.,.1)+.5;c=body+vC*(.12+.5*exp(-h*2.6))*(an.y>.5?.35:.55+.45*side);vec2 u=f/vec2(1.5,2.6);float fw=max(fwidth(u.x),fwidth(u.y));',
      'if(an.y<.5)c+=vC*step(.58,hash2(floor(u)+vM.y*31.))*smoothstep(.2,.3,fract(u.x))*smoothstep(.25,.35,fract(u.y))*clamp(1.4-fw*2.,0.,1.)*.6;',
      'c+=vC*(1.-smoothstep(.1+px,.2+px*2.,e))*1.15;',
    '}else c=body+vC*.45*max(vN.y,0.)+uLine*(1.-smoothstep(.1+px,.25+px*2.,e))*.8;',
    'c+=vec3(.5,.45,.9)*uFlashK*.14;',
    'c=fog(c,vb);o=vec4(c*(uMir<0.?.8:1.),uMir<0.?.72:0.);}'
  ].join('\n');

  /* Everything modelled: rings, briefcases, drones, palms, the shield orb */
  var MOD_VS = [
    'in vec3 pos,nrm;in vec4 col;in vec4 iA,iB,iC;uniform float uMir;out vec3 vN,vb;out vec4 vC,vI;',
    'void main(){vec3 p=pos*iB.x,n=nrm;float c=cos(iB.y),s=sin(iB.y);mat2 r=mat2(c,s,-s,c);p.xy=r*p.xy;n.xy=r*n.xy;c=cos(iA.w);s=sin(iA.w);r=mat2(c,-s,s,c);p.xz=r*p.xz;n.xz=r*n.xz;',
    'vN=n;vC=col;vI=vec4(iC.rgb,iB.z);p+=vec3(iA.x,iA.y,-(iA.z-uD));p.y*=uMir;vb=bend(p);gl_Position=uVP*vec4(vb,1.);}'
  ].join('\n');
  var MOD_FS = [
    'in vec3 vN,vb;in vec4 vC,vI;out vec4 o;uniform float uMir,uJz;',
    'void main(){float h=hash2(floor(gl_FragCoord.xy/2.));if(h>vI.a)discard;if(vb.z>1.5&&h<(vb.z-1.5)/(uJz-6.))discard;vec3 n=normalize(vN),V=normalize(vb-uCam);if(dot(n,V)>0.)n=-n;',
    'vec3 a=vC.rgb*vI.rgb;float l=max(dot(n,normalize(vec3(uSun.x,.7,-.35))),0.);vec3 lit=a*(.2+.5*l)*(uHor*.6+.55)+skyBase(reflect(V,n))*.12+uGlow*pow(max(1.-abs(dot(n,V)),0.),3.)*.35;',
    'vec3 c=mix(lit,a*2.,vC.a);o=vec4(fog(c,vb)*(uMir<0.?.8:1.),uMir<0.?.72:0.);}'
  ].join('\n');

  var JET_VS = [
    'in vec3 pos,nrm;in vec4 col;in vec3 bar;uniform mat4 uM;uniform float uMir;out vec3 vN,vb,vB,vP;out vec4 vC;',
    'void main(){vP=pos;vB=bar;vC=col;vN=mat3(uM)*nrm;vec4 p=uM*vec4(pos,1.);p.y*=uMir;vb=p.xyz;gl_Position=uVP*vec4(vb,1.);}'
  ].join('\n');
  var JET_FS = [
    'in vec3 vN,vb,vB,vP;in vec4 vC;out vec4 o;uniform float uT,uMir,uInv,uBoost,uBeat;',
    'void main(){vec3 n=normalize(vN),V=normalize(vb-uCam);if(dot(n,V)>0.)n=-n;vec3 r=reflect(V,n);vec3 e=skyBase(r);',
    /* chrome trick: a hard horizon line inside the reflection */
    'e=mix(uTop*.5,e*1.05,smoothstep(-.06,.06,r.y));e+=vec3(1.,.95,1.)*pow(max(dot(r,normalize(vec3(uSun.x+.3,.8,.5))),0.),24.)*.9;',
    'float fr=pow(max(1.-abs(dot(n,V)),0.),3.);float l=.35+.65*max(n.y,0.);vec3 c=vC.rgb*l*mix(vec3(.5,.62,.95),uHor+.15,.18)*.9+e*(.09+.42*fr);c=mix(c,vC.rgb*2.2,vC.a);',
    'vec3 d=fwidth(vB);vec3 g=smoothstep(d*.7,d*2.,vB);float ed=1.-min(g.x,min(g.y,g.z));vec3 ec=mix(vec3(0.,.95,1.),vec3(.45,.75,1.),smoothstep(-1.5,2.6,vP.z));',
    'c+=ec*ed*(1.25+.5*uBeat+uBoost*.8);',
    'c=mix(c,vec3(1.,.12,.22)*(.5+ed*2.),uInv*(.5+.5*sin(uT*12.))*.8);o=vec4(c*(uMir<0.?.75:1.),uMir<0.?.8:0.);}'
  ].join('\n');

  /* Additive sprites: glows, sparks, shock rings, reticles, rain, speed lines */
  var SPR_VS = [
    'in vec2 c;in vec4 iA,iB,iC;out vec2 q;out vec4 vC;flat out float k;uniform vec3 uR,uU,uCam;uniform float uMir;',
    'void main(){q=c;vC=iB;k=iC.w;vec3 p=vec3(iA.xyz);vec3 v=iC.xyz;float l=length(v);vec3 ax,sd;if(l>.01){ax=v;sd=normalize(cross(v,p-uCam))*iA.w;}else{ax=uU*iA.w;sd=uR*iA.w;}',
    'p=bend(p);gl_Position=uVP*vec4(p+ax*c.y+sd*c.x,1.);}'
  ].join('\n');
  var SPR_FS = [
    'in vec2 q;in vec4 vC;flat in float k;out vec4 o;',
    'void main(){float r=length(q),a;if(k<.5){a=pow(max(1.-r,0.),2.4);}else if(k<1.5){a=pow(max(1.-abs(q.x),0.),2.)*smoothstep(1.,.2,abs(q.y));}else if(k<2.5){a=step(max(abs(q.x),abs(q.y)),.6);}',
    'else if(k<3.5){a=smoothstep(.16,0.,abs(r-.82))+.12*step(r,.82);}else{float m=max(abs(q.x),abs(q.y));a=smoothstep(.1,.02,abs(m-.88))*step(.42,min(abs(q.x),abs(q.y))+.001+step(.42,min(abs(q.x),abs(q.y))));}',
    'o=vec4(vC.rgb*vC.a*a,0.);}'
  ].join('\n');
  var STR_VS = [
    'in vec2 c;in vec4 rnd;uniform vec3 uCam;uniform vec4 uS;uniform float uAsp;out vec2 q;out float al;', /* mode, length, alpha, radius */
    'void main(){q=c;vec3 p,v;float w;if(uS.x<.5){float a=rnd.x*6.2832,r=4.+rnd.y*uS.w;p=vec3(cos(a)*r+uCam.x*.6,sin(a)*r*.7+uCam.y,-(170.*fract(rnd.z-uD/170.))+12.);v=vec3(0.,0.,uS.y*(.5+rnd.w));w=.035+.03*rnd.w;if(p.y<.2)p.y=.2+rnd.y;}',
    'else{p=vec3((rnd.x-.5)*70.+uCam.x,34.*fract(rnd.y-uT*1.5),-(90.*fract(rnd.z-uD/90.))+12.);v=vec3(.25,-1.1,.5);w=.018;}',
    'al=uS.z*smoothstep(-165.,-60.,p.z);vec3 sd=normalize(cross(v,p-uCam))*w*(1.+length(p-uCam)*.03);p=bend(p);gl_Position=uVP*vec4(p+v*c.y+sd*c.x,1.);}'
  ].join('\n');
  var STR_FS = 'in vec2 q;in float al;out vec4 o;uniform vec3 uCol;void main(){o=vec4(uCol*al*(1.-abs(q.x))*smoothstep(1.,.3,abs(q.y)),0.);}';
  var BOLT_VS = [
    'in vec2 c;in vec4 iA;uniform vec3 uCam;out vec2 q;out float on;',
    'float j(float s,float k){return (vnoise(vec2(s*k+iA.z*3.,floor(uT*11.)*.7+iA.z))-.5);}',
    'void main(){on=iA.w;float s=c.x;q=vec2(c.y,s);float amp=on>.5?1.:.0;float x=iA.x+amp*(j(s,5.)*3.4+j(s,17.)*1.5)*smoothstep(0.,.06,s);float w=on>.5?1.5:.22;vec3 p=vec3(x+c.y*w,s*62.,-(iA.y-uD));gl_Position=uVP*vec4(bend(p),1.);}'
  ].join('\n');
  var BOLT_FS = 'in vec2 q;in float on;out vec4 o;uniform float uT;void main(){float a=min(abs(q.x),1.);vec3 c=on>.5?vec3(1.,.95,1.)*smoothstep(.14,.04,a)*2.6+vec3(1.,.1,.34)*pow(1.-a,2.6)*1.25:vec3(1.,.1,.22)*(1.-a)*step(.5,fract(q.y*22.-uT*1.6))*.8;o=vec4(c*smoothstep(1.,.7,q.y),0.);}';
  var FLAME_VS = 'in vec3 pos;uniform mat4 uM;uniform vec4 uE;uniform float uMir;out vec3 q;void main(){q=pos;vec3 p=vec3(pos.xy*uE.y+vec2(uE.x,.02),2.35+pos.z*uE.z);vec4 w=uM*vec4(p,1.);w.y*=uMir;gl_Position=uVP*w;}';
  var FLAME_FS = 'in vec3 q;out vec4 o;uniform float uT,uBoost;void main(){float f=clamp(1.-q.z,0.,1.);float n=vnoise(vec2(q.z*7.-uT*26.,q.x*4.));float dia=.6+.4*sin(q.z*24.-uT*4.);vec3 c=mix(vec3(1.,.08,.95),mix(vec3(1.,.85,1.),vec3(.4,1.,1.),uBoost),pow(f,1.6));o=vec4(c*pow(f,1.3)*(.55+.6*n)*mix(1.,dia,.5)*(1.1+uBoost*.6),0.);}';
  var TRAIL_VS = 'in vec3 pos;in vec4 col;out vec4 vC;void main(){vC=col;gl_Position=uVP*vec4(pos,1.);}';
  var TRAIL_FS = 'in vec4 vC;out vec4 o;void main(){o=vec4(vC.rgb*vC.a,0.);}';

  /* ---------- geometry ---------- */
  function Builder() { this.p = []; this.n = []; this.c = []; this.b = []; }
  /* convex polygon -> fan. Internal fan edges are masked out of the
     barycentrics so only real silhouettes get a neon line. */
  Builder.prototype.poly = function (v, rgb, em, noEdge) {
    var a = v[0], N = M.norm(M.cross([v[1][0] - a[0], v[1][1] - a[1], v[1][2] - a[2]], [v[2][0] - a[0], v[2][1] - a[1], v[2][2] - a[2]]));
    for (var i = 1; i < v.length - 1; i++) {
      var e = [noEdge ? 1 : 0, noEdge || i + 1 !== v.length - 1 ? 1 : 0, noEdge || i !== 1 ? 1 : 0], t = [v[0], v[i], v[i + 1]];
      for (var k = 0; k < 3; k++) {
        this.p.push(t[k][0], t[k][1], t[k][2]); this.n.push(N[0], N[1], N[2]); this.c.push(rgb[0], rgb[1], rgb[2], em || 0);
        this.b.push((k === 0 ? 1 : 0) + e[0], (k === 1 ? 1 : 0) + e[1], (k === 2 ? 1 : 0) + e[2]);
      }
    }
    return this;
  };
  Builder.prototype.box = function (x, y, z, w, h, l, rgb, em) {
    var X = [x - w / 2, x + w / 2], Y = [y - h / 2, y + h / 2], Z = [z - l / 2, z + l / 2], s = this;
    [[[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
      [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]].forEach(function (f) {
      s.poly(f.map(function (q) { return [X[q[0]], Y[q[1]], Z[q[2]]]; }), rgb, em);
    });
    return this;
  };
  Builder.prototype.attrs = function (extra) {
    var o = { pos: { data: new Float32Array(this.p), size: 3 }, nrm: { data: new Float32Array(this.n), size: 3 }, col: { data: new Float32Array(this.c), size: 4 } };
    if (extra === 'bar') o.bar = { data: new Float32Array(this.b), size: 3 };
    return o;
  };

  function jetModel() {
    var B = new Builder(), W = [.86, .88, .98], D = [.2, .1, .36], P = [1, .05, .85];
    var S = [[-3.9, .04, .03, -.02], [-2.6, .3, .2, .02], [-1.1, .5, .34, .08], [.6, .62, .38, .08], [2.3, .5, .26, .06]]; /* z, half-width, half-height, y */
    function sec(s) { var x = s[1], y = s[2], c = s[3]; return [[0, c + y, s[0]], [x * .72, c + y * .55, s[0]], [x, c - y * .1, s[0]], [x * .5, c - y * .8, s[0]], [-x * .5, c - y * .8, s[0]], [-x, c - y * .1, s[0]], [-x * .72, c + y * .55, s[0]]]; }
    for (var i = 0; i < S.length - 1; i++) {
      var a = sec(S[i]), b = sec(S[i + 1]);
      for (var k = 0; k < 7; k++) { var j = (k + 1) % 7; B.poly([a[k], a[j], b[j], b[k]], k === 3 ? D : W, 0, k === 0 || k === 6 ? i > 1 : k === 3); }
    }
    B.poly(sec(S[4]), D);
    /* canopy */
    var c0 = [0, .2, -2.35], c1 = [0, .66, -1.15], c2 = [0, .5, .35], l = [-.26, .3, -1.1], r = [.26, .3, -1.1], l2 = [-.22, .4, .1], r2 = [.22, .4, .1], G1 = [.1, .75, 1];
    B.poly([c0, r, c1], G1, .25).poly([c0, c1, l], G1, .25).poly([c1, r, r2, c2], G1, .12).poly([c1, c2, l2, l], G1, .12);
    [-1, 1].forEach(function (s) {
      function m(v) { return [v[0] * s, v[1], v[2]]; }
      /* wing: double delta, thin wedge */
      var A = [.52, .06, -1.3], A2 = [1.25, .02, .25], T = [3.15, -.06, 1.75], T2 = [3.2, -.06, 2.3], C = [.55, .04, 1.95], th = -.09;
      B.poly([A, A2, T, T2, C].map(m), W);
      B.poly([A, A2, T, T2, C].map(function (v) { return m([v[0], v[1] + th, v[2]]); }), D);
      B.poly([[1.9, .035, 1.1], [2.5, .01, 1.45], [2.55, .01, 2.12], [1.95, .03, 2.05]].map(m), P, .65, true); /* pink wing band */
      B.poly([T, [3.42, .52, 2.35], [3.44, .52, 2.72], T2].map(m), P, .4);                        /* winglet */
      B.poly([[.42, .3, .95], [1.02, 1.5, 2.35], [1.05, 1.5, 2.85], [.5, .24, 2.25]].map(m), W);  /* canted tail */
      B.poly([[.79, 1.02, 1.95], [1.02, 1.5, 2.35], [1.05, 1.5, 2.85], [.83, .98, 2.6]].map(m), P, .55, true);
      B.poly([[.36, .1, -2.05], [1.05, .1, -1.5], [1.05, .1, -1.25], [.42, .1, -1.35]].map(m), W);  /* canard */
      B.box(.62 * s, -.12, .35, .42, .42, 2.3, D);                                                 /* intake trunk */
      B.box(.62 * s, -.12, -.82, .34, .3, .06, [0, .9, 1], .8);
      B.box(.4 * s, .02, 2.34, .54, .4, .1, D); B.box(.4 * s, .02, 2.4, .3, .2, .06, [1, .35, .9], .7);                                       /* nozzle */
    });
    return B.attrs('bar');
  }
  function torusModel() {
    var p = [], n = [], c = [], S = 44, T = 6, i, j, k;
    function v(a, b) { var A = a / S * 6.28318, Bb = b / T * 6.28318, cr = 1 + .055 * Math.cos(Bb); return [[cr * Math.cos(A), cr * Math.sin(A), .055 * Math.sin(Bb)], [Math.cos(Bb) * Math.cos(A), Math.cos(Bb) * Math.sin(A), Math.sin(Bb)]]; }
    for (i = 0; i < S; i++) for (j = 0; j < T; j++) [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]].forEach(function (q) { var o = v(q[0], q[1]); for (k = 0; k < 3; k++) { p.push(o[0][k]); n.push(o[1][k]); } c.push(1, 1, 1, 1); });
    /* eight inward teeth, so the spin is visible */
    var B = new Builder();
    for (i = 0; i < 8; i++) { var a = i / 8 * 6.28318, x = Math.cos(a), y = Math.sin(a), tx = -y * .075, ty = x * .075; B.poly([[x * .97 + tx, y * .97 + ty, 0], [x * .97 - tx, y * .97 - ty, 0], [x * .83, y * .83, 0]], [1, 1, 1], .9); B.poly([[x * 1.05 + tx * 1.6, y * 1.05 + ty * 1.6, 0], [x * 1.05 - tx * 1.6, y * 1.05 - ty * 1.6, 0], [x * 1.13 - tx, y * 1.13 - ty, 0], [x * 1.13 + tx, y * 1.13 + ty, 0]], [1, 1, 1], .7); }
    B.p = p.concat(B.p); B.n = n.concat(B.n); B.c = c.concat(B.c);
    return B.attrs();
  }
  function caseModel() {
    var B = new Builder(), L = [.5, .16, .1], E = [1, .78, .1];
    B.box(0, 0, 0, 2.1, 1.34, .56, L);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { B.box(0, s[0] * .67, s[1] * .28, 2.2, .1, .1, E, 1); B.box(s[0] * 1.05, 0, s[1] * .28, .1, 1.4, .1, E, 1); });
    B.box(-.36, .9, 0, .12, .42, .14, E, 1).box(.36, .9, 0, .12, .42, .14, E, 1).box(0, 1.08, 0, .84, .12, .14, E, 1);
    [-.55, .55].forEach(function (x) { B.box(x, .36, .3, .26, .2, .1, [1, 1, .8], 1).box(x, .36, -.3, .26, .2, .1, [1, 1, .8], 1); });
    B.box(0, -.05, .3, .34, .34, .06, [0, .95, 1], 1).box(0, -.05, -.3, .34, .34, .06, [0, .95, 1], 1);
    return B.attrs();
  }
  function droneModel() {
    var B = new Builder(), K = [.16, .1, .24], R = [1, .08, .16];
    B.box(0, 0, 0, 1.3, .55, 1.3, K).box(0, .36, 0, .7, .22, .7, K).box(0, -.05, .67, .8, .26, .08, R, 1).box(0, -.05, -.67, .8, .26, .08, R, 1);
    B.box(0, .56, 0, .16, .3, .16, R, 1).box(.67, -.05, 0, .06, .16, .8, R, .8).box(-.67, -.05, 0, .06, .16, .8, R, .8);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      B.box(s[0] * 1, .1, s[1] * .8, 1, .12, .16, K).box(s[0] * 1.5, .22, s[1] * .8, .2, .3, .2, K);
      for (var i = 0; i < 8; i++) { var a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, x = s[0] * 1.5, z = s[1] * .8; B.poly([[x + Math.cos(a) * .72, .4, z + Math.sin(a) * .72], [x + Math.cos(b) * .72, .4, z + Math.sin(b) * .72], [x + Math.cos(b) * .6, .4, z + Math.sin(b) * .6], [x + Math.cos(a) * .6, .4, z + Math.sin(a) * .6]], R, 1); }
    });
    return B.attrs();
  }
  function palmModel() {
    var B = new Builder(), i, k, T = [.34, .1, .42];
    for (i = 0; i < 6; i++) { var y = i * 1.75, x = i * i * .07, x2 = (i + 1) * (i + 1) * .07, w = .34 - i * .025; [[w, 0], [0, w], [-w, 0], [0, -w]].forEach(function (a, q, arr) { var b = arr[(q + 1) % 4]; B.poly([[x + a[0], y, a[1]], [x + b[0], y, b[1]], [x2 + b[0] * .8, y + 1.75, b[1] * .8], [x2 + a[0] * .8, y + 1.75, a[1] * .8]], i % 2 ? T : [.22, .05, .32]); }); }
    for (i = 0; i < 9; i++) {
      var a = i / 9 * 6.283 + .3, cx = 2.52, cy = 10.5, ca = Math.cos(a), sa = Math.sin(a), pts = [];
      for (k = 0; k <= 4; k++) { var r = k * 1.15, dy = .9 * Math.sin(k * .62) - k * k * .17, wd = [.12, .62, .74, .5, .02][k]; pts.push([[cx + ca * r - sa * wd, cy + dy - wd * .3, sa * r + ca * wd], [cx + ca * r, cy + dy + .14, sa * r], [cx + ca * r + sa * wd, cy + dy - wd * .3, sa * r - ca * wd]]); }
      for (k = 0; k < 4; k++) { var g = [.05 + k * .02, .5, .5 + k * .08]; B.poly([pts[k][0], pts[k][1], pts[k + 1][1], pts[k + 1][0]], g, .1 + k * .05).poly([pts[k][1], pts[k][2], pts[k + 1][2], pts[k + 1][1]], [.4, .1, .6], .12 + k * .07); }
    }
    return B.attrs();
  }

  /* ============================================================
     VIEW — runtime
     ============================================================ */
  var gl = null, post = null, V = null, gov = GL.governor('arcade'); /* budgets live in GL.TIERS */
  var MAXBOX = 1500, MAXSPR = 520;
  var cssW = 0, cssH = 0, pal = {}, bxN = 0, bxRev = -1, bxG = null;
  var cam = { x: 0, y: 10, z: 13, fov: 0, shake: 0, near: 0, ab: 0, flash: 0, fx: 0, fy: .3, fz: -1, flashNext: 4, roll: 0 };
  var VP = null, viewT = 0, bank = 0, pitch = 0;

  function sources() {
    var N = GL.NOISE;
    return {
      sky: [SKY_VS, N + SKY + SKY_FS], gnd: [N + BEND + GROUND_VS, N + SKY + GROUND_FS], box: [BEND + BOX_VS, N + SKY + BOX_FS],
      mod: [BEND + MOD_VS, N + SKY + MOD_FS], jet: [BEND + JET_VS, N + SKY + JET_FS], spr: [BEND + SPR_VS, SPR_FS], str: [BEND + STR_VS, STR_FS],
      bolt: [N + BEND + BOLT_VS, BOLT_FS], flame: [BEND + FLAME_VS, N + FLAME_FS], trail: [BEND + TRAIL_VS, TRAIL_FS]
    };
  }
  /* Everything is compiled in the background first and linked one per tick,
     so a visitor scrolling past the cabinet never feels it being built. */
  function build(done) {
    var src = sources(), names = Object.keys(src), W = V = {};
    function job(fn) { return function () { if (V !== W || gl.isContextLost()) return false; fn(); }; }
    var jobs = names.map(function (k) { return job(function () { W[k] = GL.prog(gl, src[k][0], src[k][1]); }); });
    jobs.push(job(function () { post = GL.post(gl, { levels: GL.coarse ? 4 : 5, samples: 2 }); })); /* two samples: the cabinet is small on the page and big only when it is the whole screen */
    jobs.push(job(models3d));
    GL.warm(gl, GL.POST.concat(names.map(function (k) { return src[k]; })), function () {
      if (ACI.kit && ACI.kit.slices) return ACI.kit.slices(jobs, done, bad);
      try { if (jobs.every(function (f) { return f() !== false; })) done(); } catch (e) { bad(e); }
    });
  }
  function bad(e) { GL.oops('arcade', e); fail(e); }
  function models3d() {

    /* ground: columns fine near the road, coarse at the edges; rows snap to
       the 8-unit chart grid so the mesh never swims under the terrain */
    var xs = [], i, j, x, g = [], ix = [];
    for (x = -136; x <= 136; x += 8) xs.push(x);
    for (x = 160; x <= 640; x += x < 300 ? 24 : 80) { xs.push(x); xs.unshift(-x); }
    xs.sort(function (a, b) { return a - b; });
    var rows = 84;
    for (j = 0; j < rows; j++) for (i = 0; i < xs.length; i++) g.push(xs[i], -24 + j * 8);
    for (j = 0; j < rows - 1; j++) for (i = 0; i < xs.length - 1; i++) { var q = j * xs.length + i; ix.push(q, q + 1, q + xs.length, q + 1, q + xs.length + 1, q + xs.length); }
    V.gndM = GL.mesh(gl, V.gnd, { a: { data: new Float32Array(g), size: 2 } }, new Uint16Array(ix));

    var b = GL.box(), f4 = function (n) { return new Float32Array(n * 4); };
    function inst(at, n) { ['iA', 'iB', 'iC'].forEach(function (k) { at[k] = { data: f4(n), size: 4, div: 1, dyn: 1 }; }); return at; }
    V.bA = f4(MAXBOX); V.bB = f4(MAXBOX); V.bC = f4(MAXBOX); V.bD = f4(MAXBOX);
    var ba = inst({ pos: { data: b.pos, size: 3 }, nrm: { data: b.nrm, size: 3 } }, MAXBOX); ba.iD = { data: V.bD, size: 4, div: 1, dyn: 1 };
    V.boxM = GL.mesh(gl, V.box, ba, b.idx);
    V.ringM = GL.mesh(gl, V.mod, inst(torusModel(), 60)); V.caseM = GL.mesh(gl, V.mod, inst(caseModel(), 90));
    V.droneM = GL.mesh(gl, V.mod, inst(droneModel(), 60)); V.palmM = GL.mesh(gl, V.mod, inst(palmModel(), 200));
    V.iA = f4(200); V.iB = f4(200); V.iC = f4(200);
    V.jetM = GL.mesh(gl, V.jet, jetModel());
    var quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    V.sA = f4(MAXSPR); V.sB = f4(MAXSPR); V.sC = f4(MAXSPR);
    V.sprM = GL.mesh(gl, V.spr, inst({ c: { data: quad, size: 2 } }, MAXSPR));
    var rn = GL.mulberry(9), rd = f4(420); for (i = 0; i < rd.length; i++) rd[i] = rn();
    V.strM = GL.mesh(gl, V.str, { c: { data: quad, size: 2 }, rnd: { data: rd, size: 4, div: 1 } });
    var bs = []; for (i = 0; i <= 40; i++) bs.push(i / 40, -1, i / 40, 1);
    V.lA = f4(40); V.boltM = GL.mesh(gl, V.bolt, { c: { data: new Float32Array(bs), size: 2 }, iA: { data: f4(40), size: 4, div: 1, dyn: 1 } });
    var fl = [], S = 8, Z = 6;
    for (j = 0; j < Z; j++) for (i = 0; i < S; i++) [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]].forEach(function (q) { var a = q[0] / S * 6.28318, z = q[1] / Z, r = (1 - z * z) * (.75 + z * .5); fl.push(Math.cos(a) * r, Math.sin(a) * r, z); });
    V.flameM = GL.mesh(gl, V.flame, { pos: { data: new Float32Array(fl), size: 3 } });
    V.tP = new Float32Array(TN * 4 * 3 + 12); V.tC = new Float32Array(TN * 4 * 4 + 16);
    V.trailM = GL.mesh(gl, V.trail, { pos: { data: V.tP, size: 3, dyn: 1 }, col: { data: V.tC, size: 4, dyn: 1 } });
    bxRev = -1;
  }

  /* ---------- particles: cosmetic, so they may use Math.random ---------- */
  var parts = [], partI = 0, i0;
  for (i0 = 0; i0 < 240; i0++) parts.push({ l: 0, m: 1, x: 0, y: 0, d: 0, vx: 0, vy: 0, vd: 0, s: 1, r: 1, g: 1, b: 1, k: 0, gr: 0, dr: 0 });
  function part(x, y, d, vx, vy, vd, s, c, life, k, gr, drag) {
    var p = parts[partI = (partI + 1) % parts.length];
    p.x = x; p.y = y; p.d = d; p.vx = vx; p.vy = vy; p.vd = vd; p.s = s; p.r = c[0]; p.g = c[1]; p.b = c[2]; p.l = p.m = life; p.k = k; p.gr = gr || 0; p.dr = drag || 0;
  }
  function boom(x, y, d, n, sp, cols, follow) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, b = Math.acos(Math.random() * 2 - 1), v = sp * (.35 + Math.random());
      part(x, y, d, Math.sin(b) * Math.cos(a) * v, Math.sin(b) * Math.sin(a) * v, Math.cos(b) * v + follow, .12 + Math.random() * .3, cols[i % cols.length], .5 + Math.random() * .8, i % 3 ? 1 : 2, 12, 1.4);
    }
  }
  function shock(x, y, d, s, c, life, vd) { part(x, y, d, 0, 0, vd || 0, s, c, life, 3); }

  var TN = 56, trail = [], trailN = 0, trailD = 0;
  for (i0 = 0; i0 < TN; i0++) trail.push([0, 0, 0, 0, 0, 0, 0]);

  function mixPal() {
    var S = G.sec[G.secI], N = G.sec[G.secI + 1] || S, D = G.D, a = PORTS[S.p], b = PORTS[N.p], k = smooth(S.d1 - 250, S.d1 - 6, D);
    PALKEYS.forEach(function (key) { var o = pal[key] || (pal[key] = []); for (var i = 0; i < a[key].length; i++) o[i] = lerp(a[key][i], b[key][i], k); });
    pal.storm = lerp(S.p === 3 ? 1 : S.p === 6 ? .55 : 0, N.p === 3 ? 1 : N.p === 6 ? .55 : 0, k);
    pal.fog = lerp(S.p === 1 || S.p === 3 ? .0038 : .003, N.p === 1 || N.p === 3 ? .0038 : .003, k);
    pal.gA = a.g; pal.gB = b.g; pal.edge = S.d1 - D; pal.port = S.p;
  }

  function packBoxes() {
    var A = V.bA, B = V.bB, C = V.bC, E = V.bD, n = 0, a = G.box;
    for (var i = 0; i < a.length && n < MAXBOX; i++, n++) {
      var o = a[i], j = n * 4;
      A[j] = o.x; A[j + 1] = o.y; A[j + 2] = o.d; A[j + 3] = o.r;
      B[j] = o.w; B[j + 1] = o.h; B[j + 2] = o.l; B[j + 3] = o.m;
      C[j] = o.c[0]; C[j + 1] = o.c[1]; C[j + 2] = o.c[2]; C[j + 3] = o.t; E[j] = o.s;
    }
    bxN = n; bxRev = G.boxRev; bxG = G;
    V.boxM.update('iA', A.subarray(0, n * 4)); V.boxM.update('iB', B.subarray(0, n * 4)); V.boxM.update('iC', C.subarray(0, n * 4)); V.boxM.update('iD', E.subarray(0, n * 4));
  }
  var mN = 0;
  function mod(x, y, d, yaw, s, roll, al, r, g, b) {
    var j = mN++ * 4, A = V.iA, B = V.iB, C = V.iC;
    A[j] = x; A[j + 1] = y; A[j + 2] = d; A[j + 3] = yaw; B[j] = s; B[j + 1] = roll; B[j + 2] = al; B[j + 3] = 0; C[j] = r; C[j + 1] = g; C[j + 2] = b; C[j + 3] = 0;
  }
  function flush(mesh) { var n = mN; if (n) { mesh.update('iA', V.iA.subarray(0, n * 4)); mesh.update('iB', V.iB.subarray(0, n * 4)); mesh.update('iC', V.iC.subarray(0, n * 4)); } mN = 0; return n; }
  var sN = 0;
  function spr(x, y, z, s, r, g, b, a, k, vx, vy, vz) {
    if (sN >= MAXSPR) return;
    var j = sN++ * 4, A = V.sA, B = V.sB, C = V.sC;
    A[j] = x; A[j + 1] = y; A[j + 2] = z; A[j + 3] = s; B[j] = r; B[j + 1] = g; B[j + 2] = b; B[j + 3] = a; C[j] = vx || 0; C[j + 1] = vy || 0; C[j + 2] = vz || 0; C[j + 3] = k;
  }

  /* al: how far between the last two sim states we are; dt: real seconds */
  function render(al, dt) {
    if (!gl || gl.isContextLost()) return;
    var g = G, rm = ACI.rm(), t = viewT += dt, i, o, k, attract = mode === 'attract';
    var D = lerp(g.pD, g.D, al), X = lerp(g.px, g.x, al), Y = lerp(g.py, g.y, al);
    var au = ACI.audio(), beat = rm ? 0 : au.beat;
    gov.fit(canvas, cssW, cssH);
    var W = canvas.width, H = canvas.height, asp = W / H;
    mixPal();
    if (bxRev !== g.boxRev || bxG !== g) packBoxes();

    /* ---- attitude + camera ---- */
    var ease = 1 - Math.exp(-dt * 9);
    var bT = clamp(g.vx * .034, -1.05, 1.05); if (g.dying) bT = bank + dt * 7;
    bank += (bT - bank) * (g.dying ? 1 : ease); pitch += (clamp(g.vy * .016, -.4, .4) - pitch) * ease;
    cam.fov += ((g.boosting && !g.dying ? 1 : 0) - cam.fov) * (1 - Math.exp(-dt * 6));
    cam.shake *= Math.exp(-dt * 4.2); cam.near *= Math.exp(-dt * 4); cam.ab *= Math.exp(-dt * 3.4); cam.flash *= Math.exp(-dt * 3.2);
    if (rm) { cam.shake = cam.near = cam.ab = cam.flash = 0; }
    var kick = rm ? 0 : cam.fov * 15 + cam.near * -7;
    var vf = (56 + kick) * .01745, hMin = (50 + kick) * .01745;
    var th = Math.max(Math.tan(vf / 2), Math.tan(hMin / 2) / asp);
    var ex, ey, ez, lx, ly, lz;
    if (attract || g.over) {
      /* the brochure shot: drift round the jet, keep it low so the title has the sky */
      var oa = Math.sin(t * .21 + .6) * .62, od = asp < 1 ? 17 : 14.5;
      if (rm) oa = .42;
      ex = X * .85 + Math.sin(oa) * od; ez = Math.cos(oa) * od; ey = Math.max(2.2, Y * .75 + 2.4 + (rm ? 0 : Math.sin(t * .16) * 1.6));
      lx = X * .85 + Math.sin(oa) * -4; ly = Y * .8 + (asp < 1 ? 5.4 : 6.2) + (rm ? 3.6 : 0); lz = -10;
      cam.x = ex; cam.y = ey;
    } else {
      ex = X * .74; ey = Math.max(1.6, Y * .74 + 4); ez = 12.5 - (rm ? 0 : cam.fov * 1.2);
      cam.x += (ex - cam.x) * (1 - Math.exp(-dt * 16)); cam.y += (ey - cam.y) * (1 - Math.exp(-dt * 16)); ex = cam.x; ey = cam.y;
      lx = ex + (X - ex) * .35; ly = ey - 1.1 + (Y - ey) * .12; lz = -16;
    }
    var sh = cam.shake;
    ex += Math.sin(t * 61) * sh; ey += Math.sin(t * 73 + 1) * sh;
    cam.roll += ((attract || rm ? 0 : -bank * .13) - cam.roll) * ease;
    var up = [Math.sin(cam.roll + sh * .03 * Math.sin(t * 50)) * -1, Math.cos(cam.roll), 0];
    var view = M.look([ex, ey, ez], [lx, ly, lz], up);
    VP = M.mul(M.persp(2 * Math.atan(th), asp, .4, 1500), view);
    var R = [view[0], view[4], view[8]], U = [view[1], view[5], view[9]], F = [-view[2], -view[6], -view[10]], C3 = [ex, ey, ez];

    var bend = [rm ? .00006 : .00019 * Math.sin(D * .0017) + .00008 * Math.sin(D * .0041 + 1), .000085 + .00003 * Math.sin(D * .0011)];
    var P = pal.p, yaw = bend[0] * 420;
    var sx = P[0] + yaw, sun = M.norm([sx, P[1] - .05, -1]);
    /* storm: distant sheet lightning, a slow local glow rather than a strobe */
    if (pal.storm > .3 && !rm && t > cam.flashNext) { cam.flashNext = t + 2.6 + Math.random() * 4; cam.flash = .75 * pal.storm; cam.fx = Math.random() * 1.6 - .8; cam.fy = .25; cam.fz = -1; }
    var common = {
      uVP: VP, uBend: bend, uD: D, uT: t % 1800, uCam: C3, uR: R, uU: U, uF: F, uTan: [th * asp, th],
      uTop: pal.top, uMid: pal.mid, uHor: pal.hor, uGlow: pal.glow, uSunA: pal.sunA, uSunB: pal.sunB, uSun: sun, uLine: pal.line,
      uFog: pal.fog, uFlash: [cam.fx, cam.fy, cam.fz, cam.flash], uFlashK: cam.flash, uBeat: beat, uRain: pal.storm, uJz: ez,
      uP1: [P[2], P[3], P[4], P[5]], uP2: [P[6], P[7], P[8], yaw], uJet: [X, g.dead ? 99 : Y, 0], uGA: pal.gA, uGB: pal.gB, uEdge: pal.edge
    };

    /* ---- the jet ---- */
    var showJet = !g.over;
    var roll = g.dying ? bank : clamp(bank, -1.2, 1.2);
    var JM = M.chain(M.trans(X, Y + (rm ? 0 : Math.sin(t * 2.1) * .06), 0), M.rotY(-g.vx * .009), M.rotX(pitch), M.rotZ(-roll));

    post.begin(W, H);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    function models(mir) {
      V.mod.use().set({ uMir: mir });
      if (mir > 0) V.mod.set(common);
      var n;
      for (i = 0; i < g.ring.length; i++) {
        o = g.ring[i]; if (o.d > D + VIEW) continue;
        k = o.got ? clamp(o.got / .45, 0, 1) : 0;
        var hot = clamp(g.combo / 12, 0, 1);
        if (o.miss) mod(o.x, o.y, o.d, 0, 3.8, 0, .35, .4, .2, .6);
        else mod(o.x, o.y, o.d, 0, 3.8 + k * 5, t * (1.1 + k * 6) * (rm ? 0 : 1), 1 - k, lerp(0, 1, hot), lerp(.95, .35, hot), 1);
      }
      for (i = 0; i < g.hand.length; i++) { o = g.hand[i]; if (o.k === 2) mod(0, 9, o.d, 0, 20, rm ? 0 : t * .2, 1, 1, .72, .1); }
      if ((n = flush(V.ringM))) V.ringM.draw(gl.TRIANGLES, n);
      for (i = 0; i < g.hand.length && mN < 90; i++) { o = g.hand[i]; if (o.got || o.k > 1) continue; if (o.k === 0) mod(o.x, o.y + (rm ? 0 : Math.sin(t * 2.4 + o.d) * .25), o.d, rm ? .5 : t * 2 + o.d * .1, .95, .12, 1, 1, 1, 1); else mod(o.x, o.y, o.d, t, 1.25, t * .7, 1, .25, 1.2, 1.3); }
      if ((n = flush(V.caseM))) V.caseM.draw(gl.TRIANGLES, n);
      for (i = 0; i < g.drone.length && mN < 60; i++) { o = g.drone[i]; if (!o.dead) mod(o.x, o.y, o.d, rm ? 0 : Math.sin(t + o.ph) * .5, 1.35, Math.cos(g.t * o.w + o.ph) * -.3, 1, 1, 1, 1); }
      if ((n = flush(V.droneM))) V.droneM.draw(gl.TRIANGLES, n);
      if (mir > 0) {
        for (i = 0; i < g.hand.length && mN < 200; i++) { o = g.hand[i]; if (o.k === 3) mod(o.x, 0, o.d, o.a, o.s * 1.15, 0, 1, 1, 1, 1); }
        if ((n = flush(V.palmM))) V.palmM.draw(gl.TRIANGLES, n);
      }
    }
    function jet(mir) {
      if (!showJet) return;
      V.jet.use().set(common).set({ uM: JM, uMir: mir, uInv: g.inv > 0 && !g.attract && !rm ? 1 : 0, uBoost: cam.fov });
      V.jetM.draw();
    }
    /* mirrored world first, then the water is laid over it: the surface
       shader leaves its alpha as reflectivity and the blend does the rest */
    V.mod.use().set(common);
    V.box.use().set(common).set({ uMir: -1 }); V.boxM.draw(gl.TRIANGLES, bxN);
    models(-1); jet(-1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.SRC_ALPHA);
    V.gnd.use().set(common); V.gndM.draw();
    gl.disable(gl.BLEND);
    V.box.use().set({ uMir: 1 }); V.boxM.draw(gl.TRIANGLES, bxN);
    models(1); jet(1);
    gl.depthMask(false);
    V.sky.use().set(common); GL.quad(gl);

    /* ---- light on top of everything ---- */
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    var bN = 0;
    for (i = 0; i < g.bolt.length && bN < 40; i++) { o = g.bolt[i]; if (o.d > D + 420) continue; k = bN++ * 4; V.lA[k] = o.x; V.lA[k + 1] = o.d; V.lA[k + 2] = o.s; V.lA[k + 3] = o.on; }
    if (bN) { V.bolt.use().set(common); V.boltM.update('iA', V.lA.subarray(0, bN * 4)); V.boltM.draw(gl.TRIANGLE_STRIP, bN); }

    sN = 0;
    for (i = 0; i < g.hand.length; i++) { o = g.hand[i]; if (o.got || o.k > 1 || o.d > D + 330) continue; k = clamp((D + 330 - o.d) / 80, 0, 1); if (o.k === 0) spr(o.x, o.y, D - o.d, 3.4, 1, .62, .08, .42 * k, 0); else { spr(o.x, o.y, D - o.d, 5, 0, .8, 1, .6 * k, 0); spr(o.x, o.y, D - o.d, 2.7 + (rm ? 0 : Math.sin(t * 4) * .2), .3, 1, 1, .8 * k, 3); } }
    for (i = 0; i < g.drone.length; i++) { o = g.drone[i]; if (!o.dead && o.d < D + 330) { spr(o.x, o.y, D - o.d, 3.6, 1, .06, .2, .5, 0); spr(o.x, o.y * .5, D - o.d, .5, 1, .05, .15, .22, 1, 0, o.y * .5, 0); } }
    for (i = 0; i < g.bolt.length; i++) { o = g.bolt[i]; if (o.on && o.d < D + 300) spr(o.x, .6, D - o.d, 6, 1, .2, .5, .8, 0); }
    if (showJet) {
      var bo = cam.fov, fl = 1 + (rm ? 0 : Math.sin(t * 47) * .06), eng = clamp(g.v / 100, .5, 1.1);
      [-1, 1].forEach(function (s) { var q = M.pt(JM, [.42 * s, 0, 2.6]); spr(q[0], q[1], q[2], (1.15 + bo * .9) * fl, lerp(1, .35, bo), lerp(.12, .7, bo), 1, .85, 0); });
      var tp = M.pt(JM, [0, 1.5, 2.85]), blink = rm ? 1 : Math.max(0, Math.sin(t * 5));
      spr(tp[0], tp[1], tp[2], .5, 1, .8, 1, blink * .5, 0);
      if (g.shield > 0) { k = g.shield < 2 ? .5 + .5 * Math.sin(g.shield * 9) : 1; spr(X, Y, 0, 4.4, 0, .9, 1, .55 * k, 3); spr(X, Y, 0, 5, 0, .5, 1, .1 * k, 0); }
      if (!attract && !g.dying) { var rx = X + g.vx * .12, ry = Y + g.vy * .12; spr(X * .6 + rx * .4, Y * .6 + ry * .4 + .2, -26, .95, 0, .95, 1, .7, 4); spr(rx, ry + .3, -58, 1.5, 0, .95, 1, .42, 4); }
    }
    for (i = 0; i < parts.length; i++) {
      o = parts[i]; if (o.l <= 0) continue;
      o.l -= dt; k = Math.exp(-o.dr * dt); o.vx *= k; o.vy = o.vy * k - o.gr * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.d += o.vd * dt;
      if (o.y < .1 && o.gr) { o.y = .1; o.vy *= -.4; }
      var lf = clamp(o.l / o.m, 0, 1), z = D - o.d;
      if (z > ez - 5) continue;
      if (o.k === 3) spr(o.x, o.y, z, o.s * (1.15 - lf * lf), o.r, o.g, o.b, lf * 1.1, 3);
      else if (o.k === 1) spr(o.x, o.y, z, .07 + o.s * .2, o.r, o.g, o.b, lf * 2, 1, o.vx * .045, o.vy * .045, .05);
      else spr(o.x, o.y, z, o.k === 0 ? o.s * (1.4 - lf * .5) : o.s * .38, o.r, o.g, o.b, o.k === 0 ? lf * lf * 1.1 : lf * 1.7, o.k);
    }
    V.spr.use().set(common).set({ uMir: 1 });
    if (sN) { V.sprM.update('iA', V.sA.subarray(0, sN * 4)); V.sprM.update('iB', V.sB.subarray(0, sN * 4)); V.sprM.update('iC', V.sC.subarray(0, sN * 4)); V.sprM.draw(gl.TRIANGLES, sN); }

    if (showJet) {
      V.flame.use().set(common).set({ uM: JM, uMir: 1, uBoost: cam.fov });
      [-1, 1].forEach(function (s) { V.flame.set({ uE: [.4 * s, .25 + cam.fov * .06, (1.7 * eng + cam.fov * 3.2) * fl, 0] }); V.flameM.draw(); });
      drawTrails(D, JM, common);
    }
    var sp = attract ? .16 : .1 + cam.fov * .75;
    V.str.use().set(common).set({ uS: [0, rm ? .4 : .5 + g.v * .012 + cam.fov * 3, rm ? .06 : sp, 22], uCol: [.75, .8, 1] });
    V.strM.draw(gl.TRIANGLES, cam.fov > .2 ? 260 : 130);
    if (pal.storm > .02 && !rm) { V.str.set({ uS: [1, 0, .3 * pal.storm, 0], uCol: [.6, .7, 1] }); V.strM.draw(gl.TRIANGLES, 420); }
    gl.disable(gl.BLEND); gl.depthMask(true);

    post.end({
      bloom: .5 + beat * .08, thresh: .82, aberr: rm ? .002 : .0026 + cam.fov * .011 + cam.ab * .04, vig: .55 + cam.fov * .35, grain: rm ? 0 : .028,
      scan: .1, barrel: rm ? 0 : -cam.fov * .16, expo: 1.02, t: rm ? 0 : t, fade: g.dying ? [.07, .008, .19, clamp(1 - g.dying / .5, 0, 1) * .5] : NOFADE
    });
  }
  var NOFADE = [0, 0, 0, 0];

  /* Wingtip light trails, the one bit of long exposure in the game */
  function drawTrails(D, JM, common) {
    var a = M.pt(JM, [-3.42, .5, 2.7]), b = M.pt(JM, [3.42, .5, 2.7]), i, s, n = 0, P = V.tP, C = V.tC;
    if (D < trailD - 5 || D > trailD + 60) { trailN = 0; trailD = D; }
    if (D - trailD > .75) { var o = trail.pop(); o[0] = a[0]; o[1] = a[1]; o[2] = b[0]; o[3] = b[1]; o[4] = D - 2.7; trail.unshift(o); trailD = D; trailN = Math.min(TN, trailN + 1); }
    if (trailN < 3) return;
    for (s = 0; s < 2; s++) for (i = 0; i < trailN; i++) {
      var q = trail[i], x = i ? q[s * 2] : (s ? b : a)[0], y = i ? q[s * 2 + 1] : (s ? b : a)[1], z = i ? D - q[4] : 2.7;
      var f = 1 - i / TN, w = .035 + (1 - f) * .06, col = s ? [0, .9, 1] : [1, .1, 1], rep = (i === 0 && s) || (i === trailN - 1 && !s) ? 2 : 1;
      for (var e = 0; e < 2; e++) for (var r = 0; r < ((e === 0 && i === 0 && s) || (e === 1 && i === trailN - 1 && !s) ? rep : 1); r++) {
        P[n * 3] = x + (e ? w : -w); P[n * 3 + 1] = y + (e ? w : -w); P[n * 3 + 2] = z;
        C[n * 4] = col[0]; C[n * 4 + 1] = col[1]; C[n * 4 + 2] = col[2]; C[n * 4 + 3] = f * f * (.5 + cam.fov * .8 + Math.min(1, Math.abs(bank)) * .7); n++;
      }
    }
    V.trailM.update('pos', P); V.trailM.update('col', C);
    V.trail.use().set(common); V.trailM.draw(gl.TRIANGLE_STRIP, undefined, n);
  }

  /* ============================================================
     SOUND — A minor throughout, so it sits on top of the radio
     ============================================================ */
  var A = null, muted = false, own = false, eng = null, quiet = false; /* quiet: scripted fast-forward */
  var PENTA = [0, 3, 5, 7, 10];
  function note(n) { return 440 * Math.pow(2, n / 12); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  muted = store('aci_arcade_mute') === '1';
  /* Sound on this site is opt-in, and the cabinet is part of the site. It
     makes noise once the visitor has chosen sound (the radio, Press Play)
     or has pressed the cabinet's own speaker key, which is that choice made
     for the cabinet alone. Until then the key shows the speaker off,
     because it is, and no audio context is made for a silent game.
     Levels are set against the records through the desk: docs/sound.md. */
  try { own = sessionStorage.getItem('aci_arcade_snd') === '1'; } catch (e) {}
  function silent() {
    if (muted) return true;
    try { return !(own || ACI.store.get('aci_audio') === '1'); } catch (e) { return !own; }
  }
  var OUT = .8;
  function wake() {
    if (silent()) return;
    var w = ACI.wake && ACI.wake();
    if (!w) return;
    if (!A || A.ctx !== w.ctx) {
      A = { ctx: w.ctx, noise: w.noise, out: w.ctx.createGain() };
      A.out.gain.value = OUT; A.out.connect(w.bus); eng = null;
    }
  }
  /* the cabinet's speaker follows both keys: its own, and the house's */
  function speaker() {
    muteUI();
    if (!A && mode === 'play' && !silent()) { wake(); engineOn(); } /* the radio came on in the middle of a game */
    if (A) A.out.gain.setTargetAtTime(silent() ? 0 : OUT, A.ctx.currentTime, .03);
  }
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  function tone(type, f0, f1, d, vol, delay, cut) {
    if (!A || quiet || silent()) return;
    var c = A.ctx, t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    l.type = 'lowpass'; l.frequency.value = cut || 6000; env(g, t, .006, vol, d);
    o.connect(l); l.connect(g); g.connect(A.out); o.start(t); o.stop(t + d + .1);
  }
  function hiss(type, f0, f1, q, d, vol, attack) {
    if (!A || quiet || !A.noise || silent()) return;
    var c = A.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = A.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d);
    env(g, t, attack || .01, vol, d); s.connect(f); f.connect(g); g.connect(A.out); s.start(t, Math.random()); s.stop(t + d + .3);
  }
  function engineOn() {
    if (!A || eng) return;
    var c = A.ctx, g = c.createGain(), f = c.createBiquadFilter(), o = [];
    f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 3; g.gain.value = 0;
    [['sawtooth', 55, .5], ['sawtooth', 55.6, .5], ['square', 55, .2], ['triangle', 110, .3]].forEach(function (d) { var k = c.createOscillator(), v = c.createGain(); k.type = d[0]; k.frequency.value = d[1]; v.gain.value = d[2]; k.connect(v); v.connect(f); k.start(); o.push([k, d[1]]); });
    var n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain();
    if (A.noise) { n.buffer = A.noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = .7; ng.gain.value = .05; n.connect(nf); nf.connect(ng); ng.connect(g); n.start(); }
    f.connect(g); g.connect(A.out); eng = { o: o, f: f, g: g, n: n, nf: nf, ng: ng };
  }
  function engineOff() {
    if (!eng) return;
    var e = eng, t = A.ctx.currentTime; eng = null;
    e.g.gain.setTargetAtTime(0, t, .08);
    e.o.forEach(function (k) { k[0].stop(t + .6); }); try { e.n.stop(t + .6); } catch (x) {}
  }
  function engineTick() {
    if (!eng) return;
    var t = A.ctx.currentTime, k = clamp((G.v - 40) / 130, 0, 1), b = G.boosting ? 1 : 0;
    eng.o.forEach(function (o) { o[0].frequency.setTargetAtTime(o[1] * (1 + k * 1.1 + Math.abs(G.vx) * .003), t, .1); });
    eng.f.frequency.setTargetAtTime(240 + k * 900 + b * 1300, t, .12); eng.g.gain.setTargetAtTime(G.dying ? 0 : .085 + b * .035, t, .1);
    eng.nf.frequency.setTargetAtTime(700 + k * 1800 + b * 1500, t, .15); eng.ng.gain.setTargetAtTime(.35 + b * .8, t, .12);
  }

  /* ============================================================
     CAB — modes, HUD, input
     ============================================================ */
  var mode = 'attract', held = { pid: null, x: 0, y: 0, tx: 0, ty: 0, second: null }, slow = 0, acc = 0;
  var hud = {};
  function put(id, v) { if (hud[id] !== v) { hud[id] = v; $(id).textContent = v; } }
  function pad(n, w) { n = String(Math.floor(n)); while (n.length < w) n = '0' + n; return n; }
  function say(m) { $('arLive').textContent = m; }

  function setMode(m) {
    mode = m;
    ['attract', 'play', 'paused', 'over'].forEach(function (k) { cab.classList.toggle('ar-' + k, k === m); });
    root.classList.toggle('ar-room', m === 'play');
    canvas.tabIndex = m === 'play' ? 0 : -1;
    canvas.setAttribute('role', m === 'play' ? 'application' : 'img'); /* screen readers hand the arrows over */
    inp.l = inp.r = inp.u = inp.d = inp.boost = inp.mb = inp.gx = inp.gy = 0; held.pid = held.second = null;
    $('arBoostBtn').classList.remove('down');
    if (m === 'play') engineOn(); else { engineOff(); hush(); }
  }
  /* The house suspends the audio context when the radio goes off. A game in
     progress needs it back; a cabinet nobody is playing must let it sleep. */
  var hushT = 0;
  function hush() {
    clearTimeout(hushT);
    hushT = setTimeout(function () {
      if (!A || ACI.radio.on()) return;
      if (mode === 'play') { if (!document.hidden) wake(); } else if (A.ctx.state === 'running') try { A.ctx.suspend(); } catch (e) {}
    }, mode === 'play' ? 560 : 2600);
  }
  ACI.on('radio', function () { speaker(); if (mode === 'play' && !ACI.radio.on()) hush(); });

  /* popups live in the DOM: crisp VT323 beats a texture atlas */
  var pops = [], popI = 0;
  for (i0 = 0; i0 < 8; i0++) { var sp = document.createElement('span'); $('arPops').appendChild(sp); pops.push(sp); }
  function pop(txt, x, y, d, col, big) {
    if (!VP || G.attract || quiet) return;
    var z = Math.min(-2, G.D - d), p = M.pt(VP, [x, y, z]), w = Math.max(.1, p[3]);
    var px = clamp((p[0] / w * .5 + .5) * cssW, Math.min(cssW / 2, 20 + txt.length * (big ? 9 : 6)), Math.max(cssW / 2, cssW - 20 - txt.length * (big ? 9 : 6))), py = clamp((.5 - p[1] / w * .5) * cssH - 30, 120, cssH - 90);
    var e = pops[popI = (popI + 1) % pops.length];
    e.className = ''; e.textContent = txt; e.style.color = col; e.style.left = px.toFixed(0) + 'px'; e.style.top = py.toFixed(0) + 'px';
    void e.offsetWidth; /* restart the animation; one layout, only on an event */
    e.className = big ? 'go big' : 'go';
  }
  function banner(a, b, c, ink) {
    if (quiet) return;
    var e = $('arBanner'), k = e.children; e.classList.remove('go');
    k[0].textContent = a; k[1].textContent = b; k[2].textContent = c; e.style.setProperty('--ar-ink', ink);
    void e.offsetWidth; e.classList.add('go');
  }
  function bump() { var c = $('arCombo'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }

  /* everything the sim has to say arrives here */
  fx = function (ev, x, y, d) {
    var live = !G.attract, rm = ACI.rm(), v = G.v, m = 'x' + mult();
    if (ev === 'ring') {
      var hot = clamp(G.combo / 12, 0, 1), c = [hot, lerp(.95, .35, hot), 1];
      shock(x, y, d, 6, c, .42, v * .55); boom(x, y, d, 14, 16, [c, [1, 1, 1]], v * .9);
      if (live) {
        var st = Math.min(14, G.combo - 1), n = PENTA[st % 5] + 12 * Math.floor(st / 5);
        tone('triangle', note(n), note(n), .5, .3); tone('sine', note(n + 12), note(n + 12), .35, .14); tone('square', note(n + 7), note(n + 7), .16, .05, .05, 3000);
        pop('+' + 100 * mult(), x, y + 3, d, 'rgb(' + (c[0] * 255 | 0) + ',' + (c[1] * 255 | 0) + ',255)');
        if (G.combo > 1 && G.combo % 2 === 0 && mult() > 1) { bump(); if (G.combo % 6 === 0) pop('Chain ' + m, x, y + 5, d, '#ffffff', true); }
      }
    } else if (ev === 'hand') {
      boom(x, y, d, 16, 13, [[1, .8, .15], [1, .5, .9]], v * .9); shock(x, y, d, 4.5, [1, .75, .1], .4, v * .8);
      if (live) { tone('square', note(3), note(3), .09, .2, 0, 2600); tone('square', note(7), note(7), .1, .2, .06, 2600); tone('square', note(12), note(12), .22, .23, .12, 3200); pop('Handshake +' + 250 * mult(), x, y + 2, d, '#ffcc00'); }
    } else if (ev === 'shield') {
      shock(x, y, d, 9, [0, 1, 1], .7, v);
      if (live) { [0, 3, 7, 12, 15].forEach(function (n, i) { tone('triangle', note(n), note(n), .5, .16, i * .06); }); pop('Diplomatic immunity', x, y + 3, d, '#00f2ff', true); }
    } else if (ev === 'near') {
      if (live) {
        hiss('bandpass', 500, 3800, 1.4, .4, 1.3, .08); cam.near = 1; cam.ab = Math.max(cam.ab, .35); if (!rm) slow = .3;
        pop(['Close shave', 'Paint exchanged', 'Nothing to declare', 'By a whisker'][G.near % 4] + ' +' + 150 * mult(), G.x, G.y + 3, G.D, '#ff9bff', true);
      }
      boom(x, y, d, 10, 9, [[1, .8, .5], [1, .4, 1]], v * .8);
    } else if (ev === 'hit' || ev === 'dronehit' || ev === 'smash') {
      boom(x, y, d, ev === 'hit' ? 44 : 34, 24, [[1, .3, .5], [1, .8, .3], [1, .1, .9], [1, 1, 1]], v * .75);
      part(x, y, d, 0, 0, v * .8, 7, [1, .35, .5], .5, 0); shock(x, y, d, 9, [1, .4, .6], .5, v * .8);
      if (live) {
        hiss('lowpass', 2600, 90, .8, .9, .9); tone('sine', 130, 34, .6, .5);
        if (ev === 'smash') { cam.shake = Math.max(cam.shake, .22); tone('square', note(12), note(24), .2, .12, .03); pop('Declassified +' + 300 * mult(), x, y + 2, d, '#00f2ff', true); }
        else if (ev === 'hit') { cam.shake = .8; cam.ab = 1; say(G.hull + ' of 3 hulls left'); if (G.hull > 0) pop(G.hull === 1 ? 'Last hull' : 'Hull breach', G.x, G.y + 3, G.D, '#ff5a78', true); }
      }
    } else if (ev === 'shieldhit') {
      cam.shake = .3; shock(x, y, d, 12, [0, 1, 1], .6, v); hiss('highpass', 900, 5000, .5, .5, .3); pop('Immunity spent', G.x, G.y + 3, G.D, '#00f2ff', true);
    } else if (ev === 'die') {
      for (var i = 0; i < 3; i++) boom(x, y, d, 40, 18 + i * 14, [[1, .3, .6], [1, .8, .3], [0, .9, 1], [1, .1, 1]], v * .9);
      part(x, y, d, 0, 0, v * .85, 14, [1, .4, .7], 1, 0); shock(x, y, d, 16, [1, .3, .8], .9, v * .85);
      hiss('lowpass', 4000, 60, .7, 1.8, .85); tone('sine', 98, 25, 1.4, .5); if (!rm) { cam.shake = 1.3; cam.ab = 1.4; slow = .55; }
    } else if (ev === 'boost') {
      if (live) { hiss('bandpass', 300, 2600, .9, .9, 1.15, .05); tone('sawtooth', 110, 440, .5, .16, 0, 1800); }
    } else if (ev === 'drop') { if (live) { tone('triangle', note(-5), note(-12), .25, .28); pop('Chain dropped', x, y + 3, d, '#c9b6e8'); } }
    else if (ev === 'strike') {
      if (!rm && cam.flash < .15) { cam.flash = .6; cam.fx = x * .01; cam.fy = .3; cam.fz = -1; }
      if (live) hiss('lowpass', 1800, 70, .5, 1.3, .57, .03);
    } else if (ev === 'port') {
      var P = PORTS[G.sec[G.secI].p];
      if (live) {
        banner('Port of entry ' + G.ports, P.name, G.patched ? 'Duty free: hull restored' : P.note, P.ink); say('Entering ' + P.name);
        [[0, -12], [3, -5], [7, 0], [10, 3], [14, 7]].forEach(function (c, i) { tone('sawtooth', note(c[1]), note(c[1]), 1.3, .12, i * .05, 1700); });
        pop('+1000', G.x, G.y + 3, G.D, '#ffcc00', true);
      }
    } else if (ev === 'over') gameOver();
  };

  function hudTick() {
    var g = G, S = g.sec[g.secI];
    put('arScore', pad(g.score, 7)); put('arHi', pad(Math.max(hiScore(), g.score), 7)); put('arHands', String(g.hands));
    put('arPort', PORTS[S.p].name); put('arPortN', 'Port ' + (S.p + 1) + '/7' + (g.ports > 7 ? ' · lap ' + (1 + Math.floor((g.ports - 1) / 7)) : ''));
    var k = Math.round(clamp((g.D - S.d0) / (S.d1 - S.d0), 0, 1) * 100) / 100;
    if (hud.prog !== k) { hud.prog = k; $('arProg').style.transform = 'scaleX(' + k + ')'; }
    k = Math.round(g.boost * 100) / 100;
    if (hud.boost !== k) { hud.boost = k; $('arBoost').style.transform = 'scaleX(' + k + ')'; }
    if (hud.hot !== g.boosting) { hud.hot = g.boosting; $('arBoost').parentNode.parentNode.classList.toggle('hot', g.boosting); }
    if (hud.hull !== g.hull) { hud.hull = g.hull; Array.prototype.forEach.call($('arHulls').children, function (e, i) { e.classList.toggle('lost', i >= g.hull); }); }
    k = g.combo > 0; if (hud.combo !== k) { hud.combo = k; $('arCombo').classList.toggle('on', k); }
    put('arMult', 'x' + mult());
    if (!ACI.rm()) { k = (clamp(g.vx / 34, -1, 1) * 12 | 0) + ',' + (clamp(-g.vy / 28, -1, 1) * 9 | 0); if (hud.stick !== k) { hud.stick = k; var q = k.split(','); $('arStick').style.setProperty('--jx', q[0] + 'px'); $('arStick').style.setProperty('--jy', q[1] + 'px'); } }
  }

  /* ---------- logbook ---------- */
  var SEED = [['SKY', 120000], ['REW', 80000], ['VHS', 50000], ['ZED', 32000], ['MOM', 20000], ['TKO', 12000], ['BUD', 6000], ['LAX', 3000]];
  var board = null;
  (function () {
    try { var j = JSON.parse(store('aci_arcade_log') || 'null'); if (Array.isArray(j)) board = j.filter(function (r) { return r && typeof r[0] === 'string' && isFinite(r[1]); }).map(function (r) { return [r[0].slice(0, 3), +r[1]]; }).slice(0, 8); } catch (e) {}
    if (!board || !board.length) board = SEED.slice();
  })();
  function hiScore() { return board[0][1]; }
  function drawBoard(me) {
    var ol = $('arBoard'); ol.textContent = '';
    board.forEach(function (r, i) {
      var li = document.createElement('li'), a = document.createElement('i'), b = document.createElement('b'), s = document.createElement('span');
      a.textContent = i + 1; b.textContent = r[0]; s.textContent = pad(r[1], 6); li.appendChild(a); li.appendChild(b); li.appendChild(s);
      if (i === me) li.className = 'me'; ol.appendChild(li);
    });
  }
  drawBoard(-1);

  var RANKS = [[3000, 'Held at the gate'], [9000, 'Carry-on only'], [20000, 'Papers in order'], [45000, 'Cleared customs'], [90000, 'Diplomatic pouch'], [200000, 'Known in seven ports'], [1e12, 'No further questions']];
  function rank(s) { for (var i = 0; i < RANKS.length; i++) if (s < RANKS[i][0]) return RANKS[i][1]; return RANKS[6][1]; }

  /* ---------- initials ---------- */
  var ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ-', slots = Array.prototype.slice.call(document.querySelectorAll('#arInit [role=spinbutton]')), ini = [0, 0, 0], armed = 0;
  (function () { var s = store('aci_arcade_me'); if (s && /^[A-Z-]{3}$/.test(s)) ini = s.split('').map(function (c) { return ABC.indexOf(c); }); })();
  function setSlot(i, v) { ini[i] = (v + 27) % 27; var c = ABC[ini[i]]; slots[i].textContent = c; slots[i].setAttribute('aria-valuenow', ini[i]); slots[i].setAttribute('aria-valuetext', c === '-' ? 'dash' : c); }
  slots.forEach(function (e, i) {
    setSlot(i, ini[i]);
    e.addEventListener('keydown', function (k) {
      if (k.altKey || k.ctrlKey || k.metaKey) return;
      var n = k.key;
      if (performance.now() < armed) { if (n !== 'Tab') k.preventDefault(); return; }
      if (n === 'ArrowUp') setSlot(i, ini[i] + 1); else if (n === 'ArrowDown') setSlot(i, ini[i] - 1);
      else if (n === 'ArrowLeft') slots[Math.max(0, i - 1)].focus(); else if (n === 'ArrowRight') slots[Math.min(2, i + 1)].focus();
      else if (n === 'Backspace') { setSlot(i, 0); slots[Math.max(0, i - 1)].focus(); }
      else if (n === 'Enter') sign();
      else if (/^[a-z-]$/i.test(n)) { setSlot(i, ABC.indexOf(n.toUpperCase())); if (i < 2) slots[i + 1].focus(); }
      else return;
      k.preventDefault(); tone('square', note(3 + i * 4), note(3 + i * 4), .06, .2, 0, 2600);
    });
  });
  $('arInit').addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('[data-s]') : null; if (b) { setSlot(+b.dataset.s, ini[+b.dataset.s] + +b.dataset.v); tone('square', note(3), note(3), .05, .2, 0, 2600); } });
  $('arInit').addEventListener('submit', function (e) { e.preventDefault(); sign(); });
  function sign() {
    if (!cab.classList.contains('ar-sign')) return;
    var n = ini.map(function (i) { return ABC[i]; }).join(''), row = [n, Math.floor(G.score)];
    store('aci_arcade_me', n); board.push(row); board.sort(function (a, b) { return b[1] - a[1]; }); board = board.slice(0, 8);
    store('aci_arcade_log', JSON.stringify(board)); drawBoard(board.indexOf(row)); hud = {};
    cab.classList.remove('ar-sign'); say('Signed ' + n + ', place ' + (board.indexOf(row) + 1)); [0, 7, 12].forEach(function (k, i) { tone('triangle', note(k), note(k), .3, .25, i * .07); });
    $('arAgain').focus({ preventScroll: true });
  }

  function gameOver() {
    if (G.attract) { newGame(Math.random() * 1e9, true); return; }
    setMode('over');
    var s = Math.floor(G.score), r = rank(s), q = s > board[board.length - 1][1] || board.length < 8;
    $('arRank').textContent = r; $('arFScore').textContent = s.toLocaleString('en-US'); $('arFHands').textContent = G.hands; $('arFPorts').textContent = G.ports; $('arFChain').textContent = G.bestChain;
    $('arShare').textContent = 'Copy brag';
    cab.classList.toggle('ar-sign', q); if (!q) drawBoard(-1);
    [0, -2, -4, -5, -12].forEach(function (n, i) { tone('triangle', note(n), note(n), .5, .22, .15 + i * .16); });
    say('Game over. ' + r + '. Score ' + s + ', ' + G.hands + ' handshakes.' + (q ? ' You made the logbook, enter three initials.' : ''));
    armed = performance.now() + 550; /* someone is still leaning on Space */
    (q ? slots[0] : $('arAgain')).focus({ preventScroll: true });
    if (ACI.log && G.hands) ACI.log('COURIER DOWN, ' + PORTS[G.sec[G.secI].p].name);
  }

  var demo = false;
  function start(seed) {
    if (!ready) return;
    speaker(); wake(); newGame(seed === undefined || typeof seed !== 'number' ? (Math.random() * 1e9) | 0 : seed, false);
    hud = {}; slow = acc = 0; cam.shake = cam.ab = cam.near = cam.flash = 0; cam.x = 0; cam.y = 10; bank = pitch = 0; cab.classList.remove('ar-sign');
    setMode('play');
    /* the coin, then the soundtrack, unless the visitor has switched the radio off */
    tone('square', note(14), note(14), .07, .19, 0, 4000); tone('square', note(19), note(19), .4, .19, .07, 4000);
    try { if (ACI.store.get('aci_audio') === '1' && !ACI.radio.on()) ACI.radio.set(true); } catch (e) {}
    if (!document.fullscreenElement) stage.scrollIntoView({ block: 'center', behavior: 'instant' });
    graceT = performance.now() + 700;
    canvas.focus({ preventScroll: true });
    banner('Cleared for departure', PORTS[0].name, GL.coarse ? 'Drag to steer' : 'Steer: mouse or arrows', PORTS[0].ink);
    say('Game started. Arrows or WASD steer, Space boosts, P pauses.');
    kick();
  }
  var WHY = { user: 'Paused. The jet will wait.', away: 'You looked away. The jet noticed.' };
  function pause(why) { if (mode !== 'play') return; setMode('paused'); $('arPauseWhy').textContent = WHY[why] || WHY.user; if (why === 'user') $('arResume').focus({ preventScroll: true }); render(1, 0); }
  function resume() { if (mode !== 'paused' || !ready) return; wake(); setMode('play'); acc = 0; graceT = performance.now() + 700; if (!document.fullscreenElement) stage.scrollIntoView({ block: 'center', behavior: 'instant' }); canvas.focus({ preventScroll: true }); kick(); }
  function quit() { newGame((Math.random() * 1e9) | 0, true); warmup(); setMode('attract'); cab.classList.remove('ar-sign'); maximise(false); $('arStart').focus({ preventScroll: true }); kick(); }

  $('arStart').addEventListener('click', start); $('arRestart').addEventListener('click', start);
  $('arAgain').addEventListener('click', function () { if (performance.now() >= armed) start(); });
  $('arResume').addEventListener('click', resume); $('arQuit').addEventListener('click', quit); $('arPause').addEventListener('click', function () { pause('user'); });
  $('arContact').addEventListener('click', function () { maximise(false); setTimeout(quitQuiet, 0); });
  function quitQuiet() { newGame((Math.random() * 1e9) | 0, true); warmup(); setMode('attract'); cab.classList.remove('ar-sign'); kick(); }
  $('arMute').addEventListener('click', function () {
    if (silent()) {
      /* speaker on: a sound choice, made for the cabinet (the radio is left as the visitor has it) */
      muted = false; own = true; try { sessionStorage.setItem('aci_arcade_snd', '1'); } catch (e) {}
      wake(); if (mode === 'play') engineOn();
    } else muted = true;
    store('aci_arcade_mute', muted ? '1' : '0'); speaker(); refocus();
  });
  function muteUI() { $('arMute').setAttribute('aria-pressed', silent() ? 'true' : 'false'); }
  muteUI();
  function refocus() { if (mode === 'play') canvas.focus({ preventScroll: true }); }

  $('arShare').addEventListener('click', function () {
    var b = this, url = location.origin + location.pathname + '#arcade';
    var txt = 'I moved ' + G.hands + ' handshake' + (G.hands === 1 ? '' : 's') + ' through ' + G.ports + ' port' + (G.ports === 1 ? '' : 's') + ' as the Night Courier. Score ' + Math.floor(G.score).toLocaleString('en-US') + '. Official status: ' + rank(G.score) + '. ' + url;
    function ok() { b.textContent = 'Copied'; say('Copied to clipboard'); setTimeout(function () { b.textContent = 'Copy brag'; }, 1800); }
    function old() { var ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; stage.appendChild(ta); ta.select(); var k = false; try { k = document.execCommand('copy'); } catch (e) {} ta.remove(); b.focus({ preventScroll: true }); if (k) ok(); }
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, old); else old(); } catch (e) { old(); }
  });

  /* ---------- fullscreen, with a stand-in where the API is video-only (iPhone) ---------- */
  var FS = !!(stage.requestFullscreen && document.fullscreenEnabled);
  function maximise(on) {
    if (FS) { try { if (on) { var p = stage.requestFullscreen({ navigationUI: 'hide' }); if (p && p.catch) p.catch(function () {}); } else if (document.fullscreenElement === stage) document.exitFullscreen(); } catch (e) {} return; }
    /* the screen leaves the flow: hold its place, or the page folds up behind
       it, the scroll position shifts and the footer thinks it was reached */
    if (on !== stage.classList.contains('ar-max')) { var bz = stage.parentNode; bz.style.height = on ? bz.offsetHeight + 'px' : ''; }
    stage.classList.toggle('ar-max', on); root.classList.toggle('ar-lock', on); fsUI(on); measure();
  }
  function fsUI(on) { var b = $('arFull'); b.setAttribute('aria-pressed', on ? 'true' : 'false'); claim(claimed); }
  $('arFull').addEventListener('click', function () { maximise(!(document.fullscreenElement === stage || stage.classList.contains('ar-max'))); graceT = performance.now() + 900; refocus(); });
  document.addEventListener('fullscreenchange', function () {
    var on = document.fullscreenElement === stage; fsUI(on); graceT = performance.now() + 900;
    if (!on && mode === 'play') pause('user'); /* the browser swallows the Escape that got us here */
  });

  /* ---------- keys: captured only while a game is actually running.
     Never stopPropagation: the page is listening for a certain code. ---------- */
  var KEY = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd', Space: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost' };
  var KON = 'arrowup,arrowup,arrowdown,arrowdown,arrowleft,arrowright,arrowleft,arrowright,b,a', kbuf = [];
  window.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (mode === 'paused') { if (e.target !== document.body && e.target !== root && !stage.contains(e.target)) return; /* typing elsewhere on the page */
      if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && !e.repeat && vis) { e.preventDefault(); resume(); } return; }
    if (mode !== 'play') return;
    var onBtn = e.target && e.target.closest && e.target.closest('button,a,input,textarea,select');
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (!e.repeat) { e.preventDefault(); pause('user'); } return; }
    var k = KEY[e.code] || KEY[e.key];
    if (k && !(k === 'boost' && onBtn)) { inp[k] = 1; if (/^(Arrow|Space)/.test(e.code) || /^(Arrow| $)/.test(e.key)) e.preventDefault(); }
    if (/^(PageUp|PageDown|Home|End)$/.test(e.key)) e.preventDefault();
    if (!e.repeat) { kbuf.push((e.key || '').toLowerCase()); if (kbuf.length > 10) kbuf.shift(); if (kbuf.join() === KON) { kbuf = []; G.shield = 20; G.boost = 1; fx('shield', G.x, G.y, G.D); } }
  });
  window.addEventListener('keyup', function (e) { var k = KEY[e.code] || KEY[e.key]; if (k) inp[k] = 0; });

  /* ---------- pointer. Mouse: the jet flies to the cursor. Finger: it
     follows the drag from wherever you put it down, so your thumb never
     has to be on top of the thing you are watching. ---------- */
  var rect = null;
  canvas.addEventListener('pointerdown', function (e) {
    if (mode !== 'play') return;
    if (e.pointerType === 'mouse') { if (e.button === 0) inp.mb = 1; }
    else if (held.pid === null) { held.pid = e.pointerId; held.x = e.clientX; held.y = e.clientY; held.tx = G.tx; held.ty = G.ty; }
    else { held.second = e.pointerId; inp.mb = 1; }
    try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', function (e) {
    if (mode !== 'play' || G.auto) return;
    if (e.pointerType === 'mouse') {
      if (!rect) rect = canvas.getBoundingClientRect();
      G.tx = clamp(((e.clientX - rect.left) / rect.width * 2 - 1) * 1.35, -1, 1) * XMAX;
      G.ty = lerp(YMAX, YMIN, clamp((e.clientY - rect.top) / rect.height * 1.35 - .2, 0, 1));
    } else if (e.pointerId === held.pid) {
      var k = 40 / Math.min(cssW, 620);
      G.tx = clamp(held.tx + (e.clientX - held.x) * k, -XMAX, XMAX); G.ty = clamp(held.ty - (e.clientY - held.y) * k, YMIN, YMAX);
      /* re-anchor at the limits so reversing direction answers at once */
      if (Math.abs(G.tx) === XMAX) { held.tx = G.tx; held.x = e.clientX; } if (G.ty === YMAX || G.ty === YMIN) { held.ty = G.ty; held.y = e.clientY; }
    }
  });
  function lift(e) { if (e.pointerType === 'mouse') inp.mb = 0; else if (e.pointerId === held.pid) held.pid = null; else if (e.pointerId === held.second) { held.second = null; inp.mb = 0; } }
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('contextmenu', function (e) { if (mode === 'play') e.preventDefault(); });
  addEventListener('scroll', function () { rect = null; }, { passive: true });
  (function () {
    var b = $('arBoostBtn');
    function set(on) { return function (e) { if (mode !== 'play') return; if (on) { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} } inp.boost = on; b.classList.toggle('down', !!on); }; }
    b.addEventListener('pointerdown', set(1)); b.addEventListener('pointerup', set(0)); b.addEventListener('pointercancel', set(0));
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  })();

  var padStart = false, padAny = false;
  addEventListener('gamepadconnected', function () { padAny = true; });
  function pads() {
    if (!padAny) return;
    var l = []; try { l = navigator.getGamepads(); } catch (e) {}
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected) {
      var p = l[i], b = p.buttons, B = function (n) { return b[n] && b[n].pressed ? 1 : 0; }, dz = function (v) { return Math.abs(v) < .16 ? 0 : v; };
      inp.gx = dz(p.axes[0] || 0) + B(15) - B(14); inp.gy = -dz(p.axes[1] || 0) + B(12) - B(13); inp.mb = B(0) || B(7);
      if (B(9) && !padStart) { padStart = true; if (mode === 'play') pause('user'); } else if (!B(9)) padStart = false;
      return;
    }
  }

  /* ---------- the loop ---------- */
  var ready = false, vis = false, running = false, enrolled = false, lastT = 0, graceT = 0, claimed = false, still = false, retired = false;
  /* covering: the cabinet is the whole screen and opaque, so the world behind it stops drawing */
  var covering = 0;
  function claim(on) {
    var c = on && (document.fullscreenElement === stage || stage.classList.contains('ar-max')) ? 1 : 0;
    if (on !== claimed || c !== covering) { claimed = on; covering = c; ACI.claim('arcade', on, c); }
  }
  function warmup() { for (var i = 0; i < 500; i++) step(); G.pD = G.D; G.px = G.x; G.py = G.y; }
  function kick() {
    if (!ready || running) return;
    if (!vis || document.hidden) return;
    running = true; lastT = 0;
    /* a context lost in a hidden tab leaves its task parked: never add a second */
    if (!enrolled) { enrolled = true; ACI.addTask(frame); }
  }
  function stop() { running = enrolled = false; claim(false); return false; }
  /* the shared loop drops a task that throws, silently; catch it here so a
     fault ends in the unplugged panel instead of a frozen picture */
  function frame(t) { try { return tick(t); } catch (e) { GL.oops('arcade', e); fail(e); enrolled = false; return false; } }
  function tick(t) {
    if (!running || !ready || !vis || document.hidden) return stop();
    var idle = mode === 'attract' || mode === 'over';
    if (mode === 'paused' || (idle && ACI.rm() && still)) return stop();
    if (idle && ACI.rm()) { try { render(1, 0); } catch (e) { fail(e); } still = true; return stop(); }
    still = false; claim(true);
    var raw = lastT ? t - lastT : 16; lastT = t;
    var dt = Math.min(.25, raw / 1000), ts = 1;
    if (slow > 0) { slow -= dt; ts = .38; }
    if (mode === 'play') pads();
    acc += dt * ts;
    var n = 0;
    while (acc >= DT && mode !== 'paused') { step(); acc -= DT; if (++n > 20) { acc = 0; break; } }
    try { render(clamp(acc / DT, 0, 1), Math.min(.1, dt)); } catch (e) { fail(e); return stop(); }
    if (mode === 'play') { engineTick(); hudTick(); }
    gov.tick(raw);
    if (gov.beaten() && !GL.force) return retire();
  }
  function fail() { ready = false; claim(false); running = false; if (mode === 'play') setMode('paused'); cab.classList.remove('ar-live', 'ar-warming'); root.classList.remove('ar-room'); $('arOffWhy').textContent = 'The picture tube gave out. Reload the page to bring the cabinet back.'; maximise(false); }

  /* Smallest picture and still a slideshow: a jet nobody can steer is not a
     game. The run ends unsigned, the cabinet goes dark for the rest of this
     page and gives its GPU back, and the unplugged card says why in terms of
     this device, not the browser. */
  function retire() {
    GL.note('arcade', 'retired', 'beaten');
    retired = true; ready = false; running = enrolled = false; claim(false);
    var had = stage.contains(document.activeElement), way = cab.querySelector('.ar-off a');
    demo = false; setMode('attract'); /* engine note off, keys let go, the page's own chrome back */
    cab.classList.remove('ar-live', 'ar-warming', 'ar-attract', 'ar-demo', 'ar-sign');
    maximise(false);
    $('arOffWhy').textContent = 'Night Courier needs more graphics power than this device has to spare. Everything else on the tape plays fine.';
    say('Night Courier has stopped: it needs more graphics power than this device has to spare.');
    /* the key or the stick they were on has gone: the card's way out takes the focus */
    if (had && way) way.focus({ preventScroll: true });
    var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
    return false;
  }

  function measure() { cssW = stage.clientWidth || 2; cssH = stage.clientHeight || 2; rect = null; still = false; if (ready && !running) { if (mode === 'paused') render(1, 0); else kick(); } }

  function boot() {
    if (gl || ready) return;
    cab.classList.add('ar-warming');
    /* always: the cabinet only flies when somebody presses its key, and it stops
       the picture behind it while it does, so a bench earned by the pictures
       that run unasked does not keep it dark. Its own governor decides. */
    gl = GL.create(canvas, { name: 'arcade', always: true, power: 'high-performance', onLost: function () { if (retired) return; maximise(false); $('arOffWhy').textContent = 'Signal lost. The cabinet is trying the other fuse.'; if (mode === 'play') setMode('paused'); ready = false; claim(false); running = false; cab.classList.remove('ar-live', 'ar-warming'); }, onRestored: function () { if (retired) return; cab.classList.add('ar-warming'); build(live); } });
    if (!gl) { cab.classList.remove('ar-warming'); return; }
    build(live);
  }
  function live() {
    if (!G) { newGame(1986, true); warmup(); setMode('attract'); }
    measure(); viewT = Math.max(3, viewT); render(1, 0);
    if (gl.getError() && !gl.isContextLost()) throw new Error('GL state');
    ready = true; cab.classList.remove('ar-warming'); cab.classList.add('ar-live'); rest();
    kick();
  }

  /* test hooks: drive the sim without waiting for a renderer. Only under a
     debug switch (ACI.dbg.arcade; __acArcade is the old name the rigs still use). */
  GL.hook('arcade', {
    state: function () { return G && { mode: mode, score: Math.floor(G.score), hull: G.hull, combo: G.combo, hands: G.hands, rings: G.rings, near: G.near, ports: G.ports, port: PORTS[G.sec[G.secI].p].name, boost: G.boost, boosting: G.boosting, shield: G.shield, inv: G.inv, t: G.t, d: G.D, x: G.x, y: G.y, v: G.v, dead: G.dead, boxes: G.box.length, bolts: G.bolt.map(function (b) { return [Math.round(b.d - G.D), b.on]; }), scale: gov.scale(), running: running, sprites: sN }; },
    start: function (seed) { start(seed); return this.state(); },
    step: function (s) { var n = Math.round(s / DT), m = mode; quiet = true; while (n-- > 0 && mode === m) step(); quiet = false; G.pD = G.D; G.px = G.x; G.py = G.y; if (ready) { render(1, 0); if (mode === 'play') hudTick(); } return this.state(); },
    god: function (b) { G.god = !!b; return G.god; },
    auto: function (b) { G.auto = !!b; return G.auto; }
  }, '__acArcade');

  /* Demo play for src/fx/show.js: the real game, engine note, score and all, with
     the cabinet's own pilot on the stick. It can't lose and signs nothing. */
  ACI.arcade = {
    ready: function () { return ready; },
    warm: function () { if (!pre) return; pre.disconnect(); if (!gl) boot(); }, /* no WebGL: there is no observer and nothing to warm */
    demo: function (go) {
      if (!go) { if (demo) { demo = false; cab.classList.remove('ar-demo'); if (mode !== 'attract') quitQuiet(); } return; }
      if (!ready || mode === 'play') return;
      start(1986); demo = true; cab.classList.add('ar-demo');
      G.auto = G.god = true;
    }
  };

  if (!GL.supported(true)) {
    /* The card's printed words are for a browser with no 3D to offer. Where
       the engine holds the cabinet back for this machine's pace instead, the
       card says that. */
    if (/^benched/.test(GL.why ? GL.why() : '')) $('arOffWhy').textContent = 'This device could not keep its 3D pictures moving a moment ago, so the cabinet is resting. Everything else on the tape plays fine.';
    return;
  }
  cab.classList.add('ar-warming');
  if (window.ResizeObserver) new ResizeObserver(measure).observe(stage); else addEventListener('resize', measure);
  /* build a screen early so nobody watches shaders compile, play only when seen */
  /* (built ahead of the scroll, the cabinet draws one frame nobody sees: that chain goes back too) */
  var restT = 0;
  function rest() { clearTimeout(restT); if (!vis) restT = setTimeout(function () { if (!vis && post && ready && mode !== 'play') post.dispose(); }, 8000); }
  var pre = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { pre.disconnect(); GL.live(boot); } }); }, { rootMargin: GL.NEAR });
  pre.observe(stage);
  new IntersectionObserver(function (es) {
    var r = es[es.length - 1].intersectionRatio; vis = r > .14; /* a sliver at the foot of the page keeps its last frame: the finale needs the GPU more */
    if (mode === 'play' && r < .45 && performance.now() > graceT) pause('away');
    if (vis) { still = false; kick(); }
    /* eight seconds off screen and the post chain goes back to the GPU; the next frame drawn rebuilds it */
    rest();
  }, { threshold: [0, .03, .14, .2, .45, .6, .9] }).observe(stage);
  document.addEventListener('visibilitychange', function () { if (document.hidden) pause('away'); else kick(); });
  addEventListener('blur', function () { pause('away'); });
  stage.addEventListener('focusout', function (e) { if (mode === 'play' && e.relatedTarget && !stage.contains(e.relatedTarget)) pause('away'); });
  ACI.on('fx', function () { still = false; kick(); });
})();
