/* ============================================================
   THE WORKSHOP (ACI.kit): the prop department shared by the cold
   open and the Skywave Deck. Both are studio product shots of 1986
   hardware, so they share one geometry builder and one lighting rig.
   Lives in this file because boot sorts before deck in the build;
   deck.js falls back to its flat version if this block ever fails.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {};
  if (!ACI.GL) return;

  /* Everything these props are made of (slabs, bezels, knobs, speaker
     cones, reels) is one operation: a rounded-rect outline swept through a
     profile of [inset, z]. A circle is just the rounded rect whose radius
     is half its width. */
  function Geo() { this.P = []; this.N = []; this.C = []; this.K = []; this.I = []; }
  function loop(w, h, R, inset, seg) {
    var k = Math.max(R, inset), r = Math.max(0, R - inset), out = [];
    var X = [w / 2 - k, -(w / 2 - k)], Y = [h / 2 - k, -(h / 2 - k)];
    for (var q = 0; q < 4; q++) {
      var cx = (q === 0 || q === 3) ? X[0] : X[1], cy = q < 2 ? Y[0] : Y[1];
      for (var i = 0; i <= seg; i++) {
        var a = (q + i / seg) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
        out.push([cx + c * r, cy + s * r, c, s]);
      }
    }
    return out;
  }
  Geo.prototype = {
    vert: function (p, n, m, ao) {
      this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]);
      this.C.push(m.c[0], m.c[1], m.c[2], ao === undefined ? 1 : ao);
      this.K.push(m.m || 0, m.r === undefined ? 0.5 : m.r, m.e || 0, m.k || 0);
      return this.P.length / 3 - 1;
    },
    sweep: function (cx, cy, w, h, R, prof, mat, seg) {
      seg = seg || 6;
      var S = [], i, j;
      for (j = 0; j < prof.length - 1; j++) {
        /* profile walks out and back: outward normal is the left-hand side */
        var tx = -(prof[j + 1][0] - prof[j][0]), tz = prof[j + 1][1] - prof[j][1], l = Math.hypot(tx, tz) || 1;
        S.push([-tz / l, tx / l]);
      }
      function nrm(j, side) {
        /* neighbours within ~50 degrees read as one curved surface */
        var a = S[j], b = S[j + side];
        if (!b || a[0] * b[0] + a[1] * b[1] < 0.64) return a;
        var x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z);
        return [x / l, z / l];
      }
      for (j = 0; j < prof.length - 1; j++) {
        var A = loop(w, h, R, prof[j][0], seg), B = loop(w, h, R, prof[j + 1][0], seg), n = A.length;
        var na = nrm(j, -1), nb = nrm(j, 1), b0 = this.P.length / 3;
        for (i = 0; i < n; i++) {
          this.vert([cx + A[i][0], cy + A[i][1], prof[j][1]], [A[i][2] * na[0], A[i][3] * na[0], na[1]], mat, prof[j][2]);
          this.vert([cx + B[i][0], cy + B[i][1], prof[j + 1][1]], [B[i][2] * nb[0], B[i][3] * nb[0], nb[1]], mat, prof[j + 1][2]);
        }
        for (i = 0; i < n; i++) {
          var p = b0 + i * 2, q = b0 + ((i + 1) % n) * 2;
          this.I.push(p, p + 1, q + 1, p, q + 1, q);
        }
      }
      return this;
    },
    /* solid with softened edges; front face at z1, back at z0 */
    slab: function (cx, cy, z0, z1, w, h, R, b, mat, seg) {
      var m = Math.min(w, h) / 2, k = 0.3 * b;
      return this.sweep(cx, cy, w, h, R, [[m, z1], [b, z1], [k, z1 - k], [0, z1 - b], [0, z0 + b], [b, z0], [m, z0]], mat, seg);
    },
    disc: function (cx, cy, r, prof, mat, seg) { return this.sweep(cx, cy, r * 2, r * 2, r, prof, mat, seg || 12); },
    /* round bar between two points */
    bar: function (a, b, r0, r1, mat, seg) {
      var M = ACI.GL.m4, d = M.norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      var u = M.norm(M.cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), v = M.cross(d, u), b0 = this.P.length / 3;
      seg = seg || 12;
      for (var i = 0; i <= seg; i++) {
        var t = i / seg * 6.28319, c = Math.cos(t), s = Math.sin(t);
        var n = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
        this.vert([a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0], n, mat);
        this.vert([b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1], n, mat);
        if (i) { var p = b0 + i * 2; this.I.push(p - 2, p - 1, p + 1, p - 2, p + 1, p); }
      }
      return this;
    },
    mesh: function (gl, prog) {
      return ACI.GL.mesh(gl, prog, {
        pos: { data: new Float32Array(this.P), size: 3 }, nrm: { data: new Float32Array(this.N), size: 3 },
        col: { data: new Float32Array(this.C), size: 4 }, mat: { data: new Float32Array(this.K), size: 4 }
      }, new Uint32Array(this.I));
    }
  };

  /* The studio: an analytic environment every prop reflects. Overhead
     softbox, a pink tube stage left, a cyan tube stage right, sunset
     behind the set. Roughness widens each light instead of sampling. */
  var ENV = [
    'uniform vec4 uRig;', /* x overhead, y pink tube, z cyan tube, w sunset */
    'float band(float x,float a,float b,float r){return smoothstep(a-r,a+r,x)*(1.-smoothstep(b-r,b+r,x));}',
    'vec3 env(vec3 d,float r){',
    ' float w=.03+r*.55;',
    ' vec3 c=mix(vec3(.030,.006,.075),vec3(.20,.085,.36),smoothstep(-.55-r,.75,d.y))*(.35+.65*uRig.x);',
    ' c+=vec3(.92,.90,1.)*uRig.x*1.5*band(d.y,.40,.86,w)*band(d.x,-.75,.75,w+.05)/(1.+r*1.2);',
    ' c+=vec3(1.,.10,.86)*uRig.y*1.9*band(d.x,-.82,-.60,w)*band(d.y,-.75,.8,w)/(1.+r*2.2);',
    ' c+=vec3(.05,.86,1.)*uRig.z*1.7*band(d.x,.60,.82,w)*band(d.y,-.75,.8,w)/(1.+r*2.2);',
    ' float b=smoothstep(.25,-.45,d.z);',
    ' c+=mix(vec3(.85,.05,.70),vec3(1.,.26,.52),smoothstep(.25,.0,abs(d.y)))*uRig.w*1.6*b*exp(-abs(d.y-.06)*mix(7.,2.4,r));',
    ' return c;}',
    'vec3 lit(vec3 base,float metal,float rough,vec3 N,vec3 V,float ao){',
    ' float nv=clamp(dot(N,V),0.,1.);vec3 R=reflect(-V,N);',
    ' float fr=pow(1.-nv,5.)*(1.-rough*.8);',
    ' vec3 F=mix(vec3(.045),base,metal)+(1.-mix(vec3(.045),base,metal))*fr;',
    ' vec3 dif=vec3(.62,.58,.78)*uRig.x*(.30+.70*max(dot(N,vec3(.13,.78,.61)),0.))',
    '  +vec3(1.,.10,.80)*uRig.y*.55*max(dot(N,vec3(-.86,.18,.48)),0.)',
    '  +vec3(.05,.80,1.)*uRig.z*.45*max(dot(N,vec3(.86,.12,.50)),0.);',
    ' return (base*(1.-metal)*dif+env(R,rough)*F)*ao;}',
    ''
  ].join('\n');

  /* One vertex shader for all of it. uMir draws the wet-floor reflection:
     only the clip position flips, the lighting stays with the real prop. */
  var VS = [
    'in vec3 pos,nrm;in vec4 col,mat;out vec3 vP,vL,vN;out vec4 vC;flat out vec4 vK;',
    'uniform mat4 uVP,uM;uniform float uMir,uTime;',
    'void main(){vec4 w=uM*vec4(pos,1.);vP=w.xyz;vL=pos;vN=mat3(uM)*nrm;vC=col;vK=mat;',
    ' if(uMir>0.){w.x+=sin(w.y*7.+uTime*1.3)*.012*w.y;w.y=-w.y;}',
    ' gl_Position=uVP*w;}'
  ].join('\n');

  function tex2d(gl, src, o) {
    o = o || {};
    var t = o.into || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var af = gl.getExtension('EXT_texture_filter_anisotropic');
    if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  }
  function paper(w, h, fn) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h); return c;
  }
  /* Shrinks a font until the line fits: titles vary, the label does not. */
  function fit(g, text, face, size, max) {
    do { g.font = size + 'px ' + face; size -= 2; } while (size > 8 && g.measureText(text).width > max);
    return size + 2;
  }
  ACI.kit = {
    Geo: Geo, ENV: ENV, VS: VS, tex: tex2d, paper: paper, fit: fit,
    /* Canvas text silently uses a fallback face unless the fonts are in */
    fonts: function (cb) {
      var done = false, go = function () { if (!done) { done = true; cb(); } };
      try {
        Promise.all(['40px Yellowtail', '40px VT323', '40px Audiowide'].map(function (f) { return document.fonts.load(f); })).then(go, go);
      } catch (e) { go(); }
      setTimeout(go, 400);
    },
    /* GL.warm compiles off the main thread where it can; where it can not,
       linking one program per tick keeps a scroll alive through a cold build.
       A job returning false abandons the rest. */
    slices: function (jobs, done, bad) {
      var i = 0;
      (function next() {
        try {
          if (i === jobs.length) { done(); return; }
          if (jobs[i++]() !== false) setTimeout(next, 12);
        } catch (e) { bad(e); }
      })();
    }
  };
})();

/* ============================================================
   THE DOORMAN. A press that skips the intro must do only that. The house
   drops the curtain on pointerdown, so the click that follows lands on
   whatever was behind it, and the film cuts a real hole in the curtain that
   presses fall straight through. Works for the plain blue screen too.
   ============================================================ */
(function () {
  'use strict';
  var boot = document.getElementById('boot'), ours = false;
  if (!boot) return;
  function up() { return boot.isConnected && !boot.classList.contains('out'); }
  addEventListener('pointerdown', function (e) {
    ours = up();
    if (!ours || boot.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    if (window.ACI && ACI.endBoot) ACI.endBoot();
  }, true);
  /* detail 0 is a keyboard or scripted click: never part of this press */
  addEventListener('click', function (e) {
    if (!ours || !e.detail) return;
    ours = false; e.preventDefault(); e.stopPropagation();
  }, true);
  /* "Press any key" is mostly Space, which also pages the document down */
  addEventListener('keydown', function (e) {
    if (up() && /^( |Spacebar|Enter|Page(Up|Down)|Home|End|Arrow(Up|Down))$/.test(e.key)) e.preventDefault();
  }, true);
})();

/* ============================================================
   THE COLD OPEN. A dark room, a television, one tape.
   The house script owns the curtain (#boot): it decides when the page
   is dismissed and how skipping works. This only paints on it, and the
   plain blue screen stays up until there is a finished frame to show.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, boot = document.getElementById('boot');
  if (!ACI || !ACI.GL || !ACI.kit || !boot || boot.classList.contains('out')) return;
  if (ACI.rm() || !ACI.GL.supported()) return;
  var GL = ACI.GL, K = ACI.kit, M = GL.m4, root = document.documentElement;
  var END = 3.85, SLAM = 1.88, OPEN = 2.62;
  /* ?bt=2.1 holds the film on one frame (capture rig only) */
  var fz = GL.force && /[?&]bt=([0-9.]+)/.exec(location.search); fz = fz ? parseFloat(fz[1]) : null;
  var born = performance.now();
  /* the house's hard stop: the plain curtain's own length until there is a
     film to show, then roll() extends it by one showing */
  window.ACI_BOOT_MS = fz !== null ? 1e9 : GL.force ? 9000 : 1800;

  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var seg = function (t, a, b) { return clamp((t - a) / (b - a)); };
  var io = function (x) { return x * x * (3 - 2 * x); };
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
    /* uP: x line width, y raster height, z tracking, w picture */
    'vec3 pic(vec2 q){float hz=.40;vec3 c=mix(vec3(.90,.05,.62),vec3(.20,.02,.42),smoothstep(hz,1.,q.y));vec2 s=(q-vec2(.5,.56))*vec2(uAsp,1.);float r=length(s)/.27;',
    ' float t=s.y/.54+.5;vec3 sc=mix(vec3(1.,.1,.6),vec3(1.,.82,.25),smoothstep(.15,.95,t));float cut=step(mix(0.,.55,smoothstep(.65,.0,t)),fract(t*8.));',
    ' c+=vec3(1.,.15,.55)*exp(-max(r-1.,0.)*3.)*.4;c=mix(c,sc,smoothstep(1.02,.98,r)*cut);',
    ' if(q.y<hz){float z=.06/(hz-q.y+.004);vec2 g=vec2((q.x-.5)*z*uAsp*5.,z*4.+uTime*1.6);vec2 f=fwidth(g);vec2 l=smoothstep(f*1.5+.04,f*.3,abs(fract(g-.5)-.5));c=mix(vec3(.05,.0,.13),vec3(.55,.02,.5),smoothstep(.1,.0,hz-q.y));c+=vec3(1.,.15,.95)*max(l.x,l.y)*.75;}return c;}',
    'void main(){vec2 p=(v-.5)*uQ.xy;float d=rr(p,uQ.xy*.5,uQ.z);if(d>0.)discard;',
    ' vec2 c0=v-.5;vec2 q=.5+c0*(1.+dot(c0,c0)*.16);',
    ' float row=floor(q.y*96.),bq=(fract(q.y*.8+uTime*.95)-.5)*5.,band=exp(-bq*bq);float tr=uP.z;',
    ' q.x+=(hash2(vec2(row,floor(uTime*30.)))-.5)*.16*tr*band+sin(q.y*30.+uTime*22.)*.006*tr;',
    ' vec3 blue=vec3(.085,.010,.80);vec4 tx=texture(uTex,q);blue=mix(blue,vec3(.96,.95,1.),tx.a);',
    ' float wipe=smoothstep(uP.w*1.25-.2,uP.w*1.25,1.-q.y+(hash2(vec2(row,3.))-.5)*.16);vec3 c=mix(pic(q),blue,uP.w<=0.?1.:wipe);',
    ' float sn=hash2(floor(q*vec2(170.,96.))+floor(uTime*28.)*7.);c=mix(c,vec3(.52,.48,.60)*sn+.05,tr*(.18+.68*band)*step(.28,hash2(vec2(row*.5,floor(uTime*18.)))));',
    ' float y=abs(v.y-.5)*2.,x=abs(v.x-.5)*2.;float open=smoothstep(uP.y+.015,uP.y-.015,y);',
    ' c*=open;float wide=smoothstep(uP.x+.02,uP.x-.12,x);',
    ' float ln=exp(-abs(y-uP.y)*mix(150.,30.,uP.y))*wide*(1.-smoothstep(.35,1.,uP.y));c+=vec3(.86,.90,1.)*ln*1.7;',
    ' c*=.86+.14*sin(v.y*uQ.y*92.);c*=1.-dot(c0,c0)*.9;',
    /* glass even when the tube is cold */
    ' c+=vec3(.55,.40,.95)*.035*smoothstep(.1,1.,v.y+v.x*.35)+vec3(.02,.008,.04);c*=smoothstep(0.,-.05,d);',
    ' o=vec4(c,1.);}'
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
    /* the first 90 are sparks off the slot, the rest is dust in the light */
    ' if(gl_InstanceID<90){float a=(s.x-.5)*2.9,sp=1.8+6.4*s.y*s.y;vec3 vel=vec3(sin(a)*sp,1.0+s.z*5.6,.9+s.w*5.6);float t=max(uAge,0.),k=(1.-exp(-t*2.2))/2.2;',
    '  p=vec3(-.85+(s.x-.5)*2.1,.55,1.25)+vel*k+vec3(0.,-4.6*t*t,0.);p.y=abs(p.y);float life=1.-t/(.35+.6*s.w);z=.038*step(0.,uAge)*max(life,0.);c=mix(vec3(1.,.2,.75),vec3(1.,.86,.62),max(life,0.))*3.*max(life,0.);',
    '  vec3 dir=normalize(vel+vec3(0.,-9.2*t,0.));p+=dir*(v.y*.10*max(life,0.)*(1.-t));p+=uX*v.x*z+uY*v.y*z;',
    ' }else{p=vec3((s.x-.5)*11.,fract(s.y+uTime*.02*(s.w-.4))*6.,mix(-3.,8.5,s.z));p.x+=sin(uTime*.5+s.w*30.)*.25;z=mix(.010,.034,s.w*s.w);c=mix(vec3(1.,.3,.85),vec3(.35,.75,1.),s.x)*.42*uOn;p+=(uX*v.x+uY*v.y)*z;}',
    ' vC=c;gl_Position=uVP*vec4(p,1.);}'
  ].join('\n');
  var FS_DOT = 'in vec2 v;in vec3 vC;out vec4 o;void main(){float r=dot(v,v);o=vec4(vC*exp(-r*2.6)*step(r,1.),0.);}';

  var LIT = GL.NOISE + K.ENV + FS_LIT, LIST = [[K.VS, LIT], [VS_RECT, GL.NOISE + FS_TUBE], [VS_RECT, FS_LCD], [GL.QUAD_VS, FS_ROOM], [VS_DOT, FS_DOT]];
  K.fonts(function () {
    if (!boot.isConnected || boot.classList.contains('out')) return;
    var cv = document.createElement('canvas'), film = null;
    cv.className = 'bt-gl'; cv.setAttribute('aria-hidden', 'true');
    boot.insertBefore(cv, boot.firstChild);
    var gl = GL.create(cv, { onLost: function () { film = null; quit(); } });
    if (!gl) { quit(); return; }
    /* A slow compiler has already used up the visitor's patience: the blue
       screen was the intro, so do not start a film on top of it. */
    var late = function () { return performance.now() - born > 1800 && !GL.force; };
    GL.warm(gl, GL.POST.concat(LIST), function () {
      /* skipped, lost or timed out while the shaders were cooking */
      if (!boot.isConnected || boot.classList.contains('out') || gl.isContextLost() || late()) { quit(); return; }
      try { film = shoot(gl, cv); } catch (e) { if (GL.force) console.error('boot', e); film = null; }
      if (film && !late()) roll(); else quit();
    });
    function roll() {
      var t = 0, last = 0, n = 0, slow = 0, asked = false;
      ACI.addTask(function (now) {
        if (!film) return false;
        /* gone, or fading because someone pressed a key: strike the set */
        if (!boot.isConnected) { strike(); return false; }
        var dt = last ? (now - last) / 1000 : 0; last = now;
        t = fz !== null ? fz : t + Math.min(dt, 0.1);
        n++; if (n > 3 && dt > 0.11) slow++;
        film(t, dt);
        if (n === 1) {
          root.classList.add('gl-boot');
          /* the picture gets its full length however long the shaders took */
          if (fz === null) window.ACI_BOOT_MS = performance.now() - born + 4400;
        }
        /* nobody can see the world until the glass opens: let it rest until then */
        if (n === 1) ACI.claim('boot', true); else if (t > OPEN - 0.3) ACI.claim('boot', false);
        if (t > SLAM + 0.06) boot.classList.add('bt-play');
        /* a slideshow is not a cold open; let them in */
        if (!asked && fz === null && (t >= END || ACI.rm() || (slow > 6 && !GL.force))) { asked = true; dismiss(); }
      });
    }
    function dismiss() {
      if (ACI.endBoot) ACI.endBoot();
      else boot.dispatchEvent(new Event('pointerdown'));
    }
    /* never got a picture: hand the curtain back to the blue screen */
    function quit() {
      ACI.claim('boot', false);
      root.classList.remove('gl-boot'); boot.style.clipPath = '';
      if (cv.parentNode) cv.parentNode.removeChild(cv);
      film = null;
      var x = gl && !gl.isContextLost() && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      window.ACI_BOOT_MS = Math.max(1800, performance.now() - born);
      if (performance.now() - born > 1800) dismiss();
    }
    function strike() {
      ACI.claim('boot', false);
      film = null; root.classList.remove('gl-boot');
      var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      cv.width = cv.height = 1;
    }
  });

  function shoot(gl, cv) {
    var made = LIST.map(function (d) { return GL.prog(gl, d[0], d[1]); }), pLit = made[0], pTube = made[1], pLcd = made[2], pRoom = made[3], pDot = made[4];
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
    var rnd = GL.mulberry(1986), d = new Float32Array(170 * 4);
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
    var tOsd = K.tex(gl, K.paper(1024, 768, function (g) {
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '92px VT323'; g.fillText('CH 01', 96, 160);
      g.textAlign = 'center'; g.font = '104px VT323'; g.fillText('INSERT TAPE', 512, 420);
      g.textAlign = 'right'; g.font = '64px VT323'; g.fillText('ACI VIDEO', 928, 676);
    }));
    var tLcd = K.tex(gl, K.paper(512, 420, function (g) {
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '118px VT323';
      ['-- : --', 'LOAD', 'PLAY  \u25B6'].forEach(function (t, i) { g.fillText(t, 256, 70 + i * 140); });
    }));

    var hSet = new Float32Array([SLOT[0], SLOT[1], SLOT[2] / 2 + 0.01, SLOT[3] / 2 + 0.01, LCD[0], LCD[1], LCD[2] / 2 + 0.01, LCD[3] / 2 + 0.01]);
    var hTape = new Float32Array(WL.concat(WR));
    /* outline of the tube, for cutting the real curtain with */
    var edge = [];
    for (var q = 0; q < 4; q++) for (i = 0; i <= 5; i++) {
      var a = (q + i / 5) * Math.PI / 2, rx = TUBE[2] / 2 - TUBE[5], ry = TUBE[3] / 2 - TUBE[5];
      edge.push([(q === 0 || q === 3 ? rx : -rx) + Math.cos(a) * TUBE[5], (q < 2 ? ry : -ry) + Math.sin(a) * TUBE[5]]);
    }

    /* Where the tape is at time t. Four moves: out of the dark spinning,
       square to camera for a read, tip flat, straight down the throat. */
    function pose(t, wide) {
      var hold = wide ? [0.55, 2.45, 6.9] : [1.5, 2.55, 11.2], z0 = SLOT[0], p, rx, ry, rz;
      var a = out3(seg(t, 0.28, 1.10)), b = io(seg(t, 1.42, 1.78)), c = Math.pow(seg(t, 1.76, SLAM), 2);
      p = mix3(wide ? [4.6, 5.4, 9.5] : [5.4, 7.5, 13.5], hold, a);
      p[1] += Math.sin(t * 2.6) * 0.03;
      p = mix3(p, [z0, SLOT[1], 2.55], b); p[1] += Math.sin(b * Math.PI) * 0.5;
      p = mix3(p, [z0, SLOT[1], 0.60], c);
      rx = (1 - a) * 5.6 - b * Math.PI / 2; ry = (1 - a) * -7.2 + (1 - b) * Math.sin(t * 2.1) * 0.10; rz = (1 - a) * 3.2;
      return M.chain(M.trans(p[0], p[1], p[2]), M.rotX(rx), M.rotY(ry), M.rotZ(rz), M.scale(0.72, 0.72, 0.72));
    }

    return function (t) {
      var W = innerWidth, H = innerHeight, k = Math.min(GL.coarse ? 1.25 : 1.5, devicePixelRatio || 1, Math.sqrt((GL.coarse ? 1.0e6 : 1.9e6) / (W * H)));
      var w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k)), asp = w / h, wide = asp > 1;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      /* ---- the timeline ---- */
      var line = out3(seg(t, 0.06, 0.24)), rast = io(seg(t, 0.24, 0.46)), track = seg(t, SLAM + 0.02, SLAM + 0.14) * (1 - 0.72 * seg(t, 2.3, 2.6)), pict = seg(t, 2.02, 2.42);
      var push = seg(t, 2.42, END - 0.04); push = push * push * (0.55 + 0.45 * push);
      var hit = t > SLAM ? Math.exp(-(t - SLAM) * 9) : 0, lamp = io(seg(t, 0.16, 0.62));
      var crt = mix3(mix3([0.04 * line, 0.04 * line, 0.06 * line], [0.20, 0.10, 1.25], rast), [1.05, 0.12, 0.62], pict);
      /* ---- camera ---- */
      var f = 0.62, tn = Math.tan(f / 2), fit = Math.max(7.0, 6.1 / asp) / 2 / tn, near = 0.30;
      var ease = io(seg(t, 0, 2.4)), yaw = mix(0.26, 0.0, ease), look = mix3([0, 2.42, 0.9], [TUBE[0], TUBE[1], TUBE[4]], io(seg(t, 2.1, 2.7)));
      /* the dolly accelerates in log space so the glass grows evenly, then arrives all at once */
      var dist = Math.exp(mix(Math.log(fit * mix(1.10, 0.97, ease)), Math.log(near), push));
      var sh = hit * 0.075, eye = [look[0] + Math.sin(yaw) * dist + Math.sin(t * 91) * sh, look[1] + mix(0.55, 0, io(seg(t, 1.9, 2.7))) + Math.sin(t * 77) * sh, look[2] + Math.cos(yaw) * dist];
      var VW = M.look(eye, look), VP = M.mul(M.persp(f, asp, 0.08, 60), VW);
      var uX = [VW[0], VW[4], VW[8]], uY = [VW[1], VW[5], VW[9]], uZ = [VW[2], VW[6], VW[10]];
      var rig = [0.14 + 0.72 * lamp, 0.10 + 1.15 * lamp, 0.10 + 1.1 * lamp, 0.7 * lamp];
      var Tm = pose(t, wide), R = [M.mul(Tm, M.mul(M.trans(-1.02, 0.10, 0.02), M.rotZ(-t * 2.6))), M.mul(Tm, M.mul(M.trans(1.02, 0.10, 0.02), M.rotZ(-t * 3.7)))];

      post.begin(w, h);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      pTube.use().tex('uTex', 2, tOsd).set({ uVP: VP, uR: [TUBE[0], TUBE[1], TUBE[2], TUBE[3]], uZ: TUBE[4], uP: [line * 1.15, rast * 1.05, track, pict], uTime: t, uAsp: TUBE[2] / TUBE[3], uQ: [TUBE[2], TUBE[3], TUBE[5], 0] });
      pLcd.use().tex('uTex', 3, tLcd).set({ uVP: VP, uR: LCD, uZ: 1.15, uRow: t > SLAM + 0.05 ? 0 : t > 1.76 ? 1 : 2, uOn: seg(t, 0.3, 0.5) });
      pRoom.use().set({ uEye: eye, uX: uX, uY: uY, uZ: uZ, uTan: [tn * asp, tn], uCrt: crt, uOn: lamp, uTime: t });
      /* reflection first, wet floor glazed over it, then a clean depth buffer
         for the real set: the floor never has to know what is standing on it */
      for (var mir = 1; mir >= 0; mir--) {
        pTube.use().set({ uMir: mir }); gl.bindVertexArray(va); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        pLcd.use().set({ uMir: mir }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        pLit.use().tex('uTex', 0, tTape).set({ uVP: VP, uM: I4, uMir: mir, uTime: 0, uEye: mir ? [eye[0], -eye[1], eye[2]] : eye, uCrt: crt, uRig: rig, uHit: hit * 1.6, uGa: [lamp * 1.6, 0.25 + lamp * 0.9 + hit, 0, 0], uPan: [0, -50, 1, 1], uFz: 1.195 });
        gl.uniform4fv(pLit.u('uH[0]'), hSet); mSet.draw();
        if (t > 0.28 && t < 2.6) {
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
      pDot.use().set({ uVP: VP, uX: uX, uY: uY, uTime: t, uAge: t - SLAM, uOn: lamp }); mDot.draw(gl.TRIANGLE_STRIP, 170, 4);
      gl.disable(gl.BLEND); gl.depthMask(true);
      /* the fly-through leaves warp streaks at the rim and a hot tube edge */
      post.end({ bloom: 0.50, thresh: 0.82, aberr: 0.005 + hit * 0.016 + push * 0.03, vig: 0.75, grain: 0.035, t: t });

      /* ---- cut the curtain along the glass: the page behind IS the picture ---- */
      var op = io(seg(t, OPEN, OPEN + 0.20));
      if (op > 0) {
        var path = 'M0 0H' + W + 'V' + H + 'H0Z';
        for (i = 0; i < edge.length; i++) {
          var c = M.pt(VP, [TUBE[0] + edge[i][0] * 0.985, TUBE[1] + edge[i][1] * 0.985 * op, TUBE[4]]);
          path += (i ? 'L' : 'M') + ((c[0] / c[3] * 0.5 + 0.5) * W).toFixed(1) + ' ' + ((0.5 - c[1] / c[3] * 0.5) * H).toFixed(1);
        }
        boot.style.clipPath = 'path(evenodd,"' + path + 'Z")';
      }
    };
  }
})();
