/* ============================================================
   THE WORLD — the whole tape is one camera flight.
   A fixed canvas behind Side A. Scroll position is the flight plan:
   sunset bay -> through the cloud deck -> edge of space -> neon canyon
   -> night city -> rain at street level -> the transmitter masts ->
   the signal itself (tunnel) -> dawn over the bay again.

   Everything lives on one long -z axis in real coordinates, so the
   transitions are just travel: no crossfaded scenes, no cuts. "Idle"
   motion is a treadmill: `drift` slides the repeating content (terrain,
   towers, tunnel wall) under a camera whose place is owned by scroll.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, GL = ACI && ACI.GL;
  var cv = document.getElementById('wdCanvas');
  if (!cv || !GL || !ACI.on || !GL.supported()) return;
  var root = document.documentElement, M = GL.m4, LITE = GL.coarse;

  /* ---------- the map (world z of each place) ---------- */
  var CAN0 = -1500, CAN1 = -3150;      /* canyon */
  var CIT0 = -3230, CIT1 = -6000;      /* city + the wet street */
  var HIL0 = -6060, HIL1 = -7060;      /* mast hills */
  var TUN0 = -7120, TUN1 = -10060;     /* the signal */
  var BAY2 = -10190;                   /* the same bay, at dawn */
  var CITY_L = 990;                    /* tower treadmill period */

  /* ============================================================
     FLIGHT PLAN. Each section gives an arrival (i) and a departure (o);
     whatever is not named inherits BASE. hz is where the horizon sits,
     in half-screens below centre, so framing survives any aspect ratio.
     via = what the journey to the next place passes through: fraction of the
     gap, then only the keys that should differ from a straight blend.
     ============================================================ */
  var KEYS = ['x', 'y', 'z', 'hz', 'yaw', 'roll', 'fov',
    'ar', 'ag', 'ab', 'br', 'bg', 'bb', 'cr', 'cg', 'cb', 'dr', 'dg', 'db',
    'sy', 'si', 'star', 'moon', 'mx', 'cld', 'curve', 'sea', 'lit', 'str', 'grd',
    'fog', 'dc', 'de', 'rain', 'spd', 'tt', 'td', 'ta', 'bloom'];
  var NK = KEYS.length, KI = {};
  KEYS.forEach(function (k, i) { KI[k] = i; });
  function sky(a, b, c, d) {
    return { ar: a[0], ag: a[1], ab: a[2], br: b[0], bg: b[1], bb: b[2], cr: c[0], cg: c[1], cb: c[2], dr: d[0], dg: d[1], db: d[2] };
  }
  /* zenith, high, low, horizon. Amber never touches blue: magenta sits between. */
  var DUSKSKY = sky([.055, .008, .17], [.29, .035, .56], [.86, .07, .66], [1.05, .36, .24]);
  var ORBIT = sky([.012, .002, .05], [.045, .008, .16], [.26, .02, .46], [.95, .12, .72]);
  var NEONSKY = sky([.022, .004, .085], [.08, .012, .24], [.30, .02, .44], [.72, .03, .62]);
  var CITYSKY = sky([.02, .004, .075], [.075, .012, .21], [.27, .02, .38], [.52, .03, .48]);
  var RAINSKY = sky([.02, .005, .08], [.07, .012, .22], [.26, .02, .44], [.62, .04, .58]);
  var MASTSKY = sky([.014, .003, .06], [.06, .01, .20], [.28, .02, .42], [.80, .10, .50]);
  var DEEP = sky([.008, .002, .03], [.012, .004, .05], [.02, .005, .08], [.03, .005, .10]);
  var DAWN = sky([.10, .055, .42], [.48, .13, .80], [1.0, .34, .74], [1.15, .66, .52]);
  var BASE = {
    x: 0, y: 8, z: 0, hz: .4, yaw: 0, roll: 0, fov: .466,
    sy: -.4, si: 0, star: 0, moon: 0, mx: .5, cld: 0, curve: 0, sea: 0, lit: 0, str: 0, grd: 0,
    fog: .0011, dc: 1, de: 1, rain: 0, spd: 0, tt: 0, td: 0, ta: 0, bloom: .5
  };
  function K(pal) {
    var o = {}, i, k;
    for (k in BASE) o[k] = BASE[k];
    for (i = 0; i < arguments.length; i++) for (k in arguments[i]) o[k] = arguments[i][k];
    return KEYS.map(function (n) { return o[n]; });
  }
  var PLAN = [
    { sel: '#top',
      i: K(DUSKSKY, { sy: .085, si: 1, star: .5, cld: 1, sea: 1, fog: .00062, spd: 5, dc: .96, bloom: .36 }),
      o: K(DUSKSKY, { y: 10, z: -40, sy: .05, si: 1, star: .55, cld: 1, sea: 1, fog: .00062, spd: 5, dc: .82, bloom: .36 }),
      /* a climbing turn into the cloud deck */
      via: [[.30, { roll: .035, yaw: -.03 }], [.62, { roll: .075, yaw: -.05 }]] },
    { sel: '#fleet',
      i: K(ORBIT, { y: 430, z: -830, hz: -.20, sy: -.05, si: .4, star: 1, curve: .00026, lit: 1, fog: .0009, dc: .38, de: 1, spd: 5, bloom: .55 }),
      o: K(ORBIT, { y: 396, z: -1100, hz: .14, sy: -.08, si: .3, star: 1, moon: .12, mx: .62, curve: .00026, lit: 1, fog: .0009, dc: .42, de: 1, spd: 7, bloom: .55 }),
      /* roll over the limb and dive; the moon only comes up once we are under the cloud */
      via: [[.42, { roll: -.085, yaw: .05, moon: .3 }], [.74, { roll: -.05, yaw: .02 }]] },
    { sel: '#ethos',
      i: K(NEONSKY, { y: 40, z: -1880, hz: .22, star: 1, moon: 1, mx: .52, grd: 1, fog: .0021, dc: .42, de: 1.1, spd: 26 }),
      o: K(NEONSKY, { y: 32, z: -2370, hz: .13, star: .9, moon: 1, mx: .52, grd: 1, fog: .0019, dc: .42, de: 1.1, spd: 24 }),
      /* the haze thins at the canyon mouth so the skyline is there to fly at */
      via: [[.46, { y: 40, fog: .00155, spd: 19, roll: .03 }]] },
    { sel: '#channels',
      i: K(CITYSKY, { y: 68, z: -3440, hz: .18, star: .5, moon: .8, mx: .4, str: 1, fog: .0021, dc: .42, de: 1.15, spd: 15 }),
      o: K(CITYSKY, { y: 54, z: -4080, hz: .09, star: .35, moon: .5, mx: .4, str: 1, fog: .0024, dc: .42, de: 1.15, spd: 14 }),
      /* peel off the rooftops and down between the towers; rain finds us low */
      via: [[.38, { y: 34, roll: -.07, yaw: .03, rain: .08 }], [.70, { roll: -.03, rain: .5 }]] },
    { sel: '#operator',
      i: K(RAINSKY, { y: 8.5, z: -4960, hz: .10, star: .1, str: 1, fog: .0042, dc: .34, de: 1.2, rain: 1, spd: 4, bloom: .7 }),
      o: K(RAINSKY, { y: 7.8, z: -5290, hz: .15, star: .12, str: 1, fog: .0040, dc: .34, de: 1.2, rain: .9, spd: 4, bloom: .68 }),
      /* the rain gives out before the buildings do: open sky at the end of the street */
      via: [[.46, { y: 14, rain: .22, fog: .0026, star: .55, roll: .035 }], [.72, { y: 27, rain: 0, fog: .0019, star: .85 }]] },
    { sel: '#contact',
      i: K(MASTSKY, { y: 44, z: -6190, hz: .46, star: 1, moon: .9, mx: -.5, grd: 1, fog: .0016, dc: .48, de: 1.15, spd: 0 }),
      o: K(MASTSKY, { y: 57, z: -6480, hz: .32, star: 1, moon: .9, mx: -.5, grd: 1, fog: .0016, dc: .48, de: 1.15, spd: 0 }),
      /* moon out first, then the portal has the sky to itself */
      via: [[.30, { moon: .45 }], [.55, { y: 40, moon: 0, roll: -.03, tt: .25 }]] },
    { sel: '#text',
      i: K(DEEP, { y: 30, z: -7350, hz: 0, fog: .004, dc: .34, de: 1, spd: 13, tt: 1 }),
      o: K(DEEP, { y: 30, z: -7740, hz: 0, fog: .004, dc: .34, de: 1, spd: 13, tt: 1 }) },
    { sel: '#deck',
      i: K(DEEP, { y: 30, z: -8230, hz: 0, fog: .004, dc: .44, de: 1.05, spd: 26, td: 1 }),
      o: K(DEEP, { y: 30, z: -8560, hz: 0, fog: .004, dc: .44, de: 1.05, spd: 26, td: 1 }) },
    { sel: '#arcade',
      i: K(DEEP, { y: 30, z: -9080, hz: 0, fog: .004, dc: .44, de: 1, spd: 20, ta: 1 }),
      o: K(DEEP, { y: 30, z: -9330, hz: 0, fog: .004, dc: .44, de: 1, spd: 17, ta: 1 }),
      /* first light is waiting outside long before the walls end */
      via: [[.34, sunup({ y: 30, z: -9640, dc: .46, spd: 10, hz: .02, ta: 1 })], [.72, sunup({ y: 24, z: -9990, dc: .50, spd: 6, hz: .10, ta: 1 })]] },
    { sel: 'footer.footer',
      i: K(DAWN, { y: 13, z: BAY2 + 5, hz: .18, sy: .05, si: 1, star: .25, cld: 1, sea: 1, fog: .0006, spd: 5, dc: .5, de: .95, bloom: .38 }),
      o: K(DAWN, { y: 8, z: BAY2 - 25, hz: -.02, sy: .19, si: 1.05, star: .15, cld: 1, sea: 1, fog: .0006, spd: 5, dc: .40, de: 1, bloom: .38 }) }
  ];
  function sunup(o) {
    var d = { sy: -.02, si: 1, star: .3, cld: 1, sea: 1, fog: .0007, bloom: .42 }, k;
    for (k in DAWN) d[k] = DAWN[k];
    for (k in o) d[k] = o[k];
    return d;
  }

  /* ============================================================
     SHADERS
     ============================================================ */
  /* Shared by every piece of geometry: haze that agrees with the painted
     sky, so solids dissolve INTO the horizon instead of into a flat grey. */
  var COM = GL.NOISE + [
    'uniform vec3 uCam,uFogC,uFogS;uniform float uFogK,uT,uDr;uniform vec4 uAu;', /* bass beat level high */
    'vec3 haze(vec3 c,vec3 p){vec3 d=p-uCam;float l=length(d);float f=1.-exp(-pow(l*uFogK,1.4));d/=l;',
    ' vec3 h=uFogC*mix(1.,.45,smoothstep(0.,.35,d.y))+uFogS*pow(max(-d.z,0.),14.);return mix(c,h,f);}',
    'float gate(float z,float a,float b){return smoothstep(a+90.,a-90.,z)*smoothstep(b-90.,b+90.,z);}',
    ''].join('\n');
  /* derivatives only exist in fragment shaders. street() is the paint and
     sheen on the avenue, shared by the bare road and by the mirrored towers
     seen in it, so the surface reads as one wet plane. */
  var COF = COM + 'float line(float x,float w){float f=fwidth(x);float d=abs(fract(x-.5)-.5);return (1.-smoothstep(w,w+max(f,1e-4)*1.5,d))*clamp(1.4-f*2.6,0.,1.);}\n' + [
    'vec3 street(vec2 p){float t=length(p-uCam.xz);float la=line(p.x/11.+.5,.008)*step(.5,fract((p.y-uDr)*.055))*step(abs(p.x),12.);float k=abs(abs(p.x)-18.5);',
    ' return vec3(1.,.70,.30)*la*.55*exp(-t*.008)+PINK*(exp(-k*2.2)*.55+exp(-k*.30)*.07)*exp(-t*.004);}',
    ''].join('\n');

  var SKY_FS = COF + [
    'in vec2 v;out vec4 o;uniform sampler2D N;uniform mat3 uB;uniform vec2 uF;',
    'uniform vec3 uA,uBb,uC,uD;uniform vec4 uSun,uG,uS;uniform vec3 uM;uniform float uOz,uSp;',
    'vec3 grad(float e){vec3 c=mix(uD,uC,smoothstep(0.,.11,e));c=mix(c,uBb,smoothstep(.07,.34,e));return mix(c,uA,smoothstep(.24,.85,e));}',
    'vec3 sunC(float y){vec3 c=mix(vec3(1.,.06,.52),vec3(1.,.30,.22),smoothstep(-1.,-.25,y));c=mix(c,vec3(1.,.55,.06),smoothstep(-.35,.3,y));return mix(c,vec3(1.,.88,.26),smoothstep(.1,1.,y));}',
    /* slats: thickness grows toward the waterline and the cuts crawl, like the logo */
    'float slat(float y){float k=.22-y;if(k<0.)return 1.;float s=fract(k*6.2-uT*.05),w=.10+.52*k,f=fwidth(k)*6.2+.01;return 1.-smoothstep(0.,f,s)*smoothstep(w+f,w,s);}',
    'vec2 sunQ(vec3 r,float e){return vec2(r.x/max(-r.z,.02),e/max(-r.z,.02)-uSun.y)/uSun.x;}',
    'vec3 glow(vec2 q){float d=length(q*vec2(.82,1.));return smoothstep(.25,1.25,length(q)+.18)*(vec3(1.,.30,.30)*.55*exp(-max(d-1.,0.)*1.9)+vec3(.95,.05,.62)*.42*exp(-d*.42))*uSun.z*(1.+uAu.x*.45);}',
    'float stars(vec2 p,float th){vec2 i=floor(p),f=fract(p)-.5;float h=hash2(i);if(h<th)return 0.;vec2 c=vec2(hash2(i+7.1),hash2(i+3.7))-.5;',
    ' float tw=.65+.35*sin(uT*(1.+h*3.)+h*400.);return tw*smoothstep(.17,.0,length(f-c*.6))*(h-th)/(1.-th);}',
    'vec3 sky(vec3 r,float e){vec3 c=grad(e);vec2 q=sunQ(r,e);float fr=smoothstep(.0,.3,-r.z);',
    /* cloud banks: density sampled twice, once toward the sun; the difference is the light */
    ' vec4 cl=vec4(0.);if(uS.z>.01&&e>0.){vec2 u=r.xz/(e+.10);u=vec2(u.x*.052,u.y*.085)+vec2(uT*.0011,uDr*.0002);',
    '  float n=texture(N,u).r+.42*(texture(N,u*3.1+.37).r-.5);vec2 tl=vec2(-r.x*.02,.016);float m=texture(N,u+tl).r+.42*(texture(N,(u+tl)*3.1+.37).r-.5);',
    '  float den=smoothstep(.50,.74,n)*smoothstep(.015,.10,e)*smoothstep(.95,.42,e);float li=clamp((n-m)*3.4+.42,0.,1.);float near=exp(-length(q)*.28);',
    '  vec3 sh=mix(uBb*.55,uC*.42,smoothstep(.4,.0,e));vec3 lt=mix(uC*1.05,vec3(1.,.36,.48),near)+vec3(1.,.55,.25)*near*.35;',
    '  cl=vec4(mix(sh,lt,li*li),den*.88*uS.z);}',
    ' if(uSun.z>.01){c+=glow(q)*fr;}',
    ' if(uS.x>.01){float up=smoothstep(.06,.42,e);vec2 a=vec2(atan(r.x,-r.z),e);',
    '  float s=stars(a*46.,.80)+.8*stars(a*91.+9.,.86);vec3 sc=mix(vec3(1.,.72,.95),vec3(.62,.95,1.),hash2(floor(a*46.)+2.));',
    '  float mw=exp(-pow((e-.62+a.x*.42)*3.4,2.));float mn=texture(N,a*vec2(.35,.6)).r;',
    '  c+=(sc*s*1.25+(mix(vec3(.30,.04,.42),vec3(.05,.16,.36),mn))*mw*pow(mn,2.)*1.0)*up*uS.x;}',
    ' if(uS.y>.01){vec2 k=vec2(r.x/max(-r.z,.02)-uM.x,e/max(-r.z,.02)-uM.y)/uM.z;float d=length(k);float fw=.03;',
    '  if(r.z<0.){vec3 mc=vec3(.90,.95,1.18)*(1.15+.7*texture(N,k*.16+.2).r)*(.72+.34*clamp(1.-length(k-vec2(-.35,.4)),0.,1.));',
    '  c=mix(c,mc,smoothstep(1.,1.-fw,d)*uS.y);c+=vec3(.40,.34,.95)*.24*exp(-max(d-1.,0.)*1.5)*uS.y*step(1.-fw,d);}}',
    ' float dk=smoothstep(1.,1.-.012/uSun.x*.2,length(q))*fr*smoothstep(.55,.95,uSun.z),disc=dk*slat(q.y);c=mix(c,uC*vec3(.62,.30,.72),dk*.9);',
    ' c=mix(c,sunC(q.y)*(1.04+uAu.x*.35),disc*smoothstep(-.004,.004,e));',
    ' return mix(c,cl.rgb,cl.a*mix(1.,.55,disc));}',
    /* what the water sees: no slats, no stars, just light */
    'vec3 refl(vec3 r){float e=max(r.y,0.);vec3 c=grad(e*1.15);vec2 q=sunQ(r,e);c+=glow(q)*1.1;float d=smoothstep(1.25,.75,length(q*vec2(1.,.55)));return mix(c,sunC(q.y*.8-.1)*1.12,d*uSun.z*.9);}',
    'void main(){vec2 s=v*2.-1.;vec3 r=normalize(uB*vec3(s*uF,-1.));float k=uS.w,h=uCam.y,b=r.y,a=.5*k*(1.-b*b),D=b*b-4.*a*h;',
    ' float e=b+sqrt(2.*k*h*(1.-b*b));vec3 c;',
    ' if(D>0.&&b<0.){float t=2.*h/(-b+sqrt(D));vec3 p=uCam+r*t;vec2 w=vec2(p.x,p.z-uOz);float fk=1.-exp(-pow(t*uFogK,1.4));vec3 hor=mix(uD,uC,.25);c=vec3(0.);',
    /* --- the bay --- */
    '  if(uG.x>.01){vec2 u=w/92.;vec4 n1=texture(N,u+vec2(.004,.017)*uT),n2=texture(N,u*3.7+vec2(-.013,.03)*uT);',
    '   vec2 g=(n1.gb-.5)*1.1+(n2.gb-.5)*.9;float far=smoothstep(500.,20.,t);vec3 n=normalize(vec3(-g.x*(.16+.34*far),1.,-g.y*(.24+.62*far)));',
    '   vec3 q=reflect(r,n);q.y=abs(q.y);q=normalize(q);float fr=.14+.86*pow(1.-max(dot(n,-r),0.),4.);vec3 deep=mix(vec3(.035,.003,.13),uBb*.30,.4);',
    '   vec3 sea=mix(deep,refl(q),clamp(fr*.9,0.,1.));',
    /* sun road: energy that survives the mip-flattened distance */
    '   float rd=abs(p.x-uCam.x)/(t*(uSun.x*.62)+3.);sea+=sunC(.1+g.y)*exp(-rd*rd*1.6)*smoothstep(-.10,.55,g.y+n2.a*.35-.12)*uSun.z*.42;',
    /* the brand grid, floated on the swell */
    '   vec2 gp=(vec2(w.x,w.y-uDr)+g*3.2)/11.;float gl=max(line(gp.x,.012),line(gp.y,.012));sea+=mix(PINK,vec3(1.,.25,.75),fk)*gl*(.85+uAu.x*1.1+uAu.y*.4)*exp(-t*.0040);',
    /* skyline light spilling down the water */
    '   float az=r.x/max(-r.z,.02);float col=texture(N,vec2(az*2.3+.1,.31)).a;sea+=mix(vec3(1.,.2,.7),vec3(.1,.8,1.),step(.5,fract(col*7.)))*pow(col,3.)*1.4*exp(-pow((t-420.)/420.,2.)*3.)*(.4+n2.g)*step(200.,t)*smoothstep(.10,.3,abs(az));',
    /* sand spits either side, with a neon tideline */
    '   float sh=uSp*(34.+13.*sin(w.y*.021)+7.*sin(w.y*.053+1.))+(n1.r-.5)*5.;float d=abs(p.x)-sh;float land=smoothstep(0.,.8+t*.004,d);',
    '   vec3 sand=mix(vec3(.045,.004,.10),vec3(.30,.02,.27),smoothstep(26.,0.,d))*(.55+.8*n2.r)+vec3(.22,.02,.2)*exp(-t*.02)*n1.a*.4;sea=mix(sea,sand,land*step(-330.,w.y));',
    '   float ed=(d+.6+.8*sin(uT*.7+w.y*.05));sea+=mix(CYAN,vec3(1.,.4,.95),.45)*exp(-abs(ed)*1.1)*.75*exp(-t*.006)*step(-330.,w.y);',
    '   c+=mix(sea,hor,fk*.8)*uG.x;}',
    /* --- from orbit: coasts, street lamps, thin cloud --- */
    '  if(uG.y>.01){vec2 u=vec2(p.x,p.z-uDr*2.)/1500.;float la=texture(N,u*.8+.13).r;float land=smoothstep(.41,.47,la);vec3 e1=mix(vec3(.012,.012,.07),vec3(.045,.006,.10),land);',
    '   float den=land*smoothstep(.42,.72,texture(N,u*2.1+.5).a);vec2 cp=u*330.;vec2 ci=floor(cp);float hh=hash2(ci);vec2 jt=(vec2(hash2(ci+11.),hash2(ci+23.))-.5)*.5;float px=fwidth(cp.x)+fwidth(cp.y);',
    '   float dot1=smoothstep(.34,.04,length(fract(cp)-.5-jt))*step(1.-.80*den,hh)*(.45+1.3*hash2(ci+31.));float rf=abs(texture(N,u*3.3).a-.5);float road=smoothstep(.022,.0,rf)*land*(.3+den);',
    '   dot1=mix(dot1,den*den*.22,clamp(px*.8-.35,0.,1.));vec3 lc=mix(vec3(1.,.48,.30),mix(PINK,CYAN,step(.93,hash2(ci+4.))),step(.70,hash2(ci+1.)));',
    '   e1+=lc*dot1*1.9+vec3(1.,.30,.42)*(road*.55+den*den*.16);e1+=vec3(.0,.35,.5)*exp(-abs(la-.44)*90.)*.35;',
    '   float w1=smoothstep(.54,.86,texture(N,u*1.6+vec2(uT*.0004,.2)).r+.25*(texture(N,u*6.).r-.5));e1=mix(e1,vec3(.17,.045,.32),w1*.78);',
    '   float lim=exp(-e*-5.5);c+=(mix(e1,uC*1.1,clamp(lim*.62,0.,1.)))*uG.y;}',
    /* --- wet street --- */
    '  if(uG.z>.01){vec2 u=vec2(p.x,p.z-uDr);float wt=texture(N,u*.021).r;vec2 g=texture(N,u*.09).gb-.5;vec3 q=normalize(vec3(r.x+g.x*.25,-b,r.z));vec3 st=vec3(.016,.006,.045)+grad(q.y*2.2)*(.16+.80*smoothstep(.40,.62,wt))*(.25+.75*pow(1.+b,3.));',
    '   float sk=texture(N,vec2(r.x/max(-r.z,.02)*1.7+g.x*.06,.62)).a;st+=mix(PINK,CYAN,step(.55,fract(sk*9.)))*pow(sk,3.)*.55*(.3+wt)*exp(b*2.2);st+=street(p.xz);c+=mix(st,hor,fk)*uG.z;}',
    /* --- grid plain --- */
    '  if(uG.w>.01){vec2 u=vec2(p.x,p.z-uDr)/7.;float gl=max(line(u.x,.02),line(u.y,.02));vec3 g=vec3(.018,.004,.055)+mix(PINK,CYAN,.35)*gl*.35*exp(-t*.006);c+=mix(g,uD,fk)*uG.w;}',
    '  float tot=uG.x+uG.y+uG.z+uG.w;c=c/max(tot,1.)+uD*max(1.-tot,0.);',
    ' }else c=sky(r,e);',
    /* limb: the thin bright line the whole altitude shot hangs on */
    ' if(k>0.){float lm=k*3850.;c+=(vec3(1.,.62,.92)*exp(-abs(e)*210.)*.85+vec3(1.,.10,.72)*exp(-abs(e-.008)*42.)*.42+vec3(.34,.10,1.)*exp(-max(e,0.)*13.)*.30*step(0.,e))*lm;}',
    ' o=vec4(max(c,0.),1.);}'].join('\n');

  /* Towers. One unit box, instanced; the treadmill and the "city limits"
     gate live in the vertex shader so the CPU never touches a building. */
  var CITY_VS = COM + [
    'in vec3 pos,nrm;in vec4 a,b;uniform mat4 uVP;uniform vec4 uW;uniform vec2 uGt;uniform float uMir,uSp;out vec3 P,Q,Nn;flat out vec4 I;out float H;',
    'void main(){float z=a.y,far=1.;if(uW.x>0.){z+=uDr;float top=uCam.z+70.;z=top-mod(top-z,uW.x);far=smoothstep(top-uW.x,top-uW.x+130.,z);}z+=uW.y;float g=uW.x>0.?gate(z,uGt.x,uGt.y)*far:1.;',
    ' vec3 s=vec3(a.z,b.x*g,a.w);vec3 w=vec3(a.x*mix(1.,uSp,step(uW.x,0.)),b.y*g,z);Q=vec3(pos.x*s.x,(pos.y+.5)*s.y,pos.z*s.z);P=w+Q;H=s.y;Nn=nrm;I=vec4(b.z,b.w,s.xz);',
    ' vec3 R=P;R.y*=uMir;P=R;gl_Position=uVP*vec4(R,1.);if(g<.01)gl_Position=vec4(2.,2.,2.,1.);}'].join('\n');
  var CITY_FS = COF + [
    'in vec3 P,Q,Nn;flat in vec4 I;in float H;out vec4 o;uniform float uMir,uSil;uniform sampler2D N;',
    'void main(){float sd=I.x,ty=I.y;vec3 hue=ty<1.?PINK:ty<2.?CYAN:ty<3.?vec3(1.,.55,.18):VIOLET;',
    ' float side=1.-abs(Nn.y);float u=abs(Nn.x)>.5?Q.z:Q.x;float wd=abs(Nn.x)>.5?I.w:I.z;',
    ' vec3 base=mix(vec3(.030,.008,.075),vec3(.012,.003,.035),clamp(Q.y/90.,0.,1.));base+=vec3(.30,.01,.26)*exp(-Q.y*.045)*side*(1.-uSil);base*=.75+.25*Nn.z;',
    ' vec2 c=vec2(u/2.15+.5,Q.y/3.0);vec2 id=floor(c),f=fract(c);float px=max(fwidth(c.x),fwidth(c.y));float hh=hash2(id+sd*57.);float fl=hash2(vec2(id.y,sd*91.));',
    ' float on=step(.60+.25*sin(sd*40.),hh*.75+fl*.35);float blink=hash2(id*1.7+floor(uT*.13+hh*9.));on*=step(.06,blink);',
    ' float win=smoothstep(.14,.22,f.x)*smoothstep(.86,.78,f.x)*smoothstep(.24,.32,f.y)*smoothstep(.82,.74,f.y);float av=mix(win*on,.16,smoothstep(.35,1.1,px));',
    ' vec3 wc=mix(vec3(1.,.50,.36),mix(vec3(1.,.28,.80),vec3(.35,.85,1.),step(.86,hash2(id+9.))),step(.62,hash2(id+sd)));wc=mix(wc,hue,.28);',
    ' float inr=mix(mix(.55,1.25,f.y)*mix(1.,.35+.65*step(.30,fract(f.x*5.)),step(.72,fract(hh*23.)))*mix(1.,.12,step(f.y,.30+.45*fract(hh*51.))*step(.45,fract(hh*17.))),1.,smoothstep(.06,.30,px));vec3 col=base+wc*av*inr*side*(.72+.45*fract(hh*7.)+uAu.x*.35)*step(2.,Q.y);',
    /* roofline tube + corner tubes, brighter on the beat */
    ' float aw=fwidth(Q.y)+.02;float crown=smoothstep(.55+aw,.25,abs(Q.y-H+.7));float edge=smoothstep(.45+fwidth(u),.12,wd*.5-abs(u))*step(2.5,ty);',
    ' float bandz=ty>1.&&ty<2.?smoothstep(.40+aw,.12,abs(fract(Q.y/14.)*14.-7.))*.55:0.;',
    ' col+=hue*(crown*1.35+edge*.9+bandz)*side*(.85+uAu.x*.9+uAu.y*.5)*mix(1.,.8,uSil);col+=hue*.06*step(.5,Nn.y);',
    ' if(uMir<0.){float ds=length(P.xz-uCam.xz);vec3 rp=uCam+(P-uCam)*uCam.y/max(uCam.y-P.y,.01);float w=texture(N,vec2(rp.x,rp.z-uDr)*.021).r;col=col*exp(P.y*.022)*(.16+.80*smoothstep(.34,.62,w))+vec3(.014,.003,.036)+street(rp.xz);}',
    ' o=vec4(haze(col,P),1.);}'].join('\n');

  var TER_VS = COM + [
    'in vec2 ij;uniform mat4 uVP;uniform float uZc,uUp;uniform vec2 uGr;uniform vec4 uTg;out vec3 P;out vec2 G;out float Hh,Al;',
    'float path(float z){return sin(z*.0052)*30.+sin(z*.0131)*10.;}',
    'float ridge(vec2 p){float n=vnoise(p)*2.-1.;return 1.-abs(n);}',
    'void main(){float zc=uZc-ij.y*8.,x=(ij.x)*8.;float z=zc+uDr;float d=abs(x-path(zc));float m=smoothstep(20.,120.,d);',
    ' float r=ridge(vec2(x,zc)*.012);float h=m*(8.+r*r*86.+ridge(vec2(x,zc)*.034+5.)*26.)+smoothstep(140.,460.,d)*70.*ridge(vec2(x,zc)*.0042+3.);',
    ' float g=gate(z,uTg.x,uTg.y)+gate(z,uTg.z,uTg.w)*.42;g*=uUp;P=vec3(x,h*g+.02,z);G=vec2(x,zc)/8.;Hh=h;Al=uUp*smoothstep(uGr.y,uGr.y-14.,ij.y)*smoothstep(uGr.x,uGr.x-9.,abs(ij.x));gl_Position=uVP*vec4(P,1.);if(g<.004)gl_Position=vec4(2.,2.,2.,1.);}'].join('\n');
  var TER_FS = COF + [
    'in vec3 P;in vec2 G;in float Hh,Al;out vec4 o;',
    'void main(){vec3 n=normalize(cross(dFdx(P),dFdy(P)));if(n.y<0.)n=-n;float l=length(P-uCam);float t=clamp(Hh/110.,0.,1.);',
    ' vec3 c=vec3(.016,.004,.05)+vec3(.13,.008,.20)*max(dot(n,normalize(vec3(.3,.35,-1.))),0.)*(.4+t)+vec3(.02,.07,.13)*max(dot(n,normalize(vec3(-.8,.4,.4))),0.)*t;',
    ' float g=max(line(G.x,.022),line(G.y,.022));vec3 lc=mix(PINK,CYAN,smoothstep(.12,.72,t));',
    /* pulses run up the valley; bass opens them up */
    ' float pu=pow(.5+.5*sin(G.y*.16+uT*2.2),18.);c+=lc*g*(.62+uAu.x*.8+pu*(1.1+uAu.y*1.4));c+=lc*exp(-Hh*.10)*.035;o=vec4(haze(c,P)*Al,Al);}'].join('\n');

  /* Palms: a real mesh, back-lit. Kept near black, because a silhouette
     is what makes the sky behind it look like light. */
  var PALM_VS = COM + [
    'in vec3 pos;in vec3 at;in vec4 a,b;uniform mat4 uVP;uniform float uSp,uOz;out vec3 P;out vec3 T;',
    'void main(){float c=cos(b.x),s=sin(b.x);vec3 p=pos;float w=at.x;float g=uT*(.75+b.z*.3)+b.y*40.;p.x+=(sin(g)*.030+sin(g*2.3+at.z*9.)*.014)*w;p.y+=sin(g*1.7+at.z*14.)*.020*w;',
    ' p=vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z)*a.w;float lean=b.w;p.x+=lean*p.y*p.y/a.w;P=p+vec3(a.x*uSp,a.y,a.z+uOz);T=at;gl_Position=uVP*vec4(P,1.);}'].join('\n');
  var PALM_FS = COF + [
    'in vec3 P;in vec3 T;out vec4 o;void main(){vec3 c=vec3(.016,.001,.042);float bl=pow(max(-normalize(P-uCam).z,0.),5.);',
    ' c+=vec3(.62,.03,.40)*T.y*T.y*(.18+.42*bl);c+=vec3(.0,.20,.28)*(1.-T.y)*.07;o=vec4(haze(c,P),1.);}'].join('\n');

  var STR_VS = COM + [
    'in vec3 pos,nrm;in vec4 a,b,c;uniform mat4 uVP;out vec3 P,Nn;out vec4 C;',
    'void main(){vec3 t=b.xyz-a.xyz;float L=length(t);t/=L;vec3 s=normalize(cross(abs(t.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.),t)),u=cross(t,s);',
    ' P=a.xyz+t*(pos.z+.5)*L+s*pos.x*a.w+u*pos.y*a.w;Nn=s*nrm.x+u*nrm.y+t*nrm.z;C=vec4(c.rgb,b.w);gl_Position=uVP*vec4(P,1.);}'].join('\n');
  var STR_FS = COF + 'in vec3 P,Nn;in vec4 C;out vec4 o;void main(){vec3 c=C.rgb*(.35+.65*max(Nn.x*.7+Nn.y*.4,0.))+C.rgb*C.a*(1.+uAu.y);o=vec4(haze(c,P),1.);}';

  var JET_VS = COM + 'in vec3 pos,nrm;uniform mat4 uVP,uMo;out vec3 P,Nn,L;void main(){vec4 w=uMo*vec4(pos,1.);P=w.xyz;L=pos;Nn=mat3(uMo)*nrm;gl_Position=uVP*w;}';
  var JET_FS = COF + [
    'in vec3 P,Nn,L;out vec4 o;void main(){vec3 n=normalize(Nn),d=normalize(uCam-P);float rim=pow(1.-abs(dot(n,d)),2.5);',
    ' vec3 c=vec3(.045,.02,.10)+vec3(.55,.62,.95)*.22*max(n.y,0.)+vec3(1.,.16,.66)*max(-n.z,0.)*.34+vec3(1.,.2,.75)*rim*.55;',
    ' float w=step(.72,fract(L.z*3.2))*step(abs(L.y-.12),.05)*step(.35,abs(L.x))*step(-4.2,L.z)*step(L.z,3.2);c+=vec3(1.,.8,.5)*w*.9;',
    ' c+=PINK*step(abs(L.y+.02),.05)*step(.40,abs(L.x))*step(abs(L.x),.60)*.8;o=vec4(haze(c,P),1.);}'].join('');

  /* The wall pinches shut at the end of the mesh, so its far edge is never a
     hole in the sky; past the real exit it is transparent and dawn gets in.
     Seen from far outside the end fades instead, so the portal materialises
     over the hills rather than irising open. */
  var TUN_VS = COM + [
    'in vec2 aj;uniform mat4 uVP;uniform vec2 uGt;uniform vec3 uTs;uniform sampler2D uH;out vec3 P;out vec2 U;out float Sp,Al;',
    'vec2 bend(float w){return vec2(sin(w*.0105)*15.+sin(w*.0237)*4.,sin(w*.0083+1.)*9.);}',
    'void main(){float z=uCam.z+8.-aj.y*3.3;float w=z-uDr;float th=aj.x*6.28318;float b=abs(fract(aj.x+.25)*2.-1.);',
    ' Sp=textureLod(uH,vec2(b*.92+.02,aj.y/126.),0.).r;float R=23.-Sp*(4.*uTs.x+11.*uTs.y+1.2*uTs.z);R+=44.*exp(-(uGt.x-z)/26.)*step(z,uGt.x);R*=1.-smoothstep(118.,126.,aj.y);',
    ' float k=uTs.z;vec2 d=vec2(cos(th),sin(th));float sq=1./max(abs(d.x),abs(d.y));d*=mix(1.,sq*.88,k);', /* the arcade is square */
    ' float g=smoothstep(uGt.x,uGt.x-14.,z)*gate(z,1e6,uGt.y+40.);vec2 c=bend(w)*smoothstep(uGt.x,uGt.x-300.,z)*smoothstep(uGt.y,uGt.y+300.,z);P=vec3(c.x+d.x*R,30.+c.y+d.y*R,z);U=vec2(aj.x,w);Al=g*mix(1.,smoothstep(126.,102.,aj.y),smoothstep(uGt.x+230.,uGt.x+330.,uCam.z));gl_Position=uVP*vec4(P,1.);if(z>uGt.x)gl_Position=vec4(2.,2.,2.,1.);}'].join('\n');
  var TUN_FS = COF + [
    'in vec3 P;in vec2 U;in float Sp,Al;out vec4 o;uniform vec3 uTs;uniform vec2 uGt;',
    'const int INV[24]=int[24](24,60,126,219,255,36,90,165, 60,126,255,153,255,102,90,129, 24,60,126,255,255,126,60,24);',
    'void main(){float l=length(P-uCam);float fd=exp(-l*.0085)*smoothstep(4.,26.,l);vec3 c=vec3(.010,.003,.030);vec3 e=vec3(0.);',
    ' if(uTs.x>.01){vec2 q=vec2(U.x*52.,U.y/3.6);vec2 i=floor(q);float lane=hash(i.x+3.);float y=q.y+floor(uT*(1.+lane*3.))*step(.3,lane);i.y=floor(y);vec2 f=vec2(fract(q.x),fract(y));',
    '  float h=hash2(i);float on=step(.74,h);vec2 sx=floor(vec2(f.x*2.,f.y*3.));float bit=step(.42,hash2(i*3.1+sx+7.));vec2 sf=fract(vec2(f.x*2.,f.y*3.));',
    '  float bx=step(.08,sf.x)*step(sf.x,.92)*step(.08,sf.y)*step(sf.y,.92);float px=max(fwidth(q.x),fwidth(q.y));float a=mix(on*bit*bx,.13,smoothstep(.5,1.6,px));',
    '  vec3 k=mix(vec3(.16,1.,.42),CYAN,step(.55,hash2(i+5.)));k=mix(k,PINK,step(.90,hash2(i+8.)));e+=k*a*(.7+1.1*fract(h*13.)+uAu.x)*uTs.x;',
    '  e+=vec3(.0,.55,.42)*line(U.x*13.,.006)*.5*uTs.x;}',
    ' if(uTs.y>.01){float a=line(U.x*48.,.045),b=line(U.y/6.6,.03);vec3 k=mix(mix(VIOLET,PINK,smoothstep(.02,.30,Sp)),vec3(1.,.62,.18),smoothstep(.42,.85,Sp));k=mix(k,CYAN,step(.5,fract(U.y/52.8))*.55*(1.-smoothstep(.1,.4,Sp)));',
    '  e+=k*(max(a,b)*(.55+Sp*2.2)+Sp*Sp*.55)*uTs.y;}',
    ' if(uTs.z>.01){vec2 q=vec2(U.x*24.,U.y/6.2+step(.5,fract(floor(U.x*24.)*.5))*.5);vec2 i=floor(q),f=fract(q);float h=hash2(i+31.);vec2 g=(f-.5)*1.45+.5;',
    '  float s=0.;if(h>.52&&g.x>0.&&g.x<1.&&g.y>0.&&g.y<1.){ivec2 b=ivec2(g*8.);int k=int(h*37.)%3;s=float((INV[k*8+7-b.y]>>b.x)&1);vec2 z=fract(g*8.);s*=step(.07,z.x)*step(.07,z.y);}',
    '  vec3 k=h>.88?vec3(1.,.62,.12):h>.76?CYAN:h>.64?PINK:vec3(1.,.22,.52);float px=max(fwidth(q.x),fwidth(q.y));s=mix(s,.12,smoothstep(.12,.5,px));',
    '  e+=k*s*(.8+.5*sin(uT*2.+h*40.)*.5+uAu.x)*uTs.z;e+=VIOLET*max(line(q.x,.012),line(q.y,.01))*.45*uTs.z;}',
    ' float ring=pow(.5+.5*sin(U.y*.045-uT*1.6),30.);e+=mix(PINK,CYAN,.5+.5*sin(U.y*.01))*ring*(.16+uAu.x*.5);',
    ' float mo=max(uGt.x-P.z,0.);e*=fd;e+=mix(PINK,vec3(1.,.55,.95),exp(-mo*.12))*(exp(-mo*.12)*2.4+line(mo/22.,.02)*exp(-mo*.018)*.8)*smoothstep(18.,70.,l);o=vec4((c+e)*Al,Al);}'].join('\n');

  /* Additive instanced quads, three shapes: 0 soft glow, 1 ring, 2 neon sign */
  var ADD_VS = COM + [
    'in vec2 q;in vec4 a,b;uniform mat4 uVP;uniform mat3 uB;uniform vec4 uW;uniform vec2 uGt;uniform float uMode,uMir;out vec2 U;flat out vec4 C;out vec3 P;',
    'void main(){U=q;C=b;vec3 w=a.xyz;if(uMode<.5)w+=uB*vec3(q*a.w,0.);else if(uMode<1.5){float f=fract(uT*.16+b.w);w+=vec3(q.x,0.,q.y)*a.w*f;C.a=pow(1.-f,1.6)*smoothstep(0.,.08,f)*(1.+uAu.x*1.5);}',
    ' else{w.z+=uDr;float top=uCam.z+20.;w.z=top-mod(top-w.z,uW.x);float g=gate(w.z,uGt.x,uGt.y);w.xy+=q*a.w*g;w.y*=uMir;C.rgb*=g;}',
    ' P=w;gl_Position=uVP*vec4(w,1.);}'].join('\n');
  var ADD_FS = COF + [
    'in vec2 U;flat in vec4 C;in vec3 P;out vec4 o;uniform float uMode,uMir,uK;uniform sampler2D uAt,N;',
    'void main(){float l=length(P-uCam);if(uMode<.5){float d=length(U);float g=max(0.,1.-d);o=vec4(C.rgb*(g*g*g*.7+smoothstep(.16,.0,d)*1.6)*C.a,0.);}',
    ' else if(uMode<1.5){float d=length(U),f=fwidth(d);float r=smoothstep(.97+f,.97,d)*smoothstep(.90-f*2.,.97,d);r+=.18*smoothstep(1.,.5,d)*smoothstep(.2,1.,d);o=vec4(C.rgb*r*C.a*exp(-l*.0022),0.);}',
    ' else{float id=C.a;vec2 t=U*.5+.5;if(uMir<0.)t.x+=(texture(N,vec2(P.y*.12,(P.z-uDr)*.07+uT*.05)).r-.5)*.22;t=clamp(t,.01,.99);t.y=1.-t.y;vec2 k=(t+vec2(mod(id,4.),floor(id/4.)))/vec2(4.,2.);vec4 s=texture(uAt,k);',
    '  float bz=.86+.14*sin(uT*31.*fract(C.r*7.3+id*.37)+id*9.);float n=smoothstep(16.,52.,l)*exp(-l*uFogK*.9);float m=uMir<0.?.62*uK:1.25;o=vec4((C.rgb*(s.r*1.25+s.g*.8)+vec3(1.,.9,.95)*s.g*.55)*n*m*bz,0.);}}'].join('\n');

  /* Streaks: traffic on the avenue, air lanes above it, and rain */
  var STK_VS = COM + [
    'in vec3 pos;in vec4 a,b;uniform mat4 uVP;uniform vec4 uW;uniform vec2 uGt;uniform float uMode,uMir,uRn,uPh;out vec4 C;out float V;out vec3 P;',
    'void main(){vec3 w;float g=1.;if(uMode<.5){float z=a.z+uDr+uT*a.w;float top=uCam.z+90.;z=top-mod(top-z,uW.x);g=gate(z,uGt.x,uGt.y);V=pos.z+.5;if(a.w<0.)V=1.-V;',
    '  w=vec3(a.x+pos.x*.42,a.y+pos.y*.26,z+pos.z*b.w);C=vec4(b.rgb*g,1.);}',
    /* warp: threads hung on the lens, not on the world. World-fixed ones would
       jump a random distance every frame at this speed, and that is a strobe. */
    ' else if(uMode>1.5){vec3 s=mod(a.xyz+vec3(0.,0.,uPh*(.7+.6*fract(a.y))),vec3(90.,60.,86.))-vec3(45.,30.,85.);w=uCam+s+vec3(pos.x*.055,pos.y*.055,pos.z*(3.+26.*uRn));V=.5+pos.z;C=vec4(mix(vec3(1.,.12,.85),vec3(.15,.85,1.),step(.62,fract(a.x*7.3)))*(.5+.8*fract(a.z)),1.);}',
    ' else{vec3 s=a.xyz;s.y-=uT*a.w;s.z+=uDr;s.x+=uT*3.;vec3 o=uCam-vec3(45.,uCam.y+2.,85.);w=o+mod(s-o,vec3(90.,60.,86.));V=.55+pos.z;w+=vec3(pos.x*.045+pos.z*.09,-pos.z*b.w,0.);C=vec4(b.rgb,1.);}',
    ' w.y*=uMir;P=w;gl_Position=uVP*vec4(w,1.);if(g<.02)gl_Position=vec4(2.,2.,2.,1.);}'].join('\n');
  var STK_FS = COF + 'in vec4 C;in float V;in vec3 P;out vec4 o;uniform float uMode,uMir,uRn;void main(){float l=length(P-uCam);float n=smoothstep(5.,30.,l);if(uMode>.5)o=vec4(C.rgb*V*uRn*.46*smoothstep(3.,12.,l)*exp(-l*.02),0.);else o=vec4(C.rgb*pow(clamp(V,0.,1.),2.2)*n*exp(-l*uFogK*.8)*(uMir<0.?.35:1.25),0.);}';

  /* Cloud puffs: billboards whose light is the density slope toward the
     sun below. Fade out right at the lens so we fly through, not into. */
  var PUF_VS = COM + 'in vec2 q;in vec4 a,b;uniform mat4 uVP;uniform mat3 uB;out vec2 U;out vec4 C;out vec3 P;void main(){U=q;C=b;P=a.xyz+uB*vec3(q*vec2(1.,.62)*a.w,0.)+vec3(sin(uT*.05+b.x*9.)*6.,0.,0.);gl_Position=uVP*vec4(P,1.);}';
  var PUF_FS = COF + [
    'in vec2 U;in vec4 C;in vec3 P;out vec4 o;uniform sampler2D N;uniform vec3 uLo,uHi;uniform float uAm;',
    'float den(vec2 u){float n=texture(N,u*.24+C.xy).r+.5*(texture(N,u*.71+C.yx).r-.5);return n*1.15-.18-dot(u,u)*.62;}',
    'void main(){float r=dot(U,U);if(r>1.)discard;float d=den(U);float a=smoothstep(.10,.46,d);float li=clamp((d-den(U+vec2(0.,-.17)))*2.2+.42-U.y*.25,0.,1.);',
    ' vec3 c=mix(uHi,uLo,li*li);float l=length(P-uCam);a*=smoothstep(8.,85.,l)*uAm*.86*(1.-smoothstep(.75,1.,r));c=haze(c,P);o=vec4(c*a,a);}'].join('\n');

  /* Uneven per channel on purpose: a dimmed yellow is olive, but a dimmed
     yellow that loses green first is a deeper sunset. */
  /* Reading shade: multiplies the finished scene down where the copy column
     sits and leaves the margins alone. Done before bloom, so glows survive. */
  var SHD_FS = 'in vec2 v;out vec4 o;uniform vec4 uD;void main(){float x=abs(v.x*2.-1.);float k=smoothstep(uD.z*.55,uD.z*1.40,x);k=max(k,smoothstep(.72,1.,abs(v.y*2.-1.))*.25);float m=mix(uD.x,uD.y,k);o=vec4(pow(vec3(m),vec3(.72,1.30,.86)),1.);}';

  /* ============================================================
     PROCEDURAL ASSETS (built once, kept on the CPU across context loss)
     ============================================================ */
  /* R fbm, G/B its slope, A a second fbm. Tiling, mipmapped: one fetch
     replaces a dozen hashes per pixel, which is what phones need. */
  function bakeNoise() {
    var S = 256, rnd = GL.mulberry(1986), f = [new Float32Array(S * S), new Float32Array(S * S)];
    f.forEach(function (out) {
      var amp = .5, i, x, y;
      for (var per = 4; per <= 128; per *= 2) {
        var g = new Float32Array(per * per);
        for (i = 0; i < g.length; i++) g[i] = rnd();
        var c = S / per;
        for (y = 0; y < S; y++) {
          var yf = y / c, y0 = yf | 0, ty = yf - y0; ty = ty * ty * (3 - 2 * ty);
          var r0 = (y0 % per) * per, r1 = ((y0 + 1) % per) * per;
          for (x = 0; x < S; x++) {
            var xf = x / c, x0 = xf | 0, tx = xf - x0, x1 = (x0 + 1) % per; tx = tx * tx * (3 - 2 * tx);
            var A = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * tx, B = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * tx;
            out[y * S + x] += amp * (A + (B - A) * ty);
          }
        }
        amp *= .52;
      }
      var lo = 9, hi = -9;
      for (i = 0; i < out.length; i++) { lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
      for (i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    });
    var px = new Uint8Array(S * S * 4), a = f[0];
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var i = y * S + x;
      var dx = a[y * S + (x + 1) % S] - a[y * S + (x + S - 1) % S], dy = a[((y + 1) % S) * S + x] - a[((y + S - 1) % S) * S + x];
      px[i * 4] = a[i] * 255; px[i * 4 + 1] = Math.max(0, Math.min(255, 128 + dx * 900)); px[i * 4 + 2] = Math.max(0, Math.min(255, 128 + dy * 900)); px[i * 4 + 3] = f[1][i] * 255;
    }
    return px;
  }

  function palmMesh() {
    var P = [], T = [], rnd = GL.mulberry(77);
    function v(p, w, tip, ph) { P.push(p[0], p[1], p[2]); T.push(w, tip, ph); }
    var i, j, k;
    /* trunk: ringed taper with the lazy S every postcard palm has */
    function tr(h) { return [Math.sin(h * 2.6) * .035 - h * .02, h, 0]; }
    function rad(h) { return (.034 - .019 * h) * (1 + .10 * ((h * 30) % 1)) + .02 * Math.exp(-h * 16); }
    var RN = 30, SD = 7;
    for (i = 0; i < RN; i++) for (j = 0; j < SD; j++) {
      var q = [];
      [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].forEach(function (c) {
        var h = c[0] / RN, a = c[1] / SD * 6.2832, t = tr(h), r = rad(h);
        q.push([[t[0] + Math.cos(a) * r, h, Math.sin(a) * r], h * h * .35, Math.max(0, Math.cos(a)) * .5]);
      });
      [0, 1, 2, 0, 2, 3].forEach(function (n) { v(q[n][0], q[n][1], q[n][2], 0); });
    }
    var top = tr(1), NF = 13, LF = LITE ? 20 : 30;
    for (i = 0; i < NF; i++) {
      var az = i / NF * 6.2832 * 1.0 + rnd() * .35, up = (i % 3 === 0 ? .80 : i % 3 === 1 ? .50 : .16) + rnd() * .14, len = .40 + rnd() * .09, dr = .26 + rnd() * .12 + up * .22;
      var dx = Math.cos(az), dz = Math.sin(az), ph = rnd();
      var at = function (s) { return [top[0] + dx * len * s * (1 - .12 * s), 1 + up * s * .62 - dr * s * s, dz * len * s * (1 - .12 * s)]; };
      for (j = 0; j < 9; j++) { /* rachis */
        var s0 = j / 9, s1 = (j + 1) / 9, p0 = at(s0), p1 = at(s1), wd = .0075 * (1 - s0 * .8);
        [[p0, -1, s0], [p1, -1, s1], [p1, 1, s1], [p0, -1, s0], [p1, 1, s1], [p0, 1, s0]].forEach(function (c) {
          v([c[0][0] - dz * wd * c[1], c[0][1], c[0][2] + dx * wd * c[1]], c[2] * c[2], .1, ph);
        });
      }
      for (j = 1; j < LF; j++) for (k = -1; k <= 1; k += 2) { /* leaflets */
        var s = j / LF, b0 = at(s), b1 = at(Math.min(1, s + 1.25 / LF)), L = .115 * Math.pow(Math.sin(Math.PI * Math.min(1, .10 + s * .86)), .65) * (.82 + rnd() * .3);
        var fw = .55 + s * .7, tip = [b0[0] + (-dz * k + dx * fw) * L, b0[1] - L * (.30 + .30 * s) - (rnd() * .02), b0[2] + (dx * k + dz * fw) * L];
        v(b0, s * s, .05, ph); v(b1, s * s, .15, ph); v(tip, s * s * 1.5 + .12, 1, ph);
      }
    }
    return { pos: new Float32Array(P), at: new Float32Array(T) };
  }

  function jetMesh() { /* nose at -z, ~11 units long */
    var P = [], Nn = [];
    function tri(a, b, c) {
      var n = M.norm(M.cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      [a, b, c].forEach(function (p) { P.push(p[0], p[1], p[2]); Nn.push(n[0], n[1], n[2]); });
    }
    function lathe(prof, ox, oy, oz) {
      for (var i = 0; i < prof.length - 1; i++) for (var j = 0; j < 10; j++) {
        var a0 = j / 10 * 6.2832, a1 = (j + 1) / 10 * 6.2832, p = prof[i], q = prof[i + 1];
        var f = function (s, a) { return [ox + Math.cos(a) * s[1], oy + Math.sin(a) * s[1], oz + s[0]]; };
        tri(f(p, a0), f(q, a0), f(q, a1)); tri(f(p, a0), f(q, a1), f(p, a1));
      }
    }
    function plate(a, b, c, d) { tri(a, b, c); tri(a, c, d); tri(c, b, a); tri(d, c, a); }
    lathe([[-5.6, .02], [-5.1, .26], [-4.3, .47], [-3.2, .55], [2.6, .55], [4.2, .36], [5.4, .08]], 0, 0, 0);
    [1, -1].forEach(function (s) {
      plate([.4 * s, -.18, -1.3], [5.6 * s, .22, 2.1], [5.6 * s, .22, 2.75], [.4 * s, -.18, 1.35]);
      plate([5.6 * s, .22, 2.1], [5.75 * s, .85, 2.7], [5.75 * s, .85, 2.95], [5.6 * s, .22, 2.75]);
      plate([.1 * s, 1.72, 4.5], [1.9 * s, 1.78, 5.5], [1.9 * s, 1.78, 5.95], [.1 * s, 1.72, 5.6]);
      lathe([[-.9, .2], [-.6, .30], [.5, .27], [1.0, .15]], .78 * s, .28, 3.1);
    });
    plate([0, .3, 3.1], [0, 1.75, 4.6], [0, 1.75, 5.7], [0, .2, 5.0]);
    return { pos: new Float32Array(P), nrm: new Float32Array(Nn) };
  }

  function assets(noise) {
    var A = {}, r = GL.mulberry(1984), i, j, s;
    A.noise = noise; A.palm = palmMesh(); A.jet = jetMesh(); A.box = GL.box();
    /* the avenue: five deep each side, setback tiers on the tall ones */
    var a = [], b = [];
    for (i = 0; i < 22; i++) for (s = -1; s <= 1; s += 2) for (j = 0; j < 5; j++) {
      var z = -i * 45 - r() * 6, w = 24 + r() * 11, d = 25 + r() * 13, x = s * (25 + w / 2 + j * 47 + (j ? r() * 12 : 0));
      var h = (j === 0 ? 34 + r() * 78 : 60 + r() * 150) * (r() < .12 ? 1.55 : 1), sd = r(), ty = Math.floor(r() * 4.6);
      a.push(x, z, w, d); b.push(h, 0, sd, ty);
      if (h > 74) { a.push(x, z, w * .62, d * .62); b.push(h * .32, h, sd + .3, ty); a.push(x, z, 1.1, 1.1); b.push(h * .30, h * 1.32, sd, ty); }
    }
    A.city = { a: new Float32Array(a), b: new Float32Array(b), n: a.length / 4 };
    /* the skyline: art-deco slabs, tallest off-centre so the sun keeps its seat */
    a = []; b = [];
    for (i = 0; i < 120; i++) {
      var u = (i / 119 * 2 - 1), xx = u * 620 + (r() - .5) * 9, prof = .30 + .85 * Math.exp(-Math.pow((Math.abs(u) - .36) / .15, 2)) + .35 * Math.exp(-Math.pow((Math.abs(u) - .78) / .1, 2));
      if (Math.abs(u) < .13) prof *= .42;
      var hh = (22 + r() * 96) * prof + 5, ww = 7 + r() * 9; sd = r(); ty = Math.floor(r() * 4.8);
      a.push(xx, -690 - r() * 60, ww, 12); b.push(hh, 0, sd, ty);
      if (hh > 34) { a.push(xx, -690, ww * .5, 8); b.push(hh * .25, hh, sd, ty); a.push(xx, -690, .7, .7); b.push(hh * .4, hh * 1.25, sd, ty); }
    }
    A.sky = { a: new Float32Array(a), b: new Float32Array(b), n: a.length / 4 };
    /* palms: two hero trees a side, then a receding promenade */
    a = []; b = [];
    [[-14.5, 0, -21, 11.4, .4, .10], [-21, 0, -31, 17.5, 2.2, -.05], [-13, 0, -47, 9.4, 4, -.12],
      [15.5, 0, -25, 9.2, 1.2, -.10], [22.5, 0, -36, 16, 3.0, .06], [17.5, 0, -56, 10.5, 5, .1]].forEach(function (p) {
      a.push(p[0], p[1], p[2], p[3]); b.push(p[4], r(), r(), p[5]);
    });
    for (i = 0; i < (LITE ? 10 : 16); i++) {
      s = i % 2 ? 1 : -1; z = -84 - i * 15;
      a.push(s * (38 + 13 * Math.sin(z * .021) * 1 + r() * 9), 0, z, 9 + r() * 6); b.push(r() * 6.28, r(), r(), (r() - .5) * .22);
    }
    A.palms = { a: new Float32Array(a), b: new Float32Array(b), n: a.length / 4 };
    /* masts */
    a = []; b = []; var c = []; A.tips = [];
    function strut(p, q, th, em, col) { a.push(p[0], p[1], p[2], th); b.push(q[0], q[1], q[2], em); c.push(col[0], col[1], col[2], 1); }
    [[-58, -6410, 150], [66, -6470, 176], [-118, -6640, 190], [104, -6730, 160], [-46, -6850, 205]].forEach(function (m) {
      var N = 13, col0 = [.62, .07, .42], col1 = [.20, .16, .52];
      function pt(k, l) { var w = (7.5 * Math.pow(1 - k / N, 1.35) + .9), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]][l & 3]; return [m[0] + q[0] * w, m[2] * k / N, m[1] + q[1] * w]; }
      for (var k = 0; k < N; k++) for (var l = 0; l < 4; l++) {
        var cc = k % 2 ? col0 : col1;
        strut(pt(k, l), pt(k + 1, l), .75, .30, cc); strut(pt(k, l), pt(k + 1, l + 1), .34, .20, cc); strut(pt(k + 1, l), pt(k + 1, l + 1), .34, .25, cc);
      }
      strut([m[0], m[2], m[1]], [m[0], m[2] + 26, m[1]], .8, .9, [.9, .2, .5]);
      A.tips.push([m[0], m[2] + 26, m[1], m[2]]);
    });
    A.strut = { a: new Float32Array(a), b: new Float32Array(b), c: new Float32Array(c), n: a.length / 4 };
    a = []; b = [];
    A.tips.forEach(function (t, n) { for (j = 0; j < 4; j++) { a.push(t[0], t[1] - 1, t[2], 230); var cy = n % 2; b.push(cy ? 0 : 1, cy ? .85 : .08, cy ? 1 : .85, (j / 4 + n * .17) % 1); } });
    A.rings = { a: new Float32Array(a), b: new Float32Array(b), n: a.length / 4 };
    /* blade signs over the avenue, near side low enough to read at street level */
    a = []; b = [];
    var cols = [[1, .05, .85], [0, .85, 1], [1, .42, .16], [1, .12, .45], [.62, .16, 1], [1, .72, .1]];
    for (i = 0; i < 44; i++) {
      s = i % 2 ? 1 : -1; var sz = 3.6 + r() * 4.2; c = cols[Math.floor(r() * 6)];
      a.push(s * (15.5 + r() * 6), 9 + r() * 24 + (i % 3) * 5, -i * CITY_L / 44, sz); b.push(c[0], c[1], c[2], (i * 5 + (i >> 3)) % 8);
    }
    A.signs = { a: new Float32Array(a), b: new Float32Array(b), n: 44 };
    a = []; b = [];
    for (i = 0; i < 150; i++) {
      var up = i % 3 === 0, aw = r() < .5, len = up ? 16 + r() * 18 : 10 + r() * 16;
      x = up ? (r() - .5) * 38 + (aw ? -6 : 6) : (aw ? 1 : -1) * (r() < .5 ? 5.5 : 14);
      a.push(x, up ? 22 + Math.floor(r() * 5) * 17 + r() * 4 : .9, -r() * CITY_L, (aw ? -1 : 1) * (26 + r() * 34));
      c = up ? (aw ? [1, .1, .75] : [.1, .85, 1]) : (aw ? [1, .05, .28] : [1, .78, .62]);
      b.push(c[0], c[1], c[2], len);
    }
    A.cars = { a: new Float32Array(a), b: new Float32Array(b), n: 150 };
    a = []; b = [];
    var RNN = LITE ? 380 : 900;
    for (i = 0; i < RNN; i++) { a.push(r() * 90, r() * 60, r() * 86, 46 + r() * 22); b.push(.62, .60 + r() * .3, 1, 1.4 + r() * 1.6); }
    A.rain = { a: new Float32Array(a), b: new Float32Array(b), n: RNN };
    /* two cloud decks: the climb and the dive, far-to-near so "over" blending is right */
    var pf = [], NP = LITE ? 46 : 84;
    for (i = 0; i < NP; i++) pf.push([(r() - .5) * 620, 105 + r() * 170, -210 - r() * 560, 46 + r() * 74]);
    for (i = 0; i < NP; i++) pf.push([(r() - .5) * 620, 95 + r() * 190, -1190 - r() * 440, 46 + r() * 74]);
    pf.sort(function (p, q) { return p[2] - q[2]; });
    a = []; b = []; pf.forEach(function (p) { a.push(p[0], p[1], p[2], p[3]); b.push(r(), r(), r(), 0); });
    A.puffs = { a: new Float32Array(a), b: new Float32Array(b), n: pf.length };
    A.quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
    /* grids: terrain and tunnel wall */
    function grid(nx, ny, fx) {
      var p = [], ix = [];
      for (var y = 0; y <= ny; y++) for (var x = 0; x <= nx; x++) p.push(fx(x), y);
      for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) { var o = y * (nx + 1) + x; ix.push(o, o + 1, o + nx + 2, o, o + nx + 2, o + nx + 1); }
      return { p: new Float32Array(p), i: new Uint32Array(ix) };
    }
    var tx = LITE ? 96 : 124;
    A.ter = grid(tx, LITE ? 96 : 122, function (x) { return x - tx / 2; });
    A.tun = grid(96, 126, function (x) { return x / 96; });
    return A;
  }

  /* Neon tube art, drawn once. Red channel is halo, green is the tube. */
  function signAtlas() {
    var c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    var g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
    g.lineCap = g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter'; g.textAlign = 'center'; g.textBaseline = 'middle';
    function tube(d) {
      [[34, '#0c0000'], [26, '#120000'], [18, '#1c0000'], [12, '#340000'], [8, '#500000'], [4, '#00ff00']].forEach(function (s) { g.lineWidth = s[0]; g.strokeStyle = s[1]; d(); });
    }
    function path(f) { return function () { g.beginPath(); f(); g.stroke(); }; }
    function text(t, x, y, px, f) { return function () { g.font = px + 'px ' + f; g.strokeText(t, x, y, 210); }; }
    var D = "'Audiowide','Arial Black',sans-serif", O = "'VT323','Courier New',monospace", Y = "'Yellowtail','Brush Script MT',cursive";
    var art = [
      [text('ACI', 0, 6, 92, D), path(function () { g.roundRect(-108, -66, 216, 132, 20); })],
      [path(function () { /* palm */ g.moveTo(-14, 96); g.quadraticCurveTo(-4, 20, 14, -30); [[-88, -10, -40, -66], [-70, -66, -24, -86], [84, -66, 40, -90], [98, -4, 62, -62], [50, 34, 52, -30], [-40, 32, -38, -28]].forEach(function (q) { g.moveTo(14, -30); g.quadraticCurveTo(q[2], q[3], q[0], q[1]); }); })],
      [path(function () { /* cocktail */ g.moveTo(-74, -78); g.lineTo(74, -78); g.lineTo(0, 10); g.closePath(); g.moveTo(0, 10); g.lineTo(0, 88); g.moveTo(-44, 90); g.lineTo(44, 90); g.moveTo(-50, -48); g.lineTo(48, -48); g.moveTo(20, -60); g.lineTo(66, -108); })],
      [path(function () { /* banded sun */ g.arc(0, 0, 84, Math.PI, 0); [[0, 84], [24, 80], [46, 70], [66, 50]].forEach(function (q) { g.moveTo(-q[1], q[0]); g.lineTo(q[1], q[0]); }); })],
      [text('99.9', 0, -26, 96, D), text('FM', 0, 58, 64, D)],
      [text('Open', -4, -20, 104, Y), text('ALL NIGHT', 0, 62, 58, O)],
      [path(function () { /* arrow */ g.moveTo(-60, -96); g.lineTo(-60, 20); g.lineTo(28, 20); g.moveTo(-28, -96); g.lineTo(-28, -12); g.lineTo(28, -12); g.moveTo(28, -52); g.lineTo(96, 4); g.lineTo(28, 60); g.closePath(); })],
      [path(function () { /* jet */ g.moveTo(0, -100); g.quadraticCurveTo(16, -70, 14, -30); g.lineTo(98, 32); g.lineTo(14, 14); g.lineTo(12, 60); g.lineTo(38, 88); g.lineTo(0, 78); g.lineTo(-38, 88); g.lineTo(-12, 60); g.lineTo(-14, 14); g.lineTo(-98, 32); g.lineTo(-14, -30); g.quadraticCurveTo(-16, -70, 0, -100); })]
    ];
    art.forEach(function (list, i) {
      g.save(); g.translate(128 + (i % 4) * 256, 128 + (i >> 2) * 256);
      g.beginPath(); g.rect(-127, -127, 254, 254); g.clip();
      list.forEach(tube); g.restore();
    });
    return c;
  }

  /* ============================================================
     GPU SIDE
     ============================================================ */
  var gl = null, R = null, A = null, gov = GL.governor({ max: LITE ? 1.1 : 1.25, min: .45, px: LITE ? 8e5 : 1.9e6 });

  function texture(img, w, h, f) {
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (f === 'r8') gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, img);
    else if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, img);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    var clamp = f === 'r8' || !w;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (f === 'r8') gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    return t;
  }

  /* Build in slices: the bay first (it is what you land on), the rest one
     program per turn so no single task blocks scrolling on a phone. */
  var steps = [
    function () { R.post = GL.post(gl, { levels: LITE ? 4 : 5, samples: LITE ? 2 : 4 }); R.sky = GL.prog(gl, GL.QUAD_VS, SKY_FS); R.shade = GL.prog(gl, GL.QUAD_VS, SHD_FS); R.noise = texture(A.noise, 256, 256); },
    function () {
      R.pCity = GL.prog(gl, CITY_VS, CITY_FS); R.pPalm = GL.prog(gl, PALM_VS, PALM_FS); R.pJet = GL.prog(gl, JET_VS, JET_FS);
      R.skyline = boxes(R.pCity, A.sky); R.city = boxes(R.pCity, A.city);
      R.palms = GL.mesh(gl, R.pPalm, { pos: { data: A.palm.pos, size: 3 }, at: { data: A.palm.at, size: 3 }, a: { data: A.palms.a, size: 4, div: 1 }, b: { data: A.palms.b, size: 4, div: 1 } });
      R.jet = GL.mesh(gl, R.pJet, { pos: { data: A.jet.pos, size: 3 }, nrm: { data: A.jet.nrm, size: 3 } });
    },
    function () { R.pAdd = GL.prog(gl, ADD_VS, ADD_FS); R.glows = quads(R.pAdd, { a: glA, b: glB }, true); R.rings = quads(R.pAdd, A.rings); R.signs = quads(R.pAdd, A.signs); R.atlas = texture(signAtlas()); },
    function () { R.first = true; },
    function () { R.pPuf = GL.prog(gl, PUF_VS, PUF_FS); R.puffs = quads(R.pPuf, A.puffs); },
    function () { var p = GL.prog(gl, TER_VS, TER_FS); R.ter = GL.mesh(gl, p, { ij: { data: A.ter.p, size: 2 } }, A.ter.i); R.pTer = p; },
    function () { R.pStr = GL.prog(gl, STR_VS, STR_FS); R.strut = GL.mesh(gl, R.pStr, { pos: { data: A.box.pos, size: 3 }, nrm: { data: A.box.nrm, size: 3 }, a: inst(A.strut.a), b: inst(A.strut.b), c: inst(A.strut.c) }, A.box.idx); },
    function () { R.pStk = GL.prog(gl, STK_VS, STK_FS); R.cars = boxes(R.pStk, A.cars, true); R.rain = boxes(R.pStk, A.rain, true); },
    function () { R.hist = texture(null, 64, 128, 'r8'); hist.fill(0); R.pTun = GL.prog(gl, TUN_VS, TUN_FS); R.tun = GL.mesh(gl, R.pTun, { aj: { data: A.tun.p, size: 2 } }, A.tun.i); }
  ];
  function inst(d) { return { data: d, size: 4, div: 1 }; }
  function boxes(p, s, bare) {
    var at = { pos: { data: A.box.pos, size: 3 }, a: inst(s.a), b: inst(s.b) };
    if (!bare) at.nrm = { data: A.box.nrm, size: 3 };
    return GL.mesh(gl, p, at, A.box.idx);
  }
  function quads(p, s, dyn) {
    return GL.mesh(gl, p, { q: { data: A.quad, size: 2 }, a: { data: s.a, size: 4, div: 1, dyn: dyn }, b: { data: s.b, size: 4, div: 1, dyn: dyn } });
  }

  /* dynamic glow list: nav lights, beacons, lens-close practicals */
  var GMAX = 40, glA = new Float32Array(GMAX * 4), glB = new Float32Array(GMAX * 4), gn = 0;
  function glow(x, y, z, s, r, g, b, k) {
    if (gn >= GMAX) return;
    var i = gn++ * 4; glA[i] = x; glA[i + 1] = y; glA[i + 2] = z; glA[i + 3] = s; glB[i] = r; glB[i + 1] = g; glB[i + 2] = b; glB[i + 3] = k;
  }
  /* spectrogram on the tunnel wall: newest row at the lens, rolling away */
  var hist = new Uint8Array(64 * 128), HROW = 0, histT = 0, rowBuf = new Uint8Array(64);

  /* ============================================================
     FLIGHT COMPUTER: scroll -> state, monotone cubic so the camera
     never overshoots a waypoint however lopsided the sections are.
     ============================================================ */
  var kx = [], kv = [], km = [], W = 0, H = 0, VH = 1, S = new Float32Array(NK), scr = 0, cur = -1, tv = 0, warp = 0, wph = 0;
  var LUT = null, LN = 0, LH = 1; /* the finished path: B-spline control rows, LH px apart */
  function knot(x, row) { kx.push(x); kv.push(row); }
  /* the gap between two places, bent through whatever the plan hangs in it */
  function through(a, b, t, over) {
    var e = t * t * (3 - 2 * t);
    return KEYS.map(function (k, i) { return over[k] !== undefined ? over[k] : a[i] + (b[i] - a[i]) * e; });
  }
  function measure() {
    W = root.clientWidth; H = cv.clientHeight || innerHeight;
    var y0 = window.scrollY, vh = VH = Math.max(1, root.clientHeight), max = Math.max(1, root.scrollHeight - vh), list = [];
    PLAN.forEach(function (p) {
      var el = document.querySelector(p.sel); if (!el) return;
      var b = el.getBoundingClientRect(); if (b.height < 2) return;
      list.push({ p: p, t: b.top + y0, b: b.bottom + y0 });
    });
    kx = []; kv = [];
    /* Leave early, arrive as the title does: the wider the gap, the less the
       next place has to rush. A section too short for that keeps 30% of itself. */
    list.forEach(function (s, i) {
      var last = i === list.length - 1;
      var arr = i ? s.t - .12 * vh : 0, dep = i ? Math.max(s.b - 1.15 * vh, arr + .3 * (s.b - arr)) : .1 * vh;
      if (last && i) arr = max - .16 * vh;
      if (i === list.length - 2) dep = Math.min(dep, max - 1.05 * vh);
      s.a = arr; s.d = last ? max : Math.max(arr + .08 * vh, dep);
    });
    /* short sections and a short footer can cross waypoints over: re-space
       from the end back, so the sunrise always lands exactly at the bottom */
    for (var j = list.length - 1; j > 0; j--) {
      list[j].a = Math.min(list[j].a, list[j].d - .08 * vh);
      list[j - 1].d = Math.min(list[j - 1].d, list[j].a - .3 * vh);
    }
    list.forEach(function (s, i) {
      var nx = list[i + 1]; knot(s.a, s.p.i); knot(s.d, s.p.o);
      if (nx) (s.p.via || []).forEach(function (v) { knot(s.d + (nx.a - s.d) * v[0], through(s.p.o, nx.p.i, v[0], v[1])); });
    });
    var n = kx.length, i, k; if (!n) { kx = [0, 1]; kv = [PLAN[0].i, PLAN[0].i]; n = 2; }
    kx[0] = 0; kx[n - 1] = Math.max(kx[n - 1], n);
    for (i = 1; i < n; i++) kx[i] = Math.max(kx[i], kx[i - 1] + 1);
    km = kx.map(function () { return new Float32Array(NK); });
    for (k = 0; k < NK; k++) for (i = 1; i < n - 1; i++) {
      var h0 = kx[i] - kx[i - 1], h1 = kx[i + 1] - kx[i], d0 = (kv[i][k] - kv[i - 1][k]) / h0, d1 = (kv[i + 1][k] - kv[i][k]) / h1;
      if (d0 * d1 > 0) { var w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; km[i][k] = (w1 + w2) / (w1 / d0 + w2 / d1); }
    }
    bake();
  }
  function mono(x, out, at) {
    var n = kx.length, i = 0; x = Math.max(kx[0], Math.min(kx[n - 1], x));
    while (i < n - 2 && x > kx[i + 1]) i++;
    var h = kx[i + 1] - kx[i], t = (x - kx[i]) / h, t2 = t * t, t3 = t2 * t, a = kv[i], b = kv[i + 1], ma = km[i], mb = km[i + 1];
    for (var k = 0; k < NK; k++) out[at + k] = (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * h * ma[k] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * h * mb[k];
  }
  /* The cubic is smooth but its acceleration still steps at every waypoint,
     and you feel that as a nudge. So it only lays down control points for a
     uniform B-spline: continuous acceleration, no overshoot, and each place
     starts bleeding into the next a little before the waypoint says so. */
  function bake() {
    var end = kx[kx.length - 1], m = Math.max(4, Math.round(end / (.13 * VH))), i, k;
    LH = end / m; LN = m + 3; LUT = new Float32Array(LN * NK);
    for (i = 0; i <= m; i++) mono(i * LH, LUT, (i + 1) * NK);
    /* odd reflection pins the curve to the first and last frame exactly */
    for (k = 0; k < NK; k++) { LUT[k] = 2 * LUT[NK + k] - LUT[2 * NK + k]; LUT[(m + 2) * NK + k] = 2 * LUT[(m + 1) * NK + k] - LUT[m * NK + k]; }
  }
  function sample(x) {
    if (!LUT) return;
    var u = Math.max(0, Math.min(LN - 3, x / LH)), i = Math.min(LN - 4, Math.floor(u)), t = u - i, q = 1 - t, o = i * NK;
    var a = q * q * q / 6, b = (3 * t * t * t - 6 * t * t + 4) / 6, d = t * t * t / 6, c = 1 - a - b - d;
    for (var k = 0; k < NK; k++) S[k] = a * LUT[o + k] + b * LUT[o + NK + k] + c * LUT[o + 2 * NK + k] + d * LUT[o + 3 * NK + k];
  }
  function G(k) { return S[KI[k]]; }
  /* place in the plan as a number, only for holding position across a re-layout */
  function legOf(y) { var i = 0, n = kx.length; y = Math.max(kx[0], Math.min(kx[n - 1], y)); while (i < n - 2 && y > kx[i + 1]) i++; return i + (y - kx[i]) / (kx[i + 1] - kx[i]); }
  function legAt(l) { var i = Math.max(0, Math.min(kx.length - 2, Math.floor(l))); return kx[i] + (l - i) * (kx[i + 1] - kx[i]); }

  /* At warp every place melts toward one violet night, so a run past eight
     skies is one long breath instead of eight flashes. */
  var HAUL = K(NEONSKY, { fog: .0042, dc: .42, de: .95, si: 0, bloom: .5 });
  var MELT = ['ar', 'ag', 'ab', 'br', 'bg', 'bb', 'cr', 'cg', 'cb', 'dr', 'dg', 'db', 'fog', 'dc', 'de', 'si', 'bloom'].map(function (k) { return KI[k]; });

  var T = 0, drift = 0, px = 0, py = 0, tpx = 0, tpy = 0, frameNo = 0;
  function ss(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function canyonX(zc) { return Math.sin(zc * .0052) * 30 + Math.sin(zc * .0131) * 10; }
  function bendX(w) { return Math.sin(w * .0105) * 15 + Math.sin(w * .0237) * 4; }
  function bendY(w) { return Math.sin(w * .0083 + 1) * 9; }

  /* ============================================================
     ONE FRAME
     ============================================================ */
  function render(still) {
    if (!gl || gl.isContextLost() || !R || !R.first || W < 2 || H < 2) return false;
    gov.fit(cv, W, H);
    var w = cv.width, h = cv.height, asp = w / h, au = ACI.audio();
    var bass = still ? .15 : au.bass, beat = still ? 0 : au.beat, hi = still ? .1 : au.high, lvl = still ? .15 : au.level;
    sample(cur);
    var wp = still ? 0 : warp;
    if (wp > .001) MELT.forEach(function (k) { S[k] += (HAUL[k] - S[k]) * wp * .86; });

    /* narrow screens get a taller lens, or a phone sees a slit of the bay */
    var tf = G('fov') * Math.max(1, Math.min(1.62, Math.pow(1.6 / asp, .40)));
    var lean = still ? 0 : tv / (2.5 + Math.abs(tv)); /* -1..1, soft at both ends */
    tf *= 1 + lean * lean * .05 + wp * .16;
    var cx = G('x'), cy = G('y'), cz = G('z'), curve = G('curve'), roll = G('roll'), yaw = G('yaw');
    var inCan = Math.min(ss(CAN0, CAN0 - 260, cz), ss(CAN1 - 60, CAN1 + 240, cz));
    var inTun = Math.min(ss(TUN0, TUN0 - 300, cz), ss(TUN1, TUN1 + 300, cz));
    var zc = cz - drift, bay = cz > -5000 ? 0 : BAY2;
    if (inCan > 0) {
      cx += canyonX(zc) * inCan; yaw += (canyonX(zc - 70) - canyonX(zc)) / 70 * inCan * .55;
      roll += -(canyonX(zc - 90) - canyonX(zc)) / 90 * .55 * inCan;
    }
    if (inTun > 0) {
      cx += bendX(zc) * inTun; cy += bendY(zc) * inTun;
      yaw += (bendX(zc - 60) - bendX(zc)) / 60 * inTun * .8;
      roll += (bendX(zc - 60) - bendX(zc)) / 60 * -.5 * inTun;
    }
    var idle = still ? 0 : 1, sway = Math.min(1, 10 / Math.max(cy, 10) + .4);
    cx += px * (inTun > 0 ? 3 : 1.5) + Math.sin(T * .21) * .5 * idle; cy += -py * .9 + Math.sin(T * .33) * .35 * idle * sway;
    cy = Math.max(2, cy); yaw += px * .035; roll += px * -.008;
    var dip = Math.asin(Math.min(.9, Math.sqrt(2 * curve * cy)));
    var pitch = Math.atan(G('hz') * tf) - lean * .014 - dip - py * .018 + (inTun ? (bendY(zc - 60) - bendY(zc)) / 60 * inTun * .8 : 0);
    var cp = Math.cos(pitch), f = [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    var V = M.look([cx, cy, cz], [cx + f[0], cy + f[1], cz + f[2]], [Math.sin(roll), Math.cos(roll), 0]);
    var VP = M.mul(M.persp(2 * Math.atan(tf), asp, .5, 3200), V);
    var B = new Float32Array([V[0], V[4], V[8], V[1], V[5], V[9], V[2], V[6], V[10]]);

    var sunR = Math.min(.44 * tf, .70 * tf * asp), si = G('si');
    var cD = [G('dr'), G('dg'), G('db')], cC = [G('cr'), G('cg'), G('cb')], cB = [G('br'), G('bg'), G('bb')], cA = [G('ar'), G('ag'), G('ab')];
    var fogC = [0, 1, 2].map(function (i) { return cD[i] * .42 + cC[i] * .58; });
    var spread = Math.max(.62, Math.min(1.15, asp * tf / .745));
    var common = {
      uVP: VP, uB: B, uCam: [cx, cy, cz], uFogC: fogC, uFogS: [.55 * si, .16 * si, .14 * si], uFogK: G('fog'), uT: T, uDr: drift,
      uAu: [bass, beat, lvl, hi], uSp: spread, uOz: bay
    };
    function P(p) { return p.use().set(common); }

    /* tunnel history */
    var dt = G('tt') + G('td') + G('ta');
    if (R.pTun && dt > .01) {
      if (still || T - histT > .033) {
        histT = T;
        for (var q = 0; q < (still ? 128 : 1); q++) {
          HROW = (HROW + 127) & 127;
          for (var i = 0; i < 64; i++) {
            var live = au.on && !still ? au.spectrum[2 + Math.floor(i * i / 64 * 4)] : 0;
            var ph = still ? q * .16 : T * 3.1;
            var id = 46 + 40 * Math.sin(i * .33 + ph) * Math.sin(i * .11 - ph * .6) + 18 * Math.sin(ph * 1.7);
            rowBuf[i] = Math.max(0, Math.min(255, Math.max(live, id * (au.on ? .35 : 1))));
          }
          hist.set(rowBuf, HROW * 64);
        }
        /* unrolled each upload, so the shader can index by distance alone */
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.hist); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 128 - HROW, gl.RED, gl.UNSIGNED_BYTE, hist, HROW * 64);
        if (HROW) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 128 - HROW, 64, HROW, gl.RED, gl.UNSIGNED_BYTE, hist, 0);
      }
    }

    R.post.begin(w, h);
    gl.clearColor(.01, .002, .03, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);

    var mx = G('mx') * Math.min(1, tf * asp / .745), sg = G('str');
    P(R.sky).tex('N', 0, R.noise).set({
      uF: [tf * asp, tf], uA: cA, uBb: cB, uC: cC, uD: cD, uSun: [sunR, G('sy') * tf / .466, si, 0],
      uG: [G('sea'), G('lit'), sg, G('grd')], uS: [G('star'), G('moon'), G('cld'), curve], uM: [mx, .27 * tf / .466, .062]
    });
    GL.quad(gl);

    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    /* the city, and its double in the wet asphalt */
    var wrap = [CITY_L, 0, 0, 0], gt = [CIT0, CIT1], cityOn = cz < CIT0 + 1250 && cz > CIT1 - 20;
    if (cityOn) {
      P(R.pCity).tex('N', 0, R.noise).set({ uW: wrap, uGt: gt, uSil: 0, uMir: -1 }); R.city.draw(undefined, A.city.n);
      R.pCity.set({ uMir: 1 }); R.city.draw(undefined, A.city.n);
    }
    var bayOn = cz > -460 || cz < TUN1 + 420;
    if (bayOn) {
      P(R.pCity).tex('N', 0, R.noise).set({ uW: [0, bay, 0, 0], uGt: [0, 0], uSil: 1, uMir: 1 }); R.skyline.draw(undefined, A.sky.n);
      if (cz > -320 || cz < BAY2 + 400) { P(R.pPalm); R.palms.draw(undefined, A.palms.n); }
    }
    if (R.pTer && ((cz < CAN0 + 340 && cz > CAN1 - 30) || (cz < HIL0 + 700 && cz > HIL1 - 60))) {
      P(R.pTer).set({ uZc: Math.floor((cz - drift) / 8) * 8 + 40, uTg: [CAN0, CAN1, HIL0, HIL1], uUp: ss(-1170, -1400, cz), uGr: [(LITE ? 96 : 124) / 2, LITE ? 96 : 122] });
      /* the mesh is a rectangle and from altitude it looks like one: its rim is
         glass, and the whole valley develops while the cloud is around us */
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); R.ter.draw(); gl.disable(gl.BLEND);
    }
    gn = 0;
    var mastOn = R.pStr && cz < HIL0 + 800 && cz > HIL1 + 60;
    if (mastOn) {
      P(R.pStr); R.strut.draw(undefined, A.strut.n);
      A.tips.forEach(function (t, n) {
        var bl = still ? .8 : .25 + .75 * Math.pow(.5 + .5 * Math.sin(T * 1.9 + n * 1.3), 4);
        glow(t[0], t[1], t[2], 17, 1, .10, .28, bl); glow(t[0], t[3] * .55, t[2], 9, 1, .10, .28, bl * .8);
      });
    }
    /* the jet: crosses the sunset now and then, then flies wing beside us up top */
    var hi2 = ss(230, 380, cy), jm = null, jp = null, js = 1;
    if (cz > -330 && cy < 230) {
      var jt = ((T + 13) % 34) / 17; /* half the cycle is empty sky */
      if (jt < 1) { js = 2.0; jp = [(-250 + 500 * jt) * Math.max(.6, spread), 92 + 26 * jt, -250 - 30 * jt]; jm = M.chain(M.trans(jp[0], jp[1], jp[2]), M.rotY(-1.45), M.rotX(.09), M.rotZ(-.16), M.scale(js, js, js)); }
    } else if (hi2 > .3 && cz > -1300) {
      var tr = (cz + 830) / -300; /* 0..1 through the fleet leg: it slowly pulls ahead */
      js = 1.9; var half = 74 * tf * asp;
      jp = [cx + half * (.70 + .16 * Math.sin(T * .13)) + (1 - hi2) * 120 + ss(-1080, -1290, cz) * 150, /* peels off before the dive */ cy + 3 + 13 * tf - dip * 46 + Math.sin(T * .5) * 1.2, cz - 62 - tr * 34];
      jm = M.chain(M.trans(jp[0], jp[1], jp[2]), M.rotY(.42), M.rotX(.05), M.rotZ(-.20 + Math.sin(T * .37) * .07), M.scale(js, js, js));
    }
    if (jm) {
      P(R.pJet).set({ uMo: jm }); R.jet.draw();
      var L = [[5.7, .5, 2.7, .1, 1, .45], [-5.7, .5, 2.7, 1, .08, .14]], blink = still || (T % 1.3) < .12 ? 1 : 0;
      L.forEach(function (l) { var o = M.pt(jm, l); glow(o[0], o[1], o[2], js * 1.7, l[3], l[4], l[5], .9); });
      var st = M.pt(jm, [0, 1.9, 5.2]); if (blink) glow(st[0], st[1], st[2], js * 3.4, 1, .9, 1, 1);
      [.78, -.78].forEach(function (e) { var o = M.pt(jm, [e, .28, 4.3]); glow(o[0], o[1], o[2], js * 1.5, 1, .35, .7, .9); });
    }

    /* the signal: walls blend so the horn at its mouth grows out of the sky */
    if (R.pTun && cz < TUN0 + 520 && cz > TUN1 + 10) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      var n1 = Math.max(.001, dt), pre = dt < .02;
      P(R.pTun).tex('uH', 1, R.hist).set({ uGt: [TUN0, TUN1], uTs: pre ? [cz > -8600 ? 1 : 0, 0, cz > -8600 ? 0 : 1] : [G('tt') / n1, G('td') / n1, G('ta') / n1] });
      R.tun.draw();
    }

    /* light: additive, depth-tested, never written */
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (R.pPuf && cy > 36 && cz > -1720) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      var o2 = ss(-700, -1200, cz);
      P(R.pPuf).tex('N', 0, R.noise).set({ uAm: ss(36, 100, cy) * Math.max(1 - ss(-520, -740, cz), ss(-1090, -1260, cz)), uLo: [1.0 - .45 * o2, .24 - .16 * o2, .62], uHi: [.26 - .12 * o2, .035, .50 - .18 * o2] });
      R.puffs.draw(undefined, A.puffs.n);
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    if (cityOn && R.pStk) {
      P(R.pAdd).tex('uAt', 1, R.atlas).tex('N', 0, R.noise).set({ uMode: 2, uW: wrap, uGt: gt, uMir: -1 }); var wet = 1 - ss(16, 34, cy); if (wet > 0) { gl.disable(gl.DEPTH_TEST); R.pAdd.set({ uK: wet }); R.signs.draw(undefined, A.signs.n); }
      gl.enable(gl.DEPTH_TEST); R.pAdd.set({ uMir: 1 }); R.signs.draw(undefined, A.signs.n);
      P(R.pStk).set({ uMode: 0, uW: wrap, uGt: gt, uMir: 1, uRn: 0 }); R.cars.draw(undefined, A.cars.n);
      if (G('rain') > .02) { R.pStk.set({ uMode: 1, uRn: G('rain') }); R.rain.draw(undefined, A.rain.n); }
    }
    if (mastOn) { P(R.pAdd).set({ uMode: 1, uMir: 1 }); R.rings.draw(undefined, A.rings.n); }
    if (gn) { R.glows.update('a', glA); R.glows.update('b', glB); P(R.pAdd).set({ uMode: 0, uMir: 1 }); R.glows.draw(undefined, gn); }

    /* reading shade. Copy columns are 1180 wide; on phones that is everything. */
    gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    var veil = 1 - .62 * wp, dc = G('dc'), de = G('de'), wide = ss(700, 1200, W);
    if (wide < 1) de = de + (Math.min(de, dc * 1.35) - de) * (1 - wide);
    R.shade.use().set({ uD: [dc * veil, de * veil, Math.min(1.1, 1120 / W), 0] }); GL.quad(gl);
    /* after the shade: the threads are what you see while the places go by */
    if (wp > .02 && R.pStk) {
      gl.blendFunc(gl.ONE, gl.ONE);
      P(R.pStk).set({ uMode: 2, uMir: 1, uRn: wp, uPh: wph, uW: wrap, uGt: gt }); R.rain.draw(undefined, A.rain.n);
    }
    gl.depthMask(true);

    R.post.end({ bloom: G('bloom') + bass * .22, thresh: .72, aberr: .003 + wp * .008 + beat * .002, vig: .42, grain: .025, t: still ? 1 : T });
    return true;
  }

  /* ============================================================
     RUNNING IT
     ============================================================ */
  var running = false, enrolled = false, builds = 0, lastT = 0, stillTimer = 0, dead = false, curtain = document.getElementById('boot');
  if (curtain && (curtain.style.display === 'none' || curtain.classList.contains('out'))) curtain = null;

  function bail(e) { /* any throw: hand the page back to the painted set */
    /* a context that died mid-call throws too, but that one comes back */
    if (gl && gl.isContextLost()) { running = false; root.classList.remove('gl-world'); return; }
    dead = true; running = false; root.classList.remove('gl-world');
    if (e && window.console) console.warn('world: ' + (e.message || e));
  }
  function show() {
    if (root.classList.contains('gl-world')) return;
    root.classList.add('gl-world');
    /* until now the canvas was display:none and H a guess; on phones the real
       one is taller by the URL bar, and a wrong H is a squashed horizon */
    var h = cv.clientHeight; if (h && h !== H) { H = h; if (!running) render(true); }
  }
  function still() { if (dead) return; try { snapTo(); T = histT = 5.5; if (render(true)) show(); } catch (e) { bail(e); } }
  function snapTo() { cur = scr = window.scrollY; tv = warp = 0; }
  /* A critically damped spring with weight: speed is continuous, so a wheel
     tick is a push and a stopped wheel is a coast, never a jerk. Solved
     exactly, so it flies the same at 30 and at 120 fps. */
  function fly(d) {
    var gap = scr - cur, far = Math.abs(gap) / VH, gliding = !!ACI.gliding;
    /* A tuned channel's scroll is already one eased gesture: stay close to it.
       Anything else that lands far away (End, the scrollbar) arrives as a jump,
       and becomes a flight here: speed limited by what is left to cover. */
    var st = gliding ? .26 : .27 + .30 * ss(1.2, 5, far), om = 2 / st, e = Math.exp(-om * d);
    var lim = gliding ? 1e9 : (2.8 + .85 * far) * st * VH;
    var c = -Math.max(-lim, Math.min(lim, gap)), aim = cur - c, v = tv * VH, q = (v + om * c) * d;
    var v1 = (v - om * q) * e, most = 24 * VH * d;
    /* a jump still has to spool up; braking is the spring's own business */
    if (!gliding && far > 1.2 && v1 * gap > 0 && Math.abs(v1) > Math.abs(v) + most) {
      v1 = v + (gap > 0 ? most : -most); cur += (v + v1) / 2 * d;
    } else cur = aim + (c + q) * e;
    v = v1;
    if (Math.abs(scr - cur) < .04 && Math.abs(v) < .5) { cur = scr; v = 0; }
    tv = v / VH;
    warp += (ss(3.6, 9, Math.abs(tv)) - warp) * (1 - Math.exp(-d * 6));
    if (warp < .0005) warp = 0;
    wph += d * 150 * (tv < 0 ? -1 : 1) * (.3 + warp);
  }
  function frame(t) {
    if (!running || dead) { running = enrolled = false; return false; }
    if (document.hidden) { lastT = 0; return; }
    /* somebody else is holding the GPU: every other frame is plenty back here */
    if (ACI.claimed > 0 && (++frameNo & 1)) return;
    var raw = lastT ? t - lastT : 16, d = Math.min(.1, raw / 1000); lastT = t;
    if (!(ACI.claimed > 0)) {
      gov.tick(raw);
      /* lowest resolution and still a slideshow: the painted set is the better
         show on this machine, so strike this one and give the memory back */
      if (gov.beaten() && !GL.force) {
        enrolled = false; bail();
        var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
        return false;
      }
    }
    if (cur < 0) snapTo();
    fly(d);
    px += (tpx - px) * (1 - Math.exp(-d * 3.5)); py += (tpy - py) * (1 - Math.exp(-d * 3.5));
    T += d; drift += d * G('spd') * (1 + ACI.audio().bass * .5);
    try { if (render(false)) show(); } catch (e) { bail(e); enrolled = false; return false; }
  }
  function sync() { /* one place decides: rolling, or a photograph */
    if (dead || !R || !R.first) return;
    if (curtain || ACI.rm()) { running = false; still(); return; }
    if (!running) { running = true; lastT = 0; scr = window.scrollY; if (cur < 0) snapTo(); }
    /* a context lost and restored in a hidden tab never let the old task leave */
    if (!enrolled) { enrolled = true; ACI.addTask(frame); }
  }

  /* What each half of the steps will ask for, so the driver can have it
     compiled before the main thread ever waits on it. */
  function build() {
    var me = ++builds, i = 0; R = {};
    function next() {
      if (dead || me !== builds || !R || !gl || gl.isContextLost()) return;
      if (i === 4 && !R.late) {
        R.late = true;
        GL.warm(gl, [[PUF_VS, PUF_FS], [TER_VS, TER_FS], [STR_VS, STR_FS], [STK_VS, STK_FS], [TUN_VS, TUN_FS]], next);
        return;
      }
      try { steps[i](); } catch (e) { bail(e); return; }
      if (R.first && i === 3) { measure(); sync(); }
      if (++i < steps.length) setTimeout(next, 0);
      else if (!running) sync(); /* the photograph may need the late programs */
    }
    GL.warm(gl, GL.POST.concat([[GL.QUAD_VS, SKY_FS], [GL.QUAD_VS, SHD_FS], [CITY_VS, CITY_FS], [PALM_VS, PALM_FS], [JET_VS, JET_FS], [ADD_VS, ADD_FS]]), next);
  }
  function start() {
    gl = GL.create(cv, { alpha: false, onLost: function () { running = false; root.classList.remove('gl-world'); R = null; },
      onRestored: function () { cur = -1; if (A) build(); } });
    if (!gl) return;
    /* two slices: together they are a dropped beat in the cold open on a phone */
    try { var n = bakeNoise(); } catch (e) { bail(e); return; }
    setTimeout(function () {
      try { A = assets(n); } catch (e) { bail(e); return; }
      build();
    }, 0);
  }

  window.addEventListener('scroll', function () {
    scr = window.scrollY;
    if (!running && R && R.first && ACI.rm()) { clearTimeout(stillTimer); stillTimer = setTimeout(still, 130); }
  }, { passive: true });
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    tpx = (e.clientX / innerWidth - .5) * 2; tpy = (e.clientY / innerHeight - .5) * 2;
  }, { passive: true });
  var mt = 0;
  function remeasure() { clearTimeout(mt); mt = setTimeout(function () {
    if (!R || dead) return;
    /* keep the camera where it is while the plan re-lays under it */
    var l = cur >= 0 && LUT ? legOf(cur) : -1; measure(); scr = window.scrollY; if (l >= 0) cur = legAt(l); if (!running) sync();
  }, 120); }
  window.addEventListener('resize', remeasure);
  try { new ResizeObserver(remeasure).observe(document.getElementById('page') || document.body); } catch (e) {}
  document.addEventListener('visibilitychange', function () { lastT = 0; });
  ACI.on('fx', sync);
  function curtainUp() { if (curtain) { curtain = null; sync(); } }
  ACI.on('boot', curtainUp);
  if (curtain) try {
    var mo = new MutationObserver(function () { if (!curtain || curtain.classList.contains('out') || !curtain.isConnected) { mo.disconnect(); curtainUp(); } });
    mo.observe(curtain, { attributes: true }); mo.observe(document.body, { childList: true });
  } catch (e) { curtain = null; }

  /* Tube lettering wants the tape's own faces; they are inlined, so this
     settles almost at once, but never let a font hold up the flight. */
  var went = false, go = function () { if (!went) { went = true; start(); } };
  try { Promise.all(["40px 'Audiowide'", "40px 'VT323'", "40px 'Yellowtail'"].map(function (f) { return document.fonts.load(f); })).then(go, go); } catch (e) {}
  setTimeout(go, 600);
})();
