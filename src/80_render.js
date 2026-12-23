// ---------- frame pipeline: shadows, scene, dust, light shafts, motion blur, grade ----------
const QUALITY = {
  low: { px: 0.80e6, canvas: 1.0, grass: 40, trees: 300, blur: 0, dust: 0.6, min: 0.45 },
  medium: { px: 1.0e6, canvas: 1.0, grass: 58, trees: 400, blur: 1, dust: 0.85, min: 0.5 },
  high: { px: 1.9e6, canvas: 1.5, grass: 72, trees: 520, blur: 1, dust: 1, min: 0.5 },
};
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, JIT = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]);      // sub-pixel offsets, one per frame
class Pipeline {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' }); r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; this.gl = r.getContext();
    const dt = (n, cmp) => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.format = THREE.DepthFormat; if (cmp) { d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; } return d; };
    this.shT = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: dt(2048, true) }); this.shC = new THREE.WebGLRenderTarget(512, 512, { depthTexture: dt(512, true) }); SH.uShT.value = this.shT.depthTexture; SH.uShC.value = this.shC.depthTexture;
    this.camT = new THREE.OrthographicCamera(-55, 55, 55, -55, 1, 260); this.camC = new THREE.OrthographicCamera(-3.6, 3.6, 3.6, -3.6, 1, 16); this.shAt = new THREE.Vector3(1e9, 0, 0); this.depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.BufferGeometry()); this.quad.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const VS = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', P = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    const U = this.U = { tA: { value: null }, tD: { value: null }, tP: { value: null }, tB: { value: null }, tB2: { value: null }, sc: { value: new THREE.Vector2(1, 1) }, sun: { value: new THREE.Vector3() }, inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, blur: { value: 1 }, exp: { value: 1 }, time: { value: 0 }, px: { value: new THREE.Vector2() }, fade: { value: 1 }, asp: { value: 1.6 }, tT: { value: null }, tH: { value: null }, tO: { value: null }, psc: { value: new THREE.Vector2(1, 1) }, car: { value: new THREE.Matrix4() }, keep: { value: 0 }, vp: { value: new THREE.Vector4() }, nf: { value: new THREE.Vector2(0.1, 900) }, fr: { value: 0 }, jit: { value: new THREE.Vector2() }, wh: { value: new THREE.Vector2() }, dof: { value: new THREE.Vector2() } };
    // contact shadows: how much of the space just above each point is blocked (half resolution)
    this.mAO = P(`precision highp float; uniform sampler2D tD; uniform vec2 sc,nf,px; uniform vec4 vp; uniform float fr; varying vec2 v;
      float Z(vec2 u){ return nf.x*nf.y/(nf.y-textureLod(tD,clamp(u,.001,.999)*sc,0.).r*(nf.y-nf.x)); } vec3 Q(vec2 u){ float z=Z(u); return vec3((u*2.-1.)*vp.xy*z,z); }
      void main(){ vec3 p=Q(v); if(p.z>85.){ gl_FragColor=vec4(1.); return; } vec2 e=px*1.5/sc; vec3 a=Q(v+vec2(e.x,0.))-p,b=p-Q(v-vec2(e.x,0.)),c=Q(v+vec2(0.,e.y))-p,d=p-Q(v-vec2(0.,e.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); if(n.z>0.) n=-n;
        float R=min(mix(.55,1.7,smoothstep(4.,40.,p.z)),p.z*.30), r=min(R/(p.z*vp.y*2.),.16), s=0., t=6.2831853*(dot(mod(floor(gl_FragCoord.xy),4.),vec2(1.,4.))/16.+fr*.6180340);
        for(int i=0;i<7;i++){ float f=(float(i)+.5)/7.; t+=2.3999632; vec3 w=Q(v+vec2(cos(t)*vp.y/vp.x,sin(t))*r*sqrt(f))-p; float l=dot(w,w); s+=max(0.,dot(w,n)-.012*p.z*.25-.01)/(l+.06*R)*step(l,R*R*4.); }
        float o=max(0.,1.-s*R*.34); gl_FragColor=vec4(mix(o*o,1.,smoothstep(50.,85.,p.z))); }`, U);
    // temporal anti-aliasing: blend with the previous frame, following every surface back to where it was
    this.mTAA = P(`precision highp float; precision highp int; uniform sampler2D tA,tD,tH,tO; uniform vec2 sc,wh,jit; uniform mat4 inv,prev,car; uniform float keep; varying vec2 v;
      vec3 F(vec3 c){ c=min(c,vec3(40.)); return c/(1.+max(c.r,max(c.g,c.b))); } vec3 G(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),.012); } vec3 Y(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,-.25*c.r+.5*c.g-.25*c.b); } vec3 X(vec3 y){ float t=y.x-y.z; return vec3(t+.5*y.y,y.x+y.z,t-.5*y.y); }
      void main(){ vec2 pr=v*wh-jit, b=floor(pr), f=pr-b-.5; ivec2 i0=ivec2(0),im=ivec2(wh)-1,ip=clamp(ivec2(b),i0,im); vec2 ts=1./vec2(textureSize(tO,0)), uo=clamp(floor((b+.5)*.5+.5),vec2(2.),floor(wh*.5)-2.);
        float ao=.25*(textureLod(tO,(uo+vec2(1.,1.))*ts,0.).r+textureLod(tO,(uo+vec2(-1.,1.))*ts,0.).r+textureLod(tO,(uo+vec2(1.,-1.))*ts,0.).r+textureLod(tO,(uo-vec2(1.,1.))*ts,0.).r);
        ivec2 pn=min(ip+ivec2(0,1),im),ps=max(ip-ivec2(0,1),i0),pe=ivec2(min(ip.x+1,im.x),ip.y),pw=ivec2(max(ip.x-1,0),ip.y); vec4 a=texelFetch(tA,ip,0);
        vec4 cn=texelFetch(tA,pn,0),cs=texelFetch(tA,ps,0),ce=texelFetch(tA,pe,0),cw=texelFetch(tA,pw,0); vec3 yc=Y(F(a.rgb*ao)),yn=Y(F(cn.rgb*ao)),ys=Y(F(cs.rgb*ao)),yr=Y(F(ce.rgb*ao)),yl=Y(F(cw.rgb*ao));
        vec3 mu=(yc+yn+ys+yr+yl)*.2, sg=sqrt(max((yc*yc+yn*yn+ys*ys+yr*yr+yl*yl)*.2-mu*mu,0.))*1.3+.003;
        float q0=exp(-2.6*dot(f,f)),q1=exp(-2.6*dot(f-vec2(0.,1.),f-vec2(0.,1.))),q2=exp(-2.6*dot(f+vec2(0.,1.),f+vec2(0.,1.))),q3=exp(-2.6*dot(f-vec2(1.,0.),f-vec2(1.,0.))),q4=exp(-2.6*dot(f+vec2(1.,0.),f+vec2(1.,0.))); vec3 cur=(yc*q0+yn*q1+ys*q2+yr*q3+yl*q4)/(q0+q1+q2+q3+q4);
        float d=min(texelFetch(tD,ip,0).r,min(min(texelFetch(tD,pn,0).r,texelFetch(tD,ps,0).r),min(texelFetch(tD,pe,0).r,texelFetch(tD,pw,0).r))),ca=min(a.a,min(min(cn.a,cs.a),min(ce.a,cw.a)));
        vec4 w=inv*vec4(vec3(v,d)*2.-1.,1.); w/=w.w; if(ca<.5) w=car*vec4(w.xyz,1.); vec4 q=prev*vec4(w.xyz,1.); vec2 h=q.xy/q.w*.5+.5;
        float k=min(keep,1.); if(any(lessThan(h,vec2(.0005)))||any(greaterThan(h,vec2(.9995)))) k=0.; vec4 H=textureLod(tH,h,0.); vec3 y=clamp(Y(F(H.rgb)),mu-sg,mu+sg);
        vec2 od=f/sc; float cf=exp(-1.4*dot(od,od)), mv=length((h-v)*wh/sc), al=max(mix(.035,.15,cf)*mix(1.,1.45,clamp(mv/24.,0.,1.)),mix(.25,1.,cf)/(keep+1.));          // samples that land right on this pixel count for more
        gl_FragColor=vec4(G(max(X(mix(cur,y,(1.-al)*k)),0.)),mix(a.a,H.a,(1.-al)*k)); }`, U);
    this.mBright = P(`uniform sampler2D tT,tD,tP; uniform vec2 sc; varying vec2 v; void main(){ vec2 u=v*sc; vec3 c=min(textureLod(tT,v,0.).rgb,vec3(14.)); vec4 p=textureLod(tP,u,0.); c=c*(1.-p.a)+p.rgb; float l=dot(c,vec3(.25,.6,.15)); float sky=step(.99999,textureLod(tD,u,0.).r)*(1.-p.a); gl_FragColor=vec4(c*smoothstep(1.4,3.6,l)*.42,sky*min(l,5.)*.2); }`, U);
    this.mBlur = P(`uniform sampler2D t; uniform vec2 d; varying vec2 v; void main(){ vec4 c=textureLod(t,v,0.)*.2270; c+=(textureLod(t,v+d*1.3846,0.)+textureLod(t,v-d*1.3846,0.))*.3162+(textureLod(t,v+d*3.2308,0.)+textureLod(t,v-d*3.2308,0.))*.0703; gl_FragColor=c; }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
    this.mShaft = P(`uniform sampler2D t; uniform vec3 sun; varying vec2 v; void main(){ vec4 b=textureLod(t,v,0.); vec2 d=(sun.xy-v)*.055; float s=0.,w=1.; vec2 u=v+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); for(int i=0;i<14;i++){ s+=textureLod(t,clamp(u,.002,.998),0.).a*w; w*=.93; u+=d; } gl_FragColor=vec4(b.rgb+vec3(1.,.74,.44)*s*.115*sun.z,1.); }`, { t: { value: null }, sun: U.sun });
    this.mComp = P(`precision highp float; uniform sampler2D tT,tD,tP,tB,tB2; uniform vec2 sc; uniform mat4 inv,prev; uniform float blur,exp,time,fade,asp; uniform vec2 dof,nf; varying vec2 v;
      vec3 aces(vec3 x){ x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.); }
      float Z(vec2 u){ return nf.x*nf.y/(nf.y-textureLod(tD,u*sc,0.).r*(nf.y-nf.x)); }
      void main(){ vec2 u=v*sc; vec4 a=textureLod(tT,v,0.); vec3 c=a.rgb;
        if(dof.x>0.0001){ float z=Z(v), r=dof.x*clamp(1.-dof.y/z,0.,1.); if(a.a>.5&&r>.0006){ float n=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), s=1.; for(int i=0;i<28;i++){ float f=(float(i)+.5)/28.; n+=2.3999632; vec2 o=clamp(v+vec2(cos(n),sin(n)*asp)*r*sqrt(f),.001,.999); vec4 k=textureLod(tT,o,0.); float g=step(.5,k.a)*smoothstep(z*.55,z*.8,Z(o)); g*=1.+min(dot(k.rgb,vec3(.33)),6.)*.6; c+=k.rgb*g; s+=g; } c/=s; } }
        if(blur>.01&&a.a>.5){ float d=textureLod(tD,u,0.).r; vec4 w=inv*vec4(vec3(v,d)*2.-1.,1.); w/=w.w; vec4 q=prev*vec4(w.xyz,1.); vec2 vel=(v-(q.xy/q.w*.5+.5))*blur; float l=length(vel*vec2(asp,1.)); vel*=min(1.,.045/max(l,1e-5));
          if(l>.0012){ float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5; float s=1.; for(int i=0;i<7;i++){ vec2 o=v+vel*((float(i)+.5+n)/7.-.5); vec4 k=textureLod(tT,clamp(o,.001,.999),0.); float g=step(.5,k.a); c+=k.rgb*g; s+=g; } c/=s; } }
        vec4 p=textureLod(tP,u,0.); c=c*(1.-p.a)+p.rgb; c+=textureLod(tB,v,0.).rgb*.38+textureLod(tB2,v,0.).rgb*.62; c*=exp;
        vec2 e=(v-.5)*vec2(1.,.86); c*=1.-dot(e,e)*.70; c=aces(c*.62); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.06); c=mix(c,c*c*(3.-2.*c),.27); c=mix(c*vec3(.93,1.,1.07),c*vec3(1.035,1.,.95),smoothstep(.06,.62,l));
        c+=(fract(sin(dot(gl_FragCoord.xy+time*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.018; gl_FragColor=vec4(c*fade,dot(c,vec3(.299,.587,.114))); }`, U);
    this.mFin = P(`precision highp float; uniform sampler2D tC; uniform vec2 px,sc; varying vec2 v; void main(){ vec2 u=v*sc,m=sc-px*.6; vec2 q=v-.5, ca=q*dot(q,q)*.0045*sc;
      vec4 c=textureLod(tC,min(u,m),0.); vec3 n=textureLod(tC,min(u+vec2(0.,px.y),m),0.).rgb,s=textureLod(tC,max(u-vec2(0.,px.y),px*.5),0.).rgb,e=textureLod(tC,min(u+vec2(px.x,0.),m),0.).rgb,w=textureLod(tC,max(u-vec2(px.x,0.),px*.5),0.).rgb; c.r=textureLod(tC,clamp(u+ca,px*.5,m),0.).r; c.b=textureLod(tC,clamp(u-ca,px*.5,m),0.).b;
      vec3 lo=min(c.rgb,min(min(n,s),min(e,w))),hi=max(c.rgb,max(max(n,s),max(e,w))); vec3 k=-sqrt(clamp(min(lo,1.-hi)/max(hi,1e-3),0.,1.))*.165; gl_FragColor=vec4(clamp((c.rgb+(n+s+e+w)*k)/(1.+4.*k),0.,1.),1.); }`, { tC: { value: null }, px: U.px, sc: { value: new THREE.Vector2(1, 1) } });
    const mk = (w, h, t) => new THREE.WebGLRenderTarget(w, h, { type: t || THREE.HalfFloatType, depthBuffer: false }); this.b = [mk(400, 250), mk(400, 250), mk(200, 125), mk(200, 125)]; this.mk = mk;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = []; this.gpu = 0; this.scale = 0.85; this.late = 0; this.fine = 0; this.VP = new THREE.Matrix4(); this.pVP = new THREE.Matrix4(); this.fr = new THREE.Frustum(); this.tmp = new THREE.Matrix4(); this.setQuality('medium');
  }

  // hand every shader to the graphics driver at once, then wait, instead of building them one by one
  async compile(world, scene, fx, cam) {
    const extra = new THREE.Scene(), g = this.quad.geometry; for (const m of [this.mAO, this.mTAA, this.mBright, this.mBlur, this.mShaft, this.mComp, this.mFin]) extra.add(new THREE.Mesh(g, m)); const jobs = [[scene, cam], [extra, this.quadCam], [fx.scene, cam], [world.shadowScene, this.camT]]; if (this.casters) jobs.push([this.casters, this.camC]); this.r.setRenderTarget(this.A); await Promise.all(jobs.map(([s, c]) => this.r.compileAsync(s, c))); this.r.setRenderTarget(null);
  }
  setCasters(...roots) {         // light-weight stand-ins for the car, used only to draw its shadow
    const s = this.casters = new THREE.Scene(); s.matrixWorldAutoUpdate = false; s.list = []; for (const root of roots) root.traverse(o => { if (!o.isMesh || !o.userData.cast) return; const m = new THREE.Mesh(o.geometry, o.userData.shadowMat || this.depthMat); m.frustumCulled = false; m.matrixAutoUpdate = false; s.add(m); s.list.push([o, m]); });
  }
  setQuality(k) { this.lvl = 1; this.hot = 0; this.Q = QUALITY[k]; this.qk = k; this.resize(); }
  resize() {
    const w = Math.max(320, innerWidth), h = Math.max(200, innerHeight), Q = this.Q, d = Math.min(devicePixelRatio || 1, Q.canvas), cw = Math.round(w * d), ch = Math.round(h * d); this.r.setPixelRatio(1); this.r.setSize(cw, ch, false);
    const k = Math.min(1, Math.sqrt(Q.px / (cw * ch))) * this.lvl; this.W = Math.round(cw * k); this.H = Math.round(ch * k); this.asp = w / h; for (const t of ['A', 'P', 'C', 'O', 'H0', 'H1']) if (this[t]) { if (this[t].depthTexture) this[t].depthTexture.dispose(); this[t].dispose(); }
    const D = new THREE.DepthTexture(this.W, this.H, THREE.UnsignedIntType); D.minFilter = D.magFilter = THREE.NearestFilter; this.A = new THREE.WebGLRenderTarget(this.W, this.H, { type: THREE.HalfFloatType, depthTexture: D }); this.P = this.mk(Math.ceil(this.W / 2), Math.ceil(this.H / 2)); this.C = this.mk(this.W, this.H, THREE.UnsignedByteType); this.O = this.mk(Math.ceil(this.W / 2), Math.ceil(this.H / 2), THREE.UnsignedByteType); this.H0 = this.mk(this.W, this.H); this.H1 = this.mk(this.W, this.H); this.fresh = true;
    const U = this.U; U.tA.value = this.A.texture; U.tD.value = D; U.tP.value = this.P.texture; U.tO.value = this.O.texture; this.mFin.uniforms.tC.value = this.C.texture; U.px.value.set(1 / this.W, 1 / this.H); U.asp.value = this.asp;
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
    this.shadows(world, scene, cam, carPos); const A = this.A; A.viewport.set(0, 0, w, h); A.scissor.set(0, 0, w, h); A.scissorTest = true; const E = cam.projectionMatrix.elements, e8 = E[8], e9 = E[9]; this.n = ((this.n || 0) + 1) % 16; this.VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    E[8] += (JIT[this.n][0] - 0.5) * 2 / w; E[9] += (JIT[this.n][1] - 0.5) * 2 / h; U.jit.value.set(JIT[this.n][0] - 0.5, JIT[this.n][1] - 0.5); U.wh.value.set(w, h); r.setRenderTarget(A); r.clear(); r.render(scene, cam); U.inv.value.copy(this.VP).invert(); U.vp.value.set(1 / E[0], 1 / E[5], 0, 0); E[8] = e8; E[9] = e9; U.nf.value.set(cam.near, cam.far); U.fr.value = this.n;
    U.prev.value.copy(o.cut ? this.VP : this.pVP); this.pVP.copy(this.VP); U.sc.value.set(w / this.W, h / this.H); U.keep.value = o.cut || this.fresh ? 0 : Math.min(U.keep.value + 1, 60); this.fresh = false; U.car.value.copy(this.pCar || o.car).multiply(SH.uCarInv.value); this.pCar = (this.pCar || new THREE.Matrix4()).copy(o.car);
    const pw = Math.ceil(w / 2), ph = Math.ceil(h / 2); this.pass(this.mAO, this.O, pw, ph); const T = this.n & 1 ? this.H1 : this.H0, last = this.n & 1 ? this.H0 : this.H1; U.tH.value = last.texture; this.pass(this.mTAA, T); U.tT.value = T.texture; U.blur.value = this.Q.blur * clamp((1 / 60) / Math.max(o.dt, 1e-3), 0.3, 1.2) * 0.46; U.exp.value = o.exposure; U.time.value = o.t % 10; U.fade.value = o.fade; U.dof.value.set(o.dof ? o.dof[0] : 0, o.dof ? o.dof[1] : 1);
    const P = this.P; P.viewport.set(0, 0, pw, ph); P.scissor.set(0, 0, pw, ph); P.scissorTest = true; r.setRenderTarget(P); r.setClearColor(0, 0); r.clear(true, false, false); if (fx.g.instanceCount) { fx.u.uDepth.value = A.depthTexture; fx.u.uScr.value.set(2 / this.W, 2 / this.H, 0, 0); fx.u.uNF.value.set(cam.near, cam.far); r.render(fx.scene, cam); }
    const s = this.v3 || (this.v3 = new THREE.Vector3()), b = this.b, B = this.mBlur.uniforms; s.copy(cam.position).addScaledVector(sunDir, 500).project(cam); const vis = s.z < 1 ? smooth(1.9, 0.7, Math.max(Math.abs(s.x), Math.abs(s.y))) : 0; U.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, vis);
    this.pass(this.mBright, b[0]); this.mShaft.uniforms.t.value = b[0].texture; this.pass(this.mShaft, b[1]); B.t.value = b[1].texture; B.d.value.set(1 / 400, 0); this.pass(this.mBlur, b[0]); B.t.value = b[0].texture; B.d.value.set(0, 1 / 250); this.pass(this.mBlur, b[1]); B.t.value = b[1].texture; B.d.value.set(1.7 / 200, 0); this.pass(this.mBlur, b[2]); B.t.value = b[2].texture; B.d.value.set(0, 1.7 / 125); this.pass(this.mBlur, b[3]); U.tB.value = b[1].texture; U.tB2.value = b[3].texture;
    this.pass(this.mComp, this.C); this.pass(this.mFin, null);
    if (q) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.q.push(q); } this.poll();
  }

  poll() {           // read back how long the graphics chip really took
    const gl = this.gl; if (!this.ext) return; while (this.q.length && gl.getQueryParameter(this.q[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.q.shift(); if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; if (ms < 200) this.gpu = this.gpu ? lerp(this.gpu, ms, 0.12) : ms; } gl.deleteQuery(q); }
  }
  adapt(dt) {        // nudge the resolution so every frame fits in 16.7 ms
    if (this.scale <= this.Q.min + 0.02 && this.lvl > 0.7 && (this.gpu > 12.9 || (!this.ext && this.late > 0.3))) { if ((this.hot += Math.min(dt, 0.1)) > 1.6) { this.hot = 0; this.lvl *= 0.9; this.resize(); this.gpu *= 0.8; } } else this.hot = Math.max(0, this.hot - dt);       // still too slow at the smallest drawing size: shrink the output as well
    const Q = this.Q, late = dt > 0.0215; this.late = lerp(this.late, late ? 1 : 0, 0.05); this.cool = (this.cool || 0) - dt; if (this.cool > 0) return;
    if (this.ext && this.gpu) { const want = clamp(this.scale * Math.sqrt(11.6 / this.gpu), Q.min, 1); if (Math.abs(want - this.scale) > 0.025 || (this.late > 0.25 && this.gpu > 10)) { this.scale = clamp(lerp(this.scale, this.late > 0.25 ? Math.min(want, this.scale * 0.94) : want, 0.5), Q.min, 1); this.cool = 0.35; } }
    else if (this.late > 0.2) { this.scale = Math.max(Q.min, this.scale * 0.92); this.cool = 0.6; this.fine = 0; } else if ((this.fine += dt) > 5) { this.scale = Math.min(1, this.scale + 0.03); this.fine = 0; }
  }

  environment(world, scene, at, hide) {          // real forest reflections for the paintwork
    const rt = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), c = new THREE.CubeCamera(0.3, 700, rt); c.position.copy(at); c.updateMatrixWorld(true); hide.visible = false; const all = { intersectsSphere: () => true }; this.shAt.x = 1e9; const f = new THREE.PerspectiveCamera(); f.position.copy(at).add(new THREE.Vector3(-26, 0, 0)); f.lookAt(at); f.updateMatrixWorld(); this.shadows(world, scene, f, [0, -999, 0]); world.update({ position: at }, all, 0); this.r.autoClear = true; c.update(this.r, scene); this.r.autoClear = false; const pm = new THREE.PMREMGenerator(this.r), e = pm.fromCubemap(rt.texture).texture; rt.dispose(); hide.visible = true; this.shAt.x = 1e9; return e;
  }
}
