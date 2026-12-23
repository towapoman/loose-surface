// ---------- building the forest ----------
const NEAR_R = 27, CH = 128;
class World {
  constructor(stage, tex, data) {
    this.st = stage; this.tex = tex; this.data = data; this.scene = new THREE.Scene(); this.obstacles = new Obstacles(); this.chunks = []; this.shadowScene = new THREE.Scene();
    this.camU = { value: new THREE.Vector3() }; this.timeU = { value: 0 }; this.carU = { value: new THREE.Vector4() }; this.grassR = { value: 62 }; this.R = rng(77); this.treeFar = 420;
  }

  *build() {
    yield 'Growing the forest'; this.placeTrees(); this.saplings(); this.bakeShade();
    yield 'Cutting the road'; this.ground(); this.road();
    yield 'Planting the verges'; this.impostors(); this.nearTrees(); this.grass(); this.rocks(); this.pebbles(); this.sky();
    yield 'Setting up the stage'; this.props();
  }

  farGate(x, z) { const st = this.st; let b = 1e9; for (let i = 0; i < st.n; i += 40) { const d = (x - st.x[i]) ** 2 + (z - st.z[i]) ** 2; if (d < b) b = d; } return Math.sqrt(b); }

  placeTrees() {
    const st = this.st, R = this.R, T = this.trees = [], C = 3.7, meta = this.data.trees; this.bins = new Map();
    for (let z = st.z0 + 8; z < st.z0 + (st.gh - 1) * GRID - 8; z += C) for (let x = st.x0 + 8; x < st.x0 + (st.gw - 1) * GRID - 8; x += C) {
      const px = x + (R() - 0.5) * C * 0.9, pz = z + (R() - 0.5) * C * 0.9, d = st.roadDist(px, pz);
      if (d < 7 || (d > 59 && this.farGate(px, pz) > 128)) continue;
      const far = d > 59, clear = fbm(px * 0.013 + 40, pz * 0.013, 2), edge = d < 16;
      let dens = far ? 0.34 : d > 34 ? 0.5 : 0.72; dens *= smooth(-0.36, -0.12, clear + (d > 30 ? 0.1 : 0)); if (R() > dens) continue;
      const pine = noise2(px * 0.008 + 9, pz * 0.008) + (R() - 0.5) * 0.9 > 0.22, k = pine ? 3 : R() * 3 | 0, m = meta[k];
      let h = pine ? 13 + R() * 7 : 9.5 + R() * R() * 11; if (edge && R() < 0.35) h *= 0.55; if (far) h *= 1.12; const s = h / m.H;
      if (d < 6.3 + m.R * s * (pine ? 0.45 : 0.62)) continue;
      const t = { x: px, z: pz, y: st.grid(px, pz), s, k, yaw: R() * TAU, tint: R(), seed: R(), h, d, r: m.R * s }; T.push(t);
      if (d < 40) { const b = Math.floor(px / 32) + ',' + Math.floor(pz / 32); let l = this.bins.get(b); if (!l) this.bins.set(b, l = []); l.push(t); }
      if (d < 34) this.obstacles.add({ x: px, z: pz, y: t.y, h: h * 0.7, r: 0.05 + h * 0.0135 });
    }
  }

  saplings() {             // young spruces and low growth under the canopy
    const st = this.st, R = rng(404), m = this.data.trees; for (let i = 6; i < st.n - 6; i++) for (const sd of [-1, 1]) {
      if (noise2(i * 0.045, sd * 5) < -0.25 || R() > 0.62) continue; const lat = sd * (6.6 + R() ** 1.5 * 15), h0 = st.hd[i], x = st.x[i] + Math.cos(h0) * lat, z = st.z[i] - Math.sin(h0) * lat, d = st.roadDist(x, z), k = R() * 3 | 0, h = 0.8 + R() ** 2 * 3.0, s = h / m[k].H; if (d < 6.2 + m[k].R * s) continue;
      this.trees.push({ x, z, y: st.grid(x, z), s, k, yaw: R() * TAU, tint: 0.25 + R() * 0.75, seed: -R(), h, d, r: m[k].R * s });
    }
  }

  bakeShade() {            // blurry sun and sky visibility for everything beyond the live shadow map
    const st = this.st, w = st.gw, h = st.gh, S = new Float32Array(w * h), A = new Float32Array(w * h), hx = sunDir.x, hz = sunDir.z, hl = Math.hypot(hx, hz), k = hl / sunDir.y;
    const splat = (B, x, z, r, v) => {
      const cx = (x - st.x0) / GRID, cz = (z - st.z0) / GRID, q = r / GRID, a = Math.max(0, Math.ceil(cx - q)), b = Math.min(w - 1, cx + q), c = Math.max(0, Math.ceil(cz - q)), d = Math.min(h - 1, cz + q);
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const e = ((i - cx) ** 2 + (j - cz) ** 2) / (q * q); if (e < 1) B[j * w + i] += v * (1 - e); }
    };
    for (const t of this.trees) { splat(A, t.x, t.z, t.r * 1.5 + 1, 0.6); for (let y = t.h * 0.15; y < t.h; y += 2.2) splat(S, t.x - hx / hl * k * y, t.z - hz / hl * k * y, Math.max(2.1, t.r * (1.1 - y / t.h) + 0.9), 0.85); }
    const px = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { px[i * 4] = 255 * Math.exp(-S[i] * 0.95); px[i * 4 + 1] = 255 * Math.exp(-A[i] * 0.55); px[i * 4 + 3] = 255; }
    const t = this.shadeT = new THREE.DataTexture(px, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.shadePx = px;
    SH.uShade.value = t; SH.uShadeXf.value.set(st.x0 - GRID / 2, st.z0 - GRID / 2, 1 / (w * GRID), 1 / (h * GRID));
  }

  ground() {
    const st = this.st, m = this.groundMat = mat({ vertexShader: GROUND_VS, fragmentShader: GROUND_FS }), idx = {}, N = CH / GRID;
    const index = step => {
      if (idx[step]) return idx[step]; const n = N / step, a = [], W = n + 1, ring = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * W + i; (i + j) & 1 ? a.push(q, q + W, q + 1, q + 1, q + W, q + W + 1) : a.push(q, q + W, q + W + 1, q, q + W + 1, q + 1); }
      for (let i = 0; i < n; i++) ring.push(i); for (let j = 0; j < n; j++) ring.push(j * W + n); for (let i = n; i > 0; i--) ring.push(n * W + i); for (let j = n; j > 0; j--) ring.push(j * W);
      const s0 = W * W; for (let i = 0; i < ring.length; i++) { const v = (i + 1) % ring.length; a.push(ring[i], ring[v], s0 + i, ring[v], s0 + v, s0 + i); }   // skirt hides cracks between detail levels
      return idx[step] = { a: new THREE.BufferAttribute(new Uint16Array(a), 1), ring };
    };
    const nx = (st.gw - 1) / N, nz = (st.gh - 1) / N, H = st.H;
    for (let cz = 0; cz < nz; cz++) for (let cx = 0; cx < nx; cx++) {
      const wx = st.x0 + (cx + 0.5) * CH, wz = st.z0 + (cz + 0.5) * CH, dr = this.farGate(wx, wz); if (dr > 370) continue;
      const near = dr < 150, c = { x: wx, z: wz, near, lod: [] }; let y0 = 1e9, y1 = -1e9;
      for (const s of near ? [1, 2, 4] : [8]) {
        const n = N / s, W = n + 1, { a, ring } = index(s), V = W * W + ring.length, P = new Float32Array(V * 3), Q = new Float32Array(V * 3), L = new Float32Array(V);
        const put = (v, i, j, drop) => {
          const gx = cx * N + i * s, gz = cz * N + j * s, q = gz * st.gw + gx, xb = Math.min(gx + 1, st.gw - 1), xa = Math.max(gx - 1, 0), zb = Math.min(gz + 1, st.gh - 1), za = Math.max(gz - 1, 0), y = H[q];
          P[v * 3] = st.x0 + gx * GRID; P[v * 3 + 1] = y - drop - (st.D[q] < 6.7 ? 0.75 : 0); P[v * 3 + 2] = st.z0 + gz * GRID;
          const dx = (H[gz * st.gw + xb] - H[gz * st.gw + xa]) / ((xb - xa) * GRID), dz = (H[zb * st.gw + gx] - H[za * st.gw + gx]) / ((zb - za) * GRID), l = 1 / Math.hypot(dx, 1, dz);
          Q[v * 3] = -dx * l; Q[v * 3 + 1] = l; Q[v * 3 + 2] = -dz * l; L[v] = Math.min(st.D[q], 60); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        };
        for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) put(j * W + i, i, j, 0); ring.forEach((r, k) => put(W * W + k, r % W, r / W | 0, 2.5));
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('aLat', new THREE.BufferAttribute(L, 1)); g.setAttribute('aRut', new THREE.BufferAttribute(new Float32Array(V), 1)); g.setIndex(a);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(wx, (y0 + y1) / 2, wz), Math.hypot(CH * 0.71, (y1 - y0) / 2 + 3)); const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.visible = false; this.scene.add(o); c.lod.push(o);
      }
      this.chunks.push(c);
    }
  }

  road() {
    const st = this.st, half = [0, 0.4, 0.82, 1.25, 1.8, 2.5, 3.1, 3.55, 3.95, 4.4, 5, 5.6, 6.3, 7.1, 8, 9], cols = [...half.slice(1).reverse().map(v => -v), ...half], W = cols.length, L = 48; this.roadMeshes = []; const ia = [];
    for (let j = 0; j < L; j++) for (let i = 0; i < W - 1; i++) { const q = j * W + i; ia.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); }
    const shared = new THREE.BufferAttribute(new Uint16Array(ia), 1);
    const at = (i, lat) => { i = clamp(i, 0, st.n - 1); const hh = st.hd[i], X = st.x[i] + Math.cos(hh) * lat, Z = st.z[i] - Math.sin(hh) * lat, al = Math.abs(lat); let y = st.y[i] + st.profile(i, lat); if (al > 6) y = lerp(y, st.grid(X, Z), smooth(6, 8.6, al)); return [X, y, Z]; };
    for (let s0 = 0; s0 + 1 < st.n; s0 += L) {
      const n = Math.min(L, st.n - 1 - s0), nv = (n + 1) * W, P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), A = new Float32Array(nv), B = new Float32Array(nv), box = new THREE.Box3();
      for (let j = 0; j <= n; j++) for (let i = 0; i < W; i++) {
        const i0 = s0 + j, lat = cols[i], v = j * W + i, p = at(i0, lat), a = at(i0, lat + 0.12), b = at(i0, lat - 0.12), f = at(i0 + 1, lat), g = at(i0 - 1, lat); if (Math.abs(lat) > 8.5) p[1] -= 0.35;
        const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = f[0] - g[0], vy = f[1] - g[1], vz = f[2] - g[2], x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux, l = 1 / Math.hypot(x, y, z);
        P.set(p, v * 3); Q[v * 3] = x * l; Q[v * 3 + 1] = y * l; Q[v * 3 + 2] = z * l; A[v] = lat;
        const r = lat - noise2(i0 * 0.045, 3.3) * 0.22; B[v] = Math.max(Math.exp(-(((r - 0.85) / 0.55) ** 2)), Math.exp(-(((r + 0.85) / 0.55) ** 2))) * 0.95; box.expandByPoint(new THREE.Vector3(...p));
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('aLat', new THREE.BufferAttribute(A, 1)); g.setAttribute('aRut', new THREE.BufferAttribute(B, 1));
      g.setIndex(n === L ? shared : new THREE.BufferAttribute(new Uint16Array(ia.slice(0, n * (W - 1) * 6)), 1)); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const o = new THREE.Mesh(g, this.groundMat); o.matrixAutoUpdate = false; this.scene.add(o); this.roadMeshes.push({ o, c: g.boundingSphere.center });
    }
  }

  // --- instancing helpers ---
  inst(base, list, fa, fb, max) {
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    const n = max || list.length, A = new Float32Array(n * 4), B = new Float32Array(n * 4); list.forEach((t, i) => { A.set(fa(t), i * 4); B.set(fb(t), i * 4); });
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = list.length; return g;
  }
  group(list, size) { const m = new Map(); for (const t of list) { const k = Math.floor(t.x / size) + ',' + Math.floor(t.z / size); let l = m.get(k); if (!l) m.set(k, l = []); l.push(t); } return [...m.values()]; }
  sphere(l, h, pad) { const b = new THREE.Box3(); for (const t of l) { b.expandByPoint(new THREE.Vector3(t.x, t.y, t.z)); b.expandByPoint(new THREE.Vector3(t.x, t.y + (h || t.h), t.z)); } const s = b.getBoundingSphere(new THREE.Sphere()); s.radius += pad; return s; }
  quad() { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]); return q; }

  impostors() {
    const q = this.quad(), u = () => ({ uTree: { value: this.tex.trees }, uCam: this.camU, uNear: { value: NEAR_R }, uShadowPass: { value: 0 }, uTime2: this.timeU, uDim: { value: this.data.trees.map(m => new THREE.Vector2(m.R, m.H)) } });
    this.impMat = mat({ vertexShader: IMP_VS, fragmentShader: IMP_FS, uniforms: u(), side: THREE.DoubleSide });
    const su = u(); su.uShadowPass.value = 1; su.uTime2 = { value: 0 }; this.impSh = new THREE.ShaderMaterial({ vertexShader: IMP_VS, fragmentShader: IMP_SH, uniforms: su, side: THREE.DoubleSide }); this.imps = [];
    for (const l of this.group(this.trees, 88)) {
      const g = this.inst(q, l, t => [t.x, t.y, t.z, t.s], t => [t.yaw, t.k, t.tint, t.seed]); g.boundingSphere = this.sphere(l, 0, 6);
      const o = new THREE.Mesh(g, this.impMat); o.matrixAutoUpdate = false; this.scene.add(o);
      if (l.some(t => t.d < 59)) { const s = new THREE.Mesh(g, this.impSh); s.matrixAutoUpdate = false; this.shadowScene.add(s); }
      this.imps.push({ o, c: g.boundingSphere.center });
    }
  }

  nearTrees() {
    const D = this.data, R = rng(5); this.near = [];
    D.trees.forEach((t, k) => {
      const P = [], Nn = [], U = [], B = [], I = [], pine = k === 3, SG = 7, RG = 7; const vert = (p, n, u, v, b) => { P.push(...p); Nn.push(...n); U.push(u, v); B.push(b); return P.length / 3 - 1; };
      const centre = y => { if (pine) return [0, 0]; let sx = 0, sz = 0, w = 1e-3; for (const b of t.b) { const e = Math.exp(-(((b[1] - y) / 0.5) ** 2)); sx += b[0] * e; sz += b[2] * e; w += e; } return [sx / w, sz / w]; };   // trunk follows the scanned branch bases
      for (let j = 0; j <= RG; j++) { const y = t.H * 0.97 * j / RG - (j ? 0 : 0.12), r = t.H * 0.0125 * (1 - j / RG * 0.93) * (j ? 1 : 1.35), [cx, cz] = centre(y); for (let i = 0; i <= SG; i++) { const a = i / SG * TAU; vert([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [Math.cos(a), 0.1, Math.sin(a)], i / SG * 2, y * 0.9, 1); } }
      for (let j = 0; j < RG; j++) for (let i = 0; i < SG; i++) { const q = j * (SG + 1) + i; I.push(q, q + SG + 1, q + 1, q + 1, q + SG + 1, q + SG + 2); }
      for (const b of t.b) {
        const p = new THREE.Vector3(b[0], b[1], b[2]), d = new THREE.Vector3(b[3] - b[0], b[4] - b[1], b[5] - b[2]), L = d.length() * 1.12; if (L < 0.18) continue; d.normalize();
        const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), sd = new THREE.Vector3().crossVectors(up, d).normalize(), nn = new THREE.Vector3().crossVectors(d, sd);
        const rc = D.rects[pine ? 4 + (R() * 2 | 0) : (R() * 4 | 0)], flip = R() < 0.5 ? -1 : 1, wide = pine ? 1.35 : 1.3;
        for (let c = 0; c < 3; c++) {             // two tilted sprays plus a narrower crossing one
          const ro = [0.38, -0.42, 1.5][c] + (R() - 0.5) * 0.3, ax = sd.clone().multiplyScalar(Math.cos(ro)).addScaledVector(nn, Math.sin(ro)), wk = wide * (c > 1 ? 0.7 : 1) * (c === 1 ? -1 : 1), row = [];
          for (let j = 0; j <= 2; j++) { const f = j / 2, sag = (pine ? 0.02 : 0.10) * L * Math.sin(f * Math.PI) - (pine ? 0 : 0.10) * L * f * f;
            for (const e of [4, 5]) { const v = new THREE.Vector3().copy(p).addScaledVector(d, f * L).addScaledVector(ax, rc[e] * wk * L * flip); v.y += sag; const n = new THREE.Vector3(v.x, 0, v.z).normalize().multiplyScalar(0.9).add(new THREE.Vector3(0, 0.55, 0)).addScaledVector(nn, 0.35).normalize(); row.push(vert(v.toArray(), n.toArray(), rc[e === 4 ? 0 : 2], lerp(rc[1], rc[3], f), 0)); } }
          I.push(row[0], row[2], row[1], row[1], row[2], row[3], row[2], row[4], row[3], row[3], row[4], row[5]);
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aBark', new THREE.Float32BufferAttribute(B, 1)); g.setIndex(I);
      const ig = this.inst(g, [], null, null, 160); ig.instanceCount = 0; ig.attributes.iA.setUsage(THREE.DynamicDrawUsage); ig.attributes.iB.setUsage(THREE.DynamicDrawUsage);
      const o = new THREE.Mesh(ig, mat({ vertexShader: NEAR_VS, fragmentShader: NEAR_FS, side: THREE.DoubleSide, uniforms: { uBr: { value: this.tex.branches }, uBark: { value: this.tex.bark }, uNear: { value: NEAR_R }, uH: { value: t.H }, uTime2: this.timeU } }));
      o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 20; this.scene.add(o); this.near.push(ig);
    });
  }

  grass() {
    const st = this.st, R = rng(31), L = [];
    const put = (i, lat, k, ty, dry) => { const h = st.hd[i], x = st.x[i] + Math.cos(h) * lat, z = st.z[i] - Math.sin(h) * lat; if (st.roadDist(x, z) < 3.9) return; L.push({ x, z, y: st.height(x, z, { i, s: i * DS, lat, dist: Math.abs(lat) }), k, ty, yaw: R() * Math.PI, dry, seed: R() }); };
    for (let i = 4; i < st.n - 2; i++) for (const sd of [-1, 1]) {
      const lush = 0.6 + 0.8 * noise2(i * 0.03, sd * 7), dry = clamp(0.35 + noise2(i * 0.017, sd * 11) * 0.7, 0, 1);
      for (let j = 0; j < 20; j++) { const f = R(), lat = 4.2 + f * f * 5.4; if (R() > lush + 0.35) continue; const tall = smooth(4.2, 6, lat); put(i, sd * lat, (0.55 + R() * 0.70) * (0.50 + 0.62 * tall), R() < 0.46 ? 2 : R() < 0.5 ? 0 : R() < 0.6 ? 1 : 3, clamp(dry + (R() - 0.5) * 0.5, 0, 1)); }
      for (let j = 0; j < 9; j++) { const lat = 7.2 + R() * 14, f = R() < 0.30; if (R() < 0.8) put(i, sd * lat, f ? 1.25 + R() * 0.9 : 0.7 + R() * 0.7, f ? 4 + (R() * 4 | 0) : R() < 0.6 ? 2 : 0, f ? R() * 0.25 : dry * 0.7); }
    }
    const m = mat({ vertexShader: GRASS_VS, fragmentShader: GRASS_FS, side: THREE.DoubleSide, uniforms: { uPl: { value: this.tex.plants }, uCam: this.camU, uTime2: this.timeU, uGrassR: this.grassR, uCarP: this.carU } }), q = this.quad(); this.gr = [];
    for (const l of this.group(L, 44)) { const g = this.inst(q, l, t => [t.x, t.y, t.z, t.k], t => [t.yaw, t.ty, t.dry, t.seed]); g.boundingSphere = this.sphere(l, 1, 1); const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; this.scene.add(o); this.gr.push({ o, c: g.boundingSphere.center }); }
  }

  rocks() {
    const st = this.st, D = this.data, R = rng(9), m = mat({
      vertexShader: `attribute vec4 iA,iB; varying vec3 vW,vN,vL; void main(){ float c=cos(iB.x),s=sin(iB.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vL=position*iA.w; vec3 w=R*(position*iA.w*vec3(1.,iB.y,1.))+iA.xyz; vW=w; vN=R*(normal/vec3(1.,iB.y,1.)); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform sampler2DArray uGD,uGN; varying vec3 vW,vN,vL; void main(){ vec3 n=normalize(vN),a=abs(n); vec2 u=a.y>max(a.x,a.z)?vL.xz:a.x>a.z?vL.zy:vL.xy; u*=.55; vec3 c=texture(uGD,vec3(u,4.)).rgb*.95; vec2 t=texture(uGN,vec3(u,4.)).rg*2.-1.; float ms=smoothstep(.55,.9,n.y+t.x*.3); c=mix(c,texture(uGD,vec3(u,3.)).rgb*.7,ms*.75); n=normalize(n+vec3(t.x,0.,t.y)*.7); vec2 sh=shadeAt(vW); float sun=treeShadow(vW+n*.08,sh.r); c=c*(mix(uGnd,uSky,n.y*.5+.5)*mix(.5,1.,sh.g)+uSunCol*max(dot(n,uSun),0.)*sun); gl_FragColor=vec4(fogged(c,vW),1.); }`
    });
    const sets = [[], [], []];
    for (let i = 60; i < st.n - 20; i++) if (R() < 0.16) {
      const sd = R() < 0.5 ? 1 : -1, big = R() < 0.18, lat = sd * (big ? 7.4 + R() * 8 : 4.9 + R() * 6), h = st.hd[i], x = st.x[i] + Math.cos(h) * lat, z = st.z[i] - Math.sin(h) * lat; if (st.roadDist(x, z) < (big ? 6.6 : 4.6)) continue;
      const k = big ? 0.55 + R() * 1.0 : 0.14 + R() * 0.26, y = st.height(x, z, { i, s: i * DS, lat, dist: Math.abs(lat) }); sets[R() * 3 | 0].push({ x, y: y + k * 0.12, z, k, yaw: R() * TAU, sq: 0.7 + R() * 0.5, h: 1 }); if (big) this.obstacles.add({ x, z, y, h: k * 0.7, r: k * 0.72 });
    }
    sets.forEach((l, k) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(D.rocks[k], 3)); g.setIndex(D.rockIdx); g.computeVertexNormals(); for (const s of this.group(l, 160)) { const ig = this.inst(g, s, t => [t.x, t.y, t.z, t.k], t => [t.yaw, t.sq, 0, 0]); ig.boundingSphere = this.sphere(s, 1, 2); const o = new THREE.Mesh(ig, m); o.matrixAutoUpdate = false; o.renderOrder = 30; this.scene.add(o); } });
  }

  pebbles() {              // loose stones thrown to the edges and the crown of the road
    const st = this.st, R = rng(71), L = []; for (let i = 6; i < st.n - 2; i++) for (let j = 0; j < 30; j++) {
      const q = R(), a = q < 0.62 ? 3.05 + (R() + R()) * 0.85 : q < 0.80 ? R() * 0.38 : 1.7 + R() * 1.5, lat = (R() < 0.5 ? -1 : 1) * a, h = st.hd[i], ds = R(), x = st.x[i] + Math.cos(h) * lat + Math.sin(h) * ds, z = st.z[i] - Math.sin(h) * lat + Math.cos(h) * ds, k = 0.011 + R() ** 3 * 0.050 * (a > 3 ? 1.2 : 0.75); L.push({ x, z, y: st.height(x, z, { i, s: i + ds, lat, dist: a }) + k * 0.25, k, yaw: R() * TAU, sq: 0.5 + R() * 0.35, h: 0.1, c: R() }); }
    const g0 = new THREE.IcosahedronGeometry(1, 0), p = g0.attributes.position, q = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); const f = 0.78 + 0.42 * hash2(Math.round(q.x * 50), Math.round(q.y * 50 + q.z * 777)); p.setXYZ(i, q.x * f * 1.15, q.y * f, q.z * f * 0.9); } g0.computeVertexNormals(); g0.deleteAttribute('uv');
    const m = mat({ uniforms: { uCam: this.camU }, vertexShader: `attribute vec4 iA,iB; uniform vec3 uCam; varying vec3 vW,vN; varying float vC; void main(){ float d=length(uCam-iA.xyz),k=iA.w*(1.-smoothstep(26.,40.,d)); if(k<.004){ gl_Position=vec4(2.,2.,2.,1.); return; } float c=cos(iB.x),s=sin(iB.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 w=R*(position*vec3(1.,iB.y,1.))*k+iA.xyz; vW=w; vN=R*(normal/vec3(1.,iB.y,1.)); vC=iB.z; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform sampler2DArray uGD; varying vec3 vW,vN; varying float vC; void main(){ vec3 n=normalize(vN); vec3 c=mix(vec3(.17,.16,.15),vec3(.40,.35,.29),vC)*(.75+.5*texture(uGD,vec3(vW.xz*2.+vC*7.,1.)).g*2.); vec2 sh=shadeAt(vW); float sun=treeShadow(vW+vec3(0.,.03,0.),sh.r)*carShadow(vW); c=c*(mix(uGnd,uSky,n.y*.5+.5)*mix(.42,1.,sh.g)*.9+uSunCol*max(dot(n,uSun),0.)*sun); gl_FragColor=vec4(fogged(c,vW),1.); }` });
    this.peb = []; for (const l of this.group(L, 24)) { const g = this.inst(g0, l, t => [t.x, t.y, t.z, t.k], t => [t.yaw, t.sq, t.c, 0]); g.boundingSphere = this.sphere(l, 0.1, 0.5); const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.visible = false; o.renderOrder = 50; this.scene.add(o); this.peb.push({ o, c: g.boundingSphere.center, r: g.boundingSphere.radius }); }
  }

  sky() {
    SH.uSkyT.value = this.tex.sky; const o = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), mat({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: SKY_FS }));
    o.frustumCulled = false; o.renderOrder = 1e6; this.scene.add(o);
  }

  props() {
    const st = this.st, S = this.scene, std = o => patchPBR(new THREE.MeshStandardMaterial(o), 1), add = o => { o.updateMatrix(); o.matrixAutoUpdate = false; S.add(o); return o; };
    const at = (i, lat) => { const h = st.hd[i], x = st.x[i] + Math.cos(h) * lat, z = st.z[i] - Math.sin(h) * lat; return new THREE.Vector3(x, st.height(x, z, { i, s: i * DS, lat, dist: Math.abs(lat) }), z); };
    const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    const wood = std({ color: 0xa08a68, roughness: 0.9 }), dark = std({ color: 0x23262a, roughness: 0.5, metalness: 0.6 });

    // start and finish gantries
    for (const [s, label, bg, fg] of [[START_S + 3, 'START', '#12343b', '#f3efe4'], [st.finishS, 'FINISH', '#e4572e', '#fff6e6']]) {
      const i = Math.round(s), g = new THREE.Group(); g.position.set(st.x[i], st.y[i], st.z[i]); g.rotation.y = st.hd[i];
      const t = cv(1024, 160, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = '700 112px "Saira Semi Condensed", "Arial Narrow", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, w / 2, h / 2 + 6); for (const x of [0, w - 170]) for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if ((a + b) & 1) c.fillRect(x + a * 34, b * 32, 34, 32); });
      const cloth = std({ map: t, roughness: 0.8 }); for (const f of [-1, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 1.35), cloth); b.position.set(0, 5, f * 0.24); b.rotation.y = f < 0 ? Math.PI : 0; g.add(b); }
      const pipes = [], tube = (r, l, x, y, z, rz) => { const p = new THREE.CylinderGeometry(r, r, l, 7); if (rz) p.rotateZ(rz); p.translate(x, y, z); pipes.push(p); };
      for (const sx of [-1, 1]) { for (const dz of [-0.22, 0.22]) for (const dx of [0, 0.42]) tube(0.035, 6.6, sx * (5.1 + dx), 2.5, dz); for (let k = 0; k < 9; k++) tube(0.018, 0.78, sx * 5.31, 0.4 + k * 0.62, k & 1 ? 0.22 : -0.22, (k & 1 ? 1 : -1) * 0.95); const q = at(i, sx * 5.3); this.obstacles.add({ x: q.x, z: q.z, y: q.y, h: 5, r: 0.35 }); }
      for (const yy of [4.3, 5.7]) for (const dz of [-0.22, 0.22]) tube(0.03, 11, 0, yy, dz, Math.PI / 2); g.add(new THREE.Mesh(mergeGeo(pipes), dark)); S.add(g);
    }

    // tape and posts on the outside of the tighter corners, arrow boards at the slowest ones
    const posts = [], tape = { P: [], U: [], I: [] }, boards = [];
    for (const g of st.segs) {
      if (g.type === 'S' || g.grade > 4) continue; const out = g.type === 'L' ? -1 : 1; let prev = -1;
      for (let i = g.s0 - 6; i < g.s1 + 8; i += 4) { if (i < 5 || i > st.n - 5) continue; const p = at(i, out * 6.7); posts.push(p); this.obstacles.add({ x: p.x, z: p.z, y: p.y, h: 1, r: 0.05, soft: 1, post: posts.length - 1 }); const v = tape.P.length / 3; for (const y of [0.82, 0.93]) { tape.P.push(p.x, p.y + y, p.z); tape.U.push(i * 0.5, y > 0.9 ? 1 : 0); } if (prev >= 0) tape.I.push(prev, v, prev + 1, prev + 1, v, v + 1); prev = v; }
      if (g.grade <= 2) for (let k = 0; k < 3; k++) boards.push([Math.round(lerp(g.s0, g.s1, 0.28 + k * 0.22)), out, g.type]);
    }
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.034, 1.25, 6), wood, posts.length), M = new THREE.Matrix4(); posts.forEach((p, i) => pm.setMatrixAt(i, M.makeTranslation(p.x, p.y + 0.45, p.z))); pm.frustumCulled = false; add(pm); this.posts = { pm, posts, down: new Set() };
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tape.P, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(tape.U, 2)); tg.setIndex(tape.I); tg.computeVertexNormals();
    const tt = cv(128, 16, (c, w, h) => { c.fillStyle = '#f2ead8'; c.fillRect(0, 0, w, h); c.fillStyle = '#d8431f'; for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * 64, h); c.lineTo(i * 64 + 32, h); c.lineTo(i * 64 + 46, 0); c.lineTo(i * 64 + 14, 0); c.fill(); } }); tt.wrapS = THREE.RepeatWrapping; this.posts.tape = tg; this.posts.rest = Float32Array.from(tape.P); add(new THREE.Mesh(tg, std({ map: tt, roughness: 0.6, side: THREE.DoubleSide })));
    const arrow = d => cv(256, 160, (c, w, h) => { c.fillStyle = '#e9b22b'; c.fillRect(0, 0, w, h); c.fillStyle = '#17191b'; c.fillRect(6, 6, w - 12, h - 12); c.fillStyle = '#e9b22b'; for (let k = 0; k < 2; k++) { const x = 50 + k * 90, X = v => d === 'R' ? x + v : w - x - v; c.beginPath(); [[0, 28], [38, 28], [82, 80], [38, 132], [0, 132], [44, 80]].forEach(([a, b], n) => n ? c.lineTo(X(a), b) : c.moveTo(X(a), b)); c.fill(); } });
    const am = { L: std({ map: arrow('L'), roughness: 0.6, side: THREE.DoubleSide }), R: std({ map: arrow('R'), roughness: 0.6, side: THREE.DoubleSide }) };
    const legs = []; for (const [i, out, d] of boards) { const p = at(i, out * 7.6), o = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.94), am[d]); o.position.copy(p); o.position.y += 1.25; const b = clamp(i - 26, 0, st.n - 1); o.lookAt(st.x[b], o.position.y, st.z[b]); add(o); for (const e of [-0.55, 0.55]) { const v = new THREE.Vector3(e, 0, -0.03).applyQuaternion(o.quaternion), q = new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6); q.translate(p.x + v.x, p.y + 0.5, p.z + v.z); legs.push(q); } } if (legs.length) { const lm = add(new THREE.Mesh(mergeGeo(legs), wood)); lm.frustumCulled = false; }

    // log piles waiting for the timber lorry
    const bark = std({ map: this.tex.barkS, roughness: 0.95 }), cut = std({ map: cv(128, 128, (c, w) => { c.fillStyle = '#c79b62'; c.fillRect(0, 0, w, w); for (let r = 60; r > 3; r -= 5) { c.strokeStyle = r % 2 ? 'rgba(110,70,30,.5)' : 'rgba(150,100,50,.35)'; c.lineWidth = 2; c.beginPath(); c.arc(64, 64, r, 0, 7); c.stroke(); } }), roughness: 0.9 });
    const lg = new THREE.CylinderGeometry(1, 1.06, 1, 14, 1); lg.rotateX(Math.PI / 2); const Rn = rng(3), logs = [];
    for (const i of [310, 880, 1420, 2010, 2620, 3230]) {
      const sd = Rn() < 0.5 ? 1 : -1, h = st.hd[i], y = at(i, sd * 8.6).y;
      for (let row = 0; row < 4; row++) for (let k = 0; k < 7 - row; k++) { const r = 0.16 + Rn() * 0.07, lat = sd * (7.3 + (k + row * 0.5) * 0.42); logs.push(new THREE.Matrix4().compose(new THREE.Vector3(st.x[i] + Math.cos(h) * lat, y + 0.12 + row * 0.36, st.z[i] - Math.sin(h) * lat), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h + (Rn() - 0.5) * 0.03, 0)), new THREE.Vector3(r, r, 4.4 + Rn() * 0.7))); }
      for (let d = -2; d <= 2; d++) for (let e = 0; e < 3; e++) { const p = at(clamp(i + d, 0, st.n - 1), sd * (7.6 + e)); this.obstacles.add({ x: p.x, z: p.z, y: p.y, h: 1.4, r: 0.6 }); }
    }
    for (let i = 90; i < st.n - 90; i += 14 + Rn() * 40 | 0) { const sd = Rn() < 0.5 ? 1 : -1, stump = Rn() < 0.55, lat = sd * (7.6 + Rn() * 8), h = st.hd[i], x = st.x[i] + Math.cos(h) * lat, z = st.z[i] - Math.sin(h) * lat; if (st.roadDist(x, z) < 7) continue; const y = st.grid(x, z), r = stump ? 0.17 + Rn() * 0.12 : 0.11 + Rn() * 0.09;
      logs.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + (stump ? 0.18 : r * 0.7), z), new THREE.Quaternion().setFromEuler(stump ? new THREE.Euler(-Math.PI / 2 + (Rn() - 0.5) * 0.12, 0, 0) : new THREE.Euler((Rn() - 0.5) * 0.12, Rn() * TAU, 0)), new THREE.Vector3(r, r, stump ? 0.5 + Rn() * 0.35 : 3 + Rn() * 5))); }
    const lm = new THREE.InstancedMesh(lg, [bark, cut, cut], logs.length); logs.forEach((m, i) => lm.setMatrixAt(i, m)); lm.frustumCulled = false; add(lm);
  }

  // A marker post knocked over by the car takes its piece of tape down with it.
  fallPost(o, v) {
    const T = this.posts, i = o.post; if (i == null) return; const p = T.posts[i], l = Math.hypot(v[0], v[2]) || 1, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(v[2] / l, 0, -v[0] / l), 1.42), dx = v[0] / l * 0.5, dz = v[2] / l * 0.5; T.down.add(i); T.pm.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x + dx, this.st.grid(p.x + dx, p.z + dz) + 0.07, p.z + dz), q, new THREE.Vector3(1, 1, 1))); T.pm.instanceMatrix.needsUpdate = true;
    const a = T.tape.attributes.position; for (let k = 0; k < 2; k++) a.setXYZ(i * 2 + k, p.x + dx * 1.6, p.y + 0.06 + k * 0.05, p.z + dz * 1.6); a.needsUpdate = true;
  }
  raisePosts() { const T = this.posts; if (!T.down.size) return; const M = new THREE.Matrix4(); for (const i of T.down) { const p = T.posts[i]; T.pm.setMatrixAt(i, M.makeTranslation(p.x, p.y + 0.45, p.z)); } T.down.clear(); T.pm.instanceMatrix.needsUpdate = true; T.tape.attributes.position.array.set(T.rest); T.tape.attributes.position.needsUpdate = true; }

  // Per-frame visibility: pick terrain detail, draw near things first, swap close trees to real geometry.
  update(cam, frustum, t) {
    const p = cam.position; this.camU.value.copy(p); this.timeU.value = t;
    for (const c of this.chunks) { const d = Math.max(0, Math.hypot(c.x - p.x, c.z - p.z) - 90), k = c.near ? (d < 25 ? 0 : d < 120 ? 1 : 2) : 0; for (let i = 0; i < c.lod.length; i++) { c.lod[i].visible = i === k && d < 620; c.lod[i].renderOrder = 200 + d; } }
    for (const r of this.roadMeshes) { const d = r.c.distanceTo(p); r.o.visible = d < 520; r.o.renderOrder = 60 + d; }
    for (const r of this.imps) { const d = Math.hypot(r.c.x - p.x, r.c.z - p.z); r.o.visible = d < this.treeFar; r.o.renderOrder = 40 + d; }
    for (const r of this.peb) r.o.visible = r.c.distanceTo(p) < 40 + r.r;
    for (const r of this.gr) { const d = r.c.distanceTo(p); r.o.visible = d < this.grassR.value + 16; r.o.renderOrder = 45 + d; }
    const n = [0, 0, 0, 0], bx = Math.floor(p.x / 32), bz = Math.floor(p.z / 32), sp = this.sp || (this.sp = new THREE.Sphere());
    for (let i = bx - 1; i <= bx + 1; i++) for (let j = bz - 1; j <= bz + 1; j++) {
      const l = this.bins.get(i + ',' + j); if (!l) continue;
      for (const q of l) {
        const dx = q.x - p.x, dz = q.z - p.z; if (dx * dx + dz * dz > NEAR_R * NEAR_R || n[q.k] >= 160) continue; sp.center.set(q.x, q.y + q.h / 2, q.z); sp.radius = q.h * 0.56; if (!frustum.intersectsSphere(sp)) continue;
        const g = this.near[q.k], a = g.attributes.iA.array, b = g.attributes.iB.array, o = n[q.k]++ * 4; a[o] = q.x; a[o + 1] = q.y; a[o + 2] = q.z; a[o + 3] = q.s; b[o] = q.yaw; b[o + 1] = q.k; b[o + 2] = q.tint; b[o + 3] = q.seed;
      }
    }
    this.near.forEach((g, k) => { g.instanceCount = n[k]; for (const a of [g.attributes.iA, g.attributes.iB]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[k] * 4); a.needsUpdate = true; } });
  }
}
