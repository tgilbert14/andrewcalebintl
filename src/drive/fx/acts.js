/* ============================================================
   ACI.B3D ACTS — the set pieces of Side B. One unforgettable thing per
   track, staged on the free side of the copy, inside the shot world3d.js
   is already making:

     01  the lit bridge that lets you into town, and a fighter that comes
         over your shoulder on it and burns for the skyline
     02  the Caller, forty metres of hologram, strides down the avenue;
         a rival to pace you
     03  a helicopter puts its light on you, right up to the tunnel;
         weather over the town you left
     04  a whale made of plankton leaves the sea; the lighthouse finds you
     05  the valley rolls itself up, the car forgets its paint, and the
         stars shake hands
     06  birds, rays and petals of light, and the sun takes it from there

   Same law as the world: nothing is remembered. And the same rhythm as the
   page (docs/night-drive.md): each track is read, then watched. The copy
   has the first half of a band; the act's big moment is CUED TO THE JOURNEY
   and lands between n+.58 and n+.94, every time, at any scroll speed, in
   Cruise and on a deep link. The clock is only garnish (a burner's flicker,
   a hologram's scanlines), and ACI.B3D.clock pins that for stills. With
   motion reduced every act holds the pose it would be photographed in.

   Things with no address on the road are staged in the frame, not in the
   world (stage()): a whale is wherever the operator has left room for it.

   world3d.js owns the frame and hands over its tools (the kit); this file
   only knows how to build, light and place its own cast.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {};
  if (!ACI.GL) return;
  ACI.B3D_ACTS = function (K) {
    var GL = ACI.GL, M = GL.m4, S = {}, E = {}, P = null, gl = null;
    var clamp = K.clamp, smooth = K.smooth, mix = K.mix, env = K.env, rnd = K.rnd, line = K.line, box = K.box, m4 = K.m4;
    var TAU = 6.283185307;

    /* ============================================================
       SHADERS
       ============================================================ */
    /* everything with a body: bones for limbs and rotors, one bend for a spine */
    S.mdlV = `in vec3 aP,aN;in vec4 aM;uniform mat4 uVP,uMo,uB[10];uniform float uBend,uTear,uTime;out vec3 w,n,l;out vec4 m;
void main(){mat4 b=uB[int(aM.y+.5)];vec4 p=b*vec4(aP,1.);vec3 q=mat3(b)*aN;
 if(abs(uBend)>.0001){float a=p.z*uBend,c=cos(a),s=sin(a),y=p.y;p.z=s/uBend-y*s;p.y=(1.-c)/uBend+y*c;q=vec3(q.x,q.y*c+q.z*s,q.z*c-q.y*s);}
 l=aP;vec4 a=uMo*p;
 /* a hologram drops a line now and then */
 if(uTear>0.){float k=floor(a.y*.9)+floor(uTime*7.)*13.;a.x+=step(.93,fract(sin(k*12.9898)*43758.5453))*uTear*sin(k*7.);}
 w=a.xyz;n=mat3(uMo)*q;m=aM;gl_Position=uVP*a;}`;
    S.mdlF = K.FNOISE + K.FSKY + `in vec3 w,n,l;in vec4 m;out vec4 o;uniform vec3 uCol,uEm,uKey,uKeyC,uRim;uniform float uKind;
void main(){vec3 N=normalize(n),v=normalize(w-uCam);if(dot(N,v)>0.)N=-N;float nv=max(dot(-v,N),0.),fr=pow(1.-nv,3.);vec3 r=reflect(v,N);
 vec3 sk=skyB(vec3(r.x,abs(r.y),r.z)),amb=mix(skyG(.02)*.55,skyG(.5)*.9,N.y*.5+.5),c;float mt=floor(m.x+.5);
 float kd=max(dot(N,uKey),0.);
 if(uKind<.5){
  /* uRim: the town's light on its belly, so a dark machine has an outline */
  if(mt<.5)c=uCol*(amb*1.5+uKeyC*kd)+sk*(.10+.7*fr)+uKeyC*pow(max(dot(r,uKey),0.),40.)*.5+uRim*(pow(1.-nv,2.2)+.35*max(-N.y,0.));
  else if(mt<1.5)c=vec3(.01,.006,.02)+sk*(.25+.75*fr);
  else if(mt<2.5)c=uEm;
  else c=uCol*.25*(amb+.1)+sk*fr*.3;
  c=fogM(c,w);
 }else{
  /* plankton: the animal is a dark shape, what you see is the light that
     clings to it: a rim, the throat grooves, and a drift of sparks */
  vec3 q=l*vec3(9.,9.,26.);float sp=0.;vec2 g=vec2(atan(l.x,l.y)*7.,l.z*42.);
  vec2 i=floor(g),f=fract(g)-.5;float h=hash2(i);sp=smoothstep(.34,.04,length(f-(vec2(hash2(i+3.),hash2(i+9.))-.5)*.5))*step(.52,h)*(.6+.4*sin(uTime*2.+h*40.));
  float flow=vnoise(vec2(l.z*9.-uTime*.7,atan(l.x,l.y)*1.6));float belly=smoothstep(.0,-.05,l.y)*step(l.z,.02)*step(mt,.5);
  float gv=smoothstep(.25,.05,abs(fract(l.x*62.)-.5))*belly;
  c=vec3(.012,.03,.09)*(1.+amb)+sk*fr*.35;
  c+=vec3(.05,.55,1.)*(pow(1.-nv,1.9)*2.1+flow*flow*.62+.07)+vec3(.35,1.,.95)*sp*2.6+vec3(.1,.8,1.)*gv*.85;
  c+=uKeyC*kd*vec3(.5,.55,.8);
  c=mix(c,fogM(c,w),.55);}
 o=vec4(c,1.);}`;
    /* projected light: rim, scanlines, a slow bar rolling through it. Drawn
       premultiplied so the windows behind it dim and the shape stays a shape */
    S.holF = K.FNOISE + `in vec3 w,n,l;in vec4 m;out vec4 o;uniform vec3 uCam,uCol,uEm;uniform float uTime,uA,uBeat,uH;uniform vec2 uPxl;
void main(){vec3 N=normalize(n),v=normalize(w-uCam);float nv=abs(dot(v,N)),rim=pow(1.-nv,1.7);float y=clamp(w.y/uH,0.,1.);
 vec3 c=mix(uEm,uCol,smoothstep(.12,.85,y+.08*sin(uTime*.7)));
 float sl=.62+.38*sin(w.y*7.-uTime*3.);float far=clamp(fwidth(w.y*7.)*.5,0.,1.);sl=mix(sl,.72,far);
 float bar=exp(-pow((fract(y*.8-uTime*.11)-.5)*9.,2.));float grain=.85+.3*hash2(floor(gl_FragCoord.xy*.5)+floor(uTime*12.));
 float k=(.24+rim*2.1)*sl+bar*.30;if(m.x>1.5)k=1.5;float foot=smoothstep(0.,.05,y);
 vec3 e=c*k*grain*(1.+.25*uBeat)*foot;float a=clamp(.66+.3*rim,0.,1.)*foot;
 o=vec4(e*uA,a*uA);}`;
    /* one shaft of light between two points, dust turning in it */
    S.bemV = `in vec2 aP;uniform mat4 uVP;uniform vec4 uP0,uP1;uniform vec3 uCam;out vec3 n,v,w;out float t;flat out vec3 ax;
void main(){vec3 d=normalize(uP1.xyz-uP0.xyz),x=normalize(cross(d,abs(d.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))),y=cross(x,d);
 ax=d;n=x*cos(aP.x)+y*sin(aP.x);t=aP.y;w=mix(uP0.xyz,uP1.xyz,t)+n*mix(uP0.w,uP1.w,t);v=normalize(uCam-w);gl_Position=uVP*vec4(w,1.);}`;
    S.bemF = GL.NOISE + `in vec3 n,v,w;in float t;flat in vec3 ax;out vec4 o;uniform vec4 uCol;uniform float uTime,uEnd;
/* thickness of the shaft along the view ray, whatever angle it is seen from */
void main(){vec3 u=normalize(v);float f=min(abs(dot(normalize(n),u))/max(length(u-ax*dot(u,ax)),.12),1.);float d=.8+.4*vnoise(vec2(dot(w,vec3(.12,.5,.1))-uTime*1.4,dot(w,vec3(.2,-.1,.16))+uTime*.6));
 o=vec4(uCol.rgb*uCol.a*f*f*d*pow(max(1.-t,0.),uEnd)*smoothstep(0.,.015,t),0.);}`;
    /* PARTICLES: seeds are fixed, the vertex shader knows where each one is */
    S.prtV = K.VCOM + `in vec2 aP;in vec4 iA;uniform vec2 uPx;uniform float uFl;uniform int uMode;uniform vec4 uQ0,uQ1;out vec2 q;flat out vec3 c;flat out float st;
void main(){vec3 p;float r,a;vec3 col;q=aP;c=vec3(0.);st=0.;
 if(uMode==0){ /* spray thrown off the rear tyres, pink where the tail bar gets it */
  float sd=iA.x<.5?-1.:1.,f=fract(iA.y+uTime*(1.1+iA.z*.8)),sp=uQ0.z;
  p=roadP(uQ0.x+sd*(.9+(iA.w-.5)*.3+f*(iA.w*.8-.1)),.12+(.7+1.*sp)*f*(1.35-f)*(.35+iA.w),uQ0.y-1.55-f*(2.2+6.5*sp)*(.6+.7*iA.z));
  r=.09+.55*f;a=pow(1.-f,1.6)*min(f*7.,1.)*(.035+.055*sp);col=mix(vec3(1.,.16,.34),vec3(.55,.6,1.),smoothstep(.05,.5,f));
 }else if(uMode==1){ /* a splash of living light */
  float g=uQ0.w*(.8+.4*iA.w),an=iA.x*6.2832,vr=(2.+14.*iA.y),vu=(8.+22.*iA.z*(1.-.6*iA.y));
  p=uQ0.xyz+vec3(cos(an)*vr*g,vu*g-7.*g*g,sin(an)*vr*g);r=.35+.6*iA.w;a=p.y<uQ0.y?0.:uQ1.x*(.25+.75*iA.w)*exp(-uQ0.w*.55);col=mix(vec3(.05,.55,1.),vec3(.6,1.,1.),iA.z);
 }else{ /* petals: they leave the sun and pass you */
  vec3 B=vec3(46.,20.,80.);vec3 o0=vec3(sin(uTime*.23+iA.w*6.)*3.,-uTime*(.35+.5*iA.w),-uTime*(3.+3.*iA.x)-mod(uD,8000.)*.5);
  p=mod(iA.xyz*B-o0*vec3(1.,1.,1.),B)-B*.5;p=uCam+vec3(p.x,p.y+3.5,p.z-34.);
  float d=length(p-uCam),tw=.5+.5*sin(uTime*(1.4+iA.w)+iA.x*40.);r=(.05+.07*iA.w)*(1.+.4*tw);a=uQ1.x*smoothstep(2.5,9.,d)*smoothstep(72.,40.,d)*(.35+.65*tw);
  st=.6;col=iA.w<.45?vec3(1.,.86,.5):(iA.w<.8?vec3(1.,.55,.6):vec3(1.,.97,.9));}
 vec4 cp=uVP*vec4(p,1.);if(cp.w<.6||a<.002){gl_Position=vec4(2.,2.,2.,1.);return;}
 float px=r*uFl/cp.w,pm=max(px,1.);c=col*a*min(1.,px*px/(pm*pm)*1.);
 vec2 e=aP;if(st>0.){float an=iA.y*6.28+uTime*(.6+iA.x);e=vec2(aP.x*(.35+.65*abs(sin(an*1.7))),aP.y);e=mat2(cos(an),-sin(an),sin(an),cos(an))*e;}
 cp.xy+=e*pm*(st>0.?2.2:1.)/uPx*cp.w;gl_Position=cp;}`;
    S.prtF = `in vec2 q;flat in vec3 c;flat in float st;out vec4 o;void main(){float d=length(q);if(d>1.)discard;float g=1.-d;o=vec4(c*mix(g*g*(1.5-.5*g)*2.,smoothstep(1.,.5,d)*.8+g*g*g,st),0.);}`;
    /* BIRDS: two joints a wing, a silhouette is all a sunrise leaves */
    S.brdV = `in vec3 aP;in vec4 iA;uniform mat4 uVP;uniform vec4 uC;uniform vec3 uDir;uniform float uTime,uSz;out vec3 w;
void main(){float x=abs(aP.x),f=uTime*(4.6+iA.w)+iA.w*20.;float g=.35+.65*smoothstep(-.2,.7,sin(uTime*.5+iA.w*9.));
 float y=(min(x,.45)*.95*sin(f)+max(x-.45,0.)*1.5*sin(f-.75))*g+x*.10;
 vec3 F=normalize(uDir),R=normalize(cross(F,vec3(0.,1.,0.)));vec3 c=uC.xyz+R*iA.x+vec3(0.,iA.y+sin(uTime*.8+iA.w*30.)*.5,0.)-F*iA.z;
 w=c+(R*aP.x*(1.-.12*abs(sin(f)))+vec3(0.,y,0.)-F*aP.z)*uSz;gl_Position=uVP*vec4(w,1.);}`;
    S.brdF = K.FSKY + `in vec3 w;out vec4 o;uniform float uA;void main(){vec3 v=normalize(w-uCam);vec3 bg=skyB(v);vec4 s=sunD(v,.02);bg=mix(bg,s.rgb,s.a);o=vec4(mix(bg,vec3(.09,.008,.10),.9)*uA,uA);}`;
    /* what glass and speed add on top of the picture */
    S.ovlF = GL.NOISE + `in vec2 v;out vec4 o;uniform vec2 uC;uniform float uAsp,uTime;uniform vec4 uK;
void main(){vec2 p=v*2.-1.,A=vec2(max(uAsp,.6),1.);vec3 c=vec3(0.);
 if(uK.x>.002){vec2 q=(p-uC)*A;float r=length(q);vec2 d=q/max(r,.001);
  float a=vnoise(d*4.+vec2(uTime*.05,3.))*vnoise(d*11.+vec2(9.,-uTime*.07));
  c+=vec3(1.,.62,.34)*smoothstep(.16,.62,a)*exp(-r*.95)*smoothstep(.12,.5,r)*uK.x;}
 if(uK.y>.002){vec2 L=-uC;
  /* six ghosts on the line through the middle of the lens, and one long
     anamorphic streak */
  for(int i=0;i<5;i++){float f=float(i);vec2 g=uC+L*(.55+f*.42);vec2 q=(p-g)*A;float R=.05+.055*fract(f*2.63+.3);float d=length(q);
   float k=smoothstep(R,R*.82,d)*(.35+.65*smoothstep(R*.4,R,d));c+=(i%3==0?vec3(1.,.35,.5):(i%3==1?vec3(.35,.7,1.):vec3(1.,.75,.3)))*k*.10*uK.y;}
  vec2 q=(p-uC)*A;c+=vec3(1.,.5,.42)*exp(-abs(q.y)*46.)*exp(-abs(q.x)*1.1)*.34*uK.y;}
 if(uK.z>.002){vec2 q=(p-uK.ww*vec2(0.,1.))*A;float r=length(q);vec2 d=q/max(r,.001);
  /* light smeared off the edge of the frame: the middle stays the road */
  float l=log(r+.05);float a=vnoise(d*26.+vec2(floor(uTime*0.)));float b=vnoise(d*61.+7.);
  float k=smoothstep(.60,.92,a)*smoothstep(.25,.8,vnoise(vec2(l*2.6-uTime*5.,a*40.)))+smoothstep(.70,.95,b)*smoothstep(.35,.9,vnoise(vec2(l*3.4-uTime*7.,b*40.)));
  c+=mix(vec3(.15,.8,1.),vec3(1.,.22,.85),smoothstep(.35,.65,vnoise(d*3.+2.)))*k*smoothstep(.42,1.25,r)*uK.z*1.25;}
 o=vec4(c,0.);}`;
    /* ============================================================
       CAST: lofted, creased, a few hundred triangles each
       ============================================================ */
    function sculpt() {
      var T = [], cur = [0, 0];
      function tri(a, b, c) { [a, b, c].forEach(function (p) { T.push([p[0], p[1], p[2], cur[0], cur[1], 0, 0]); }); }
      function quad(a, b, c, d) { tri(a, b, c); tri(a, c, d); }
      var o = {
        m: function (mat, bone) { cur = [mat, bone || 0]; return o; },
        /* rings along an axis. st: [t, c1, c2, r1, r2, square?]; ax 1 = y, 2 = z */
        loft: function (st, n, ax, sub) {
          var i, j, R = [], q = sub > 1 ? K.spline(st, sub) : st;
          q.forEach(function (s) {
            var r = []; for (j = 0; j < n; j++) {
              var a = (j + .5) / n * TAU, c = Math.cos(a), d = Math.sin(a), e = s[5] ? 1 - s[5] * .5 : 1;
              c = Math.sign(c) * Math.pow(Math.abs(c), e); d = Math.sign(d) * Math.pow(Math.abs(d), e);
              r.push(ax === 1 ? [s[1] + c * s[3], s[0], s[2] + d * s[4]] : [s[1] + c * s[3], s[2] + d * s[4], s[0]]);
            } R.push(r);
          });
          for (i = 0; i < R.length - 1; i++) for (j = 0; j < n; j++) quad(R[i][j], R[i + 1][j], R[i + 1][(j + 1) % n], R[i][(j + 1) % n]);
          [0, R.length - 1].forEach(function (k) { var r = R[k], c = [0, 0, 0]; r.forEach(function (p) { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; }); for (j = 0; j < n; j++) k ? tri(c, r[j], r[(j + 1) % n]) : tri(c, r[(j + 1) % n], r[j]); });
          return o;
        },
        /* a plate: outline points in 3D, thickened along th */
        plate: function (pts, th) {
          var a = pts.map(function (p) { return [p[0] - th[0], p[1] - th[1], p[2] - th[2]]; }), b = pts.map(function (p) { return [p[0] + th[0], p[1] + th[1], p[2] + th[2]]; }), i, n = pts.length;
          for (i = 1; i < n - 1; i++) { tri(a[0], a[i + 1], a[i]); tri(b[0], b[i], b[i + 1]); }
          for (i = 0; i < n; i++) quad(a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]);
          return o;
        },
        done: function (deg) { return K.creased(T, deg || 40); }
      };
      return o;
    }
    function mx(pts) { return pts.map(function (p) { return [-p[0], p[1], p[2]]; }); }

    /* nose at -z, 18 m, swing wings swept: the silhouette everyone's bedroom
       wall had in 1986 */
    function jetMesh() {
      var s = sculpt();
      s.m(0).loft([[-9.6, 0, .0, .04, .04], [-8.2, 0, .02, .34, .32], [-6.2, 0, .12, .62, .62], [-4.2, 0, .2, .85, .8], [-2.2, 0, .15, 1.05, .85], [0, 0, .1, 1.1, .72], [3, 0, .15, .95, .55], [6, 0, .15, .6, .34], [8, 0, .12, .2, .12]], 14, 2, 3);
      s.m(1).loft([[-6.4, 0, .6, .12, .1], [-5.4, 0, .82, .42, .42], [-4.2, 0, .95, .5, .5], [-2.8, 0, .85, .42, .36], [-1.6, 0, .7, .1, .1]], 10, 2, 2);
      [1, -1].forEach(function (k) {
        s.m(0).loft([[-2.6, k * 1.35, -.25, .62, .62, .7], [0, k * 1.35, -.25, .72, .66, .6], [4, k * 1.3, -.2, .74, .66, .3], [7.4, k * 1.25, -.12, .62, .6], [8.5, k * 1.25, -.1, .52, .5]], 12, 2, 2);
        s.m(3).loft([[-2.75, k * 1.35, -.25, .55, .54, .7], [-2.55, k * 1.35, -.25, .55, .54, .7]], 10, 2);
        s.m(2).loft([[8.52, k * 1.25, -.1, .44, .42], [8.56, k * 1.25, -.1, .3, .3]], 10, 2);
        var f = k > 0 ? function (p) { return p; } : mx;
        s.m(0).plate(f([[1, .22, -3.6], [3, .22, -.4], [3, .22, 4.6], [1, .22, 5]]), [0, .13, 0]);
        s.plate(f([[2.6, .24, -.5], [9.6, .1, 4.3], [9.7, .1, 5.5], [2.6, .24, 3.4]]), [0, .07, 0]);
        s.plate(f([[1.5, .05, 5.4], [5, -.05, 8.3], [5, -.05, 9.3], [1.6, .05, 8.6]]), [0, .06, 0]);
        s.plate(f([[1.5, .4, 4.2], [2, 3.5, 7.4], [2.05, 3.5, 8.6], [1.55, .4, 7.7]]), [.06, 0, 0]);
        s.m(3).plate(f([[1.86, 2.6, 6.5], [2.01, 3.52, 7.42], [2.06, 3.52, 8.62], [1.9, 2.6, 8.35]]), [.075, 0, 0]);
      });
      return s.done(38);
    }
    function heliMesh() {
      var s = sculpt(), k;
      s.m(0).loft([[-3.3, 0, -.25, .1, .1], [-2.9, 0, -.15, .7, .6], [-1.9, 0, .1, 1.05, 1.0, .25], [-.4, 0, .25, 1.15, 1.15, .35], [1.1, 0, .3, 1.0, 1.0, .3], [2.3, 0, .55, .5, .55], [3.4, 0, .7, .26, .3], [8.2, 0, .95, .13, .15]], 14, 2, 3);
      s.m(1).loft([[-3.18, 0, .08, .25, .2], [-2.6, 0, .28, .78, .62], [-1.7, 0, .45, 1.09, .84, .2], [-.9, 0, .5, 1.12, .84, .3], [-.8, 0, .5, .9, .7, .3]], 14, 2, 2);
      s.m(0).loft([[-.9, 0, 1.45, .3, .2], [.2, 0, 1.55, .5, .35], [1.6, 0, 1.4, .3, .25]], 10, 2, 2);
      s.plate([[0, .9, 7.2], [0, 2.7, 8.6], [0, 2.7, 9.2], [0, .7, 8.4]], [.05, 0, 0]); s.plate([[-1.2, 1, 7.2], [1.2, 1, 7.2], [1.2, 1, 7.8], [-1.2, 1, 7.8]], [0, .04, 0]);
      [1, -1].forEach(function (q) {
        s.m(3).loft([[-2.7, q * 1.15, -1.45, .07, .07], [-2.2, q * 1.15, -1.62, .07, .07], [1.6, q * 1.15, -1.62, .07, .07]], 6, 2);
        s.plate([[q * .7, -.7, -1.2], [q * 1.15, -1.6, -1.2], [q * 1.15, -1.6, -1.05], [q * .7, -.7, -1.05]], [.03, .03, 0]); s.plate([[q * .7, -.7, .7], [q * 1.15, -1.6, .7], [q * 1.15, -1.6, .85], [q * .7, -.7, .85]], [.03, .03, 0]);
      });
      s.m(3).loft([[1.7, 0, 0, .1, .1], [2.3, 0, 0, .1, .1]], 6, 1);
      s.m(2).loft([[-1.15, 0, -2.2, .26, .26], [-.85, 0, -2.2, .3, .3]], 8, 1); /* the lamp under the chin */
      for (k = 0; k < 4; k++) { var a = k * TAU / 4, c = Math.cos(a), d = Math.sin(a); s.m(3, 1).plate([[c * .2 - d * .16, 2.25, d * .2 + c * .16], [c * 6.4 - d * .16, 2.18, d * 6.4 + c * .16], [c * 6.4 + d * .16, 2.18, d * 6.4 - c * .16], [c * .2 + d * .16, 2.25, d * .2 - c * .16]], [0, .025, 0]); }
      for (k = 0; k < 2; k++) s.m(3, 2).plate([[.2, 0, -.07 + k * .0], [.2, k ? -1.1 : 1.1, -.09], [.2, k ? -1.1 : 1.1, .09], [.2, 0, .07]], [.02, 0, 0]);
      return s.done(38);
    }
    /* THE CALLER: hat, coat, case. 1.86 m tall here, scaled to a building.
       Bones: 0 trunk 1/2 left leg 3/4 right leg 5/6 left arm 7/8 right arm */
    function manMesh() {
      var s = sculpt();
      s.m(0, 0).loft([[.60, 0, .03, .27, .25], [.62, 0, .03, .285, .26], [.85, 0, .02, .235, .20], [1.02, 0, 0, .185, .145], [1.12, 0, 0, .19, .14], [1.32, 0, .0, .245, .15], [1.46, 0, .0, .25, .13], [1.52, 0, .0, .16, .10], [1.56, 0, 0, .075, .075]], 18, 1, 3);
      s.plate([[-.075, 1.50, -.12], [-.15, 1.62, -.01], [-.13, 1.62, .08], [0, 1.63, .10], [.13, 1.62, .08], [.15, 1.62, -.01], [.075, 1.50, -.12]], [0, .012, .012]); /* collar up */
      s.loft([[1.54, 0, 0, .06, .065], [1.60, 0, -.01, .078, .09], [1.67, 0, -.01, .085, .105], [1.74, 0, 0, .085, .105], [1.78, 0, 0, .06, .08]], 12, 1, 3);
      s.loft([[1.735, 0, 0, .185, .215], [1.750, 0, 0, .19, .22], [1.755, 0, 0, .12, .14]], 18, 1); /* brim */
      s.loft([[1.75, 0, 0, .118, .138], [1.80, 0, 0, .115, .135], [1.88, 0, .01, .10, .125], [1.895, 0, .01, .055, .10]], 14, 1, 2);
      [1, -1].forEach(function (k) {
        var L = k > 0 ? 1 : 3, A = k > 0 ? 5 : 7, x = k * .10;
        s.m(0, L).loft([[.90, x, 0, .105, .11], [.68, x, 0, .088, .095], [.50, x, 0, .072, .078]], 10, 1, 2);
        s.m(0, L + 1).loft([[.52, x, 0, .073, .078], [.30, x, .01, .068, .074], [.10, x, .01, .075, .085], [.085, x, .01, .05, .05]], 10, 1, 2);
        s.loft([[-.19, x, .035, .03, .02], [-.15, x, .045, .045, .04], [-.02, x, .06, .048, .055], [.08, x, .05, .04, .05]], 8, 2, 2);
        s.m(0, A).loft([[1.46, k * .235, 0, .05, .055], [1.40, k * .26, 0, .068, .07], [1.18, k * .275, 0, .055, .06]], 10, 1, 2);
        s.m(0, A + 1).loft([[1.20, k * .275, 0, .056, .06], [1.0, k * .275, 0, .05, .055], [.95, k * .275, 0, .056, .06], [.945, k * .275, 0, .03, .035], [.86, k * .275, 0, .035, .045], [.80, k * .275, 0, .025, .035]], 10, 1);
      });
      s.m(0, 8).plate([[-.275, .80, -.24], [-.275, .80, .24], [-.275, .48, .24], [-.275, .48, -.24]], [.055, 0, 0]);
      return s.done(46);
    }
    /* head at -z, unit length, pectorals like oars: a humpback */
    function whaleMesh() {
      var s = sculpt();
      s.m(0).loft([[-.50, 0, .0, .012, .010], [-.47, 0, -.004, .038, .030], [-.40, 0, -.008, .062, .054], [-.28, 0, -.012, .086, .080], [-.12, 0, -.008, .096, .092], [.04, 0, 0, .084, .084], [.20, 0, .008, .054, .058], [.34, 0, .014, .028, .036], [.44, 0, .016, .014, .020], [.48, 0, .016, .008, .009]], 22, 2, 4);
      s.m(1).plate([[0, .082, .10], [0, .118, .165], [0, .110, .175], [0, .070, .20]], [.004, 0, 0]);
      [1, -1].forEach(function (k) {
        var f = k > 0 ? function (p) { return p; } : mx;
        s.m(1).plate(f([[.07, -.04, -.24], [.15, -.085, -.215], [.24, -.125, -.14], [.285, -.142, -.07], [.275, -.140, -.055], [.21, -.118, -.10], [.14, -.085, -.155], [.07, -.045, -.17]]), [0, .006, .002]);
        s.plate(f([[0, .016, .425], [.05, .016, .435], [.115, .018, .475], [.15, .02, .525], [.095, .018, .512], [.04, .016, .507], [0, .016, .488]]), [0, .005, 0]);
      });
      return s.done(50);
    }
    function mdl(k) { return GL.mesh(gl, P.mdl, { aP: { data: k.pos, size: 3 }, aN: { data: k.nrm, size: 3 }, aM: { data: k.mat, size: 4 } }); }

    function build(gl_, P_) {
      gl = gl_; P = P_; E = {};
      E.jet = mdl(jetMesh()); E.heli = mdl(heliMesh()); E.man = mdl(manMesh()); E.whale = mdl(whaleMesh());
      var i, j, p = [], N = 28; for (i = 0; i < N; i++) for (j = 0; j < 6; j++) { var a = i / N * TAU, b = (i + 1) / N * TAU, h = j / 6, g = (j + 1) / 6; p.push(a, h, b, h, b, g, a, h, b, g, a, g); }
      E.beam = GL.mesh(gl, P.bem, { aP: { data: new Float32Array(p), size: 2 } });
      var r = GL.mulberry(604), sd = [], qd = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
      E.n = GL.coarse ? 150 : 340; for (i = 0; i < E.n; i++) sd.push(r(), r(), r(), r());
      E.prt = GL.mesh(gl, P.prt, { aP: { data: qd, size: 2 }, iA: { data: new Float32Array(sd), size: 4, div: 1 } });
      /* a wing is two joined blades; the body is the crease between them */
      var B = []; [1, -1].forEach(function (k) { [[0, -.16], [0, .2], [.45, .03], [0, -.16], [.45, .03], [.45, -.2], [.45, -.2], [.45, .03], [1, .22]].forEach(function (q) { B.push(q[0] * k, 0, q[1]); }); [[-.05, -.3], [.05, -.3], [0, .42]].forEach(function (q) { B.push(q[0], 0, q[1]); }); });
      sd = []; for (i = 0; i < 27; i++) { j = (i + 1) >> 1; var side = i & 1 ? 1 : -1; sd.push(side * j * 3.4 + (r() - .5) * 1.6, (r() - .5) * 1.6 - j * 1.15, j * 2.6 + (r() - .5) * 1.4, r()); }
      E.brd = GL.mesh(gl, P.brd, { aP: { data: new Float32Array(B), size: 3 }, iA: { data: new Float32Array(sd), size: 4, div: 1 } });
    }

    /* ============================================================
       STAGING
       ============================================================ */
    var bones = new Float32Array(160), ID = M.ident(), A = {}; /* A: this frame's cue sheet */
    function setBones(list) { for (var i = 0; i < 10; i++) bones.set(list && list[i] || ID, i * 16); }
    /* Its matrices and points are made once and refilled. At sixty frames a
       second whatever a frame makes fresh is the collector's to clear. */
    var MS = new Float32Array(16), MF = new Float32Array(16), RA = [0, 0, 0], V3 = [0, 0, 0], V4 = [0, 0, 0, 0], HBN = [ID, new Float32Array(16), new Float32Array(16)];
    A.jm = M.ident(); A.mm = M.ident(); A.hm = M.ident(); A.wm = M.ident(); A.mb = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(M.ident);
    A.hp = [0, 0, 0]; A.hb = [0, 0, 0]; A.hl = [0, 0, 0, 0]; A.p1 = [0, 0, 0]; A.p2 = [0, 0, 0]; A.lp = [0, 0, 0]; A.bc = [0, 0, 0, 0]; A.bd = [.62, .04, -.8];
    function pivot(o, y, z, a) { m4.tr(o, 0, y, z); M.mulTo(o, o, m4.rx(MS, a)); return M.mulTo(o, o, m4.tr(MS, 0, -y, -z)); }
    function knee(p) { return -.12 - .85 * Math.pow(Math.max(0, Math.cos(p)), 2) * (Math.cos(p) > 0 ? 1 : 0); }

    /* unit direction (azimuth right of straight ahead, elevation), metres */
    function dir(az, el, d, out) { var a = az * .0174533, e = el * .0174533; out[0] = Math.sin(a) * Math.cos(e) * d; out[1] = Math.sin(e) * d; out[2] = -Math.cos(a) * Math.cos(e) * d; return out; }
    /* the bearing (degrees) at which a far thing sits x across the frame,
       -1 left edge to 1 right, whatever the lens and its shift are doing */
    function stage(c, x) { return (c.look + Math.atan((x - c.sx) * c.tanF * c.asp)) * 57.29578; }

    /* THE JET. Seconds since it crossed the lens → where it is. It passes
       over the camera's right shoulder, slides in over the road and flies
       the road from there: the avenue is the one slot of sky a town leaves
       open, so that is where it has to shrink to a spark. It climbs all the
       way at the angle that keeps it under the top of the frame, which is
       also what shows us its belly and both burners instead of a line. */
    function jetAt(t, port, eye, out) {
      var d = t < 0 ? t * 120 : t * (26 + 13 * t), u = mix(port ? 5 : 9, port ? 1 : 3, smooth(t / 3)), h = port ? 4 + .12 * d : 5 + .17 * d;
      return K.roadP(u, h, d - 8, out);
    }
    /* metres the rival is ahead of us. We come up on it at the city line, it
       holds a few lengths off down the avenue (clear of the copy, and never
       past the lens), is still a nose in front when the camera crosses to
       the side, and is dropped on the expressway. */
    /* a point in the jet's own frame, and a stroke along its tail from one
       engine (jSd: which) */
    var jX = null, jY = null, jZ = null, jSc = 1.55, jEn = 0, jSd = 1, N0 = [0, 0, 0], N1 = [0, 0, 0], N2 = [0, 0, 0], N3 = [0, 0, 0];
    function jN(o, u, v, w) { o[0] = j0[0] + (jX[0] * u + jY[0] * v + jZ[0] * w) * jSc; o[1] = j0[1] + (jX[1] * u + jY[1] * v + jZ[1] * w) * jSc; o[2] = j0[2] + (jX[2] * u + jY[2] * v + jZ[2] * w) * jSc; return o; }
    function jdl(r, l0, l1, R, G, B, h) { var p = jN(N2, jSd * 1.25, -.1, 8.5 + l0), g = jN(N3, jSd * 1.25, -.1, 8.5 + l1); line(p[0], p[1], -p[2], r, g[0] - p[0], g[1] - p[1], -(g[2] - p[2]), 0, R * jEn, G * jEn, B * jEn, h); }
    /* the bridge's cable: side span up, main span down and up, side span down */
    function cable(s, SP) { return s < -SP ? 12 + 42 * Math.pow((s + SP + 90) / 90, 1.5) : (s > 0 ? 12 + 42 * Math.pow(1 - s / 90, 1.5) : 14 + 40 * Math.pow((s + SP / 2) / (SP / 2), 2)); }
    /* where the sea closed over something: two rings going out */
    function ring(tt, p, w, e, sea) { if (tt < 0 || tt > 6) return; for (var r = 0; r < 2; r++) { var R = 6 + (tt - r * .7) * 13; if (tt < r * .7) continue; var al = e * w * .9 * Math.exp(-tt * .7); for (var i = 0; i < 26; i++) { var g0 = i / 26 * TAU, g1 = (i + 1) / 26 * TAU; line(p[0] + Math.cos(g0) * R, sea + .3, -p[2] + Math.sin(g0) * R, .9, (Math.cos(g1) - Math.cos(g0)) * R, 0, (Math.sin(g1) - Math.sin(g0)) * R, 0, .06 * al, .7 * al, 1.1 * al, .2); } } }
    var j0 = [0, 0, 0], j1 = [0, 0, 0], GIRD = [27, 41, 52], RIV = K.bake([[0, 150], [.97, 150], [1.05, 60], [1.15, 26], [1.32, 18], [1.6, 20], [1.82, 14], [1.98, 10], [2.14, 9], [2.3, 4], [2.46, -7.2], [2.56, -26], [2.7, -90], [6, -90]], .03), rv = [0];

    /* called by world3d's dress(): fills the cue sheet and stands the parts
       of each act that are boxes and capsules. c: {T, D, time, rm, port,
       eye, cu, cs, sea, beat, bt, tun, sp, tb, lux, blur, brake} */
    function dress(c) {
      var T = c.T, time = c.time, rm = c.rm, port = c.port, i, k, e, a, b, t, q;
      A.jet = A.man = A.heli = A.whale = A.bird = A.riv = 0; A.keyI = 0; A.spot = 0; A.bolt = 0; A.splash = 0; A.beams = 0;
      var kd = A.key = A.key || [0, 1, 0], kc = A.keyC = A.keyC || [0, 0, 0]; kc[0] = kc[1] = kc[2] = 0;

      /* ---------- 01 ---------- */
      /* t: seconds since it crossed the lens, read off the journey. It comes
         over the shoulder as the bridge's last gate goes by, has the open
         end of the causeway to itself, and is a spark over the avenue by
         the time town closes in. */
      e = env(T, .52, .58, .93, .98);
      if (e > .01) {
        t = rm ? 1.75 : (T - .60) * 14; A.jt = t;
        if (t < 7.5) {
          A.jet = e; jetAt(t, port, c.eye, j0); jetAt(t + .06, port, c.eye, j1);
          var f = M.norm([j1[0] - j0[0], j1[1] - j0[1], j1[2] - j0[2]]), fl = rm ? .9 : .86 + .14 * Math.sin(time * 41) * Math.sin(time * 27), len = 9 + 3 * fl;
          /* right over the lens the plume is the whole frame: it is turned up as the machine gets clear */
          var nr = .06 + .94 * smooth((t - .75) / .9);
          var bank = -.62 * smooth(t / 1.6) * (1 - smooth((t - 3.6) / 2)), z = [-f[0], -f[1], -f[2]], x = M.norm(M.cross([Math.sin(bank) * -.9, 1, 0], z)), y = M.cross(z, x);
          var s = jSc, jm = A.jm; jm[0] = x[0] * s; jm[1] = x[1] * s; jm[2] = x[2] * s; jm[4] = y[0] * s; jm[5] = y[1] * s; jm[6] = y[2] * s; jm[8] = z[0] * s; jm[9] = z[1] * s; jm[10] = z[2] * s; jm[12] = j0[0]; jm[13] = j0[1]; jm[14] = j0[2];
          jX = x; jY = y; jZ = z; jEn = e;
          for (k = -1; k <= 1; k += 2) {
            jSd = k; var n0 = jN(N0, k * 1.25, -.1, 8.5);
            jdl(2.6, 0, len * 1.25, .85 * nr, .26 * nr, .5 * nr, 0); jdl(1.05, 0, len, 2.2 * fl, .95 * fl, .4 * fl, 0); jdl(.34, 0, len * .4, 1.6, 1.35, 1.5, .5);
            for (i = 0; i < 4; i++) jdl(.42 - i * .06, 1.3 + i * 1.55, 1.5 + i * 1.55, 1.3 - i * .25, .95 - i * .2, 1.1 - i * .15, .2); /* shock diamonds */
            line(n0[0], n0[1], -n0[2], 5.6, 0, 0, 0, 0, .9 * fl * e * nr, .38 * fl * e * nr, .24 * fl * e * nr, 0);
            q = jN(N1, k * 9.6, .1, 5); line(q[0], q[1], -q[2], .55, 0, 0, 0, 0, (k > 0 ? .1 : 1.4) * e, (k > 0 ? 1.4 : .1) * e, .2 * e, .3);
            /* vapour off the wing tips while it is pulling */
            var vp = clamp(1.4 - Math.abs(t - 1.6), 0, 1) * .16 * e; if (vp > .01) { b = jN(V3, k * 9.6, .1, 30); line(q[0], q[1], -q[2], .3, b[0] - q[0], b[1] - q[1], -(b[2] - q[2]), 0, vp, vp * .7, vp, 0); }
          }
          /* its light on us as it goes over */
          var lk = e * Math.exp(-Math.pow((t - .55) / .62, 2)); if (lk > .01) { kd[0] = f[0] * .5; kd[1] = .86; kd[2] = f[2] * .5; kc[0] = 1.5 * lk; kc[1] = .55 * lk; kc[2] = .34 * lk; }
        }
      }
      /* the bridge: two gates of steel and one long smile of bulbs, standing
         in the journey at the city line */
      /* It is what the first track is driving at: floodlit legs and a long
         smile of bulbs growing down the causeway while the title is read.
         The portals sit high (nothing crosses the road at gantry height),
         and the jet is waiting behind the far gate. */
      var bs = (.60 - T) * K.KM;
      if (bs > -330 && bs < 450 && T < 1.4) {
        var v = 1 - smooth((bs - 300) / 150), SP = 170;
        for (k = 0; k < 2; k++) {
          var ts = bs + (k ? 0 : -SP); if (v < .02) break;
          for (i = -1; i <= 1; i += 2) {
            box(i * 12.6, -8, ts, 0, 2.2, 62, 3, 0, .2, .07, .22, 0, 0, 1, 0, v);
            /* floodlights up the road face of each leg, a hot foot and a red lamp for aircraft */
            line(i * 11.3, 1, ts - 1.7, .5, 0, 52, 0, 1, 1.25 * v, .46 * v, .2 * v, .7); line(i * 11.3, 2, ts - 1.7, 3.2, 0, 0, 0, 1, .5 * v, .2 * v, .1 * v, 0);
            line(i * 12.6, 55.5, ts, 2.6, 0, 0, 0, 1, 1.1 * v, .12 * v, .12 * v, .1);
          }
          for (var n = 0; n < 3; n++) { var gy = GIRD[n]; box(0, gy, ts, 0, 25, n ? 1.4 : 2.2, 2, 0, .2, .07, .22, 0, 0, 1, 0, v); line(-11, gy - (n ? 1 : 1.4), ts - 1.2, .2, 22, 0, 0, 1, (n ? 1.1 : 1.3) * v, (n ? .22 : .5) * v, (n ? .6 : .2) * v, .6); }
        }
        /* cables: side span up, main span down and up, side span down */
        for (i = -1; i <= 1; i += 2) for (k = 0; k < 40; k++) {
          var c0 = -SP - 90 + k * 8.75, h0 = cable(c0, SP), h1 = cable(c0 + 8.75, SP); if (Math.abs(bs + c0) > 460) continue;
          line(i * 12.6, h0, bs + c0, .16, 0, h1 - h0, 8.75, 1, .5 * v, .16 * v, .36 * v, .5); line(i * 12.6, h0, bs + c0, 1.0, 0, 0, 0, 1, 1.6 * v, 1.15 * v, .6 * v, .25);
          if (k % 2 && !port) line(i * 12.6, 1, bs + c0, .07, 0, h0 - 1, 0, 1, .46 * v, .17 * v, .4 * v, .4);
        }
      }

      /* ---------- 02 ---------- */
      /* Far down the avenue while the copy is read, a figure in the haze; we
         gain on him through the back half of the track and he is at his
         tallest, a block off, as the camera cranes up to look. He is never
         nearer than that: a hologram you can drive through is a pink blob. */
      e = env(T, 1.16, 1.42, 1.86, 1.95);
      if (e > .01) {
        A.man = e; var ms = (port ? 54 : 64) + 76 * smooth((1.86 - T) / .62), g = rm ? 1.05 : time * 1.75, sc = port ? 12.5 : 18, hd, lift = Math.abs(Math.cos(g)) * .035, mu = port ? -6.6 : -9.4;
        hd = K.heading(ms); a = K.roadP(mu, 0, ms, RA);
        M.mulTo(A.mm, m4.tr(A.mm, a[0], a[1] + (lift - .02) * sc, a[2]), m4.ry(MS, hd + (port ? -.10 : -.18))); M.mulTo(A.mm, A.mm, m4.sc(MS, sc, sc, sc));
        /* stance, then each leg and its shin, each arm and its forearm.
           Forward is -z: a positive turn about x swings the foot forward */
        var L = Math.sin(g) * .46, mb = A.mb;
        pivot(mb[0], .0, 0, -.03 + .012 * Math.sin(g * 2));
        pivot(mb[1], .9, 0, L); pivot(mb[3], .9, 0, -L); pivot(mb[5], 1.42, 0, -L * .7); pivot(mb[7], 1.42, 0, L * .34);
        M.mulTo(mb[2], mb[1], pivot(mb[2], .51, 0, knee(g))); M.mulTo(mb[4], mb[3], pivot(mb[4], .51, 0, knee(g + 3.1416)));
        M.mulTo(mb[6], mb[5], pivot(mb[6], 1.19, 0, .28 + .18 * Math.max(0, -Math.sin(g)))); M.mulTo(mb[8], mb[7], pivot(mb[8], 1.19, 0, .1));
        line(mu, .4, ms, 13, 0, 0, 0, 1, .02 * e, .13 * e, .2 * e, 0); /* the projector's spill */
      }
      /* the rival. White, louder than us, and out of its depth past midnight */
      if (T > .97 && T < 2.66 && !rm || rm && T > .97 && T < 2) {
        RIV(T, rv); var js = rm ? 0 : Math.sin(time * .7) * 1.1 + Math.sin(time * .31) * .9;
        A.riv = 1; A.rs = rv[0] + js * smooth((T - 1.1) * 5); A.ru = -1.9 + (rm ? 0 : Math.sin(time * .43) * .22);
        A.rh = smooth((T - .99) / .08) * (1 - smooth((T - 2.54) / .08));
      }
      /* weather over the town we left: one stroke at a time, minutes from
         here, and only where the lens is pointing at open sky. (Down the
         avenue it was 700 m behind the towers; nobody ever saw it.) */
      e = env(T, 2.04, 2.16, 2.5, 2.62);
      if (e > .01 && !rm) {
        var P0 = 6.4, sl = Math.floor(time / P0), tt = time - sl * P0 - 1; k = tt < 0 ? 0 : Math.min(1, tt / .07) * Math.exp(-Math.max(0, tt - .07) * 3.4) * (.86 + .14 * Math.cos(tt * 21));
        a = stage(c, port ? -.3 + rnd(sl, 301) * .6 : -.5 + rnd(sl, 301) * .7) * .0174533; /* upper left of the car, wherever the operator is */
        A.bolt = e * k; A.bx = Math.sin(a); A.bz = -Math.cos(a);
        if (k > .02) {
          /* it has to burn through the same air as everything else out there */
          var LD = 720, px = Math.sin(a) * LD, pz = Math.cos(a) * LD, y0 = 285, ox = 0, bb = Math.min(1, k * 1.5) * e * Math.min(7, Math.exp(Math.pow(LD * c.fog * .62, 1.5)));
          for (i = 0; i < 11; i++) { var nx = ox + (rnd(sl * 40 + i, 302) - .5) * 36, ny = y0 - 26; line(px + ox * Math.cos(a), y0, pz - ox * Math.sin(a), 2.2 - i * .1, (nx - ox) * Math.cos(a), ny - y0, -(nx - ox) * Math.sin(a), 0, 1.5 * bb, 1.4 * bb, 2 * bb, .55);
            if (i === 4 || i === 6) { var ux = ox, uy = y0; for (k = 0; k < 4; k++) { var wx = ux + (i === 4 ? 17 : -20) * (.6 + rnd(sl * 9 + k, 303)), wy = uy - 17; line(px + ux * Math.cos(a), uy, pz - ux * Math.sin(a), 1.2, (wx - ux) * Math.cos(a), wy - uy, -(wx - ux) * Math.sin(a), 0, .7 * bb, .65 * bb, bb, .5); ux = wx; uy = wy; } }
            ox = nx; y0 = ny; }
        }
      }

      /* ---------- 03 ---------- */
      e = env(T, 2.1, 2.34, 2.585, 2.69);
      if (e > .01) {
        A.heli = 1; var out = 1 - e, sw = rm ? 4.6 : time;
        var hu = (port ? 23 : -15) + Math.sin(sw * .5) * 3.2, hs = (port ? 41 : -44) + Math.sin(sw * .37 + 1) * (port ? 2 : 5), hh = (port ? 9 : 16.5) + Math.sin(sw * .9) * .8 + out * out * 60;
        if (port) { q = ((c.D + hs - 620) % 320 + 480) % 320 - 160; hh += 6.5 * Math.exp(-q * q / 900); } /* down in the portrait frame he has to hop the overpasses */
        a = K.roadP(hu, hh, hs, A.hp); b = K.roadP(c.cu + Math.sin(sw * .8) * .8, .4, c.cs + Math.sin(sw * .6 + 2) * 1.1, A.hb);
        var face = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI, toward = K.heading(hs);
        M.mulTo(A.hm, m4.tr(A.hm, a[0], a[1], a[2]), m4.ry(MS, mix(face, port ? face : toward, .35) + Math.sin(sw * .5) * .1)); M.mulTo(A.hm, A.hm, m4.rx(MS, -.14)); M.mulTo(A.hm, A.hm, m4.rz(MS, -Math.cos(sw * .5) * .12));
        M.mulTo(A.hm, A.hm, m4.sc(MS, port ? 1.7 : 1.5, port ? 1.7 : 1.5, port ? 1.7 : 1.5));
        A.hr = rm ? .5 : time * 23;
        q = m4.pt(A.hl, A.hm, 0, -1.2, -2.2); A.sI = e * (1 - (c.tun.a || 0));
        line(q[0], q[1], -q[2], 2.4, 0, 0, 0, 0, .8 * A.sI, .85 * A.sI, 1.05 * A.sI, .1);
        q = m4.pt(V4, A.hm, 0, 2.75, 9); line(q[0], q[1], -q[2], .8, 0, 0, 0, 0, 1.2 * e * (rm ? .6 : .5 + .5 * Math.sin(time * 4)), .05, .08, .1);
        A.spot = A.sI * .62; A.su = c.cu; A.ss = c.cs;
        f = M.norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]); kd[0] = f[0]; kd[1] = f[1]; kd[2] = f[2]; k = A.sI * 1.15; kc[0] = .82 * k; kc[1] = .9 * k; kc[2] = 1.12 * k;
      }

      /* ---------- 04 ---------- */
      /* The sea is empty while the copy is read. Then, once, on the journey's
         own beat: out at 3.56, the top of the arc at 3.72 under the moon,
         back in by 3.88. The clock only lets it breathe if you stop to look.
         It has no address: it leaves the water where the operator has room
         for it, over the car, and drifts the way we are going. */
      e = env(T, 3.44, 3.54, 3.92, 3.98);
      if (e > .01) {
        var FL = 4.4; t = rm ? 2.05 : (T - 3.56) / .32 * FL + .2 * Math.sin(time * .5); A.wt = t;
        var tr = clamp(t / FL, 0, 1), wd = port ? 190 : 250, wa = stage(c, port ? -.12 : .08), wr = stage(c, port ? .16 : .30) - wa;
        dir(wa + wr * tr, 0, wd, j0); j0[0] += c.eye[0]; j0[2] += c.eye[2];
        if (t > -.2 && t < FL + .5) {
          A.whale = e; var top = port ? 30 : 70, dip = port ? 22 : 45, WY = c.sea - dip + (top + dip) * 4 * tr * (1 - tr), pitch = mix(1.18, -1.0, smooth(tr * 1.02)), W2 = port ? 44 : 102;
          j0[1] = WY; M.mulTo(A.wm, m4.tr(A.wm, j0[0], WY, j0[2]), m4.ry(MS, (-wa - 64) * .0174533)); M.mulTo(A.wm, A.wm, m4.rx(MS, pitch)); M.mulTo(A.wm, A.wm, m4.rz(MS, -.55 * smooth(tr * 1.6))); M.mulTo(A.wm, A.wm, m4.sc(MS, W2, W2, W2)); A.wb = mix(-1.5, 1.7, smooth(tr * 1.1));
          line(j0[0], WY, -j0[2], 30, 0, 0, 0, 0, .008 * e, .05 * e, .085 * e, 0);
        }
        /* out, and back in: the sea answers twice */
        A.splash = e; A.s1 = t - .75; A.s2 = t - FL * .86; dir(wa, 0, wd, j0); A.p1[0] = j0[0] + c.eye[0]; A.p1[1] = c.sea; A.p1[2] = j0[2] + c.eye[2]; dir(wa + wr, 0, wd, j0); A.p2[0] = j0[0] + c.eye[0]; A.p2[1] = c.sea; A.p2[2] = j0[2] + c.eye[2];
        ring(A.s1, A.p1, .7, e, c.sea); ring(A.s2, A.p2, 1, e, c.sea);
      }
      e = env(T, 2.95, 3.14, 3.92, 4.2); A.lh = e;
      if (e > .01) {
        a = K.lhAz(T, port); A.lp[0] = Math.sin(a) * 250; A.lp[1] = c.sea + 25.5; A.lp[2] = -Math.cos(a) * 250;
        A.lth = rm ? 2.2 : time * .42 + T * 9; A.beams = e; /* the journey turns the lamp too: it finds you as you pass, not when the clock says */
        /* th runs in (x, ahead). How squarely is a beam looking at the car? */
        for (k = 0; k < 2; k++) { var th = A.lth + k * Math.PI, co = Math.cos(th) * -Math.sin(a) + Math.sin(th) * -Math.cos(a); if (co > .5) { b = e * Math.pow(co, 140); if (b > .01) { kd[0] = Math.sin(a) * .97; kd[1] = .24; kd[2] = -Math.cos(a) * .97; kc[0] = 1.7 * b; kc[1] = 1.45 * b; kc[2] = 1.05 * b; line(A.lp[0], A.lp[1], -A.lp[2], 14, 0, 0, 0, 0, .8 * b, .68 * b, .5 * b, 0); } } }
      }

      /* ---------- 05 ---------- */
      /* the valley closes over the copy and opens again on the stars: rolled
         by the time the card has been read, flat again for the sunrise */
      A.fold = env(T, 4.20, 4.50, 4.62, 4.86);
      e = env(T, 4.42, 4.54, 4.72, 4.86); /* paint → wire → paint, nose first both ways */
      A.wire = e;
      /* drawn as the sky comes back, the hands meet at 4.88, and it is gone
         before the last headline needs the sky */
      e = env(T, 4.66, 4.78, 4.99, 5.09);
      if (e > .01) shake(clamp((T - 4.66) / .22, 0, 1), e, port, time, rm);

      /* ---------- 06 ---------- */
      /* one line of birds, low across the top of the disc while it waits:
         the sky above them is left to the last headline */
      e = env(T, 5.0, 5.12, 5.6, 5.74);
      if (e > .01) {
        A.bird = e; t = rm ? .5 : (T - 5.0) / .74 + .01 * Math.sin(time * .4);
        dir(mix(-24, 24, t) * (port ? .5 : 1), (port ? 11 : 12) + Math.sin(t * 3.14) * 1.5, port ? 175 : 128, j0); A.bc[0] = c.eye[0] + j0[0]; A.bc[1] = c.eye[1] + j0[1]; A.bc[2] = c.eye[2] + j0[2];
      }
      /* the finale is the one place the extras are the picture: a machine
         that had to shed them still gets its rays and a thinner fall of
         petals, and gets all of it back when the governor lets go (c.lx) */
      var fin = .5 + .5 * c.lx;
      A.petal = smooth((T - 5.1) / .4) * (.4 + .6 * c.lx);
      /* held back while the headline is up, let go for the swell */
      A.rays = smooth((T - 4.86) / .4) * (.5 + .5 * smooth((T - 5.54) / .2)) * (1 - smooth((T - 5.8) / .18)) * fin; A.flare = smooth((T - 4.86) / .4) * (1 - smooth((T - 5.6) / .25)) * fin;
    }

    /* TWO STRANGERS, one bright star where the hands meet: the Caller, hat and
       case, and whoever he was calling. Drawn in the order you would draw it,
       on a dome 700 m out. Each stroke is x, y, x, y… facing right, in figure
       units from the hands; a star sits on every other joint. */
    var FIG = [[
      [-.69, 1.12, -.61, 1.11, -.61, 1.22, -.55, 1.25, -.50, 1.225, -.45, 1.235, -.42, 1.10, -.34, 1.075, -.69, 1.12],
      [-.43, 1.09, -.42, 1.03, -.46, .98, -.48, .93],
      [-.59, 1.09, -.58, .98, -.70, .91, -.76, .70, -.73, .50],
      [-.83, .50, -.62, .50, -.62, .33, -.83, .33, -.83, .50],
      [-.65, .74, -.69, .42, -.72, .20, -.34, .20, -.39, .50, -.38, .72],
      [-.48, .93, -.41, .88, -.22, .78, 0, .72], [-.38, .72, -.21, .69, 0, .66],
      [-.63, .20, -.64, 0, -.54, 0, -.53, .20], [-.48, .20, -.45, 0, -.35, 0, -.39, .20]
    ], [
      /* whoever he was calling: bare head, a long coat with the collar up, a
         scarf the wind has hold of. Two strangers, not a door sign. */
      [-.60, 1.00, -.625, 1.08, -.585, 1.165, -.51, 1.185, -.45, 1.15, -.425, 1.07, -.455, .995, -.52, .965, -.60, 1.00],
      [-.57, .975, -.72, 1.00, -.84, .955, -.90, .985],
      [-.555, .955, -.565, .915, -.665, .875, -.705, .70, -.685, .50],
      [-.635, .865, -.665, .50, -.685, .22, -.375, .22, -.41, .50, -.40, .74],
      [-.49, .925, -.42, .87, -.22, .77, 0, .72], [-.40, .74, -.21, .69, 0, .66],
      [-.61, .22, -.60, 0, -.50, 0, -.525, .22], [-.47, .22, -.44, 0, -.34, 0, -.39, .22]
    ]], FA = [0, 0, 0], FB = [0, 0, 0], sAz = 0, sEl = 0, sSc = 1, sE = 0;
    function at(x, y, out) { dir(sAz + x * sSc, sEl + y * sSc * .86, 700, out); }
    function star(x, y, r, g) { var a = FA, e = sE; at(x, y, a); line(a[0], a[1], -a[2], r * 3, 0, 0, 0, 0, .20 * g * e, .17 * g * e, .22 * g * e, 0); line(a[0], a[1], -a[2], r, 0, 0, 0, 0, 1.5 * g * e, 1.45 * g * e, 1.6 * g * e, .4); }
    function shake(p, e, port, time, rm) {
      var a = FA, b = FB, i, j, k, f, q, w = port ? 1.35 : 1.5;
      sAz = port ? 0 : 1; sEl = port ? 6.5 : 8.4; sSc = port ? 8.6 : 13.5; sE = e;
      for (f = 0; f < 2; f++) {
        k = f ? -1 : 1;
        for (i = 0; i < FIG[f].length; i++) {
          var s = FIG[f][i], n = s.length / 2 - 1, d = clamp(p * (FIG[f].length + 2) - i, 0, 1) * n;
          for (j = 0; j < n && d > j; j++) {
            q = Math.min(1, d - j); at(s[j * 2] * k, s[j * 2 + 1], a); at(mix(s[j * 2], s[j * 2 + 2], q) * k, mix(s[j * 2 + 1], s[j * 2 + 3], q), b);
            line(a[0], a[1], -a[2], w, b[0] - a[0], b[1] - a[1], -(b[2] - a[2]), 0, (f ? 1.5 : .75) * e, (f ? 1.1 : 1.45) * e, 1.55 * e, .7);
            if (!(j & 1)) star(s[j * 2] * k, s[j * 2 + 1], 2.6, 1);
          }
        }
        /* a little nebula in the coat, so it is a person and not a diagram */
        q = smooth(p * 1.5 - .5) * e * .16; at(-.54 * k, .80, a); at(-.54 * k, .36, b); line(a[0], a[1], -a[2], port ? 26 : 36, b[0] - a[0], b[1] - a[1], -(b[2] - a[2]), 0, (f ? .9 : .2) * q, .35 * q, q, 0);
      }
      /* the handshake is the brightest star in the sky, with the long cross a lens gives one */
      k = smooth((p - .8) * 5) * (rm ? 1 : .9 + .1 * Math.sin(time * 3)); if (k > 0) { star(0, .69, 10, 1.8 * k); at(0, .69, a); line(a[0], a[1], -a[2], 30, 0, 0, 0, 0, .22 * k * e, .2 * k * e, .3 * k * e, 0); line(a[0] - 90, a[1], -a[2], 1.5, 180, 0, 0, 0, 1.0 * k * e, .8 * k * e, 1.1 * k * e, .1); line(a[0], a[1] - 46, -a[2], 1.5, 0, 92, 0, 0, 1.0 * k * e, .8 * k * e, 1.1 * k * e, .1); }
    }

    /* ---------- passes ---------- */
    var FLIP = M.scale(1, -1, 1);
    function body(c, mesh, mo, kind, col, em, bend, list, mir, rim) {
      c.common(P.mdl, mir);
      if (mir < 0) { M.mulTo(MF, m4.tr(MF, 0, 2 * (kind ? c.sea : 0), 0), FLIP); M.mulTo(MF, MF, mo); }
      UMDL.uMo = mir < 0 ? MF : mo; UMDL.uBend = bend || 0; UMDL.uKind = kind; UMDL.uCol = col; UMDL.uEm = em; UMDL.uKey = A.key; UMDL.uKeyC = A.keyC; UMDL.uRim = rim || WC;
      P.mdl.set(UMDL);
      setBones(list); gl.uniformMatrix4fv(P.mdl.u('uB'), false, bones); mesh.draw();
    }
    var JC = [.13, .10, .19], JE = [3.4, 2.2, 1.7], HC = [.10, .07, .16], HE = [2.2, 2.4, 2.8], WC = [0, 0, 0], JR = [.16, .05, .09], HR = [.95, .42, .1];
    /* uniform blocks, one per program, refilled for each draw */
    var UMDL = { uMo: MF, uBend: 0, uTear: 0, uKind: 0, uCol: WC, uEm: WC, uKey: WC, uKeyC: WC, uRim: WC };
    var UHOL = { uVP: MF, uMo: MF, uCam: WC, uBend: 0, uTear: 0, uTime: 0, uCol: [.1, .92, 1], uEm: [1, .12, .82], uA: 0, uBeat: 0, uH: 0 };
    var UBEM = { uVP: MF, uCam: WC, uP0: [0, 0, 0, 0], uP1: [0, 0, 0, 0], uCol: null, uTime: 0, uEnd: 0 }, UPRT = { uPx: null, uFl: 0, uQ0: [0, 0, 0, 0], uQ1: [0, 0, 0, 0] };
    var UBRD = { uC: A.bc, uDir: A.bd, uSz: 0, uA: 0 }, UOVL = { uC: null, uAsp: 1, uTime: 0, uK: [0, 0, 0, 0] }, BQ = [0, 0, 0], BCOL = [0, 0, 0, 0], LCOL = [1, .86, .62, 0];
    function solids(c, mir) {
      if (A.jet > .3 && (mir > 0 || A.jt < 3)) body(c, E.jet, A.jm, 0, JC, JE, 0, null, mir, JR);
      if (A.heli) { m4.ry(HBN[1], A.hr); M.mulTo(HBN[2], m4.tr(HBN[2], 0, 1.1, 8.3), m4.rx(MS, A.hr * 1.7)); body(c, E.heli, A.hm, 0, HC, HE, 0, HBN, mir, HR); }
      if (A.whale) body(c, E.whale, A.wm, 1, WC, WC, A.wb, null, mir);
    }
    function holo(c, mir) {
      if (!A.man) return;
      var p = P.hol;
      UHOL.uVP = c.vp; UHOL.uMo = mir < 0 ? M.mulTo(MF, FLIP, A.mm) : A.mm; UHOL.uCam = c.eye; UHOL.uTear = c.rm ? 0 : 1.1; UHOL.uTime = c.time; UHOL.uA = A.man * (mir < 0 ? .8 : 1); UHOL.uBeat = c.beat; UHOL.uH = (mir < 0 ? -1 : 1) * 40;
      p.use().set(UHOL);
      setBones(A.mb); gl.uniformMatrix4fv(p.u('uB'), false, bones);
      /* first its depth, so you never see his far leg through his coat */
      gl.depthMask(true); gl.colorMask(false, false, false, false); E.man.draw(); gl.colorMask(true, true, true, true); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); E.man.draw(); gl.blendFunc(gl.ONE, gl.ONE);
    }
    function beam(c, a, ra, b, rb, col, end) { var p0 = UBEM.uP0, p1 = UBEM.uP1; p0[0] = a[0]; p0[1] = a[1]; p0[2] = a[2]; p0[3] = ra; p1[0] = b[0]; p1[1] = b[1]; p1[2] = b[2]; p1[3] = rb; UBEM.uVP = c.vp; UBEM.uCam = c.eye; UBEM.uCol = col; UBEM.uTime = c.time % 600; UBEM.uEnd = end; P.bem.use().set(UBEM); E.beam.draw(); }
    /* q0: x, y, z, w of the first vector; q1x: the first of the second, whose rest is nought */
    function parts(c, mode, n, x, y, z, w, q1x) { var q = UPRT.uQ0; q[0] = x; q[1] = y; q[2] = z; q[3] = w; UPRT.uQ1[0] = q1x; UPRT.uPx = c.px; UPRT.uFl = c.fl; c.common(P.prt, 1); P.prt.i('uMode', mode).set(UPRT); E.prt.draw(undefined, n); }
    /* additive, depth tested, depth writes off; world3d has set the state */
    function glow(c) {
      var i, n = E.n >> (c.lux > 0 ? 0 : 1);
      /* a phone sees him over the barrier: the shaft crosses walls and piers
         there, and a depth test would cut a hard bowl out of it */
      if (A.heli && A.sI > .01) { if (c.port) gl.disable(gl.DEPTH_TEST); var h = A.hl, b = A.hb; BQ[0] = h[0] + (b[0] - h[0]) * 1.04; BQ[1] = h[1] + (b[1] - h[1]) * 1.04; BQ[2] = h[2] + (b[2] - h[2]) * 1.04; BCOL[0] = .6; BCOL[1] = .72; BCOL[2] = 1.05; BCOL[3] = (c.port ? .52 : .40) * A.sI; beam(c, h, .25, BQ, 3.1, BCOL, c.port ? 1.1 : .35); if (c.port) gl.enable(gl.DEPTH_TEST); }
      if (A.beams > .01) for (i = 0; i < 2; i++) { var th = A.lth + i * Math.PI, L = 330; BQ[0] = A.lp[0] + Math.cos(th) * L; BQ[1] = A.lp[1] - 5; BQ[2] = A.lp[2] - Math.sin(th) * L; LCOL[3] = .34 * A.beams; beam(c, A.lp, 1.2, BQ, 30, LCOL, 1.3); }
      if (A.splash > .01) { if (A.s1 > 0 && A.s1 < 4) parts(c, 1, n, A.p1[0], A.p1[1], A.p1[2], A.s1, A.splash * .7); if (A.s2 > 0 && A.s2 < 5) parts(c, 1, n, A.p2[0], A.p2[1], A.p2[2], A.s2, A.splash); }
      var wet = env(c.T, .92, 1.12, 1.86, 2.06), sp = clamp(c.sp / 70, .3, 1.5); if (wet > .02 && c.lux > 0 && !c.rm) { parts(c, 0, Math.min(n, 220), c.cu, c.cs, sp, 0, 0); }
      if (A.petal > .01) parts(c, 2, n, 0, 0, 0, 0, A.petal);
      if (A.bird > .02) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); c.common(P.brd, 1); UBRD.uSz = c.port ? 2.5 : 2.3; UBRD.uA = A.bird; P.brd.set(UBRD); E.brd.draw(undefined, c.lux > 0 ? 27 : 15); gl.blendFunc(gl.ONE, gl.ONE); }
    }
    /* over everything, no depth. sun: its centre in NDC */
    function over(c, sunNdc) {
      var rays = A.rays * .8, fl = A.flare;
      if (rays > .01 || fl > .01 || c.tb > .01) { gl.blendFunc(gl.ONE, gl.ONE); var k = UOVL.uK; k[0] = rays; k[1] = fl; k[2] = c.tb; k[3] = c.port ? .3 : -.12; UOVL.uC = sunNdc; UOVL.uAsp = c.asp; UOVL.uTime = c.time % 600; P.ovl.use().set(UOVL); GL.quad(gl); }
    }

    return {
      cue: A, build: build, dress: dress, solids: solids, holo: holo, glow: glow, over: over, S: S,
      PROGS: [['mdl', S.mdlV, S.mdlF], ['hol', S.mdlV, S.holF], ['bem', S.bemV, S.bemF], ['prt', S.prtV, S.prtF], ['brd', S.brdV, S.brdF], ['ovl', GL.QUAD_VS, S.ovlF]]
    };
  };
})();
