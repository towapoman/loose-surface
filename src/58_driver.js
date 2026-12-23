// ---------- the driver: sculpted gloves and a race suit that creases at the elbow ----------
// The glove is modelled as a soft blend of finger bones closed around the wheel rim, then turned into a mesh.
// Hand space: the rim runs along y through the origin, +x points away from the wheel centre, the driver sits towards -z.
function gloveGeo() {
  const seg = (p, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2], t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - lerp(ra, rb, t); };
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  const F = [0.0335, 0.0115, -0.0105, -0.0310].map((y, i) => { const l = [0.97, 1.05, 1, 0.86][i], r = [1, 1.02, 0.98, 0.88][i]; return { r, k: [0.0375 + (i === 1 ? 0.0015 : 0), y * 1.02, -0.004], a: [0.031, y, 0.0275 * l], b: [-0.004, y - 0.0012, 0.0345 * l], c: [-0.0262, y - 0.002, 0.0135 * l], d: [-0.0258, y - 0.003, -0.0015], w: [0.0395, -0.030 + y * 0.42, -0.078] }; });
  const fingers = p => { let d = 1; for (const f of F) { let q = seg(p, f.k, f.a, 0.0118 * f.r, 0.0108 * f.r); q = smin(q, seg(p, f.a, f.b, 0.0108 * f.r, 0.0099 * f.r), 0.004); q = smin(q, seg(p, f.b, f.c, 0.0099 * f.r, 0.0093 * f.r), 0.004); q = smin(q, seg(p, f.c, f.d, 0.0093 * f.r, 0.0082 * f.r), 0.004); q = Math.min(q, Math.hypot(p[0] - f.k[0] - 0.002, p[1] - f.k[1], p[2] - f.k[2] - 0.003) - 0.0138 * f.r); d = smin(d, q, 0.0032); } return d; };
  const palm = p => { let d = 1; for (const f of F) d = smin(d, seg(p, f.w, f.k, 0.0150, 0.0122 * f.r), 0.013); d = smin(d, seg(p, [0.034, -0.026, -0.078], [0.021, 0.004, -0.036], 0.0185, 0.0150), 0.016); d = smin(d, seg(p, [0.033, -0.040, -0.066], [0.027, -0.034, -0.026], 0.0150, 0.0120), 0.014);
    return smin(d, seg(p, [0.0385, -0.033, -0.084], [0.044, -0.056, -0.122], 0.0265, 0.0275), 0.018); };
  const thumb = p => { let d = seg(p, [0.026, -0.008, -0.052], [0.008, 0.020, -0.0355], 0.0160, 0.0128); d = smin(d, seg(p, [0.008, 0.020, -0.0355], [-0.0055, 0.045, -0.0290], 0.0126, 0.0112), 0.005); return smin(d, seg(p, [-0.0055, 0.045, -0.0290], [-0.0125, 0.0660, -0.0235], 0.0112, 0.0092), 0.004); };
  const sdf = p => { let d = smin(palm(p), fingers(p), 0.010); d = smin(d, thumb(p), 0.009); const s = (p[1] + 0.056) * 0.86 + (p[2] + 0.122) * 0.5; d -= 0.0022 * Math.exp(-(((s - 0.030) / 0.0035) ** 2)); return d + 0.0007 * noise3(p); };   // the bump is the strap round the wrist
  const noise3 = p => noise2(p[0] * 95 + p[2] * 60, p[1] * 90 - p[2] * 45);
  const h = 0.0031, lo = [-0.045, -0.092, -0.158], n = [40, 57, 72], at = (i, j, k) => (k * n[1] + j) * n[0] + i, D = new Float32Array(n[0] * n[1] * n[2]), id = new Int32Array(D.length).fill(-1), P = [], I = [];
  for (let k = 0; k < n[2]; k += 4) for (let j = 0; j < n[1]; j += 4) for (let i = 0; i < n[0]; i += 4) {       // blocks well away from the surface are filled without looking closer
    const m = sdf([lo[0] + (i + 1.5) * h, lo[1] + (j + 1.5) * h, lo[2] + (k + 1.5) * h]), skip = Math.abs(m) > 4.6 * h; for (let c = k; c < Math.min(k + 4, n[2]); c++) for (let b = j; b < Math.min(j + 4, n[1]); b++) for (let a = i; a < Math.min(i + 4, n[0]); a++) D[at(a, b, c)] = skip ? m : sdf([lo[0] + a * h, lo[1] + b * h, lo[2] + c * h]);
  }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {       // one smooth vertex per cell the surface passes through
    let c = 0, x = 0, y = 0, z = 0; const V = (a, b, e) => D[at(i + a, j + b, k + e)]; for (let e = 0; e < 12; e++) { const ax = e >> 2, u = e & 1, v = (e >> 1) & 1, A = ax === 0 ? [0, u, v] : ax === 1 ? [u, 0, v] : [u, v, 0], B = A.slice(); B[ax] = 1; const a = V(...A), b = V(...B); if ((a < 0) === (b < 0)) continue; const t = a / (a - b); x += lerp(A[0], B[0], t); y += lerp(A[1], B[1], t); z += lerp(A[2], B[2], t); c++; }
    if (c) { id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / c) * h, lo[1] + (j + y / c) * h, lo[2] + (k + z / c) * h); }
  }
  const step = [1, n[0], n[0] * n[1]]; for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const q = at(i, j, k); for (let a = 0; a < 3; a++) { const s = D[q] < 0; if (s === D[q + step[a]] < 0) continue; const u = step[(a + 1) % 3], v = step[(a + 2) % 3], w = [id[q], id[q - u], id[q - u - v], id[q - v]]; if (w.some(e => e < 0)) continue; s ? I.push(w[0], w[1], w[2], w[0], w[2], w[3]) : I.push(w[0], w[2], w[1], w[0], w[3], w[2]); } }
  const N = [], C = [], U = [], e = 0.0012, BLACK = [0.030, 0.031, 0.034], GREY = [0.13, 0.135, 0.14], ORANGE = [0.62, 0.105, 0.022];
  for (let i = 0; i < P.length; i += 3) {
    const p = [P[i], P[i + 1], P[i + 2]], g = [0, 1, 2].map(a => { const u = p.slice(), v = p.slice(); u[a] += e; v[a] -= e; return sdf(u) - sdf(v); }), l = Math.hypot(...g) || 1, m = g.map(v => v / l); N.push(...m); U.push(p[1] * 26 + p[0] * 9, p[2] * 26);
    const o = 0.007, ao = clamp(0.30 + 0.70 * sdf(p.map((v, a) => v + m[a] * o)) / o, 0.22, 1), back = smooth(0.25, 0.7, m[0]) * smooth(0.012, 0.0, p[2]), kn = p[2] > -0.022 && p[2] < 0.010 && m[0] > 0.45 && p[0] > 0.02, strap = Math.abs((p[1] + 0.056) * 0.86 + (p[2] + 0.122) * 0.5 - 0.030) < 0.0060;
    let c = BLACK.map((v, a) => lerp(v, GREY[a], back)); if (kn) c = ORANGE; if (strap) c = [0.018, 0.018, 0.02]; const seam = Math.abs(p[2] + 0.024) < 0.0012 && m[0] > 0.3 ? 0.4 : 1; C.push(...c.map(v => v * ao * seam));
  }
  const mk = mir => { const g = new THREE.BufferGeometry(), f = (a, s) => mir ? a.map((v, i) => i % 3 ? v : -v) : a; g.setAttribute('position', new THREE.Float32BufferAttribute(f(P), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(f(N), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); const J = I.slice(); if (mir) for (let i = 0; i < J.length; i += 3) [J[i + 1], J[i + 2]] = [J[i + 2], J[i + 1]]; g.setIndex(J); return g; };
  return [mk(false), mk(true)];
}

class Driver {
  constructor(P, parent, wheel) {
    this.wheel = wheel; this.wa = 0; this.reach = 0; const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
    const weave = cv(64, 64, (c, w) => { const d = c.createImageData(w, w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const v = 128 + 70 * Math.sin((x + y) * TAU / 8) * (0.75 + 0.25 * Math.sin((x - y) * TAU / 16)) + (Math.random() - 0.5) * 40; d.data.set([v, v, v, 255], (y * w + x) * 4); } c.putImageData(d, 0, 0); });
    const suede = cv(64, 64, (c, w) => { const d = c.createImageData(w, w); for (let i = 0; i < w * w; i++) { const v = 90 + Math.random() * 90; d.data.set([v, v, v, 255], i * 4); } c.putImageData(d, 0, 0); });
    const cloth = cv(512, 1024, (c, w, h) => {          // across: round the arm, down: wrist to shoulder
      c.fillStyle = '#26343c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},.022)`; c.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 40, 2 + Math.random() * 9); }
      c.fillStyle = '#e6decb'; c.fillRect(w * 0.60, 60, 46, h); c.fillStyle = '#d9481a'; c.fillRect(w * 0.60 + 46, 60, 16, h); c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 3; for (const x of [0.60 * w - 3, 0.60 * w + 65, w * 0.12]) { c.beginPath(); c.moveTo(x, 60); c.lineTo(x, h); c.stroke(); } c.strokeStyle = 'rgba(235,230,215,.35)'; c.lineWidth = 2; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(w * 0.12 + 7, 60); c.lineTo(w * 0.12 + 7, h); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#15191c'; c.fillRect(0, 0, w, 60); c.fillStyle = 'rgba(255,255,255,.05)'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 3, 60); });
    cloth.colorSpace = THREE.SRGBColorSpace; const sm = P({ map: cloth, bumpMap: weave, bumpScale: 0.6, roughness: 0.92, side: THREE.DoubleSide }), gm = P({ vertexColors: true, bumpMap: suede, bumpScale: 0.5, roughness: 0.82 }); weave.repeat.set(16, 42); suede.repeat.set(3, 3);
    this.arms = gloveGeo().map((g, k) => {
      const s = k ? -1 : 1, hand = new THREE.Mesh(g, gm), R = 34, S = 22, V = (R + 1) * (S + 1), sg = new THREE.BufferGeometry(), U = [], I = []; for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) U.push(j / S, 1 - i / R); for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const q = i * (S + 1) + j; I.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2); }
      sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); sg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); sg.setIndex(I); sg.attributes.position.setUsage(THREE.DynamicDrawUsage); sg.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      const sleeve = new THREE.Mesh(sg, sm); sleeve.frustumCulled = false; parent.add(hand, sleeve); return { s, hand, sleeve, R, S };
    });
  }

  update(car, dt, seen) {
    const V3 = THREE.Vector3, Q = THREE.Quaternion, W = this.wheel; this.wa = damp(this.wa, clamp(-car.steer * 4.4, -1.85, 1.85), 18, dt); this.reach = damp(this.reach, car.controls.hand > 0.5 ? 1 : 0, 13, dt); const wa = this.wa; if (!seen) return;
    for (const A of this.arms) {
      const s = A.s, a = (s > 0 ? 0.10 : Math.PI - 0.10) + wa, p = new V3(Math.cos(a) * 0.162, Math.sin(a) * 0.162, 0).applyQuaternion(W.quaternion).add(W.position), q = W.quaternion.clone().multiply(new Q().setFromAxisAngle(new V3(0, 0, 1), a - (s > 0 ? 0 : Math.PI)));
      if (s < 0 && this.reach > 0.002) { const r = smooth(0, 1, this.reach), hp = new V3(0.132, 0.475, 0.165 - 0.05 * r), hq = new Q().setFromEuler(new THREE.Euler(-0.30, 0.25, 0.10)); p.lerp(hp, r); p.y += Math.sin(r * Math.PI) * 0.05; p.z -= Math.sin(r * Math.PI) * 0.05; q.slerp(hq, r); }
      A.hand.position.copy(p); A.hand.quaternion.copy(q);
      // two-bone arm: shoulder is fixed in the seat, the elbow hangs down and outwards
      const wr = new V3(s * 0.0437, -0.0548, -0.120).applyQuaternion(q).add(p), sh = new V3(0.36 + s * 0.205, 0.44, -0.33), d = wr.clone().sub(sh), L = d.length(), la = 0.305, lb = 0.285, l = Math.min(L, la + lb - 0.012), x = (la * la - lb * lb + l * l) / (2 * l), h = Math.sqrt(Math.max(0, la * la - x * x)); d.normalize(); const pole = new V3(s * 0.55, -1, -0.12); pole.addScaledVector(d, -pole.dot(d)).normalize(); const el = sh.clone().addScaledVector(d, x).addScaledVector(pole, h);
      this.tube(A, wr, el, sh, d.clone().cross(pole).normalize());
    }
  }

  tube(A, a, b, c, nrm) {          // cloth from wrist to shoulder, rounded and bunched at the elbow
    const { R, S, s } = A, P = A.sleeve.geometry.attributes.position, N = A.sleeve.geometry.attributes.normal, V3 = THREE.Vector3, u = a.clone().sub(b), v = c.clone().sub(b), lu = u.length(), lv = v.length(); u.normalize(); v.normalize(); const bend = clamp((u.dot(v) + 1) * 0.75, 0, 1), k = 0.075, p1 = b.clone().addScaledVector(u, k), p2 = b.clone().addScaledVector(v, k), tot = lu + lv, inn = u.clone().add(v).normalize(), p = new V3(), t = new V3(), e = new V3();
    for (let i = 0; i <= R; i++) {
      const f = i / R, m = f * tot; if (m < lu - k) { p.copy(a).addScaledVector(u, -m); t.copy(u).negate(); } else if (m > lu + k) { p.copy(b).addScaledVector(v, m - lu); t.copy(v); } else { const z = (m - lu + k) / (2 * k); p.set(0, 0, 0).addScaledVector(p1, (1 - z) * (1 - z)).addScaledVector(b, 2 * z * (1 - z)).addScaledVector(p2, z * z); t.copy(b).sub(p1).multiplyScalar(1 - z).add(e.copy(p2).sub(b).multiplyScalar(z)).normalize(); }
      e.crossVectors(t, nrm).normalize(); const near = Math.exp(-(((m - lu) / 0.075) ** 2)), base = m < 0.030 ? lerp(0.0325, 0.0345, m / 0.030) : lerp(0.0385, 0.0500, smooth(0.03, 0.17, m)) + 0.010 * smooth(0.2, 0.42, m), blouse = 0.0045 * Math.exp(-(((m - 0.050) / 0.014) ** 2));
      for (let j = 0; j <= S; j++) {
        const w = j / S * TAU, cx = Math.cos(w), cy = Math.sin(w), inside = clamp(e.x * inn.x * cx + e.y * inn.y * cx + e.z * inn.z * cx, 0, 1), y = m * 46, fold = noise2(cx * 1.5 + 5 * s, y * 0.42 + cy * 1.9) + 0.5 * noise2(cx * 3.1 + 9, y + cy * 3.3), am = m < 0.030 ? 0 : 0.0032 + 0.0052 * near * (0.35 + inside) * (0.4 + bend), r = base + blouse + fold * am, q = (i * (S + 1) + j) * 3;
        P.array[q] = p.x + (e.x * cx * 0.95 + nrm.x * cy * 1.06) * r; P.array[q + 1] = p.y + (e.y * cx * 0.95 + nrm.y * cy * 1.06) * r; P.array[q + 2] = p.z + (e.z * cx * 0.95 + nrm.z * cy * 1.06) * r;
      }
    }
    const X = P.array, Y = N.array, w = S + 1; for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) { const j0 = j === 0 ? S - 1 : j - 1, j1 = j === S ? 1 : j + 1, a0 = (i * w + j0) * 3, a1 = (i * w + j1) * 3, b0 = (Math.max(0, i - 1) * w + j) * 3, b1 = (Math.min(R, i + 1) * w + j) * 3, ax = X[a1] - X[a0], ay = X[a1 + 1] - X[a0 + 1], az = X[a1 + 2] - X[a0 + 2], bx = X[b1] - X[b0], by = X[b1 + 1] - X[b0 + 1], bz = X[b1 + 2] - X[b0 + 2], nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, l = 1 / (Math.hypot(nx, ny, nz) || 1), q = (i * w + j) * 3; Y[q] = nx * l; Y[q + 1] = ny * l; Y[q + 2] = nz * l; }
    P.needsUpdate = N.needsUpdate = true;
  }
}
