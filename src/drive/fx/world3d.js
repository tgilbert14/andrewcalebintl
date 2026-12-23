/* ============================================================
   ACI.B3D — "THE LONG WAY WEST", shot on location.
   One continuous road, six places, one car, one camera, no cuts.

   The trick that makes scroll, idle rolling and deep links agree:
   a prop is owned by a DISTANCE slot (hash of its index), and what
   the slot becomes depends on its journey time, z = T + ds / KM.
   Nothing is remembered between frames, so any (T, distance) always
   draws the same place, forwards or backwards.

   Every position is expressed as (u, h, ds): metres right of the
   centre line, metres above the road, metres ahead of the car. The
   road bend is applied in the vertex shader, so the same h negated
   is a mirror that follows hills and curves. That one sign is the
   whole wet-asphalt reflection pass.

   Shaders are template strings: anything with WebGL2 has them.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {}, GL = ACI.GL;
  if (!GL) return;
  var M = GL.m4, KM = 600; /* metres of road per track of tape */
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var smooth = function (x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  var mix = function (a, b, k) { return a + (b - a) * k; };
  /* presence envelope over journey time */
  var env = function (z, a, b, c, d) {
    if (z <= a || z >= d) return 0;
    return z < b ? smooth((z - a) / (b - a)) : (z > c ? smooth((d - z) / (d - c)) : 1);
  };
  /* slot hash: integer in, 0..1 out, identical on every machine */
  var rnd = function (i, k) {
    var t = Math.imul((i | 0) + 0x6D2B79F5 | 0, 1597334677) ^ Math.imul((k | 0) + 977, 3812015801 | 0);
    t = Math.imul(t ^ t >>> 15, 1 | t); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };

  /* ---------- the road itself (shared maths, JS + GLSL) ---------- */
  var K1 = 0.010134, K2 = 0.023271, K3 = 0.01309, K4 = 0.03307;
  var ph = [0, 0, 0, 0], amp = [1, 1];
  function rcx(s) { return amp[0] * (30 * (Math.sin(ph[0] + K1 * s) - Math.sin(ph[0])) + 8 * (Math.sin(ph[1] + K2 * s) - Math.sin(ph[1]))); }
  function rcy(s) { return amp[1] * (4.5 * (Math.sin(ph[2] + K3 * s) - Math.sin(ph[2])) + 1.1 * (Math.sin(ph[3] + K4 * s) - Math.sin(ph[3]))); }
  function rsx(s) { return amp[0] * (30 * K1 * Math.cos(ph[0] + K1 * s) + 8 * K2 * Math.cos(ph[1] + K2 * s)); }
  function rsy(s) { return amp[1] * (4.5 * K3 * Math.cos(ph[2] + K3 * s) + 1.1 * K4 * Math.cos(ph[3] + K4 * s)); }
  /* o: an array the caller owns, so a frame's worth of these leaves nothing behind */
  function roadP(u, h, s, o) {
    var k = rsx(s), l = 1 / Math.sqrt(1 + k * k);
    o[0] = rcx(s) + u * l; o[1] = rcy(s) + h; o[2] = -s + u * k * l;
    return o;
  }

  var VCOM = `
uniform mat4 uVP;uniform vec3 uCam;uniform vec4 uPh;uniform vec2 uAmp;uniform float uT,uD,uTime,uMir,uFold;
vec3 rc(float s){return vec3(uAmp.x*(30.*(sin(uPh.x+.010134*s)-sin(uPh.x))+8.*(sin(uPh.y+.023271*s)-sin(uPh.y))),
 uAmp.y*(4.5*(sin(uPh.z+.01309*s)-sin(uPh.z))+1.1*(sin(uPh.w+.03307*s)-sin(uPh.w))),-s);}
float rs(float s){return uAmp.x*(.30402*cos(uPh.x+.010134*s)+.186168*cos(uPh.y+.023271*s));}
/* off the map the world is a sheet of paper: past the first hundred metres
   it leaves the ground and rolls up over you. h stands on the paper. */
vec3 fold(vec3 p,float gy,float s){float d=-p.z-110.;if(uFold<.0005||d<=0.)return p;
 float R=235./uFold,m=min(d/R,2.6),c=cos(m),n=sin(m),i=sin(m*.5),h=p.y-gy,e=d-m*R;
 return vec3(p.x,gy+R*2.*i*i+h*c+e*n,-110.-R*n+h*n-e*c);}
vec3 roadP(float u,float h,float s){vec3 c=rc(s);float k=rs(s),l=1./sqrt(1.+k*k);return fold(vec3(c.x+u*l,c.y+h,c.z+u*k*l),c.y,s);}
`;
  /* Sky is a function of direction, not a texture: fog, paint, water and
     asphalt all ask the same question, which is why the light agrees. */
  var FSKY = `
uniform vec3 uS[5];uniform float uSt[5];uniform vec4 uGlow,uSun,uMoon;uniform vec3 uCam;uniform float uFog,uT,uD,uTime,uBeat;
float dawn(){return smoothstep(5.,5.6,uT);}
vec3 skyG(float e){float t=1.-pow(clamp(e*1.5,0.,1.),.6);
 vec3 c=mix(uS[0],uS[1],smoothstep(uSt[0],uSt[1],t));c=mix(c,uS[2],smoothstep(uSt[1],uSt[2],t));
 c=mix(c,uS[3],smoothstep(uSt[2],uSt[3],t));return mix(c,uS[4],smoothstep(uSt[3],uSt[4],t));}
/* at dusk and dawn the sky behind you is already (or still) night */
vec3 skyB(vec3 d){float q=d.z/max(length(d.xz),.001),f=max(-q,0.);
 float b=smoothstep(-.35,.9,q)*smoothstep(.34,.52,uGlow.r);
 return skyG(max(d.y,0.)*(1.-b*.3)+b*.17)*(1.-b*.35)+uGlow.rgb*f*f*f*exp(-abs(d.y)*uGlow.w);}
/* q: position on the disc in radii; the slats are the house sun's own */
vec4 sunD(vec3 d,float soft){if(d.z>-.05||uSun.z<.01)return vec4(0.);
 vec2 q=(d.xy/-d.z-vec2(0.,uSun.x))/uSun.y;float r=length(q),aa=max(fwidth(q.y)*1.2,soft);
 float a=1.-smoothstep(1.-aa,1.+aa,r);
 float y=q.y;vec3 c=mix(vec3(1.,.05,.46),vec3(1.,.27,.16),smoothstep(-.9,-.15,y));
 c=mix(c,vec3(1.,.62,.04),smoothstep(-.25,.4,y));c=mix(c,vec3(1.,.88,.36),smoothstep(.35,1.,y));
 /* first light is gold, and hotter than the paper it is printed on */
 c=mix(c,vec3(1.,.8,.4),dawn()*.45)*(1.+.5*dawn());
 float s=0.;
 s=max(s,smoothstep(-.14-aa,-.14+aa,y)*(1.-smoothstep(-.08-aa,-.08+aa,y)));
 s=max(s,smoothstep(-.38-aa,-.38+aa,y)*(1.-smoothstep(-.29-aa,-.29+aa,y)));
 s=max(s,smoothstep(-.63-aa,-.63+aa,y)*(1.-smoothstep(-.51-aa,-.51+aa,y)));
 s=max(s,smoothstep(-.88-aa,-.88+aa,y)*(1.-smoothstep(-.74-aa,-.74+aa,y)));
 return vec4(c*.98,a*(1.-s*(1.-soft))*uSun.z);}
vec3 fogK(vec3 c,vec3 wp,float k){vec3 v=wp-uCam;float l=length(v)*k;float f=1.-exp(-pow(l*uFog,1.5));
 return mix(c,skyB(normalize(vec3(v.x,max(v.y,0.)*.7,v.z))),f);}
vec3 fogM(vec3 c,vec3 wp){return fogK(c,wp,1.);}
float zb(float z,float a,float b){return smoothstep(a-b,a+b,z);}
/* off the map nothing is inked until the car is nearly there: the lattice
   prints in from the horizon toward you as TRK 04 ends. Until then that
   land is only rock under the moon, so the coast keeps its own palette. */
float gink(float s){return smoothstep(-70.,70.,s-mix(940.,-900.,smoothstep(3.9,4.16,uT)));}
vec3 lampC(float z,float k){vec3 c=mix(vec3(1.,.5,.42),mix(vec3(.1,.75,1.),vec3(1.,.12,.75),k),zb(z,1.,.12));return mix(c,vec3(1.,.5,.13),zb(z,2.,.1));}
`;

  var FNOISE = GL.NOISE;

  /* ---------- shaders ---------- */
  var S = {};
  S.skyV = `uniform vec4 uRay;uniform vec3 uR,uU,uF;out vec3 d;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;d=uF+uR*(p.x-uRay.z)*uRay.x+uU*(p.y-uRay.w)*uRay.y;gl_Position=vec4(p,.99999,1.);}`;
  S.skyF = FNOISE + FSKY + `in vec3 d;out vec4 o;uniform vec2 uCloud;uniform vec3 uBolt;uniform float uHaze;
void main(){vec3 v=normalize(d);vec3 c=skyB(v);
 float e=max(v.y,0.);
 if(uCloud.x>.01&&v.y>-.02){
  /* long wind-combed bars: noise squeezed flat toward the horizon */
  vec2 q=vec2(atan(v.x,-v.z)*2.2+uTime*.004,e*15.);
  float n=fbm(q+vec2(0.,fbm(q*.6)*1.2));float b=smoothstep(.46,.78,n)*smoothstep(.0,.06,e)*(1.-smoothstep(.22,.6,e))*uCloud.x;
  vec3 lit=mix(skyG(max(e-.16,0.))*1.25+vec3(.16,0.,.1),uS[1]*.8,uCloud.y);
  c=mix(c,lit,b*.75);}
 if(uMoon.w>.01){float m=dot(v,uMoon.xyz);float a=acos(clamp(m,-1.,1.))/.042;
  vec2 q=vec2(dot(v,normalize(cross(vec3(0,1,0),uMoon.xyz))),v.y-uMoon.y)/.042;
  float cr=1.-.34*smoothstep(.42,.62,vnoise(q*1.5+9.))-.12*vnoise(q*5.);
  c+=uMoon.w*(vec3(.90,.88,1.)*1.02*cr*(1.-smoothstep(.95,1.03,a))+vec3(.42,.28,.85)*.5*exp(-a*.28)+vec3(.5,.45,.9)*.35*exp(-a*1.1)*step(1.,a));}
 /* a storm two counties away lights its own cloud and nothing else */
 if(uBolt.z>.004){vec2 q=vec2(dot(normalize(v.xz),uBolt.xy),v.y-.16);float k=exp(-(1.-q.x)*26.-q.y*q.y*26.);c+=vec3(.52,.42,1.)*k*uBolt.z*(.35+.9*vnoise(vec2(q.x*160.,v.y*15.)))*.62;}
 /* hot air over cold ground: only the foot of the sun will not hold still.
    The rest of the limb is a clean circle (it used to wobble all the way
    round, which read as a lemon) */
 vec3 hv=v;if(uHaze>.01)hv.x+=uHaze*(vnoise(vec2(v.x*7.,v.y*70.-uTime*1.7))-.5)*.012*smoothstep(uSun.x-.2*uSun.y,uSun.x-.9*uSun.y,v.y/max(-v.z,.05));
 vec4 s=sunD(hv,0.);
 if(uSun.z>.01){vec2 q=(v.xy/max(-v.z,.05)-vec2(0.,uSun.x))/uSun.y;float r=length(q),dw=dawn();
  c+=uSun.z*step(0.,-v.z)*(mix(vec3(1.,.16,.42),vec3(1.,.5,.2),dw)*.42*exp(-max(r-1.,0.)*1.9)+mix(vec3(1.,.45,.16),vec3(1.,.8,.4),dw)*(.3+.3*dw)*exp(-max(r-1.,0.)*7.));}
 c=mix(c,s.rgb,s.a);
 o=vec4(c,1.);}`;

  /* GROUND: one lattice snapped to world metres (so peaks never swim),
     reinterpreted per zone: bay, city block, light carpet, ocean, cliff,
     wireframe. */
  S.gndV = VCOM + FNOISE + `in vec2 aP;uniform float uRow,uSea;out vec3 w;out vec4 k;
float zb(float z,float a,float b){return smoothstep(a-b,a+b,z);}
void main(){float col=aP.x,a=abs(col);float u=col*14.;if(a>38.)u=sign(col)*(532.+pow(a-38.,2.2)*60.);
 float row=aP.y+uRow;float s=row*14.-mod(uD,14.);float ws=uD+s,z=uT+s/600.;
 vec3 c=rc(s);float au=abs(u);
 float cau=1.-zb(z,.92,.1),city=zb(z,.92,.1)*(1.-zb(z,2.,.08)),exw=zb(z,2.,.08)*(1.-zb(z,2.98,.06)),coast=zb(z,2.98,.06)*(1.-zb(z,4.12,.2)),grid=zb(z,4.12,.2);
 float n=vnoise(vec2(u,ws)*.011+3.),n2=vnoise(vec2(u,ws)*.031+9.);
 float ridge=(1.-abs(n*2.-1.))*.75+n2*.35;
 float mt=smoothstep(30.,230.,au);
 float hg=mt*pow(ridge,1.7)*165.*(1.-.45*smoothstep(400.,900.,au))+n2*2.*smoothstep(14.,40.,au)-.35;
 float land=smoothstep(13.,64.,u);float hc=u>0.?land*(14.+ridge*52.)+smoothstep(13.,20.,u)*n2*3.-.4:0.;
 float y=cau*uSea+city*(c.y-.12)+exw*(c.y-15.)+coast*(u>0.?c.y+hc:uSea)+grid*(c.y+hg);
 w=fold(vec3(c.x+u,y,c.z),c.y,s);k=vec4(u,ws,z,s);gl_Position=uVP*vec4(w,1.);}`;
  S.gndF = FNOISE + FSKY + `in vec3 w;in vec4 k;out vec4 o;uniform sampler2D uRef;uniform vec2 uRes;uniform float uBlur,uBio;
vec3 water(vec3 v,float dist){
 float ft=1./(1.+dist*.012);vec2 p=w.xz+vec2(0.,-uD);
 vec2 a=p*vec2(.32,.5)+vec2(uTime*.35,uTime*.22),b=p*vec2(1.1,1.5)-vec2(uTime*.6,-uTime*.4);
 float n0=vnoise(a),n1=vnoise(b);
 vec2 g=vec2(vnoise(a+vec2(.35,0.))-n0,vnoise(a+vec2(0.,.35))-n0)*1.3+vec2(vnoise(b+vec2(.4,0.))-n1,vnoise(b+vec2(0.,.4))-n1)*.7;
 vec3 n=normalize(vec3(g.x*ft*.55,1.,g.y*ft*.55));vec3 r=reflect(v,n);r.y=abs(r.y);
 float F=.05+.95*pow(1.-max(dot(-v,n),0.),4.);
 vec3 c=mix(vec3(.018,.008,.06),skyB(r),F*.92);
 vec2 uv=gl_FragCoord.xy/uRes+vec2(g.x*.05,abs(g.y)*.09)*(.4+ft);
 vec4 q=texture(uRef,uv)*.5+texture(uRef,uv+vec2(g.y*.02,.018))*.3+texture(uRef,uv+vec2(-g.x*.02,.04))*.2;
 c=mix(c,q.rgb*1.1,q.a*min(1.,F+.3));
 if(uMoon.w>.01){
  /* the glitter path: a wide lobe broken into coins by a fast hash,
     so far water sparkles instead of smearing into one white bar */
  vec3 h=normalize(uMoon.xyz-v);vec3 fl=normalize(vec3(r.x,0.,r.z)),ml=normalize(vec3(uMoon.x,0.,uMoon.z));
  float az=max(dot(normalize(vec3(v.x,0.,v.z)),ml),0.);float lane=pow(az,90.)+.35*pow(az,14.);
  float sp=vnoise(p*vec2(.9,.9)*(.35+ft)+uTime*vec2(1.3,.9))*vnoise(p*vec2(.33,1.7)*(.3+ft)-uTime*vec2(.8,.5));
  c+=uMoon.w*vec3(.8,.78,1.)*lane*(smoothstep(.3,.62,sp)*1.9+.12);}
 return c;}
void main(){float u=k.x,s=k.y,z=k.z;vec3 v=w-uCam;float dist=length(v);v/=dist;
 float au=abs(u),city=zb(z,.92,.1)*(1.-zb(z,2.,.08)),exw=zb(z,2.,.08)*(1.-zb(z,2.98,.06)),grid=zb(z,4.12,.2),coast=zb(z,2.98,.06)*(1.-grid),cau=1.-zb(z,.92,.1);
 /* gz: lattice that has been inked; rk: land that is still only rock */
 float gi=gink(k.w),gz=grid*gi,rk=(u>=0.?coast:0.)+grid*(1.-gi);
 vec3 c=vec3(0.);float wt=cau+(u<0.?coast:0.);
 if(wt>.01)c+=water(v,dist)*wt;
 /* the plankton answers anything that moves: long sets rolling in */
 if(uBio>.01&&u<-9.){float wob=vnoise(vec2(u*.02,s*.016))*9.+vnoise(vec2(u*.07,s*.06))*2.2;float ph=(u*.052-uTime*.26+wob*.55);float f=fract(ph),nr=vnoise(vec2(s*.05,floor(ph)*3.7)),fo=vnoise(vec2(u*.5+uTime*.4,s*.35))*vnoise(vec2(u*1.3,s*1.1-uTime*.5));
  float cr=smoothstep(.80,.97,f)*smoothstep(1.,.985,f)+smoothstep(.45,.95,f)*fo*1.1;float fd=smoothstep(-330.,-60.,u)*exp(-dist*.0032);
  c+=uBio*fd*vec3(.02,.62,1.)*cr*smoothstep(.22,.55,nr)*2.6;}
 if(city>.01){vec2 uv=gl_FragCoord.xy/uRes;float n=vnoise(vec2(u*.7,s*.7));
  vec4 q=texture(uRef,uv+vec2(n-.5,n*.4)*.03);c+=city*(vec3(.03,.012,.06)+q.rgb*q.a*.42);}
 if(exw>.01){vec2 q=vec2(u,s)/9.;vec2 i=floor(q),f=fract(q)-.5;float h=hash2(i);float fw=fwidth(q.x)+fwidth(q.y);
  float pt=smoothstep(.2+fw*.5,.0,length(f-(vec2(hash2(i+3.),hash2(i+7.))-.5)*.6))*step(.62,h);
  pt=mix(pt,.05,smoothstep(.5,1.6,fw));
  vec3 lc=h<.76?vec3(1.,.5,.16):(h<.88?vec3(1.,.2,.7):vec3(.3,.8,1.));
  float st=smoothstep(.06+fw,.0,abs(fract(q.x/5.)-.5)*5.)+smoothstep(.06+fw,.0,abs(fract(q.y/6.)-.5)*6.);
  c+=exw*(vec3(.03,.008,.05)+lc*pt*1.5+vec3(1.,.36,.12)*min(st,1.)*.28);}
 if(rk>.01){vec3 n=normalize(cross(dFdx(w),dFdy(w)));if(n.y<0.)n=-n;float r=vnoise(vec2(u,s)*.4)*.5+.5;
  float m=max(dot(n,uMoon.xyz),0.);c+=rk*r*(vec3(.022,.022,.06)+vec3(.24,.3,.56)*m*uMoon.w);}
 if(gz>.01){
  vec3 n=normalize(cross(dFdx(w),dFdy(w)));if(n.y<0.)n=-n;
  vec2 q=vec2(u,s)/14.;vec2 fw=fwidth(q);vec2 g=abs(fract(q-.5)-.5);
  vec2 l=(1.-smoothstep(fw*.6+.006,fw*1.4+.012,g))*clamp(.22/fw,0.,1.);
  vec2 gl=exp(-g*13.)*clamp(.3/fw,0.,1.);float L=max(l.x,l.y),G=max(gl.x,gl.y);
  float up=smoothstep(4.,95.,w.y);
  float dw=dawn();
  /* three inks, so off the map is not one magenta: pink on the floor,
     violet up the slopes, and the crests drawn in the cyan of the road's edge */
  vec3 lc=mix(vec3(1.,.08,.86),vec3(.36,.18,1.),up*.9);lc=mix(lc,vec3(.1,.78,1.),smoothstep(70.,150.,w.y)*.55);lc=mix(lc,vec3(0.,.85,1.),(1.-smoothstep(10.,34.,au))*.35);
  /* by first light the wire is gilt, not neon */
  lc=mix(lc,vec3(1.,.6,.24),dw*.6);
  vec3 b=mix(vec3(.012,.002,.035),vec3(.03,.006,.075),n.y*.6);
  /* facets that face the sun catch it: the only solid light out here */
  b+=uSun.z*mix(vec3(1.,.2,.34),vec3(1.,.56,.2),dw)*max(dot(n,normalize(vec3(0.,uSun.x+.12,-1.))),0.)*mix(.34,.55,dw);
  /* a carrier pulse runs outward through the lattice with the record */
  float pu=pow(.5+.5*sin(s*.045-uTime*2.2+au*.02),10.);
  c+=gz*(b+lc*(L*(1.05+pu*.9+uBeat*.35)+G*(.16+.1*uBeat)));}
 /* the seam between rock and wire: a few sparks, only where the ink is wet */
 float edge=4.*grid*(1.-grid);c+=vec3(1.,.1,.8)*edge*gi*(1.-gi*.6)*step(.72,vnoise(vec2(u*.3,s*.3)))*.9;
 o=vec4(fogM(c,w),1.);}`;

  /* ROAD: lane paint, puddles, planar reflections, every light that
     touches it. Lamp pools are analytic (same 36 m pitch as the posts). */
  S.roadV = VCOM + `in vec3 aP;uniform float uDs0,uDs1;out vec3 w;out vec4 k;
void main(){float t=aP.y;float s=t<0.?-uDs0*t*t:uDs1*t*t;w=roadP(aP.x,aP.z,s);k=vec4(aP.x,uD+s,uT+s/600.,s);gl_Position=uVP*vec4(w,1.);}`;
  S.roadF = FNOISE + FSKY + `in vec3 w;in vec4 k;out vec4 o;uniform sampler2D uRef;uniform vec2 uRes;uniform vec4 uCar;uniform float uBlur,uHead,uTunnel;uniform vec4 uSpot;uniform vec3 uSpotC;
float ln(float x,float c,float hw,float fw){return 1.-smoothstep(hw,hw+fw,abs(x-c));}
void main(){float u=k.x,s=k.y,z=k.z,ds=k.w;vec3 v=w-uCam;float dist=length(v);v/=dist;float au=abs(u),fu=fwidth(u)+.001,fs=fwidth(s)+.001;
 float grid=zb(z,4.12,.2)*gink(ds),city=zb(z,.92,.1)*(1.-zb(z,2.,.08)),exw=zb(z,2.,.08)*(1.-zb(z,2.98,.06)),coast=zb(z,2.98,.06)*(1.-grid);
 float nr=1./(1.+fs*4.);float gn=vnoise(vec2(u,s)*7.)*nr;
 float pud=smoothstep(.42,.68,vnoise(vec2(u*.42,s*.13))*.75+vnoise(vec2(u*1.3,s*.6))*.25);
 float wet=.34+.66*city-.06*exw+.22*grid;
 vec3 c=vec3(.03,.017,.055)*(.75+gn*.7);
 /* moonlight is the key on the coast: the tarmac has a grain again */
 c+=uMoon.w*vec3(.026,.03,.052)*(.5+gn);
 float sh=smoothstep(8.1,8.5,au);c=mix(c,mix(vec3(.05,.022,.07),vec3(.075,.03,.09),city)*(.7+gn*.6),sh*(1.-grid));
 /* paint */
 float asp=(1.-sh)*(1.-grid);
 float dash=mix(smoothstep(0.,fs/12.+.01,abs(fract(s/12.)-.5)-.29),.42,max(uBlur*.8,smoothstep(2.,8.,fs)));
 float yl=ln(u,-.17,.06,fu)+ln(u,.17,.06,fu);float wh=(ln(au,3.65,.065,fu))*dash+ln(au,7.6,.075,fu);
 vec3 pc=(vec3(1.,.66,.1)*yl*.62+vec3(.86,.84,1.)*wh*.55)*(.6+.4*gn)*clamp(.16/fu,.12,1.);
 c+=pc*asp;
 /* cat's eyes: sparks between the lanes that answer the headlights */
 float ey=smoothstep(.2,.0,length(vec2(au-3.65,(fract(s/12.)-.0)*12.-.2)))*asp;c+=vec3(1.,.75,.4)*ey;
 /* pools under the lamps */
 float side=u<0.?0.:1.;float ls=abs(mod(s+18.,36.)-18.);float la=mod(floor((s+18.)/36.)+side,2.);
 float pool=exp(-pow((au-5.6)/4.2,2.)-ls*ls/mix(95.,220.,uBlur));float lz=(1.-zb(z,2.95,.05))*(1.-uTunnel);
 vec3 lc=lampC(z,la);c+=(min(c,.1)*5.+.035)*lc*pool*lz*(1.+.5*exw);
 /* the car's own light */
 vec2 q=vec2(u-uCar.x,ds-uCar.y);float fw=q.y-2.2;
 float hl=uHead*smoothstep(0.,3.,fw)*exp(-fw*.045)*(exp(-pow((q.x-.62)/(.55+fw*.13),2.))+exp(-pow((q.x+.62)/(.55+fw*.13),2.)));
 c+=(min(c,.2)*4.+.05)*vec3(1.,.86,.62)*hl*.75;
 /* whoever else is pointing something at the tarmac */
 if(uSpot.w>.01){float sd=length(vec2(u-uSpot.x,(ds-uSpot.y)*.8))/uSpot.z;c+=(min(c,.22)*4.5+.07)*uSpotC*uSpot.w*(smoothstep(1.,.72,sd)*.8+exp(-sd*sd*.9)*.35);}
 float bk=-q.y-2.1;float rd=smoothstep(-.2,.6,bk)*exp(-max(bk,0.)*.42)*exp(-q.x*q.x*.5);c+=vec3(1.,.02,.09)*rd*(.18+.12*uCar.w);
 float ug=exp(-pow(max(abs(q.x)-.8,0.)*2.1,2.))*exp(-pow(max(abs(q.y)-1.9,0.)*1.7,2.));
 vec3 uc=mix(vec3(1.,0.,.85),vec3(0.,.8,1.),smoothstep(-2.4,2.4,q.y));
 float occ=smoothstep(1.12,.78,abs(q.x))*smoothstep(2.45,2.,abs(q.y));
 c*=1.-.85*occ;c+=uc*ug*(1.-occ*.8)*(.3+.25*uBeat)*uCar.z;
 /* the mirror: five taps smeared along the vertical, which is what
    water on rough tarmac does to a neon tube */
 float F=.06+.94*pow(1.-max(-v.y,0.),4.5);
 vec2 nn=vec2(vnoise(vec2(u*2.4,s*1.3))-.5,vnoise(vec2(u*2.4+7.,s*1.3))-.5)*nr;
 vec2 uv=gl_FragCoord.xy/uRes+nn*mix(.03,.007,pud)*min(1.,9./dist+.25);float bl=mix(.034,.006,pud);
 vec4 r=texture(uRef,uv)*.3+texture(uRef,uv+vec2(0.,bl))*.22+texture(uRef,uv-vec2(0.,bl))*.22+texture(uRef,uv+vec2(0.,bl*2.2))*.13+texture(uRef,uv-vec2(0.,bl*2.2))*.13;
 vec3 rd3=reflect(v,normalize(vec3(nn.x*.06,1.,nn.y*.16)));rd3.y=abs(rd3.y);
 vec3 sk=skyB(rd3);vec4 sn=sunD(rd3,.35);sk=mix(sk,sn.rgb*1.1,sn.a);
 if(uMoon.w>.01)sk+=uMoon.w*vec3(.7,.68,1.)*pow(max(dot(rd3,uMoon.xyz),0.),160.)*1.2;
 vec3 rf=mix(sk*(1.-uTunnel),r.rgb,r.a);
 c+=rf*wet*mix(.42,1.,pud)*(.16+.84*F)*mix(1.,.5,sh);
 /* off the map: tarmac forgets itself, one cell at a time */
 if(grid>.001){vec2 g=abs(fract(vec2(u/3.65,s/7.)-.5)-.5);vec2 gf=vec2(fu/3.65,fs/7.);vec2 l=(1.-smoothstep(gf*.7+.006,gf*1.5+.014,g))*clamp(.25/gf,0.,1.);
  float cell=hash2(floor(vec2(u/3.65,s/7.)));float on=smoothstep(cell*.45,cell*.45+.55,grid);
  vec3 gc=vec3(.02,.002,.05)+vec3(1.,.1,.85)*max(l.x*.35,l.y*.6)*step(au,7.8);
  float ed=ln(au,7.7,.09,fu)*clamp(.3/fu,.25,1.);gc+=vec3(.05,.95,1.)*(ed*1.9+exp(-abs(au-7.7)*2.2)*.35*(1.+uBeat*.6));
  gc+=rf*(.14+.8*F)*mix(.55,.95,pud);gc*=1.-.8*occ;gc+=uc*ug*(1.-occ*.8)*(.3+.3*uBeat)*uCar.z+vec3(1.,.02,.09)*rd*.3;
  c=mix(c,gc,on);c+=vec3(1.,.4,.9)*on*(1.-on)*.32;}
 if(au>11.99)c*=.25;
 o=vec4(fogM(c,w),1.);}`;

  /* BOXES: towers, posts, slabs, dark traffic. iA u,y,ds,type
     iB size,seed  iC colour,emissive  iD yaw,follow,hue,haze */
  S.boxV = VCOM + `in vec3 aP,aN;in vec4 iA,iB,iC,iD;out vec3 w,l,n,wn;flat out float gone;flat out vec4 m,c;flat out vec3 sz;out float z;
void main(){vec3 p=aP*iB.xyz;p.y+=iB.y*.5;float cy=cos(iD.x),sy=sin(iD.x);vec3 q=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy),nn=vec3(aN.x*cy+aN.z*sy,aN.y,-aN.x*sy+aN.z*cy);
 float k=iD.y>.5?rs(iA.z):0.,r=1./sqrt(1.+k*k);vec3 c0=iD.y>.5?roadP(iA.x,0.,iA.z):vec3(iA.x,0.,-iA.z);
 /* mirrored about its own ground, so the bay reflects the bay */
 float base=iD.y>.5?0.:iA.y;float h=(iD.y>.5?iA.y:0.)+q.y;
 w=c0+vec3((q.x-q.z*k)*r,base+h*uMir,(q.x*k+q.z)*r);
 wn=vec3((nn.x-nn.z*k)*r,nn.y,(nn.x*k+nn.z)*r);
 /* a skyline in the car's frame has no address on the road: it is where we are */
 l=p;n=aN;gone=(iD.y-step(.5,iD.y))/.4;m=vec4(iA.w,iB.w,iD.z,iD.w);c=iC;sz=iB.xyz;z=uT+(iD.y>.5?iA.z/600.:0.);gl_Position=uVP*vec4(w,1.);}`;
  S.boxF = FNOISE + FSKY + `in vec3 w,l,n,wn;flat in float gone;flat in vec4 m,c;flat in vec3 sz;in float z;out vec4 o;uniform float uTunnel;
void main(){if(gone>.004&&gone*1.04>fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
 vec3 col;float ty=m.x,sd=m.y*91.7;vec3 v=normalize(w-uCam);
 if(ty>.5&&ty<2.5){
  float a=abs(n.x)>.5?l.z+sd:l.x+sd*1.7,b=l.y,hw=abs(n.x)>.5?sz.z*.5:sz.x*.5,ac=abs(n.x)>.5?l.z:l.x;
  vec2 cs=ty<1.5?vec2(1.9+m.y*1.2,3.2):vec2(4.2,5.);vec2 q=vec2(a,b)/cs,i=floor(q),f=fract(q);vec2 fw=fwidth(q)+1e-4;float F=max(fw.x,fw.y);
  float h=hash2(i+floor(sd*7.)),fl=hash2(vec2(i.y,floor(sd*3.)));
  float lit=step(ty<1.5?.66:.6,h)+step(.9,fl)*step(.25,h);lit=min(lit,1.);
  vec2 g=smoothstep(vec2(.14)-fw,vec2(.14)+fw,f)*(1.-smoothstep(vec2(.84,.74)-fw,vec2(.84,.74)+fw,f));float mk=g.x*g.y;
  vec3 wc=h<.8?vec3(1.,.72,.3):(h<.9?vec3(.2,.85,1.):(h<.96?vec3(1.,.3,.85):vec3(1.,.95,.8)));
  vec3 hue=m.z<.33?vec3(1.,.05,.85):(m.z<.66?vec3(0.,.8,1.):(m.z<.83?vec3(.6,.15,1.):vec3(1.,.42,.12)));
  /* TRK 03 is graded sodium: from the expressway every window in town,
     ahead or behind, burns the colour of the lamps */
  float sod=zb(max(z,uT),2.04,.1)*(1.-zb(uT,2.98,.06));wc=mix(wc,vec3(1.,.6,.2),sod*.85);hue=mix(hue,vec3(1.,.42,.1),sod*.8);
  float top=step(.5,abs(n.y));
  vec3 r=reflect(v,wn);r.y=abs(r.y);float fr=pow(max(1.-abs(dot(v,wn)),0.),3.);
  col=vec3(.032,.012,.075)+skyB(r)*(.1+.45*fr)*(ty<1.5?1.:.55);
  /* street light climbs the first floors and dies */
  col+=hue*exp(-max(b,0.)/8.)*.24*(ty<1.5?1.:.25);
  float nrm=1.-smoothstep(.06,.25,F);if(ty<1.5){float rm=mix(.45+.75*f.y,1.,.3);rm*=mix(1.,.35+.65*step(.05,abs(f.x-.49)),1.);rm*=.75+.25*step(.45,fract(f.y*9.+h*3.));rm*=.7+.5*vnoise(vec2(f.x*5.+h*40.,f.y*2.5));wc*=mix(1.,rm*1.05,nrm);}
  float av=ty<1.5?.13:.15;
  col+=mix(wc*lit*mk*(.65+.75*hash2(i+5.)),vec3(1.,.5,.5)*av,smoothstep(.45,1.4,F))*(1.-top)*c.a;
  if(ty<1.5&&b<4.6&&top<.5){float sq=a/7.;float sh=hash(floor(sq)+floor(sd));float sf=abs(fract(sq)-.5);
   vec3 sc=sh<.4?vec3(1.,.1,.7):(sh<.7?vec3(.1,.85,1.):vec3(1.,.55,.2));
   float gl=(1.-smoothstep(.4,.44,sf))*step(.5,b)*step(b,3.5);float pn=1.-smoothstep(.45,.47,abs(fract(sq*3.)-.5));
   float it=vnoise(vec2(a*2.6,floor(b*1.4)*3.7));float gd=.18+.55*exp(-abs(b-3.2)*1.2)+.3*exp(-abs(b-.5)*2.);
   gl*=mix(.55,1.,pn);col=mix(col,sc*gd*(.55+.75*it)+vec3(1.,.8,.6)*.12*it,gl*step(.25,sh));
   col+=sc*1.5*smoothstep(.22,.05,abs(b-4.))*step(.25,sh);}
  /* tube lighting down the corners and round the parapet. Clamped,
     because a multisampled silhouette extrapolates past the wall */
  float tb=fract(m.y*13.7);if(tb<.4&&top<.5&&ty<1.5){float e=max(min(hw-abs(ac),sz.y-b),0.);float ew=fwidth(ac)+fwidth(b);
   col+=hue*(1.-smoothstep(.16,.2+ew,e))*1.6*clamp(.5/ew,.2,1.)*(.85+.3*uBeat)+hue*exp(-e*1.1)*.16;}
  if(top>.5)col=vec3(.03,.012,.06);
  col*=c.rgb;
 }else if(ty>2.5&&ty<3.5){ /* concrete under sodium */
  float g=vnoise((abs(n.x)>.5?l.zy:l.xz)*1.4+sd);vec3 lc=lampC(z,.5);
  float hemi=wn.y*.5+.5;float ls=abs(mod(uD-w.z+18.,36.)-18.);
  col=c.rgb*(.55+.5*g)*(.35+.4*hemi)+c.rgb*lc*(1.5*exp(-ls*ls/120.)+.25)*(1.-uTunnel)*(1.-zb(z,3.,.1));col+=c.rgb*c.a;
 }else{
  float f=max(dot(wn,normalize(vec3(-.3,.6,-.4))),0.);vec3 r=reflect(v,wn);
  col=c.rgb*(c.a>0.?c.a:(.4+f*.7))+(c.a>0.?vec3(0.):skyB(vec3(r.x,abs(r.y),r.z))*.22*(.2+pow(max(1.-abs(dot(v,wn)),0.),3.)));
 }
 /* fading ones match the sky they stand against, not the horizon below it */
 if(gone>.004){vec3 fv=w-uCam;o=vec4(mix(col,skyB(normalize(vec3(fv.x,max(fv.y,0.)*mix(.7,1.,min(gone*4.,1.)),fv.z))),1.-exp(-pow(length(fv)*m.w*uFog,1.5))),1.);return;}
 o=vec4(fogK(col,w,m.w),1.);}`;

  /* SIGNS: one canvas-drawn atlas, tubes and highway green. */
  S.sgnV = VCOM + `in vec2 aP;in vec4 iA,iB,iC;out vec2 uv;out vec3 w;flat out vec4 m;out float fz;
void main(){vec2 p=aP*iB.xy;if(iB.w>.5)p=vec2(-p.y,p.x);float a=iC.x;vec2 q=vec2(p.x*cos(a),-p.x*sin(a));
 float k=rs(iA.z),r=1./sqrt(1.+k*k);w=roadP(iA.x,0.,iA.z)+vec3((q.x-q.y*k)*r,(iA.y+p.y)*uMir,(q.x*k+q.y)*r);
 uv=aP+.5;m=vec4(iA.w,iB.z,iC.y,iC.z);vec3 nn=vec3((sin(a)-cos(a)*k)*r,0.,(sin(a)*k+cos(a))*r);fz=dot(nn,uCam-w);gl_Position=uVP*vec4(w,1.);}`;
  S.sgnF = FSKY + `in vec2 uv;in vec3 w;flat in vec4 m;in float fz;out vec4 o;uniform sampler2D uAtl;
void main(){vec2 q=uv;if(fz<0.){if(m.w>.5){o=vec4(fogM(vec3(.03,.015,.05),w),1.);return;}q.x=1.-q.x;}
 vec2 c=vec2(mod(m.x,4.),floor(m.x/4.));vec3 t=texture(uAtl,(c+vec2(q.x,1.-q.y)*.98+.01)/vec2(4.,4.)).rgb;
 o=vec4(fogM(t*m.y*(m.w>.5?1.:.9+.25*uBeat),w),1.);}`;

  /* PALMS: a bent trunk and feathered fronds; leaflets are cut in the
     fragment so one frond is fourteen triangles. */
  S.plmV = VCOM + `in vec4 aP;in vec3 aU;in vec4 iA,iB;out vec3 w,uv;out float z;flat out vec2 m;
void main(){float sd=iB.y;vec3 p=aP.xyz;float a=sd*6.283;p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
 float sway=sin(uTime*1.1+sd*20.)*.012+sin(uTime*2.3+sd*9.)*.006;p.x+=p.y*p.y*(sway+(sd-.5)*.16)+aP.w*sin(uTime*3.+sd*30.+aP.w*4.)*.012;
 p*=iB.x;w=roadP(iA.x,0.,iA.z);w+=vec3(p.x,(iA.y+p.y)*uMir,p.z);uv=aU;m=vec2(sd,iB.z);z=uT+iA.z/600.;gl_Position=uVP*vec4(w,1.);}`;
  S.plmF = FNOISE + FSKY + `in vec3 w,uv;in float z;flat in vec2 m;out vec4 o;uniform vec4 uCar;
void main(){vec3 c;vec3 v=normalize(w-uCam);
 if(uv.z>.5){float t=uv.y,x=abs(uv.x);float q=t*24.-x*2.6;float fw=fwidth(q);float s=mix(smoothstep(.0,.25,abs(fract(q)-.5)-.12),.7,smoothstep(.4,1.2,fw));
  float wd=(1.-pow(t,3.))*(.35+.65*smoothstep(0.,.16,t));if(x>wd||(s<.35&&x>.08))discard;
  c=mix(vec3(.02,.03,.05),vec3(.05,.12,.09),t)*(.6+.6*(1.-x));
  c+=skyB(vec3(v.x,.12,v.z))*.16*t;
 }else{float r=smoothstep(.35,.5,abs(fract(uv.y*26.)-.5));c=mix(vec3(.05,.025,.06),vec3(.1,.045,.09),r);}
 /* lit from the lamps and from whatever the road is wearing */
 vec3 lc=lampC(z,m.x);c+=c*lc*2.2*exp(-abs(uv.y-(uv.z>.5?.4:.75))*2.)*(1.-zb(z,3.,.1))+vec3(.3,.26,.6)*uMoon.w*.1*(uv.z>.5?1.:.6);
 o=vec4(fogM(c,w),1.);}`;

  /* TUNNEL: shell plus flared portal, wrapped on the bend */
  S.tunV = VCOM + `in vec3 aP;uniform vec2 uTun;out vec3 w;out vec4 k;
void main(){float s=uTun.x+aP.y*uTun.y,a=-.06+aP.x*3.2616;float R=aP.z;vec2 q=vec2(cos(a)*mix(10.6,42.,R),sin(a)*mix(8.2,23.,R));
 w=roadP(-q.x,q.y*uMir,s);k=vec4(aP.x,uD+s,R,s);gl_Position=uVP*vec4(w,1.);}`;
  S.tunF = FNOISE + FSKY + `in vec3 w;in vec4 k;out vec4 o;uniform float uBlur,uBeats;
void main(){float s=k.y,a=k.x;vec3 c;
 if(k.z>.002){float n=vnoise(vec2(a*40.,k.z*18.));c=vec3(.05,.035,.09)*(.5+.6*n)+vec3(1.,.42,.1)*exp(-k.z*26.)*1.5+vec3(.2,.5,1.)*exp(-k.z*7.)*.10;
 }else{
  vec2 q=vec2(a*34.,s/1.5);vec2 fw=fwidth(q),g=abs(fract(q)-.5);float t=max(smoothstep(.5-.05-fw.x,.5,g.x),smoothstep(.5-.05-fw.y,.5,g.y))*clamp(1.-max(fw.x,fw.y),0.,1.);
  /* a cold tunnel between the sodium road and the moon: two rings of ice
     to one of amber, on tile the colour of deep water */
  float id=floor(s/14.);float rs=abs(fract(s/14.)-.5)*14.,wd=mix(.16,3.4,uBlur);vec3 rc=mod(id,3.)<1.?vec3(1.,.45,.12):(mod(id,3.)<2.?vec3(.45,.7,1.):vec3(.08,.8,1.));
  float f=fwidth(s);float ring=(1.-smoothstep(wd,wd+f+.05,rs))*mix(2.4,.5,uBlur)*clamp(.6/f,.25,1.);
  /* one bright ring every fourth, and it runs at you a ring to the half beat */
  float cp=fract(id*.25+uBeats*.5),ch=pow(1.-cp,2.4)*smoothstep(0.,.06,cp);ring*=.5+1.75*ch;float gw=.45+1.75*ch;
  float sp=.5+.5*vnoise(vec2(a*60.,s*.5));
  c=vec3(.028,.036,.085)*(1.-t*.6)*(.7+.5*sp);c+=rc*(ring+exp(-rs*.55)*.34*gw*(1.-uBlur*.4));
  float st=min(abs(a-.12),abs(a-.88));c+=vec3(.7,.88,1.)*(smoothstep(.008,.004,st)*1.6+exp(-st*28.)*.24);}
 o=vec4(fogM(c,w),1.);}`;

  /* THE CAR: materials 0 paint 1 dark 2 glass 3 tail 4 lamp 5 rim
     6 nose 7 louvre 8 plate 9 tyre 10 chrome */
  S.carV = `in vec3 aP,aN;in vec4 aM;uniform mat4 uVP,uMo;uniform vec4 uWh;uniform float uPop;out vec3 w,l,n,nl;out vec4 m;
void main(){vec3 p=aP,q=aN;if(aM.w>.5)p.y-=(1.-uPop)*.125;
 if(uWh.w>.5){float c=cos(uWh.z),s=sin(uWh.z);p.yz=mat2(c,s,-s,c)*p.yz;q.yz=mat2(c,s,-s,c)*q.yz;if(uWh.x<0.){p.x=-p.x;q.x=-q.x;}p+=vec3(uWh.x,.335,uWh.y);}
 l=p;nl=q;vec4 a=uMo*vec4(p,1.);w=a.xyz;n=mat3(uMo)*q;m=aM;gl_Position=uVP*a;}`;
  S.carF = FNOISE + FSKY + `in vec3 w,l,n,nl;in vec4 m;out vec4 o;uniform sampler2D uAtl;uniform vec4 uCar,uLampA;uniform vec3 uFwd,uRgt,uCp;uniform float uBrake,uLit,uSpin,uHead,uTunnel,uWheel,uPass,uBeats;uniform vec3 uPaint,uKey,uKeyC;uniform vec4 uWire;
vec3 envi(vec3 r){vec3 s=skyB(vec3(r.x,abs(r.y),r.z));vec3 g=vec3(.02,.008,.04);
 vec3 c=mix(g+s*.18,s*1.25,smoothstep(-.05,.06,r.y));
 float z=uT,city=zb(z,.92,.1)*(1.-zb(z,2.,.08));float az=atan(r.x,-r.z);
 /* the street seen in the bodywork: soft neon bars sliding aft */
 if(city>.01){float b=vnoise(vec2(az*3.+uD*.045*sign(r.x),1.5)),b2=vnoise(vec2(az*7.+uD*.09*sign(r.x),7.));
  float bd=smoothstep(-.02,.1,r.y)*(1.-smoothstep(.35,.95,r.y));
  c+=city*bd*(vec3(1.,.08,.75)*smoothstep(.55,.9,b)*1.5+vec3(.05,.75,1.)*smoothstep(.6,.92,b2)*1.4+vec3(1.,.6,.25)*.16);}
 float ex=max(zb(z,2.,.08)*(1.-zb(z,2.98,.06)),uTunnel);
 if(ex>.01){float ph=(r.z/max(r.y,.12)*5.5+uD)/mix(36.,14.,uTunnel);float b=smoothstep(.13,.0,abs(fract(ph)-.5)-.02)*smoothstep(.12,.4,r.y);
  c+=ex*b*mix(vec3(1.,.55,.2),vec3(.6,.85,1.),uTunnel)*1.5;}
 if(uTunnel>.01&&r.y>0.)c=mix(c,c*.6,uTunnel);
 /* every lamp on the road, mirrored in the lacquer where geometry says it
    is: a bead of light that runs the length of the car and drops off */
 float lk=(1.-zb(z,2.95,.05))*(1.-uTunnel);if(lk>.01&&r.y>.05){vec2 g=vec2(abs(r.x)/r.y*8.4,-r.z/r.y*8.4+uD);float lh=(g.x-7.0)/1.5,ld=abs(mod(g.y+18.,36.)-18.)/(1.6+2.5*(1.-r.y));
  c+=lk*lampC(z,mod(floor((g.y+18.)/36.)+step(0.,r.x),2.))*exp(-lh*lh-ld*ld)*6.*smoothstep(.05,.2,r.y);}
 vec4 sn=sunD(r,.12);c=mix(c,sn.rgb*1.6,sn.a);
 if(uMoon.w>.01)c+=uMoon.w*vec3(.8,.8,1.)*(pow(max(dot(r,uMoon.xyz),0.),420.)*5.+pow(max(dot(r,uMoon.xyz),0.),18.)*.22);
 return c;}
void main(){float mt=floor(m.x+.5);vec3 N=normalize(n),v=normalize(w-uCam);
 bool wh=uWheel>.5;
 if(!wh&&mt<1.5){ /* real wheel arches: the panel simply isn't there */
  float dw=min(length(l.zy-vec2(-1.33,.335)),length(l.zy-vec2(1.27,.335)));
  if(abs(l.x)>.7&&dw<.378&&l.y<.76)discard;
  if(abs(nl.x)>.45&&dw<.402)mt=1.;}
 if(dot(N,v)>0.)N=-N;
 vec3 r=reflect(v,N);float nv=max(dot(-v,N),0.),fr=pow(1.-nv,4.);float A=1.;
 if(uPass<1.5){bool gls=mt>1.5&&mt<2.5&&m.y<=.9;if(gls!=(uPass>.5))discard;}
 vec3 c;vec3 up=skyG(.25)*.8+skyG(.03)*.5;float hemi=N.y*.5+.5;
 vec3 amb=mix(skyG(0.)*.35,up,hemi);
 if(mt<.5){
  vec3 base=uPaint;float gr=0.;
  float ax=abs(nl.x);
  if(ax>.55&&!wh){
   /* the strakes: five blades over a black intake, tapering aft-up */
   float t=(l.z+.1)/1.02;float y0=.36+.03*t,y1=.7+.02*t;
   if(t>0.&&t<1.){float y=(l.y-y0)/(y1-y0);if(y>0.&&y<1.){float q=y*5.5;float f=fract(q),fw=fwidth(q);
     float rib=smoothstep(.34-fw,.34+fw,f);rib=mix(rib,.62,smoothstep(.4,1.,fw));float ed=smoothstep(0.,.05,t);gr=(1.-rib)*ed;
     N=normalize(N+vec3(0.,(f-.66)*1.3*rib,0.));r=reflect(v,N);}}
   float f2=fwidth(l.z)+.002;float sm=(1.-smoothstep(.004,.004+f2,abs(l.z+.66+(l.y-.5)*.12)))*step(.3,l.y);
   float fy=fwidth(l.y)+.002;
   /* shut lines: door, rear quarter, the sill, and a handle to catch the light */
   sm=max(sm,(1.-smoothstep(.004,.004+f2,abs(l.z-1.02+(l.y-.5)*.10)))*step(.74,l.y)*.8);
   sm=max(sm,(1.-smoothstep(.004,.004+fy,abs(l.y-.355)))*step(-.66,l.z)*step(l.z,.92));
   sm=max(sm,(1.-smoothstep(.003,.003+fy,abs(l.y-.585-.02*l.z)))*step(l.z,-.12)*step(-2.0,l.z)*.55);
   sm=max(sm,(1.-smoothstep(.012,.014+fy,abs(l.y-.70)))*step(.10,l.z)*step(l.z,.0)*.9);
   gr=max(gr,sm*.7);gr=max(gr,1.-smoothstep(.305,.315,l.y));
  }else if(nl.y>.6){float f2=fwidth(l.z)+.002;gr=max(gr,(1.-smoothstep(.004,.004+f2,abs(l.z+.98)))*.6*step(abs(l.x),.8));
   float fx=fwidth(l.x)+.002,X=abs(l.x);
   /* bonnet shut lines, two heat vents, the engine cover seam, and the
      dark tub under the glass */
   gr=max(gr,(1.-smoothstep(.004,.004+fx,abs(X-.60+(l.z+1.)*.10)))*.6*step(l.z,-.98)*step(-1.95,l.z));
   gr=max(gr,(1.-smoothstep(.004,.004+f2,abs(l.z+1.95)))*.6*step(X,.70));
   if(X>.12&&X<.44&&l.z>-1.62&&l.z<-1.30)gr=max(gr,smoothstep(.30,.40,abs(fract((l.z+1.62)*15.6)-.5))*.95);
   gr=max(gr,(1.-smoothstep(.004,.004+f2,abs(l.z-1.70)))*.6*step(X,.84));
   if(X<.66&&l.z>-.92&&l.z<.62&&l.y<.93)gr=1.;}
  vec3 df=vec3(0.),sp=vec3(0.);
  /* the two nearest lamps each side, as real lights */
  if(uLampA.w>.01){for(int i=0;i<4;i++){float sd=(i&1)==0?-1.:1.;float ds=uLampA.x+(i>1?-36.:0.);
    vec3 P=uCp+uFwd*ds+uRgt*(sd*6.8-uCar.x)+vec3(0.,9.6,0.)-w;float d2=dot(P,P);P*=inversesqrt(d2);vec3 lc=lampC(uT,mod(float(i)+uLampA.z+floor(float(i)*.5),2.))*uLampA.w;
    df+=lc*max(dot(N,P),0.)*62./(d2+30.);sp+=lc*pow(max(dot(r,P),0.),90.)*3.4;}}
  /* tiles bounce the ring light on to the paint; on the coast the sea does it */
  /* the moon is a key light, and near enough white that red stays red */
  df+=uTunnel*vec3(.72,.8,1.)*(.16+.3*max(N.y,0.)+.12*abs(N.x))+uMoon.w*(vec3(.6,.62,.9)*(.12+.22*hemi)+vec3(.8,.82,1.)*max(dot(N,uMoon.xyz),0.)*.7);
  float kd=max(dot(N,uKey),0.);df+=uKeyC*kd*.85;sp+=uKeyC*(pow(max(dot(r,uKey),0.),60.)*2.2+pow(max(dot(r,uKey),0.),8.)*.10);
  c=base*(amb*(.2+.52*hemi)+df*1.1+.03);
  vec3 e=envi(r);/* lacquer over candy: a hard clear reflection on top, a warm soft one in it */
  c+=e*(.13+.87*fr)*vec3(1.,.92,.96)+base*e*.24+sp;
  c=mix(c,vec3(.012,.006,.018)+e*fr*.2,gr);
 }else if(mt<1.5){c=vec3(.016,.01,.024)+amb*.03+envi(r)*fr*.22;
 }else if(mt<2.5){vec3 e=envi(r);c=vec3(.006,.005,.016)+e*(.12+.88*fr)+uKeyC*pow(max(dot(r,uKey),0.),60.)*2.;
  /* smoked glass: the greenhouse is a dark solid, so in profile there is a
     roof and not a driver's head over a flat wedge */
  A=uPass>1.5?1.:.86+.14*fr;if(m.y>.9){A=1.;c=vec3(.7,.03,.06)*(amb+.05)+e*fr;}
 }else if(mt<3.5){ /* louvred tail bar */
  float x=abs(l.x),q=(l.y-.60)/.235*6.;float f=fract(q),fw=fwidth(q);float lv=smoothstep(.3-fw,.3+fw,f);lv=mix(lv,.6,smoothstep(.4,1.,fw));
  float on=step(.6,l.y)*step(l.y,.835)*step(.3,x)*step(x,.925);
  float seg=1.-smoothstep(.012,.0,abs(x-.62));
  c=vec3(.014,.008,.02)+envi(r)*fr*.3;
  vec3 tl=mix(vec3(1.,.012,.035),vec3(1.,.26,.04),smoothstep(.82,.84,x))*(.95+uBrake*1.3+uBeat*.2);
  c=mix(c,tl*lv+vec3(.10,.0,.008),on*seg);
  if(l.y<.585&&l.y>.44){c=uPaint*(amb*1.1+.04)+envi(r)*(.06+.7*fr);}
 }else if(mt<4.5){vec2 q=m.yz-.5;float d=max(abs(q.x)*.9,abs(q.y));c=vec3(1.,.9,.68)*(mix(1.1,2.4,smoothstep(.5,.1,d))*uHead+uLit*3.)+vec3(.05);
 }else if(mt<5.5){ /* five-spoke rim, melting into a disc with speed */
  vec2 q=m.yz;float R=length(q),a=atan(q.y,q.x);float sp=smoothstep(.34,.5,abs(fract(a/6.2832*5.)-.5)+(.5-R)*.05);sp=1.-sp;
  sp=mix(sp,.55,uSpin);float rim=smoothstep(.86,.9,R),hub=1.-smoothstep(.2,.24,R);float met=max(max(sp*step(.2,R),rim),hub);
  c=mix(vec3(.012,.008,.02),vec3(.5,.47,.58)*(amb*1.0+.05)+envi(r)*.3,met);c+=vec3(0.,.75,1.)*rim*.05;
 }else if(mt<6.5){float x=abs(l.x);c=uPaint*(amb+.05)+envi(r)*(.06+.8*fr);
  if(l.y<.43&&x<.62){float g=smoothstep(.3,.45,abs(fract(l.y*34.)-.5));c=mix(vec3(.012),vec3(.05,.04,.06),g);}
  if(l.y<.43&&x>.44&&x<.6)c=vec3(1.,.82,.5)*(.5+.9*uHead);if(l.y>.4&&x>.64)c=vec3(1.,.4,.05)*(.4+.5*uHead);
 }else if(mt<7.5){float q=m.z*7.;float f=fract(q);c=mix(vec3(.006),vec3(.05,.018,.03)*(amb*3.+.2)+envi(r)*.22,smoothstep(.35,.5,f));if(abs(m.y)>.9)c=vec3(.8,.03,.06)*(amb+.06)+envi(r)*(.06+fr);
 }else if(mt<8.5){vec3 t=texture(uAtl,(vec2(2.,2.)+vec2(m.y,1.-m.z)*vec2(.98)+.01)/4.).rgb;c=uPaint.r>.7&&uPaint.g>.3?mix(vec3(.02,.01,.04),vec3(.1,.75,.9),step(.35,t.r))*.8:t*.85;
 }else if(mt<9.5){c=vec3(.014,.011,.02)*(1.+2.*hemi)+envi(r)*fr*.12;
 }else if(mt<10.5){c=vec3(.4)*amb+envi(r)*.7;
 }else if(mt<11.5){ /* the cabin: saddle leather, one driver, collar up */
  c=(m.y>.5?vec3(.03,.02,.05):vec3(.34,.13,.08))*(amb*1.3+.10+uKeyC*max(dot(N,uKey),0.))+vec3(1.,.42,.12)*smoothstep(.55,-.30,l.z)*max(-N.z*.6+.4,0.)*.075;c+=skyG(.06)*pow(1.-nv,2.)*.35;
 }else{ /* binnacle glow */
  float t=m.y*9.;c=mix(vec3(1.,.42,.06),vec3(.1,.95,1.),step(.55,m.y))*(.35+1.1*step(.35,abs(fract(t)-.5))*step(.2,m.z)*step(m.z,.8));}
 /* THE SHELL COMES OFF. A front runs down the car; behind it there is
    only the drawing it was built from. */
 if(uWire.x>.001){float fz=-2.7+5.4*uWire.x*1.02+sin(l.y*9.+uTime*2.)*.05,d=fz-l.z;
  if(d>0.){vec3 an=abs(nl),q=l*vec3(4.,5.,3.3)+.25,fw=fwidth(q),g=abs(fract(q)-.5);vec3 L=smoothstep(vec3(.5)-fw*1.5-.02,vec3(.5)-fw*.35,g)*step(an,vec3(max(an.x,max(an.y,an.z))-.001))*step(an,vec3(.72))*clamp(.4/fw,0.,1.);
   if(wh)L=vec3(max(smoothstep(.10,.03,abs(fract(atan(l.y-uWire.y,l.z-uWire.z)*2.864+uWire.w)-.5)),0.));
   float k=max(L.x,max(L.y,L.z)),ed=smoothstep(.42,.0,d);vec3 wc=mix(vec3(0.,.9,1.),vec3(1.,.1,.9),smoothstep(-1.6,2.,l.z));
   bool lamp=(mt>2.5&&mt<4.5)||mt>11.5;k=max(k,ed*.85);if(!lamp)c=vec3(.012,.002,.035)+wc*(k*(1.25+.35*uBeat)+pow(1.-nv,2.5)*.55)+vec3(1.,.8,1.)*ed*.8;A=1.;}
  else c+=vec3(.2,.9,1.)*smoothstep(-.16,.0,d)*.9;}
 if(!wh)c+=vec3(1.,.0,.7)*uCar.z*(1.-smoothstep(.12,.42,l.y))*.05*(1.+uBeat);
 o=vec4(fogM(c,w)*A,A);}`;

  /* LIGHT: every halo, streak, ring and network arc is one capsule. */
  S.linV = VCOM + `in vec2 aP;in vec4 iA,iB,iC;uniform vec2 uPx;uniform float uFl,uSeaY;out vec2 q;flat out vec4 c;flat out float ln,fg;uniform float uFog;
void main(){vec3 a,b;if(iB.w>.5){a=roadP(iA.x,iA.y*uMir,iA.z);b=roadP(iA.x+iB.x,(iA.y+iB.y)*uMir,iA.z+iB.z);}
 else{a=vec3(iA.x,iA.y,-iA.z);b=vec3(iA.x+iB.x,iA.y+iB.y,-iA.z-iB.z);if(uMir<0.){a.y=uSeaY*2.-a.y;b.y=uSeaY*2.-b.y;}}
 vec4 p0=uVP*vec4(a,1.),p1=uVP*vec4(b,1.);q=vec2(0.);c=vec4(0.);ln=0.;fg=0.;
 if(p0.w<.25||p1.w<.25){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec2 s0=p0.xy/p0.w*uPx,s1=p1.xy/p1.w*uPx;vec2 d=s1-s0;float L=length(d);d=L>.01?d/L:vec2(1.,0.);vec2 n=vec2(-d.y,d.x);
 float r0=iA.w*uFl/p0.w,r1=iA.w*uFl/p1.w,e=step(0.,aP.x);float r=mix(r0,r1,e),rm=max(r,1.2);
 float rr=max(max(r0,r1),1.2);vec2 p=mix(s0,s1,e)+d*aP.x*rm+n*aP.y*rm;
 q=vec2(aP.x>0.?L/rm+1.:-1.,aP.y);ln=L/rm;
 vec4 cp=mix(p0,p1,e);float w0=length(a-uCam);fg=exp(-pow(w0*uFog*.62,1.5));
 c=vec4(iC.rgb*min(1.,r/rm),iC.w);gl_Position=vec4(p/uPx*cp.w,cp.z,cp.w);}`;
  S.linF = `in vec2 q;flat in vec4 c;flat in float ln,fg;out vec4 o;
void main(){float x=q.x-clamp(q.x,0.,max(ln,0.));float d=length(vec2(x,q.y));if(d>1.)discard;
 /* w: 0 = soft halo, 1 = hard tube with a halo round it */
 float g=1.-d;float k=mix(g*g*g,smoothstep(.45,.15,d)+g*g*.35,c.w);o=vec4(c.rgb*k*fg,0.);}`;

  /* RAIN and STARS share the capsule but are fully GPU-driven. */
  S.rainV = VCOM + `in vec2 aP;in vec4 iA;uniform vec2 uPx;uniform float uFl;uniform vec3 uVel,uOff;out float e;out float a;
void main(){vec3 B=vec3(34.,18.,46.);vec3 p=mod(iA.xyz*B-uOff,B)-B*.5+uCam+vec3(0.,2.,0.);vec3 q=p-uVel*(.028+.02*iA.w);
 vec4 p0=uVP*vec4(p,1.),p1=uVP*vec4(q,1.);e=0.;a=0.;if(p0.w<2.6||p1.w<2.6){gl_Position=vec4(2.);return;}
 vec2 s0=p0.xy/p0.w*uPx,s1=p1.xy/p1.w*uPx,d=normalize(s1-s0+vec2(0.,.001)),n=vec2(-d.y,d.x);float t=aP.x*.5+.5;
 float r=max(.011*uFl/p0.w,.55);vec2 s=mix(s0,s1,t)+n*aP.y*r;e=aP.y;a=(1.-t)*smoothstep(26.,8.,p0.w)*min(1.,.009*uFl/p0.w/r+.25);
 vec4 c=mix(p0,p1,t);gl_Position=vec4(s/uPx*c.w,c.z,c.w);}`;
  S.rainF = `in float e,a;out vec4 o;uniform vec4 uCol;void main(){o=vec4(uCol.rgb*uCol.a*a*(1.-e*e),0.);}`;
  S.starV = VCOM + `in vec2 aP;in vec4 iA;uniform vec2 uPx;uniform float uWarp;out float e;out vec3 c;
void main(){vec3 d=iA.xyz;vec3 f=vec3(0.,.04,-1.);vec3 r=d-f*dot(d,f);float pl=fract(iA.w*7.+uTime*.12*uWarp);
 vec3 d1=normalize(d+normalize(r+1e-4)*uWarp*(.05+.3*pl)*length(r));vec3 d0=normalize(mix(d,d1,uWarp>.01?pl*.6:0.));
 vec4 p0=uVP*vec4(uCam+d0*900.,1.),p1=uVP*vec4(uCam+d1*900.,1.);e=0.;c=vec3(0.);if(p0.w<1.||p1.w<1.){gl_Position=vec4(2.);return;}
 vec2 s0=p0.xy/p0.w*uPx,s1=p1.xy/p1.w*uPx;vec2 g=s1-s0;float L=length(g);g=L>.01?g/L:vec2(1.,0.);vec2 n=vec2(-g.y,g.x);
 float sz=(.55+1.1*fract(iA.w*31.)*fract(iA.w*31.))*uPx.y/420.;sz=max(sz,.6);float t=step(0.,aP.x);vec2 s=mix(s0,s1,t)+(g*aP.x+n*aP.y)*sz;
 e=length(aP)*.0+aP.y;float tw=.55+.45*sin(uTime*(.6+iA.w*2.)+iA.w*60.);float h=fract(iA.w*17.);
 c=(h<.14?vec3(.1,.95,1.):(h<.26?vec3(1.,.45,1.):vec3(1.)))*mix(tw,1.,uWarp)*smoothstep(.0,.12,d.y)*(uWarp>.01?mix(1.,.25+t,uWarp):1.);
 gl_Position=vec4(s/uPx,.99998,1.);}`;
  S.starF = `in float e;in vec3 c;out vec4 o;uniform float uA;void main(){o=vec4(c*uA*(1.-e*e),0.);}`;

  /* headlight volumes: fog the beams instead of drawing cones on it */
  S.coneV = `in vec3 aP,aN;uniform mat4 uVP,uMo;uniform vec3 uCam;out vec3 n,v,wp;out float t;
void main(){vec4 w=uMo*vec4(aP,1.);wp=w.xyz;n=mat3(uMo)*aN;v=normalize(uCam-w.xyz);t=(-aP.z-1.6)/17.;gl_Position=uVP*w;}`;
  S.coneF = FNOISE + `in vec3 n,v,wp;in float t;out vec4 o;uniform vec4 uCol;uniform vec3 uAir;void main(){float f=abs(dot(normalize(n),v));
 vec3 q=wp*.55+vec3(0.,uAir.x*.5,-uAir.y);float d=vnoise(q.xz+q.y*.7)*.65+vnoise(q.zy*2.3+q.x)*.5;d=mix(1.,d*d*2.6+.25,uAir.z);o=vec4(uCol.rgb*uCol.a*d*f*f*pow(max(1.-t,0.),2.2)*smoothstep(0.,.02,t),0.);}`;

  /* the sun taking the frame: opacity saturates outward from the disc */
  S.flrV = `out vec2 p;void main(){p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(p,0.,1.);}`;
  S.flrF = `in vec2 p;out vec4 o;uniform vec2 uC;uniform float uAsp;uniform vec4 uK;
void main(){vec2 q=(p-uC)*vec2(min(uAsp,1.4),1.);float g=uK.x*exp(-dot(q,q)/(uK.y*uK.y));float a=1.-exp(-g);
 o=vec4(mix(vec3(1.25,.72,.3),vec3(1.4,1.33,1.12),smoothstep(.05,.85,a))*a,a);}`;

  /* ============================================================
     GEOMETRY
     ============================================================ */
  /* normals averaged only across faces that nearly agree, so creases stay
     sharp and panels stay liquid */
  function creased(tris, deg) {
    var n = tris.length / 3, fn = [], map = {}, i, k, c = Math.cos(deg * Math.PI / 180);
    for (i = 0; i < n; i++) {
      var a = tris[i * 3], b = tris[i * 3 + 1], d = tris[i * 3 + 2];
      var x = M.cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]);
      fn.push(x); /* area weighted on purpose */
      for (k = 0; k < 3; k++) {
        var p = tris[i * 3 + k], key = Math.round(p[0] * 2000) + ',' + Math.round(p[1] * 2000) + ',' + Math.round(p[2] * 2000);
        p.key = key; (map[key] = map[key] || []).push(i);
      }
    }
    var P = [], N = [], Q = [];
    for (i = 0; i < n * 3; i++) {
      var v = tris[i], f = fn[(i / 3) | 0], fu = M.norm(f), s = [0, 0, 0];
      map[v.key].forEach(function (j) {
        var g = fn[j], gu = M.norm(g);
        if (gu[0] * fu[0] + gu[1] * fu[1] + gu[2] * fu[2] > c) { s[0] += g[0]; s[1] += g[1]; s[2] += g[2]; }
      });
      s = M.norm(s);
      P.push(v[0], v[1], v[2]); N.push(s[0], s[1], s[2]); Q.push(v[3] || 0, v[4] || 0, v[5] || 0, v[6] || 0);
    }
    return { pos: new Float32Array(P), nrm: new Float32Array(N), mat: new Float32Array(Q) };
  }

  /* catmull-rom through hand-placed stations keeps the wedge taut */
  function spline(st, sub) {
    var out = [];
    for (var i = 0; i < st.length - 1; i++) for (var j = 0; j < sub; j++) {
      var t = j / sub, a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)];
      out.push(b.map(function (_, k) {
        return 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      }));
    }
    out.push(st[st.length - 1]);
    return out;
  }
  function carMesh() {
    var T = [];
    function tri(a, b, c) { T.push(a.slice(), b.slice(), c.slice()); }
    function quad(a, b, c, d, m, uv, pop) {
      uv = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
      var v = [a, b, c, d].map(function (p, i) { return [p[0], p[1], p[2], m, uv[i][0], uv[i][1], pop || 0]; });
      tri(v[0], v[1], v[2]); tri(v[0], v[2], v[3]);
    }
    function box(cx, cy, cz, sx, sy, sz, m, pop, front) {
      var x = sx / 2, y = sy / 2, z = sz / 2;
      function p(i, j, k) { return [cx + i * x, cy + j * y, cz + k * z]; }
      quad(p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1), m, null, pop);
      quad(p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), p(-1, -1, -1), m, null, pop);
      quad(p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), m, null, pop);
      quad(p(-1, -1, 1), p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), m, null, pop);
      quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), m, null, pop);
      quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), front === undefined ? m : front, null, pop);
    }
    /* z, yBottom,wBottom, w,yLow, w2,yMid, wTop,yShoulder, wIn,yDeck, yCentre */
    var B = spline([
      [-2.26, .29, .58, .76, .35, .80, .43, .75, .485, .5, .50, .505],
      [-2.04, .19, .76, .91, .31, .93, .46, .86, .555, .55, .565, .57],
      [-1.70, .16, .80, .96, .29, .975, .51, .89, .70, .54, .635, .635],
      [-1.32, .16, .80, .985, .29, .995, .56, .89, .785, .54, .695, .695],
      [-0.90, .15, .80, .965, .27, .97, .57, .88, .80, .58, .765, .77],
      [-0.40, .15, .80, .94, .26, .95, .58, .88, .81, .62, .83, .84],
      [0.20, .15, .80, .945, .26, .965, .60, .90, .845, .62, .87, .88],
      [0.75, .16, .80, .985, .27, 1.005, .62, .935, .895, .62, .90, .905],
      [1.27, .17, .80, 1.01, .29, 1.03, .64, .95, .94, .62, .915, .915],
      [1.80, .22, .78, 1.0, .34, 1.02, .66, .94, .94, .62, .925, .925],
      [2.14, .34, .74, .95, .42, .985, .66, .93, .90, .62, .905, .905]
    ], 7);
    /* the seven hand-placed points of a section, rounded over: shoulders and
       haunches roll instead of folding, the chines low down stay crisp */
    var RS = 3;
    function sec(s) {
      var p = [[0, s[1]], [s[2], s[1]], [s[3], s[4]], [s[5], s[6]], [s[7], s[8]], [s[9], s[10]], [0, s[11]], [-s[9], s[10]]], o = [p[0], p[1], p[2]];
      /* wheel arches: a lip of extra metal over each tyre */
      var lip = .022 * Math.max(Math.exp(-Math.pow((s[0] + 1.33) / .36, 2)), Math.exp(-Math.pow((s[0] - 1.27) / .38, 2)));
      for (var i = 2; i < 6; i++) for (var j = 0; j < RS; j++) {
        if (i === 5 && j) break;
        var t = j / RS, a = p[i - 1], b = p[i], c = p[i + 1], d = p[i + 2], q = [0, 1].map(function (k) {
          var cr = .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t), ln = b[k] + (c[k] - b[k]) * t;
          return ln + (cr - ln) * .85;
        });
        if (i === 2 && !j) continue; q[0] += lip * Math.max(0, 1 - Math.abs(q[1] - .62) / .2); o.push(q);
      }
      o.push(p[6]);
      return o.map(function (q) { return [q[0], q[1], s[0]]; });
    }
    var SN = sec(B[0]).length;
    var i, j;
    for (i = 0; i < B.length - 1; i++) {
      var a = sec(B[i]), b = sec(B[i + 1]);
      for (j = 0; j < SN - 1; j++) {
        var m = j < 2 ? 1 : 0;
        quad(a[j], b[j], b[j + 1], a[j + 1], m);
        var f = function (p) { return [-p[0], p[1], p[2]]; };
        quad(f(a[j + 1]), f(b[j + 1]), f(b[j]), f(a[j]), m);
      }
    }
    function cap(s, mat, flip) {
      var p = sec(s), full = p.concat(p.slice(1, SN - 1).reverse().map(function (q) { return [-q[0], q[1], q[2]]; }));
      var c = [0, (s[1] + s[11]) / 2, s[0]];
      for (var i = 0; i < full.length; i++) {
        var u = full[i], v = full[(i + 1) % full.length];
        var A = [c, u, v].map(function (q) { return [q[0], q[1], q[2], mat, 0, 0, 0]; });
        if (flip) tri(A[0], A[2], A[1]); else tri(A[0], A[1], A[2]);
      }
    }
    cap(B[0], 6, true); cap(B[B.length - 1], 3, false);
    /* the greenhouse: z, base x,y, top x,y, centre y */
    var G = spline([
      [-0.98, .70, .762, .69, .768, .772], [-0.55, .745, .80, .62, .945, .955], [-0.12, .775, .845, .57, 1.09, 1.11],
      [0.14, .785, .865, .56, 1.115, 1.137], [0.55, .79, .89, .55, 1.10, 1.122], [1.05, .78, .915, .56, 1.02, 1.035], [1.62, .74, .925, .62, .935, .94]
    ], 4);
    for (i = 0; i < G.length - 1; i++) {
      var p = G[i], q = G[i + 1], zc = (p[0] + q[0]) / 2;
      var top = zc < -0.12 ? 2 : (zc < 0.56 ? 0 : 7), sid = zc > -0.8 && zc < 0.56 ? 2 : 0;
      var v0 = (p[0] + 0.98) / 2.6, v1 = (q[0] + 0.98) / 2.6;
      [1, -1].forEach(function (s) {
        var A = [s * p[1], p[2], p[0]], C = [s * q[1], q[2], q[0]], D = [s * q[3], q[4], q[0]], E = [s * p[3], p[4], p[0]];
        if (s > 0) quad(A, C, D, E, sid, [[0, 0], [0, 0], [0, 1], [0, 1]]); else quad(E, D, C, A, sid, [[0, 1], [0, 1], [0, 0], [0, 0]]);
        var H = [0, p[5], p[0]], I = [0, q[5], q[0]], uv = [[1, v0], [1, v1], [0, v1], [0, v0]];
        if (s > 0) quad(E, D, I, H, top, uv); else quad(H, I, D, E, top, [uv[3], uv[2], uv[1], uv[0]]);
      });
    }
    [1, -1].forEach(function (s) {
      /* wing: end plates lean back, blade floats a hand above the deck and
         stays inside the body's width, so dead astern it is a line over the
         tail lamps and not a bar across the vanishing point */
      [.80, .826].forEach(function (x) { quad([s * x, .92, 1.72], [s * x, .92, 1.98], [s * x, 1.155, 2.14], [s * x, 1.155, 1.86], 0); });
      quad([s * .80, .92, 1.72], [s * .826, .92, 1.72], [s * .826, 1.155, 1.86], [s * .80, 1.155, 1.86], 0);
      quad([s * .80, .92, 1.98], [s * .826, .92, 1.98], [s * .826, 1.155, 2.14], [s * .80, 1.155, 2.14], 0);
      box(s * 1.03, .93, -.5, .2, .09, .13, 0); box(s * .93, .875, -.48, .1, .03, .05, 1);
      /* pop-ups */
      box(s * .62, .70, -1.50, .33, .15, .30, 0, 1, 1);
      quad([s * .62 + .14, .65, -1.657], [s * .62 - .14, .65, -1.657], [s * .62 - .14, .765, -1.657], [s * .62 + .14, .765, -1.657], 4, null, 1);
      box(s * .5, .30, -1.33, .02, .75, .95, 1); box(s * .5, .35, 1.27, .02, .75, .95, 1);
      box(s * .15, .33, 2.16, .085, .085, .1, 10); box(s * .15, .33, 2.215, .06, .06, .01, 1);
    });
    /* the cabin, all of it above the beam line because that is all you see */
    [-.33, .33].forEach(function (x) { box(x, .86, .30, .40, .26, .10, 11); box(x, 1.0, .33, .20, .10, .07, 11); });
    box(0, .855, -.42, 1.24, .09, .22, 11); quad([-.50, .865, -.30], [-.16, .865, -.30], [-.16, .925, -.33], [-.50, .925, -.33], 12); quad([-.10, .86, -.30], [.14, .86, -.30], [.14, .90, -.32], [-.10, .90, -.32], 12);
    (function () { /* wheel, driver: head, collar, shoulders, one arm up */
      function lump(cx, cy, cz, rx, ry, rz) {
        var A = 10, C = 6; for (var i = 0; i < C; i++) for (var j = 0; j < A; j++) {
          var p = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(function (q) { var e = (q[0] / C - .5) * 3.1416, a = q[1] / A * 6.2832; return [cx + Math.cos(e) * Math.cos(a) * rx, cy + Math.sin(e) * ry, cz + Math.cos(e) * Math.sin(a) * rz]; });
          quad(p[0], p[1], p[2], p[3], 11, [[1, 0], [1, 0], [1, 0], [1, 0]]);
        }
      }
      lump(-.33, 1.005, .12, .078, .092, .092); lump(-.33, 1.025, .145, .092, .085, .10); lump(-.33, .845, .15, .21, .085, .10);
      lump(-.20, .87, -.06, .05, .045, .16);
      for (var k = 0; k < 14; k++) { var a0 = k / 14 * 6.2832, a1 = (k + 1) / 14 * 6.2832, f = function (a, r) { return [-.33 + Math.cos(a) * r, .865 + Math.sin(a) * r * .92, -.20 + Math.sin(a) * r * .38]; }; quad(f(a0, .125), f(a1, .125), f(a1, .148), f(a0, .148), 11, [[1, 0], [1, 0], [1, 0], [1, 0]]); }
    })();
    box(0, .33, 2.16, .085, .085, .1, 10); box(0, .33, 2.215, .06, .06, .01, 1);
    box(0, 1.142, 1.99, 1.70, .032, .33, 0); box(0, 1.164, 2.15, 1.70, .026, .026, 0);
    box(0, .175, -2.08, 1.56, .03, .26, 1); /* splitter */
    [-.6, -.36, .36, .6].forEach(function (x) { box(x, .31, 2.02, .025, .10, .22, 1); }); /* diffuser: tucked up under the bumper, or four fins read as teeth */
    quad([-.215, .645, 2.152], [.215, .645, 2.152], [.215, .795, 2.152], [-.215, .795, 2.152], 8);
    return creased(T, 34);
  }
  function wheelMesh() {
    var P = [], N = [], Q = [], S = 30, i;
    function v(p, n, m) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); Q.push(m[0], m[1], m[2], 0); }
    var pr = [[-.14, .29, -.7, .7], [-.12, .335, 0, 1], [.12, .335, 0, 1], [.145, .30, .8, .6], [.145, .235, 1, 0]];
    for (i = 0; i < S; i++) {
      var a = i / S * 6.28318, b = (i + 1) / S * 6.28318, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      for (var j = 0; j < pr.length - 1; j++) {
        var p = pr[j], q = pr[j + 1];
        var A = [[p[0], p[1] * ca, p[1] * sa], [p[2], p[3] * ca, p[3] * sa], [9, 0, 0]], B = [[p[0], p[1] * cb, p[1] * sb], [p[2], p[3] * cb, p[3] * sb], [9, 0, 0]];
        var C = [[q[0], q[1] * cb, q[1] * sb], [q[2], q[3] * cb, q[3] * sb], [9, 0, 0]], D = [[q[0], q[1] * ca, q[1] * sa], [q[2], q[3] * ca, q[3] * sa], [9, 0, 0]];
        [A, B, C, A, C, D].forEach(function (k) { v(k[0], k[1], k[2]); });
      }
      /* dished face: the hub sits inboard so the rim catches light */
      v([.09, 0, 0], [1, 0, 0], [5, 0, 0]); v([.14, .24 * ca, .24 * sa], [.95, -.3 * ca, -.3 * sa], [5, ca, sa]); v([.14, .24 * cb, .24 * sb], [.95, -.3 * cb, -.3 * sb], [5, cb, sb]);
    }
    return { pos: new Float32Array(P), nrm: new Float32Array(N), mat: new Float32Array(Q) };
  }
  function palmMesh() {
    var P = [], U = [], i, j;
    function v(x, y, z, k, a, b, c) { P.push(x, y, z, k); U.push(a, b, c); }
    function ring(t, a) { var r = .021 * (1 - t * .45) + .014 * Math.pow(1 - t, 6); return [.10 * t * t + Math.cos(a) * r, t, Math.sin(a) * r]; }
    for (i = 0; i < 9; i++) for (j = 0; j < 6; j++) {
      var t0 = i / 9, t1 = (i + 1) / 9, a0 = j / 6 * 6.2832, a1 = (j + 1) / 6 * 6.2832;
      [[t0, a0], [t0, a1], [t1, a1], [t0, a0], [t1, a1], [t1, a0]].forEach(function (q) { var p = ring(q[0], q[1]); v(p[0], p[1], p[2], 0, 0, q[0], 0); });
    }
    var r = GL.mulberry(86), F = 15;
    for (i = 0; i < F; i++) {
      var a = i / F * 6.2832 + r() * .3, up = i % 3 === 0 ? .95 : (i % 3 === 1 ? .45 : .05), len = .30 + r() * .10, dr = .9 + r() * .5;
      var ca = Math.cos(a), sa = Math.sin(a), prev = null;
      for (j = 0; j <= 7; j++) {
        var t = j / 7, d = len * t * (1 - .12 * t * t), y = 1 + len * (up * t - dr * t * t), w = .056;
        var c = [.10 + ca * d, y, sa * d], sx = -sa * w, sz = ca * w, dn = -.028;
        var cur = [[c[0] - sx, c[1] + dn, c[2] - sz, -1, t], [c[0], c[1], c[2], 0, t], [c[0] + sx, c[1] + dn, c[2] + sz, 1, t]];
        if (prev) for (var k = 0; k < 2; k++) [prev[k], prev[k + 1], cur[k + 1], prev[k], cur[k + 1], cur[k]].forEach(function (q) { v(q[0], q[1], q[2], q[4], q[3], q[4], 1); });
        prev = cur;
      }
    }
    return { p: new Float32Array(P), u: new Float32Array(U) };
  }
  function coneMesh() {
    var P = [], N = [], S = 20;
    [-.62, .62].forEach(function (x0) {
      for (var i = 0; i < S; i++) {
        var a = i / S * 6.2832, b = (i + 1) / S * 6.2832;
        var A = [x0 + Math.cos(a) * .13, .71 + Math.sin(a) * .06, -1.6], B = [x0 + Math.cos(b) * .13, .71 + Math.sin(b) * .06, -1.6];
        var C = [x0 * 1.6 + Math.cos(b) * 2.5, .42 + Math.sin(b) * (Math.sin(b) < 0 ? .36 : .9), -18.6], D = [x0 * 1.6 + Math.cos(a) * 2.5, .42 + Math.sin(a) * (Math.sin(a) < 0 ? .36 : .9), -18.6];
        [[A, a], [B, b], [C, b], [A, a], [C, b], [D, a]].forEach(function (q) { P.push(q[0][0], q[0][1], q[0][2]); N.push(Math.cos(q[1]), Math.sin(q[1]), 0); });
      }
    });
    return { p: new Float32Array(P), n: new Float32Array(N) };
  }

  /* sign atlas: 4x4 cells, painted with the page's own typefaces */
  function atlas() {
    var c = document.createElement('canvas'); c.width = c.height = 1024;
    var g = c.getContext('2d'), W = 256, H = 256;
    function cell(i, bg) { g.setTransform(1, 0, 0, 1, (i % 4) * W, (i >> 2) * H); g.shadowBlur = 0; g.fillStyle = bg || '#07000f'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; }
    /* cells are square in the atlas but 2:1 on the wall: type is drawn
       double height so it lands correct */
    function neon(i, lines, col, col2) {
      cell(i); g.scale(1, 2);
      g.strokeStyle = col2; g.lineWidth = 3; g.shadowColor = col2; g.shadowBlur = 10; g.strokeRect(9, 9, W - 18, H / 2 - 18);
      lines.forEach(function (l, k) {
        var y = H / 4 + (k - (lines.length - 1) / 2) * 42, s = l[1];
        g.font = (l[2] || 'normal') + ' ' + s + "px " + (l[3] || "'Audiowide','Arial Black',sans-serif");
        while (g.measureText(l[0]).width > W - 38 && s > 10) { s -= 2; g.font = s + "px " + (l[3] || "'Audiowide','Arial Black',sans-serif"); }
        g.shadowColor = col; g.shadowBlur = 16; g.fillStyle = col; g.fillText(l[0], W / 2, y); g.shadowBlur = 5; g.fillStyle = 'rgba(255,255,255,.62)'; g.fillText(l[0], W / 2, y);
      });
    }
    var SC = "'Yellowtail','Brush Script MT',cursive";
    neon(0, [['ACI', 82]], '#ff2bd6', '#00f2ff');
    neon(1, [['HOTEL', 44], ['MAYBE', 38]], '#00f2ff', '#ff2bd6');
    neon(2, [['Open Late', 62, '', SC]], '#ff6a3c', '#ff2d78');
    neon(3, [['SKYWAVE', 38], ['99.9 FM', 38]], '#ffcc00', '#ff2bd6');
    neon(4, [['NO RSVP', 50]], '#ff2d78', '#b026ff');
    neon(5, [['Meet Anyone', 58, '', SC]], '#ff4be0', '#00f2ff');
    neon(6, [['ANYWHERE', 46]], '#19e8ff', '#b026ff');
    neon(7, [['Due West', 62, '', SC]], '#ffb01f', '#ff2d78');
    function green(i, a, b) {
      cell(i, '#0d4a36'); g.scale(1, 2); g.strokeStyle = '#dfeee8'; g.lineWidth = 4; g.strokeRect(8, 8, W - 16, H / 2 - 16);
      g.fillStyle = '#f2fff8'; g.font = "30px 'Audiowide','Arial Black',sans-serif"; g.fillText(a, W / 2, 44); g.font = "30px 'VT323','Courier New',monospace"; g.fillText(b, W / 2, 86);
    }
    green(8, 'WEST', 'NEXT EXIT: UNKNOWN'); green(9, 'LAST CALL', 'KEEP LEFT, KEEP GOING');
    cell(10, '#14062a'); g.scale(1, 2.9 / 1); g.strokeStyle = '#ffcc00'; g.lineWidth = 4; g.strokeRect(6, 5, W - 12, H / 2.9 - 10); g.fillStyle = '#ffd84a'; g.font = "74px 'VT323','Courier New',monospace"; g.fillText('ACI-86', W / 2, H / 5.8 + 3);
    green(11, 'COAST HWY', 'SIGNAL AHEAD');
    neon(12, [['CLUB VHS', 48]], '#c04bff', '#00f2ff');
    neon(13, [['LINE OPEN', 46]], '#35ffd0', '#ff2bd6');
    neon(14, [['NIGHT', 44], ['DRIVE', 44]], '#ff2bd6', '#ffcc00');
    neon(15, [['▶ PLAY', 54]], '#ffcc00', '#00f2ff');
    return c;
  }

  /* ============================================================
     KEYFRAMES, BAKED. Interpolating straight between keys leaves a kink
     in the acceleration at every one of them, and a dozen small kinks is
     what a cut feels like. So each table is laid out as a monotone curve
     (Fritsch-Carlson: never overshoots into the scenery), then run three
     times through a sliding average. Averages of a monotone curve are
     still monotone, and three passes leave position, speed and
     acceleration all continuous. Done once; a frame only looks things up.
     ============================================================ */
  var STEP = 0.01, PADN = 30;
  function bake(keys, w) {
    var C = keys[0].length - 1, N = Math.round(6 / STEP) + 1 + PADN * 2, a = new Float64Array(N * C), b, c, n, i = 0, hw = Math.round(w / STEP);
    var sl = keys.map(function (k, i) {
      return k.map(function (v, c) {
        if (!c || i === 0 || i === keys.length - 1) return 0;
        var p = (v - keys[i - 1][c]) / (k[0] - keys[i - 1][0]), q = (keys[i + 1][c] - v) / (keys[i + 1][0] - k[0]);
        return p * q <= 0 ? 0 : 2 * p * q / (p + q);
      });
    });
    for (n = 0; n < N; n++) {
      var T = clamp((n - PADN) * STEP, 0, 6);
      while (i < keys.length - 2 && T > keys[i + 1][0]) i++;
      var A = keys[i], B = keys[i + 1], h = B[0] - A[0], t = clamp((T - A[0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
      for (c = 1; c <= C; c++) a[n * C + c - 1] = (2 * t3 - 3 * t2 + 1) * A[c] + (t3 - 2 * t2 + t) * h * sl[i][c] + (3 * t2 - 2 * t3) * B[c] + (t3 - t2) * h * sl[i + 1][c];
    }
    for (var pass = 0; pass < 3; pass++) {
      b = new Float64Array(N * C);
      for (c = 0; c < C; c++) for (n = 0; n < N; n++) {
        var sum = 0; for (var q = -hw; q <= hw; q++) sum += a[clamp(n + q, 0, N - 1) * C + c];
        b[n * C + c] = sum / (hw * 2 + 1);
      }
      a = b;
    }
    return function (T, out) {
      var x = clamp(T, 0, 6) / STEP + PADN, n = Math.floor(x), t = x - n;
      for (var c = 0; c < C; c++) {
        var o = n * C + c, p0 = a[o - C], p1 = a[o], p2 = a[o + C], p3 = a[o + C * 2];
        out[c] = p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
      }
      return out;
    };
  }

  /* ============================================================
     CAMERA: one take, one operator. He starts off the car's left hip and
     stays there down the avenue (the Caller walks the middle of the frame),
     cranes up over the last block, crosses the tail and walks out along the
     right-hand side to shoot the nose with the town behind it, lets the
     tunnel carry the car past him, comes out on its right quarter looking
     across it at the sea, and is back on the tail in time for the edge of
     the map. Never more than one lane away on the city streets (lamp posts
     stand at 9.2 m).

     The frame is shared with the page (docs/night-drive.md, the layout
     contract). Landscape: copy lives in the lower-left third, so until the
     finale the car is kept right of centre (sx .12 to .44, its centre 56 to
     72% across) and the cast is staged in the upper two-thirds, right 60%.
     Side-on is a pass, never a rest: in profile a wedge is a flat line.
     az 0 = behind, + = camera to the right; sx/sy = where the car
     sits in frame (NDC), achieved with a shift lens so verticals
     stay vertical.
       T, az, el, dist, ty, tz, fov, sx, sy
     ============================================================ */
  var CAM = bake([
    [0.00, -34, 4.0, 8.4, .62, 0, 40, .40, -.34],
    [0.45, -23, 3.6, 7.8, .62, 0, 41, .40, -.34],
    [0.70, -13, 3.0, 7.3, .62, 0, 44, .34, -.35],
    [0.92, -8, 2.8, 7.0, .62, 0, 45, .29, -.36],
    [1.15, -9, 3.0, 7.0, .62, 0, 46, .30, -.38],
    [1.36, -12, 4.2, 7.4, .62, 0, 45, .32, -.40],
    [1.56, -13, 6.0, 8.4, .62, 0, 45, .32, -.41],
    [1.74, -10, 7.5, 9.5, .62, 0, 47, .30, -.45],
    [1.86, 6, 10, 9.4, .62, 0, 47, .22, -.38],
    [1.95, 44, 8.0, 8.4, .62, 0, 47, .16, -.33],
    [2.03, 90, 6.5, 7.8, .60, 0, 49, .14, -.30],
    [2.11, 122, 9.0, 7.2, .60, 0, 47, .26, -.33],
    [2.28, 140, 4.6, 7.2, .60, 0, 44, .40, -.34],
    [2.48, 149, 3.6, 7.5, .60, 0, 42, .44, -.34],
    [2.64, 147, 3.3, 7.4, .60, 0, 43, .43, -.34],
    [2.80, 128, 3.8, 7.2, .60, 0, 45, .38, -.33],
    [2.88, 104, 6.5, 7.2, .60, 0, 46, .28, -.33],
    [2.96, 66, 8.5, 7.9, .60, 0, 45, .26, -.35],
    [3.14, 52, 6.0, 8.6, .60, 0, 42, .30, -.38],
    [3.55, 44, 5.4, 9.4, .60, 0, 40, .34, -.42],
    [3.85, 26, 9.0, 8.8, .64, 0, 45, .26, -.33],
    [4.10, 4, 11.5, 6.8, .72, -.4, 51, .16, -.30],
    [4.28, -9, 11.5, 7.6, .70, -.3, 50, .24, -.29],
    [4.55, -21, 11, 10.4, .6, 0, 46, .38, -.28],
    [4.80, -11, 8.0, 9.4, .6, 0, 44, .20, -.38],
    [5.06, 0, 4.6, 7.7, .6, 0, 43, 0, -.50],
    [5.45, 0, 3.6, 7.8, .6, 0, 42, 0, -.56],
    [5.80, 0, 3.0, 8.0, .6, 0, 49, 0, -.54],
    [6.00, 0, 3.0, 8.0, .6, 0, 53, 0, -.50]
  ], .04);
  /* Portrait has no width for a car side-on, so the phone's operator stays
     behind the tail and sways: which also means he drives into the tunnel
     and out onto the coast looking straight down the barrel of it.
     Portrait contract: copy is anchored at the bottom, the picture owns the
     top 62%, so while a card is up the car's centre rides at 34 to 40% of
     the height (sy .20 to .32) and the cast gets the sky above it. With no
     card up the car comes down the frame: to the middle for the watch half
     of tracks 01 to 04 (camAt), and from 4.7 on for the constellation and
     the finale, where the sun needs the room. */
  var CAMP = bake([
    [0.00, -34, 5.5, 11.4, .62, 0, 40, .02, .30],
    [0.45, -22, 4.4, 10.4, .62, 0, 41, .02, .29],
    [0.85, -5, 3.0, 9.2, .62, 0, 45, 0, .25],
    [1.15, -3, 3.2, 8.9, .62, 0, 46, 0, .24],
    [1.50, 2, 4.0, 9.4, .62, 0, 45, 0, .24],
    [1.74, 3, 5.0, 10.2, .62, 0, 45, 0, .25],
    [1.92, -6, 10, 12.0, .62, 0, 44, 0, .26],
    [2.20, -18, 9.0, 10.8, .60, 0, 43, 0, .26],
    [2.50, -29, 4.8, 9.6, .60, 0, 43, 0, .26],
    [2.74, -18, 3.8, 8.6, .60, 0, 45, 0, .25],
    [2.95, 6, 3.8, 8.8, .60, 0, 45, 0, .25],
    [3.18, 24, 4.0, 11.0, .60, 0, 43, 0, .25],
    [3.42, 28, 4.4, 11.2, .60, 0, 42, 0, .24],
    [3.62, 27, 5.4, 11.2, .60, 0, 42, 0, .24],
    [3.88, 16, 8.0, 9.8, .64, 0, 45, 0, .24],
    [4.10, 5, 10, 8.6, .70, -.3, 48, 0, .25],
    [4.28, -8, 10, 9.4, .70, -.2, 48, .01, .25],
    [4.55, -17, 9.5, 12.4, .6, 0, 46, .02, .25],
    [4.74, -9, 6.5, 11.2, .6, 0, 44, .01, .08],
    [4.90, -3, 5.0, 9.6, .6, 0, 43, 0, -.08],
    [5.06, 0, 4.4, 8.9, .6, 0, 43, 0, -.20],
    [5.20, 0, 4.2, 8.8, .6, 0, 43, 0, -.26],
    [5.45, 0, 3.6, 8.7, .6, 0, 42, 0, -.27],
    [5.80, 0, 3.0, 8.8, .6, 0, 49, 0, -.26],
    [6.00, 0, 3.0, 8.8, .6, 0, 53, 0, -.24]
  ], .05);
  var CK = ['az', 'el', 'dist', 'ty', 'tz', 'fov', 'sx', 'sy'], shot = {}, shotV = [];
  function camAt(T, port) {
    (port ? CAMP : CAM)(T, shotV);
    for (var c = 0; c < CK.length; c++) shot[CK[c]] = shotV[c];
    /* Portrait, the watch half of a track: no card is up, so the car comes
       down to the middle of the frame and the sky above it is the cast's. */
    if (port && T < 4.5) shot.sy -= .24 * env(T - Math.floor(T), .56, .68, .92, 1);
    return shot;
  }

  /* ============================================================
     PLACE. The car rolls even when nobody scrolls. Far from a border that
     is a treadmill and nobody can tell; on a border it is a flaw, because
     towers would rise and sink as they crossed a line that never comes any
     nearer. So near a border the roll is real: letting go there lets the
     car coast over the line and into the next place, and the world stays
     rigid while it does. The metres it borrowed are paid back out of the
     next scroll, forwards or back, without ever reversing the car.
     Windows are [from, to] in journey time.
     ============================================================ */
  var HOLD = [[.62, 1.2], [1.66, 2.47], [3.86, 4.42]];
  var ahead = 0, tread = 0, lastT = null;
  function advance(T, metres, rm) {
    if (rm || lastT === null) { ahead = 0; if (rm) tread = 0; }
    else ahead = Math.max(0, ahead - Math.abs(T - lastT) * .75 * ahead / (ahead + .05)); /* tapers, so the last metre is not a gear change */
    lastT = T;
    if (!rm) {
      var p = T + ahead, w = 0;
      for (var i = 0; i < HOLD.length; i++) w = Math.max(w, env(p, HOLD[i][0] - .02, HOLD[i][0] + .06, HOLD[i][1] - .12, HOLD[i][1]));
      ahead += metres * w / KM; tread += metres * (1 - w); /* w is nil at the far end, so it parks there */
    }
    ACI.B3D.place = T + ahead;
    return (T + ahead) * KM + tread;
  }

  /* ---------- light and weather, keyed to T ---------- */
  function hx(s) { return [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255]; }
  /* five stops, zenith to horizon. Same law as the 2D sky: orange never
     touches blue without magenta standing between them. */
  /* THE COLOUR SCRIPT. Six tracks, six keys, so the tape builds instead of
     sitting in one purple: 01 hot sunset, 02 navy night (the neon supplies
     the pink), 03 sodium on black, 04 moonlit blue-silver, 05 a black sky
     with nothing in it but wire, 06 gold. Where a warm key meets a cold
     one a magenta key stands between them, and the hardest change of all
     (amber to moonlight) happens inside the tunnel, where nobody sees it. */
  var SKY = bake([
    [0.0, ['#12022e', '#3d0f66', '#7a08a8', '#e0189a', '#ff7a2a'], [0, .40, .64, .84, 1]],
    [0.78, ['#0e0228', '#350d5e', '#6a0a9a', '#c41496', '#ff5a3c'], [0, .42, .66, .85, 1]],
    [0.98, ['#07021a', '#160840', '#300e6c', '#5c1688', '#8a2490'], [0, .42, .67, .87, 1]],
    [1.16, ['#02030c', '#040b28', '#08184a', '#10306e', '#1c5088'], [0, .42, .68, .88, 1]],
    [1.86, ['#02030c', '#040b28', '#08184a', '#10306e', '#1c5088'], [0, .42, .68, .88, 1]],
    [2.12, ['#040008', '#0c0420', '#280a40', '#641456', '#b83450'], [0, .44, .70, .89, 1]],
    [2.36, ['#040006', '#0d0210', '#2a0812', '#7a2410', '#ff7a1a'], [0, .44, .70, .89, 1]],
    [2.62, ['#040006', '#0c0210', '#260812', '#6a2010', '#d85e16'], [0, .44, .70, .89, 1]],
    [2.78, ['#040008', '#0a0318', '#1e0a34', '#4a1858', '#8a3a78'], [0, .44, .70, .89, 1]],
    [2.94, ['#030008', '#08041a', '#141038', '#243060', '#3c5490'], [0, .43, .69, .88, 1]],
    [3.2, ['#02030e', '#081230', '#142a5e', '#2c4c8e', '#5c7fc0'], [0, .42, .68, .88, 1]],
    [3.9, ['#03040f', '#0a1434', '#1a2c66', '#3a4a96', '#6e6ec4'], [0, .42, .68, .88, 1]],
    [4.3, ['#010006', '#040112', '#0c0228', '#2a0650', '#7a1080'], [0, .40, .66, .88, 1]],
    [4.6, ['#06011a', '#180646', '#48107e', '#a01a9c', '#f04a6c'], [0, .37, .62, .83, 1]],
    [4.95, ['#1a0a4a', '#5a1aa0', '#d03aa0', '#ff7a5a', '#ffb84a'], [0, .34, .58, .78, 1]],
    [5.3, ['#3a1c70', '#a0409c', '#f8708a', '#ffa25c', '#ffd27a'], [0, .30, .52, .72, 1]],
    [5.6, ['#6a3a80', '#d86a90', '#ff9a70', '#ffc060', '#ffe6a0'], [0, .28, .50, .70, 1]],
    [6.0, ['#a06a90', '#f09a80', '#ffbe70', '#ffd880', '#fff4cc'], [0, .26, .48, .68, 1]]
  ].map(function (k) { return [k[0]].concat([].concat.apply([], k[1].map(hx)), k[2]); }), .05);
  /* T, fog, bloom, bend, hills, glow rgb, glow falloff, cloud, cloud dark */
  var MOOD = bake([
    [0.0, .0016, .62, .55, .10, .55, .16, .10, 9, 1, .0],
    [0.84, .0022, .60, .45, .10, .40, .10, .16, 8, .8, .3],
    [1.16, .0046, .62, .22, .12, .12, .05, .26, 5, 0, .8],
    [1.8, .0042, .62, .30, .20, .13, .05, .24, 5, 0, .8],
    [2.2, .0024, .60, .85, .55, .58, .23, .06, 7, .2, .9],
    [2.8, .0022, .60, .85, .60, .40, .15, .05, 7, .2, .9],
    [3.2, .0013, .58, .90, .85, .03, .05, .14, 7, .45, .7],
    [3.9, .0014, .58, .90, .80, .08, .05, .22, 7, .3, .6],
    [4.3, .0011, .60, .72, .58, .22, .03, .20, 11, .0, .5],
    [4.6, .0012, .52, .34, .28, .46, .13, .18, 8, .2, .3],
    [4.95, .0014, .42, .0, .0, .55, .26, .12, 6, .5, .0],
    [6.0, .0016, .36, .0, .0, .62, .40, .14, 5, .9, .0]
  ], .06);
  var skC = new Float32Array(15), skT = new Float32Array(5), skV = [], mood = [0], moodV = [];
  function moodAt(T) {
    var c; SKY(T, skV); MOOD(T, moodV);
    for (c = 0; c < 15; c++) skC[c] = Math.max(0, skV[c]);
    for (c = 0; c < 5; c++) skT[c] = skV[15 + c];
    for (c = 0; c < moodV.length; c++) mood[c + 1] = moodV[c];
  }

  /* ============================================================
     THE MODULE
     ============================================================ */
  var gl = null, cv = null, P = null, R = null, gov = null, E = null, tex = null, rt = null, dead = false;
  var MAXB = 760, MAXL = 1500, MAXS = 90, MAXP = 90;
  var bx = [0, 1, 2, 3].map(function () { return new Float32Array(MAXB * 4); }), nb = 0;
  var li = [0, 1, 2].map(function () { return new Float32Array(MAXL * 4); }), nl = 0;
  var sg = [0, 1, 2].map(function () { return new Float32Array(MAXS * 4); }), ns = 0;
  var pm = [0, 1].map(function () { return new Float32Array(MAXP * 4); }), np = 0;

  /* lux 2 everything, 1 a phone, 0 this machine has asked for mercy */
  var act = null, lux0 = GL.coarse ? 1 : 2, lux = lux0, lx = 1, nCore = 0, tbv = 0, beats = 0;
  function put(a, i, x, y, z, w) { i *= 4; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = w; }
  /* vis: 1 = standing there, 0 = still only haze. Things that come and go
     with the journey do it by thickening the air in front of them (plus a
     fine grain, so clouds and stars show through on the way), never by
     growing or sinking. */
  function box(u, y, ds, ty, w, h, l, seed, r, g, b, e, yaw, fol, hue, vis) {
    if (nb >= MAXB) return;
    var gone = vis === undefined ? 0 : clamp(1 - vis, 0, 1), hz = 1 + 14 * gone * gone;
    put(bx[0], nb, u, y, ds, ty); put(bx[1], nb, w, h, l, seed); put(bx[2], nb, r, g, b, e); /* landmarks sit past the fog's reach, so they take a thinner cut of it */
    put(bx[3], nb++, yaw || 0, (fol === undefined ? 1 : fol) + gone * .4, hue || 0, /* the follow flag has room for a passenger */
       (fol === 0 ? .38 : 1) * hz);
  }
  function line(u, y, ds, rad, du, dy, dds, fol, r, g, b, hard) {
    if (nl >= MAXL) return;
    put(li[0], nl, u, y, ds, rad); put(li[1], nl, du, dy, dds, fol); put(li[2], nl++, r, g, b, hard);
  }
  function sign(u, y, ds, cell, w, h, gain, vert, yaw, hue, oneSided) {
    if (ns >= MAXS) return;
    put(sg[0], ns, u, y, ds, cell); put(sg[1], ns, w, h, gain, vert); put(sg[2], ns++, yaw, hue, oneSided, 0);
  }
  function palm(u, y, ds, size, seed) {
    if (np >= MAXP) return;
    put(pm[0], np, u, y, ds, 0); put(pm[1], np++, size, seed, 0, 0);
  }

  var PROGS = [['sky', 'skyV', 'skyF'], ['gnd', 'gndV', 'gndF'], ['road', 'roadV', 'roadF'], ['box', 'boxV', 'boxF'], ['sgn', 'sgnV', 'sgnF'], ['plm', 'plmV', 'plmF'], ['tun', 'tunV', 'tunF'],
      ['car', 'carV', 'carF'], ['lin', 'linV', 'linF'], ['rain', 'rainV', 'rainF'], ['star', 'starV', 'starF'], ['cone', 'coneV', 'coneF'], ['flr', 'flrV', 'flrF']].map(function (k) { return [k[0], S[k[1]], S[k[2]]]; });
  nCore = PROGS.length;
  /* the set pieces (acts.js): if that file is missing or broken the road is
     still the road */
  try { if (ACI.B3D_ACTS) { act = ACI.B3D_ACTS({ clamp: clamp, smooth: smooth, mix: mix, env: env, rnd: rnd, KM: KM, bake: bake, spline: spline, creased: creased, line: line, box: box, roadP: roadP, heading: function (s) { return -Math.atan(rsx(s)); }, lhAz: lhAz, m4: { tr: mTr, sc: mSc, rx: mRx, ry: mRy, rz: mRz, pt: mPt }, VCOM: VCOM, FSKY: FSKY, FNOISE: FNOISE }); PROGS = PROGS.concat(act.PROGS); } } catch (e) { act = null; }
  /* twenty programs linked back to back is a visible freeze: hand them to
     the driver first and only build once it says they are ready */
  function warm(done) {
    GL.warm(gl, PROGS.map(function (k) { return [k[1], k[2]]; }).concat(GL.POST), function () {
      var i = 0, made = {};
      /* one program per task: where the driver can only compile in line, the
         page still gets to breathe (and scroll) between them */
      (function step() {
        if (i < PROGS.length && !gl.isContextLost()) {
          var k = PROGS[i++];
          try { made[k[0]] = GL.prog(gl, k[1], k[2]); } catch (e) {
            if (i <= nCore) { done(new Error(k[0] + ' ' + e.message)); return; }
            GL.oops('b3d acts ' + k[0], e); act = null; i = PROGS.length; /* a driver that chokes on the cast still gets the road */
          }
          setTimeout(step, 0); return;
        }
        P = made; done();
      })();
    });
  }
  function build() {
    R = GL.post(gl, { samples: GL.coarse ? 2 : 4 });
    var m = E = {}, i, j, p, x, b = GL.box();
    /* ground lattice */
    p = []; x = []; var C = 85, Rw = 101;
    for (j = 0; j < Rw; j++) for (i = 0; i < C; i++) p.push(i - 42, j);
    for (j = 0; j < Rw - 1; j++) for (i = 0; i < C - 1; i++) { var a = j * C + i; x.push(a, a + 1, a + C + 1, a, a + C + 1, a + C); }
    m.gnd = GL.mesh(gl, P.gnd, { aP: { data: new Float32Array(p), size: 2 } }, new Uint16Array(x));
    /* road ribbon: dense at the car, with skirts so a causeway has sides */
    p = []; x = []; var us = [[-12.02, -15], [-12, 0], [-8, 0], [0, 0], [8, 0], [12, 0], [12.02, -15]], RN = 221;
    for (j = 0; j < RN; j++) us.forEach(function (u) { p.push(u[0], j / (RN - 1) * 2 - 1, u[1]); });
    for (j = 0; j < RN - 1; j++) for (i = 0; i < 6; i++) { a = j * 7 + i; x.push(a, a + 1, a + 8, a, a + 8, a + 7); }
    m.road = GL.mesh(gl, P.road, { aP: { data: new Float32Array(p), size: 3 } }, new Uint16Array(x));
    function inst(arr) { return { data: arr, size: 4, div: 1, dyn: true }; }
    m.box = GL.mesh(gl, P.box, { aP: { data: b.pos, size: 3 }, aN: { data: b.nrm, size: 3 }, iA: inst(bx[0]), iB: inst(bx[1]), iC: inst(bx[2]), iD: inst(bx[3]) }, b.idx);
    var qd = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    m.sgn = GL.mesh(gl, P.sgn, { aP: { data: qd.map(function (v) { return v / 2; }), size: 2 }, iA: inst(sg[0]), iB: inst(sg[1]), iC: inst(sg[2]) });
    m.lin = GL.mesh(gl, P.lin, { aP: { data: qd, size: 2 }, iA: inst(li[0]), iB: inst(li[1]), iC: inst(li[2]) });
    var pk = palmMesh();
    m.plm = GL.mesh(gl, P.plm, { aP: { data: pk.p, size: 4 }, aU: { data: pk.u, size: 3 }, iA: inst(pm[0]), iB: inst(pm[1]) });
    /* tunnel shell, then a flared headwall at each mouth */
    p = []; x = [];
    function grid(n, k, f) { var o = p.length / 3; for (var j = 0; j <= k; j++) for (var i = 0; i <= n; i++) { var q = f(i / n, j / k); p.push(q[0], q[1], q[2]); } for (j = 0; j < k; j++) for (i = 0; i < n; i++) { var a = o + j * (n + 1) + i; x.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); } }
    grid(22, 44, function (s, t) { return [s, t, 0]; });
    grid(22, 3, function (s, t) { return [s, 0, t]; }); grid(22, 3, function (s, t) { return [s, 1, t]; });
    m.tun = GL.mesh(gl, P.tun, { aP: { data: new Float32Array(p), size: 3 } }, new Uint16Array(x));
    var ck = carMesh(), wk = wheelMesh(), nk = coneMesh();
    m.car = GL.mesh(gl, P.car, { aP: { data: ck.pos, size: 3 }, aN: { data: ck.nrm, size: 3 }, aM: { data: ck.mat, size: 4 } });
    m.whl = GL.mesh(gl, P.car, { aP: { data: wk.pos, size: 3 }, aN: { data: wk.nrm, size: 3 }, aM: { data: wk.mat, size: 4 } });
    m.cone = GL.mesh(gl, P.cone, { aP: { data: nk.p, size: 3 }, aN: { data: nk.n, size: 3 } });
    var r = GL.mulberry(1986), rn = [], st = [];
    m.nRain = GL.coarse ? 260 : 520; m.nStar = 620;
    for (i = 0; i < m.nRain; i++) rn.push(r(), r(), r(), r());
    for (i = 0; i < m.nStar; i++) { var az = r() * 6.2832, y = Math.pow(r(), 1.25) * .97 + .015, h = Math.sqrt(1 - y * y); st.push(Math.sin(az) * h, y, Math.cos(az) * h, r()); }
    m.rain = GL.mesh(gl, P.rain, { aP: { data: qd, size: 2 }, iA: { data: new Float32Array(rn), size: 4, div: 1 } });
    m.star = GL.mesh(gl, P.star, { aP: { data: qd, size: 2 }, iA: { data: new Float32Array(st), size: 4, div: 1 } });
    if (act) try { act.build(gl, P); } catch (e) { act = null; }
    tex = gl.createTexture(); paintAtlas();
    rt = null;
  }
  function paintAtlas() {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    var x = gl.getExtension('EXT_texture_filter_anisotropic');
    if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }

  var SLOT = ['iA', 'iB', 'iC', 'iD'];
  function upload(m, arr) { for (var i = 0; i < arr.length; i++) m.update(SLOT[i], arr[i]); }

  /* half-resolution mirror target; alpha marks "something is standing there" */
  function mirror(w, h) {
    w = Math.max(2, w >> 1); h = Math.max(2, h >> 1);
    if (rt && rt.w === w && rt.h === h) return rt;
    if (rt) { gl.deleteTexture(rt.t); gl.deleteRenderbuffer(rt.d); gl.deleteFramebuffer(rt.f); }
    var hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    rt = { w: w, h: h, t: gl.createTexture(), f: gl.createFramebuffer(), d: gl.createRenderbuffer() };
    gl.bindTexture(gl.TEXTURE_2D, rt.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rt.t, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rt.d);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rt.d);
    return rt;
  }

  /* ---------- the set: everything standing beside the road ---------- */
  var LAMP = 36, TUN_P = 640, TUN_L = 190, TUN_O = 300;
  var tun = { a: 0, s: 0, on: false };
  /* one tunnel, and it stands in the journey, not in the odometer: idling
     inside it is a longer tunnel, never a portal that pops up in the way */
  function tunnels(T, lo, hi) {
    var s = (2.665 - T) * KM; tun.on = s < hi && s + TUN_L > lo; tun.a = 0; tun.s = s;
    if (tun.on && s < 6 && s + TUN_L > -6) tun.a = Math.min(smooth((6 - s) / 22), smooth((s + TUN_L + 6) / 22));
  }
  function inTun(s) { return tun.on && s > tun.s - 8 && s < tun.s + TUN_L + 8; }
  var NEON = [[1, .08, .8], [.05, .85, 1], [.62, .2, 1], [1, .45, .15]];

  /* The dressers stand at module level and read the frame from here: a
     frame that builds its own closures hands the collector a set of them,
     sixty times a second. */
  var fT = 0, fD = 0, fTime = 0, fBlur = 0, fLo = 0, fHi = 0, fV1 = 0, fV2 = 0, camX = 0, camZ = 0, camU = 0, camS = 0, RP = [0, 0, 0];
  /* what the bay hides ahead of us and the night takes behind us */
  function town(s) { return (1 - fV1 * smooth((s - 230) / 190)) * (1 - fV2 * smooth((-s - 250) / 230)); }
  /* a district ends one building at a time, each at its own address */
  /* far off it can be half there; by the time we are alongside it has
     made up its mind, so nobody drives past a ghost */
  function lot(e, k, s) { return smooth((e - .06 - rnd(k, 14) * .88) / mix(.03, .34, smooth((Math.abs(s) - 80) / 130)) + .5); }
  /* every lot of a pitch that is in range. Where the lot is goes over in SZ
     (metres ahead, and its place on the tape): a fraction handed to a
     function as an argument is a number put on the heap, and there are
     hundreds of lots in a frame. */
  var SZ = new Float64Array(2);
  function each(pitch, off, fn) {
    for (var i = Math.ceil((fD + fLo - off) / pitch); i * pitch + off - fD <= fHi; i++) { SZ[0] = i * pitch + off - fD; SZ[1] = fT + SZ[0] / KM; fn(i); }
  }
  /* TRK 02 — the canyon: street wall, second row, giants in the haze.
     The city line is the end of TRK 01 (z about .9), not the middle of
     it: the first track is causeway, sunset and bridge from end to end,
     the towers are what it is driving at, and the picture changes key
     when the track id does. (Every "zb(z,.92" and the envelopes here.) */
  function canyon(i) {
    var s = SZ[0], z = SZ[1], side, k, r, vis, e, w, h, u, a, b;
    var on = env(z, .88, 1.10, 1.84, 2.08), tw = town(s); if (on < .02 || tw < .02) return;
    for (side = -1; side <= 1; side += 2) {
      k = i * 2 + (side > 0 ? 1 : 0); r = rnd(k, 1);
      vis = tw * lot(on, k, s); if (vis < .03) continue; e = 1;
      w = 15 + rnd(k, 2) * 9; h = (14 + r * r * 66) * e; u = side * (13.2 + w / 2 + rnd(k, 3) * 2.5);
      box(u, 0, s, 1, w, h, 21 + rnd(k, 4) * 3, rnd(k, 5), 1, 1, 1, 1, 0, 1, rnd(k, 6), vis);
      if (r > .45) box(u + side * 1.5, h, s, 1, w * .62, h * .42, 13, rnd(k, 7), 1, 1, 1, 1, 0, 1, rnd(k, 6), vis);
      if (h > 48) { box(u, h * (r > .45 ? 1.42 : 1), s, 0, .3, 12 * e, .3, 0, .05, .02, .08, 0, 0, 1, 0, vis); line(u, h * (r > .45 ? 1.42 : 1) + 12 * e, s, 1.6, 0, 0, 0, 1, 1.2 * vis, .08 * vis, .1 * vis, 0); }
      /* signs hang over the pavement, facing traffic, or run down the wall */
      if (vis > .5 && rnd(k, 8) < .62) {
        /* dealt, not drawn at random: every twelve lots get all twelve
           signs once, so the same name is never in the frame twice */
        var cell = [0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15][(k * 5 + ((k / 12) | 0) * 5) % 12], vert = rnd(k, 10) < .42 ? 1 : 0, sw = vert ? 9 + rnd(k, 11) * 5 : 6 + rnd(k, 11) * 3.5;
        var sy = vert ? 7 + sw / 2 + rnd(k, 12) * 5 : 6.4 + rnd(k, 12) * 7, su = side * (vert ? 11.4 : 13.2 - sw * .32);
        sign(su, sy, s - 11, cell, sw, sw / 2, 1.15 * smooth(vis * 2 - 1), vert, 0, 0, 0);
        a = NEON[(rnd(k, 9) * 4) | 0]; b = .16 * smooth(vis * 2 - 1); line(su, sy, s - 11.1, sw * .62, 0, 0, 0, 1, a[0] * b, a[1] * b, a[2] * b, 0);
      }
    }
  }
  function backRow(i) {
    var s = SZ[0], z = SZ[1], side, k, vis, h, a, b;
    a = env(z, .84, 1.06, 1.94, 2.2); b = town(s); if (a < .02 || b < .02) return;
    for (side = -1; side <= 1; side += 2) { k = i * 2 + (side > 0 ? 1 : 0) + 5000; vis = b * lot(a, k, s); if (vis < .03) continue; h = 55 + rnd(k, 1) * 75; box(side * (52 + rnd(k, 2) * 26), 0, s, 1, 26 + rnd(k, 3) * 10, h, 28, rnd(k, 4), 1, 1, 1, 1, 0, 1, rnd(k, 5), vis); }
  }
  function giants(i) {
    var s = SZ[0], z = SZ[1], side, k, vis, h, u, a, b;
    a = env(z, .86, 1.12, 2.0, 2.5); b = town(s); if (a < .02 || b < .02) return;
    for (side = -1; side <= 1; side += 2) {
      k = i * 2 + (side > 0 ? 1 : 0) + 9000; vis = b * lot(a, k, s); if (vis < .03) continue; h = 105 + rnd(k, 1) * 120; u = side * (120 + rnd(k, 2) * 60);
      box(u, -15, s, 2, 34 + rnd(k, 3) * 12, h, 34, rnd(k, 4), 1, 1, 1, 1, 0, 1, rnd(k, 5), vis);
      if (rnd(k, 6) > .5) line(u, h - 12, s, 3.4, 0, 0, 0, 1, vis, .06 * vis, .1 * vis, 0);
    }
  }
  /* lamps: causeway, street, expressway — one pitch, three moods */
  function lamps(i) {
    var s = SZ[0], z = SZ[1], side, a;
    if (z > 2.95 || inTun(s)) return;
    var hi2 = z > 2 ? 10.8 : 8.6, on = clamp((2.95 - z) / .04, 0, 1);
    for (side = -1; side <= 1; side += 2) {
      var alt = (i + (side > 0 ? 1 : 0)) & 1;
      a = z < .8 ? LAMP_BAY : (z < 2 ? (alt ? LAMP_PINK : LAMP_CYAN) : LAMP_SODIUM);
      box(side * 9.2, 0, s, 0, .15, hi2, .15, 0, .05, .025, .07, 0); box(side * 8.1, hi2 - .1, s, 0, 2.3, .1, .13, 0, .05, .025, .07, 0);
      box(side * 7.2, hi2 - .2, s, 0, .9, .1, .3, 0, a[0] * 1.2 + .5, a[1] * 1.2 + .5, a[2] + .4, 1.5 * on);
      /* speed drags the lamp into a stroke, which is also why it never strobes */
      var sl = fBlur * 15;
      line(side * 7.2, hi2 - .25, s - sl / 2, z > 2 ? 2.4 : 1.9, 0, 0, sl, 1, a[0] * .72 * on, a[1] * .72 * on, a[2] * .72 * on, 0);
      line(side * 7.0, hi2 - .4, s, 2.1, side * -.6, -hi2 * .55, 0, 1, a[0] * .085 * on, a[1] * .085 * on, a[2] * .085 * on, 0);
    }
  }
  /* palms: causeway pairs, sidewalk strays, coast clusters */
  function palms(i) {
    var s = SZ[0], z = SZ[1], side, k, r, e;
    for (side = -1; side <= 1; side += 2) {
      k = i * 2 + (side > 0 ? 1 : 0) + 200; r = rnd(k, 1); e = 0;
      if (z < .78) e = i % 2 === 0 || r > .8 ? 1 : 0; else if (z < 1.95) e = r < .3 ? .9 : 0; else if (z > 3.0 && z < 4.2) e = side < 0 ? (r < .42 ? 1 : 0) : (r < .7 ? 1 : 0);
      if (z > .7 && z < .82) e *= Math.abs(z - .76) / .06; if (z > 3.96) e *= clamp((4.2 - z) / .24, 0, 1); if (z > 2.9 && z < 3.06) e *= clamp((z - 3) / .06, 0, 1);
      if (e > .02) palm(side * (z > 3 && side > 0 ? 12.5 + r * 5 : 10.7), -.1, s, (8.5 + rnd(k, 2) * 5) * e, rnd(k, 3));
    }
  }
  /* edges: bay railing, expressway barrier, cliff guard rail */
  function edges(i) {
    var s = SZ[0], z = SZ[1], side;
    if (z < .7) for (side = -1; side <= 1; side += 2) { box(side * 11.8, .75, s, 0, .08, .08, 12.1, 0, .16, .06, .2, 0); box(side * 11.8, 0, s, 0, .1, .8, .1, 0, .1, .04, .14, 0); }
    else if (z > 1.99 && z < 2.97 && !inTun(s)) for (side = -1; side <= 1; side += 2) { box(side * 9.9, 0, s, 3, .5, 1.0, 12.1, .3, .2, .13, .2, 0); line(side * 9.6, .8, s, .22, 0, 0, 0, 1, 1, .5, .15, 0); }
    else if (z > 2.97 && z < 4.14) {
      box(-9.6, .48, s, 0, .07, .3, 12.1, 0, .34, .3, .46, 0); box(-9.6, 0, s - 3, 0, .12, .75, .12, 0, .14, .1, .2, 0); box(-9.6, 0, s + 3, 0, .12, .75, .12, 0, .14, .1, .2, 0);
      line(-9.5, .66, s, .16, 0, 0, 0, 1, 1.2, .3, .25, 0); if (i & 1) line(11.6, .7, s, .16, 0, 0, 0, 1, .9, .85, 1, 0);
    }
  }
  /* TRK 03 — overpasses and the green signs that know nothing */
  function overpass(i) {
    var s = SZ[0], z = SZ[1], side, vis, a, b;
    if (z < 2.0 || z > 2.92 || inTun(s)) return;
    /* never first seen in full: air on both ends of its life */
    vis = smooth((z - 2.0) / .07) * (s < tun.s ? smooth((tun.s - 14 - s) / 40) : 1); if (vis < .03) return;
    box(0, 8.6, s, 3, 90, 1.7, 11, .5, .17, .11, .19, 0, .12, 1, 0, vis); box(0, 10.3, s - 5.4, 3, 90, .9, .3, .2, .2, .13, .22, 0, .12, 1, 0, vis); box(0, 10.3, s + 5.4, 3, 90, .9, .3, .2, .2, .13, .22, 0, .12, 1, 0, vis);
    for (side = -1; side <= 1; side += 2) { box(side * 13, -15, s, 3, 2, 23.8, 3, .7, .16, .1, .18, 0, 0, 1, 0, vis); line(side * 5, 8.45, s - 4, .5, 0, 0, 8, 1, vis, .5 * vis, .16 * vis, 1); }
    /* somebody up there is going the other way */
    for (a = 0; a < 4; a++) { b = ((rnd(i, a) * 90 + fTime * (a & 1 ? 14 : -12)) % 90 + 90) % 90 - 45; line(b, 11.6, s + (a & 1 ? 2 : -2), .7, a & 1 ? -1.4 : 1.4, 0, 0, 1, (a & 1 ? .9 : 1) * vis, (a & 1 ? .85 : .08) * vis, (a & 1 ? .7 : .1) * vis, 0); }
  }
  function gantry(i) {
    var s = SZ[0], z = SZ[1];
    if (z < 2.05 || z > 2.94 || inTun(s)) return;
    box(0, 7.4, s, 0, 21, .25, .25, 0, .1, .06, .13, 0); box(0, 9.6, s, 0, 21, .25, .25, 0, .1, .06, .13, 0);
    box(-10.4, 0, s, 0, .3, 10, .3, 0, .1, .06, .13, 0); box(10.4, 0, s, 0, .3, 10, .3, 0, .1, .06, .13, 0);
    sign(4.3, 8.4, s - .3, z > 2.7 ? 11 : 8, 7.2, 3.6, .85, 0, 0, 0, 1); sign(-4.4, 8.4, s - .3, 9, 6.4, 3.2, .8, 0, 0, 0, 1);
  }
  /* traffic: oncoming whites, overtaken reds. Position is pure time and
     distance, so it is the same traffic for everybody. */
  /* The camera is a car on this road too. Anything about to run through
     it moves over a lane well before it gets there, so nothing ever has
     to blink out in front of the lens. */
  function vehicle(u, s, dir, vis) {
    var sg = u < 0 ? -1 : 1, c = camU * sg, need = clamp(c + 2.5 - Math.abs(u), 0, 3);
    if (c > 1.5 && need > 0) u += sg * need * smooth(1.35 - Math.abs(s - camS) / 40);
    var p = roadP(u, 1, s, RP), dx = p[0] - camX, dz = p[2] - camZ, d2 = Math.sqrt(dx * dx + dz * dz); if (d2 < 2.4) return;
    var sl = 1.5 + fBlur * 16, g = vis * smooth((d2 - 3) / 9);
    box(u, .32, s, 0, 1.8, .62 * vis, 4.2, 0, .035, .02, .06, 0); box(u, .94 * vis, s + .2 * dir, 0, 1.45, .46 * vis, 2, 0, .02, .012, .04, 0);
    for (var q = -1; q <= 1; q += 2) {
      line(u + q * .62, .66, s - 2.15, dir < 0 ? .62 : .5, 0, 0, dir < 0 ? sl * .3 : -sl, 1, 1.5 * g, (dir < 0 ? 1.35 : .05) * g, (dir < 0 ? 1.15 : .09) * g, .55);
      if (dir < 0) line(u + q * .62, .66, s + 2.15, .42, 0, 0, sl, 1, 1.4 * g, .04 * g, .08 * g, .5); else line(u + q * .62, .66, s + 2.15, .55, 0, 0, .3, 1, 1.3 * g, 1.2 * g, 1 * g, .5);
    }
  }
  /* speed made visible: motes along the shoulder, stretched by the pace */
  function motes(i) {
    var s = SZ[0], side, k, r, a, b;
    if (Math.abs(s) > 130) return;
    for (k = 0; k < 2; k++) { r = rnd(i, 31 + k); side = k ? 1 : -1; a = NEON[(rnd(i, 35 + k) * 4) | 0]; b = fBlur * .5 * (1 - Math.abs(s) / 130);
      line(side * (8.6 + r * 9), .3 + rnd(i, 33 + k) * 6, s, .05, 0, 0, 5 + fBlur * 34, 1, a[0] * b, a[1] * b, a[2] * b, .6); }
  }
  /* TRK 05 — the network: arcs over the road, node to node, each with a
     message in it. Full signal. */
  function arcs(i) {
    var s = SZ[0], z = SZ[1], e, a, k, b;
    e = env(z, 4.18, 4.42, 5.05, 5.4) * clamp((fHi - s) / 160, 0, 1) * ink(s, fT); if (e < .02) return;
    a = NEON[i & 1 ? 1 : 0]; var uL = -(38 + rnd(i, 1) * 70), uR = 38 + rnd(i, 2) * 70, H = 26 + rnd(i, 3) * 30, sk = (rnd(i, 4) - .5) * 70, N = 18, pp = (fTime * .16 + rnd(i, 5)) % 1;
    if (i & 1) pp = 1 - pp;
    for (k = 0; k < N; k++) {
      var t0 = k / N, t1 = (k + 1) / N, h0 = 2 + 4 * H * t0 * (1 - t0), h1 = 2 + 4 * H * t1 * (1 - t1), g = Math.max(0, 1 - Math.abs((k + .5) / N - pp) * 9);
      b = e * (.5 + g * 1.5); line(mix(uL, uR, t0), h0, s + sk * t0,   .6 + g * .5, (uR - uL) / N, h1 - h0, sk / N, 1, a[0] * b, a[1] * b, a[2] * b, .45);
    }
    line(uL, 2, s, 4, 0, 0, 0, 1, a[0] * e * .9, a[1] * e * .9, a[2] * e * .9, .15); line(uR, 2, s + sk, 4, 0, 0, 0, 1, a[0] * e * .9, a[1] * e * .9, a[2] * e * .9, .15);
    line(uL, 2, s, .3, 0, 26 * e, 0, 1, a[0] * e * .5, a[1] * e * .5, a[2] * e * .5, .5); line(uR, 2, s + sk, .3, 0, 26 * e, 0, 1, a[0] * e * .5, a[1] * e * .5, a[2] * e * .5, .5);
  }

  function dress(T, D, time, st, camW, lo, hi) {
    nb = nl = ns = np = 0;
    var i, s, z, vis;
    fT = T; fD = D; fTime = time; fBlur = st.blur; fLo = lo; fHi = hi;
    tunnels(T, lo, hi);
    fV1 = 1 - smooth((T - .46) / .32); fV2 = smooth((T - 1.95) / .3);
    each(25, 0, canyon); each(41, 9, backRow); each(66, 20, giants);
    each(LAMP, 0, lamps);
    each(24, 12, palms);
    each(12, 0, edges);
    each(TUN_P / 2, TUN_O + TUN_L + 130, overpass);
    each(TUN_P / 2, TUN_O + TUN_L + 32, gantry);

    roadP(0, 0, 0, RP); camX = camW[0]; camZ = camW[2];
    var ch = Math.atan(rsx(0)), cdx = camX - RP[0], cdz = camZ - RP[2];
    camU = cdx * Math.cos(ch) + cdz * Math.sin(ch); camS = cdx * Math.sin(ch) - cdz * Math.cos(ch);
    for (i = 0; i < 16; i++) {
      var span = 900, on = i < 9, v = on ? -(24 + rnd(i, 1) * 8) : 12 + rnd(i, 1) * 5; /* metres per second along the route */
      s = ((rnd(i, 2) * span + i * 61 + time * v - D - lo) % span + span) % span + lo;
      if (s > hi) continue; z = T + s / KM;
      /* the kerb lane empties at the city line: from there on it is the
         camera's. Each border is crossed by dimming, not by vanishing. */
      vis = on ? (i % 5 ? 1 - smooth((z - 2.55) / .1) : 1 - smooth((z - 3.8) / .15)) * (i % 2 ? smooth((z - .82) / .12) : 1) : (1 - smooth((z - 1.5) / .16)) * (i % 2 ? smooth((z - .82) / .12) : 1);
      vis *= smooth((hi - s) / 70) * smooth((s - lo) / 40); /* the lap has to close somewhere */
      if (vis > .03) vehicle(on ? -5.6 : 5.6, s, on ? -1 : 1, vis);
    }

    if (fBlur > .06) each(13, 0, motes);

    landmarks(T, D, time, st);
    if (act) { scn.tun = tun; act.dress(scn); }

    each(92, 40, arcs);
  }

  /* Far things sit in the car's frame and creep with T only: that is what
     a skyline does from a causeway, however long you idle. */
  var seaY = -2.6;
  /* The edge of the map is drawn on, not driven up to: through TRK 04 the
     far ranges are moonlit rock, and the ink arrives from the horizon in the
     quarter track before TRK 05 (gink() in the shaders is the same front). */
  function ink(s, T) { return smooth((s - mix(940, -900, smooth((T - 3.9) / .26)) + 70) / 140); }
  /* where the lighthouse stands, as a bearing left of the road: each frame
     shape gets it in its own sky, clear of the copy and of the car */
  function lhAz(T, port) { return (port ? -.54 : -1.03) + (T - 3.5) * (port ? .05 : .16); }
  function landmarks(T, D, time, st) {
    var i, e, a, x, z, h, w, k;
    /* the town across the bay, swelling as the causeway delivers us */
    e = env(T, -1, -.5, .90, 1.14);
    if (e > .01) {
      k = 1 + smooth(T / 1.12) * .8;
      for (i = 0; i < 46; i++) {
        a = -.40 + i / 45 * 1.75; z = (1050 + rnd(i, 71) * 260) / k; w = 24 + rnd(i, 72) * 28;
        /* two downtowns, one bay between them: a skyline needs a shape */
        h = 14 + rnd(i, 73) * 26 + 128 * Math.exp(-Math.pow((a - .80) / .17, 2)) * (.45 + .55 * rnd(i, 74)) + 74 * Math.exp(-Math.pow((a - .10) / .15, 2)) * (.4 + .6 * rnd(i, 75));
        x = Math.sin(a) * z;
        box(x, seaY, Math.cos(a) * z, 2, w, h, w, rnd(i, 76), 1, 1, 1, 1.35, -a, 0, rnd(i, 77), e);
        if (h > 80) { box(x, seaY + h, Math.cos(a) * z, 0, 1, 20, 1, 0, .05, .02, .08, 0, 0, 0, 0, e); line(x, seaY + h + 20, Math.cos(a) * z, 4, 0, 0, 0, 0, 1.3 * e, .06 * e, .12 * e, 0); }
      }
    }
    /* TRK 03: the same town, now behind us */
    e = env(T, 1.95, 2.3, 2.75, 2.98);
    if (e > .01) for (i = 0; i < 30; i++) {
      a = 3.1416 - .8 + i / 29 * 1.6; z = 560 + rnd(i, 81) * 200; w = 26 + rnd(i, 82) * 26; h = (30 + rnd(i, 83) * 60 + 120 * Math.exp(-Math.pow((a - 3.05) / .28, 2)) * rnd(i, 84));
      box(Math.sin(a) * z, -20, Math.cos(a) * z, 2, w, h, w, rnd(i, 85), 1, 1, 1, 1.2, -a, 0, rnd(i, 86), e);
    }
    /* TRK 04: the mast on the point, and what it is saying */
    e = env(T, 2.9, 3.14, 3.92, 4.24);
    if (e > .01) {
      a = lhAz(T, st.port); z = 250; x = Math.sin(a) * z; var zz = Math.cos(a) * z, y0 = seaY;
      /* the rock: slabs at all angles, highest under the light */
      for (i = 0; i < 13; i++) { var ra = i * 2.4, rr = i ? 7 + i * 2.5 : 0, rw = 21 - i * .75; box(x + Math.cos(ra) * rr, y0 - 5, zz + Math.sin(ra) * rr, 0, rw, 14.5 - i * .62 - rnd(i, 87) * 2.4, rw * .8, 0, .04, .024, .08, 0, ra + rnd(i, 88) * 2, 0, 0, e); }
      /* lighthouse body, then lattice mast */
      box(x, y0 + 7, zz, 0, 6, 17, 6, 0, .42, .36, .55, 0, .4, 0, 0, e); box(x, y0 + 12, zz, 0, 6.2, 4, 6.2, 0, .5, .05, .16, 0, .4, 0, 0, e); box(x, y0 + 24, zz, 0, 4, 3, 4, 0, 1.6, 1.3, .8, 1.2 * e, .4, 0, 0, e); box(x, y0 + 27, zz, 0, 5, 1.4, 5, 0, .3, .04, .1, 0, .4, 0, 0, e);
      for (i = 0; i < 7; i++) { var y1 = y0 + 28 + i * 3.6, ww = 2.6 * (1 - i / 9); line(x - ww, y1, zz, .5, ww * 2 * .85, 3.6, 0, 0, .8 * e, .25 * e, .5 * e, .6); line(x + ww, y1, zz, .5, -ww * 2 * .85, 3.6, 0, 0, .8 * e, .25 * e, .5 * e, .6); }
      var ty = y0 + 28 + 27; line(x, y0 + 28, zz, .45, 0, 27, 0, 0, .7 * e, .5 * e, .9 * e, .6); line(x, ty, zz, 7, 0, 0, 0, 0, .1 * e, .95 * e, 1.1 * e, .1);
      /* carrier rings, facing the listener */
      var rx = Math.cos(a), rz = -Math.sin(a), SEG = 44;
      for (k = 0; k < 4; k++) {
        var p = ((st.rm ? .35 : time * .13) + k / 4) % 1, rad = 6 + p * 92, c = NEON[k & 1], al = e * Math.pow(1 - p, 1.5) * smooth(p * 8) * (1.15 + (st.bass || 0) * .8);
        for (i = 0; i < SEG; i++) {
          var g0 = i / SEG * 6.2832, g1 = (i + 1) / SEG * 6.2832; if (ty + Math.sin(g0) * rad < y0) continue;
          line(x + rx * Math.cos(g0) * rad, ty + Math.sin(g0) * rad, zz + rz * Math.cos(g0) * rad, .75, rx * (Math.cos(g1) - Math.cos(g0)) * rad, (Math.sin(g1) - Math.sin(g0)) * rad, rz * (Math.cos(g1) - Math.cos(g0)) * rad, 0, c[0] * al, c[1] * al, c[2] * al, .6);
        }
      }
    }
  }

  /* ============================================================
     FRAME
     ============================================================ */
  var W = 2, H = 2, spin = 0, lastD = null, hit = { x: -999, y: -999, s: 0 }, moon = [0, 0, 0, 0], lean = 0, sm = { sp: 0 };
  /* one uniform block, refilled: this runs for every program in every pass,
     and a fresh object each time is most of what the collector had to eat */
  var CU = { uVP: null, uCam: null, uPh: null, uAmp: null, uT: 0, uD: 0, uTime: 0, uMir: 0, uFog: 0, uGlow: [0, 0, 0, 0], uSun: null, uMoon: null, uBeat: 0, uTunnel: 0, uBlur: 0, uRes: null, uFold: 0, uBeats: 0 };
  var LAMP_BAY = [1, .5, .4], LAMP_PINK = [1, .14, .75], LAMP_CYAN = [.12, .75, 1], LAMP_SODIUM = [1, .52, .14];
  var PR = new Float32Array(16), VW = new Float32Array(16), VP = new Float32Array(16);
  function common(p, vp, eye, T, D, time, beat, mir) {
    var g = CU.uGlow; g[0] = mood[5]; g[1] = mood[6]; g[2] = mood[7]; g[3] = mood[8];
    CU.uVP = vp; CU.uCam = eye; CU.uPh = ph; CU.uAmp = amp; CU.uT = T; CU.uD = D; CU.uTime = time; CU.uMir = mir; CU.uFog = mood[1]; CU.uSun = sun; CU.uMoon = moon;
    CU.uBeat = beat; CU.uTunnel = tun.a; CU.uBlur = sm.blur; CU.uRes = res; CU.uFold = act ? act.cue.fold : 0; CU.uBeats = beats;
    p.use().set(CU);
    if (p.u('uS')) { gl.uniform3fv(p.u('uS'), skC); gl.uniform1fv(p.u('uSt'), skT); }
  }
  var sun = [0, .1, 0, 0], res = [2, 2], RED = [.92, .035, .075], PEARL = [.80, .78, .92], NOKEY = [0, 1, 0], DARK = [0, 0, 0];
  /* what the acts get to know about this frame */
  var scn = { common: function (p, mir) { common(p, scn.vp, scn.eye, scn.T, scn.D, scn.time, scn.beat, mir); } };

  /* The rest of a frame's working set, made once and refilled. At sixty
     frames a second whatever is made fresh is the collector's to clear, and
     its pauses are frames nobody gets back. */
  var TG = [0, 0, 0], EYE = [0, 0, 0], UPV = [0, 1, 0], RT3 = [0, 0, 0], UP3 = [0, 0, 0], FW3 = [0, 0, 0], CP = [0, 0, 0], PT = [0, 0, 0, 0], PXM = [0, 0], PXS = [0, 0], SUN2 = [0, 0], BOLT = [0, 0, 0];
  var MA = new Float32Array(16), MB = new Float32Array(16), MO = new Float32Array(16), MIR = new Float32Array(16), FLIPY = M.scale(1, -1, 1);
  var DST = { rm: false, blur: 0, bass: 0, port: false }, RIV = { m: new Float32Array(16), r: new Float32Array(16), p: [0, 0, 0], y: 0 };
  var carOn = false, rivOn = false, tanF = 1, SPOT_N = [.20, .17, .8], SPOT_H = [.62, .70, .95];
  /* uniform blocks: one per draw that needs more than the common set */
  var UCAR = { uMo: MO, uPass: 0, uPaint: RED, uWire: [0, 0, 0, 0], uKey: NOKEY, uKeyC: DARK, uPop: 0, uHead: 0, uBrake: 0, uLit: 0, uSpin: 0, uCar: [0, 0, 0, 0], uCp: CP, uFwd: [0, 0, 0], uRgt: [0, 0, 0], uLampA: [0, 0, 0, 0], uWheel: 0, uWh: [0, 0, 0, 0] };
  var URIV = { uMo: RIV.m, uPass: 2, uPaint: PEARL, uWire: [0, 0, 0, 0], uKey: NOKEY, uKeyC: DARK, uPop: 1, uHead: 0, uBrake: 0, uLit: 0, uSpin: 0, uCar: [0, 0, 0, 0], uCp: RIV.p, uFwd: [0, 0, 0], uRgt: [0, 0, 0], uLampA: UCAR.uLampA, uWheel: 0, uWh: UCAR.uWh };
  var UWHL = { uWheel: 1, uWh: [0, 0, 0, 1], uWire: [0, .335, 0, 0] }, ULIN = { uPx: PXS, uFl: 0, uSeaY: 0 }, UTUN = { uTun: [0, TUN_L] };
  var UROAD = { uDs0: 0, uDs1: 0, uCar: [0, 0, 0, 0], uHead: 0, uSpot: [0, 0, 1, 0], uSpotC: SPOT_H }, UGND = { uRow: 0, uSea: 0, uBio: 0 };
  var USKY = { uRay: [0, 0, 0, 0], uR: RT3, uU: UP3, uF: FW3, uCloud: [0, 0], uBolt: DARK, uHaze: 0 }, USTAR = { uPx: PXS, uWarp: 0, uA: 0 };
  var UCONE = { uAir: [0, 0, .85], uVP: VP, uMo: MO, uCam: EYE, uCol: [1, .84, .58, 0] }, URAIN = { uPx: PXS, uFl: 0, uVel: [-1.5, -15, 0], uOff: [0, 0, 0], uCol: [.62, .72, 1, 0] };
  var UFLR = { uC: [0, 0], uAsp: 1, uK: [0, 0, 0, 0] }, UEND = { bloom: 0, thresh: .72, aberr: 0, barrel: 0, vig: 0, grain: 0, t: 0, expo: 1, fade: [1, .985, .94, 0] };
  /* a matrix (or a transformed point) written into an array the caller
     already owns */
  function mId(o) { o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o; }
  function mTr(o, x, y, z) { mId(o); o[12] = x; o[13] = y; o[14] = z; return o; }
  function mSc(o, x, y, z) { mId(o); o[0] = x; o[5] = y; o[10] = z; return o; }
  function mRx(o, a) { var c = Math.cos(a), s = Math.sin(a); mId(o); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; }
  function mRy(o, a) { var c = Math.cos(a), s = Math.sin(a); mId(o); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; }
  function mRz(o, a) { var c = Math.cos(a), s = Math.sin(a); mId(o); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; }
  function mPt(o, m, x, y, z) { for (var r = 0; r < 4; r++) o[r] = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]; return o; }

  /* The passes. Each is drawn twice a frame, once upside down for the wet
     road: mir is +1 for the picture, -1 for the mirror. */
  function solids(mir) {
    scn.common(P.box, mir); E.box.draw(undefined, nb);
    if (ns) { scn.common(P.sgn, mir); P.sgn.tex('uAtl', 0, tex); E.sgn.draw(undefined, ns); }
    if (np) { scn.common(P.plm, mir); E.plm.draw(undefined, np); }
    if (tun.on) { scn.common(P.tun, mir); UTUN.uTun[0] = tun.s; P.tun.set(UTUN); E.tun.draw(); }
    if (act && (mir > 0 || lux)) act.solids(scn, mir);
    if (carOn) drawCar(mir, mir > 0 ? 0 : 2);
    if (rivOn && (mir > 0 || lux)) drawRival(mir);
  }
  /* pass 0 the shell and the cabin, 1 the glass over them, 2 (the mirror)
     both at once with the glass painted black */
  function drawCar(mir, pass) {
    scn.common(P.car, mir);
    UCAR.uMo = mir > 0 ? MO : MIR; UCAR.uPass = pass;
    P.car.tex('uAtl', 0, tex).set(UCAR); E.car.draw();
    if (pass !== 1) wheels(spin, UCAR.uWire[0]);
  }
  function wheels(sp, wire) {
    var wh = UWHL.uWh, wi = UWHL.uWire;
    for (var i = 0; i < 4; i++) { var q = WHEEL[i]; wh[0] = q[0]; wh[1] = q[1]; wh[2] = sp; wi[0] = wire; wi[2] = q[1]; wi[3] = sp * .159; P.car.set(UWHL); E.whl.draw(); }
  }
  function drawRival(mir) {
    scn.common(P.car, mir);
    URIV.uMo = mir > 0 ? RIV.m : RIV.r;
    P.car.tex('uAtl', 0, tex).set(URIV); E.car.draw(); wheels(spin * 1.01, 0);
  }
  function lights(mir, px) {
    scn.common(P.lin, mir); ULIN.uPx = px; ULIN.uFl = px[1] / tanF; ULIN.uSeaY = seaY; P.lin.set(ULIN); if (nl) E.lin.draw(undefined, nl);
  }

  function render(T, time, st) {
    if (!gl || dead || gl.isContextLost()) return false;
    st = st || {}; W = st.W || innerWidth; H = st.H || innerHeight;
    gov.fit(cv, W, H);
    if (ACI.B3D.clock !== undefined) time = ACI.B3D.clock;
    var w = cv.width, h = cv.height, asp = w / h, port = asp < .82, dt = st.dt || 0;
    var Tc = T; if (st.place !== undefined && !st.rm) T = st.place; /* Tc: where the tape is; T: where the car is */
    var D = st.d === undefined ? T * KM : st.d, rm = !!st.rm, beat = rm ? .3 : (st.bass || 0);
    moodAt(T);
    amp[0] = mood[3]; amp[1] = mood[4];
    ph[0] = D * K1 % 6.283185307; ph[1] = (D * K2 + 1.3) % 6.283185307; ph[2] = (D * K3 + .8) % 6.283185307; ph[3] = (D * K4 + 2.1) % 6.283185307;
    var spd = Math.abs(st.v || 0); /* metres per second, scroll included */
    var k = rm ? 1 : Math.min(1, dt * 5); sm.sp += (spd - sm.sp) * k; if (rm) sm.sp = 26;
    sm.blur = rm ? .05 : clamp((sm.sp - 30) / 150, 0, 1);
    /* nitro: a third of a second to arrive, one to let go */
    var tw = ACI.B3D.nitro !== undefined ? ACI.B3D.nitro : (st.turbo && !rm ? 1 : 0); tbv = ACI.B3D.nitro !== undefined ? tw : tbv + (tw - tbv) * Math.min(1, dt * (tw > tbv ? 5 : 2)); if (tbv < .003 || rm) tbv = 0;
    sm.blur = Math.max(sm.blur, tbv * .85);
    /* the record's own beat where there is one, the same tempo where there is not */
    beats = rm ? .3 : (st.beats === undefined ? time * 104 / 60 : st.beats) % 4096;
    /* Mercy is asked for in the governor's own terms (the share of this
       machine's budget it settled at), not in canvas pixels per CSS pixel: a
       phone's budget is under 74% of its width before anything has gone wrong.
       And it is lent, not taken: when the picture climbs back, the cast returns. */
    if (!(GL.force && /glq=/.test(location.search))) { var gh = gov.head(); if (lux && gh < .6) lux = 0; else if (!lux && gh > .78) lux = lux0; }
    lx = lux ? Math.min(1, lx + (rm ? 1 : dt * .5)) : Math.max(0, lx - (rm ? 1 : dt * .7)); /* they leave, they do not vanish; and they walk back on */
    res[0] = w; res[1] = h;

    /* where the car is: right lane until the road runs out of lanes, then
       the middle, then gone up the light */
    var cu = 1.85 * (1 - smooth((T - 4.75) / .3)), cs = T > 5.05 ? Math.pow((T - 5.05) / .8, 3) * 130 : 0;
    var c = camAt(Tc, port);
    /* a phone on its side: the tracklist and the dash take the bottom quarter
       of so short a frame, which is where the finale parks the car. The lift
       comes in with the finale only: before it the car already rides clear,
       and the cast needs the top of the frame. */
    if (!port && H < 480) c.sy += .10 * smooth((Tc - 4.7) / .3);
    if (ACI.B3D.pose) for (var pk in ACI.B3D.pose) c[pk] = ACI.B3D.pose[pk]; /* stills rig */
    var D2R = Math.PI / 180, dist = c.dist, sh = rm ? 0 : clamp(sm.sp / 160, 0, 1);
    if (asp >= .82 && asp < 1.45) dist *= 1 + (1.45 - asp) * .35;
    var az = c.az * D2R, el = c.el * D2R, hd = Math.atan(rsx(0)) * .92;
    var bw = rm ? 0 : Math.sin(time * .43) * .012 + Math.sin(time * .29) * .01;
    az += bw; el += rm ? 0 : Math.sin(time * .37) * .006;
    var tg = roadP(cu, c.ty, 0, TG), fx = Math.sin(hd), fz = -Math.cos(hd);
    tg[0] -= fx * c.tz; tg[2] -= fz * c.tz;
    /* car frame: back = (-fx, -fz), right = (-fz, fx) */
    var ob = Math.cos(az) * Math.cos(el) * dist, or = Math.sin(az) * Math.cos(el) * dist;
    var eye = EYE; eye[0] = tg[0] - fx * ob - fz * or; eye[1] = tg[1] + Math.sin(el) * dist; eye[2] = tg[2] - fz * ob + fx * or;
    var jx = (Math.sin(time * 31) + Math.sin(time * 47.3)) * .006 * sh, jy = (Math.sin(time * 37.7) + Math.sin(time * 53.1)) * .008 * sh;
    eye[0] += jx; eye[1] = Math.max(eye[1] + jy, tg[1] - c.ty + .42);
    var fov = (c.fov + sm.blur * 13 + tbv * 15) * D2R; if (port) fov = Math.min(1.22 + tbv * .2, fov * 1.22);
    tanF = Math.tan(fov / 2); var sx = c.sx, sy = c.sy;
    var near = .2, pr = M.perspTo(PR, fov, asp, near, 3200); pr[8] = -sx; pr[9] = -sy;
    lean += ((-rsx(30) + rsx(0)) * .25 - lean) * (rm ? 1 : Math.min(1, dt * 2));
    UPV[0] = Math.sin(lean) * .6; var vw = M.lookTo(VW, eye, tg, UPV), vp = M.mulTo(VP, pr, vw);
    var fw3 = FW3; RT3[0] = vw[0]; RT3[1] = vw[4]; RT3[2] = vw[8]; UP3[0] = vw[1]; UP3[1] = vw[5]; UP3[2] = vw[9]; fw3[0] = -vw[2]; fw3[1] = -vw[6]; fw3[2] = -vw[10];

    /* the sun: two radii of story. It clears the horizon through TRK 05 and
       then simply keeps coming. */
    /* Up by the top of TRK 06 and then it WAITS, a clean disc with sky over
       it, while the last line is read; the swell is the track's set piece
       and has the second half of the band to itself. */
    var rise = smooth((T - 4.6) / .52), sw = smooth((T - 5.56) / .4), sR = .05 + .10 * rise + .42 * sw;
    sun[1] = sR; sun[0] = sR * (-1 + 1.62 * rise) + sw * .02; sun[2] = smooth((T - 4.3) / .4); /* the glow is up long before the disc is */
    /* the moon hangs over the car: where that is depends on which way the
       frame's operator is looking */
    var mA = port ? -.40 : -.84, me = port ? .17 : .30, mo = env(T, 2.8, 3.15, 4.15, 4.6);
    moon[0] = Math.sin(mA) * Math.cos(me); moon[1] = Math.sin(me); moon[2] = -Math.cos(mA) * Math.cos(me); moon[3] = mo;
    /* water keeps its own level while the road goes over hills */
    var hiSea = smooth((T - 1.3) / .8); seaY = mix(-2.6, -11 - amp[1] * (4.5 * Math.sin(ph[2]) + 1.1 * Math.sin(ph[3])), hiSea);

    var fwd = -fw3[2] / Math.hypot(fw3[0], fw3[2] || .001), hi = 90 + 650 * smooth((fwd + 1.05) / 1.5), lo = -(90 + 650 * smooth((1.05 - fwd) / 1.5));
    if (GL.coarse) { hi *= .85; lo *= .85; }
    scn.T = T; scn.D = D; scn.time = time; scn.rm = rm; scn.port = port; scn.eye = eye; scn.vp = vp; scn.cu = cu; scn.cs = cs; scn.sea = seaY; scn.beat = beat; scn.sp = sm.sp; scn.tb = tbv; scn.blur = sm.blur; scn.lux = lux; scn.lx = lx; scn.fog = mood[1]; scn.look = Math.atan2(fw3[0], -fw3[2]); scn.asp = asp; scn.tanF = tanF; scn.sx = sx;
    DST.rm = rm; DST.blur = sm.blur; DST.bass = beat; DST.port = port;
    dress(T, D, time, DST, eye, lo, hi);

    /* car matrix: follow the tarmac, sit on the springs */
    var cp = roadP(cu, 0, cs, CP), yaw = -Math.atan(rsx(cs)), pit = Math.atan(rsy(cs)), bob = rm ? 0 : Math.sin(time * 17) * .004 + Math.sin(time * 6.1) * .006;
    if (T > 4.6 && !rm) cp[0] += Math.sin(T * 6.3) * .25 * smooth((T - 5) * 4);
    var acc = clamp((st.v || 0) / 200, -.3, .5) * .02;
    var roll = lean * .35, mo3 = M.mulTo(MO, mTr(MA, cp[0], cp[1] + bob, cp[2]), mRy(MB, yaw));
    M.mulTo(mo3, mo3, mRx(MB, pit + acc)); M.mulTo(mo3, mo3, mRz(MB, -roll));
    M.mulTo(MIR, mTr(MA, 0, cp[1] * 2, 0), FLIPY); M.mulTo(MIR, MIR, mo3);
    if (lastD === null || rm) lastD = D; spin = (spin - (D - lastD) / .335) % 6.283185307; lastD = D;
    carOn = T < 5.86; var head = T > 5.2 ? 1 - smooth((T - 5.2) / .3) : 1;
    var pop = rm ? 1 : head, lit = st.lit || 0;
    /* >0: the headlamps look into the lens; <0: the tail bar does */
    var facing = fw3[0] * Math.sin(yaw) + fw3[2] * Math.cos(yaw);
    if (carOn) carLights(cu, cs, head, lit, facing, beat, T, st, time, rm);
    var Q = act ? act.cue : null; rivOn = !!(Q && Q.riv); if (rivOn) rival(Q, facing);
    if (tbv > .01 && Q && Q.spot < tbv) { Q.spot = tbv; Q.su = cu; Q.ss = cs - 4.6; }

    upload(E.box, bx); upload(E.lin, li); upload(E.sgn, sg); upload(E.plm, pm);

    var lampD = Math.ceil(D / LAMP) * LAMP - D; /* the next lamp ahead of the car */
    var lampK = (1 - tun.a) * (1 - smooth((T - 2.8) / .15)), brk = (st.brake || 0) * (1 - smooth((T - 4.8) / .3));
    /* the car's uniforms are the same in the mirror, under the paint and in
       the glass: filled once, sent for each */
    var u4 = UCAR.uLampA; u4[0] = lampD; u4[2] = Math.round((D + lampD) / LAMP) & 1; u4[3] = lampK;
    UCAR.uWire[0] = Q ? Q.wire : 0; UCAR.uKey = Q ? Q.key : NOKEY; UCAR.uKeyC = Q ? Q.keyC : DARK;
    UCAR.uPop = pop; UCAR.uHead = head; UCAR.uBrake = brk; UCAR.uLit = lit; UCAR.uSpin = clamp(sm.sp / 45, 0, 1) * (rm ? .3 : 1);
    u4 = UCAR.uCar; u4[0] = cu; u4[1] = cs; u4[2] = 1 - .4 * smooth((T - 5.2) / .4);
    UCAR.uFwd[0] = -Math.sin(yaw); UCAR.uFwd[2] = -Math.cos(yaw); UCAR.uRgt[0] = Math.cos(yaw); UCAR.uRgt[2] = -Math.sin(yaw);
    if (rivOn) {
      URIV.uHead = Q.rh; URIV.uBrake = Q.rh - 1; URIV.uSpin = clamp(sm.sp / 45, 0, 1); URIV.uCar[0] = Q.ru; URIV.uCar[1] = Q.rs;
      URIV.uFwd[0] = -Math.sin(RIV.y); URIV.uFwd[2] = -Math.cos(RIV.y); URIV.uRgt[0] = Math.cos(RIV.y); URIV.uRgt[2] = -Math.sin(RIV.y);
    }
    var ref = mirror(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ref.f); gl.viewport(0, 0, ref.w, ref.h);
    gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    solids(-1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    PXM[0] = ref.w / 2; PXM[1] = ref.h / 2; lights(-1, PXM);
    if (act && lux) act.holo(scn, -1);
    gl.disable(gl.BLEND); gl.depthMask(true);

    R.begin(w, h);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    solids(1);
    common(P.road, vp, eye, T, D, time, beat, 1);
    UROAD.uDs0 = -lo + 40; UROAD.uDs1 = hi + 40; u4 = UROAD.uCar; u4[0] = cu; u4[1] = cs; u4[2] = carOn ? 1 : 0; UROAD.uHead = carOn ? head * (1 - .5 * smooth((T - 4.6) / .4)) : 0;
    u4 = UROAD.uSpot; u4[0] = Q ? Q.su || 0 : 0; u4[1] = Q ? Q.ss || 0 : 0; u4[2] = Q ? (tbv > .01 && tbv > Q.spot - .01 ? 5.5 : 3.4) : 1; u4[3] = Q ? Q.spot : 0; UROAD.uSpotC = tbv > .01 ? SPOT_N : SPOT_H;
    P.road.tex('uRef', 0, ref.t).set(UROAD);
    E.road.draw();
    common(P.gnd, vp, eye, T, D, time, beat, 1);
    /* one hundred rows of lattice, spent where the lens is looking */
    var rows = Math.round(mix(-92, -8, clamp((fwd + .75) / 1.5, 0, 1)));
    UGND.uRow = rows; UGND.uSea = seaY; UGND.uBio = env(T, 2.95, 3.12, 3.9, 4.2); P.gnd.tex('uRef', 0, ref.t).set(UGND); E.gnd.draw();
    /* sky last among opaques: most of it is already hidden */
    common(P.sky, vp, eye, T, D, time, beat, 1);
    u4 = USKY.uRay; u4[0] = tanF * asp; u4[1] = tanF; u4[2] = sx; u4[3] = sy; USKY.uCloud[0] = mood[9]; USKY.uCloud[1] = mood[10];
    if (Q) { BOLT[0] = Q.bx || 0; BOLT[1] = Q.bz || 0; BOLT[2] = Q.bolt; } USKY.uBolt = Q ? BOLT : DARK; USKY.uHaze = rm ? .4 : smooth((T - 4.7) / .3);
    P.sky.set(USKY); GL.quad(gl);
    gl.enable(gl.BLEND);
    if (carOn) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); drawCar(1, 1); }
    gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    var stars = env(T, .75, 1.6, 4.9, 5.5) * mix(.35, 1, smooth((T - 2.75) / .4)) * (1 - tun.a);
    PXS[0] = w / 2; PXS[1] = h / 2;
    if (stars > .01) { common(P.star, vp, eye, T, D, time, beat, 1); USTAR.uWarp = rm ? env(T, 4.0, 4.5, 4.9, 5.4) * .35 : env(T, 3.95, 4.42, 4.75, 5.35) * (.35 + .65 * sm.blur); USTAR.uA = stars * .95; P.star.set(USTAR); E.star.draw(undefined, E.nStar); }
    lights(1, PXS);
    scn.px = PXS; scn.fl = h / 2 / tanF;
    if (act) { act.glow(scn); act.holo(scn, 1); }
    if (carOn && head > .02) { UCONE.uAir[0] = time % 600; UCONE.uAir[1] = D % 5000 * .55; UCONE.uCol[3] = head * (.10 + mood[1] * 17) * (1 + lit) * (1 - .5 * smooth((T - 4.4) / .4)); P.cone.use().set(UCONE); E.cone.draw(); }
    var rain = env(T, .92, 1.12, 1.86, 2.06);
    if (rain > .01) {
      common(P.rain, vp, eye, T, D, time, beat, 1);
      var rv = clamp(sm.sp, 0, 70) * (st.v < 0 ? -1 : 1), tr = rm ? 0 : time;
      /* rain falls in the world; we are the ones moving */
      URAIN.uFl = h / 2 / tanF; URAIN.uVel[2] = rv; u4 = URAIN.uOff; u4[0] = tr * 1.5; u4[1] = tr * 15; u4[2] = -(D % 4600); URAIN.uCol[3] = .46 * rain; P.rain.set(URAIN); E.rain.draw(undefined, E.nRain);
    }
    /* FIRST LIGHT: the whiteout belongs to the sun. It opens at the disc and
       spreads until it is the frame, then lets go a little so the card that
       follows sits in morning, not in a bulb. */
    var gb = clamp((T - 5.5) / .5, 0, 1), tail = clamp(st.tail || 0, 0, 1);
    if (gb > .002) {
      var sp = mPt(PT, vp, eye[0], eye[1] + sR * 900 * .9, eye[2] - 900), sg2 = .4 + 2.3 * gb * gb;
      gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      UFLR.uC[0] = sp[0] / sp[3]; UFLR.uC[1] = sp[1] / sp[3]; UFLR.uAsp = asp; UFLR.uK[0] = 3.6 * Math.pow(gb, 2.6) * (1 - .84 * smooth(tail)); UFLR.uK[1] = sg2; P.flr.use().set(UFLR); GL.quad(gl);
      gl.enable(gl.DEPTH_TEST);
    }
    if (act) { gl.disable(gl.DEPTH_TEST); var sd = mPt(PT, vp, eye[0], eye[1] + sun[0] * 900, eye[2] - 900); SUN2[0] = sd[0] / sd[3]; SUN2[1] = sd[1] / sd[3]; act.over(scn, SUN2); gl.enable(gl.DEPTH_TEST); }
    gl.depthMask(true); gl.disable(gl.BLEND);

    /* white gold, not paper: nearly all the way, then it settles to a
       morning the end card can sit in */
    var white = smooth((T - 5.84) / .16) * mix(.96, .35, smooth(tail));
    UEND.bloom = mood[2]; UEND.aberr = .005 + sm.blur * .012 + tbv * .013; UEND.barrel = -.10 * tbv; UEND.vig = (.42 + .55 * tbv) * (1 - .7 * gb); UEND.grain = rm ? 0 : .022; UEND.t = time; UEND.expo = 1.06 + .16 * mo; UEND.fade[3] = white;
    R.end(UEND);

    /* where the car ended up on screen, for the tap target */
    var q = mPt(PT, vp, cp[0], cp[1] + .6, cp[2]);
    if (q[3] > .5 && carOn) { hit.x = (q[0] / q[3] * .5 + .5) * W; hit.y = (.5 - q[1] / q[3] * .5) * H; hit.s = 2.4 / (tanF * q[3]) * H / 2; } else hit.s = 0;
    return true;
  }

  var WHEEL = [[.86, -1.33], [-.86, -1.33], [.875, 1.27], [-.875, 1.27]];
  function rival(Q, facing) {
    var p = roadP(Q.ru, 0, Q.rs, RIV.p), y = -Math.atan(rsx(Q.rs)), m = M.mulTo(RIV.m, mTr(MA, p[0], p[1], p[2]), mRy(MB, y)), k, h = Q.rh;
    M.mulTo(m, m, mRx(MB, Math.atan(rsy(Q.rs))));
    var back = clamp(-facing + .25, 0, 1) * h, front = clamp(facing, 0, 1) * h, b = clamp((sm.blur - .12) * 1.4, 0, 1);
    for (k = -1; k <= 1; k += 2) {
      line(Q.ru + k * .61 - .25, .72, Q.rs - 2.2, .55, .5, 0, 0, 1, .6 * back, .03 * h, .1 * back, 0);
      line(Q.ru + k * .62, .72, Q.rs + 1.7, 1.0, 0, 0, 0, 1, (.14 + front) * h, (.15 + front * .95) * h, (.2 + front * 1.1) * h, 0);
      line(Q.ru + k * .62, .5, Q.rs + 2.4, .75, k * 1.2, -.3, 15, 1, .13 * h, .15 * h, .2 * h, 0);
      if (b > .01) line(Q.ru + k * .66, .72, Q.rs - 2.2, .14, 0, 0, -3 - 14 * b, 1, .9 * b, .05 * b, .3 * b, .35);
      line(Q.ru + k * .95, .12, Q.rs - 1.6, .7, 0, 0, 3.2, 1, .0, .22 * h, .30 * h, 0);
    }
    M.mulTo(RIV.r, mTr(MA, 0, p[1] * 2, 0), FLIPY); M.mulTo(RIV.r, RIV.r, m); RIV.y = y;
  }

  function carLights(u, s, head, lit, facing, beat, T, st, time, rm) {
    /* offsets follow the bend because the capsule itself is on the road */
    var back = clamp(-facing + .25, 0, 1), front = clamp(facing, 0, 1), q;
    var br = (1 + .6 * (st.brake || 0)) * (1 + beat * .2);
    line(u - .86, .72, s - 2.2, .62, .5, 0, 0, 1, .55 * back * br, .02 * br, .07 * back * br, 0);
    line(u + .36, .72, s - 2.2, .62, .5, 0, 0, 1, .55 * back * br, .02 * br, .07 * back * br, 0);
    if (head > .02) for (q = -1; q <= 1; q += 2) {
      line(u + q * .62, .72, s + 1.7, .75 + lit * .5, 0, 0, 0, 1, head * (.1 + front * .5 + lit), head * (.08 + front * .42 + lit * .9), head * (.06 + front * .3 + lit * .6), 0);
      if (front > .2) { line(u + q * .62 - 2.2, .72, s + 1.7, .1, 4.4, 0, 0, 1, .34 * front, .22 * front, .42 * front, 0); line(u + q * .62, .72, s + 1.7, 2.6, 0, 0, 0, 1, .16 * front, .11 * front, .1 * front, 0); }
    }
    /* braking: the bar flares sideways the way an old lens takes it */
    var bk = (st.brake || 0) * back * (1 - smooth((T - 4.8) / .3)); if (bk > .02) { line(u - 2.6, .72, s - 2.25, .12, 5.2, 0, 0, 1, .8 * bk, .05 * bk, .12 * bk, 0); line(u - .8, .72, s - 2.25, 1.5, 1.6, 0, 0, 1, .26 * bk, .01, .03 * bk, 0); }
    /* light trails: the tail bar written along the road it has just driven */
    var b = clamp((sm.blur - .12) * 1.4, 0, 1), i, N = 7; if (b > .01) for (q = -1; q <= 1; q += 2) for (i = 0; i < N; i++) { var L = (3 + 19 * b) / N, f = b * Math.pow(1 - i / N, 1.4); line(u + q * (.66 + i * .015), .70 - i * .012, s - 2.25 - i * L, .15 + i * .03, 0, 0, -L, 1, 1.15 * f, .04 * f, .26 * f, .35); line(u + q * .9, .60, s - 2.2 - i * L, .05, 0, 0, -L, 1, 1.1 * f, .3 * f, .08 * f, .5); }
    /* unburnt fuel: a pop or two in the pipes, now and then, more often when
       you lift. Two seconds apart at the closest. */
    if (!rm && T < 5.2) { var n0 = Math.floor(time / 2.3), t = time - n0 * 2.3, hot = rnd(n0, 411) < (st.brake > .3 ? .9 : (T > 1.95 && T < 3 ? .55 : .22)); if (hot) { t -= .5; var p = Math.exp(-Math.pow((t - .06) / .05, 2)) + .7 * Math.exp(-Math.pow((t - .27) / .045, 2)); if (p > .02) { flame(u, s, .55 * p, 1.3 * p, .62 * p, .18 * p, .5 * p); } } }
    if (tbv > .02) { var j = .82 + .18 * Math.sin(time * 53) * Math.sin(time * 31); flame(u, s, 2.9 * tbv * j, .30 * tbv, .55 * tbv, 1.5 * tbv, tbv); line(u, .4, s - 2.4, 2.4, 0, 0, -1.6, 1, .12 * tbv, .16 * tbv, .5 * tbv, 0); }
  }
  /* three pipes, three tongues: colour outside, white in the throat */
  function flame(u, s, len, r, g, b, core) {
    for (var q = -1; q <= 1; q++) {
      line(u + q * .15, .33, s - 2.24, .17, 0, .02 * len, -len * (q ? .86 : 1), 1, r, g, b, 0);
      line(u + q * .15, .33, s - 2.24, .075, 0, .01 * len, -len * .55, 1, 1.4 * core, 1.35 * core, 1.6 * core, .35);
    }
    line(u, .36, s - 2.3, 1.1, 0, 0, 0, 1, r * .4, g * .4, b * .4, 0);
  }

  ACI.B3D = {
    KM: KM, cue: act ? act.cue : null, /* which act is on, and where in it: the app scores it */ ready: false, place: 0, advance: advance, hit: hit,
    supported: function () { return GL.supported(); },
    /* init(canvas, {onReady, onFail, onLost, onRestored}) → bool. False means
       "stay 2D" at once; otherwise onReady or onFail follows when the shaders
       have compiled. */
    init: function (canvas, o) {
      o = o || {};
      cv = canvas;
      gl = GL.create(canvas, { name: 'b3d', power: 'high-performance',
        onLost: function () { dead = true; ACI.B3D.ready = false; if (o.onLost) o.onLost(); },
        onRestored: function () { warm(function (err) {
          if (err || gl.isContextLost()) return;
          try { rt = null; build(); dead = false; ACI.B3D.ready = true; if (o.onRestored) o.onRestored(); } catch (e) { dead = true; }
        }); }
      });
      if (!gl) return false;
      gov = GL.governor('b3d'); /* budgets live in GL.TIERS; it starts from what Side A's sky learned */
      warm(function (err) {
      if (dead || gl.isContextLost()) return; /* onLost has already gone flat; onRestored picks it up */
      try { if (err) throw err; build(); } catch (e) { GL.oops('b3d', e); dead = true; if (o.onFail) o.onFail(); return; }
      /* neon in Arial is not neon: repaint once the tape's faces arrive */
      if (document.fonts && document.fonts.load) Promise.all(["40px Audiowide", "40px Yellowtail", "40px VT323"].map(function (f) { return document.fonts.load(f); })).then(function () {
        if (gl && !dead) { paintAtlas(); if (o.onRepaint) o.onRepaint(); }
      }, function () {});
      ACI.B3D.ready = true;
      if (o.onReady) o.onReady();
      });
      return true;
    },
    render: render,
    tick: function (ms) { if (gov) gov.tick(ms); },
    beaten: function () { return !!(gov && gov.beaten && !GL.force && gov.beaten()); },
    quit: function () { dead = true; var x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  };
  /* for a rig: the shot and the light at any T, and how full the instance
     buffers are (against MAXB, MAXL, MAXS, MAXP) */
  GL.hook('b3d', { camAt: camAt, moodAt: function (T) { moodAt(T); return [].slice.call(skC).concat([].slice.call(skT), mood.slice(1)); }, count: function () { return [nb, nl, ns, np]; } });
})();
