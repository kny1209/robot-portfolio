/* 지하주차장 실시간 렌더러 (WebGL2)
   - 카메라 입력은 기존 garage()와 같다: 화면 중심 cx·cy, 초점거리 F, 카메라 위치 [x, 높이, z]
   - 콘크리트의 간접광은 미리 계산한 라이트맵(DATA.light), 차량·배관은 천장 선조명을 식으로 계산
   - 바닥 반사는 뒤집은 장면을 한 번 더 그려 흐리게 비춘다
   지원하지 않는 브라우저에서는 null을 돌려주고 index.html이 기존 렌더러를 쓴다 */
window.Garage3=(DATA,slow)=>{
const T=8.8,P=12.8,END=230,NEAR=.12,FAR=420;
const cv=document.createElement('canvas'),gl=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true});
if(!gl)return null;
const half=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');if(!half)return null;
const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
const COMMON=`#version 300 es
precision highp float;
const vec3 W=vec3(.86,.94,1.)*13.,O=vec3(1.,.27,.045)*17.,U=vec3(.88,.95,1.)*9.;
uniform vec3 cam;uniform float mirror,on,head;
// the robot's own lamp: a pool of light just ahead of the camera
vec3 lamp(vec3 p,vec3 n){vec3 d=cam-p;float q=dot(d,d);vec3 l=d*inversesqrt(q);return vec3(1.,.96,.9)*head*max(dot(n,l),0.)*smoothstep(.35,.9,-l.z)/(1.+q*.09);}
float lit(float z){return mix(.16,1.,smoothstep(on,on-16.,z));}
// light scattered towards the eye by the air around the two ceiling lines
vec3 air(vec3 c,vec3 p){float d=length(p-cam);float f=1.-exp(-max(d-10.,0.)*.0085);
 float s=smoothstep(-9.,9.,p.x);vec3 far=mix(vec3(.105,.115,.13),vec3(.20,.085,.045),s)*mix(.55,1.25,smoothstep(0.,9.,p.y))*lit(min(p.z,cam.z+60.));return mix(c,far,f*.8);}
`;
const VS=`uniform vec2 res,vp,F;
uniform mat3 rot;
vec4 proj(vec3 q){vec3 r=((mirror>.5?vec3(q.x,-q.y,q.z):q)-cam)*rot;float z=r.z,n=${NEAR},f=${FAR}.;return vec4((vp.x*2./res.x-1.)*z+2.*F.x*r.x/res.x,(1.-vp.y*2./res.y)*z+2.*F.y*r.y/res.y,(z*(f+n)-2.*f*n)/(f-n),z);}
`;
const prog=(v,f)=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}
 'p uv lv c n m'.split(' ').forEach((a,i)=>gl.bindAttribLocation(p,i,a));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 const u={};for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name]=gl.getUniformLocation(p,a.name)}return{p,u}};
// ---------- surfaces with baked light ----------
const baked=prog(COMMON+VS+`in vec3 p,c,n;in vec2 uv,lv;out vec3 wp,vc,vn;out vec2 a,l;void main(){wp=p;vc=c;vn=n;a=uv;l=lv;gl_Position=proj(p);}`,
COMMON+`in vec3 wp,vc,vn;in vec2 a,l;out vec4 o;uniform sampler2D tex,gloss,light,refl;uniform vec2 res;uniform float kind,quality;
void main(){if(mirror>.5&&wp.y<.03)discard;
 vec3 t=pow(texture(tex,a).rgb,vec3(2.2));vec3 L=texture(light,l).rgb;L=L*L*4.*lit(wp.z);L=mix(L,vec3(.95,1.,1.05)*dot(L,vec3(.3,.55,.15)),.42)+lamp(wp,vn);
 t=mix(t,vec3(dot(t,vec3(.333))),.3);if(kind<.5)t=mix(t,vec3(.215,.213,.21),.38*step(vc.r,1.));vec3 alb=t*vc;float g=.5;vec3 v=normalize(cam-wp);
 if(kind>.5){ // floor: large stains at a second scale, so the pattern never repeats in view
  g=texture(gloss,wp.xz*.071).r;vec3 b=pow(texture(tex,wp.xz*.0223+.37).rgb,vec3(2.2));alb=mix(alb,vec3(.215)*vc,.35)*(.62+b*1.9);g=mix(g,texture(gloss,wp.xz*.019+.2).r,.45);}
 vec3 col=alb*L;
 if(kind>.5&&mirror<.5){
  vec2 s=gl_FragCoord.xy/res;float d=length(cam-wp),r=mix(.95,.18,smoothstep(.22,.8,g));
  float jx=(texture(gloss,wp.xz*.9).r-.5)*.006*r;vec3 sum=vec3(0.);float w=0.;
  for(int i=-4;i<=4;i++){float k=float(i)/4.,q=exp(-k*k*2.2);sum+=textureLod(refl,s+vec2(jx,k*r*.085),1.+r*2.6).rgb*q;w+=q;}
  sum/=w;float fr=.045+.955*pow(1.-max(v.y,0.),5.);
  col+=sum*mix(.25,1.,smoothstep(.15,.75,g))*(fr*.85+.05);}
 o=vec4(air(col,wp),1.);}`);
// ---------- metal, paint, glass, lamps: lit by the lines themselves ----------
const solid=prog(COMMON+VS+`in vec3 p,c,n;in vec4 m;uniform vec3 at;uniform vec2 turn;uniform float unit,own;uniform vec3 tint;uniform vec4 mat;out vec3 wp,vc,vn;out vec4 vm;
void main(){vec3 q=p*unit,k=n;if(own>.5){q=vec3(q.y,q.z,q.x);k=vec3(n.y,n.z,n.x);vc=tint;vm=mat;}else{vc=c;vm=m;}
 wp=vec3(turn.x*q.x+turn.y*q.z,q.y,turn.x*q.z-turn.y*q.x)+at;vn=vec3(turn.x*k.x+turn.y*k.z,k.y,turn.x*k.z-turn.y*k.x);gl_Position=proj(wp);}`,
COMMON+`in vec3 wp,vc,vn;in vec4 vm;out vec4 o;
float band(float d,float w,float s){s+=w;return w/s*exp(-d*d/(s*s));}
vec3 line(vec3 n,float x,float y,vec3 L,float w){vec2 d=vec2(x,y)-wp.xy;float r=max(length(d),.25);return .5*L*w*max(dot(n.xy,d)/r,0.)/r;}
vec3 room(vec3 r,float ro){vec3 c;
 if(r.y>.02){float t=(T_-.95-wp.y)/r.y;vec2 h=wp.xz+r.xz*t;float s=.02+ro*t*.7;
  float wall=smoothstep(21.,23.,abs(h.x));float warm=smoothstep(-9.,9.,h.x);
  c=mix(vec3(.030,.031,.035),vec3(.052,.026,.018),warm);
  c+=W*band(h.x+7.3,.12,s)+O*band(h.x-7.3,.12,s)+W*.012/(1.+pow(h.x+7.3,2.))+O*.016/(1.+pow(h.x-7.3,2.));
  c+=U*band(abs(h.x)-14.5,.15,s)*smoothstep(1.7+s,1.5-s,abs(mod(h.y,6.4)-3.2));
  c=mix(c,vec3(.05),wall);c*=lit(h.y);
  c=mix(c,vec3(.05,.052,.056),smoothstep(60.,160.,t));}
 else{float t=wp.y/max(-r.y,.05);float x=wp.x+r.x*t;c=mix(vec3(.075,.078,.082),vec3(.085,.05,.035),smoothstep(-8.,8.,x));}
 return mix(c,mix(vec3(.045,.046,.05),vec3(.07,.04,.028),smoothstep(-8.,8.,wp.x)),smoothstep(.12,.0,abs(r.y))*.7);}
void main(){if(mirror>.5&&wp.y<.03)discard;
 vec3 v=normalize(cam-wp),n=normalize(vn);if(dot(n,v)<0.)n=-n;float ro=vm.x,me=vm.y,em=vm.z,coat=vm.w,on_=lit(wp.z);vec3 vcol=vc;if(coat>0.&&vn.y<-.8&&wp.y<2.){vcol*=.12;coat=0.;ro=.7;}
 if(em>0.){o=vec4(air(vc*em*(em>6.?on_:1.),wp),1.);return;}
 float side=smoothstep(-9.,9.,wp.x),low=smoothstep(-.2,1.6,wp.y),ao=mix(.22,1.,smoothstep(-.75,.35,n.y))*mix(.55,1.,low);
 vec3 E=line(n,-7.3,T_-.96,W,.2)+line(n,7.3,T_-.96,O,.2)+line(n,14.5,T_-1.1,U,.12)+line(n,-14.5,T_-1.1,U,.12);
 E=E*on_+mix(vec3(.105,.11,.118),vec3(.135,.075,.055),side)*(.75+.25*n.y)*mix(.3,1.,on_);
 E+=lamp(wp,n)*1.5;ao=mix(ao,1.,min(head,1.)*.6*exp(-max(length(cam-wp)-3.,0.)*.2));
 float nv=max(dot(n,v),0.),f5=pow(1.-nv,5.);vec3 r=reflect(-v,n);
 vec3 f0=mix(vec3(.04),vcol,me),c=vcol*(1.-me)*E*ao;
 c+=room(r,ro)*(f0+(max(vec3(1.-ro),f0)-f0)*f5)*mix(.35,1.,ao);
 if(coat>0.)c+=room(r,.015)*coat*(.04+.96*f5)*mix(.25,1.,ao);
 o=vec4(air(c,wp),1.);}`.replace(/T_/g,T.toFixed(1)));
// ---------- soft contact shadows ----------
const shade=prog(COMMON+VS+`in vec3 p;in vec2 uv;uniform vec3 at;uniform vec2 turn;out vec2 a;void main(){a=uv;vec3 q=vec3(turn.x*p.x+turn.y*p.z,p.y,turn.x*p.z-turn.y*p.x)+at;gl_Position=proj(q);}`,
COMMON+`in vec2 a;out vec4 o;void main(){vec2 q=max(abs(a)-vec2(.62,.8),0.)/vec2(.38,.2);o=vec4(0.,0.,0.,.88*pow(1.-smoothstep(0.,1.,length(q)),1.5));}`);
// ---------- lens: bloom, film curve (AgX), a little grain ----------
const lens=prog(`#version 300 es
in vec3 p;out vec2 s;void main(){s=p.xy*.5+.5;gl_Position=vec4(p.xy,0.,1.);}`,`#version 300 es
precision highp float;in vec2 s;out vec4 o;uniform sampler2D hdr;uniform vec2 res;uniform float ev,seed;
vec3 agx(vec3 v){const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 v=clamp((log2(max(A*v,1e-10))+12.47393)/16.5,0.,1.);vec3 x2=v*v,x4=x2*x2;return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;}
void main(){vec3 c=texture(hdr,s).rgb,b=vec3(0.);
 for(int i=2;i<7;i++){float l=float(i);vec2 e=exp2(l)/res*.5;b+=(textureLod(hdr,s+e,l).rgb+textureLod(hdr,s-e,l).rgb+textureLod(hdr,s+vec2(e.x,-e.y),l).rgb+textureLod(hdr,s+vec2(-e.x,e.y),l).rgb)*.25;}
 c=mix(c,b/5.,.075)*ev;c=agx(c);float y=dot(c,vec3(.2126,.7152,.0722));c=pow(max(c,0.),vec3(1.28))*1.06;c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.24);
 const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);c=B*c;
 float n=fract(sin(dot(gl_FragCoord.xy+seed,vec2(12.9898,78.233)))*43758.5453);o=vec4(clamp(c+(n-.5)*.018,0.,1.),1.);}`);
// ---------- geometry ----------
const lin=h=>[1,3,5].map(i=>(parseInt(h.slice(i,i+2),16)/255)**2.2);
const buf=(t,d)=>{const b=gl.createBuffer();gl.bindBuffer(t,b);gl.bufferData(t,d,gl.STATIC_DRAW);return b};
const vao=fn=>{const v=gl.createVertexArray();gl.bindVertexArray(v);fn();gl.bindVertexArray(null);return v};
const at=(i,n,type,norm,stride,off)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,type,norm,stride,off)};
const FL=gl.FLOAT;
const SURF={};// name -> floats: p3 uv2 lv2 c3 n3
const A=DATA.atlas,S=A.size,uvl=(n,u,v)=>{const[x,y,w,h]=A[n];return[(x+.5+u*(w-1))/S,(y+.5+v*(h-1))/S]};
const face=(k,p,uv,lm,c,n)=>{const a=SURF[k]||(SURF[k]=[]);for(const i of[0,1,2,0,2,3])a.push(...p[i],...uv[i],...lm[i],...c,...n)};
const floorL=(x,z)=>uvl('floor',(x+22)/44,(((z+P/2)%P+P)%P)/P);
// painted marks on the floor; cut at the light tile's edge so the baked light stays continuous
const paint=(k,x0,x1,z0,z1,c,uv)=>{let a=z0;while(a<z1-1e-6){const e=Math.min(z1,(Math.floor((a+P/2)/P+1e-6)+1)*P-P/2),V=z=>uv?(z-z0)/(z1-z0):z/7,L=(x,z,hi)=>{const q=uvl('floor',(x+22)/44,hi&&Math.abs(((z+P/2)%P+P)%P)<1e-6?1:(((z+P/2)%P+P)%P)/P);return q};
 face(k,[[x0,0,a],[x1,0,a],[x1,0,e],[x0,0,e]],[[uv?0:x0/7,V(a)],[uv?1:x1/7,V(a)],[uv?1:x1/7,V(e)],[uv?0:x0/7,V(e)]],[L(x0,a),L(x1,a),L(x1,e,1),L(x0,e,1)],c,[0,1,0]);a=e}};
const full=n=>[uvl(n,0,0),uvl(n,1,0),uvl(n,1,1),uvl(n,0,1)];
const con=[.86,.85,.84],cei=[.62,.62,.66];
for(let k=-1;k*P<END;k++){const c=k*P,a=c-P/2,b=c+P/2,sh=k*.37;
 paintFloor(a,b);
 face('conc',[[-22,T,b],[22,T,b],[22,T,a],[-22,T,a]],[[-22/9,b/9],[22/9,b/9],[22/9,a/9],[-22/9,a/9]],[uvl('ceil',0,0),uvl('ceil',1,0),uvl('ceil',1,1),uvl('ceil',0,1)],cei,[0,-1,0]);
 for(const y of[c-3.2,c+3.2]){const z=T-.8,e=.35;
  face('conc',[[-22,z,y+e],[22,z,y+e],[22,z,y-e],[-22,z,y-e]],[[0,.03],[5,.03],[5,.1],[0,.1]],full('bb0'),cei,[0,-1,0]);
  face('conc',[[-22,z,y-e],[22,z,y-e],[22,T,y-e],[-22,T,y-e]],[[0,.12],[5,.12],[5,.21],[0,.21]],full('bn'),cei,[0,0,-1]);
  face('conc',[[22,z,y+e],[-22,z,y+e],[-22,T,y+e],[22,T,y+e]],[[0,.12],[5,.12],[5,.21],[0,.21]],full('bf'),cei,[0,0,1])}
 for(const[q,t]of[[-1,'L'],[1,'R']]){const X=q*22,w=q>0?[[X,0,b],[X,0,a],[X,T,a],[X,T,b]]:[[X,0,a],[X,0,b],[X,T,b],[X,T,a]];
  face('conc',w,[[0,0],[P/8.8,0],[P/8.8,1],[0,1]],full('wall'+t),con,[-q,0,0]);
  const x=q*8.2,e=.55,F={n:[[x-e,c-e],[x+e,c-e],[0,0,-1]],f:[[x+e,c+e],[x-e,c+e],[0,0,1]],l:[[x-e,c+e],[x-e,c-e],[-1,0,0]],r:[[x+e,c-e],[x+e,c+e],[1,0,0]]};
  for(const d in F){const[g,h,n]=F[d],m='col'+t+d,u0=.06+sh%1+(d.charCodeAt(0)%4)*.24,cut=(y0,y1,o,col,k='conc')=>{const G=[g[0]+n[0]*o-(h[0]-g[0])*o/1.1,g[1]+n[2]*o-(h[1]-g[1])*o/1.1],H=[h[0]+n[0]*o+(h[0]-g[0])*o/1.1,h[1]+n[2]*o+(h[1]-g[1])*o/1.1];
    face(k,[[G[0],y0,G[1]],[H[0],y0,H[1]],[H[0],y1,H[1]],[G[0],y1,G[1]]],[[u0,y0/8.8+.06],[u0+.125,y0/8.8+.06],[u0+.125,y1/8.8+.06],[u0,y1/8.8+.06]],[uvl(m,0,y0/T),uvl(m,1,y0/T),uvl(m,1,y1/T),uvl(m,0,y1/T)],col,n)};
   cut(0,T,0,con);cut(0,1.55,.012,[.13,.135,.145]);cut(1.62,1.68,.012,q>0?[1.1,.36,.08]:[1.5,1.5,1.5])}}}
face('conc',[[-22,0,END-4],[22,0,END-4],[22,T,END-4],[-22,T,END-4]],[[0,0],[5,0],[5,1],[0,1]],[uvl('colLn',.5,0),uvl('colLn',.5,0),uvl('colLn',.5,1),uvl('colLn',.5,1)],con,[0,0,-1]);
function paintFloor(a,b){const fu=(x,z)=>[x/14,z/14];face('floor',[[-22,0,a],[22,0,a],[22,0,b],[-22,0,b]],[fu(-22,a),fu(22,a),fu(22,b),fu(-22,b)],[uvl('floor',0,0),uvl('floor',1,0),uvl('floor',1,1),uvl('floor',0,1)],[.92,.97,1.04],[0,1,0])}
const LINE=[1.75,1.74,1.68];
for(const q of[-1,1]){paint('mark',q*7.3-.07,q*7.3+.07,-6.4,END,LINE);for(let z=0;z<END;z+=6.4)paint('mark',q<0?-20.6:7.37,q<0?-7.37:20.6,z-.07,z+.07,LINE)}
for(let n=0;n<30;n++)paint('aruco',-.36,.36,n*5.4,n*5.4+1.3,[1.25,1.25,1.25],1);
const SB={};const upSurf=(k,name)=>{const d=new Float32Array(SURF[k]),b=buf(gl.ARRAY_BUFFER,d);delete SURF[k];return SB[name||k]={n:d.length/13,v:vao(()=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);at(0,3,FL,0,52,0);at(1,2,FL,0,52,12);at(2,2,FL,0,52,20);at(3,3,FL,0,52,28);at(4,3,FL,0,52,40)})}};
for(const k of['floor','conc','mark','aruco'])upSurf(k);
// the bay the pickup stands in, once seen from the side and once from the front
const Zs=99.4;
{const r=(x0,x1,z0,z1)=>{const w=.075;paint('mark',x0-w,x1+w,z0-w,z0+w,LINE);paint('mark',x0-w,x1+w,z1-w,z1+w,LINE);paint('mark',x0-w,x0+w,z0,z1,LINE);paint('mark',x1-w,x1+w,z0,z1,LINE)};
 r(-6.6,6.6,Zs-1.5,Zs+4.4);upSurf('mark','baySide');r(-3.3,3.3,Zs-1.6,Zs+11);upSurf('mark','bayFront')}
// props: p3 n3 c3 m4
const G=[];const put=(p,n,c,m)=>G.push(...p,...n,...c,...m);
const M={steel:[.3,1,0,0],galv:[.42,1,0,0],paint:[.32,0,0,.5],dark:[.6,.2,0,0],rub:[.85,0,0,0]};
const q4=(p,n,c,m)=>{for(const i of[0,1,2,0,2,3])put(p[i],Array.isArray(n[0])?n[i]:n,c,m)};
const box=(x0,x1,y0,y1,z0,z1,c,m)=>{c=typeof c==='string'?lin(c):c;q4([[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0]],[0,0,-1],c,m);q4([[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],[0,0,1],c,m);q4([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],[-1,0,0],c,m);q4([[x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0]],[1,0,0],c,m);q4([[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],[0,1,0],c,m);q4([[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],[0,-1,0],c,m)};
const tube=(ax,x,y,a,b,r,c,m,N=14)=>{c=lin(c);const w=(t,z)=>ax==='z'?[x+Math.cos(t)*r,y+Math.sin(t)*r,z]:[z,y+Math.sin(t)*r,x+Math.cos(t)*r],k=t=>ax==='z'?[Math.cos(t),Math.sin(t),0]:[0,Math.sin(t),Math.cos(t)];
 for(let i=0;i<N;i++){const s=i/N*6.2832,e=(i+1)/N*6.2832;q4([w(s,a),w(e,a),w(e,b),w(s,b)],[k(s),k(e),k(e),k(s)],c,m)}};
const PZ0=-6;
for(const[x,L]of[[-7.3,[.86,.94,1]],[7.3,[1,.27,.045]]]){const e=x<0?13:17;
 for(let z=PZ0;z<END;z+=6.4){box(x-.08,x+.08,T-1.02,T-.9,z,z+6.32,L,[0,0,e,0]);box(x-.19,x+.19,T-.9,T-.8,z,z+6.4,'#2a2c30',M.dark);box(x-.19,x-.13,T-1.0,T-.9,z,z+6.4,'#34373c',M.dark);box(x+.13,x+.19,T-1.0,T-.9,z,z+6.4,'#34373c',M.dark)}}
for(let z=3.2;z<END;z+=6.4)for(const q of[-1,1]){const x=q*14.5;box(x-.15,x+.15,T-1.15,T-1.05,z-1.6,z+1.6,[.88,.95,1],[0,0,9,0]);box(x-.24,x+.24,T-1.05,T-.95,z-1.7,z+1.7,'#c9ccd0',M.paint);for(const o of[-1.2,1.2])box(x-.015,x+.015,T-.95,T,z+o-.015,z+o+.015,'#777b80',M.galv)}
const run=(x,y,r,c,m,every,ph)=>{for(let z=PZ0;z<END;z+=every){tube('z',x,y,z,z+every,r,c,m);tube('z',x,y,z+ph,z+ph+.2,r*1.28,'#8d9196',M.galv);box(x-.02,x+.02,y+r,T,z+ph+.7,z+ph+.74,'#777b80',M.galv);box(x-r*1.2,x+r*1.2,y-r*1.12,y-r*1.02,z+ph+.66,z+ph+.78,'#777b80',M.galv)}};
run(-3.0,T-1.32,.2,'#8c1d12',M.paint,6.4,1.1);run(4.6,T-1.32,.17,'#8c1d12',M.paint,6.4,3.4);run(5.5,T-1.32,.3,'#b9bdc1',M.galv,6.4,1.9);run(6.35,T-1.25,.13,'#c9cbcc',M.paint,6.4,4.2);
run(-2.35,T-1.2,.06,'#b9bdc1',M.steel,6.4,.5);run(-2.13,T-1.2,.06,'#b9bdc1',M.steel,6.4,.5);
for(let z=PZ0;z<END;z+=3.2){box(-5.35,-3.85,T-1.6,T-.92,z,z+3.14,'#a9adb2',M.galv);box(-5.42,-3.78,T-1.67,T-.86,z+3.1,z+3.24,'#81858a',M.galv);for(const x of[-5.38,-3.82])box(x-.02,x+.02,T-.9,T,z+.5,z+.54,'#777b80',M.galv)}
for(let z=1.4;z<END;z+=6.4)for(const x of[-3.0,4.6]){box(x-.03,x+.03,T-1.75,T-1.5,z-.03,z+.03,'#b58a3a',M.steel);box(x-.1,x+.1,T-1.78,T-1.75,z-.1,z+.1,'#c9a050',M.steel)}
for(const o of[0,.8])box(.9+o,.96+o,T-1.12,T-.94,PZ0,END,'#9b9fa4',M.galv);for(let z=PZ0;z<END;z+=.8)box(.9,1.76,T-1.1,T-1.06,z,z+.08,'#9b9fa4',M.galv);
for(let k=0;k<4;k++)tube('z',1.08+k*.17,T-1.01,PZ0,END,.06,['#15171a','#24272b','#15171a','#1c2c44'][k],M.rub,7);
for(let z=16;z<END;z+=25.6)tube('x',z,T-1.0,-13,13,.14,'#b9bdc1',M.galv,12);
for(let z=0;z<END;z+=6.4)for(const q of[-1,1])for(const o of[1.9,4.5])box(q*19.9-.17,q*19.9+.17,0,.24,z+o-.75,z+o+.75,'#1b1c1f',M.rub);
for(let k=-1;k*P<END;k++)for(const q of[-1,1])for(const i of[-1,1])for(const j of[-1,1]){const x=q*8.2+i*.565,z=k*P+j*.565;for(let s=0;s<5;s++)box(x-.05,x+.05,.1+s*.28,.1+s*.28+.27,z-.05,z+.05,s%2?'#141517':'#c98f12',M.rub)}
const gd=new Float32Array(G),gb=buf(gl.ARRAY_BUFFER,gd);G.length=0;
const props={n:gd.length/13,v:vao(()=>{gl.bindBuffer(gl.ARRAY_BUFFER,gb);at(0,3,FL,0,52,0);at(4,3,FL,0,52,12);at(3,3,FL,0,52,24);at(5,4,FL,0,52,36)})};
// cars, unpacked from the binary the model script wrote
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
//          paint           trim            glass            chrome            under            tail             tail on       head glass        drl            tyre           rim              plate
const CM=[[null,.3,.25,0,1],['#101113',.5,0,0,0],['#05070a',.02,0,0,1],['#c4c7ca',.14,1,0,0],['#2b2d30',.38,.8,0,0],['#5a0705',.12,0,0,1],['#ff2414',0,0,1.6,0],['#8c97a1',.06,.6,0,1],['#eef4ff',0,0,.0,0],['#0d0e0f',.8,0,0,0],['#8f9397',.26,1,0,0],['#cfd0ce',.5,0,0,0]].map(([c,...m])=>({c:c&&lin(c),m}));
const CARS=Object.fromEntries(Object.entries(DATA.cars).map(([n,{b,parts}])=>{const d=un64(b);return[n,parts.map(([k,vo,vn,io,cnt])=>{const V=buf(gl.ARRAY_BUFFER,d.subarray(vo,vo+vn*12));gl.bindVertexArray(null);let I;const v=vao(()=>{I=buf(gl.ELEMENT_ARRAY_BUFFER,d.subarray(io,io+cnt*2));gl.bindBuffer(gl.ARRAY_BUFFER,V);at(0,3,gl.SHORT,false,12,0);at(4,3,gl.BYTE,true,12,8)});return{k,cnt,v}})]}));
const sh=(()=>{const d=new Float32Array([-1,-1,1,-1,1,1,-1,-1,1,1,-1,1].flatMap((_,i,a)=>i%2?[]:[a[i]*3.1,.012,a[i+1]*6.9,a[i],a[i+1]])),b=buf(gl.ARRAY_BUFFER,d);return vao(()=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);at(0,3,FL,0,20,0);at(1,2,FL,0,20,12)})})();
const tri=(()=>{const b=buf(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,3,-1,0,-1,3,0]));return vao(()=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);at(0,3,FL,0,12,0)})})();
// ---------- textures ----------
let left=0,ready=()=>{};const tex=(src,wrap,mip=true)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([110,110,110,255]));
 const up=im=>{gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);const w=wrap?gl.REPEAT:gl.CLAMP_TO_EDGE;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,w);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,w);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);if(mip){gl.generateMipmap(gl.TEXTURE_2D);if(aniso&&!slow)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,8)}};
 if(typeof src==='string'){left++;const im=new Image();im.onload=()=>{up(im);if(!--left)ready()};im.src=src}else up(src);return t};
const solidC=(n,fn)=>{const c=document.createElement('canvas');c.width=c.height=n;fn(c.getContext('2d'),n);return c};
const TX={floor:tex(DATA.floor,1),gloss:tex(DATA.gloss,1),conc:tex(DATA.conc,1),light:tex(DATA.light,0,false),
 mark:tex(solidC(256,(x,n)=>{x.fillStyle='#bdbcb6';x.fillRect(0,0,n,n);for(let i=0;i<900;i++){const r=Math.sin(i*91.7)*4e4,a=r-Math.floor(r),q=Math.sin(i*37.3)*4e4,b=q-Math.floor(q);x.fillStyle=i%3?'rgba(70,70,70,.13)':'rgba(235,235,230,.18)';x.fillRect(a*n,b*n,2+a*9,1+b*4)}}),1),
 aruco:tex(solidC(256,(x,n)=>{x.fillStyle='#d6d5d0';x.fillRect(0,0,n,n);x.fillStyle='#17181a';x.fillRect(22,22,212,212);const c=212/6,h=(a,b)=>{const v=Math.sin(a*12.9898+b*78.233)*43758.5453;return v-Math.floor(v)};x.fillStyle='#d6d5d0';for(let i=1;i<5;i++)for(let j=1;j<5;j++)if(h(i*3+1,j*5+2)>.5)x.fillRect(22+i*c,22+j*c,c+.5,c+.5)}),0)};
// ---------- targets ----------
let RT=null;const MS=slow?0:Math.min(4,gl.getParameter(gl.MAX_SAMPLES));
function target(w,h){if(RT&&RT.w===w&&RT.h===h)return RT;if(RT)for(const k in RT.del)RT.del[k]();
 const T2=(w,h)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(Math.max(w,h)))+1,gl.RGBA16F,w,h);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t};
 const RB=(f,w,h,s)=>{const r=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,r);s?gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,f,w,h):gl.renderbufferStorage(gl.RENDERBUFFER,f,w,h);return r};
 const FB=(c,d,isTex)=>{const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);isTex?gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,c,0):gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,c);if(d)gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,d);return f};
 const rw=Math.max(2,w>>1),rh=Math.max(2,h>>1),hdr=T2(w,h),rfl=T2(rw,rh),rd=RB(gl.DEPTH_COMPONENT24,rw,rh),rf=FB(rfl,rd,1),d=RB(gl.DEPTH_COMPONENT24,w,h,MS),c=MS?RB(gl.RGBA16F,w,h,MS):null,mf=MS?FB(c,d):FB(hdr,d,1),of=MS?FB(hdr,null,1):mf;
 return RT={w,h,rw,rh,hdr,rfl,rf,mf,of,del:[()=>[hdr,rfl].forEach(t=>gl.deleteTexture(t)),()=>[rd,d,c].forEach(t=>t&&gl.deleteRenderbuffer(t)),()=>new Set([rf,mf,of]).forEach(f=>gl.deleteFramebuffer(f))]}}
const bind=(i,t)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t)};
const PAINT=['#b9bbbd','#1b1d20','#6c7178','#8d9092','#25344a','#d2d0ca','#0f1113','#7a2413'].map(lin);
/* view: {cx,cy,F,cam:[x,y,z]} in pixels of the w×h picture; list: [{car,at,turn,paint}]; opt: {bay,on,ev} */
function draw(w,h,view,list,opt={}){w=Math.max(8,w);h=Math.max(8,h);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 const R=target(w,h),on=opt.on===undefined?1e4:opt.on;
 const scene=(mir,W_,H_,s)=>{const use=q=>{gl.useProgram(q.p);const u=q.u;gl.uniform2f(u.res,W_,H_);gl.uniform2f(u.vp,view.cx*s,view.cy*s);gl.uniform2f(u.F,view.F*s,view.F*s);gl.uniform3fv(u.cam,view.cam);gl.uniformMatrix3fv(u.rot,false,view.basis||[1,0,0,0,1,0,0,0,1]);gl.uniform1f(u.mirror,mir);if(u.on)gl.uniform1f(u.on,on);if(u.head)gl.uniform1f(u.head,opt.head||0);return u};
  gl.viewport(0,0,W_,H_);gl.clearColor(.06,.055,.055,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND);
  let u=use(baked);gl.uniform1i(u.tex,0);gl.uniform1i(u.gloss,1);gl.uniform1i(u.light,2);gl.uniform1i(u.refl,3);bind(1,TX.gloss);bind(2,TX.light);bind(3,mir?TX.gloss:R.rfl);
  const surf=(n,t,k)=>{const q=SB[n];bind(0,TX[t]);gl.uniform1f(u.kind,k);gl.bindVertexArray(q.v);gl.drawArrays(gl.TRIANGLES,0,q.n)};
  surf('conc','conc',0);
  if(!mir){surf('floor','floor',1);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-2);surf('mark','mark',0);if(!opt.bay)surf('aruco','aruco',0);if(opt.bay)surf(opt.bay,'mark',0);gl.disable(gl.POLYGON_OFFSET_FILL);
   const s=use(shade);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-2,-4);gl.bindVertexArray(sh);for(const c of list){gl.uniform3fv(s.at,c.at);gl.uniform2f(s.turn,...turn(c.turn));gl.drawArrays(gl.TRIANGLES,0,6)}gl.disable(gl.POLYGON_OFFSET_FILL);gl.depthMask(true);gl.disable(gl.BLEND)}
  u=use(solid);gl.uniform1f(u.own,0);gl.uniform1f(u.unit,1);gl.uniform3f(u.at,0,0,0);gl.uniform2f(u.turn,1,0);gl.bindVertexArray(props.v);gl.drawArrays(gl.TRIANGLES,0,props.n);
  gl.uniform1f(u.own,1);gl.uniform1f(u.unit,1/2000);
  for(const c of list){const far=c.at[2]-view.cam[2];if(mir&&far>42)continue;gl.uniform3fv(u.at,c.at);gl.uniform2f(u.turn,...turn(c.turn));
   for(const q of CARS[c.car]){if((far>48||mir)&&(q.k===4||q.k===10||q.k===11))continue;const m=q.k===6&&c.car!=='truck'?CM[5]:CM[q.k];gl.uniform3fv(u.tint,m.c||PAINT[c.paint]||c.paint);gl.uniform4fv(u.mat,m.m);gl.bindVertexArray(q.v);gl.drawElements(gl.TRIANGLES,q.cnt,gl.UNSIGNED_SHORT,0)}}};
 gl.bindFramebuffer(gl.FRAMEBUFFER,R.rf);scene(1,R.rw,R.rh,R.rw/w);bind(3,R.rfl);gl.generateMipmap(gl.TEXTURE_2D);
 gl.bindFramebuffer(gl.FRAMEBUFFER,R.mf);scene(0,w,h,1);
 if(MS){gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.mf);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,R.of);gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h);gl.disable(gl.DEPTH_TEST);gl.useProgram(lens.p);bind(0,R.hdr);gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(lens.u.hdr,0);gl.uniform2f(lens.u.res,w,h);gl.uniform1f(lens.u.ev,(opt.ev||1)*2.6);gl.uniform1f(lens.u.seed,0);gl.bindVertexArray(tri);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);
 return cv}
const turn=t=>[[1,0],[0,1],[-1,0],[0,-1]][t&3];
return{cv,draw,Zs,set onready(f){ready=f;if(!left)f()}}};
