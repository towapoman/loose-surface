// ---------- crash damage you can see: bent metal, cracked glass, loose parts, smoke ----------
// Limits are how far a part has to be pushed, in metres, before it hangs loose and before it comes off.
const PART_LIMITS = { bonnet: [9, 0.50], bumperF: [0.12, 0.34], bumperR: [0.10, 0.28], wing: [0.05, 0.13], mirrorL: [9, 0.05], mirrorR: [9, 0.05], lamps: [9, 0.15] };

class LooseBody {           // one piece lying or tumbling in the forest
  constructor(meshes, pts, scene) { this.meshes = meshes; this.pts = pts; this.p = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.c = new THREE.Vector3(); this.on = false; this.t = new THREE.Vector3(); this.dq = new THREE.Quaternion(); this.m = new THREE.Matrix4(); for (const o of meshes) { o.matrixAutoUpdate = false; o.frustumCulled = false; o.visible = false; scene.add(o); } }
  show(on) { this.on = on; this.rest = 0; for (const o of this.meshes) o.visible = on; }
  step(dt, stage) {
    if (this.rest > 0.6) return; const n = Math.ceil(dt / 0.009), h = dt / n, { p, q, v, w, t } = this; for (let k = 0; k < n; k++) {
      v.y -= G * h; v.multiplyScalar(1 - 0.10 * h); w.multiplyScalar(1 - 0.35 * h); p.addScaledVector(v, h); this.dq.set(w.x * h / 2, w.y * h / 2, w.z * h / 2, 0).multiply(q); q.set(q.x + this.dq.x, q.y + this.dq.y, q.z + this.dq.z, q.w + this.dq.w).normalize(); const loc = this.loc || (this.loc = { i: -1 }); stage.locate(p.x, p.z, loc.i, loc); let lift = 0;
      for (const a of this.pts) {
        t.copy(a).applyQuaternion(q); const gy = loc.dist < 12 ? stage.height(p.x + t.x, p.z + t.z, loc) : stage.grid(p.x + t.x, p.z + t.z), pen = gy + 0.012 - p.y - t.y; if (pen <= 0) continue; lift = Math.max(lift, pen);
        const cx = v.x + w.y * t.z - w.z * t.y, cy = v.y + w.z * t.x - w.x * t.z, cz = v.z + w.x * t.y - w.y * t.x, I = this.inertia, jn = cy < 0 ? -(cy < -1 ? 1.28 : 1) * cy / (1 + (t.x * t.x + t.z * t.z) / I) : 0, sp = Math.hypot(cx, cz) + 1e-4, jt = Math.min(0.55 * jn + 0.4 * h, sp / (1 + t.lengthSq() / I)), jx = -cx / sp * jt, jz = -cz / sp * jt;      // per unit mass
        v.x += jx; v.y += jn; v.z += jz; w.x += (t.y * jz - t.z * jn) / I; w.y += (t.z * jx - t.x * jz) / I; w.z += (t.x * jn - t.y * jx) / I;
      }
      if (lift) { p.y += lift * 0.7; w.multiplyScalar(1 - 1.6 * h); } const l = w.length(); if (l > 22) w.multiplyScalar(22 / l);
    }
    this.rest = v.lengthSq() + w.lengthSq() * 0.05 < 0.03 ? (this.rest || 0) + dt : 0; this.place();
  }
  place() { this.m.makeRotationFromQuaternion(this.q).setPosition(this.p); this.t.copy(this.c).negate(); this.m.multiply(new THREE.Matrix4().makeTranslation(this.t)); for (const o of this.meshes) { o.matrix.copy(this.m); o.matrixWorld.copy(this.m); } }
}

class Wreck {
  constructor(model, car, scene, fx, stage, world) {
    Object.assign(this, { model, car, scene, fx, stage, world }); const dmg = car.dmg; this.rev = dmg.rev; this.op = null; this.o = new Float64Array(5); this.geos = []; this.parts = {}; const mats = new Map(), loose = m => { if (!mats.has(m)) mats.set(m, m.userData.loose()); return mats.get(m); };
    for (const o of model.body.children) {
      if (!o.isMesh) continue; const g = o.geometry, pos = g.attributes.position, nrm = g.attributes.normal; pos.setUsage(THREE.DynamicDrawUsage); nrm.setUsage(THREE.DynamicDrawUsage); const e = { o, g, P: pos.array, rest: pos.array.slice(), base: pos.array.slice(), N: nrm.array, restN: nrm.array.slice(), dm: g.attributes.aDmg ? g.attributes.aDmg.array : null, moved: new Uint8Array(pos.count), part: o.userData.part || '', far: 0, dirty: false }; if (e.dm) { e.dmBase = e.dm.slice(); e.glass = this.glassOf(e.rest); } this.geos.push(e);
      if (e.part) (this.parts[e.part] || (this.parts[e.part] = { name: e.part, geos: [], off: false, hang: 0, far: 0, base: 0 })).geos.push(e);
    }
    this.hub = { base: car.wheels.flatMap(w => [w.x, -0.1, w.z]), P: [] }; this.hub.P = this.hub.base.slice(); this.hub.rest = this.hub.base.slice();
    this.loose = new THREE.Group(); this.loose.matrixAutoUpdate = false; scene.add(this.loose);
    for (const p of Object.values(this.parts)) { const c = new THREE.Vector3(), b = new THREE.Box3(); for (const e of p.geos) { e.g.computeBoundingBox(); b.union(e.g.boundingBox); } p.box = b; b.getCenter(c); p.c = c; const s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5); p.half = s; p.body = new LooseBody(p.geos.map(e => { const m = new THREE.Mesh(e.g, loose(e.o.material)); m.userData.cast = !!e.o.userData.cast; if (e.o.userData.shadowMat) m.userData.shadowMat = e.o.userData.shadowMat; m.renderOrder = 6; return m; }), [0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? s.x : -s.x, i & 2 ? s.y : -s.y, i & 4 ? s.z : -s.z)), this.loose); p.body.inertia = Math.max(0.03, (s.x * s.x + s.y * s.y + s.z * s.z) / 3); }
    const rim = []; for (let i = 0; i < 12; i++) for (const x of [-0.09, 0.09]) rim.push(new THREE.Vector3(x, Math.cos(i / 12 * TAU) * CAR.r, Math.sin(i / 12 * TAU) * CAR.r)); const wm = loose(model.wheelMat); this.wheels = [0, 1, 2, 3].map(() => { const o = new THREE.Mesh(model.wheelGeo, wm); o.userData.cast = true; const b = new LooseBody([o], rim, this.loose); b.inertia = 0.055; return b; });
    this.bodies = [...Object.values(this.parts).map(p => p.body), ...this.wheels];
    // small pieces: glass, paint, plastic
    const N = this.max = 200, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -0.7, 1, 0.1, -0.5, 0.1, 0, 1, 0, 0.25, 0], 3)); g.setIndex([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]); g.computeVertexNormals(); this.bits = new THREE.InstancedMesh(g, patchPBR(new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.2, side: THREE.DoubleSide }), 1, null), N); this.bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.bits.setColorAt(0, new THREE.Color(1, 1, 1)); this.bits.frustumCulled = false; this.bits.matrixAutoUpdate = false; this.bits.count = 0; this.bits.visible = false; scene.add(this.bits); this.B = []; this.bi = 0; this.zero = new THREE.Matrix4().makeScale(0, 0, 0); this.M = new THREE.Matrix4(); this.Qt = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.roll();
  }
  roll() { for (const p of Object.values(this.parts)) p.luck = 0.8 + Math.random() * 0.5; this.pane = [0, 0, 0, 0]; this.paneB = [0, 0, 0, 0]; }
  glassOf(R) { const o = new Int8Array(R.length / 3); for (let i = 0; i < o.length; i++) { const x = R[i * 3], y = R[i * 3 + 1] + RIDE, z = R[i * 3 + 2]; o[i] = y < 1.0 || Math.abs(z) > 1.85 ? 0 : z > 0.22 && z < 0.8 && Math.abs(x) < 0.6 ? 1 : z < -1.45 && Math.abs(x) < 0.6 ? 2 : z > -1.35 && z < 0.7 && y < 1.36 && Math.abs(x) > 0.55 ? (x > 0 ? 3 : 4) : 0; } return o; }
  rehearse() {              // fold the car once behind the loading screen, so the browser has the code ready for the first real crash
    const op = { a: 0.2, b: 2.2, nx: 0, nz: -1, r: 0.2, s0: -2.05, d: 0.5, top: 3 }; for (let i = 0; i < 12; i++) { this.bend(op); op.d += 0.01; for (const e of this.geos) if (e.any) this.normals(e); } this.repair();
  }
  warm(on) { if (on) this.rehearse(); for (const b of this.bodies) for (const o of b.meshes) { o.visible = on; o.matrixWorld.copy(this.model.root.matrixWorld); } for (const o of this.model.guts) o.visible = on; this.bits.visible = on; this.bits.count = on ? 1 : 0; if (on) this.bits.setMatrixAt(0, this.zero); }

  repair() {
    for (const e of this.geos) { if (e.any || e.dirty) { e.P.set(e.rest); e.base.set(e.rest); e.N.set(e.restN); e.moved.fill(0); if (e.dm) { e.dm.fill(0); e.dmBase.fill(0); e.g.attributes.aDmg.needsUpdate = true; } e.g.attributes.position.needsUpdate = e.g.attributes.normal.needsUpdate = true; e.any = false; } e.o.visible = !e.o.userData.guts; e.o.rotation.set(0, 0, 0); e.o.position.set(0, 0, 0); }
    for (const p of Object.values(this.parts)) { p.off = false; p.hang = 0; p.far = p.base = 0; } for (const b of this.bodies) b.show(false); this.hub.P = this.hub.rest.slice(); this.hub.base = this.hub.rest.slice(); for (const h of this.model.hubs) h.fill(0); this.op = null; this.B.length = 0; this.bi = 0; this.bits.count = 0; this.bits.visible = false; this.model.uGlass.value.set(0, 0, 0, 0); this.lostW = [0, 0, 0, 0]; if (this.world.raisePosts) this.world.raisePosts(); this.roll();
  }

  // Work out the shape for one dent, always starting from the shape before that dent began.
  bend(op) {
    const o = this.o; for (const e of this.geos) {
      const { P, base, rest, dm, moved } = e; let hit = false, far = 0; if (e.part && this.parts[e.part].off) continue; const seen = e.seen === op;
      for (let i = 0, j = 0; i < P.length; i += 3, j++) {
        const x = base[i], y = base[i + 1], z = base[i + 2]; if (!dentAt(op, x, y, z, o)) { if (seen && moved[j] === 2) { P[i] = x; P[i + 1] = y; P[i + 2] = z; } continue; } hit = true; moved[j] = 2; P[i] = x + o[0]; P[i + 1] = y + o[1]; P[i + 2] = z + o[2]; const l = Math.hypot(o[0], o[1], o[2]); if (l > far) far = l;
        if (dm) { dm[j * 2] = Math.min(1, e.dmBase[j * 2] + o[3]); dm[j * 2 + 1] = Math.max(e.dmBase[j * 2 + 1], o[4]); const g = e.glass[j]; if (g && l > this.paneB[g]) { this.paneB[g] = l; if (g === 1 && !this.pane[1]) this.model.uCrack.value.set(rest[i], rest[i + 2], this.model.uCrack.value.z, this.model.uCrack.value.w); if (g === 2) { this.model.uCrack.value.z = rest[i]; this.model.uCrack.value.w = rest[i + 2]; } } }
      }
      if (hit) { e.dirty = e.any = true; e.seen = op; if (e.part) { const p = this.parts[e.part]; p.far = Math.max(p.far, p.base + far); } }
    }
    const h = this.hub; for (let i = 0; i < 12; i += 3) if (dentAt(op, h.base[i], h.base[i + 1], h.base[i + 2], o)) for (let k = 0; k < 3; k++) { h.P[i + k] = h.base[i + k] + o[k]; this.model.hubs[i / 3][k] = clamp(h.P[i + k] - h.rest[i + k], -0.14, 0.14) * (k === 1 ? 0.3 : 0.8); }
  }
  settle() { for (const e of this.geos) if (e.any) { e.base.set(e.P); if (e.dm) e.dmBase.set(e.dm); } this.hub.base = this.hub.P.slice(); for (const p of Object.values(this.parts)) p.base = p.far; this.op = null; }
  normals(e) {
    const { P, N, restN, moved } = e, I = e.g.index.array, A = this.acc && this.acc.length >= P.length ? this.acc : (this.acc = new Float32Array(P.length)); A.fill(0, 0, P.length);
    for (let i = 0; i < I.length; i += 3) { if (!(moved[I[i]] | moved[I[i + 1]] | moved[I[i + 2]])) continue; const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; A[a] += x; A[a + 1] += y; A[a + 2] += z; A[b] += x; A[b + 1] += y; A[b + 2] += z; A[c] += x; A[c + 1] += y; A[c + 2] += z; }
    for (let i = 0, j = 0; i < P.length; i += 3, j++) { if (!moved[j]) continue; const l = Math.hypot(A[i], A[i + 1], A[i + 2]); if (l < 1e-12) continue; const s = A[i] * restN[i] + A[i + 1] * restN[i + 1] + A[i + 2] * restN[i + 2] < -0.6 * l && !e.dm ? -1 : 1; N[i] = A[i] / l * s; N[i + 1] = A[i + 1] / l * s; N[i + 2] = A[i + 2] / l * s; }
  }

  world3(x, y, z, out) { return (out || new THREE.Vector3()).set(x, y, z).applyMatrix4(this.model.root.matrixWorld); }
  drop(p, hard) {
    p.off = true; const b = p.body, m = this.model.root; const box = new THREE.Box3(); for (const e of p.geos) { e.g.computeBoundingBox(); box.union(e.g.boundingBox); e.o.visible = false; } const c = box.getCenter(b.c), s = box.getSize(new THREE.Vector3()).multiplyScalar(0.5); b.pts.forEach((q, i) => q.set(i & 1 ? s.x : -s.x, i & 2 ? s.y : -s.y, i & 4 ? s.z : -s.z)); b.q.copy(m.quaternion); this.world3(c.x, c.y, c.z, b.p); this.kick(b, c, hard); if (p.name === 'bonnet') { b.v.y += 2.2 + hard * 2.5; b.w.addScaledVector(new THREE.Vector3(this.car.m[0], this.car.m[1], this.car.m[2]), -4 - hard * 5); } b.show(true); b.place();
    if (p.name === 'wing') this.car.dmg.wing = 0; if (p.name === 'bonnet' || p.name.startsWith('bumper')) for (const g of this.model.guts) g.visible = true; this.car.events.push(['part', 0.4 + hard * 0.6, 1]); this.scatter(c.x, c.y, c.z, 8, p.name === 'lamps' ? 'glass' : 'plastic', hard);
  }
  kick(b, c, hard) { const v = this.car.v, was = (this.car.dmg.last || {}).v || v, R = () => Math.random() - 0.5, w = this.car.w, t = c.clone().applyQuaternion(this.model.root.quaternion); b.v.set(lerp(v[0], was[0], 0.55) + w[1] * t.z + R() * 3, Math.max(v[1], 0) + 1.2 + Math.random() * 2.4 * (0.5 + hard), lerp(v[2], was[2], 0.55) - w[1] * t.x + R() * 3); b.w.set(w[0] + R() * 9, w[1] + R() * 7, w[2] + R() * 9); b.loc = null; }
  scatter(x, y, z, n, kind, hard) {
    const C = { glass: [[0.55, 0.68, 0.70], [0.75, 0.85, 0.86]], paint: [[0.70, 0.66, 0.55], [0.012, 0.045, 0.06], [0.75, 0.10, 0.02]], plastic: [[0.02, 0.022, 0.025], [0.05, 0.05, 0.055]] }[kind], v = this.car.v, was = (this.car.dmg.last || {}).v || v, R = () => Math.random() - 0.5; this.bits.visible = true;
    for (let i = 0; i < n; i++) { const p = this.world3(x + R() * 0.5, y + R() * 0.3, z + R() * 0.5), k = this.bi++ % this.max, f = 0.2 + Math.random() * 0.5; this.B[k] = { p, v: new THREE.Vector3(lerp(v[0], was[0], f) + R() * 5, 1 + Math.random() * 3.5 * (0.6 + hard), lerp(v[2], was[2], f) + R() * 5), r: new THREE.Vector3(R() * 6, R() * 6, R() * 6), w: R() * 40, s: (kind === 'glass' ? 0.010 : 0.016) + Math.random() ** 2 * (kind === 'glass' ? 0.016 : 0.045), live: 1 }; this.bits.setColorAt(k, new THREE.Color(...C[Math.random() * C.length | 0])); }
    this.bits.instanceColor.needsUpdate = true; this.bits.count = Math.min(this.bi, this.max);
  }

  update(dt) {
    const car = this.car, D = car.dmg, fx = this.fx; if (this.rev !== D.rev) { this.rev = D.rev; D.q.length = 0; D.snapped = null; this.repair(); }
    this.model.root.position.set(...car.p); this.model.root.quaternion.set(...car.q); this.model.root.updateMatrixWorld();
    if (D.last) { const h = D.last, hard = clamp(h.v0 / 16, 0, 1), y = -0.05; this.scatter(h.x, y, h.z, 6 + hard * 22 | 0, 'paint', hard); this.scatter(h.x, y, h.z, 4 + hard * 14 | 0, 'plastic', hard); for (let i = 0; i < 8 + hard * 22; i++) { const p = this.world3(h.x + (Math.random() - 0.5) * 0.8, -0.35 + Math.random() * 0.7, h.z); fx.add(p.x, p.y, p.z, car.v[0] * 0.3 + (Math.random() - 0.5) * 5, 0.6 + Math.random() * 2.6, car.v[2] * 0.3 + (Math.random() - 0.5) * 5, 0.22 + Math.random() * 0.2, 1.3, 1 + Math.random(), 0.22 + 0.2 * hard, 0); if (i & 1) fx.add(p.x, p.y, p.z, (Math.random() - 0.5) * 9, 1 + Math.random() * 4, (Math.random() - 0.5) * 9, 0.008 + Math.random() * 0.012, 0, 0.9, 1, 1); } if (hard > 0.55 && this.paneB[1] < 0.06) this.paneB[1] = 0.06; this.hard = hard; D.keep = h; D.last = null; this.hot = 0.6; }
    let changed = false; for (const op of D.q) { if (this.op && this.op !== op) this.settle(); this.bend(op); this.settle(); changed = true; } D.q.length = 0; this.skip = !changed && !this.skip && this.op === D.live; if (!this.skip && D.live && D.live.d > 0.004 && (D.live !== this.op || D.live.d !== this.lastD)) { if (this.op && this.op !== D.live) this.settle(); this.op = D.live; this.lastD = D.live.d; this.bend(D.live); changed = true; }
    if (D.keep) D.last = D.keep;           // parts that let go now fly off with the speed from before the hit
    if (changed) { for (const e of this.geos) if (e.dirty) { this.normals(e); e.g.attributes.position.needsUpdate = e.g.attributes.normal.needsUpdate = true; if (e.dm) e.g.attributes.aDmg.needsUpdate = true; e.dirty = false; } this.judge(); } D.last = null; if ((this.hot -= dt) <= 0) D.keep = null;
    car.wheels.forEach((w, i) => { if (w.lost && !this.lostW[i]) { this.lostW[i] = 1; const b = this.wheels[i], c = new THREE.Vector3(w.x, -0.02 - w.len, w.z); b.c.set(0, 0, 0); b.q.copy(this.model.root.quaternion); this.world3(c.x, c.y, c.z, b.p); this.kick(b, c, 0.6); const s = Math.sign(w.x) * 2.5; b.v.x += car.m[0] * s; b.v.z += car.m[2] * s; b.w.addScaledVector(new THREE.Vector3(car.m[0], car.m[1], car.m[2]), car.speed / CAR.r * 0.7); b.show(true); b.place(); } else if (!w.lost && this.lostW[i]) { this.lostW[i] = 0; this.wheels[i].show(false); } });
    for (const b of this.bodies) if (b.on) b.step(dt, this.stage);
    for (const p of Object.values(this.parts)) if (p.hang && !p.off) { const s = p.side, f = 0.10 + 0.05 * Math.sin(this.ph = (this.ph || 0) + dt * (4 + car.spd * 0.9)) * clamp(car.spd / 14, 0, 1); for (const e of p.geos) { const c = p.box, hx = s > 0 ? c.min.x : c.max.x, hy = c.max.y, a = -s * f; e.o.rotation.z = a; e.o.position.set(hx - hx * Math.cos(a) + hy * Math.sin(a), hy - hx * Math.sin(a) - hy * Math.cos(a), 0); } p.age += dt * clamp(car.spd / 20, 0, 1.5); if (p.age > p.life) this.drop(p, 0.15); }         // hangs from one end, and shakes itself off in the end
    this.smoke(dt); this.pieces(dt); if (D.snapped) { for (const o of D.snapped) if (this.world.fallPost) this.world.fallPost(o, car.v); D.snapped = null; }
  }
  judge() {
    const D = this.car.dmg, hard = this.hard || 0; for (const p of Object.values(this.parts)) { if (p.off) continue; const l = PART_LIMITS[p.name]; if (p.far > l[1] * p.luck) this.drop(p, hard); else if (!p.hang && p.far > l[0] * p.luck) { p.hang = 1; p.age = 0; p.life = 6 + Math.random() * 14; p.side = D.keep && Math.abs(D.keep.x) > 0.1 ? Math.sign(D.keep.x) : Math.random() < 0.5 ? 1 : -1; } }
    const U = this.model.uGlass.value; for (let g = 1; g < 5; g++) { const d = this.paneB[g], was = this.pane[g], v = g === 1 ? Math.min(0.98, d < 0.012 ? 0 : 0.25 + d * 4) : d > 0.045 ? 1 : d > 0.012 ? 0.6 : 0; if (v <= was) continue; this.pane[g] = v; U.setComponent(g - 1, v); if (v >= 1 || g === 1 && was < 0.2) { const at = [[0, 0.62, 0.5], [0, 0.65, -1.62], [0.72, 0.65, -0.4], [-0.72, 0.65, -0.4]][g - 1]; this.scatter(at[0], at[1], at[2], v >= 1 ? 46 : 8, 'glass', hard); this.car.events.push(['glass', 0.5, 1]); } }
  }
  smoke(dt) {
    const car = this.car, D = car.dmg, fx = this.fx; if (D.mode === 2 && D.engine > 0.16) { this.sm = (this.sm || 0) + dt * (5 + 22 * D.engine) * (0.5 + 0.5 * clamp(car.rpm / 5000, 0, 1)); while (this.sm > 1) { this.sm--; const p = this.world3((Math.random() - 0.5) * 0.7, 0.36, 1.25 + Math.random() * 0.5), dark = Math.random() < (D.engine - 0.42) * 2; fx.add(p.x, p.y, p.z, car.v[0] * 0.45 + (Math.random() - 0.5) * 0.6, 1.1 + Math.random(), car.v[2] * 0.45 + (Math.random() - 0.5) * 0.6, 0.12 + Math.random() * 0.1, 0.9, 1.1 + Math.random() * 1.2, (dark ? 0.30 : 0.20) + 0.12 * D.engine, dark ? 3 : 2); } }
    const spark = (x, y, z, n) => { const p = this.world3(x, y, z); for (let i = 0; i < n; i++) fx.add(p.x, p.y, p.z, car.v[0] * 0.6 + (Math.random() - 0.5) * 4, 0.8 + Math.random() * 2.6, car.v[2] * 0.6 + (Math.random() - 0.5) * 4, 0.007 + Math.random() * 0.010, 0, 0.25 + Math.random() * 0.4, 1, 4); };
    if (car.scrapeAt && D.mode && car.spd > 5) { if (Math.random() < dt * 40) spark(...car.scrapeAt, 3); } car.scrapeAt = null; if (car.spd > 4) car.wheels.forEach(w => { if (w.lost && w.load > 0 && Math.random() < dt * 34) spark(w.x, -0.02 - w.len - 0.15, w.z, 2); });
  }
  pieces(dt) {
    if (!this.bits.visible) return; let any = false; for (let i = 0; i < this.B.length; i++) { const b = this.B[i]; if (!b || !b.live) continue; any = true; b.v.y -= G * dt; b.p.addScaledVector(b.v, dt); b.r.x += b.w * dt; b.r.z += b.w * 0.6 * dt; const loc = this.bl || (this.bl = {}); this.stage.locate(b.p.x, b.p.z, this.car.loc.i, loc); const y = this.stage.height(b.p.x, b.p.z, loc) + b.s * 0.25; if (b.p.y < y) { b.p.y = y; if (b.v.y < -1.2) { b.v.y *= -0.28; b.v.x *= 0.55; b.v.z *= 0.55; b.w *= 0.5; } else { b.live = 0; b.r.set(Math.random() * 0.3, b.r.y, Math.random() * 0.3); } } this.M.compose(b.p, this.Qt.setFromEuler(new THREE.Euler(b.r.x, b.r.y, b.r.z)), this.S.setScalar(b.s)); this.bits.setMatrixAt(i, this.M); } if (any) this.bits.instanceMatrix.needsUpdate = true;
  }
}
