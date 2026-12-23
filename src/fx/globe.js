/* ============================================================
   CH 02 / THE GLOBE. The Fleet Simulation, in the round.
   The planet is ray-cast in one quad (a perfect limb at any zoom,
   no sphere mesh); everything above the surface is thin geometry
   that hides behind it analytically, so no depth pass is needed
   for the earth itself. The flat SVG map stays mounted underneath
   and one class on <html> brings it back.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, GL = ACI && ACI.GL;
  var frame = document.getElementById('fleetFrame'), svg = document.getElementById('fleetMap');
  if (!GL || !frame || !svg || !ACI.addTask || typeof WORLD_COAST === 'undefined' || !GL.supported()) return;

  var root = document.documentElement, M = GL.m4;
  var PI = Math.PI, TAU = PI * 2, RAD = PI / 180, FOV = 32 * RAD, TF = Math.tan(FOV / 2);
  var ROLL = 0.14;          /* a tilted axis reads as a planet; level reads as a chart */
  var HOME = 0;             /* index of the station the camera opens on */
  var ZONES = ['America/New_York', 'America/Manaus', 'Europe/London', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney'];
  /* Same list the flat map builds; the house copy may not exist yet */
  var HUBS = (ACI.hubs || [
    { key: 'NEW YORK', title: 'New York', status: 'Operational', lat: 40.71, lon: -74.00 },
    { key: 'AMAZONIA', title: 'Amazonia', status: 'On the ground', lat: -3.46, lon: -62.21 },
    { key: 'LONDON', title: 'London', status: 'Line open', lat: 51.50, lon: -0.12 },
    { key: 'CAPE TOWN', title: 'Cape Town', status: 'Contact made', lat: -33.92, lon: 18.42 },
    { key: 'DUBAI', title: 'Dubai', status: 'In transit', lat: 25.20, lon: 55.27 },
    { key: 'TOKYO', title: 'Tokyo', status: 'Listening', lat: 35.67, lon: 139.65 },
    { key: 'SYDNEY', title: 'Sydney', status: 'Standing by', lat: -33.86, lon: 151.20 }
  ]).map(function (h, i) {
    return { key: h.key, title: h.title, status: h.status, lat: h.lat, lon: h.lon, v: dir(h.lon, h.lat), zone: ZONES[i] };
  });
  var ROUTES = [
    { id: 'ACI-FLT 001', a: 0, b: 2, secs: 26 }, { id: 'ACI-FLT 002', a: 2, b: 4, secs: 22 },
    { id: 'ACI-FLT 003', a: 4, b: 5, secs: 28 }, { id: 'ACI-FLT 004', a: 0, b: 1, secs: 18 },
    { id: 'ACI-SEA 001', a: 3, b: 6, secs: 80, sea: 1 }, { id: 'ACI-SEA 002', a: 0, b: 3, secs: 90, sea: 1 }
  ];
  ROUTES.forEach(function (r, i) {
    r.A = HUBS[r.a].v; r.B = HUBS[r.b].v;
    r.ang = Math.acos(dot(r.A, r.B));
    r.lift = r.sea ? 0.006 : 0.05 + r.ang * 0.14;
    r.col = r.sea ? [1, 0.72, 0.1] : [0.1, 0.9, 1];
    r.t = 0.18 + i * 0.13; r.dir = 1; r.dwell = 0; r.P = [0, 0, 1]; r.sx = r.sy = -999; r.vis = 0;
  });

  function dir(lon, lat) {
    var c = Math.cos(lat * RAD);
    return [c * Math.sin(lon * RAD), Math.sin(lat * RAD), c * Math.cos(lon * RAD)];
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ss(k) { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }
  function wrap180(d) { return ((d + 180) % 360 + 360) % 360 - 180; }
  function toLL(v) { return [Math.atan2(v[0], v[2]) / RAD, Math.asin(clamp(v[1], -1, 1)) / RAD]; }
  function arcPt(A, B, ang, lift, t, o) {
    var s = Math.sin(ang), a = Math.sin((1 - t) * ang) / s, b = Math.sin(t * ang) / s, h = 1.004 + lift * 4 * t * (1 - t);
    o[0] = (A[0] * a + B[0] * b) * h; o[1] = (A[1] * a + B[1] * b) * h; o[2] = (A[2] * a + B[2] * b) * h;
    return o;
  }

  /* Subsolar point from the wall clock (declination + equation of time):
     the terminator on this globe is the one outside. */
  function sunVec() {
    var d = new Date(), n = (d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    var b = TAU * (n - 81) / 364, eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
    var hrs = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 + eot / 60;
    return dir(-(hrs - 12) * 15, -23.44 * Math.cos(TAU * (n + 10) / 365.24));
  }

  /* ---------- geography ---------- */
  /* Rings that cross the antimeridian jump from x=0 to x=1000; drawn as is,
     Fiji and Chukotka smear across the whole planet. Unwrap each ring so it
     runs past the edge, then paint it at three offsets. */
  function rings(d) {
    var out = [], cur = null, x = 0, y = 0, px = 0, off = 0, re = /([MLHVZ])([^MLHVZ]*)/g, m;
    while ((m = re.exec(d))) {
      var c = m[1], n = (m[2].match(/-?[\d.]+/g) || []).map(Number);
      if (c === 'Z') continue;
      for (var i = 0; i < n.length; i += (c === 'H' || c === 'V') ? 1 : 2) {
        if (c === 'H') x = n[i]; else if (c === 'V') y = n[i]; else { x = n[i]; y = n[i + 1]; }
        if (c === 'M' && !i) { cur = []; out.push(cur); off = 0; }
        else if (x - px > 500) off -= 1000;
        else if (x - px < -500) off += 1000;
        cur.push(x + off, y); px = x;
      }
    }
    return out;
  }
  function path(rs, close) {
    var p = new Path2D();
    rs.forEach(function (r) {
      for (var i = 0; i < r.length; i += 2) i ? p.lineTo(r[i], r[i + 1]) : p.moveTo(r[0], r[1]);
      if (close) p.closePath();
    });
    return p;
  }
  /* The map data stops before Antarctica and a planet with a hole in it looks
     broken from below: a coarse coastline, roughened, stands in. */
  var ICE = [-180, -78, -158, -77.5, -148, -77, -146, -75.5, -135, -74.5, -120, -74, -110, -74.5, -100, -73, -90, -73, -80, -73.5, -75, -73, -68, -72, -67, -68, -65, -65.5, -58, -63.3, -60, -65, -62, -67, -61, -70, -62, -74, -70, -76, -60, -77, -50, -77.5, -36, -78, -28, -76, -20, -74, -12, -71.5, 0, -70.5, 15, -70, 30, -69.5, 40, -69, 50, -67, 57, -66.5, 70, -68, 72, -70, 78, -69, 85, -66.5, 100, -66, 112, -66, 125, -66.5, 135, -66, 145, -67, 155, -69, 165, -70.5, 171, -72, 166, -75, 165, -78, 180, -78];
  function iceRing() {
    var r = [], rnd = GL.mulberry(86), K = 1000 / 360;
    for (var i = 0; i < ICE.length - 2; i += 2) for (var j = 0; j < 4; j++) {
      var k = j / 4, jit = i && j ? (rnd() - 0.5) * 1.3 : 0;
      r.push((ICE[i] + (ICE[i + 2] - ICE[i]) * k + 180) * K, (90 - (ICE[i + 1] + (ICE[i + 3] - ICE[i + 1]) * k + jit)) * K);
    }
    r.push(1000, 168 * K, 1000, 500, 0, 500);
    return r;
  }
  /* lon,lat,weight: where the night side is lit. Density, not a gazetteer. */
  var CITIES = [-74, 40.7, 9, -71, 42.3, 5, -77, 38.9, 6, -80.2, 25.8, 5, -84.4, 33.7, 5, -87.6, 41.9, 7, -83, 42.3, 5, -79.4, 43.7, 5, -73.6, 45.5, 4, -95.4, 29.8, 6, -96.8, 32.8, 6, -90, 30, 3, -93.2, 45, 4, -105, 39.7, 4, -112, 33.4, 5, -118.2, 34, 9, -117, 32.7, 4, -122.4, 37.8, 7, -122.3, 47.6, 5, -123.1, 49.3, 3, -114, 51, 2, -99.1, 19.4, 9, -103.3, 20.7, 4, -100.3, 25.7, 4, -90.5, 14.6, 3, -82.4, 23.1, 3, -69.9, 18.5, 3, -66.9, 10.5, 4, -74.1, 4.7, 5, -78.5, -0.2, 3, -77, -12, 5, -70.7, -33.5, 5, -58.4, -34.6, 8, -56.2, -34.9, 3, -46.6, -23.5, 9, -43.2, -22.9, 7, -47.9, -15.8, 4, -38.5, -12.9, 4, -34.9, -8, 4, -38.5, -3.7, 3, -60, -3.1, 2, -48.5, -1.4, 2, -0.1, 51.5, 8, -2.2, 53.5, 6, -3.7, 40.4, 6, 2.2, 41.4, 5, -9.1, 38.7, 4, 2.3, 48.9, 8, 4.9, 52.4, 7, 4.4, 50.8, 6, 7, 51.4, 7, 13.4, 52.5, 6, 10, 53.5, 5, 11.6, 48.1, 5, 9.2, 45.5, 6, 12.5, 41.9, 5, 14.3, 40.8, 4, 16.4, 48.2, 4, 21, 52.2, 5, 19, 47.5, 4, 26.1, 44.4, 4, 23.7, 38, 4, 29, 41, 8, 32.9, 39.9, 4, 18, 59.3, 4, 10.7, 59.9, 3, 12.6, 55.7, 4, 25, 60.2, 3, 30.3, 59.9, 5, 37.6, 55.8, 9, 30.5, 50.4, 5, 44, 56.3, 3, 49, 55.8, 3, 60.6, 56.8, 3, 73.4, 55, 2, 82.9, 55, 3, -7.6, 33.6, 4, 3, 36.7, 4, 10.2, 36.8, 3, 31.2, 30, 9, 30, 31.2, 5, 35, 32, 5, 36.3, 33.5, 3, 44.4, 33.3, 5, 51.4, 35.7, 7, 46.7, 24.7, 5, 39.2, 21.5, 4, 55.3, 25.2, 7, 51.5, 25.3, 4, 47.9, 29.3, 4, 3.4, 6.5, 7, 7.5, 9, 3, -0.2, 5.6, 4, -4, 5.3, 4, -17.4, 14.7, 3, 32.5, 15.6, 3, 38.7, 9, 3, 36.8, -1.3, 4, 39.3, -6.8, 3, 15.3, -4.3, 4, 13.2, -8.8, 4, 28, -26.2, 8, 31, -29.9, 4, 18.4, -33.9, 5, 31, -17.8, 2, 67, 24.9, 7, 74.3, 31.5, 7, 69.2, 34.5, 2, 77.2, 28.6, 9, 72.8, 19, 9, 77.6, 13, 7, 80.3, 13.1, 6, 78.5, 17.4, 6, 88.4, 22.6, 8, 90.4, 23.8, 8, 72.6, 23, 5, 80.9, 26.8, 5, 79.9, 6.9, 3, 96.2, 16.9, 3, 100.5, 13.8, 7, 106.7, 10.8, 6, 105.8, 21, 5, 101.7, 3.1, 5, 103.8, 1.4, 6, 106.8, -6.2, 9, 112.7, -7.3, 5, 121, 14.6, 8, 114.2, 22.4, 9, 113.3, 23.1, 9, 104.1, 30.7, 6, 106.5, 29.6, 6, 114.3, 30.6, 6, 121.5, 31.2, 9, 118.8, 32, 6, 116.4, 39.9, 9, 117.2, 39.1, 6, 108.9, 34.3, 5, 123.4, 41.8, 5, 126.6, 45.8, 4, 120.4, 36.1, 5, 121.5, 25, 6, 127, 37.5, 8, 129, 35.2, 5, 139.7, 35.7, 9, 135.5, 34.7, 8, 136.9, 35.2, 6, 130.4, 33.6, 4, 141.3, 43, 3, 69.2, 41.3, 4, 76.9, 43.2, 3, 87.6, 43.8, 2, 132, 43.1, 2, 151.2, -33.9, 6, 145, -37.8, 6, 153, -27.5, 4, 138.6, -34.9, 3, 115.9, -31.9, 4, 174.8, -36.9, 3, 172.6, -43.5, 2, 147.2, -9.4, 1, -157.9, 21.3, 2, 18, 49.5, 5, 6, 47, 5, 5, 45, 4];

  var countries = null, pickCtx = null;
  function buildCountries() {
    countries = WORLD_COUNTRIES.map(function (c) {
      var rs = rings(c.d), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      rs.forEach(function (r) {
        for (var i = 0; i < r.length; i += 2) {
          x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]);
        }
      });
      return { n: c.n, p: path(rs, true), x0: x0, x1: x1, y0: y0, y1: y1 };
    });
    countries.push({ n: 'Antarctica', p: path([iceRing()], true), x0: 0, x1: 1000, y0: 425, y1: 500 });
    var c = document.createElement('canvas'); c.width = c.height = 1;
    pickCtx = c.getContext('2d');
  }
  /* Exact point-in-path, not an id bitmap: antialiased id edges would name
     countries that do not border the pointer at all. */
  function countryAt(lon, lat) {
    var x = (lon + 180) * 1000 / 360, y = (90 - lat) * 1000 / 360;
    for (var i = 0; i < countries.length; i++) {
      var c = countries[i];
      if (y < c.y0 || y > c.y1) continue;
      for (var o = -1000; o <= 1000; o += 1000) {
        if (x + o >= c.x0 && x + o <= c.x1 && pickCtx.isPointInPath(c.p, x + o, y, 'evenodd')) return i;
      }
    }
    return -1;
  }
  function tri(cx, fn) {
    [-1000, 0, 1000].forEach(function (o) { cx.save(); cx.translate(o, 0); fn(); cx.restore(); });
  }
  function rasterWorld(W, H) {
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.scale(W / 1000, H / 500);
    var coast = path(rings(WORLD_COAST), true), ice = path([iceRing()], true), bord = path(rings(WORLD_BORDERS), false);
    tri(x, function () { x.fillStyle = '#f00'; x.fill(coast, 'evenodd'); x.fill(ice); });
    x.globalCompositeOperation = 'lighter';
    tri(x, function () { x.strokeStyle = '#0f0'; x.lineWidth = 0.62; x.stroke(bord); });
    for (var i = 0; i < CITIES.length; i += 3) {
      var px = (CITIES[i] + 180) / 0.36, py = (90 - CITIES[i + 1]) / 0.36, w = CITIES[i + 2], r = 3 + w * 1.15;
      var g = x.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(0,0,255,' + (0.35 + w * 0.07) + ')'); g.addColorStop(0.35, 'rgba(0,0,255,' + w * 0.035 + ')'); g.addColorStop(1, 'rgba(0,0,255,0)');
      x.save(); x.translate(px, py); x.scale(1 / Math.max(0.3, Math.cos(CITIES[i + 1] * RAD)), 1);
      x.fillStyle = g; x.fillRect(-r, -r, r * 2, r * 2); x.restore();
    }
    return c;
  }

  /* ---------- shaders ---------- */
  /* Behind-the-planet test for thin geometry: 0 hidden, 1 clear */
  var VIS = 'uniform vec3 eye;float vis(vec3 P){vec3 d=P-eye;float L=length(d);d/=L;float b=dot(eye,d),h=b*b-dot(eye,eye)+1.;if(h<0.)return 1.;float t=-b-sqrt(h);return 1.-smoothstep(.012,.07,L-t);}';

  var PLANET = GL.NOISE + [
    'in vec2 v;out vec4 o;',
    'uniform sampler2D map,hi;uniform vec3 eye,R,U,F,sun,scan,cur;uniform vec2 tan2,shift;',
    'uniform vec4 rip0,rip1;uniform float T,px,N,reveal,hiK,curK,scanK,bass,rAmp0,rAmp1,lonv,texel;',
    'vec2 uvOf(vec3 n){return vec2(atan(n.x,n.z)/6.2831853+.5,.5-asin(clamp(n.y,-1.,1.))/3.14159265);}',
    /* One cell of a staggered latitude-row lattice: rows hold fewer dots
       toward the poles so spacing stays even over the whole sphere.
       -> xy = cell centre uv, z = angular distance to it, w = cell id */
    'vec4 lattice(vec2 uv,float n){float r=uv.y*n,ri=floor(r),lc=(.5-(ri+.5)/n)*3.14159265,c=cos(lc);',
    ' float cnt=max(3.,floor(2.*n*c)),of=.5*mod(ri,2.),q=uv.x*cnt+of,ci=floor(q);',
    ' vec2 d=vec2((q-ci-.5)*6.2831853/cnt*c,(r-ri-.5)*3.14159265/n);',
    ' return vec4((ci+.5-of)/cnt,(ri+.5)/n,length(d),mod(ci,cnt)+ri*7.31);}',
    'float ring(float a,float w,float s){a=(a-w)/s;return exp(-a*a);}',
    'void main(){',
    ' vec2 s=(v*2.-1.-shift)*tan2;vec3 d=normalize(F+R*s.x+U*s.y);',
    ' float e2=dot(eye,eye),b=dot(eye,d),h=b*b-e2+1.,rr=sqrt(max(e2-b*b,0.));',
    ' vec3 nl=normalize(eye-d*b);float sl=dot(nl,sun),dist=sqrt(e2),aa=px*dist;',
    ' vec3 rimc=mix(vec3(.34,.05,.95),mix(vec3(1.,.08,.85),vec3(.12,.85,1.),smoothstep(.15,.95,sl)),smoothstep(-.55,.35,sl));',
    ' vec3 col=vec3(0.);float cover=smoothstep(1.+aa,1.-aa,rr);',
    ' if(cover<1.){',
    /*   space: two soft nebula lobes that parallax with the spin */
    '  vec2 q=s*2.6+vec2(-lonv*1.3,0.);float f=fbm(q*1.7+3.),g=fbm(q*3.1+f*1.5);',
    '  col=vec3(.030,.003,.085)+vec3(.55,.02,.60)*pow(f,3.)*2.3+vec3(.05,.12,.60)*pow(g,4.)*2.6;',
    /*   the sun itself, striped as the house insists, if it clears the limb */
    '  float sa=acos(clamp(dot(d,sun),-1.,1.));if(sa<.6){vec3 su=normalize(cross(sun,vec3(0,1,0)));float y=dot(d-sun,cross(su,sun));',
    '   float disc=smoothstep(.075,.073,sa),y1=y/.075,cut=step(y1,.15)*smoothstep(.0,.08,abs(fract(y1*4.5)-.5)-(.12+.2*y1)*-1.-.26+.14*(1.-y1)*.5);',
    '   col+=mix(HOT,AMBER,smoothstep(-.8,.8,y1))*disc*(1.-.85*cut)*1.6+vec3(1.,.12,.62)*exp(-sa*11.)*.7;}',
    '  float x=max(rr-1.,0.);',
    '  col+=rimc*(exp(-x*26.)*.95+exp(-x*7.)*.30*(1.+bass*.8))*(.45+.55*smoothstep(-.6,.6,sl));',
    ' }',
    ' if(cover>0.){',
    '  float t=-b-sqrt(max(h,0.));vec3 n=normalize(eye+d*t);float nv=max(dot(n,-d),0.);',
    '  float ft=px*t/sqrt(max(nv,.08));vec2 uv=uvOf(n);float lod=log2(max(ft/texel,1.));',
    '  vec4 m=textureLod(map,uv,lod);float land=smoothstep(.45,.55,m.r);',
    '  float sd=dot(n,sun),day=smoothstep(-.14,.22,sd),dusk=exp(-pow((sd+.02)/.13,2.));',
    '  float fr=pow(1.-nv,3.);',
    /*   ocean */
    '  vec3 c=mix(vec3(.085,.010,.215),vec3(.11,.03,.44),day);',
    '  c+=vec3(.42,.02,.50)*dusk*.30;',
    '  vec3 rf=reflect(d,n);float sp=max(dot(rf,sun),0.);',
    '  float chop=vnoise(vec2(uv.x*260.,uv.y*900.+T*.5));chop=.25+1.3*chop*chop;',
    '  c+=(vec3(1.,.50,.95)*pow(sp,110.)*.85*chop+vec3(.55,.10,.9)*pow(sp,7.)*.30)*(1.-land)*day;',
    /*   shelf glow: the wide blur bleeds magenta out into the water */
    '  c+=vec3(.95,.03,.80)*m.g*(1.-m.g)*(1.-land)*(1.05+.5*day);',
    '  c+=mix(vec3(.10,.012,.23),vec3(.10,.04,.38),day)*land;',
    /*   graticule, thinning to nothing where meridians would pile up */
    '  float cl=sqrt(max(1.-n.y*n.y,0.));vec2 g=vec2(uv.x*24.,uv.y*12.);vec2 gd=abs(fract(g-.5)-.5)*vec2(.2617994*cl,.2617994);',
    '  float gw=ft*.65;float gl=max((1.-smoothstep(gw*.3,gw*1.6,gd.x))*smoothstep(.2,.5,cl),1.-smoothstep(gw*.3,gw*1.6,gd.y));',
    '  float eq=(1.-smoothstep(gw*.4,gw*1.8,abs(n.y)));',
    '  c+=vec3(.05,.62,.85)*(gl*(.17-.09*land)+eq*.32);',
    /*   energy fronts: ripples from hubs and landings, the power-on sweep */
    '  float a0=acos(clamp(dot(n,rip0.xyz),-1.,1.)),a1=acos(clamp(dot(n,rip1.xyz),-1.,1.));',
    '  float w0=ring(a0,rip0.w,.045)*rAmp0,w1=ring(a1,rip1.w,.045)*rAmp1;',
    '  float edge=1.12-2.24*reveal,on=smoothstep(edge-.02,edge+.05,n.y),front=exp(-pow((n.y-edge)/.05,2.))*step(reveal,.999)*step(.001,reveal);',
    '  float sc=acos(clamp(dot(n,scan),-1.,1.)),foot=smoothstep(.20,.17,sc)*scanK;',
    /*   the land, dot by dot */
    '  vec4 L=lattice(uv,N);float pitch=3.14159265/N;float lm=smoothstep(.36,.62,textureLod(map,L.xy,0.).r);',
    '  float hm=textureLod(hi,L.xy,0.).r*hiK;float en=w0+w1+front*1.5+foot*.28;',
    '  float rad=pitch*(.33+.10*min(en+hm,1.)+.03*day)*sqrt(lm);',
    '  float dt=(1.-smoothstep(rad-ft*.7,rad+ft*.7,L.z))*step(.01,lm);',
    '  float tw=hash(L.w);',
    '  vec3 dc=mix(vec3(.50,.05,.86)*.72,mix(vec3(1.,.07,.88),vec3(.05,.88,1.),smoothstep(.10,.62,sd+(tw-.5)*.16)),day);',
    '  dc=mix(dc,vec3(1.,.10,.66),dusk*.75);dc*=.80+.34*tw;',
    '  dc=mix(dc,vec3(.18,.98,1.)*1.15,clamp(hm,0.,1.));',
    '  dc+=vec3(.55,.9,1.)*en*1.1;',
    '  c+=dc*dt*on*(1.-.6*(1.-day)*smoothstep(.1,.6,m.a));',
    '  c+=vec3(.02,.5,.62)*hm*.35*land;',
    '  c+=(vec3(.1,.75,1.)*w0+vec3(1.,.15,.95)*w1)*(.30+.3*(1.-land))+vec3(.1,.8,1.)*front*.5;',
    /*   coast + borders. The narrow blur has a known slope, so distance to
         the shoreline comes straight from its value and the line keeps the
         same pixel weight at every zoom. */
    '  float cd=abs(m.r-.5)*texel*4.6,cw=max(ft*.75,.0016);float cst=(1.-smoothstep(cw*.45,cw*1.5,cd))*step(.12,m.r)*step(m.r,.88);',
    '  c+=mix(vec3(1.,.02,.86),vec3(1.,.42,1.),day*.6)*cst*(.80+.5*day)*on;',
    '  c+=vec3(.0,.62,.75)*smoothstep(.25,.8,m.b)*land*.32*on;',
    /*   night: sodium light, thickest where people are */
    '  if(day<.98&&land>.0){vec4 K=lattice(uv,N*2.35);float den=textureLod(map,K.xy,1.).a,hs=hash(K.w*1.37+3.);',
    '   float lit=smoothstep(hs-.08,hs+.08,den*1.15+.012);float rr2=1.35/N;',
    '   float tk=.72+.28*sin(T*(1.5+hs*4.)+hs*40.);',
    '   float sp2=exp(-pow(K.z/max(rr2*.36,ft*.62),2.));',
    '   c+=(vec3(1.,.60,.12)*3.2*sp2*lit*tk+vec3(1.,.20,.30)*m.a*.22)*(1.-day)*land*on;}',
    /*   aurora ovals */
    '  float al=abs(uv.y-.5)*3.14159265;float au=exp(-pow((al-1.17-.03*sin(uv.x*18.85+T*.2))/.045,2.))*(1.-day);',
    '  if(au>.01){float cu=vnoise(vec2(uv.x*150.,T*.35))*vnoise(vec2(uv.x*31.-T*.12,3.));c+=mix(vec3(.05,.95,.85),vec3(.9,.1,1.),cu)*au*cu*1.7;}',
    /*   satellite swath, targeting reticle */
    '  c+=vec3(.6,.95,1.)*(ring(sc,.185,.0045+ft)*.8+foot*.07*(.6+.4*sin(sc*150.-T*7.)))*scanK;',
    '  if(curK>.01){float ca=acos(clamp(dot(n,cur),-1.,1.));vec2 cu=uvOf(cur);float du=abs(fract(uv.x-cu.x+.5)-.5)*6.2831853*cl,dv=abs(uv.y-cu.y)*3.14159265;',
    '   float ln=max(1.-smoothstep(ft*.3,ft*1.4,du),1.-smoothstep(ft*.3,ft*1.4,dv))*smoothstep(.55,.06,ca)*smoothstep(.04,.05,ca);',
    '   c+=vec3(1.,.8,.15)*(ln*.45+(1.-smoothstep(ft*.6,ft*1.7,abs(ca-.045))))*curK;}',
    /*   air */
    '  c=mix(c,c*.55,fr*.7);c+=rimc*(pow(1.-nv,2.4)*.62+fr*fr*.5)*(.40+.60*smoothstep(-.6,.6,sd))*(1.+bass*.35);',
    '  col=mix(col,c,cover);',
    ' }',
    ' o=vec4(max(col,0.),1.);}'
  ].join('\n');

  /* Ribbons: one strip, position computed from t. ring=1 draws an orbit. */
  var RIB_VS = [
    'in vec2 a;uniform mat4 VP;uniform vec3 A,B;uniform vec2 res;uniform float ang,lift,w,ring;out float vt,vs;out vec3 vp;',
    'vec3 at(float t){if(ring>.5){float q=t*6.2831853;return (A*cos(q)+B*sin(q))*lift;}',
    ' float s=sin(ang);return (A*sin((1.-t)*ang)+B*sin(t*ang))/s*(1.004+lift*4.*t*(1.-t));}',
    'void main(){vec3 p=at(a.x);vec4 c=VP*vec4(p,1.),e=VP*vec4(at(a.x+.004),1.);',
    ' vec2 d=(e.xy/e.w-c.xy/c.w)*res;d/=max(length(d),1e-5);',
    ' c.xy+=vec2(-d.y,d.x)*a.y*w/res*2.*c.w;vt=a.x;vs=a.y;vp=p;gl_Position=c;}'
  ].join('\n');
  var RIB_FS = VIS + [
    'in float vt,vs;in vec3 vp;out vec4 o;uniform vec3 col;uniform float T,k,dash,flow,prog,fade,hot;',
    'void main(){float V=vis(vp);if(V<.01||vt>prog)discard;',
    ' float core=exp(-vs*vs*26.),halo=exp(-vs*vs*3.5)*smoothstep(1.,.6,abs(vs));',
    ' float d=dash>0.?smoothstep(.30,.36,abs(fract(vt*dash-T*flow*dash)-.5)*1.7):1.;',
    /* fract climbs with t and snaps at the head, so the tail trails for free */
    ' float u=fract(vt-T*flow*.9),c=pow(u,16.)+.35*pow(fract(u+.47),26.);',
    ' if(prog<1.5)c=pow(smoothstep(prog-.45,prog,vt),3.)*hot;',
    ' vec3 q=col*(core*(.28+.5*d)+halo*.10)+(col*1.5*halo*.6+mix(col,vec3(1.),.65)*core*2.2)*c;',
    ' o=vec4(q*V*fade*k,0.);}'
  ].join('\n');

  /* Longitude ring: a 24h dial. Ticks are hours, the amber notch is noon. */
  var DIAL_VS = 'in vec2 a;uniform mat4 VP;out vec2 q;out vec3 vp;void main(){float R=mix(1.175,1.245,a.y);vp=vec3(sin(a.x)*R,0.,cos(a.x)*R);q=a;gl_Position=VP*vec4(vp,1.);}';
  var DIAL_FS = VIS + 'in vec2 q;in vec3 vp;out vec4 o;uniform vec3 sun;uniform float k;void main(){float V=vis(vp);if(V<.01)discard;float h=q.x*24./6.2831853,w=fwidth(h)*.8,f=abs(fract(h)-.5),e=fwidth(q.y);'
    + 'float maj=smoothstep(.5-w-.012,.5-.004,f),mn=smoothstep(.5-w*4.-.04,.5-.02,abs(fract(h*4.)-.5))*step(q.y,.35);'
    + 'float s=dot(normalize(vp.xz),normalize(sun.xz)),day=smoothstep(-.12,.12,s);float ln=smoothstep(e*1.6,0.,q.y)+smoothstep(e*1.6,0.,abs(q.y-.96))*.5;'
    + 'vec3 c=mix(vec3(.62,.10,1.),vec3(.05,.85,1.),day);vec3 r=c*(ln*.7+maj*.75+mn*.4+.05);r+=vec3(1.,.70,.1)*smoothstep(1.,.75,acos(clamp(s,-1.,1.))/(.004+.03*q.y))*1.6;o=vec4(r*V*k,0.);}';

  /* Beacons: a = corner; inst: position, height, colour, phase */
  var BEAM_VS = 'in vec2 a;in vec4 i0,i1;uniform mat4 VP;uniform vec2 res;uniform float w;out vec2 q;out vec3 vp,vc;void main(){vec3 p=i0.xyz*(1.+i0.w*a.y);vec4 c=VP*vec4(p,1.),e=VP*vec4(i0.xyz*1.2,1.),b=VP*vec4(i0.xyz,1.);'
    + 'vec2 d=(e.xy/e.w-b.xy/b.w)*res;d/=max(length(d),1e-3);c.xy+=vec2(-d.y,d.x)*a.x*w/res*2.*c.w;q=a;vp=p;vc=i1.rgb;gl_Position=c;}';
  var BEAM_FS = VIS + 'in vec2 q;in vec3 vp,vc;out vec4 o;void main(){float V=vis(vp);float f=pow(1.-q.y,1.6),c=exp(-q.x*q.x*40.),h=exp(-q.x*q.x*5.);o=vec4((vc*h*.42+mix(vc,vec3(1.),.6)*c*1.3)*f*V*smoothstep(1.,.7,abs(q.x)),0.);}';
  var PING_VS = 'in vec2 a;in vec4 i0,i1;uniform mat4 VP;out vec2 q;out vec3 vp,vc;out float ph;void main(){vec3 n=i0.xyz,x=normalize(cross(vec3(0,1,0),n)),y=cross(n,x);vec3 p=n*1.003+(x*a.x+y*a.y)*.11;q=a;vp=p;vc=i1.rgb;ph=i1.w;gl_Position=VP*vec4(p,1.);}';
  var PING_FS = VIS + 'in vec2 q;in vec3 vp,vc;in float ph;out vec4 o;uniform float T;void main(){float V=vis(vp);float r=length(q);if(r>1.)discard;float e=fwidth(r)*1.3+.015,s=0.;for(int i=0;i<2;i++){float k=fract(T*.36+ph+float(i)*.5);float a=(r-k*.95)/e;s+=exp(-a*a)*(1.-k)*(1.-k)*1.4;}'
    + 'float a=(r-.2)/e;s+=exp(-a*a)*.9;o=vec4(vc*(s+exp(-r*r*16.)*.5)*V,0.);}';

  var PT_VS = 'in vec4 i0,i1;uniform mat4 VP;uniform float ps;out vec4 c;out vec3 vp;void main(){vp=i0.xyz;c=i1;gl_Position=VP*vec4(i0.xyz,1.);gl_PointSize=i0.w*ps;}';
  var PT_FS = VIS + 'in vec4 c;in vec3 vp;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;float V=vis(vp);o=vec4((c.rgb*exp(-r*5.)*.75+vec3(1.)*exp(-r*60.)*c.a)*(1.-r)*V,0.);}';
  var STAR_VS = 'in vec4 i0;uniform mat4 VP;uniform float ps,T;out vec3 c;void main(){gl_Position=VP*vec4(i0.xyz*30.,1.);float h=fract(i0.w*7.13);gl_PointSize=max(ps,.75)*(1.5+i0.w*2.4);float tw=.7+.3*sin(T*(1.+h*2.5)+h*60.);c=mix(vec3(.75,.85,1.),mix(vec3(1.,.55,1.),vec3(.4,.95,1.),step(.5,h)),step(.72,fract(h*9.)))*(.30+i0.w*i0.w*1.9)*tw;}';
  var STAR_FS = 'in vec3 c;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);o=vec4(c*max(1.-r,0.),0.);}';

  var MESH_VS = 'in vec3 a,n;uniform mat4 VP,W;out vec3 vn,vp;void main(){vec4 p=W*vec4(a,1.);vp=p.xyz;vn=mat3(W)*n;gl_Position=VP*p;}';
  var MESH_FS = VIS + 'in vec3 vn,vp;out vec4 o;uniform vec3 col,sun;void main(){if(vis(vp)<.5)discard;vec3 n=normalize(vn);if(!gl_FrontFacing)n=-n;float l=.55+.45*abs(dot(n,normalize(eye-vp)));o=vec4(col*l+vec3(.9,.1,.8)*max(dot(n,sun),0.)*.25,1.);}';
  var CONE_VS = 'in vec2 a;uniform mat4 VP;uniform vec3 S,G;out vec3 vp;out vec2 q;void main(){vec3 x=normalize(cross(vec3(0,1,0),G)),y=cross(G,x);vec3 b=normalize(G+(x*cos(a.x)+y*sin(a.x))*.187)*1.002;vp=mix(S,b,a.y);q=a;gl_Position=VP*vec4(vp,1.);}';
  var CONE_FS = VIS + 'in vec3 vp;in vec2 q;out vec4 o;uniform float T;void main(){float V=vis(vp);float s=.55+.45*sin(q.y*70.-T*9.);o=vec4(vec3(.15,.75,1.)*(.15+.75*pow(1.-q.y,2.))*(.35+.4*s)*V*.38,0.);}';
  /* Two blurs in one: R narrow (shoreline distance), G wide (shelf glow).
     x reach grows with 1/cos(lat) so the blur is round on the sphere. */
  var BLUR_FS = 'in vec2 v;out vec4 o;uniform sampler2D s;uniform vec2 d,px;uniform float last;void main(){float st=d.x>0.?1./max(sin(v.y*3.14159265),.09):1.;vec4 c=texture(s,v);float a=0.,b=0.,wa=0.,wb=0.;'
    + 'for(int i=-7;i<=7;i++){float f=float(i),g=exp(-f*f/18.),h=exp(-f*f/5.12);vec4 q=texture(s,v+d*px*f*.5*2.*st);a+=q.r*h;wa+=h;b+=texture(s,v+d*px*f*3.*st).g*g;wb+=g;}'
    + 'o=vec4(a/wa,b/wb,c.b,c.a);}';
  var SPLIT_FS = 'in vec2 v;out vec4 o;uniform sampler2D s;void main(){vec4 c=texture(s,v);o=vec4(c.r,c.r,c.g,c.b);}';

  /* the planet's silhouette, depth only (see starMask) */
  var MASK_VS = GL.QUAD_VS.replace('0.,1.)', '-1.,1.)');
  var MASK_FS = 'in vec2 v;out vec4 o;uniform vec3 eye,R,U,F;uniform vec2 tan2,shift;void main(){o=vec4(0.);vec2 s=(v*2.-1.-shift)*tan2;vec3 d=normalize(F+R*s.x+U*s.y);float b=dot(eye,d);if(dot(eye,eye)-b*b>1.)discard;}';

  /* ---------- little models: flat-shaded triangle soup, +x forward, +y up ---------- */
  function soup(tris, boxes) {
    var p = [], n = [];
    tris.forEach(function (t) {
      var u = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], w = [t[6] - t[0], t[7] - t[1], t[8] - t[2]], N = M.norm(M.cross(u, w));
      for (var i = 0; i < 9; i++) p.push(t[i]);
      for (i = 0; i < 3; i++) n.push(N[0], N[1], N[2]);
    });
    (boxes || []).forEach(function (b) {
      var B = GL.box();
      B.idx.forEach(function (i) { for (var k = 0; k < 3; k++) { p.push(B.pos[i * 3 + k] * b[3 + k] + b[k]); n.push(B.nrm[i * 3 + k]); } });
    });
    return { a: { data: new Float32Array(p), size: 3 }, n: { data: new Float32Array(n), size: 3 } };
  }
  function planeSoup() {
    var t = [], q = [[0, 0.13, 0], [0, 0, 0.13], [0, -0.09, 0], [0, 0, -0.13]];
    for (var i = 0; i < 4; i++) {
      var a = q[i], b = q[(i + 1) % 4];
      t.push([1.1, 0, 0, 0.3, a[1], a[2], 0.3, b[1], b[2]], [-1, 0.05, 0, 0.3, b[1], b[2], 0.3, a[1], a[2]]);
    }
    [1, -1].forEach(function (s) {
      t.push([0.42, 0, 0.08 * s, -0.42, 0.04, 1.05 * s, -0.2, 0, 0.08 * s], [-0.42, 0.04, 1.05 * s, -0.6, 0.04, 1.05 * s, -0.2, 0, 0.08 * s]);
      t.push([-0.62, 0.03, 0.04 * s, -1.02, 0.06, 0.42 * s, -0.9, 0.03, 0.04 * s]);
    });
    t.push([-0.55, 0.05, 0, -1.08, 0.48, 0, -0.95, 0.05, 0]);
    return soup(t);
  }
  function boatSoup() {
    var t = [];
    [1, -1].forEach(function (s) {
      t.push([1.1, 0.3, 0, 0.4, 0.25, 0.3 * s, 0.7, -0.05, 0], [0.4, 0.25, 0.3 * s, 0.7, -0.05, 0, -0.9, -0.05, 0.1 * s]);
      t.push([0.4, 0.25, 0.3 * s, -0.9, 0.25, 0.28 * s, -0.9, -0.05, 0.1 * s]);
    });
    return soup(t.concat([[1.1, 0.3, 0, 0.4, 0.25, 0.3, 0.4, 0.25, -0.3]]), [[-0.25, 0.24, 0, 1.3, 0.06, 0.52], [-0.5, 0.5, 0, 0.36, 0.5, 0.36], [0.05, 0.38, 0, 0.5, 0.22, 0.4], [-0.5, 0.9, 0, 0.05, 0.4, 0.05]]);
  }
  function satSoup() { return soup([], [[0, 0, 0, 0.42, 0.42, 0.42], [0, 0, 1, 0.46, 0.04, 1.25], [0, 0, -1, 0.46, 0.04, 1.25], [0, -0.34, 0, 0.24, 0.24, 0.24]]); }

  /* ---------- DOM ---------- */
  function mk(tag, cls, parent, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    if (parent) parent.appendChild(e);
    return e;
  }
  var regionEl = document.getElementById('fleetRegion'), coordsEl = document.getElementById('fleetCoords'), tip = document.getElementById('fleetTip');
  var REGION0 = '';
  var bar = mk('div', 'gb-switch'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Fleet simulation view');
  var bGlobe = mk('button', '', bar, 'Globe'), bFlat = mk('button', '', bar, 'Flat map');
  bGlobe.type = bFlat.type = 'button';
  var stage = mk('div', 'gb-stage');
  var view = mk('div', 'gb-view', stage);
  view.tabIndex = 0;
  view.setAttribute('role', 'application');
  view.setAttribute('aria-roledescription', 'globe');
  view.setAttribute('aria-label', 'Simulated globe: the fleet simulation in the round. Arrow keys spin it, plus and minus zoom, Enter sends a simulated flight to the centre of the view. Station buttons follow.');
  var canvas = mk('canvas', '', view); canvas.setAttribute('aria-hidden', 'true');
  var labs = mk('div', '', view); labs.setAttribute('aria-hidden', 'true');
  var GEO = [['NORTH AMERICA', -100, 47], ['SOUTH AMERICA', -58, -16], ['EUROPE', 18, 50], ['AFRICA', 20, 5], ['ASIA', 92, 46], ['OCEANIA', 134, -25],
    ['PACIFIC', -145, 2, 1], ['ATLANTIC', -38, 24, 1], ['INDIAN', 78, -22, 1], ['ANTARCTICA', 60, -80]].map(function (g) {
    return { v: dir(g[1], g[2]), el: mk('span', 'gb-lab geo' + (g[3] ? ' sea' : ''), labs, g[0]), geo: 1 };
  });
  HUBS.forEach(function (h) { h.el = mk('span', 'gb-lab hub', labs, h.key); });
  var prosLab = { v: [0, 0, 1], el: mk('span', 'gb-lab pros', labs), on: 0 };
  var rail = mk('ul', 'gb-rail', stage); rail.setAttribute('aria-label', 'Stations');
  HUBS.forEach(function (h, i) {
    var li = mk('li', '', rail), b = h.btn = mk('button', '', li);
    b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    mk('b', '', b); mk('span', '', b, h.key); h.clk = mk('i', '', b);
    b.addEventListener('click', function () { selectHub(i, true); });
  });
  var zoomBox = mk('div', 'gb-zoom', stage);
  [['−', 'Zoom out', 1 / 1.35], ['+', 'Zoom in', 1.35]].forEach(function (z) {
    var b = mk('button', '', zoomBox, z[0]); b.type = 'button'; b.setAttribute('aria-label', z[1]);
    b.addEventListener('click', function () { zoomBy(z[2]); });
  });
  var card = mk('div', 'gb-card', stage); card.hidden = true;
  card.setAttribute('role', 'group'); card.setAttribute('aria-label', 'Station details');
  var cT = mk('h3', '', card), cS = mk('p', 'st', card), cC = mk('p', 'clk', card), cD = mk('dl', '', card);
  /* The one moment "Go Anywhere" is literal and personal gets a next step:
     the place they picked, carried to the desk. Shown on landing only. */
  var cGo = mk('a', 'gb-go', card); cGo.href = '#contact'; cGo.hidden = true;
  cGo.addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !ACI.ask) return;
    e.preventDefault();
    ACI.ask({ cls: 'PROSPECT', line: 'Destination: ' + cGo.dataset.where });
  });
  var cX = mk('button', 'x', card, '×'); cX.type = 'button'; cX.setAttribute('aria-label', 'Close details');
  cX.addEventListener('click', function () {
    /* closing a card must not drop keyboard focus on the floor */
    var back = sel >= 0 ? HUBS[sel].btn : view;
    closeCard(); try { back.focus({ preventScroll: true }); } catch (e) {}
  });
  var hint = mk('p', 'gb-hint', stage, GL.coarse ? 'Tap anywhere: we go' : 'Click anywhere on earth: we go'); hint.setAttribute('aria-hidden', 'true');
  var sr = mk('p', 'gb-sr', stage); sr.setAttribute('aria-live', 'polite');

  /* ---------- state ---------- */
  var gl = null, R = null, ok = false, on = false, visible = false, running = false, enrolled = false, claimed = false, dead = false;
  var W = 0, H = 0, coarseLayout = false, gov = null, sun = sunVec(), sunAt = 0;
  var cam = { lon: -74, lat: 22, z: 1, sx: 0, sy: 0 }, vel = { lon: 0, lat: 0 }, anim = null, idleAt = 0;
  var zGoal = 1, entered = false, reveal = 0, T = 0, last = 0;
  var sel = -1, hoverC = -1, lockC = -1, hiC = -1, hiK = 0, curK = 0, cur = [0, 0, 1], ptr = null, hoverV = null;
  var rips = [{ d: [0, 1, 0], t: 9 }, { d: [0, 1, 0], t: 9 }], ripN = 0;
  var flight = null, pins = [], cardTimer = 0, cardFn = null;
  var satP = [0, 0, 1], satG = [0, 0, 1], satX = [1, 0, 0];
  var VP = M.ident(), eye = [0, 0, 4], bR = [1, 0, 0], bU = [0, 1, 0], bF = [0, 0, -1], dist = 4;
  var INC = 48 * RAD, orbA = [Math.cos(-1.9), 0, Math.sin(-1.9)], orbB = [-Math.sin(-1.9) * Math.cos(INC), Math.sin(INC), Math.cos(-1.9) * Math.cos(INC)], ORB = 1.36;
  function rm() { return ACI.rm(); }

  /* ---------- GPU resources (rebuilt whole after a lost context) ---------- */
  function buildGL() {
    gl.__q = null; /* the engine's cached quad died with the old context */
    var r = {}, tw = 2048, th = 1024;
    function tex(ifm, fmt, src, w, h) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (src) gl.texImage2D(gl.TEXTURE_2D, 0, ifm, fmt, gl.UNSIGNED_BYTE, src);
      else gl.texImage2D(gl.TEXTURE_2D, 0, ifm, w, h, 0, fmt, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    var fbo = gl.createFramebuffer(), raw = tex(gl.RGBA8, gl.RGBA, worldCv || rasterWorld(tw, th));
    worldCv = null;
    var a = tex(gl.RGBA8, gl.RGBA, null, tw, th), b = tex(gl.RGBA8, gl.RGBA, null, tw, th);
    var split = GL.prog(gl, GL.QUAD_VS, SPLIT_FS), blur = GL.prog(gl, GL.QUAD_VS, BLUR_FS);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    function to(dst, P, src, set) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
      gl.viewport(0, 0, tw, th); P.use().tex('s', 0, src); if (set) P.set(set); GL.quad(gl);
    }
    to(a, split, raw);
    to(b, blur, a, { d: [1, 0], px: [1 / tw, 1 / th] });
    to(a, blur, b, { d: [0, 1], px: [1 / tw, 1 / th] });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo); gl.deleteTexture(raw); gl.deleteTexture(b);
    gl.deleteProgram(split.p); gl.deleteProgram(blur.p);
    gl.bindTexture(gl.TEXTURE_2D, a); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    r.map = a; r.texel = TAU / tw;
    if (!hiCv) {
      hiCv = document.createElement('canvas'); hiCv.width = 1024; hiCv.height = 512;
      /* CPU-backed on purpose: it is uploaded far more often than drawn */
      hiCx = hiCv.getContext('2d', { willReadFrequently: true });
    }
    r.hi = tex(gl.R8, gl.RED, hiCv);

    r.planet = GL.prog(gl, GL.QUAD_VS, PLANET);
    r.rib = GL.prog(gl, RIB_VS, RIB_FS); r.dial = GL.prog(gl, DIAL_VS, DIAL_FS);
    r.beam = GL.prog(gl, BEAM_VS, BEAM_FS); r.ping = GL.prog(gl, PING_VS, PING_FS);
    r.pt = GL.prog(gl, PT_VS, PT_FS); r.star = GL.prog(gl, STAR_VS, STAR_FS);
    r.solid = GL.prog(gl, MESH_VS, MESH_FS); r.cone = GL.prog(gl, CONE_VS, CONE_FS);
    var i, s = [];
    for (i = 0; i <= 120; i++) s.push(i / 120, -1, i / 120, 1);
    r.mRib = GL.mesh(gl, r.rib, { a: { data: new Float32Array(s), size: 2 } });
    s = []; for (i = 0; i <= 144; i++) s.push(i / 144 * TAU, 0, i / 144 * TAU, 1);
    r.mDial = GL.mesh(gl, r.dial, { a: { data: new Float32Array(s), size: 2 } });
    s = []; for (i = 0; i <= 40; i++) s.push(i / 40 * TAU, 0, i / 40 * TAU, 1);
    r.mCone = GL.mesh(gl, r.cone, { a: { data: new Float32Array(s), size: 2 } });
    r.i0 = new Float32Array(4 * 16); r.i1 = new Float32Array(4 * 16);
    r.mBeam = GL.mesh(gl, r.beam, { a: { data: new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), size: 2 }, i0: { data: r.i0, size: 4, div: 1, dyn: 1 }, i1: { data: r.i1, size: 4, div: 1, dyn: 1 } });
    r.mPing = GL.mesh(gl, r.ping, { a: { data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), size: 2 }, i0: { data: r.i0, size: 4, div: 1, dyn: 1 }, i1: { data: r.i1, size: 4, div: 1, dyn: 1 } });
    r.p0 = new Float32Array(4 * 40); r.p1 = new Float32Array(4 * 40);
    r.mPt = GL.mesh(gl, r.pt, { i0: { data: r.p0, size: 4, dyn: 1 }, i1: { data: r.p1, size: 4, dyn: 1 } });
    var rnd = GL.mulberry(1986), n = 5200, st = new Float32Array(n * 4);
    for (i = 0; i < n; i++) {
      var z = rnd() * 2 - 1, q = rnd() * TAU, c = Math.sqrt(1 - z * z);
      /* a third of them fall toward a tilted plane: a hint of the Milky Way */
      if (i % 3 === 0) z = z * z * z * 0.5 + 0.35 * Math.sin(q), c = Math.sqrt(Math.max(0, 1 - z * z));
      st.set([c * Math.cos(q), z, c * Math.sin(q), Math.pow(rnd(), 2.6)], i * 4);
    }
    r.mStar = GL.mesh(gl, r.star, { i0: { data: st, size: 4 } }); r.nStar = n;
    r.plane = GL.mesh(gl, r.solid, planeSoup()); r.boat = GL.mesh(gl, r.solid, boatSoup()); r.sat = GL.mesh(gl, r.solid, satSoup());
    r.post = GL.post(gl, { samples: 2 }); /* two samples are enough for a sphere this size, and half the memory of four */
    r.hiFor = -2;
    return r;
  }
  var hiCv = null, hiCx = null, worldCv = null;
  function drawHi(i) {
    hiCx.setTransform(1, 0, 0, 1, 0, 0); hiCx.fillStyle = '#000'; hiCx.fillRect(0, 0, 1024, 512);
    if (i >= 0) {
      hiCx.setTransform(1.024, 0, 0, 1.024, 0, 0); hiCx.fillStyle = '#fff';
      tri(hiCx, function () { hiCx.fill(countries[i].p, 'evenodd'); });
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, R.hi);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, hiCv);
    R.hiFor = i;
  }

  function init() {
    if (ok || dead) return ok;
    try {
      if (!countries) buildCountries();
      if (!open()) throw 0;
      gov = gov || GL.governor('globe');
      R = buildGL(); ok = true;
    } catch (e) {
      if (gl && gl.isContextLost()) return false; /* onRestored will try again */
      /* No sphere: take the switch away too, or it offers a view we can't show */
      dead = true; ok = false; steady(function () { bar.remove(); stage.remove(); root.classList.remove('gl-globe'); });
      if (e) GL.oops('globe', e);
      GL.note('globe', 'retired', 'no sphere');
    }
    return ok;
  }
  function open() {
    if (!gl) gl = GL.create(canvas, { name: 'globe',
        onLost: function () { ok = false; running = false; steady(function () { root.classList.remove('gl-globe'); bar.hidden = true; bar.style.display = 'none'; }); hold(); },
        onRestored: function () {
          R = null;
          if (!stage.parentNode) { bar.hidden = false; bar.style.display = ''; return; } /* still warming up: mount() builds it */
          steady(function () { if (init()) { bar.hidden = false; bar.style.display = ''; if (want()) show(true); } });
        }
    });
    return gl;
  }
  function want() { return ACI.store.get('aci_globe') !== '0'; }

  /* ---------- view switch ---------- */
  /* The globe's frame and the map's are different heights, and the switch
     takes a row of its own. The view can change with nobody looking at it (a
     context goes and comes back while the visitor is three sections further
     down), so every change to either goes through steady(), which holds the
     reader's place. */
  function show(g) {
    if (g && !init()) return;
    on = g;
    steady(function () { root.classList.toggle('gl-globe', g); });
    bGlobe.setAttribute('aria-pressed', g ? 'true' : 'false');
    bFlat.setAttribute('aria-pressed', g ? 'false' : 'true');
    if (tip) tip.hidden = true;
    if (regionEl) regionEl.textContent = REGION0;
    if (g) {
      measure();
      try { render(); } catch (e) { dead = true; on = false; steady(function () { root.classList.remove('gl-globe'); bar.remove(); }); GL.oops('globe', e); GL.note('globe', 'retired', 'error'); return; }
      clocks(); wakeLoop();
    } else {
      if (coordsEl) coordsEl.textContent = 'LAT --.- | LON --.-';
      /* the wrap was measured flat-width while the globe was up */
      var w = document.querySelector('.fleet-wrap');
      if (w && w.scrollWidth > w.clientWidth + 40 && !w.scrollLeft) w.scrollLeft = 70;
    }
    hold();
  }
  bGlobe.addEventListener('click', function () { ACI.store.set('aci_globe', '1'); show(true); });
  bFlat.addEventListener('click', function () { ACI.store.set('aci_globe', '0'); show(false); });

  /* smallest picture and still a slideshow: the flat map is the better show on this machine */
  function retire() {
    GL.note('globe', 'retired', 'beaten');
    dead = true; ok = false; on = false; running = enrolled = false; hold();
    steady(function () { root.classList.remove('gl-globe'); bar.remove(); stage.remove(); });
    var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
  }
  /* Eight seconds off screen and the post chain goes back to the GPU; the next
     frame drawn rebuilds it. A page scrolled once should not go on holding every
     picture it has shown. */
  var restT = 0;
  function rest() { clearTimeout(restT); if (!visible) restT = setTimeout(function () { if (!visible && ok && R && R.post) R.post.dispose(); }, 8000); }
  function hold() {
    var h = !!(on && ok && visible && !document.hidden);
    if (h !== claimed) { claimed = h; ACI.claim('globe', h); }
  }
  function wakeLoop() {
    hold();
    if (!claimed) return;
    if (ratio >= 0.3) enter(); /* also when the view is switched on mid-screen */
    if (rm()) { settle(); render(); return; }
    if (!running) { running = true; last = 0; }
    /* a context lost and restored in a hidden tab never let the old task leave */
    if (!enrolled) { enrolled = true; ACI.addTask(tick); }
  }
  /* FX off lands wherever the motion was heading, never mid-gesture */
  function settle() {
    entered = true; reveal = 1;
    if (flight) { if (!flight.done) land(); flight.k = 1; } /* may queue a camera move: settle that next */
    if (anim) { cam.lon = anim.lon1; cam.lat = anim.lat1; cam.z = zGoal = anim.z1; anim = null; }
    cam.z = zGoal; vel.lon = vel.lat = 0;
    hiC = lockC >= 0 ? lockC : hoverC; hiK = hiC >= 0 ? 1 : 0; curK = ptr && hoverOn ? 1 : 0;
    if (!ptr) setTxt(coordsEl, fmtLL(cam.lon, cam.lat));
    rips[0].t = rips[1].t = 9;
    if (T < 1) T = 3.1;
    shiftGoal(1);
  }
  function poke() { if (rm() && on && ok) { settle(); render(); } }

  function measure() {
    W = view.clientWidth; H = view.clientHeight;
    coarseLayout = innerWidth <= 900; /* the stylesheet's own breakpoint */
  }

  /* ---------- camera ---------- */
  function baseDist() {
    /* fit by height on a wide frame, by width on a phone, dial included */
    var f = Math.min(0.83, 0.80 * W / H);
    return 1 / Math.sin(Math.atan(f * TF));
  }
  function camera() {
    dist = Math.max(1.35, 1 + (baseDist() - 1) / cam.z);
    var d = dir(cam.lon, cam.lat), lo = cam.lon * RAD, la = cam.lat * RAD;
    var E = [Math.cos(lo), 0, -Math.sin(lo)], Nn = [-Math.sin(la) * Math.sin(lo), Math.cos(la), -Math.sin(la) * Math.cos(lo)];
    var c = Math.cos(ROLL), s = Math.sin(ROLL);
    for (var i = 0; i < 3; i++) { eye[i] = d[i] * dist; bF[i] = -d[i]; bU[i] = Nn[i] * c - E[i] * s; bR[i] = E[i] * c + Nn[i] * s; }
    var P = M.persp(FOV, W / H, 0.05, 60);
    P[8] = -cam.sx; P[9] = -cam.sy;
    VP = M.mul(P, M.look(eye, [0, 0, 0], bU));
  }
  function shiftGoal(k) {
    var gx = 0, gy = 0;
    if (!card.hidden) { if (coarseLayout) gy = 0.16; else gx = -0.05; }
    cam.sx += (gx - cam.sx) * k; cam.sy += (gy - cam.sy) * k;
  }
  function proj(p, o) {
    var w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    o[0] = ((VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12]) / w * 0.5 + 0.5) * W;
    o[1] = (0.5 - (VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13]) / w * 0.5) * H;
    return o;
  }
  /* >0 when a point at the surface faces the camera; 0 is the limb */
  function facing(p) { return (dot(p, eye) - 1) / (dist - 1); }
  function pick(x, y) {
    var sx = ((x / W) * 2 - 1 - cam.sx) * TF * W / H, sy = (1 - (y / H) * 2 - cam.sy) * TF;
    var d = M.norm([bF[0] + bR[0] * sx + bU[0] * sy, bF[1] + bR[1] * sx + bU[1] * sy, bF[2] + bR[2] * sx + bU[2] * sy]);
    var b = dot(eye, d), h = b * b - dist * dist + 1;
    if (h < 0) return null;
    var t = -b - Math.sqrt(h);
    return M.norm([eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t]);
  }
  function flyTo(lon, lat, z, ms) {
    var dl = wrap180(lon - cam.lon), a = Math.acos(clamp(dot(dir(cam.lon, cam.lat), dir(lon, lat)), -1, 1));
    anim = { t0: performance.now(), ms: ms || 900 + a * 800, lon0: cam.lon, lat0: cam.lat, z0: cam.z, lon1: cam.lon + dl, lat1: clamp(lat, -78, 78), z1: z, dip: Math.min(0.5, a * 0.28) };
    zGoal = z; vel.lon = vel.lat = 0;
  }
  function touchd() { idleAt = performance.now(); if (anim) { zGoal = anim.entry ? 1 : zGoal; anim = null; } reveal = 1; entered = true; hint.classList.add('off'); }
  function zoomBy(f) { touchd(); zGoal = clamp(zGoal * f, 0.7, 3.4); poke(); }
  /* A beacon seen from straight overhead is a dot: stand off toward the
     equator and to one side so the light has height. */
  function standoff(v) {
    var ll = toLL(v);
    if (coarseLayout) return [ll[0] - 6, clamp(ll[1] - 11, -78, 78)]; /* the card owns the lower half */
    return [ll[0] - (coarseLayout ? 6 : 10), ll[1] > 12 || ll[1] < -12 ? ll[1] - (ll[1] > 0 ? 17 : -15) : ll[1] + 14];
  }

  /* ---------- actions ---------- */
  function ripple(v) { ripN ^= 1; rips[ripN].d = v; rips[ripN].t = 0; }
  function km(a, b) { return Math.round(Math.acos(clamp(dot(a, b), -1, 1)) * 6371).toString().replace(/\B(?=(\d{3})+$)/g, ','); }
  function fmtLL(lon, lat) {
    lon = wrap180(lon);
    return 'LAT ' + Math.abs(lat).toFixed(1) + (lat >= 0 ? 'N' : 'S') + ' | LON ' + Math.abs(lon).toFixed(1) + (lon >= 0 ? 'E' : 'W');
  }
  function sunAlt(v) { return Math.round(Math.asin(clamp(dot(v, sun), -1, 1)) / RAD); }
  function skyTxt(v) { var a = sunAlt(v); return (a > 0 ? 'Daylight' : a > -12 ? 'Twilight' : 'Night') + ' ' + (a > 0 ? '+' : '') + a + '°'; }
  var fmts = {};
  function hubTime(h, secs) {
    var k = h.key + (secs ? 1 : 0);
    try {
      if (!fmts[k]) fmts[k] = new Intl.DateTimeFormat('en-GB', secs ? { timeZone: h.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' } : { timeZone: h.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      return fmts[k].format(new Date());
    } catch (e) { return solar(h.lon, secs); }
  }
  /* Open ocean has no time zone office: use the sun */
  function solar(lon, secs) { return new Date(Date.now() + lon * 240e3).toISOString().slice(11, secs ? 19 : 16); }
  function openCard(title, status, clock, note, rows) {
    cT.textContent = title; cS.textContent = status; card.classList.remove('hit'); cGo.hidden = true;
    cC.textContent = ''; var tn = document.createTextNode(''); cC.appendChild(tn); mk('small', '', cC, note);
    cardFn = function () { tn.data = clock(); }; cardFn();
    cD.textContent = '';
    rows.forEach(function (r) { var x = r[2] ? 'opt' : ''; mk('dt', x, cD, r[0]); mk('dd', x, cD, r[1]); });
    if (!card.hidden && !rm()) { card.style.animation = 'none'; void card.offsetWidth; card.style.animation = ''; }
    card.hidden = false; stage.classList.add('carded');
    if (!cardTimer) cardTimer = setInterval(function () { if (cardFn && on && visible) cardFn(); }, 1000);
  }
  function closeCard() {
    card.hidden = true; stage.classList.remove('carded'); cardFn = null; clearInterval(cardTimer); cardTimer = 0;
    mark(-1); idleAt = performance.now(); poke();
  }
  function mark(i) {
    sel = i;
    HUBS.forEach(function (h, j) { h.btn.setAttribute('aria-pressed', j === i ? 'true' : 'false'); h.el.classList.toggle('on', j === i); });
  }
  function selectHub(i, fromRail) {
    if (flight && !flight.done) return;
    var h = HUBS[i], s = standoff(h.v);
    touchd(); mark(i);
    var links = 0; ROUTES.forEach(function (r) { if (r.a === i || r.b === i) links++; });
    /* distances are geography, not a claim about where anyone's office is */
    openCard(h.title, h.status, function () { return hubTime(h, true); }, 'Local', [
      ['Sky', skyTxt(h.v)], ['Lat', h.lat.toFixed(2), 1], ['Lon', h.lon.toFixed(2), 1]
    ].concat(i === HOME ? [] : [['From ' + HUBS[HOME].title, km(h.v, HUBS[HOME].v) + ' km']], [['Routes', String(links)]]));
    if (fromRail && rail.scrollWidth > rail.clientWidth) {
      /* scroll the strip itself; scrollIntoView would also move the page */
      rail.scrollTo({ left: h.btn.offsetLeft - (rail.clientWidth - h.btn.offsetWidth) / 2, behavior: rm() ? 'auto' : 'smooth' });
    }
    flyTo(s[0], s[1], coarseLayout ? 1.25 : 1.6);
    ripple(h.v);
    ACI.log('MANUAL PING, ' + h.key + ' ACKNOWLEDGED');
    sr.textContent = h.title + '. Status: ' + h.status + '. Local time ' + hubTime(h) + '.';
    blip(520, 780, 0.16);
    poke();
  }
  /* "Go Anywhere", literally */
  function launch(v) {
    if (flight && !flight.done) return;
    var bi = 0, bd = -2;
    HUBS.forEach(function (h, i) { var d = dot(h.v, v); if (d > bd) { bd = d; bi = i; } });
    if (bd > 0.9988) { selectHub(bi); return; }
    var h = HUBS[bi], ll = toLL(v), ci = countryAt(ll[0], ll[1]);
    var where = ci >= 0 ? countries[ci].n : 'Open water';
    /* antipodal pairs have no unique great circle; the slerp would divide by 0 */
    var ang = Math.min(Math.acos(clamp(bd, -1, 1)), 3.1);
    touchd(); mark(-1); lockC = ci;
    flight = { A: h.v, B: v, ang: ang, lift: 0.07 + ang * 0.15, t0: performance.now(), ms: 1700 + ang * 1500, k: 0, done: false, fade: 1, where: where, P: [0, 0, 1], hub: h };
    prosLab.on = 0; prosLab.v = v; prosLab.el.textContent = where;
    openCard(where, 'In flight', function () { return solar(ll[0], true); }, 'Solar', [
      ['Out of', h.key], ['Range', km(h.v, v) + ' km'], ['Sky', skyTxt(v)], ['Lat', ll[1].toFixed(2), 1], ['Lon', ll[0].toFixed(2), 1]
    ]);
    ACI.log('PROSPECT REQUEST, ' + where.toUpperCase());
    ripple(h.v);
    blip(180, 720, 0.5);
    poke();
  }
  function land() {
    var f = flight; f.done = true; f.k = 1; f.at = performance.now();
    cS.textContent = 'Contact established'; card.classList.add('hit');
    if (f.where !== 'Open water') {
      cGo.dataset.where = f.where; cGo.textContent = 'Send us to ' + f.where + ' for real\u00A0\u25B6'; cGo.hidden = false;
      if (ACI.picked) ACI.picked(f.where); /* the key under the map now names the place too */
    }
    ACI.log('CONTACT ESTABLISHED, ' + f.where.toUpperCase());
    sr.textContent = 'Contact established: ' + f.where + ', out of ' + f.hub.key + '.';
    prosLab.on = 1;
    pins.push(f.B); if (pins.length > 6) pins.shift();
    ripple(f.B); setTimeout(function () { if (flight === f && !rm()) ripple(f.B); }, 260); /* the shock, and its echo */
    idleAt = performance.now();
    var s = standoff(f.B); flyTo(s[0], s[1], coarseLayout ? 1.2 : 1.5, 1500);
    blip(880, 1320, 0.22);
  }
  /* Own sounds only while the listener has chosen to have the radio on */
  function blip(f0, f1, s) {
    if (!ACI.radio || !ACI.radio.on() || !ACI.wake) return;
    var a = ACI.wake(); if (!a) return;
    try {
      var t = a.ctx.currentTime, o = a.ctx.createOscillator(), g = a.ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + s);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + s + 0.12);
      o.connect(g); g.connect(a.bus); o.start(t); o.stop(t + s + 0.15);
    } catch (e) {}
  }

  /* for src/fx/show.js */
  ACI.globe = {
    ready: function () { return on && ok; },
    fly: function (lon, lat) { launch(dir(lon, lat)); },
    hub: function (key) { HUBS.forEach(function (h, i) { if (h.key === key) selectHub(i, true); }); },
    close: function () { if (!card.hidden) closeCard(); }
  };

  /* ---------- pointer + keys ---------- */
  var ptrs = {}, nPtr = 0, drag = null, pinch = 0;
  function local(e) { var r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function radPerPx() { return (dist - 1) * 2 * TF / H / RAD; }
  view.addEventListener('pointerdown', function (e) {
    if (e.button) return;
    var p = local(e);
    if (!(e.pointerId in ptrs)) nPtr++;
    ptrs[e.pointerId] = p;
    if (nPtr === 2) { drag = null; pinch = gap(); return; }
    drag = { id: e.pointerId, x: p[0], y: p[1], moved: 0, t: performance.now(), touch: e.pointerType !== 'mouse' };
  });
  function gap() { var k = Object.keys(ptrs); return Math.hypot(ptrs[k[0]][0] - ptrs[k[1]][0], ptrs[k[0]][1] - ptrs[k[1]][1]); }
  view.addEventListener('pointermove', function (e) {
    /* pressed near the edge and let go outside: no pointerup came back here */
    if (drag && e.pointerType === 'mouse' && !e.buttons) up(e, true);
    var p = local(e);
    if (e.pointerId in ptrs) ptrs[e.pointerId] = p;
    if (nPtr === 2 && pinch) { var g = gap(); if (g > 10) { zoomBy(g / pinch); cam.z = zGoal; pinch = g; } return; }
    if (drag && drag.id === e.pointerId) {
      var dx = p[0] - drag.x, dy = p[1] - drag.y, n = performance.now();
      drag.moved += Math.abs(dx) + Math.abs(dy);
      /* Capture only once it is clearly a drag, so a tap stays a click and a
         vertical swipe is still the page's to scroll. */
      if (drag.moved > 6) {
        if (!drag.cap) { drag.cap = true; touchd(); view.classList.add('drag'); try { view.setPointerCapture(e.pointerId); } catch (x) {} }
        var k = radPerPx(), c = Math.cos(ROLL), s = Math.sin(ROLL), ex = dx * c - dy * s, ey = dy * c + dx * s;
        var dlo = -ex * k / Math.max(0.3, Math.cos(cam.lat * RAD)), dla = ey * k, dt = Math.max(8, n - drag.t) / 1000;
        cam.lon += dlo; cam.lat = clamp(cam.lat + dla, -78, 78);
        vel.lon = vel.lon * 0.6 + dlo / dt * 0.4; vel.lat = vel.lat * 0.6 + dla / dt * 0.4;
        idleAt = n; poke();
        drag.x = p[0]; drag.y = p[1];
      }
      drag.t = n;
      return;
    }
    if (e.pointerType === 'mouse') { ptr = p; hover(); poke(); }
  });
  function up(e, cancel) {
    if (e.pointerId in ptrs) { delete ptrs[e.pointerId]; nPtr--; }
    if (nPtr < 2) pinch = 0;
    if (!drag || drag.id !== e.pointerId) return;
    var d = drag; drag = null; view.classList.remove('drag');
    if (performance.now() - d.t > 90 || rm()) vel.lon = vel.lat = 0; /* held still before letting go */
    vel.lon = clamp(vel.lon, -260, 260); vel.lat = clamp(vel.lat, -120, 120);
    if (!cancel && d.moved <= 6) { vel.lon = vel.lat = 0; tap(local(e), d.touch); }
  }
  view.addEventListener('pointerup', function (e) { up(e); });
  view.addEventListener('pointercancel', function (e) { up(e, true); });
  view.addEventListener('pointerleave', function (e) {
    if (e.pointerType !== 'mouse') return;
    ptr = null; hoverC = -1; hoverV = null; if (tip) tip.hidden = true;
    view.classList.remove('hot'); if (regionEl) regionEl.textContent = REGION0; poke();
  });
  view.addEventListener('wheel', function (e) {
    if (!e.ctrlKey && !e.metaKey) return; /* a bare wheel belongs to the page */
    e.preventDefault(); zoomBy(Math.exp(-clamp(e.deltaY, -60, 60) * 0.008));
  }, { passive: false });
  var pv = [0, 0];
  function hubAt(p, r) {
    for (var i = 0; i < HUBS.length; i++) {
      if (facing(HUBS[i].v) < 0.03) continue;
      proj(HUBS[i].v, pv);
      var dx = p[0] - pv[0], dy = p[1] - pv[1];
      if (dx * dx + dy * dy < r * r || (dx > 0 && dx < 82 && Math.abs(dy) < 11)) return i;
    }
    return -1;
  }
  function tap(p, touch) {
    var i = hubAt(p, touch ? 24 : 15);
    if (i >= 0) { selectHub(i); return; }
    var v = pick(p[0], p[1]);
    if (v) launch(v);
  }
  function hover() {
    if (!ptr || drag) return;
    var i = hubAt(ptr, 15), veh = null, best = 256, v = pick(ptr[0], ptr[1]);
    ROUTES.forEach(function (r) { var d = (r.sx - ptr[0]) * (r.sx - ptr[0]) + (r.sy - ptr[1]) * (r.sy - ptr[1]); if (r.vis && d < best) { best = d; veh = r; } });
    view.classList.toggle('hot', !!v || i >= 0);
    if (v) { cur[0] = v[0]; cur[1] = v[1]; cur[2] = v[2]; }
    hoverC = -1;
    if (v) { var ll = toLL(v); hoverC = countryAt(ll[0], ll[1]); if (coordsEl) coordsEl.textContent = fmtLL(ll[0], ll[1]); }
    setTxt(regionEl, hoverC >= 0 ? 'Region: ' + countries[hoverC].n : v ? 'Region: Open water' : REGION0);
    hoverOn = !!v && i < 0;
    if (!tip) return;
    var key = i >= 0 ? 'h' + i : veh ? veh.id + veh.dir + (veh.dwell > 0) : '';
    if (key !== hoverV) {
      hoverV = key;
      if (i >= 0) tipHtml(HUBS[i].title, 'Status: ' + HUBS[i].status, 'Local: ' + hubTime(HUBS[i]));
      else if (veh) tipHtml(veh.id, veh.dwell > 0 ? 'Docked: ' + HUBS[veh.dir > 0 ? veh.a : veh.b].key : 'En route: ' + HUBS[veh.dir > 0 ? veh.b : veh.a].key);
      else tip.hidden = true;
    }
    if (key) { tip.style.left = (ptr[0] > W - 260 ? ptr[0] - 250 : ptr[0] + 16) + 'px'; tip.style.top = clamp(ptr[1] - 10, 8, H - 90) + 'px'; }
  }
  var hoverOn = false;
  function setTxt(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function tipHtml(a, b, c) {
    tip.textContent = ''; mk('span', 't1', tip, a); mk('span', 't2', tip, b); if (c) mk('span', 't3', tip, c);
    tip.hidden = false;
  }
  view.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var k = e.key, st = 9 / Math.sqrt(cam.z);
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      touchd();
      var dx = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, dy = k === 'ArrowUp' ? 1 : k === 'ArrowDown' ? -1 : 0;
      if (rm()) { cam.lon += dx * st; cam.lat = clamp(cam.lat + dy * st, -78, 78); poke(); }
      else { vel.lon = clamp(vel.lon + dx * st * 5, -130, 130); vel.lat = clamp(vel.lat + dy * st * 4, -90, 90); }
    } else if (k === '+' || k === '=') zoomBy(1.25);
    else if (k === '-' || k === '_') zoomBy(0.8);
    else if (k === 'Enter' || k === ' ') launch(dir(cam.lon, cam.lat));
    else if (k === 'Escape' && !card.hidden) closeCard();
    else return;
    e.preventDefault();
  });
  card.addEventListener('keydown', function (e) { if (e.key === 'Escape') cX.click(); });

  /* ---------- simulation ---------- */
  var osdAt = 0, hovAt = 0;
  function tick(tms) {
    if (!on || !ok || !visible || document.hidden || rm()) { running = enrolled = false; hold(); return false; }
    var raw = last ? tms - last : 16, dt = Math.min(raw / 1000, 0.1), now = performance.now();
    if (last) gov.tick(raw);
    if (gov.beaten() && !GL.force) { retire(); return false; }
    last = tms; T += dt;
    if (now - sunAt > 20000) { sun = sunVec(); sunAt = now; clocks(); }

    if (anim) {
      var k = clamp((now - anim.t0) / anim.ms, 0, 1), e = anim.entry ? 1 - Math.pow(1 - k, 3.4) : k < 0.5 ? 4 * k * k * k : 1 - Math.pow(2 - 2 * k, 3) / 2;
      cam.lon = anim.lon0 + (anim.lon1 - anim.lon0) * e; cam.lat = anim.lat0 + (anim.lat1 - anim.lat0) * e;
      cam.z = (anim.z0 + (anim.z1 - anim.z0) * e) * (1 - anim.dip * Math.sin(PI * e));
      if (anim.entry) reveal = ss(k * 1.35);
      if (k >= 1) {
        if (anim.entry) { ripple(HUBS[HOME].v); }
        anim = null; idleAt = now;
      }
    } else if (flight && !flight.done) {
      /* chase plane: lag the head of the arc, pull back for the long hauls */
      var q = 1 - Math.exp(-dt * 3.2), hd = toLL(M.norm(flight.P)), zf = clamp(1.45 - flight.ang * 0.3, 0.82, 1.35);
      cam.lon += wrap180(hd[0] - cam.lon) * q; cam.lat += (clamp(hd[1] * 0.8, -70, 70) - cam.lat) * q; cam.z += (zf - cam.z) * q; zGoal = cam.z;
    } else {
      if (!drag) {
        cam.lon += vel.lon * dt; cam.lat = clamp(cam.lat + vel.lat * dt, -78, 78);
        var fr = Math.exp(-dt * 2.4); vel.lon *= fr; vel.lat *= fr;
        /* drift resumes once the visitor has let go for a while, and holds
           still under the pointer so a country can actually be read */
        if (entered && now - idleAt > (card.hidden ? 3500 : 15000)) drift += ((ptr ? 0.6 : 3.2) - drift) * Math.min(1, dt); else drift *= Math.exp(-dt * 4);
        cam.lon += drift * dt;
      }
      cam.z += (zGoal - cam.z) * (1 - Math.exp(-dt * 7));
    }
    shiftGoal(1 - Math.exp(-dt * 4));
    if (!entered) cam.lon += 14 * dt;

    if (flight) {
      if (!flight.done) { var fk = clamp((now - flight.t0) / flight.ms, 0, 1); flight.k = fk * fk * (3 - 2 * fk); if (fk >= 1) land(); }
      else if (now - flight.at > 7000) { flight.fade -= dt * 0.8; if (flight.fade <= 0) { flight = null; prosLab.on = 0; lockC = -1; } }
    }
    ROUTES.forEach(function (r) {
      if (r.dwell > 0) { r.dwell -= dt; return; }
      r.t += dt / r.secs * r.dir;
      if (r.t >= 1 || r.t <= 0) { r.t = clamp(r.t, 0, 1); r.dir = -r.dir; r.dwell = 2.5; }
    });
    rips[0].t += dt * 0.55; rips[1].t += dt * 0.55;
    var hc = lockC >= 0 ? lockC : hoverC;
    /* fade out, swap the mask while dark, fade back in */
    if (hc !== hiC) { hiK -= dt * 9; if (hiK <= 0) { hiK = 0; hiC = hc; } } else hiK = Math.min(1, hiK + dt * 7);
    curK += ((ptr && hoverOn && !drag ? 1 : 0) - curK) * Math.min(1, dt * 10);
    if (tms - hovAt > 180) { hovAt = tms; if (ptr) hover(); }
    if (tms - osdAt > 140) { osdAt = tms; if (!ptr) setTxt(coordsEl, fmtLL(cam.lon, cam.lat)); }
    render();
  }
  var drift = 0, ratio = 0;
  function clocks() { HUBS.forEach(function (h) { h.clk.textContent = hubTime(h); h.btn.classList.toggle('day', dot(h.v, sun) > 0); }); }

  /* ---------- draw ---------- */
  var Wm = new Float32Array(16), tA = [0, 0, 0], tB = [0, 0, 0], nPt = 0;
  function solid(mesh, P, fwd, s, col) {
    var u = M.norm(P), z = M.norm(M.cross(fwd, u)), x = M.cross(u, z);
    Wm[0] = x[0] * s; Wm[1] = x[1] * s; Wm[2] = x[2] * s; Wm[4] = u[0] * s; Wm[5] = u[1] * s; Wm[6] = u[2] * s;
    Wm[8] = z[0] * s; Wm[9] = z[1] * s; Wm[10] = z[2] * s; Wm[12] = P[0]; Wm[13] = P[1]; Wm[14] = P[2]; Wm[15] = 1;
    R.solid.set({ W: Wm, col: col }); mesh.draw();
  }
  function pt(p, size, c, core) {
    R.p0[nPt * 4] = p[0]; R.p0[nPt * 4 + 1] = p[1]; R.p0[nPt * 4 + 2] = p[2]; R.p0[nPt * 4 + 3] = size;
    R.p1[nPt * 4] = c[0]; R.p1[nPt * 4 + 1] = c[1]; R.p1[nPt * 4 + 2] = c[2]; R.p1[nPt * 4 + 3] = core; nPt++;
  }
  function along(A, B, ang, lift, t, o, d) {
    arcPt(A, B, ang, lift, t, o);
    var e = 0.004, t0 = Math.min(t, 1 - e); arcPt(A, B, ang, lift, t0, tA); arcPt(A, B, ang, lift, t0 + e, tB);
    d[0] = tB[0] - tA[0]; d[1] = tB[1] - tA[1]; d[2] = tB[2] - tA[2];
  }
  function lab(L, x, y, a) {
    a = a < 0.02 ? 0 : a;
    if (a || L.a) L.el.style.opacity = a.toFixed(2);
    L.a = a;
    if (a) L.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
  }
  function render() {
    if (!ok || gl.isContextLost()) return;
    if (W < 2 || H < 2) return;
    gov.fit(canvas, W, H);
    camera();
    var cw = canvas.width, ch = canvas.height, ps = cw / W, au = ACI.audio ? ACI.audio() : { bass: 0, beat: 0, level: 0 };
    var still = rm(), bass = still ? 0 : au.on ? au.bass * 0.8 + au.beat * 0.25 : au.bass * 0.4;
    if (R.hiFor !== hiC) drawHi(hiC);
    var ph = T / 42 * TAU + 0.35, c0 = Math.cos(ph), s0 = Math.sin(ph), i, r;
    for (i = 0; i < 3; i++) { satG[i] = orbA[i] * c0 + orbB[i] * s0; satP[i] = satG[i] * ORB; satX[i] = orbB[i] * c0 - orbA[i] * s0; }
    var res = [cw, ch], rot = [rips[0].t, rips[1].t].map(function (t) { return t < 1.6 ? Math.pow(1 - t / 1.6, 1.4) * 1.5 : 0; });
    var radius = 1 / Math.tan(Math.asin(1 / (1 + (baseDist() - 1)))) ; /* zoom-1 radius: dots grow as you go in */
    radius = ch * 0.5 / TF / radius;
    var N = Math.round(clamp(PI * radius / (5.9 * Math.max(1, ps * 0.85)), 80, 170));

    R.post.begin(cw, ch);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    R.planet.use().tex('map', 0, R.map).tex('hi', 1, R.hi).set({
      eye: eye, R: bR, U: bU, F: bF, sun: sun, scan: satG, cur: cur, tan2: [TF * W / H, TF], shift: [cam.sx, cam.sy],
      rip0: [rips[0].d[0], rips[0].d[1], rips[0].d[2], rips[0].t * 1.25], rip1: [rips[1].d[0], rips[1].d[1], rips[1].d[2], rips[1].t * 1.25],
      rAmp0: rot[0], rAmp1: rot[1], T: T, px: 2 * TF / ch, N: N, reveal: reveal, hiK: hiK, curK: curK, scanK: reveal, bass: bass, lonv: cam.lon * RAD % (TAU * 40), texel: R.texel
    });
    GL.quad(gl);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    /* stars only ever sit on empty sky: the planet already painted over them,
       so mask by the same ray test rather than a depth prepass */
    starMask(true);
    R.star.use().set({ VP: VP, ps: ps, T: T }); R.mStar.draw(gl.POINTS);
    starMask(false);

    R.dial.use().set({ VP: VP, eye: eye, sun: sun, k: reveal * 0.8 }); R.mDial.draw(gl.TRIANGLE_STRIP);
    R.cone.use().set({ VP: VP, eye: eye, S: satP, G: satG, T: T }); R.mCone.draw(gl.TRIANGLE_STRIP);

    R.rib.use().set({ VP: VP, eye: eye, res: res, T: T });
    var glow = reveal * (1 + bass * 0.5);
    R.rib.set({ ring: 1, A: orbA, B: orbB, lift: ORB, ang: 1, w: 3 * ps, col: [0.75, 0.6, 1], k: 0.5 * reveal, dash: 90, flow: 0, prog: 2, fade: 1, hot: 0 });
    R.mRib.draw(gl.TRIANGLE_STRIP);
    for (i = 0; i < ROUTES.length; i++) {
      r = ROUTES[i];
      R.rib.set({ ring: 0, A: r.A, B: r.B, ang: r.ang, lift: r.lift, w: (r.sea ? 5 : 6.5) * ps, col: r.col, k: glow, dash: r.sea ? r.ang * 26 : 0, flow: r.sea ? 0.06 : 0.17 });
      R.mRib.draw(gl.TRIANGLE_STRIP);
    }
    if (flight) {
      R.rib.set({ A: flight.A, B: flight.B, ang: flight.ang, lift: flight.lift, w: 10 * ps, col: [1, 0.25, 0.95], k: 1.25, dash: 0, flow: 0.4, prog: flight.done ? 2 : flight.k, fade: flight.fade, hot: 1 });
      R.mRib.draw(gl.TRIANGLE_STRIP);
    }

    /* beacons: hubs first, then the last few places somebody asked for */
    var n = 0;
    function beacon(v, h, c, p) { R.i0.set([v[0], v[1], v[2], h], n * 4); R.i1.set([c[0], c[1], c[2], p], n * 4); n++; }
    for (i = 0; i < HUBS.length; i++) beacon(HUBS[i].v, (0.16 + (i === sel ? 0.12 : 0) + bass * 0.10) * reveal, i === sel ? [1, 0.75, 0.15] : [1, 0.1, 0.95], i * 0.14);
    for (i = 0; i < pins.length; i++) beacon(pins[i], 0.13, [0.1, 0.9, 1], i * 0.21);
    R.mBeam.update('i0', R.i0); R.mBeam.update('i1', R.i1); R.mPing.update('i0', R.i0); R.mPing.update('i1', R.i1);
    R.beam.use().set({ VP: VP, eye: eye, res: res, w: 8 * ps }); R.mBeam.draw(gl.TRIANGLE_STRIP, n);
    R.ping.use().set({ VP: VP, eye: eye, T: T }); R.mPing.draw(gl.TRIANGLE_STRIP, n);

    /* craft */
    nPt = 0;
    var sz = 0.036 / Math.pow(cam.z, 0.45) * (coarseLayout ? 1.35 : 1), fw = [0, 0, 0];
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    R.solid.use().set({ VP: VP, eye: eye, sun: sun });
    if (reveal > 0.8) for (i = 0; i < ROUTES.length; i++) {
      r = ROUTES[i];
      along(r.A, r.B, r.ang, r.lift, r.t, r.P, fw);
      if (r.dir < 0) { fw[0] = -fw[0]; fw[1] = -fw[1]; fw[2] = -fw[2]; }
      solid(r.sea ? R.boat : R.plane, r.P, fw, sz * (r.sea ? 0.85 : 1), r.sea ? [1.15, 0.85, 0.2] : [1, 1.05, 1.15]);
      pt(r.P, r.sea ? 26 : 30, r.sea ? [0.8, 0.35, 0.1] : [0.1, 0.6, 0.9], 0);
      proj(r.P, pv); r.sx = pv[0]; r.sy = pv[1]; r.vis = facing(r.P) > 0.02 ? 1 : 0;
    }
    if (flight && !flight.done) {
      along(flight.A, flight.B, flight.ang, flight.lift, flight.k, flight.P, fw);
      solid(R.plane, flight.P, fw, sz * 1.35, [1.2, 1.1, 1.25]);
      pt(flight.P, 58, [1, 0.2, 0.9], 0.5);
    }
    if (reveal > 0.5) { solid(R.sat, satP, satX, 0.055, [0.85, 1, 1.15]); pt(satP, 34, [0.25, 0.7, 1], 0.35 + 0.35 * (still ? 1 : Math.pow(0.5 + 0.5 * Math.sin(T * 4), 6))); }
    for (i = 0; i < HUBS.length; i++) pt([HUBS[i].v[0] * 1.004, HUBS[i].v[1] * 1.004, HUBS[i].v[2] * 1.004], 20 * reveal, i === sel ? [1, 0.6, 0.1] : [1, 0.1, 0.9], 1.4);
    for (i = 0; i < pins.length; i++) pt([pins[i][0] * 1.004, pins[i][1] * 1.004, pins[i][2] * 1.004], 18, [0, 0.8, 1], 1.4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
    R.mPt.update('i0', R.p0); R.mPt.update('i1', R.p1);
    R.pt.use().set({ VP: VP, eye: eye, ps: ps }); R.mPt.draw(gl.POINTS, undefined, nPt);

    R.post.end({ bloom: 0.42 + bass * 0.12, thresh: 0.85, aberr: 0.0035, vig: 0.35, grain: 0.02, scan: 0.05, t: still ? 1 : T });

    /* labels */
    for (i = 0; i < HUBS.length; i++) {
      proj(HUBS[i].v, pv); lab(HUBS[i], pv[0] + 11, pv[1] - 8, ss((facing(HUBS[i].v) - 0.04) * 9) * ss((reveal - 0.8) * 6));
    }
    for (i = 0; i < GEO.length; i++) {
      proj(GEO[i].v, pv); var hw = GEO[i].hw || (GEO[i].hw = GEO[i].el.textContent.length * 5.6);
      lab(GEO[i], pv[0] - hw, pv[1] - 9, ss((facing(GEO[i].v) - 0.32) * 4) * 0.8 * ss((reveal - 0.8) * 6) * (flight || sel >= 0 ? 0 : 1));
    }
    proj(prosLab.v, pv); lab(prosLab, pv[0] + 14, pv[1] - 12, prosLab.on && flight ? ss((facing(prosLab.v) - 0.02) * 9) * clamp(flight.fade, 0, 1) : 0);
  }
  /* Stars are points at infinity; a stencil-free way to keep them off the
     planet is to draw them at far depth against a depth-only disc. */
  function starMask(b) {
    if (b) {
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(false, false, false, false);
      maskProg().use().set({ eye: eye, R: bR, U: bU, F: bF, tan2: [TF * W / H, TF], shift: [cam.sx, cam.sy] });
      gl.depthFunc(gl.ALWAYS); GL.quad(gl); gl.depthFunc(gl.LESS);
      gl.colorMask(true, true, true, true); gl.depthMask(false);
    } else { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); }
  }
  function maskProg() {
    return R.mask || (R.mask = GL.prog(gl, MASK_VS, MASK_FS));
  }

  /* ---------- lifecycle ---------- */
  function enter() {
    if (entered || !on || !ok) return;
    entered = true;
    var s = standoff(HUBS[HOME].v);
    if (rm()) { cam.lon = s[0]; cam.lat = s[1]; settle(); return; }
    cam.lon = s[0] - 1010; cam.lat = -8; cam.z = 0.55;
    anim = { entry: 1, t0: performance.now(), ms: 4200, lon0: cam.lon, lat0: -8, z0: 0.55, lon1: s[0], lat1: s[1], z1: 1, dip: 0 };
    zGoal = 1;
  }
  var home0 = standoff(HUBS[HOME].v); cam.lon = home0[0]; cam.lat = home0[1];

  function mount() {
    if (stage.parentNode) return;
    var wrap = frame.parentNode;
    frame.insertBefore(stage, svg.nextSibling);
    wrap.parentNode.insertBefore(bar, wrap);
    if (want()) show(true); else show(false);
    if (dead) return;
    try {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          visible = e.isIntersecting;
          ratio = e.intersectionRatio;
          wakeLoop(); rest();
        });
      }, { threshold: [0, 0.3] }).observe(frame);
      new ResizeObserver(function () { if (!on) return; measure(); if (rm() || !running) { try { render(); } catch (e) {} rest(); } }).observe(view);
    } catch (e) { visible = true; ratio = 1; wakeLoop(); }
    document.addEventListener('visibilitychange', wakeLoop);
    ACI.on('fx', wakeLoop);
  }
  /* Rasterising a world and compiling its shaders is real work. The section
     sits one screen down, so "on approach" is already true at load: wait for
     the cold open to finish, then prepare in slices with the flat map up. */
  function warm() {
    if (!want() || !open()) { steady(mount); return; }
    var jobs = [buildCountries, function () { worldCv = rasterWorld(2048, 1024); }];
    (function next() {
      var j = jobs.shift();
      if (j) idle(function () { try { j(); } catch (e) {} next(); });
      else GL.warm(gl, GL.POST.concat([[GL.QUAD_VS, SPLIT_FS], [GL.QUAD_VS, BLUR_FS], [GL.QUAD_VS, PLANET], [RIB_VS, RIB_FS], [DIAL_VS, DIAL_FS], [BEAM_VS, BEAM_FS],
        [PING_VS, PING_FS], [PT_VS, PT_FS], [STAR_VS, STAR_FS], [MESH_VS, MESH_FS], [CONE_VS, CONE_FS], [MASK_VS, MASK_FS]]), function () { idle(function () { steady(mount); }); });
    })();
  }
  /* The globe stands taller than the map. Somebody already reading further down
     (a #channel link, a restored page) must not have the page slide under them,
     and the browser's own scroll anchoring does not catch this one. */
  function steady(fn) {
    var next = document.getElementById('ethos'), was = next ? next.getBoundingClientRect().top : 1e9;
    fn();
    if (was > innerHeight * 0.5) return;
    var d = next.getBoundingClientRect().top - was;
    if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
  }
  function idle(fn) { if (window.requestIdleCallback) requestIdleCallback(function () { fn(); }, { timeout: 400 }); else setTimeout(fn, 60); }
  function afterCurtain(fn) {
    var b = document.getElementById('boot'), went = false;
    if (!b || b.classList.contains('out')) { fn(); return; }
    ACI.on('boot', function () { if (!went) { went = true; setTimeout(fn, 500); } });
  }
  try {
    var near = new IntersectionObserver(function (es) {
      if (!es.some(function (e) { return e.isIntersecting; })) return;
      near.disconnect();
      /* One screen down counts as near from the first frame, so this used to
         start under the hero as it landed. It waits for the first scroll or
         three quiet seconds, whichever comes first, and never runs in a page
         that is only being prerendered. */
      afterCurtain(function () { GL.live(function () {
        var went = false, go = function () { if (went) return; went = true; removeEventListener('scroll', go); warm(); };
        if (window.scrollY > 40) { go(); return; } /* already on the way down, or arrived there */
        addEventListener('scroll', go, { passive: true }); setTimeout(go, 3000);
      }); });
    }, { rootMargin: GL.NEAR });
    near.observe(document.getElementById('fleet') || frame);
  } catch (e) { afterCurtain(warm); }
})();
