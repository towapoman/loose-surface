// ---------- the Kova RS: an original rally hatchback, modelled and painted in code ----------
const RIDE = 0.505;        // ground to centre of gravity at rest; the model is built in ground coordinates
// Body sections from nose to tail: z, sill, width, shoulder y, belt x, roof-edge x, roof-edge y, centre y
const SECTIONS = [
  [2.02, 0.27, 0.66, 0.60, 0.60, 0.46, 0.635, 0.65], [1.97, 0.22, 0.765, 0.665, 0.70, 0.53, 0.715, 0.735], [1.86, 0.20, 0.835, 0.725, 0.775, 0.58, 0.785, 0.81], [1.62, 0.19, 0.872, 0.79, 0.81, 0.61, 0.852, 0.88],
  [1.24, 0.19, 0.888, 0.85, 0.825, 0.63, 0.912, 0.94], [0.92, 0.19, 0.878, 0.89, 0.815, 0.67, 0.955, 0.985], [0.80, 0.19, 0.875, 0.905, 0.81, 0.672, 0.99, 1.02], [0.24, 0.19, 0.872, 0.93, 0.80, 0.585, 1.365, 1.415], [0.10, 0.19, 0.872, 0.935, 0.80, 0.578, 1.388, 1.44],
  [-0.40, 0.19, 0.872, 0.945, 0.80, 0.572, 1.408, 1.468], [-0.95, 0.19, 0.882, 0.96, 0.805, 0.562, 1.392, 1.45], [-1.36, 0.20, 0.898, 0.975, 0.812, 0.552, 1.345, 1.40], [-1.46, 0.205, 0.896, 0.978, 0.81, 0.556, 1.305, 1.355],
  [-1.82, 0.25, 0.880, 0.975, 0.79, 0.665, 1.012, 1.035], [-1.90, 0.27, 0.866, 0.93, 0.775, 0.66, 0.965, 0.98], [-1.98, 0.30, 0.835, 0.88, 0.745, 0.61, 0.91, 0.92], [-2.02, 0.34, 0.775, 0.83, 0.69, 0.55, 0.855, 0.865],
];
const PX = 480, LW = 2048, LH = 3072;       // livery scale: pixels per metre

function mergeGeo(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni); let v = 0, k = 0;
  for (const g of list) { P.set(g.attributes.position.array, v * 3); N.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, v * 2); const n = g.attributes.position.count; if (g.index) for (let i = 0; i < g.index.count; i++) I[k++] = g.index.array[i] + v; else for (let i = 0; i < n; i++) I[k++] = i + v; v += n; }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setAttribute('uv', new THREE.BufferAttribute(U, 2)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
}
const placed = (g, x, y, z, rx, ry, rz) => { if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0))); g.translate(x, y, z); return g; };
const tube = (a, b, r, n) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), n || 7, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2 * 1, (A.y + B.y) / 2, (A.z + B.z) / 2); return g; };

function bodyShell() {
  const Z = [], n = 74; for (let i = 0; i < SECTIONS.length; i++) Z.push(SECTIONS[i][0]);
  const at = z => { let i = 0; while (i < Z.length - 2 && z < Z[i + 1]) i++; const t = (Z[i] - z) / (Z[i] - Z[i + 1]), a = SECTIONS[Math.max(0, i - 1)], b = SECTIONS[i], c = SECTIONS[i + 1], d = SECTIONS[Math.min(Z.length - 1, i + 2)];
    return b.map((_, k) => { const h = c[0] - b[0], m0 = i > 0 ? (c[k] - a[k]) / (c[0] - a[0]) : (c[k] - b[k]) / h, m1 = i < Z.length - 2 ? (d[k] - b[k]) / (d[0] - b[0]) : (c[k] - b[k]) / h, s = (c[k] - b[k]) / h, lim = m => s === 0 ? 0 : Math.sign(s) * clamp(m * Math.sign(s), 0, 2.2 * Math.abs(s)), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * h * lim(m0) + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * h * lim(m1); }); };
  const zs = []; for (let i = 0; i <= n; i++) zs.push(lerp(2.02, -2.02, i / n)); for (const z of [2.0, 1.97, -1.99, -1.96, 0.8, 0.24, -1.46, -1.82]) zs.push(z); zs.sort((a, b) => b - a);
  const half = z => { const [, sl, W, ys, xb, xe, ye, yc] = at(z), mid = Math.min(0.60, ys - 0.12), K = [[W * 0.915, sl], [W * 0.982, sl + 0.08], [W * 0.985, sl + 0.17], [W * 0.958, lerp(sl + 0.17, mid, 0.62)], [W * 0.998, mid + 0.035], [W * 0.988, ys - 0.07], [(xb + W) / 2 + 0.008, ys - 0.012], [xb, ys + 0.012], [lerp(xb, xe, 0.5) + 0.012, lerp(ys, ye, 0.5)], [xe, ye], [xe * 0.9, lerp(ye, yc, 0.42)], [xe * 0.6, lerp(ye, yc, 0.8)], [0, yc]]; return K; };
  const rows = []; for (const z of zs) { const k = half(z); rows.push([...k.map(p => [p[0], p[1], z]), ...k.slice(0, -1).reverse().map(p => [-p[0], p[1], z])]); }
  const cap = (row, z, dir) => { const cy = (row[0][1] + row[12][1]) / 2, o = []; for (const [s, dz] of [[0.86, 0.018], [0.55, 0.03], [0.001, 0.036]]) o.push(row.map(p => [p[0] * s, cy + (p[1] - cy) * s, z + dir * dz])); return o; };
  const all = [...cap(rows[0], 2.02, 1).reverse(), ...rows, ...cap(rows[rows.length - 1], -2.02, -1)], W = all[0].length, P = [], I = [];
  for (const r of all) for (const p of r) P.push(p[0], p[1] - RIDE, p[2]);
  for (let j = 0; j < all.length - 1; j++) for (let i = 0; i < W - 1; i++) { const q = j * W + i; I.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); }
  for (let j = 0; j < all.length - 1; j++) { const q = j * W + W - 1, r = j * W; I.push(q, q + W, r, r, q + W, r + W); }          // flat underside closes the nose and tail
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// Splits triangles so that every edge is shorter than `max` and panel gaps run exactly along the `cuts` planes.
// Crushing needs the extra points; until something hits the car the surface looks the same as before.
function refine(g, cuts, max) {
  let P = Array.from(g.attributes.position.array), N = Array.from(g.attributes.normal.array), I = Array.from(g.index.array);
  const split = at => {
    const made = new Map(), O = []; let n = 0; const mid = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let v = made.get(k); if (v !== undefined) return v; const lo = Math.min(a, b), hi = Math.max(a, b), t = at(lo, hi); v = -1; if (t > 0) { v = P.length / 3; for (let c = 0; c < 3; c++) P.push(lerp(P[lo * 3 + c], P[hi * 3 + c], t)); const m = [0, 1, 2].map(c => lerp(N[lo * 3 + c], N[hi * 3 + c], t)), l = Math.hypot(...m) || 1; N.push(m[0] / l, m[1] / l, m[2] / l); n++; } made.set(k, v); return v; };
    for (let i = 0; i < I.length; i += 3) {
      let a = I[i], b = I[i + 1], c = I[i + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); const k = (ab >= 0) + (bc >= 0) + (ca >= 0); if (!k) { O.push(a, b, c); continue; } if (k === 3) { O.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      while (k === 1 ? ab < 0 : ca >= 0) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; } if (k === 1) O.push(a, ab, c, ab, b, c); else O.push(ab, b, bc, a, ab, bc, a, bc, c);
    } I = O; return n;
  };
  for (const f of cuts) split((a, b) => { const u = f(P[a * 3], P[a * 3 + 1] + RIDE, P[a * 3 + 2]), v = f(P[b * 3], P[b * 3 + 1] + RIDE, P[b * 3 + 2]); return u * v < 0 && Math.min(Math.abs(u), Math.abs(v)) > 2e-3 ? u / (u - v) : 0; });
  for (let k = 0; k < 6; k++) if (!split((a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) > max ? 0.5 : 0)) break;
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setIndex(I); return o;
}
// Bodywork that can come off. Each test takes a point in ground coordinates.
const PANELS = {
  cuts: [(x, y, z) => z - 0.93, (x, y, z) => z - 1.87, (x, y, z) => x - 0.80 + (z - 0.90) * 0.104, (x, y, z) => -x - 0.80 + (z - 0.90) * 0.104, (x, y, z) => z - 0.16 * y - 1.66, (x, y, z) => z > 1.2 ? y - 0.53 : 1, (x, y, z) => z + 1.70, (x, y, z) => z < -1.2 ? y - 0.60 : 1],
  bonnet: (x, y, z) => z > 0.93 && z < 1.87 && y > 0.70 && Math.abs(x) < 0.80 - (z - 0.90) * 0.104, bumperF: (x, y, z) => z - 0.16 * y > 1.66 && y < 0.53, bumperR: (x, y, z) => z < -1.70 && y < 0.60,
};
function panelGeo(g, test) {   // the triangles that pass the test, with their own points
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array, m = new Map(), p = [], n = [], o = []; for (let i = 0; i < I.length; i += 3) { const c = [0, 1, 2].map(k => (P[I[i] * 3 + k] + P[I[i + 1] * 3 + k] + P[I[i + 2] * 3 + k]) / 3); if (!test(c[0], c[1] + RIDE, c[2])) continue; for (let k = 0; k < 3; k++) { const v = I[i + k]; let q = m.get(v); if (q === undefined) { q = p.length / 3; m.set(v, q); p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); n.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); } o.push(q); } }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); r.setIndex(o); return r;
}
const withRest = g => { const n = g.attributes.position.count; g.setAttribute('aRest', new THREE.BufferAttribute(g.attributes.position.array.slice(), 3)); g.setAttribute('aDmg', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g; };

function flares() {          // wide arches standing proud of the body
  const G = []; for (const sx of [1, -1]) for (const [zc, w] of [[CAR.zf, 0.925], [CAR.zr, 0.94]]) {
    const prof = [[0.372, 0.74], [0.374, w - 0.02], [0.388, w], [0.43, w - 0.003], [0.475, w - 0.03], [0.505, w - 0.075]], P = [], I = [], n = 26, W = prof.length;
    for (let i = 0; i <= n; i++) { const a = lerp(-0.16, Math.PI + 0.16, i / n); for (const [r, x] of prof) { const k = r + 0.03 * Math.max(0, r - 0.38) / 0.12 * Math.abs(Math.cos(a)); P.push(sx * x, 0.335 - RIDE + Math.sin(a) * k, zc + Math.cos(a) * k); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) { const q = i * W + j; sx > 0 ? I.push(q, q + W, q + 1, q + 1, q + W, q + W + 1) : I.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); G.push(g);
  } return mergeGeo(G);
}

// --- paint. Colour goes in one canvas; roughness (R), glass (G) and lamps (B) in another. ---
function paintLivery() {
  const mk = () => { const c = document.createElement('canvas'); c.width = LW; c.height = LH; return c; }, A = mk(), B = mk(), a = A.getContext('2d'), b = B.getContext('2d');
  const CREAM = '#d9d3c3', TEAL = '#0f3a43', ORANGE = '#e8541f', INK = '#121518', F = '"Saira Semi Condensed","Arial Narrow",sans-serif';
  a.fillStyle = CREAM; a.fillRect(0, 0, LW, LH); b.fillStyle = 'rgb(66,0,0)'; b.fillRect(0, 0, LW, LH);
  // each view maps car metres to canvas pixels
  const V = {
    L: { x: z => (2.1 - z) * PX, y: y => (1.5 - y) * PX }, R: { x: z => (z + 2.1) * PX, y: y => 680 + (1.5 - y) * PX },
    T: { x: z => (2.1 - z) * PX, y: x => 1360 + (x + 0.95) * PX }, F: { x: x => (x + 0.95) * PX, y: y => 2280 + (1.5 - y) * PX }, B: { x: x => 1000 + (0.95 - x) * PX, y: y => 2280 + (1.5 - y) * PX },
  };
  const path = (c, v, pts) => { c.beginPath(); pts.forEach(([p, q], i) => i ? c.lineTo(v.x(p), v.y(q)) : c.moveTo(v.x(p), v.y(q))); c.closePath(); };
  const poly = (v, col, pts) => { a.fillStyle = col; path(a, v, pts); a.fill(); };
  const glass = (v, pts) => { a.fillStyle = '#07090b'; path(a, v, pts); a.fill(); a.strokeStyle = '#0b0d0f'; a.lineWidth = 9; a.lineJoin = 'round'; a.stroke(); b.fillStyle = 'rgb(12,255,0)'; path(b, v, pts); b.fill(); };
  const line = (v, pts, w, col) => { a.strokeStyle = col || 'rgba(8,10,12,.82)'; a.lineWidth = w || 3.2; a.beginPath(); pts.forEach(([p, q], i) => i ? a.lineTo(v.x(p), v.y(q)) : a.moveTo(v.x(p), v.y(q))); a.stroke(); };
  const black = (v, pts, col) => { poly(v, col || '#14171a', pts); b.fillStyle = 'rgb(170,0,0)'; path(b, v, pts); b.fill(); };
  const lamp = (v, pts, col, e) => { poly(v, col, pts); b.fillStyle = `rgb(14,0,${e == null ? 255 : e})`; path(b, v, pts); b.fill(); a.strokeStyle = 'rgba(6,8,9,.9)'; a.lineWidth = 6; path(a, v, pts); a.stroke(); };
  const bowl = (v, p, q, r, e) => { const X = v.x(p), Y = v.y(q), R = r * PX, g = a.createRadialGradient(X - R * 0.2, Y - R * 0.3, R * 0.1, X, Y, R); g.addColorStop(0, '#f6fbff'); g.addColorStop(0.35, '#8d999f'); g.addColorStop(0.7, '#dfe8ec'); g.addColorStop(0.9, '#59636a'); g.addColorStop(1, '#15191b'); a.fillStyle = g; a.beginPath(); a.arc(X, Y, R, 0, 7); a.fill(); b.fillStyle = `rgb(14,0,${e})`; b.beginPath(); b.arc(X, Y, R * 0.55, 0, 7); b.fill(); };
  const text = (v, s, p, q, h, col, o) => { a.save(); a.translate(v.x(p), v.y(q)); if (o && o.rot) a.rotate(o.rot); if (o && o.sk) a.transform(1, 0, o.sk, 1, 0, 0); a.fillStyle = col; a.font = `700 ${h * PX}px ${F}`; a.textAlign = (o && o.al) || 'center'; a.textBaseline = 'middle'; a.fillText(s, 0, 0); a.restore(); };

  for (const k of ['L', 'R']) {
    const v = V[k], sk = k === 'L' ? 0.22 : -0.22;
    poly(v, TEAL, [[2.1, 1.5], [2.1, 0.40], [0.9, 0.44], [-0.35, 0.62], [-1.15, 1.5]]); poly(v, ORANGE, [[2.1, 0.40], [0.9, 0.44], [-0.35, 0.62], [-1.15, 1.5], [-1.34, 1.5], [-0.50, 0.565], [0.9, 0.385], [2.1, 0.345]]);
    black(v, [[2.1, 0.1], [2.1, 0.225], [-2.1, 0.235], [-2.1, 0.1]]);
    glass(v, [[0.70, 1.0], [0.17, 1.345], [-0.34, 1.372], [-0.36, 0.985]]); glass(v, [[-0.42, 0.985], [-0.40, 1.372], [-0.95, 1.352], [-1.22, 1.285], [-1.30, 1.02]]);
    line(v, [[0.80, 0.93], [0.78, 0.40], [0.70, 0.27], [-0.34, 0.27], [-0.40, 0.42], [-0.40, 0.97]]); line(v, [[-0.42, 0.42], [-0.86, 0.60], [-0.98, 0.97]]); line(v, [[0.82, 0.905], [2.0, 0.70]], 2.4); line(v, [[1.78, 0.75], [1.70, 0.25]], 2.4); line(v, [[-1.66, 0.97], [-1.70, 0.3]], 2.4);
    black(v, [[-0.20, 0.815], [-0.35, 0.82], [-0.35, 0.85], [-0.20, 0.845]], '#0c0e10'); poly(v, '#f4f0e6', [[0.56, 0.86], [0.56, 0.36], [-0.10, 0.36], [-0.10, 0.86]]); a.fillStyle = INK; path(a, v, [[0.56, 0.86], [0.56, 0.80], [-0.10, 0.80], [-0.10, 0.86]]); a.fill(); text(v, 'STAGE CAR', 0.23, 0.829, 0.045, '#f4f0e6'); text(v, '27', 0.23, 0.57, 0.40, INK);
    text(v, 'KOVA', -0.50, 0.40, 0.125, TEAL, { sk }); text(v, 'NORDVIK', 1.30, 0.895, 0.062, CREAM); text(v, 'TUULI', -1.13, 0.905, 0.085, ORANGE);
    lamp(v, [[2.02, 0.70], [1.72, 0.775], [1.70, 0.70], [1.98, 0.62]], '#2a3236', 0); lamp(v, [[2.0, 0.695], [1.735, 0.762], [1.73, 0.744], [2.0, 0.675]], '#f2f7fa', 255); lamp(v, [[-1.80, 0.95], [-2.02, 0.90], [-2.02, 0.74], [-1.88, 0.76]], '#6d0f0c', 90);
    a.fillStyle = '#c9ccd0'; a.beginPath(); a.arc(v.x(-1.45), v.y(0.80), 0.055 * PX, 0, 7); a.fill(); line(v, [[-1.39, 0.80], [-1.51, 0.80]], 2);
  }
  { const v = V.T;           // bonnet, screens and roof, seen from above
    poly(v, TEAL, [[-0.62, -0.95], [-1.15, 0], [-0.62, 0.95], [2.1, 0.95], [2.1, -0.95]]); poly(v, ORANGE, [[-0.62, -0.95], [-1.15, 0], [-0.62, 0.95], [-0.42, 0.95], [-0.96, 0], [-0.42, -0.95]]);
    poly(v, ORANGE, [[2.1, -0.17], [0.8, -0.24], [0.8, -0.13], [2.1, -0.09]]); poly(v, CREAM, [[2.1, -0.07], [0.8, -0.11], [0.8, 0.11], [2.1, 0.07]]); poly(v, ORANGE, [[2.1, 0.17], [0.8, 0.24], [0.8, 0.13], [2.1, 0.09]]);
    black(v, [[0.92, -0.74], [0.92, 0.74], [0.78, 0.72], [0.78, -0.72]], '#0d0f11'); glass(v, [[0.80, -0.63], [0.80, 0.63], [0.25, 0.545], [0.25, -0.545]]); glass(v, [[-1.48, -0.50], [-1.48, 0.50], [-1.80, 0.60], [-1.80, -0.60]]); poly(v, CREAM, [[0.36, -0.56], [0.36, 0.56], [0.24, 0.55], [0.24, -0.55]]); b.fillStyle = 'rgb(60,0,0)'; path(b, v, [[0.36, -0.56], [0.36, 0.56], [0.24, 0.55], [0.24, -0.55]]); b.fill();
    text(v, 'KOVA RALLY TEAM', 0.30, 0, 0.085, TEAL, { rot: Math.PI / 2 }); text(v, '27', -0.42, 0, 0.52, CREAM, { rot: -Math.PI / 2 });
    line(v, [[0.90, 0.80], [1.86, 0.70], [1.95, 0.4], [1.97, 0], [1.95, -0.4], [1.86, -0.70], [0.90, -0.80]], 3.4); for (const s of [-1, 1]) { black(v, [[1.42, s * 0.30], [1.14, s * 0.32], [1.10, s * 0.52], [1.36, s * 0.50]], '#0b0d0e'); for (let k = 1; k < 5; k++) line(v, [[1.42 - k * 0.062, s * 0.31], [1.36 - k * 0.055, s * 0.51]], 5, '#30363a'); a.fillStyle = '#b9bdc1'; a.beginPath(); a.arc(v.x(1.80), v.y(s * 0.52), 9, 0, 7); a.fill(); }
    line(v, [[0.12, 0.56], [0.12, -0.56]], 2); line(v, [[-1.44, -0.55], [-1.44, 0.55]], 3); }
  { const v = V.F;           // nose
    poly(v, TEAL, [[-0.95, 0.1], [-0.95, 1.4], [0.95, 1.4], [0.95, 0.1]]); poly(v, ORANGE, [[-0.95, 0.40], [0.95, 0.40], [0.95, 0.345], [-0.95, 0.345]]);
    black(v, [[-0.42, 0.615], [0.42, 0.615], [0.36, 0.545], [-0.36, 0.545]], '#090b0c'); black(v, [[-0.52, 0.50], [0.52, 0.50], [0.44, 0.29], [-0.44, 0.29]], '#07090a'); a.strokeStyle = '#2b3135'; a.lineWidth = 3; for (let i = -9; i <= 9; i++) { a.beginPath(); a.moveTo(v.x(i * 0.052), v.y(0.495)); a.lineTo(v.x(i * 0.045), v.y(0.295)); a.stroke(); } for (let i = 0; i < 5; i++) line(v, [[-0.5, 0.33 + i * 0.04], [0.5, 0.33 + i * 0.04]], 3, '#2b3135');
    for (const s of [-1, 1]) { lamp(v, [[s * 0.80, 0.71], [s * 0.42, 0.665], [s * 0.45, 0.565], [s * 0.80, 0.59]], '#1c2225', 0); bowl(v, s * 0.535, 0.618, 0.040, 200); bowl(v, s * 0.655, 0.632, 0.043, 200); lamp(v, [[s * 0.79, 0.702], [s * 0.435, 0.660], [s * 0.437, 0.648], [s * 0.79, 0.688]], '#f2f7fa', 255); black(v, [[s * 0.60, 0.46], [s * 0.75, 0.48], [s * 0.76, 0.30], [s * 0.57, 0.29]], '#0a0c0d'); }
    text(v, 'KOVA', 0, 0.655, 0.05, CREAM); text(v, 'NORDVIK', 0, 0.522, 0.034, CREAM); line(v, [[-0.95, 0.53], [-0.80, 0.53]], 2.6); line(v, [[0.95, 0.53], [0.80, 0.53]], 2.6); }
  { const v = V.B;           // tail
    black(v, [[-0.95, 0.1], [-0.95, 0.44], [0.95, 0.44], [0.95, 0.1]], '#0f1214'); poly(v, ORANGE, [[-0.95, 0.44], [-0.95, 0.475], [0.95, 0.475], [0.95, 0.44]]); for (const s of [-1, 1]) { lamp(v, [[s * 0.82, 0.90], [s * 0.47, 0.88], [s * 0.50, 0.745], [s * 0.82, 0.75]], '#3c0a09', 26); lamp(v, [[s * 0.80, 0.885], [s * 0.49, 0.866], [s * 0.494, 0.842], [s * 0.80, 0.858]], '#c81a12', 255); lamp(v, [[s * 0.80, 0.80], [s * 0.505, 0.796], [s * 0.51, 0.772], [s * 0.80, 0.773]], '#c81a12', 190); black(v, [[s * 0.60, 0.40], [s * 0.86, 0.40], [s * 0.84, 0.30], [s * 0.62, 0.30]], '#07090a'); } black(v, [[-0.21, 0.40], [0.21, 0.40], [0.21, 0.315], [-0.21, 0.315]], '#e9e4d6'); text(v, 'KVA 27', 0, 0.357, 0.075, INK); line(v, [[-0.95, 0.60], [-0.66, 0.60]], 2.5); line(v, [[0.95, 0.60], [0.66, 0.60]], 2.5);
    line(v, [[-0.64, 0.95], [-0.62, 0.50], [0.62, 0.50], [0.64, 0.95]]); text(v, 'KOVA RS', 0, 0.80, 0.115, TEAL); text(v, 'NORDVIK', -0.30, 0.61, 0.075, TEAL); text(v, 'TUULI', 0.34, 0.61, 0.085, ORANGE); }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  const small = document.createElement('canvas'); small.width = LW / 2; small.height = LH / 2; small.getContext('2d').drawImage(B, 0, 0, LW / 2, LH / 2); return [tex(A, true), tex(small, false)];
}

class CarModel {
  constructor(barkTex) {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); this.uInside = { value: 0 }; this.uBrake = { value: 0 }; this.uDirt = { value: 0.2 }; this.uGlass = { value: new THREE.Vector4() }; this.uCrack = { value: new THREE.Vector4(0.3, 0.5, 0, -1.6) }; this.uLamp = { value: 1 };
    const [col, msk] = paintLivery();
    const shader = arch => ({
      key: 'liv' + arch, uniforms: { uLiv: { value: col }, uMsk: { value: msk }, uInside: this.uInside, uBrake: this.uBrake, uDirt: this.uDirt, uDirtT: { value: barkTex }, uGlass: this.uGlass, uCrack: this.uCrack },
      vpars: 'attribute vec3 aRest; attribute vec2 aDmg; varying vec2 vDm;', vmap: 'vLP=aRest; vDm=aDmg;',      // the paint stays on the metal when the metal moves
      pars: `// A lighter cousin of envRefl: two rows of trees, sky and road. Kept free of loops, which take the driver ages to build here.
        vec3 row(vec3 p,vec2 h,float el,float t,inout float a){ vec2 q=p.xz+h*t; vec3 s=textureLod(uShade,(q-uShadeXf.xy)*uShadeXf.zw,0.).rgb; float dens=smoothstep(.85,.30,s.g), n=sin(q.x*2.3+q.y)*sin(q.y*1.9), top=5.+13.*dens+n*3., y=el*t+.8, k=smoothstep(.04,.45,dens)*(1.-smoothstep(top*.78,top*1.12,y))*(1.-a); a+=k; return k*vec3(.036,.050,.019)*(uSky*(.35+.65*clamp(y/top,0.,1.))+uSunCol*(.10+.9*s.r)*smoothstep(.05,.8,y/top)*(.42-.30*dot(h,normalize(uSun.xz)))); }
        vec3 mirror(vec3 p,vec3 d){ float hl=max(length(d.xz),.02), el=max(d.y,0.)/hl, a=0.; vec2 h=d.xz/hl; vec3 c=row(p,h,el,7.,a); c+=row(p,h,el,19.,a); c+=(1.-a)*skyAt(d,0.); vec3 s=textureLod(uShade,(p.xz+h*2.5-uShadeXf.xy)*uShadeXf.zw,0.).rgb; vec3 g=vec3(.24,.20,.155)*(uSky*.5*s.g+uBounce*s.b*.4+uSunCol*.40*s.r)*mix(1.,.40,smoothstep(0.,-.7,d.y)); return mix(c,g,smoothstep(.03,-.05,d.y)); }
        uniform sampler2D uLiv,uMsk,uDirtT; uniform float uInside,uBrake,uDirt; uniform vec4 uGlass,uCrack; varying vec2 vDm; vec3 gM; float gD,gB;
        float cracks(vec2 p,float k){ float r=length(p),R=k*1.35+.06; if(r>R) return 0.; float a=atan(p.y,p.x),w=max(length(fwidth(p))*.36,.0009),g=0.;
          for(int i=0;i<2;i++){ float N=i==0?9.:17., q=(a/6.2831853+.5)*N+float(i)*.37+.10*sin(r*(13.+float(i)*9.)+a*2.), id=mod(floor(q),N), h=fract(sin(id*91.7+float(i)*13.)*437.5), l=abs(fract(q)-.3-.4*h)/N*6.2831853*r; g=max(g,(1.-smoothstep(w*.4,w*1.5,l))*step(r,R*(.45+.55*h))*step(i==0?0.:.09,r)); if(i==0) for(int j=1;j<4;j++){ float rr=R*(.13*float(j)*float(j)*.55+.10)*(.86+.28*fract(h*float(j)*7.3)); g=max(g,(1.-smoothstep(w*.4,w*1.5,abs(r-rr)))*step(.25,fract(h*float(j)*3.1))*.75); } }
          return max(g,1.-smoothstep(.012,.05,r)); }`,
      map: `vec3 lp=vLP+vec3(0.,${RIDE},0.); vec3 gx=dFdx(lp),gy=dFdy(lp),fn=normalize(cross(gx,gy)); vec3 an=abs(fn); vec2 uv0,ux,uy; const vec2 K=vec2(${PX}./${LW}.,${PX}./${LH}.);
        ${arch ? `if(abs(lp.x)>.45&&min(length(vec2(lp.z-(${CAR.zf}),lp.y-.335)),length(vec2(lp.z-(${CAR.zr}),lp.y-.335)))<.395) discard;` : ''}
        if(an.x>.60){ float s=lp.x>0.?1.:-1.; uv0=vec2(s>0.?2.1-lp.z:lp.z+2.1,(1.5-lp.y)+(s>0.?0.:680./${PX}.)); ux=vec2(-s*gx.z,-gx.y); uy=vec2(-s*gy.z,-gy.y); }
        else if((an.z>.75||(abs(lp.z)>1.9&&fn.y<.45))&&lp.y<.96){ bool f=lp.z>0.; uv0=vec2(f?lp.x+.95:1000./${PX}.+.95-lp.x,2280./${PX}.+1.5-lp.y); ux=vec2(f?gx.x:-gx.x,-gx.y); uy=vec2(f?gy.x:-gy.x,-gy.y); }
        else { uv0=vec2(2.1-lp.z,1360./${PX}.+lp.x+.95); ux=vec2(-gx.z,gx.x); uy=vec2(-gy.z,gy.x); }
        uv0*=K; ux*=K; uy*=K; uv0.y=1.-uv0.y; ux.y=-ux.y; uy.y=-uy.y; gM=textureGrad(uMsk,uv0,ux,uy).rgb; float ck=0.; if(gM.g>.5){ bool sd=an.x>.60; float gl=sd?(lp.x>0.?uGlass.z:uGlass.w):lp.z>0.?uGlass.x:uGlass.y; if(gl>=1.) discard; if(gl>0.) ck=cracks(sd?vec2(lp.z+.3,lp.y-1.2):lp.z>0.?lp.xz-uCrack.xy:lp.xz-uCrack.zw,gl*(lp.z>0.&&!sd?1.1:.6)); if(uInside>.5&&ck<.25) discard; }
        vec3 lc=textureGrad(uLiv,uv0,ux,uy).rgb; float dn=texture2D(uDirtT,lp.zy*.9+lp.x).g*.6+texture2D(uDirtT,lp.zy*3.1).r*.4; gD=clamp(uDirt*(1.5-lp.y*1.05+(lp.z<-1.5?.55:0.))*(.35+1.8*dn),0.,.94)*(1.-gM.g*.75);
        float sn=clamp((texture2D(uDirtT,lp.zy*1.1+lp.xz*.7).r*.55+texture2D(uDirtT,vec2(lp.y*4.5+lp.x*2.,lp.z*.55)).g*.45-.0555)*20.+.5,0.,1.);       // long scratches where something slid past, chips where the metal folded
        gB=(1.-gM.g)*max((1.-smoothstep(0.,.10,sn-.44*vDm.y))*step(.02,vDm.y),(1.-smoothstep(0.,.08,sn-.36*vDm.x))*step(.04,vDm.x));
        lc=mix(lc,mix(vec3(.46,.47,.48),vec3(.17,.165,.16),smoothstep(.05,.5,sn)),gB); lc=mix(lc,vec3(.55,.62,.65),ck*.6); lc*=1.-.18*vDm.x; diffuseColor.rgb=mix(lc,vec3(.23,.175,.12),gD*(1.-gB*.6)); if(!gl_FrontFacing){ gl_FragColor=vec4(mix(vec3(.010,.0115,.013),vec3(.32),ck)*(uSky+.25)*mix(.4,1.,shadeAt(vWP).g),0.); return; }`,
      mr: `roughnessFactor=gl_FrontFacing?mix(mix(gM.r,.95,gD),.42,gB):.9; metalnessFactor=gB*.45;`,
      cc: `material.clearcoat=gl_FrontFacing?(1.-gD*.95)*(1.-gB):0.;`,
      // lacquer and glass mirror the forest the car is really driving through
      pre: `if(gl_FrontFacing){ vec3 vw=normalize(vWP-cameraPosition), rw=reflect(vw,gN); float fz=pow(1.-clamp(dot(-vw,gN),0.,1.),5.); vec3 er=mirror(vWP,rw);
        if(gM.g>.5){ float cl=(1.-gD*.8)*(1.-ck*.7); vec3 deep=vec3(.010,.012,.013)*(uSky+.3)*shd.g*(1.+2.*smoothstep(1.05,1.35,vLP.y+${RIDE})); gl_FragColor.rgb=mix(deep+diffuseColor.rgb*(uSky*.35*shd.g+uSunCol*sunV*.12)*max(gD,ck*.8),er,(.075+.925*fz)*cl)+uSunCol*sunV*pow(max(dot(rw,uSun),0.),900.)*9.*cl; }
        else gl_FragColor.rgb+=er*(.045+.70*fz)*(1.-gD*.95)*(1.-gB); }`,
      em: `if(gl_FrontFacing) totalEmissiveRadiance+=gM.b*(1.-gD)*(1.-smoothstep(.10,.35,vDm.x))*(vLP.z>0.?vec3(1.5,1.45,1.3)*1.5:vec3(2.6,.08,.04)*(.10+2.2*uBrake));`,
    });
    // `loose` makes the same material for a piece that no longer moves with the car
    const P = (o, x, tag) => { const m = patchPBR(new THREE.MeshStandardMaterial(Object.assign({ envMapIntensity: 1 }, o)), tag || 0, x); m.userData.loose = () => P(o, x, 1); m.userData.plain = !x && !tag && Object.keys(o).every(k => /^(color|roughness|metalness)$/.test(k)); return m; };
    const PP = (x, tag) => { const m = patchPBR(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, color: 0xffffff, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 }), tag || 0, x); m.userData.loose = () => PP(x, 1); return m; }, paint = PP(shader(1)), paint2 = PP(shader(0));
    const blk = this.blk = P({ color: 0x0c0e10, roughness: 0.62 }), sat = P({ color: 0x17191c, roughness: 0.38, metalness: 0.5 }), teal = P({ color: 0x0f3a43, roughness: 0.3 }), org = P({ color: 0xd9481a, roughness: 0.55 });
    let part = ''; const add = (g, m, parent) => { const o = new THREE.Mesh(g, m); if (part) o.userData.part = part; (parent || this.body).add(o); return o; }, Y = y => y - RIDE, box = (w, h, d, x, y, z, rx, ry, rz) => placed(new THREE.BoxGeometry(w, h, d), x, Y(y), z, rx, ry, rz);
    const glassShadow = new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, uniforms: { uMsk: { value: msk } }, vertexShader: 'attribute vec3 aRest; varying vec3 p,n; void main(){ p=aRest; n=normal; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D uMsk; varying vec3 p,n; void main(){ vec3 lp=p+vec3(0.,${RIDE},0.),fn=normalize(n); vec2 u; if(abs(fn.x)>.6){ float s=lp.x>0.?1.:-1.; u=vec2(s>0.?2.1-lp.z:lp.z+2.1,(1.5-lp.y)+(s>0.?0.:680./${PX}.)); } else u=vec2(2.1-lp.z,1360./${PX}.+lp.x+.95); u*=vec2(${PX}./${LW}.,${PX}./${LH}.); u.y=1.-u.y; if(lp.y>.96&&textureLod(uMsk,u,1.).g>.5) discard; gl_FragColor=vec4(1.); }` });
    this.shellGeo = bodyShell(); const fine = refine(this.shellGeo, PANELS.cuts, 0.12), names = ['bonnet', 'bumperF', 'bumperR'];
    add(withRest(panelGeo(fine, (x, y, z) => !names.some(n => PANELS[n](x, y, z)))), paint).userData.shadowMat = glassShadow; add(withRest(flares()), paint2); for (const n of names) { part = n; add(withRest(panelGeo(fine, PANELS[n])), paint2); } part = '';
    // dark wheel wells and floor
    const wells = []; for (const s of [-1, 1]) for (const z of [CAR.zf, CAR.zr]) { const g = new THREE.CylinderGeometry(0.40, 0.40, 0.42, 20, 1, true); g.rotateZ(Math.PI / 2); g.translate(s * 0.62, Y(0.335), z); wells.push(g); wells.push(placed(new THREE.CircleGeometry(0.40, 20), s * 0.42, Y(0.335), z, 0, s * Math.PI / 2, 0)); } wells.push(box(1.5, 0.05, 3.7, 0, 0.23, 0)); add(mergeGeo(wells), P({ color: 0x08090a, roughness: 1, side: THREE.DoubleSide }));
    // aero, scoop, mirrors, flaps
    part = 'wing'; const wing = new THREE.Shape(); wing.moveTo(0, 0); wing.quadraticCurveTo(0.10, 0.035, 0.30, 0.055); wing.lineTo(0.30, 0.040); wing.quadraticCurveTo(0.12, 0.0, 0, -0.012); const wg = new THREE.ExtrudeGeometry(wing, { depth: 1.46, bevelEnabled: false, curveSegments: 5 }); wg.rotateY(Math.PI / 2); wg.translate(-0.73, Y(1.445), -1.50);
    add(mergeGeo([wg.toNonIndexed ? wg : wg, box(0.018, 0.20, 0.37, 0.735, 1.445, -1.655), box(0.018, 0.20, 0.37, -0.735, 1.445, -1.655)]), org); add(mergeGeo([box(0.018, 0.17, 0.13, 0.40, 1.385, -1.52), box(0.018, 0.17, 0.13, -0.40, 1.385, -1.52), box(1.44, 0.028, 0.03, 0, 1.512, -1.805)]), blk);
    part = ''; const mirG = P({ color: 0xaab4bb, roughness: 0.05, metalness: 1 }); const scoop = new THREE.BoxGeometry(0.34, 0.075, 0.34, 1, 1, 1); { const p = scoop.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0 && p.getY(i) > 0) { p.setY(i, -0.02); p.setX(i, p.getX(i) * 0.8); } scoop.computeVertexNormals(); } add(placed(scoop, 0, Y(1.478), -0.08), teal); add(box(0.29, 0.045, 0.01, 0, 1.482, 0.092), blk);
    for (const s of [-1, 1]) { const mir = []; part = s > 0 ? 'mirrorL' : 'mirrorR'; const g = new THREE.SphereGeometry(1, 16, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) * 0.12); g.computeVertexNormals(); g.scale(0.115, 0.074, 0.085); g.translate(s * 0.955, Y(1.045), 0.62); mir.push(g, tube([s * 0.80, Y(0.99), 0.62], [s * 0.90, Y(1.02), 0.62], 0.018)); add(mergeGeo(mir), teal); add(placed(new THREE.CircleGeometry(1, 16).scale(0.092, 0.052, 1), s * 0.955, Y(1.045), 0.606, 0, Math.PI, 0), mirG); } part = '';
    add(mergeGeo([-1, 1].flatMap(s => [box(0.30, 0.30, 0.012, s * 0.76, 0.27, -1.74, 0.08), box(0.26, 0.24, 0.012, s * 0.77, 0.24, 0.79, 0.05)])), org);
    part = 'bumperF'; add(box(1.36, 0.02, 0.20, 0, 0.205, 1.96), blk); add(box(0.05, 0.02, 0.11, 0.33, 0.235, 2.08), org); part = 'bumperR'; add(mergeGeo([box(1.0, 0.09, 0.16, 0, 0.27, -1.93, 0.35), ...[-0.36, -0.12, 0.12, 0.36].map(x => box(0.012, 0.11, 0.24, x, 0.25, -1.93))]), blk); add(box(0.05, 0.02, 0.1, -0.42, 0.30, -2.06), org); part = '';
    add(mergeGeo([box(0.03, 0.055, 3.0 - 0.86, 0.865, 0.215, -0.02), box(0.03, 0.055, 3.0 - 0.86, -0.865, 0.215, -0.02), tube([0.62, Y(0.945), 0.90], [0.10, Y(1.045), 0.77], 0.009), tube([0.02, Y(0.955), 0.92], [-0.50, Y(1.05), 0.75], 0.009), tube([0, Y(1.45), -0.72], [0, Y(1.83), -0.92], 0.004, 5)]), blk);
    add(mergeGeo([placed(new THREE.CylinderGeometry(0.047, 0.047, 0.18, 14, 1, true), 0.0, Y(0.315), -1.99, Math.PI / 2)]), P({ color: 0x8d8a86, roughness: 0.3, metalness: 1, side: THREE.DoubleSide }));
    this.engineBay(add, P, box, Y);

    part = 'lamps'; const pods = [], chrome = [], glassL = []; for (const x of [-0.42, -0.145, 0.145, 0.42]) { const z = 1.93 - Math.abs(x) * 0.14, y = Math.abs(x) > 0.3 ? 0.755 : 0.78, ry = x * 0.22, lt = new THREE.LatheGeometry([[0.0, -0.062], [0.034, -0.060], [0.040, -0.050], [0.074, -0.040], [0.089, -0.012], [0.091, 0.012], [0.097, 0.016], [0.097, 0.034]].map(p => new THREE.Vector2(p[0], p[1])), 26); lt.rotateX(Math.PI / 2); pods.push(placed(lt, x, Y(y), z, 0, ry, 0)); chrome.push(placed(new THREE.TorusGeometry(0.093, 0.007, 8, 30), x, Y(y), z + 0.034, 0, ry, 0)); const ln = new THREE.SphereGeometry(0.2, 22, 6, 0, TAU, 0, 0.475); ln.rotateX(Math.PI / 2); ln.translate(0, 0, -0.178 + 0.030); glassL.push(placed(ln, x, Y(y), z, 0, ry, 0)); pods.push(tube([x, Y(y - 0.08), z - 0.02], [x, Y(y - 0.17), z - 0.05], 0.012, 6)); } pods.push(tube([-0.52, Y(0.69), 1.90], [0.52, Y(0.69), 1.90], 0.012, 6));
    add(mergeGeo(pods), P({ color: 0x0e1012, roughness: 0.45 })); add(mergeGeo(chrome), P({ color: 0xc6cbcf, roughness: 0.16, metalness: 1 })); { const lc = document.createElement('canvas'); lc.width = lc.height = 128; const q = lc.getContext('2d'), gr = q.createRadialGradient(64, 58, 4, 64, 64, 64); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.16, '#dfe9ee'); gr.addColorStop(0.24, '#59656b'); gr.addColorStop(0.6, '#aebac0'); gr.addColorStop(1, '#39434a'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); q.strokeStyle = 'rgba(20,28,32,.28)'; q.lineWidth = 1.5; for (let i = 4; i < 128; i += 9) { q.beginPath(); q.moveTo(i, 0); q.lineTo(i, 128); q.stroke(); } const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace; for (const g of glassL) { const p = g.attributes.position, u = g.attributes.uv; g.computeBoundingBox(); const c = g.boundingBox; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) - c.min.x) / (c.max.x - c.min.x), (p.getY(i) - c.min.y) / (c.max.y - c.min.y)); } add(mergeGeo(glassL), P({ map: lt, roughness: 0.05, metalness: 0.35, emissive: 0xfff2dc, emissiveMap: lt, emissiveIntensity: 0.22 })); }
    part = ''; const CP = (o, x) => P(o, x || { key: 'cab', uniforms: {}, amb: 0.85 });
    this.buildWheels(P); this.buildCockpit(CP, add, box, Y, CP({ color: 0x0c0e10, roughness: 0.62 }), CP({ color: 0x17191c, roughness: 0.38, metalness: 0.5 }));
    const by = new Map(), keep = o => o.material === paint || o.material === paint2 || o.userData.guts; for (const o of [...this.body.children]) if (o.isMesh && !keep(o)) { const k = (o.material.userData.plain ? 'plain' : o.material.uuid) + (o.userData.part || ''); if (!by.has(k)) by.set(k, { m: o.material, part: o.userData.part, l: [] }); by.get(k).l.push(o.geometry); (by.get(k).ms || (by.get(k).ms = [])).push(o.material); this.body.remove(o); }
    // Plain painted and metal bits share one material, with their colour and finish stored per corner: far fewer switches for the processor.
    const bits = P({ vertexColors: true }, { key: 'bits', uniforms: {}, vpars: 'attribute vec2 aRM; varying vec2 vRM;', vmap: 'vLP=position; vRM=aRM;', pars: 'varying vec2 vRM;', mr: 'roughnessFactor=vRM.x; metalnessFactor=vRM.y;' });
    for (const { m, part, l, ms } of by.values()) { const g = mergeGeo(l), plain = m.userData.plain, o = new THREE.Mesh(g, plain ? bits : m); o.userData.cast = ms.some(q => q === teal || q === org); if (plain) { const n = g.attributes.position.count, C = new Float32Array(n * 3), F = new Float32Array(n * 2); let v = 0; l.forEach((q, i) => { for (let k = 0; k < q.attributes.position.count; k++, v++) { ms[i].color.toArray(C, v * 3); F[v * 2] = ms[i].roughness; F[v * 2 + 1] = ms[i].metalness; } }); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aRM', new THREE.BufferAttribute(F, 2)); } if (part) o.userData.part = part; this.body.add(o); } for (const o of this.body.children) if (o.material === paint || o.material === paint2) o.userData.cast = true;
    this.body.traverse(o => { o.renderOrder = 5; }); this.root.traverse(o => { o.frustumCulled = false; });
  }

  // Under the bonnet and behind the bumpers. Hidden until a panel comes off.
  engineBay(add, P, box, Y) {
    const G = [], put = (l, o) => { const m = add(mergeGeo(l), P(o)); m.userData.guts = true; m.visible = false; G.push(m); };
    put([box(0.62, 0.30, 0.44, 0.02, 0.56, 1.24), box(0.30, 0.20, 0.26, -0.46, 0.60, 1.02), box(0.86, 0.34, 0.05, 0, 0.44, 1.70), box(0.24, 0.17, 0.18, 0.52, 0.68, 1.04), tube([-0.40, Y(0.55), 1.66], [-0.34, Y(0.70), 1.36], 0.035), tube([0.40, Y(0.42), 1.66], [0.30, Y(0.58), 1.42], 0.035), box(1.5, 0.03, 0.9, 0, 0.32, 1.35)], { color: 0x15171a, roughness: 0.6, metalness: 0.3 });
    put([box(0.50, 0.075, 0.17, 0.02, 0.745, 1.18), tube([0.30, Y(0.60), 0.98], [0.30, Y(0.60), 1.0], 0.05)], { color: 0xd9481a, roughness: 0.45 });
    put([tube([-0.66, Y(0.80), 1.24], [0.66, Y(0.80), 1.24], 0.016), box(1.16, 0.10, 0.06, 0, 0.44, 1.86), box(1.12, 0.10, 0.06, 0, 0.46, -1.90), tube([0.50, Y(0.44), 1.84], [0.50, Y(0.44), 1.5], 0.035), tube([-0.50, Y(0.44), 1.84], [-0.50, Y(0.44), 1.5], 0.035), tube([-0.30, Y(0.72), 1.40], [0.34, Y(0.72), 1.42], 0.032, 10), tube([0.34, Y(0.72), 1.42], [0.44, Y(0.50), 1.60], 0.032, 10), placed(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 16), -0.24, Y(0.60), 1.50, Math.PI / 2)], { color: 0x9a9ea2, roughness: 0.38, metalness: 0.85 }); this.guts = G;
  }

  buildWheels(P) {
    const prof = [[0.215, -0.105], [0.285, -0.112], [0.312, -0.098], [0.325, -0.078], [0.327, 0], [0.325, 0.078], [0.312, 0.098], [0.285, 0.112], [0.215, 0.105]].map(p => new THREE.Vector2(p[0], p[1])), tire = new THREE.LatheGeometry(prof, 44); tire.rotateZ(Math.PI / 2);
    const blocks = [], n = 34; for (let i = 0; i < n; i++) for (let r = 0; r < 4; r++) { const g = new THREE.BoxGeometry(0.040, 0.014, 0.034), a = (i + (r & 1 ? 0.5 : 0)) / n * TAU; g.translate(-0.072 + r * 0.048, 0.329, 0); g.rotateX(a); blocks.push(g); }      // chunky gravel tread
    const rim = [], disc = []; { const l = new THREE.LatheGeometry([[0.222, -0.10], [0.212, -0.088], [0.196, -0.05], [0.196, 0.085], [0.214, 0.097], [0.223, 0.106]].map(p => new THREE.Vector2(p[0], p[1])), 36); l.rotateZ(Math.PI / 2); l.scale(-1, 1, 1); rim.push(l); }
    for (let i = 0; i < 8; i++) { const g = new THREE.BoxGeometry(0.030, 0.165, 0.042), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const out = p.getY(k) > 0; p.setZ(k, p.getZ(k) * (out ? 0.72 : 1.15)); p.setX(k, p.getX(k) + (out ? 0.018 : -0.012)); } g.computeVertexNormals(); g.translate(0.058, 0.125, 0); g.rotateX(i / 8 * TAU); rim.push(g); }
    const hub = new THREE.CylinderGeometry(0.058, 0.066, 0.05, 20); hub.rotateZ(-Math.PI / 2); hub.translate(0.055, 0, 0); rim.push(hub); const d = new THREE.CylinderGeometry(0.158, 0.158, 0.026, 30); d.rotateZ(Math.PI / 2); d.translate(-0.005, 0, 0); disc.push(d); const cal = new THREE.BoxGeometry(0.075, 0.15, 0.085); cal.translate(0.0, 0.03, -0.135);
    const skin = P({ vertexColors: true }, { key: 'wh', uniforms: {}, mr: 'roughnessFactor=vColor.r<.1?.93:.34; metalnessFactor=0.;' }), tint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); return a; };
    const parts = [[mergeGeo([tire, ...blocks]), 0x1c1915], [mergeGeo(rim), 0xb8b0a0], [mergeGeo(disc), 0x77706b]], wg = mergeGeo(parts.map(p => p[0])), wc = new Float32Array(wg.attributes.position.count * 3); let at = 0; for (const [g, h] of parts) { const a = tint(g, h); wc.set(a, at); at += a.length; } wg.setAttribute('color', new THREE.BufferAttribute(wc, 3)); cal.setAttribute('color', new THREE.BufferAttribute(tint(cal, 0xc23a16), 3)); this.wheels = []; this.hubs = [0, 1, 2, 3].map(() => [0, 0, 0]); this.wheelGeo = wg; this.wheelMat = skin;
    for (let i = 0; i < 4; i++) { const hubG = new THREE.Group(), spin = new THREE.Group(), side = i % 2 ? -1 : 1; { const o = new THREE.Mesh(wg, skin); o.userData.cast = true; if (side < 0) o.rotation.y = Math.PI; spin.add(o); } const c = new THREE.Mesh(cal, skin); if (side < 0) c.rotation.y = Math.PI; hubG.add(spin, c); this.root.add(hubG); this.wheels.push({ hubG, spin }); }
  }

  buildCockpit(P, add, box, Y, blk, sat) {
    const g = this.cockpit = new THREE.Group(); this.body.add(g); const steel = P({ color: 0xa9aeac, roughness: 0.42, envMapIntensity: 1.7 }), cloth = P({ color: 0x2d4a50, roughness: 0.95 });
    const sh = new THREE.Shape(); sh.moveTo(0.84, 0.99); sh.quadraticCurveTo(0.62, 1.035, 0.50, 0.985); sh.quadraticCurveTo(0.44, 0.95, 0.45, 0.86); sh.lineTo(0.52, 0.66); sh.lineTo(0.84, 0.60); const dash = new THREE.ExtrudeGeometry(sh, { depth: 1.52, bevelEnabled: false, curveSegments: 8 }); dash.rotateY(-Math.PI / 2); dash.translate(0.76, Y(0) - 0.012, 0); add(dash, P({ color: 0x5b5a57, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 1.7 }), g); const sw0 = []; for (let i = 0; i < 6; i++) sw0.push(box(0.018, 0.03, 0.014, -0.10 + i * 0.036, 0.885, 0.447, 0.2)); add(mergeGeo(sw0), P({ color: 0xc8c2b2, roughness: 0.5 }), g); add(box(0.25, 0.085, 0.012, -0.01, 0.885, 0.455, 0.12), P({ color: 0x3a4043, roughness: 0.45, metalness: 0.6, envMapIntensity: 1.6 }), g);
    const cage = [], T = (a, b, r) => { r = (r || 0.021) * 0.82; cage.push(tube([a[0], Y(a[1]), a[2]], [b[0], Y(b[1]), b[2]], r, 8)); }; for (const s of [-1, 1]) { T([s * 0.71, 0.96, 0.70], [s * 0.525, 1.335, 0.20]); T([s * 0.525, 1.335, 0.20], [s * 0.52, 1.365, -0.50]); T([s * 0.52, 1.365, -0.50], [s * 0.72, 0.35, -0.55]); T([s * 0.71, 0.96, 0.70], [s * 0.73, 0.35, 0.66]); T([s * 0.735, 0.42, 0.62], [s * 0.73, 0.82, -0.54]); T([s * 0.735, 0.80, 0.68], [s * 0.73, 0.42, -0.54]); T([s * 0.52, 1.365, -0.50], [s * 0.60, 0.80, -1.45]); } T([-0.525, 1.335, 0.20], [0.525, 1.335, 0.20]); T([-0.52, 1.365, -0.50], [0.52, 1.365, -0.50]); T([-0.52, 1.36, -0.50], [0.70, 0.5, -0.55], 0.018); T([0.52, 1.36, -0.50], [-0.70, 0.5, -0.55], 0.018); add(mergeGeo(cage), steel, g);
    const seat = []; for (const s of [-1, 1]) { seat.push(box(0.46, 0.12, 0.46, s * 0.37, 0.50, -0.20), box(0.46, 0.72, 0.10, s * 0.37, 0.84, -0.46, -0.18), box(0.07, 0.34, 0.30, s * 0.37 + 0.22, 0.86, -0.36, -0.18), box(0.07, 0.34, 0.30, s * 0.37 - 0.22, 0.86, -0.36, -0.18)); } add(mergeGeo(seat), cloth, g);
    add(mergeGeo([box(0.22, 0.30, 0.50, 0, 0.55, 0.30), tube([-0.02, Y(0.66), 0.30], [0.0, Y(0.95), 0.24], 0.011), tube([0.115, Y(0.60), 0.25], [0.131, Y(0.90), 0.185], 0.011), tube([0.131, Y(0.90), 0.185], [0.137, Y(1.035), 0.150], 0.0155, 14)]), sat, g); const knob = new THREE.SphereGeometry(0.019, 14, 12); knob.translate(0.0, Y(0.962), 0.237); add(mergeGeo([knob]), P({ color: 0xd9481a, roughness: 0.5 }), g);
    // steering wheel
    const sw = this.wheel = new THREE.Group(); sw.position.set(0.37, Y(0.965), 0.335); sw.rotation.x = -0.36; const spin = this.wheelSpin = new THREE.Group(); sw.add(spin); g.add(sw); const ring = new THREE.TorusGeometry(0.162, 0.0155, 10, 44), sp = []; sp.push(ring); const black = P({ color: 0x3a3b3d, roughness: 0.92 }), alu = P({ color: 0x3b4044, roughness: 0.35, metalness: 0.8 }), acc = P({ color: 0xd9481a, roughness: 0.7 });
    const m1 = new THREE.Mesh(mergeGeo(sp), black); const arms = [0, Math.PI, Math.PI * 1.5].map(a => { const b = new THREE.BoxGeometry(0.115, 0.032, 0.006); b.translate(0.095, 0, 0.012); b.rotateZ(a); return b; }), c = new THREE.CylinderGeometry(0.046, 0.046, 0.03, 20); c.rotateX(Math.PI / 2); c.translate(0, 0, 0.014); const m2 = new THREE.Mesh(mergeGeo([...arms, c]), alu), mk = new THREE.TorusGeometry(0.162, 0.0165, 8, 6, 0.16); mk.rotateZ(Math.PI / 2 - 0.08); spin.add(m1, m2, new THREE.Mesh(mk, acc));
    this.driver = new Driver(P, g, sw);
    // live display behind the wheel
    const dc = this.dispC = document.createElement('canvas'); dc.width = 256; dc.height = 128; this.disp = dc.getContext('2d'); const dt = this.dispT = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.SRGBColorSpace; const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.095), P({ color: 0x000000, emissive: 0xffffff, emissiveMap: dt, emissiveIntensity: 2.4, roughness: 0.3 })); scr.position.set(0.37, Y(1.028), 0.515); scr.rotation.set(-0.12, Math.PI, 0); g.add(scr); add(box(0.215, 0.12, 0.03, 0.37, 1.028, 0.536, -0.12), blk, g);
    g.visible = false;
  }

  sync(car, dt) {
    this.root.position.set(...car.p); this.root.quaternion.set(...car.q);
    car.wheels.forEach((w, i) => { const o = this.wheels[i]; const s = i % 2 ? -1 : 1, b = Math.min(w.bent || 0, 1), h = this.hubs[i]; o.hubG.position.set(w.x + s * 0.02 + h[0], -0.02 - w.len + h[1], w.z + h[2]); o.hubG.rotation.set(0, w.steer + (w.front ? 0 : w.toe || 0), s * b * (0.13 + 0.035 * Math.sin(w.spin)), 'YZX'); o.spin.rotation.x = w.spin; o.hubG.visible = !w.lost; });
    this.uBrake.value = damp(this.uBrake.value, car.brk > 0.05 || car.controls.hand > 0.5 ? 1 : 0, 22, dt); this.driver.update(car, dt, this.cockpit.visible); this.wheelSpin.rotation.z = this.driver.wa;
    const rough = car.wheels.reduce((s, w) => s + w.sx * (w.load > 0 ? 1 : 0), 0); this.uDirt.value = Math.min(0.62, this.uDirt.value + dt * (0.0012 * Math.min(car.spd, 30) / 10 + 0.00035 * Math.min(rough, 30)));
  }
  drawDisplay(car) {
    const c = this.disp, f = '"Saira Semi Condensed","Arial Narrow",sans-serif', r = car.rpm / 7600; c.fillStyle = '#04080a'; c.fillRect(0, 0, 256, 128); for (let i = 0; i < 16; i++) { c.fillStyle = i / 16 < r ? (i > 13 ? '#ff4320' : i > 10 ? '#f5b32c' : '#4fd0c0') : '#16272b'; c.fillRect(8 + i * 15, 8, 12, 14); }
    c.fillStyle = r > 0.95 ? '#ff5a30' : '#f4f0e6'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 92px ' + f; c.fillText(car.gear === 0 ? 'R' : car.gear === 1 ? 'N' : car.gear - 1, 128, 82); c.font = '500 34px ' + f; c.fillText(Math.round(Math.abs(car.speed) * 3.6), 212, 78); c.fillText(Math.round(car.rpm / 100) / 10, 46, 78); this.dispT.needsUpdate = true;
  }
  inside(on) { this.uInside.value = on ? 1 : 0; this.cockpit.visible = on; }
}
