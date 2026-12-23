// 列印平台的網格工具：焊接頂點、找破口、量厚度、加厚、加粗。
// 內部格式 { V: [x,y,z,…]（mm，Z 軸朝上）, F: [a,b,c,…], K: [r,g,b × 每個面的三個角] }
// 顏色跟著「面的角」走，所以同一個位置可以有兩種顏色（例如遮棚的條紋）。

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ekey = (a, b) => (a < b ? a * 2097152 + b : b * 2097152 + a);

// 把三角形湯焊成有共用頂點的網格，去掉退化與重複的面
export function weld(P, C, grid = 1e-3) {
  const map = new Map(), V = [], F = [], K = [], seen = new Set(), id = [0, 0, 0];
  for (let t = 0; t < P.length; t += 9) {
    for (let k = 0; k < 3; k++) {
      const x = P[t + k * 3], y = P[t + k * 3 + 1], z = P[t + k * 3 + 2];
      const key = `${Math.round(x / grid)},${Math.round(y / grid)},${Math.round(z / grid)}`;
      let i = map.get(key);
      if (i === undefined) { i = V.length / 3; map.set(key, i); V.push(x, y, z); }
      id[k] = i;
    }
    const [a, b, c] = id;
    if (a === b || b === c || a === c) continue;
    const s = [a, b, c].sort((p, q) => p - q).join();
    if (seen.has(s)) continue;
    seen.add(s);
    F.push(a, b, c);
    for (let k = 0; k < 9; k++) K.push(C[t + k]);
  }
  return { V, F, K };
}

function edgeMap(F) {
  const m = new Map();
  for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) {
    const e = ekey(F[i + k], F[i + ((k + 1) % 3)]);
    const l = m.get(e);
    if (l) l.push(i / 3); else m.set(e, [i / 3]);
  }
  return m;
}

// 依相連的邊拆成一塊一塊，並把每塊的面調成同一個方向
export function components(m) {
  const n = m.F.length / 3, em = edgeMap(m.F), done = new Uint8Array(n), out = [];
  const F = m.F.slice(), K = m.K.slice();
  const has = (f, a, b) => { for (let k = 0; k < 3; k++) if (F[f * 3 + k] === a && F[f * 3 + ((k + 1) % 3)] === b) return true; return false; };
  const flip = (f) => {
    const i = f * 3; [F[i + 1], F[i + 2]] = [F[i + 2], F[i + 1]];
    for (let c = 0; c < 3; c++) { const j = f * 9; [K[j + 3 + c], K[j + 6 + c]] = [K[j + 6 + c], K[j + 3 + c]]; }
  };
  for (let s = 0; s < n; s++) {
    if (done[s]) continue;
    done[s] = 1;
    const list = [s];
    for (let q = 0; q < list.length; q++) {
      const f = list[q];
      for (let k = 0; k < 3; k++) {
        const a = F[f * 3 + k], b = F[f * 3 + ((k + 1) % 3)], nb = em.get(ekey(a, b));
        for (const g of nb) {
          if (done[g]) continue;
          if (nb.length === 2 && has(g, a, b)) flip(g);
          done[g] = 1;
          list.push(g);
        }
      }
    }
    const re = new Map(), c = { V: [], F: [], K: [] };
    for (const f of list) for (let k = 0; k < 3; k++) {
      const v = F[f * 3 + k];
      if (!re.has(v)) { re.set(v, c.V.length / 3); c.V.push(m.V[v * 3], m.V[v * 3 + 1], m.V[v * 3 + 2]); }
      c.F.push(re.get(v));
      c.K.push(K[f * 9 + k * 3], K[f * 9 + k * 3 + 1], K[f * 9 + k * 3 + 2]);
    }
    out.push(c);
  }
  return out;
}

// 破口的邊（只屬於一個面），保留面上的方向與兩端的顏色
export function openEdges(m) {
  const cnt = new Map(), out = [], { F, K } = m;
  for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { const e = ekey(F[i + k], F[i + ((k + 1) % 3)]); cnt.set(e, (cnt.get(e) || 0) + 1); }
  for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = F[i + k], b = F[i + ((k + 1) % 3)];
    if (cnt.get(ekey(a, b)) === 1) { const p = (i + k) * 3, q = (i + ((k + 1) % 3)) * 3; out.push({ a, b, ca: K.slice(p, p + 3), cb: K.slice(q, q + 3) }); }
  }
  return out;
}

export function bounds(V) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { if (V[i + k] < lo[k]) lo[k] = V[i + k]; if (V[i + k] > hi[k]) hi[k] = V[i + k]; }
  return { lo, hi, size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

export function volumeArea(m) {
  const { V, F } = m; let vol = 0, area = 0;
  const ox = V[0], oy = V[1], oz = V[2];
  for (let i = 0; i < F.length; i += 3) {
    const a = F[i] * 3, b = F[i + 1] * 3, c = F[i + 2] * 3;
    const ax = V[a] - ox, ay = V[a + 1] - oy, az = V[a + 2] - oz, bx = V[b] - ox, by = V[b + 1] - oy, bz = V[b + 2] - oz, cx = V[c] - ox, cy = V[c + 1] - oy, cz = V[c + 2] - oz;
    vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    area += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  return { vol: vol / 6, area: area / 2 };
}

export function flipAll(m) {
  const { F, K } = m;
  for (let i = 0; i < F.length; i += 3) {
    [F[i + 1], F[i + 2]] = [F[i + 2], F[i + 1]];
    for (let c = 0; c < 3; c++) { const j = i * 3; [K[j + 3 + c], K[j + 6 + c]] = [K[j + 6 + c], K[j + 3 + c]]; }
  }
}

function faceNormals({ V, F }) {
  const N = new Float64Array(F.length), A = new Float64Array(F.length / 3);
  for (let i = 0; i < F.length; i += 3) {
    const a = F[i] * 3, b = F[i + 1] * 3, c = F[i + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], wx = V[c] - V[a], wy = V[c + 1] - V[a + 1], wz = V[c + 2] - V[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1e-12;
    N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l; A[i / 3] = l / 2;
  }
  return { N, A };
}

// 頂點法線（依夾角加權），長度補償轉角，讓「面」真的往外移 1 單位
export function offsetNormals(m) {
  const { V, F } = m, { N } = faceNormals(m), O = new Float64Array(V.length);
  for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) {
    const p = F[i + k] * 3, q = F[i + ((k + 1) % 3)] * 3, r = F[i + ((k + 2) % 3)] * 3;
    const ux = V[q] - V[p], uy = V[q + 1] - V[p + 1], uz = V[q + 2] - V[p + 2], wx = V[r] - V[p], wy = V[r + 1] - V[p + 1], wz = V[r + 2] - V[p + 2];
    const w = Math.acos(Math.max(-1, Math.min(1, (ux * wx + uy * wy + uz * wz) / ((Math.hypot(ux, uy, uz) * Math.hypot(wx, wy, wz)) || 1e-12))));
    for (let c = 0; c < 3; c++) O[p + c] += N[i + c] * w;
  }
  for (let i = 0; i < O.length; i += 3) { const l = Math.hypot(O[i], O[i + 1], O[i + 2]) || 1; O[i] /= l; O[i + 1] /= l; O[i + 2] /= l; }
  const dot = new Float64Array(V.length / 3), cnt = new Float64Array(V.length / 3);
  for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { const v = F[i + k]; dot[v] += O[v * 3] * N[i] + O[v * 3 + 1] * N[i + 1] + O[v * 3 + 2] * N[i + 2]; cnt[v]++; }
  for (let v = 0; v < dot.length; v++) { const s = Math.min(1.8, 1 / Math.max(0.3, dot[v] / (cnt[v] || 1))); for (let c = 0; c < 3; c++) O[v * 3 + c] *= s; }
  return O;
}
export const moved = (m, O, d) => ({ V: m.V.map((x, i) => x + O[i] * d), F: m.F, K: m.K });

// 從表面往內射線，量到對面的距離（＝那裡的厚度）；打不到就是 Infinity
export function wallSamples(m, n = 40) {
  const { V, F } = m, { N, A } = faceNormals(m), cum = new Float64Array(A.length), rand = rng(7);
  let s = 0; for (let i = 0; i < A.length; i++) cum[i] = s += A[i];
  const out = [];
  for (let q = 0; q < n; q++) {
    const r = rand() * s; let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const md = (lo + hi) >> 1; if (cum[md] < r) lo = md + 1; else hi = md; }
    let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const i = lo * 3, a = F[i] * 3, b = F[i + 1] * 3, c = F[i + 2] * 3, w = 1 - u - v;
    const px = V[a] * w + V[b] * u + V[c] * v, py = V[a + 1] * w + V[b + 1] * u + V[c + 1] * v, pz = V[a + 2] * w + V[b + 2] * u + V[c + 2] * v;
    out.push(castTri(V, F, px, py, pz, -N[i], -N[i + 1], -N[i + 2], i));
  }
  return out;
}
function castTri(V, F, px, py, pz, dx, dy, dz, skip) {
  let best = Infinity;
  for (let j = 0; j < F.length; j += 3) {
    if (j === skip) continue;
    const a = F[j] * 3, b = F[j + 1] * 3, c = F[j + 2] * 3;
    const e1x = V[b] - V[a], e1y = V[b + 1] - V[a + 1], e1z = V[b + 2] - V[a + 2], e2x = V[c] - V[a], e2y = V[c + 1] - V[a + 1], e2z = V[c + 2] - V[a + 2];
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-9) continue;
    const iv = 1 / det, sx = px - V[a], sy = py - V[a + 1], sz = pz - V[a + 2], u = iv * (sx * hx + sy * hy + sz * hz);
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = iv * (dx * qx + dy * qy + dz * qz);
    if (v < 0 || u + v > 1) continue;
    const t = iv * (e2x * qx + e2y * qy + e2z * qz);
    if (t > 5e-3 && t < best) best = t;
  }
  return best;
}
export const median = (a) => { const b = a.filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : Infinity; };

// 把破口補成平面（管子的兩端、罩子的底）
export function capHoles(m) {
  const E = openEdges(m), nx = new Map(), V = m.V.slice(), F = m.F.slice(), K = m.K.slice();
  for (const e of E) nx.set(e.b, e);
  const seen = new Set();
  for (const st of nx.keys()) {
    if (seen.has(st)) continue;
    const loop = []; let c = st;
    while (nx.has(c) && !seen.has(c)) { seen.add(c); loop.push(nx.get(c)); c = nx.get(c).a; }
    if (c !== st || loop.length < 2) continue;
    const ctr = [0, 0, 0];
    for (const e of loop) for (let k = 0; k < 3; k++) ctr[k] += V[e.b * 3 + k] / loop.length;
    const i = V.length / 3; V.push(...ctr);
    for (const e of loop) { F.push(e.b, e.a, i); K.push(...e.cb, ...e.ca, ...e.cb); }
  }
  return { V, F, K };
}

// 沒有厚度的面：往內推 t，邊緣封起來。outward 朝外的那一面保持原位，貼在上面的小裝飾才不會被蓋掉
export function solidify(m, t, ctr, outward = false) {
  let O = offsetNormals(m), s = 0;
  for (let i = 0; i < O.length; i++) s += O[i] * (m.V[i] - ctr[i % 3]);
  const o = { V: m.V.slice(), F: m.F.slice(), K: m.K.slice() };
  if (s < 0) { flipAll(o); O = O.map((x) => -x); }
  if (outward) o.V = o.V.map((x, i) => x + O[i] * t);
  const n = o.V.length / 3, E = openEdges(o), F0 = o.F.length;
  for (let i = 0; i < n * 3; i++) o.V.push(o.V[i] - O[i] * t);
  for (let i = 0; i < F0; i += 3) {
    o.F.push(o.F[i] + n, o.F[i + 2] + n, o.F[i + 1] + n);
    const j = i * 3; for (const k of [0, 2, 1]) o.K.push(o.K[j + k * 3], o.K[j + k * 3 + 1], o.K[j + k * 3 + 2]);
  }
  for (const e of E) { o.F.push(e.b, e.a, e.a + n, e.b, e.a + n, e.b + n); o.K.push(...e.cb, ...e.ca, ...e.ca, ...e.cb, ...e.ca, ...e.cb); }
  return o;
}

// 基本形狀（連接柱、卡榫、底座）
export function prism(p, q, r0, r1, n, color, spin = 0) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d) || 1; d.forEach((_, i) => { d[i] /= l; });
  const ref = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  let u = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const ul = Math.hypot(...u); u = u.map((x) => x / ul);
  const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const V = [], F = [];
  for (const [c, r] of [[p, r0], [q, r1]]) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + spin, x = Math.cos(a) * r, y = Math.sin(a) * r; for (let k = 0; k < 3; k++) V.push(c[k] + u[k] * x + w[k] * y); }
  V.push(...p, ...q);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push(i, j, n + j, i, n + j, n + i, 2 * n, j, i, 2 * n + 1, n + i, n + j); }
  const K = []; for (let i = 0; i < F.length; i++) K.push(...color);
  return { V, F, K };
}
export function box(lo, hi, color) {
  const V = []; for (let i = 0; i < 8; i++) V.push(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]);
  const F = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  const K = []; for (let i = 0; i < F.length; i++) K.push(...color);
  return { V, F, K };
}

// 表面取樣點（含頂點），找兩塊之間最近的位置用
export function surfacePoints(V, F, max = 40000, dens = 3) {
  const m = { V, F }, { A } = faceNormals(m), rand = rng(3), out = Array.from(V);
  let s = 0; for (const a of A) s += a;
  const k = Math.min(max, Math.max(300, s * dens)) / (s || 1);
  for (let i = 0; i < F.length; i += 3) {
    let c = A[i / 3] * k; c = Math.floor(c) + (rand() < c % 1 ? 1 : 0);
    const a = F[i] * 3, b = F[i + 1] * 3, d = F[i + 2] * 3;
    while (c-- > 0) { let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v; for (let q = 0; q < 3; q++) out.push(V[a + q] * w + V[b + q] * u + V[d + q] * v); }
  }
  return out;
}
// 空間格子：找「不屬於同一塊」的最近點
export class PointGrid {
  constructor(cell = 1.5) { this.c = cell; this.m = new Map(); this.P = []; this.L = []; this.lo = [1e9, 1e9, 1e9]; this.hi = [-1e9, -1e9, -1e9]; }
  key(x, y, z) { return (x + 2048) * 16777216 + (y + 2048) * 4096 + (z + 2048); }
  add(pts, label) {
    for (let i = 0; i < pts.length; i += 3) {
      const g = [0, 1, 2].map((k) => Math.floor(pts[i + k] / this.c)), id = this.L.length;
      for (let k = 0; k < 3; k++) { if (g[k] < this.lo[k]) this.lo[k] = g[k]; if (g[k] > this.hi[k]) this.hi[k] = g[k]; }
      const key = this.key(...g), l = this.m.get(key);
      if (l) l.push(id); else this.m.set(key, [id]);
      this.P.push(pts[i], pts[i + 1], pts[i + 2]); this.L.push(label);
    }
  }
  nearest(x, y, z, ok, limit = Infinity) {
    const g = [x, y, z].map((v) => Math.floor(v / this.c)); let best = limit * limit, bi = -1;
    const far = Math.max(...[0, 1, 2].map((k) => Math.max(Math.abs(g[k] - this.lo[k]), Math.abs(g[k] - this.hi[k]))));
    for (let r = 0; r <= far; r++) {
      if (r > 1 && ((r - 1) * this.c) ** 2 > best) break;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        const edge = Math.abs(i) === r || Math.abs(j) === r;
        for (let k = -r; k <= r; k += edge ? 1 : 2 * r || 1) {
          const l = this.m.get(this.key(g[0] + i, g[1] + j, g[2] + k));
          if (l) for (const id of l) { if (!ok(this.L[id])) continue; const d = (this.P[id * 3] - x) ** 2 + (this.P[id * 3 + 1] - y) ** 2 + (this.P[id * 3 + 2] - z) ** 2; if (d < best) { best = d; bi = id; } }
        }
      }
    }
    return bi < 0 ? null : { d: Math.sqrt(best), p: this.P.slice(bi * 3, bi * 3 + 3), label: this.L[bi] };
  }
}
