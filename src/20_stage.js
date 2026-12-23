// ---------- the stage: road layout, pace notes, terrain height ----------
// Layout rows: [type, ...]. Turns are written the way a co-driver reads them.
//   ['S', length]                     straight
//   ['L'|'R', grade 1..6, angle deg]  grade 1 = hairpin, 6 = nearly flat out
// Extra tags: crest / jump / dip / water, placed along the segment.
const GRADE_R = { 1: 17, 2: 30, 3: 48, 4: 74, 5: 115, 6: 185 };
const LAYOUT = [
  ['S', 150], ['R', 5, 32], ['S', 45], ['L', 4, 48], ['S', 60, 'crest'], ['R', 6, 24], ['L', 5, 40],
  ['S', 40], ['R', 3, 74], ['S', 70], ['L', 6, 26], ['S', 90, 'jump'], ['S', 50], ['L', 3, 86],
  ['S', 25], ['R', 4, 62], ['L', 4, 40], ['S', 55], ['R', 2, 98], ['S', 80, 'crest'], ['L', 5, 52],
  ['R', 6, 30], ['S', 110, 'dip'], ['L', 2, 92], ['S', 35], ['R', 3, 60], ['L', 3, 58], ['R', 4, 46],
  ['S', 120, 'jump'], ['S', 45], ['R', 5, 58], ['S', 30], ['L', 1, 158], ['S', 75], ['R', 4, 72],
  ['S', 40, 'crest'], ['L', 6, 36], ['R', 5, 44], ['S', 65], ['R', 1, 150], ['S', 50], ['L', 4, 66],
  ['L', 6, 28], ['S', 130, 'jump'], ['S', 40], ['R', 3, 70], ['L', 5, 48], ['S', 60, 'dip'], ['L', 3, 64],
  ['R', 4, 58], ['S', 45, 'crest'], ['R', 6, 32], ['L', 4, 54], ['S', 170],
];
const DS = 1.0;            // metres between road samples
const ROAD_HALF = 3.7;     // drivable half width
const RIBBON = 9.0;        // half width of the detailed road mesh
const START_S = 40, GRID = 2;

class Stage {
  constructor() { this.buildLine(); this.buildHeights(); this.buildGrid(); this.buildNotes(); }

  buildLine() {
    // 1) target curvature per metre, 2) smooth it so turns have entry and exit spirals
    const k = [], tags = [], segs = [];
    for (const seg of LAYOUT) {
      const s0 = k.length;
      if (seg[0] === 'S') { for (let i = 0; i < seg[1]; i++) k.push(0); if (seg[2]) tags.push([seg[2], s0 + seg[1] * 0.5]); }
      else { const R = GRADE_R[seg[1]], n = Math.round(R * seg[2] * Math.PI / 180), c = (seg[0] === 'L' ? 1 : -1) / R; for (let i = 0; i < n; i++) k.push(c); }
      segs.push({ type: seg[0], grade: seg[1], ang: seg[2], s0, s1: k.length });
    }
    let c = Float64Array.from(k); const n = c.length;
    for (let pass = 0; pass < 3; pass++) { const o = new Float64Array(n), w = 6; let sum = 0; for (let i = -w; i < n; i++) { if (i + w < n) sum += c[i + w]; if (i - w - 1 >= 0) sum -= c[i - w - 1]; if (i >= 0) o[i] = sum / (2 * w + 1); } c = o; }
    this.n = n; this.length = n * DS; this.tags = tags; this.segs = segs; this.k = c;
    this.x = new Float64Array(n); this.z = new Float64Array(n); this.hd = new Float64Array(n);
    let x = 0, z = 0, h = 0;
    for (let i = 0; i < n; i++) { this.x[i] = x; this.z[i] = z; this.hd[i] = h; h += c[i] * DS; x += Math.sin(h) * DS; z += Math.cos(h) * DS; }
    this.finishS = this.length - 90;
  }

  base(x, z) {           // wild terrain before the road is cut into it
    return fbm(x * 0.0021 + 3.1, z * 0.0021 - 1.7, 3) * 46 + fbm(x * 0.012, z * 0.012, 3) * 7;
  }

  buildHeights() {
    const n = this.n, y = new Float64Array(n);
    for (let i = 0; i < n; i++) y[i] = this.base(this.x[i], this.z[i]);
    let a = y;
    for (let p = 0; p < 4; p++) { const o = new Float64Array(n), w = 26; for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { s += a[j]; m++; } o[i] = s / m; } a = o; }
    for (const [t, sc] of this.tags) for (let i = 0; i < n; i++) {
      const d = i - sc;
      if (t === 'crest') a[i] += 1.5 * Math.exp(-(d * d) / (2 * 15 * 15));
      else if (t === 'dip') a[i] -= 1.9 * Math.exp(-(d * d) / (2 * 17 * 17));
      else if (t === 'jump') { a[i] += 1.75 * smooth(-30, 0, d) * (1 - smooth(1, 26, d)); }   // ramps up, falls away
    }
    for (let p = 0; p < 2; p++) { const o = a.slice(); for (let i = 2; i < n - 2; i++) o[i] = (a[i - 2] + a[i - 1] * 2 + a[i] * 3 + a[i + 1] * 2 + a[i + 2]) / 9; a = o; }
    this.y = a;
    // camber: lean gently into the turn
    this.bank = new Float64Array(n); for (let i = 0; i < n; i++) this.bank[i] = clamp(this.k[i] * 2.6, -0.075, 0.075);
  }

  // Cross-section of the road relative to its centre line. Positive lat = left of travel.
  profile(i, lat) {
    const al = Math.abs(lat), s = i * DS;
    let h = lat * -this.bank[i] * (1 - smooth(4.5, 8, al));
    h += -0.05 * (al / ROAD_HALF) ** 2 * (al < 5 ? 1 : 0) - (al >= 5 ? 0.05 * (5 / ROAD_HALF) ** 2 : 0);
    const wob = noise2(s * 0.045, 3.3) * 0.22, l = lat - wob;                 // the driven line wanders a little
    h -= 0.045 * (Math.exp(-(((l - 0.82) / 0.3) ** 2)) + Math.exp(-(((l + 0.82) / 0.3) ** 2)));   // wheel ruts
    h += 0.07 * Math.exp(-(((al - 3.75) / 0.42) ** 2)) * (0.75 + 0.5 * noise2(s * 0.13, lat > 0 ? 8 : 21));   // swept gravel berm
    h -= 0.34 * Math.exp(-(((al - 5.5) / 0.75) ** 2));                          // ditch
    return h;
  }

  buildGrid() {
    const pad = 330; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < this.n; i++) { x0 = Math.min(x0, this.x[i]); x1 = Math.max(x1, this.x[i]); z0 = Math.min(z0, this.z[i]); z1 = Math.max(z1, this.z[i]); }
    this.x0 = Math.floor((x0 - pad) / 128) * 128; this.z0 = Math.floor((z0 - pad) / 128) * 128;
    this.gw = Math.ceil((x1 + pad - this.x0) / 128) * 64 + 1; this.gh = Math.ceil((z1 + pad - this.z0) / 128) * 64 + 1;
    const N = this.gw * this.gh, H = this.H = new Float32Array(N), D = this.D = new Float32Array(N).fill(1e3), W = new Float32Array(N), Y = new Float32Array(N);
    const near = this.near = new Int32Array(N).fill(-1);
    const R = 60, rc = Math.ceil(R / GRID);
    for (let i = 0; i < this.n; i += 2) {
      const gx = Math.round((this.x[i] - this.x0) / GRID), gz = Math.round((this.z[i] - this.z0) / GRID);
      for (let b = -rc; b <= rc; b++) for (let a = -rc; a <= rc; a++) {
        const X = gx + a, Z = gz + b; if (X < 0 || Z < 0 || X >= this.gw || Z >= this.gh) continue;
        const d = Math.hypot(this.x0 + X * GRID - this.x[i], this.z0 + Z * GRID - this.z[i]); if (d >= R) continue;
        const q = Z * this.gw + X; if (d < D[q]) { D[q] = d; near[q] = i; }
        const w = ((R - d) / (R * Math.max(d, 1))) ** 4; W[q] += w; Y[q] += w * this.y[i];
      }
    }
    for (let Z = 0; Z < this.gh; Z++) for (let X = 0; X < this.gw; X++) {
      const q = Z * this.gw + X, x = this.x0 + X * GRID, z = this.z0 + Z * GRID, b = this.base(x, z);
      if (W[q] > 0) {
        const d = D[q], y = Y[q] / W[q], bank = smooth(6, 15, d) * 0.55 * (1 + noise2(x * 0.05, z * 0.05)) + noise2(x * 0.21, z * 0.21) * 0.16 * smooth(5, 9, d);
        H[q] = lerp(y + bank, b, smooth(9, 58, d));
      } else H[q] = b;
    }
  }

  grid(x, z) {           // bilinear terrain height
    const fx = clamp((x - this.x0) / GRID, 0, this.gw - 1.001), fz = clamp((z - this.z0) / GRID, 0, this.gh - 1.001);
    const ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, q = iz * this.gw + ix, H = this.H;
    return (H[q] * (1 - u) + H[q + 1] * u) * (1 - v) + (H[q + this.gw] * (1 - u) + H[q + this.gw + 1] * u) * v;
  }
  roadDist(x, z) { const ix = clamp(Math.round((x - this.x0) / GRID), 0, this.gw - 1), iz = clamp(Math.round((z - this.z0) / GRID), 0, this.gh - 1); return this.D[iz * this.gw + ix]; }

  // Closest point on the centre line. `hint` is the index from last frame.
  locate(x, z, hint, out) {
    let best = -1, bd = 1e18;
    const test = (a, b, st) => { for (let i = Math.max(0, a); i < Math.min(this.n, b); i += st) { const dx = x - this.x[i], dz = z - this.z[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } } };
    if (hint >= 0) test(hint - 14, hint + 15, 1);
    if (best < 0 || bd > 900) { bd = 1e18; const ix = clamp(Math.round((x - this.x0) / GRID), 0, this.gw - 1), iz = clamp(Math.round((z - this.z0) / GRID), 0, this.gh - 1), c = this.near[iz * this.gw + ix]; if (c >= 0) test(c - 6, c + 7, 1); else { test(0, this.n, 8); test(best - 8, best + 9, 1); } }
    const h = this.hd[best], sx = Math.sin(h), cz = Math.cos(h), dx = x - this.x[best], dz = z - this.z[best];
    out.i = best; const along = clamp(dx * sx + dz * cz, -1, 1); out.s = best * DS + along; out.lat = dx * cz - dz * sx; out.hd = h; out.dist = Math.sqrt(bd);
    return out;
  }
  roadY(s) { const f = clamp(s / DS, 0, this.n - 1.001), i = f | 0; return lerp(this.y[i], this.y[i + 1], f - i); }

  // Surface height used by both the car and the visible road mesh.
  height(x, z, loc) {
    const al = Math.abs(loc.lat); if (loc.dist > RIBBON) return this.grid(x, z);
    const r = this.roadY(loc.s) + this.profile(loc.i, loc.lat); if (al < 6) return r;
    return lerp(r, this.grid(x, z), smooth(6, 8.6, al));
  }

  buildNotes() {
    const N = this.notes = []; let straight = 0; const tagAt = this.tags;
    for (const g of this.segs) {
      if (g.type === 'S') { straight += g.s1 - g.s0; for (const [t, s] of tagAt) if (s >= g.s0 && s < g.s1) N.push({ s: s - 6, kind: t, text: t === 'jump' ? 'jump' : t }); continue; }
      const prev = N[N.length - 1], into = prev && prev.kind === 'turn' && g.s0 - prev.end < 34;
      const long = g.grade >= 3 && g.ang > 68, name = g.grade === 1 ? 'hairpin ' + (g.type === 'L' ? 'left' : 'right') : (g.type === 'L' ? 'left ' : 'right ') + ['', '', 'two', 'three', 'four', 'five', 'six'][g.grade];
      N.push({ s: g.s0, end: g.s1, kind: 'turn', dir: g.type, grade: g.grade, long, into, text: (into ? 'into ' : '') + name + (long ? ' long' : '') });
    }
    for (let i = 0; i < N.length - 1; i++) { const e = N[i].end || N[i].s, d = N[i + 1].s - e; N[i].gap = d >= 40 ? Math.round(d / 10) * 10 : 0; }
    N.sort((a, b) => a.s - b.s);
    this.splits = [0.27, 0.52, 0.77].map(f => START_S + (this.finishS - START_S) * f);
  }
}
