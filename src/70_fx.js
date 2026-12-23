// ---------- dust, stones and tyre marks ----------
class Particles {           // drawn into a half-size target, so thick dust stays cheap
  constructor(max) {
    this.max = max; this.n = 0; this.p = []; this.scene = new THREE.Scene(); const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.A.setUsage(THREE.DynamicDrawUsage); this.B.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.instanceCount = 0;
    this.u = { uDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uScr: { value: new THREE.Vector4() }, uPuff: { value: this.puff() }, uNF: { value: new THREE.Vector2(0.1, 900) } };
    const m = mat({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA,iB; varying vec2 vU; varying vec3 vW; varying float vA,vK,vZ,vS; void main(){ vec4 c=viewMatrix*vec4(iA.xyz,1.); float a=iB.y,ca=cos(a),sa=sin(a); vec2 q=mat2(ca,sa,-sa,ca)*position.xy; c.xy+=q*iA.w; vU=position.xy*.5+.5; vA=iB.x; vK=iB.z; vS=iA.w; vW=(inverse(viewMatrix)*c).xyz; vZ=-c.z; gl_Position=projectionMatrix*c; }`,
      fragmentShader: `uniform sampler2D uDepth,uPuff; uniform vec4 uScr; uniform vec2 uNF; varying vec2 vU; varying vec3 vW; varying float vA,vK,vZ,vS;
      void main(){ float d=texture(uDepth,gl_FragCoord.xy*uScr.xy).r; float z=uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));
        if(vK>.5&&vK<1.5){ if(z<vZ) discard; vec2 e=vU-.5; float r=length(e)*(1.+.22*sin(atan(e.y,e.x)*3.+vS*900.)); if(r>.40||vZ<1.2) discard; vec2 sh=shadeAt(vW); vec3 c=vec3(.125,.108,.09)*(uSky*.7*sh.g+uSunCol*sh.r*.55*(.45+vU.y*.7)); gl_FragColor=vec4(c,1.); return; }
        if(vK>3.5){ if(z<vZ||length(vU-.5)>.4) discard; gl_FragColor=vec4(vec3(9.,3.6,.8)*vA,1.); return; }
        float soft=clamp((z-vZ)/(.25+vS*.55),0.,1.)*smoothstep(.5,2.2,vZ); vec4 t=texture(uPuff,vU); float a=t.a*vA*soft; if(a<.004) discard;
        vec2 sh=shadeAt(vW); vec3 V=normalize(vW-cameraPosition); float g=max(dot(V,uSun),0.); vec3 n=vec3(t.rg*2.-1.,.6); float side=.72+.28*n.y;
        vec3 c=(vK>2.5?vec3(.045,.045,.05):vK>1.5?vec3(.62,.65,.68):vec3(.46,.385,.30))*(uSky*mix(.55,.95,sh.g)+uSunCol*mix(sh.r,.5,.25)*(.34*side+1.25*pow(g,5.))); c=fogged(c,vW); gl_FragColor=vec4(c*a,a); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o);
  }
  puff() {                  // one soft cloud sprite: normals in RG, density in A
    const N = 128, d = new Uint8Array(N * N * 4), H = (x, y) => { const r = Math.hypot(x, y); return clamp(1 - r, 0, 1) ** 1.25 * (0.62 + 0.75 * fbm(x * 3.1 + 7, y * 3.1 + 2, 4) + 0.25); };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i / N * 2 - 1, y = j / N * 2 - 1, h = H(x, y), e = 0.03, k = (j * N + i) * 4; d[k] = clamp(0.5 + x * 0.35 - (H(x + e, y) - h) * 3, 0, 1) * 255; d[k + 1] = clamp(0.5 + y * 0.35 - (H(x, y + e) - h) * 3, 0, 1) * 255; d[k + 3] = clamp(h * 1.5, 0, 1) * 255; }
    const t = new THREE.DataTexture(d, N, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  add(x, y, z, vx, vy, vz, size, grow, life, alpha, kind) { if (this.p.length >= this.max) this.p.shift(); this.p.push({ x, y, z, vx, vy, vz, s: size, g: grow, t: 0, l: life, a: alpha, k: kind || 0, r: Math.random() * TAU, w: (Math.random() - 0.5) * 0.9 }); }
  emit(car, dt, stage, amount) {
    this.acc = this.acc || [0, 0, 0, 0]; const m = car.m, v = car.v;
    car.wheels.forEach((w, i) => {
      if (w.load <= 0) return; const roll = Math.max(0, car.spd - 4) * 0.024, sl = Math.min(w.sx, 16), rate = (roll * (w.front ? 0.35 : 1) + sl * 0.34 * (w.front ? 0.55 : 1)) * lerp(0.35, 1, w.onRoad) * 14 * amount; this.acc[i] += rate * dt;
      while (this.acc[i] > 1) {
        this.acc[i]--; const k = Math.random, sp = (w.w * CAR.r - w.vx), back = clamp(sp * 0.22, -1, 5), x = w.cx - v[0] * dt * k() + (k() - 0.5) * 0.3, z = w.cz - v[2] * dt * k() + (k() - 0.5) * 0.3, big = 0.24 + k() * 0.22 + sl * 0.014;
        this.add(x, w.cy + big * 0.5, z, v[0] * 0.24 - m[6] * back + (k() - 0.5) * 1.3, 0.5 + k() * 1.0 + sl * 0.07, v[2] * 0.24 - m[8] * back + (k() - 0.5) * 1.3, big, 1.15 + k() * 1.1 + sl * 0.06, 1.3 + k() * 1.5, clamp(0.13 + sl * 0.034 + roll * 0.10, 0, 0.52) * lerp(0.5, 1, w.onRoad));
        if (sl > 2.2 && k() < 0.8) for (let q = 0; q < 2; q++) this.add(x, w.cy + 0.06, z, v[0] * 0.55 - m[6] * back * 1.6 + (k() - 0.5) * 5, 1.4 + k() * 3.6, v[2] * 0.55 - m[8] * back * 1.6 + (k() - 0.5) * 5, 0.006 + k() ** 2 * 0.017, 0, 0.8, 1, 1);
      }
    });
  }
  update(dt, cam) {
    const wind = 0.5, P = this.p; let j = 0; for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t >= p.l) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.k === 1 || p.k === 4) p.vy -= 9.8 * dt; else { const f = Math.exp(-2.1 * dt); p.vx = p.vx * f + wind * (1 - f); p.vz *= f; p.vy = p.vy * f + (p.k ? 1.1 : 0.10) * (1 - f); p.s += p.g * dt * (1 - 0.6 * p.t / p.l); p.r += p.w * dt; } P[j++] = p; } P.length = j;
    const c = cam.position; for (const p of P) p.d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2; P.sort((a, b) => b.d - a.d); const A = this.A.array, B = this.B.array;
    P.forEach((p, i) => { const k = i * 4, f = p.t / p.l; A[k] = p.x; A[k + 1] = p.y; A[k + 2] = p.z; A[k + 3] = p.s; B[k] = p.k === 4 ? 1 - f : p.k === 1 ? 1 : p.a * Math.min(1, p.t * 9) * (1 - f) ** 1.35; B[k + 1] = p.r; B[k + 2] = p.k; }); this.g.instanceCount = P.length; this.A.needsUpdate = this.B.needsUpdate = true;
  }
  clear() { this.p.length = 0; }
}

class Tracks {              // marks the tyres leave in the gravel, kept in a ring buffer
  constructor(scene) {
    const N = this.N = 420; this.i = 0; this.last = [null, null, null, null]; const g = this.g = new THREE.BufferGeometry(), I = []; this.P = new THREE.BufferAttribute(new Float32Array(N * 12), 3); this.C = new THREE.BufferAttribute(new Float32Array(N * 4), 1); this.P.setUsage(THREE.DynamicDrawUsage); this.C.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < N; i++) I.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3); g.setAttribute('position', this.P); g.setAttribute('aA', this.C); g.setIndex(I);
    const m = mat({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'attribute float aA; varying float vA; varying vec3 vW; void main(){ vA=aA; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying float vA; varying vec3 vW; void main(){ vec2 s=shadeAt(vW); gl_FragColor=vec4(fogged(vec3(.085,.068,.052)*(uSky*.6*s.g+uSunCol*.45*treeShadow(vW,s.r)),vW),vA); }' });
    const o = this.o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2e5; scene.add(o);
  }
  update(car) {
    let dirty = false; car.wheels.forEach((w, i) => {
      const a = w.load > 0 ? clamp((w.sx - 1.4) * 0.11, 0, 0.55) * w.onRoad : 0, L = this.last[i]; if (a <= 0.01) { this.last[i] = null; return; } if (L && (w.cx - L.x) ** 2 + (w.cz - L.z) ** 2 < 0.09) return;
      let dx = L ? w.cx - L.x : car.v[0], dz = L ? w.cz - L.z : car.v[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const h = 0.105, y = w.ground + 0.012, n = { x: w.cx, z: w.cz, a, e: [w.cx + dz * h, y, w.cz - dx * h, w.cx - dz * h, y, w.cz + dx * h] };
      if (L && l < 3) { const k = this.i++ % this.N; this.P.array.set(L.e, k * 12); this.P.array.set(n.e, k * 12 + 6); this.C.array.set([L.a, L.a, a, a], k * 4); dirty = true; } this.last[i] = n;
    }); if (dirty) { this.P.needsUpdate = true; this.C.needsUpdate = true; }
  }
  clear() { this.P.array.fill(0); this.P.needsUpdate = true; this.last = [null, null, null, null]; }
}
