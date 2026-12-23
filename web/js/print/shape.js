// 列印用的外形調整（只影響列印平台，網頁上的角色不變）。輸入、輸出都是網頁模型座標（Y 軸朝上）。
//   貝貝：上蓋往後打開、身體坐進殼裡，珍珠和配件移到殼的內側，不會穿過貝殼
//   浮光魟：依六視圖重建成有厚度、邊緣圓潤的菱形身體，配件沿新的外形重新貼上
import { flatness } from './geom.js';
import { nightcap } from './nightcap.js';

const bbox = (list) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const P of list) for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; } return { lo, hi }; };
const each = (P, f) => { for (let i = 0; i < P.length; i += 3) { const q = f(P[i], P[i + 1], P[i + 2]); P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2]; } };
const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
const mix = (a, b, t) => a + (b - a) * t;
const table = (T, x) => { for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const [a, b] = [T[i - 1], T[i]]; return mix(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1)); } return T[T.length - 1][1]; };

// wall：列印時的殼厚（佔總高的比例）；殼的厚度往內側長
export function reshape(input, wall = 0.015) {
  const parts = input.parts.map((p) => ({ ...p, P: Float32Array.from(p.P) }));
  const out = { ...input, parts, shaped: true };
  if (input.petId === 'beibei') shell(out, wall);
  if (input.petId === 'ray') ray(out);
  nightcap(out, wall * 1.5);
  return out;
}

// ---------- 貝貝 ----------
const SR = 0.95, BOTTOM = [0, 0.02, -0.52], LID = [0, 0.05, -0.54], OPEN = 1.32, SPAN = Math.PI * 0.95;
// 扇貝在自己座標裡的高度與相對半徑（v = 1 是貝殼邊緣）
function scallop(x, z) {
  const u = Math.max(-SPAN / 2, Math.min(SPAN / 2, Math.atan2(x, z))), rr = SR * (0.9 + 0.1 * Math.cos(u * 2)), v = Math.hypot(x, z) / rr;
  return { u, rr, v, h: 0.17 * SR * v * v + 0.045 * SR * Math.abs(Math.sin((u / SPAN + 0.5) * 11 * Math.PI)) * v };
}
function shell(input, wall) {
  const { parts } = input, on = (k) => parts.filter((p) => p.on === k), body = parts.find((p) => p.name === 'body' && p.own === 'body');
  const moving = on('motion'), lid = on('shell_lid'), bottom = on('shell_bottom');
  const floor = (x, z) => { const s = scallop(x - BOTTOM[0], z - BOTTOM[2]); return { ...s, y: BOTTOM[1] + s.h }; };
  const all = bbox(parts.map((p) => p.P)), T = wall * (all.hi[1] - all.lo[1]), SKIN = T * 0.55; // T：殼的厚度；貼在殼內側時沉進一半

  // 1. 身體往下坐，碰到下殼
  let drop = 1; each(body.P, (x, y, z) => { drop = Math.min(drop, y - floor(x, z).y); return [x, y, z]; });
  for (const p of moving) each(p.P, (x, y, z) => [x, y - drop + T * 0.45, z]);

  // 2. 上蓋往後開，直到身體（含耳朵、寶石）離上蓋有一點距離
  const toLid = (a, x, y, z) => { const c = Math.cos(a), s = Math.sin(a); y -= LID[1]; z -= LID[2]; return [x, y * c - z * s, y * s + z * c]; };
  const fromLid = (a, x, y, z) => { const c = Math.cos(a), s = Math.sin(a); return [x, y * c + z * s + LID[1], -y * s + z * c + LID[2]]; };
  const over = (a, P) => { let m = -1; for (let i = 0; i < P.length; i += 3) { const q = toLid(a, P[i], P[i + 1], P[i + 2]), s = scallop(q[0], q[2]); if (q[2] > 0 && s.v < 1.06) m = Math.max(m, q[1] + s.h); } return m; };
  let open = OPEN; const own = moving.filter((p) => p.own === 'body');
  while (open < OPEN + 0.6 && own.some((p) => over(open, p.P) > -T * 0.6)) open += 0.02;
  for (const p of lid) each(p.P, (x, y, z) => fromLid(open, ...toLid(OPEN, x, y, z)));

  // 3. 穿在身上的配件不穿過殼：衣服、圍裙順著殼的內側貼平；髮夾、包包、雨傘這類有固定形狀的整件往內移，不壓扁
  const core = bbox([body.P]), mid = core.lo.map((v, k) => (v + core.hi[k]) / 2), INNER = T * 1.15, worn = new Map();
  for (const p of moving) if (p.own !== 'body') worn.set(p.own, [...(worn.get(p.own) || []), p]);
  for (const [own, g] of worn) {
    const b = bbox(g.map((p) => p.P)), wrap = !/umbrella|awning/.test(own) && mid.every((v, k) => b.lo[k] < v && b.hi[k] > v);
    if (!wrap) {
      let lid = 0, low = 0;
      for (const p of g) each(p.P, (x, y, z) => { const q = toLid(open, x, y, z), s = scallop(q[0], q[2]); if (q[2] > 0 && s.v < 1.1) lid = Math.max(lid, q[1] + s.h + INNER); return [x, y, z]; });
      for (const p of g) each(p.P, (x, y, z) => { const q = toLid(open, x, y, z); return fromLid(open, q[0], q[1] - lid, q[2]); });
      for (const p of g) each(p.P, (x, y, z) => { const s = floor(x, z); if (s.v < 1) low = Math.max(low, s.y + SKIN - y); return [x, y, z]; });
      if (low > 0) for (const p of g) each(p.P, (x, y, z) => [x, y + low, z]);
      continue;
    }
    for (const p of g) each(p.P, (x, y, z) => {
      const q = toLid(open, x, y, z); let s = scallop(q[0], q[2]);
      if (q[2] > 0 && s.v < 1.06 && q[1] > -s.h - INNER) [x, y, z] = fromLid(open, q[0], -s.h - INNER, q[2]);
      s = floor(x, z);
      if (y < s.y + 0.12 && s.v > 0.95) { const k = 0.95 / s.v; x = BOTTOM[0] + (x - BOTTOM[0]) * k; z = BOTTOM[2] + (z - BOTTOM[2]) * k; s = floor(x, z); }
      if (y < s.y + SKIN) y = s.y + SKIN;
      return [x, y, z];
    });
  }

  // 4. 珍珠放在下殼裡面，貼著殼面
  for (const p of parts) if (p.name === 'pearl') settle([p], 'in');

  // 5. 掛在貝殼上的配件：放在殼內的整件移進來，掛在外緣的整件貼在外側
  const groups = new Map(); for (const p of bottom) if (p.own !== 'body') groups.set(p.own, [...(groups.get(p.own) || []), p]);
  for (const [, g] of groups) {
    const b = bbox(g.map((p) => p.P)), c = floor((b.lo[0] + b.hi[0]) / 2, (b.lo[2] + b.hi[2]) / 2);
    settle(g, c.v < 1.0 || b.hi[1] - c.y > 0.12 ? 'in' : 'out');
  }
  function settle(g, side) {
    const b = bbox(g.map((p) => p.P)), c = [(b.lo[0] + b.hi[0]) / 2, (b.lo[2] + b.hi[2]) / 2], d = [c[0] - BOTTOM[0], c[1] - BOTTOM[2]], l = Math.hypot(...d) || 1; d[0] /= l; d[1] /= l;
    let far = -1, near = 9; for (const p of g) each(p.P, (x, y, z) => { const s = floor(x, z); far = Math.max(far, s.v * s.rr - s.rr); near = Math.min(near, (s.v - 1) * s.rr); return [x, y, z]; });
    const k = side === 'in' ? -Math.max(0, far + 0.05) : Math.max(0, -near - T * 0.5);
    for (const p of g) each(p.P, (x, y, z) => [x + d[0] * k, y, z + d[1] * k]);
    if (side !== 'in') return;
    let low = 9; for (const p of g) each(p.P, (x, y, z) => { low = Math.min(low, y - floor(x, z).y); return [x, y, z]; });
    for (const p of g) each(p.P, (x, y, z) => [x, y - low + T * 0.45, z]);
  }

  // 6. 上下殼之間的鉸鏈：補起中間的縫，兩片才接得牢
  const base = parts.find((p) => p.name === 'shell_bottom'), col = base.C.slice(0, 3), P = [], C = [];
  const ring = (x, r) => Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return [x, 0.04 + Math.abs(x) * 0.09 + Math.cos(a) * r, -0.535 + Math.abs(x) * 0.05 + Math.sin(a) * r]; });
  const xs = [-0.52, -0.44, -0.22, 0, 0.22, 0.44, 0.52], rs = [0.012, 0.03, 0.038, 0.042, 0.038, 0.03, 0.012], R = xs.map((x, i) => ring(x, rs[i]));
  const tri = (a, b, c) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(...col); };
  for (let i = 0; i + 1 < R.length; i++) for (let k = 0; k < 10; k++) { const n = (k + 1) % 10; tri(R[i][k], R[i + 1][k], R[i + 1][n]); tri(R[i][k], R[i + 1][n], R[i][n]); }
  for (let k = 1; k + 1 < 10; k++) { tri(R[0][0], R[0][k], R[0][k + 1]); tri(R.at(-1)[0], R.at(-1)[k + 1], R.at(-1)[k]); }
  parts.push({ key: 'body/hinge', name: 'hinge', own: 'body', on: '', bead: false, clear: false, P: Float32Array.from(P), C: Float32Array.from(C) });
}

// ---------- 浮光魟 ----------
// 依六視圖量出來的比例：寬 1.72、身高 0.82、前後 0.97；中心在原點，Y 朝上、臉朝 +Z
const TIP = 0.86, APEX = [0, 0.4, 0.02], BELLY = [0, -0.43, 0.03], EDGE = 0.04;
const PLAN_F = [[0, 0.44], [0.09, 0.415], [0.186, 0.36], [0.3, 0.285], [0.44, 0.2], [0.62, 0.135], [0.76, 0.088], [0.83, 0.052], [TIP, 0]]; // 俯視圖前緣 x→z
const PLAN_B = [[0, 0.53], [0.1, 0.49], [0.275, 0.385], [0.45, 0.245], [0.62, 0.17], [0.76, 0.1], [0.83, 0.058], [TIP, 0]]; // 後緣
const TOP_WING = [[0, 1], [0.144, 0.955], [0.3, 0.79], [0.52, 0.55], [0.675, 0.4], [0.84, 0.25], [1, 0.0]], TOP_NOSE = [[0, 1], [0.18, 0.92], [0.37, 0.76], [0.64, 0.47], [0.84, 0.23], [1, 0]];
const LOW_WING = [[0, 1], [0.156, 0.97], [0.3, 0.8], [0.465, 0.55], [0.785, 0.24], [1, 0]], LOW_NOSE = [[0, 1], [0.2, 0.92], [0.4, 0.77], [0.7, 0.42], [1, 0]];
const SPLITLINE = [[0, -0.165], [0.12, -0.2], [0.25, -0.245], [0.49, -0.175], [TIP, -0.13]]; // 背面和腹部兩色的交界 x→y，從正面看是鋸齒形

function rayMesh(colTop, colBelly) {
  const N = 32, S = [0.16, 0.34, 0.54, 0.74, 0.9], P = [], C = [];
  // 輪廓上的點：用角度取樣，翼尖和鼻尖都剛好有點
  const rim = Array.from({ length: N }, (_, i) => {
    const q = i / N * 4, side = Math.floor(q), f = q - side, x = side % 2 ? TIP * Math.cos(f * Math.PI / 2) ** 1.25 : TIP * Math.sin(f * Math.PI / 2) ** 1.25;
    const sx = side < 2 ? 1 : -1, front = side === 0 || side === 3, z = table(front ? PLAN_F : PLAN_B, x) * (front ? 1 : -1), w = x / TIP;
    const y = (front ? mix(-0.105, -0.115, w) : mix(-0.07, -0.115, w)) + 0.02 * Math.sin(w * Math.PI);
    return { p: [x * sx, y, z], w: Math.min(1, (Math.abs(x) / (Math.abs(x) + Math.abs(z) * 1.1 + 1e-6)) ** 1.6), l: Math.hypot(x, z) };
  });
  const level = (s, up) => rim.map(({ p, w }) => {
    const O = up ? APEX : BELLY, h = mix(table(up ? TOP_NOSE : LOW_NOSE, s), table(up ? TOP_WING : LOW_WING, s), w), edge = p[1] + (up ? 1 : -1) * EDGE;
    return [mix(O[0], p[0], s), edge + (O[1] - edge) * h, mix(O[2], p[2], s)];
  });
  // 邊緣收成圓弧：上下各留 EDGE 的厚度，中間往外鼓
  const lip = (deg) => { const a = deg * Math.PI / 180, out = (Math.cos(a) - 0.75) * EDGE; return rim.map(({ p, l }) => [p[0] * (1 + out / l), p[1] + Math.sin(a) * EDGE, p[2] * (1 + out / l)]); };
  // 腹部第一圈剛好落在兩色交界上，顏色就不用切在半個面裡
  const seam = rim.map((_, i) => { let lo = 0.3, hi = 0.985; const y = (s) => { const q = level(s, false)[i]; return q[1] - table(SPLITLINE, Math.abs(q[0])); }; if (y(hi) < 0) return hi; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (y(m) > 0) hi = m; else lo = m; } return hi; });
  const under = (k) => rim.map((_, i) => level(seam[i] * k, false)[i]);
  const rings = [...S.map((s) => level(s, true)), ...[62, 32, 0, -32, -62].map(lip), ...[1, 0.8, 0.58, 0.36, 0.17].map(under)], SEAM = S.length + 5;
  const tri = (a, b, c, k) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(...k); }, top = [...APEX], low = [...BELLY], last = rings.at(-1);
  for (let i = 0; i < N; i++) { const n = (i + 1) % N; tri(top, rings[0][i], rings[0][n], colTop); tri(low, last[n], last[i], colBelly); }
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < N; i++) {
    const n = (i + 1) % N, [a, b] = [rings[r], rings[r + 1]], c = r < SEAM ? colTop : colBelly;
    if ((i + r) % 2) { tri(a[i], b[i], b[n], c); tri(a[i], b[n], a[n], c); } else { tri(a[i], b[i], a[n], c); tri(a[n], b[i], b[n], c); }
  }
  return { P: Float32Array.from(P), C: Float32Array.from(C) };
}

// 從正面看的高度圖：每個 (x, y) 對應前、後表面的 z，以及每個 x 的上下緣。soft 會抹平突然的高低差，布料照著移動才不會起皺
function relief(list, box, soft = 0) {
  const W = 260, H = 200, F = new Float32Array(W * H).fill(NaN), B = new Float32Array(W * H).fill(NaN), { lo, hi } = box, sx = (hi[0] - lo[0]) / (W - 1), sy = (hi[1] - lo[1]) / (H - 1);
  let top = new Float32Array(W).fill(NaN), low = new Float32Array(W).fill(NaN);
  for (const P of list) for (let t = 0; t < P.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.subarray(t, t + 9);
    // 上下緣直接沿著邊算，不受格子大小影響
    for (const [x0, y0, x1, y1] of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]]) {
      const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0];
      for (let i = Math.max(0, Math.ceil((l - lo[0]) / sx)); i <= Math.min(W - 1, Math.floor((r - lo[0]) / sx)); i++) { const x = lo[0] + i * sx, y = Math.abs(x1 - x0) < 1e-9 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); if (!(top[i] >= y)) top[i] = y; if (!(low[i] <= y)) low[i] = y; }
    }
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - lo[0]) / sx)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx, cx) - lo[0]) / sx)), j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - lo[1]) / sy)), j1 = Math.min(H - 1, Math.floor((Math.max(ay, by, cy) - lo[1]) / sy));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = lo[0] + i * sx, y = lo[1] + j * sy, u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const z = u * az + v * bz + (1 - u - v) * cz, k = j * W + i; if (!(F[k] >= z)) F[k] = z; if (!(B[k] <= z)) B[k] = z;
    }
  }
  // 輪廓外面沿用最近的邊緣，查詢時就不會突然掉到 0
  let i0 = 0, i1 = W - 1; while (Number.isNaN(top[i0])) i0++; while (Number.isNaN(top[i1])) i1--;
  for (let i = 0; i < W; i++) { const k = Math.max(i0, Math.min(i1, i)); if (i !== k) { top[i] = top[k]; low[i] = low[k]; } }
  for (const G of [F, B]) {
    for (let i = i0; i <= i1; i++) { let a = -1, z = -1; for (let j = 0; j < H; j++) if (!Number.isNaN(G[j * W + i])) { if (a < 0) a = j; z = j; } if (a < 0) { for (let j = 0; j < H; j++) G[j * W + i] = 0; continue; } for (let j = 0; j < H; j++) if (Number.isNaN(G[j * W + i])) G[j * W + i] = G[Math.max(a, Math.min(z, j)) * W + i] || 0; }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i < i0 || i > i1) G[j * W + i] = G[j * W + (i < i0 ? i0 : i1)];
  }
  const blur = (G, w, h) => { let S = G; for (let t = 0; t < 3; t++) for (const [n, m, a, b] of [[w, h, 1, w], [h, w, w, 1]]) { if (n < 2) continue; const O = new Float32Array(S.length); for (let q = 0; q < m; q++) { let sum = 0; const g = (k) => S[q * b + Math.max(0, Math.min(n - 1, k)) * a]; for (let k = -soft; k <= soft; k++) sum += g(k); for (let k = 0; k < n; k++) { O[q * b + k * a] = sum / (2 * soft + 1); sum += g(k + soft + 1) - g(k - soft); } } S = O; } return S; };
  const Fs = soft ? blur(F, W, H) : F, Bs = soft ? blur(B, W, H) : B; if (soft) { top = blur(top, W, 1); low = blur(low, W, 1); }
  const lin = (v, n) => { const c = Math.max(0, Math.min(n - 1.001, v)), i = Math.floor(c); return [i, c - i]; };
  return {
    span: (x) => { const [i, f] = lin((x - lo[0]) / sx, W); return [mix(low[i], low[i + 1], f), mix(top[i], top[i + 1], f)]; },
    z: (x, y, front) => { const G = front ? Fs : Bs, [i, f] = lin((x - lo[0]) / sx, W), [j, g] = lin((y - lo[1]) / sy, H), k = j * W + i; return mix(mix(G[k], G[k + 1], f), mix(G[k + W], G[k + W + 1], f), g); },
  };
}

// 扁平小件的「正面」方向（最薄的那個軸）；不扁的就當作朝正前或正後
function flatAxis(list, front) {
  const pts = []; for (const P of list) for (let t = 0; t < P.length; t += 9) for (let k = 0; k < 3; k++) pts.push((P[t + k] + P[t + 3 + k] + P[t + 6 + k]) / 3);
  const f = flatness(pts), s = front ? 1 : -1, n = f.axis[2] * s < 0 ? f.axis.map((v) => -v) : f.axis;
  return f.thin < 0.12 && Math.abs(n[2]) > 0.45 ? n : [0, 0, s];
}

function ray(input) {
  const { parts } = input, isBody = (p) => p.own === 'body', old = parts.filter((p) => isBody(p) && /^(body|head_tip|fin_[LR])$/.test(p.name)), ref = parts.find((p) => isBody(p) && p.name === 'body');
  const b = bbox([ref.P]), O = [0, (b.lo[1] + b.hi[1]) / 2, 0], K = (b.hi[1] - b.lo[1]) / 0.72, local = (P) => each(P, (x, y, z) => [(x - O[0]) / K, (y - O[1]) / K, (z - O[2]) / K]), world = (P) => each(P, (x, y, z) => [x * K + O[0], y * K + O[1], z * K + O[2]]);
  for (const p of parts) local(p.P);
  const colTop = rgb('#b7b4f4'), colBelly = rgb('#d3d1f8'), mesh = rayMesh(colTop, colBelly);
  const box = { lo: [-1, -0.6, 0], hi: [1, 0.7, 0] }, was = relief(old.map((p) => p.P), box, 6), now = relief([mesh.P], box); // 舊外形的鰭和身體交界會突然變薄，抹平後再比較

  // 尾巴：沿原本的關節重建，根部粗、往尾端漸細，起點移到肚子下緣
  const DOWN = 0.075, tails = parts.filter((p) => isBody(p) && /^tail(_\d+)?$/.test(p.name)).sort((a, c) => (+a.name.slice(5) || 0) - (+c.name.slice(5) || 0));
  const line = tails.map((p) => { const q = bbox([p.P]); return [0, 1, 2].map((k) => (q.lo[k] + q.hi[k]) / 2); }), gem = parts.find((p) => p.name === 'tail_crystal'), gb = bbox([gem.P]);
  line.unshift([line[0][0], line[0][1] + 0.12, 0]); line.push([(gb.lo[0] + gb.hi[0]) / 2, gb.lo[1] + 0.04, 0]);
  const rad = (t) => table([[0, 0.092], [0.18, 0.07], [0.4, 0.056], [0.7, 0.042], [1, 0.03]], t), oldRad = (t) => 0.045 - 0.024 * t;
  const along = (x, y) => { let best = { d: 9 }; for (let i = 0; i + 1 < line.length; i++) { const [p, q] = [line[i], line[i + 1]], dx = q[0] - p[0], dy = q[1] - p[1], f = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))), cx = p[0] + dx * f, cy = p[1] + dy * f, d = Math.hypot(x - cx, y - cy); if (d < best.d) best = { d, t: (i + f) / (line.length - 1), c: [cx, cy] }; } return best; };

  // 五官：從正前方投影到新的臉上，正面看是圓的，側面看順著斜面
  const slope = (x, y, front = true) => { const e = 0.03, k = front ? 1 : -1, n = [(now.z(x - e, y, front) - now.z(x + e, y, front)) * k, (now.z(x, y - e, front) - now.z(x, y + e, front)) * k, 2 * e * k], l = Math.hypot(...n); return n.map((v) => v / l); };
  const face = (x, y) => 0.21 * Math.sqrt(Math.max(0, 1 - (x / 0.3) ** 2 - (y / 0.36) ** 2)); // 原本身體的正面
  const place = (list, from, to, grow) => { for (const p of list) each(p.P, (x, y, z) => { const u = to[0] + (x - from[0]) * grow, v = to[1] + (y - from[1]) * grow; return [u, v, now.z(u, v, true) + (z - face(x, y)) * 0.9]; }); };
  for (const s of [-1, 1]) {
    place(parts.filter((p) => isBody(p) && p.name === (s < 0 ? 'eye_L' : 'eye_R')), [0.1344 * s, 0.14], [0.172 * s, 0.1], 1.1);
    place(parts.filter((p) => { if (!isBody(p) || !/^blush/.test(p.name)) return false; const q = bbox([p.P]); return (q.lo[0] + q.hi[0]) * s > 0; }), [0.2 * s, 0.04], [0.278 * s, -0.026], 1.1);
  }

  // 小件（別針、星盤、書…）整件移過去並順著新表面轉向，才不會被拉歪；布料、束帶逐點貼上
  const rigid = new Map();
  for (const own of new Set(parts.map((p) => p.own))) {
    if (own === 'body') continue;
    const g = parts.filter((p) => p.own === own && !/^tail/.test(p.on)); if (!g.length) continue;
    const q = bbox(g.map((p) => p.P)), size = q.hi.map((v, k) => v - q.lo[k]), mid = q.hi.map((v, k) => (v + q.lo[k]) / 2);
    if (size[0] > 0.42 || size[1] > 0.5 || (q.lo[2] < -0.05 && q.hi[2] > 0.05 && size[2] > 0.25) || Math.abs(mid[2]) < 0.04) continue;
    const front = mid[2] > 0, a = was.span(mid[0]), c = now.span(mid[0]);
    const y1 = Math.max(c[0], Math.min(c[1], c[0] + (mid[1] - a[0]) / (a[1] - a[0] || 1) * (c[1] - c[0])));
    rigid.set(own, { mid, to: [mid[0], y1, now.z(mid[0], y1, front) + mid[2] - was.z(mid[0], mid[1], front)], n: slope(mid[0], y1, front), from: flatAxis(g.map((p) => p.P), front) });
  }
  const swing = (v, a, n) => { // 把小件原本朝外的方向 a 轉到表面法線 n
    const ax = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], cos = a[0] * n[0] + a[1] * n[1] + a[2] * n[2], k = 1 / (1 + cos), d = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2], cr = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]];
    return [0, 1, 2].map((i) => v[i] * cos + cr[i] + ax[i] * d * k);
  };
  for (const p of parts) {
    const hard = rigid.get(p.own);
    if (hard && !/^tail/.test(p.on)) { each(p.P, (x, y, z) => { const v = swing([x - hard.mid[0], y - hard.mid[1], z - hard.mid[2]], hard.from, hard.n); return [0, 1, 2].map((i) => v[i] + hard.to[i]); }); continue; }
    if (old.includes(p) || (isBody(p) && /^(eye|blush|face)/.test(p.name))) continue;
    if (/^tail/.test(p.on)) {
      if (p.name === 'tail_crystal') { const g = 0.19 / (gb.hi[1] - gb.lo[1]), m = gb.hi.map((v, k) => (v + gb.lo[k]) / 2); each(p.P, (x, y, z) => [m[0] + (x - m[0]) * g, gb.lo[1] - DOWN + (y - gb.lo[1]) * g, z * g]); continue; }
      each(p.P, (x, y, z) => { const q = along(x, y), d = Math.hypot(x - q.c[0], y - q.c[1], z) || 1, g = d < 0.16 ? rad(q.t) - oldRad(q.t) : 0; return [x + (x - q.c[0]) / d * g, y + (y - q.c[1]) / d * g - DOWN, z + z / d * g]; });
      continue;
    }
    if (isBody(p)) { if (p.name === 'crystal') { const q = bbox([p.P]), g = 0.25 / (q.hi[1] - q.lo[1]), z = now.z(0, 0.35, true); each(p.P, (x, y, zz) => [x * g, (y - (q.lo[1] + q.hi[1]) / 2) * g + 0.395, (zz - (q.lo[2] + q.hi[2]) / 2) * g + z]); } continue; }
    // 配件：上下範圍依新的輪廓拉伸，前後依新的厚度往外推，離表面的距離維持不變
    each(p.P, (x, y, z) => {
      const a = was.span(x), c = now.span(x), front = z >= 0, k = front ? 1 : -1;
      const y1 = y > a[1] ? y - a[1] + c[1] : y < a[0] ? y - a[0] + c[0] : c[0] + (y - a[0]) / (a[1] - a[0] || 1) * (c[1] - c[0]);
      const w = Math.max(0.02, was.z(x, y, front) * k), n = Math.max(0.02, now.z(x, y1, front) * k), d = z * k;
      return [x, y1, (d < w ? d * n / w : d - w + n) * k];
    });
  }
  // 換掉舊的身體、鰭和尾巴
  const P = [], C = [], M = 9, tri = (a, c, d) => { P.push(...a, ...c, ...d); for (let i = 0; i < 3; i++) C.push(...colBelly); };
  const pts = Array.from({ length: 17 }, (_, i) => { const q = i / 16 * (line.length - 1), k = Math.min(line.length - 2, Math.floor(q)), f = q - k, g = (j) => line[Math.max(0, Math.min(line.length - 1, j))], cr = (m) => 0.5 * (2 * g(k)[m] + (g(k + 1)[m] - g(k - 1)[m]) * f + (2 * g(k - 1)[m] - 5 * g(k)[m] + 4 * g(k + 1)[m] - g(k + 2)[m]) * f * f + (3 * g(k)[m] - g(k - 1)[m] - 3 * g(k + 1)[m] + g(k + 2)[m]) * f ** 3); return [cr(0), cr(1) - DOWN, 0]; });
  const tube = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(16, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = -(c[1] - a[1]) / l, ny = (c[0] - a[0]) / l, r = rad(i / 16); return Array.from({ length: M }, (_, k) => { const t = (k / M) * Math.PI * 2; return [p[0] + nx * Math.cos(t) * r, p[1] + ny * Math.cos(t) * r, Math.sin(t) * r]; }); });
  for (let i = 0; i < 16; i++) for (let k = 0; k < M; k++) { const n = (k + 1) % M; tri(tube[i][k], tube[i + 1][n], tube[i + 1][k]); tri(tube[i][k], tube[i][n], tube[i + 1][n]); }
  for (let k = 1; k + 1 < M; k++) { tri(tube[0][0], tube[0][k + 1], tube[0][k]); tri(tube[16][0], tube[16][k], tube[16][k + 1]); }
  const drop = new Set([...old, ...tails]);
  input.parts = parts.filter((p) => !drop.has(p));
  input.parts.unshift({ key: 'body/body', name: 'body', own: 'body', on: 'motion', bead: false, clear: false, ...mesh }, { key: 'body/tail', name: 'tail', own: 'body', on: 'tail', bead: false, clear: false, P: Float32Array.from(P), C: Float32Array.from(C) });
  for (const p of input.parts) world(p.P);
}
