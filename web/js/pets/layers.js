// 穿著的層次：衣服、項鍊在最裡面，短披風蓋在外面，斜背包和側邊掛件在最外面。
// 裡層換了，外層就依裡層的實際外形往外讓開：
//   披風：蓋過裡面的項鍊和身上突出的部位（傘緣、葉領），順著往下垂，不會被穿破
//   背包：背帶逐點貼在衣服外面，包包整顆往外移，不變形
// 做法：以身體中心的垂直軸為準，記下裡層在每個方向、每個高度最外面的半徑，外層比它近就往外推。
import * as THREE from 'three';

const CAPES = new Set(['rabbit_star_cape', 'dragon_cape']);
const BAGS = new Set(['dragon_bag', 'sprout_acorn_bag', 'snail_mail_bag', 'soda_bubble_tank', 'chart_star_map', 'bakery_croissant_case', 'moon_repair_clamp', 'dew_side_bottles', 'radio_tentacle_mic']);
export const layerOf = (def) => (BAGS.has(def.id) ? 2 : CAPES.has(def.id) ? 1 : 0);

const WEAR = new Set(['clothes', 'neckwaist']);
// 分層穿、碰在一起也不必互相替換的兩件
export function stacks(a, b) {
  const [lo, hi] = layerOf(a) <= layerOf(b) ? [a, b] : [b, a], l = layerOf(lo), h = layerOf(hi);
  if (l === h) return false;
  if (h === 2) return l === 1 || WEAR.has(lo.cat);
  return lo.cat === 'neckwaist';
}

const NT = 96, NY = 130, DY = 0.014, STEP = 0.011, TAU = Math.PI * 2;
const col = (t) => (((Math.round((t / TAU) * NT) % NT) + NT) % NT), row = (y) => Math.round(y / DY) + (NY >> 1);
const turn = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

// 物件表面的取樣點（掛載點座標，原點移到身體中心）
function sample(objs, inv, C, put) {
  for (const obj of objs) obj.traverse((o) => {
    const pos = o.isMesh && o.geometry?.attributes?.position; if (!pos) return;
    const ix = o.geometry.index, n = ix ? ix.count : pos.count, at = (v, i) => v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(_m).sub(C);
    for (let j = 0; j < (o.isInstancedMesh ? o.count : 1); j++) {
      _m.multiplyMatrices(inv, o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(j, _i); _m.multiply(_i); }
      for (let t = 0; t + 2 < n; t += 3) {
        at(_a, t); at(_b, t + 1); at(_c, t + 2);
        const k = Math.max(1, Math.min(30, Math.ceil(Math.max(_a.distanceTo(_b), _b.distanceTo(_c), _c.distanceTo(_a)) / STEP)));
        for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) {
          const p = u / k, q = v / k, w = 1 - p - q;
          put(_a.x * w + _b.x * p + _c.x * q, _a.y * w + _b.y * p + _c.y * q, _a.z * w + _b.z * p + _c.z * q);
        }
      }
    }
  });
}
function radii(objs, inv, C, pick, empty) {
  const F = new Float32Array(NT * NY).fill(empty);
  sample(objs, inv, C, (x, y, z) => { const j = row(y); if (j < 0 || j >= NY) return; const k = j * NT + col(Math.atan2(x, z)); F[k] = pick(F[k], Math.hypot(x, z)); });
  return F;
}
const each = (F, dt, dy, f) => { const O = new Float32Array(F.length); for (let j = 0; j < NY; j++) for (let i = 0; i < NT; i++) { let s = f.init; for (let b = -dy; b <= dy; b++) { const y = j + b; if (y < 0 || y >= NY) continue; for (let a = -dt; a <= dt; a++) s = f.add(s, F[y * NT + ((i + a + NT) % NT)]); } O[j * NT + i] = f.end ? f.end(s, (2 * dt + 1) * (2 * dy + 1)) : s; } return O; };
const MAX = { init: 0, add: Math.max }, MIN = { init: Infinity, add: Math.min }, AVG = { init: 0, add: (s, v) => s + v, end: (s, n) => s / n };
const lerpAt = (F, x, y, z) => {
  const u = (((Math.atan2(x, z) / TAU) * NT) % NT + NT) % NT, v = Math.max(0, Math.min(NY - 1.001, y / DY + (NY >> 1))), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, g = (a, b) => F[(j + b) * NT + ((i + a) % NT)];
  return (g(0, 0) * (1 - p) + g(1, 0) * p) * (1 - q) + (g(0, 1) * (1 - p) + g(1, 1) * p) * q;
};

// 讓 obj（已掛在 mount 上）蓋到 under 的外面
export function layOver(def, obj, a, mount, under) {
  const L = layerOf(def); if (!L || !mount) return;
  const list = [...under];
  for (const n of (L === 1 ? a.fit.under : a.fit.bagUnder) || []) if (a.parts?.[n]) list.push(a.parts[n]);
  if (!list.length) return;
  mount.updateWorldMatrix(true, true); for (const o of list) o.updateWorldMatrix(true, true);
  const inv = mount.matrixWorld.clone().invert(), C = a.C, v = new THREE.Vector3(), M = new THREE.Matrix4();
  const out = radii(list, inv, C, Math.max, 0);
  // 依位移場 S 移動一個網格的每個頂點
  const bend = (mesh, S, W = null) => { // W：繞著身體轉的角度
    M.multiplyMatrices(inv, mesh.matrixWorld); const back = M.clone().invert(), g = (mesh.geometry = mesh.geometry.clone()), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M).sub(C); const s = S(v.x, v.y, v.z), r = Math.hypot(v.x, v.z), t = Math.atan2(v.x, v.z) + (W ? W(v.x, v.y, v.z) : 0);
      v.x = Math.sin(t) * (r + s); v.z = Math.cos(t) * (r + s); v.add(C).applyMatrix4(back); P.setXYZ(i, v.x, v.y, v.z);
    }
    P.needsUpdate = true; g.computeVertexNormals(); g.boundingBox = g.boundingSphere = null;
  };
  const slide = (o, dx, dz) => { // 整件平移（掛載點座標）
    v.set(dx, 0, dz).transformDirection(mount.matrixWorld).multiplyScalar(Math.hypot(dx, dz)); // 掛載點沒有縮放
    const p = o.parent; p.updateWorldMatrix(true, false); o.position.add(v.transformDirection(p.matrixWorld.clone().invert()).multiplyScalar(Math.hypot(dx, dz) / (p.getWorldScale(_a).x / mount.getWorldScale(_b).x))); o.updateMatrixWorld(true);
  };
  const box = (o) => { const b = new THREE.Box3(); sample([o], inv, C, (x, y, z) => b.expandByPoint(v.set(x, y, z))); return b; };

  if (L === 1) {
    const mine = radii([obj], inv, C, Math.min, Infinity), near = each(mine, 1, 1, MIN), top = each(out, 2, 1, MAX), S = new Float32Array(NT * NY);
    for (let i = 0; i < NT; i++) { let s = 0; for (let j = NY - 1; j >= 0; j--) { const k = j * NT + i; if (near[k] < Infinity && top[k]) s = Math.max(s, Math.min(0.13, top[k] + 0.02 - near[k])); S[k] = s; } } // 布料往下垂：下面不會比上面更貼
    // 整塊布要用同一個位移，邊緣才不會皺；沒有布的方向沿用旁邊的值
    const F = each(each(S, 2, 2, MAX), 2, 2, AVG), items = []; obj.traverse((o) => o.isMesh && items.push(o));
    for (const o of items) {
      const b = box(o), c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
      if (Math.max(size.x, size.y, size.z) < 0.13) { const s = lerpAt(F, c.x, c.y, c.z), r = Math.hypot(c.x, c.z) || 1; if (s > 1e-4) slide(o, (c.x / r) * s, (c.z / r) * s); } else bend(o, (x, y, z) => lerpAt(F, x, y, z));
    }
    return;
  }
  const near = each(out, 2, 1, MAX), kids = [...obj.children], rigid = [], soft = [];
  for (const o of kids) { const b = box(o); if (b.isEmpty()) continue; const s = b.getSize(new THREE.Vector3()); (o.isMesh && Math.max(s.x, s.y, s.z) > 0.16 ? soft : rigid).push({ o, b, c: b.getCenter(new THREE.Vector3()) }); }
  const far = {};
  for (const side of [-1, 1]) { // 同一側的小零件一起往外移同樣的距離
    const g = rigid.filter((q) => (q.c.x < 0 ? -1 : 1) === side); if (!g.length) continue;
    const big = g.reduce((p, q) => (q.b.getSize(_a).length() > p.b.getSize(_b).length() ? q : p)), r = Math.hypot(big.c.x, big.c.z) || 1, dx = big.c.x / r, dz = big.c.z / r, pen = []; let s = 0;
    // 披風是斜的：包包順著斜面往外傾，整面貼著，不會只有底部碰到
    const m = (y) => near[Math.max(0, Math.min(NY - 1, row(y))) * NT + col(Math.atan2(dx, dz))], y1 = big.b.max.y, y0 = big.b.min.y, hi = [0.02, 0.05, 0.08, 0.11].map((d) => [y1 - d, m(y1 - d)]).find((q) => q[1]), lo = [0.02, 0.05, 0.08, 0.11].map((d) => [y0 + d, m(y0 + d)]).find((q) => q[1]);
    if (hi && lo && hi[0] - lo[0] > 0.04) {
      const ang = Math.min(0.5, Math.max(0, Math.atan2(lo[1] - hi[1], hi[0] - lo[0]) * 0.85)), W = mount.matrixWorld;
      const T = W.clone().multiply(new THREE.Matrix4().makeTranslation(big.c.x + C.x, big.c.y + C.y, big.c.z + C.z)).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(-dz, 0, dx), ang)).multiply(new THREE.Matrix4().makeTranslation(-big.c.x - C.x, -big.c.y - C.y, -big.c.z - C.z)).multiply(inv);
      if (ang > 0.05) for (const { o } of g) { o.parent.updateWorldMatrix(true, false); o.matrix.copy(o.parent.matrixWorld).invert().multiply(T).multiply(o.matrixWorld).decompose(o.position, o.quaternion, o.scale); o.updateMatrixWorld(true); }
    }
    sample([big.o], inv, C, (x, y, z) => { const j = row(y); if (j < 0 || j >= NY) return; const m = near[j * NT + col(Math.atan2(x, z))]; pen.push(m ? m + 0.006 - Math.hypot(x, z) : -1); });
    s = Math.max(0, Math.min(0.3, pen.sort((p, q) => p - q)[Math.floor(pen.length * 0.93)] ?? 0)); // 包包背後的扣環可以陷進布裡一點，才貼得住
    if (s > 0) for (const q of g) slide(q.o, dx * s, dz * s);
    far[side] = { s, top: big.b.max.y, t: Math.atan2(dx, dz), half: Math.hypot(big.b.max.x - big.b.min.x, big.b.max.z - big.b.min.z) / 2 };
  }
  const plain = radii(list.filter((o) => !CAPES.has(o.name.slice(4))), inv, C, Math.max, 0);
  for (const { o, b } of soft) {
    const ring = b.min.x < -0.1 && b.max.x > 0.1; // 整圈的腰帶繫在披風裡面、衣服外面，只有包包和瓶子露在披風外
    const mine = each(radii([o], inv, C, Math.min, Infinity), 1, 1, MIN), top = each(ring ? plain : out, 1, 3, MAX), S = new Float32Array(NT * NY);
    for (let k = 0; k < S.length; k++) if (mine[k] < Infinity && top[k]) S[k] = Math.max(0, top[k] + 0.008 - mine[k]);
    const F = each(each(S, 1, 1, MAX), 1, 1, AVG);
    if (ring) { bend(o, (x, y, z) => lerpAt(F, x, y, z)); continue; }
    const hold = (x, y, z) => { const q = far[x < 0 ? -1 : 1]; if (!q?.s) return 0; const d = turn(Math.atan2(x, z) - q.t); return Math.abs(d) < 0.75 ? Math.max(0, Math.min(1, 1 - (y - q.top) / 0.16)) : 0; };
    bend(o, (x, y, z) => Math.max(lerpAt(F, x, y, z), (far[x < 0 ? -1 : 1]?.s || 0) * hold(x, y, z)), (x, y, z) => { // 背帶尾端跟著包包往外，並往包包兩側收，不會和包包分開
      const k = hold(x, y, z); if (!k) return 0; const q = far[x < 0 ? -1 : 1], d = turn(Math.atan2(x, z) - q.t), w = (q.half * 0.8) / (Math.hypot(x, z) + q.s); return Math.abs(d) > w ? -Math.sign(d) * (Math.abs(d) - w) * k : 0;
    });
  }
}
