// ---------- crash damage: how the body crushes, and what that does to the car ----------
// Mode 0 is off (solid bodywork, as before), 1 changes only the looks, 2 also hurts the mechanics.
// Car-local axes as in the physics: +x left, +y up, +z forward.
const CRUSH = 170e3;       // force, in newtons, at which the structure starts to fold
const HULL = (() => {       // outline of the car seen from above, in small steps so that it can take a dent
  const o = [], line = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) o.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n)]); };
  line(0.64, 2.05, -0.64, 2.05, 8); line(-0.64, 2.05, -0.88, 1.76, 2); line(-0.88, 1.76, -0.88, -1.78, 18); line(-0.88, -1.78, -0.72, -2.04, 2); line(-0.72, -2.04, 0.72, -2.04, 8); line(0.72, -2.04, 0.88, -1.78, 2); line(0.88, -1.78, 0.88, 1.76, 18); line(0.88, 1.76, 0.64, 2.05, 2); return o;
})();

// Displacement of one body point by one dent. Fills o with [dx, dy, dz, crumple, scrape]; false means untouched.
function dentAt(op, x, y, z, o) {
  if (op.flat) {            // pressed by the ground
    const dx = x - op.p[0], dy = y - op.p[1], dz = z - op.p[2], q = (dx * dx + dz * dz) / 0.42 + dy * dy / 0.16; if (q > 4) return false;
    const k = Math.exp(-q * 1.4), D = op.d * k, c = D * 0.5; o[0] = op.n[0] * D + c * noise2(z * 9 + 3, y * 9); o[1] = op.n[1] * D + c * noise2(x * 8, z * 8); o[2] = op.n[2] * D + c * noise2(x * 9, y * 7 + 5); o[3] = Math.min(1, D * 5); o[4] = q < 1 ? (1 - q) * Math.min(1, op.d * 14) : 0; return true;
  }
  const s = x * op.nx + z * op.nz; if (s > op.s0 + 2 * op.d + 0.25) return false; const u = (z - op.b) * op.nx - (x - op.a) * op.nz, D = op.d - (Math.sqrt(op.r * op.r + u * u) - op.r) * 0.85; if (D <= 0) return false;      // the metal folds into a V around the trunk
  const L = 2 * D + 0.25, t = (s - op.s0) / L; if (t >= 1) return false; let k = t > 0 ? (1 - t) * (1 - t) : 1, push = t > 0 ? D * k : D - (s - op.s0);
  const over = y - op.top; if (over > 0) { const f = Math.exp(-over * over * 30); push *= f; k *= f; }
  const pull = -Math.sign(u) * Math.min(Math.abs(u), 0.5) * 0.30 * D * k, end = Math.abs(op.nz), side = 1 - end, tt = Math.max(t, 0);
  const buckle = end * Math.min(D, 0.5) * 0.42 * Math.sin(Math.PI * Math.min(1, tt * 1.5 + 0.06)) * smooth(0.02, 0.30, y) * (op.nz > 0 ? 0.45 : 1) * (1 - 0.7 * smooth(0.45, 0.75, y));        // bonnet or boot rides up as the car gets shorter
  const c = Math.min(D, 0.26) * 0.24 * (1 - tt) * Math.min(1, k + 0.25), n1 = noise2(x * 10.5 + y * 6, z * 10.5 - y * 7), n2 = noise2(x * 7 - 11, z * 10 + y * 8), fold = 1 - 2 * Math.abs(noise2(x * 5.5 + 31, z * 5.5 + y * 4.5 - 7));
  o[0] = op.nx * push - op.nz * pull + c * n1 * (0.5 + side); o[1] = buckle + c * (n2 * 0.6 + fold * 0.7) - D * k * 0.05; o[2] = op.nz * push + op.nx * pull + c * n2 * (0.5 + end);
  o[3] = Math.min(1, D * k * 2.4); o[4] = Math.abs(u) < op.r * 1.25 + 0.05 && s - op.s0 < D * 0.5 + 0.09 && over < 0.05 ? Math.min(1, D * 6) : 0; return true;
}

class Damage {
  constructor(car) { this.car = car; this.mode = 2; this.tick = 0; this.q = []; this.repair(); }
  repair() {                // good as new
    this.hull = HULL.map(p => p.slice()); this.touch = new Map(); this.live = null; this.q.length = 0; this.broken = new Set(); this.cool = new Float32Array(8); this.dent = new Float32Array(8); this.total = 0; this.rev = (this.rev || 0) + 1; this.fix();
  }
  fix() { this.engine = 0; this.leak = 0; this.wing = 1; this.warn = {}; for (const k of this.car.wheels) { k.bent = 0; k.toe = 0; k.lost = false; k.limit = 1.7 + Math.random() * 0.7; k.rr = CAR.r; } this.power = 1; }          // mechanics only; the bodywork keeps its dents
  get hurt() { return clamp(this.engine + this.car.wheels.reduce((s, k) => s + Math.min(k.bent, 1) * 0.4 + (k.lost ? 1 : 0), 0) + (this.wing < 1 ? 0.2 : 0), 0, 3); }
  forget() { this.commit(); this.touch.clear(); }

  begin(dt) {               // once per physics step
    this.tick++; if (this.live && this.live.t < this.tick - 2) this.commit(); for (let i = 0; i < 8; i++) this.cool[i] -= dt; if (this.mode < 2) return;
    if (this.leak && this.engine < 0.6 && this.car.thr > 0.1) this.engine += dt * 0.004; this.power = 1 - 0.5 * Math.min(this.engine, 1);
    for (const k of this.car.wheels) k.rr = k.lost ? 0.175 : CAR.r - Math.min(k.bent, 1) * 0.011 * (1.4 + Math.sin(k.spin));          // a bent wheel sits lower and shakes
  }
  grip(k) { return k.lost ? 0.62 : 1 - 0.20 * Math.min(k.bent, 1); }

  commit() { const op = this.live; if (!op) return; this.live = null; this.shape(op); }
  shape(op) { const o = this.o || (this.o = new Float64Array(5)); this.q.push(op); for (const p of this.hull) if (dentAt(op, p[0], op.flat ? op.p[1] : -0.1, p[1], o)) { p[0] += o[0]; p[1] += o[2]; } }
  // Outermost point of an outline along the push direction, for a trunk of radius r centred at sideways position u.
  surface(H, nx, nz, u, r) {
    let best = 1e9; for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length], ua = a[1] * nx - a[0] * nz, ub = b[1] * nx - b[0] * nz; if (Math.max(ua, ub) < u - r || Math.min(ua, ub) > u + r) continue; const sa = a[0] * nx + a[1] * nz, sb = b[0] * nx + b[1] * nz;
      for (const e of [-0.6, 0, 0.6]) { const v = u + e * r; if ((ua < v) === (ub < v)) continue; best = Math.min(best, sa + (sb - sa) * (v - ua) / (ub - ua) + (e ? 0.2 * r : 0)); } } return best;
  }
  nearest(x, z) {
    const H = this.hull; let d = 1e9, qx = 0, qz = 0, ins = false; for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), px = a[0] + ex * t, pz = a[1] + ez * t, l = Math.hypot(px - x, pz - z); if (l < d) { d = l; qx = px; qz = pz; } if ((a[1] > z) !== (b[1] > z) && x < ex * (z - a[1]) / ez + a[0]) ins = !ins; } return { d, x: qx, z: qz, ins };
  }

  // One solid obstacle for one step. The body yields at a roughly constant force, so the depth of the dent
  // follows from the speed of the hit, and the car stops over a distance rather than at once.
  hit(o, dt) {
    const car = this.car, p = car.p, m = car.m, v = car.v, w = car.w; if (p[1] > o.y + o.h || this.broken.has(o)) return;
    const hl = Math.hypot(m[6], m[8]) || 1, fx = m[6] / hl, fz = m[8] / hl, lx = fz, lz = -fx, dx = o.x - p[0], dz = o.z - p[2], a = dx * lx + dz * lz, b = dx * fx + dz * fz, r = o.r; let c = this.touch.get(o), fresh = false;
    if (!c || c.t < this.tick - 2) {
      const q = this.nearest(a, b); if (!q.ins && q.d >= r) return; let nx = q.x - a, nz = q.z - b; if (q.ins) { nx = -nx; nz = -nz; } const l = Math.hypot(nx, nz); if (l < 1e-4) { nx = Math.abs(a) > 0.8 ? -Math.sign(a) : 0; nz = nx ? 0 : -Math.sign(b); } else { nx /= l; nz /= l; }
      c = { nx, nz, op: null, v0: 0 }; this.touch.set(o, c); fresh = true;
    }
    c.t = this.tick; const { nx, nz } = c, front = a * nx + b * nz + r, u = b * nx - a * nz, cx = a + nx * r, cz = b + nz * r;
    const wx = nx * lx + nz * fx, wz = nx * lz + nz * fz, rx = cx * lx + cz * fx, rz = cx * lz + cz * fz, vx = v[0] + w[1] * rz, vz = v[2] - w[1] * rx, vn = vx * wx + vz * wz, tx = -wz, tz = wx, vt = vx * tx + vz * tz, rn = rz * wx - rx * wz, me = 1 / (1 / CAR.mass + rn * rn / CAR.Iy);
    if (fresh) c.v0 = -vn;
    if (o.soft && Math.hypot(vx, vz) > 2.5) {             // marker posts snap off
      this.broken.add(o); const j = Math.min(Math.max(-vn, 0) * me, 700); v[0] += wx * j / CAR.mass; v[2] += wz * j / CAR.mass; car.events.push(['hit', 0.12, 1]); this.snapped = this.snapped || []; this.snapped.push(o); return;
    }
    let op = c.op; const slid = op && Math.abs(u - op.u) > r * 0.5 + 0.07;
    if (!op || slid || this.live !== op) {
      const s0 = this.surface(this.hull, nx, nz, u, r); if (s0 > 1e8 || front < s0) { if (op || !fresh) { if (this.live === op) this.commit(); this.touch.delete(o); } return; }
      if (this.live) this.commit(); const top = clamp((o.y + o.h - p[1]) / Math.max(m[4], 0.4), -0.4, 3); op = c.op = this.live = { a, b, nx, nz, r: Math.min(r, 0.6), s0, d: 0, u, top, slide: !!slid, v0: c.v0, t: 0 };
      if (r > 0.6) { op.a += nx * (r - 0.6); op.b += nz * (r - 0.6); }
    }
    op.t = this.tick; const d = front - op.s0; if (d < -0.05) { this.commit(); this.touch.delete(o); return; } if (d <= 0) return;
    const end = nz * nz, tot = front - this.surface(HULL, nx, nz, u, r), cap = lerp(0.27, nz < 0 ? 0.86 : 0.60, end), more = d - op.d, solid = c.v0 < 1.8 || tot >= cap; let j = 0, F = 0;
    if (solid) { if (vn < 0) j = -1.12 * vn * me; if (more > 0) { p[0] += wx * more * 0.6; p[2] += wz * more * 0.6; } if (fresh) car.events.push(['hit', clamp(c.v0 / 14, 0.05, 1), 0]); }
    else {
      F = CRUSH * (0.55 + 1.1 * tot + 5 * Math.max(0, tot - 0.5)) * (0.75 + Math.min(r, 0.5)) * lerp(1.1, 1, end); if (o.h < 1.3) F *= 0.8;
      if (more > 0) { op.d = d; op.a = a + nx * (r - op.r); op.b = b + nz * (r - op.r); this.strain(F * more * (op.slide ? 0.25 : 1), cx, cz, nx, nz); }
      if (vn < 0) j = Math.min(F * dt, -1.06 * vn * me); else if (more > 0 || op.slide) j = Math.max(0, Math.min(F * 0.12 * dt, (1.2 - vn) * me));
      if (fresh) { car.events.push(['crash', clamp(c.v0 / 15, 0.12, 1), 0]); this.last = { x: cx, z: cz, nx, nz, v0: c.v0, v: v.slice() }; }
    }
    const jt = clamp(-vt * me * 0.25, -0.3 * Math.max(j, more > 0 ? F * dt * 0.5 : 0), 0.3 * Math.max(j, more > 0 ? F * dt * 0.5 : 0)), jx = wx * j + tx * jt, jz = wz * j + tz * jt; v[0] += jx / CAR.mass; v[2] += jz / CAR.mass; w[1] += (rz * jx - rx * jz) / CAR.Iy;
    const h = 0.16 * j, pitch = -h * nz / CAR.Ix, roll = h * nx / CAR.Iz * 0.6; for (let i = 0; i < 3; i++) w[i] += m[i] * pitch + m[6 + i] * roll;           // hit below the centre of gravity: the far side lifts
  }

  // Roof, sill or bumper corner hitting the ground. Landing a jump the right way up does no harm unless it is a huge one.
  ground(i, lx, ly, lz, vy) {
    const hi = i & 2, sp = -vy - (hi ? 2.0 : this.car.m[4] > 0.8 ? 10 : 5.2); if (sp <= 0 || this.cool[i] > 0) return; const room = (hi ? 0.13 : 0.07) - this.dent[i], d = Math.min(sp * 0.022 + 0.012, 0.09, room); this.cool[i] = 0.22; const m = this.car.m; this.car.events.push(['crash', clamp(sp / 9, 0.1, 0.8), 0]); if (d < 0.008) return;
    this.dent[i] += d; this.commit(); this.shape({ flat: true, p: [lx * (hi ? 0.72 : 1), ly - (hi ? 0.03 : 0), lz], n: [m[1], m[4], m[7]], d, v0: sp }); this.last = { x: lx, z: lz, nx: 0, nz: 0, v0: sp, v: this.car.v.slice() }; this.strain(d * 9e4, lx, lz, 0, 0);
  }

  strain(e, x, z, nx, nz) {               // energy taken up near (x, z), in joules
    this.total += e; if (this.mode < 2) return; const front = Math.max(0, -nz), before = this.engine; this.engine = Math.min(1, this.engine + e / 330e3 * front * Math.exp(-x * x * 1.6)); if (this.engine > 0.16) this.leak = 1;
    for (const k of this.car.wheels) {
      const dx = k.x - x, dz = k.z - z, q = Math.exp(-(dx * dx + dz * dz) / 0.5), was = k.bent; k.bent += q * e / 62e3; const s = Math.sign(k.x), lim = k.front ? 0.075 : 0.04; k.toe = clamp(k.toe + s * q * e / 7e5, -lim, lim);
      if (!k.lost && k.bent > k.limit) { k.lost = true; k.w = 0; this.car.events.push(['wheel', 0.8, 1]); this.say('wheel', 'Wheel lost. Press R to repair'); } else if (was < 0.35 && k.bent >= 0.35) this.say(k.front ? 'steer' : 'rear', k.front ? 'Steering bent' : 'Rear suspension bent');
    }
    if (before < 0.25 && this.engine >= 0.25) this.say('engine', 'Engine damaged');
  }
  say(k, text) { if (this.warn[k]) return; this.warn[k] = 1; this.car.events.push(['say', text, 1]); }
}
