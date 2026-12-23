// 浮光魟的外形：有厚度、邊緣圓潤的一體式身體（網頁角色和 3D 列印平台共用同一份）
//
// 座標：以身體中心為原點，x 向右、y 向上、z 向前（臉的方向）。
//   rayGeometry()  身體＋雙翼的封閉網格（背面、腹面兩色，交界是鋸齒形）
//   rayFit()       配件用的「版型 → 新外形」對照。配件都是照圓潤的橢球版型（FORM）設計的，
//                  穿上時用 move() 把每個點移到新表面上的對應位置，離表面的距離維持不變。
import * as THREE from 'three';

export const TOP = '#b7b4f4', BELLY = '#d3d1f8';
export const FORM = { R: [0.3, 0.36, 0.21], fin: [0.18, 0.02, 0] }; // 配件版型：橢球半徑、鰭根位置

const mix = (a, b, t) => a + (b - a) * t;
// 折線查表：[[x, y], …] 依 x 內插
export const table = (T, x) => {
  for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const a = T[i - 1], b = T[i]; return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1)); }
  return T[T.length - 1][1];
};

// ---------- 身體 ----------
const TIP = 0.86, APEX = [0, 0.4, 0.02], LOW = [0, -0.43, 0.03], EDGE = 0.04; // 翼尖 x、頭頂、肚子最低點、邊緣厚度的一半
const PLAN_F = [[0, 0.44], [0.09, 0.415], [0.186, 0.36], [0.3, 0.285], [0.44, 0.2], [0.62, 0.135], [0.76, 0.088], [0.83, 0.052], [TIP, 0]]; // 俯視圖前緣 x→z
const PLAN_B = [[0, 0.53], [0.1, 0.49], [0.275, 0.385], [0.45, 0.245], [0.62, 0.17], [0.76, 0.1], [0.83, 0.058], [TIP, 0]]; // 後緣
const TOP_WING = [[0, 1], [0.144, 0.955], [0.3, 0.79], [0.52, 0.55], [0.675, 0.4], [0.84, 0.25], [1, 0]], TOP_NOSE = [[0, 1], [0.18, 0.92], [0.37, 0.76], [0.64, 0.47], [0.84, 0.23], [1, 0]]; // 背面往翼尖、往鼻尖的高度
const LOW_WING = [[0, 1], [0.156, 0.97], [0.3, 0.8], [0.465, 0.55], [0.785, 0.24], [1, 0]], LOW_NOSE = [[0, 1], [0.2, 0.92], [0.4, 0.77], [0.7, 0.42], [1, 0]]; // 腹面
const SEAM = [[0, -0.165], [0.12, -0.2], [0.25, -0.245], [0.49, -0.175], [TIP, -0.13]]; // 兩色交界 x→y，從正面看是鋸齒形

function raySurface() {
  const N = 32, S = [0.16, 0.34, 0.54, 0.74, 0.9], pos = [], tone = [];
  // 輪廓上的點：用角度取樣，翼尖和鼻尖都剛好有點
  const rim = Array.from({ length: N }, (_, i) => {
    const q = (i / N) * 4, side = Math.floor(q), f = ((q - side) * Math.PI) / 2;
    const x = TIP * (side % 2 ? Math.cos(f) : Math.sin(f)) ** 1.25, sx = side < 2 ? 1 : -1, front = side === 0 || side === 3, w = x / TIP;
    const z = table(front ? PLAN_F : PLAN_B, x) * (front ? 1 : -1);
    const y = (front ? mix(-0.105, -0.115, w) : mix(-0.07, -0.115, w)) + 0.02 * Math.sin(w * Math.PI);
    return { p: [x * sx, y, z], w: Math.min(1, (x / (x + Math.abs(z) * 1.1 + 1e-6)) ** 1.6), l: Math.hypot(x, z) };
  });
  // 從頂點（s=0）到輪廓（s=1）的一圈
  const level = (s, up) => rim.map(({ p, w }) => {
    const O = up ? APEX : LOW, h = mix(table(up ? TOP_NOSE : LOW_NOSE, s), table(up ? TOP_WING : LOW_WING, s), w), edge = p[1] + (up ? 1 : -1) * EDGE;
    return [mix(O[0], p[0], s), edge + (O[1] - edge) * h, mix(O[2], p[2], s)];
  });
  // 邊緣收成圓弧：上下各留 EDGE 的厚度，中間往外鼓
  const lip = (deg) => { const a = (deg * Math.PI) / 180, out = (Math.cos(a) - 0.75) * EDGE; return rim.map(({ p, l }) => [p[0] * (1 + out / l), p[1] + Math.sin(a) * EDGE, p[2] * (1 + out / l)]); };
  // 腹面第一圈剛好落在兩色交界上，顏色就不用切在半個面裡
  const seam = rim.map((_, i) => {
    const above = (s) => { const q = level(s, false)[i]; return q[1] - table(SEAM, Math.abs(q[0])); };
    let lo = 0.3, hi = 0.985;
    if (above(hi) < 0) return hi;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (above(m) > 0) hi = m; else lo = m; }
    return hi;
  });
  const under = (k) => rim.map((_, i) => level(seam[i] * k, false)[i]);
  const rings = [...S.map((s) => level(s, true)), ...[62, 32, 0, -32, -62].map(lip), ...[1, 0.8, 0.58, 0.36, 0.17].map(under)], seamRing = S.length + 5;
  const tri = (a, b, c, t) => { pos.push(...a, ...b, ...c); tone.push(t); };
  const last = rings.at(-1);
  for (let i = 0; i < N; i++) { const n = (i + 1) % N; tri(APEX, rings[0][i], rings[0][n], TOP); tri(LOW, last[n], last[i], BELLY); }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < N; i++) {
    const n = (i + 1) % N, a = rings[r], b = rings[r + 1], t = r < seamRing ? TOP : BELLY;
    if ((i + r) % 2) { tri(a[i], b[i], b[n], t); tri(a[i], b[n], a[n], t); } else { tri(a[i], b[i], a[n], t); tri(a[n], b[i], b[n], t); }
  }
  return { pos, tone };
}

export function rayGeometry() {
  const { pos, tone } = raySurface(), col = [], c = new THREE.Color();
  for (const t of tone) { c.set(t); for (let i = 0; i < 3; i++) col.push(c.r, c.g, c.b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- 尾巴 ----------
export const TAIL = { drop: 0.075, radius: (t) => table([[0, 0.092], [0.18, 0.07], [0.4, 0.056], [0.7, 0.042], [1, 0.03]], t), form: (t) => 0.045 - 0.024 * t }; // 尾根下移量、實際半徑、版型半徑（t：根部 0 → 尾端 1）

// ---------- 版型 ----------
// 鰭的版型：從鰭根（原點）往 +x 的楔形。只用來量配件的位置，不會畫出來
export function finForm() {
  const v = [[0, 0.27, 0.12], [0, 0.27, -0.07], [0, -0.24, 0.08], [0, -0.24, -0.07], [0.36, 0.1, 0.06], [0.36, 0.05, -0.05], [0.68, -0.01, 0]];
  const f = [[0, 2, 4], [2, 6, 4], [0, 4, 6], [1, 5, 3], [3, 5, 6], [1, 6, 5], [0, 6, 1], [2, 3, 6], [0, 1, 2], [1, 3, 2], [4, 6, 0]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3));
  g.computeVertexNormals();
  return g;
}
function formTriangles() {
  const body = new THREE.IcosahedronGeometry(1, 2).scale(...FORM.R);
  const head = new THREE.ConeGeometry(0.22, 0.2, 6).toNonIndexed().scale(1, 1, 0.55).translate(0, 0.36, 0);
  const fins = [-1, 1].map((sx) => finForm().scale(sx, 1, 1).translate(FORM.fin[0] * sx, FORM.fin[1], FORM.fin[2]));
  return [body, head, ...fins].map((g) => g.attributes.position.array);
}

// 從正面看的高度圖：每個 (x, y) 對應前、後表面的 z，以及每個 x 的上下緣。
// soft 會抹平突然的高低差（版型的鰭和身體交界很突然），布料照著移動才不會起皺
const X = [-1, 1], Y = [-0.6, 0.7];
function relief(list, soft = 0) {
  const W = 260, H = 200, sx = (X[1] - X[0]) / (W - 1), sy = (Y[1] - Y[0]) / (H - 1);
  const F = new Float32Array(W * H).fill(NaN), B = new Float32Array(W * H).fill(NaN);
  let top = new Float32Array(W).fill(NaN), low = new Float32Array(W).fill(NaN);
  for (const P of list) for (let t = 0; t < P.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.slice(t, t + 9);
    // 上下緣直接沿著邊算，不受格子大小影響
    for (const [x0, y0, x1, y1] of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]]) {
      const l = Math.min(x0, x1), r = Math.max(x0, x1);
      for (let i = Math.max(0, Math.ceil((l - X[0]) / sx)); i <= Math.min(W - 1, Math.floor((r - X[0]) / sx)); i++) {
        const x = X[0] + i * sx, y = Math.abs(x1 - x0) < 1e-9 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
        if (!(top[i] >= y)) top[i] = y;
        if (!(low[i] <= y)) low[i] = y;
      }
    }
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - X[0]) / sx)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx, cx) - X[0]) / sx));
    const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - Y[0]) / sy)), j1 = Math.min(H - 1, Math.floor((Math.max(ay, by, cy) - Y[0]) / sy));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = X[0] + i * sx, y = Y[0] + j * sy, u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const z = u * az + v * bz + (1 - u - v) * cz, k = j * W + i;
      if (!(F[k] >= z)) F[k] = z;
      if (!(B[k] <= z)) B[k] = z;
    }
  }
  // 輪廓外面沿用最近的邊緣，查詢時就不會突然掉到 0
  let i0 = 0, i1 = W - 1;
  while (Number.isNaN(top[i0])) i0++;
  while (Number.isNaN(top[i1])) i1--;
  for (let i = 0; i < W; i++) { const k = Math.max(i0, Math.min(i1, i)); top[i] = top[k]; low[i] = low[k]; }
  for (const G of [F, B]) {
    for (let i = i0; i <= i1; i++) {
      let a = -1, z = -1;
      for (let j = 0; j < H; j++) if (!Number.isNaN(G[j * W + i])) { if (a < 0) a = j; z = j; }
      for (let j = 0; j < H; j++) if (Number.isNaN(G[j * W + i])) G[j * W + i] = a < 0 ? 0 : G[Math.max(a, Math.min(z, j)) * W + i] || 0;
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i < i0 || i > i1) G[j * W + i] = G[j * W + (i < i0 ? i0 : i1)];
  }
  // 平均模糊（橫、直各三次）
  const blur = (G, w, h) => {
    let S = G;
    for (let t = 0; t < 3; t++) for (const [n, m, a, b] of [[w, h, 1, w], [h, w, w, 1]]) {
      if (n < 2) continue;
      const O = new Float32Array(S.length);
      for (let q = 0; q < m; q++) {
        const g = (k) => S[q * b + Math.max(0, Math.min(n - 1, k)) * a];
        let sum = 0;
        for (let k = -soft; k <= soft; k++) sum += g(k);
        for (let k = 0; k < n; k++) { O[q * b + k * a] = sum / (2 * soft + 1); sum += g(k + soft + 1) - g(k - soft); }
      }
      S = O;
    }
    return S;
  };
  const Fs = soft ? blur(F, W, H) : F, Bs = soft ? blur(B, W, H) : B;
  if (soft) { top = blur(top, W, 1); low = blur(low, W, 1); }
  const cell = (v, n) => { const c = Math.max(0, Math.min(n - 1.001, v)), i = Math.floor(c); return [i, c - i]; };
  return {
    // 這個 x 的下緣與上緣
    span: (x) => { const [i, f] = cell((x - X[0]) / sx, W); return [mix(low[i], low[i + 1], f), mix(top[i], top[i + 1], f)]; },
    z: (x, y, front) => {
      const G = front ? Fs : Bs, [i, f] = cell((x - X[0]) / sx, W), [j, g] = cell((y - Y[0]) / sy, H), k = j * W + i;
      return mix(mix(G[k], G[k + 1], f), mix(G[k + W], G[k + W + 1], f), g);
    },
  };
}

// ---------- 版型 → 新外形 ----------
let fit = null;
export function rayFit() {
  if (fit) return fit;
  const was = relief(formTriangles(), 6), now = relief([raySurface().pos]);
  // 新表面在 (x, y) 的法線
  const normal = (x, y, front = true) => {
    const e = 0.03, k = front ? 1 : -1;
    return new THREE.Vector3((now.z(x - e, y, front) - now.z(x + e, y, front)) * k, (now.z(x, y - e, front) - now.z(x, y + e, front)) * k, 2 * e * k).normalize();
  };
  // 上下範圍依新的輪廓拉伸
  const height = (x, y) => { const a = was.span(x), c = now.span(x); return y > a[1] ? y - a[1] + c[1] : y < a[0] ? y - a[0] + c[0] : c[0] + ((y - a[0]) / (a[1] - a[0] || 1)) * (c[1] - c[0]); };
  // 任意一點：表面外的部分離表面的距離維持不變，表面內的部分依厚度等比縮放
  const move = (p) => {
    const front = p.z >= 0, k = front ? 1 : -1, y = height(p.x, p.y), d = p.z * k;
    const w = Math.max(0.02, was.z(p.x, p.y, front) * k), n = Math.max(0.02, now.z(p.x, y, front) * k);
    return p.set(p.x, y, (d < w ? (d * n) / w : d - w + n) * k);
  };
  return (fit = { was, now, normal, height, move });
}
