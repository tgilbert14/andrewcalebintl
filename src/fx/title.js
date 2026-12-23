/* ============================================================
   THE TITLE — "ANDREW CALEB" as extruded liquid chrome.
   A small canvas of its own inside the h1, so it scrolls, settles
   (html.bt-land) and shrinks for the tape flip exactly as the text it
   stands in for, with nothing to keep in sync.

   The letters are Audiowide's own outlines. They are used twice: swept
   back into real side walls, and measured into a distance field that
   gives the faces their bevel, so the edge stays a true edge at any
   size. The metal reflects the bay behind it: violet, magenta, amber,
   the horizon as one hard line, dark water, first swell.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, GL = ACI && ACI.GL, root = document.documentElement;
  var h1 = document.querySelector('.hero-h1'), span = h1 && h1.querySelector('span');
  if (!span || !GL || !ACI.on || !GL.supported()) return;
  var node = span.firstChild, text = node && node.nodeType === 3 ? node.data : '';

  /* thousandths of an em, y up, baseline 0, caps 700 */
  var GLYPH = {
    A: 'M761 0H634V172H188V0H61V350Q61 427 87 491Q113 556 160 602Q207 648 271 674Q335 700 411 700H697Q710 700 722 695Q733 690 742 682Q751 673 756 661Q761 649 761 636ZM188 299H634V573H411Q405 573 386 572Q367 570 343 563Q318 556 291 542Q263 528 240 503Q217 478 202 441Q188 403 188 350Z',
    N: 'M773 54Q773 41 768 29Q763 17 755 9Q746 0 734 -5Q723 -10 709 -10Q698 -10 686 -5Q674 -1 665 9L201 493V0H74V646Q74 666 85 681Q96 697 113 705Q131 712 150 709Q169 705 183 691L646 207V700H773Z',
    D: 'M772 293Q772 229 750 175Q728 122 689 83Q650 44 596 22Q542 0 479 0H137Q123 0 111 5Q100 10 91 18Q83 27 78 39Q73 50 73 64V636Q73 649 78 661Q83 673 91 682Q100 690 111 695Q123 700 137 700H479Q542 700 596 678Q650 656 689 617Q728 579 750 525Q772 471 772 407ZM646 407Q646 444 634 475Q622 506 600 528Q578 549 547 561Q517 573 479 573H200V127H479Q517 127 547 139Q578 151 600 173Q622 194 634 225Q646 255 646 293Z',
    R: 'M773 465Q773 421 763 387Q752 353 734 327Q715 301 691 282Q667 264 641 252Q615 240 589 234Q562 229 539 229L804 0H607L343 229H251V356H539Q562 358 582 366Q602 374 616 388Q631 401 639 421Q646 440 646 465V545Q646 556 644 561Q641 567 637 570Q633 572 628 573Q624 573 620 573H201V0H74V636Q74 649 79 661Q83 673 92 682Q101 690 112 695Q124 700 138 700H620Q662 700 691 685Q721 669 739 646Q757 623 765 596Q773 569 773 546Z',
    E: 'M649 286H249V414H649ZM707 0H249Q222 0 191 9Q160 19 133 40Q106 61 89 95Q71 129 71 178V636Q71 649 76 661Q81 673 89 682Q98 690 109 695Q121 700 135 700H707V573H198V178Q198 153 211 140Q224 127 250 127H707Z',
    W: 'M968 700L851 44Q847 24 833 10Q819 -4 800 -8Q780 -11 762 -3Q744 4 734 21L501 403L269 21Q260 7 246 -1Q231 -9 215 -9Q192 -9 174 6Q157 21 153 44L35 700H164L248 238L448 557Q456 571 470 579Q485 587 501 587Q518 587 532 579Q546 571 556 557L755 238L839 700Z',
    C: 'M701 0H243Q225 0 205 4Q185 8 165 17Q145 26 127 40Q109 54 95 73Q81 93 73 119Q64 146 64 178V522Q64 540 69 560Q73 580 82 600Q90 620 104 638Q119 656 138 670Q158 684 184 692Q210 700 243 700H701V573H243Q218 573 205 560Q191 547 191 521V178Q191 154 205 140Q218 127 243 127H701Z',
    L: 'M717 0H138Q124 0 112 5Q101 10 92 18Q83 27 79 39Q74 50 74 64V700H201V127H717Z',
    B: 'M772 154Q772 130 764 104Q756 77 738 54Q720 31 690 15Q661 0 619 0H137Q123 0 111 5Q100 10 91 18Q83 27 78 39Q73 50 73 64V636Q73 649 78 661Q83 673 91 682Q100 690 111 695Q123 700 137 700H562Q585 700 612 692Q639 684 662 665Q685 647 700 618Q716 588 716 546V522Q716 488 705 449Q693 411 668 376Q690 363 709 344Q728 326 742 301Q756 277 764 246Q772 215 772 178ZM646 178Q646 203 638 223Q630 243 616 257Q602 271 582 279Q562 286 537 286H250V414H479Q504 414 524 422Q544 429 559 443Q573 458 580 477Q588 497 588 522V546Q588 573 562 573H200V127H619Q622 127 627 127Q632 128 636 130Q640 133 643 139Q646 145 646 155Z'
  };
  var WORDS = text.trim().split(/\s+/);
  /* somebody changed the name: the painted title is already right */
  if (!WORDS[0] || WORDS.length > 4 || /[^A-Z ]/.test(text.trim()) || !WORDS.join('').split('').every(function (c) { return GLYPH[c]; })) return;
  var ASC = 2027 / 2048;                         /* top of the inline box to the baseline, in em */
  var PX = 112, PAD = .30, CAP = .7;             /* distance field: texels per em, margin, cap height */
  /* where a real letter would catch the sun: word, letter, corner */
  var STARS = [[0, 1, 773, 700], [0, 5, 35, 700], [0, 0, 697, 700], [0, 4, 707, 700], [1, 0, 701, 700], [1, 2, 74, 700], [1, 3, 707, 700], [0, 3, 804, 0], [1, 1, 761, 0], [1, 4, 740, 668]];

  /* ---------- shaders ---------- */
  /* Page pixels in, perspective out: the face plane lands exactly on the
     DOM text, and everything behind it runs to a vanishing point below,
     which is where the sun is. */
  var COM = [
    'uniform vec2 uSz,uVp;uniform vec3 uC;uniform vec2 uTilt;uniform float uF,uEm;',
    'vec4 put3(vec3 p){vec3 q=p-uC;float a=sin(uTilt.x),b=cos(uTilt.x),c=sin(uTilt.y),d=cos(uTilt.y);q=vec3(q.x*b+q.z*a,q.y,q.z*b-q.x*a);q=vec3(q.x,q.y*d-q.z*c,q.z*d+q.y*c);q+=uC;',
    ' float w=1.-q.z/uF;vec2 s=(uVp*w+(q.xy-uVp))/uSz*2.-w;return vec4(s.x,-s.y,-q.z/uF*.5*w,w);}\n'
  ].join('\n');
  /* e: -1 straight down .. 1 straight up. The bay's own dusk, lifted to
     metal: chrome is what it reflects plus a little more contrast. */
  var ENV = [
    'uniform float uT;uniform vec4 uAu;',
    'vec3 env(float e,float az){vec3 c=mix(vec3(1.,.84,.46),vec3(1.,.50,.52),smoothstep(0.,.13,e));c=mix(c,vec3(1.,.42,.92),smoothstep(.09,.26,e));c=mix(c,vec3(.62,.52,1.08),smoothstep(.22,.44,e));c=mix(c,vec3(.90,.98,1.12),smoothstep(.40,.66,e));',
    ' vec3 g=mix(vec3(.10,.012,.24),vec3(.34,.10,.70),smoothstep(-.03,-.27,e));g=mix(g,vec3(1.,.82,.98),smoothstep(-.22,-.58,e));g+=vec3(1.,.42,.30)*.16*smoothstep(.55,1.,sin(e*46.+sin(az*7.+uT*1.1)*1.3))*smoothstep(-.05,-.2,e)*smoothstep(-.7,-.4,e);',
    ' c=mix(g,c,smoothstep(-.012,.012,e));return c+vec3(1.25,1.05,.85)*exp(-abs(e)*46.);}\n'
  ].join('\n');

  var FACE_VS = COM + 'in vec4 q,uv;uniform vec2 uMir;out vec2 U,E;void main(){vec3 p=vec3(q.xy,0.);if(uMir.x>.5)p.y=uMir.y+(uMir.y-p.y)*.62;U=uv.xy;E=uv.zw;gl_Position=uMir.x>.5&&q.z<.5?vec4(2.,2.,2.,1.):put3(p);}';
  var FACE_FS = ENV + [
    'in vec2 U,E;out vec4 o;uniform sampler2D uD;uniform vec2 uPx,uTilt,uMir;uniform float uEm,uSw,uK,uW;',
    'void main(){vec2 u=U;if(uMir.x>.5){float dy=E.y;u.x+=(sin(dy*52.+uT*2.6)*.012+sin(dy*23.-uT*1.7)*.012)*uPx.x*112.*(.3+dy*2.);}',
    ' vec2 s=texture(uD,u).rg;float d=s.x,aa=max(fwidth(d),1e-4)*.62;float a=smoothstep(-aa,aa,d);',
    ' vec2 g=vec2(texture(uD,u+vec2(uPx.x,0.)).g-texture(uD,u-vec2(uPx.x,0.)).g,texture(uD,u+vec2(0.,uPx.y)).g-texture(uD,u-vec2(0.,uPx.y)).g)*56.;', /* unit slope at the rim, 0 on the crown */
    ' float t=clamp(s.y/.046,0.,1.),y=E.y/.7;',
    /* two surfaces: a rounded rim, then a face bowed over the cap height */
    ' vec2 n=-g*mix(1.05,.10,smoothstep(.12,.95,t));float wob=sin(E.x*5.+uT*.55)*.035+sin(E.x*11.3-uT*.8)*.014;',
    ' float e=(y-.47)*1.62+n.y*.85+wob*(1.+uAu.x)+uTilt.y*2.2;float az=E.x*.5+n.x*1.4+uTilt.x*3.;vec3 c=env(clamp(e,-1.,1.),az);',
    /* key light upper left, rim light from the sun below */
    ' float rim=1.-smoothstep(.10,.62,t);float key=max(dot(normalize(vec3(n,.62)),normalize(vec3(-.42,.80,.42))),0.);c=mix(c,c*.72,rim*.5);',
    ' c+=vec3(.92,.98,1.12)*pow(key,9.)*1.05*rim;c+=vec3(1.,.30,.72)*max(-n.y,0.)*rim*(.42+uAu.x*.5);c+=vec3(.10,.75,1.)*max(-n.x*.8,0.)*rim*.35;',
    ' c+=vec3(.75,.85,.95)*smoothstep(.016,.004,s.x)*(.45+.55*n.y);',
    ' float sw=E.x+(y-.5)*.34-uSw,b=exp(-sw*sw*34.);c+=vec3(1.,.95,.98)*b*(.30+.75*rim)*uK;c+=vec3(1.,.5,.8)*exp(-pow(sw+.36,2.)*120.)*.22*uK;',
    ' float m=max(c.r,max(c.g,c.b));c*=m>.86?(.86+.16*(1.-exp(-(m-.86)*1.7)))/m:1.;c+=max(m-1.1,0.)*.10;',
    ' if(uMir.x>.5){float f=smoothstep(.34,.0,E.y)*(.55+.45*sin(E.y*64.+uT*3.));o=vec4(c*vec3(.95,.55,.95),0.)*a*f*.14*uW;return;}',
    /* what the letters do to the air round them: a dark seat, then light */
    ' float x=max(-d,0.);float seat=.50*exp(-x*26.);vec3 h=vec3(1.,.05,.85)*exp(-x*13.)*(.30+uAu.x*.60)+vec3(.15,.80,1.)*exp(-x*70.)*(.34+uAu.y*.25);h*=smoothstep(.30,.18,x);seat*=smoothstep(.30,.18,x);',
    ' o=vec4(mix(h,c,a),mix(seat,1.,a));}'
  ].join('\n');

  var WALL_VS = COM + 'in vec4 pn;in float k;uniform float uDp;out vec2 N;out float K;out vec2 P;void main(){N=pn.zw;K=k;P=pn.xy;gl_Position=put3(vec3(pn.xy,-k*uDp));}';
  var WALL_FS = ENV + [
    'in vec2 N,P;in float K;out vec4 o;uniform vec2 uTilt;uniform float uSw,uEm,uK;void main(){vec2 n=normalize(N);float up=-n.y;',
    /* the walls look down at the sun road and sideways at the coast */
    ' vec3 c=mix(vec3(.42,.02,.52),vec3(.10,.02,.32),smoothstep(-.8,.7,up));c+=vec3(1.,.34,.46)*pow(max(-up,0.),2.)*(.55+uAu.x*.5);c+=vec3(.05,.55,.85)*pow(max(-n.x,0.),3.)*.42+vec3(1.,.10,.70)*pow(max(n.x,0.),3.)*.32;',
    ' c*=mix(1.05,.16,pow(K,.55));c+=vec3(1.,.45,.85)*smoothstep(.05,.0,K)*.35+mix(vec3(1.,.10,.85),vec3(.10,.70,1.),up*.5+.5)*smoothstep(.93,1.,K)*(.40+uAu.x*.5);',
    ' o=vec4(c,1.);}'
  ].join('\n');

  var STAR_VS = COM + 'in vec2 q;in vec4 st;uniform float uSw,uK,uSt;out vec2 U;out float B;void main(){float s=(st.z-uSw);float tw=pow(max(sin(uT*.55+st.w*6.283),0.),24.);B=min(exp(-s*s*22.)*uK*1.1+tw*.62*uSt,1.15);U=q;vec4 c=put3(vec3(st.xy,uEm*.02));float r=uEm*(.16+.46*B);c.xy+=q*r/uSz*2.*c.w;gl_Position=B<.02?vec4(2.,2.,2.,1.):c;}'.replace('void main', 'uniform float uT;void main');
  var STAR_FS = 'in vec2 U;in float B;out vec4 o;void main(){vec2 a=abs(U);float r=length(U);float f=smoothstep(1.,.0,r);float x=.010/(a.y+.010)*pow(max(1.-a.x,0.),2.6)+.010/(a.x+.010)*pow(max(1.-a.y,0.),2.6);vec2 d=abs(vec2(U.x+U.y,U.x-U.y))*.7071;float y=(.006/(d.x+.006)*pow(max(1.-d.y*2.1,0.),3.)+.006/(d.y+.006)*pow(max(1.-d.x*2.1,0.),3.))*.5;vec3 c=vec3(1.,.96,1.)*(x+y+exp(-r*r*190.)*1.2)+mix(vec3(1.,.35,.85),vec3(.35,.85,1.),r)*exp(-r*5.)*.30;o=vec4(c*f*B,0.);}';

  /* ---------- geometry, built once in em ---------- */
  /* outline -> loops of [x, y], each curve cut fine enough to be round at 200px */
  function flat(d) {
    var out = [], cur = null, x = 0, y = 0;
    d.replace(/([MLHVQZ])([^MLHVQZ]*)/g, function (_, c, a) {
      var n = a.trim() ? a.trim().split(/[ ,]+/).map(Number) : [];
      if (c === 'M') { cur = []; out.push(cur); x = n[0]; y = n[1]; cur.push([x, y]); }
      else if (c === 'L') { x = n[0]; y = n[1]; cur.push([x, y]); }
      else if (c === 'H') { x = n[0]; cur.push([x, y]); }
      else if (c === 'V') { y = n[0]; cur.push([x, y]); }
      else if (c === 'Q') for (var i = 1, m = Math.hypot(n[2] - x, n[3] - y) > 50 ? 5 : 2, x0 = x, y0 = y; i <= m; i++) {
        var t = i / m, u = 1 - t; x = u * u * x0 + 2 * u * t * n[0] + t * t * n[2]; y = u * u * y0 + 2 * u * t * n[1] + t * t * n[3]; cur.push([x, y]);
      }
      return '';
    });
    return out.map(function (l) {
      l = l.filter(function (p, i) { var q = l[(i + 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .5; });
      return l.map(function (p) { return [p[0] / 1000, p[1] / 1000]; });
    });
  }
  var word = [];   /* {ch: [{x, loops}], w: em, u0, v0: texel origin} */
  var TW = 0, TH = 0, field = null, mesh = null;

  /* Letter positions come from the browser, so kerning and spacing are its. */
  function letters() {
    var i = 0, fs = parseFloat(getComputedStyle(h1).fontSize) || 16, k = h1.offsetWidth ? h1.getBoundingClientRect().width / h1.offsetWidth || 1 : 1, r = document.createRange();
    return WORDS.map(function (w) {
      i = text.indexOf(w, i); var x0 = 0, c = [];
      for (var j = 0; j < w.length; j++) { r.setStart(node, i + j); r.setEnd(node, i + j + 1); var b = r.getBoundingClientRect(); if (!j) x0 = b.left; c.push({ c: w[j], x: (b.left - x0) / k / fs }); }
      i += w.length;
      return c;
    });
  }
  /* exact distance to the outline, a band of rows of one letter per job: a
     whole letter is a 40 ms task on a desk and four times that on a phone,
     and the cold open is on screen while this runs (start() packs the bands
     into slices) */
  function plan() {
    word = letters().map(function (c) {
      var l = c[c.length - 1];
      return { ch: c.map(function (g) { return { x: g.x, loops: flat(GLYPH[g.c]) }; }), w: l.x + 1.02 };
    });
    var sane = word.every(function (w) { return w.ch.every(function (g, i) { return !i || (g.x - w.ch[i - 1].x > .4 && g.x - w.ch[i - 1].x < 1.4); }); });
    if (!sane) throw new Error('title: the face is not in yet');
    TH = 0; TW = 0;
    word.forEach(function (w) { w.tw = Math.ceil((w.w + PAD * 2) * PX); w.th = Math.ceil((CAP + PAD * 2) * PX); w.v0 = TH; TH += w.th; TW = Math.max(TW, w.tw); });
    field = new Float32Array(TW * TH).fill(-PAD);
    var jobs = [];
    word.forEach(function (w) { w.ch.forEach(function (g) { for (var y = 0; y < w.th; y += BAND) jobs.push(measure.bind(null, w, g, y)); }); });
    return jobs;
  }
  var BAND = 24;
  function measure(w, g, y0) {
    var S = [], i, x, y, y1 = Math.min(w.th, y0 + BAND);
    g.loops.forEach(function (l) { l.forEach(function (p, i) { var q = l[(i + 1) % l.length], dx = q[0] - p[0], dy = q[1] - p[1]; S.push(p[0] + g.x, p[1], dx, dy, 1 / (dx * dx + dy * dy)); }); });
    var a = Math.max(0, Math.floor((g.x - .02) * PX)), b = Math.min(w.tw, Math.ceil((g.x + 1.02 + PAD * 2) * PX));
    for (y = y0; y < y1; y++) for (x = a; x < b; x++) {
      var px = (x + .5) / PX - PAD, py = (y + .5) / PX - PAD, m = 9, on = false;
      for (i = 0; i < S.length; i += 5) {
        var ex = px - S[i], ey = py - S[i + 1], dx = S[i + 2], dy = S[i + 3], t = (ex * dx + ey * dy) * S[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
        var fx = ex - dx * t, fy = ey - dy * t, d = fx * fx + fy * fy; if (d < m) m = d;
        if ((ey >= 0) !== (ey - dy >= 0) && ex < dx * ey / dy) on = !on;
      }
      m = Math.sqrt(m); var o = (w.v0 + y) * TW + x; if (!on) m = -m; if (m > field[o]) field[o] = m;
    }
  }
  /* second channel: the same field, softened, so the ridge down the middle
     of each stroke is poured rather than chiselled */
  function pour() {
    var a = new Float32Array(field.length), b = new Float32Array(field.length), i, x, y, n = field.length;
    for (i = 0; i < n; i++) a[i] = Math.min(.058, Math.max(-.02, field[i]));
    for (var pass = 0; pass < 2; pass++) {
      for (y = 0; y < TH; y++) for (x = 0; x < TW; x++) { i = y * TW + x; b[i] = (a[x ? i - 1 : i] + a[i] * 2 + a[x < TW - 1 ? i + 1 : i]) / 4; }
      for (i = 0; i < n; i++) a[i] = (b[i >= TW ? i - TW : i] + b[i] * 2 + b[i < n - TW ? i + TW : i]) / 4;
    }
    var out = new Float32Array(n * 2);
    for (i = 0; i < n; i++) { out[i * 2] = field[i]; out[i * 2 + 1] = a[i]; }
    field = out;
  }
  function walls() {
    var P = [], K = [], I = [];
    word.forEach(function (w, wi) {
      w.i0 = I.length;
      w.ch.forEach(function (g) { g.loops.forEach(function (l) {
        var n = l.length, nr = l.map(function (p, i) { var q = l[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], s = Math.hypot(dx, dy); return [dy / s, -dx / s]; });
        /* the two contour directions disagree about outside; the field knows */
        var p0 = l[0], q0 = l[1], ox = (p0[0] + q0[0]) / 2 + nr[0][0] * .02 + g.x, oy = (p0[1] + q0[1]) / 2 + nr[0][1] * .02;
        var s = field[((w.v0 + Math.floor((oy + PAD) * PX)) * TW + Math.floor((ox + PAD) * PX)) * 2] > 0 ? -1 : 1;
        l.forEach(function (p, i) {
          var q = l[(i + 1) % n], A = nr[i], pr = nr[(i + n - 1) % n], nx = nr[(i + 1) % n], b = P.length / 4;
          function sm(o) { return A[0] * o[0] + A[1] * o[1] > .72 ? [(A[0] + o[0]) * s, (A[1] + o[1]) * s] : [A[0] * s, A[1] * s]; }
          var n0 = sm(pr), n1 = sm(nx);
          [[p, n0, 0], [q, n1, 0], [q, n1, 1], [p, n0, 1]].forEach(function (v) { P.push(v[0][0] + g.x, v[0][1], v[1][0], -v[1][1]); K.push(v[2]); });
          I.push(b, b + 1, b + 2, b, b + 2, b + 3);
        });
      }); });
    });
    mesh = { em: new Float32Array(P), pn: new Float32Array(P.length), k: new Float32Array(K), i: new Uint16Array(I) };
    /* which word each vertex rides with, for the two-line layout */
    var v = 0; mesh.w = new Uint8Array(K.length);
    word.forEach(function (w, wi) { w.ch.forEach(function (g) { g.loops.forEach(function (l) { for (var i = 0; i < l.length * 4; i++) mesh.w[v++] = wi; }); }); });
  }

  /* ---------- GPU ---------- */
  var cv = document.createElement('canvas'); cv.className = 'tl-canvas'; cv.setAttribute('aria-hidden', 'true');
  var gl = null, R = null, L = null, dead = false, seen = true, T = 0, last = 0, tx = 0, ty = 0, mx = 0, my = 0, sweep = -9, dpr = 1, rolling = false;
  var qF = new Float32Array(WORDS.length * 24), uF = new Float32Array(WORDS.length * 24), sA = new Float32Array(STARS.length * 4);

  function build() {
    R = {
      face: GL.prog(gl, FACE_VS, FACE_FS), wall: GL.prog(gl, WALL_VS, WALL_FS), star: GL.prog(gl, STAR_VS, STAR_FS), t: gl.createTexture()
    };
    gl.bindTexture(gl.TEXTURE_2D, R.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, TW, TH, 0, gl.RG, gl.FLOAT, field);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
    R.faces = GL.mesh(gl, R.face, { q: { data: qF, size: 4, dyn: true }, uv: { data: uF, size: 4, dyn: true } });
    R.walls = GL.mesh(gl, R.wall, { pn: { data: mesh.pn, size: 4, dyn: true }, k: { data: mesh.k, size: 1 } }, mesh.i);
    R.stars = GL.mesh(gl, R.star, { q: { data: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), size: 2 }, st: { data: sA, size: 4, div: 1, dyn: true } });
  }
  /* Where the browser put the words. The only layout read here, and never in a frame. */
  function layout() {
    if (!R || dead) return false;
    var b = h1.getBoundingClientRect(), k = h1.offsetWidth ? b.width / h1.offsetWidth : 0; if (!k || b.height < 4) return false;
    var fs = parseFloat(getComputedStyle(h1).fontSize), r = document.createRange(), i = 0, W = [], lo = 1e9, hi = -1e9, tp = 1e9, bt = -1e9;
    WORDS.forEach(function (w, n) {
      i = text.indexOf(w, i); r.setStart(node, i); r.setEnd(node, i + 1); i += w.length;
      var c = r.getBoundingClientRect(), x = (c.left - b.left) / k, y = (c.top - b.top) / k + ASC * fs;
      W.push([x, y]); lo = Math.min(lo, x); hi = Math.max(hi, x + word[n].w * fs); tp = Math.min(tp, y - CAP * fs); bt = Math.max(bt, y);
    });
    var side = Math.min(.7 * fs, Math.max(4, b.left / k + lo)), up = .62 * fs, dn = .78 * fs;
    L = { fs: fs, x: lo - side, y: tp - up, w: hi - lo + side * 2, h: bt - tp + up + dn, cx: (lo + hi) / 2, cy: (tp + bt) / 2, base: bt };
    cv.style.left = L.x + 'px'; cv.style.top = L.y + 'px'; cv.style.width = L.w + 'px'; cv.style.height = L.h + 'px';
    dpr = Math.min(GL.coarse ? 2.5 : 2, Math.max(1.5, window.devicePixelRatio || 1), Math.sqrt((GL.coarse ? 9e5 : 1.8e6) / (L.w * L.h)));
    if (lean) dpr = Math.max(1, dpr * .7);
    cv.width = Math.round(L.w * dpr); cv.height = Math.round(L.h * dpr);
    var ox = L.x, oy = L.y, v = 0, run = 0;
    W.forEach(function (p, n) {
      var w = word[n], x0 = p[0] - ox - PAD * fs, y1 = p[1] - oy + PAD * fs, x1 = x0 + w.tw / PX * fs, y0 = y1 - w.th / PX * fs, u1 = w.tw / TW, v0 = w.v0 / TH, v1 = (w.v0 + w.th) / TH;
      /* E: em along the whole title and above this baseline; the light runs through both lines */
      w.run = run; run += w.w - .1;
      [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach(function (c) {
        qF[v] = c[0] ? x1 : x0; qF[v + 1] = c[1] ? y0 : y1; uF[v] = c[0] * u1; uF[v + 1] = c[1] ? v1 : v0;
        uF[v + 2] = w.run + (c[0] ? w.tw / PX : 0) - PAD; uF[v + 3] = (c[1] ? w.th / PX : 0) - PAD; v += 4;
      });
      w.X = p[0] - ox; w.Y = p[1] - oy;
    });
    L.run = run;
    for (i = 0; i < mesh.w.length; i++) { var w = word[mesh.w[i]], o = i * 4; mesh.pn[o] = w.X + mesh.em[o] * fs; mesh.pn[o + 1] = w.Y - mesh.em[o + 1] * fs; mesh.pn[o + 2] = mesh.em[o + 2]; mesh.pn[o + 3] = mesh.em[o + 3]; }
    STARS.forEach(function (s, j) {
      var w = word[s[0]], g = w && w.ch[s[1]]; if (!g) return;
      sA[j * 4] = w.X + (g.x + s[2] / 1000) * fs; sA[j * 4 + 1] = w.Y - s[3] / 1000 * fs; sA[j * 4 + 2] = w.run + g.x + s[2] / 1000; sA[j * 4 + 3] = (j * .618) % 1;
    });
    /* the reflection hangs under the last line only, or it would lie across it */
    W.forEach(function (p, n) { for (var c = 0; c < 6; c++) qF[(n * 6 + c) * 4 + 2] = Math.abs(p[1] - W[W.length - 1][1]) < 2 ? 1 : 0; });
    R.faces.update('q', qF); R.faces.update('uv', uF); R.walls.update('pn', mesh.pn); R.stars.update('st', sA);
    return true;
  }

  var uSz = [0, 0], uVp = [0, 0], uC = [0, 0, 0], uTilt = [0, 0], uAu = [0, 0, 0, 0], uPx = [0, 0], OFF = [0, 0], MIR = [1, 0];
  var set = { uSz: uSz, uVp: uVp, uC: uC, uTilt: uTilt, uF: 1, uEm: 1, uT: 0, uAu: uAu, uSw: 0, uK: 1, uDp: 0, uW: 1, uSt: 1, uPx: uPx, uMir: OFF };
  function draw(still) {
    if (!gl || gl.isContextLost() || !R || !L) return false;
    var au = ACI.audio(), fs = L.fs;
    uSz[0] = L.w; uSz[1] = L.h; uC[0] = L.cx - L.x; uC[1] = L.cy - L.y; uVp[0] = uC[0] + tx * fs * .5; uVp[1] = uC[1] + 2.5 * fs;
    uAu[0] = still ? .15 : au.bass; uAu[1] = still ? 0 : au.beat; uAu[2] = au.level; uAu[3] = au.high; uPx[0] = 1 / TW; uPx[1] = 1 / TH;
    uTilt[0] = tx * .058 + (still ? 0 : Math.sin(T * .43) * .022); uTilt[1] = -ty * .055 + (still ? 0 : Math.sin(T * .31 + 1) * .016);
    set.uF = fs * 4.2; set.uEm = fs; set.uT = still ? 2.2 : T; set.uSw = still ? L.run * .3 : sweep; set.uSt = still ? 0 : 1;
    set.uDp = fs * (.34 + .07 * uAu[0] + .03 * uAu[1]); MIR[1] = L.base - L.y + .13 * fs;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    set.uMir = MIR; R.face.use().tex('uD', 0, R.t).set(set); R.faces.draw();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); R.wall.use().set(set); R.walls.draw();
    gl.disable(gl.DEPTH_TEST);
    set.uMir = OFF; R.face.use().set(set); R.faces.draw();
    gl.blendFunc(gl.ONE, gl.ONE); R.star.use().set(set); R.stars.draw(undefined, STARS.length);
    return true;
  }

  /* ---------- running it ---------- */
  function off() { root.classList.remove('gl-title'); }
  function bail(e) { off(); if (gl && gl.isContextLost()) return; dead = true; rolling = false; if (e) GL.oops('title', e); GL.note('title', 'retired', e ? 'error' : ''); }
  function curtain() { var b = document.getElementById('boot'); return !!b && b.style.display !== 'none' && !b.classList.contains('out') && !root.classList.contains('bt-land'); }
  function photo() { try { if (draw(ACI.rm() || !T)) root.classList.add('gl-title'); } catch (e) { bail(e); } }
  /* one pass of light every seven seconds; the first as the name lands */
  var EVERY = 7, lean = false, odd = false;
  function frame(t) {
    if (dead || !R || !seen || ACI.rm()) { rolling = false; return false; }
    if (document.hidden) { last = 0; return; }
    if (curtain()) { last = 0; T = 0; return; } /* the cold open has the GPU; the first frame is already standing */
    if (ACI.cover) { last = 0; return; } /* something opaque fills the screen */
    if (GL.tooSoon(t, last)) return; /* the frames a 120 Hz panel adds are heat here, not picture */
    if (ACI.claimed > 0 && ((t / 16 | 0) & 1)) return;
    /* a machine that is struggling gets a softer, half-rate name and the time back */
    if (lean && (odd = !odd)) return;
    var raw = last ? t - last : 0, d = last ? Math.min(.1, raw / 1000) : .016; last = t; T += d;
    /* The name is small and has no governor of its own; it follows the pictures
       around it. Frame time alone can not say "struggling" (a 30 fps display cap
       reads the same), so it asks what they settled at, and comes back when they do. */
    if (lean !== (GL.strain() < (lean ? .9 : .7))) { lean = !lean; layout(); }
    if (pin !== null) T = pin;
    tx += (mx - tx) * (1 - Math.exp(-d * 4)); ty += (my - ty) * (1 - Math.exp(-d * 4));
    var s = ((T - .35 + EVERY) % EVERY) / 1.7; sweep = s < 1 ? -1.2 + (L.run + 2.4) * s * s * (3 - 2 * s) : -9;
    try { draw(false); } catch (e) { bail(e); return false; }
  }
  var pin = null;
  function sync() {
    if (dead || !R || !L) return;
    photo(); last = 0;
    if (!ACI.rm() && seen && !rolling) { rolling = true; ACI.addTask(frame); }
  }
  function mount() { try { build(); if (layout()) sync(); } catch (e) { bail(e); } }
  function start() {
    var jobs, i = 0;
    try { jobs = plan(); } catch (e) { bail(e); return; }
    jobs.push(pour, walls, function () {
      h1.appendChild(cv);
      gl = GL.create(cv, { name: 'title', alpha: true, antialias: true, onLost: function () { off(); R = null; }, onRestored: function () { if (!dead) GL.warm(gl, SH, mount); } });
      if (!gl) { dead = true; cv.remove(); return; }
      GL.warm(gl, SH, mount);
    });
    /* About 10 ms at a time: that fits between two frames of whatever is on
       screen. If the timer itself comes back late the main thread is already
       saturated, and finer slices would only make the title later. */
    var asked = 0;
    (function next() {
      var t0 = performance.now(), budget = asked && t0 - asked > 50 ? 48 : 10;
      try { do jobs[i](); while (++i < jobs.length && performance.now() - t0 < budget); } catch (e) { bail(e); return; }
      if (i < jobs.length) { asked = performance.now(); setTimeout(next, 0); }
    })();
  }
  var SH = [[FACE_VS, FACE_FS], [WALL_VS, WALL_FS], [STAR_VS, STAR_FS]];

  addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    mx = (e.clientX / innerWidth - .5) * 2; my = (e.clientY / innerHeight - .5) * 2;
  }, { passive: true });
  var rt = 0;
  try { new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(function () { if (R && !dead) try { if (layout()) sync(); } catch (e) { bail(e); } }, 60); }).observe(h1); } catch (e) {}
  try { new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; if (seen) sync(); }, { rootMargin: '40px' }).observe(h1); } catch (e) {}
  ACI.on('fx', function () { tx = ty = mx = my = 0; sync(); });
  if (GL.force) ACI.title = { at: function (v) { pin = v; }, look: function (x, y) { mx = tx = x; my = ty = y; } }; GL.hook('title', ACI.title); /* one drawer for rig hooks: ACI.dbg */

  /* Nobody reads the title until the cold open lands on it: wait for the
     film's cue (ACI.onStage; at once when there is no curtain). */
  var went = false, go = function () { if (!went) { went = true; (ACI.onStage || function (fn) { fn(); })(function () { GL.live(start); }); } }; /* GL.live: not while this page is only being prerendered */
  try { document.fonts.load("40px 'Audiowide'").then(go, go); } catch (e) { go(); }
})();
