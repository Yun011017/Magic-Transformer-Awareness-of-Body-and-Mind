// 列印用的外形調整（只影響列印平台，網頁上的角色不變）。輸入、輸出都是網頁模型座標（Y 軸朝上）。
//   貝貝、浮光魟：戴泡泡頭罩時改成罩住整隻的玻璃罩（jar.js）
//   貝貝：上蓋往後打開、身體坐進殼裡，珍珠和配件移到殼的內側，不會穿過貝殼
import { nightcap } from './nightcap.js';
import { takeJar, putJar } from './jar.js';

const bbox = (list) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const P of list) for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; } return { lo, hi }; };
const each = (P, f) => { for (let i = 0; i < P.length; i += 3) { const q = f(P[i], P[i + 1], P[i + 2]); P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2]; } };

// wall：列印時的殼厚（佔總高的比例）；殼的厚度往內側長
export function reshape(input, wall = 0.015) {
  const parts = input.parts.map((p) => ({ ...p, P: Float32Array.from(p.P) }));
  const out = { ...input, parts, shaped: true };
  const jar = takeJar(out); // 貝貝、浮光魟的泡泡頭罩：最後換成罩住整隻的玻璃罩
  if (input.petId === 'beibei') shell(out, jar ? wall * 1.15 : wall);
  nightcap(out, wall * 1.5);
  if (jar) putJar(out, jar, wall / 1.2);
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
  const core = bbox([body.P]), mid = core.lo.map((v, k) => (v + core.hi[k]) / 2), INNER = T * 1.15, worn = new Map(), own0 = moving.filter((p) => p.own === 'body');
  for (const p of moving) if (p.own !== 'body') worn.set(p.own, [...(worn.get(p.own) || []), p]);
  for (const [own, g] of worn) {
    const b = bbox(g.map((p) => p.P)), wrap = !/umbrella|awning/.test(own) && mid.every((v, k) => b.lo[k] < v && b.hi[k] > v);
    if (/umbrella/.test(own)) {
      // 雨傘：傘面整個抬到上蓋和耳朵上方，傘柄往上接長，不會壓在頭上
      const boxes = new Map(g.map((p) => [p, bbox([p.P])])), pole = g.find((p) => { const q = boxes.get(p); return q.hi[1] - q.lo[1] > 0.25 && q.hi[0] - q.lo[0] < 0.1 && q.hi[2] - q.lo[2] < 0.1; });
      const top = bbox([...on('shell_lid'), ...own0].map((p) => p.P)).hi[1], rest = bbox(g.filter((p) => p !== pole).map((p) => p.P)).lo[1], up = Math.max(0, top + INNER - rest), q = pole && boxes.get(pole);
      for (const p of g) each(p.P, (x, y, z) => [x, p === pole && y < (q.lo[1] + q.hi[1]) / 2 ? y : y + up, z]);
      continue;
    }
    if (!wrap) {
      let lid = 0, low = 0;
      for (const p of g) each(p.P, (x, y, z) => { const q = toLid(open, x, y, z), s = scallop(q[0], q[2]); if (q[2] > 0 && s.v < 1.1) lid = Math.max(lid, q[1] + s.h + INNER); return [x, y, z]; });
      for (const p of g) each(p.P, (x, y, z) => { const q = toLid(open, x, y, z); return fromLid(open, q[0], q[1] - lid, q[2]); });
      for (const p of g) each(p.P, (x, y, z) => { const s = floor(x, z); if (s.v < 1) low = Math.max(low, s.y + SKIN - y); return [x, y, z]; });
      if (low > 0) for (const p of g) each(p.P, (x, y, z) => [x, y + low, z]);
      continue;
    }
    const fit = (x, y, z) => {
      const q = toLid(open, x, y, z); let s = scallop(q[0], q[2]);
      if (q[2] > 0 && s.v < 1.06 && q[1] > -s.h - INNER) [x, y, z] = fromLid(open, q[0], -s.h - INNER, q[2]);
      s = floor(x, z);
      if (y < s.y + 0.12 && s.v > 0.95) { const k = 0.95 / s.v; x = BOTTOM[0] + (x - BOTTOM[0]) * k; z = BOTTOM[2] + (z - BOTTOM[2]) * k; s = floor(x, z); }
      if (y < s.y + SKIN) y = s.y + SKIN;
      return [x, y, z];
    };
    for (const p of g) {
      // 扣飾、星星這類小零件整顆跟著移，不壓扁；大片的布和帶子才逐點貼平
      const b = bbox([p.P]), c = b.lo.map((v, k) => (v + b.hi[k]) / 2);
      if (Math.hypot(...b.hi.map((v, k) => v - b.lo[k])) < 0.16) { const q = fit(...c); each(p.P, (x, y, z) => [x + q[0] - c[0], y + q[1] - c[1], z + q[2] - c[2]]); } else each(p.P, fit);
    }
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
