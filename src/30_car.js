// ---------- vehicle physics ----------
// Body axes: +x left, +y up, +z forward. Runs at a fixed 240 Hz.
const STEP = 1 / 240, G = 9.81;
const CAR = {
  mass: 1230, Ix: 1750, Iy: 1720, Iz: 620, cg: 0.47,
  zf: 1.24, zr: -1.29, halfTrack: 0.775, r: 0.325, Iw: 1.25,
  travel: 0.27, kf: 36000, kr: 33000, bump: 2600, reb: 4100, arbF: 9000, arbR: 13000,
  mu: 0.98, saF: 0.15, saR: 0.17, sr: 0.15, rearGrip: 0.985,
  gears: [-13.5, 0, 14.6, 10.3, 7.75, 6.15, 5.1, 4.35], rearBias: 0.58,
  idle: 1100, redline: 7500, brakeF: 1750, brakeR: 1250, hand: 3600,
};
// Handling scale, one row per option in the menu. Rows 0 and 1 are the pure simulation.
// Nothing here steers or brakes for the player: with no key pressed the wheels point straight ahead.
//   calm    how strongly spinning is damped               grip   tyre grip, on every surface
//   yaw     how firmly the car follows the steering       flat   how much cornering lean is taken out, so extra grip does not tip the car over
//   drift   how much of a slide is shaped by the drift model below, instead of by the tyres alone
//   bite    extra braking, m/s2; a third of it when coasting   carve  how hard the path is pulled round towards the nose or the steering, m/s2
const HANDLING = [
  { name: 'Raw', calm: 0, grip: 1, yaw: 0, flat: 0, drift: 0, bite: 0, carve: 0 },
  { name: 'Sim', calm: 1, grip: 1, yaw: 0, flat: 0, drift: 0, bite: 0, carve: 0 },
  { name: 'Firm', calm: 1, grip: 1.2, yaw: 0.55, flat: 0.5, drift: 0.75, bite: 3, carve: 2 },
  { name: 'Balanced', calm: 1, grip: 1.3, yaw: 0.8, flat: 0.68, drift: 0.9, bite: 4.5, carve: 3.5 },
  { name: 'Easy', calm: 1, grip: 1.36, yaw: 0.9, flat: 0.74, drift: 0.95, bite: 5.2, carve: 4.2 },
  { name: 'Arcade', calm: 1, grip: 1.42, yaw: 1, flat: 0.8, drift: 1, bite: 6, carve: 5 },
];
// Drift model, used from Firm to Arcade. `loose` runs from 0 (gripping) to 1 (sliding) and always moves gradually.
// While loose, the arrow keys set how far sideways the car goes: into the corner opens the angle, the other way closes it,
// and holding the other way carries on into a slide on the other side. With no key pressed the slide slowly fades out.
const DRIFT = {
  angle: 0.66, hand: 0.42, lift: 0.78,  // widest angle held by steering alone, extra with the handbrake, share of it left off the throttle
  follow: 2.5, rate: 1.2,               // how fast the angle chases the keys, and its top speed in rad/s
  hold: 0.8, coast: 0.4,                // how much of the angle a slide keeps by itself, on and off the throttle
};
const TORQUE = [[1000, 170], [2000, 260], [3000, 395], [4000, 440], [5000, 430], [6000, 385], [7000, 325], [7600, 270]];
function engineTorque(rpm) { for (let i = 1; i < TORQUE.length; i++) if (rpm < TORQUE[i][0]) { const a = TORQUE[i - 1], b = TORQUE[i]; return lerp(a[1], b[1], clamp((rpm - a[0]) / (b[0] - a[0]), 0, 1)); } return 230; }
// Grip against normalised slip. Loose gravel peaks softly and keeps most of its grip when sliding,
// which is what makes long drifts controllable; the peak still rewards a tidy line.
function gripCurve(q) { return q < 1 ? q * (2.05 - 1.35 * q + 0.3 * q * q) : 0.865 + 0.135 * Math.exp(-(q - 1) * 0.85); }

class Car {
  constructor(stage, obstacles) {
    this.stage = stage; this.obstacles = obstacles;
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.w = [0, 0, 0]; this.m = new Float64Array(9);
    this.wheels = [0, 1, 2, 3].map(i => ({ x: i % 2 ? -CAR.halfTrack : CAR.halfTrack, z: i < 2 ? CAR.zf : CAR.zr, front: i < 2, w: 0, spin: 0, len: CAR.travel, comp: 0, load: 0, slip: 0, sx: 0, sy: 0, onRoad: 1, ground: 0, steer: 0, cx: 0, cy: 0, cz: 0, loc: { i: -1 }, vx: 0 }));
    this.loc = { i: -1 }; this.level = 3; this.auto = true; this.events = []; this.controls = { steer: 0, throttle: 0, brake: 0, hand: 0, analog: false };
    this.dmg = new Damage(this); this.reset(START_S);
  }
  reset(s, keepTime) {
    const st = this.stage, i = clamp(Math.round(s / DS), 2, st.n - 3), h = st.hd[i];
    const gy = st.y[i], pitch = Math.atan2(st.y[i + 2] - st.y[i - 2], 4 * DS);
    this.p = [st.x[i], gy + 0.62, st.z[i]]; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    const cy = Math.cos(h / 2), sy = Math.sin(h / 2), cp = Math.cos(-pitch / 2), sp = Math.sin(-pitch / 2);
    this.q = [cy * sp, sy * cp, -sy * sp, cy * cp];
    this.gear = 2; this.rpm = CAR.idle; this.boost = 0; this.shiftT = 0; this.steer = 0; this.steerIn = 0; this.key = 0; this.beta = 0; this.speed = 0; this.spd = 0; this.air = 0; this.thr = 0; this.brk = 0; this.slide = 0; this.load = 0; this.hnd = 0; this.down = 0; this.loose = 0; this.bend = 0;
    this.dmg.forget(); for (const w of this.wheels) { w.w = 0; w.len = CAR.travel * 0.6; w.comp = 0; w.loc.i = i; } this.loc.i = i; this.updateMatrix(); st.locate(this.p[0], this.p[2], i, this.loc);
  }
  updateMatrix() {
    const [x, y, z, w] = this.q, m = this.m;       // columns: left, up, forward
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w);
    m[3] = 2 * (x * y - z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z + x * w);
    m[6] = 2 * (x * z + y * w); m[7] = 2 * (y * z - x * w); m[8] = 1 - 2 * (x * x + y * y);
  }
  addForce(fx, fy, fz, rx, ry, rz) { const F = this.F, T = this.T; F[0] += fx; F[1] += fy; F[2] += fz; T[0] += ry * fz - rz * fy; T[1] += rz * fx - rx * fz; T[2] += rx * fy - ry * fx; }

  step(dt) {
    const D = this.dmg, hurt = D.mode === 2; if (D.mode) D.begin(dt);
    const C = CAR, H = HANDLING[this.level], st = this.stage, m = this.m, c = this.controls, v = this.v, w = this.w, p = this.p;
    this.F = this.F || [0, 0, 0]; this.T = this.T || [0, 0, 0]; this.F[0] = 0; this.F[1] = -C.mass * G; this.F[2] = 0; this.T[0] = this.T[1] = this.T[2] = 0;
    st.locate(p[0], p[2], this.loc.i, this.loc);
    const vf = v[0] * m[6] + v[1] * m[7] + v[2] * m[8], vl = v[0] * m[0] + v[1] * m[1] + v[2] * m[2], yaw = w[0] * m[3] + w[1] * m[4] + w[2] * m[5];
    const spd = Math.hypot(v[0], v[1], v[2]); this.speed = vf; this.spd = spd;

    // --- driver inputs -------------------------------------------------
    const tr = c.analog ? 30 : 7; this.thr += clamp(c.throttle - this.thr, -14 * dt, tr * dt); this.brk += clamp(c.brake - this.brk, -14 * dt, (c.analog ? 30 : 9) * dt);
    let thr = this.thr, brk = this.brk;
    if (this.auto) {           // brake doubles as reverse once stopped
      if (this.gear > 1 && vf < 0.8 && c.brake > 0.3 && c.throttle < 0.1) this.gear = 0; else if (this.gear === 0 && c.throttle > 0.1 && vf > -1.5) this.gear = 2;
    }
    if (this.gear === 0) { const t = thr; thr = brk; brk = t; }
    // Steering is the player's input and nothing else. Steering into a slide gives extra lock, so it can be caught.
    const back = Math.abs(c.steer) < 0.05 || c.steer * this.steerIn < 0, rate = c.analog ? 14 : back ? 6.5 : lerp(4.6, 2.9, clamp(spd / 45, 0, 1));
    if (H.drift && !c.analog) { this.key += clamp(c.steer - this.key, -rate * dt, rate * dt); this.steerIn = damp(this.steerIn, this.key, 14, dt); }      // keys: a ramp with soft ends
    else { this.steerIn += clamp(c.steer - this.steerIn, -rate * dt, rate * dt); this.key = this.steerIn; }
    this.hnd = H.drift ? this.hnd + clamp(c.hand - this.hnd, -3.5 * dt, 7 * dt) : c.hand;
    const fvl = vl + yaw * C.zf, beta = vf > 2 ? Math.atan2(fvl, vf) : 0; this.beta = vf > 2 ? Math.atan2(vl, vf) : 0;
    const lim = lerp(0.60, 0.235, smooth(3, 34, spd));
    const catching = this.steerIn * beta > 0 ? Math.min(Math.abs(beta), 0.5) * smooth(3, 10, vf) : 0, want = clamp(this.steerIn * (lim + catching), -0.68, 0.68); this.steer = damp(this.steer, want, 26, dt);

    // --- suspension ----------------------------------------------------
    let grounded = 0; const W = this.wheels;
    for (const k of W) {
      const lx = k.x, ly = -0.02, lz = k.z, ax = m[0] * lx + m[3] * ly + m[6] * lz, ay = m[1] * lx + m[4] * ly + m[7] * lz, az = m[2] * lx + m[5] * ly + m[8] * lz;
      const drop = k.len; let wx = p[0] + ax - m[3] * drop, wz = p[2] + az - m[5] * drop;
      st.locate(wx, wz, k.loc.i, k.loc); const gh = st.height(wx, wz, k.loc); k.ground = gh;
      const e = 0.22, L = k.loc, l2 = k.l2 || (k.l2 = {}); 
      if (Math.abs(L.lat) < 12) { st.locate(wx + e, wz, L.i, l2); k.gx = (st.height(wx + e, wz, l2) - gh) / e; st.locate(wx, wz + e, L.i, l2); k.gz = (st.height(wx, wz + e, l2) - gh) / e; } else { k.gx = (st.grid(wx + e, wz) - gh) / e; k.gz = (st.grid(wx, wz + e) - gh) / e; }
      k.gx = clamp(k.gx, -0.8, 0.8); k.gz = clamp(k.gz, -0.8, 0.8);
      const onRoad = 1 - smooth(3.6, 5.2, Math.abs(L.lat)); k.onRoad = onRoad;
      const rough = (0.010 + 0.018 * (1 - onRoad)) * noise2(wx * 2.3, wz * 2.3) + 0.012 * noise2(wx * 0.9 + 5, wz * 0.9);   // small stones and washboard
      const up = Math.max(m[4], 0.25), dist = (p[1] + ay - gh - rough) / up - k.rr, prev = k.comp, comp = C.travel - dist;
      if (comp <= 0) { k.comp = 0; k.load = 0; k.len = C.travel; continue; }
      const cl = Math.min(comp, C.travel), rateC = clamp((comp - prev) / dt, -4, 4); k.comp = comp; k.len = Math.max(C.travel - comp, 0.0);
      let f = (k.front ? C.kf : C.kr) * cl + (rateC > 0 ? C.bump : C.reb) * rateC;
      if (comp > C.travel * 0.78) f += (comp - C.travel * 0.78) * 190000;
      k.load = Math.max(0, Math.min(f, 32000)); grounded++;
    }
    for (let a = 0; a < 4; a += 2) { const d = (W[a].comp - W[a + 1].comp) * (a ? C.arbR : C.arbF); if (W[a].load > 0) W[a].load = Math.max(0, W[a].load + d); if (W[a + 1].load > 0) W[a + 1].load = Math.max(0, W[a + 1].load - d); }

    // --- engine and gearbox --------------------------------------------
    const ratio = C.gears[this.gear], avg = (W[0].w + W[1].w) * (0.5 - C.rearBias * 0.5) + (W[2].w + W[3].w) * C.rearBias * 0.5;
    const shaft = Math.abs(avg * ratio) * 60 / TAU, hand = c.hand > 0.5;
    let clutch = 1; if (this.shiftT > 0) { this.shiftT -= dt; clutch = 0; } if (hand || this.gear === 1) clutch = 0; if (this.hold) clutch = 0;
    if (clutch && shaft > 2600) this.rpm = damp(this.rpm, shaft, 40, dt);
    else { const free = clutch ? Math.max(shaft, C.idle + thr * 3300) : C.idle + thr * (this.hold ? 4200 : 6000); this.rpm = damp(this.rpm, this.shiftT > 0 ? Math.max(shaft, C.idle) : free, thr > 0.1 ? 9 : 5, dt); }
    this.boost = damp(this.boost, thr * smooth(2200, 3900, this.rpm), thr > 0.2 ? 5.5 : 9, dt);
    let te = 0; this.cut = false;
    if (clutch) { te = thr * engineTorque(this.rpm) * (0.62 + 0.38 * this.boost); if (this.rpm > C.redline) { te = 0; this.cut = true; } if (shaft > 1500) te -= (1 - thr) * (22 + this.rpm * 0.0105); }
    if (hurt && te > 0) te *= D.power;
    const drive = te * ratio * 0.9;
    if (this.auto && this.gear > 1 && this.shiftT <= 0 && !hand && !this.hold) {
      const gs = Math.abs(vf) / C.r * 60 / TAU, now = gs * ratio;
      if (this.gear < 7 && this.rpm > 7050 && now > 5600 && thr > 0.3) this.shift(1);
      else if (this.gear > 2) { const dn = gs * C.gears[this.gear - 1]; if (dn < (thr > 0.85 ? 5500 : brk > 0.2 ? 5700 : 4300)) this.shift(-1); }
    }

    // --- tyres ---------------------------------------------------------
    const cf = (W[0].w + W[1].w) * 0.5, cr = (W[2].w + W[3].w) * 0.5, lockC = hand ? 0 : clamp((cf - cr) * 130, -1300, 1300);
    let slide = 0, spray = 0; const auto = thr > 0.02 || brk > 0.02;
    for (let i = 0; i < 4; i++) {
      const k = W[i], o = W[i ^ 1]; const lx = k.x, ly = -0.02 - k.len - k.rr, lz = k.z;
      const rx = m[0] * lx + m[3] * ly + m[6] * lz, ry = m[1] * lx + m[4] * ly + m[7] * lz, rz = m[2] * lx + m[5] * ly + m[8] * lz;
      k.cx = p[0] + rx; k.cy = p[1] + ry; k.cz = p[2] + rz;
      const N = k.load; let T = drive * (k.front ? (1 - C.rearBias) : C.rearBias) * 0.5;
      T += (k.front ? -lockC : lockC) * 0.5 - clamp((k.w - o.w) * (k.front ? 45 : 95), -900, 900);
      let nl = 1 / Math.hypot(k.gx, 1, k.gz); const nx = -k.gx * nl, ny = nl, nz = -k.gz * nl;
      const a = k.front ? this.steer * (1 + (this.steer * k.x > 0 ? 0.06 : -0.06)) + k.toe : 0, ca = Math.cos(a), sa = Math.sin(a); k.steer = a;
      let fx = m[6] * ca + m[0] * sa, fy = m[7] * ca + m[1] * sa, fz = m[8] * ca + m[2] * sa; let d = fx * nx + fy * ny + fz * nz; fx -= d * nx; fy -= d * ny; fz -= d * nz; d = 1 / Math.hypot(fx, fy, fz); fx *= d; fy *= d; fz *= d;
      const sx = ny * fz - nz * fy, sy = nz * fx - nx * fz, sz = nx * fy - ny * fx;     // left
      const cvx = v[0] + w[1] * rz - w[2] * ry, cvy = v[1] + w[2] * rx - w[0] * rz, cvz = v[2] + w[0] * ry - w[1] * rx;
      const vx = cvx * fx + cvy * fy + cvz * fz, vy = cvx * sx + cvy * sy + cvz * sz; k.vx = vx;
      const ref = Math.max(Math.abs(vx), 3.2);
      let bt = brk * (k.front ? C.brakeF : C.brakeR); if (brk > 0 && !hand && (k.w * C.r - vx) * Math.sign(vx) / ref < -0.2) bt *= 0.35;    // light anti-lock
      if (!k.front) bt += C.hand * this.hnd; if (this.hold || k.lost) bt = 5000; if (k.lost) T = 0; if (!auto && spd < 0.6) bt = 900;
      let Fx = 0, Fy = 0, stiff = 0;
      if (N > 0) {
        const loose = smooth(1.7, 3.4, Math.abs(k.loc.lat)), mu = C.mu * H.grip * (k.front ? 1 : C.rearGrip - (H.drift ? 0.25 * this.hnd : 0)) * (hurt ? D.grip(k) : 1) * lerp(0.70, lerp(1, 0.90, loose), k.onRoad) * (1 - 0.055 * clamp(N / 3000 - 1, -0.8, 2.2));
        const qx = (k.w * C.r - vx) / ref / C.sr, qy = -vy / ref / (k.front ? C.saF : C.saR), q = Math.hypot(qx, qy) + 1e-6, g = mu * N * gripCurve(q) / q;
        Fx = g * qx; Fy = g * qy; stiff = g * C.r / (ref * C.sr);
        const roll = N * lerp(0.075, 0.017, k.onRoad) * clamp(vx, -1, 1);                 // rolling drag, heavier in the grass
        k.slip = q; const sl = Math.hypot(k.w * C.r - vx, vy); k.sx = sl; if (sl > slide) slide = sl;
        const X = Fx - roll; this.addForce(fx * X + sx * Fy + nx * N, fy * X + sy * Fy + ny * N, fz * X + sz * Fy + nz * N, rx, ry, rz);
        if (H.flat) { const t = ry * Fy * H.flat; this.T[0] -= t * sz; this.T[2] += t * sx; }
      } else { k.slip = 0; k.sx = 0; }
      const I = C.Iw + (clutch ? 0.11 * ratio * ratio * 0.25 * 0.35 : 0);
      k.w += dt * (T - Fx * C.r) / (I + dt * stiff * C.r); const bd = bt * dt / (I + dt * stiff * C.r); k.w = Math.abs(k.w) <= bd ? 0 : k.w - Math.sign(k.w) * bd;
      k.spin = (k.spin + k.w * dt) % TAU;
    }
    this.slide = slide; const wasAir = this.air; this.air = grounded ? 0 : this.air + dt;
    if (wasAir > 0.18 && grounded) this.events.push(['land', clamp(-v[1] / 5, 0.15, 1)]);

    // --- body: air, scrapes, trees -------------------------------------
    const dragK = 0.52 * spd; this.F[0] -= dragK * v[0]; this.F[1] -= dragK * v[1]; this.F[2] -= dragK * v[2]; const df = (hurt && !D.wing ? 0.30 : 0.55) * vf * vf; this.F[0] -= m[3] * df; this.F[1] -= m[4] * df; this.F[2] -= m[5] * df;
    if (grounded) {
      const over = Math.max(0, Math.abs(this.beta) - 0.62), damping = H.calm * (520 + 5200 * over) * smooth(4, 12, spd); this.T[0] -= m[3] * yaw * damping; this.T[1] -= m[4] * yaw * damping; this.T[2] -= m[5] * yaw * damping;
      const ground = grounded / 4, side = spd > 3 && vf > 0 ? Math.atan2(vl, vf) : 0, A = Math.abs(side), pace = smooth(3.5, 10, spd), hx = v[0] / (spd + 0.1), hz = v[2] / (spd + 0.1);
      if (H.drift) {
        { const f = C.mass * H.bite * Math.max(brk, hand ? 0 : 0.3 * (1 - thr)) * smooth(0.5, 5, spd) * ground; this.F[0] -= hx * f; this.F[2] -= hz * f; }
        if (vf > 0) { const f = C.mass * H.carve * clamp(Math.sin(2 * clamp(side, -0.785, 0.785)) - 0.9 * this.steerIn * (1 - this.loose), -1, 1) * pace * ground; this.F[0] -= hz * f; this.F[2] += hx * f; }
        this.down = grounded > 2 ? this.down + dt : 0; const settled = smooth(0.1, 0.5, this.down), own = smooth(lerp(0.15, 0.07, this.loose), lerp(0.33, 0.2, this.loose), A), kick = this.hnd * (0.55 + 0.45 * Math.max(Math.abs(this.steerIn), smooth(0.05, 0.25, A))), want = pace * Math.max(kick, own, 0.45 * brk * Math.abs(this.steerIn) * settled);     // a slide keeps itself going, and one already begun lets go sooner
        this.loose += clamp(want - this.loose, -lerp(2.6, 1.1, smooth(0.04, 0.2, A)) * dt, (3 + 6 * smooth(0.05, 0.3, A)) * dt);
      }
      const L = this.loose * H.drift * smooth(0, 0.35, vf / (spd + 0.1)); let turn = 0, push = 0;
      if (H.yaw && vf > 3) {     // gripping: turn as fast as the steering asks, no faster
        const v1 = Math.max(vf, 4); turn = this.steerIn * Math.min(v1 / 8.5, 10.4 * H.grip / v1); push = clamp((turn - yaw) * 6, -5, 5) * H.yaw * smooth(3, 9, vf) * ground;
      }
      if (L > 0) {               // sliding: the steering sets the angle, and the car swings to it at a limited rate on top of the bend it is already following
        const s = this.steerIn, top = (DRIFT.angle * lerp(DRIFT.lift, 1, thr) + DRIFT.hand * this.hnd) * pace, keep = lerp(DRIFT.coast, DRIFT.hold, thr) * (1 - Math.abs(s));
        const goal = side * keep - s * top, swing = DRIFT.rate * Math.tanh(DRIFT.follow * (goal - side) / DRIFT.rate);
        this.bend = damp(this.bend, clamp((hz * this.F[0] - hx * this.F[2]) / C.mass / Math.max(spd, 6), -1.2, 1.2), 12, dt);
        const tyres = (this.T[0] * m[3] + this.T[1] * m[4] + this.T[2] * m[5]) / C.Iy, a = clamp((this.bend - swing - yaw) * 7, -7, 7);
        push = lerp(push, clamp(a - tyres, -12, 12) * ground, L);
      } else this.bend = 0;
      push *= C.Iy; this.T[0] += m[3] * push; this.T[1] += m[4] * push; this.T[2] += m[5] * push;
    } else for (let i = 0; i < 3; i++) this.T[i] -= w[i] * 900;
    for (let i = 0; i < 8; i++) {
      const lx = i & 1 ? 0.84 : -0.84, hi = i & 2, ly = hi ? 0.92 : -0.22, lz = i & 4 ? (hi ? 0.2 : 1.95) : (hi ? -1.45 : -1.9);
      const rx = m[0] * lx + m[3] * ly + m[6] * lz, ry = m[1] * lx + m[4] * ly + m[7] * lz, rz = m[2] * lx + m[5] * ly + m[8] * lz, X = p[0] + rx, Z = p[2] + rz;
      let gh; if (this.loc.dist < 14) { const l = this.tmp || (this.tmp = {}); st.locate(X, Z, this.loc.i, l); gh = st.height(X, Z, l); } else gh = st.grid(X, Z);
      const pen = gh - (p[1] + ry); if (pen <= 0) continue;
      const cx = v[0] + w[1] * rz - w[2] * ry, cy = v[1] + w[2] * rx - w[0] * rz, cz = v[2] + w[0] * ry - w[1] * rx, N = clamp(pen * 90000 - cy * 5200, 0, 60000), h = Math.hypot(cx, cz) + 0.3, mu = 0.45 * N / h;
      this.addForce(-cx * mu, N, -cz * mu, rx, ry, rz); if (h > 4 && N > 3000) { this.scrape = Math.min(1, N / 20000); this.scrapeAt = [lx, ly, lz]; } if (D.mode) D.ground(i, lx, ly, lz, cy);
    }
    this.hitTrees(dt);

    // --- integrate -----------------------------------------------------
    for (let i = 0; i < 3; i++) v[i] += this.F[i] / C.mass * dt;
    const T = this.T, tl = [T[0] * m[0] + T[1] * m[1] + T[2] * m[2], T[0] * m[3] + T[1] * m[4] + T[2] * m[5], T[0] * m[6] + T[1] * m[7] + T[2] * m[8]], wl = [w[0] * m[0] + w[1] * m[1] + w[2] * m[2], yaw, w[0] * m[6] + w[1] * m[7] + w[2] * m[8]];
    const I = [C.Ix, C.Iy, C.Iz]; const al = [(tl[0] - (I[2] - I[1]) * wl[1] * wl[2]) / I[0], (tl[1] - (I[0] - I[2]) * wl[2] * wl[0]) / I[1], (tl[2] - (I[1] - I[0]) * wl[0] * wl[1]) / I[2]];
    for (let i = 0; i < 3; i++) wl[i] = clamp(wl[i] + al[i] * dt, -9, 9);
    for (let i = 0; i < 3; i++) w[i] = m[i] * wl[0] + m[3 + i] * wl[1] + m[6 + i] * wl[2];
    for (let i = 0; i < 3; i++) p[i] += v[i] * dt;
    const q = this.q, hx = w[0] * dt / 2, hy = w[1] * dt / 2, hz = w[2] * dt / 2, [x, y, z, s] = q;
    q[0] += hx * s + hy * z - hz * y; q[1] += hy * s + hz * x - hx * z; q[2] += hz * s + hx * y - hy * x; q[3] += -hx * x - hy * y - hz * z;
    const n = 1 / Math.hypot(q[0], q[1], q[2], q[3]); for (let i = 0; i < 4; i++) q[i] *= n; this.updateMatrix();
    this.accF = damp(this.accF || 0, (this.F[0] * m[6] + this.F[1] * m[7] + this.F[2] * m[8]) / C.mass, 12, dt); this.accL = damp(this.accL || 0, (this.F[0] * m[0] + this.F[1] * m[1] + this.F[2] * m[2]) / C.mass, 12, dt);
  }
  shift(d) { const g = clamp(this.gear + d, this.auto ? 2 : 0, 7); if (g === this.gear) return; this.gear = g; this.shiftT = d > 0 ? 0.085 : 0.11; this.events.push(['shift', d]); }

  hitTrees(dt) {
    const p = this.p, m = this.m, v = this.v, w = this.w; if (!this.obstacles) return; if (this.dmg.mode) { this.obstacles.query(p[0], p[2], 3.4, o => this.dmg.hit(o, dt)); return; }
    this.obstacles.query(p[0], p[2], 3.4, o => {
      if (p[1] > o.y + o.h) return; const dx = o.x - p[0], dz = o.z - p[2], hl = Math.hypot(m[6], m[8]) || 1, fx = m[6] / hl, fz = m[8] / hl, lx = fz, lz = -fx;
      const a = dx * lx + dz * lz, b = dx * fx + dz * fz, qa = clamp(a, -0.88, 0.88), qb = clamp(b, -1.98, 2.02); let nx = qa - a, nz = qb - b, d = Math.hypot(nx, nz); if (d >= o.r) return;
      if (d < 1e-4) { nx = -Math.sign(a) || 1; nz = 0; d = 0; } else { nx /= d; nz /= d; }
      const wx = nx * lx + nz * fx, wz = nx * lz + nz * fz, rx = qa * lx + qb * fx, rz = qa * lz + qb * fz;     // normal points from tree to car
      p[0] += wx * (o.r - d) * 0.6; p[2] += wz * (o.r - d) * 0.6;
      const vx = v[0] + w[1] * rz, vz = v[2] - w[1] * rx, vn = vx * wx + vz * wz; if (vn >= 0) return;
      const rn = rz * wx - rx * wz, j = -(1.18) * vn / (1 / CAR.mass + rn * rn / CAR.Iy), tx = -wz, tz = wx, vt = vx * tx + vz * tz, jt = clamp(-vt * CAR.mass * 0.25, -0.3 * j, 0.3 * j);
      const jx = wx * j + tx * jt, jz = wz * j + tz * jt; v[0] += jx / CAR.mass; v[2] += jz / CAR.mass; w[1] += (rz * jx - rx * jz) / CAR.Iy; this.events.push(['hit', clamp(-vn / 14, 0.05, 1), o.soft ? 1 : 0]);
    });
  }
}

class Obstacles {          // spatial hash of tree trunks and rocks
  constructor() { this.map = new Map(); }
  add(o) { const k = Math.floor(o.x / 8) * 73856093 ^ Math.floor(o.z / 8) * 19349663; const l = this.map.get(k); if (l) l.push(o); else this.map.set(k, [o]); }
  query(x, z, r, fn) { const a = Math.floor((x - r) / 8), b = Math.floor((x + r) / 8), c = Math.floor((z - r) / 8), d = Math.floor((z + r) / 8); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.map.get(i * 73856093 ^ j * 19349663); if (l) for (const o of l) if (Math.abs(o.x - x) < r + o.r && Math.abs(o.z - z) < r + o.r) fn(o); } }
}

// A simple driver, used by the demo camera on the title screen and by the handling tests.
function autopilot(car, skill) {
  const st = car.stage, v = Math.max(car.spd, 4), s = car.loc.s, look = 5 + v * 0.42, i = clamp(Math.round((s + look) / DS), 0, st.n - 1);
  let lim = 60; for (let d = 0; d < 110; d += 3) { const j = clamp(Math.round((s + d) / DS), 0, st.n - 1), k = Math.abs(st.k[j]); if (k > 1e-3) { const vc = Math.sqrt(7.4 * skill / k); lim = Math.min(lim, Math.sqrt(vc * vc + 2 * 5.2 * Math.max(0, d - 4))); } }
  const dx = st.x[i] - car.p[0], dz = st.z[i] - car.p[2], m = car.m, a = Math.atan2(dx * m[0] + dz * m[2], dx * m[6] + dz * m[8]), c = car.controls;
  c.steer = clamp((a - car.beta * 0.55) * 3.4, -1, 1); c.throttle = v < lim ? clamp((lim - v) * 0.6, 0.25, 1) : 0; c.brake = v > lim + 1.2 ? clamp((v - lim) * 0.3, 0, 1) : 0; c.hand = 0; c.analog = true;
}
