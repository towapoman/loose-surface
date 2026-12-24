// ---------- frame pipeline: shadows, scene, air and reflections, dust, motion blur, glow, grade ----------
// px: pixels in the finished picture. canvas: most device pixels per page pixel. min: smallest share of px drawn per frame, the rest is rebuilt from earlier frames. lush: how far out the undergrowth keeps all its blades.
const QUALITY = {
  low: { px: 0.72e6, canvas: 1.0, grass: 42, trees: 320, blur: 0, dust: 0.6, min: 0.5, shadow: 1536, air: 5, relief: 0, near: 24, lush: 0.55 },
  medium: { px: 1.05e6, canvas: 1.5, grass: 58, trees: 420, blur: 1, dust: 0.85, min: 0.5, shadow: 2048, air: 7, relief: 4, near: 26, lush: 0.8 },
  high: { px: 2.1e6, canvas: 2, grass: 76, trees: 560, blur: 1, dust: 1, min: 0.6, shadow: 3072, air: 10, relief: 7, near: 32, lush: 1.05 },
  ultra: { px: 3.8e6, canvas: 2, grass: 96, trees: 700, blur: 1, dust: 1, min: 0.67, shadow: 4096, air: 16, relief: 12, near: 38, lush: 1.5 },
};
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, JN = 32, JIT = Array.from({ length: JN }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]);      // sub-pixel offsets, one per frame
class Pipeline {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' }); r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; this.gl = r.getContext();
    this.shC = this.shadowRT(1024); SH.uShC.value = this.shC.depthTexture;
    this.camT = new THREE.OrthographicCamera(-55, 55, 55, -55, 1, 260); this.camC = new THREE.OrthographicCamera(-3.6, 3.6, 3.6, -3.6, 1, 16); this.shAt = new THREE.Vector3(1e9, 0, 0); this.depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.BufferGeometry()); this.quad.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const VS = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', P = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }), V2 = (x, y) => ({ value: new THREE.Vector2(x, y) }), T = () => ({ value: null });
    const U = this.U = { tA: T(), tD: T(), tP: T(), tG: T(), tE: T(), tF: T(), sc: V2(1, 1), sun: { value: new THREE.Vector3() }, inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, blur: { value: 1 }, expo: { value: 1 }, time: { value: 0 }, px: V2(), fade: { value: 1 }, asp: { value: 1.6 }, tT: T(), tH: T(), tO: T(), car: { value: new THREE.Matrix4() }, keep: { value: 0 }, vp: { value: new THREE.Vector4() }, nf: V2(0.1, 900), fr: { value: 0 }, jit: V2(), wh: V2(), hw: V2(), dof: V2(), eye: { value: new THREE.Vector3() }, sunQ: { value: new THREE.Vector3() }, upQ: { value: new THREE.Vector3() }, steps: { value: 7 }, adapt: { value: 1 } };
    // Half-size pass for everything that hangs in or leans on the air: corner darkening, small contact shadows, mist lit by the sun
    // coming through the trees, and reflections in standing water. Alpha is what is left of the picture behind it, colour is what is added.
    this.mAir = P(`precision highp float;` + LIGHT + `uniform sampler2D tD,tA; uniform vec2 sc,nf,px; uniform vec4 vp; uniform float fr; uniform mat4 inv; uniform vec3 eye,sunQ,upQ; uniform vec2 wh; uniform int steps;
      float Z(vec2 u){ return nf.x*nf.y/(nf.y-textureLod(tD,clamp(u,.001,.999)*sc,0.).r*(nf.y-nf.x)); } vec3 Q(vec2 u){ float z=Z(u); return vec3((u*2.-1.)*vp.xy*z,z); } vec2 S(vec3 q){ return q.xy/(q.z*vp.xy)*.5+.5; }
      void main(){ vec2 v=(min(floor(gl_FragCoord.xy)*2.,wh-1.)+.5)/wh; vec3 p=Q(v); float n0=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))+fr*.6180340), ao=1., keep=1.; vec3 add=vec3(0.);
        vec4 wf=inv*vec4(v*2.-1.,1.,1.); vec3 rd=normalize(wf.xyz/wf.w-eye), W=eye+rd*length(p); float lz=length(p)/p.z;
        if(p.z<85.){ vec2 e=px*1.5/sc; vec3 a=Q(v+vec2(e.x,0.))-p,b=p-Q(v-vec2(e.x,0.)),c=Q(v+vec2(0.,e.y))-p,d=p-Q(v-vec2(0.,e.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); if(n.z>0.) n=-n;
          float R=min(mix(.55,1.9,smoothstep(4.,40.,p.z)),p.z*.30), r=min(R/(p.z*vp.y*2.),.16), s=0., t=6.2831853*n0;
          for(int i=0;i<6;i++){ float f=(float(i)+.5)/6.; t+=2.3999632; vec3 w=Q(v+vec2(cos(t)*vp.y/vp.x,sin(t))*r*sqrt(f))-p; float l=dot(w,w); s+=max(0.,dot(w,n)-.012*p.z*.25-.01)/(l+.06*R)*step(l,R*R*4.); }
          float o=max(0.,1.-s*R*.40); ao=mix(o*o,1.,smoothstep(50.,85.,p.z));
          if(p.z<34.){ float L=min(.10+p.z*.045,.8), k=0.; for(int i=0;i<5;i++){ float f=(float(i)+n0)/5.; vec3 q=p+sunQ*L*f*f+n*.012; vec2 u=S(q); float z=Z(u), g=q.z-z; if(g>.012+p.z*.0022&&g<.14+L*.55){ k=1.-f*.55; break; } } if(k>0.){ float lit=treeShadow1(W+vec3(0.,.05,0.),1.); ao*=1.-.62*k*lit*(1.-smoothstep(22.,34.,p.z)); } } }
        // sunbeams: walk along the view ray and ask the shadow map whether each bit of mist is lit
        float len=min(length(p),95.), T=1., pt=0.; float N=float(steps), mu=max(dot(rd,uSun),0.), ph=.055+.62*pow(mu,8.)+.24*mu*mu*mu; vec3 sc3=uSunCol*ph, am=uFogCol*.34;
        for(int i=0;i<16;i++){ if(i>=steps) break; float f=(float(i)+n0)/N, tt=len*f*f, dt=len*(2.*f)/N; vec3 q=eye+rd*tt; vec3 s=shadeAt(q); float h=q.y-uMist, den=.0048*exp(-max(h,0.)*.17)+.0021*exp(-max(h,0.)*.04); den*=.75+.5*sin(q.x*.11+uTime*.05)*sin(q.z*.13-uTime*.04);
          float lit=treeShadow1(q,s.r), st=exp(-den*dt); vec3 e=sc3*lit+am*mix(.35,1.,s.g); add+=T*(1.-st)*e; T*=st; }
        // reflections in puddles, traced through the picture itself
        float wa=textureLod(tA,v*sc,0.).a; if(wa>.54&&wa<.985){ float F=(1.-wa)/.45; vec3 nn=normalize(upQ+vec3(sin(W.x*7.+uTime*2.)+sin(W.z*11.),0.,cos(W.z*9.-uTime*1.7))*.006), r=reflect(normalize(p),nn); float t=.12+.10*n0, pt=0.; vec4 hit=vec4(0.);
          for(int i=0;i<18;i++){ vec3 q=p+r*t; if(q.z<nf.x) break; vec2 u=S(q); if(any(lessThan(u,vec2(.002)))||any(greaterThan(u,vec2(.998)))) break; float z=Z(u); if(q.z>z+.02&&q.z-z<.35+(t-pt)*1.6){ float a=pt,b=t; for(int j=0;j<4;j++){ float m=(a+b)*.5; vec3 k=p+r*m; if(k.z>Z(S(k))+.02) b=m; else a=m; } u=S(p+r*b); vec2 ed=smoothstep(vec2(0.),vec2(.07),u)*smoothstep(vec2(0.),vec2(.07),1.-u); hit=vec4(min(textureLod(tA,u*sc,0.).rgb,vec3(20.)),ed.x*ed.y); break; } pt=t; t*=1.42; }
          float k=F*hit.a; add+=hit.rgb*k*T; keep=1.-k; }
        gl_FragColor=vec4(add,ao*T*keep); }`, Object.assign({}, SH, U));
    // smooth the grain out of that pass without letting it leak across edges in depth
    this.mSoft = P(`precision highp float; precision highp int; uniform sampler2D tO,tD; uniform vec2 wh,hw,nf; float zl(ivec2 p){ return nf.x*nf.y/(nf.y-texelFetch(tD,min(p*2,ivec2(wh)-1),0).r*(nf.y-nf.x)); }
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy),im=ivec2(hw)-1; float z=zl(c),w=1.,w2=1.; vec4 s=texelFetch(tO,c,0); for(int i=0;i<8;i++){ ivec2 q=clamp(c+(i<4?ivec2(i==0?1:i==1?-1:0,i==2?1:i==3?-1:0):ivec2((i&1)*2-1,((i>>1)&1)*2-1)),ivec2(0),im); float y=zl(q),d=abs(y-z)/z,k=exp(-d*d*900.),k2=1./(1.+d*d*40.); vec4 t=texelFetch(tO,q,0); s.a+=t.a*k; w+=k; s.rgb+=t.rgb*clamp(min(z,95.)/min(y,95.),.3,4.)*k2; w2+=k2; } gl_FragColor=vec4(s.rgb/w2,s.a/w); }`, Object.assign({}, U, { tO: T() }));
    // temporal anti-aliasing: blend with the previous frame, following every surface back to where it was
    this.mTAA = P(`precision highp float; precision highp int; uniform sampler2D tA,tD,tH,tO; uniform vec2 sc,wh,jit,nf,hw,px; uniform mat4 inv,prev,car; uniform float keep; varying vec2 v;
      vec3 F(vec3 c){ c=min(c,vec3(60.)); return c/(1.+max(c.r,max(c.g,c.b))); } vec3 G(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),.012); } vec3 Y(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,-.25*c.r+.5*c.g-.25*c.b); } vec3 X(vec3 y){ float t=y.x-y.z; return vec3(t+.5*y.y,y.x+y.z,t-.5*y.y); }
      float zl(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
      vec4 past(vec2 h){ vec2 T=1./px,P=h*T,c=floor(P-.5)+.5,f=P-c,f2=f*f,f3=f2*f,w0=f2-.5*(f3+f),w1=1.5*f3-2.5*f2+1.,w3=.5*(f3-f2),w2=1.-w0-w1-w3,w=w1+w2,a=(c+w2/w)*px,b=(c-1.)*px,e=(c+2.)*px;       // sharp lookup, so detail survives being carried from frame to frame
        vec4 m=textureLod(tH,a,0.); float k=w.x*w.y,k1=w.x*w0.y,k2=w0.x*w.y,k3=w3.x*w.y,k4=w.x*w3.y; vec3 s=F(m.rgb)*k+F(textureLod(tH,vec2(a.x,b.y),0.).rgb)*k1+F(textureLod(tH,vec2(b.x,a.y),0.).rgb)*k2+F(textureLod(tH,vec2(e.x,a.y),0.).rgb)*k3+F(textureLod(tH,vec2(a.x,e.y),0.).rgb)*k4; return vec4(max(s/(k+k1+k2+k3+k4),0.),m.a); }
      void main(){ vec2 pr=v*wh-jit, b=floor(pr), f=pr-b-.5; ivec2 i0=ivec2(0),im=ivec2(wh)-1,ip=clamp(ivec2(b),i0,im); float d0=texelFetch(tD,ip,0).r, z0=zl(d0);
        ivec2 h0=ip/2,h1=min(h0+(ip&1),ivec2(hw)-1); vec4 o=vec4(0.); float ow=1e-5,o2=1e-5; for(int i=0;i<4;i++){ ivec2 q=ivec2((i&1)==0?h0.x:h1.x,i<2?h0.y:h1.y); float zq=zl(texelFetch(tD,min(q*2,im),0).r),dz=abs(zq-z0)/z0,w=1./(.006+dz); vec4 t=texelFetch(tO,q,0); float k=1./(.10+dz); o.rgb+=t.rgb*clamp(min(z0,95.)/min(zq,95.),.3,6.)*k; o2+=k; o.a+=t.a*w; ow+=w; }
        o.a/=ow; o.rgb/=o2;       // only mix in neighbours at the same distance; mist grows with distance
        ivec2 pn=min(ip+ivec2(0,1),im),ps=max(ip-ivec2(0,1),i0),pe=ivec2(min(ip.x+1,im.x),ip.y),pw=ivec2(max(ip.x-1,0),ip.y); vec4 a=texelFetch(tA,ip,0);
        vec4 cn=texelFetch(tA,pn,0),cs=texelFetch(tA,ps,0),ce=texelFetch(tA,pe,0),cw=texelFetch(tA,pw,0); vec3 yc=Y(F(a.rgb*o.a+o.rgb)),yn=Y(F(cn.rgb*o.a+o.rgb)),ys=Y(F(cs.rgb*o.a+o.rgb)),yr=Y(F(ce.rgb*o.a+o.rgb)),yl=Y(F(cw.rgb*o.a+o.rgb));
        vec3 mu=(yc+yn+ys+yr+yl)*.2, sg=sqrt(max((yc*yc+yn*yn+ys*ys+yr*yr+yl*yl)*.2-mu*mu,0.));
        float q0=exp(-2.4*dot(f,f)),q1=exp(-2.4*dot(f-vec2(0.,1.),f-vec2(0.,1.))),q2=exp(-2.4*dot(f+vec2(0.,1.),f+vec2(0.,1.))),q3=exp(-2.4*dot(f-vec2(1.,0.),f-vec2(1.,0.))),q4=exp(-2.4*dot(f+vec2(1.,0.),f+vec2(1.,0.))); vec3 cur=(yc*q0+yn*q1+ys*q2+yr*q3+yl*q4)/(q0+q1+q2+q3+q4);
        float d=min(d0,min(min(texelFetch(tD,pn,0).r,texelFetch(tD,ps,0).r),min(texelFetch(tD,pe,0).r,texelFetch(tD,pw,0).r))),ca=min(a.a,min(min(cn.a,cs.a),min(ce.a,cw.a)));
        vec4 w=inv*vec4(vec3(v,d)*2.-1.,1.); w/=w.w; if(ca<.5) w=car*vec4(w.xyz,1.); vec4 q=prev*vec4(w.xyz,1.); vec2 h=q.xy/q.w*.5+.5; float mv=length((h-v)*wh/sc);
        float k=min(keep,1.); if(any(lessThan(h,vec2(.0005)))||any(greaterThan(h,vec2(.9995)))) k=0.; if(a.a>.1&&a.a<.5) k*=.72; vec4 H=past(h); bool fresh=ca>.5&&H.a<.45; if(fresh) k=0.; vec3 yh=Y(H.rgb), ex=sg*mix(2.8,1.15,clamp(mv*.4,0.,1.))+.002, dl=yh-mu; float cl=max(max(abs(dl.x)/ex.x,abs(dl.y)/ex.y),abs(dl.z)/ex.z); vec3 y=cl>1.?mu+dl/cl:yh;
        vec2 od=f/sc; float cf=exp(-1.1*dot(od,od)), al=max(mix(.038,.13,cf)*mix(1.,1.35,clamp(mv/24.,0.,1.)),mix(.35,1.,cf)/(keep+1.));          // samples that land right on this pixel count for more
        gl_FragColor=vec4(G(max(X(mix(cur,y,(1.-al)*k)),0.)),mix(a.a,H.a,.5*k)); }`, U);
    // glow: a chain of ever smaller copies, then added back up, so bright spots bleed wide and soft the way they do in a lens
    this.mBright = P(`precision highp float; uniform sampler2D tT,tP; uniform vec2 sc,hw,px; varying vec2 v; vec3 g(vec2 o){ vec2 q=v+o; vec3 c=min(textureLod(tT,q,0.).rgb,vec3(60.)); vec4 p=textureLod(tP,q*hw*2.*px,0.); c=c*(1.-p.a)+p.rgb; return c; }
      void main(){ vec3 a=g(px*vec2(-1.,-1.)),b=g(px*vec2(1.,-1.)),c=g(px*vec2(-1.,1.)),d=g(px); vec4 w=1./(1.+vec4(dot(a,vec3(.33)),dot(b,vec3(.33)),dot(c,vec3(.33)),dot(d,vec3(.33)))); gl_FragColor=vec4((a*w.x+b*w.y+c*w.z+d*w.w)/dot(w,vec4(1.)),1.); }`, U);
    this.mDown = P(`uniform sampler2D t; uniform vec2 d; varying vec2 v; void main(){ gl_FragColor=(textureLod(t,v,0.)*4.+textureLod(t,v+d,0.)+textureLod(t,v-d,0.)+textureLod(t,v+vec2(d.x,-d.y),0.)+textureLod(t,v+vec2(-d.x,d.y),0.))/8.; }`, { t: T(), d: V2() });
    this.mUp = P(`uniform sampler2D t,b; uniform vec2 d; uniform float k; varying vec2 v; void main(){ vec4 s=textureLod(t,v+vec2(d.x*2.,0.),0.)+textureLod(t,v-vec2(d.x*2.,0.),0.)+textureLod(t,v+vec2(0.,d.y*2.),0.)+textureLod(t,v-vec2(0.,d.y*2.),0.)+2.*(textureLod(t,v+d,0.)+textureLod(t,v-d,0.)+textureLod(t,v+vec2(d.x,-d.y),0.)+textureLod(t,v+vec2(-d.x,d.y),0.)); gl_FragColor=mix(textureLod(b,v,0.),s/12.,k); }`, { t: T(), b: T(), d: V2(), k: { value: 0.6 } });
    // one pixel that remembers how bright the picture is and how much of the sun is in view
    this.mEye = P(`precision highp float; uniform sampler2D tG,tE,tD; uniform vec3 sun; uniform vec2 sc; uniform float adapt,asp; void main(){ float s=0.,w=0.; for(int j=0;j<6;j++) for(int i=0;i<8;i++){ vec2 u=(vec2(float(i),float(j))+.5)/vec2(8.,6.); float k=1.-.7*length(u-vec2(.5,.45)); s+=k*log(clamp(dot(textureLod(tG,u,0.).rgb,vec3(.25,.6,.15)),.02,4.)); w+=k; } float l=exp(s/w), z=0.;
        for(int i=0;i<12;i++){ float a=float(i)*2.3999632,r=.016*sqrt(float(i)/12.); vec2 u=sun.xy+vec2(cos(a),sin(a)*asp)*r; z+=step(.99999,textureLod(tD,clamp(u,.001,.999)*sc,0.).r)*step(abs(u.x-.5),.5)*step(abs(u.y-.5),.5); } vec4 o=vec4(l,z/12.*sun.z,0.,1.), p=texelFetch(tE,ivec2(0),0); gl_FragColor=vec4(mix(p.r,o.r,adapt),mix(p.g,o.g,min(1.,adapt*7.)),0.,1.); }`, U);
    this.mDof = P(`precision highp float; uniform sampler2D tT,tD; uniform vec2 sc,dof,nf; uniform float asp; varying vec2 v; float Z(vec2 u){ return nf.x*nf.y/(nf.y-textureLod(tD,u*sc,0.).r*(nf.y-nf.x)); }
      void main(){ float z=Z(v), r=dof.x*clamp(1.-dof.y/z,0.,1.), n=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*.25, s=0.; vec3 c=vec3(0.); r=max(r,.0012); for(int i=0;i<44;i++){ float f=(float(i)+.5)/44.; n+=2.3999632; vec2 o=clamp(v+vec2(cos(n),sin(n)*asp)*r*sqrt(f),.001,.999); vec4 k=textureLod(tT,o,0.); float zo=Z(o), co=dof.x*clamp(1.-dof.y/zo,0.,1.), g=step(.5,k.a)*smoothstep(r*sqrt(f)*.6-.0005,r*sqrt(f)+.0005,co+.0004); g*=1.+min(dot(k.rgb,vec3(.33)),9.)*.8; c+=k.rgb*g; s+=g; } gl_FragColor=s>.01?vec4(c/s,1.):textureLod(tT,v,0.); }`, U);
    this.mComp = P(`precision highp float; uniform sampler2D tT,tD,tP,tG,tE,tF; uniform vec2 sc,hw,px; uniform mat4 inv,prev; uniform vec3 sun; uniform float blur,expo,time,fade,asp; uniform vec2 dof,nf; varying vec2 v;
      vec3 aces(vec3 x){ x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.); }
      float Z(vec2 u){ return nf.x*nf.y/(nf.y-textureLod(tD,u*sc,0.).r*(nf.y-nf.x)); }
      vec3 ghost(vec2 c,float r,vec3 k){ vec2 d=(v-c)*vec2(asp,1.); float l=length(d)/r; return k*smoothstep(1.,.82,l)*(.35+.65*l*l); }
      void main(){ vec2 u=v*sc; vec4 a=textureLod(tT,v,0.); vec3 c=a.rgb;
        if(dof.x>0.0001&&a.a>.5){ float r=dof.x*clamp(1.-dof.y/Z(v),0.,1.); c=mix(c,textureLod(tF,v,0.).rgb,smoothstep(.0004,.0022,r)); }
        else if(blur>.01&&a.a>.5){ float d=textureLod(tD,u,0.).r; vec4 w=inv*vec4(vec3(v,d)*2.-1.,1.); w/=w.w; vec4 q=prev*vec4(w.xyz,1.); vec2 vel=(v-(q.xy/q.w*.5+.5))*blur; float l=length(vel*vec2(asp,1.)); vel*=min(1.,.036/max(l,1e-5));
          if(l>.0014){ float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5; float s=1.; for(int i=0;i<8;i++){ vec2 o=v+vel*((float(i)+.5+n)/8.-.5); vec4 k=textureLod(tT,clamp(o,.001,.999),0.); float g=step(.5,k.a); c+=k.rgb*g; s+=g; } c/=s; } }
        vec4 p=textureLod(tP,v*hw*2.*px,0.); c=c*(1.-p.a)+p.rgb; vec3 bl=textureLod(tG,v,0.).rgb; c=mix(c,bl,.085); vec4 E=texelFetch(tE,ivec2(0),0);
        if(E.g>.004){ vec2 sd=(v-sun.xy)*vec2(asp,1.), ax=.5-sun.xy; float r=length(sd); vec3 fl=vec3(1.,.70,.40)*(.055/(r*5.+.10)+.10*exp(-r*2.2)); float an=atan(sd.y,sd.x); fl*=1.+.22*sin(an*6.+.7)*exp(-r*5.); fl+=.32*(ghost(sun.xy+ax*1.35,.045,vec3(.05,.10,.06))+ghost(sun.xy+ax*1.72,.085,vec3(.07,.05,.03))+ghost(sun.xy+ax*2.35,.15,vec3(.018,.028,.05))); c+=fl*E.g*1.9; }
        c*=expo*clamp(pow(.30/max(E.r,.02),.62),.62,2.1);
        vec2 e=(v-.5)*vec2(1.,.86); c*=1.-dot(e,e)*.62; c=aces(c*.92); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.10); c=mix(c*vec3(.94,1.,1.075),c*vec3(1.03,1.,.955),smoothstep(.02,.50,l)); c=pow(max(c,0.),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.20);
        c+=(fract(sin(dot(gl_FragCoord.xy+time*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.012; gl_FragColor=vec4(c*fade,dot(c,vec3(.299,.587,.114))); }`, U);
    // last step: enlarge to the real screen without going soft, sharpen edges
    this.mFin = P(`precision highp float; uniform sampler2D tC; uniform vec2 px,cs; varying vec2 v; vec3 g(vec2 u){ return textureLod(tC,u,0.).rgb; }
      void main(){ vec2 q=v-.5, ca=q*dot(q,q)*.0026; vec3 c,lo,hi; bool big=cs.x*px.x>1.02;
        if(big){ vec2 T=1./px,P=v*T,b=floor(P-.5)+.5,f=P-b; const float A=.72; vec2 f2=f*f,f3=f2*f,w0=-A*f3+2.*A*f2-A*f,w1=(2.-A)*f3+(A-3.)*f2+1.,w3=A*f3-A*f2,w2=1.-w0-w1-w3,w=w1+w2,m=(b+w2/w)*px,l=(b-1.)*px,h=(b+2.)*px; vec3 k=g(m),n=g(vec2(m.x,l.y)),s=g(vec2(l.x,m.y)),e=g(vec2(h.x,m.y)),o=g(vec2(m.x,h.y)); float a0=w.x*w.y,a1=w.x*w0.y,a2=w0.x*w.y,a3=w3.x*w.y,a4=w.x*w3.y; c=(k*a0+n*a1+s*a2+e*a3+o*a4)/(a0+a1+a2+a3+a4); lo=min(k,min(min(n,s),min(e,o))); hi=max(k,max(max(n,s),max(e,o))); c=clamp(c+(c-(n+s+e+o)*.25)*.16,lo,hi); }
        else { c=g(v); vec3 n=g(v+vec2(0.,px.y)),s=g(v-vec2(0.,px.y)),e=g(v+vec2(px.x,0.)),o=g(v-vec2(px.x,0.)); lo=min(c,min(min(n,s),min(e,o))); hi=max(c,max(max(n,s),max(e,o))); vec3 k=-sqrt(clamp(min(lo,1.-hi)/max(hi,1e-3),0.,1.))*.17; c=clamp((c+(n+s+e+o)*k)/(1.+4.*k),0.,1.); }
        c.r+=g(v+ca).r-g(v).r; c.b+=g(v-ca).b-g(v).b; gl_FragColor=vec4(c,1.); }`, { tC: T(), px: U.px, cs: V2(1, 1) });
    const mk = (w, h, t) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: t || THREE.HalfFloatType, depthBuffer: false }); this.mk = mk; this.E = [0, 1].map(() => { const t = mk(1, 1, THREE.FloatType); t.texture.minFilter = t.texture.magFilter = THREE.NearestFilter; return t; }); if (!this.gl.getExtension('EXT_color_buffer_float')) for (const t of this.E) t.texture.type = THREE.HalfFloatType;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = []; this.gpu = 0; this.scale = 0.75; this.late = 0; this.cap = 1; this.capT = 0; this.good = 0; this.VP = new THREE.Matrix4(); this.pVP = new THREE.Matrix4(); this.fr = new THREE.Frustum(); this.tmp = new THREE.Matrix4(); this.setQuality('medium');
  }
  shadowRT(n) { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, { depthTexture: d }); }

  // hand every shader to the graphics driver at once, then wait, instead of building them one by one
  async compile(world, scene, fx, cam) {
    const extra = new THREE.Scene(), g = this.quad.geometry; for (const m of [this.mAir, this.mSoft, this.mTAA, this.mBright, this.mDown, this.mUp, this.mEye, this.mDof, this.mComp, this.mFin]) extra.add(new THREE.Mesh(g, m)); const jobs = [[scene, cam], [extra, this.quadCam], [fx.scene, cam], [world.shadowScene, this.camT]]; if (this.casters) jobs.push([this.casters, this.camC]); this.r.setRenderTarget(this.A); await Promise.all(jobs.map(([s, c]) => this.r.compileAsync(s, c))); this.r.setRenderTarget(null);
  }
  setCasters(...roots) {         // light-weight stand-ins for the car, used only to draw its shadow
    const s = this.casters = new THREE.Scene(); s.matrixWorldAutoUpdate = false; s.list = []; for (const root of roots) root.traverse(o => { if (!o.isMesh || !o.userData.cast) return; const m = new THREE.Mesh(o.geometry, o.userData.shadowMat || this.depthMat); m.frustumCulled = false; m.matrixAutoUpdate = false; s.add(m); s.list.push([o, m]); });
  }
  setQuality(k) {
    if (!QUALITY[k]) k = 'medium'; this.lvl = 1; this.hot = 0; this.cap = 1; this.capT = 0; const Q = this.Q = QUALITY[k]; this.qk = k; this.scale = clamp(this.scale, Q.min, 1); const n = Math.min(Q.shadow, this.r.capabilities.maxTextureSize);
    if (!this.shT || this.shT.width !== n) { if (this.shT) { this.shT.depthTexture.dispose(); this.shT.dispose(); } this.shT = this.shadowRT(n); SH.uShT.value = this.shT.depthTexture; SH.uShTx.value = 1 / n; this.shAt.x = 1e9; } SH.uRelief.value = Q.relief; this.U.steps.value = Q.air; this.resize();
  }
  resize() {
    const w = Math.max(320, innerWidth), h = Math.max(200, innerHeight), Q = this.Q, d = Math.min(devicePixelRatio || 1, Q.canvas), cw = Math.round(w * d), ch = Math.round(h * d); this.r.setPixelRatio(1); this.r.setSize(cw, ch, false); this.mFin.uniforms.cs.value.set(cw, ch);
    const k = Math.min(1, Math.sqrt(Q.px / (cw * ch))) * this.lvl; this.W = Math.round(cw * k); this.H = Math.round(ch * k); this.asp = w / h; for (const t of ['A', 'P', 'C', 'O', 'O2', 'H0', 'H1', 'F']) if (this[t]) { if (this[t].depthTexture) this[t].depthTexture.dispose(); this[t].dispose(); } for (const t of [...(this.g0 || []), ...(this.g1 || [])]) t.dispose();
    const hw = Math.ceil(this.W / 2), hh = Math.ceil(this.H / 2), D = new THREE.DepthTexture(this.W, this.H, THREE.UnsignedIntType); D.minFilter = D.magFilter = THREE.NearestFilter; this.A = new THREE.WebGLRenderTarget(this.W, this.H, { type: THREE.HalfFloatType, depthTexture: D }); this.P = this.mk(hw, hh); this.C = this.mk(this.W, this.H, THREE.UnsignedByteType); this.O = this.mk(hw, hh); this.O2 = this.mk(hw, hh); this.H0 = this.mk(this.W, this.H); this.H1 = this.mk(this.W, this.H); this.F = this.mk(hw, hh); this.fresh = true;
    this.g0 = []; this.g1 = []; for (let i = 0; i < 6; i++) { const a = Math.max(4, this.W >> (i + 2)), b = Math.max(3, this.H >> (i + 2)); this.g0.push(this.mk(a, b)); this.g1.push(this.mk(a, b)); }
    const U = this.U; U.tA.value = this.A.texture; U.tD.value = D; U.tP.value = this.P.texture; U.tF.value = this.F.texture; U.tG.value = this.g1[0].texture; this.mFin.uniforms.tC.value = this.C.texture; U.px.value.set(1 / this.W, 1 / this.H); U.asp.value = this.asp;
  }

  pass(m, rt, w, h) { this.quad.material = m; if (rt) { rt.viewport.set(0, 0, w || rt.width, h || rt.height); rt.scissor.copy(rt.viewport); rt.scissorTest = true; } this.r.setRenderTarget(rt); this.r.render(this.qs, this.quadCam); }
  lightCam(c, at, dist) { c.position.copy(at).addScaledVector(sunDir, dist); c.up.set(0, 1, 0); c.lookAt(at); c.updateMatrixWorld(); c.updateProjectionMatrix(); }
  shadowMatrix(c, out, bias) { out.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 - bias, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); }

  shadows(world, scene, cam, carPos) {
    const r = this.r, f = this.v1 || (this.v1 = new THREE.Vector3()), c = this.v2 || (this.v2 = new THREE.Vector3()); cam.getWorldDirection(f); f.y = 0; f.normalize(); c.copy(cam.position).addScaledVector(f, 26);
    if (c.distanceToSquared(this.shAt) > 100) { this.shAt.copy(c); this.lightCam(this.camT, c, 120); this.shadowMatrix(this.camT, SH.uShTM.value, 0.0011); r.setRenderTarget(this.shT); r.clear(); r.render(world.shadowScene, this.camT); }      // trees and sun stand still, so only redraw after moving 10 m
    c.set(...carPos); this.lightCam(this.camC, c, 8); this.shadowMatrix(this.camC, SH.uShCM.value, 0.0035); r.setRenderTarget(this.shC); r.clear(); if (this.casters) { for (const [a, b] of this.casters.list) { b.visible = a.visible && a.parent.visible; b.matrixWorld.copy(a.matrixWorld); } r.render(this.casters, this.camC); }
  }

  render(world, scene, cam, fx, carPos, o) {
    const r = this.r, gl = this.gl, U = this.U, w = this.w = Math.round(this.W * this.scale), h = this.h = Math.round(this.H * this.scale); let q = null; r.info.reset();
    if (this.ext && this.q.length < 4) { q = gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); }
    this.shadows(world, scene, cam, carPos); const A = this.A; A.viewport.set(0, 0, w, h); A.scissor.set(0, 0, w, h); A.scissorTest = true; const E = cam.projectionMatrix.elements, e8 = E[8], e9 = E[9]; this.n = ((this.n || 0) + 1) % JN; this.VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    SH.uBias.value = Math.log2(h / this.H) - 0.45; E[8] += (JIT[this.n][0] - 0.5) * 2 / w; E[9] += (JIT[this.n][1] - 0.5) * 2 / h; U.jit.value.set(JIT[this.n][0] - 0.5, JIT[this.n][1] - 0.5); U.wh.value.set(w, h); r.setRenderTarget(A); r.clear(); r.render(scene, cam); U.inv.value.copy(this.VP).invert(); U.vp.value.set(1 / E[0], 1 / E[5], 0, 0); E[8] = e8; E[9] = e9; U.nf.value.set(cam.near, cam.far); U.fr.value = this.n;
    U.eye.value.copy(cam.position); for (const [k, d] of [['sunQ', sunDir], ['upQ', this.up || (this.up = new THREE.Vector3(0, 1, 0))]]) { const v = U[k].value.copy(d).transformDirection(cam.matrixWorldInverse); v.z = -v.z; }
    U.prev.value.copy(o.cut ? this.VP : this.pVP); this.pVP.copy(this.VP); U.sc.value.set(w / this.W, h / this.H); const cut = o.cut || this.fresh; U.keep.value = cut ? 0 : Math.min(U.keep.value + 1, 60); this.fresh = false; U.car.value.copy(this.pCar || o.car).multiply(SH.uCarInv.value); this.pCar = (this.pCar || new THREE.Matrix4()).copy(o.car);
    const pw = Math.ceil(w / 2), ph = Math.ceil(h / 2); U.hw.value.set(pw, ph); this.pass(this.mAir, this.O, pw, ph); this.mSoft.uniforms.tO.value = this.O.texture; this.pass(this.mSoft, this.O2, pw, ph); U.tO.value = this.O2.texture; const T = this.n & 1 ? this.H1 : this.H0, last = this.n & 1 ? this.H0 : this.H1; U.tH.value = last.texture; this.pass(this.mTAA, T); U.tT.value = T.texture; U.blur.value = this.Q.blur * clamp((1 / 60) / Math.max(o.dt, 1e-3), 0.3, 1.2) * 0.40; U.expo.value = o.exposure; U.time.value = o.t % 10; U.fade.value = o.fade; U.dof.value.set(o.dof ? o.dof[0] : 0, o.dof ? o.dof[1] : 1);
    const P = this.P; P.viewport.set(0, 0, pw, ph); P.scissor.set(0, 0, pw, ph); P.scissorTest = true; r.setRenderTarget(P); r.setClearColor(0, 0); r.clear(true, false, false); if (fx.g.instanceCount) { fx.u.uDepth.value = A.depthTexture; fx.u.uScr.value.set(2 / this.W, 2 / this.H, 0, 0); fx.u.uNF.value.set(cam.near, cam.far); r.render(fx.scene, cam); }
    const s = this.v3 || (this.v3 = new THREE.Vector3()); s.copy(cam.position).addScaledVector(sunDir, 500).project(cam); const vis = s.z < 1 ? smooth(1.5, 0.85, Math.max(Math.abs(s.x), Math.abs(s.y))) : 0; U.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, vis);
    if (o.dof) this.pass(this.mDof, this.F);
    const a = this.g0, b = this.g1, D = this.mDown.uniforms, X = this.mUp.uniforms, n = a.length; this.pass(this.mBright, a[0]); for (let i = 1; i < n; i++) { D.t.value = a[i - 1].texture; D.d.value.set(1 / a[i - 1].width, 1 / a[i - 1].height); this.pass(this.mDown, a[i]); }
    for (let i = n - 2; i >= 0; i--) { const c = i === n - 2 ? a[n - 1] : b[i + 1]; X.t.value = c.texture; X.b.value = a[i].texture; X.d.value.set(0.5 / c.width, 0.5 / c.height); this.pass(this.mUp, b[i]); }
    const e = this.E; U.tE.value = e[0].texture; U.adapt.value = cut ? 1 : 1 - Math.exp(-o.dt * 1.7); this.pass(this.mEye, e[1]); e.reverse(); U.tE.value = e[0].texture;
    this.pass(this.mComp, this.C); this.pass(this.mFin, null);
    if (q) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.q.push(q); } this.poll();
  }

  poll() {           // read back how long the graphics chip really took
    const gl = this.gl; if (!this.ext) return; while (this.q.length && gl.getQueryParameter(this.q[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.q.shift(); if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; if (ms < 200) this.gpu = this.gpu ? lerp(this.gpu, ms, 0.12) : ms; } gl.deleteQuery(q); }
  }
  // Draw as many pixels as the machine keeps up with. The graphics chip slows itself down when it has little to do, so its own timing
  // says nothing about what it could manage: go up a little while frames arrive on time, back off when they do not, and remember where that was.
  // When the processor is the slow part, drawing fewer pixels would not help, so leave them alone.
  adapt(dt) {
    const Q = this.Q, late = dt > 0.0215 && !(this.gpu > 0 && this.gpu < 10.5); if (dt > 0.12) return; this.late = lerp(this.late, late ? 1 : 0, 0.045); this.capT -= dt; this.cool = (this.cool || 0) - dt; if (this.capT <= 0) this.cap = Math.min(1, this.cap + 0.08), this.capT = 25; if (this.cool > 0) return;
    if (this.late > 0.17) { this.cool = 0.7; this.good = 0; this.late *= 0.4; if (this.scale > Q.min + 0.01) { this.cap = Math.max(Q.min, this.scale - 0.02); this.capT = 25; this.scale = Math.max(Q.min, this.scale * 0.93); this.hot = 0; } else if (++this.hot > 4 && this.lvl > 0.72) { this.hot = 0; this.lvl *= 0.92; this.resize(); this.cool = 2; } }
    else if (this.late < 0.05 && this.scale < this.cap && (!this.gpu || this.gpu < 14.6)) { if ((this.good += dt) > 0.6) { this.good = 0; this.scale = Math.min(this.cap, this.scale + 0.02); } } else this.good = 0;
  }

  environment(world, scene, at, hide) {          // real forest reflections for the paintwork
    const rt = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), c = new THREE.CubeCamera(0.3, 700, rt); c.position.copy(at); c.updateMatrixWorld(true); hide.visible = false; const all = { intersectsSphere: () => true }; this.shAt.x = 1e9; const f = new THREE.PerspectiveCamera(); f.position.copy(at).add(new THREE.Vector3(-26, 0, 0)); f.lookAt(at); f.updateMatrixWorld(); this.shadows(world, scene, f, [0, -999, 0]); world.update({ position: at }, all, 0); this.r.autoClear = true; c.update(this.r, scene); this.r.autoClear = false; const pm = new THREE.PMREMGenerator(this.r), e = pm.fromCubemap(rt.texture).texture; rt.dispose(); hide.visible = true; this.shAt.x = 1e9; return e;
  }
}
