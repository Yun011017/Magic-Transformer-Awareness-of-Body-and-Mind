// 低多邊形試做版（只給 pets-lowpoly.html 用；原版 fantasy.js 不動）
// 做法：服裝的造型、配色、單品 ID、掛點與動態全部沿用原版，只把「幾何細分」降低、材質改成平面著色，
// 讓衣片、葉片、鱗片、珍珠都呈現跟角色一樣的切面感，但輪廓仍然圓潤、不尖銳。
//   - 布料／葉片／花瓣：格點約剩三分之一（保留足夠段數讓曲面還能彎、衣襬還能飄）
//   - 珍珠、圓珠：二十面體細分 1（80 面的小寶石珠）
//   - 滾邊、細帶：5 邊形截面；環、圓頂、水滴：段數約減半
//   - 所有材質 flatShading，霧面布料稍微降低粗糙度讓切面看得出明暗
// pets-lowpoly.html 用 import map 把 ./js/pets/fantasy.js 換成這個檔案，其他模組照舊。
// 第三批：九套「華麗加飾版」幻想服飾（每套 A 主服裝＋B、C 配飾＋D 新增配飾，共 36 組單品）
// 所有角色都能穿；表格裡的角色只是推薦搭配。沒有對應部位的角色會改用替代掛點。
//
// 做法：
//   - 主服裝：沿身體表面的柔軟衣片（cloth），有外層與內襯兩層、圓滾邊（pipe）、珍珠排（pearlRow）、刺繡小圖樣
//   - 動態（drape.js）：吊飾、水滴、流蘇用 Dangle；珠鏈用 Chain；飄帶、薄紗、衣襬用 Flutter
//   - 每隻角色的適配資料在下方 FIT3（衣服上下緣、成對部位套環、袖帶、尾飾、替代掛點…）
//
// 單品 build(a) 回傳掛在角色 body 掛載點的群組；要跟著角、翅膀、尾巴動的零件放在 userData.extra，
// 動態物件放在 userData.drape（舞台每一幀更新）。

import * as T0 from 'three';
// ---- 低多邊形化的 THREE 命名空間（只影響本檔建立的幾何與材質）----
const LP = { seg: 0.5, min: 4 };
const cut = (n, k = LP.seg, lo = LP.min) => (n == null ? n : Math.max(lo, Math.round(n * k)));
const flat = (p = {}) => ({ ...p, flatShading: true, roughness: p.roughness == null ? p.roughness : Math.max(0.35, Math.min(0.7, p.roughness * 0.85)) });
const THREE = {
  ...T0,
  IcosahedronGeometry: class extends T0.IcosahedronGeometry { constructor(r, d = 0) { super(r, Math.min(d, 1)); } },
  SphereGeometry: class extends T0.SphereGeometry { constructor(r, w = 32, h = 16, ...rest) { super(r, cut(w, 0.5, 5), cut(h, 0.55, 3), ...rest); } },
  TubeGeometry: class extends T0.TubeGeometry { constructor(path, ts = 64, r = 1, rs = 8, closed = false) { super(path, cut(ts, 0.35, 4), r, Math.max(4, Math.min(5, rs)), closed); } },
  TorusGeometry: class extends T0.TorusGeometry { constructor(r, t, rs = 12, ts = 48, arc) { super(r, t, cut(rs, 0.6, 4), cut(ts, 0.5, 6), arc); } },
  LatheGeometry: class extends T0.LatheGeometry { constructor(pts, seg = 12, ...rest) { super(pts.length > 6 ? pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1) : pts, cut(seg, 0.5, 5), ...rest); } },
  CylinderGeometry: class extends T0.CylinderGeometry { constructor(rt, rb, h, rs = 32, ...rest) { super(rt, rb, h, cut(rs, 0.5, 5), ...rest); } },
  ConeGeometry: class extends T0.ConeGeometry { constructor(r, h, rs = 32, ...rest) { super(r, h, cut(rs, 0.5, 5), ...rest); } },
  CircleGeometry: class extends T0.CircleGeometry { constructor(r, s = 32, ...rest) { super(r, cut(s, 0.5, 5), ...rest); } },
  CapsuleGeometry: class extends T0.CapsuleGeometry { constructor(r, l, cs = 4, rs = 8, ...rest) { super(r, l, Math.min(cs, 2), cut(rs, 0.6, 5), ...rest); } },
  ExtrudeGeometry: class extends T0.ExtrudeGeometry { constructor(s, o = {}) { super(s, { ...o, curveSegments: Math.min(o.curveSegments ?? 12, 5), bevelSegments: Math.min(o.bevelSegments ?? 3, 1) }); } },
  ShapeGeometry: class extends T0.ShapeGeometry { constructor(s, c = 12) { super(s, Math.min(c, 5)); } },
  MeshStandardMaterial: class extends T0.MeshStandardMaterial { constructor(p) { super(flat(p)); } },
  MeshPhysicalMaterial: class extends T0.MeshPhysicalMaterial { constructor(p) { super(flat(p)); } },
};
import { V, lowBall } from '../core.js';
import { Dangle, Chain, Flutter } from '../drape.js';

const PI = Math.PI, TAU = Math.PI * 2;

// ================= 材質 =================
const _mats = {};
const cached = (k, make) => (_mats[k] ||= make());
// 布料：柔和霧面、平滑著色（曲線衣緣才順）
const fabric = (color, side = THREE.FrontSide) => cached(`fab${color}${side}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, side }));
const fabricVC = (side = THREE.FrontSide, glow = null) => cached(`fabvc${side}${glow}`, () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.76, metalness: 0, side, emissive: glow || '#000000', emissiveIntensity: glow ? 0.35 : 0 }));
const soft = (color) => cached(`soft${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide }));
const pearlM = (color = '#f8f1e6') => cached(`pearl${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.26, metalness: 0.12, emissive: '#2a2030', emissiveIntensity: 0.06 }));
const METAL = { silver: '#dcdde8', copper: '#c98250', gold: '#e6c98f', steel: '#b9bfd6' };
const metal = (k = 'silver') => cached(`met${k}`, () => new THREE.MeshStandardMaterial({ color: METAL[k] || k, roughness: 0.3, metalness: 0.62 }));
const crystalM = (color) => cached(`cry${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.08, flatShading: true, transparent: true, opacity: 0.92, emissive: color, emissiveIntensity: 0.22 }));
const glassM = () => cached('glass', () => new THREE.MeshStandardMaterial({ color: '#e6fbff', roughness: 0.04, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.62, emissive: '#bfefff', emissiveIntensity: 0.12 }));
const gauzeM = () => cached('gauze', () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
const leafM = (color) => cached(`leaf${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.66, flatShading: true, side: THREE.DoubleSide }));

// ================= 共用幾何 =================
const _geo = {};
const G = (name) => { const g = new THREE.Group(); g.name = name; return g; };
const add = (parent, obj, x = 0, y = 0, z = 0) => { obj.position.set(x, y, z); parent.add(obj); return obj; };
const ball = (r, material, detail = 2) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, detail), material); m.scale.setScalar(r); return m; };
const pearl = (r, color) => ball(r, pearlM(color), 2);
// 切面寶石（菱形）
function gem(color, size, stretch = 1.3, depth = 0.7) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), crystalM(color));
  m.scale.set(1, stretch, depth);
  return m;
}
// 橢圓寶石＋金屬珠托
function setGem(color, r, metalK = 'silver', oval = 1.3) {
  const o = G('set_gem');
  const st = new THREE.Mesh(new THREE.TorusGeometry(r * 1.08, r * 0.22, 6, 18), metal(metalK));
  st.scale.set(1, oval, 1);
  o.add(st);
  const g = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6, 0, TAU, 0, PI / 2), crystalM(color));
  g.rotation.x = PI / 2;
  g.scale.set(1, oval, 0.6);
  o.add(g);
  return o;
}
// 水滴：上方一個小珠帽（金屬或花萼），往 -y 垂
function teardrop(r, capK = 'silver', color = null) {
  const o = G('drop');
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, y = -t * r * 2.6;
    const w = Math.sin(Math.min(1, t * 1.25) * PI * 0.5) ** 1.4 * r * (t > 0.7 ? Math.max(0, Math.cos((t - 0.7) / 0.3 * PI * 0.5)) ** 0.6 : 1);
    pts.push(new THREE.Vector2(Math.max(0.0005, w), y));
  }
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), color ? crystalM(color) : glassM());
  o.add(m);
  // 圓潤小帽（半球）
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 14, 6, 0, TAU, 0, PI / 2), capK === 'calyx' ? soft('#a9bb98') : metal(capK));
  cap.position.y = -r * 0.12;
  cap.scale.y = 0.75;
  o.add(cap);
  add(o, ball(r * 0.22, capK === 'calyx' ? soft('#a9bb98') : metal(capK), 1), 0, r * 0.05, 0);
  return o;
}
// 沿曲線的圓管（滾邊、細帶、枝條）
function pipe(points, r, material, closed = false, seg = null) {
  if (points.length < 2) return G('empty');
  const curve = new THREE.CatmullRomCurve3(points, closed);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg || Math.max(8, points.length * 3), r, 8, closed), material);
}
// 把折線依間距重新取樣
function resample(points, spacing, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const n = Math.max(2, Math.round(curve.getLength() / spacing));
  return curve.getSpacedPoints(n).slice(0, closed ? n : n + 1);
}
// 一排珍珠（實例化，同一組幾何與材質）
function pearlRow(points, r, spacing = null, color) {
  const pts = spacing ? resample(points, spacing) : points;
  const geo = _geo.pearl ||= new THREE.IcosahedronGeometry(1, 2);
  const m = new THREE.InstancedMesh(geo, pearlM(color), pts.length);
  const mx = new THREE.Matrix4();
  pts.forEach((p, i) => { mx.makeScale(r, r, r).setPosition(p); m.setMatrixAt(i, mx); });
  m.instanceMatrix.needsUpdate = true;
  m.userData.sharedGeo = true;
  return m;
}
// 星點（四角星）、月牙（刺繡與吊牌圖樣）
function sparkle(r, material) {
  const s = new THREE.Shape();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + PI / 2, rr = i % 2 ? r * 0.32 : r; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: r * 0.25, bevelEnabled: false }), material);
}
function crescent(r, material, depth = 0.25) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, PI * 0.2, PI * 1.8, false);
  s.absarc(r * 0.38, 0, r * 0.78, PI * 1.72, PI * 0.28, true);
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: r * depth, bevelEnabled: true, bevelSize: r * 0.06, bevelThickness: r * 0.06, bevelSegments: 1, curveSegments: 10 }), material);
}
// 小葉片／花瓣（有厚度、略微彎曲、尖端圓潤），從原點往 +y 長
function leafShape(len, wid, material, curl = 0.25) {
  const s = new THREE.Shape();
  const w = wid * 0.5;
  s.moveTo(0, 0);
  s.bezierCurveTo(w * 1.1, len * 0.06, w * 1.25, len * 0.62, w * 0.42, len * 0.93);
  s.quadraticCurveTo(0, len * 1.04, -w * 0.42, len * 0.93);
  s.bezierCurveTo(-w * 1.25, len * 0.62, -w * 1.1, len * 0.06, 0, 0);
  const d = Math.min(0.01, wid * 0.1);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: Math.min(0.004, wid * 0.08), bevelThickness: Math.min(0.004, wid * 0.07), bevelSegments: 3, curveSegments: 12 });
  g.translate(0, 0, -d / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / len, x = p.getX(i) / Math.max(1e-4, w); p.setZ(i, p.getZ(i) + curl * len * y * y - 0.12 * w * x * x); }
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// 通用柔軟曲面：P(u, v, out) 回傳 { p, n }（n 朝外）；外布＋內襯兩層，附 at(u, v, out)
function sheet(P, { nU = 24, nV = 10, color = '#ffffff', lining = null, thick = 0.007, material = null, glow = null } = {}) {
  nU = cut(nU, 0.34, 6); nV = cut(nV, 0.4, 3);
  const CF = asFn(color);
  const grp = G('sheet');
  const make = (off, colorFn, mtl, flip) => {
    const pos = [], col = [], idx = [], c = new THREE.Color();
    for (let j = 0; j <= nV; j++) for (let i = 0; i <= nU; i++) {
      const u = i / nU, v = j / nV, q = P(u, v, off);
      pos.push(q.p.x, q.p.y, q.p.z);
      c.set(colorFn(u, v)); col.push(c.r, c.g, c.b);
    }
    const Pt = (i, j) => V(pos[(j * (nU + 1) + i) * 3], pos[(j * (nU + 1) + i) * 3 + 1], pos[(j * (nU + 1) + i) * 3 + 2]);
    const mi = Math.floor(nU / 2), mj = Math.floor(nV / 2);
    const nrm = new THREE.Vector3().crossVectors(Pt(mi + 1, mj).sub(Pt(mi, mj)), Pt(mi, mj + 1).sub(Pt(mi, mj)));
    const rev = (nrm.dot(P(mi / nU, mj / nV, 0).n) < 0) !== flip;
    for (let j = 0; j < nV; j++) for (let i = 0; i < nU; i++) {
      const a0 = j * (nU + 1) + i, a1 = a0 + 1, b0 = a0 + nU + 1, b1 = b0 + 1;
      if (rev) idx.push(a0, b0, a1, a1, b0, b1); else idx.push(a0, a1, b0, a1, b1, b0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mtl);
  };
  const outer = make(0, CF, material || fabricVC(THREE.FrontSide, glow), false);
  grp.add(outer); grp.userData.outer = outer;
  if (thick > 0 && !material) {
    const inner = make(-thick, asFn(lining || ((u, v) => new THREE.Color(CF(u, v)).multiplyScalar(0.86).getHex())), fabricVC(THREE.FrontSide), true);
    grp.add(inner); grp.userData.inner = inner;
  }
  grp.userData.at = (u, v, out = 0) => P(u, v, out);
  return grp;
}
// 曲面上的一串點（u, v）
const onSheet = (sh, uv, out = 0.004) => uv.map(([u, v]) => sh.userData.at(u, v, out).p);
// 讓曲面依權重 w(u,v) 輕輕飄（外布、內襯、滾邊一起）：回傳 ride(mesh, wFn) 與 pin(obj)
function sheetFlutter(g, sh, { weight, dir = () => V(0, 0, 1), amp = 0.004, lag = 0.4, speed = 1.3, wave = 2, limit = 0.015, phase = null } = {}) {
  const mk = (mesh, w = weight) => { const f = new Flutter(mesh, { weight: w, dir, amp, lag, speed, wave, limit, phase }); (g.userData.drape ||= []).push(f); return f; };
  const outer = mk(sh.userData.outer);
  if (sh.userData.inner) mk(sh.userData.inner);
  return { ride: (mesh, w) => { mk(mesh, w); return mesh; }, pin: (obj) => outer.follow(obj) };
}

// ================= 表面座標 =================
// 橢球表面上高度 y、方位 θ（0 正前方）的點，沿法線往外 lift
function ePoint(a, y, th, lift = 0) {
  const yy = Math.max(-a.R.y * 0.995, Math.min(a.R.y * 0.995, y));
  const k = Math.sqrt(Math.max(0, 1 - (yy / a.R.y) ** 2));
  const p = V(a.R.x * k * Math.sin(th), yy, a.R.z * k * Math.cos(th));
  const n = V(p.x / a.R.x ** 2, p.y / a.R.y ** 2, p.z / a.R.z ** 2).normalize();
  return { p: p.add(a.C).addScaledVector(n, lift), n };
}
function orientTo(obj, n, up = V(0, 1, 0)) {
  const z = n.clone().normalize();
  let x = new THREE.Vector3().crossVectors(up, z);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return obj;
}
const outward = (th) => V(Math.sin(th), 0, Math.cos(th));
const asFn = (v) => (typeof v === 'function' ? v : () => v);
const wrapTh = (th) => Math.atan2(Math.sin(th), Math.cos(th));
const sc = (a) => Math.max(0.78, Math.min(1.15, a.R.x / 0.4));

// ================= 柔軟衣片 =================
// 每個 θ 從 top(θ) 往下到 bot(θ)；lift(θ,v,y) 離表面距離；flare(θ,v) 水平外張；color(θ,v) 頂點色
// thick > 0 時加一層內襯（背面朝外看得到的內側顏色）。回傳群組，附 at(θ,v,out) 取衣片上的點與法線
function cloth(a, o) {
  const { th0 = 0, th1 = TAU, thick = 0.008, lining = null } = o;
  const nTh = cut(o.nTh ?? 40, 0.34, 6), nV = cut(o.nV ?? 10, 0.4, 3);
  const T = asFn(o.top), B = asFn(o.bot), L = asFn(o.lift ?? 0.02), CF = asFn(o.color || '#ffffff');
  const F = typeof o.flare === 'function' ? o.flare : (th, v) => (o.flare || 0) * v * v;
  const zr = a.R.z / a.R.x;
  const at = (th, v, out = 0) => {
    const y = T(th) + (B(th) - T(th)) * v;
    const q = ePoint(a, y, th, L(th, v, y) + out);
    const f = F(th, v);
    q.p.x += Math.sin(th) * f;
    q.p.z += Math.cos(th) * f * zr;
    return q;
  };
  const grp = G('cloth');
  const make = (off, colorFn, material, flip) => {
    const pos = [], col = [], idx = [], c = new THREE.Color();
    for (let j = 0; j <= nV; j++) for (let i = 0; i <= nTh; i++) {
      const th = th0 + ((th1 - th0) * i) / nTh, v = j / nV;
      const q = at(th, v, off);
      pos.push(q.p.x, q.p.y, q.p.z);
      c.set(colorFn(th, v));
      col.push(c.r, c.g, c.b);
    }
    // 依實際外法線決定三角形繞向（正面朝外）
    const P = (i, j) => V(pos[(j * (nTh + 1) + i) * 3], pos[(j * (nTh + 1) + i) * 3 + 1], pos[(j * (nTh + 1) + i) * 3 + 2]);
    const mi = Math.floor(nTh / 2), mj = Math.floor(nV / 2);
    const nrm = new THREE.Vector3().crossVectors(P(mi + 1, mj).sub(P(mi, mj)), P(mi, mj + 1).sub(P(mi, mj)));
    const inward = nrm.dot(at(th0 + ((th1 - th0) * mi) / nTh, mj / nV).n) < 0;
    const rev = inward !== flip;
    for (let j = 0; j < nV; j++) for (let i = 0; i < nTh; i++) {
      const a0 = j * (nTh + 1) + i, a1 = a0 + 1, b0 = a0 + nTh + 1, b1 = b0 + 1;
      if (rev) idx.push(a0, b0, a1, a1, b0, b1); else idx.push(a0, a1, b0, a1, b1, b0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  };
  const outer = make(0, CF, o.material || fabricVC(THREE.FrontSide, o.glow), false);
  grp.add(outer);
  grp.userData.outer = outer;
  if (thick > 0 && !o.material) {
    const inner = make(-thick, asFn(lining || ((th, v) => new THREE.Color(CF(th, v)).multiplyScalar(0.86).getHex())), fabricVC(THREE.FrontSide), true);
    grp.add(inner);
    grp.userData.inner = inner;
  }
  grp.userData.at = at;
  grp.userData.params = { th0, th1, T, B };
  return grp;
}
// 衣片上的一串點：samples = [[θ, v], …]
const along = (c, samples, out = 0.006) => samples.map(([th, v]) => c.userData.at(th, v, out).p);
const sweep = (th0, th1, v, n = 30) => Array.from({ length: n + 1 }, (_, i) => [th0 + ((th1 - th0) * i) / n, v]);
const down = (th, v0 = 0, v1 = 1, n = 10) => Array.from({ length: n + 1 }, (_, i) => [th, v0 + ((v1 - v0) * i) / n]);
// 把一個小物件貼在衣片上（θ, v），+Z 朝外
function onCloth(c, obj, th, v, out = 0.01, spin = 0) {
  const q = c.userData.at(th, v, out);
  obj.position.copy(q.p);
  orientTo(obj, q.n);
  if (spin) obj.rotateZ(spin);
  return obj;
}
// 衣襬的輕微起伏：衣片外層、內襯一起動（權重從上緣 0 → 下擺 1）。
// 回傳 ride(mesh)：讓滾邊等其他網格用同一組參數一起動（同樣的輸入 → 同樣的位移，不會分離）；
// 以及 pin(obj)：小物件（珍珠、扣子）跟著衣片最近的頂點走
function hemBreath(g, c, a, { amp = 0.004, lag = 0.25, speed = 1.3, from = 0.45, limit = 0.012, up = false, phase0 = 0 } = {}) {
  const { T, B } = c.userData.params;
  const make = (mesh) => {
    const f = new Flutter(mesh, {
      weight: (p) => {
        const th = Math.atan2(p.x - a.C.x, (p.z - a.C.z) * (a.R.x / a.R.z));
        const top = T(th), bot = B(th), v0 = (top - (p.y - a.C.y)) / Math.max(1e-3, top - bot), v = up ? 1 - v0 : v0;
        return Math.max(0, Math.min(1, (v - from) / (1 - from)));
      },
      phase: (p) => Math.atan2(p.x - a.C.x, p.z - a.C.z) * 2 + phase0,
      dir: (p) => V(p.x - a.C.x, 0, p.z - a.C.z).normalize(),
      amp, lag, speed, wave: 1, limit,
    });
    (g.userData.drape ||= []).push(f);
    return f;
  };
  const outer = make(c.userData.outer);
  if (c.userData.inner) make(c.userData.inner);
  return { ride: (mesh) => { make(mesh); return mesh; }, pin: (obj) => outer.follow(obj) };
}
// 貼身的葉片／花瓣／鱗片（也是雙層衣片，所以會貼著身體彎）：中心方位 c、半寬 w（弧度），
// 根部在高度 y0；dir = -1 往下垂（葉、鱗），+1 往上長（花瓣）；shape：'leaf' 尖端、'round' 圓弧
function patch(a, { c, w, y0, len, dir = -1, shape = 'leaf', lift = 0.03, cup = 0.02, puff = 0.006, color, lining, nTh = 14, nV = 8, thick = 0.006, glow = null }) {
  // 'leaf'：湯匙形、尖端圓潤；'round'：半圓
  const prof = (th) => { const u = Math.min(1, Math.abs(wrapTh(th - c)) / w); return shape === 'round' ? Math.sqrt(Math.max(0, 1 - u * u)) : Math.max(0, 1 - u ** 2.4) ** 0.55; };
  const tip = (th) => y0 + dir * len * Math.max(0.18, prof(th));
  const free = (v) => (dir < 0 ? v : 1 - v);
  const pc = cloth(a, { th0: c - w, th1: c + w, nTh, nV, thick, top: dir < 0 ? () => y0 : tip, bot: dir < 0 ? tip : () => y0, lift: (th, v) => lift + cup * free(v) ** 2 + puff * Math.sin(PI * free(v)) * prof(th), color, lining, glow });
  pc.userData.freeV = dir < 0 ? 1 : 0;
  return pc;
}
// 葉片、花瓣、鱗片：根部固定，以根部為軸輕輕擺（不同時間差）
class Osc {
  constructor(obj, { axis = 'x', amp = 0.06, speed = 1.4, phase = 0 } = {}) { Object.assign(this, { obj, axis, amp, speed, phase, base: obj.rotation[axis] }); }
  tick(t) { this.obj.rotation[this.axis] = this.base + Math.sin(t * this.speed + this.phase) * this.amp; }
}
const osc = (g, obj, o) => { (g.userData.drape ||= []).push(new Osc(obj, o)); return obj; };

// ================= 掛點 =================
// 掛在會動部位上的框架：可沿用部位子物件（耳朵、鰓瓣、翅膀）的位置與方向
function frameOn(g, a, spec, obj) {
  const p = spec && a.parts?.[spec.part];
  if (!p) return false;
  const host = G('frame');
  if (spec.child != null) {
    const c = p.children[spec.child];
    if (!c) return false;
    host.position.copy(c.position);
    host.quaternion.copy(c.quaternion);
    host.scale.set(Math.sign(c.scale.x) || 1, 1, 1);
  }
  if (spec.comp) host.scale.set(host.scale.x / p.scale.x, 1 / p.scale.y, 1 / p.scale.z);
  obj.position.set(...(spec.pos || [0, 0, 0]));
  if (spec.rot) obj.rotation.set(...spec.rot);
  if (spec.scale) obj.scale.multiplyScalar(spec.scale);
  host.add(obj);
  (g.userData.extra ||= []).push([p, host]);
  return true;
}
function pairOn(g, a, specs, make) {
  let ok = false;
  if (specs && a.parts) for (const [i, sx] of [[0, -1], [1, 1]]) ok = frameOn(g, a, specs[i], make(sx, specs[i])) || ok;
  return ok;
}
// 頭側固定點（髮夾、耳夾、替代的角環位置）
function headSpot(a, side = 1, fx = 0.62, fy = 0.62, lift = 0.04) {
  const x = fx * a.R.x * side, y = fy * a.R.y;
  const o = G('spot');
  o.position.copy(a.surf.point(x, y, lift));
  a.surf.orient(o, x, y);
  return o;
}
// 身體側邊（φ>0 右側）
function sideSpot(a, side, lift, dy = 0) {
  const f = a.fit.side;
  const phi = (f.phi ?? 1.45) * side;
  const q = ePoint(a, f.y + dy, phi, lift);
  return { p: q.p, n: q.n, phi };
}
// 尾部：有尾巴就套在尾巴上（物件以 Y 軸 = 尾巴方向），沒有就變成身體側後方的掛飾
function onTail(g, a, obj) {
  const t = a.fit.tail;
  const m = t && a.mounts?.[t.mount];
  if (m) {
    if (t.axis === 'z') obj.rotation.x = -PI / 2;
    obj.scale.multiplyScalar(t.scale ?? 1);
    (g.userData.extra ||= []).push([m, obj]);
    return true;
  }
  return false;
}
// 吊飾：在 parent 下建一個支點，build(pivot) 把吊飾本體往 -Y 掛上去，註冊阻尼擺
function hang(g, parent, pos, build, opts = {}) {
  const pivot = G('pendant');
  pivot.position.copy(pos);
  parent.add(pivot);
  build(pivot);
  (g.userData.drape ||= []).push(new Dangle(pivot, { phase: Math.random() * 6, ...opts }));
  return pivot;
}
// 流蘇：金屬帽＋幾束細穗，每一束有自己的支點與不同柔軟度
function tasselOn(g, parent, pos, { len = 0.09, color = '#f1e6d2', cap = 'silver', strands = 5, r = 0.02, bead = null } = {}) {
  return hang(g, parent, pos, (pv) => {
    add(pv, new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, len * 0.2, 8), metal(cap)), 0, -len * 0.1, 0);
    // 圓潤鐘形帽（上圓頂、下緣微捲）
    const bell = [new THREE.Vector2(0.0005, len * 0.13)]; for (let i = 0; i <= 14; i++) { const t = i / 14; bell.push(new THREE.Vector2(Math.max(0.0005, r * (0.25 + 0.68 * Math.sin(t * PI * 0.55) + 0.08 * Math.max(0, t - 0.85) / 0.15)), len * 0.11 - t * len * 0.22)); }
    const capM = new THREE.Mesh(new THREE.LatheGeometry(bell, 16), metal(cap));
    add(pv, capM, 0, -len * 0.3, 0);
    for (let i = 0; i < strands; i++) {
      const ang = (i / strands) * TAU;
      const sp = G('strand');
      sp.position.set(Math.sin(ang) * r * 0.45, -len * 0.4, Math.cos(ang) * r * 0.45);
      const s = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.26, len * 0.5, 3, 8), soft(color));
      s.position.y = -len * 0.3;
      sp.add(s);
      pv.add(sp);
      (g.userData.drape ||= []).push(new Dangle(sp, { len: len * 0.3, stiff: 18 + i * 3, damp: 3, max: 0.5, wind: 0.08, phase: i }));
    }
    if (bead) add(pv, pearl(r * 0.6, bead), 0, -len * 1.02, 0);
  }, { len: len * 0.5, stiff: 26, damp: 4 });
}
// 珠鏈：A、B 是 parent 本地座標的兩端。geo／material 可換成金屬環、玻璃珠；scale(u) 決定每顆大小（0 就不畫）
function chainOn(g, parent, A, B, { r = 0.009, n = 9, sag = 0.025, color, geo = null, material = null, scale = null, pendant = null } = {}) {
  const m = new THREE.InstancedMesh(geo || (_geo.pearl ||= new THREE.IcosahedronGeometry(1, 2)), material || pearlM(color), n);
  m.userData.sharedGeo = !geo;
  m.userData.noClash = true;
  m.frustumCulled = false;
  const holder = G('chain');
  parent.add(holder);
  holder.add(m);
  const s0 = scale || ((u) => r * (1 + 0.35 * Math.sin(PI * u)));
  const ch = new Chain(holder, m, A, B, { sag, scale: s0, pendant });
  if (pendant) holder.add(pendant);
  (g.userData.drape ||= []).push(ch);
  return holder;
}
// 金屬細鏈＋幾顆主珠（兩條鏈用同一組參數，一起擺動）
function beadChain(g, parent, A, B, { sag = 0.025, links = 15, linkR = 0.0045, metalK = 'silver', beads = 3, beadR = 0.014, beadMat = null, beadColor, pendant = null } = {}) {
  chainOn(g, parent, A, B, { n: links, sag, material: metal(metalK), scale: () => linkR });
  const nb = beads + 2;
  return chainOn(g, parent, A, B, { n: nb, sag, material: beadMat, color: beadColor, scale: (u, i) => (i === 0 || i === nb - 1 ? 1e-5 : beadR), pendant });
}
// 飄帶：寬度 w、長 len，從原點往 dir 方向（本地 +x）延伸，帶身有弧度與輕微扭轉；Flutter 讓末端延遲擺動
function streamer(g, { len = 0.22, w = 0.035, color, material = null, edge = null, twist = 0.6, droop = 0.5, curl = 0.02, seg = 18, amp = 0.012, phase = 0, tip = null } = {}) {
  const o = G('streamer');
  const pos = [], idx = [], uvS = [];
  for (let i = 0; i <= seg; i++) {
    const s = i / seg;
    const cx = s * len, cy = -s * s * len * droop + Math.sin(s * PI * 2 + phase) * curl, cz = Math.sin(s * PI * 1.3) * curl * 1.2;
    const tw = twist * s + Math.sin(s * PI) * 0.25;
    const hw = w * 0.5 * (1 - 0.25 * s);
    for (const k of [-1, 1]) { pos.push(cx, cy + Math.cos(tw) * hw * k, cz + Math.sin(tw) * hw * k); uvS.push(s); }
  }
  for (let i = 0; i < seg; i++) { const a0 = i * 2; idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material || soft(color));
  o.add(m);
  const fl = new Flutter(m, { weight: (p) => Math.min(1, Math.max(0, p.x / len)) ** 1.2, phase: (p) => p.x / len, dir: () => V(0, 0.35, 1).normalize(), amp, lag: 0.9, speed: 2.1, wave: 3, limit: 0.05 });
  (g.userData.drape ||= []).push(fl);
  // 細滾邊：沿兩側邊緣的細管，跟著飄帶動
  if (edge) for (const k of [0, 1]) {
    const pts = [];
    for (let i = 0; i <= seg; i++) pts.push(V(pos[(i * 2 + k) * 3], pos[(i * 2 + k) * 3 + 1], pos[(i * 2 + k) * 3 + 2]));
    const e = pipe(pts, 0.0028, soft(edge));
    o.add(e);
    (g.userData.drape ||= []).push(new Flutter(e, { weight: (p) => Math.min(1, Math.max(0, p.x / len)) ** 1.2, phase: (p) => p.x / len, dir: () => V(0, 0.35, 1).normalize(), amp, lag: 0.9, speed: 2.1, wave: 3, limit: 0.05 }));
  }
  if (tip) { const t = pearl(tip, null); t.position.set(pos[seg * 2 * 3], (pos[seg * 2 * 3 + 1] + pos[(seg * 2 + 1) * 3 + 1]) / 2, pos[seg * 2 * 3 + 2]); o.add(fl.follow(t, seg * 2)); }
  return o;
}
// 立體蝴蝶結：兩個鼓起的環＋結心＋兩條飄帶（飄帶有延遲擺動）
function bowKnot(g, size, color, { edge = null, center = null, tails = true, tailLen = 1.4, material = null, pearlEdge = false } = {}) {
  const o = G('bow');
  const M = material || soft(color);
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(size * 0.42, size * 0.17, 8, 16), M);
    loop.scale.set(1.15, 0.7, 0.55);
    loop.position.x = size * 0.5 * sx;
    loop.rotation.z = 0.25 * sx;
    o.add(loop);
    if (edge) {
      const e = new THREE.Mesh(new THREE.TorusGeometry(size * 0.42, size * 0.045, 4, 20), soft(edge));
      e.scale.set(1.15 * 1.18, 0.7 * 1.18, 0.3);
      e.position.copy(loop.position).add(V(0, 0, size * 0.04));
      e.rotation.z = loop.rotation.z;
      o.add(e);
    }
    if (pearlEdge) {
      const pts = [];
      for (let i = 0; i < 14; i++) { const t = (i / 14) * TAU; pts.push(new THREE.Vector3(Math.cos(t) * size * 0.42 * 1.15 * 1.32, Math.sin(t) * size * 0.42 * 0.7 * 1.32, size * 0.03).applyAxisAngle(V(0, 0, 1), loop.rotation.z).add(loop.position)); }
      o.add(pearlRow(pts, size * 0.075));
    }
  }
  add(o, ball(size * 0.2, M, 2), 0, 0, size * 0.04).scale.set(size * 0.22, size * 0.24, size * 0.16);
  if (center) add(o, pearl(size * 0.14, center), 0, 0, size * 0.17);
  if (tails) for (const sx of [-1, 1]) {
    const t = streamer(g, { len: size * tailLen, w: size * 0.62, color, material, edge, twist: 0.15 * sx, droop: 0.35, curl: 0.004, seg: 12, amp: 0.008, phase: sx });
    t.rotation.z = -PI / 2 + 0.38 * sx;
    t.position.set(size * 0.08 * sx, -size * 0.08, 0);
    o.add(t);
  }
  return o;
}
// 成對部位的套環
function ringBand(rx, rz, h, material, rimM = null) {
  const o = G('ring');
  // 圓角截面（超橢圓）旋轉成的軟環：中間微鼓、上下緣圓潤收進去
  const prof = [];
  for (let i = 0; i <= 24; i++) {
    const t = -PI / 2 + (i / 24) * PI * 2, c = Math.cos(t), s = Math.sin(t);
    prof.push(new THREE.Vector2(1.03 + 0.085 * Math.sign(c) * Math.abs(c) ** 0.5, (h / 2) * Math.sign(s) * Math.abs(s) ** 0.5));
  }
  const b = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), material.side === THREE.DoubleSide ? material : soft(material.color.getStyle()));
  b.geometry.computeVertexNormals();
  b.scale.set(rx, 1, rz);
  o.add(b);
  if (rimM) for (const y of [-h / 2, h / 2]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 5, 20), rimM);
    r.rotation.x = PI / 2;
    r.scale.set(rx, rz, (rx + rz) * 0.4);
    r.position.y = y;
    o.add(r);
  }
  return o;
}
// 成對頭部配飾：有角、耳朵、觸角就套上去；沒有就改戴在頭兩側
function pairHead(g, a, make) {
  const ff = fit3(a);
  if (pairOn(g, a, ff.rings, (sx, s) => make(sx, s.rx ?? s.r, s.rz ?? s.r, true))) return;
  for (const sx of [-1, 1]) {
    const spot = headSpot(a, sx, 0.74, 0.5, 0.02);
    const o = make(sx, 0.028, 0.028, false);
    o.rotation.x = PI / 2; // 環面貼著頭側
    o.scale.multiplyScalar(0.85);
    spot.add(o);
    g.add(spot);
  }
}

// ================= 每隻角色的適配資料 =================
// garb：主服裝上下緣（相對表面球心）；rings：成對頭部配件（耳、角、鰓、葉、觸角）；
// clip：單側耳夾；wrap：單耳纏帶；feet：腳套／觸手環；wings：翅膀或鰭上的垂飾；sleeves：袖帶；
// sash：腰帶高度；seat：座墊；moonHang：月亮側掛點；trail／shellfront：貝殼上的掛點；
// veil／tunic：水母罩紗、魟魚背罩衣的特殊版型；shellwrap：蝸牛殼
const pair = (L, R, fn) => [fn(-1, L), fn(1, R)];
const F3 = {
  beibei: {
    garb: { top: -0.125, bot: -0.3 },
    rings: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0, 0.035, 0], r: 0.078 })),
    clip: { part: 'ear_R', pos: [0.02, 0.0, 0.075], rot: [-0.2, 0.25, 0.4] },
    wrap: { part: 'ear_R', pos: [0, 0.06, 0], rx: 0.07, rz: 0.07, h: 0.05 },
    trail: { part: 'shell_bottom', pos: [0.6, 0.15, 0.6], rot: [0, 0.8, 0] },
    shellfront: { part: 'shell_bottom', pos: [0, 0.185, 0.95], rot: [-0.15, 0, 0] },
    sash: { y: -0.24 },
  },
  rabbit: {
    garb: { top: -0.13, bot: -0.31 },
    wrap: { part: 'ear_R', child: 0, pos: [0, -0.12, 0], rx: 0.125, rz: 0.07, h: 0.085 },
    rings: pair('ear_L', 'ear_R', (sx, part) => ({ part, child: 0, pos: [0, 0.2, 0], rx: 0.1, rz: 0.056 })),
    clip: { part: 'ear_R', child: 0, pos: [0, -0.2, 0.05], rot: [0, 0, 0] },
    seat: { part: 'moon' },
    shellHang: { part: 'moon', pos: [0.37, -0.12, 0.13] },
    tailHang: { part: 'moon', pos: [-0.16, -0.33, 0.12] },
    chain: [[0.235, -0.42, 0.26], [0.42, -0.25, 0.26]], // 月亮擋在身體側邊：垂鏈掛到月亮正面
    moonHang: { part: 'moon', pos: [0.47, -0.13, 0.11] },
    feet: pair('paw_L', 'paw_R', (sx, part) => ({ part, pos: [0, 0.0, 0], r: 0.086 })),
    sash: { y: -0.27 },
  },
  axolotl: {
    garb: { top: -0.08, bot: -0.39, vdip: 0.22 },
    sash: { y: -0.135, tilt: -0.04 },
    rings: pair('gill_L1', 'gill_R1', (sx, part) => ({ part, child: 0, pos: [-0.075 * sx, 0, 0], rot: [0, 0, PI / 2], rx: 0.058, rz: 0.078 })),
    bows: { y: 0.29, th: 1.42, lift: 0.03 },
    wrap: { part: 'gill_R2', child: 0, pos: [-0.07, 0, 0], rot: [0, 0, PI / 2], rx: 0.062, rz: 0.08, h: 0.05 },
    feet: pair('leg_FL', 'leg_FR', (sx, part) => ({ part, pos: [0, -0.01, 0], r: 0.092, comp: true })),
    tail: { mount: 'tail', axis: 'z', scale: 1.1, r: 0.11 },
  },
  dragon: {
    garb: { top: -0.03, bot: -0.36, wingGap: 0.5 },
    brooch: { th: 0.75, dy: 0.02, lift: 0.045 },
    rings: pair('horn_L', 'horn_R', (sx, part) => ({ part, pos: [0, -0.085, 0], r: 0.068 })),
    wrap: { part: 'horn_R', pos: [0, -0.03, 0], rx: 0.055, rz: 0.055, h: 0.05 },
    feet: pair('foot_L', 'foot_R', (sx, part) => ({ part, pos: [0, 0.02, 0], r: 0.088 })),
    wings: pair('wing_L', 'wing_R', (sx, part) => ({ part, pos: [0.3 * sx, -0.08, 0.03], scale: 0.85 })),
    sleeves: pair('wing_L', 'wing_R', (sx, part) => ({ part, pos: [0.08 * sx, 0.015, 0], axis: 'x', rx: 0.095, rz: 0.045, len: 0.09 })),
    tail: { mount: 'tail', axis: 'z', scale: 1.0, r: 0.1 },
  },
  jelly: {
    garb: { top: 0.035, bot: -0.11, swell: 0.08 },
    veil: { top: 0.5, arch: 0.38, hem: -0.15, hemLift: 0.12, open: 1.3 },
    rim: { y: -0.03, r: 0.6 },
    feet: pair('tentacle_1', 'tentacle_5', (sx, part) => ({ part, pos: [0, -0.3, 0], r: 0.07 })),
    wrap: { part: 'tentacle_5', pos: [0, -0.2, 0], rx: 0.07, rz: 0.07, h: 0.06 },
    sash: { y: 0.02, lift: 0.06 },
  },
  sprout: {
    garb: { top: -0.2, bot: -0.43 },
    sash: { y: -0.3, tilt: 0.03 },
    rings: pair('leaf_L', 'leaf_R', (sx, part) => ({ part, child: 0, pos: [0, -0.17, 0], rx: 0.15, rz: 0.055 })),
    wrap: { part: 'leaf_R', child: 0, pos: [0, -0.08, 0], rx: 0.175, rz: 0.058, h: 0.07 },
    feet: pair('root_L', 'root_R', (sx, part) => ({ part, pos: [0, -0.035, 0], r: 0.054 })),
  },
  moth: {
    garb: { top: -0.1, bot: -0.38, wingGap: 0.62 },
    rings: pair('antenna_L', 'antenna_R', (sx, part) => ({ part, pos: [0.012 * sx, 0.1, 0], rot: [0, 0, -0.12 * sx], r: 0.032 })),
    wrap: { part: 'antenna_R', pos: [0.012, 0.1, 0], rot: [0, 0, -0.12], rx: 0.034, rz: 0.034, h: 0.05 },
    wings: pair('wing_LL', 'wing_LR', (sx, part) => ({ part, child: 0, pos: [0.4, -0.12, 0.02], rot: [0, 0, 0.62], scale: 0.95 })),
    sleeves: pair('wing_UL', 'wing_UR', (sx, part) => ({ part, child: 0, pos: [0.1, 0, 0], axis: 'x', rx: 0.165, rz: 0.06, len: 0.1 })),
  },
  ray: {
    garb: { top: -0.02, bot: -0.3 },
    tunic: { top: 0.24, low: -0.1, hem: -0.27, hemLift: 0.012, open: 1.4 },
    sleeves: pair('fin_L', 'fin_R', (sx, part) => ({ part, pos: [0.2 * sx, 0.06, 0.018], axis: 'x', rx: 0.145, rz: 0.088, len: 0.12 })),
    wings: pair('fin_L', 'fin_R', (sx, part) => ({ part, pos: [0.5 * sx, 0.04, 0.05], scale: 0.85 })),
    wrap: { part: 'fin_R', pos: [0.3, 0.07, 0.02], axis: 'x', rx: 0.1, rz: 0.075, h: 0.07 },
    tail: { mount: 'tail', axis: 'y', scale: 0.85, r: 0.06 },
  },
  snail: {
    garb: { top: -0.14, bot: -0.33, swell: 0.04 },
    collar: { top: -0.16, bot: -0.34, flare: 0.1 },
    rings: pair('antenna_L', 'antenna_R', (sx, part) => ({ part, pos: [0.026 * sx, 0.12, 0], rot: [0, 0, -0.2 * sx], r: 0.042 })),
    wrap: { part: 'antenna_R', pos: [0.026, 0.12, 0], rot: [0, 0, -0.2], rx: 0.044, rz: 0.044, h: 0.05 },
    shellwrap: { part: 'shell', r: 0.5, half: 0.33 },
    shellHang: { part: 'shell', pos: [0.2, 0.1, -0.46] },
    feet: pair('foot', 'foot', (sx, part) => ({ part, pos: [0.55 * sx, -0.3, 0.72], r: 0.32, comp: true, flat: true })),
  },
};
function fit3(a) {
  const F = F3[a.pet] || {};
  const garb = { top: a.fit.neck.y - 0.02, bot: -0.84 * a.R.y, swell: 0, vdip: 0.06, wingGap: 0, ...(F.garb || {}) };
  const sash = { y: a.fit.waist.y, tilt: a.fit.waist.tilt || 0, lift: 0.022, ...(F.sash || {}) };
  return { ...F, garb, sash };
}
// 某部位存在嗎（縮圖的中性錨點沒有任何部位）
const has = (a, spec) => !!(spec && a.parts?.[spec.part]);

// ================= 共用掛點 =================
// 胸前別針位置（衣服前襟的一側）
function chestSpot(a, side = 1, dy = 0, lift = 0.05) {
  const F = fit3(a), f = F.garb, b = F.brooch || {};
  const q = ePoint(a, f.top - 0.07 + dy + (b.dy || 0), (b.th ?? 0.5) * side, lift + (b.lift || 0));
  const o = G('chest');
  o.position.copy(q.p);
  orientTo(o, q.n);
  return o;
}
// 身體側邊的掛點群組（+Z 朝外、+X 朝後）
function sideGroup(a, side = 1, lift = 0.03, dy = 0) {
  const s = sideSpot(a, side, lift, dy);
  const o = G('side');
  o.position.copy(s.p);
  orientTo(o, s.n);
  return o;
}
// 在 g 上放一個「部位上或替代位置」的群組
function placeOn(g, a, spec, obj, fallback) {
  if (has(a, spec) && frameOn(g, a, spec, obj)) return true;
  const host = fallback();
  host.add(obj);
  g.add(host);
  return false;
}
const noClash = (o) => { o.traverse((m) => { if (m.isMesh) m.userData.noClash = true; }); return o; };
// 衣片邊緣的圓滾邊（兩層布中間）
const edgePipe = (c, samples, r, material, out = -0.003) => pipe(along(c, samples, out), r, material, false, samples.length * 3);
// 小花（五瓣）：中心朝 +Z
function flower(r, petalColor, centerColor, n = 5, { petalMat = null, center = 'pearl' } = {}) {
  const o = G('flower');
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU;
    const pt = ball(1, petalMat || soft(petalColor), 1);
    pt.scale.set(r * 0.5, r * 0.75, r * 0.22);
    pt.position.set(Math.sin(ang) * r * 0.62, Math.cos(ang) * r * 0.62, 0);
    pt.rotation.z = -ang;
    o.add(pt);
  }
  add(o, center === 'pearl' ? pearl(r * 0.34, centerColor) : gem(centerColor, r * 0.32, 1, 0.8), 0, 0, r * 0.18);
  return o;
}


// 蝸牛：極光罩紗整片罩在殼上（沿殼的外圈包住頂、後、兩側外環），下擺與兩側垂邊輕飄
function snailVeil(g, a, sw, grad) {
  const o = G('shell_veil');
  const R0 = sw.r + 0.045;
  const P = (u, v, out = 0) => {
    // u：左 → 右（橫跨殼的軸向），v：前上方（頭的後上方）→ 後下方
    const xn = u * 2 - 1, ax = Math.abs(xn), sg = Math.sign(xn) || 1;
    const p0 = -0.38 + 0.3 * ax ** 3, p1 = 2.75 - 0.25 * ax ** 3; // 前後角圓順收進
    const phi = p0 + (p1 - p0) * v + 0.05 * Math.sin(u * TAU * 1.5) * v;
    let x, r, nx = 0, nr = 1;
    if (ax <= 0.6) { x = (xn / 0.6) * 0.4; r = R0 - 0.02 * (xn / 0.6) ** 2; }
    else { const t = (ax - 0.6) / 0.4, a2 = t * PI * 0.62; x = sg * (0.4 + 0.075 * Math.sin(a2)); r = R0 - 0.02 - 0.24 * (1 - Math.cos(a2)) / (1 - Math.cos(PI * 0.62)) * (0.9 + 0.1 * Math.cos(v * TAU * 2)); nx = sg * Math.sin(a2); nr = Math.cos(a2); }
    // 往下（φ 大）與兩側垂邊多一點離殼的鬆份
    const slack = 0.02 * Math.max(0, v - 0.5) / 0.5 + 0.01 * Math.max(0, ax - 0.6) / 0.4;
    const n = V(nx, nr * Math.cos(phi), -nr * Math.sin(phi)).normalize();
    const p = V(x, r * Math.cos(phi), -r * Math.sin(phi)).addScaledVector(n, slack + out);
    return { p, n };
  };
  const sh = sheet(P, { nU: 48, nV: 40, color: (u, v) => grad(0, Math.min(1, v * 0.7 + Math.abs(u * 2 - 1) * 0.35)), material: gauzeM(), thick: 0 });
  sh.userData.outer.renderOrder = 3;
  o.add(sh);
  const fl = sheetFlutter(g, sh, { weight: (p) => Math.min(1, Math.max(0, (-p.z - 0.1) / 0.45) * 0.7 + Math.max(0, (Math.abs(p.x) - 0.38) / 0.12) * 0.6), dir: (p) => V(Math.sign(p.x) * 0.3, -0.4, -0.6).normalize(), amp: 0.008, lag: 0.8, speed: 1.2, wave: 2, limit: 0.025 });
  const irid = cached('irid', () => new THREE.MeshStandardMaterial({ color: '#e9f4ff', roughness: 0.15, metalness: 0.55, emissive: '#c9b8ff', emissiveIntensity: 0.25 }));
  // 四周虹彩細邊
  const loop = [];
  for (let i = 0; i <= 30; i++) loop.push([i / 30, 0]);
  for (let i = 1; i <= 30; i++) loop.push([1, i / 30]);
  for (let i = 1; i <= 30; i++) loop.push([1 - i / 30, 1]);
  for (let i = 1; i < 30; i++) loop.push([0, 1 - i / 30]);
  o.add(fl.ride(pipe(onSheet(sh, loop, 0), 0.0035, irid, true, 360)));
  // 後下擺與兩側垂邊：珍珠＋透明水滴
  let k = 0;
  for (const [u, v] of [...Array.from({ length: 13 }, (_, i) => [0.04 + (0.92 * i) / 12, 1]), ...[0.25, 0.45, 0.65, 0.85].flatMap((v) => [[0, v], [1, v]])]) {
    const q = sh.userData.at(u, v, 0.004);
    const holder = G('hem_pt'); holder.position.copy(q.p); o.add(holder); fl.pin(holder);
    holder.add(pearl(k % 3 === 1 ? 0.009 : 0.0065));
    if (k % 3 === 1) hang(g, holder, V(0, -0.006, 0), (pv) => add(pv, teardrop(0.0085, 'silver'), 0, -0.004, 0), { len: 0.02, stiff: 20, damp: 2.5, phase: k });
    k++;
  }
  // 殼頂一排銀葉紋
  const leafM2 = metal('#e4e8f4');
  for (let i = 0; i < 5; i++) {
    const q = sh.userData.at(0.5, 0.1 + i * 0.17, 0.004);
    const lf = G('leaf_motif');
    for (const kk of [-1, 1]) { const l = leafShape(0.03, 0.014, leafM2, 0.05); l.rotation.z = kk * 0.6; lf.add(l); }
    lf.position.copy(q.p); orientTo(lf, q.n, V(1, 0, 0)); o.add(lf); fl.pin(lf);
  }
  frameOn(g, a, { part: sw.part, pos: [0, 0, 0] }, o);
  return g;
}

// ================= 單品 =================
const CAT = { clothes: 'clothes', head: 'head', body: 'neckwaist', wing: 'wingtail', charm: 'charm', seat: 'seat' };

export const FANTASY_ITEMS = [
  // ───── 汐光貝襟（推薦：貝貝） ─────
  {
    id: 'tide_shell_jacket', name: '珠光貝襟外套', cat: CAT.clothes, tags: ['海洋', '珍珠'], zones: ['torso', 'skirt'],
    build(a) {
      const g = G(this.id), f = fit3(a).garb;
      const LAKE = '#8fcfc4', LAKE_D = '#79bdb4', IVORY = '#f7f3ea', LILAC = '#cdbbe9';
      const lift = (th, v) => 0.02 + f.swell * v * v;
      // 湖水綠短外套：前面開口，兩側有銀色浪紋
      const gap = 0.5;
      const body = cloth(a, { th0: gap, th1: TAU - gap, top: f.top - 0.01, bot: f.bot, lift, flare: 0.03, nTh: 96, nV: 12, color: (th, v) => (v > 0.86 ? LAKE_D : LAKE), lining: '#6aa79f' });
      g.add(body);
      const hb = hemBreath(g, body, a, { amp: 0.003 });
      const silver = metal('silver');
      g.add(hb.ride(edgePipe(body, sweep(gap, TAU - gap, 1, 46), 0.0075, soft(LILAC))));
      g.add(edgePipe(body, sweep(gap, TAU - gap, 0, 46), 0.0075, soft(LILAC)));
      for (const sx of [-1, 1]) {
        // 側邊兩道浪紋（細銀線）
        for (const v0 of [0.42, 0.62]) {
          const pts = [];
          for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push([PI + sx * (1.05 + u * 1.25), v0 + 0.07 * Math.sin(u * TAU * 1.5 + v0 * 9)]); }
          g.add(pipe(along(body, pts, 0.004), 0.003, silver));
        }
      }
      // 兩片象牙白扇形衣襟：放射狀褶面，外緣一排珍珠，淡紫銀褶線
      for (const sx of [-1, 1]) {
        const lo = sx > 0 ? 0.05 : -1.05, hi = sx > 0 ? 1.05 : -0.05;
        const u = (th) => Math.min(1, Math.max(0, sx > 0 ? (th - lo) / (hi - lo) : (hi - th) / (hi - lo))); // 0 中線 → 1 外側
        const pleat = (th) => 0.5 - 0.5 * Math.cos(u(th) * TAU * 2.5); // 寬而柔的放射褶（無折痕）
        const lap = cloth(a, {
          th0: lo, th1: hi, nTh: 80, nV: 12,
          top: (th) => f.top + 0.012 - 0.07 * (1 - u(th)) ** 1.6 + 0.008 * pleat(th),
          bot: () => f.bot - 0.005,
          lift: (th, v) => 0.032 + f.swell * v * v + 0.006 * pleat(th) * (0.4 + v) + 0.008 * Math.sin(PI * Math.min(1, v * 1.2)),
          flare: 0.035,
          color: (th, v) => (pleat(th) > 0.6 ? IVORY : '#ebe6f2'),
          lining: '#e2dced',
        });
        g.add(lap);
        const hl = hemBreath(g, lap, a, { amp: 0.003, lag: 0.45 });
        for (let k = 1; k < 5; k++) {
          const th = sx > 0 ? lo + (k / 5) * (hi - lo) : hi - (k / 5) * (hi - lo);
          g.add(hl.ride(pipe(along(lap, down(th, 0.08, 0.98, 10), -0.001), 0.0026, metal('#cdbfe6'))));
        }
        const edgeSamples = sweep(lo, hi, 0, 36);
        g.add(edgePipe(lap, edgeSamples, 0.007, soft(LILAC)));
        g.add(hl.ride(edgePipe(lap, down(sx > 0 ? lo : hi, 0, 1, 12), 0.0075, soft(LILAC))));
        g.add(pearlRow(along(lap, edgeSamples, 0.012), 0.0095, 0.024));
        g.add(pearlRow(along(lap, down(sx > 0 ? lo : hi, 0.06, 0.95, 10), 0.012), 0.0085, 0.026));
        // 水藍方形水晶扣
        for (const v of [0.34, 0.72]) {
          const q = lap.userData.at(sx * 0.22, v, 0.016);
          const btn = new THREE.Mesh(new THREE.SphereGeometry(0.013, 16, 10), crystalM('#7fe0e6')); btn.scale.z = 0.5;
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0035, 8, 24), silver);
          const b = G('btn'); b.add(btn); b.add(rim); 
          b.position.copy(q.p); orientTo(b, q.n);
          g.add(hl.pin(b));
        }
      }
      return g;
    },
  },
  {
    id: 'tide_foam_clip', name: '海沫珍珠耳夾', cat: CAT.head, tags: ['海洋', '珍珠'], zones: ['head_r'],
    build(a) {
      const g = G(this.id);
      const o = G('foam_clip');
      // 夾座
      add(o, new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.04, 3, 6), metal('silver')), 0, 0, -0.004).rotation.z = PI / 2;
      // 兩片半透明薄荷鰭葉（呈扇形張開，邊緣輕輕擺）
      const finM = cached('finmint', () => new THREE.MeshStandardMaterial({ color: '#aeeedd', roughness: 0.2, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, emissive: '#7fd8c0', emissiveIntensity: 0.15 }));
      for (const [ang, s] of [[0.55, 1], [1.25, 0.85]]) {
        const fin = G('fin');
        const leaf = leafShape(0.085 * s, 0.06 * s, finM, 0.15);
        leaf.renderOrder = 2;
        fin.add(leaf);
        // 鰭脈
        for (const k of [-1, 0, 1]) fin.add(pipe([V(0, 0.005, 0.004), V(k * 0.012 * s, 0.04 * s, 0.006), V(k * 0.02 * s, 0.07 * s, 0.009)], 0.0012, metal('#d8f4ee')));
        fin.rotation.z = -ang;
        fin.position.set(0.006, 0.006, 0);
        o.add(fin);
        osc(g, fin, { axis: 'y', amp: 0.12, speed: 1.7, phase: ang * 3 });
      }
      // 三顆有珠托的珍珠
      for (const [x, y, r] of [[-0.012, 0.004, 0.017], [0.016, -0.004, 0.014], [0.0, -0.024, 0.012]]) {
        add(o, new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.18, 8, 24), metal('silver')), x, y, 0.004);
        add(o, pearl(r), x, y, 0.012);
      }
      // 下方水滴晶石（獨立支點擺動）
      hang(g, o, V(0, -0.034, 0.01), (pv) => {
        add(pv, new THREE.Mesh(new THREE.TorusGeometry(0.005, 0.0015, 8, 24), metal('silver')), 0, -0.004, 0);
        add(pv, teardrop(0.011, 'silver', '#9ff0ea'), 0, -0.01, 0);
      }, { len: 0.025, stiff: 24, damp: 3.2, max: 0.7 });
      o.scale.setScalar(sc(a) * 1.9);
      const ff = fit3(a);
      placeOn(g, a, ff.clip, o, () => headSpot(a, 1, 0.72, 0.5, 0.03));
      return g;
    },
  },
  {
    id: 'tide_ribbon_tails', name: '潮汐雙色飄帶', cat: CAT.charm, tags: ['海洋'], zones: ['trail'],
    build(a) {
      const g = G(this.id);
      const o = G('ribbon_tails');
      // 雙珍珠扣座
      const base = add(o, ball(1, soft('#cdbbe9'), 2), 0, 0, 0);
      base.scale.set(0.045, 0.028, 0.016);
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.004, 8, 20), metal('silver')), 0, 0, 0.004).scale.set(1.1, 0.68, 1);
      for (const sx of [-1, 1]) add(o, pearl(0.014), 0.018 * sx, 0.002, 0.016);
      // 兩條扭轉飄帶：薄荷與淡紫，珍珠滾邊、珍珠尾端
      [['#aee8d6', 0, 0.26, 0.9], ['#d4c2f0', -0.012, 0.22, -0.7]].forEach(([col, dy, len, tw], i) => {
        const r = streamer(g, { len, w: 0.036, color: col, edge: '#f6f0e4', twist: tw, droop: 0.55, curl: 0.018, seg: 22, amp: 0.016, phase: i * 1.7, tip: 0.0105 });
        r.position.set(0.02, dy, 0.008);
        r.rotation.z = -0.25 - i * 0.35;
        o.add(r);
      });
      o.scale.setScalar(sc(a) * 1.5);
      placeOn(g, a, fit3(a).trail, o, () => sideGroup(a, 1, 0.03, -0.02));
      return g;
    },
  },
  {
    id: 'tide_pearl_cameo', name: '汐光貝珠徽飾', cat: CAT.charm, tags: ['海洋', '珍珠'], zones: (a) => (fit3(a).shellfront && a.parts ? ['shellfront'] : ['brooch']),
    build(a) {
      const g = G(this.id);
      const o = G('cameo');
      // 象牙白扇貝底座：放射稜線、波浪外緣
      const s = new THREE.Shape();
      const R = 0.05, N = 9;
      s.moveTo(0, -R * 0.35);
      for (let i = 0; i <= N * 10; i++) {
        const u = i / (N * 10), ang = PI * (0.08 + 0.84 * u);
        const rr = R * (1 + 0.055 * (0.5 - 0.5 * Math.cos(u * N * TAU)));
        s.lineTo(-Math.cos(ang) * rr, Math.sin(ang) * rr - R * 0.35);
      }
      s.lineTo(0, -R * 0.35);
      const shellGeo = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 4, curveSegments: 6 });
      const pos = shellGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i) + R * 0.35; pos.setZ(i, pos.getZ(i) + 0.012 * (1 - (x * x + y * y) / (R * R))); }
      shellGeo.computeVertexNormals();
      o.add(new THREE.Mesh(shellGeo, fabric('#f6efe2')));
      for (let k = 1; k < N; k++) { const ang = PI * (0.08 + (0.84 * k) / N); o.add(pipe([V(0, -R * 0.3, 0.02), V(-Math.cos(ang) * R * 0.55, Math.sin(ang) * R * 0.55 - R * 0.35, 0.02), V(-Math.cos(ang) * R * 0.95, Math.sin(ang) * R * 0.95 - R * 0.35, 0.014)], 0.0018, metal('#e9dcc6'))); }
      // 珍珠圈＋淡紫橢圓珍珠
      const ring = [];
      for (let i = 0; i < 14; i++) { const ang = (i / 14) * TAU; ring.push(V(Math.cos(ang) * 0.024, Math.sin(ang) * 0.03 + 0.004, 0.026)); }
      o.add(pearlRow(ring, 0.0055));
      const lp = add(o, pearl(1, '#d9c6f0'), 0, 0.004, 0.03);
      lp.scale.set(0.018, 0.023, 0.013);
      // 短淡紫蝴蝶結（上方）
      const bw = bowKnot(g, 0.034, '#c9b2ec', { center: '#f8f1e6', tailLen: 1.1 });
      bw.position.set(0, 0.045, 0.024);
      o.add(bw);
      // 下方小水滴
      hang(g, o, V(0, -R * 0.38, 0.016), (pv) => add(pv, teardrop(0.009, 'silver', '#e2d4f6'), 0, -0.004, 0), { len: 0.02 });
      const sf = fit3(a).shellfront;
      o.scale.setScalar(sc(a) * (has(a, sf) ? 1.7 : 1.2));
      if (has(a, sf)) frameOn(g, a, sf, o);
      else { const c = chestSpot(a, -1); c.add(o); g.add(c); }
      return g;
    },
  },

  // ───── 月蝕游俠（推薦：月眠兔） ─────
  {
    id: 'eclipse_vest', name: '月相交襟背心', cat: CAT.clothes, tags: ['月亮', '旅行'], zones: ['torso', 'skirt'],
    build(a) {
      const g = G(this.id), f = fit3(a).garb;
      const MIST = '#b6acd3', MIST_D = '#a99ec9', CH = '#55516a', SILV = metal('#d9dbe6'), LIN = '#d6cdea';
      const bot = (th) => f.bot + 0.03 - 0.006 * Math.cos(th);
      const lift = (th, v) => 0.018 + f.swell * v * v + 0.004 * v ** 3;
      // 底層：一整件霧紫短背心，下緣圓順、微微外張（不堆在腳上）
      const base = cloth(a, { top: f.top, bot, lift, flare: (th, v) => 0.022 * v ** 2, nTh: 96, nV: 10, color: (th, v) => (v > 0.9 ? MIST_D : MIST), lining: LIN });
      g.add(base);
      const hb = hemBreath(g, base, a, { amp: 0.0022, lag: 0.35, from: 0.5, limit: 0.007 });
      g.add(edgePipe(base, sweep(0, TAU, 0, 96), 0.0075, soft(LIN), 0.001));
      g.add(hb.ride(edgePipe(base, sweep(0, TAU, 1, 96), 0.0065, SILV)));
      // 唯一一片炭灰弧形交襟：從左後肩包到前面，弧形斜邊一路收到右側腰的月牙扣；上下層次清楚（壓在霧紫上）
      const P0 = -1.75, E0 = -0.3, E1 = 0.42;
      const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
      const ptop = (th) => {
        let y = f.top - 0.003;
        if (th > E0) { const k = (th - E0) / (E1 - E0); y = f.top + (bot(th) + 0.035 - f.top) * Math.pow(k, 0.75); }
        return y - 0.012 * (1 - sm((th - P0) / 0.25));
      };
      const pbot = (th) => bot(th) - 0.004 + 0.012 * (1 - sm((th - P0) / 0.25)) + 0.02 * sm((th - E1 + 0.18) / 0.18);
      const pl = (th, v) => lift(th, v) + 0.011 + 0.004 * Math.sin(PI * v);
      const panel = cloth(a, { th0: P0, th1: E1, nTh: 90, nV: 10, top: ptop, bot: pbot, lift: pl, flare: (th, v) => 0.022 * v ** 2, color: CH, lining: LIN });
      g.add(panel);
      const hp = hemBreath(g, panel, a, { amp: 0.0022, lag: 0.45, from: 0.5, limit: 0.007, phase0: 0.6 });
      // 斜邊：內襯露一點點（淡紫軟滾）＋銀色細滾邊
      g.add(edgePipe(panel, sweep(P0, E1, 0, 90), 0.0072, soft(LIN), 0.0));
      g.add(pipe(along(panel, sweep(P0, E1, 0.05, 90), 0.003), 0.0026, SILV));
      g.add(hp.ride(edgePipe(panel, sweep(P0, E1, 1, 90), 0.0062, SILV)));
      g.add(edgePipe(panel, down(P0, 0, 1, 10), 0.0062, SILV));
      // 月相刺繡（只在炭灰片上）：新月 → 上弦 → 滿月 → 下弦 → 殘月，沿著斜邊下方排一列＋小星點
      const thread = metal('#ecebf4');
      [-1.45, -1.15, -0.85, -0.55, -0.27].forEach((th, i) => {
        const q = panel.userData.at(th, 0.42 + Math.max(0, th + 0.3) * 1.2, 0.006);
        let m;
        if (i === 2) m = new THREE.Mesh(new THREE.CircleGeometry(0.016, 20), thread);
        else { m = crescent(0.016, thread, 0.15); m.scale.x = i < 2 ? 1 : -1; if (i % 2 === 1) m.scale.x *= 0.65; }
        m.position.copy(q.p); orientTo(m, q.n); g.add(m);
      });
      for (const [th, v, r] of [[-1.15, 0.78, 0.009], [-0.55, 0.85, 0.008], [0.0, 0.8, 0.007], [-1.6, 0.25, 0.008]]) {
        const st = sparkle(r, thread); const q = panel.userData.at(th, v, 0.006); st.position.copy(q.p); orientTo(st, q.n); g.add(st);
      }
      // 單側月牙扣：交襟收在右側腰；下面一小段短珍珠鏈
      const thB = E1 - 0.12, qb = panel.userData.at(thB, 0.3, 0.014);
      const buckle = G('moon_buckle');
      const cm = crescent(0.028, SILV, 0.35); cm.rotation.z = 0.5; buckle.add(cm);
      add(buckle, pearl(0.0075), 0.01, 0.0, 0.012);
      buckle.position.copy(qb.p); orientTo(buckle, qb.n); g.add(buckle);
      const qe = panel.userData.at(thB - 0.22, 0.78, 0.014);
      chainOn(g, g, qb.p.clone().add(V(-0.008, -0.014, 0.004)), qe.p, { r: 0.0062, n: 8, sag: 0.018 });
      add(g, pearl(0.0075), qe.p.x, qe.p.y, qe.p.z).userData.noClash = true;
      return g;
    },
  },
  {
    id: 'eclipse_ear_wrap', name: '銀扣單耳纏帶', cat: CAT.head, tags: ['月亮', '旅行'], zones: ['wrap_r'],
    build(a) {
      const g = G(this.id), w = fit3(a).wrap;
      const PUR = '#a596d2';
      const make = (rx, rz, h) => {
        const o = G('ear_wrap');
        // 纏繞的帶子：兩圈斜斜交疊
        for (const [dy, tilt, c] of [[-h * 0.22, 0.22, PUR], [h * 0.22, -0.18, '#9384c6']]) {
          const b = ringBand(rx * 1.08, rz * 1.15, h * 0.55, soft(c), null);
          b.position.y = dy; b.rotation.z = tilt; o.add(b);
          // 縫線：一圈小虛線
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * TAU;
            const st = new THREE.Mesh(new THREE.CapsuleGeometry(0.0011, 0.006, 2, 6), soft('#eeeaf8'));
            st.position.set(Math.sin(ang) * rx * 1.13, dy + Math.sin(ang) * tilt * rx, Math.cos(ang) * rz * 1.2);
            st.rotation.y = ang + PI / 2; st.rotation.z = PI / 2;
            o.add(st);
          }
        }
        // 長方形銀扣＋小紫水晶
        const bk = G('buckle');
        const fr = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0042, 10, 36), metal('silver'));
        fr.scale.set(1.3, 0.95, 1); bk.add(fr);
        add(bk, new THREE.Mesh(new THREE.CapsuleGeometry(0.0022, 0.018, 3, 8), metal('silver')), -0.006, 0, 0.002);
        add(bk, gem('#a37ee0', 0.008, 1.2, 0.7), 0.012, 0, 0.006);
        bk.position.set(0, 0, rz * 1.22 + 0.004);
        o.add(bk);
        return o;
      };
      if (has(a, w)) {
        const o = make(w.rx, w.rz, w.h ?? 0.06);
        const holder = G('wrap_axis'); holder.add(o);
        if (w.axis === 'x') o.rotation.z = PI / 2;
        frameOn(g, a, w, holder);
        return g;
      }
      // 沒有耳朵：戴在頭右側的短髮圈
      const spot = headSpot(a, 1, 0.78, 0.45, 0.0);
      const o = make(0.03, 0.03, 0.05);
      o.rotation.x = PI / 2;
      spot.add(o); g.add(spot);
      return g;
    },
  },
  {
    id: 'eclipse_moon_cushion', name: '月牙座軟墊', cat: CAT.seat, tags: ['月亮', '旅行'], zones: ['seat'],
    build(a) {
      const g = G(this.id);
      const PAD = '#a093cf', STRAP = '#5f5a74';
      const make = (pts, r, zs = 1.4) => {
        const o = G('cushion');
        const curve = new THREE.CatmullRomCurve3(pts);
        // 蓬鬆軟墊：沿長度一節一節微微鼓起
        const tg = new THREE.TubeGeometry(curve, 48, r, 10, false);
        const p = tg.attributes.position, uv = tg.attributes.uv, tmp = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
          const u = uv.getX(i);
          const c = curve.getPoint(u);
          tmp.fromBufferAttribute(p, i).sub(c);
          const puff = 1 + 0.12 * Math.abs(Math.sin(u * PI * 6)) - 0.2 * (Math.min(u, 1 - u) < 0.04 ? 1 - Math.min(u, 1 - u) / 0.04 : 0);
          tmp.multiplyScalar(puff);
          p.setXYZ(i, c.x + tmp.x, c.y + tmp.y, c.z + tmp.z * zs);
        }
        tg.computeVertexNormals();
        o.add(new THREE.Mesh(tg, soft(PAD)));
        for (const u of [0, 1]) { const e = add(o, ball(r * 0.9, soft(PAD), 2), ...curve.getPoint(u).toArray()); e.scale.z *= zs; }
        // 銀色縫線（兩側）
        for (const side of [-1, 1]) {
          const line = [];
          for (let i = 0; i <= 40; i++) { const u = 0.04 + (0.92 * i) / 40; const c = curve.getPoint(u); line.push(c.clone().add(V(0, 0, side * r * zs * 1.02))); }
          o.add(pipe(line, 0.0022, metal('silver')));
        }
        // 珍珠鉚釘（每一節中間）
        for (let k = 0; k < 6; k++) { const u = (k + 0.5) / 6; const c = curve.getPoint(u); add(o, pearl(0.008), c.x, c.y + r * 0.95, c.z); }
        // 兩條深色固定帶
        for (const u of [0.28, 0.72]) {
          const c = curve.getPoint(u), t = curve.getTangent(u);
          const s = new THREE.Mesh(new THREE.TorusGeometry(r * 1.12, 0.009, 8, 32), soft(STRAP));
          s.position.copy(c); s.quaternion.setFromUnitVectors(V(0, 0, 1), t); s.scale.set(1, zs, 2.4);
          o.add(s);
          const bk = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.003, 8, 24), metal('silver'));
          bk.position.copy(c).add(V(0, 0, r * zs * 1.15)); bk.scale.set(1.25, 0.9, 1); o.add(bk);
        }
        return o;
      };
      const seat = fit3(a).seat;
      if (has(a, seat)) {
        const pts = [];
        for (let i = 0; i <= 14; i++) {
          const ang = PI * (1.2 + (0.6 * i) / 14);
          const s2 = (ang - PI * 0.97) / (PI * 1.06);
          const r = 0.52 - 0.2 * Math.sin(PI * s2) - 0.05;
          pts.push(V(Math.cos(ang) * r, Math.sin(ang) * r + 0.04, 0));
        }
        frameOn(g, a, { part: seat.part, pos: [0, 0, 0.09] }, make(pts, 0.05, 1.5));
        return g;
      }
      // 其他角色：身體下方前緣的一條小軟墊
      const y = -0.86 * a.R.y;
      const pts = [];
      for (let i = 0; i <= 12; i++) pts.push(ePoint(a, y, -1.15 + (2.3 * i) / 12, 0.045).p);
      g.add(make(pts, 0.042, 1.2));
      return g;
    },
  },
  {
    id: 'eclipse_moon_medal', name: '月影紀念墜', cat: CAT.charm, tags: ['月亮', '旅行'], zones: ['charm'],
    build(a) {
      const g = G(this.id);
      const host = G('medal_host');
      // 短鍊（幾個銀環）→ 圓形銀紫紀念牌 → 象牙白流蘇
      hang(g, host, V(0, 0, 0), (pv) => {
        for (let i = 0; i < 4; i++) { const l = add(pv, new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0018, 8, 16), metal('silver')), 0, -0.006 - i * 0.01, 0); l.rotation.y = (i % 2) * PI / 2; }
        const md = G('medal'); md.position.y = -0.068;
        const disc = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 12), cached('medalM', () => new THREE.MeshStandardMaterial({ color: '#b9a8de', roughness: 0.35, metalness: 0.5 })));
        disc.scale.set(0.03, 0.03, 0.0055); md.add(disc);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0038, 10, 40), metal('silver')); md.add(rim);
        const cm = crescent(0.017, metal('silver'), 0.2); cm.position.set(-0.004, 0.002, 0.004); cm.rotation.z = 0.4; md.add(cm);
        for (const [x, y, r] of [[0.012, 0.011, 0.005], [0.016, -0.008, 0.004], [0.004, -0.017, 0.003]]) { const st = sparkle(r, metal('#f2eefc')); st.position.set(x, y, 0.004); md.add(st); }
        add(md, new THREE.Mesh(new THREE.TorusGeometry(0.0045, 0.0015, 8, 16), metal('silver')), 0, 0.033, 0);
        pv.add(md);
        tasselOn(g, md, V(0, -0.032, 0), { len: 0.07, color: '#f1e9d8', cap: 'silver', strands: 6, r: 0.014 });
      }, { len: 0.06, stiff: 20, damp: 2.6, max: 0.8 });
      host.scale.setScalar(sc(a) * 1.9);
      const mh = fit3(a).moonHang;
      if (has(a, mh)) { frameOn(g, a, mh, host); return g; }
      const sg = sideGroup(a, 1, 0.035, -0.02);
      host.position.set(0, 0, 0.01);
      sg.add(host); g.add(sg);
      return g;
    },
  },
  // ───── 溪石水紋（推薦：泡泡螈） ─────
  {
    id: 'ripple_tunic', name: '珠繡水紋交襟衣', cat: CAT.clothes, tags: ['溪流', '水紋'], zones: ['torso', 'skirt'],
    build(a) {
      const g = G(this.id), f = fit3(a).garb;
      const TEAL = '#8fb2b0', BLUE = '#b5dcee', CREAM = '#f4eddc';
      const ax = a.pet === 'axolotl';
      // 上身：灰綠交襟（V 領往下收到胸前水晶上方，水晶完整露出）
      const yB = ax ? -0.14 : f.top - (f.top - f.bot) * 0.42;
      const dip = Math.max(0.05, f.top - yB - 0.005);
      const open = 0.62;
      const vTop = (th) => { const w = Math.abs(wrapTh(th)); const k = Math.max(0, 1 - w / open); return f.top - dip * (1 - (1 - k) ** 1.6); };
      const body = cloth(a, { top: vTop, bot: () => yB, lift: (th, v) => 0.02 + 0.004 * v, nTh: 96, nV: 8, color: TEAL, lining: '#729896' });
      g.add(body);
      // 奶油色交襟領：沿 V 領邊兩條寬滾邊，左片壓右片
      for (const [lo, hi, out] of [[-PI, 0.04, 0.004], [-0.04, PI, 0.0]]) {
        const pts = sweep(lo, hi, 0, 90);
        g.add(pipe(along(body, pts, out), 0.012, soft(CREAM)));
        g.add(pipe(along(body, pts.map(([th]) => [th, 0.1]), out + 0.006), 0.0024, metal('silver')));
      }
      // 下擺：2～3 層寬波浪裙片（上短下長），每層各自有下緣與小縫，愈往下愈鬆、愈外張；正前方留開口露出水晶與短腿
      const tiers = [
        { y0: yB + 0.02, len: 0.085, col: TEAL, lin: '#6c918f', lift: 0.028, flare: 0.03, ph: 0, amp: 0.0022, lag: 0.3 },
        { y0: yB - 0.045, len: 0.1, col: CREAM, lin: '#d9cfb8', lift: 0.04, flare: 0.05, ph: 1.1, amp: 0.0032, lag: 0.55 },
        { y0: yB - 0.11, len: 0.13, col: BLUE, lin: '#8db9cf', lift: 0.052, flare: 0.075, ph: 2.3, amp: 0.0042, lag: 0.8 },
      ];
      const tierFit = (t) => Math.max(t.y0 - t.len, -a.R.y * 0.96);
      const fOpen = ax ? 0.34 : 0.0;
      tiers.forEach((t, k) => {
        const th0 = fOpen, th1 = TAU - fOpen;
        const bot = (th) => { const w = Math.abs(wrapTh(th)); const corner = fOpen ? Math.min(1, (w - fOpen) / 0.3) : 1; const c2 = 1 - (1 - Math.max(0, corner)) ** 2; return t.y0 - (t.y0 - tierFit(t)) * (0.35 + 0.65 * c2) + 0.012 * Math.sin(th * 5 + t.ph); };
        const tc = cloth(a, { th0, th1, top: () => t.y0, bot, nTh: 110, nV: 10, lift: (th, v) => t.lift + 0.006 * v * v, flare: (th, v) => t.flare * v ** 1.7 * (1 + 0.25 * Math.sin(th * 5 + t.ph)), color: (th, v) => (v < 0.1 ? new THREE.Color(t.col).multiplyScalar(0.92).getHex() : t.col), lining: t.lin });
        g.add(tc);
        const hb = hemBreath(g, tc, a, { amp: t.amp, lag: t.lag, from: 0.25, limit: 0.008 + k * 0.003, phase0: t.ph });
        g.add(hb.ride(edgePipe(tc, sweep(th0, th1, 1, 120), 0.005, soft(k === 1 ? '#fbf6ea' : CREAM))));
        if (fOpen) for (const th of [th0, th1]) g.add(hb.ride(edgePipe(tc, down(th, 0, 1, 10), 0.005, soft(CREAM))));
        // 第二、三層下緣：珍珠；第三層：銀色水波刺繡
        if (k >= 1) { const n = 34; for (let i = 0; i <= n; i++) { const th = th0 + ((th1 - th0) * i) / n; const q = tc.userData.at(th, 0.97, 0.008); g.add(hb.pin(add(G('p'), pearl(0.0075), q.p.x, q.p.y, q.p.z))); } }
        if (k === 2) {
          const pts = []; for (let i = 0; i <= 120; i++) { const th = th0 + 0.1 + ((th1 - th0 - 0.2) * i) / 120; pts.push([th, 0.5 + 0.18 * Math.sin(th * 8)]); }
          g.add(hb.ride(pipe(along(tc, pts, 0.004), 0.0024, metal('silver'), false, 300)));
        }
      });
      // 水藍花形扣：在交襟重疊的一側
      const qc = body.userData.at(-0.3, 0.55, 0.02);
      const fl = flower(0.024, null, '#f8f1e6', 5, { petalMat: crystalM('#7fd8e6') });
      fl.position.copy(qc.p); orientTo(fl, qc.n); g.add(fl);
      return g;
    },
  },
  {
    id: 'ripple_gill_ribbons', name: '珍珠外鰓緞帶', cat: CAT.head, tags: ['溪流', '緞帶'], zones: ['side_bows'],
    build(a) {
      const g = G(this.id);
      const make = (sx) => {
        const o = G('gill_bow');
        const bw = bowKnot(g, 0.05, '#a9d5ea', { edge: '#f6efe0', center: '#f8f1e6', tailLen: 2.2 });
        o.add(bw);
        // 結心下的珍珠結：一小串珍珠往下垂（各自擺動）
        hang(g, o, V(0, -0.012, 0.012), (pv) => { for (let i = 0; i < 3; i++) add(pv, pearl(0.008 - i * 0.0012), 0, -0.01 - i * 0.014, 0); }, { len: 0.03, stiff: 22 + sx * 4, damp: 3, phase: sx });
        o.scale.setScalar(sc(a) * 1.45);
        return o;
      };
      const b = fit3(a).bows;
      if (b?.y != null) {
        // 頭部兩側、外鰓根部稍上方：在臉的輪廓外，飄帶往下、往後垂到外鰓後面
        for (const sx of [-1, 1]) {
          const q = ePoint(a, b.y, b.th * sx, b.lift);
          const spot = G('bow_spot'); spot.position.copy(q.p);
          orientTo(spot, V(sx * 0.82, 0.25, 0.5).normalize());
          spot.rotateZ(-0.35 * sx);
          spot.add(make(sx)); g.add(spot);
        }
        return g;
      }
      const bb = b || { fx: 0.8, fy: 0.3 };
      for (const sx of [-1, 1]) { const spot = headSpot(a, sx, bb.fx, bb.fy, 0.03); spot.add(make(sx)); g.add(spot); }
      return g;
    },
  },
  {
    id: 'ripple_river_stones', name: '溪石鑲嵌腰飾', cat: CAT.body, tags: ['溪流'], zones: ['waist'],
    build(a) {
      const g = G(this.id), s = fit3(a).sash;
      const tilt = s.tilt || 0;
      const y = (th) => s.y - tilt * Math.cos(th);
      const band = cloth(a, { top: (th) => y(th) + 0.024, bot: (th) => y(th) - 0.024, lift: s.lift + 0.012, nTh: 64, nV: 2, thick: 0.006, color: '#7d9fa0' });
      g.add(band);
      g.add(edgePipe(band, sweep(0, TAU, 0, 64), 0.004, metal('silver')));
      g.add(edgePipe(band, sweep(0, TAU, 1, 64), 0.004, metal('silver')));
      // 溪石：藍、青、灰，細銀框；中間夾珍珠
      const stoneM = (c) => cached(`stone${c}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.05, flatShading: true }));
      const cols = ['#6f9fc4', '#6cb7ad', '#a3a9b4', '#7bb2d0', '#8fb8a8', '#9aa0ae', '#6f9fc4'];
      const n = 7;
      for (let i = 0; i < n; i++) {
        const th = -1.25 + (2.5 * i) / (n - 1);
        const big = i === 3;
        const q = band.userData.at(th, 0.5, 0.008);
        const st = G('stone');
        const r = big ? 0.024 : 0.016 + 0.003 * (i % 2);
        const stone = ball(1, stoneM(cols[i]), 1); stone.scale.set(r * 1.15, r * 0.9, r * 0.55); st.add(stone);
        const bez = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 16), metal('silver')); bez.scale.set(r * 1.2, r * 0.95, r); st.add(bez);
        st.position.copy(q.p); orientTo(st, q.n); g.add(st);
        if (i < n - 1) { const q2 = band.userData.at(th + 2.5 / (n - 1) / 2, 0.5, 0.01); add(g, pearl(0.0075), q2.p.x, q2.p.y, q2.p.z); }
      }
      return g;
    },
  },
  {
    id: 'ripple_bubble_chain', name: '清溪泡泡垂鏈', cat: CAT.charm, tags: ['溪流', '泡泡'], zones: ['hipchain'],
    build(a) {
      const g = G(this.id), s = fit3(a).sash;
      const tilt = s.tilt || 0;
      // 掛在下擺側邊：短短一段、輕輕垂著（不擋胸前水晶與臉）
      const yA = s.y - tilt * Math.cos(1.1) - 0.05;
      const A = ePoint(a, yA, 0.72, s.lift + 0.045).p, B = ePoint(a, yA - 0.015, 1.45, s.lift + 0.05).p;
      const on = fit3(a).chain; if (on) [A, B].forEach((p, i) => p.set(...on[i]).add(a.C));
      // 兩端小銀扣
      for (const p of [A, B]) { const k = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0025, 8, 24), metal('silver')), p.x, p.y, p.z); k.userData.noClash = true; }
      // 中央小水滴（跟著弧底）
      const drop = G('mid_drop');
      const dp = G('drop_pivot'); drop.add(dp);
      add(dp, teardrop(0.011, 'silver', '#9fe8f0'), 0, -0.01, 0);
      (g.userData.drape ||= []).push(new Dangle(dp, { len: 0.02, stiff: 26, damp: 3 }));
      const bubble = cached('bubble', () => new THREE.MeshStandardMaterial({ color: '#bff3f6', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55, emissive: '#8fe0ea', emissiveIntensity: 0.15 }));
      beadChain(g, g, A, B, { sag: 0.028, links: 15, linkR: 0.004, beads: 3, beadR: 0.015, beadMat: bubble, pendant: drop });
      return g;
    },
  },

  // ───── 琥珀鱗衛（推薦：晶角龍） ─────
  {
    id: 'amber_scale_vest', name: '銅紋圓鱗護衣', cat: CAT.clothes, tags: ['守護', '鱗片'], zones: ['torso', 'skirt'],
    build(a) {
      const g = G(this.id), f = fit3(a).garb;
      const gap = 0.52;
      const lift = (th, v) => 0.016 + f.swell * v * v;
      const CH = metal('#dcae86'), CREAM = soft('#fbefdf');
      // 底布：奶油杏色（鱗片之間的縫看得到，但不再是暗棕）
      const base = cloth(a, { th0: gap, th1: TAU - gap, top: f.top, bot: f.bot + 0.02, lift, nTh: 72, nV: 10, color: '#efc497', lining: '#f6dcc0' });
      g.add(base);
      // 前襟與領口：奶油色軟滾邊（粗圓、像布包邊）
      g.add(edgePipe(base, sweep(gap, TAU - gap, 0, 72), 0.012, CREAM, 0.002));
      for (const th of [gap, TAU - gap]) g.add(edgePipe(base, down(th, 0, 1, 14), 0.011, CREAM, 0.002));
      g.add(edgePipe(base, sweep(gap, TAU - gap, 1, 72), 0.007, soft('#f3d2ad')));
      // 寬圓的水滴／花瓣鱗：三排，每片中間微鼓、邊緣薄而圓，片與片之間留小縫；上排壓下排
      const rows = 3, per = [9, 10, 9], step = (f.top - f.bot) / (rows + 0.3);
      const COLS = ['#f7c58f', '#f8cfa3', '#f5bb86'];
      for (let r = 0; r < rows; r++) {
        const n = per[r], span = TAU - 2 * gap - 0.16;
        for (let i = 0; i < n; i++) {
          const c = gap + 0.08 + (span * (i + 0.5)) / n + (r % 2 ? 0 : 0);
          const w2 = (span / n) * 0.47;
          const sc3 = patch(a, { c, w: w2, y0: f.top - 0.02 - r * step, len: step * 1.32, shape: 'leaf', lift: 0.026 + (rows - r) * 0.012, cup: 0.008, puff: 0.012, color: (th, v) => (v > 0.85 ? '#fbdcb8' : COLS[(i + r) % 3]), lining: '#e6ae7e', nTh: 16, nV: 10, thick: 0.005 });
          g.add(sc3);
          const hb2 = hemBreath(g, sc3, a, { amp: r === rows - 1 ? 0.0028 : 0.0016, lag: 0.3 + r * 0.15, from: 0.3, limit: 0.007, phase0: r * 1.3 + i * 0.4 });
          // 細圓邊（柔和香檳銅）＋淺刻紋
          const rim = []; for (let k = 0; k <= 24; k++) { const th = c - w2 + (2 * w2 * k) / 24; const pr = Math.max(0, 1 - Math.min(1, Math.abs(th - c) / w2) ** 2.4) ** 0.55; rim.push([th, Math.max(0.04, Math.min(1, pr / 1))]); }
          g.add(hb2.ride(pipe(along(sc3, rim.map(([th, v]) => [th, 0.999]), -0.002), 0.0032, CH)));
          g.add(hb2.ride(pipe(along(sc3, sweep(c - w2 * 0.45, c + w2 * 0.45, 0.55, 10), 0.0035), 0.0014, soft('#e9b88b'))));
          const q = sc3.userData.at(c, 0.18, 0.009);
          add(g, ball(0.0068, crystalM('#f5b25a'), 2), q.p.x, q.p.y, q.p.z);
        }
      }
      // 左右兩條短珍珠鏈（前襟兩側）
      for (const sx of [-1, 1]) {
        const A = base.userData.at(sx > 0 ? gap : TAU - gap, 0.15, 0.03).p, B = base.userData.at(sx > 0 ? gap + 0.62 : TAU - gap - 0.62, 0.2, 0.04).p;
        chainOn(g, g, A, B, { r: 0.0075, n: 10, sag: 0.03 });
        for (const p of [A, B]) add(g, ball(0.009, crystalM('#f0a640'), 1), p.x, p.y, p.z).userData.noClash = true;
      }
      return g;
    },
  },
  {
    id: 'amber_horn_bands', name: '琥珀雙角束環', cat: CAT.head, tags: ['守護'], zones: (a) => (fit3(a).rings && a.parts ? ['pair_top'] : ['crown']),
    build(a) {
      const g = G(this.id);
      pairHead(g, a, (sx, rx, rz, onPart) => {
        const o = G('horn_band');
        const h = Math.max(0.035, rx * 0.75);
        o.add(ringBand(rx * 1.05, rz * 1.05, h, metal('#dcae86'), metal('#e8c29c')));
        // 浮雕：中間一圈細紋
        const mid = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 24), soft('#f6d7b5'));
        mid.rotation.x = PI / 2; mid.scale.set(rx * 1.1, rz * 1.1, rx); o.add(mid);
        // 前方圓琥珀＋奶油色短緞帶＋珍珠
        const front = G('front'); front.position.set(0, 0, rz * 1.1 + 0.004);
        front.add(setGem('#f0a640', Math.max(0.011, rx * 0.26), '#dcae86', 1));
        const bw = bowKnot(g, Math.max(0.022, rx * 0.5), '#f3e6cc', { center: '#f8f1e6', tailLen: 1.6 });
        bw.position.set(0, -h * 0.5 - 0.006, 0.004); front.add(bw);
        o.add(front);
        if (!onPart) o.rotation.x = 0;
        return o;
      });
      return g;
    },
  },
  {
    id: 'amber_tail_sleeve', name: '銅邊尾鱗護套', cat: CAT.wing, tags: ['守護', '鱗片'], zones: ['tail'],
    build(a) {
      const g = G(this.id);
      const t = fit3(a).tail;
      const make = (r, count = 3, k0 = 0) => {
        const o = G('tail_sleeve');
        // 三節圓潤的軟節：每節是中間鼓、兩端收圓的軟環，外面一圈圓花瓣鱗；節與節之間奶油色軟帶
        for (let kk = 0; kk < count; kk++) {
          const k = count === 1 ? k0 : kk, single = count === 1;
          const y = single ? 0 : -k * r * 0.92, rr = single ? r : r * (1 - k * 0.1);
          const seg = G('seg'); seg.position.y = y;
          seg.add(ringBand(rr * 1.06, rr * 1.06, r * 0.7, soft('#f7c9a0'), null));
          for (let i = 0; i < 7; i++) {
            const ang = (i / 7) * TAU + k * 0.45;
            const sc2 = ball(1, soft(['#f7c58f', '#f8cfa3', '#f5bb86'][(i + k) % 3]), 2);
            sc2.scale.set(rr * 0.4, r * 0.34, rr * 0.13);
            sc2.position.set(Math.sin(ang) * rr * 1.13, -r * 0.06, Math.cos(ang) * rr * 1.13);
            sc2.rotation.y = ang; sc2.rotation.x = 0.22;
            seg.add(sc2);
          }
          if (single || k < 2) {
            const strap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 8, 28), soft('#fbefdf'));
            strap.rotation.x = PI / 2; strap.scale.set(rr * 1.1, rr * 1.1, r); strap.position.y = -r * 0.46; seg.add(strap);
            for (let i = 0; i < 4; i++) { const ang = (i / 4) * TAU + PI / 4; add(seg, ball(r * 0.055, crystalM('#f5b25a'), 2), Math.sin(ang) * rr * 1.18, -r * 0.46, Math.cos(ang) * rr * 1.18); }
          }
          o.add(seg);
        }
        return o;
      };
      // 小龍：三節各自套在尾巴的三個關節上，所以會順著尾巴的弧度彎
      const tl = a.parts?.tail;
      if (a.pet === 'dragon' && tl?.getObjectByName?.('tail_3')) {
        const segs = [tl, tl.getObjectByName('tail_1'), tl.getObjectByName('tail_2')];
        segs.forEach((sg, k) => {
          const rr = 0.085 - k * 0.013;
          const one = make(rr * 1.02, 1, k);
          one.rotation.x = -PI / 2; one.position.z = -0.06;
          const host = G('tail_host'); host.add(one);
          (g.userData.extra ||= []).push([sg, host]);
        });
        return g;
      }
      const o = make(t?.r ?? 0.08);
      if (has(a, t) || (t && a.mounts?.[t.mount])) { if (onTail(g, a, o)) return g; }
      // 沒有尾巴：做成側邊垂掛的鱗片吊飾
      const th = fit3(a).tailHang, on = has(a, th), sg = on ? G('side') : sideGroup(a, -1, 0.03, -0.02);
      hang(g, sg, V(0, 0, 0.03), (pv) => { o.scale.setScalar(0.5); o.position.y = -0.03; pv.add(o); add(pv, new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.003, 8, 24), metal('#dcae86')), 0, -0.006, 0); }, { len: 0.06, stiff: 22, damp: 3 });
      if (on) frameOn(g, a, th, sg); else g.add(sg);
      return g;
    },
  },
  {
    id: 'amber_petal_badge', name: '琥珀花瓣徽章', cat: CAT.charm, tags: ['守護', '花'], zones: ['brooch'],
    build(a) {
      const g = G(this.id);
      const o = G('petal_badge');
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * TAU;
        const pt = leafShape(0.032, 0.026, fabric('#f6eedf'), 0.3);
        pt.rotation.z = ang; pt.position.z = -0.002;
        o.add(pt);
        o.add(new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0015, 8, 24, 0.01), metal('#dcae86')));
      }
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0035, 8, 18), metal('#dcae86')), 0, 0, 0.006);
      const amber = teardrop(0.013, '#dcae86', '#f0a640'); amber.rotation.z = PI; amber.position.set(0, -0.014, 0.012); amber.scale.z = 0.7; o.add(amber);
      // 兩條奶油色短緞帶
      for (const sx of [-1, 1]) {
        const r = streamer(g, { len: 0.07, w: 0.018, color: '#f3e6cc', twist: 0.5 * sx, droop: 0.4, curl: 0.006, seg: 12, amp: 0.008, phase: sx });
        r.rotation.z = -PI / 2 + 0.3 * sx; r.position.set(0.006 * sx, -0.026, -0.004); o.add(r);
      }
      o.scale.setScalar(sc(a) * 1.25);
      const c = chestSpot(a, 1, -0.01); c.add(o); g.add(c);
      return g;
    },
  },
  // ───── 極光浮紗（推薦：星鈴水母） ─────
  {
    id: 'aurora_gauze', name: '珠露極光罩紗', cat: CAT.clothes, tags: ['極光', '薄紗'],
    zones: (a) => { const F = fit3(a); if (F.veil && a.parts) return ['torso', 'skirt']; if (F.shellwrap && a.parts) return ['shellwrap']; return a.pet === 'ray' ? ['back'] : ['back', 'crown']; },
    build(a) {
      const g = G(this.id), F = fit3(a), f = F.garb;
      const cA = new THREE.Color('#bfe6fb'), cB = new THREE.Color('#d6c4f4'), cC = new THREE.Color('#f7c6dc'), c = new THREE.Color();
      const grad = (th, v) => (v < 0.5 ? c.copy(cA).lerp(cB, v * 2) : c.copy(cB).lerp(cC, (v - 0.5) * 2)).getHex();
      const h = F.veil && a.parts ? F.veil : null;
      let veil, th0 = 0, th1 = TAU;
      if (h) {
        // 從傘頂披下，前面圓拱開口露出臉；下擺蓋過傘緣、呈波浪
        const bot = (th) => {
          const w = wrapTh(th);
          // 圓潤拱形：拱頂圓、與下擺接合處平順（沒有尖角）；下擺是少數幾個寬而緩的大波浪
          const r = Math.min(1, Math.abs(w) / (h.open * 1.3));
          const sArch = Math.min(1, 1.12 * (1 - r * r) ** 1.15);
          // 低多邊形試做：前緣拱形與下擺都加上跟水母傘緣同頻（10 瓣）的柔和波浪
          const wave = Math.sin(th * 10 + 0.6);
          return h.hem + 0.026 * wave * (1 - sArch) + (h.arch - h.hem) * sArch + 0.032 * Math.cos((th - PI) * 7) * Math.min(1, sArch * 1.6) * (1 - 0.3 * sArch);
        };
        // 下擺附近再加一點內外起伏（像傘緣荷葉邊），越靠近衣緣越明顯
        const ruffle = (th, v) => 0.012 * Math.sin(th * 10 + 0.6 - PI / 2) * Math.max(0, (v - 0.55) / 0.45) ** 1.5;
        veil = cloth(a, { top: h.top, bot, nV: 16, nTh: 260, lift: (th, v, y) => 0.03 + h.hemLift * Math.max(0, (0.2 - y) / 0.4) ** 1.6 + ruffle(th, v), color: grad, material: gauzeM(), thick: 0 });
      } else if (F.shellwrap && has(a, F.shellwrap)) {
        return snailVeil(g, a, F.shellwrap, grad);
      } else if (a.pet === 'ray' && a.parts) {
        // 魟魚：披在背面（雙鰭之間），從頭後往尾巴方向垂，下緣多一點離身的飄
        th0 = PI - 1.2; th1 = PI + 1.2;
        veil = cloth(a, { th0, th1, top: (th) => 0.3 - 0.06 * ((th - PI) / 1.2) ** 2, bot: (th) => -0.33 + 0.015 * Math.sin(th * 5), nV: 14, nTh: 72, lift: (th, v) => 0.022 + 0.05 * v ** 1.6, flare: (th, v) => 0.03 * v * v, color: grad, material: gauzeM(), thick: 0 });
      } else {
        // 頭紗：從頭頂往後披，蓋過後腦勺與背部；正面敞開、兩側前緣圓順地框住臉
        th0 = 1.2; th1 = TAU - 1.2;
        const crown = 0.82 * a.R.y;
        const top = (th) => { const k = Math.abs(wrapTh(th - PI)) / (PI - 1.2); return crown - 0.3 * a.R.y * k ** 2.2; };
        veil = cloth(a, { th0, th1, top, bot: (th) => f.bot - 0.04 + 0.016 * Math.sin(th * 5), nV: 16, nTh: 80, lift: (th, v) => 0.02 + 0.07 * v ** 1.5, flare: (th, v) => 0.05 * v * v, color: grad, material: gauzeM(), thick: 0 });
        // 頭頂細珍珠髮帶（固定頭紗）
        g.add(pearlRow(along(veil, sweep(th0 + 0.05, th1 - 0.05, 0.0, 40), 0.008), 0.0055, 0.016));
      }
      const mesh = veil.userData.outer;
      mesh.renderOrder = 3;
      g.add(veil);
      // 頂部固定、越往下越飄：波沿著傘緣傳遞，跟著上下浮動延遲
      const vtop = h ? h.top : a.pet === 'ray' ? 0.3 : 0.82 * a.R.y;
      const vbot = h ? h.hem : a.pet === 'ray' ? -0.33 : f.bot - 0.04;
      const wfn = (p) => Math.min(1, Math.max(0, (vtop - (p.y - a.C.y)) / (vtop - vbot + 0.02))) ** 1.6;
      const fl = new Flutter(mesh, { weight: wfn, phase: (p) => Math.atan2(p.x - a.C.x, p.z - a.C.z), dir: (p) => V(p.x - a.C.x, 0.25, p.z - a.C.z).normalize(), amp: 0.013, lag: 0.8, speed: 1.2, wave: 2, limit: 0.035 });
      (g.userData.drape ||= []).push(fl);
      const ride = (m) => { (g.userData.drape ||= []).push(new Flutter(m, { weight: wfn, phase: (p) => Math.atan2(p.x - a.C.x, p.z - a.C.z), dir: (p) => V(p.x - a.C.x, 0.25, p.z - a.C.z).normalize(), amp: 0.013, lag: 0.8, speed: 1.2, wave: 2, limit: 0.035 })); return m; };
      // 虹彩細邊（下擺）＋珍珠＋透明水滴；銀色葉紋點綴
      const irid = cached('irid', () => new THREE.MeshStandardMaterial({ color: '#e9f4ff', roughness: 0.15, metalness: 0.55, emissive: '#c9b8ff', emissiveIntensity: 0.25 }));
      const hemS = sweep(th0, th1, 1, 96);
      const edge = ride(pipe(along(veil, hemS, 0.0), 0.0035, irid, false, 220)); edge.renderOrder = 4;
      g.add(edge);
      const N = h ? 30 : 18;
      for (let i = 0; i < N; i++) {
        const th = th0 + ((th1 - th0) * (i + 0.5)) / N;
        const q = veil.userData.at(th, 1, 0.004);
        const holder = G('hem_pt'); holder.position.copy(q.p); g.add(holder);
        fl.follow(holder);
        holder.add(pearl(i % 3 === 1 ? 0.009 : 0.0065));
        if (i % 3 === 1) hang(g, holder, V(0, -0.006, 0), (pv) => add(pv, teardrop(0.0085, 'silver'), 0, -0.004, 0), { len: 0.02, stiff: 20, damp: 2.5, phase: i });
      }
      // 開口邊（水母）：珍珠沿拱形
      const leafM2 = metal('#e4e8f4');
      for (let i = 0; i < (h ? 10 : 7); i++) {
        const th = h ? PI + (i - 4.5) * 0.42 : th0 + 0.4 + ((th1 - th0 - 0.8) * i) / 6;
        const q = veil.userData.at(th, h ? 0.42 : 0.4, 0.004);
        const lf = G('leaf_motif');
        for (const k of [-1, 1]) { const l = leafShape(0.026, 0.012, leafM2, 0.05); l.rotation.z = k * 0.6; lf.add(l); }
        lf.add(pipe([V(0, -0.012, 0), V(0, 0.004, 0.001), V(0.003, 0.02, 0.002)], 0.0012, leafM2));
        lf.position.copy(q.p); orientTo(lf, q.n);
        g.add(fl.follow(lf));
      }
      return g;
    },
  },
  {
    id: 'aurora_side_knot', name: '晶心極光側結', cat: CAT.head, tags: ['極光', '薄紗'], zones: ['head_r'],
    build(a) {
      const g = G(this.id);
      const lil = cached('lilacGlass', () => new THREE.MeshStandardMaterial({ color: '#d8c4f6', roughness: 0.42, metalness: 0.08, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, emissive: '#b49be8', emissiveIntensity: 0.12 }));
      const o = G('side_knot');
      const bw = bowKnot(g, 0.06, '#d8c4f6', { material: lil, pearlEdge: true, tailLen: 1.9 });
      bw.traverse((m) => { if (m.isMesh && m.material === lil) m.renderOrder = 3; });
      o.add(bw);
      add(o, gem('#7fe6e6', 0.016, 1.2, 0.6), 0, 0, 0.018);
      hang(g, o, V(0, -0.014, 0.012), (pv) => { add(pv, pearl(0.006), 0, -0.006, 0); add(pv, teardrop(0.01, 'silver', '#bff3f6'), 0, -0.014, 0); }, { len: 0.03, stiff: 22, damp: 2.8 });
      o.scale.setScalar(sc(a) * 1.6);
      const spot = headSpot(a, 1, 0.7, 0.55, 0.035);
      spot.add(o); g.add(spot);
      return g;
    },
  },
  {
    id: 'aurora_ice_cuffs', name: '冰滴觸手環', cat: CAT.wing, tags: ['極光', '露水'], zones: ['cuffs'],
    build(a) {
      const g = G(this.id);
      const make = (r, hangDrops = true) => {
        const o = G('ice_cuff');
        o.add(ringBand(r * 1.1, r * 1.1, r * 0.55, cached('cuffGlass', () => new THREE.MeshStandardMaterial({ color: '#e7dcfb', roughness: 0.25, transparent: true, opacity: 0.8, side: THREE.DoubleSide })), null));
        for (let i = 0; i < 6; i++) { const ang = (i / 6) * TAU; const d = gem('#c9b2f2', r * 0.3, 1.4, 0.45); d.position.set(Math.sin(ang) * r * 1.2, 0, Math.cos(ang) * r * 1.2); d.rotation.y = ang; o.add(d); }
        for (const y of [-r * 0.32, r * 0.32]) { const pts = []; for (let i = 0; i < 16; i++) { const ang = (i / 16) * TAU; pts.push(V(Math.sin(ang) * r * 1.16, y, Math.cos(ang) * r * 1.16)); } o.add(pearlRow(pts, r * 0.09)); }
        if (hangDrops) for (let i = 0; i < 3; i++) {
          const ang = (i - 1) * 0.8;
          hang(g, o, V(Math.sin(ang) * r * 1.18, -r * 0.36, Math.cos(ang) * r * 1.18), (pv) => add(pv, teardrop(r * 0.16, 'silver'), 0, -r * 0.05, 0), { len: r * 0.3, stiff: 22 + i * 4, damp: 2.6, phase: i * 1.3 });
        }
        return o;
      };
      const feet = fit3(a).feet;
      if (has(a, feet?.[0]) && !feet[0].flat) { pairOn(g, a, feet, (sx, s) => make(s.r)); return g; }
      // 沒有觸手或腳：改成身體兩側的冰晶肩飾
      for (const sx of [-1, 1]) { const sg = sideGroup(a, sx, 0.02, a.girth ? -0.03 : 0.05); const o = make(0.04); o.rotation.x = PI / 2; o.scale.set(1, 1, 0.6); sg.add(o); g.add(sg); }
      return g;
    },
  },
  {
    id: 'aurora_pearl_festoon', name: '極光珍珠弧鏈', cat: CAT.charm, tags: ['極光', '珍珠'], zones: ['rimchain'],
    build(a) {
      const g = G(this.id), F = fit3(a);
      const irid = cached('iridFlower', () => new THREE.MeshStandardMaterial({ color: '#f1eaff', roughness: 0.18, metalness: 0.45, emissive: '#bfd8ff', emissiveIntensity: 0.2 }));
      let pts;
      if (F.rim && a.parts) pts = [-0.95, -0.32, 0.32, 0.95].map((th) => V(Math.sin(th) * F.rim.r, F.rim.y - 0.02, Math.cos(th) * F.rim.r).add(a.C));
      else pts = [-0.85, -0.28, 0.28, 0.85].map((th) => ePoint(a, F.garb.top - 0.03 - 0.02 * Math.abs(th), th, 0.045).p);
      for (let k = 0; k < 3; k++) {
        let pendant = null;
        if (k === 1) {
          pendant = G('center');
          const pv = G('pv'); pendant.add(pv);
          add(pv, pearl(0.008), 0, -0.006, 0);
          add(pv, teardrop(0.012, 'silver', '#d4f4ff'), 0, -0.016, 0);
          (g.userData.drape ||= []).push(new Dangle(pv, { len: 0.03, stiff: 22, damp: 2.8 }));
        }
        chainOn(g, g, pts[k], pts[k + 1], { r: 0.0072, n: 13, sag: k === 1 ? 0.04 : 0.03, pendant });
      }
      // 兩端虹彩小花扣；中間兩個接點小珍珠
      pts.forEach((p, i) => {
        const end = i === 0 || i === 3;
        const o = end ? flower(0.022, null, '#f8f1e6', 5, { petalMat: irid }) : pearl(0.011);
        o.position.copy(p);
        if (end) orientTo(o, V(p.x - a.C.x, 0, p.z - a.C.z).normalize());
        noClash(o);
        g.add(o);
      });
      return g;
    },
  },

  // ───── 秋實苔衣（推薦：芽芽靈） ─────
  {
    id: 'moss_leaf_coat', name: '金脈層葉外衣', cat: CAT.clothes, tags: ['森林', '秋天'], zones: ['torso', 'skirt'],
    build(a) {
      const g = G(this.id), f = fit3(a).garb;
      const MOSS = '#7d9a52', MOSS_D = '#6a8745', TERRA = '#c7754f', GOLD = metal('gold');
      const gap = 0.42;
      const base = cloth(a, { th0: gap, th1: TAU - gap, top: f.top, bot: f.bot, lift: (th, v) => 0.018 + f.swell * v * v, nTh: 80, nV: 10, color: MOSS_D, lining: TERRA });
      g.add(base);
      g.add(edgePipe(base, sweep(gap, TAU - gap, 0, 46), 0.0065, fabric(TERRA)));
      // 層層葉片：葉尖朝下、外層苔綠、裡層赤陶；香檳金葉脈；葉尖琥珀露珠；葉尖輕輕擺動
      const rows = 3, step = (f.top - f.bot) / (rows + 0.3), per = [7, 8, 8];
      for (let r = 0; r < rows; r++) {
        const n = per[r], span = TAU - 2 * gap - 0.06, w = (span / n) * 0.6;
        for (let i = 0; i < n; i++) {
          const c = gap + 0.03 + (span * (i + 0.5)) / n + (r % 2 ? span / n / 2 : 0) * (i < n - 1 ? 1 : 0);
          const lf = patch(a, { c, w, y0: f.top - r * step + 0.004, len: step * 1.45, shape: 'leaf', lift: 0.026 + (rows - r) * 0.012, cup: 0.016, puff: 0.01, color: (th, v) => ((i + r) % 2 ? (v > 0.7 ? '#8fae60' : MOSS) : v > 0.7 ? '#97b566' : '#86a45a'), lining: TERRA, nTh: 16, nV: 10 });
          g.add(lf);
          const hb2 = hemBreath(g, lf, a, { amp: 0.0035, lag: 0.35 + r * 0.15, from: 0.15, limit: 0.009, phase0: i * 0.7 + r });
          g.add(hb2.ride(pipe(along(lf, down(c, 0.02, 0.9, 8), 0.004), 0.0022, GOLD)));
          for (const k of [-1, 1]) g.add(hb2.ride(pipe(along(lf, [[c, 0.35], [c + k * w * 0.45, 0.6]], 0.004), 0.0013, GOLD, false, 4)));
          g.add(hb2.ride(edgePipe(lf, sweep(c - w, c + w, 1, 24), 0.0028, soft('#a9c47a'))));
          const q = lf.userData.at(c, 1, 0.008);
          g.add(hb2.pin(add(G('dew'), ball(0.0072, crystalM('#f2a640'), 2), q.p.x, q.p.y, q.p.z)));
        }
      }
      // 前襟：赤陶內裡翻出的細邊＋香檳金細線
      for (const th of [gap, TAU - gap]) { g.add(edgePipe(base, down(th, 0, 1, 10), 0.008, fabric(TERRA))); g.add(pipe(along(base, down(th, 0.02, 0.98, 10), 0.012), 0.0022, GOLD)); }
      return g;
    },
  },
  {
    id: 'moss_berry_sash', name: '漿果珍珠束帶', cat: CAT.body, tags: ['森林', '秋天'], zones: ['waist'],
    build(a) {
      const g = G(this.id), s = fit3(a).sash;
      const tilt = s.tilt || 0, y = (th) => s.y - tilt * Math.cos(th);
      const band = cloth(a, { top: (th) => y(th) + 0.028, bot: (th) => y(th) - 0.028, lift: s.lift + 0.016, nTh: 64, nV: 2, thick: 0.007, color: '#e3cf9f', lining: '#cbb27e' });
      g.add(band);
      // 縫線：上下兩排短線
      for (const v of [0.18, 0.82]) for (let i = 0; i < 44; i++) {
        const q1 = band.userData.at((i / 44) * TAU, v, 0.002), q2 = band.userData.at(((i + 0.5) / 44) * TAU, v, 0.002);
        const st = pipe([q1.p, q2.p], 0.0014, fabric('#fbf3df'), false, 2); g.add(st);
      }
      g.add(edgePipe(band, sweep(0, TAU, 0, 64), 0.0035, fabric('#c9a96a')));
      g.add(edgePipe(band, sweep(0, TAU, 1, 64), 0.0035, fabric('#c9a96a')));
      // 正側：銅葉座＋紅、奶油漿果＋珍珠
      const cl = G('berries');
      for (const [k, ang] of [[-1, -0.5], [1, 0.4]]) { const l = leafShape(0.045, 0.026, metal('copper'), 0.2); l.rotation.z = PI / 2 + ang + (k > 0 ? PI : 0) * 0; l.rotation.z = k > 0 ? -1.2 : 1.2; l.position.z = -0.002; cl.add(l); }
      for (const [x, y2, r, c] of [[-0.012, 0.006, 0.011, '#c8453c'], [0.008, 0.01, 0.01, '#d9584a'], [0.0, -0.008, 0.012, '#b93a36'], [0.018, -0.006, 0.008, '#f3e4c8'], [-0.02, -0.01, 0.0075, '#f3e4c8']]) {
        const b = ball(r, cached(`berry${c}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.32, metalness: 0.05 })), 2); b.position.set(x, y2, 0.01); cl.add(b);
        add(cl, ball(r * 0.18, fabric('#3d2a1c'), 0), x, y2 + r * 0.9, 0.012);
      }
      add(cl, pearl(0.009), 0.026, 0.008, 0.008);
      add(cl, pearl(0.007), -0.03, 0.01, 0.006);
      const q = band.userData.at(0.55, 0.5, 0.012);
      cl.position.copy(q.p); orientTo(cl, q.n); cl.scale.setScalar(sc(a) * 1.3); g.add(cl);
      // 結尾垂下兩條短帶（燕麥色、尾端漿果）
      for (const [k, len] of [[0, 0.1], [1, 0.08]]) {
        const st = streamer(g, { len, w: 0.02, color: '#e3cf9f', twist: 0.3, droop: 1.6, curl: 0.006, seg: 12, amp: 0.01, phase: k * 2 });
        const q2 = band.userData.at(0.75 + k * 0.08, 0.7, 0.014);
        const holder = G('tail'); holder.position.copy(q2.p); orientTo(holder, q2.n); st.rotation.z = -PI / 2 - 0.2 + k * 0.3; holder.add(st); g.add(holder);
      }
      return g;
    },
  },
  {
    id: 'moss_seed_booties', name: '種殼小腳套', cat: CAT.seat, tags: ['森林', '秋天'], zones: ['feet'],
    build(a) {
      const g = G(this.id);
      const make = (r) => {
        const o = G('bootie');
        // 種殼：上寬下圓的殼，表面有縱向稜線
        const pts = [];
        for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector2(Math.max(0.0005, r * 1.15 * Math.sin(Math.min(1, t * 1.15) * PI * 0.5) ** 0.7), -r * 1.15 + t * r * 1.45)); }
        const geo = new THREE.LatheGeometry(pts, 28);
        const P = geo.attributes.position;
        for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); const ang = Math.atan2(x, z); const k = 1 + 0.035 * (0.5 + 0.5 * Math.cos(ang * 6)); P.setX(i, x * k); P.setZ(i, z * k); }
        geo.computeVertexNormals();
        o.add(new THREE.Mesh(geo, cached('husk2', () => new THREE.MeshStandardMaterial({ color: '#d2b286', roughness: 0.78, side: THREE.DoubleSide }))));
        // 上緣燕麥色翻邊＋奶油縫線
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(r * 1.12, r * 0.18, 8, 18), fabric('#e6d3a6')); cuff.rotation.x = PI / 2; cuff.position.y = r * 0.3; o.add(cuff);
        for (let i = 0; i < 14; i++) { const ang = (i / 14) * TAU; const st = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.025, r * 0.17, 2, 6), fabric('#fbf3df')); st.position.set(Math.sin(ang) * r * 1.0, -r * 0.2, Math.cos(ang) * r * 1.0); st.rotation.y = ang + PI / 2; st.rotation.z = PI / 2; o.add(st); }
        // 種子鈕扣
        const seed = ball(1, fabric('#8a5a36'), 1); seed.scale.set(r * 0.16, r * 0.24, r * 0.1); seed.position.set(0, 0, r * 1.12); o.add(seed);
        return o;
      };
      const feet = fit3(a).feet;
      if (has(a, feet?.[0]) && !feet[0].flat) { pairOn(g, a, feet, (sx, s) => make(s.r * 0.95)); return g; }
      for (const sx of [-1, 1]) {
        const q = ePoint(a, -0.9 * a.R.y, 0.45 * sx, 0.0);
        const o = make(0.05 * sc(a)); o.position.copy(q.p).add(V(0, -0.01, 0)); g.add(o);
      }
      return g;
    },
  },
  {
    id: 'moss_autumn_brooch', name: '秋實枝葉胸針', cat: CAT.charm, tags: ['森林', '秋天'], zones: ['brooch'],
    build(a) {
      const g = G(this.id);
      const o = G('autumn_brooch');
      o.add(pipe([V(-0.03, -0.024, 0), V(-0.006, -0.002, 0.004), V(0.02, 0.022, 0.002)], 0.0035, metal('#b78a4a')));
      for (const [x, y, rz, s] of [[-0.004, 0.004, 0.7, 1], [0.012, 0.012, -0.5, 0.85], [-0.016, -0.01, 1.7, 0.75]]) {
        const l = leafShape(0.05 * s, 0.03 * s, metal(s === 1 ? 'gold' : '#c99a58'), 0.18);
        l.position.set(x, y, 0.002); l.rotation.z = rz; o.add(l);
        o.add(pipe([V(x, y, 0.009), V(x - Math.sin(rz) * 0.04 * s, y + Math.cos(rz) * 0.04 * s, 0.012)], 0.0012, metal('#a7773c')));
        osc(g, l, { axis: 'x', amp: 0.06, speed: 1.4, phase: x * 90 });
      }
      const seed = teardrop(0.012, 'copper', '#e0902e'); seed.rotation.z = 2.4; seed.position.set(0.006, -0.012, 0.012); o.add(seed);
      add(o, pearl(0.01), -0.014, 0.012, 0.012);
      o.scale.setScalar(sc(a) * 1.35);
      const c = chestSpot(a, 1, 0.0); c.add(o); g.add(c);
      return g;
    },
  },
  // ───── 晨露花舞（推薦：夢織蛾） ─────
  {
    id: 'bloom_bodice', name: '珠緣花瓣胸衣', cat: CAT.clothes, tags: ['花', '露水'], zones: ['torso', 'skirt'],
    build(a) {
      const g = G(this.id), f = fit3(a).garb;
      const APR = '#ffd2b0', IVO = '#fffaf2', SAGE = '#b3c79c', GOLD = metal('gold');
      const base = cloth(a, { top: f.top - 0.05, bot: f.bot, lift: (th, v) => 0.016 + f.swell * v * v, nTh: 80, nV: 10, color: (th, v) => (v > 0.7 ? SAGE : '#f3d9c3'), lining: '#e7c7ad' });
      g.add(base);
      // 杯狀花瓣：兩層，瓣尖朝上微微外翻，杏桃與象牙交錯；金色瓣緣、花脈、瓣尖露珠與珍珠
      for (const [layer, n, off, lenK, lift0] of [[0, 7, 0, 1.0, 0.03], [1, 7, PI / 7, 0.8, 0.048]]) {
        const w = (TAU / n) * 0.58;
        for (let i = 0; i < n; i++) {
          const c = (i / n) * TAU + off;
          const front = Math.cos(c) > 0.9 && layer === 0;
          const len = (f.top - f.bot + 0.03) * lenK * (front ? 0.82 : 1);
          const pt = patch(a, { c, w, y0: f.bot + 0.01, len, dir: 1, shape: 'round', lift: lift0, cup: 0.05, puff: 0.01, glow: '#5a3a2c', color: (th, v) => (layer ? (v < 0.3 ? '#fbf4ea' : IVO) : v < 0.3 ? '#f8cfae' : APR), lining: layer ? '#efdcc8' : '#eab08c', nTh: 18, nV: 10 });
          g.add(pt);
          const hb2 = hemBreath(g, pt, a, { amp: 0.003, lag: 0.4 + layer * 0.2, from: 0.2, limit: 0.008, up: true, phase0: c * 2 });
          g.add(hb2.ride(edgePipe(pt, sweep(c - w, c + w, 0, 28), 0.0026, GOLD)));
          g.add(hb2.ride(pipe(along(pt, down(c, 0.1, 0.95, 8), 0.004), 0.0014, metal('#e8c98f'))));
          const q = pt.userData.at(c, 0.03, 0.008);
          g.add(hb2.pin(add(G('tip'), layer ? pearl(0.0075) : ball(0.0075, glassM(), 2), q.p.x, q.p.y, q.p.z)));
        }
      }
      // 鼠尾草綠花萼：下緣一圈尖萼片（朝下）
      for (let i = 0; i < 14; i++) {
        const th = (i / 14) * TAU;
        const q = base.userData.at(th, 0.95, 0.02);
        const pv = G('sepal'); pv.position.copy(q.p); orientTo(pv, q.n);
        const sp = leafShape(0.06, 0.05, leafM(SAGE), 0.25); sp.rotation.z = PI; pv.add(sp);
        g.add(pv);
      }
      // 花瓣根部一排珍珠（腰線）
      g.add(pearlRow(along(base, sweep(0, TAU, 0.93, 60), 0.05), 0.0075, 0.02));
      return g;
    },
  },
  {
    id: 'bloom_calyx_cuffs', name: '花萼觸角環', cat: CAT.head, tags: ['花'], zones: (a) => (fit3(a).rings && a.parts ? ['pair_top'] : ['crown']),
    build(a) {
      const g = G(this.id);
      pairHead(g, a, (sx, rx, rz) => {
        const o = G('calyx_cuff');
        const r = Math.max(rx, rz);
        // 綠色花萼杯（尖萼往上）＋象牙花瓣＋杏桃珠＋金邊＋珍珠花蕊
        for (let i = 0; i < 6; i++) { const ang = (i / 6) * TAU; const sp = leafShape(r * 1.6, r * 1.1, leafM('#9fb486'), 0.3); sp.position.set(Math.sin(ang) * r * 1.05, -r * 0.6, Math.cos(ang) * r * 1.05); sp.rotation.y = ang; sp.rotation.x = -0.35; o.add(sp); }
        for (let i = 0; i < 5; i++) { const ang = (i / 5) * TAU + 0.3; const pt = leafShape(r * 1.5, r * 1.3, fabric('#f8efe2'), 0.35); pt.position.set(Math.sin(ang) * r * 1.15, -r * 0.2, Math.cos(ang) * r * 1.15); pt.rotation.y = ang; pt.rotation.x = -0.6; o.add(pt); }
        o.add(ringBand(r * 1.12, r * 1.12, r * 0.35, metal('gold')).translateY(-r * 0.55));
        const bead = ball(r * 0.36, cached('apricotBead', () => new THREE.MeshStandardMaterial({ color: '#f2a97a', roughness: 0.3, metalness: 0.1 })), 2); bead.position.set(0, -r * 0.55, r * 1.25); o.add(bead);
        for (let i = 0; i < 4; i++) { const ang = (i / 4) * TAU + PI / 4; add(o, pearl(r * 0.16), Math.sin(ang) * r * 1.0, r * 0.75, Math.cos(ang) * r * 1.0); o.add(pipe([V(Math.sin(ang) * r * 0.9, -r * 0.1, Math.cos(ang) * r * 0.9), V(Math.sin(ang) * r * 1.0, r * 0.7, Math.cos(ang) * r * 1.0)], r * 0.04, metal('gold'))); }
        return o;
      });
      return g;
    },
  },
  {
    id: 'bloom_dew_charms', name: '翅緣晨露垂飾', cat: CAT.wing, tags: ['花', '露水'], zones: ['wingcharm'],
    build(a) {
      const g = G(this.id);
      const make = (sx) => {
        const o = G('dew_charm');
        // 金色小夾＋花萼帽＋短珍珠弧＋三顆不同長度的透明水滴
        const clip = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.05, 3, 6), metal('gold')); clip.rotation.z = PI / 2; o.add(clip);
        add(o, flower(0.016, '#f5c09c', '#f8f1e6', 5), 0, 0.002, 0.01);
        chainOn(g, o, V(-0.03, -0.004, 0.006), V(0.03, -0.004, 0.006), { r: 0.0058, n: 9, sag: 0.018 });
        [-0.024, 0, 0.024].forEach((x, i) => {
          hang(g, o, V(x, -0.008, 0.004), (pv) => {
            const len = [0.022, 0.036, 0.026][i];
            pv.add(pipe([V(0, 0, 0), V(0, -len, 0)], 0.0012, metal('gold'), false, 2));
            add(pv, teardrop(0.0095, 'calyx'), 0, -len, 0);
          }, { len: 0.03, stiff: 18 + i * 5, damp: 2.4, max: 0.9, phase: i * 1.4 + sx });
        });
        o.scale.setScalar(sc(a) * 1.4);
        return o;
      };
      const w = fit3(a).wings;
      if (has(a, w?.[0])) { pairOn(g, a, w, (sx) => make(sx)); return g; }
      // 沒有翅膀：掛在兩側肩上
      for (const sx of [-1, 1]) { const sg = sideGroup(a, sx, 0.03, 0.16); sg.add(make(sx)); g.add(sg); }
      return g;
    },
  },
  {
    id: 'bloom_dew_brooch', name: '晨露花心胸針', cat: CAT.charm, tags: ['花', '露水'], zones: ['brooch'],
    build(a) {
      const g = G(this.id);
      const o = G('dew_brooch');
      for (const [ang, s] of [[-1.9, 1], [1.9, 0.9]]) { const l = leafShape(0.04 * s, 0.024 * s, leafM('#8fae78'), 0.2); l.rotation.z = ang; l.position.z = -0.004; o.add(l); osc(g, l, { axis: 'x', amp: 0.07, speed: 1.5, phase: ang }); }
      for (let i = 0; i < 3; i++) { const p = leafShape(0.036, 0.034, fabric(i === 0 ? '#f5c09c' : '#f8efe2'), 0.35); p.rotation.z = (i / 3) * TAU; o.add(p); }
      add(o, ball(0.011, crystalM('#7fd6a4'), 2), 0, 0, 0.014);
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0022, 8, 16), metal('gold')), 0, 0, 0.012);
      o.scale.setScalar(sc(a) * 1.35);
      const c = chestSpot(a, 1, 0.03); c.add(o); g.add(c);
      return g;
    },
  },
  // ───── 洋流織帶（推薦：浮光魟） ─────
  {
    id: 'current_back_tunic', name: '銀紋流線背罩衣', cat: CAT.clothes, tags: ['海洋', '洋流'],
    zones: (a) => (fit3(a).tunic && a.parts ? ['torso', 'skirt'] : ['back']),
    build(a) {
      const g = G(this.id), F = fit3(a), f = F.garb;
      const NAVY = '#3f4682', NAVY_D = '#343a70', RICE = fabric('#f1e6d2'), SB = metal('#b9cbe6');
      const h = F.tunic && a.parts ? F.tunic : null;
      let c, edges, th0 = 0, th1 = TAU;
      if (h) {
        // 包覆式背罩衣：沿著魟魚身體的背面、兩側肩背與後半部一圈貼合；
        // 正面（臉）留一個圓潤的 U 形開口，完整露出眼睛、腮紅與額頭水晶；下緣往尾根收，尾巴自由
        const O = h.open, TOP = h.top, LOW = h.low;
        const top = (th) => { const w = Math.abs(wrapTh(th)); if (w >= O) return TOP; const r = w / O; return LOW + (TOP - LOW) * (1 - Math.sqrt(Math.max(0, 1 - r * r))) ** 2.8; }; // 領口到臉的兩側才往上收，不會壓到腮紅
        const bot = (th) => { const w = Math.abs(wrapTh(th)); const back = (1 - Math.cos(w)) / 2; return h.hem - 0.025 * back - 0.008 * Math.cos(w * 4) * back; };
        const lift = (th, v) => { const w = Math.abs(wrapTh(th)); const edge = w < O ? Math.exp(-v * 9) * 0.006 : 0; return 0.016 + edge + h.hemLift * v * v - 0.006 * v ** 4; };
        c = cloth(a, { top, bot, nV: 16, nTh: 128, lift, color: (th, v) => (v > 0.88 ? NAVY_D : NAVY), lining: '#6870b4' });
        edges = [sweep(-PI, PI, 0, 160), sweep(-PI, PI, 1, 128)];
      } else {
        th0 = 1.3; th1 = TAU - 1.3;
        c = cloth(a, { th0, th1, top: Math.min(0.32 * a.R.y, a.fit.crown.y - 0.05), bot: f.bot + 0.04, nV: 9, nTh: 40, lift: (th, v) => 0.026 + f.swell * v * v, flare: 0.02, color: (th, v) => (v > 0.85 ? NAVY_D : NAVY), lining: '#5a62a6' });
        edges = [sweep(th0, th1, 1, 40), down(th0, 0, 1, 12), down(th1, 0, 1, 12), sweep(th0, th1, 0, 40)];
      }
      g.add(c);
      const hb = hemBreath(g, c, a, { amp: 0.0025, lag: 0.45, from: 0.55, limit: 0.008 });
      edges.forEach((e, i) => g.add(i === 0 ? edgePipe(c, e, 0.0095, RICE) : hb.ride(edgePipe(c, e, 0.0085, RICE))));
      // 米白接縫（背中線與兩條斜線）＋銀藍洋流刺繡
      const seams = h ? [PI, PI - 0.95, PI + 0.95] : [PI];
      for (const th of seams) g.add(hb.ride(pipe(along(c, down(th, 0.04, 0.95, 14), 0.003), 0.0038, RICE)));
      for (const sx of [-1, 1]) for (const k of [0, 1]) {
        const pts = [];
        for (let i = 0; i <= 30; i++) { const u = i / 30; pts.push([PI + sx * (0.12 + u * (h ? 0.75 : 0.75)), 0.22 + k * 0.3 + 0.07 * Math.sin(u * TAU * 1.1 + k)]); }
        g.add(hb.ride(pipe(along(c, pts, 0.004), 0.0026, SB)));
        const end = pts[pts.length - 1], qq = c.userData.at(end[0], end[1], 0.005);
        const sw = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0026, 8, 16, PI * 1.6), SB); sw.position.copy(qq.p); orientTo(sw, qq.n); g.add(hb.pin(sw));
      }
      // 開口邊一圈珍珠（只在臉的 U 形開口）＋水藍圓扣
      if (h) {
        const arch = []; for (let i = 0; i <= 44; i++) arch.push([-h.open * 0.96 + (2 * h.open * 0.96 * i) / 44, 0.03]);
        g.add(pearlRow(along(c, arch, 0.014), 0.0072, 0.019));
      } else g.add(pearlRow(along(c, sweep(th0, th1, 0, 30), 0.01), 0.0075, 0.022));
      const clasps = h ? [[0.36, 0.55], [-0.36, 0.55], [PI - 0.5, 0.1], [PI + 0.5, 0.1], [PI, 0.7]] : [[PI - 0.5, 0.12], [PI + 0.5, 0.12], [PI, 0.62]];
      for (const [th, v] of clasps) {
        const q = c.userData.at(th, v, 0.006);
        const r = G('clasp');
        const gm = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 14, 8, 0, TAU, 0, PI / 2), crystalM('#6fe0d8')); gm.rotation.x = PI / 2; gm.scale.set(1, 1.3, 0.8); r.add(gm);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0095, 0.0022, 8, 18), SB); rim.scale.set(1, 1.3, 1); r.add(rim);
        r.position.copy(q.p); orientTo(r, q.n); g.add(v > 0.5 ? hb.pin(r) : r);
      }
      return g;
    },
  },
  {
    id: 'current_fin_sleeves', name: '晶扣雙鰭袖帶', cat: CAT.wing, tags: ['海洋', '洋流'], zones: ['sleeves'],
    build(a) {
      const g = G(this.id);
      const make = (s) => {
        const o = G('fin_sleeve');
        const body = G('body');
        body.add(ringBand(s.rx, s.rz, s.len, fabric('#9fc9c4'), null));
        // 奶油色斜紋（兩條）
        for (const y of [-s.len * 0.22, s.len * 0.22]) { const st = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 8, 24), fabric('#f1e6d2')); st.rotation.x = PI / 2; st.scale.set(s.rx * 1.03, s.rz * 1.03, s.len * 0.6); st.position.y = y; body.add(st); }
        for (const y of [-s.len / 2, s.len / 2]) { const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 8, 24), metal('silver')); r.rotation.x = PI / 2; r.scale.set(s.rx * 1.05, s.rz * 1.1, s.len * 0.5); r.position.y = y; body.add(r); }
        // 橢圓水藍晶扣（上面）
        const cl = setGem('#7fe0e6', 0.016, 'silver', 1.4); cl.position.set(0, 0, s.rz * 1.12 + 0.004); body.add(cl);
        if (s.axis === 'x') body.rotation.z = PI / 2;
        o.add(body);
        return o;
      };
      const sl = fit3(a).sleeves;
      // 魟魚：依鰭根實際截面做的軟袖（截面取自鰭的幾何，往外留一點空隙、角落磨圓）
      const finMesh = a.parts?.fin_R?.children?.find((m) => m.isMesh);
      if (a.pet === 'ray' && finMesh && has(a, sl?.[0])) {
        const geo = finMesh.geometry, P0 = geo.attributes.position;
        const section = (X, N = 40, off = 0.013) => {
          const pts = [];
          for (let t = 0; t < P0.count; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
            const A = V().fromBufferAttribute(P0, t + i), B = V().fromBufferAttribute(P0, t + j);
            if ((A.x - X) * (B.x - X) > 0 || Math.abs(A.x - B.x) < 1e-6) continue;
            const k = (X - A.x) / (B.x - A.x); pts.push([A.y + (B.y - A.y) * k, A.z + (B.z - A.z) * k]);
          }
          const cy = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
          // 每個方向取最遠支撐距離（凸包），再往外 off、做幾次環狀平均把角磨圓
          let r = Array.from({ length: N }, (_, i) => { const al = (i / N) * TAU, dy = Math.cos(al), dz = Math.sin(al); let m = 0; for (const [y, z] of pts) m = Math.max(m, ((y - cy) * dy + (z - cz) * dz)); return m; });
          for (let it = 0; it < 4; it++) r = r.map((v, i) => (r[(i + N - 1) % N] + 2 * v + r[(i + 1) % N]) / 4);
          return { cy, cz, r: r.map((v) => v + off), N };
        };
        const X0 = 0.115, X1 = 0.235, S0 = section(X0), S1 = section(X1);
        const P = (u, v, out = 0) => {
          const N = S0.N, f = u * N, i = Math.floor(f) % N, k = f - Math.floor(f), j = (i + 1) % N;
          const rr = (S) => S.r[i] * (1 - k) + S.r[j] * k;
          const al = u * TAU, puff = 0.006 * Math.sin(PI * v) + 0.004 * (Math.exp(-((v / 0.08) ** 2)) + Math.exp(-(((v - 1) / 0.08) ** 2)));
          const R = rr(S0) * (1 - v) + rr(S1) * v + puff + out;
          const cy = S0.cy * (1 - v) + S1.cy * v, cz = S0.cz * (1 - v) + S1.cz * v;
          return { p: V(X0 + (X1 - X0) * v, cy + Math.cos(al) * R, cz + Math.sin(al) * R), n: V(0, Math.cos(al), Math.sin(al)) };
        };
        for (const [i, sx] of [[0, -1], [1, 1]]) {
          const o = G('fin_sleeve_soft');
          const sh = sheet(P, { nU: 64, nV: 14, color: (u, v) => (v < 0.06 || v > 0.94 ? '#b4d8d2' : '#9fc9c4'), lining: '#7fa9a4', thick: 0.006 });
          o.add(sh);
          const ring = (v, out, r, m) => o.add(pipe(onSheet(sh, Array.from({ length: 64 }, (_, k) => [k / 64, v]), out), r, m, true, 192));
          ring(0.015, 0.001, 0.0055, soft('#c9d3e2'));
          ring(0.985, 0.001, 0.0055, soft('#c9d3e2'));
          for (const v of [0.34, 0.66]) ring(v, 0.002, 0.0042, fabric('#f1e6d2'));
          // 橢圓水藍晶扣：在朝外（背面 +z）的一側
          const q = sh.userData.at(0.25, 0.5, 0.006);
          const cl = setGem('#7fe0e6', 0.013, 'silver', 1.4); cl.position.copy(q.p); orientTo(cl, q.n, V(1, 0, 0)); o.add(cl);
          o.scale.x = sx;
          frameOn(g, a, { part: sl[i].part, pos: [0, 0, 0] }, o);
        }
        return g;
      }
      if (has(a, sl?.[0])) { pairOn(g, a, sl, (sx, s) => make(s)); return g; }
      // 沒有翅鰭：戴在身體兩側的臂帶
      for (const sx of [-1, 1]) { const sg = sideGroup(a, sx, 0.005, 0.02); const o = make({ rx: 0.045, rz: 0.03, len: 0.06 }); o.rotation.x = PI / 2; o.scale.set(1, 1, 0.5); sg.add(o); g.add(sg); }
      return g;
    },
  },
  {
    id: 'current_tail_tassel', name: '珠尾流蘇環', cat: CAT.wing, tags: ['海洋', '洋流'], zones: ['tail'],
    build(a) {
      const g = G(this.id);
      const t = fit3(a).tail;
      const r = t?.r ?? 0.05;
      const o = G('tail_tassel');
      o.add(ringBand(r * 1.1, r * 1.1, r * 0.7, fabric('#aee3cf'), metal('silver')));
      const dc = gem('#7fe0e6', r * 0.3, 1.4, 0.5); dc.position.set(0, 0, r * 1.22); o.add(dc);
      add(o, new THREE.Mesh(new THREE.TorusGeometry(r * 0.32, r * 0.05, 8, 24), metal('silver')), 0, 0, r * 1.2).rotation.z = PI / 4;
      // 兩束流蘇（深藍、米白）垂在兩側
      const tas = (side, color) => tasselOn(g, o, V(r * 1.05 * side, -r * 0.2, r * 0.3), { len: Math.max(0.11, r * 2), color, cap: 'silver', strands: 6, r: Math.max(0.015, r * 0.3), bead: '#f8f1e6' });
      tas(-1, '#3f4682'); tas(1, '#f1e6d2');
      if (onTail(g, a, o)) return g;
      const sg = sideGroup(a, 1, 0.03, -0.04);
      const o2 = G('side_ring'); o.rotation.x = PI / 2; o2.add(o); o.scale.setScalar(0.8);
      sg.add(o2); g.add(sg);
      return g;
    },
  },
  {
    id: 'current_crystal_pin', name: '洋流水晶別針', cat: CAT.charm, tags: ['海洋', '洋流'], zones: ['brooch'],
    build(a) {
      const g = G(this.id);
      const o = G('crystal_pin');
      add(o, gem('#8ff0d6', 0.018, 1.35, 0.55), 0, 0, 0.008);
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0025, 8, 24), metal('silver')), 0, 0, 0.004).scale.set(1, 1.35, 1);
      for (const [k, r] of [[1, 0.032], [-1, 0.04]]) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0035, 8, 24, PI * 0.9), metal('silver'));
        w.rotation.z = k > 0 ? 0.2 : PI + 0.2; w.position.z = 0.003; o.add(w);
        const end = add(o, pearl(0.0055), Math.cos(w.rotation.z) * r, Math.sin(w.rotation.z) * r, 0.004); end.userData.noClash = true;
      }
      const wave = []; for (let i = 0; i <= 16; i++) { const u = i / 16; wave.push(V(-0.045 + u * 0.09, -0.032 + Math.sin(u * TAU) * 0.006, 0.004)); }
      o.add(pipe(wave, 0.0025, metal('#b9cbe6')));
      o.scale.setScalar(sc(a) * 1.35);
      const F = fit3(a);
      if (F.tunic && a.parts) { const q = ePoint(a, -0.15, 0.95, 0.034); o.position.copy(q.p); orientTo(o, q.n); g.add(o); }
      else { const c = chestSpot(a, 1, 0.02); c.add(o); g.add(c); }
      return g;
    },
  },
  // ───── 雨林蕨影（推薦：晶殼蝸） ─────
  {
    id: 'fern_shell_mantle', name: '露珠半殼蕨披衣', cat: CAT.clothes, tags: ['森林', '雨林'],
    zones: (a) => (fit3(a).shellwrap && a.parts ? ['shellwrap'] : ['back']),
    build(a) {
      const g = G(this.id);
      const DK = '#3f7a45', LF = ['#4e8e4c', '#5b9a56', '#4a8748'], RIM = fabric('#a8d670'), VEIN = metal('#e4ebe2');
      const sw = fit3(a).shellwrap;
      if (sw && has(a, sw)) {
        const o = G('fern_mantle');
        // 螺殼外形（殼的區域座標，x 是螺殼軸向）：中間圓頂、兩側螺紋環，超過側緣後往下垂
        const R0 = sw.r;
        const rad = (x) => { const ax = Math.abs(x); return ax <= 0.3 ? R0 - 0.05 * (ax / 0.3) ** 2 : R0 - 0.05 - (ax - 0.3) * 1.7; };
        const drad = (x) => { const ax = Math.abs(x), sg = Math.sign(x) || 1; return sg * (ax <= 0.3 ? (-0.1 * ax) / 0.09 : -1.7); };
        const shellPt = (x, phi, lift) => {
          const r = rad(x) + lift, d = drad(x);
          const nr = 1 / Math.hypot(d, 1), nx = -d * nr;
          return { p: V(x, r * Math.cos(phi), -r * Math.sin(phi)), n: V(nx, nr * Math.cos(phi), -nr * Math.sin(phi)) };
        };
        // 底衣：貼合殼頂與後側的柔軟弧形衣片（兩側留出螺紋與水晶）
        const P0 = -0.5, P1 = 2.75, XW = 0.27;
        const base = sheet((u, v, out) => shellPt(-XW + 2 * XW * v, P0 + (P1 - P0) * u, 0.022 + out), { nU: 40, nV: 12, color: DK, lining: '#2f6338' });
        o.add(base);
        for (const v of [0, 1]) o.add(pipe(onSheet(base, Array.from({ length: 41 }, (_, i) => [i / 40, v]), -0.003), 0.007, RIM));
        for (const u of [0, 1]) o.add(pipe(onSheet(base, Array.from({ length: 13 }, (_, i) => [u, i / 12]), -0.003), 0.007, RIM));
        // 中央葉柄
        o.add(pipe(Array.from({ length: 30 }, (_, i) => shellPt(0, P0 + 0.1 + ((P1 - P0 - 0.25) * i) / 29, 0.05).p), 0.008, fabric('#6aa552')));
        // 寬圓葉片：根部貼在底衣，往兩側延伸，超出側緣後自然下垂、尖端微微回捲；兩層交錯
        const leaf = (sx, phiC, len, W, lift, col, k) => {
          const xc = (t) => sx * (0.035 + len * t);
          const prof = (t) => Math.sqrt(Math.max(0, 1 - ((t - 0.42) / 0.58) ** 2)) * 0.82 + (t < 0.42 ? 0.18 * (1 - t / 0.42) * 0 : 0);
          const P = (t, w, out) => {
            const tt = Math.max(0.02, t);
            const phi = phiC + 0.18 * tt + (w * 2 - 1) * W * Math.max(0.03, prof(tt));
            const curl = tt > 0.82 ? 0.02 * ((tt - 0.82) / 0.18) ** 2 : 0;
            const q = shellPt(xc(tt), phi, lift + 0.008 * Math.sin(PI * w) + curl + out);
            return q;
          };
          const lf = sheet((u, v, out) => P(u, v, out), { nU: 16, nV: 8, color: (u, v) => (u > 0.8 ? '#6aa85a' : col), lining: '#2f6338', thick: 0.006 });
          o.add(lf);
          const w8 = (p) => { const ax = Math.abs(p.x); return Math.min(1, Math.max(0, (ax - 0.12) / 0.3)) ** 1.4; };
          const fl = sheetFlutter(g, lf, { weight: w8, dir: () => V(sx * 0.4, -1, 0).normalize(), amp: 0.005, lag: 0.55, speed: 1.1, wave: 2, limit: 0.02, phase: (p) => Math.abs(p.x) * 6 + k });
          // 嫩綠滾邊（整圈）＋銀白葉脈
          const rimUV = [...Array.from({ length: 17 }, (_, i) => [i / 16, 0]), ...Array.from({ length: 9 }, (_, i) => [1, i / 8]), ...Array.from({ length: 17 }, (_, i) => [1 - i / 16, 1])];
          o.add(fl.ride(pipe(onSheet(lf, rimUV, -0.003), 0.0055, RIM, false, 120), w8));
          o.add(fl.ride(pipe(onSheet(lf, Array.from({ length: 12 }, (_, i) => [0.05 + (0.85 * i) / 11, 0.5]), 0.004), 0.0022, VEIN), w8));
          for (const t0 of [0.3, 0.55]) for (const side of [0.18, 0.82]) o.add(fl.ride(pipe(onSheet(lf, [[t0, 0.5], [t0 + 0.12, (side + 0.5) / 2], [t0 + 0.22, side]], 0.004), 0.0014, VEIN, false, 8), w8));
          if (k % 3 === 0) { const q = lf.userData.at(0.97, 0.5, 0.01); const d = ball(0.009, glassM(), 2); d.position.copy(q.p); o.add(fl.pin(d)); }
        };
        let k = 0;
        for (const sx of [-1, 1]) {
          [-0.28, 0.27, 0.82, 1.37, 1.92, 2.45].forEach((ph, i) => leaf(sx, ph, 0.325, 0.3, 0.04, LF[i % 3], k++));
          [0.0, 0.55, 1.1, 1.65, 2.2].forEach((ph, i) => leaf(sx, ph, 0.25, 0.24, 0.058, LF[(i + 1) % 3], k++));
        }
        frameOn(g, a, { part: sw.part, pos: [0, 0, 0] }, o);
        return g;
      }
      // 其他角色：背後的柔軟葉披肩（底衣＋兩排寬圓葉）
      const f = fit3(a).garb;
      const top = Math.min(0.42 * a.R.y, a.fit.crown.y - 0.06);
      const side = a.girth ? 1.72 : 1.25; // 浮光魟的披衣只蓋在背後，邊線不會跑到臉旁
      const base = cloth(a, { th0: side, th1: TAU - side, top, bot: f.bot + 0.03, lift: 0.025, nTh: 30, nV: 8, color: DK, lining: '#2f6338' });
      g.add(base);
      const m0 = a.girth ? 1.95 : 1.35, all = TAU - m0 * 2;
      const rows = [[top + 0.01, 0.045, 7, 0.5], [top - (top - f.bot) * 0.42, 0.035, 8, 0.6]];
      rows.forEach(([y0, lift, n, lenK], r) => {
        for (let i = 0; i < n; i++) {
          const c = m0 + (all * (i + 0.5)) / n;
          const lf = patch(a, { c, w: (all / n) * 0.7, y0, len: (top - f.bot) * lenK, shape: 'leaf', lift, cup: 0.02, puff: 0.008, color: LF[(i + r) % 3], lining: '#2f6338' });
          g.add(lf);
          const hb = hemBreath(g, lf, a, { amp: 0.004, from: 0.3, limit: 0.012, phase0: i });
          const w = (all / n) * 0.7;
          g.add(hb.ride(edgePipe(lf, sweep(c - w, c + w, 1, 16), 0.005, RIM)));
          g.add(hb.ride(pipe(along(lf, down(c, 0.05, 0.9, 8), 0.004), 0.002, VEIN)));
        }
      });
      return g;
    },
  },
  {
    id: 'fern_rain_collar', name: '珠扣短領雨披', cat: CAT.body, tags: ['森林', '雨林'], zones: ['neck'],
    build(a) {
      const g = G(this.id), F = fit3(a);
      if (a.girth) g.userData.rigid = true; // 浮光魟：領圈直接照身體外形繞一圈，不再逐點變形
      const cf = F.collar || { top: F.garb.top + 0.02, bot: F.garb.top - 0.13, flare: 0.05 };
      // 圓潤小披肩：從領口往外下方張開的柔軟斗篷（不是筒狀），6 個寬而淺的圓弧下擺，前方略長、微微下垂，下擺往外捲
      const lobe = (th) => 0.5 + 0.5 * Math.cos(wrapTh(th) * 6);
      const len = (th) => (0.1 + 0.02 * lobe(th) + 0.03 * Math.max(0, Math.cos(wrapTh(th))) ** 2) * sc(a);
      const P = (u, v, out) => {
        const th = u * TAU, q0 = a.girth ? { p: outward(th).multiplyScalar(a.girth(th, a.fit.cape.y(th)) + 0.016).add(V(0, a.fit.cape.y(th), 0)).add(a.C) } : ePoint(a, cf.top, th, 0.016), L = len(th);
        const o = outward(th); o.z *= a.R.z / a.R.x;
        const front = Math.max(0, Math.cos(th));
        // 斜下張開的弧線：上段貼身，下段往外並略微下垂；最尾端往外捲
        const sOut = L * (a.girth ? 0.5 : 1) * (0.5 * v + 0.1 * v * v + 0.05 * Math.max(0, v - 0.8) / 0.2), sDown = L * (0.95 * v - 0.08 * v * v + 0.14 * front * v * v);
        const p = q0.p.clone().addScaledVector(o.clone().normalize(), sOut); p.y -= sDown;
        const n = o.clone().normalize().multiplyScalar(0.78).add(V(0, 0.62 - 0.25 * v, 0)).normalize();
        return { p: p.addScaledVector(n, out), n };
      };
      const c = sheet(P, { nU: 120, nV: 12, color: (u, v) => (v > 0.9 ? '#6fae5e' : v < 0.1 ? '#4f8a4b' : '#5c9a55'), lining: '#cfe5ae', thick: 0.006 });
      c.userData.at = (th, v, out = 0) => P(((th % TAU) + TAU) % TAU / TAU, v, out);
      g.add(c);
      const hb = sheetFlutter(g, c, { weight: (p) => Math.max(0, Math.min(1, (a.C.y + cf.top - p.y) / (0.11 * sc(a)))) ** 1.5, dir: (p) => V(p.x - a.C.x, 0, p.z - a.C.z).normalize(), amp: 0.004, lag: 0.5, speed: 1.2, wave: 1, limit: 0.012 });
      g.add(hb.ride(pipe(onSheet(c, Array.from({ length: 145 }, (_, i) => [i / 144, 1]), -0.003), 0.0085, soft('#a8d670'), false, 432)));
      g.add(pipe(onSheet(c, Array.from({ length: 65 }, (_, i) => [i / 64, 0]), -0.003), 0.009, soft('#3f7442'), false, 192));
      // 綠色縫線（短虛線）
      for (let i = 0; i < 64; i++) { const th0 = (i / 64) * TAU; const q1 = c.userData.at(th0, 0.82, 0.003), q2 = c.userData.at(th0 + 0.045, 0.82, 0.003); g.add(hb.ride(pipe([q1.p, q2.p], 0.0014, fabric('#9fd07a'), false, 2))); }
      // 象牙種子珍珠扣＋兩側小葉枝
      const q = c.userData.at(0, 0.15, 0.012);
      const btn = G('seed_btn'); const sp = pearl(1, '#f6efe0'); sp.scale.set(0.011, 0.015, 0.009); btn.add(sp);
      for (const k of [-1, 1]) { const sprig = G('sprig'); sprig.add(pipe([V(0, 0, 0), V(k * 0.02, -0.01, 0.002), V(k * 0.036, -0.004, 0.004)], 0.0016, fabric('#6f9a5c'))); for (const t of [0.5, 1]) { const l = leafShape(0.018, 0.011, leafM('#7fb45a'), 0.2); l.position.set(k * 0.036 * t, -0.006 * t, 0.004); l.rotation.z = -k * (1.2 + t * 0.4); sprig.add(l); } sprig.position.x = k * 0.01; btn.add(sprig); }
      btn.position.copy(q.p); orientTo(btn, q.n); btn.scale.setScalar(sc(a) * 1.2); g.add(btn);
      return g;
    },
  },
  {
    id: 'fern_dew_cuffs', name: '珍珠觸角露環', cat: CAT.head, tags: ['森林', '露水'], zones: (a) => (fit3(a).rings && a.parts ? ['pair_top'] : ['crown']),
    build(a) {
      const g = G(this.id);
      pairHead(g, a, (sx, rx, rz) => {
        const o = G('dew_cuff');
        const r = Math.max(rx, rz);
        o.add(ringBand(rx * 1.12, rz * 1.12, r * 0.8, fabric('#b6e08c'), metal('silver')));
        add(o, pearl(r * 0.32), 0, 0, rz * 1.2 + r * 0.2);
        hang(g, o, V(0, -r * 0.42, rz * 1.15), (pv) => add(pv, teardrop(r * 0.28, 'silver'), 0, -r * 0.05, 0), { len: r * 0.6, stiff: 22, damp: 2.6, phase: sx });
        return o;
      });
      return g;
    },
  },
  {
    id: 'fern_sprout_charm', name: '蕨芽露滴掛飾', cat: CAT.charm, tags: ['森林', '露水'], zones: ['charm'],
    build(a) {
      const g = G(this.id);
      const host = G('fern_charm_host');
      hang(g, host, V(0, 0, 0), (pv) => {
        // 小銀扣
        add(pv, new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0025, 8, 24), metal('silver')), 0, -0.006, 0);
        // 捲曲的蕨芽（螺旋）
        const sp = [];
        for (let i = 0; i <= 40; i++) { const t = i / 40; const ang = t * PI * 2.6; const rr = 0.026 * (1 - t * 0.78); sp.push(V(Math.sin(ang) * rr, -0.06 + Math.cos(ang) * rr + (1 - t) * 0.0, 0.002 * t)); }
        sp.unshift(V(0, -0.012, 0), V(0.006, -0.03, 0));
        pv.add(pipe(sp, 0.0045, leafM('#7fb45a'), false, 120));
        add(pv, ball(0.006, leafM('#9ccf6a'), 1), sp[sp.length - 1].x, sp[sp.length - 1].y, 0.002);
        for (const k of [-1, 1]) { const l = leafShape(0.028, 0.016, leafM('#5f9d4f'), 0.2); l.position.set(0.004 * k, -0.03, 0.002); l.rotation.z = k * 1.8; pv.add(l); osc(g, l, { axis: 'x', amp: 0.08, speed: 1.6, phase: k }); }
        add(pv, pearl(0.008), -0.012, -0.022, 0.006);
        hang(g, pv, V(0.0, -0.088, 0), (p2) => add(p2, teardrop(0.0095, 'silver'), 0, -0.004, 0), { len: 0.02, stiff: 22, damp: 2.6 });
      }, { len: 0.06, stiff: 18, damp: 2.6, max: 0.8 });
      host.scale.setScalar(sc(a) * 1.5);
      const sh = fit3(a).shellHang;
      if (has(a, sh)) { frameOn(g, a, sh, host); return g; }
      const sg = sideGroup(a, -1, 0.035, -0.02); sg.add(host); g.add(sg);
      return g;
    },
  },
];

export const FANTASY_SETS = [
  { id: 'set_tide_shell', name: '汐光貝襟', pet: 'beibei', scene: 'bubble_pool', items: ['tide_shell_jacket', 'tide_foam_clip', 'tide_ribbon_tails', 'tide_pearl_cameo'] },
  { id: 'set_eclipse_ranger', name: '月蝕游俠', pet: 'rabbit', scene: 'moon_sea', items: ['eclipse_vest', 'eclipse_ear_wrap', 'eclipse_moon_cushion', 'eclipse_moon_medal'] },
  { id: 'set_river_ripple', name: '溪石水紋', pet: 'axolotl', scene: 'bubble_pool', items: ['ripple_tunic', 'ripple_gill_ribbons', 'ripple_river_stones', 'ripple_bubble_chain'] },
  { id: 'set_amber_guard', name: '琥珀鱗衛', pet: 'dragon', scene: 'crystal_valley', items: ['amber_scale_vest', 'amber_horn_bands', 'amber_tail_sleeve', 'amber_petal_badge'] },
  { id: 'set_aurora_gauze', name: '極光浮紗', pet: 'jelly', scene: 'star_water', items: ['aurora_gauze', 'aurora_side_knot', 'aurora_ice_cuffs', 'aurora_pearl_festoon'] },
  { id: 'set_autumn_moss', name: '秋實苔衣', pet: 'sprout', scene: 'morning_forest', items: ['moss_leaf_coat', 'moss_berry_sash', 'moss_seed_booties', 'moss_autumn_brooch'] },
  { id: 'set_dew_blossom', name: '晨露花舞', pet: 'moth', scene: 'dusk_garden', items: ['bloom_bodice', 'bloom_calyx_cuffs', 'bloom_dew_charms', 'bloom_dew_brooch'] },
  { id: 'set_current_weave', name: '洋流織帶', pet: 'ray', scene: 'star_river', items: ['current_back_tunic', 'current_fin_sleeves', 'current_tail_tassel', 'current_crystal_pin'] },
  { id: 'set_fern_shade', name: '雨林蕨影', pet: 'snail', scene: 'moss_garden', items: ['fern_shell_mantle', 'fern_rain_collar', 'fern_dew_cuffs', 'fern_sprout_charm'] },
].map((s) => ({ ...s, deluxe: true }));
// 供新系列沿用衣片、掛點和裝飾幾何。
export { G, add, ball, pearl, soft, sparkle, crescent, leafShape, flower, pipe, fit3, cloth, sc, headSpot };
