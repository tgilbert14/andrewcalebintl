/* ============================================================
   THE SKYWAVE DECK (CH 08): a physical body for ACI Skywave 99.9.
   A machined 1986 boombox standing on wet glass in front of its own
   spectrum. The music is drawn as the landscape behind the set, so
   the set has something to look good against.
   Controls are plain DOM under the picture; the picture is a bonus.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, sec = document.getElementById('deck');
  if (!ACI || !ACI.radio || !sec) return;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('dkStage'), R = ACI.radio, root = document.documentElement;
  var NS = R.songs, TR = R.tracks.map(function (t, i) {
    var m = /^"?(.*?)"?\s*·\s*(.*)$/.exec(t.title) || [0, t.title, 'ACI Skywave'];
    return { title: m[1], artist: m[2], bpm: t.bpm, at: i < NS ? i + 1 : 1 };
  });
  /* The dial is numbered: song 1 at 1, and static between them. The spare,
     which nobody can tune to, stands at 1. */
  var LO = 0.5, HI = NS + 0.5, LOCK = 0.2;
  var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  function nearest(v) {
    return clamp(Math.round(v), 1, NS) - 1;
  }

  /* ---------- the deck's state, shared by every renderer ---------- */
  var S = {
    on: false, rec: R.index(), power: 0, dial: TR[R.index()].at, dialTo: TR[R.index()].at, hold: false,
    noise: 0, since: 0, prog: 0.12, reel: [0, 0], vu: [0.06, 0.05], vv: [0, 0],
    row: new Uint8Array(64), wave: new Uint8Array(256), kick: 9, cone: 0, swap: 0, press: [0, 0, 0, 0], tap: [0, 0, 0, 0],
    bass: 0, high: 0, beat: 0, level: 0, t: 0,
    vol: R.vol(), tone: R.tone() /* where the box's knobs stand: the desk remembers them */
  };
  var T0 = 0; /* when the current radio session began */

  /* ---------- DOM ---------- */
  var elPlay = $('dkPlay'), elTune = $('dkTune'), recs = [];
  TR.slice(0, NS).forEach(function (t, i) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'dk-rec';
    b.innerHTML = '<span class="dk-n" aria-hidden="true">' + (i + 1) + '</span><span class="dk-rt"></span><span class="dk-ra"></span><span class="dk-bpm">' + t.bpm + ' BPM</span>';
    b.querySelector('.dk-rt').textContent = t.title;
    b.querySelector('.dk-ra').textContent = t.artist;
    b.addEventListener('click', function () { ACI.desk.ui('key'); pick(i, true); });
    $('dkRecs').appendChild(b); recs.push(b);
    var m = document.createElement('i');
    m.style.left = (t.at - LO) / (HI - LO) * 100 + '%';
    m.textContent = t.at;
    $('dkMarks').appendChild(m);
  });
  /* A long title is written smaller, never cut off. */
  function fit(el) {
    el.style.fontSize = '';
    var c = getComputedStyle(el), room = el.clientWidth - 2, need = el.scrollWidth;
    if (room > 40 && need > room) el.style.fontSize = Math.floor(parseFloat(c.fontSize) * room / need * 10) / 10 + 'px';
  }
  function fitAll() { fit($('dkTitle')); fit($('dkTapeTitle')); }
  function sync() {
    var on = R.on(), i = R.index(), n = performance.now() / 1000, t = TR[i];
    if (on !== S.on) { S.on = on; if (on) { T0 = S.since = n; } }
    if (i !== S.rec) { S.rec = i; S.swap = 1; T0 = S.since = n; S.fresh = true; }
    if (!S.hold) { S.dialTo = t.at; elTune.value = t.at; }
    elTune.setAttribute('aria-valuetext', t.at + ' of ' + NS + ', ' + t.title);
    elPlay.classList.toggle('on', on);
    $('dkPlayT').textContent = on ? 'Stop' : 'Play';
    elPlay.setAttribute('aria-label', on ? 'Stop Skywave radio' : 'Play Skywave radio');
    $('dkState').textContent = on ? 'On air' : 'Standby';
    $('dkPanel').classList.toggle('on', on);
    $('dkTitle').textContent = $('dkTapeTitle').textContent = t.title;
    $('dkArtist').textContent = $('dkTapeArtist').textContent = t.artist;
    fitAll();
    recs.forEach(function (b, k) {
      b.classList.toggle('cur', k === i);
      if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    stage.classList.toggle('on', on);
    once();
  }
  /* A record button is a request to hear it; Prev/Next only cue while off. */
  function pick(i, play) {
    R.tune(i);
    if (play && !R.on()) R.set(true);
    sync();
  }
  var pressed = 0;
  function press() { pressed = performance.now() / 1000; }
  elPlay.addEventListener('pointerdown', press); stage.addEventListener('pointerdown', press);
  function toggle() {
    /* the first press after a scroll may already have started the radio on
       pointerdown (the house primer); its click must not stop it again */
    var from = pressed || performance.now() / 1000; pressed = 0;
    if (R.on() && T0 > from - 0.45) return;
    if (R.on()) ACI.desk.ui('clunk'); /* heard before the set goes quiet */
    S.tap[R.on() ? 2 : 1] = 1; R.set(!R.on()); sync();
    if (R.on()) ACI.desk.ui('clunk');
  }
  elPlay.addEventListener('click', toggle);
  $('dkPrev').addEventListener('click', function () { S.tap[0] = 1; ACI.desk.ui('key'); pick((R.index() % NS) - 1); });
  $('dkNext').addEventListener('click', function () { S.tap[3] = 1; ACI.desk.ui('key'); pick((R.index() % NS) + 1); });

  /* Dragging off a station gives you what is really there: static. The
     record only changes once the needle finds a carrier. */
  var hiss = null;
  function hissTo(a) {
    if (!S.on) return;
    if (!hiss && a > 0) {
      var w = ACI.wake(); if (!w || !w.noise) return;
      var s = w.ctx.createBufferSource(), f = w.ctx.createBiquadFilter(), g = w.ctx.createGain();
      s.buffer = w.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.6; g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(w.bus); s.start();
      hiss = { s: s, f: f, g: g, c: w.ctx };
    }
    if (hiss) {
      hiss.g.gain.setTargetAtTime(a * 0.16, hiss.c.currentTime, 0.04);
      hiss.f.frequency.setTargetAtTime(700 + (S.dialTo - LO) * 580, hiss.c.currentTime, 0.03);
    }
  }
  function hissEnd() {
    if (!hiss) return;
    hiss.g.gain.setTargetAtTime(0, hiss.c.currentTime, 0.06);
    try { hiss.s.stop(hiss.c.currentTime + 0.5); } catch (e) {}
    hiss = null;
  }
  elTune.addEventListener('input', function () {
    var v = parseFloat(elTune.value), i = nearest(v), d = Math.abs(TR[i].at - v);
    S.hold = true; S.dialTo = v;
    hissTo(smooth(LOCK * 0.6, 0.45, d));
    if (d < LOCK && i !== R.index()) { R.tune(i); ACI.desk.ui('blip'); sync(); }
    once();
  });
  function settle() {
    if (!S.hold) return;
    var i = nearest(parseFloat(elTune.value));
    S.hold = false; hissEnd();
    if (i !== R.index()) R.tune(i);
    sync();
  }
  elTune.addEventListener('change', settle);
  /* no change event fires when a drag ends exactly where it began */
  ['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { elTune.addEventListener(ev, settle); });
  /* Arrow keys walk from station to station; 300 presses of static is not a feature. */
  elTune.addEventListener('keydown', function (e) {
    var d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    pick(clamp((R.index() % NS) + d, 0, NS - 1));
  });

  /* ---------- the physics: one step, whoever is drawing ---------- */
  function step(dt, still) {
    var A = ACI.audio(), i, k = function (r) { return still ? 1 : 1 - Math.exp(-dt * r); };
    S.t = still ? 3.2 : S.t + dt;
    S.power += ((S.on ? 1 : 0) - S.power) * k(5);
    S.dial += (S.dialTo - S.dial) * k(S.hold ? 22 : 6);
    var off = Math.abs(TR[nearest(S.dial)].at - S.dial);
    S.noise = smooth(LOCK * 0.6, 0.45, off);
    S.bass = A.bass; S.high = A.high; S.level = A.level; S.beat = still ? 0 : A.beat;
    S.kick = A.beat > 0.97 ? 0 : S.kick + dt;
    if (still) S.kick = 9;
    /* spectrum to 64 log-spaced bins, tilted so treble gets a landscape too */
    for (i = 0; i < 64; i++) {
      var u = i / 63, a = 1 + Math.pow(u, 1.7) * 250, b = Math.max(1, a * 0.05), v = 0, q;
      for (q = 0; q < 3; q++) v += A.spectrum[Math.min(511, (a + q * b) | 0)] / 3;
      v = Math.pow(v / 255, 1.5) * (1 + u * 1.5) * 255 * S.power;
      var idle = 34 + 26 * Math.sin(S.t * 0.7 + i * 0.33) * Math.sin(S.t * 0.31 - i * 0.11);
      v = Math.max(v, idle * (1 - S.power * 0.75));
      if (S.noise > 0.02) v = mix(v, 40 + Math.random() * 90, S.noise * 0.7);
      S.row[i] = clamp(v, 0, 255);
    }
    /* waveform, triggered on a rising zero crossing so the trace holds still */
    var t0 = 0;
    if (S.on) for (i = 1; i < 500; i++) if (A.wave[i - 1] < 128 && A.wave[i] >= 128) { t0 = i; break; }
    for (i = 0; i < 256; i++) {
      var w = S.on ? (A.wave[t0 + i * 2] - 128) * 1.25 : 0;
      var c = (i / 255 - 0.5) * 2, env = Math.exp(-c * c * 5);
      w += (1 - S.power) * 22 * env * Math.sin(i * 0.16 - S.t * 2.2);
      w = mix(w, (Math.random() - 0.5) * 170, S.noise * 0.8);
      S.wave[i] = clamp(128 + w, 0, 255);
    }
    /* needles: a sprung mass, about 300 ms to rise with a hair of overshoot */
    var tgt = [A.on ? Math.pow(A.bass, 1.4) * 1.05 : 0.05, A.on ? A.mid * 0.95 + A.high * 0.55 : 0.05];
    for (i = 0; i < 2; i++) {
      var g = tgt[i] + (S.noise ? (Math.random() - 0.4) * 0.5 * S.noise : 0);
      if (still) { S.vu[i] = tgt[i]; continue; }
      for (q = 0; q < 2; q++) {
        S.vv[i] += ((g - S.vu[i]) * 210 - S.vv[i] * 19) * dt / 2;
        S.vu[i] += S.vv[i] * dt / 2;
      }
      if (S.vu[i] < 0) { S.vu[i] = 0; S.vv[i] *= -0.2; }
      if (S.vu[i] > 1.08) { S.vu[i] = 1.08; S.vv[i] *= -0.3; }
    }
    S.cone += ((A.on ? A.bass * 0.5 + A.beat * 0.5 : 0) - S.cone) * k(26);
    /* the reels are honest too: the record's own place in its form, from the station */
    if (S.on) S.prog += (clamp(R.progress(), 0.02, 0.98) - S.prog) * k(3);
    else if (S.swap) S.prog += (0.02 - S.prog) * k(6);
    if (!still && S.on) {
      /* constant tape speed: the emptier the reel, the faster it turns */
      var rr = reels();
      S.reel[0] += dt * 1.15 / rr[0] * S.power; S.reel[1] += dt * 1.15 / rr[1] * S.power;
    }
    S.swap = still ? 0 : Math.max(0, S.swap - dt * 1.25);
    for (i = 0; i < 4; i++) {
      S.tap[i] = Math.max(0, S.tap[i] - dt * 5);
      S.press[i] += (Math.max(i === 1 ? S.power : 0, S.tap[i] > 0 ? 1 : 0) - S.press[i]) * k(18);
    }
  }
  function reels() {
    var a = 0.70 * 0.70, b = 0.33 * 0.33;
    return [Math.sqrt(mix(a, b, S.prog)), Math.sqrt(mix(b, a, S.prog))];
  }

  /* ============================================================
     3D RENDERER
     ============================================================ */
  var GL = ACI.GL, K = ACI.kit, M = GL && GL.m4;
  var three = null; /* {draw(still), resize(), hit(x,y), kill()} */

  /* Two chassis. Wide screens get the boombox; phones get the same
     components restacked as a mini system, because a boombox scaled to
     360px is a drawing of a boombox. */
  var WIDE = {
    W: 10, H: 5, spk: [[-3.36, 1.95, 1.36], [3.36, 1.95, 1.36]], bay: [0, 2.03, 3.12, 2.04], tape: 1,
    vu: [[-1.98, 3.62, 1.5, 0.86], [1.98, 3.62, 1.5, 0.86]], scope: [0, 3.62, 2.18, 0.86], dial: [0, 4.49, 5.3, 0.44],
    knob: [[-4.32, 4.02, 0.36], [-3.42, 4.16, 0.22], [3.42, 4.16, 0.22], [4.32, 4.02, 0.36]],
    keys: [0, 0.6, 0.72, 0.36], logo: [-3.62, 4.72], model: [3.62, 4.72],
    sun: [4.3, 2.95], view: 8.3, look: 2.92
  };
  var TALL = {
    W: 6.3, H: 9.2, spk: [[-1.55, 1.75, 1.22], [1.55, 1.75, 1.22]], bay: [0, 5.28, 3.62, 2.36], tape: 1.16,
    vu: [[-2.02, 7.2, 1.62, 0.98], [2.02, 7.2, 1.62, 0.98]], scope: [0, 7.2, 2.1, 0.98], dial: [0, 8.2, 5.5, 0.5],
    knob: [[-2.48, 5.85, 0.4], [-2.48, 4.72, 0.28], [2.48, 4.72, 0.28], [2.48, 5.85, 0.4]],
    keys: [0, 3.62, 0.86, 0.46], logo: [-1.9, 8.72], model: [1.9, 8.72],
    sun: [8.1, 3.2], view: 12.2, look: 4.75
  };
  var ZF = 0.85; /* front face of the set */

  var SIL = { c: [0.64, 0.63, 0.72], m: 0.82, r: 0.42, k: 1 };
  var CHR = { c: [0.92, 0.92, 0.98], m: 1, r: 0.08 };
  var BLK = { c: [0.05, 0.042, 0.075], m: 0, r: 0.42 };
  var WEL = { c: [0.02, 0.014, 0.035], m: 0, r: 0.8 };
  var RUB = { c: [0.035, 0.03, 0.05], m: 0, r: 0.34 };
  var CON = { c: [0.21, 0.17, 0.30], m: 0.1, r: 0.5, k: 2 };

  var FS_LIT = [
    'in vec3 vP,vL,vN;in vec4 vC;flat in vec4 vK;out vec4 o;',
    'uniform vec3 uEye;uniform float uMir,uTime,uBeat;uniform vec4 uGa,uGb,uPan;uniform vec4 uH[7];uniform sampler2D uTex;',
    'uniform vec4 uS0,uS1;uniform float uAlpha;',
    'float glow(int i){return i<4?uGa[i]:uGb[i-4];}',
    'void main(){',
    ' vec3 N=normalize(vN),V=normalize(uEye-vP);int k=int(vK.w+.5);vec3 b=vC.rgb;float ao=vC.a,rg=vK.y,mt=vK.x;vec3 em=vec3(0.);',
    ' if(k==1&&vN.z>.9){',
    '  for(int i=0;i<7;i++){vec2 d=abs(vL.xy-uH[i].xy)-abs(uH[i].zw)+(uH[i].w<0.?-uH[i].w:.1);float r=uH[i].w<0.?-uH[i].w:.1;if(length(max(d,0.))+min(max(d.x,d.y),0.)<r)discard;}',
    '  vec4 t=texture(uTex,(vL.xy-uPan.xy)/uPan.zw);',
    /* brushed grain: rows of slightly different tilt, faded out before they alias */
    '  float px=fwidth(vL.y),g=(vnoise(vec2(vL.x*2.5,vL.y*150.))-.5)*smoothstep(.02,.004,px);',
    '  N=normalize(N+vec3(0.,g*.16,0.));b*=1.+g*.22;ao*=1.-.62*t.g;',
    '  b=mix(b,mix(vec3(1.,.06,.62),vec3(.05,.75,.95),smoothstep(-.42,.42,vL.x/uPan.z)),t.b*.9);mt=mix(mt,.25,t.b);',
    '  b=mix(b,vec3(.05,.03,.10),t.r*.92);mt=mix(mt,0.,t.r);',
    /* the speaker rings light the faceplate around them */
    '  float d0=length(vL.xy-uS0.xy)-uS0.z,d1=length(vL.xy-uS1.xy)-uS1.z;',
    '  em+=b*(vec3(1.,.08,.85)*uGa.x*exp(-max(d0,0.)*2.6)+vec3(0.,.85,1.)*uGa.y*exp(-max(d1,0.)*2.6))*.55;',
    ' }else if(k==2){',
    '  vec2 w=vL.xy*46.;float px=fwidth(w.x);float wv=sin(w.x+w.y)*sin(w.x-w.y);b*=1.+wv*.5*smoothstep(1.6,.4,px);',
    /* the neon ring rakes down the paper, so the cone reads as a bowl */
    '  float rr=length(vL.xy);em+=b*(vP.x<0.?vec3(1.,.10,.86)*uGa.x:vec3(.03,.88,1.)*uGa.y)*(.25+2.6*pow(rr/uS0.z,2.2))+vC.rgb*.55*exp(-rr*rr*7.);',
    ' }else if(k==3){',
    '  float a=atan(vL.y,vL.x);float g=vnoise(vec2(a*34.,length(vL.xy)*3.))-.5;N=normalize(N+vec3(vec2(-sin(a),cos(a))*g*.30,0.));',
    ' }else if(k==4){',
    /* wound tape: concentric micro-grooves throw a rotating bow-tie glint */
    '  float r=length(vL.xy);float a=atan(vL.y,vL.x);b*=.86+.22*sin(r*190.)*smoothstep(.03,.008,fwidth(r));',
    '  em+=mix(vec3(1.,.12,.70),vec3(.35,.45,1.),.5+.5*sin(a))*pow(abs(cos(a-.7)),10.)*.34*uGb.x;',
    ' }else if(k==5){float a=atan(vL.y,vL.x);N=normalize(N+vec3(-sin(a),cos(a),0.)*sin(a*44.)*.55*step(abs(vN.z),.5));',
    ' }else if(k>=10){em+=b*glow(k-10);b*=.18;}',
    ' vec3 c=lit(b,mt,rg,N,V,ao)+em;',
    /* bottom of the set sinks into its own shadow */
    ' c*=mix(.62,1.,smoothstep(0.,1.1,vP.y));',
    ' if(uMir>0.)c*=.95*exp(-vP.y*.34);',
    ' o=vec4(c,1.)*uAlpha;}'
  ].join('\n');

  var VS_FACE = [
    'out vec2 v;out vec3 vP;uniform mat4 uVP,uM;uniform vec4 uR;uniform float uZ,uMir,uTime;',
    'void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1);vec4 w=uM*vec4(uR.xy+(v-.5)*uR.zw,uZ,1.);vP=w.xyz;',
    ' if(uMir>0.){w.x+=sin(w.y*7.+uTime*1.3)*.012*w.y;w.y=-w.y;}gl_Position=uVP*w;}'
  ].join('\n');
  /* Every instrument face, one program: backlit paper, a phosphor tube,
     the tuning glass, the lit bay, the cassette pane, and clear glass. */
  var FS_FACE = [
    'in vec2 v;in vec3 vP;out vec4 o;uniform int uMode;uniform sampler2D uTex,uWave;uniform vec4 uR,uA;uniform vec3 uEye;uniform float uMir,uTime,uPow,uNoise;',
    'float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}',
    'void main(){vec2 p=(v-.5)*uR.zw;vec3 c=vec3(0.);float al=1.;vec3 V=normalize(uEye-vP);',
    ' if(uMode==0){',
    '  vec4 t=texture(uTex,v);float lamp=.20+uPow*(1.02+uA.y*.25);',
    '  vec2 q=(v-vec2(.5,-.30))*vec2(uR.z/uR.w,1.);float a=mix(.80,-.80,uA.x)+1.5708;vec2 d=vec2(cos(a),sin(a));',
    '  float px=fwidth(v.y);float nd=seg(q,d*.25,d*1.13),sh=seg(q-vec2(.03,-.035),d*.25,d*1.11);',
    '  float hot=exp(-dot((v-vec2(.5,.12))*vec2(1.1,1.),(v-vec2(.5,.12))*vec2(1.1,1.))*2.6);',
    '  c=t.rgb*mix(mix(vec3(.55,.42,.95),vec3(1.,.36,.58),uPow),mix(vec3(.70,.58,1.),vec3(1.,.90,.74),uPow),hot)*lamp*(.42+.80*hot);',
    '  c*=1.-.38*smoothstep(.045,.0,sh);c=mix(c,vec3(.10,.0,.10),smoothstep(.010+px,.010-px,nd));',
    ' }else if(uMode==1){',
    '  float w=texture(uWave,vec2(v.x,.5)).r,w2=texture(uWave,vec2(v.x+.004,.5)).r;float y=.5+(w-.5)*.86,sl=(w2-w)*.86/.004*uR.w/uR.z;',
    '  float d=abs(v.y-y)/sqrt(1.+sl*sl)*uR.w;float px=fwidth(p.y);',
    '  vec2 g=abs(fract(v*vec2(10.,4.)-.5)-.5)/fwidth(v*vec2(10.,4.));',
    '  c=mix(vec3(.010,.018,.050),vec3(.020,.075,.120),exp(-dot(p,p)*1.6))*(.6+.6*uPow);c+=vec3(.0,.42,.50)*.16*(1.-min(min(g.x,g.y),1.));',
    '  vec3 tr=mix(vec3(.10,1.,.95),vec3(1.,.25,.95),smoothstep(.10,.42,abs(v.y-.5)));',
    '  c+=tr*(smoothstep(.013+px,.004,d)*1.9+exp(-d*26.)*.42)*(.55+.75*uPow);',
    '  c+=vec3(1.,.42,.95)*texture(uTex,v).a*uA.x*2.1;',
    '  c+=vec3(.7,.8,1.)*step(.72,hash2(floor(v*vec2(90.,36.))+floor(uTime*24.)))*uNoise*.38;',
    '  c*=.86+.14*sin(v.y*uR.w*150.);',
    ' }else if(uMode==2){',
    '  vec4 t=texture(uTex,v);vec3 back=mix(vec3(.13,.01,.24),vec3(.02,.10,.26),v.x)*(.5+uPow*1.1);',
    '  float x=.05+.90*uA.x,dx=abs(v.x-x)*uR.z;',
    '  c=back+t.rgb*(.42+uPow*1.0)*(1.-uNoise*.4);c+=mix(vec3(1.,.1,.7),vec3(.1,.8,1.),v.x)*exp(-dx*3.4)*.62*(.35+uPow);',
    '  c=mix(c,vec3(1.8,.16,.30)*(.7+uPow*.8),smoothstep(.022+fwidth(p.x),.012,dx));',
    '  c+=vec3(.8,.7,1.)*step(.8,hash2(floor(v*vec2(190.,16.))+floor(uTime*24.)))*uNoise*.30;',
    ' }else if(uMode==3){',
    '  float e=smoothstep(.5,.12,abs(v.x-.5))*smoothstep(.56,.05,abs(v.y-.5));',
    '  c=mix(vec3(.98,.08,.62),vec3(.32,.16,1.),smoothstep(.1,.95,v.y+.16*sin(v.x*3.+uTime*.3)))*(.13+uPow*(.55+uA.y*.35))*(.22+.78*e);',
    ' }else if(uMode==4){',
    '  vec4 t=texture(uTex,v);float k=.52+.40*uPow;c=t.rgb*k*vec3(1.,.95,1.02);al=t.a;',
    '  vec3 R=reflect(-V,normalize(vec3((v-.5)*vec2(.22,.16),1.)));c+=env(R,.16)*(.10+.12*t.a);',
    ' }else{',
    /* glass: only its reflections exist; a slight dome bends them */
    '  vec3 N=normalize(vec3((v-.5)*vec2(.62,.40),1.));vec3 R=reflect(-V,N);float f=.05+.5*pow(1.-clamp(dot(N,V),0.,1.),3.);',
    '  c=env(R,.03)*f*1.35;float s=v.x*uR.z-v.y*uR.w*.55+uEye.x*.16;float w=uR.z;',
    '  c+=vec3(.75,.80,1.)*(band(s,w*.10,w*.22,.02)*.055+band(s,w*.26,w*.30,.015)*.04)*smoothstep(-.1,1.,v.y);',
    '  al=.02;',
    ' }',
    ' vec2 ed=smoothstep(vec2(0.),vec2(.05)/uR.zw*1.6,min(v,1.-v));if(uMode<4)c*=mix(.35,1.,ed.x*ed.y);',
    ' if(uMir>0.)c*=.95*exp(-vP.y*.34);',
    ' o=vec4(c,al);}'
  ].join('\n');

  var VS_TER = [
    'in vec2 g;out vec2 vG;out float vH;out vec3 vP;uniform mat4 uVP;uniform sampler2D uHist;uniform float uHead,uFr,uAbs,uAmp;',
    'void main(){float ax=abs(g.x),j=g.y;float a=texture(uHist,vec2(clamp((ax-1.6)/24.,.008,.99),(uHead-j+.5)/80.)).r;',
    ' float n=vnoise(vec2(g.x*.42+40.,(uAbs-j)*.26)),n2=vnoise(vec2(g.x*1.3+9.,(uAbs-j)*.7));',
    ' float rd=smoothstep(1.1,6.,ax)*(1.-.35*smoothstep(12.,26.,ax));float near=smoothstep(0.,9.,j+uFr);',
    ' float h=rd*near*(.30+n*1.5+n2*.4)*(.36+a*4.0*uAmp)*(1.+(j+uFr)*.012);',
    ' vec3 p=vec3(g.x*(1.+(j+uFr)*.022),h,-2.7-(j+uFr)*.72);vG=g;vH=h;vP=p;gl_Position=uVP*vec4(p,1.);}'
  ].join('\n');
  var FS_TER = [
    'in vec2 vG;in float vH;in vec3 vP;out vec4 o;uniform float uPow,uBeat;',
    'void main(){float far=smoothstep(-6.,-58.,vP.z);',
    ' vec2 q=vec2(vG.x/1.625,vG.y),f=fwidth(q);vec2 g=abs(fract(q-.5)-.5);',
    ' float row=smoothstep(f.y*1.5+.02,f.y*.4,g.y)*min(1.,.55/f.y),col=smoothstep(f.x*1.4+.01,f.x*.3,g.x)*min(1.,.4/f.x);',
    ' vec3 c=mix(vec3(.040,.006,.105),vec3(.17,.012,.27),far)*(.7+.35*vH);',
    ' vec3 hue=mix(vec3(.02,.72,1.),vec3(1.,.08,.86),smoothstep(.15,2.6,vH));hue=mix(hue,vec3(1.,.42,.62),smoothstep(2.8,4.8,vH));',
    ' float lift=smoothstep(.02,.35,vH);',
    ' c+=hue*(row*(.50+.55*uPow+uBeat*.25)+col*.16)*(.10+.90*lift)*(1.-.62*far);',
    /* sun behind the range: crests catch it, valleys fill with haze */
    ' c=mix(c,vec3(.80,.06,.58),far*.52*exp(-vH*.32));',
    ' o=vec4(c,1.);}'
  ].join('\n');

  var VS_FLOOR = 'out vec3 vP;uniform mat4 uVP;void main(){vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1);vP=vec3((v.x-.5)*120.,0.,mix(14.,-62.,v.y));gl_Position=uVP*vec4(vP,1.);}';
  var FS_FLOOR = [
    'in vec3 vP;out vec4 o;uniform vec3 uEye;uniform float uTime,uPow,uBeat,uKick,uBass;uniform vec4 uS0,uS1;uniform vec2 uBox;',
    'void main(){float d=length(vP.xz-uEye.xz);float gz=1.-exp(-d*.045);',
    ' vec3 c=mix(vec3(.030,.004,.075),vec3(.36,.02,.36),pow(gz,5.));',
    ' vec2 q=vP.xz*.62,f=fwidth(q);vec2 g=abs(fract(q)-.5);g=.5-g;',
    ' float ln=max(smoothstep(f.x*1.5+.012,f.x*.4,g.x)*min(1.,.5/f.x),smoothstep(f.y*1.5+.012,f.y*.4,g.y)*min(1.,.5/f.y));',
    ' c+=vec3(.85,.05,.95)*ln*(.26+.20*uPow)*exp(-d*.018);',
    /* broken sun path on the wet floor */
    ' float rip=vnoise(vec2(vP.x*1.4,vP.z*5.+uTime*.35));',
    ' float sq=vP.x/(3.4+.12*max(0.,-vP.z)),sx=exp(-sq*sq);c+=mix(vec3(1.,.10,.55),vec3(1.,.42,.40),rip)*sx*smoothstep(.42,.9,rip+.25)*smoothstep(4.,-14.,vP.z)*(.42+.25*uBass);',
    ' vec2 a=vec2(uS0.x,.9),b=vec2(uS1.x,.9);float da=length((vP.xz-a)*vec2(1.,.72)),db=length((vP.xz-b)*vec2(1.,.72));',
    ' float fr=step(.0,vP.z);c+=(vec3(1.,.05,.80)*exp(-da*da*.42)+vec3(0.,.70,1.)*exp(-db*db*.42))*(.05+uPow*(.18+.40*uBeat));',
    /* each kick sends one ring out across the glass */
    ' float w=uKick*7.5;float rq=(min(da,db)-w)*2.4,rg=exp(-rq*rq)*exp(-uKick*3.2)*uPow;c+=mix(vec3(1.,.1,.85),vec3(0.,.8,1.),step(db,da))*rg*.75;',
    ' vec2 e=max(abs(vP.xz)-uBox,0.);c*=mix(.25,1.,smoothstep(.0,.7,length(e)));',
    ' o=vec4(c,mix(.26,1.,smoothstep(1.5,8.,length(e)))) ;}'
  ].join('\n');

  var FS_SKY = [
    'in vec2 v;out vec4 o;uniform vec3 uEye,uX,uY,uZ;uniform vec2 uTan;uniform float uTime,uPow,uBass,uBeat;uniform vec2 uSun;',
    'void main(){vec2 n=v*2.-1.;vec3 d=normalize(uX*n.x*uTan.x+uY*n.y*uTan.y-uZ);',
    ' float e=d.y;vec3 c=mix(vec3(.64,.03,.52),vec3(.30,.012,.46),smoothstep(-.02,.09,e));c=mix(c,vec3(.135,.012,.29),smoothstep(.05,.22,e));c=mix(c,vec3(.070,.008,.19),smoothstep(.18,.42,e));',
    ' vec3 h=uEye+d*((-17.-uEye.z)/min(d.z,-.05));vec2 s=(h.xy-vec2(uEye.x*.45,uSun.x))/uSun.y;float r=length(s),px=fwidth(s.y)*1.2;',
    ' float t=s.y*.5+.5;vec3 sc=mix(vec3(1.,.06,.66),vec3(1.,.22,.46),smoothstep(.10,.42,t));sc=mix(sc,vec3(1.,.56,.16),smoothstep(.42,.74,t));sc=mix(sc,vec3(1.,.90,.42),smoothstep(.74,1.,t));',
    /* slats drift down the disc while the set is powered */
    ' float b=fract((s.y)*4.6+uTime*.05),wd=mix(.0,.60,smoothstep(.92,-.75,s.y));float cut=smoothstep(wd-px*4.6,wd+px*4.6,b)*(1.-smoothstep(1.-px*4.6,1.,b));if(wd<.01)cut=1.;',
    ' float gl=exp(-max(r-1.,0.)*2.5);c+=vec3(1.,.10,.56)*gl*(.40+.18*uPow+.30*uBass*uPow+.14*uBeat);',
    ' c=mix(c,sc*(.93+.10*uBass*uPow),smoothstep(1.+px,1.-px,r)*mix(.0,1.,cut));',
    ' vec2 q=vec2(atan(d.x,-d.z),d.y)*90.;vec2 id=floor(q),fq=fract(q)-.5;float hs=hash2(id);',
    ' float st=step(.955,hs)*smoothstep(.16,.0,length(fq-(vec2(hash2(id+3.),hash2(id+7.))-.5)*.6));',
    ' c+=mix(vec3(1.),vec3(.5,.95,1.),hash2(id+1.))*st*smoothstep(.06,.20,e)*smoothstep(1.,1.4,r)*(.55+.45*sin(uTime*(1.+hs*2.)+hs*90.));',
    ' o=vec4(c,1.);}'
  ].join('\n');

  var VS_DOT = [
    'in vec4 s;out vec2 v;out vec4 vC;uniform mat4 uVP;uniform vec3 uX,uY;uniform float uTime,uHigh,uPow;uniform vec2 uBox;',
    'void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float t=fract(s.y+uTime*(.012+.02*s.w));',
    ' vec3 p=vec3((s.x-.5)*24.+sin(uTime*.3+s.w*40.)*.6,t*9.,mix(-9.,5.5,s.z));',
    ' float z=mix(.018,.055,s.w*s.w)*(1.+uHigh*1.2);p+=(uX*v.x+uY*v.y)*z;',
    ' vec3 c=s.w<.45?vec3(1.,.15,.85):s.w<.85?vec3(.1,.85,1.):vec3(1.,.8,.5);',
    ' vC=vec4(c*sin(t*3.1416)*(.28+.5*uPow*uHigh*2.),1.);gl_Position=uVP*vec4(p,1.);}'
  ].join('\n');
  var FS_DOT = 'in vec2 v;in vec4 vC;out vec4 o;void main(){float r=dot(v,v);o=vec4(vC.rgb*exp(-r*3.2)*step(r,1.),0.);}';

  var gen = 0;
  function build3d(done, bad) {
    var cv = $('dkGl'), lost = false;
    var gl = GL.create(cv, { name: 'deck', onLost: function () { lost = true; gen++; building = false; drop(); }, onRestored: function () {
        /* the engine caches its quad on the context object, and that VAO died
           with the old generation */
        lost = false; gl.__q = null; three = null; gen++; building = false; prime();
      } });
    if (!gl || gl.isContextLost()) { bad(); return; }
    var N = GL.NOISE + K.ENV, P = {}, my = gen, src = {
      lit: [K.VS, N + FS_LIT], face: [VS_FACE, N + FS_FACE], ter: [GL.NOISE + VS_TER, FS_TER],
      flo: [VS_FLOOR, GL.NOISE + FS_FLOOR], sky: [GL.QUAD_VS, GL.NOISE + FS_SKY], dot: [VS_DOT, FS_DOT]
    }, names = Object.keys(src);
    /* gen moves on when the context dies: whatever was half built goes with it */
    function job(fn) { return function () { if (my !== gen) return false; fn(); }; }
    GL.warm(gl, GL.POST.concat(names.map(function (k) { return src[k]; })), function () {
      K.slices(names.map(function (k) { return job(function () { P[k] = GL.prog(gl, src[k][0], src[k][1]); }); })
        .concat(job(function () { P.post = GL.post(gl, { samples: 2 }); })), /* two samples: half the memory of four, and the stage is drawn at up to 2x */
      function () { if (my === gen) done(scene(cv, gl, P, function () { return lost || my !== gen; })); }, bad);
    });
  }
  function scene(cv, gl, P, gone) {
    var pLit = P.lit, pFace = P.face, pTer = P.ter, pFlo = P.flo, pSky = P.sky, pDot = P.dot, post = P.post, gov = GL.governor('deck'); /* budgets live in GL.TIERS */
    var empty = gl.createVertexArray();
    var L = null, g = {}, tx = {}, W = 0, H = 0, cam = {}, holes = null;
    var eye = [0, 0, 14], yaw = 0, pit = 0, ty = 0, tp = 0;

    /* 80 rows of spectrum history, newest at uHead */
    var hist = gl.createTexture(), ROWS = 80, head = 0, abs = 0, frac = 0;
    gl.bindTexture(gl.TEXTURE_2D, hist);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(64 * ROWS).fill(30));
    var wav = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, wav);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 1, 0, gl.RED, gl.UNSIGNED_BYTE, S.wave);
    [hist, wav].forEach(function (t, i) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, i ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    });
    (function () {
      var nx = 128, nz = 72, v = [], ix = [], i, j;
      for (j = 0; j < nz; j++) for (i = 0; i <= nx; i++) v.push((i / nx - 0.5) * 52, j);
      for (j = 0; j < nz - 1; j++) for (i = 0; i < nx; i++) {
        var a = j * (nx + 1) + i, b = a + nx + 1; ix.push(a, a + 1, b + 1, a, b + 1, b);
      }
      g.ter = GL.mesh(gl, pTer, { g: { data: new Float32Array(v), size: 2 } }, new Uint16Array(ix));
      var rnd = GL.mulberry(1986), d = new Float32Array(90 * 4);
      for (i = 0; i < d.length; i++) d[i] = rnd();
      g.dot = GL.mesh(gl, pDot, { s: { data: d, size: 4, div: 1 } });
    })();

    /* ---------- chassis ---------- */
    function glowMat(c, i) { return { c: c, m: 0, r: 0.5, k: 10 + i }; }
    function chassis() {
      var a = new K.Geo(), W2 = L.W / 2, i;
      a.slab(0, L.H / 2 + 0.06, -0.95, -0.30, L.W - 0.3, L.H - 0.28, 0.45, 0.16, BLK, 6);
      a.slab(0, L.H / 2 + 0.06, -0.30, -0.16, L.W - 0.12, L.H - 0.18, 0.40, 0.05, CHR, 6);
      /* faceplate has no back cap: the wells look straight through its holes */
      a.sweep(0, L.H / 2 + 0.06, L.W, L.H - 0.12, 0.36, [[L.H / 2 - 0.06 < W2 ? L.H / 2 - 0.07 : W2 - 0.01, ZF], [0.07, ZF], [0.02, ZF - 0.02], [0, ZF - 0.07], [0, 0.0], [0.08, -0.16]], SIL, 6);
      for (i = -1; i < 2; i += 2) {
        a.slab(i * (W2 - 0.9), 0.05, -0.6, 0.5, 0.9, 0.16, 0.06, 0.04, RUB, 3);
        [0.42, L.H - 0.30].forEach(function (y) {
          a.disc(i * (W2 - 0.26), y, 0.085, [[0.085, ZF + 0.012], [0.05, ZF + 0.02], [0.02, ZF + 0.02], [0, ZF - 0.01]], CHR, 4);
        });
      }
      function frame(r, rad, thick, lift, mat) {
        a.sweep(r[0], r[1], r[2] + thick * 2, r[3] + thick * 2, rad + thick,
          [[thick + 0.005, ZF - 0.16], [thick, ZF + lift * 0.6], [thick * 0.72, ZF + lift], [thick * 0.3, ZF + lift], [0, ZF + lift * 0.4], [0, ZF - 0.03]], mat, 6);
      }
      function well(r, rad, depth) {
        a.sweep(r[0], r[1], r[2] + 0.02, r[3] + 0.02, rad, [[Math.min(r[2], r[3]) / 2, ZF - depth, 0.5], [0, ZF - depth, 0.35], [0, ZF, 1]], WEL, 6);
      }
      L.vu.concat([L.scope, L.dial]).forEach(function (r) { frame(r, 0.09, 0.07, 0.07, CHR); });
      well(L.bay, 0.12, 0.62); frame(L.bay, 0.12, 0.10, 0.13, CHR);
      L.spk.forEach(function (s, q) {
        var r = s[2];
        /* chrome trim, then the neon ring sunk inside it, then the well */
        a.disc(s[0], s[1], r + 0.17, [[0.17, ZF - 0.04], [0.165, ZF + 0.05], [0.12, ZF + 0.11], [0.05, ZF + 0.11], [0, ZF + 0.03], [0, ZF - 0.03]], CHR, 18);
        a.disc(s[0], s[1], r + 0.004, [[0.075, ZF - 0.05], [0.03, ZF + 0.0], [0, ZF + 0.035]], glowMat(q ? [0.03, 0.92, 1.0] : [1.0, 0.06, 0.82], q), 18);
        a.disc(s[0], s[1], r, [[r, ZF - 0.80, 0.3], [0, ZF - 0.80, 0.3], [0, ZF - 0.04, 0.8]], WEL, 18);
        for (var k = 0; k < 8; k++) {
          var t = (k + 0.5) / 8 * 6.28319;
          a.disc(s[0] + Math.cos(t) * (r + 0.085), s[1] + Math.sin(t) * (r + 0.085), 0.026, [[0.026, ZF + 0.125], [0.004, ZF + 0.125], [0, ZF + 0.1]], BLK, 2);
        }
      });
      L.knob.forEach(function (n) {
        a.disc(n[0], n[1], n[2] + 0.09, [[n[2] + 0.09, ZF + 0.02], [0.03, ZF + 0.02], [0, ZF - 0.01]], BLK, 10);
      });
      /* handle and aerial: the silhouette against the sun */
      var hy = L.H + 0.62, hx = W2 - 0.75;
      for (i = -1; i < 2; i += 2) {
        a.bar([i * hx, L.H - 0.25, -0.45], [i * hx, hy, -0.45], 0.10, 0.10, CHR, 12);
        a.disc(i * hx, hy, 0.17, [[0.17, -0.27], [0.03, -0.27], [0, -0.31], [0, -0.60], [0.17, -0.62]], CHR, 5);
      }
      a.bar([-hx, hy, -0.45], [hx, hy, -0.45], 0.10, 0.10, CHR, 12);
      a.bar([-hx * 0.62, hy, -0.45], [hx * 0.62, hy, -0.45], 0.155, 0.155, RUB, 14);
      var ax = W2 - 0.38, at = L.W > 8 ? [ax + 1.35, L.H + 2.9, -0.95] : [ax + 0.25, L.H + 1.9, -0.95], b0 = [ax, L.H - 0.2, -0.80];
      [[0, 0.40, 0.05], [0.38, 0.70, 0.034], [0.69, 1, 0.02]].forEach(function (s) {
        var p = function (t) { return [mix(b0[0], at[0], t), mix(b0[1], at[1], t), mix(b0[2], at[2], t)]; };
        a.bar(p(s[0]), p(s[1]), s[2], s[2], CHR, 8);
      });
      a.disc(at[0], at[1], 0.055, [[0.055, at[2] + 0.05], [0.02, at[2] + 0.045], [0, at[2]], [0.02, at[2] - 0.045], [0.055, at[2] - 0.05]], CHR, 4);
      /* standby lamp */
      var kx = L.keys[0] + L.keys[2] * 2 + 0.36;
      a.disc(kx, L.keys[1], 0.10, [[0.03, ZF - 0.02], [0.03, ZF + 0.04], [0, ZF + 0.03], [0, ZF]], CHR, 5);
      a.disc(kx, L.keys[1], 0.07, [[0.07, ZF + 0.05], [0.03, ZF + 0.04], [0, ZF]], glowMat([1, 0.10, 0.22], 7), 5);
      a.slab(L.keys[0], L.keys[1], ZF - 0.1, ZF + 0.03, L.keys[2] * 4 + 0.12, L.keys[3] + 0.14, 0.07, 0.03, BLK, 4);
      g.body = a.mesh(gl, pLit);

      /* moving parts are modelled around their own origin */
      var r = L.spk[0][2], c = new K.Geo();
      c.disc(0, 0, r - 0.045, [[r - 0.045, -0.23], [r * 0.80, -0.26], [r * 0.70, -0.40]], { c: [0.86, 0.84, 0.95], m: 1, r: 0.14 }, 18);
      c.disc(0, 0, r - 0.045, [[r * 0.70, -0.42, 0.45], [r * 0.52, -0.30, 0.7], [r * 0.18, -0.13, 1]], CON, 18);
      c.disc(0, 0, r - 0.045, [[r * 0.19, -0.13], [r * 0.165, -0.07], [r * 0.10, -0.035], [r * 0.04, -0.06], [0, -0.12]], RUB, 18);
      g.cone = c.mesh(gl, pLit);

      function knob(r) {
        var k = new K.Geo();
        k.disc(0, 0, r, [[r * 0.24, 0.02], [r * 0.2, 0.24], [0, 0.20], [0, 0.02]], { c: [0.10, 0.085, 0.15], m: 0.6, r: 0.3, k: 5 }, 14);
        k.disc(0, 0, r * 0.80, [[r * 0.80, 0.27], [0.04, 0.27], [0, 0.24], [0, 0.2]], { c: [0.80, 0.79, 0.90], m: 1, r: 0.28, k: 3 }, 14);
        k.slab(0, r * 0.62, 0.2, 0.285, 0.035, r * 0.50, 0.015, 0.008, glowMat([1.0, 0.12, 0.72], 5), 2);
        return k.mesh(gl, pLit);
      }
      g.kA = knob(L.knob[0][2]); g.kB = knob(L.knob[1][2]);

      var kw = L.keys[2] - 0.05, kh = L.keys[3];
      g.key = [0, 1, 2, 3].map(function (i) {
        var k = new K.Geo(), mk = i === 1 ? { c: [0.95, 0.06, 0.62], m: 0.1, r: 0.3, k: 12 } : { c: [0.60, 0.59, 0.70], m: 0.75, r: 0.3 };
        k.slab(0, 0, -0.1, 0.20, kw, kh, 0.05, 0.045, mk, 4);
        var ink = { c: i === 1 ? [1.9, 1.7, 1.9] : [0.05, 0.03, 0.09], m: 0, r: 0.9, k: i === 1 ? 15 : 0 };
        function tri(x, d, s) {
          var a = k.vert([x - d * s * 0.5, s * 0.62, 0.204], [0, 0, 1], ink), b = k.vert([x - d * s * 0.5, -s * 0.62, 0.204], [0, 0, 1], ink), c = k.vert([x + d * s * 0.62, 0, 0.204], [0, 0, 1], ink);
          k.I.push(a, b, c);
        }
        var s = kh * 0.32;
        if (i === 0) { tri(-s * 0.5, -1, s); tri(s * 0.55, -1, s); }
        if (i === 1) tri(0, 1, s * 1.35);
        if (i === 2) k.slab(0, 0, 0.19, 0.204, s * 1.2, s * 1.2, 0.01, 0.002, ink, 1);
        if (i === 3) { tri(-s * 0.55, 1, s); tri(s * 0.5, 1, s); }
        return k.mesh(gl, pLit);
      });

      /* cassette: clear shell rim, rollers, screws; hubs and tape turn separately */
      var q = L.tape, sh = { c: [0.50, 0.46, 0.66], m: 0.2, r: 0.12 }, t = new K.Geo(), cw = 2.86, chh = 1.82;
      t.sweep(0, 0, cw, chh, 0.11, [[0.055, -0.13], [0.055, 0.115], [0.035, 0.13], [0.012, 0.13], [0, 0.115], [0, -0.115], [0.03, -0.13]], sh, 5);
      t.slab(0, -0.73, -0.15, 0.15, 1.72, 0.30, 0.04, 0.03, { c: [0.34, 0.30, 0.50], m: 0.2, r: 0.16 }, 4);
      [[-1.3, 0.78], [1.3, 0.78], [-1.3, -0.78], [1.3, -0.78], [0, -0.70]].forEach(function (p) {
        t.disc(p[0], p[1], 0.055, [[0.055, 0.155], [0.012, 0.155], [0, 0.14]], CHR, 4);
      });
      [[-1.16, -0.64], [1.16, -0.64]].forEach(function (p) {
        t.disc(p[0], p[1], 0.10, [[0.10, 0.06], [0.02, 0.06], [0, 0.04], [0, -0.08]], { c: [0.9, 0.88, 0.95], m: 0, r: 0.3 }, 5);
      });
      g.shell = t.mesh(gl, pLit);
      var h = new K.Geo(), wh = { c: [0.93, 0.91, 0.98], m: 0, r: 0.35 };
      h.disc(0, 0, 0.33, [[0.15, -0.08], [0.15, 0.08], [0.03, 0.08], [0, 0.06], [0, -0.08]], wh, 10);
      for (i = 0; i < 6; i++) {
        var th = i / 6 * 6.28319, cs = Math.cos(th), sn = Math.sin(th);
        h.bar([cs * 0.20, sn * 0.20, 0.03], [cs * 0.10, sn * 0.10, 0.03], 0.03, 0.022, wh, 5);
      }
      h.disc(Math.cos(0.5) * 0.265, Math.sin(0.5) * 0.265, 0.03, [[0.03, 0.084], [0.004, 0.084], [0, 0.08]], { c: [1, 0.05, 0.6], m: 0, r: 0.5 }, 3);
      g.hub = h.mesh(gl, pLit);
      var w = new K.Geo();
      w.disc(0, 0, 1, [[0.56, 0.055], [0.012, 0.055], [0, 0.045], [0, -0.055]], { c: [0.145, 0.055, 0.115], m: 0.35, r: 0.25, k: 4 }, 20);
      g.wound = w.mesh(gl, pLit);
      L.hub = [[-0.62, 0.02], [0.62, 0.02]]; L.q = q;

      holes = new Float32Array(28);
      /* negative w flags a circle to the shader: radius in the sign */
      L.spk.forEach(function (s, i) { holes.set([s[0], s[1], s[2] + 0.05, -(s[2] + 0.05)], i * 4); });
      [L.bay, L.vu[0], L.vu[1], L.scope, L.dial].forEach(function (r, i) { holes.set([r[0], r[1], r[2] / 2 + 0.03, r[3] / 2 + 0.03], 8 + i * 4); });
      labels();
    }

    /* ---------- print shop ---------- */
    function labels() {
      var pw = L.W > L.H ? 2048 : 1400, s = pw / L.W, ph = Math.round(L.H * s);
      if (GL.coarse) { pw >>= 1; ph >>= 1; s /= 2; }
      var X = function (x) { return (x + L.W / 2) * s; }, Y = function (y) { return ph - y * s; };
      L.pan = [-L.W / 2, 0, L.W, L.H];
      /* one print, three inks: red = silkscreen, green = contact shadow, blue = enamel stripe */
      var c = K.paper(pw, ph, function (g) {
        g.fillStyle = '#000'; g.fillRect(0, 0, pw, ph);
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = g.shadowColor = '#0f0'; g.shadowBlur = 0.30 * s;
        L.vu.concat([L.scope, L.dial, L.bay]).forEach(function (r) { g.fillRect(X(r[0] - r[2] / 2 - 0.05), Y(r[1] + r[3] / 2 + 0.02), (r[2] + 0.1) * s, (r[3] + 0.12) * s); });
        L.spk.concat(L.knob).forEach(function (r) { g.beginPath(); g.arc(X(r[0]), Y(r[1] - 0.05), (r[2] + 0.14) * s, 0, 7); g.fill(); });
        g.fillRect(X(L.keys[0] - L.keys[2] * 2), Y(L.keys[1] + L.keys[3] / 2), L.keys[2] * 4 * s, (L.keys[3] + 0.1) * s);
        g.shadowBlur = 0;
        g.fillStyle = '#00f';
        var sy = L.W > L.H ? 3.62 : 3.02;
        [[0.16, 0.10], [0, 0.055], [-0.13, 0.03]].forEach(function (b) { g.fillRect(0, Y(sy + b[0]), pw, b[1] * s); });
        g.fillStyle = g.strokeStyle = '#f00'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 0.018 * s;
        /* knob scales */
        L.knob.forEach(function (k, i) {
          for (var t = 0; t <= 10; t++) {
            var a = (225 - t * 27) * Math.PI / 180, r0 = (k[2] + 0.13) * s, r1 = (k[2] + (t % 5 ? 0.18 : 0.21)) * s;
            g.beginPath(); g.moveTo(X(k[0]) + Math.cos(a) * r0, Y(k[1]) - Math.sin(a) * r0); g.lineTo(X(k[0]) + Math.cos(a) * r1, Y(k[1]) - Math.sin(a) * r1); g.stroke();
          }
          g.font = 0.15 * s + 'px VT323'; g.fillText(['VOLUME', 'BASS', 'TREBLE', 'TUNING'][i], X(k[0]), Y(k[1] - k[2] - 0.22));
        });
        g.textAlign = 'left'; g.font = 0.24 * s + 'px Audiowide';
        var tall = L.W < L.H;
        g.fillText('ACI', X(tall ? -2.85 : -4.62), Y(tall ? 8.76 : 4.70));
        g.font = 0.31 * s + 'px Yellowtail'; g.fillText('Skywave', X(tall ? -2.18 : -4.0), Y(tall ? 8.75 : 4.69));
        g.textAlign = 'right'; g.font = 0.17 * s + 'px VT323';
        g.fillText('MODEL SW-86', X(tall ? 2.85 : 4.62), Y(tall ? 8.82 : 4.75)); g.fillText('STEREO  HI-FI', X(tall ? 2.85 : 4.62), Y(tall ? 8.66 : 4.59));
        g.textAlign = 'center';
        g.font = 0.13 * s + 'px VT323';
        ['REW', 'PLAY', 'STOP', 'F.FWD'].forEach(function (t, i) { g.fillText(t, X(L.keys[0] + (i - 1.5) * L.keys[2]), Y(L.keys[1] - L.keys[3] / 2 - 0.16)); });
      });
      tx.panel = K.tex(gl, c, { into: tx.panel });
      ['LOW', 'HIGH'].forEach(function (n, i) {
        tx['vu' + i] = K.tex(gl, K.paper(512, 300, function (g, w, h) {
          g.fillStyle = '#fff3dc'; g.fillRect(0, 0, w, h);
          var cx = w / 2, cy = h * 1.30, r = h * 0.98;
          g.strokeStyle = g.fillStyle = '#2a0b33'; g.lineWidth = 3; g.textAlign = 'center'; g.textBaseline = 'middle';
          var A = function (v) { return -Math.PI / 2 + (v - 0.5) * 1.6; };
          g.beginPath(); g.arc(cx, cy, r, A(0.02), A(0.72)); g.stroke();
          g.strokeStyle = '#e0104f'; g.lineWidth = 11; g.beginPath(); g.arc(cx, cy, r + 4, A(0.72), A(0.98)); g.stroke();
          [[-20, 0.02], [-10, 0.24], [-7, 0.36], [-5, 0.46], [-3, 0.57], [0, 0.72], [3, 0.98]].forEach(function (m) {
            var a = A(m[1]), c = Math.cos(a), s = Math.sin(a);
            g.strokeStyle = g.fillStyle = m[0] >= 0 ? '#e0104f' : '#2a0b33'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(cx + c * r, cy + s * r); g.lineTo(cx + c * (r + 16), cy + s * (r + 16)); g.stroke();
            g.font = '30px VT323'; g.fillText(Math.abs(m[0]), cx + c * (r + 34), cy + s * (r + 32));
          });
          g.fillStyle = '#2a0b33'; g.font = '52px Audiowide'; g.fillText('VU', cx, h * 0.62);
          g.font = '30px VT323'; g.fillText(n, cx, h * 0.80);
        }), { into: tx['vu' + i] });
      });
      tx.dial = K.tex(gl, K.paper(2048, Math.round(2048 * L.dial[3] / L.dial[2]), function (g, w, h) {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        var X = function (b) { return w * (0.05 + 0.90 * (b - LO) / (HI - LO)); };
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (var b = LO; b <= HI; b += 0.125) {
          var big = b % 1 === 0;
          g.fillStyle = big ? '#cfefff' : '#7d8fd0'; g.fillRect(X(b) - 2, h * 0.55, 4, h * (big ? 0.26 : 0.14));
          if (big) { g.font = h * 0.36 + 'px VT323'; g.fillText(b, X(b), h * 0.30); }
        }
        TR.slice(0, NS).forEach(function (t) {
          g.fillStyle = '#ffcc55'; g.beginPath(); g.moveTo(X(t.at), h * 0.52); g.lineTo(X(t.at) - 15, h * 0.36); g.lineTo(X(t.at) + 15, h * 0.36); g.fill();
        });
        g.fillStyle = '#e8a0ff'; g.font = h * 0.24 + 'px VT323'; g.textAlign = 'left'; g.fillText('SKYWAVE', w * 0.008, h * 0.88);
        g.textAlign = 'right'; g.fillText('SONG', w * 0.992, h * 0.88);
      }), { into: tx.dial });
      tx.scope = K.tex(gl, K.paper(512, Math.round(512 * L.scope[3] / L.scope[2]), function (g, w, h) {
        g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = h * 0.25 + 'px VT323'; g.fillText('PRESS PLAY', w / 2, h * 0.27);
      }), { into: tx.scope });
      cassette();
    }
    var printed = -1;
    function cassette() {
      var t = TR[S.rec], w = GL.coarse ? 768 : 1152, h = Math.round(w * 1.82 / 2.86), u = w / 1152;
      printed = S.rec;
      tx.tape = K.tex(gl, K.paper(w, h, function (g) {
        g.scale(u, u); w = 1152; h = h / u;
        g.clearRect(0, 0, w, h);
        /* the tinted shell, then the paper label a listener wrote on */
        g.fillStyle = 'rgba(190,150,255,.10)'; g.fillRect(0, 0, w, h);
        var hue = ['#ff1fb4', '#00c8e6', '#ff5a7a', '#a63cff'][S.rec % 4], hu2 = ['#00d9ff', '#ff2fc0', '#b026ff', '#ff3fa0'][S.rec % 4];
        g.save(); g.beginPath(); if (g.roundRect) g.roundRect(54, 40, w - 108, 236, 14); else g.rect(54, 40, w - 108, 236); g.clip();
        g.fillStyle = '#f6efff'; g.fillRect(0, 0, w, 300);
        g.strokeStyle = 'rgba(80,40,140,.28)'; g.lineWidth = 2;
        [112, 172].forEach(function (y) { g.beginPath(); g.moveTo(150, y); g.lineTo(w - 74, y); g.stroke(); });
        var gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, hue); gr.addColorStop(1, hu2);
        g.fillStyle = gr; g.fillRect(0, 196, w, 26); g.fillRect(0, 230, w, 14); g.fillRect(0, 252, w, 7);
        g.fillStyle = hue; g.fillRect(54, 40, 82, 156);
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '96px Audiowide'; g.fillText('A', 95, 122);
        g.textAlign = 'left'; g.fillStyle = '#2a0a52';
        g.save(); g.translate(158, 96); g.rotate(-0.012);
        K.fit(g, t.title, 'Yellowtail', 92, w - 430); g.fillText(t.title, 0, 0); g.restore();
        K.fit(g, t.artist, 'Yellowtail', 54, w - 470); g.fillStyle = '#6a2a9c'; g.fillText(t.artist, 162, 160);
        g.fillStyle = '#2a0a52'; g.textAlign = 'right'; g.font = '46px VT323'; g.fillText(t.bpm + ' BPM', w - 76, 82); g.font = '34px VT323'; g.fillText('TYPE II  C-60', w - 76, 142);
        g.restore();
        g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '30px VT323'; g.textAlign = 'center'; g.fillText('ACI SKYWAVE 99.9', w / 2, 318);
        g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3;
        for (var i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(w / 2 - 60 + i * 20, 470); g.lineTo(w / 2 - 60 + i * 20, i % 3 ? 486 : 498); g.stroke(); }
      }), { into: tx.tape });
    }

    /* ---------- frame ---------- */
    var I4 = M.ident(), mm = M.ident();
    function place(x, y, z, rot, sc) {
      var c = Math.cos(rot || 0) * (sc || 1), s = Math.sin(rot || 0) * (sc || 1);
      mm.fill(0); mm[0] = c; mm[1] = s; mm[4] = -s; mm[5] = c; mm[10] = 1; mm[12] = x; mm[13] = y; mm[14] = z; mm[15] = 1;
      return mm;
    }
    function resize() {
      var b = stage.getBoundingClientRect();
      W = b.width; H = b.height;
      var want = W / H < 0.95 ? TALL : WIDE;
      if (want !== L) { L = want; chassis(); }
    }
    function solids(mir) {
      var rr = reels();
      pLit.set({ uMir: mir ? 1 : 0, uM: I4 }).tex('uTex', 0, tx.panel);
      g.body.draw();
      L.spk.forEach(function (s, i) { pLit.set({ uM: place(s[0], s[1], ZF + S.cone * 0.085 * (i ? 1 : 0.94)) }); g.cone.draw(); });
      L.knob.forEach(function (n, i) {
        /* every pointer sweeps the 270 degrees its printed scale does */
        var a = 2.356 - 4.712 * (i === 3 ? (S.dial - LO) / (HI - LO) : i === 0 ? S.vol : (S.tone[i - 1] + 1) / 2);
        pLit.set({ uM: place(n[0], n[1], ZF + 0.01, a) }); (i === 0 || i === 3 ? g.kA : g.kB).draw();
      });
      for (var i = 0; i < 4; i++) { pLit.set({ uM: place(L.keys[0] + (i - 1.5) * L.keys[2], L.keys[1], ZF + 0.02 - S.press[i] * 0.10) }); g.key[i].draw(); }
      var C = tapeM();
      pLit.set({ uM: C }); g.shell.draw();
      for (i = 0; i < 2; i++) {
        pLit.set({ uM: M.mul(C, place(L.hub[i][0], L.hub[i][1], 0, -S.reel[i])) }); g.hub.draw();
        pLit.set({ uM: M.mul(C, place(L.hub[i][0], L.hub[i][1], 0, -S.reel[i], rr[i])) }); g.wound.draw();
      }
    }
    /* Changing records ejects the cassette toward you, flips it edge-on,
       swaps the label while nobody can see it, and drops it back in. */
    function tapeM() {
      var s = S.swap, e = Math.sin(Math.min(1, s) * Math.PI), a = s > 0.5 ? (1 - s) * Math.PI : -s * Math.PI;
      if (s <= 0.5 && printed !== S.rec) cassette();
      var z = ZF - 0.24 + e * 1.5;
      return M.chain(M.trans(L.bay[0], L.bay[1] + e * 0.25, z), M.rotY(a), M.scale(L.q, L.q, L.q));
    }
    function face(mode, r, z, tex, o) {
      gl.uniform1i(pFace.u('uMode'), mode);
      pFace.set({ uR: r, uZ: z, uA: o || [0, 0, 0, 0] });
      if (tex) pFace.tex('uTex', 0, tex);
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function faces(mir) {
      pFace.set({ uMir: mir ? 1 : 0, uM: I4 });
      face(3, L.bay, ZF - 0.60, null, [0, S.beat, 0, 0]);
      face(0, L.vu[0], ZF - 0.05, tx.vu0, [S.vu[0], S.beat, 0, 0]);
      face(0, L.vu[1], ZF - 0.05, tx.vu1, [S.vu[1], S.beat, 0, 0]);
      var bl = ACI.rm() ? 1 : 0.72 + 0.28 * Math.sin(S.t * 3.2);
      face(1, L.scope, ZF - 0.05, tx.scope, [(1 - S.power) * bl, 0, 0, 0]);
      face(2, L.dial, ZF - 0.04, tx.dial, [(S.dial - LO) / (HI - LO), 0, 0, 0]);
    }

    function draw(dt, still) {
      if (gone() || !L) return;
      gov.fit(cv, W, H); gov.tick(dt * 1000);
      /* lowest resolution and still a slideshow: the flat deck is the better show */
      if (gov.beaten() && !GL.force) { GL.note('deck', 'retired', 'beaten'); retired = true; gen++; drop(); var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return; }
      var w = cv.width, h = cv.height, asp = w / h;
      /* one row of history per ~50 ms, whatever the frame rate */
      frac += dt * 19;
      if (still) frac = 0;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindTexture(gl.TEXTURE_2D, hist);
      var guard = 0;
      while ((frac >= 1 && guard++ < 6) || (still && guard++ < ROWS)) {
        if (!still) frac -= 1;
        head = (head + 1) % ROWS; abs++;
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, head, 64, 1, gl.RED, gl.UNSIGNED_BYTE, S.row);
      }
      if (frac >= 1) frac = 0;
      if (still) abs = 80; /* same mountains every time the page is at rest */
      gl.bindTexture(gl.TEXTURE_2D, wav);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.UNSIGNED_BYTE, S.wave);

      var tall = L === TALL, f = 0.50, vh = L.view;
      if (!tall) vh = Math.max(vh, 12.2 / asp); else vh = Math.max(vh, 7.1 / asp);
      var dist = vh / 2 / Math.tan(f / 2), k = still ? 1 : 1 - Math.exp(-dt * 4);
      if (still) ty = tp = 0;
      var sway = still ? 0 : Math.sin(S.t * 0.23) * 0.035;
      yaw += ((still ? -0.10 : ty * 0.24 + sway) - yaw) * k; pit += ((0.075 + (still ? 0 : tp * 0.055)) - pit) * k;
      var tg = [0, L.look, 0];
      eye = [Math.sin(yaw) * Math.cos(pit) * dist, L.look + Math.sin(pit) * dist, Math.cos(yaw) * Math.cos(pit) * dist];
      var VW = M.look(eye, tg), VP = M.mul(M.persp(f, asp, 1, 120), VW);
      var uX = [VW[0], VW[4], VW[8]], uY = [VW[1], VW[5], VW[9]], uZ = [VW[2], VW[6], VW[10]], tan = [Math.tan(f / 2) * asp, Math.tan(f / 2)];
      cam = { X: uX, Y: uY, Z: uZ, t: tan };

      post.begin(w, h);
      gl.clearColor(0.05, 0.005, 0.12, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      /* Standby is the set most visitors meet first, so it is plugged in: lamps
         and neon at a little under half, and Play is still a clear step up.
         What says "playing" (reels, cones, needles, the beat) runs on S.power
         and the music itself, and stays still until Play. */
      var p = 0.45 + 0.55 * S.power, idle = 0.5 + 0.5 * Math.sin(S.t * 3.2);
      var rig = [0.80 + 0.10 * p, 0.62 + 0.30 * p + 0.22 * S.beat, 0.58 + 0.30 * p + 0.16 * S.beat, 0.95];
      var ga = [0.26 + p * (0.80 + S.cone * 1.5), 0.26 + p * (0.80 + S.cone * 1.5), p * 1.25 + (1 - p) * (0.45 + 1.0 * idle), p];
      var gb = [0.30 + 0.7 * p, 0.9 + 0.3 * p, 1, 0.5 + 1.6 * (p > 0.5 ? 1 : idle)];
      var s0 = [L.spk[0][0], L.spk[0][1], L.spk[0][2] + 0.17, 0], s1 = [L.spk[1][0], L.spk[1][1], L.spk[1][2] + 0.17, 0];
      function lights(P, e) { P.set({ uVP: VP, uEye: e, uTime: S.t, uRig: rig, uBeat: S.beat, uPow: p, uNoise: S.noise }); }
      function pass(mir) {
        /* the reflection is lit from the reflected eye */
        var e = mir ? [eye[0], -eye[1], eye[2]] : eye;
        pLit.use(); lights(pLit, e);
        pLit.set({ uGa: ga, uGb: gb, uPan: L.pan, uS0: s0, uS1: s1, uAlpha: 1 });
        gl.uniform4fv(pLit.u('uH[0]'), holes);
        solids(mir);
        pFace.use(); lights(pFace, e); pFace.tex('uWave', 1, wav);
        faces(mir);
        /* cassette pane */
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        pFace.set({ uM: tapeM() });
        face(4, [0, 0, 2.78, 1.74], 0.118, tx.tape);
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      pass(false); pass(true);

      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      pFlo.use().set({ uVP: VP, uEye: eye, uTime: S.t, uPow: p, uBeat: S.beat, uKick: S.kick, uBass: S.bass, uS0: s0, uS1: s1, uBox: [L.W / 2, 0.9] });
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      pTer.use().tex('uHist', 0, hist).set({ uVP: VP, uHead: head, uFr: frac, uAbs: abs, uAmp: 1, uPow: p, uBeat: S.beat });
      g.ter.draw();
      pSky.use().set({ uEye: eye, uX: uX, uY: uY, uZ: uZ, uTan: tan, uTime: S.t, uPow: p, uBass: S.bass, uBeat: S.beat, uSun: skySun() });
      gl.depthMask(false); skyQuad();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      pFace.use(); lights(pFace, eye); pFace.set({ uMir: 0, uM: I4 });
      [L.bay, L.vu[0], L.vu[1], L.scope, L.dial].forEach(function (r, i) { face(5, r, ZF + (i ? 0.03 : 0.10)); });
      gl.blendFunc(gl.ONE, gl.ONE);
      pDot.use().set({ uVP: VP, uX: uX, uY: uY, uTime: S.t, uHigh: S.high * p, uPow: p });
      g.dot.draw(gl.TRIANGLE_STRIP, 90, 4);
      gl.disable(gl.BLEND); gl.depthMask(true);
      post.end({ bloom: 0.42 + 0.08 * p, thresh: 0.86, aberr: 0.004 + S.noise * 0.009, vig: 0.42, grain: 0.022 + S.noise * 0.05, scan: 0.03, t: S.t });
      if (!root.classList.contains('gl-deck') && !gl.isContextLost()) root.classList.add('gl-deck');
      function skySun() {
        /* sun sits on a plane 17 behind the set; undo the perspective so the
           chassis numbers can say where it should appear next to the handle */
        var q = (dist + 17) / dist;
        return [eye[1] + (L.sun[0] - eye[1]) * q, L.sun[1] * q];
      }
      function skyQuad() { gl.depthRange(1, 1); GL.quad(gl); gl.depthRange(0, 1); }
    }
    function hit(nx, ny) {
      if (!cam.X || !L) return null;
      var d = M.norm([0, 1, 2].map(function (i) { return cam.X[i] * nx * cam.t[0] + cam.Y[i] * ny * cam.t[1] - cam.Z[i]; }));
      var t = (ZF + 0.15 - eye[2]) / d[2], x = eye[0] + d[0] * t, y = eye[1] + d[1] * t, k = L.keys;
      if (Math.abs(y - k[1]) < k[3] * 0.75) {
        var i = Math.floor((x - k[0]) / k[2] + 2);
        if (i >= 0 && i < 4) return ['prev', 'play', 'stop', 'next'][i];
      }
      if (Math.abs(x - L.bay[0]) < L.bay[2] / 2 && Math.abs(y - L.bay[1]) < L.bay[3] / 2) return 'tape';
      for (i = 0; i < 3; i++) if (Math.hypot(x - L.knob[i][0], y - L.knob[i][1]) < L.knob[i][2] + 0.16) return ['vol', 'bass', 'treble'][i];
      return null;
    }
    resize();
    return {
      draw: draw, resize: resize, hit: hit, rest: function () { if (!gone()) post.dispose(); },
      aim: function (x, y) { ty = x; tp = y; }
    };
  }

  /* ============================================================
     FLAT RENDERER: same music, one 2D canvas behind a CSS cassette
     ============================================================ */
  var flat = (function () {
    var c = $('dk2d'), x = c.getContext('2d'), W = 0, H = 0, rows = [], acc = 0, ring = $('dkTape').querySelectorAll('.dk-reel');
    function resize() {
      var b = stage.getBoundingClientRect(), d = Math.min(1.5, devicePixelRatio || 1);
      W = Math.round(b.width); H = Math.round(b.height); c.width = W * d; c.height = H * d; x.setTransform(d, 0, 0, d, 0, 0);
    }
    function draw(dt, still) {
      if (!W) resize();
      acc += dt;
      if (still || acc > 0.07 || !rows.length) { acc = 0; do { rows.unshift(Array.prototype.slice.call(S.row)); } while (rows.length < 22); rows.length = 22; }
      var hz = H * 0.56, g = x.createLinearGradient(0, 0, 0, hz), r = Math.min(W * 0.30, H * 0.36), i, j, sx = W / 2, sy = hz - r * 0.36;
      g.addColorStop(0, '#120230'); g.addColorStop(0.55, '#3a0f5e'); g.addColorStop(1, '#a30b86');
      x.fillStyle = g; x.fillRect(0, 0, W, hz + 1);
      g = x.createRadialGradient(sx, sy, r * 0.7, sx, sy, r * 2.1); g.addColorStop(0, 'rgba(255,45,150,' + (0.45 + S.bass * S.power * 0.4) + ')'); g.addColorStop(1, 'rgba(255,45,150,0)');
      x.fillStyle = g; x.fillRect(0, 0, W, hz);
      g = x.createLinearGradient(0, sy - r, 0, sy + r); g.addColorStop(0, '#ffe07a'); g.addColorStop(0.35, '#ff8a3c'); g.addColorStop(0.7, '#ff2d78'); g.addColorStop(1, '#ff00c8');
      x.save(); x.beginPath(); x.arc(sx, sy, r, 0, 7); x.clip(); x.fillStyle = g;
      for (i = 0; i < 12; i++) { var y0 = sy - r + i * r / 6; x.fillRect(sx - r, y0, r * 2, r / 6 * (i < 5 ? 1.01 : 1 - (i - 4) * 0.075)); }
      x.restore();
      x.fillStyle = '#14032f'; x.fillRect(0, hz, W, H - hz);
      /* ridgelines, far to near: each fills over the one behind it */
      for (j = 21; j >= 0; j--) {
        var z = j / 21, y = hz + Math.pow(1 - z, 2.1) * (H - hz) * 0.92, amp = mix(H * 0.26, H * 0.07, z), row = rows[j], sp = mix(1.5, 0.72, z) * W;
        x.beginPath(); x.moveTo(-5, H);
        for (i = 0; i <= 96; i++) {
          var u = Math.abs(i / 48 - 1), e = smooth(0.10, 0.42, u), v = row[Math.min(63, (u * 60) | 0)] / 255;
          x.lineTo(W / 2 + (i / 96 - 0.5) * sp * 1.5, y - e * v * amp * (0.7 + 0.5 * Math.sin(i * 1.7 + j)));
        }
        x.lineTo(W + 5, H); x.closePath();
        x.fillStyle = 'rgba(' + Math.round(mix(16, 60, z)) + ',3,' + Math.round(mix(44, 86, z)) + ',.94)'; x.fill();
        x.strokeStyle = z > 0.5 ? 'rgba(255,60,220,' + (0.35 + 0.5 * (1 - z)) + ')' : 'rgba(' + Math.round(mix(0, 255, z * 2)) + ',' + Math.round(mix(230, 60, z * 2)) + ',255,.85)';
        x.lineWidth = mix(2, 1, z); x.stroke();
      }
      /* scope trace along the foot of the picture */
      x.beginPath();
      for (i = 0; i < 256; i++) x[i ? 'lineTo' : 'moveTo'](i / 255 * W, H * 0.90 + (S.wave[i] - 128) / 128 * H * 0.07);
      x.strokeStyle = 'rgba(0,242,255,.28)'; x.lineWidth = 7; x.stroke(); x.strokeStyle = '#8ffaff'; x.lineWidth = 1.6; x.stroke();
      var rr = reels();
      for (i = 0; i < 2; i++) { ring[i].style.setProperty('--r', (rr[i] / 0.7).toFixed(3)); ring[i].style.setProperty('--a', (-S.reel[i]).toFixed(2) + 'rad'); }
    }
    return { draw: draw, resize: resize, hit: function () { return null; }, aim: function () {} };
  })();

  /* ---------- who draws, and when ---------- */
  var view = flat, vis = false, near = false, running = false, last = 0;
  function drop() { root.classList.remove('gl-deck'); three = null; view = flat; ACI.claim('deck', false); flat.resize(); once(); }
  var building = false, retired = false;
  function prime() {
    if (three || building || retired || !near) return;
    if (!GL || !K || !GL.supported()) return;
    building = true;
    K.fonts(function () {
      build3d(function (v) { building = false; view = three = v; ACI.claim('deck', vis); once(); },
        function (e) { building = false; if (e) GL.oops('deck', e); });
    });
  }
  function frame(t) {
    if (!vis || document.hidden || ACI.rm()) {
      running = false;
      once(); /* motion switched off mid-swing: settle into the still, don't freeze */
      return false;
    }
    var dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016); last = t;
    step(dt, false); view.draw(dt, false);
  }
  function go() {
    if (running || !vis || document.hidden) return;
    if (ACI.rm()) { once(); return; }
    running = true; last = 0; ACI.addTask(frame);
  }
  /* Eight seconds off screen and the 3D deck's post chain goes back to the GPU;
     the next frame it draws rebuilds it. */
  var restT = 0;
  function rest() { clearTimeout(restT); if (!vis) restT = setTimeout(function () { if (!vis && three && three.rest) three.rest(); }, 8000); }
  /* One still frame: reduced motion, and any state change while parked */
  var queued = false;
  function once() {
    if (running || queued || !near) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      if (running) return;
      if (ACI.rm() || !vis) { step(0.016, true); view.draw(0.016, true); rest(); }
      if (!ACI.rm()) go(); /* go() asks for a still when motion is off: that way lies a loop */
    });
  }
  try {
    new IntersectionObserver(function (es) {
      near = es[es.length - 1].isIntersecting;
      if (near) { prime(); once(); }
    }, { rootMargin: GL ? GL.NEAR : '900px 0px' }).observe(stage);
    new IntersectionObserver(function (es) {
      vis = es[es.length - 1].isIntersecting;
      ACI.claim('deck', vis && view !== flat);
      go(); rest();
    }).observe(stage);
  } catch (e) {}
  document.addEventListener('visibilitychange', go);
  ACI.on('fx', function () { if (ACI.rm()) once(); else go(); });
  ACI.on('radio', sync); ACI.on('track', sync);
  var rz = 0;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);
  addEventListener('resize', function () {
    clearTimeout(rz); rz = setTimeout(function () { fitAll(); flat.resize(); if (view !== flat) view.resize(); once(); }, 120);
  });

  /* The machine itself is pressable: a shortcut for people who reach for it */
  addEventListener('pointermove', function (e) {
    if (vis && e.pointerType === 'mouse') view.aim((e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2);
  }, { passive: true });
  function at(e) { return view.hit(e.offsetX / stage.clientWidth * 2 - 1, 1 - e.offsetY / stage.clientHeight * 2); }
  $('dkGl').addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') { var h = grab ? grab.name : at(e); this.style.cursor = KN[h] ? 'ns-resize' : h ? 'pointer' : ''; } });
  /* The three knobs on the box are the three sliders in the panel: either
     moves both, and the desk (src/shared/desk.js) keeps where they stand.
     On the box they turn by dragging up and down with a mouse or a pen; a
     finger on a phone is scrolling the page, so touch uses the sliders. */
  var KN = { vol: $('dkVol'), bass: $('dkBass'), treble: $('dkTreble') }, grab = null;
  function knobs(from) {
    S.vol = R.vol(); S.tone = R.tone();
    var db = function (v) { var d = Math.round(v * 8); return (d > 0 ? '+' : '') + d + ' dB'; };
    [['vol', Math.round(S.vol * 100), Math.round(S.vol * 100) + '%'], ['bass', Math.round(S.tone[0] * 8), db(S.tone[0])], ['treble', Math.round(S.tone[1] * 8), db(S.tone[1])]].forEach(function (k) {
      var el = KN[k[0]]; if (!el) return;
      if (el !== from) el.value = k[1];
      el.setAttribute('aria-valuetext', k[2]);
      var o = el.parentNode.querySelector('output'); if (o) o.textContent = k[2];
    });
    once();
  }
  function turn(name, v) {
    var was = name === 'vol' ? S.vol : S.tone[name === 'bass' ? 0 : 1];
    if (name === 'vol') R.vol(v); else if (name === 'bass') R.tone(v, null); else R.tone(null, v);
    knobs(KN[name] === document.activeElement ? KN[name] : null);
    /* a detent every tenth of the way round */
    var now = name === 'vol' ? S.vol : S.tone[name === 'bass' ? 0 : 1], q = name === 'vol' ? 10 : 4;
    if (Math.round(was * q) !== Math.round(now * q)) ACI.desk.ui('tick');
  }
  ['vol', 'bass', 'treble'].forEach(function (name) {
    if (KN[name]) KN[name].addEventListener('input', function () { turn(name, name === 'vol' ? this.value / 100 : this.value / 8); });
  });
  knobs();
  $('dkGl').addEventListener('pointerdown', function (e) {
    var h = e.pointerType === 'touch' ? null : at(e);
    if (!KN[h]) return;
    grab = { name: h, y: e.clientY, v: h === 'vol' ? S.vol : S.tone[h === 'bass' ? 0 : 1] };
    try { this.setPointerCapture(e.pointerId); } catch (er) {}
    e.preventDefault();
  });
  $('dkGl').addEventListener('pointermove', function (e) {
    if (grab) turn(grab.name, grab.v + (grab.y - e.clientY) / 150 * (grab.name === 'vol' ? 1 : 2));
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) { $('dkGl').addEventListener(ev, function () { if (grab) { grab = null; held = performance.now(); } }); });
  var held = 0;
  $('dkGl').addEventListener('click', function (e) {
    if (performance.now() - held < 250) return; /* letting go of a knob is not a press */
    var h = at(e);
    if (h === 'prev') $('dkPrev').click();
    else if (h === 'next') $('dkNext').click();
    else if (h === 'tape' || (h === 'play' && !R.on()) || (h === 'stop' && R.on())) toggle();
  });
  $('dkTape').addEventListener('click', toggle);
  sync();
})();
