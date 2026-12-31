/* 공용 실시간 3D 무대 (WebGL2): 선별실, 경사로, 처리실, 창고, 도시 도로
   - 방: 꼭짓점마다 미리 계산한 간접광 + 그 방에서 찍은 반사 지도(probe)
   - 로봇·사과·통: 같은 반사 지도와 주 조명을 받고, 방에 실제 그림자를 드리운다
   - 카메라는 index.html이 스크롤 진행값으로 계산해 넘긴다. 지원하지 않으면 null */
window.Stage=(DATA,TEX,slow)=>{
const cv=document.createElement('canvas'),gl=cv.getContext('webgl2',{antialias:false,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true});
if(!gl||!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float')))return null;
const aniso=gl.getExtension('EXT_texture_filter_anisotropic'),FL=gl.FLOAT;
const HEAD=`#version 300 es
precision highp float;precision highp sampler2DShadow;
uniform vec3 cam;uniform float mirror;
`;
const PROJ=`uniform vec2 res,vp,F;uniform mat3 basis;
vec4 proj(vec3 q){if(mirror>.5)q.y=-q.y;vec3 r=(q-cam)*basis;float z=r.z,n=.1,f=600.;return vec4((vp.x*2./res.x-1.)*z+2.*F.x*r.x/res.x,(1.-vp.y*2./res.y)*z+2.*F.y*r.y/res.y,(z*(f+n)-2.*f*n)/(f-n),z);}
`;
const prog=(v,f)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}
 ['p','n','c','uv'].forEach((a,i)=>gl.bindAttribLocation(p,i,a));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 const u={};for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const a=gl.getActiveUniform(p,i).name;u[a.replace('[0]','')]=gl.getUniformLocation(p,a)}return{p,u}};
const LIGHT=`
uniform sampler2D env;uniform sampler2DShadow shad;uniform mat4 lightM;uniform vec3 keyD,keyC,sh[9],fogC;uniform vec4 fog;uniform float soft;
const float PI=3.14159265;
vec3 room(vec3 d,float l){vec3 c=textureLod(env,vec2(.5+atan(d.x,d.z)/(2.*PI),acos(clamp(d.y,-1.,1.))/PI),l).rgb;return c*c*12.;}
vec3 amb(vec3 n){return max(sh[0]*.282095+.488603*(sh[1]*n.y+sh[2]*n.z+sh[3]*n.x)+1.092548*(sh[4]*n.x*n.y+sh[5]*n.y*n.z+sh[7]*n.x*n.z)+.315392*sh[6]*(3.*n.z*n.z-1.)+.546274*sh[8]*(n.x*n.x-n.y*n.y),vec3(0.));}
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float shade(vec3 wp,vec3 n){vec4 q=lightM*vec4(wp+n*.05,1.);vec3 s=q.xyz*.5+.5;if(any(lessThan(s,vec3(.01)))||any(greaterThan(s,vec3(.99))))return 1.;
 float a=rnd(gl_FragCoord.xy)*6.283,r=0.;mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a));
 for(int i=0;i<12;i++){float k=(float(i)+.5)/12.,t=float(i)*2.39996;r+=texture(shad,vec3(s.xy+m*vec2(cos(t),sin(t))*sqrt(k)*soft,s.z-.0012));}return r/12.;}
vec3 air(vec3 c,vec3 p){float f=1.-exp(-max(length(p-cam)-fog.x,0.)*fog.y);vec3 g=fogC*mix(1.,fog.z,smoothstep(0.,fog.w,p.y));return mix(c,g,f);}
`;
const main=prog(HEAD+PROJ+`in vec3 p;in vec3 n;in vec4 c;uniform mat4 M;uniform float unit,own;out vec3 op,on,wp,wn,vc;
void main(){op=p*unit;on=n;vec4 w=M*vec4(op,1.);wp=w.xyz;wn=mat3(M)*n;vc=c.rgb;gl_Position=proj(wp);}`,
HEAD+LIGHT+`in vec3 op,on,wp,wn,vc;out vec4 o;uniform vec4 alarm;uniform float lamp;uniform float own,kind,sc,bump,rough,metal,glow,coat,frac,fade,wet,glass,extra,power;uniform vec3 col;uniform vec2 res;uniform sampler2D conc,flr,grain,refl;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
vec3 tri(sampler2D t,vec3 p,vec3 n){vec3 w=pow(abs(n),vec3(5.));w/=w.x+w.y+w.z;return texture(t,p.zy).rgb*w.x+texture(t,p.xz).rgb*w.y+texture(t,p.xy).rgb*w.z;}
vec3 dent(vec3 P,vec3 N,float h,float k){vec3 dx=dFdx(P),dy=dFdy(P),a=cross(dy,N),b=cross(N,dx);float d=dot(dx,a);vec3 g=sign(d)*(dFdx(h)*a+dFdy(h)*b);return normalize(abs(d)*N-k*g+1e-9*N);}
vec2 wallp(vec3 p,vec3 n){return abs(n.y)>.6?p.xz:abs(n.x)>.6?p.zy:p.xy;}
void main(){
 if(mirror>.5&&wp.y<.012)discard;
 if(fade<1.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>fade)discard;
 vec3 v=normalize(cam-(mirror>.5?vec3(wp.x,-wp.y,wp.z)*0.+wp:wp));vec3 N=normalize(wn),G=N;if(dot(N,v)<0.&&kind<6.5||kind>7.5&&dot(N,v)<0.)N=-N;
 vec3 P=own>.5?op*sc:wp*sc,m=own>.5?normalize(on):N,a=col;float r=rough,h=0.,hk=bump,me=metal,gloss=1.,cc=coat;int K=int(kind+.5);
 if(K==1){vec3 t=pow(tri(conc,P*.111,m),vec3(2.2));t=mix(t,vec3(.213),.25);a*=t/.213;h=dot(t,vec3(.33));hk+=.05;r+=.1*(h-.2);}
 else if(K==2){vec3 t=pow(texture(flr,P.xz*.071).rgb,vec3(2.2)),b=pow(texture(flr,P.xz*.0223+.37).rgb,vec3(2.2));t=mix(t,vec3(.215),.35);a*=t/.215*(.62+b*1.8);gloss=mix(texture(grain,P.xz*.071).r,texture(grain,P.xz*.019+.2).r,.45);r=mix(r+.25,r-.08,smoothstep(.25,.8,gloss));}
 else if(K==3){float f=tri(grain,P*vec3(.05,1.7,1.7),m).r,q=tri(grain,P*.13,m).r;a*=.86+.28*f;r=clamp(r+(f-.5)*.16+(q-.5)*.22,.08,.9);h=f;hk+=.002;}
 else if(K==4){vec3 q=P*vec3(.06,1.1,1.1);float f=tri(grain,q,m).r,b=vn(vec2(floor(P.y*2.)+floor(P.z*2.)*7.,3.));a*=.6+.75*f;a*=.8+.4*b;h=f;hk+=.01;}
 else if(K==5){float f=tri(grain,P*.35,m).r,q=tri(grain,P*.04,m).r;vec2 w=wallp(P,m);a*=.72+.3*f+.32*q;a*=1.-.05*smoothstep(.3,.5,abs(fract(w.x*9.)-.5));h=f*.5;hk+=.008;}
 else if(K==6){float f=texture(grain,P.xz*.83).r,q=texture(flr,P.xz*.045).r,e=vn(P.xz*38.);a*=.55+.35*f+.7*q+.25*(e-.5);h=f+e*.4;hk+=.012;gloss=smoothstep(.42,.62,texture(grain,P.xz*.017+.1).r+.12*(q-.5));r=mix(.72,.12,gloss);}
 else if(K==7){float q=vn(P.xz*3.+P.y*2.),e=vn(P.xy*17.+P.z*9.);a*=.55+.7*q+.35*e;}
 else if(K==8){float q=tri(grain,P*.05,m).r,f=tri(grain,P*.6,m).r;a*=.86+.2*q+.08*f;h=f;hk+=.004;}
 else if(K==16){float th=atan(op.z,op.x);h=vn(vec2(th*2.,wp.y*2.2+extra*1.1));hk+=.022;a*=.8+.4*h;}
 else if(K==9){vec2 q=wp.xz*sc+vec2(extra*.5,extra*.31);h=vn(q*1.3)+.5*vn(q*3.1+4.)+.25*vn(q*7.);hk+=.05;}
 else if(K==10){vec3 d=normalize(op);float th=atan(d.z,d.x),st=vn(vec2(th*9.,d.y*1.3))*.6+vn(vec2(th*26.,d.y*2.4))*.4,y=op.y;
  st=vn(vec2(th*13.,d.y*1.1))*.5+vn(vec2(th*34.,d.y*2.2))*.5;vec3 red=mix(vec3(.17,.006,.010),vec3(.36,.016,.012),st),gold=vec3(.56,.30,.05);float top=smoothstep(.62,.95,y)*smoothstep(.62,.15,length(op.xz)),g=smoothstep(.72,1.,st*.75+.35*vn(d.xz*2.6+d.y))*.30+top*.62+smoothstep(-.72,-.95,y)*.5;a=mix(red,gold,clamp(g,0.,1.));
  vec2 cs=vec2(th*7.,d.y*11.),ce=floor(cs);float dt=length(fract(cs)-.5-.3*(vec2(hs(ce),hs(ce+9.))-.5));a=mix(a,vec3(.55,.34,.16),smoothstep(.09,.04,dt)*.42*step(.45,hs(ce+3.)));r+=.12*st;h=st*.2;hk+=.01;
  float ca=smoothstep(.34,.05,length(op.xz))*step(0.,y);a*=1.-.5*ca;
  if(extra>0.){vec3 bd=normalize(vec3(.42,.62,-.66));float b=dot(d,bd)+.09*(vn(d.xy*5.+2.)+vn(d.zy*11.)-1.);float f=smoothstep(.72,.84,b)*extra;a=mix(a,mix(vec3(.19,.075,.022),vec3(.055,.022,.01),smoothstep(.86,.97,b)),f);r=mix(r,.55,f);cc*=1.-.75*f;h-=f*.5*smoothstep(.75,.95,b);hk+=.05*f;
   float s2=dot(d,normalize(vec3(-.7,.35,-.5)));f=smoothstep(.93,.96,s2+.03*vn(d.xz*9.))*extra;a=mix(a,vec3(.16,.06,.02),f*.85);}}
 else if(K==11){vec2 q=vec2(atan(op.y-.28,op.x)*7.,op.z*5.);float f=vn(q*vec2(26.,5.))*.55+vn(q*vec2(61.,13.))*.45,e=vn(op.xz*7.);a*=.62+.55*f+.35*e;a=mix(a,a*vec3(1.5,1.35,1.2),smoothstep(.25,.02,op.y)*.5);h=f;hk+=.006;}
 else if(K==12){float f=tri(grain,P*.5,m).r,q=tri(grain,P*.06,m).r;a*=.93+.1*q+.04*f;h=f;hk+=.0004;r+=(q-.5)*.12;}
 else if(K==13){vec2 w=wallp(P,m),s=vec2(1.,.5);float row=floor(w.y/s.y);w.x+=.5*mod(row,2.);vec2 id=vec2(floor(w.x/s.x),row),f=abs(fract(w/s)-.5)*s;float g=smoothstep(.015,.032,min(s.x*.5-f.x,s.y*.5-f.y));a*=.78+.42*hs(id);a=mix(vec3(.05),a,g);r=mix(.85,r+.12*hs(id+5.),g);h=g*.35+.25*(hs(id+2.)-.5)*(fract(w.x)-.5);hk+=.03;me*=g;cc*=g;}
 else if(K==14){vec2 w=wallp(P,m),s=vec2(.62,.2);float row=floor(w.y/s.y);w.x+=.31*mod(row,2.);vec2 id=vec2(floor(w.x/s.x),row),f=abs(fract(w/s)-.5)*s;float e=tri(grain,P*.4,m).r,g=smoothstep(.006,.022,min(s.x*.5-f.x,s.y*.5-f.y)+.012*(e-.5));a*=(.62+.62*hs(id))*(.75+.5*e);a=mix(vec3(.23,.215,.2)*(.7+.5*e),a,g);h=g*.6+e*.5;hk+=.025;}
 else if(K==17){vec3 q=P;float f=vn(q.xy+q.z*1.7),e=vn(q.xz*3.1+q.y*2.3),d=vn(q.xy*7.+q.z*5.);a*=.42+.55*f+.55*e;vec2 s=q.xy*2.1+q.z*vec2(1.3,.7),ce=floor(s);float t=hs(ce+4.),dt=length((fract(s)-.5-.35*(vec2(hs(ce),hs(ce+9.))-.5))*vec2(1.,1.+t));float b=smoothstep(.34,.24,dt)*step(.50,hs(ce+3.));a=mix(a,t<.35?vec3(.26,.22,.14):t<.55?vec3(.055,.085,.02):t<.75?vec3(.20,.055,.015):vec3(.13,.075,.025),b*.8);h=f*.55+e*.5+d*.22+b*.35;hk+=.05;r=mix(r,.62,b);}
 else if(K==15){vec2 w=wallp(P,m);h=.5+.5*sin(w.x*6.2832);hk+=.05;a*=.8+.2*h;a*=.85+.3*tri(grain,P*.07,m).r;}
 if(hk>0.)N=dent(wp,N,h,hk*(own>.5?1./max(sc,1.):1.)*smoothstep(60.,12.,length(cam-wp)));
 if(glow>0.){o=vec4(air(a*glow*power*lamp,wp),1.);return;}
 float nl=dot(G,keyD),s=(frac>0.||own>.5)?shade(wp,N):1.;vec3 D;float oc;
 if(own<.5){D=vc*vc*4.*power;D*=1.-frac*(1.-s)*smoothstep(-.05,.1,nl);oc=clamp(sqrt(dot(D,vec3(.33))/max(dot(sh[0],vec3(.094)),.001)),0.,1.);}
 else{float ao=vc.r*vc.r;D=amb(N)*ao*power+keyC*max(dot(N,keyD),0.)*s*power*mix(.5,1.,ao);oc=ao*mix(.6,1.,s);
  // light bounced up from the floor it stands on, and the dark right underneath
  D*=mix(1.,smoothstep(-.02,.35,wp.y)*.5+.5,step(N.y,-.3));}
 if(K==7){D+=vc*vc*4.*.25*max(-dot(N,v),0.)+keyC*.12*pow(max(dot(-v,keyD),0.),3.);}
 if(K==11){float e=pow(1.-max(dot(N,v),0.),2.5);a+=.12*e;}
 r=clamp(r,.04,1.);float nv=max(dot(N,v),.001),f5=pow(1.-nv,5.)*mix(1.,oc,.7);vec3 f0=mix(vec3(.04),a,me),R=reflect(-v,N);
 vec3 c=a*(1.-me)*D+room(R,r*(1.9-.9*r)*6.5)*power*(f0+(max(vec3(1.-r),f0)-f0)*f5)*oc*mix(1.,.55,r*(1.-me));
 {vec3 H=normalize(v+keyD);float al=max(r*r,.004),nh=max(dot(N,H),0.),d=nh*nh*(al*al-1.)+1.,g=al*al/(PI*d*d)*.25/max(.1,mix(nv,1.,al));c+=keyC*power*(own>.5?1.:frac*1.2)*f0*min(g,30.)*max(dot(N,keyD),0.)*s*(1.-f5)*1.4;}
 // emergency: the room sinks a little and red line lamps and a turning beacon take over
 if(alarm.x>0.){float e=0.;vec3 q=vec3(0.,4.9-wp.y,9.2-wp.z);float d=dot(q,q);e+=max(dot(N,q*inversesqrt(d)),0.)*2.6/(1.+.22*d);
  for(int i=-1;i<2;i+=2){q=vec3(float(i)*5.5-wp.x,12.2-wp.y,0.);d=dot(q,q);e+=max(dot(N,q*inversesqrt(d)),0.)*2.2/(1.+.018*d);}
  q=vec3(-2.25,4.2,1.45)-wp;d=dot(q,q);vec3 l=q*inversesqrt(d);float s=dot(normalize(-q.xz),alarm.yz);e+=max(dot(N,l),0.)*(.25+3.2*pow(max(s,0.),14.)+3.2*pow(max(-s,0.),14.))*4.5/(1.+.10*d);
  c=mix(c,c*vec3(.80,.62,.60),alarm.x)+mix(a,vec3(.35),me)*vec3(.95,.055,.03)*e*alarm.x*alarm.w;}
 if(cc>0.)c+=room(reflect(-v,mix(N,G*sign(dot(G,v)),.6)),.4)*power*cc*(.04+.96*f5)*oc;
 if(glass>0.){float f=.05+.95*f5;vec3 q=room(R,.6)*power;o=vec4(air(q*f+a*.02,wp),.10+f*.6);return;}
 if(wet>0.&&mirror<.5&&G.y>.9&&wp.y<.03&&wp.y>-.05){vec2 q=gl_FragCoord.xy/res;float w=mix(1.,.22,smoothstep(.22,.8,gloss)),jx=(texture(grain,wp.xz*.9).r-.5)*.006*w;vec3 e=vec3(0.);float t=0.;
  for(int i=-4;i<=4;i++){float k=float(i)/4.,b=exp(-k*k*2.2);e+=textureLod(refl,q+vec2(jx,k*w*.075),.6+w*2.6).rgb*b;t+=b;}float fr=.045+.955*pow(1.-max(v.y,0.),5.);c+=e/t*wet*mix(.25,1.,smoothstep(.15,.75,gloss))*(fr*.8+.045);}
 o=vec4(air(c,wp),1.);}`);
const depth=prog(`#version 300 es
in vec3 p;uniform mat4 M,lightM;uniform float unit;void main(){gl_Position=lightM*(M*vec4(p*unit,1.));}`,`#version 300 es
precision mediump float;void main(){}`);
// printed labels and lit displays on a (possibly curved) sheet
const sheet=prog(HEAD+PROJ+`in vec3 p;in vec2 uv;uniform mat4 M;uniform float bend;out vec2 a;out vec3 wp,wn;void main(){a=uv;vec3 q=p;vec3 n=vec3(0.,0.,-1.);if(bend>0.){float t=p.x*bend;q=vec3(sin(t)/bend,p.y,(1.-cos(t))/bend);n=vec3(sin(t),0.,-cos(t));}vec4 w=M*vec4(q,1.);wp=w.xyz;wn=normalize(mat3(M)*n);gl_Position=proj(wp);}`,
HEAD+LIGHT+`in vec2 a;in vec3 wp,wn;out vec4 o;uniform sampler2D tex;uniform float glow,alpha,power;void main(){if(mirror>.5&&wp.y<.012)discard;vec4 t=texture(tex,a);vec3 c=pow(t.rgb/max(t.a,.001),vec3(2.2)),n=normalize(wn),v=normalize(cam-wp);if(dot(n,v)<0.)discard;
 c*=glow>0.?vec3(glow):(amb(n)+keyC*max(dot(n,keyD),0.)*shade(wp,n))*power;if(glow>0.)c+=room(reflect(-v,n),2.)*.05*power;float k=t.a*alpha;o=vec4(air(c,wp)*k,k);}`);
const blob=prog(HEAD+PROJ+`in vec3 p;in vec2 uv;uniform mat4 M;out vec2 a;void main(){a=uv;gl_Position=proj((M*vec4(p,1.)).xyz);}`,HEAD+`in vec2 a;uniform float k;out vec4 o;void main(){float d=length(a);o=vec4(0.,0.,0.,k*pow(1.-smoothstep(0.,1.,d),1.6));}`);
const lens=prog(`#version 300 es
in vec3 p;out vec2 s;void main(){s=p.xy*.5+.5;gl_Position=vec4(p.xy,0.,1.);}`,`#version 300 es
precision highp float;in vec2 s;out vec4 o;uniform sampler2D hdr;uniform vec2 res;uniform float ev,cut;uniform vec4 blur;
vec3 agx(vec3 v){const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 v=clamp((log2(max(A*v,1e-10))+12.47393)/16.5,0.,1.);vec3 x2=v*v,x4=x2*x2;return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;}
vec3 grade(vec3 c){c=agx(c);c=pow(max(c,0.),vec3(1.28))*1.06;c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.24);
 const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return B*c;}
void main(){vec4 hd=texture(hdr,s);vec3 c=hd.rgb,b=vec3(0.);
 if(blur.w>0.){vec2 q=(s*res-blur.xy)/blur.z;float l=blur.w*smoothstep(1.,1.7,length(q));if(l>.01){vec2 e=exp2(l)/res*.6;c=(textureLod(hdr,s,l).rgb*2.+textureLod(hdr,s+e,l).rgb+textureLod(hdr,s-e,l).rgb+textureLod(hdr,s+vec2(e.x,-e.y),l).rgb+textureLod(hdr,s+vec2(-e.x,e.y),l).rgb)/6.;}}
 for(int i=2;i<7;i++){float l=float(i);vec2 e=exp2(l)/res*.5;b+=(textureLod(hdr,s+e,l).rgb+textureLod(hdr,s-e,l).rgb+textureLod(hdr,s+vec2(e.x,-e.y),l).rgb+textureLod(hdr,s+vec2(-e.x,e.y),l).rgb)*.25;}
 // over another picture: only the robots themselves, their shadow and the light around their lamps
 if(cut>.5){float a=clamp(hd.a,0.,1.);vec3 q=clamp(grade(mix(c/max(a,.004),b/5./max(a,.3),.05)*ev),0.,1.)*a+(1.-a)*b*.05*ev;o=vec4(min(q,vec3(1.)),a);return;}
 c=grade(mix(c,b/5.,.075)*ev);
 float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);o=vec4(clamp(c+(n-.5)*.018,0.,1.),1.);}`);
const skyP=prog(`#version 300 es
in vec3 p;out vec2 s;void main(){s=p.xy;gl_Position=vec4(p.xy,.99999,1.);}`,`#version 300 es
precision highp float;in vec2 s;out vec4 o;uniform vec2 res,vp,F;uniform mat3 basis;uniform vec3 lo,hi;uniform float flip;void main(){vec2 q=(s*vec2(.5,-.5)+.5)*res-vp;vec3 d=basis*vec3(q.x/F.x,-q.y/F.y,1.);d.y*=flip;float e=normalize(d).y;o=vec4(mix(lo,hi,smoothstep(.02,.62,e)),1.);}`);
// ---------- buffers ----------
const buf=(t,d)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,gl.STATIC_DRAW);return b};
const vao=fn=>{const v=gl.createVertexArray();gl.bindVertexArray(v);fn();gl.bindVertexArray(null);return v};
const attr=(i,n,type,norm,stride,off)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,norm,stride,off)};
const unpack=d=>{const b=Uint8Array.from(atob(d.b),c=>c.charCodeAt(0));d.b=null;return{unit:d.ext,parts:d.parts.map(([n,vo,vn,io,cnt,wide])=>({n,mat:d.mats[n],cnt,type:wide===4?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,v:vao(()=>{buf(gl.ELEMENT_ARRAY_BUFFER,b.subarray(io,io+cnt*wide));buf(gl.ARRAY_BUFFER,b.subarray(vo,vo+vn*16));attr(0,3,gl.SHORT,false,16,0);attr(1,3,gl.BYTE,true,16,8);attr(2,4,gl.UNSIGNED_BYTE,true,16,12)})}))}};
const MESH={},SCN={};const mesh=n=>MESH[n]||(MESH[n]=unpack(DATA.meshes[n]));
let waiting=0,ready=()=>{};
const tex=(src,{wrap=1,mip=1,flip=0,done}={})=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([90,90,90,255]));
 const up=im=>{gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap===1?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);if(mip)gl.generateMipmap(gl.TEXTURE_2D);if(aniso&&!slow&&wrap===1)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,8)};
 waiting++;const im=new Image();im.onload=()=>{up(im);if(done)done();if(!--waiting)ready()};im.src=src;return t};
const scene=n=>{if(SCN[n])return SCN[n];const d=DATA.scenes[n];return SCN[n]=Object.assign(unpack(d),{sh:new Float32Array(d.sh.flat()),env:tex(d.probe,{wrap:2,done:()=>{SCN[n].lit=true}}),key:d.key,fog:d.fog||[1e4,0,1,1],fogC:d.fogC||[0,0,0],sky:d.sky,ev:d.ev||1,wet:d.wet||0})};
const TX={conc:tex(TEX.conc),flr:tex(TEX.floor),grain:tex(TEX.gloss)};
const quad=(()=>{const n=16,a=[];for(let i=0;i<n;i++){const x=i/n,y=(i+1)/n;for(const[u,v]of[[x,0],[y,0],[y,1],[x,0],[y,1],[x,1]])a.push(u-.5,.5-v,0,u,v)}const b=new Float32Array(a);return{n:n*6,v:vao(()=>{buf(gl.ARRAY_BUFFER,b);attr(0,3,FL,false,20,0);attr(3,2,FL,false,20,12)})}})();
const disc=vao(()=>{buf(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,1,1,-1,-1,1,1,-1,1].flatMap((_,i,a)=>i%2?[]:[a[i],0,a[i+1],a[i],a[i+1]])));attr(0,3,FL,false,20,0);attr(3,2,FL,false,20,12)});
const triV=vao(()=>{buf(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,3,-1,0,-1,3,0]));attr(0,3,FL,false,12,0)});
// ---------- targets ----------
const SM=slow?1024:2048,shT=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,shT);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SM,SM);for(const[k,v]of[[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
const shF=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,shF);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shT,0);gl.drawBuffers([gl.NONE]);
let RT=null;const RTS=[];const MS=slow?0:Math.min(4,gl.getParameter(gl.MAX_SAMPLES));
function target(w,h){const hit=RTS.find(r=>r.w===w&&r.h===h);if(hit)return RT=hit;if(RTS.length>1)RTS.shift().free();
 const T2=(w,h)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(Math.max(w,h)))+1,gl.RGBA16F,w,h);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t};
 const RB=(f,w,h,s)=>{const r=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,r);s?gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,f,w,h):gl.renderbufferStorage(gl.RENDERBUFFER,f,w,h);return r};
 const FB=(c,d,t)=>{const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);t?gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c,0):gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,c);if(d)gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,d);return f};
 const rw=Math.max(2,w>>1),rh=Math.max(2,h>>1),hdr=T2(w,h),rfl=T2(rw,rh),rd=RB(gl.DEPTH_COMPONENT24,rw,rh),rf=FB(rfl,rd,1),d=RB(gl.DEPTH_COMPONENT24,w,h,MS),c=MS?RB(gl.RGBA16F,w,h,MS):null,mf=MS?FB(c,d):FB(hdr,d,1),of=MS?FB(hdr,null,1):mf;
 RTS.push(RT={w,h,rw,rh,hdr,rfl,rf,mf,of,free(){gl.deleteTexture(hdr);gl.deleteTexture(rfl);[rd,d,c].forEach(r=>r&&gl.deleteRenderbuffer(r));new Set([rf,mf,of]).forEach(f=>gl.deleteFramebuffer(f))}});return RT}
const bind=(i,t)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t)};
// canvases shown on screens and labels; uploaded again only when their key changes
const PIC=new Map();const picture=c=>{let q=PIC.get(c.cv);if(!q){q={t:gl.createTexture()};PIC.set(c.cv,q);gl.bindTexture(gl.TEXTURE_2D,q.t);for(const[k,v]of[[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR]])gl.texParameteri(gl.TEXTURE_2D,k,v)}
 if(q.key!==c.key){q.key=c.key;gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,q.t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c.cv);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.generateMipmap(gl.TEXTURE_2D)}return q.t};
// ---------- small vector kit, shared with index.html ----------
const V={sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add:(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len:a=>Math.hypot(...a),norm:a=>{const l=Math.hypot(...a)||1;return a.map(x=>x/l)},mul:(a,k)=>a.map(x=>x*k)};
const mat=(X,Y,Z,P,s=[1,1,1])=>new Float32Array([X[0]*s[0],X[1]*s[0],X[2]*s[0],0,Y[0]*s[1],Y[1]*s[1],Y[2]*s[1],0,Z[0]*s[2],Z[1]*s[2],Z[2]*s[2],0,P[0],P[1],P[2],1]);
// put a mesh at P, turned by yaw about y, then pitch about x, roll about z
const place=(P,s=1,yaw=0,pitch=0,roll=0)=>{const c=Math.cos,n=Math.sin,Ry=v=>[c(yaw)*v[0]+n(yaw)*v[2],v[1],c(yaw)*v[2]-n(yaw)*v[0]],Rx=v=>[v[0],c(pitch)*v[1]-n(pitch)*v[2],n(pitch)*v[1]+c(pitch)*v[2]],Rz=v=>[c(roll)*v[0]-n(roll)*v[1],n(roll)*v[0]+c(roll)*v[1],v[2]],f=v=>Ry(Rx(Rz(v)));return mat(f([1,0,0]),f([0,1,0]),f([0,0,1]),P,Array.isArray(s)?s:[s,s,s])};
const ID=place([0,0,0]),mix1=(a,b,t)=>a+(b-a)*t;
const project=(v,q)=>{const B=v.basis||[1,0,0,0,1,0,0,0,1],r=V.sub(q,v.cam),x=r[0]*B[0]+r[1]*B[1]+r[2]*B[2],y=r[0]*B[3]+r[1]*B[4]+r[2]*B[5],z=r[0]*B[6]+r[1]*B[7]+r[2]*B[8];return[v.cx+v.F*x/z,v.cy-(v.Fy||v.F)*y/z,z]};
const lookAt=(cam,to,up)=>{const f=V.norm(V.sub(to,cam)),r=V.norm(V.cross(up,f)),u=V.cross(f,r);return[...r,...u,...f]};
function lightMatrix(k,c,r){const f=V.norm(V.mul(k,-1)),x=V.norm(V.cross(Math.abs(f[1])>.95?[0,0,1]:[0,1,0],f)),y=V.cross(f,x),d=a=>V.dot(a,c);return new Float32Array([x[0]/r,y[0]/r,f[0]/(r*2.2),0,x[1]/r,y[1]/r,f[1]/(r*2.2),0,x[2]/r,y[2]/r,f[2]/(r*2.2),0,-d(x)/r,-d(y)/r,-d(f)/(r*2.2),1])}
/* view {cx,cy,F,Fy?,cam,basis?} in picture pixels; list [{mesh,m,fade?,extra?,skip?}]; opt {shadow:{c,r,soft},sheets:[{pic,m,glow,bend}],blobs:[{m,k}],ev,power,blur} */
function draw(w,h,view,name,list,opt={}){w=Math.max(8,w);h=Math.max(8,h);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 const S=scene(name),K=S.key,R=target(w,h),basis=view.basis||[1,0,0,0,1,0,0,0,1],sd=opt.shadow||K.shadow||{c:[0,0,0],r:12},LM=lightMatrix(K.dir,sd.c,sd.r),power=opt.power===undefined?1:opt.power,L=V.norm(K.dir);
 const sheets=(opt.sheets||[]).map(s=>({...s,t:picture(s.pic)}));
 gl.bindFramebuffer(gl.FRAMEBUFFER,shF);gl.viewport(0,0,SM,SM);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(depth.p);gl.uniformMatrix4fv(depth.u.lightM,false,LM);
 gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,3);for(const q of list){if(q.skip||q.fade<.4)continue;const m=mesh(q.mesh);gl.uniform1f(depth.u.unit,m.unit);gl.uniformMatrix4fv(depth.u.M,false,q.m);for(const a of m.parts){gl.bindVertexArray(a.v);gl.drawElements(gl.TRIANGLES,a.cnt,a.type,0)}}gl.disable(gl.POLYGON_OFFSET_FILL);
 const scn=(mir,W,H,k)=>{
  const use=q=>{gl.useProgram(q.p);const u=q.u;gl.uniform2f(u.res,W,H);gl.uniform2f(u.vp,view.cx*k,view.cy*k);gl.uniform2f(u.F,view.F*k,(view.Fy||view.F)*k);gl.uniformMatrix3fv(u.basis,false,basis);gl.uniform3fv(u.cam,view.cam);gl.uniform1f(u.mirror,mir);
   if(u.env){gl.uniform1i(u.env,4);gl.uniform1i(u.shad,5);gl.uniformMatrix4fv(u.lightM,false,LM);gl.uniform3fv(u.keyD,L);gl.uniform3fv(u.keyC,K.col);gl.uniform3fv(u.sh,S.sh);gl.uniform3fv(u.fogC,S.fogC);gl.uniform4fv(u.fog,S.fog);gl.uniform1f(u.soft,sd.soft||.006);gl.uniform1f(u.power,power)}return u};
  gl.viewport(0,0,W,H);if(opt.clear)gl.clearColor(0,0,0,0);else gl.clearColor(...S.fogC,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.depthMask(true);gl.disable(gl.BLEND);if(S.sky){gl.useProgram(skyP.p);const y=skyP.u;gl.depthMask(false);gl.uniform2f(y.res,W,H);gl.uniform2f(y.vp,view.cx*k,view.cy*k);gl.uniform2f(y.F,view.F*k,(view.Fy||view.F)*k);gl.uniformMatrix3fv(y.basis,false,basis);gl.uniform3fv(y.lo,S.fogC);gl.uniform3fv(y.hi,S.sky);gl.uniform1f(y.flip,mir?-1:1);gl.bindVertexArray(triV);gl.drawArrays(gl.TRIANGLES,0,3);gl.depthMask(true)}bind(4,S.env);bind(5,shT);
  const u=use(main);bind(0,TX.conc);bind(1,TX.flr);bind(2,TX.grain);bind(3,mir?TX.grain:R.rfl);gl.uniform1i(u.conc,0);gl.uniform1i(u.flr,1);gl.uniform1i(u.grain,2);gl.uniform1i(u.refl,3);gl.uniform1f(u.wet,mir?0:S.wet);
  const AL=opt.alarm||[0,1,0,1],part=(a,own)=>{const m=a.mat,red=!own&&AL[0]>0&&/^line/.test(a.n)?AL[0]:0;gl.uniform4fv(u.alarm,AL);gl.uniform3fv(u.col,red?[mix1(m.c[0],1.1,red),mix1(m.c[1],.035,red),mix1(m.c[2],.02,red)]:m.c);gl.uniform1f(u.rough,m.r);gl.uniform1f(u.metal,m.m);gl.uniform1f(u.glow,m.e);gl.uniform1f(u.coat,m.k);gl.uniform1f(u.kind,m.t);gl.uniform1f(u.sc,m.s);gl.uniform1f(u.bump,m.b);gl.uniform1f(u.frac,own?1:K.frac||0);gl.bindVertexArray(a.v);gl.drawElements(gl.TRIANGLES,a.cnt,a.type,0)};
  gl.uniform1f(u.own,0);gl.uniform1f(u.lamp,1);gl.uniform1f(u.glass,0);gl.uniform1f(u.extra,0);gl.uniform1f(u.fade,1);gl.uniformMatrix4fv(u.M,false,ID);gl.uniform1f(u.unit,S.unit);for(const a of S.parts)if(!a.n.startsWith('glass'))part(a,0);
  gl.uniform1f(u.own,1);for(const q of list){const m=mesh(q.mesh);gl.uniform1f(u.unit,m.unit);gl.uniform1f(u.fade,q.fade===undefined?1:q.fade);gl.uniform1f(u.extra,q.extra||0);gl.uniform1f(u.lamp,q.lamp===undefined?1:q.lamp);gl.uniformMatrix4fv(u.M,false,q.m);for(const a of m.parts)part(a,1)}
  gl.enable(gl.BLEND);gl.depthMask(false);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1.5,-3);
  if(!mir&&opt.blobs){gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);const b=use(blob);gl.bindVertexArray(disc);for(const q of opt.blobs){gl.uniformMatrix4fv(b.M,false,q.m);gl.uniform1f(b.k,q.k);gl.drawArrays(gl.TRIANGLES,0,6)}}
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  if(sheets.length){const s=use(sheet);gl.uniform1i(s.tex,0);gl.bindVertexArray(quad.v);for(const q of sheets){bind(0,q.t);gl.uniformMatrix4fv(s.M,false,q.m);gl.uniform1f(s.glow,q.glow||0);gl.uniform1f(s.bend,q.bend||0);gl.uniform1f(s.alpha,q.alpha===undefined?1:q.alpha);gl.drawArrays(gl.TRIANGLES,0,quad.n)}bind(0,TX.conc)}
  if(!mir){const u=use(main);gl.uniform1f(u.own,0);gl.uniform1f(u.glass,1);gl.uniform1f(u.fade,1);gl.uniformMatrix4fv(u.M,false,ID);gl.uniform1f(u.unit,S.unit);for(const a of S.parts)if(a.n.startsWith('glass'))part(a,0)}
  gl.disable(gl.POLYGON_OFFSET_FILL);gl.depthMask(true);gl.disable(gl.BLEND)};
 if(S.wet>0&&!opt.dry){gl.bindFramebuffer(gl.FRAMEBUFFER,R.rf);scn(1,R.rw,R.rh,R.rw/w);bind(3,R.rfl);gl.generateMipmap(gl.TEXTURE_2D)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,R.mf);scn(0,w,h,1);
 if(MS){gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.mf);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,R.of);gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.disable(gl.DEPTH_TEST);gl.useProgram(lens.p);bind(0,R.hdr);gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(lens.u.hdr,0);gl.uniform2f(lens.u.res,w,h);gl.uniform1f(lens.u.cut,opt.clear?1:0);gl.uniform1f(lens.u.ev,(opt.ev||1)*S.ev*2.6);const b=opt.blur;gl.uniform4f(lens.u.blur,b?b[0]:0,b?h-b[1]:0,b?b[2]:1,b?b[3]:0);gl.bindVertexArray(triV);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);
 return cv}
return{cv,draw,V,mat,place,project,lookAt,warm(n){if(DATA.scenes[n])scene(n)},warmMesh(n){mesh(n)},has:n=>!!DATA.scenes[n]&&!!scene(n).lit,set onready(f){ready=f;if(!waiting)f()}}};
