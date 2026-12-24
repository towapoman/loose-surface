// ---------- grass, ferns, berry shrubs and flowers: every blade and leaf is real geometry ----------
// Lit per corner instead of per pixel, so thick undergrowth costs the graphics chip very little.
const PLANT_VS = `attribute vec4 iA,iB,aS,aN; attribute vec2 aK; uniform vec3 uCam; uniform float uTime2,uGrassR,uPix; uniform vec4 uCarP,uThin;
varying vec3 vC; varying vec4 vK;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
void main(){
  float d=length(uCam.xz-iA.xz), t=aN.w, rk=aS.w, kd=aK.y, k=iA.w*(1.-smoothstep(uGrassR*.70,uGrassR,d+iB.w*7.));
  float keep=mix(uThin.x,uThin.y,smoothstep(4.,9.,d*uThin.w)); keep=mix(keep,uThin.z,smoothstep(10.,22.,d*uThin.w)); float live=1.-smoothstep(keep-.10,keep+.001,rk);   // far away: fewer, wider blades
  if(k*live<.02){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float c=cos(iB.x),s=sin(iB.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); float rnd=hash(iB.xw+rk*7.31), grow=kd<.5||kd>1.5&&kd<4.5?live*mix(.72,1.18,rnd):1.; vec3 q=position; q.y*=grow; vec3 w=iA.xyz+R*q*k; float hh=q.y*k;
  float gust=sin(uTime2*1.1+iA.x*.16+iA.z*.11)*.5+.5; w.xz+=(vec2(sin(uTime2*2.6+iA.x*.9+rnd*5.),cos(uTime2*2.1+iA.z*.8+rnd*4.))*.10+vec2(.22,.12)*gust)*hh*hh*(kd>4.5?.35:.8);
  vec2 cd=w.xz-uCarP.xz; float cl=length(cd); w.xz+=cd/max(cl,.1)*hh*uCarP.w*(1.-smoothstep(1.,3.6,cl))*.9;          // air pushed aside by the car
  vec3 L=(uCarInv*vec4(w,1.)).xyz; float un=(1.-smoothstep(.70,1.0,abs(L.x)))*(1.-smoothstep(1.7,2.2,abs(L.z))); w.y=mix(w.y,min(w.y,iA.y+.05+.1*rnd),un);          // flattened under the car
  vec3 V=normalize(cameraPosition-w), side=R*aS.xyz*k; float hw=length(side), e=aK.x; vec3 sd=side/max(hw,1e-5);
  if(kd<4.5&&kd!=1.){ vec3 id=normalize(cross(vec3(0.,1.,0.)+V*.001,V)); float dd=dot(sd,id); sd=normalize(mix(sd*(dd<0.?-1.:1.),id,.62)); hw*=mix(1.,1./max(keep,.12),.75); hw=max(hw,min(d*uPix,.03)*step(1e-5,hw)); }      // blades never turn fully edge-on and never get thinner than a pixel
  else hw*=mix(1.,1./sqrt(max(keep,.1)),kd<1.5?1.:0.);
  w+=sd*hw*e;
  vec3 N=normalize(R*aN.xyz+sd*e*.55); if(kd<4.5&&dot(N,V)<0.) N=normalize(N-2.*dot(N,V)*V*.8); N=normalize(N+vec3(0.,.9,0.));
  vec3 sh=shadeAt(iA.xyz); float sun=treeShadow1(w+uSun*.12,sh.r); if(cl<9.) sun*=carShadow(w);
  float dry=iB.z, h=clamp(position.y*1.7,0.,1.), ao=mix(.32,1.,smoothstep(0.,kd>4.5||kd==1.?.42:.30,position.y*k+t*.10));
  vec3 col; if(kd<.5) col=mix(mix(vec3(.030,.062,.012),vec3(.088,.135,.026),t),mix(vec3(.10,.085,.030),vec3(.33,.25,.105),t),clamp(dry*.75+(rnd-.62)*.9,0.,1.));
  else if(kd<1.5) col=mix(vec3(.026,.060,.016),vec3(.085,.130,.030),rnd*.75+.25*t)*(rnd>.96?vec3(1.9,.8,.6):vec3(1.));
  else if(kd<2.5) col=mix(vec3(.06,.10,.03),vec3(.20,.17,.07),t); else if(kd<3.5) col=vec3(.50,.51,.44)*(.7+.4*rnd); else if(kd<4.5) col=mix(vec3(.36,.09,.31),vec3(.46,.18,.42),rnd);
  else col=mix(vec3(.040,.088,.016),vec3(.105,.165,.032),t*.6+.4*rnd);
  float back=pow(max(dot(-V,uSun),0.),3.)*(kd>1.5&&kd<2.5?.3:1.), nl=dot(N,uSun), nh=max(dot(N,normalize(V+uSun)),0.);
  vC=fogged(col*(ambient(N,sh)*ao*1.05+uSunCol*sun*mix(.35,1.,ao)*(max(nl,0.)*.80+.12+back*2.0*(.3+.7*t)*vec3(1.15,1.,.38)))+(uSunCol*sun*.030*pow(nh,14.)+uSky*.010*pow(1.-max(dot(N,V),0.),4.)*sh.g)*ao*step(kd,1.5),w);
  vK=vec4(e,t,kd,rnd); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
const PLANT_FS = `varying vec3 vC; varying vec4 vK; void main(){ vec3 c=vC; float a=abs(vK.x);
#ifdef FERN
  float t=vK.y, f=t*24.-a*2.2, w=fwidth(f), tw=1.-t; float saw=abs(fract(f)-.5)*2.; if(w<.8&&a>.10&&saw>mix(.94,.42,a*a)+w*.4) discard; c*=mix(1.15,.62,smoothstep(.25,.0,a)*(1.-min(w,1.)))*mix(.70,1.12,mix(1.-saw*.6,.6,min(w,1.)));
#else
  if(vK.z<1.5) c*=mix(.74,1.06,smoothstep(0.,.35,a));
#endif
  gl_FragColor=vec4(c,1.); }`;

const CELL = 5;
class Plants {
  constructor(world) {
    const R = this.R = rng(31); this.w = world; this.cells = new Map(); this.thin = { value: new THREE.Vector4(1, 0.5, 0.2, 1) }; this.pix = { value: 0.001 };
    const u = { uCam: world.camU, uTime2: world.timeU, uGrassR: world.grassR, uCarP: world.carU, uThin: this.thin, uPix: this.pix }, m = fern => { const q = new THREE.ShaderMaterial({ uniforms: Object.assign({}, SH, u), vertexShader: LIGHT + PLANT_VS, fragmentShader: PLANT_FS, side: THREE.DoubleSide, defines: fern ? { FERN: 1 } : {} }); return q; }, M = m(false), F = m(true);
    // [shape, material, most instances]; grass and shrubs come in three weights, picked by distance
    this.kinds = [this.tuft(56, 3), this.tuft(28, 2), this.tuft(11, 1), this.shrub(84), this.shrub(34), this.shrub(14), this.fern(15, 6), this.fern(11, 3), this.flowers(3), this.flowers(4)].map((g, i) => {
      const max = [1800, 4600, 9000, 400, 1200, 2400, 240, 520, 420, 420][i], ig = world.inst(g, [], null, null, max); ig.instanceCount = 0; ig.attributes.iA.setUsage(THREE.DynamicDrawUsage); ig.attributes.iB.setUsage(THREE.DynamicDrawUsage); const o = new THREE.Mesh(ig, i === 6 || i === 7 ? F : M); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 25 + (i % 3); world.scene.add(o); return { o, ig, max, a: ig.attributes.iA, b: ig.attributes.iB };
    });
    this.scatter();
  }

  // --- shapes. aS: sideways direction times half width, rank. aN: normal, 0 at the root to 1 at the tip. aK: which edge, what it is. ---
  begin() { const g = { P: [], S: [], N: [], K: [], I: [] }; g.v = (p, s, n, t, rk, e, kd) => { g.P.push(...p); g.S.push(...s, rk); g.N.push(...n, t); g.K.push(e, kd); return g.P.length / 3 - 1; }; return g; }
  end(g) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.P, 3)); b.setAttribute('aS', new THREE.Float32BufferAttribute(g.S, 4)); b.setAttribute('aN', new THREE.Float32BufferAttribute(g.N, 4)); b.setAttribute('aK', new THREE.Float32BufferAttribute(g.K, 2)); b.setIndex(g.I); return b; }
  // a tapering strip along a curve: at(t) gives the middle, wd(t) the half width
  strip(g, at, wd, seg, az, rk, kd, tip = true) {
    const s = [Math.cos(az), 0, -Math.sin(az)]; let pa = -1, pb = -1; for (let j = 0; j <= seg; j++) {
      const t = j / seg, p = at(t), q = at(Math.min(1, t + 0.05)), o = at(Math.max(0, t - 0.05)), d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...d) || 1, n = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l]; if (n[1] < 0) for (let c = 0; c < 3; c++) n[c] *= -1;
      if (j === seg && tip) { const v = g.v(p, [0, 0, 0], n, 1, rk, 0, kd); g.I.push(pa, pb, v); break; } const w = wd(t), S = s.map(c => c * w), a = g.v(p, S, n, t, rk, -1, kd), b = g.v(p, S, n, t, rk, 1, kd); if (j) g.I.push(pa, pb, a, a, pb, b); pa = a; pb = b;
    }
  }
  tuft(n, seg) {
    const g = this.begin(), R = rng(12); for (let i = 0; i < 56; i++) {
      const a = R() * TAU, r = Math.sqrt(R()) * 0.52, x = Math.cos(a) * r, z = Math.sin(a) * r, az = a + (R() - 0.5) * 2.6, tall = R() < 0.14, h = tall ? 0.62 + R() * 0.34 : 0.24 + R() ** 1.4 * 0.36, lean = tall ? 0.18 + R() * 0.2 : 0.25 + R() * 0.75, wd = tall ? 0.0045 : 0.0065 + R() * 0.0045; if (i >= n) continue;
      this.strip(g, t => [x + Math.sin(az) * lean * h * t * t, h * (t - lean * 0.34 * t * t), z + Math.cos(az) * lean * h * t * t], t => wd * (1 - t * t * 0.72), seg, az, i / 56, 0);
    } return this.end(g);
  }
  shrub(n) {            // bilberry: a low dome of small folded leaves
    const g = this.begin(), R = rng(8); for (let i = 0; i < 84; i++) {
      const a = R() * TAU, u = Math.sqrt(R()), r = u * 0.42, top = 0.36 * Math.sqrt(1 - u * u * 0.8), y = top * (0.35 + 0.65 * Math.sqrt(R())), x = Math.cos(a) * r, z = Math.sin(a) * r, az = a + (R() - 0.5) * 2.4, up = 0.15 + R() * 0.7, L = 0.050 + R() * 0.036; if (i >= n) continue; const D = [Math.sin(az) * Math.cos(up), Math.sin(up), Math.cos(az) * Math.cos(up)], s = [Math.cos(az), 0, -Math.sin(az)], N = [x * 1.6 - D[0] * 0.3, 0.55, z * 1.6 - D[2] * 0.3], l = Math.hypot(...N), nn = N.map(c => c / l), rk = i / 84;
      const p = (t, f) => [x + D[0] * L * t, y + D[1] * L * t - t * t * L * 0.25 + (f || 0) * L, z + D[2] * L * t], v0 = g.v(p(0), [0, 0, 0], nn, 0.2, rk, 0, 1), pair = (c, e) => [-1, 1].map(sg => g.v(p(c, 0.09), s.map(q => q * L * e), nn, 0.3 + c * 0.6, rk, sg, 1)), tip = () => g.v(p(1), [0, 0, 0], nn, 1, rk, 0, 1);
      if (n > 40) { const [a1, b1] = pair(0.26, 0.30), [a2, b2] = pair(0.66, 0.34), v3 = tip(); g.I.push(v0, a1, b1, a1, a2, b1, b1, a2, b2, a2, v3, b2); } else { const [a1, b1] = pair(0.5, 0.40), v3 = tip(); g.I.push(v0, a1, b1, a1, v3, b1); }
    }
    const k = n > 40 ? 9 : 0; for (let i = 0; i < k; i++) { const a = R() * TAU, r = 0.1 + R() * 0.24; this.strip(g, t => [Math.cos(a) * r * t, 0.27 * t, Math.sin(a) * r * t], () => 0.004, 1, a, 0, 2); } return this.end(g);
  }
  fern(n, seg) {
    const g = this.begin(), R = rng(21); for (let i = 0; i < n; i++) {
      const az = i / n * TAU + (R() - 0.5) * 0.5, L = 0.62 + R() * 0.32, rise = 0.55 + R() * 0.35, s = [Math.cos(az), 0, -Math.sin(az)], at = t => [Math.sin(az) * L * (0.12 + t * 0.95) * t ** 0.35 * 0.9, L * (rise * 1.9 * t - 1.75 * rise * t * t) + 0.02, Math.cos(az) * L * (0.12 + t * 0.95) * t ** 0.35 * 0.9]; let P = null;
      for (let j = 0; j <= seg; j++) { const t = j / seg, p = at(t), q = at(Math.min(1, t + 0.04)), o = at(Math.max(0, t - 0.04)), d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...d) || 1, w = L * 0.115 * Math.min(1, t * 4.5 + 0.12) * (1 - t) ** 0.75 + 0.002, nn = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l]; if (nn[1] < 0) for (let c = 0; c < 3; c++) nn[c] *= -1;
        const e = (k) => { const pp = p.slice(); pp[1] += Math.abs(k) * w * -0.35; return g.v(pp, s.map(c => c * w), nn, t, 0, k, 5); }, C = [e(-1), e(0), e(1)]; if (P) for (let c = 0; c < 2; c++) g.I.push(P[c], P[c + 1], C[c], C[c], P[c + 1], C[c + 1]); P = C; }
    } return this.end(g);
  }
  flowers(kd) {          // 3: white umbels, 4: purple spires
    const g = this.begin(), R = rng(kd * 7), leaf = (x, y, z, r, az, tl) => { const s = [Math.cos(az), 0, -Math.sin(az)], f = [Math.sin(az), tl, Math.cos(az)], n = [0, 1, 0], S = s.map(c => c * r), a = g.v([x - f[0] * r, y - f[1] * r, z - f[2] * r], [0, 0, 0], n, 1, 0, 0, kd), b = g.v([x, y, z], S, n, 1, 0, -1, kd), c = g.v([x, y, z], S, n, 1, 0, 1, kd), d = g.v([x + f[0] * r, y + f[1] * r, z + f[2] * r], [0, 0, 0], n, 1, 0, 0, kd); g.I.push(a, b, c, b, d, c); };
    for (let i = 0; i < 5; i++) { const a = R() * TAU, r = R() * 0.34, x = Math.cos(a) * r, z = Math.sin(a) * r, h = kd === 3 ? 0.42 + R() * 0.34 : 0.55 + R() * 0.45, lx = (R() - 0.5) * 0.2, lz = (R() - 0.5) * 0.2, at = t => [x + lx * t * t, h * t, z + lz * t * t]; this.strip(g, at, () => 0.0035, 2, a, 0, 2);
      if (kd === 3) for (let k = 0; k < 16; k++) { const b = k * 2.4, q = Math.sqrt(k / 16) * 0.062, p = at(1); leaf(p[0] + Math.cos(b) * q, p[1] + 0.012 - q * q * 5, p[2] + Math.sin(b) * q, 0.0085, b, 0.4); } else for (let k = 0; k < 13; k++) { const t = 0.58 + k / 13 * 0.42, b = k * 2.4, q = 0.032 * (1.25 - t) * 2.2, p = at(t); leaf(p[0] + Math.cos(b) * q, p[1], p[2] + Math.sin(b) * q, 0.019 * (1.35 - t) * 1.6, b + 1.57, 0.5); }
      for (let k = 0; k < 3; k++) { const b = R() * TAU, p = at(0.15 + k * 0.17); this.strip(g, t => [p[0] + Math.sin(b) * 0.15 * t, p[1] + 0.09 * t - 0.09 * t * t, p[2] + Math.cos(b) * 0.15 * t], t => 0.011 * Math.sin(Math.min(1, t + 0.15) * Math.PI), 2, b, 0, 0); } }
    return this.end(g);
  }

  // --- where everything grows ---
  scatter() {
    const st = this.w.st, R = this.R, C = CELL, put = (sp, i, lat, k, dry) => {
      const h = st.hd[i], ds = R(), x = st.x[i] + Math.cos(h) * lat + Math.sin(h) * ds, z = st.z[i] - Math.sin(h) * lat + Math.cos(h) * ds, d = st.roadDist(x, z); if (d < 3.4 || d < Math.abs(lat) - 1.6) return; const y = st.height(x, z, { i, s: i * DS + ds, lat, dist: Math.abs(lat) }) - 0.03, q = (Math.floor(x / C) + 4096) * 8192 + Math.floor(z / C) + 4096; let c = this.cells.get(q); if (!c) this.cells.set(q, c = { l: [[], [], [], [], [], []], y0: 1e9, y1: -1e9, cx: (Math.floor(x / C) + 0.5) * C, cz: (Math.floor(z / C) + 0.5) * C }); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); c.l[sp].push(x, y, z, k, R() * TAU, 0, dry, R()); };
    for (let i = 4; i < st.n - 2; i++) for (const sd of [-1, 1]) {
      const lush = noise2(i * 0.035, sd * 7), dry = 0.30 + noise2(i * 0.017, sd * 11) * 0.55, fl = noise2(i * 0.028 + 50, sd * 3), white = noise2(i * 0.011, sd * 17) > 0;
      for (let j = 0; j < 4; j++) put(0, i, sd * (3.72 + R() * 0.95), 0.34 + R() * 0.42 + lush * 0.1, dry + 0.15 + (R() - 0.5) * 0.4);                              // low, thin growth creeping into the gravel
      for (let j = 0; j < 26; j++) { const lat = 4.35 + R() * 6.2, n = noise2(i * 0.31 + sd * 40, lat * 0.45); if (n < -0.55 + R() * 0.3) continue; put(0, i, sd * lat, (0.62 + R() * 0.45 + lush * 0.22 + n * 0.30) * lerp(0.75, 1.06, smooth(4.3, 5.6, lat)), dry + (R() - 0.5) * 0.35); }
      for (let j = 0; j < 15; j++) { const lat = 9.6 + R() ** 1.3 * 13, n = noise2(i * 0.14 + sd * 90, lat * 0.16); n > 0.0 ? put(0, i, sd * lat, 0.5 + R() * 0.5, dry * 0.8) : R() < 0.6 && put(1, i, sd * lat, 0.75 + R() * 0.75, R()); }
      for (let j = 0; j < 16; j++) put(5, i, sd * (4.6 + R() * 12), 0.30 + R() * 0.26, dry * 0.8 + (R() - 0.5) * 0.5);       // short carpet that hides the bare ground
      for (let j = 0; j < 2; j++) { const lat = 5.9 + R() * 4, n = noise2(i * 0.12 + sd * 60, 3); if (n > 0.05) put(1, i, sd * lat, 0.7 + R() * 0.6, R()); }
      if (R() < 0.40 + lush * 0.3) put(2, i, sd * (6.4 + R() ** 1.2 * 13), 0.75 + R() * 0.75, R()); if (fl > 0.12 && R() < 0.75) put(white ? 3 : 4, i, sd * (4.7 + R() * 3.4), 0.75 + R() * 0.45, R());
    }
    for (const c of this.cells.values()) { c.l = c.l.map(l => { const n = l.length / 8, a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { a[i * 4 + k] = l[i * 8 + k]; b[i * 4 + k] = l[i * 8 + 4 + k]; } return { n, a, b }; }); c.s = new THREE.Sphere(new THREE.Vector3(c.cx, (c.y0 + c.y1) / 2 + 0.4, c.cz), Math.hypot(CELL * 0.72, (c.y1 - c.y0) / 2 + 0.7) + 1.4); }
  }

  // Collect the patches in view, nearest first. Whole patches are copied at once, in the weight that suits their nearest corner.
  update(p, frustum, far, pix) {
    this.pix.value = pix; const K = this.kinds, n = this.count || (this.count = new Int32Array(K.length)), C = CELL, r = Math.ceil(far / C) + 1, bx = Math.floor(p.x / C) + 4096, bz = Math.floor(p.z / C) + 4096; n.fill(0);
    if (this.or !== r) { const o = []; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b <= r * r) o.push([a, b]); this.or = r; this.order = Int32Array.from(o.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2).map(v => v[0] * 8192 + v[1])); }
    const at = bx * 8192 + bz, O = this.order; for (let i = 0; i < O.length; i++) {
      const c = this.cells.get(at + O[i]); if (!c) continue; const d = Math.hypot(Math.max(0, Math.abs(c.cx - p.x) - C / 2), Math.max(0, Math.abs(c.cz - p.z) - C / 2)); if (d > far || !frustum.intersectsSphere(c.s)) continue;
      const e = d * this.thin.value.w, g = e < 9 ? 0 : e < 22 ? 1 : 2, L = c.l; this.copy(g, L[0]); if (e < 26) this.copy(g, L[5]); this.copy(3 + g, L[1]); this.copy(d < 13 ? 6 : 7, L[2]); if (d < 45) { this.copy(8, L[3]); this.copy(9, L[4]); }
    }
    for (let i = 0; i < K.length; i++) { const k = K[i]; k.ig.instanceCount = n[i]; k.o.visible = n[i] > 0; if (n[i]) for (const a of [k.a, k.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[i] * 4); a.needsUpdate = true; } }
  }
  copy(q, l) { const k = this.kinds[q], o = this.count[q], m = Math.min(l.n, k.max - o); if (m <= 0) return; const all = m === l.n; k.a.array.set(all ? l.a : l.a.subarray(0, m * 4), o * 4); k.b.array.set(all ? l.b : l.b.subarray(0, m * 4), o * 4); this.count[q] = o + m; }
}
