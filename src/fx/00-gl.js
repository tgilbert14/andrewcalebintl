/* ============================================================
   ACI.GL — the tape's own tiny WebGL2 engine. Shared by Side A and
   Side B. No libraries, no requests. Everything that draws in 3D
   goes through here so capability checks, quality scaling, context
   loss and the bloom/grade chain exist exactly once.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {};
  var Q = location.search + ' ' + location.hash;
  /* ?gl=1 force on (software renderers, capture rig), ?gl=0 force off */
  var FORCE = /[?&#]gl=1/.test(Q), KILL = /[?&#]gl=0/.test(Q);
  var qm = /[?&#]glq=([0-9.]+)/.exec(Q); /* pin the render scale */
  var QPIN = qm ? Math.max(0.1, Math.min(2, parseFloat(qm[1]) || 1)) : 0;
  var COARSE = false;
  try { COARSE = matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) {}

  var GL = ACI.GL = { force: FORCE, coarse: COARSE };

  /* One probe, cached. failIfMajorPerformanceCaveat refuses software
     rasterizers: those visitors keep the CSS/SVG/2D versions, which are
     complete experiences and far smoother there. */
  var sup = null;
  GL.supported = function () {
    if (KILL) return false;
    if (sup !== null) return sup;
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl2', { failIfMajorPerformanceCaveat: !FORCE });
      sup = !!g;
      if (g) { var x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    } catch (e) { sup = false; }
    return sup;
  };

  /* create(canvas, {alpha, onLost, onRestored}) -> gl | null */
  GL.create = function (canvas, o) {
    o = o || {};
    if (!GL.supported()) return null;
    var gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: !!o.alpha, premultipliedAlpha: true, antialias: !!o.antialias,
        depth: !!o.antialias, stencil: false, powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: !FORCE
      });
    } catch (e) {}
    if (!gl) return null;
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      if (o.onLost) o.onLost();
    });
    canvas.addEventListener('webglcontextrestored', function () {
      gl.__q = gl.__w = gl.__p = null; /* cached quad VAO and programs died with the old context */
      if (o.onRestored) o.onRestored();
    });
    return gl;
  };

  /* prog(gl, vs, fs) -> {p, use(), u(name)}; sources get the 300 es header.
     pow() of a negative is undefined: some drivers square it, phones return
     NaN and the bloom smears that into black. Routing every pow through abs()
     gives the x*x that was meant, and absorbs a 1 - dot() that rounds below 0. */
  var HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n' +
    'float aPow(float x,float y){return pow(abs(x),y);}vec2 aPow(vec2 x,vec2 y){return pow(abs(x),y);}vec3 aPow(vec3 x,vec3 y){return pow(abs(x),y);}vec4 aPow(vec4 x,vec4 y){return pow(abs(x),y);}\n#define pow aPow\n';
  function link(gl, vs, fs, attribs) {
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, HEAD + src);
      gl.compileShader(s);
      return s;
    }
    var p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a); gl.attachShader(p, b);
    if (attribs) attribs.forEach(function (n, i) { gl.bindAttribLocation(p, i, n); });
    gl.linkProgram(p);
    return { p: p, a: a, b: b };
  }
  /* warm(gl, [[vs, fs, attribs?], ...], done): compile off the main thread
     where the driver can, then call done(); prog() and post() pick the
     finished programs up without a stall. Without the extension, or if it
     drags on, done() still runs and prog() compiles the ordinary way.
     GL.POST lists the post chain's own programs. */
  GL.warm = function (gl, list, done) {
    var ext = null, t0 = performance.now(), wait = [];
    try {
      ext = gl.getExtension('KHR_parallel_shader_compile');
      if (ext) {
        var w = gl.__w = gl.__w || {};
        list.forEach(function (d) { var k = d[0] + d[1]; if (!w[k]) w[k] = link(gl, d[0], d[1], d[2]); wait.push(w[k].p); });
      }
    } catch (e) { gl.__w = null; wait = []; }
    (function poll() {
      while (wait.length && !gl.isContextLost() && gl.getProgramParameter(wait[0], ext.COMPLETION_STATUS_KHR)) wait.shift();
      if (wait.length && !gl.isContextLost() && performance.now() - t0 < 8000) setTimeout(poll, 30); else done();
    })();
  };
  GL.prog = function (gl, vs, fs, attribs) {
    var k = vs + fs, L = gl.__w && gl.__w[k];
    if (L) delete gl.__w[k]; else L = link(gl, vs, fs, attribs);
    var p = L.p, a = L.a, b = L.b;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error('GL: ' + (gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + (gl.getProgramInfoLog(p) || ''));
    }
    gl.deleteShader(a); gl.deleteShader(b);
    var locs = {};
    var P = {
      p: p,
      use: function () { gl.useProgram(p); return P; },
      u: function (n) { return n in locs ? locs[n] : (locs[n] = gl.getUniformLocation(p, n)); },
      /* set({name: number | [2..4] | Float32Array(9|16)}) — ints via i() */
      set: function (o) {
        for (var k in o) {
          var v = o[k], l = P.u(k);
          if (l === null) continue;
          if (typeof v === 'number') gl.uniform1f(l, v);
          else if (v.length === 16) gl.uniformMatrix4fv(l, false, v);
          else if (v.length === 9) gl.uniformMatrix3fv(l, false, v);
          else if (v.length === 4) gl.uniform4fv(l, v);
          else if (v.length === 3) gl.uniform3fv(l, v);
          else if (v.length === 2) gl.uniform2fv(l, v);
        }
        return P;
      },
      i: function (n, v) { gl.uniform1i(P.u(n), v); return P; },
      tex: function (n, unit, t) {
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(P.u(n), unit); return P;
      }
    };
    return P;
  };

  /* Full-screen triangle. Vertex shader gives `in vec2 v` in 0..1 */
  GL.QUAD_VS = 'out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0.,1.);}';
  GL.quad = function (gl) {
    if (!gl.__q) gl.__q = gl.createVertexArray();
    gl.bindVertexArray(gl.__q);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* mesh(gl, prog, {attr: {data, size, div?, dyn?}}, indices?)
     -> {draw(mode?, instances?, count?), update(attr, data)} */
  GL.mesh = function (gl, prog, attrs, idx) {
    var vao = gl.createVertexArray(), bufs = {}, n = 0;
    gl.bindVertexArray(vao);
    for (var k in attrs) {
      var a = attrs[k], loc = gl.getAttribLocation(prog.p, k);
      var b = bufs[k] = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, a.data, a.dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      if (!a.div) n = Math.max(n, a.data.length / a.size);
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a.size, gl.FLOAT, false, 0, 0);
      if (a.div) gl.vertexAttribDivisor(loc, a.div);
    }
    var it = 0;
    if (idx) {
      it = idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      n = idx.length;
    }
    gl.bindVertexArray(null);
    return {
      draw: function (mode, inst, count) {
        gl.bindVertexArray(vao);
        var m = mode === undefined ? gl.TRIANGLES : mode, c = count === undefined ? n : count;
        if (it) { if (inst !== undefined) gl.drawElementsInstanced(m, c, it, 0, inst); else gl.drawElements(m, c, it, 0); }
        else { if (inst !== undefined) gl.drawArraysInstanced(m, 0, c, inst); else gl.drawArrays(m, 0, c); }
      },
      update: function (k, data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k]);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      }
    };
  };

  /* ---------- post chain: MSAA scene -> bloom pyramid -> grade ----------
     var P = GL.post(gl, {levels, samples, depth});
     P.begin(w, h);  ...draw the scene, linear-ish colour, >1 blooms...
     P.end({bloom, thresh, aberr, vig, grain, scan, barrel, expo, fade:[r,g,b,a], t})  -> canvas */
  /* one bad pixel in the scene must stay one pixel: the bright pass and the
     grade both drop NaN before the pyramid can spread it */
  GL.POST = [
    [GL.QUAD_VS, 'in vec2 v;out vec4 o;uniform sampler2D s;uniform vec2 px;uniform float th;void main(){vec3 c=texture(s,v+px*vec2(-.5,-.5)).rgb+texture(s,v+px*vec2(.5,-.5)).rgb+texture(s,v+px*vec2(-.5,.5)).rgb+texture(s,v+px*vec2(.5,.5)).rgb;c=min(c*.25,vec3(12.));if(any(isnan(c)))c=vec3(0.);float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(th*.7,th*1.4,l),1.);}'],
    [GL.QUAD_VS, 'in vec2 v;out vec4 o;uniform sampler2D s;uniform vec2 px;void main(){vec3 c=texture(s,v).rgb*4.;c+=texture(s,v+px*vec2(-1.,-1.)).rgb+texture(s,v+px*vec2(1.,-1.)).rgb+texture(s,v+px*vec2(-1.,1.)).rgb+texture(s,v+px*vec2(1.,1.)).rgb;o=vec4(c/8.,1.);}'],
    [GL.QUAD_VS, 'in vec2 v;out vec4 o;uniform sampler2D s;uniform vec2 px;void main(){vec3 c=texture(s,v+px*vec2(-2.,0.)).rgb+texture(s,v+px*vec2(2.,0.)).rgb+texture(s,v+px*vec2(0.,-2.)).rgb+texture(s,v+px*vec2(0.,2.)).rgb;c+=2.*(texture(s,v+px*vec2(-1.,1.)).rgb+texture(s,v+px*vec2(1.,1.)).rgb+texture(s,v+px*vec2(1.,-1.)).rgb+texture(s,v+px*vec2(-1.,-1.)).rgb);o=vec4(c/12.,1.);}'],
    [GL.QUAD_VS, [
    'in vec2 v;out vec4 o;uniform sampler2D s,b;uniform vec2 res;uniform vec4 fade;',
    'uniform float bloom,aberr,vig,grain,scan,barrel,expo,t;',
    'float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
    'void main(){vec2 c=v-.5;float r2=dot(c,c);vec2 q=v+c*r2*barrel;vec2 d=c*(r2*2.+.12)*aberr;',
    'vec3 k=vec3(texture(s,q+d).r,texture(s,q).g,texture(s,q-d).b);',
    'vec3 g=vec3(texture(b,q+d).r,texture(b,q).g,texture(b,q-d).b);',
    'k=min((k+g*bloom)*expo,vec3(64.));if(any(isnan(k)))k=vec3(0.);',
    /* soft shoulder: keeps neon saturated instead of clipping to white */
    'float m=max(k.r,max(k.g,k.b));float n=m<=.8?m:.8+.2*(1.-exp(-(m-.8)*1.6));k*=m>0.?n/m:1.;k+=max(m-1.6,0.)*.1;',
    'k*=1.-vig*r2*1.6;k*=1.-scan*.5*(.5+.5*sin(gl_FragCoord.y*3.14159*2./3.));',
    'k+=(h(gl_FragCoord.xy+fract(t)*91.)-.5)*(grain+.008);',
    'k=mix(k,fade.rgb,fade.a);o=vec4(k,1.);}'
  ].join('')]
  ];
  GL.post = function (gl, o) {
    o = o || {};
    var hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    var IF = hdr ? gl.RGBA16F : gl.RGBA8, TY = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    var LV = o.levels || (COARSE ? 4 : 5);
    var SM = o.samples === undefined ? (COARSE ? 2 : 4) : o.samples;
    var fb = null, rbC = null, rbD = null, W = 0, H = 0, res = null, chain = [], smp = -1, proven = false;
    /* one set of programs per context, however many chains it runs */
    var PP = gl.__p || (gl.__p = GL.POST.map(function (d) { return GL.prog(gl, d[0], d[1]); }));
    var pBright = PP[0], pDown = PP[1], pUp = PP[2], pOut = PP[3];
    function tex(w, h) {
      var t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, IF, w, h, 0, gl.RGBA, TY, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t: t, f: f, w: w, h: h };
    }
    function drop() {
      if (res) chain.concat([res]).forEach(function (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); });
      if (fb) { gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rbC); gl.deleteRenderbuffer(rbD); }
      fb = rbC = rbD = res = null; chain = []; W = H = 0;
    }
    function size(w, h, again) {
      if (w === W && h === H && !again) return;
      drop(); W = w; H = h;
      res = tex(w, h);
      var cw = w, ch = h;
      for (var i = 0; i < LV; i++) {
        cw = Math.max(2, cw >> 1); ch = Math.max(2, ch >> 1);
        chain.push(tex(cw, ch));
      }
      /* half-float targets often allow fewer samples than MAX_SAMPLES says */
      if (smp < 0) { smp = SM; if (smp) [IF, gl.DEPTH_COMPONENT24].forEach(function (f) {
        var n = gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES); smp = Math.min(smp, n && n.length ? n[0] : 0);
      }); }
      fb = gl.createFramebuffer(); rbC = gl.createRenderbuffer(); rbD = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rbC);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, IF, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rbD);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
      /* a driver that advertises float targets and then refuses them gets 8-bit */
      if (!proven && IF !== gl.RGBA8 && !gl.isContextLost() && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        IF = gl.RGBA8; TY = gl.UNSIGNED_BYTE; smp = -1; size(w, h, true);
      }
      proven = true;
    }
    function pass(P, src, dst, add) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null);
      gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
      if (add) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
      P.use().tex('s', 0, src.t).set({ px: [1 / src.w, 1 / src.h] });
    }
    return {
      begin: function (w, h) {
        size(w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.viewport(0, 0, w, h);
        /* end() discarded last frame's samples, so never start from them */
        gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      },
      end: function (e) {
        e = e || {};
        function d(k, x) { return e[k] === undefined ? x : e[k]; }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, res.f);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        /* resolved: tell tiled phone GPUs not to write the MSAA buffers back */
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
        pass(pBright, res, chain[0]); pBright.set({ th: d('thresh', 0.8) }); GL.quad(gl);
        for (var i = 1; i < chain.length; i++) { pass(pDown, chain[i - 1], chain[i]); GL.quad(gl); }
        for (i = chain.length - 1; i > 0; i--) { pass(pUp, chain[i], chain[i - 1], true); GL.quad(gl); }
        pass(pOut, res, null);
        pOut.tex('b', 1, chain[0].t).set({
          res: [W, H], fade: d('fade', [0, 0, 0, 0]), t: d('t', 0) % 61,
          bloom: d('bloom', 0.35), aberr: d('aberr', 0.006), vig: d('vig', 0.5), grain: d('grain', 0.02),
          scan: d('scan', 0), barrel: d('barrel', 0), expo: d('expo', 1)
        });
        GL.quad(gl);
        gl.activeTexture(gl.TEXTURE0);
      },
      dispose: drop
    };
  };

  /* ---------- quality governor: render scale follows the frame budget ----------
     var g = GL.governor({max: 1.5, min: .5, px: 2.2e6});
     g.fit(canvas, cssW, cssH) -> sizes the backing store when it must; g.tick(dtMs) each frame */
  GL.governor = function (o) {
    o = o || {};
    var max = o.max || (COARSE ? 1.25 : 1.5), min = o.min || 0.5, cap = o.px || (COARSE ? 1.1e6 : 2.4e6);
    var s = Math.min(max, devicePixelRatio || 1), acc = 0, n = 0, cool = 0, good = 0, ceil = max, bad = 0, gap = false;
    return {
      scale: function () { return QPIN || s; },
      /* already at the floor and still under ~20 fps for several seconds */
      beaten: function () { return bad > 4; },
      fit: function (c, w, h) {
        var k = QPIN || Math.min(s, Math.sqrt(cap / Math.max(1, w * h)));
        var W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; return true; }
        return false;
      },
      tick: function (dt) {
        if (QPIN || !(dt > 0)) return;
        /* one huge gap is a tab switch; two running is a machine at 3 fps */
        if (dt > 250) { if (!gap) { gap = true; return; } dt = Math.min(dt, 1000); } else gap = false;
        acc += dt; n++;
        if (n < 40 && (acc < 2000 || n < 5)) return;
        var avg = acc / n; acc = 0; n = 0;
        bad = avg > 50 && s <= min ? bad + 1 : 0;
        if (cool > 0) { cool--; return; }
        if (avg > 24 && s > min) { ceil = s; s = Math.max(min, s * (avg > 48 ? 0.6 : 0.8)); cool = 1; good = 0; }
        else if (avg < 17.6 && s < ceil * 0.95 && s < max && s < (devicePixelRatio || 1)) {
          if (++good > 6) { s = Math.min(ceil * 0.95, s * 1.12); good = 0; }
        } else good = 0;
      }
    };
  };

  /* ---------- column-major mat4 ---------- */
  var M = GL.m4 = {
    ident: function () { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    persp: function (fovy, asp, n, f) {
      var t = 1 / Math.tan(fovy / 2);
      return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
    },
    mul: function (a, b) {
      var o = new Float32Array(16);
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    },
    look: function (e, c, up) {
      var z = M.norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = M.norm(M.cross(up || [0, 1, 0], z)), y = M.cross(z, x);
      return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
        -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]);
    },
    trans: function (x, y, z) { var m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
    scale: function (x, y, z) { var m = M.ident(); m[0] = x; m[5] = y; m[10] = z; return m; },
    rotX: function (a) { var m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    rotY: function (a) { var m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    rotZ: function (a) { var m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    /* chain(a, b, c) = a*b*c */
    chain: function () { var m = arguments[0]; for (var i = 1; i < arguments.length; i++) m = M.mul(m, arguments[i]); return m; },
    /* transform a point; returns [x,y,z,w] */
    pt: function (m, p) {
      return [0, 1, 2, 3].map(function (r) { return m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]; });
    },
    cross: function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
    norm: function (v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  };

  /* Unit box centred on origin: {pos, nrm, uv, idx} */
  GL.box = function () {
    var p = [], n = [], u = [], ix = [];
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(function (N, f) {
      var U = N[1] ? [1, 0, 0] : [N[2], 0, -N[0]], V = M.cross(N, U);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
        for (var k = 0; k < 3; k++) { p.push((N[k] + U[k] * c[0] + V[k] * c[1]) / 2); n.push(N[k]); }
        u.push((c[0] + 1) / 2, (c[1] + 1) / 2);
      });
      var b = f * 4; ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    return { pos: new Float32Array(p), nrm: new Float32Array(n), uv: new Float32Array(u), idx: new Uint16Array(ix) };
  };

  /* Paste into shaders: hash/value-noise/fbm + the house palette */
  GL.NOISE = [
    'float hash(float n){return fract(sin(n)*43758.5453);}',
    'float hash2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+17.1;a*=.5;}return s;}',
    'const vec3 VOID=vec3(.07,.008,.19),NIGHT=vec3(.227,.059,.369),DUSK=vec3(.416,0.,.659),PINK=vec3(1.,0.,1.),CYAN=vec3(0.,.949,1.),AMBER=vec3(1.,.8,0.),ORANGE=vec3(1.,.416,0.),HOT=vec3(1.,.176,.47),VIOLET=vec3(.69,.149,1.);',
    ''
  ].join('\n');

  GL.mulberry = function (a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };
})();
