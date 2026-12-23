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
  var DIAG = /[?&#]diag=1/.test(Q); /* the on-screen readout at the foot of this file */
  var COARSE = false;
  try { COARSE = matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) {}
  var nav = window.navigator || {}, scr = window.screen || {};
  /* What kind of machine this is, as far as a browser will say. The pixel
     budgets (GL.TIERS) start from it; the governor has the last word.
     LOW is deliberately narrow. deviceMemory rounds down to a power of two,
     so a 6 GB phone reports 4: calling that low would leave the whole
     mid-range on the small picture. iOS reports no memory and a made-up core
     count, so an iPhone is never LOW here and the governor decides. */
  var IOS = /iP(hone|ad|od)/.test(nav.userAgent || '') || (nav.maxTouchPoints > 1 && /Mac/.test(nav.platform || ''));
  var MOBILE = COARSE || IOS; /* an iPad with a trackpad is still an iPad's GPU and memory */
  var TABLET = MOBILE && Math.min(scr.width || 0, scr.height || 0) >= 600;
  var LOW = (nav.deviceMemory > 0 && nav.deviceMemory <= 2) || (!IOS && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= (MOBILE ? 4 : 2));
  /* Debug hooks are for rigs: a switch in the address, or a driven browser.
     A visitor never gets them. */
  var DEBUG = FORCE || KILL || DIAG || /[?&#]debug=1/.test(Q) || nav.webdriver === true;

  /* (mobile, tablet and low are the device class as decided above. Nothing on
     the page reads them; they are here so a rig can check the classing.) */
  var GL = ACI.GL = { force: FORCE, coarse: COARSE, mobile: MOBILE, tablet: TABLET, low: LOW, debug: DEBUG,
    /* how far ahead of the screen a section starts building its 3D */
    NEAR: '900px 0px' };

  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  /* ---------- the logbook ----------
     Tiers change and modules retire without a sound, by design: the visitor
     should never notice. The owner has to be able to. Every tier change,
     retirement, context event and swallowed error is kept here (the last
     80), shown by ?diag=1 and printed for a rig. A retirement is printed
     for everybody: it is the one event that changes what the page is. */
  var LOUD = { retired: 1, benched: 1 };
  GL.log = []; GL.errs = 0;
  GL.note = function (who, what, detail) {
    detail = detail === undefined || detail === null ? '' : String(detail);
    GL.log.push([Math.round(performance.now()), who, what, detail]);
    if (GL.log.length > 80) GL.log.shift();
    if ((DEBUG || LOUD[what]) && window.console && console.info) console.info('[aci] ' + who + ' ' + what + (detail ? ' ' + detail : ''));
  };
  /* oops(who, error): for every catch that used to swallow one */
  GL.oops = function (who, e) {
    var m = String(e && (e.message || e) || 'failed').slice(0, 200);
    GL.errs++;
    GL.log.push([Math.round(performance.now()), who, 'error', m]);
    if (GL.log.length > 80) GL.log.shift();
    if (window.console && console.warn) console.warn('[aci] ' + who + ': ' + m);
  };
  /* hook(name, value, old): one drawer for every tuning and capture hook,
     ACI.dbg, and only for a rig. `old` is the global an older capture script
     still calls; it rides behind the same gate. */
  GL.hook = function (name, v, old) {
    if (!DEBUG) return;
    (ACI.dbg = ACI.dbg || {})[name] = v;
    if (old) window[old] = v;
  };
  /* live(fn): run now, or when a prerendered page is actually opened. The
     other side of the tape is prerendered on hover, in the same GPU process
     and often the same thread as the page being watched: nothing heavy
     starts there until somebody is looking. warm() holds itself the same
     way, so a module only needs this for its own CPU work. */
  GL.live = function (fn) {
    if (document.prerendering) document.addEventListener('prerenderingchange', function () { fn(); }, { once: true });
    else fn();
  };
  /* tooSoon(t, last): a decorative loop has no use for 120 or 144 pictures a
     second, only heat, and heat comes back as a throttled GPU. True on the
     frames such a display adds; 60 and 90 Hz draw every frame. */
  GL.tooSoon = function (t, last) { return last > 0 && t - last < 9.5; };

  /* One probe, cached. failIfMajorPerformanceCaveat refuses software
     rasterizers: those visitors keep the CSS/SVG/2D versions, which are
     complete experiences and far smoother there. */
  var sup = null;
  function benched() {
    var m = /^0(?:@(\d+))?$/.exec(sget('aci_gl') || '');
    return !!m && (!m[1] || Date.now() < +m[1]);
  }
  /* supported(always): `always` is for a picture that only runs once somebody
     presses its own start key (the cabinet). The bench is a verdict on the
     pictures that run unasked behind the page, and says little about that
     one, so it may still try. It needs real WebGL2 like everything else. */
  GL.supported = function (always) {
    if (KILL) return false;
    if (!always && !FORCE && benched()) return false;
    if (sup !== null) return sup;
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl2', { failIfMajorPerformanceCaveat: !FORCE });
      sup = !!g;
      if (g) { var x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    } catch (e) { sup = false; }
    return sup;
  };
  /* why(): '' when 3D is on, else the reason it is not, for the logbook */
  GL.why = function () {
    return KILL ? 'gl=0' : !FORCE && benched() ? 'benched ' + (sget('aci_gl') === '0' ? 'for this visit' : 'for five minutes') : GL.supported() ? '' : 'no WebGL2, or a software renderer';
  };
  /* strike(who): a full-screen picture could not hold a watchable pace at its
     smallest size, so the painted version is the better show on this machine.
     Remembered (sessionStorage aci_gl), so the next page, a reload and the
     other side go straight to it instead of finding out again. The first
     verdict lasts five minutes, because a hot phone or a busy moment passes;
     a second one stands for the rest of the visit. */
  GL.strike = function (who) {
    if (FORCE || QPIN) return;
    var again = sget('aci_gl') !== null;
    sset('aci_gl', again ? '0' : '0@' + (Date.now() + 3e5));
    GL.note(who, 'benched', again ? 'for this visit' : 'for five minutes');
  };

  /* create(canvas, {name, alpha, antialias, power, always, onLost, onRestored}) -> gl | null
     always: as for supported(), a press-to-start picture is not held by the bench.
     power: the GPU to ask for, 'high-performance' unless the caller says
     otherwise. Both pages keep a full-screen picture that needs the fast GPU
     of a two-GPU laptop, so a small panel that asked for less would save
     nothing, and a page that mixes the two can lose its first context when
     the machine switches GPU under it. */
  var CTX = [];
  GL.create = function (canvas, o) {
    o = o || {};
    if (!GL.supported(o.always)) return null;
    var gl = null, name = o.name || canvas.id || String(canvas.className || '').split(' ')[0] || 'canvas';
    try {
      gl = canvas.getContext('webgl2', {
        alpha: !!o.alpha, premultipliedAlpha: true, antialias: !!o.antialias,
        depth: !!o.antialias, stencil: false, powerPreference: o.power || 'high-performance',
        failIfMajorPerformanceCaveat: !FORCE
      });
    } catch (e) {}
    if (!gl) { GL.note(name, 'no context'); return null; }
    var rec = { name: name, canvas: canvas, gl: gl, lost: 0, back: 0, dead: false };
    /* a struck canvas that has left the page (the cold open's) is not kept alive by its entry here */
    CTX = CTX.filter(function (r) { return r.canvas !== canvas && (!r.dead || r.canvas.isConnected); });
    CTX.push(rec);
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      rec.lost++; rec.dead = true; gl.__m = 0; GL.note(name, 'lost');
      if (o.onLost) o.onLost();
    });
    canvas.addEventListener('webglcontextrestored', function () {
      gl.__q = gl.__w = gl.__p = null; /* cached quad VAO and programs died with the old context */
      rec.back++; rec.dead = false; GL.note(name, 'restored');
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
  /* warm(gl, [[vs, fs, attribs?], ...], done): have every program finished
     before done() runs, so prog() and post() pick them up without a stall.
     With KHR_parallel_shader_compile the driver builds them off the main
     thread and this only polls. Without it (Firefox) each program is built
     in a task of its own with the page free to draw and scroll in between:
     the same work as before, never one long freeze. Nothing is compiled
     while the page is only being prerendered. If the background compiler
     drags on, done() still runs and prog() links the ordinary way.
     GL.POST lists the post chain's own programs. */
  GL.warm = function (gl, list, done) {
    var ext = null, t0 = 0, wait = [], todo = [], over = false;
    /* GL.busy: the governors do not judge frame times while anything compiles */
    function end() { if (over) return; over = true; GL.busy(-1); done(); }
    function poll() {
      while (wait.length && !gl.isContextLost() && gl.getProgramParameter(wait[0], ext.COMPLETION_STATUS_KHR)) wait.shift();
      if (wait.length && !gl.isContextLost() && performance.now() - t0 < 8000) setTimeout(poll, 30); else end();
    }
    function each() {
      var d = todo.shift(), k = d && d[0] + d[1];
      if (!d || !gl.__w || gl.isContextLost()) { end(); return; }
      if (!gl.__w[k]) try {
        var L = link(gl, d[0], d[1], d[2]);
        gl.getProgramParameter(L.p, gl.LINK_STATUS); /* asking makes the driver finish it here, in this task */
        gl.__w[k] = L;
      } catch (e) {}
      setTimeout(each, 0);
    }
    GL.live(function () {
      t0 = performance.now(); GL.busy(1);
      try {
        ext = gl.getExtension('KHR_parallel_shader_compile');
        var w = gl.__w = gl.__w || {};
        list.forEach(function (d) {
          var k = d[0] + d[1];
          if (ext) { if (!w[k]) w[k] = link(gl, d[0], d[1], d[2]); wait.push(w[k].p); }
          else if (!w[k]) todo.push(d);
        });
      } catch (e) { gl.__w = null; wait = []; todo = []; }
      if (ext) poll(); else each();
    });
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
     var P = GL.post(gl, {levels, samples});
     P.begin(w, h);  ...draw the scene, linear-ish colour, >1 blooms...
     P.end({bloom, thresh, aberr, vig, grain, scan, barrel, expo, fade:[r,g,b,a], t})  -> canvas
     P.dispose() hands every buffer back; the next begin() rebuilds them. A
     section that has left the screen calls it so the page never holds the
     sum of all its pictures. */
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
    var LV = o.levels || (MOBILE ? 4 : 5);
    var SM = o.samples === undefined ? (MOBILE ? 2 : 4) : o.samples;
    var fb = null, rbC = null, rbD = null, W = 0, H = 0, res = null, chain = [], smp = -1, proven = false, held = 0;
    /* per-frame uniforms are written in place: a frame loop leaves nothing for the collector */
    var pxv = [0, 0], resv = [0, 0], NOFADE = [0, 0, 0, 0], NONE = {}, eo = {}, E = NONE, INV = [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT];
    function d(k, x) { return E[k] === undefined ? x : E[k]; }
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
      gl.__m = Math.max(0, (gl.__m || 0) - held); held = 0;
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
      /* past three megapixels the picture is dense enough for two samples, and
         four would double what the bigger picture costs in memory */
      var ns = w * h > 3.1e6 ? Math.min(smp, 2) : smp, bpp = IF === gl.RGBA8 ? 4 : 8;
      fb = gl.createFramebuffer(); rbC = gl.createRenderbuffer(); rbD = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rbC);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ns, IF, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rbD);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ns, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
      /* what this chain holds, for the ?diag=1 readout: an estimate, not a measurement */
      held = w * h * (Math.max(1, ns) * (bpp + 4) + bpp);
      chain.forEach(function (x) { held += x.w * x.h * bpp; });
      gl.__m = (gl.__m || 0) + held;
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
      pxv[0] = 1 / src.w; pxv[1] = 1 / src.h;
      gl.uniform2fv(P.use().tex('s', 0, src.t).u('px'), pxv);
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
        E = e || NONE;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, res.f);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        /* resolved: tell tiled phone GPUs not to write the MSAA buffers back */
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, INV);
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
        pass(pBright, res, chain[0]); gl.uniform1f(pBright.u('th'), d('thresh', 0.8)); GL.quad(gl);
        for (var i = 1; i < chain.length; i++) { pass(pDown, chain[i - 1], chain[i]); GL.quad(gl); }
        for (i = chain.length - 1; i > 0; i--) { pass(pUp, chain[i], chain[i - 1], true); GL.quad(gl); }
        pass(pOut, res, null);
        resv[0] = W; resv[1] = H;
        eo.res = resv; eo.fade = d('fade', NOFADE); eo.t = d('t', 0) % 61;
        eo.bloom = d('bloom', 0.35); eo.aberr = d('aberr', 0.006); eo.vig = d('vig', 0.5); eo.grain = d('grain', 0.02);
        eo.scan = d('scan', 0); eo.barrel = d('barrel', 0); eo.expo = d('expo', 1);
        pOut.tex('b', 1, chain[0].t).set(eo);
        GL.quad(gl);
        gl.activeTexture(gl.TEXTURE0);
      },
      dispose: drop
    };
  };

  /* ---------- quality governor: the picture is as big as this machine can hold ----------
     var g = GL.governor('world');            a name from GL.TIERS, or {name, max, min, px, pxMax}
     g.fit(canvas, cssW, cssH)                sizes the backing store when it must
     g.tick(dtMs)                             each drawn frame
     g.scale()                                canvas pixels per CSS pixel right now
     g.head()                                 0..1, how much of its budget this machine holds once settled
     g.beaten()                               smallest picture and still a slideshow: hand over to the painted version

     All it can see is the time between frames, and that number lies in two
     ways. A display capped at 30 (iOS Low Power Mode, Chrome's Energy Saver)
     reports 33 ms however cheap the frame was; and with vsync a frame that
     costs 20 ms also reports 33. An absolute threshold reads both as "slow
     GPU" and shrinks the picture for nothing, for good. So it never trusts
     the number, it asks a question: when frames run slow it drops to a
     quarter of the pixels for about half a second (the probe) and looks at
     what that bought.
       nothing   the pixels were not the cost. Put the picture back and hold
                 it; that pace is the loop's own (cap).
       something the GPU is short. Walk down from the top in 0.8 steps to the
                 first size that keeps pace, and stay.
     Afterwards it tries one step back up now and then, backing off each time
     that fails, so a phone that cools down gets its picture back. Where
     frames keep pace at the full budget on a desktop, the budget itself
     grows toward pxMax. What it learns is kept for the visit (sessionStorage
     aci_q) so the next page and the flip start where this one settled. */
  var SLOW = 21.5;    /* ms: slower than a 50 Hz display is not smooth */
  var BEAT = 36;      /* ms at the smallest picture: under 28 a second, the painted set is the better show */
  var BEAT_CAP = 45;  /* ms that no picture size changes: under 22 a second */
  var SETTLE = 3;     /* frames ignored after a resize: reallocating the chain is a hitch of its own */
  var CRAWL = 100;    /* ms: ten frames a second is a slideshow whatever else the page is doing */
  var HARD = 45;      /* ms: the bar for asking anything while shaders compile */
  var learned = {};
  try { learned = JSON.parse(sget('aci_q') || '{}') || {}; } catch (e) { learned = {}; }
  /* a pace the display loop itself was shown unable to beat, by a full-screen picture running alone */
  var LOOP = +learned._loop || 0, GOVS = [], BUSY = 0, QUIET = 0;
  function learn(k, v) { if (QPIN) return; learned[k] = v; sset('aci_q', JSON.stringify(learned)); }
  /* the median frame time: a compile, an upload or a collection is a few long
     frames, not the frame rate, and must never read as a slow GPU */
  function pace(a, n) {
    var i, j, v;
    for (i = 1; i < n; i++) { v = a[i]; j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; }
    return n & 1 ? a[n >> 1] : (a[(n >> 1) - 1] + a[n >> 1]) / 2;
  }
  /* Pixel budgets, in one place. Megapixels for a phone, a tablet and a
     desktop; `top` is where a desktop may climb to while frames stay on
     pace. A machine short on memory keeps the old, smaller picture.
     `floor` is for pictures that have a painted version to hand over to:
     below 42% of the budgeted scale the 3D is no longer the better show, so
     the governor stops shrinking there and beaten() decides. */
  function tier(name, phone, tablet, desk, top, lowM, lowD, more) {
    var t = { name: name, max: LOW ? (MOBILE ? 1.15 : 1.5) : 2, min: 0.5,
      px: 1e6 * (LOW ? (MOBILE ? lowM : lowD) : MOBILE ? (TABLET ? tablet : phone) : desk),
      /* the climb is for machines that say they have the memory, or do not say */
      pxMax: !LOW && !MOBILE && top && !(nav.deviceMemory > 0 && nav.deviceMemory < 8) ? top * 1e6 : 0 };
    for (var k in more) t[k] = more[k];
    return t;
  }
  GL.TIERS = {
    /* the two full-screen pictures; each starts from what the other learned */
    world: tier('world', 1.2, 2.0, 2.6, 4.2, 0.8, 1.9, { lead: true, kin: 'b3d', floor: 0.42 }),
    b3d: tier('b3d', 1.3, 2.2, 2.6, 4.2, 0.9, 2.3, { lead: true, kin: 'world', floor: 0.42 }),
    deck: tier('deck', 1.3, 1.8, 2.2, 0, 1.0, 1.9, { floor: 0.42 }),
    arcade: tier('arcade', 1.1, 1.5, 1.8, 0, 0.8, 1.5),
    globe: tier('globe', 1.1, 1.6, 2.4, 0, 1.1, 2.4),
    /* the channel wall sizes its own tiles: this is only their scale */
    wall: { name: 'wall', max: LOW ? 1.25 : 1.6, min: 0.5 },
    viewer: tier('viewer', 0.9, 1.3, 2.0, 0, 0.75, 1.7, { min: 0.45 })
  };
  GL.governor = function (o) {
    if (typeof o === 'string') o = GL.TIERS[o] || { name: o };
    o = o || {};
    var name = o.name || '', lead = !!o.lead;
    var max = o.max || 2, minS = o.min || 0.5, qFloor = o.floor || 0;
    var px0 = o.px || (MOBILE ? 1.1e6 : 2.4e6), pxTop = Math.max(px0, o.pxMax || 0), px = px0, ppx = px0;
    /* q: the share of the budgeted scale in use. st: 0 holding, 1 probing,
       2 walking down, 3 trying a step up, 4 trying a bigger budget,
       5 probing at the floor, 6 one step down on a machine known to be
       GPU-bound */
    var q = 1, st = 0, cap = 0, fb = false, beat = false;
    var buf = new Float32Array(24), n = 0, span = 0, skip = 4, gap = false;
    var slowN = 0, good = 0, bad = 0, low = 0, wait = 10, waitB = 12, tries = 0, p0 = 1, pm = 0, lo = 0, lw = 0, lh = 0, born = 0, hush = 0;
    var me = { name: name, q: 1, live: 1, ms: 0, at: -1e9, cap: 0, st: 0, beat: false, px: px, cv: null };
    var rec = name ? learned[name] : null, own = !!rec;
    if (!rec && o.kin) rec = learned[o.kin];
    if (rec && !QPIN) {
      if (rec[0] > 0 && rec[0] < 1) { q = me.q = Math.max(0.2, +rec[0]); fb = true; }
      cap = +rec[1] || 0;
      if (own && rec[2] > 1) px = Math.min(pxTop, px0 * rec[2]);
      if (own && rec[3] > waitB) waitB = +rec[3]; /* a climb that failed on the last page is not retried at once on this one */
    }
    if (!cap && LOOP) cap = LOOP;
    me.cap = cap; me.px = px; me.wb = waitB;
    if (name) GOVS = GOVS.filter(function (g) { return g.name !== name; });
    GOVS.push(me);

    function dpr() { return Math.min(max, window.devicePixelRatio || 1); }
    function base() { var d = dpr(); return lw ? Math.min(d, Math.sqrt(px / (lw * lh))) : d; }
    /* the floor is `min` canvas pixels per CSS pixel, but never more than 55%
       of the budgeted scale: on a 4K screen at 1x the budget is already under
       `min`, and a governor with nowhere to go can only give up */
    function floor() { return Math.min(0.55, Math.max(qFloor, minS / base())); }
    function set(v) { q = v; skip = SETTLE; n = 0; span = 0; }
    function capTo(v, proven) { cap = v; if (lead && (proven || !v)) { LOOP = v; learn('_loop', +v.toFixed(1)); } }
    function hold() {
      st = 0; good = 0;
      if (q === me.q && cap === me.cap && px === me.px && waitB === me.wb) return;
      me.q = q; me.cap = cap; me.px = px; me.wb = waitB;
      if (!name) return;
      GL.note(name, 'tier', 'q ' + q.toFixed(2) + (cap ? ' cap ' + cap.toFixed(1) + 'ms' : '') + (px !== px0 ? ' ' + (px / 1e6).toFixed(1) + 'MP' : ''));
      learn(name, [+q.toFixed(3), +cap.toFixed(1), +(px / px0).toFixed(2), waitB]);
    }
    function judge(ms, clean, busy) {
      var f = floor();
      /* Shaders are compiling somewhere on the page. That explains a rough
         second or two, in tasks of tens of milliseconds, so the bar for
         asking is twice as high, and nothing is learned that a compile could
         have faked: a probe that helps is believed, one that does not proves
         nothing, and only a slideshow counts toward beaten(). */
      if (busy && !st && ms < HARD) { good = 0; return; }
      /* faster than the pace we took for a cap: the cap is gone (Low Power Mode went off) */
      if (cap && ms < cap * 0.8) capTo(0);
      var slowAt = Math.max(SLOW, cap * 1.25), slow = ms > slowAt;

      if (st === 1) { /* the probe has run at a quarter of the pixels */
        if (!clean && tries++ < 1) return; /* a ragged window proves nothing: take one more */
        if (ms < pm * 0.85) {
          fb = true;
          if (!slow) { lo = q; st = 2; set(Math.max(lo, p0 * 0.8)); }
          /* better, but still slow: is there a faster loop underneath? Ask once more at the floor */
          else if (q > f * 1.02) { pm = ms; lo = q; tries = 0; st = 5; set(f); }
          /* already at the floor and it holds a watchable pace: find the most picture that keeps it */
          else if (ms <= BEAT) { capTo(ms); lo = q; st = 2; set(Math.max(lo, p0 * 0.8)); }
          else hold();
        } else if (busy) { hush = -4000; set(p0); st = 0; } /* no gain, but the page was not quiet: it proves nothing. Ask again later */
        else { capTo(ms, true); set(p0); hold(); }
        return;
      }
      if (st === 5) {
        if (!clean && tries++ < 1) return;
        if (!slow) { var top = lo * 0.8; lo = f; st = 2; set(Math.max(f, top)); } /* on pace down here: the answer lies between */
        else if (ms < pm * 0.85) hold(); /* still gaining, still slow: the floor is the best this machine has */
        else { if (!busy) capTo(pm); st = 2; set(Math.max(lo, p0 * 0.8)); } /* no faster at the floor: that pace is the loop's. Keep it with the most picture */
        return;
      }
      if (st === 2) {
        if (slow && q > lo * 1.02) set(Math.max(lo, q * 0.8)); else hold();
        return;
      }
      if (st === 3) {
        if (pm ? ms > Math.max(slowAt, pm * 1.12) : slow) { wait = Math.min(wait * 2, 160); set(p0); }
        else { wait = 10; if (slow && !busy) capTo(ms); } /* (slow: came up from a slow floor and lost nothing, so this pace is the loop's) */
        hold();
        return;
      }
      if (st === 4) {
        if (slow) { waitB = Math.min(waitB * 4, 500); px = ppx; skip = SETTLE; n = 0; span = 0; }
        hold();
        return;
      }
      if (st === 6) {
        if (!slow) { hold(); return; }
        if (ms < pm * 0.9) { if (q > f * 1.02) { pm = ms; p0 = q; set(Math.max(f, q * 0.8)); } else hold(); return; }
        /* a step that bought nothing: put it back and ask the real question */
        fb = false; pm = ms; tries = 0; st = 1; set(Math.max(f, p0 * 0.5));
        return;
      }

      /* holding. Nothing left to give and still under a watchable pace: count toward beaten() */
      /* stuck: a pace no picture size changes. That is as likely the page or the
         machine having a moment (a call, a screen share, another tab) as a
         weak device, and retiring the picture would not buy the frames back,
         so it has to last four times as long before it counts. */
      var stuck = !busy && cap && !slow;
      if (busy ? q <= f * 1.02 && ms > CRAWL : stuck ? ms > BEAT_CAP : q <= f * 1.02 && ms > BEAT) {
        /* never in the first six seconds of a picture's life: a cold start is slow for its own reasons */
        bad += stuck ? (ms > CRAWL ? 1 : 0.25) : ms > CRAWL ? 2 : 1; /* a slideshow the pixels explain needs no third opinion */
        if (bad >= 3 && me.at - born > 6000 && !beat) { beat = me.beat = true; if (name) GL.note(name, 'beaten', ms.toFixed(0) + 'ms at q ' + q.toFixed(2)); }
      } else bad = 0;
      if (!slow) {
        slowN = 0; low = 0; good++;
        if (q < 1) { if (good >= wait) { p0 = q; pm = 0; st = 3; set(Math.min(1, q * 1.25)); } }
        else if (!cap && px < pxTop && good >= waitB && lw && Math.sqrt(px / (lw * lh)) < dpr() * 0.98) {
          ppx = px; px = Math.min(pxTop, px * 1.3); st = 4; skip = SETTLE; n = 0; span = 0;
        }
        return;
      }
      good = 0;
      /* one slow window is a hitch (a compile, a collection); a slideshow needs no second opinion */
      if (++slowN < 2 && ms < slowAt * 2.2) return;
      slowN = 0;
      if (px > px0) { px = px0; waitB = Math.min(waitB * 4, 500); skip = SETTLE; n = 0; span = 0; hold(); return; } /* the extra budget goes back first */
      if (q <= f * 1.02) {
        /* slow at the floor but watchable: now and then see whether more picture costs anything */
        if (ms <= BEAT && ++low >= wait) { low = 0; p0 = q; pm = ms; st = 3; set(Math.min(1, q * 1.25)); }
        return;
      }
      /* the full-screen picture already asked, alone: this loop is capped, and no probe here can say more */
      if (!cap && LOOP && ms > LOOP * 0.8 && ms < LOOP * 1.25) { cap = LOOP; hold(); return; }
      p0 = q; pm = ms; tries = 0;
      if (fb) { st = 6; set(Math.max(f, q * 0.8)); }
      else { st = 1; set(Math.max(f, q * 0.5)); if (name) GL.note(name, 'probe', ms.toFixed(1) + 'ms'); }
    }
    return {
      scale: function () { return QPIN || q * base(); },
      head: function () { return me.q; },
      beaten: function () { return beat; },
      fit: function (c, w, h) {
        lw = Math.max(1, w); lh = Math.max(1, h); me.cv = c;
        var k = QPIN || q * base();
        var W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; return true; }
        return false;
      },
      tick: function (dt) {
        if (!(dt > 0)) return;
        me.at = performance.now();
        if (QPIN) return;
        /* one huge gap is a tab switch; two running is a machine at 3 fps */
        if (dt > 250) { if (!gap) { gap = true; return; } dt = Math.min(dt, 1000); } else gap = false;
        /* shaders compiling anywhere on the page stall every canvas: an open
           question is withdrawn, and for the first two and a half seconds
           nothing is asked at all. A compile that runs longer than that is on
           a machine that may well need the help (judge() knows it is busy). */
        var busy = BUSY > 0 || me.at < QUIET;
        if (!busy) hush = 0;
        else {
          if (!hush) { if (st === 4) { px = ppx; st = 0; } else if (st === 3 || ((st === 1 || st === 5) && pm < HARD)) { q = p0; st = 0; } }
          hush += dt;
          /* (a question about a pace no compile explains stays open, and is answered) */
          if (!st && hush < 2500) { me.st = st; me.live = q; skip = SETTLE; n = 0; span = 0; return; }
        }
        if (skip > 0) { skip--; return; }
        if (!born) born = me.at;
        buf[n++] = dt; span += dt;
        /* a judgement every 24 frames; sooner by the clock when frames are slow, and shorter while a question is open */
        if (st ? n < 12 && (span < 450 || n < 6) : n < 24 && (span < 700 || n < 8) && (span < 1200 || n < 4)) return;
        var ms = pace(buf, n), near = 0, i;
        for (i = 0; i < n; i++) if (buf[i] > ms * 0.7 && buf[i] < ms * 1.3) near++;
        i = near >= n * 0.6;
        /* Beside the full-screen picture, which draws every other frame while a
           section holds the GPU, the intervals come in two sizes, and the
           middle one of an even split is neither: one dropped frame flips it
           between them, and each flip reads as a change of pace. Such a
           window is read by the average of all but its longest few (pace()
           left them in order), which stays put. */
        if (!lead && !i && n > 5) { var cut = n - Math.max(1, n >> 3), sum = 0, k; for (k = 0; k < cut; k++) sum += buf[k]; ms = sum / cut; }
        n = 0; span = 0; me.ms = ms;
        judge(ms, i, busy);
        me.st = st; me.live = q;
      }
    };
  };
  GL.busy = function (d) { BUSY = Math.max(0, BUSY + d); if (d < 0) QUIET = performance.now() + 400; };
  /* strain(): the lowest settled head() among pictures that drew in the last
     second and a half; 1 when everything on screen holds its whole budget.
     Decorations ask this before spending on extras. */
  GL.strain = function () {
    var now = performance.now(), m = 1, i;
    for (i = 0; i < GOVS.length; i++) if (now - GOVS[i].at < 1500 && GOVS[i].q < m) m = GOVS[i].q;
    return m;
  };
  /* ---------- column-major mat4 ---------- */
  var TMP = new Float32Array(16);
  var M = GL.m4 = {
    ident: function () { var o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; },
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
    /* The camera's three, written into a matrix the caller already owns.
       Frame loops use these so a frame leaves nothing behind for the
       collector; `o` may be one of the inputs. */
    perspTo: function (o, fovy, asp, n, f) {
      var t = 1 / Math.tan(fovy / 2);
      o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    },
    mulTo: function (o, a, b) {
      var t = o === a || o === b ? TMP : o;
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++)
        t[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      if (t !== o) o.set(t);
      return o;
    },
    lookTo: function (o, e, c, up) {
      var zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz) || 1;
      zx /= l; zy /= l; zz /= l;
      var ux = up ? up[0] : 0, uy = up ? up[1] : 1, uz = up ? up[2] : 0;
      var xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0; o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0; o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); o[15] = 1;
      return o;
    },
    /* chain(a, b, c) = a*b*c */
    chain: function () { var m = arguments[0]; if (arguments.length > 1) m = M.mul(m, arguments[1]); for (var i = 2; i < arguments.length; i++) M.mulTo(m, m, arguments[i]); return m; }, /* one new matrix, however long the chain */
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

  /* ---------- ?diag=1: what this machine is really being shown ----------
     Every review of this site used to go through ?gl=1, which switches the
     real gates off. This is the opposite: a readout of the gates as they
     fell, on the device in your hand, made to be screenshotted. GL.report()
     returns the same text for a rig. */
  function mb(b) { return b ? ' ' + Math.round(b / 1048576) + 'MB' : ''; }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  GL.report = function (fps) {
    var L = [], i, g, c, seen = [], total = 0, root = document.documentElement, why = GL.why(), desk = null, ax, ses = nav.audioSession, film, tail;
    L.push('ACI DIAG' + (fps ? '  ' + fps + ' fps' : '') + '  ' + innerWidth + 'x' + innerHeight + ' @' + +(window.devicePixelRatio || 1).toFixed(2));
    L.push((MOBILE ? (TABLET ? 'tablet' : 'phone') : 'desktop') + (IOS ? ' ios' : '') + (LOW ? ' LOW' : '') +
      '  mem ' + (nav.deviceMemory || '?') + ' cores ' + (nav.hardwareConcurrency || '?') + (ACI.rm && ACI.rm() ? '  FX OFF' : ''));
    /* a bench stops new pictures; the ones already running are listed below and carry on */
    L.push('gl ' + (!why ? 'on' : /^benched/.test(why) ? 'BENCHED ' + why.slice(8) + ' (press-to-start only)' : 'OFF (' + why + ')') +
      (FORCE ? '  FORCED' : '') + (QPIN ? '  pinned ' + QPIN : '') + (LOOP ? '  loop cap ' + LOOP.toFixed(1) + 'ms' : ''));
    L.push('html ' + (String(root.className).split(/\s+/).filter(function (k) { return /^(gl-|rm$|ar-room|sw-)/.test(k); }).join(' ') || '-'));
    /* the sound desk, if this page has loaded and opened one: a silent phone is
       a context that is not running, or the session the ring switch mutes */
    try { desk = ACI.desk && ACI.desk.live && ACI.desk.live(); } catch (e) {}
    ax = desk && desk.ctx;
    L.push('audio ' + (ax ? ax.state + ' ' + ax.sampleRate + 'Hz  sound ' + (desk.chosen ? 'on' : 'off') : 'not open') + (ses && ses.type ? '  session ' + ses.type : ''));
    if (ACI.claimed !== undefined) L.push('claims ' + ACI.claimed + (ACI.claims ? ' [' + ACI.claims + ']' : '') + (ACI.cover ? '  covered' : ''));
    for (i = 0; i < GOVS.length; i++) {
      g = GOVS[i]; if (!g.name || g.at < 0 && !g.cv) continue;
      c = g.cv; if (c) seen.push(c);
      L.push(pad(g.name, 7) + (c ? pad(c.width + 'x' + c.height, 10) : pad('', 10)) + ' q' + g.live.toFixed(2) + (g.live !== g.q ? '>' + g.q.toFixed(2) : '') +
        (g.px && c ? ' of ' + (g.px / 1e6).toFixed(1) + 'MP' : '') + (g.ms ? ' ' + Math.round(1000 / g.ms) + 'fps' : '') + (g.cap ? ' cap' + g.cap.toFixed(0) : '') +
        (g.beat ? ' BEATEN' : g.st ? ' asking' : '') + (performance.now() - g.at > 1500 ? ' idle' : ''));
    }
    for (i = 0; i < CTX.length; i++) {
      c = CTX[i]; total += c.gl.__m || 0;
      L.push(' ctx ' + pad(c.name, 9) + (c.dead ? 'LOST' : c.canvas.width + 'x' + c.canvas.height) + mb(c.gl.__m) + (c.lost ? ' lost ' + c.lost + ' back ' + c.back : ''));
      seen.push(c.canvas);
    }
    if (total) L.push(' chains' + mb(total) + ' (estimate)');
    /* the painted versions: a 2D canvas that is doing the work shows here */
    Array.prototype.forEach.call(document.querySelectorAll('canvas'), function (k) {
      if (seen.indexOf(k) < 0 && k.width > 2 && !(k.width === 300 && k.height === 150) && k.offsetWidth > 0) L.push(' 2d  ' + pad(k.id || String(k.className).split(' ')[0] || 'canvas', 9) + k.width + 'x' + k.height);
    });
    /* the last seven lines, and the cold open's own (its context is 'boot',
       or 'bt-gl' after its canvas if it is left unnamed): by the time the
       page is up, what the film decided has scrolled out of any last seven */
    film = GL.log.filter(function (e) { return /^(boot|bt-gl)\b/.test(e[1]); });
    tail = GL.log.filter(function (e) { return film.indexOf(e) < 0; }).slice(-7);
    film = film.slice(-6);
    GL.log.forEach(function (e) { if (film.indexOf(e) >= 0 || tail.indexOf(e) >= 0) L.push((e[0] / 1000).toFixed(1) + 's ' + e[1] + ' ' + e[2] + (e[3] ? ' ' + e[3] : '')); });
    L.push('errors ' + GL.errs);
    return L.join('\n');
  };
  GL.hook('gl', { report: GL.report, govs: function () { return GOVS; }, ctx: function () { return CTX; }, learned: function () { return learned; }, busy: function () { return BUSY; } });
  if (DIAG) (function () {
    var el = document.createElement('pre'), frames = 0, last = performance.now();
    el.id = 'aciDiag'; el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:2147483647;margin:0;padding:6px 8px;max-width:calc(100vw - 12px);max-height:calc(100vh - 12px);overflow:hidden;box-sizing:border-box;' +
      'font:14px/1.05 VT323,ui-monospace,monospace;letter-spacing:0;text-transform:none;text-shadow:none;white-space:pre;color:#00f2ff;background:rgba(7,1,20,.88);border:1px solid rgba(0,242,255,.5);pointer-events:none';
    function count() { frames++; requestAnimationFrame(count); }
    function paint() {
      var now = performance.now(), fps = Math.round(frames * 1000 / Math.max(1, now - last));
      frames = 0; last = now;
      try { el.textContent = GL.report(fps); } catch (e) { el.textContent = 'ACI DIAG ' + e.message; }
    }
    function mount() { document.body.appendChild(el); requestAnimationFrame(count); setInterval(paint, 1000); paint(); }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  })();
})();
