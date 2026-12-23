/* ============================================================
   THE WORKSHOP (ACI.kit): the prop department shared by the cold
   open and the Skywave Deck. Both are studio product shots of 1986
   hardware, so they share one geometry builder and one lighting rig
   (the arcade borrows the shader slicer).
   Its own file, numbered, because deck.js and boot.js read it while they
   are being parsed: a numeric prefix in src/fx means "load order matters",
   and nothing else may read another module at parse time. A repeat visit
   never runs the film in boot.js, so the deck must not depend on that
   file; deck.js falls back to its flat version if this one ever fails.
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
