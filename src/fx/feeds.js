/* ============================================================
   LIVE BROADCASTS — the six CH 04 monitors become working CRTs.
   One hidden WebGL2 context renders every feed; each card owns a
   cheap 2D canvas that the finished tile is copied into, because
   browsers cap live GL contexts and six of them would evict the
   world behind the page. Tuning in moves that same GL canvas into
   a <dialog>, so the fullscreen picture is the card's own signal
   carrying on, not a second copy starting over.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI || {}, GL = ACI.GL;
  var wall = document.querySelector('#channels .monitors');
  if (!wall || !ACI.addTask) return;
  var cards = [].slice.call(wall.querySelectorAll('.monitor'));
  if (cards.length !== 6) return;
  var root = document.documentElement;
  var rm = function () { return ACI.rm(); };

  /* ---------- shaders ---------- */
  /* Every scene implements scene(p, q): p has y in -1..1 and square pixels,
     q is the same point in -1..1 on both axes. main() below owns the tube:
     curvature, tuning static, the dark rounded edge. */
  var COMMON = [
    'in vec2 v;out vec4 o;',
    'uniform float T,asp,St,Big,Lift,Px;uniform vec2 M;uniform vec4 A;uniform sampler2D N;',
    /* hash2 correlates over large frame offsets: static woven from it looks
       like a curtain, so snow gets its own hash */
    'float sn(vec2 p){p=fract(mod(p,1024.)*vec2(.1031,.11369));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.13);}',
    'mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}',
    'float sg(vec2 p,vec2 a,vec2 b){vec2 e=b-a,w=p-a;return length(w-e*clamp(dot(w,e)/dot(e,e),0.,1.));}',
    /* hairline that stays ~1.4 device px whatever the tile size */
    'float ln(float d,float w){return smoothstep(Px*(w+1.),Px*max(w-1.,0.),d);}',
    'float dia(vec2 p){p=abs(p);return (p.x+p.y)*.7071;}',
    'float star(vec3 d){vec3 a=abs(d);vec2 u=a.x>a.y&&a.x>a.z?d.yz/a.x:a.y>a.z?d.xz/a.y:d.xy/a.z;u*=26.;vec2 i=floor(u),f=fract(u)-.5;float h=hash2(i+a.xy*0.+7.);vec2 j=vec2(fract(h*91.),fract(h*57.))-.5;return smoothstep(.86,1.,h)*smoothstep(.11,.0,length(f-j*.7))*(.65+.35*sin(T*1.7+h*90.));}',
    ''
  ].join('\n');
  var MAIN = [
    '',
    'void main(){',
    'vec2 c=v*2.-1.;vec2 q=c*(1.+vec2(c.y*c.y,c.x*c.x)*vec2(.035,.045));',
    'float tr=St*St*(vnoise(vec2(q.y*9.,T*19.))-.5)*.9;q.x+=tr;',
    'vec2 p=vec2(q.x*asp,q.y-Lift);',
    'vec3 k=scene(p,q);',
    /* Tuning static sits around mid violet-grey, never white: this may fill
       a whole monitor and must stay well under a general flash. */
    'float n=sn(floor(vec2(q.x*asp,q.y)*vec2(120.,150.))+floor(T*30.)*vec2(13.,29.)+512.);',
    'float b=vnoise(vec2(q.y*14.,T*11.));',
    'vec3 s=mix(vec3(.10,.03,.22),vec3(.52,.46,.68),n*n)*(.55+.6*b);',
    'k=mix(k,s,clamp(St,0.,1.)*(.55+.45*St));',
    'vec2 e=smoothstep(vec2(1.),vec2(.955,.94),abs(q));k*=e.x*e.y;',
    'o=vec4(max(k,0.),1.);}'
  ].join('\n');

  var S = [];

  /* FQ 01: a small plane at dawn, always turning toward the next waypoint. */
  S[0] = [
    'const vec3 SUN=vec3(.10,.075,.992);',
    'float path(float z){return sin(z*.11)*1.9+sin(z*.047+1.)*2.6;}',
    /* The noise tile is baked (channel r rolling, g ridged): one or two
       fetches per march step instead of an fbm keeps phones in budget. */
    'float terr(vec2 p){float d=abs(p.x-path(p.y));float g=smoothstep(.35,5.2,d);',
    'float a=texture(N,p*.0205).g,b=texture(N,p.yx*.071+.31).g;return g*(a*a*4.6+b*.75)+b*.16-.17+g*.12;}',
    'vec3 sky(vec3 d){float y=max(d.y,0.),s=max(dot(d,SUN),0.);',
    'vec3 c=mix(vec3(.84,.19,.36),vec3(.56,.045,.53),smoothstep(0.,.11,y));',
    'c=mix(c,vec3(.21,.03,.47),smoothstep(.07,.28,y));c=mix(c,vec3(.040,.010,.17),smoothstep(.22,.66,y));',
    'float cl=texture(N,d.xz/(y+.13)*vec2(.018,.045)+vec2(T*.0012,0.)).r;cl=smoothstep(.5,.82,cl)*smoothstep(.015,.14,y)*smoothstep(.75,.2,y);',
    'c=mix(c,vec3(.92,.22,.44)+vec3(.30,.20,.0)*pow(s,12.),cl*.60);',
    'c+=vec3(.9,.24,.16)*pow(s,26.)*.30+vec3(1.,.50,.14)*pow(s,190.)*.45;float ds=smoothstep(.99650,.99668,s);float bd=smoothstep(.0,.0035,abs(fract((d.y-.02)*46.)-.5)*.0217-.0035*smoothstep(.13,.02,d.y));c=mix(c,mix(vec3(1.,.22,.44),vec3(1.25,.86,.30),smoothstep(.01,.13,d.y)),ds*mix(.25,1.,bd));',
    'return c+star(d)*smoothstep(.3,.7,y);}',
    'float march(vec3 ro,vec3 rd,int n,float t){for(int i=0;i<72;i++){if(i>=n)break;vec3 p=ro+rd*t;float h=p.y-max(terr(p.xz),0.);if(h<.0016*t)return t;if(t>42.||p.y>5.6)break;t+=max(h*.46,.004*t);}return -1.;}',
    'vec3 scene(vec2 p,vec2 q){',
    'float z=T*1.15,x=path(z);vec3 ro=vec3(x,1.0+.12*sin(T*.31),z);',
    'float x2=path(z+4.2);vec3 w=normalize(vec3(x2-x+M.x*1.5,-.10+M.y*.55,4.2));',
    'float rl=-(path(z+4.)-2.*path(z+2.)+x)*.42-M.x*.16;',
    'vec2 r=rot(rl)*p;vec3 u=normalize(cross(vec3(0,1,0),w)),vv=cross(w,u);',
    'vec3 rd=normalize(r.x*u+r.y*vv+1.55*w);',
    'vec3 bg=sky(rd),c=bg;float t=march(ro,rd,72,.25);',
    'if(t>0.){vec3 P=ro+rd*t;float h=terr(P.xz);vec3 fogc=sky(normalize(vec3(rd.x,.012,rd.z)));',
    'if(h<=.004){float rp=(texture(N,P.xz*.35+T*.02).r-.5)*.10+(texture(N,P.zx*1.3-T*.03).r-.5)*.07;',
    'vec3 n=normalize(vec3(rp,1.,rp*.7)),rr=reflect(rd,n);rr.y=abs(rr.y);c=sky(rr)*vec3(.80,.72,.92);',
    /* mirrored ridgelines sell the water; a dozen coarse steps are plenty */
    'float t2=march(P+vec3(0.,.02,0.),rr,14,.15);if(t2>0.)c=mix(vec3(.13,.02,.27),fogc*.7,1.-exp(-t2*.07));',
    'c+=vec3(1.,.5,.25)*pow(max(dot(rr,SUN),0.),420.)*.8;',
    '}else{float e=.05+.012*t;float hx=terr(P.xz+vec2(e,0.)),hz=terr(P.xz+vec2(0.,e));vec3 n=normalize(vec3(h-hx,e,h-hz));',
    'float d=max(dot(n,normalize(SUN+vec3(.35,.25,-.2))),0.),rim=pow(1.-max(dot(n,-rd),0.),3.);',
    'c=vec3(.085,.02,.21)+vec3(.22,.05,.42)*(.4+.6*n.y)*.7+vec3(1.,.22,.44)*d*d*.8+vec3(1.,.28,.55)*rim*.40;',
    /* survey lines painted on the land: altitude rings, thinning with range */
    'float g=abs(fract(h*5.)-.5)*.2*max(n.y,.25);c+=vec3(1.,.15,.85)*smoothstep(.0035*t+.004,0.,g)*exp(-t*.13)*1.1;}',
    'float f=1.-exp(-t*t*.0035);f=max(f,(1.-exp(-t*.16))*exp(-max(P.y,0.)*2.4)*.75);c=mix(c,fogc*1.02,f);}',
    'c+=vec3(1.,.30,.35)*pow(max(dot(rd,SUN),0.),30.)*.10*(1.+A.x);',
    /* HUD lives in glass space; the ladder rolls against the airframe */
    'vec3 H=vec3(.35,1.,.95),K=vec3(1.,.82,.25);float a=0.;',
    'float pit=-dot(vec3(0,1,0),w)*1.55;vec2 l=vec2(r.x,r.y-pit);',
    'float ax=abs(l.x);a+=ln(abs(l.y),.9)*step(.16,ax)*step(ax,.62);',
    'for(int i=1;i<3;i++){float yy=float(i)*.24;float dd=abs(abs(l.y)-yy);a+=ln(dd,.8)*step(.15,ax)*step(ax,.34)*step(.5,fract(l.x*22.)+step(0.,l.y))*.6;a+=ln(abs(ax-.34),.8)*step(abs(abs(l.y)-yy+.02),.02)*.6;}',
    'a+=ln(min(sg(vec2(abs(p.x),p.y),vec2(.05,0.),vec2(.11,0.)),abs(length(p)-.022)),1.1);',
    'float hd=x2-x;float hy=.80-Lift*.62;float tx=p.x*9.+hd*6.;float tk=abs(fract(tx)-.5);a+=smoothstep(.5-Px*9.*1.6,.5-Px*2.,tk)*step(abs(p.x),.52)*step(abs(p.y-hy),mod(floor(tx+.5),5.)<.5?.035:.018)*.8;',
    'a+=ln(dia(p-vec2(0.,hy-.06)),3.);',
    'if(Big>.5){vec2 s=vec2(abs(p.x)-.95,p.y);float ty=s.y*12.+(p.x>0.?ro.y*22.:T*.9);float b=abs(fract(ty)-.5);a+=smoothstep(.5-Px*12.*1.6,.5-Px*2.,b)*step(abs(s.y),.42)*step(0.,s.x)*step(s.x,mod(floor(ty+.5),5.)<.5?.06:.03)*.8;a+=ln(abs(s.x),.8)*step(abs(s.y),.42)*.8;}',
    'c=c*(1.-a*.25)+H*a*.62;',
    'float g0=floor(z/11.)+1.;for(int i=0;i<3;i++){float zi=(g0+float(i))*11.;vec3 W=vec3(path(zi),.95,zi)-ro;float dz=dot(W,w);if(dz<.3)continue;',
    'vec2 s=vec2(dot(W,u),dot(W,vv))/dz*1.55;vec2 b=vec2(dot(W-vec3(0,1.,0),u),dot(W-vec3(0,1.,0),vv))/dz*1.55;',
    'float sz=.42/dz+.028;float f=smoothstep(.4,2.,dz)*smoothstep(34.,20.,dz);float dd=dia(r-s);',
    'float m=ln(abs(dd-sz),1.4)+ln(abs(dd-sz*.55),.8)*.6+ln(sg(r,s-vec2(0.,sz*1.41),b),.9)*.55;',
    'float gl=exp(-abs(dd-sz)*26.)*.35+exp(-sg(r,s,b)*40.)*.22;c+=(m*1.15+gl*(1.+A.w))*mix(K,vec3(1.,.2,.8),float(i)*.42)*f;}',
    /* cowling and prop shimmer: just enough airframe to be inside something */
    'if(Big>.5){float an=atan(p.y+1.35,p.x),rr=length(p+vec2(0.,1.35));float pr=.5+.5*sin(an*3.+T*37.);c+=vec3(.5,.25,.4)*pr*.035*smoothstep(1.55,1.3,rr);',
    'float cw=length(vec2(p.x*.62,p.y+1.62))-.78;c=mix(c,mix(vec3(.03,.008,.085),vec3(.9,.25,.45),smoothstep(-.035,0.,cw)*.55),smoothstep(Px*2.,-Px*2.,cw));}',
    'return c;}'
  ].join('\n');

  /* FQ 02: two sides of a deal travelling down one hall to the same point. */
  S[1] = [
    /* columns are infinite in y, so the march is 2D and the floor/ceiling
       are plane tests: a cathedral for the price of a corridor */
    'float cel(vec2 p,out vec2 id,out vec2 l){id.y=floor(p.y/2.6);l.y=(fract(p.y/2.6)-.5)*2.6;float ax=abs(p.x)-2.15;float n=clamp(floor(ax/2.3+.5),0.,3.);id.x=(n+1.)*sign(p.x);l.x=ax-n*2.3;vec2 d=abs(l)-.36;return length(max(d,0.))+min(max(d.x,d.y),0.);}',
    'vec3 hall(vec3 ro,vec3 rd,int n,out float th){vec2 id,l;float t=.05;float hit=0.;',
    'float tp=rd.y<0.?(-1.-ro.y)/rd.y:(3.1-ro.y)/max(rd.y,1e-4);tp=min(tp,40.);float sc=length(rd.xz);',
    'for(int i=0;i<56;i++){if(i>=n)break;float d=cel(ro.xz+rd.xz*t,id,l);if(d<.003){hit=1.;break;}t+=d/sc*.96;if(t>tp)break;}',
    'th=min(t,tp);vec3 fog=mix(vec3(.12,.02,.27),vec3(.42,.05,.5),exp(-abs(rd.y)*5.)*exp(-abs(rd.x)*2.));',
    'if(hit<.5||t>=tp)return fog;vec3 P=ro+rd*t;bool sx=abs(l.x)>abs(l.y);float u=sx?l.y:l.x;',
    'vec3 side=id.x<0.?vec3(1.,.05,.85):vec3(.0,.80,1.);float hh=hash2(id+3.);',
    'float lod=1./(1.+t*t*.012);vec2 g=vec2(u*18.+20.,P.y*12.-(hh-.35)*T*4.);vec2 gi=floor(g),gf=fract(g);',
    'float r=hash2(gi+id*17.),rw=hash2(vec2(gi.y,id.y*7.+id.x));',
    'vec2 bt=floor(gf*vec2(3.,5.));float px=step(.45,hash2(bt+gi*5.+floor(T*2.+r*9.)*step(.8,r)))*step(.08,gf.x)*step(gf.y,.86);',
    'float on=step(.30,r)*step(.25,rw);vec3 tc=mix(side,vec3(1.,.82,.35),step(.88,rw));',
    'vec3 c=vec3(.035,.008,.09)+side*.035;c+=tc*on*mix(.36,px,lod)*(.35+1.1*step(.93,r)+rw*.45)*(1.+A.y*.8);',
    'c+=side*(exp(-(.36-abs(u))*38.)*1.5+exp(-(.36-abs(u))*9.)*.12);',
    'c*=sx?1.:.62;return mix(fog,c,exp(-t*.085));}',
    'float rs(vec3 ro,vec3 rd,vec3 a,vec3 b,out float s){vec3 e=b-a,w=ro-a;float be=dot(rd,e),ee=dot(e,e)+1e-5,d=dot(rd,w),f=dot(e,w);s=clamp((f-be*d)/max(ee-be*be,1e-4),0.,1.);vec3 k=w-e*s;return length(k-rd*dot(rd,k));}',
    'vec3 deal(vec3 ro,vec3 rd,float zc,float tm){vec3 C=vec3(0.,.42,zc),c=vec3(0.);float arr=0.;',
    'for(int i=0;i<14;i++){float f=float(i),h=hash(f*7.31),sd=mod(f,2.)<.5?-1.:1.;float ph=fract(T*(.17+h*.05)+h*5.);float e=ph*ph*(3.-2.*ph);float e0=max(ph-.055,0.);e0=e0*e0*(3.-2.*e0);',
    'vec3 a=vec3(sd*2.0,-.75+h*2.7,zc-3.4+hash(f*3.7)*6.4);vec3 mid=vec3(sd*.9,a.y*.4+.5,mix(a.z,zc,.6));',
    'vec3 p1=mix(mix(a,mid,e),mix(mid,C,e),e),p0=mix(mix(a,mid,e0),mix(mid,C,e0),e0);',
    'float s,d=rs(ro,rd,p0,p1,s);float dz=dot(p1-ro,rd);if(dz>.3&&dz<tm)c+=mix(sd<0.?vec3(1.,.1,.8):vec3(.05,.8,1.),vec3(1.),s*s*.35)*(.0021/(d*d+.00034))*(.12+s*s)*smoothstep(0.,.12,ph)*min(1.,2.2/dz);arr+=smoothstep(.93,1.,ph);}',
    'float t=(zc-ro.z)/rd.z;if(t>0.&&t<tm+.5){vec2 q=(ro+rd*t).xy-C.xy;float r=length(q),an=atan(q.y,q.x);',
    'vec3 rc=mix(vec3(1.,.08,.8),vec3(.05,.8,1.),smoothstep(-.7,.7,q.x));float w=Px*t*.6;',
    'c+=rc*(.0095/(abs(r-.86)+.004+w)+.0045/(abs(r-.98)+.004)*step(.35,fract(an*3.8197+T*.12)));',
    'c+=rc*.0055/(abs(r-.70)+.005)*step(.55,fract(an*1.9099-T*.2));',
    'c+=rc*smoothstep(.02,.0,abs(r-.92))*step(.7,fract(an*11.46))*.9;',
    'c+=mix(rc,vec3(1.,.86,1.),.55)*(.030+.012*min(arr,2.)+.02*A.w)/(r*r*2.4+.028);}return c;}',
    'vec3 scene(vec2 p,vec2 q){float z=T*.75;vec3 ro=vec3(sin(T*.13)*.45+M.x*.8,.25+M.y*.45,z);float zc=z+4.9;',
    'vec3 w=normalize(vec3(-ro.x*.55,.42-ro.y*.6-.17,4.9));vec3 u=normalize(cross(vec3(0,1,0),w)),vv=cross(w,u);p=rot(sin(T*.09)*.05)*p;vec3 rd=normalize(p.x*u+p.y*vv+1.25*w);',
    'float th;vec3 c=hall(ro,rd,56,th);',
    'float tf=rd.y<0.?(-1.-ro.y)/rd.y:1e3;if(tf<=th+.001&&tf<40.){vec3 P=ro+rd*tf;vec3 n=normalize(vec3((texture(N,P.xz*.5).r-.5)*.05,1.,0.));vec3 rr=reflect(rd,n);float t2;',
    'vec3 rf=hall(P+vec3(0.,.01,0.),rr,30,t2)+deal(P,rr,zc,t2)*.8;float fr=.30+.55*pow(1.-max(-rd.y,0.),4.);',
    'vec3 f=vec3(.03,.006,.08);vec2 g=abs(fract(vec2(P.x*1.0,P.z*.7692))-.5);vec2 gw=vec2(.012,.012)+tf*Px*vec2(.7,2.2);vec2 gl=smoothstep(.5-gw,vec2(.5),g);',
    'f+=mix(vec3(1.,.05,.8),vec3(.0,.7,1.),smoothstep(-1.4,1.4,P.x))*(gl.x+gl.y*.6)*.55*exp(-tf*.10);',
    'f+=vec3(1.,.45,.95)*.05/(abs(P.x)+.05)*.35;c=mix(f+rf*fr,vec3(.42,.05,.5),1.-exp(-tf*.075));}',
    'if(rd.y>0.&&th>=(3.1-ro.y)/rd.y-.01){float tc=(3.1-ro.y)/rd.y;vec3 P=ro+rd*tc;float s=exp(-abs(abs(P.x)-1.05)*16.)*step(.25,fract(P.z*.385));c+=vec3(.8,.35,1.)*s*exp(-tc*.06)*.9;}',
    'c+=deal(ro,rd,zc,th);return c;}'
  ].join('\n');

  /* FQ 03: it never clears the limb. That is the whole premise. */
  S[2] = [
    'vec4 ring(vec3 P,vec3 S,vec3 rd){float r=length(P);if(r<1.42||r>2.75)return vec4(0.);',
    'float b=texture(N,vec2(r*.47,.13)).r*.55+texture(N,vec2(r*1.9,.61)).g*.6;float fine=texture(N,vec2(r*7.3,.37)).r;',
    'float a=smoothstep(1.42,1.50,r)*smoothstep(2.75,2.62,r)*smoothstep(.18,.62,b)*(.55+.65*fine);a*=1.-.92*smoothstep(.035,.018,abs(r-2.13));a*=1.-.7*smoothstep(.02,.008,abs(r-1.72));',
    /* ring matter inside the planet's shadow goes dark, everything else
       is lit from behind and scatters toward the lens */
    'float pd=dot(P,S);float sh=length(P-S*pd);float lit=pd<0.?smoothstep(.97,1.05,sh):1.;',
    'vec3 c=mix(vec3(1.,.32,.62),vec3(.45,.35,1.),smoothstep(1.5,2.2,r));c=mix(c,vec3(.15,.85,1.),smoothstep(2.1,2.65,r));',
    'float fs=pow(max(dot(rd,S),0.),6.);c*=(.10+lit*(.42+fs*1.9))*(.6+.7*fine);return vec4(c,clamp(a,0.,1.)*.9);}',
    'vec3 scene(vec2 p,vec2 q){p*=.98;float a=T*.021+.4+M.x*.16;float D=2.45;vec3 ro=vec3(sin(a)*D,.50+M.y*.28,-cos(a)*D);',
    'vec3 f=-normalize(ro);vec3 up=normalize(vec3(0,1,0)-f*f.y),sd=cross(up,f);',
    'float la=asin(1./length(ro));float ta=la+.02;vec3 w=normalize(f*cos(ta)+up*sin(ta)-sd*.10);vec3 u=normalize(cross(vec3(0,1,0),w)),vv=cross(w,u);p=rot(-.20+sin(T*.05)*.03)*p;vec3 rd=normalize(p.x*u+p.y*vv+1.75*w);',
    'float rise=-.052+.030*sin(T*.105-1.)+A.x*.003;vec3 ud=normalize(up+sd*.16);float lb=la+rise;vec3 Sd=normalize(f*cos(lb)+ud*sin(lb));vec3 Se=normalize(f*cos(la)+ud*sin(la));',
    'float heat=smoothstep(-.085,-.02,rise);',
    'float b=dot(ro,rd);float cc=dot(ro,ro)-1.;float dsc=b*b-cc;float tn=-b-sqrt(max(dsc,0.));float bp=sqrt(max(dot(ro,ro)-b*b,0.));vec3 cp=normalize(ro-rd*b);',
    'float az=max(dot(rd,Se),0.);float gz=pow(az,26.),wz=pow(az,7.),nz=pow(az,240.);',
    'vec3 c=vec3(.018,.006,.055);',
    'if(dsc<0.){float ne=texture(N,rd.xy*.45+.2).r*texture(N,rd.yz*.9+.6).r;c+=vec3(.42,.04,.55)*smoothstep(.18,.62,ne)*.55+vec3(.0,.22,.45)*smoothstep(.3,.7,ne)*.35;c+=vec3(.9,.92,1.)*star(rd)*1.3+vec3(.8,.7,1.)*star(rd.zxy*1.9)*.6;',
    'vec3 mc=normalize(w+u*.52+vv*.40);float md=length(rd-mc*dot(rd,mc));if(md<.052&&dot(rd,mc)>0.){vec2 m=vec2(dot(rd,u)-dot(mc,u),dot(rd,vv)-dot(mc,vv))/.052;vec3 n=vec3(m,-sqrt(max(1.-dot(m,m),0.)));float l=max(dot(n,normalize(vec3(-.75,-.55,.25))),0.);c=vec3(.03,.01,.07)+mix(vec3(1.,.35,.7),vec3(1.,.8,.75),l)*l*1.3*(.7+.6*texture(N,m*.17+.4).r);}',
    '}else{vec3 n=normalize(ro+rd*tn);float mu=max(dot(-rd,n),0.);float lt=n.y;float bd=texture(N,vec2(lt*.62+texture(N,n.xz*.18+T*.0006).r*.09,.4)).r;float lon=atan(n.x,n.z);',
    'c=mix(vec3(.020,.008,.075),vec3(.085,.018,.19),bd)*(.6+mu);float tw=texture(N,vec2(lon*.35,lt*.8)).g;',
    /* settlements on the night side, strung along the bands */
    'vec2 g=vec2(lon*46.,lt*44.);vec2 gi=floor(g);float h=hash2(gi+50.);float dt=smoothstep(.34,.06,length(fract(g)-.5-(vec2(fract(h*37.),fract(h*71.))-.5)*.5));c+=mix(vec3(.0,.8,1.),vec3(1.,.45,.85),step(.55,fract(h*13.)))*dt*step(.86,h*.55+tw*.75)*smoothstep(.02,.3,mu)*.95;',
    'c+=vec3(1.,.22,.55)*pow(1.-mu,5.)*wz*.9+vec3(.05,.55,.95)*pow(1.-mu,3.2)*.38;}',
    'float lim=dsc<0.?exp(-(bp-1.)*34.):exp(-(1.-bp)*70.);float lim2=dsc<0.?exp(-(bp-1.)*9.):0.;',
    'c+=vec3(.02,.72,1.)*lim*(.20+.75*wz)+vec3(1.,.10,.66)*lim2*(.05+.85*pow(az,16.)*(.5+heat*.7))+vec3(1.,.34,.52)*lim*gz*.95;',
    'if(dsc<0.){float sr=max(dot(rd,Sd),0.);c+=vec3(1.,.52,.42)*lim2*pow(az,90.)*(.5+heat*1.1)+vec3(3.,2.2,1.6)*lim*nz*heat*.9;',
    /* god rays: whatever it is, it is already throwing light */
    'vec2 k=vec2(dot(rd-Sd,u),dot(rd-Sd,vv));float an=atan(k.x,k.y);float ry=texture(N,vec2(an*.42+T*.0021,.27)).r;c+=vec3(1.,.40,.62)*smoothstep(.38,.8,ry)*exp(-length(k)*6.2)*(.35+heat)*.8;}',
    'vec3 Nr=normalize(vec3(.26,1.,-.24));float tr=-dot(ro,Nr)/dot(rd,Nr);if(tr>0.&&(dsc<0.||tr<tn)){vec4 r=ring(ro+rd*tr,Sd,rd);c=mix(c,r.rgb,r.a*(1.-lim*.6));}',
    'vec2 fl=vec2(dot(rd-Se,u),dot(rd-Se,vv));c+=vec3(.55,.18,.9)*exp(-abs(fl.y)*85.)*exp(-abs(fl.x)*2.4)*(.25+heat*.55);',
    'return c;}'
  ].join('\n');

  /* FQ 04: the land shifts; the survey keeps going back over it. */
  S[3] = [
    'float H(vec2 p){vec2 q=p*.058+vec2(T*.0011,.17);float m=.5+.5*sin(T*.07);float a=texture(N,q).r,b=texture(N,q.yx+.43).r,g=texture(N,p*.036+.61).g;float h=mix(a,b,m)*.75+g*.62;return max(h-.34,0.)*1.75;}',
    'vec3 ramp(float h){vec3 c=mix(vec3(.05,.012,.16),vec3(.27,.02,.46),smoothstep(0.,.24,h));c=mix(c,vec3(.78,.04,.52),smoothstep(.2,.50,h));c=mix(c,vec3(1.,.32,.14),smoothstep(.45,.80,h));return mix(c,vec3(1.,.80,.25),smoothstep(.78,1.2,h));}',
    'vec3 scene(vec2 p,vec2 q){float a=.55+sin(T*.045)*.35+M.x*.30;vec3 ro=vec3(0.,3.5+M.y*.8,-3.5);ro.xz=rot(a)*ro.xz;vec3 ta=vec3(0.,.18,0.);vec2 dr=vec2(T*.05,T*.03);',
    'vec3 w=normalize(ta-ro),u=normalize(cross(vec3(0,1,0),w)),vv=cross(w,u);vec3 rd=normalize(p.x*u+p.y*vv+1.72*w);',
    'float t=(1.35-ro.y)/min(rd.y,-.02),h=0.;vec3 P=ro;for(int i=0;i<54;i++){P=ro+rd*t;h=H(P.xz+dr);float d=P.y-h;if(d<.0015*t||t>15.)break;t+=d*.52;}',
    'vec2 g=P.xz+dr;float e=.022;vec2 dh=vec2(H(g+vec2(e,0.))-h,H(g+vec2(0.,e))-h)/e;float sl=length(dh);vec3 n=normalize(vec3(-dh.x,1.,-dh.y));',
    'float sw=mod(T,9.)/9.*9.6-4.8;vec2 ax=normalize(vec2(1.,.22));float s=dot(P.xz,ax);float bh=sw-s;bh=bh<0.?bh+9.6:bh;float tr=exp(-bh*.40);',
    'vec3 L=normalize(vec3(-.75,.62,.30));float df=max(dot(n,L),0.);float sp=pow(max(dot(reflect(rd,n),L),0.),18.);',
    'vec3 base=ramp(h);float li0=.12+df*.66*(.45+tr*.9);vec3 c=base*pow(vec3(li0),vec3(.85,1.75,1.05))+vec3(.05,.0,.09)*(1.-li0)+vec3(1.,.3,.6)*sp*.28;',
    'float pw=t*Px*.62+.0015;float F=9.;float cl=abs(fract(h*F)-.5);cl=(.5-cl)/F/max(sl,.12);float mj=mod(floor(h*F+.5),4.)<.5?1.:0.;float li=smoothstep(pw*(1.4+mj*1.5),pw*.25,cl)*step(.02,h);',
    'c+=mix(base*1.7+vec3(.25,.03,.12),vec3(1.,.70,.28),mj*.75)*li*(.30+tr*1.35+mj*.18);',
    'vec2 gr=abs(fract(g*.8)-.5)/.8;float gw=smoothstep(pw*1.6,0.,min(.625-gr.x,.625-gr.y));vec2 gc=.625-gr;float crs=smoothstep(pw*2.4,0.,min(gc.x,gc.y))*step(max(gc.x,gc.y),.075);c+=vec3(.62,.12,.95)*(gw*.20+crs*.95);',
    'c+=vec3(1.,.55,.18)*(exp(-abs(sw-s)*24.)*1.5+exp(-abs(sw-s)*150.)*2.4)*(1.+A.w*.6);',
    'float fg=smoothstep(3.1,6.4,length(P.xz));c=mix(c,vec3(.085,.015,.20),fg);',
    /* the survey sheet: a curtain of light standing on the scan line */
    'float den=dot(rd.xz,ax);float tc=(sw-dot(ro.xz,ax))/den;if(tc>0.&&tc<t){vec3 Q=ro+rd*tc;float qh=H(Q.xz+dr);float y=Q.y-qh;c+=vec3(1.,.24,.42)*exp(-max(y,0.)*3.6)*.42*smoothstep(5.,2.4,length(Q.xz))*(.65+.35*step(.5,fract(y*24.-T*2.)));}',
    'for(int i=0;i<5;i++){float f=float(i);vec2 b=(vec2(hash(f*3.1+1.),hash(f*5.7+2.))-.5)*vec2(4.6,3.6);b=mod(b-dr+2.6,5.2)-2.6;float bb=sw-dot(b,ax);bb=bb<0.?bb+9.6:bb;float k=(.35+1.6*exp(-bb*.5))*smoothstep(2.6,2.1,max(abs(b.x),abs(b.y)));float hb=H(b+dr);vec3 A0=vec3(b.x,hb,b.y)-ro,B0=A0+vec3(0.,.42,0.);vec2 sa=vec2(dot(A0,u),dot(A0,vv))/dot(A0,w)*1.72,sb=vec2(dot(B0,u),dot(B0,vv))/dot(B0,w)*1.72;',
    'float dd=dia(p-sb);c+=(ln(sg(p,sa,sb),.8)*.55+ln(abs(dd-.030),1.2)+ln(dd,4.)*.7+exp(-dd*30.)*.25)*vec3(1.,.82,.35)*k;}',
    'return c;}'
  ].join('\n');

  /* FQ 05: analytic everything, one box, one floor, one cage of light. */
  S[4] = [
    'float cage(vec3 q,float w){float la=length(q.xz);float lon=atan(q.x,q.z)+T*.045;float d=abs(fract(lon*2.2282)-.5);d=(.5-d)/2.2282*la;float k=w/(d+.0035);float eq=abs(q.y);k+=w*.55/(eq+.005);k+=w*.18/(abs(abs(q.y)-1.15)+.006);float pk=fract(lon*2.2282*.5+.25);float run=fract(T*.09+floor(lon*2.2282)*.37)*5.-2.5;return k*(.55+2.4*exp(-pow((q.y-run)*2.6,2.)));}',
    'vec3 ray(vec3 ro,vec3 rd,float mainr,out float tb){vec3 bc=vec3(0.,.62,0.),hs=vec3(.72,1.62,.20);vec3 m=1./rd,n=m*(ro-bc),k=abs(m)*hs,t1=-n-k,t2=-n+k;float tN=max(max(t1.x,t1.y),t1.z),tF=min(min(t2.x,t2.y),t2.z);bool hit=tN<tF&&tN>0.;tb=hit?tN:1e3;',
    /* air: a haze lit from the seam and from somewhere behind the slab */
    'float ax=abs(rd.x)/max(abs(rd.z),.01);vec3 c=mix(vec3(.022,.006,.065),vec3(.30,.035,.52),exp(-dot(rd.xy-vec2(0.,.14),rd.xy-vec2(0.,.14))*5.5));',
    'float sh=texture(N,vec2(rd.x*.55+T*.0016,.21)).r;c+=vec3(.50,.09,.85)*smoothstep(.44,.80,sh)*smoothstep(-.35,.6,rd.y)*.42;',
    'vec3 C=vec3(0.,.62,0.);float R=2.28;vec3 oc=ro-C;float b=dot(oc,rd),D=b*b-dot(oc,oc)+R*R;float g1=0.,g2=0.,far=0.;if(D>0.){float s=sqrt(D);far=-b+s;vec3 q=oc+rd*far;if(far>0.&&far<tb)g2=cage(q,.0050);float nr=-b-s;if(nr>0.&&nr<tb)g1=cage(oc+rd*nr,.0042);}',
    'c+=vec3(.72,.13,1.)*g2*.62;',
    'if(hit){vec3 P=ro+rd*tN-bc;vec3 nn=-sign(rd)*step(t1.yzx,t1.xyz)*step(t1.zxy,t1.xyz);vec3 rr=reflect(rd,nn);float fr=pow(1.-max(dot(-rd,nn),0.),4.);',
    'c=vec3(.012,.004,.034)+vec3(.34,.05,.60)*fr*.8+vec3(.09,.02,.17)*texture(N,P.xy*.23).r*.55;',
    /* edge light */
    'vec3 ed=hs-abs(P);float ee=min(max(ed.x,ed.y),max(min(ed.x,ed.y)+step(.01,ed.z)*9.,0.));float ex=abs(nn.z)>.5?min(ed.x,ed.y):min(ed.y,ed.z);c+=vec3(.80,.22,1.)*(exp(-ex*60.)*.85+exp(-ex*11.)*.10);',
    'if(nn.z<-.5){float br=.5+.5*sin(T*.37);vec2 d=P.xy-vec2(0.,.42);float r=length(d),an=atan(d.y,d.x);',
    'float ds=smoothstep(.56,.55,r);vec3 V=vec3(.75,.20,1.);float w=.0055;float k=0.;',
    'k+=w/(abs(r-.55)+w)*1.0;k+=w/(abs(r-.47)+w)*step(.22,fract((an+T*.11)*.95493))*.8;k+=w/(abs(r-.36)+w)*step(.36,fract((an-T*.17)*.63662))*.8;k+=w/(abs(r-.20)+w)*.6;',
    'float tk=abs(fract(an*7.6394)-.5);k+=smoothstep(.40,.48,tk)*smoothstep(.505,.51,r)*smoothstep(.545,.54,r)*.8;',
    'for(int i=0;i<3;i++){float aa=T*.05+float(i)*2.0944;vec2 e=vec2(cos(aa),sin(aa));float dl=abs(dot(d,vec2(-e.y,e.x)));k+=w*.8/(dl+w)*step(.20,r)*step(r,.36)*step(0.,dot(d,e))*.8;}',
    'c+=V*max(k-.05,0.)*.75;',
    /* the seam: it opens by a hair, then thinks better of it */
    'float sw=.0035+.006*br*br+A.x*.004;float ss=abs(P.x);float cut=1.-smoothstep(.19,.18,r);c+=vec3(1.,.72,1.)*(smoothstep(sw+.004,sw,ss)*2.6+.010/(ss+.014)*(.5+br))*cut;c+=vec3(1.,.75,1.)*.010*(.6+br)/(r*r+.007);',
    /* filed text, struck out */
    'vec2 tx=vec2(P.x+.52,-(P.y+.42));vec2 ce=vec2(tx.x*34.,tx.y*10.5);float rw=floor(ce.y);if(rw>=0.&&rw<7.&&tx.x>0.&&tx.x<1.04){float gl=step(.42,hash2(floor(ce*vec2(1.,5.))+rw*9.))*step(fract(ce.y),.52);float wd=step(.18,hash2(vec2(floor(tx.x*7.),rw+3.)));float lk=step(.40,hash2(vec2(floor(tx.x*3.8+hash(rw)*2.),rw*3.+floor(T*.11+hash(rw+2.)))));float bar=step(.0,fract(ce.y))*step(fract(ce.y),.66);c+=vec3(.72,.42,1.)*gl*wd*(1.-lk)*.50*step(.03,ss);c=mix(c,vec3(.20,.045,.33),lk*bar*step(.03,ss));}',
    'float ly=P.y-(1.9*fract(T*.07)*2.-1.9);c+=vec3(1.,.12,.55)*(.0055/(abs(ly)+.004)+exp(-max(ly,0.)*9.)*step(0.,ly)*.16)*step(abs(ly),.6);}',
    '}',
    'c+=vec3(.92,.30,1.)*g1*.9;return c;}',
    'vec3 scene(vec2 p,vec2 q){float a=sin(T*.06)*.26+M.x*.42;vec3 ro=vec3(sin(a)*5.6,.25+M.y*.45,-cos(a)*5.6);vec3 w=normalize(vec3(0.,.50,0.)-ro),u=normalize(cross(vec3(0,1,0),w)),vv=cross(w,u);vec3 rd=normalize(p.x*u+p.y*vv+2.15*w);',
    'float tb;vec3 c=ray(ro,rd,1.,tb);float tf=(-1.-ro.y)/rd.y;if(rd.y<0.&&tf<tb){vec3 P=ro+rd*tf;float w1=texture(N,P.xz*.22+T*.0035).r-.5,w2=texture(N,P.zx*.61-T*.005).r-.5;vec3 n=normalize(vec3((w1+w2)*.075,1.,(w2-w1)*.16));float t2;vec3 rf=ray(P+vec3(0.,.001,0.),reflect(rd,n),0.,t2);float fr=.46+.5*pow(1.+rd.y,5.);',
    'vec3 f=vec3(.02,.005,.055)+vec3(1.,.55,1.)*.03*exp(-abs(P.x)*3.)/(.18+max(-P.z,0.)*.35)*step(P.z,0.);c=f+rf*fr;vec3 oc=ro-vec3(0.,.62,0.);float bb=dot(oc,rd),D=bb*bb-dot(oc,oc)+5.1984;if(D>0.){float sq=sqrt(D),n1=-bb-sq,n2=-bb+sq;if(n1>0.&&n1<tf)c+=vec3(.92,.30,1.)*cage(oc+rd*n1,.0042)*.9;if(n2>0.&&n2<tf)c+=vec3(.72,.13,1.)*cage(oc+rd*n2,.0050)*.62;}vec2 gp=P.xz;float gl=length(gp);c+=vec3(.72,.13,1.)*(.006/(abs(gl-1.61)+.008)+cage(vec3(P.x,9.,P.z),.0035)*smoothstep(1.55,1.7,gl)*exp(-(gl-1.6)*.9)*.55);c=mix(c,mix(vec3(.022,.006,.065),vec3(.30,.035,.52),exp(-rd.x*rd.x*5.5)),1.-exp(-max(tf-6.5,0.)*.13));}',
    'c+=vec3(.55,.12,.85)*.055/(length(p-vec2(0.,.12))+.35);return c;}'
  ].join('\n');

  /* FQ 06: the ghost gets closest at about 15 s into each 20 s hold. */
  S[5] = [
    'float bx(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}',
    'float nine(vec2 p){p.x+=p.y*-.12;float d=sg(p,vec2(-.4,.9),vec2(.4,.9));d=min(d,sg(p,vec2(.46,.84),vec2(.46,.06)));d=min(d,sg(p,vec2(.46,-.06),vec2(.46,-.84)));d=min(d,sg(p,vec2(-.4,-.9),vec2(.4,-.9)));d=min(d,sg(p,vec2(-.46,.84),vec2(-.46,.06)));return min(d,sg(p,vec2(-.4,0.),vec2(.4,0.)));}',
    'float sky(vec2 p){float g=.10+.55*smoothstep(1.,-.3,p.y);float s=length(p-vec2(.08,.12));g=mix(g,1.15*step(.32,fract(p.y*15.)+step(.12,p.y)),smoothstep(.43,.41,s));',
    'for(int i=0;i<2;i++){float f=float(i);float x=p.x*(4.6-f*1.7)+f*7.3;float c=floor(x),h=hash(c*1.7+f*31.);float tw=abs(fract(x)-.5);float top=-.42+h*h*(.95-f*.35)-f*.10;top+=step(.8,h)*step(tw,.06)*.22;float in1=step(p.y,top)*step(tw,.44);vec2 wn=fract(vec2(x*7.,p.y*22.));float l=step(.62,hash2(floor(vec2(x*7.,p.y*22.))+f))*step(.3,wn.x)*step(.35,wn.y);g=mix(g,.10+f*-.04+l*.75,in1);}',
    'return p.y<-.52?mix(.08,sin(p.y*90.+p.x*3.)*.12+.35,exp(-abs(p.x-.08)*2.2)):g;}',
    'float cap(vec2 p,vec2 a,vec2 b,float r1,float r2){vec2 e=b-a,w=p-a;float h=clamp(dot(w,e)/dot(e,e),0.,1.);return length(w-e*h)-mix(r1,r2,h);}',
    'float lay(float g,float d,float v){g=mix(g,.02,smoothstep(.030,.012,d));return mix(g,v*(.72+.42*smoothstep(0.,-.16,d)),smoothstep(.008,-.008,d));}',
    'float shake(vec2 p){p=p*1.05+vec2(0.,.05);p.y+=sin(T*1.3)*.015;float g=.13+.20*exp(-dot(p,p)*1.2);',
    'g=lay(g,cap(p,vec2(-.62,-.16),vec2(-2.2,-.62),.24,.34),.34);g=lay(g,cap(p,vec2(-.60,-.15),vec2(-.70,-.18),.235,.245),.95);',
    'g=lay(g,cap(p,vec2(-.5,-.10),vec2(.18,-.02),.19,.20),.74);g=lay(g,cap(p,vec2(-.10,.10),vec2(.30,.17),.085,.07),.80);',
    'g=lay(g,cap(p,vec2(.62,-.12),vec2(2.2,-.56),.24,.34),.40);g=lay(g,cap(p,vec2(.60,-.11),vec2(.70,-.14),.235,.245),.95);',
    'g=lay(g,cap(p,vec2(.52,-.08),vec2(.20,.0),.19,.17),.88);for(int i=0;i<4;i++){float f=float(i);g=lay(g,cap(p,vec2(.16-f*.012,.085-f*.088),vec2(-.24+f*.045,.045-f*.082),.056,.046),.92);}',
    'return lay(g,cap(p,vec2(.34,.10),vec2(-.02,.235),.078,.060),.96);}',
    'float dig(vec2 p){p*=2.5;float d=min(nine(p+vec2(1.86,0.)),nine(p+vec2(.46,0.)));d=min(d,nine(p-vec2(1.70,0.)));d=min(d,length(p-vec2(.60,-.9))-.03);return .07+smoothstep(.115,.06,d)*1.05+exp(-d*5.)*.22;}',
    'float ghost(vec2 p,float w){return w<.5?sky(p):w<1.5?shake(p):dig(p);}',
    'vec3 scene(vec2 p,vec2 q){float fr=floor(T*24.);float cy=mod(T,20.),w=mod(floor(T/20.),3.);float k=smoothstep(9.5,14.6,cy)*(1.-smoothstep(15.6,17.6,cy));k*=.80+.20*vnoise(vec2(T*7.,1.));',
    /* sync: slow bent bands plus a hard horizontal hold failure that crawls up */
    'float y=q.y;float b0=fract(T*.083)*3.-1.5;float tb=exp(-pow((y-b0)*5.,2.));float rr=floor(y*96.);float jt=(hash2(vec2(rr,fr))-.5);',
    'float of=(vnoise(vec2(y*3.1,T*.8))-.5)*.16+tb*(.42*(vnoise(vec2(y*24.,T*6.))-.3)+jt*.12)+jt*.014;of*=1.-k*.72;p.x+=of+M.x*.12*(1.-k);p.y+=M.y*.05;',
    'vec2 g=vec2(p.x*78.,y*110.);float n1=sn(floor(g*vec2(1.,1.))+fr*vec2(17.,31.)+3.);float n2=sn(floor(g*vec2(.32,1.))+fr*vec2(29.,11.));float n3=sn(floor(g*vec2(2.1,1.6))+fr*vec2(7.,41.));',
    'float n=n1*.45+n2*.35+n3*.20;n=pow(n,2.6)*2.3+smoothstep(.90,1.,n2)*n1*.9;',
    'float hum=.62+.38*sin(y*2.6-T*.9);float fl=texture(N,vec2(p.x*.09,y*.13+T*.012)).r;float fl2=texture(N,vec2(p.x*.05+.5,y*.09-T*.009)).r;',
    'vec3 tn=mix(vec3(.42,.20,.95),vec3(.95,.18,.82),smoothstep(.35,.68,fl));tn=mix(tn,vec3(.10,.72,1.),smoothstep(.52,.80,fl2)*.75);tn=mix(tn,vec3(.86,.84,1.),.42);',
    'vec3 c=tn*n*(.42+.75*hum)*(.85+A.y*.8);c+=tn*.05*hum;',
    'c+=vec3(.9,.8,1.)*tb*(.20+.55*step(.55,hash2(vec2(rr,fr+5.))))*n2*.8;',
    'if(k>.003){float sp=.030-.018*k;vec2 gp=p+vec2(jt*.03*(1.2-k),0.);vec3 G=vec3(ghost(gp-vec2(sp,0.),w),ghost(gp,w),ghost(gp+vec2(sp,0.),w));vec3 col=mix(vec3(.62,.14,.95),vec3(.80,.90,1.),smoothstep(.1,.9,G.g));',
    'float gr=.30+1.05*n;c=mix(c,G*col*gr*1.35+c*.22,k*.76);c+=G*tn*smoothstep(.7,1.1,G)*k*.25;}',
    /* a second, late echo a quarter-line out: classic multipath */
    'float vb=smoothstep(.10,.0,abs(fract(y*.25+T*.041)-.5)-.0);c*=1.-vb*.45;return c;}'
  ].join('\n');

  /* Which moment to hold when motion is off, and how far the picture is
     lifted so its subject clears the caption on a card. */
  var STILL = [31.2, 11.4, 18, 7.1, 9.6, 34.9];
  var LIFT = [0.30, 0.30, 0.16, 0.12, 0.26, 0.22];

  /* ---------- the wall ---------- */
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }
  var can = !!(GL && GL.supported() && window.HTMLDialogElement);
  var feeds = cards.map(function (card, i) {
    var q = function (s) { return card.querySelector(s); };
    var f = {
      /* off: the held frequency. It keeps its static as texture and opens
         nothing: a tile that says there is nothing to see must not offer a
         full screen of it. */
      i: i, card: card, off: card.classList.contains('nosignal'), seen: false, lit: false, last: -1e9, hv: 0, thv: 0,
      mx: 0, my: 0, tmx: 0, tmy: 0, rx: 0, ry: 0, trx: 0, tryy: 0, w: 0, h: 0,
      /* copy is read once at load: the hover scramble rewrites titles live */
      fq: q('.ch').textContent.trim(), name: q('.mon-title').textContent.trim(),
      desc: q('.mon-desc').textContent.trim(), stat: q('.badge').textContent.trim(),
      acc: getComputedStyle(card).getPropertyValue('--acc').trim() || '#ff00ff'
    };
    /* The house scroll-entrance animates the article itself, so the cabinet
       that tilts is a wrapper inside it and the two never meet. */
    var set = f.set = el('div', 'fd-set'), glass = f.glass = el('div', 'fd-glass');
    var kids = [].slice.call(card.childNodes);
    f.cv = el('canvas', 'fd-pic'); f.cv.setAttribute('aria-hidden', 'true');
    glass.appendChild(f.cv);
    glass.appendChild(el('div', 'fd-scrim'));
    var body = el('div', 'fd-copy');
    kids.forEach(function (k) { body.appendChild(k); });
    glass.appendChild(body);
    /* One venture is on the air and gets the primary verb; the ones still
       warming up offer a preview, which is what it is. */
    var verb = i ? 'Preview' : 'Tune in';
    f.btn = el('button', 'fd-tune', '<i aria-hidden="true"></i>' + verb);
    f.btn.type = 'button';
    f.btn.setAttribute('aria-label', verb + ': ' + f.name + ', ' + f.fq);
    f.btn.setAttribute('aria-haspopup', 'dialog');
    f.btn.hidden = !can || f.off;
    body.appendChild(f.btn);
    glass.appendChild(el('div', 'fd-tube'));
    set.appendChild(glass);
    set.appendChild(el('span', 'fd-led'));
    card.appendChild(set);
    f.cx = f.cv.getContext('2d', { alpha: false });
    return f;
  });
  wall.classList.add('fd-wall');
  wall.classList.toggle('fd-gl', can);

  /* ---------- 2D art: the no-GL picture, and what shows until GL is warm ---------- */
  var ART = [
    function (c, w, h, r) {
      var hz = h * 0.42;
      grad(c, 0, 0, 0, hz, ['#120230', '#4a0a7a', '#c01a9a', '#ff5a6a']); c.fillRect(0, 0, w, hz + 1);
      sun(c, w * 0.58, hz - h * 0.05, h * 0.13);
      for (var l = 0; l < 5; l++) {
        c.fillStyle = ['#8a1c86', '#64147a', '#44106a', '#2a0a52', '#170538'][l];
        c.beginPath(); c.moveTo(0, h);
        for (var x = 0; x <= w; x += 4) {
          var u = x / w, v = Math.abs(u - 0.56) * 1.7;
          c.lineTo(x, hz + h * (0.015 + l * 0.085) - h * v * (0.05 + l * 0.055) * (0.6 + 0.8 * wob(u * (9 - l) + l * 7)));
        }
        c.lineTo(w, h); c.fill();
      }
      c.strokeStyle = 'rgba(90,255,240,.75)'; c.lineWidth = 1.2; c.beginPath();
      c.moveTo(w * 0.3, hz); c.lineTo(w * 0.44, hz); c.moveTo(w * 0.56, hz); c.lineTo(w * 0.7, hz); c.stroke();
      c.strokeStyle = '#ffd24a';
      [[0.36, 0.40, 0.05], [0.43, 0.35, 0.026]].forEach(function (d) {
        var s = d[2] * h; c.beginPath(); c.moveTo(w * d[0], h * d[1] - s); c.lineTo(w * d[0] + s, h * d[1]);
        c.lineTo(w * d[0], h * d[1] + s); c.lineTo(w * d[0] - s, h * d[1]); c.closePath(); c.stroke();
      });
    },
    function (c, w, h, r) {
      grad(c, 0, 0, 0, h, ['#0c0224', '#5a0f86', '#12032e']); c.fillRect(0, 0, w, h);
      var vx = w / 2, vy = h * 0.36;
      for (var i = 7; i > 0; i--) [-1, 1].forEach(function (s) {
        var k = 1 / i, x = vx + s * w * 0.62 * k, cw = w * 0.17 * k, H = h * 0.95 * k;
        c.fillStyle = '#0e0326'; c.fillRect(x - cw / 2, vy - H, cw, H * 1.9);
        c.fillStyle = s < 0 ? '#ff1ad0' : '#12d4ff'; c.globalAlpha = 0.25 + 0.75 * k;
        c.fillRect(x - s * cw / 2 - 0.7, vy - H, 1.6, H * 1.9);
        for (var n = 0; n < 60; n++) { c.globalAlpha = r() * 0.8; c.fillRect(x - cw * 0.42 + r() * cw * 0.8, vy - H + r() * H * 1.9, cw * 0.09, 1.4); }
        c.globalAlpha = 1;
      });
      glow(c, vx, vy, h * 0.42, 'rgba(255,170,255,.95)', 'rgba(200,40,220,0)');
      c.strokeStyle = '#ffb0ff'; c.lineWidth = 1.5; c.beginPath(); c.arc(vx, vy, h * 0.2, 0, 7); c.stroke();
    },
    function (c, w, h, r) {
      c.fillStyle = '#07021c'; c.fillRect(0, 0, w, h); stars(c, w, h, r, 130);
      var R = w * 0.9, cx = w * 0.42, cy = h * 0.5 + R;
      glow(c, w * 0.6, h * 0.53, w * 0.5, 'rgba(255,70,150,.9)', 'rgba(120,0,200,0)');
      c.save(); c.translate(w * 0.5, h * 0.42); c.rotate(-0.42);
      for (var i = 0; i < 26; i++) { c.strokeStyle = 'hsla(' + (300 - i * 4.4) + ',95%,66%,' + (0.12 + r() * 0.42) + ')'; c.lineWidth = 1 + r() * 2; c.beginPath(); c.ellipse(0, h * 0.7, w * (0.74 + i * 0.012), h * (0.62 + i * 0.013), 0, 0, 7); c.stroke(); }
      c.restore();
      c.shadowColor = '#22d6ff'; c.shadowBlur = h * 0.09; c.fillStyle = '#0a0330';
      c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = 'rgba(120,235,255,.9)'; c.lineWidth = 1.4; c.stroke();
    },
    function (c, w, h, r) {
      grad(c, 0, 0, w, h, ['#1a0440', '#3a0860', '#17033a']); c.fillRect(0, 0, w, h);
      [[0.32, 0.3, 0.5], [0.74, 0.42, 0.4]].forEach(function (p, n) {
        for (var k = 13; k > 0; k--) {
          c.beginPath();
          for (var a = 0; a <= 72; a++) {
            var t = a / 72 * Math.PI * 2, d = h * p[2] * k / 11 * (0.8 + 0.42 * wob(3 + Math.cos(t) * 1.4 + n * 9 + k * 0.05) + 0.3 * wob(9 + Math.sin(t) * 1.7 + n * 5));
            c[a ? 'lineTo' : 'moveTo'](w * p[0] + Math.cos(t) * d * 1.25, h * p[1] + Math.sin(t) * d);
          }
          var q = 1 - k / 13;
          c.fillStyle = 'hsla(' + (285 + q * 100) + ',95%,' + (18 + q * 42) + '%,.24)'; c.fill();
          c.strokeStyle = 'hsla(' + (310 + q * 80) + ',100%,' + (52 + q * 14) + '%,' + (k % 4 ? 0.55 : 1) + ')'; c.lineWidth = k % 4 ? 1 : 1.8; c.stroke();
        }
      });
      var g = c.createLinearGradient(w * 0.4, 0, w * 0.62, 0); g.addColorStop(0, 'rgba(255,106,0,0)'); g.addColorStop(1, 'rgba(255,150,60,.55)');
      c.fillStyle = g; c.fillRect(w * 0.4, 0, w * 0.22, h); c.fillStyle = '#ffd890'; c.fillRect(w * 0.62, 0, 1.6, h);
    },
    function (c, w, h, r) {
      grad(c, 0, 0, 0, h, ['#0a0120', '#2a0650', '#0c0224']); c.fillRect(0, 0, w, h);
      var x = w / 2, mw = h * 0.36, top = h * 0.07, bot = h * 0.72, cy = h * 0.36;
      glow(c, x, cy, h * 0.75, 'rgba(176,38,255,.75)', 'rgba(60,0,120,0)');
      c.strokeStyle = 'rgba(214,110,255,.7)'; c.lineWidth = 1;
      for (var i = 0; i < 7; i++) { c.beginPath(); c.ellipse(x, cy, h * 0.6 * Math.sin((i + 0.5) / 7 * Math.PI / 2), h * 0.6, 0, 0, 7); c.stroke(); }
      c.fillStyle = '#08021a'; c.fillRect(x - mw / 2, top, mw, bot - top);
      c.strokeStyle = '#d070ff'; c.lineWidth = 1.4; c.strokeRect(x - mw / 2, top, mw, bot - top);
      [0.13, 0.1, 0.05].forEach(function (q) { c.beginPath(); c.arc(x, h * 0.3, h * q, 0, 7); c.stroke(); });
      c.fillStyle = '#ffd9ff'; c.fillRect(x - 1, top, 2, bot - top);
      c.fillStyle = '#4a1470'; for (i = 0; i < 4; i++) c.fillRect(x - mw * 0.38, h * (0.5 + i * 0.045), mw * (0.3 + r() * 0.4), h * 0.026);
    },
    function (c, w, h, r) {
      c.fillStyle = '#0d0326'; c.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 2) {
        var o = Math.exp(-Math.pow((y / h - 0.3) * 9, 2)) * w * 0.1, a = 0.35 + 0.35 * Math.sin(y / h * 7);
        for (var x = 0; x < w; x += 2 + r() * 5) {
          var v = r(); if (v < 0.42) continue;
          c.fillStyle = 'hsla(' + (y / h > 0.5 ? 200 : 285) + (r() * 40 | 0) * 0 + ',' + 45 + '%,' + (45 + v * 45) + '%,' + (v * v * a + 0.05) + ')';
          c.fillRect((x + o) % w, y, 1 + r() * 4, 1.6);
        }
      }
    }
  ];
  function grad(c, x0, y0, x1, y1, s) { var g = c.createLinearGradient(x0, y0, x1, y1); s.forEach(function (k, i) { g.addColorStop(i / (s.length - 1), k); }); c.fillStyle = g; }
  function glow(c, x, y, R, a, b) { var g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(x - R, y - R, 2 * R, 2 * R); }
  function sun(c, x, y, R) { glow(c, x, y, R * 3.4, 'rgba(255,190,90,.8)', 'rgba(255,60,140,0)'); c.fillStyle = '#ffe2a0'; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); }
  function stars(c, w, h, r, n) { while (n--) { c.fillStyle = 'rgba(235,225,255,' + r() * 0.9 + ')'; c.fillRect(r() * w, r() * h, 1.4, 1.4); } }
  function wob(x) { return 0.5 + 0.25 * Math.sin(x * 2.1) + 0.15 * Math.sin(x * 4.7 + 1.3) + 0.1 * Math.sin(x * 11.3 + 0.4); }
  function art(f) {
    if (!f.w) return;
    ART[f.i](f.cx, f.cv.width, f.cv.height, GL.mulberry(77 + f.i));
  }

  /* ---------- GL ---------- */
  var gc = null, gl = null, progs = [], noise = null, posts = {}, ready = false, dead = !can, booting = false, boots = 0;
  var gov = GL.governor('wall'), gov2 = GL.governor('viewer'); /* budgets live in GL.TIERS */
  var sizes = { L: [2, 2], S: [2, 2] };
  var clock = 0, prevT = 0, running = false, turn = 0, slow = 16;

  /* Tileable fbm (r) and ridged fbm (g), baked once in float so march steps
     are texture fetches. 8-bit would terrace every hillside. */
  function bake() {
    var n = 256, d = new Float32Array(n * n * 2), oct = 6;
    var R = GL.mulberry(1986), lat = [], s;
    for (var k = 0; k < oct; k++) { s = 4 << k; var a = new Float32Array(s * s); for (var i = 0; i < a.length; i++) a[i] = R(); lat.push(a); }
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var amp = 0.5, f1 = 0, f2 = 0, tot = 0, prev = 1;
      for (k = 0; k < oct; k++) {
        s = 4 << k; var L = lat[k], u = x / n * s, v = y / n * s, xi = u | 0, yi = v | 0, fx = u - xi, fy = v - yi;
        fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        var x2 = (xi + 1) % s, y2 = (yi + 1) % s;
        var A = L[yi * s + xi], B = L[yi * s + x2], C = L[y2 * s + xi], D = L[y2 * s + x2];
        var m = A + (B - A) * fx + (C - A) * fy + (A - B - C + D) * fx * fy;
        f1 += m * amp; var rg = 1 - Math.abs(m * 2 - 1); rg *= rg; f2 += rg * amp * prev; prev = Math.min(1, rg * 1.6);
        tot += amp; amp *= 0.5;
      }
      d[(y * n + x) * 2] = f1 / tot; d[(y * n + x) * 2 + 1] = f2 / tot;
    }
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, n, n, 0, gl.RG, gl.FLOAT, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }
  function src(i) { return COMMON.replace('float sn', GL.NOISE + 'float sn') + S[i] + MAIN; }
  function prog(i) { return progs[i] || (progs[i] = GL.prog(gl, GL.QUAD_VS, src(i))); }
  function giveUp() {
    dead = true; ready = false; GL.note('feeds', 'retired');
    if (viewer.open) shut(true);
    wall.classList.remove('fd-gl');
    feeds.forEach(function (f) { f.btn.hidden = true; art(f); });
  }
  /* Six programs compiled in one go is a visible hitch; warmed off the main
     thread, then one per slice while the wall is still a screen away, is not. */
  function boot() {
    if (dead || booting || ready) return;
    booting = true;
    try {
      if (!gc) {
        gc = el('canvas', 'fd-gl-canvas'); gc.setAttribute('aria-hidden', 'true');
        gl = GL.create(gc, { name: 'feeds',
          onLost: function () { if (gl) gl.__q = null; progs = []; posts = {}; noise = null; giveUp(); },
          onRestored: function () { dead = booting = false; wall.classList.add('fd-gl'); feeds.forEach(function (f) { f.btn.hidden = f.off; }); boot(); }
        });
      }
      if (!gl) return giveUp();
      noise = bake();
    } catch (e) { return giveUp(); }
    var i = 0, me = ++boots;
    GL.warm(gl, GL.POST.concat(S.map(function (s, n) { return [GL.QUAD_VS, src(n)]; })), step);
    function step() {
      if (dead || me !== boots) return;
      try {
        if (!i) { posts.S = GL.post(gl, { levels: 4, samples: 0 }); posts.L = GL.post(gl, { levels: 4, samples: 0 }); }
        prog(i);
      } catch (e) { return giveUp(); }
      if (++i < 6) return setTimeout(step, 24);
      ready = true; booting = false;
      if (rm()) stills(); else wake();
    }
  }

  function render(f, post, W, H, big, st, o) {
    var still = rm(), au = ACI.audio();
    post.begin(W, H);
    gl.disable(gl.DEPTH_TEST);
    prog(f.i).use().tex('N', 0, noise).set({
      T: still ? STILL[f.i] : clock + f.i * 3.3 + (f.i === 5 ? 6 : 0),
      asp: W / H, St: st, Big: big, Lift: big ? viewer.lift * LIFT[f.i] : LIFT[f.i], Px: 2 / H,
      M: still ? [0, 0] : [f.mx, f.my], A: still ? [0.1, 0.1, 0.1, 0] : [au.bass, au.mid, au.high, au.beat]
    });
    GL.quad(gl);
    post.end(o);
  }

  function measure() {
    feeds.forEach(function (f) {
      f.w = f.glass.clientWidth; f.h = f.glass.clientHeight;
    });
    fit();
  }
  /* Two tile sizes serve six cards. Post targets are only rebuilt when a
     size really changes, so tiles share them and crop to fit. */
  function fit() {
    var k = gov.scale();
    ['L', 'S'].forEach(function (z) {
      var w = 0, h = 0;
      feeds.forEach(function (f) { if (isL(f) === (z === 'L')) { w = Math.max(w, f.w); h = Math.max(h, f.h); } });
      if (!w || !h) { sizes[z] = [2, 2]; return; }
      var q = Math.min(k, Math.sqrt(3.6e5 / (w * h)));
      sizes[z] = [Math.max(8, Math.round(w * q)), Math.max(8, Math.round(h * q))];
    });
    feeds.forEach(function (f) {
      var q = Math.min(1.5, window.devicePixelRatio || 1), w = Math.max(2, Math.round(f.w * q)), h = Math.max(2, Math.round(f.h * q));
      if (f.cv.width !== w || f.cv.height !== h) { f.cv.width = w; f.cv.height = h; f.last = -1e9; if (!ready || dead) art(f); }
    });
  }
  function isL(f) { return f.w > feeds[1].w * 1.3; }

  function tile(f) {
    var z = isL(f) ? 'L' : 'S', s = sizes[z], W = Math.max(sizes.L[0], sizes.S[0]), H = Math.max(sizes.L[1], sizes.S[1]);
    if (!f.w) return;
    if (gc.width !== W || gc.height !== H) { gc.width = W; gc.height = H; }
    render(f, posts[z], s[0], s[1], 0, rm() ? 0 : 0.10 * (1 - f.hv), { bloom: 0.34, thresh: 0.88, aberr: 0.012, vig: 0.55, grain: 0.05, expo: 0.94 + f.hv * 0.26, t: rm() ? 0 : clock });
    var a = f.cv.width / f.cv.height, sw = s[0], sh = s[1];
    if (sw / sh > a) sw = sh * a; else sh = sw / a;
    /* GL draws from the bottom-left corner of the shared canvas */
    f.cx.drawImage(gc, (s[0] - sw) / 2, H - s[1] + (s[1] - sh) / 2, sw, sh, 0, 0, f.cv.width, f.cv.height);
  }
  function stills() {
    if (!ready || dead) return;
    if (viewer.open) return drawViewer();
    feeds.forEach(tile);
  }

  function frame(t) {
    var dt = Math.min(100, t - prevT); prevT = t;
    var any = viewer.open || feeds.some(function (f) { return f.seen; });
    if (!ready || dead || rm() || !any) { running = false; hog(false); return false; }
    clock += dt / 1000; slow += (dt - slow) * 0.05;
    if (viewer.open) {
      gov2.tick(dt); ease(viewer.f, dt); drawViewer(t);
      return true;
    }
    var s0 = gov.scale(); gov.tick(dt); if (gov.scale() !== s0) fit();
    /* ~30 fps a tile. When someone else holds the GPU, or the frame is
       already long, the wall takes one tile a frame and waits its turn. */
    /* "long" is what the governor settled at, never milliseconds: a display
       capped at 30 has long frames and nothing wrong with it */
    var tight = gov.head() < 0.8;
    if (tight) hog(true);
    var left = (ACI.claimed > hogging || tight) ? 1 : 3;
    for (var n = 0; n < 6 && left; n++) {
      var f = feeds[turn = (turn + 1) % 6];
      ease(f, dt);
      if (!f.seen || t - f.last < 30) continue;
      f.last = t; tile(f); left--;
    }
    return true;
  }
  /* Where the wall and the world together are too much, the world gives way
     for as long as the wall is on screen; a machine that copes keeps both. */
  var hogging = 0;
  function hog(h) { h = h ? 1 : 0; if (h !== hogging) { hogging = h; ACI.claim('wall', !!h); } }
  function wake() {
    if (running || !ready || dead || rm()) return;
    running = true; prevT = performance.now();
    ACI.addTask(frame);
  }
  function ease(f, dt) {
    var k = 1 - Math.exp(-dt / 130);
    f.mx += (f.tmx - f.mx) * k; f.my += (f.tmy - f.my) * k; f.hv += (f.thv - f.hv) * k;
  }

  /* ---------- tilt: independent of GL, so it runs on its own short task ---------- */
  var tilting = false;
  function tilt() {
    if (tilting || rm()) return;
    tilting = true;
    var pt = performance.now();
    ACI.addTask(function (t) {
      var k = 1 - Math.exp(-Math.min(60, Math.max(1, t - pt)) / 110), rest = true; pt = t;
      if (rm()) { flat(); tilting = false; return false; }
      feeds.forEach(function (f) {
        f.rx += (f.trx - f.rx) * k; f.ry += (f.tryy - f.ry) * k;
        if (Math.abs(f.trx - f.rx) + Math.abs(f.tryy - f.ry) > 0.01) rest = false;
        f.set.style.setProperty('--rx', f.rx.toFixed(2) + 'deg');
        f.set.style.setProperty('--ry', f.ry.toFixed(2) + 'deg');
      });
      if (rest) { tilting = false; return false; }
    });
  }
  function flat() { feeds.forEach(function (f) { f.rx = f.ry = f.trx = f.tryy = 0; f.set.style.removeProperty('--rx'); f.set.style.removeProperty('--ry'); }); }
  var fine = false; try { fine = matchMedia('(hover: hover) and (pointer: fine)').matches; } catch (e) {}
  if (fine) {
    wall.addEventListener('pointermove', function (e) {
      if (rm()) return;
      feeds.forEach(function (f) {
        var r = f.card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
        var on = Math.abs(x) <= 1 && Math.abs(y) <= 1;
        /* neighbours lean toward the pointer too, less the further they are */
        var g = on ? 1 : 0.5 / (1 + (x * x + y * y) * 0.35), X = Math.max(-1, Math.min(1, x)), Y = Math.max(-1, Math.min(1, y));
        var big = r.width > 500 ? 0.6 : 1;
        f.trx = -Y * 7 * g * big; f.tryy = X * 8.5 * g * big; f.thv = on ? 1 : 0;
        f.tmx = on ? X : X * 0.25; f.tmy = on ? -Y : 0;
        if (on) { f.set.style.setProperty('--gx', (50 + X * 50).toFixed(1) + '%'); f.set.style.setProperty('--gy', (50 + Y * 50).toFixed(1) + '%'); }
      });
      tilt();
    });
    wall.addEventListener('pointerleave', function () {
      feeds.forEach(function (f) { f.trx = f.tryy = f.tmx = f.tmy = f.thv = 0; }); tilt();
    });
  }
  feeds.forEach(function (f) {
    f.btn.addEventListener('focus', function () { f.thv = 1; });
    f.btn.addEventListener('blur', function () { f.thv = 0; });
    f.btn.addEventListener('click', function () { tune(f); });
    f.card.addEventListener('click', function (e) {
      if (dead || f.off || e.target.closest('button,a')) return;
      if (String(window.getSelection && getSelection()).length) return; /* they were copying the blurb */
      tune(f);
    });
  });

  /* ---------- the viewer ---------- */
  var viewer = { open: false, f: feeds[0], st: 0, lift: 0, last: 0 }, dlg, ui = {};
  function buildViewer() {
    dlg = el('dialog', 'fd-view');
    dlg.setAttribute('aria-labelledby', 'fdName');
    dlg.innerHTML =
      '<div class="fd-stage"></div><div class="fd-vtube" aria-hidden="true"></div>' +
      '<div class="fd-osd">' +
      '<div class="fd-top"><p class="fd-fq"><b></b><span class="fd-live" aria-hidden="true"><i></i>Receiving</span></p>' +
      '<div class="fd-keys"><button type="button" class="fd-key fd-fm" aria-pressed="false">FM [Off]</button>' +
      '<button type="button" class="fd-key fd-close">Close <kbd aria-hidden="true">Esc</kbd></button></div></div>' +
      '<div class="fd-low"><div class="fd-id" aria-live="polite"><p class="fd-stat"></p><h2 id="fdName"></h2><p class="fd-desc"></p>' +
      '<a class="fd-go" href="#contact"></a></div>' +
      '<div class="fd-deck"><div class="fd-tc" aria-hidden="true"><canvas width="132" height="26"></canvas><span></span></div>' +
      '<div class="fd-dial" role="group" aria-label="Frequencies"><button type="button" class="fd-key fd-prev" aria-label="Previous frequency">&#9664;</button><span class="fd-pre"></span>' +
      '<button type="button" class="fd-key fd-next" aria-label="Next frequency">&#9654;</button></div></div></div></div>';
    document.body.appendChild(dlg);
    var q = function (s) { return dlg.querySelector(s); };
    ui = { stage: q('.fd-stage'), fq: q('.fd-fq b'), stat: q('.fd-stat'), name: q('#fdName'), desc: q('.fd-desc'), go: q('.fd-go'), tc: q('.fd-tc span'), fm: q('.fd-fm'), next: q('.fd-next'), m: q('.fd-tc canvas').getContext('2d') };
    /* The way forward: the viewer used to end at Close. The venture on the
       air takes a question; the ones warming up take a name for the list. */
    ui.go.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      var f = viewer.f;
      shut(true);
      if (!ACI.ask) return; /* the plain link still lands on the desk */
      e.preventDefault();
      ACI.ask(f.i ? { cls: 'VENTURE', line: 'Tell me when it airs: ' + f.name + ' (' + f.fq + ')' }
        : { cls: 'PROSPECT', line: 'About ' + f.name + ' (' + f.fq + '):' });
    });
    ui.pre = feeds.map(function (f) {
      if (f.off) return null;
      var b = el('button', 'fd-key fd-num'); b.type = 'button'; b.textContent = String(f.i + 1);
      b.setAttribute('aria-label', f.fq + ', ' + f.name);
      b.addEventListener('click', function () { flip(f.i); });
      q('.fd-pre').appendChild(b); return b;
    });
    q('.fd-prev').addEventListener('click', function () { flip(viewer.f.i - 1); });
    ui.next.addEventListener('click', function () { flip(viewer.f.i + 1); });
    q('.fd-close').addEventListener('click', function () { shut(); });
    ui.fm.addEventListener('click', function () { ACI.radio.set(!ACI.radio.on()); fm(); });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); shut(); });
    /* a second Escape can close natively past cancel; still tidy up */
    dlg.addEventListener('close', function () { if (viewer.open) shut(true); });
    dlg.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var k = e.key, d = k === 'ArrowRight' || k === 'ArrowUp' ? 1 : k === 'ArrowLeft' || k === 'ArrowDown' ? -1 : 0;
      if (d) flip(viewer.f.i + d);
      else if (k >= '1' && k <= '6') { if (!feeds[+k - 1].off) flip(+k - 1); }
      else if (!/^(PageUp|PageDown|Home|End)$/.test(k)) return;
      /* keep arrows and digits away from the page's own key games */
      e.preventDefault(); e.stopPropagation();
    });
    /* the page behind must not scroll while the set is on */
    dlg.addEventListener('wheel', function (e) { e.preventDefault(); }, { passive: false });
    var sx = 0, sy = 0, st = 0;
    dlg.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; st = e.timeStamp; });
    dlg.addEventListener('pointermove', function (e) {
      if (rm()) return;
      viewer.f.tmx = e.clientX / innerWidth * 2 - 1; viewer.f.tmy = 1 - e.clientY / innerHeight * 2;
    });
    dlg.addEventListener('pointerup', function (e) {
      var dx = e.clientX - sx;
      if (e.pointerType !== 'mouse' && e.timeStamp - st < 420 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - sy)) flip(viewer.f.i + (dx < 0 ? 1 : -1));
    });
  }
  function fm() {
    if (!dlg) return;
    var on = ACI.radio.on(); ui.fm.textContent = on ? 'FM [On]' : 'FM [Off]'; ui.fm.setAttribute('aria-pressed', String(on));
  }
  function label() {
    var f = viewer.f;
    dlg.style.setProperty('--acc', f.acc); ui.fq.textContent = f.fq; ui.name.textContent = f.name; ui.desc.textContent = f.desc; ui.stat.textContent = f.stat;
    ui.go.textContent = (f.i ? 'Tell me when it airs' : 'Open a line about this') + '\u00A0\u25B6';
    ui.pre.forEach(function (b, i) { if (!b) return; if (i === f.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }
  function flip(i) {
    var n = performance.now();
    /* spaced so that leaning on an arrow key can't strobe the static */
    if (!viewer.open || viewer.closing || n - viewer.last < 380) return;
    i = (i + 6) % 6;
    if (feeds[i].off) i = (i + (i === (viewer.f.i + 1) % 6 ? 1 : 5)) % 6; /* step past the held frequency, either way round */
    if (i === viewer.f.i) return;
    viewer.last = n;
    var o = viewer.f, f = feeds[i];
    f.mx = f.tmx = o.tmx; f.my = f.tmy = o.tmy; o.tmx = o.tmy = o.mx = o.my = 0;
    viewer.f = f; label();
    if (rm()) return drawViewer();
    viewer.st = 1; squelch();
  }
  /* The between-channels hiss, only if they already asked for sound */
  function squelch() {
    if (!ACI.radio.on()) return;
    try {
      var a = ACI.wake(); if (!a || !a.noise) return;
      var c = a.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
      s.buffer = a.noise; b.type = 'bandpass'; b.Q.value = 0.8;
      b.frequency.setValueAtTime(900, t); b.frequency.exponentialRampToValueAtTime(4200, t + 0.28);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      s.connect(b); b.connect(g); g.connect(a.bus); s.start(t); s.stop(t + 0.36);
    } catch (e) {}
  }
  var lastUi = 0;
  function drawViewer(t) {
    var w = viewer.w, h = viewer.h;
    gov2.fit(gc, w, h);
    render(viewer.f, posts.V, gc.width, gc.height, 1, rm() ? 0 : viewer.st, { bloom: 0.34, thresh: 0.9, aberr: 0.007, vig: 0.5, grain: rm() ? 0.02 : 0.045, barrel: 0.05, t: rm() ? 0 : clock });
    viewer.st = Math.max(0, viewer.st - 0.0024 * Math.min(60, slow));
    if (t && t - lastUi < 66) return;
    lastUi = t || 0;
    var s = rm() ? STILL[viewer.f.i] : clock, p = function (n) { return (n < 10 ? '0' : '') + (n | 0); };
    ui.tc.textContent = p(s / 3600) + ':' + p(s / 60 % 60) + ':' + p(s % 60) + ':' + p(s % 1 * 30);
    var au = ACI.audio(), m = ui.m; m.clearRect(0, 0, 132, 26); m.fillStyle = '#00f2ff';
    for (var i = 0; i < 22; i++) {
      var v = au.on ? au.spectrum[2 + i * i * 0.5 | 0] / 255 : 0.16 + (rm() ? 0 : 0.10 * Math.sin(clock * 2 + i * 0.7));
      var H = Math.max(2, v * 26); m.globalAlpha = 0.45 + v * 0.55; m.fillRect(i * 6, 26 - H, 4, H);
    }
  }
  function viewSize() {
    viewer.w = ui.stage.clientWidth || innerWidth; viewer.h = ui.stage.clientHeight || innerHeight;
    /* Portrait screens: the caption takes the lower third, so lift the shot */
    viewer.lift = viewer.h > viewer.w ? 0.8 : 0.45;
  }

  /* Same-document View Transition when there is one: the card's glass IS the
     dialog's stage for half a second. Otherwise a scale from the card. */
  var VT = 'fd-tube';
  function morph(from, to, swap) {
    if (rm() || !document.startViewTransition || document.hidden) { swap(); return false; }
    root.classList.add('fd-vt');
    from.style.viewTransitionName = VT;
    var done = function () {
      from.style.viewTransitionName = to.style.viewTransitionName = '';
      if (viewer.vt === tr) { root.classList.remove('fd-vt'); viewer.vt = null; }
    };
    var tr = document.startViewTransition(function () {
      from.style.viewTransitionName = ''; to.style.viewTransitionName = VT; swap();
    });
    viewer.vt = tr;
    tr.ready.catch(function () {}); tr.finished.then(done, done);
    return true;
  }
  function tune(f) {
    if (dead || viewer.open || viewer.vt) return;
    if (!ready) { boot(); viewer.want = f; return setTimeout(function () { if (ready && viewer.want === f) tune(f); }, 400); }
    viewer.want = null;
    if (!dlg) buildViewer();
    if (!posts.V) { try { posts.V = GL.post(gl, { samples: 0 }); } catch (e) { return giveUp(); } }
    viewer.f = f; label(); fm();
    var r = f.glass.getBoundingClientRect();
    dlg.style.setProperty('--ox', (r.left + r.width / 2) + 'px'); dlg.style.setProperty('--oy', (r.top + r.height / 2) + 'px');
    var vt = morph(f.glass, (dlg.classList.remove('fd-pop'), ui.stage), function () {
      viewer.open = true; viewer.closing = false; viewer.st = rm() ? 0 : 0.7; viewer.last = performance.now();
      ACI.claim('feeds', true, 1); /* 1: the viewer is opaque and fills the screen, so the world behind it stops drawing */
      ui.stage.appendChild(gc); dlg.showModal(); viewSize();
      try { ui.next.focus({ preventScroll: true }); } catch (e) {}
      drawViewer(); wake();
      ACI.log('SIGNAL LOCKED, ' + f.fq);
    });
    if (!vt && !rm()) dlg.classList.add('fd-pop');
  }
  function shut(now) {
    if (!viewer.open || (viewer.closing && !now)) return;
    var f = viewer.f; viewer.closing = true;
    var swap = function () {
      if (!viewer.open) return;
      viewer.open = false; viewer.closing = false;
      ACI.claim('feeds', false);
      if (dlg.open) dlg.close();
      if (gc.parentNode) gc.parentNode.removeChild(gc);
      f.tmx = f.tmy = f.thv = 0;
      if (ready && !dead) {
        try { posts.V.begin(4, 4); } catch (e) {} /* hand the big targets back */
        tile(f); if (rm()) stills(); else wake();
      }
      try { (f.btn.hidden ? f.card : f.btn).focus({ preventScroll: true }); } catch (e) {}
    };
    /* they may have flipped to a set that is off screen: land on that one */
    var r = f.card.getBoundingClientRect();
    if (r.bottom < 80 || r.top > innerHeight - 80) f.card.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (now) swap(); else morph(ui.stage, f.glass, swap);
  }

  /* for src/fx/show.js: tune() waits for the tube by itself, so callers ask first */
  ACI.feeds = {
    ready: function () { return ready && !dead; }, open: function () { return viewer.open; },
    tune: function (i) { tune(feeds[i]); }, flip: flip, shut: function () { viewer.want = null; shut(); }
  };

  /* ---------- wiring ---------- */
  var ro, rz = 0, painted = false;
  function resized() {
    if (!painted) return;
    clearTimeout(rz);
    rz = setTimeout(function () {
      if (viewer.open) { viewSize(); if (rm()) drawViewer(); }
      measure(); if (rm() && !viewer.open) stills();
    }, 120);
  }
  try { ro = new ResizeObserver(resized); ro.observe(wall); } catch (e) {}
  window.addEventListener('resize', resized);

  var q = 0;
  var power = new IntersectionObserver(function (es) {
    es.forEach(function (en) {
      if (!en.isIntersecting) return;
      power.unobserve(en.target);
      var f = feeds[cards.indexOf(en.target)];
      f.set.style.setProperty('--d', (q++ % 6) * 130 + 'ms');
      f.set.classList.add('fd-lit');
      setTimeout(function () { q = 0; }, 900);
    });
  }, { threshold: 0.3 });
  var watch = new IntersectionObserver(function (es) {
    es.forEach(function (en) { feeds[cards.indexOf(en.target)].seen = en.isIntersecting; });
    wake();
  });
  cards.forEach(function (c) { power.observe(c); watch.observe(c); });
  /* Nothing on the wall is painted until it is a screen away. At load it sits
     three screens under a cold open that wants the main thread, and six
     canvases of 2D art (the no-GL picture, and what shows until GL is warm)
     are 400 ms of it. fit() paints each tile as it sizes it; the canvases
     start at 2 px so that it always has a size change to see. */
  var near = new IntersectionObserver(function (es) {
    if (!es.some(function (e) { return e.isIntersecting; })) return;
    near.disconnect(); painted = true;
    feeds.forEach(function (f) { f.cv.width = f.cv.height = 2; });
    measure();
    if (can) boot();
  }, { rootMargin: GL.NEAR });
  near.observe(wall);
  ACI.on('fx', function () {
    if (rm()) { flat(); feeds.forEach(function (f) { f.hv = f.thv = f.mx = f.my = 0; }); viewer.st = 0; stills(); } else wake();
  });
  ACI.on('radio', fm);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
})();
