// 配件系統：單品（ITEMS）與套裝（SETS）分開管理。所有角色都能穿戴所有單品與套裝，
// 「推薦角色」只用來標示與排序。每件單品依角色的適配資料（fit.js）調整位置與掛法。
//   cat：介面分類（頭飾、衣服…）
//   zones：實際佔用的位置；位置重疊才互斥，不同位置可以混搭
//   build(a)：a = 角色錨點＋適配資料 { surf, C, R, eyeX, eyeY, eyeR, parts, mounts, fit, top }
//             回傳掛在 body 掛載點的群組；需要跟著角、翅膀、尾巴等部位動的零件放在 userData.extra

import * as THREE from 'three';
import { V, mat, lowBall, starGeometry, tube } from './core.js';
import { FANTASY_ITEMS, FANTASY_SETS } from './fantasy.js';
import { FESTIVAL_ITEMS, FESTIVAL_SETS } from './festival.js';
import { HOLIDAY_ITEMS, HOLIDAY_SETS } from './holiday.js';

// ---------- 柔和粉彩色票（取自參考圖） ----------
const GOLD = '#f1d488', LAV = '#cdb7f0', LAV_D = '#b39be3', PURPLE = '#ad94e0', MINT = '#9de6cf', PINK = '#f5b3cc',
  PEACH = '#f6cdb6', CREAM = '#fbf1e0', SAGE = '#a7b98a', MAUVE = '#c48fb8';
const gold = () => mat(GOLD, { roughness: 0.4, metalness: 0.3 });
const gemMat = (c) => mat(c, { roughness: 0.25, emissive: c, emissiveIntensity: 0.18 });
const glassMat = (color, opacity) => new THREE.MeshStandardMaterial({
  color, transparent: true, opacity, roughness: 0.08, metalness: 0.1, flatShading: true, depthWrite: false, side: THREE.DoubleSide,
});
const Z = V(0, 0, 1);
const G = (name) => { const g = new THREE.Group(); g.name = name; return g; };
const add = (parent, obj, x = 0, y = 0, z = 0) => { obj.position.set(x, y, z); parent.add(obj); return obj; };

function gem(color, size = 0.03) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), gemMat(color));
  m.scale.set(1, 1.3, 0.7);
  return m;
}
const star = (r, color = GOLD, depth = 0.025) => new THREE.Mesh(starGeometry(r, depth, 0.48), color === GOLD ? gold() : mat(color));
const facing = (obj, dir) => { obj.quaternion.setFromUnitVectors(Z, dir.clone().normalize()); return obj; };

// 沿曲線的扁平帶子（項鍊、頭帶、背帶、披風領口）。nrms：每點的「厚度」方向
function ribbon(pts, nrms, w, th, material, closed = false) {
  const n = pts.length, pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = b.clone().sub(a).normalize();
    const nr = nrms[i].clone().normalize();
    const bi = new THREE.Vector3().crossVectors(t, nr).normalize();
    for (const [sw, sn] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const p = pts[i].clone().addScaledVector(bi, (sw * w) / 2).addScaledVector(nr, (sn * th) / 2);
      pos.push(p.x, p.y, p.z);
    }
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      idx.push(i * 4 + k, j * 4 + k, j * 4 + k2, i * 4 + k, j * 4 + k2, i * 4 + k2);
    }
  }
  if (!closed) idx.push(0, 2, 1, 0, 3, 2, (n - 1) * 4, (n - 1) * 4 + 1, (n - 1) * 4 + 2, (n - 1) * 4, (n - 1) * 4 + 2, (n - 1) * 4 + 3);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// 繞身體一圈（y：相對球心的高度；tilt>0 前面低後面高；θ=0 在正前方）
function loopPoint(a, y, th, lift = 0.02, tilt = 0) {
  const yy = y - tilt * Math.cos(th);
  const k = Math.sqrt(Math.max(0.04, 1 - (yy / a.R.y) ** 2));
  return V(a.C.x + (a.R.x * k + lift) * Math.sin(th), a.C.y + yy, a.C.z + (a.R.z * k + lift) * Math.cos(th));
}
function loop(a, y, { lift = 0.02, tilt = 0, n = 36, from = 0, to = Math.PI * 2 } = {}) {
  const closed = to - from >= Math.PI * 2 - 1e-6;
  const pts = [], nrms = [];
  for (let i = 0; i < n; i++) {
    const th = from + ((to - from) * i) / (closed ? n : n - 1);
    pts.push(loopPoint(a, y, th, lift, tilt));
    nrms.push(V(Math.sin(th), 0, Math.cos(th)));
  }
  return { pts, nrms, closed };
}
const loopBand = (a, y, w, th, material, o) => { const L = loop(a, y, o); return ribbon(L.pts, L.nrms, w, th, material, L.closed); };
const outward = (th) => V(Math.sin(th), 0, Math.cos(th));
// 貼著正面表面的曲線（x,y 是表面座標）
function surfBand(a, xy, lift, w, th, material, back = false) {
  const pts = xy.map(([x, y]) => a.surf.point(x, y, lift, back));
  const nrms = xy.map(([x, y]) => a.surf.normal(x, y, back));
  return ribbon(pts, nrms, w, th, material, false);
}
// 側邊背帶：在身體側面繞過「肩膀」的一圈（φ：從正前方往 +x 的角度）
function sideStrap(a, phiFront, phiBack, yLow, yTop, lift, w, color, extraLift = () => 0) {
  const pts = [], nrms = [];
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const phi = phiFront + (phiBack - phiFront) * s;
    const y = yLow + (yTop - yLow) * Math.sin(Math.PI * s);
    pts.push(loopPoint(a, y, phi, lift + extraLift(y)));
    nrms.push(V(Math.sin(phi), (y / a.R.y) * 0.8, Math.cos(phi)));
  }
  return ribbon(pts, nrms, w, w * 0.45, mat(color), false);
}
// 睡帽的帽身：底邊整圈接在帽簷（loopBand 同樣的 y、lift、tilt）中間，跟著帽簷一起傾斜，
// 往上收成圓弧再彎向 +x；每一點都推到頭的表面外面，頭頂才不會穿出來
function capCrown(a, y, { lift, tilt, clear = 0.022 }, bandW, h, bendX, droop, color, n = 14) {
  const C = a.C, C0 = V(C.x, C.y + y - bandW / 2, C.z);
  // 從頭裡面的 C0 往外，到橢圓表面的距離
  const reach = (d) => {
    const o = C0.y - C.y, A = (d.x / a.R.x) ** 2 + (d.y / a.R.y) ** 2 + (d.z / a.R.z) ** 2, B = (o * d.y) / a.R.y ** 2;
    return (-B + Math.sqrt(Math.max(0, B * B - A * ((o / a.R.y) ** 2 - 1)))) / A;
  };
  const out = (p) => { const d = p.clone().sub(C0), l = d.length(), need = reach(d.normalize()) + clear; return l >= need ? p : C0.clone().addScaledVector(d, need); };
  const rim = (dy) => Array.from({ length: n }, (_, i) => loopPoint(a, y, (i / n) * Math.PI * 2, lift, tilt).add(V(0, dy, 0)));
  const top = rim(bandW * 0.4), tip = V(C.x + bendX, C.y + y + h - droop, C.z - 0.01);
  const FS = [0.14, 0.3, 0.48, 0.66, 0.84], step = (FS.length + 1) * 6 + 3; // 每一瓣的頂點數
  const shape = (foot, top, tip, out) => {
    const mid = top.reduce((s, p) => s.add(p), V(0, 0, 0)).divideScalar(n), rings = [foot, top];
    for (const f of FS) rings.push(top.map((p) => {
      const k = 1 - f ** 1.25; // 傾斜的底邊往上逐漸轉平
      return out(V(mid.x + (p.x - mid.x) * k + (tip.x - mid.x) * f * f, p.y + (mid.y - p.y) * f + (tip.y - mid.y + 0.05) * f - 0.05 * f ** 3, mid.z + (p.z - mid.z) * k + (tip.z - mid.z) * f));
    }));
    const pos = [], tri = (...v) => { for (const p of v) pos.push(p.x, p.y, p.z); };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = rings.length - 1;
      for (let q = 0; q < e; q++) { const u = rings[q], v = rings[q + 1]; tri(u[i], u[j], v[j]); tri(u[i], v[j], v[i]); }
      tri(rings[e][i], rings[e][j], tip);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  const crown = new THREE.Mesh(shape(rim(-bandW * 0.2), top, tip, out), mat(color, { side: THREE.DoubleSide }));
  // 浮光魟：逐點移到實際外形後帽身會皺，改用移好的底邊和帽尖重新撐出平順的帽身，並依實際的頭檢查高度
  crown.userData.reshape = () => {
    const p = crown.geometry.attributes.position, at = (i) => V(p.getX(i), p.getY(i), p.getZ(i)), all = (q) => Array.from({ length: n }, (_, i) => at(i * step + q));
    const foot = all(0), top2 = all(2).map((_, i, l) => l[(i - 1 + n) % n]), from = foot.reduce((s, v) => s.add(v), V(0, 0, 0)).divideScalar(n);
    const b = a.parts?.body, head = b?.isMesh ? new THREE.Mesh(b.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })) : null;
    if (head) { head.position.copy(b.position); head.quaternion.copy(b.quaternion); head.scale.copy(b.scale); head.updateMatrixWorld(true); }
    const over = (v) => { const d = v.clone().sub(from), l = d.length(), hit = head && new THREE.Raycaster(from, d.normalize()).intersectObject(head).pop(), need = hit ? hit.distance + clear : 0; return l >= need ? v : from.clone().addScaledVector(d, need); };
    const g = shape(foot, top2, at(step - 1), over);
    crown.geometry.dispose(); crown.geometry = g;
    crown.userData.after?.();
  };
  return crown;
}
// 開口斗篷片：θ=0 正前方，從 th0 到 th1
function capePanel(rTop, rBot, h, th0, th1, color, zScale = 1) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 9, 1, true, th0, th1 - th0);
  g.translate(0, -h / 2, 0);
  const m = new THREE.Mesh(g, mat(color, { side: THREE.DoubleSide }));
  m.scale.z = zScale;
  return m;
}
// 掛在項鍊上的小環
function bail(r = 0.016, color = GOLD) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.35, 4, 8), color === GOLD ? gold() : mat(color));
  return m;
}
// 一支小枝珊瑚：主幹＋兩根分枝，尖端小圓球
function coral(h, color) {
  const g = G('coral');
  const m = mat(color);
  const stick = (x, y, len, rz, r) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r, len, 5), m);
    c.position.set(x - (Math.sin(rz) * len) / 2, y + (Math.cos(rz) * len) / 2, 0);
    c.rotation.z = rz;
    g.add(c);
    const tip = lowBall(color, r * 1.05, 0);
    tip.position.set(x - Math.sin(rz) * len, y + Math.cos(rz) * len, 0);
    g.add(tip);
  };
  stick(0, 0, h, 0, 0.026);
  stick(0, h * 0.45, h * 0.55, 0.85, 0.02);
  stick(0, h * 0.55, h * 0.5, -0.85, 0.02);
  return g;
}
// 小蝴蝶結（兩個三角翼＋結＋兩條尾巴），面向 +z
function bow(size, color) {
  const g = G('bow');
  const m = mat(color);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(size * 0.55, size, 4), m);
    wing.rotation.z = (Math.PI / 2) * sx;
    wing.scale.set(1, 1, 0.5);
    wing.position.x = size * 0.5 * sx;
    g.add(wing);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(size * 0.22, size * 0.9, 4), m);
    tail.rotation.z = Math.PI - 0.45 * sx;
    tail.scale.z = 0.4;
    tail.position.set(size * 0.22 * sx, -size * 0.45, -0.005);
    g.add(tail);
  }
  g.add(lowBall(color, size * 0.24, 0));
  return g;
}
// 髮夾（細長的扁環），沿 +x 方向
function snapClip(len, color) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(len / 2, len * 0.055, 4, 14), mat(color));
  m.scale.set(1, 0.36, 1);
  return m;
}


// ---------- 掛載工具 ----------
const RED = '#ef8fa6', YELLOW = '#f4d36b', DARK = '#4b3f73', CLEAR_AQUA = '#bfeef0';
const sc = (a) => Math.max(0.75, Math.min(1.15, a.R.x / 0.4)); // 依角色身形微調大小

// 掛到會動的部位上（角、觸角、翅膀、腳…）；成功回傳 true
function onPart(g, a, spec, obj) {
  if (!spec || !a.parts) return false;
  let p = a.parts[spec.part];
  if (!p) return false;
  if (spec.child != null) p = p.children[spec.child];
  if (!p) return false;
  const s = spec.scale ?? 1;
  if (spec.comp) {
    obj.position.set(spec.pos[0] / p.scale.x, spec.pos[1] / p.scale.y, spec.pos[2] / p.scale.z);
    obj.scale.set(s / p.scale.x, s / p.scale.y, s / p.scale.z);
  } else {
    obj.position.set(...spec.pos);
    obj.scale.multiplyScalar(s);
  }
  if (spec.rot) obj.rotation.set(...spec.rot);
  (g.userData.extra ||= []).push([p, obj]);
  return true;
}
// 從球心往 dir 方向打到表面的點
function surfaceHit(a, dir) {
  const d = dir.clone().normalize();
  const t = 1 / Math.sqrt((d.x / a.R.x) ** 2 + (d.y / a.R.y) ** 2 + (d.z / a.R.z) ** 2);
  return a.C.clone().addScaledVector(d, t);
}
// 頭頂上方的支架底座（集雨傘、星盤、遮棚）
function aboveBase(a) {
  const f = a.fit.above;
  return surfaceHit(a, V(0, f.y, f.z));
}
// 直立的支架（集雨傘、遮棚）：底座站在實際外形上，整件維持原本的形狀，不逐點貼著身體變形
function standBase(a, g) {
  g.userData.rigid = true;
  return a.place ? a.place(aboveBase(a)) : aboveBase(a);
}
// 硬殼的帽子和皇冠：頭頂是尖的角色（浮光魟）整頂戴在頭頂，不逐點貼著身體變形；額頭的寶石先往下讓開（脫下時移回）
function perch(a, g, hat, up) {
  if (!a.place) return;
  g.userData.rigid = true;
  hat.position.copy(a.place(V(a.C.x, a.C.y + a.R.y, a.C.z))).add(V(0, up, 0));
  hat.rotation.set(0, 0, 0);
  const cr = a.parts?.crystal;
  if (cr) g.userData.moves = [[cr, a.place(surfaceHit(a, V(0, 1.5, 1)))]];
}
// 尾部配件：有尾巴的角色套在尾巴上，沒有的改掛在身體後下方的小支架
// 配件以「Y 軸 = 尾巴方向、+Z = 朝上/朝外」建立
function placeTail(g, a, obj) {
  const t = a.fit.tail;
  const m = t && a.mounts?.[t.mount];
  if (m) {
    if (t.axis === 'z') obj.rotation.x = -Math.PI / 2;
    obj.scale.multiplyScalar(t.scale ?? 1);
    (g.userData.extra ||= []).push([m, obj]);
    return 'tail';
  }
  if (a.fit.tailEnd) { const o = G('tail_end'); o.add(obj); if (onPart(g, a, a.fit.tailEnd, o)) return 'tail'; }
  const y = Math.max(a.fit.below.y * 0.55, -0.6 * a.R.y);
  const base = a.surf.point(0, y, 0, true);
  const nrm = a.surf.normal(0, y, true);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.09, 5), mat(LAV_D));
  arm.position.copy(base).addScaledVector(nrm, 0.04);
  facing(arm, nrm).rotateX(Math.PI / 2);
  g.add(arm);
  const holder = G('tail_holder');
  holder.position.copy(base).addScaledVector(nrm, 0.1);
  holder.rotation.y = Math.PI; // 裝飾面朝後
  holder.add(obj);
  obj.scale.multiplyScalar(0.85);
  g.add(holder);
  return 'bracket';
}
// 成對頭頂支架（沒有角或觸角的角色）：細頭箍＋兩根小柱
function pairHeadband(g, a, make) {
  const xy = [];
  for (let i = 0; i <= 14; i++) {
    const phi = 0.55 + ((Math.PI - 1.1) * i) / 14;
    xy.push([Math.cos(phi) * 0.8 * a.R.x, Math.sin(phi) * 0.93 * a.R.y]);
  }
  g.add(surfBand(a, xy, 0.014, 0.03, 0.02, mat(LAV)));
  for (const sx of [-1, 1]) {
    const x = Math.cos(Math.PI / 2 - 0.62 * sx) * 0.8 * a.R.x, y = Math.sin(Math.PI / 2 - 0.62) * 0.93 * a.R.y;
    const p = a.surf.point(x, y, 0.02);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.07, 5), mat(LAV_D));
    post.position.copy(p).add(V(0, 0.03, 0));
    g.add(post);
    const o = make(sx);
    o.position.copy(p).add(V(0, 0.07, 0));
    o.rotation.z = -0.2 * sx;
    g.add(o);
  }
}
// 成對的小物件：有指定部位就掛在部位上，否則用 fallback(sx, obj)
function placePair(g, a, specs, make, fallback) {
  let ok = false;
  if (specs && a.parts) for (const [i, sx] of [[0, -1], [1, 1]]) ok = onPart(g, a, specs[i], make(sx)) || ok;
  if (!ok) fallback();
  return ok;
}
// 側邊掛點（φ>0 右側、φ<0 左側）
function sideSpot(a, side, lift, dy = 0) {
  const f = a.fit.side;
  const phi = f.phi * side;
  return { p: loopPoint(a, f.y + dy, phi, lift), n: outward(phi), phi };
}
// 雙翼寬大的角色（浮光魟）：側背的東西用一條帶子繞過翅膀、掛在翅膀下面，整件不變形，拍翅時跟著翅膀走。
// 其他角色回傳 false，照原本的方式背在身上
function hangOnWing(g, a, sx, obj, top, color, w = 0.036) {
  if (!a.wing) return false;
  const { x, fin, line } = a.wing(0.6), o = G('wing_strap'), low = line.reduce((p, q) => (q.p.y < p.p.y ? q : p)).p, y = low.y - 0.035;
  // 帶子繞翅膀一圈，最下面往下收到包包頂端
  const pts = line.map(({ p, n }) => { const k = Math.max(0, 1 - Math.abs(p.z - low.z) / 0.07) * (n.y < 0 ? 1 : 0), q = p.clone().addScaledVector(n, 0.014); q.y += (y - q.y) * k; return q.setX(x * sx); });
  o.add(ribbon(pts, line.map(({ n }) => n), w, 0.018, mat(color), true));
  obj.position.set(x * sx, y - top + 0.012, low.z);
  obj.rotation.set(0, 0.25 * sx, 0);
  o.add(obj);
  rideWing(g, a, sx, o, x, fin);
  return true;
}
function rideWing(g, a, sx, o, x, fin) {
  o.position.set(-fin.x * sx, -fin.y, -fin.z);
  o.userData.ride = { x: x * sx, pos: o.position.clone(), quat: o.quaternion.clone() };
  g.userData.rigid = true;
  (g.userData.extra ||= []).push([a.parts[sx < 0 ? 'fin_L' : 'fin_R'], o]);
}
// 帶條紋的杯子（爆米花杯）
function stripedCup(rTop, rBot, h, colA, colB, n = 10) {
  let geo = new THREE.CylinderGeometry(rTop, rBot, h, n, 1, true).toNonIndexed();
  const p = geo.attributes.position, cols = [];
  const cA = new THREE.Color(colA), cB = new THREE.Color(colB);
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const k = Math.floor(((Math.atan2(x, z) + Math.PI) / (Math.PI * 2)) * n) % 2;
    const c = k ? cA : cB;
    for (let j = 0; j < 3; j++) cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
}
const popcorn = (r = 0.028) => lowBall(CREAM, r, 0);
// 小氣泡（虹彩透明球）
const bubble = (r) => new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), glassMat('#dff6ff', 0.5));

// ---------- 貝貝專屬配件（海葵花語、月光螺潮）用的小零件 ----------
// 共用材質（transparent 的花瓣、薄紗、露珠各一份），會發光的部分每件配件各自一份（要單獨做明暗變化）
const MINT_D = '#8fd6c0', SAGE_L = '#a9cfa6', CONCH = '#f7d9c4', CONCH_D = '#efc3ad', AQUA = '#bfeef0';
const pearlMat = () => mat(CREAM, { roughness: 0.2, metalness: 0.25 });
const _shared = {};
const shared = (k, make) => (_shared[k] ||= make());
// 半透明但有厚度的材質：寫入深度，避免旋轉時花瓣互相閃爍或消失
function softGlass(color, opacity) {
  return shared(`sg${color}${opacity}`, () => new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.35, flatShading: true }));
}
// 薄片（傘緣、鰭紗）：雙面、不寫深度，畫在其他東西之後
function thinGlass(color, opacity) {
  return shared(`tg${color}${opacity}`, () => new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.1, metalness: 0.05, flatShading: true, depthWrite: false, side: THREE.DoubleSide }));
}
const dewMat = () => shared('dew', () => new THREE.MeshStandardMaterial({ color: AQUA, transparent: true, opacity: 0.82, roughness: 0.05, metalness: 0.1, flatShading: true }));
// 會呼吸發光的材質（每件一份，移除配件時一起釋放）
function glowMat(color, glow, base = 0.5) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.2, flatShading: true, emissive: glow, emissiveIntensity: base });
  m.userData.own = true;
  return m;
}
const thin = (mesh) => { mesh.renderOrder = 3; return mesh; };

// 花冠的海葵觸鬚：圓胖的水滴形，末端圓潤，往 +y 長
function petal(h, color) {
  const o = G('petal');
  const top = lowBall(color, 1, 1, [h * 0.36, h * 0.55, h * 0.26]);
  top.position.y = h * 0.52;
  o.add(top);
  const stem = new THREE.Mesh(new THREE.ConeGeometry(h * 0.2, h * 0.5, 5), mat(color));
  stem.rotation.z = Math.PI;
  stem.scale.z = 0.7;
  stem.position.y = h * 0.2;
  o.add(stem);
  return o;
}
// 裙飾花瓣：上緣在原點、尖端往下（-y），有一點厚度，正反面都看得到
function skirtPetal(w, h, color, opacity = 0.82) {
  const o = G('skirt_petal');
  const m = softGlass(color, opacity);
  const top = lowBall(color, 1, 1, [w * 0.5, h * 0.34, 0.018], { material: m });
  top.position.y = -h * 0.32;
  o.add(top);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(w * 0.42, h * 0.5, 4), m);
  tip.rotation.z = Math.PI;
  tip.scale.z = 0.32;
  tip.position.y = -h * 0.7;
  o.add(tip);
  return o;
}
// 小海螺：往 +y 收尖的螺旋圓錐，螺口在原點、朝 -y
function conchShell(r) {
  const o = G('conch');
  add(o, new THREE.Mesh(new THREE.ConeGeometry(r, r * 2.1, 7), mat(CONCH)), 0, r * 1.05, 0);
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r * (0.95 - i * 0.27), r * 0.17, 4, 10), mat(CONCH_D));
    t.rotation.x = Math.PI / 2;
    t.position.y = r * (0.25 + i * 0.6);
    o.add(t);
  }
  // 螺口的喇叭邊
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 1.25, r * 0.5, 8, 1, true), mat('#fbe9dc', { side: THREE.DoubleSide }));
  lip.position.y = -r * 0.1;
  o.add(lip);
  return o;
}
// 露珠（水滴形，尖端朝上）
function dewdrop(r) {
  const o = G('dewdrop');
  add(o, new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.7, 6), dewMat()), 0, r * 0.8, 0);
  o.add(lowBall(AQUA, r, 1, [1, 1, 1], { material: dewMat() }));
  return o;
}
// 掛在細線下的露珠（掛點在原點，往下垂），可以擺動
function hangingDrop(len, r) {
  const o = G('hanging_drop');
  add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, len, 4), mat(CREAM)), 0, -len / 2, 0);
  const d = dewdrop(r);
  d.position.y = -len - r * 0.9;
  o.add(d);
  return o;
}
// 半透明扇形鰭紗：上緣在原點、往 -y 展開，上面水藍、下面淡紫（頂點上色），面向 +z
function fanVeil(r) {
  const o = G('fan_veil');
  const geo = new THREE.CircleGeometry(r, 12, -Math.PI / 2 - 1.0, 2.0);
  const p = geo.attributes.position, cols = [];
  const cTop = new THREE.Color('#c4f0f2'), cBot = new THREE.Color('#d6c5f6'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.copy(cTop).lerp(cBot, Math.min(1, -p.getY(i) / r)); cols.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  o.add(thin(new THREE.Mesh(geo, shared('fan', () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.62, roughness: 0.1, flatShading: true, depthWrite: false, side: THREE.DoubleSide })))));
  // 扇骨（放射紋）
  for (let i = 0; i <= 4; i++) {
    const ang = -Math.PI / 2 - 0.8 + (1.6 * i) / 4;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0045, r * 0.9, 4), mat('#e2d8fa'));
    rib.position.set(Math.cos(ang) * r * 0.47, Math.sin(ang) * r * 0.47, 0.003);
    rib.rotation.z = ang + Math.PI / 2;
    o.add(rib);
  }
  // 波浪下緣：幾顆小圓珠
  for (let i = 0; i <= 5; i++) {
    const ang = -Math.PI / 2 - 1.0 + (2.0 * i) / 5;
    add(o, lowBall('#d6c5f6', 0.011, 0, [1, 1, 0.6], { material: softGlass('#d6c5f6', 0.8) }), Math.cos(ang) * r, Math.sin(ang) * r, 0);
  }
  return o;
}
// 裙飾的位置：預設和腰部同一圈；flare 是花瓣往外翻的角度
function skirtFit(a) {
  return { ...a.fit.waist, flare: 0.55, ...(a.fit.skirt || {}) };
}

// ---------- 單品 ----------
// cat：介面分類；zones：實際佔用的位置（同位置互斥），可以依角色決定；set：所屬套裝（只用來標示推薦）
// 介面分成六大類；每一類包含幾個細分類（cat），每件單品只屬於一類
export const CATEGORIES = [
  { id: 'all', name: '全部' },
  { id: 'g_clothes', name: '主服裝', of: ['clothes'] },
  { id: 'g_head', name: '頭部／耳部／觸角配飾', of: ['head', 'face'] },
  { id: 'g_body', name: '身體／腰部配飾', of: ['neckwaist', 'backside'] },
  { id: 'g_wing', name: '翅鰭／尾部配飾', of: ['wingtail', 'tail'] },
  { id: 'g_charm', name: '掛飾／徽章', of: ['hanging', 'charm'] },
  { id: 'g_other', name: '座墊／其他', of: ['seat', 'prop'] },
];
export const catGroup = (cat) => CATEGORIES.find((c) => c.of?.includes(cat))?.id || 'g_other';

export const ITEMS = [
  // ====== 第一批：八款角色主題套裝（依參考圖，全角色適配） ======
  {
    id: 'rabbit_nightcap', name: '小睡帽', cat: 'head', tags: ['睡前'], zones: ['crown'],
    build(a) {
      const g = G(this.id), f = { ...a.fit.crown, ...a.fit.nightcap };
      const y = f.y;
      g.add(loopBand(a, y, 0.06, 0.04, mat(CREAM), { lift: f.lift, tilt: f.tilt, n: 28 }));
      const crown = capCrown(a, y, f, 0.06, 0.32, 0.16, 0.07, LAV);
      g.add(crown);
      // 貝貝的上蓋緊貼在頭後面：帽子後緣收在頭的範圍內，不從殼背後穿出去
      if (f.rear) for (const m of g.children) {
        const p = m.geometry.attributes.position, zMin = a.C.z - a.R.z * f.rear;
        for (let i = 0; i < p.count; i++) if (p.getZ(i) < zMin) p.setZ(i, zMin);
        m.geometry.computeVertexNormals();
      }
      // 從正前方看，帽子在 (x, y) 的表面
      const front = (x, py) => { g.updateMatrixWorld(true); return new THREE.Raycaster(V(x, py, a.C.z + 2), V(0, 0, -1)).intersectObject(g, true)[0]; };
      // 額頭的寶石被帽子蓋住時，戴帽子期間移到帽子正面（脫下時 stage 會移回原位）
      const cr = a.parts?.crystal, cp = cr && cr.parent === a.mounts?.body?.parent ? cr.position : null;
      const gemOut = () => {
        const hit = front(cp.x, cp.y);
        g.userData.moves = hit && hit.point.z > cp.z ? [[cr, V(cp.x, cp.y, hit.point.z + 0.005)]] : [];
      };
      if (cp && cp.z > a.C.z && cp.y > a.C.y + y + 0.05) { gemOut(); crown.userData.after = gemOut; }
      const s = star(0.042, GOLD, 0.02), hit = f.starFront && front(0.05, a.C.y + y + 0.11);
      if (hit) { // 芽芽靈：帽尖被葉子蓋住，星星改別在帽子正面
        add(g, s, hit.point.x, hit.point.y, hit.point.z + 0.004);
        facing(s, hit.face.normal.z < 0 ? hit.face.normal.clone().negate() : hit.face.normal);
      } else {
        add(g, s, a.C.x + 0.17, a.C.y + y + 0.25, a.C.z);
        s.rotation.z = -0.4;
      }
      return g;
    },
  },
  {
    id: 'rabbit_star_necklace', name: '星星項鍊', cat: 'neckwaist', tags: ['星星'], zones: ['neck'],
    build(a) {
      const g = G(this.id), f = a.fit.neck;
      g.add(loopBand(a, f.y, 0.026, 0.02, gold(), { lift: f.lift, tilt: f.tilt }));
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.03), gold()), ...loopPoint(a, f.y, Math.PI, f.lift + 0.005, f.tilt).toArray());
      const th = f.pend, front = loopPoint(a, f.y, th, f.lift + 0.005, f.tilt);
      const n = outward(th);
      add(g, bail(), front.x, front.y - 0.02, front.z).rotation.y = th + Math.PI / 2;
      const s = add(g, star(0.05, GOLD, 0.024), front.x + n.x * 0.012, front.y - 0.075, front.z + n.z * 0.012);
      s.rotation.y = th;
      add(g, gem(MINT, 0.018), front.x + n.x * 0.035, front.y - 0.075, front.z + n.z * 0.035);
      return g;
    },
  },
  {
    id: 'rabbit_star_cape', name: '星紋短披風', cat: 'clothes', tags: ['星星'], zones: ['back'],
    build(a) { return shortCape(G(this.id), a, PURPLE, '#9c82d6', MINT, { stars: true }); },
  },
  {
    id: 'axolotl_bubble_helmet', name: '透明泡泡頭罩', cat: 'head', tags: ['泡泡'], zones: ['helmet'],
    build(a) {
      const g = G(this.id);
      const H = a.fit.helmet || {};
      g.userData.rigid = true; // 泡泡維持圓形
      const rho = H.rho ?? Math.max(a.R.x, a.R.y) * 1.35 + 0.02;
      const S = a.C.clone().add(V(0, H.dy ?? 0.03, H.dz ?? 0));
      const yOpen = -(H.open ?? 0.5) * rho; // 下方開口（相對 S）
      const thMax = Math.acos(yOpen / rho);
      const back = H.back; // 只罩住前半（蝸牛的殼在後面）
      const geo = back ? new THREE.SphereGeometry(rho, 16, 10, -0.15 * Math.PI, 1.3 * Math.PI, 0, thMax)
        : new THREE.SphereGeometry(rho, 16, 10, 0, Math.PI * 2, 0, thMax);
      const shell = new THREE.Mesh(geo, glassMat('#dcf5ff', 0.2));
      shell.position.copy(S);
      shell.renderOrder = 2;
      g.add(shell);
      const rRing = Math.sqrt(rho * rho - yOpen * yOpen);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rRing, 0.026, 5, 28, back ? Math.PI * 1.3 : Math.PI * 2), mat(MINT));
      ring.rotation.x = Math.PI / 2;
      if (back) ring.rotation.z = -0.15 * Math.PI;
      add(g, ring, S.x, S.y + yOpen, S.z);
      // 角、耳朵、觸角、翅膀、鰓…從圓環孔穿出來；圓環掛在那個部位上一起動
      // 只取部位名稱：孔的方向＝部位根部→部位中心（自動算），圓環掛在部位上一起動
      const body = a.mounts?.body;
      if (body && a.parts) {
        body.updateWorldMatrix(true, false);
        const toBody = body.matrixWorld.clone().invert();
        for (const P of H.ports || []) {
          const part = a.parts[P.part];
          if (!part) continue;
          part.updateWorldMatrix(true, true);
          const from = new THREE.Vector3().setFromMatrixPosition(part.matrixWorld).applyMatrix4(toBody);
          const ctr = new THREE.Box3().setFromObject(part, true).getCenter(new THREE.Vector3()).applyMatrix4(toBody);
          const d = ctr.clone().sub(from);
          if (d.length() < 0.02) d.copy(from).sub(S);
          d.normalize();
          const m = from.clone().sub(S);
          const bq = m.dot(d), cq = m.lengthSq() - rho * rho;
          const disc = bq * bq - cq;
          if (disc < 0) continue;
          const hit = from.clone().addScaledVector(d, -bq + Math.sqrt(disc));
          const outN = hit.clone().sub(S).normalize();
          const port = new THREE.Mesh(new THREE.TorusGeometry(P.r ?? 0.075, 0.02, 5, 12), mat(MINT));
          if (P.oval) port.scale.set(1, P.oval, 1);
          // 身體座標 → 部位座標
          const M = new THREE.Matrix4().compose(hit, new THREE.Quaternion().setFromUnitVectors(Z, outN), port.scale.clone());
          M.premultiply(body.matrixWorld).premultiply(part.matrixWorld.clone().invert());
          M.decompose(port.position, port.quaternion, port.scale);
          (g.userData.extra ||= []).push([part, port]);
        }
      }
      const hi = lowBall('#ffffff', 0.05, 1, [1.6, 0.7, 0.3], { material: glassMat('#ffffff', 0.55) });
      hi.position.copy(S).add(V(-0.48, 0.6, 0.5).multiplyScalar(rho));
      hi.rotation.z = 0.6;
      g.add(hi);
      return g;
    },
  },
  {
    id: 'axolotl_shell_necklace', name: '貝殼項鍊', cat: 'neckwaist', tags: ['海洋'], zones: ['neck'],
    build(a) {
      const g = G(this.id), f = a.fit.neck;
      g.add(loopBand(a, f.y, 0.045, 0.026, gold(), { lift: f.lift, tilt: f.tilt }));
      for (const dx of [-0.08, 0.08]) {
        const c = loopPoint(a, f.y, Math.PI + dx, f.lift + 0.01, f.tilt);
        add(g, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.03), gold()), c.x, c.y, c.z).rotation.y = dx;
      }
      const th = f.pend, p = loopPoint(a, f.y, th, f.lift + 0.008, f.tilt), n = outward(th);
      add(g, bail(0.014), p.x, p.y - 0.03, p.z).rotation.y = th + Math.PI / 2;
      const shell = G('shell');
      for (let i = 0; i < 5; i++) {
        const ang = -0.75 + i * 0.375;
        const lobe = lowBall(PINK, 1, 1, [0.024, 0.045, 0.018]);
        lobe.position.set(Math.sin(ang) * 0.03, -Math.cos(ang) * 0.03, 0);
        lobe.rotation.z = ang;
        shell.add(lobe);
      }
      add(shell, lowBall(PINK, 0.018, 0), 0, 0.005, 0);
      add(shell, gem(MINT, 0.014), 0, -0.03, 0.022);
      add(g, shell, p.x + n.x * 0.02, p.y - 0.06, p.z + n.z * 0.02).rotation.y = th;
      return g;
    },
  },
  {
    id: 'axolotl_coral', name: '珊瑚頭飾', cat: 'head', tags: ['海洋'], zones: ['crown'],
    build(a) {
      const g = G(this.id);
      const X = 0.68 * a.R.x, Y = 0.96 * a.R.y;
      const xy = [];
      for (let i = 0; i <= 16; i++) {
        const phi = 0.78 + ((Math.PI - 1.56) * i) / 16;
        xy.push([Math.cos(phi) * X, Math.sin(phi) * Y]);
      }
      g.add(surfBand(a, xy, 0.018, 0.05, 0.03, mat(MINT)));
      for (const [k, h, s] of [[0, 0.13, 1], [-0.5, 0.09, 0.8], [0.5, 0.09, 0.8]]) {
        const phi = Math.PI / 2 + k * 0.6;
        const x = Math.cos(phi) * X, y = Math.sin(phi) * Y;
        const c = coral(h, PINK);
        c.scale.setScalar(s);
        c.position.copy(a.surf.point(x, y, 0.02));
        c.rotation.z = -x * 1.6;
        g.add(c);
      }
      const front = a.surf.point(0, Y * 0.96, 0.05);
      add(g, gem(MINT, 0.026), front.x, front.y, front.z);
      return g;
    },
  },
  {
    id: 'dragon_crown', name: '小皇冠', cat: 'head', tags: ['冒險'], zones: ['crown'],
    build(a) {
      const g = G(this.id);
      const N = 10, R = 0.112, H = 0.08;
      const geo = new THREE.CylinderGeometry(R, R * 1.06, H, N, 1, true);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && (i % (N + 1)) % 2 === 0) p.setY(i, p.getY(i) + 0.065);
      geo.computeVertexNormals();
      const crown = G('crown_body');
      crown.add(new THREE.Mesh(geo, mat(GOLD, { roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide })));
      add(crown, gem('#f39ac6', 0.03), 0, 0.01, R + 0.012);
      for (let i = 0; i < 4; i++) {
        const th = Math.PI / 4 + (i * Math.PI) / 2;
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.008, 4, 8, Math.PI), mat('#e3be62'));
        arch.position.set(Math.sin(th) * R * 1.03, -H / 2 + 0.002, Math.cos(th) * R * 1.03);
        arch.rotation.y = th;
        crown.add(arch);
      }
      crown.position.copy(surfaceHit(a, V(0, 1, 0.3))).add(V(0, 0.005, 0));
      crown.rotation.x = 0.32;
      perch(a, g, crown, 0.08);
      g.add(crown);
      return g;
    },
  },
  {
    id: 'dragon_cape', name: '冒險短披風', cat: 'clothes', tags: ['冒險'], zones: ['back'],
    build(a) { return shortCape(G(this.id), a, MAUVE, '#b47ea8', GOLD, { trim: '#f3dcbc' }); },
  },
  {
    id: 'dragon_bag', name: '斜背小包', cat: 'backside', tags: ['冒險'], zones: ['side_r'],
    build(a) {
      const g = G(this.id), f = a.fit.side;
      if (!a.wing) g.add(sideStrap(a, f.phiFront, f.phiBack, f.y + 0.04, 0.75 * a.R.y, 0.035, 0.04, LAV, (y) => (y < f.y + 0.2 ? (f.y + 0.2 - y) * 0.4 : 0)));
      const phi = (f.phiFront + f.phiBack) / 2, y = f.y - 0.07;
      const c = loopPoint(a, y, phi, 0.1);
      const bag = G('bag');
      bag.scale.setScalar(1.25);
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.075, 6), mat(PEACH));
      hex.rotation.set(Math.PI / 2, 0, Math.PI / 6);
      bag.add(hex);
      const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.082, 6, 1, false, -Math.PI / 2, Math.PI), mat(LAV));
      flap.rotation.set(Math.PI / 2, 0, Math.PI / 6 + Math.PI / 2);
      flap.scale.set(1, 1, 0.55);
      flap.position.y = 0.03;
      bag.add(flap);
      add(bag, gem(MINT, 0.024), 0, 0.03, 0.05);
      for (const sx of [-1, 1]) add(bag, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), gold()), 0.085 * sx, 0.075, 0);
      if (hangOnWing(g, a, 1, bag, 0.115, LAV)) return g;
      bag.position.copy(c);
      facing(bag, outward(phi));
      g.add(bag);
      return g;
    },
  },
  {
    id: 'jelly_star_clip', name: '星形髮夾', cat: 'head', tags: ['星星'], zones: ['head_r'],
    build(a) {
      const g = G(this.id);
      const clip = G('clip');
      add(clip, snapClip(0.15, LAV), 0.05, 0, 0);
      add(clip, star(0.07, GOLD, 0.03), -0.01, 0, 0.025);
      const x = 0.58 * a.R.x, y = 0.66 * a.R.y;
      clip.position.copy(a.surf.point(x, y, 0.012));
      a.surf.orient(clip, x, y);
      clip.rotateZ(0.5);
      g.add(clip);
      return g;
    },
  },
  {
    id: 'jelly_pearls', name: '珍珠環', cat: 'neckwaist', tags: ['海洋'], zones: ['neck'],
    build(a) {
      const g = G(this.id), f = a.fit.neck;
      g.add(loopBand(a, f.y, 0.022, 0.018, mat(LAV), { lift: f.lift, tilt: f.tilt }));
      for (const d of [0, -0.3, 0.3, -0.6, 0.6]) {
        const p = loopPoint(a, f.y, f.pend + d, f.lift + 0.02, f.tilt);
        add(g, lowBall(CREAM, 0.036, 1), p.x, p.y, p.z);
      }
      const back = loopPoint(a, f.y, Math.PI, f.lift + 0.01, f.tilt);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.03), mat(LAV_D)), back.x, back.y, back.z);
      return g;
    },
  },
  {
    id: 'jelly_clear_hat', name: '透明小圓帽', cat: 'head', tags: ['海洋'], zones: ['crown'],
    build(a) {
      const g = G(this.id);
      const hat = G('hat');
      hat.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), glassMat('#d9ccff', 0.42)));
      hat.add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.022, 16), glassMat('#d2c4fb', 0.55)));
      add(hat, gem(MINT, 0.03), 0.2, 0.035, 0.1);
      hat.scale.setScalar(Math.max(0.7, Math.min(1, a.R.x / 0.5)));
      hat.position.copy(surfaceHit(a, V(0.08, 1, 0))).add(V(0, -0.02, 0));
      hat.rotation.z = -0.12;
      perch(a, g, hat, 0.05);
      g.add(hat);
      return g;
    },
  },
  {
    id: 'sprout_flower', name: '小花頭飾', cat: 'head', tags: ['花'], zones: ['head_r'],
    build(a) {
      const g = G(this.id);
      const clip = G('clip');
      add(clip, snapClip(0.15, MINT), 0.06, 0, 0);
      const flower = G('flower');
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + Math.PI / 2;
        const petal = lowBall(PEACH, 1, 1, [0.055, 0.062, 0.024]);
        petal.position.set(Math.cos(ang) * 0.064, Math.sin(ang) * 0.064, 0);
        petal.rotation.z = ang - Math.PI / 2;
        flower.add(petal);
      }
      add(flower, gem(GOLD, 0.03), 0, 0, 0.024).material = gold();
      add(clip, flower, 0, 0, 0.022);
      const x = 0.6 * a.R.x, y = 0.64 * a.R.y;
      clip.position.copy(a.surf.point(x, y, 0.012));
      a.surf.orient(clip, x, y);
      clip.rotateZ(0.6);
      g.add(clip);
      return g;
    },
  },
  {
    id: 'sprout_acorn_bag', name: '橡實斜背包', cat: 'backside', tags: ['森林'], zones: ['side_r'],
    build(a) {
      const g = G(this.id), f = a.fit.side;
      const collar = a.pet === 'sprout' ? (y) => (y < 0.02 && y > -0.24 ? 0.06 : 0) : () => 0;
      if (!a.wing) g.add(sideStrap(a, f.phiFront, f.phiBack, f.y + 0.02, 0.77 * a.R.y, 0.03, 0.042, SAGE, collar));
      const phi = (f.phiFront + f.phiBack) / 2, y = f.y - 0.08;
      const c = loopPoint(a, y, phi, 0.15);
      const bag = G('acorn');
      bag.scale.setScalar(1.3);
      add(bag, lowBall('#efd8b8', 0.09, 1, [1, 1.08, 0.95]), 0, -0.02, 0);
      add(bag, lowBall(SAGE, 0.1, 1, [1.02, 0.55, 1]), 0, 0.045, 0);
      add(bag, new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.05, 5), mat('#93a777')), 0.005, 0.1, 0).rotation.z = -0.3;
      add(bag, gem(GOLD, 0.02), 0, 0.04, 0.095).material = gold();
      if (hangOnWing(g, a, 1, bag, 0.13, SAGE)) return g;
      bag.position.copy(c);
      facing(bag, outward(phi));
      g.add(bag);
      return g;
    },
  },
  {
    id: 'sprout_dew_necklace', name: '露珠項鍊', cat: 'neckwaist', tags: ['露水'], zones: ['neck'],
    build(a) {
      const g = G(this.id), f = a.fit.neck;
      g.add(loopBand(a, f.y, 0.02, 0.016, gold(), { lift: f.lift, tilt: f.tilt }));
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.025), gold()), ...loopPoint(a, f.y, Math.PI, f.lift + 0.003, f.tilt).toArray());
      const th = f.pend, p = loopPoint(a, f.y, th, f.lift + 0.008, f.tilt);
      add(g, bail(0.013), p.x, p.y - 0.022, p.z).rotation.y = th + Math.PI / 2;
      const m = glassMat(CLEAR_AQUA, 0.85);
      m.depthWrite = true;
      const tear = G('dewdrop');
      add(tear, new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.065, 6), m), 0, 0.03, 0);
      tear.add(lowBall(CLEAR_AQUA, 0.038, 1, [1, 1, 1], { material: m }));
      add(g, tear, p.x + Math.sin(th) * 0.03, p.y - 0.08, p.z + Math.cos(th) * 0.03);
      return g;
    },
  },
  {
    id: 'moth_moon_clip', name: '月牙髮飾', cat: 'head', tags: ['月亮'], zones: ['crown'],
    build(a) {
      const g = G(this.id);
      const X = 0.92 * a.R.x, Y = 0.89 * a.R.y;
      const xy = [];
      for (let i = 0; i <= 18; i++) {
        const phi = 0.25 + ((Math.PI - 0.5) * i) / 18;
        xy.push([Math.cos(phi) * X, Math.sin(phi) * Y]);
      }
      g.add(surfBand(a, xy, 0.016, 0.05, 0.028, mat(LAV)));
      for (const sx of [-1, 1]) for (const k of [0.6, 0.9]) {
        const x = Math.cos(Math.PI / 2 - k * sx) * X, y = Math.sin(Math.PI / 2 - k * sx) * Y;
        const hole = lowBall(LAV_D, 0.013, 0, [1.5, 0.7, 0.5]);
        hole.position.copy(a.surf.point(x, y, 0.031));
        a.surf.orient(hole, x, y);
        g.add(hole);
      }
      const top = a.surf.point(0, Y, 0.03);
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.022, 4, 12, Math.PI * 1.15), gold());
      moon.position.copy(top).add(V(0, 0.06, 0.012));
      moon.rotation.set(-0.25, 0, Math.PI - Math.PI * 0.075);
      g.add(moon);
      add(g, lowBall(MINT, 0.021, 1), top.x, top.y, top.z + 0.014);
      return g;
    },
  },
  {
    id: 'moth_scarf', name: '小圍巾', cat: 'clothes', tags: ['暮色'], zones: ['neck'],
    build(a) {
      const g = G(this.id), f = a.fit.neck;
      g.add(loopBand(a, f.y, 0.075, 0.04, mat('#e7b6dc'), { lift: f.lift + 0.012, tilt: f.tilt }));
      const th = f.pend + 0.5, k = loopPoint(a, f.y, th, f.lift + 0.047, f.tilt);
      add(g, lowBall('#e7b6dc', 0.045, 1), k.x, k.y, k.z);
      for (const [rz, dx] of [[0.25, -0.02], [-0.35, 0.03]]) {
        const tail = lowBall('#e7b6dc', 1, 1, [0.04, 0.085, 0.015]);
        tail.position.set(k.x + dx, k.y - 0.08, k.z + 0.01);
        tail.rotation.set(0, th, rz);
        g.add(tail);
      }
      return g;
    },
  },
  {
    id: 'moth_stardust_belt', name: '星塵腰環', cat: 'neckwaist', tags: ['星星'], zones: ['waist'],
    build(a) {
      const g = G(this.id), f = a.fit.waist;
      g.add(loopBand(a, f.y, 0.024, 0.02, gold(), { lift: f.lift + 0.005, tilt: f.tilt }));
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.034, 0.03), gold()), ...loopPoint(a, f.y, Math.PI, f.lift + 0.01, f.tilt).toArray());
      for (const [th, c] of [[-0.65, PINK], [0, MINT], [0.65, PINK]]) {
        const p = loopPoint(a, f.y, th, f.lift + 0.01, f.tilt);
        add(g, bail(0.011), p.x, p.y - 0.018, p.z).rotation.y = th + Math.PI / 2;
        add(g, gem(c, 0.03), p.x, p.y - 0.065, p.z + 0.004);
      }
      return g;
    },
  },
  {
    id: 'ray_wave_band', name: '波浪額飾', cat: 'face', tags: ['海洋'], zones: ['brow'],
    build(a) {
      const g = G(this.id), f = a.fit.brow;
      const y = f.y, k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
      const rx = f.rx ?? a.R.x * k + 0.03, rz = f.rz ?? a.R.z * k + 0.03;
      const pts = [], nrms = [];
      for (let i = 0; i <= 18; i++) {
        const th = -1.45 + (2.9 * i) / 18;
        pts.push(V(a.C.x + Math.sin(th) * rx, a.C.y + y - (1 - Math.cos(th)) * 0.025, a.C.z + Math.cos(th) * rz));
        nrms.push(V(Math.sin(th) / rx, 0, Math.cos(th) / rz));
      }
      g.add(ribbon(pts, nrms, 0.042, 0.026, mat('#dccbf7')));
      const wave = G('wave');
      for (const sx of [-1, 1]) {
        const lobe = lowBall(MINT, 1, 1, [0.085, 0.04, 0.025]);
        lobe.position.set(0.065 * sx, 0.012, 0);
        lobe.rotation.z = -0.22 * sx;
        wave.add(lobe);
        const curl = lowBall(MINT, 1, 1, [0.035, 0.028, 0.02]);
        curl.position.set(0.145 * sx, -0.005, -0.008);
        curl.rotation.z = 0.5 * sx;
        wave.add(curl);
      }
      wave.scale.setScalar(1.25);
      wave.position.set(a.C.x, a.C.y + y + 0.035, a.C.z + rz + 0.008);
      wave.rotation.x = -0.25;
      g.add(wave);
      return g;
    },
  },
  {
    id: 'ray_star_back', name: '星形背飾', cat: 'backside', tags: ['星星'], zones: ['back'],
    build(a) {
      const g = G(this.id), y = a.fit.back.y;
      if (a.fit.shellBack) { // 晶殼蝸的背被殼蓋住：星星別在殼的後面
        const o = G('shell_star');
        o.add(star(0.085, '#f6dc86', 0.035)); add(o, gem(MINT, 0.022), 0, 0, 0.03);
        if (onPart(g, a, a.fit.shellBack, o)) return g;
      }
      g.add(loopBand(a, y, 0.045, 0.022, mat(LAV), { lift: 0.012, from: Math.PI - 0.9, to: Math.PI + 0.9, n: 14 }));
      const p = loopPoint(a, y, Math.PI, 0.03);
      add(g, star(0.085, '#f6dc86', 0.035), p.x, p.y, p.z).rotation.y = Math.PI;
      add(g, gem(MINT, 0.022), p.x, p.y, p.z - 0.03);
      return g;
    },
  },
  {
    id: 'ray_tail_ribbon', name: '尾部小緞帶', cat: 'tail', tags: ['緞帶'], zones: ['tail'],
    build(a) {
      const g = G(this.id), o = G('ribbon');
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.013, 5, 14), mat(LAV));
      ring.rotation.x = Math.PI / 2;
      add(o, ring, 0, -0.05, 0);
      add(o, bow(0.095, '#f2a7c3'), 0, -0.035, 0.06);
      placeTail(g, a, o);
      return g;
    },
  },
  {
    id: 'snail_leaf_cap', name: '葉子小帽', cat: 'head', tags: ['森林'], zones: ['crown'],
    build(a) {
      const g = G(this.id), y = a.fit.crown.y;
      const k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
      const cap = G('leaf_cap');
      const r = a.R.x * k + 0.045;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 0.19, 8, 2, true), mat('#a9e2c4', { side: THREE.DoubleSide }));
      cone.position.y = 0.095;
      cone.scale.z = (a.R.z * k + 0.045) / r;
      cap.add(cone);
      const stem = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 4, 8, Math.PI * 1.1), mat('#cfe9c8'));
      stem.position.set(0, 0.2, -0.03);
      stem.rotation.y = Math.PI / 2;
      cap.add(stem);
      cap.position.set(a.C.x, a.C.y + y, a.C.z - 0.01);
      cap.rotation.x = -0.08;
      perch(a, g, cap, 0.03);
      g.add(cap);
      return g;
    },
  },
  {
    id: 'snail_star_charm', name: '殼側星形吊飾', cat: 'backside', tags: ['星星'], zones: ['charm'],
    build(a) {
      const g = G(this.id), o = G('charm');
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 8), mat(LAV));
      cap.rotation.z = Math.PI / 2;
      o.add(cap);
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.007, 4, 8), mat(LAV)), 0.02, -0.035, 0).rotation.y = Math.PI / 2;
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.007, 4, 8), mat(LAV)), 0.02, -0.065, 0);
      add(o, star(0.066, GOLD, 0.028), 0.022, -0.135, 0).rotation.y = Math.PI / 2;
      // 晶殼蝸掛在殼側；其他角色掛在腰側
      if (!onPart(g, a, a.fit.shellSide, o)) {
        const f = a.fit.waist, phi = 1.25;
        const p = loopPoint(a, f.y, phi, f.lift + 0.02);
        o.position.copy(p);
        o.rotation.y = phi - Math.PI / 2;
        g.add(o);
      }
      return g;
    },
  },
  {
    id: 'snail_mail_bag', name: '小郵差包', cat: 'backside', tags: ['郵差'], zones: ['waist', 'side_l'],
    build(a) {
      const g = G(this.id), f = a.fit.waist;
      g.add(loopBand(a, f.y, 0.045, 0.026, mat(LAV), { lift: f.lift, tilt: f.tilt }));
      const th = -Math.PI / 2, p = loopPoint(a, f.y, th, f.lift + 0.04, f.tilt);
      const bag = G('mail_bag');
      bag.scale.setScalar(1.15);
      add(bag, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.07), mat(PEACH)), 0, -0.07, 0);
      const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 3), mat('#f9dccb'));
      flap.rotation.set(Math.PI / 2, 0, 0);
      flap.scale.set(1, 1, 0.62);
      add(bag, flap, 0, -0.03, 0.037);
      add(bag, gem(MINT, 0.022), 0, -0.068, 0.045);
      for (const sx of [-1, 1]) add(bag, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.09), mat(LAV)), 0.055 * sx, 0.0, -0.005);
      bag.position.copy(p);
      facing(bag, outward(th));
      g.add(bag);
      return g;
    },
  },

  // ====== 第二批：八套職人主題配件（依新參考圖，全角色適配） ======
  // ---- 月亮維修員 ----
  {
    id: 'moon_headlamp', name: '星星工作燈', cat: 'head', tags: ['維修', '星星'], zones: ['crown'],
    build(a) {
      const g = G(this.id);
      const X = 0.86 * a.R.x, Y = 0.92 * a.R.y;
      const xy = [];
      for (let i = 0; i <= 18; i++) {
        const phi = 0.3 + ((Math.PI - 0.6) * i) / 18;
        xy.push([Math.cos(phi) * X, Math.sin(phi) * Y]);
      }
      g.add(surfBand(a, xy, 0.016, 0.045, 0.03, mat(LAV_D)));
      for (const sx of [-1, 1]) {
        const x = Math.cos(Math.PI / 2 - 1.15 * sx) * X, y = Math.sin(Math.PI / 2 - 1.15) * Y;
        const pad = lowBall('#d9c6f5', 0.035, 1, [1, 1.2, 0.7]);
        pad.position.copy(a.surf.point(x, y, 0.03));
        a.surf.orient(pad, x, y);
        g.add(pad);
      }
      // 燈：從頭箍右上方伸出的小支架＋金色星星燈罩＋發光燈面
      const px = Math.cos(Math.PI / 2 - 0.45) * X, py = Math.sin(Math.PI / 2 - 0.45) * Y;
      const base = a.surf.point(px, py, 0.03);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5), mat('#e9e4f2', { metalness: 0.3 }));
      arm.position.copy(base).add(V(0.01, 0.035, 0));
      arm.rotation.z = -0.3;
      g.add(arm);
      const lamp = G('lamp');
      lamp.add(star(0.07, GOLD, 0.045));
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 12), mat('#fff6cf', { emissive: '#fff1a8', emissiveIntensity: 1.1, flatShading: false }));
      glow.rotation.x = Math.PI / 2;
      glow.position.z = 0.03;
      lamp.add(glow);
      lamp.position.copy(base).add(V(0.035, 0.09, 0.01));
      lamp.rotation.set(-0.15, 0.25, -0.2);
      g.add(lamp);
      return g;
    },
  },
  {
    id: 'moon_tool_bib', name: '工具圍兜', cat: 'clothes', tags: ['維修'], zones: ['chest'],
    build(a) {
      const g = G(this.id);
      const top = a.fit.neck.y + 0.03, h = Math.min(0.2, top + 0.92 * a.R.y), lift = a.fit.chest.lift;
      const NU = 8, NV = 4, pos = [], idx = [], edge = [];
      const P = (u, v) => {
        const y = top - v * h - 0.05 * (1 - Math.abs(u)) * (v === 0 ? 1 : 1 - v); // 上緣 V 領
        const k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
        const x = u * a.R.x * k * 0.66 * (1 - 0.18 * v);
        return a.surf.point(x, y, lift);
      };
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const p = P(-1 + (2 * i) / NU, j / NV); pos.push(p.x, p.y, p.z); }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const q = j * (NU + 1) + i;
        idx.push(q, q + NU + 1, q + 1, q + 1, q + NU + 1, q + NU + 2);
      }
      let geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo = geo.toNonIndexed();
      geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, mat('#a8e3cf', { side: THREE.DoubleSide })));
      // 奶油色滾邊
      for (let i = 0; i <= NU; i++) edge.push(P(-1 + (2 * i) / NU, 0));
      for (let j = 1; j <= NV; j++) edge.push(P(1, j / NV));
      for (let i = NU - 1; i >= 0; i--) edge.push(P(-1 + (2 * i) / NU, 1));
      for (let j = NV - 1; j >= 1; j--) edge.push(P(-1, j / NV));
      const nrms = edge.map((p) => p.clone().sub(a.C).normalize());
      g.add(ribbon(edge, nrms, 0.026, 0.02, mat(CREAM), true));
      for (const u of [-0.85, 0.85]) {
        const b = P(u, 0.12);
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 8), gold());
        btn.position.copy(b).addScaledVector(b.clone().sub(a.C).normalize(), 0.015);
        facing(btn, b.clone().sub(a.C)).rotateX(Math.PI / 2);
        g.add(btn);
      }
      // 金色扳手＋薄荷扣環
      const c = P(0, 0.62), n = c.clone().sub(a.C).normalize();
      const wrench = G('wrench');
      add(wrench, new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.024, 0.016), gold()));
      const head = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.011, 4, 8, Math.PI * 1.4), gold());
      head.rotation.z = -Math.PI * 0.7 + Math.PI;
      add(wrench, head, 0.085, 0, 0);
      add(wrench, lowBall(GOLD, 0.017, 0), -0.08, 0, 0).material = gold();
      add(wrench, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.024), mat(MINT)), 0, 0, 0.002);
      wrench.position.copy(c).addScaledVector(n, 0.02);
      facing(wrench, n);
      g.add(wrench);
      return g;
    },
  },
  {
    id: 'moon_repair_clamp', name: '月牙維修夾', cat: 'prop', tags: ['維修', '月亮'], zones: ['side_r'],
    build(a) {
      const g = G(this.id);
      const clamp = G('clamp');
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.03, 4, 10, Math.PI * 1.25), mat('#a8e3cf'));
      c.rotation.set(Math.PI / 2, 0, -Math.PI * 0.62);
      clamp.add(c);
      const axle = add(clamp, new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6), gold()), 0.09, 0, 0);
      axle.rotation.z = Math.PI / 2;
      add(clamp, new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), gold()), 0.12, 0.022, 0);
      add(clamp, lowBall(GOLD, 0.016, 0), 0.12, 0.05, 0).material = gold();
      add(clamp, gem(GOLD, 0.016), 0.07, 0, 0).material = gold();
      const st = add(clamp, star(0.04, '#b79be6', 0.02), -0.02, -0.08, 0.06);
      st.rotation.z = 0.3;
      // 月眠兔：夾在月牙右下的邊緣；其他角色：側邊小支架
      if (a.wing) { // 浮光魟：夾在翅膀前緣
        const { x, fin, line } = a.wing(0.52), e = line.reduce((p, q) => (q.p.z > p.p.z ? q : p)).p, out = V(0.35, 0, 0.94).normalize(), o = G('wing_clamp');
        clamp.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(out, V(0, 1, 0).cross(out), V(0, 1, 0)));
        st.position.set(-0.005, -0.04, 0.03); // 星星貼著夾子，不會懸空
        clamp.position.copy(e).setX(x).addScaledVector(out, 0.02);
        o.add(clamp);
        rideWing(g, a, 1, o, x, fin);
      } else if (!onPart(g, a, a.fit.clamp, clamp)) {
        const s = sideSpot(a, 1, 0.02, -0.02);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 5), mat(LAV_D));
        arm.position.copy(s.p).addScaledVector(s.n, 0.05);
        facing(arm, s.n).rotateX(Math.PI / 2);
        g.add(arm);
        clamp.position.copy(s.p).addScaledVector(s.n, 0.1);
        clamp.rotation.y = s.phi - Math.PI / 2;
        g.add(clamp);
      }
      return g;
    },
  },
  // ---- 泡泡汽水師 ----
  {
    id: 'soda_spiral_straw', name: '螺旋吸管夾', cat: 'head', tags: ['汽水', '泡泡'], zones: ['head_r'],
    build(a) {
      const g = G(this.id);
      const o = G('straw');
      const clip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 8, 1, true), mat('#a8e3cf', { side: THREE.DoubleSide }));
      o.add(clip);
      for (const sx of [-1, 1]) add(o, new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.02), mat('#a8e3cf')), 0.03 * sx, -0.04, 0);
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        pts.push(V(Math.sin(t * Math.PI * 3.2) * 0.05 * (1 - t * 0.3), 0.02 + t * 0.32, Math.cos(t * Math.PI * 3.2) * 0.03));
      }
      o.add(tube(pts, 0.022, PINK));
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.03, 6, 1, true), mat(PINK, { side: THREE.DoubleSide }));
      tip.position.copy(pts[pts.length - 1]).add(V(0, 0.01, 0));
      o.add(tip);
      // 泡泡螈：夾在右上方的鰓上；其他角色：夾在頭頂右側
      if (!onPart(g, a, a.fit.straw, o)) {
        o.position.copy(a.surf.point(0.55 * a.R.x, 0.72 * a.R.y, 0.03));
        o.rotation.z = -0.25;
        g.add(o);
      }
      return g;
    },
  },
  {
    id: 'soda_bubble_tank', name: '汽水氣泡罐', cat: 'backside', tags: ['汽水', '泡泡'], zones: ['side_l'],
    build(a) {
      const g = G(this.id);
      const f = a.fit.side;
      // 斜掛的薰衣草色背帶（只繞身體左半邊，不擋正面）
      if (!a.wing) g.add(loopBand(a, f.y + 0.06, 0.04, 0.022, mat(LAV), { lift: 0.025, from: -Math.PI + 0.4, to: -0.35, n: 16 }));
      const s = sideSpot(a, -1, 0.1, 0.02);
      const tank = G('tank');
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.13, 3, 8), mat('#a8e3cf'));
      tank.add(body);
      const win = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.12, 3, 8), glassMat('#dffaf3', 0.45));
      win.scale.z = 0.6;
      add(tank, win, 0, 0, 0.03);
      for (const y of [-0.065, 0, 0.065]) add(tank, lowBall('#86d9b4', 0.03, 1), 0, y, 0.035);
      const capk = add(tank, new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.025, 8), gold()), 0.068, 0.0, 0);
      capk.rotation.z = Math.PI / 2;
      for (const y of [-0.07, 0.07]) add(tank, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.13), mat(LAV)), -0.04, y, -0.01);
      if (hangOnWing(g, a, -1, tank, 0.12, LAV)) return g;
      tank.position.copy(s.p);
      tank.rotation.y = s.phi;
      g.add(tank);
      return g;
    },
  },
  {
    id: 'soda_bubble_wheel', name: '尾部泡泡輪', cat: 'tail', tags: ['汽水', '泡泡'], zones: ['tail'],
    build(a) {
      const g = G(this.id), o = G('wheel');
      const clip = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 4, 10, Math.PI * 1.6), mat(CREAM));
      clip.rotation.set(Math.PI / 2, 0, Math.PI * 0.7);
      o.add(clip);
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.07), mat(CREAM)), 0, 0, 0.08);
      const ring = add(o, new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 4, 16), mat(CREAM)), 0, 0, 0.21);
      ring.rotation.y = Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2 + Math.PI / 2;
        add(o, bubble(0.042), 0, Math.cos(ang) * 0.05, 0.21 + Math.sin(ang) * 0.05);
      }
      add(o, gem(MINT, 0.02), 0, 0, 0.21).rotation.y = Math.PI / 2;
      placeTail(g, a, o);
      return g;
    },
  },
  // ---- 焦糖爆米花師 ----
  {
    id: 'popcorn_horn_cups', name: '爆米花角套', cat: 'head', tags: ['點心'],
    zones: (a) => (a.fit.pairTop ? ['pair_top'] : ['crown']),
    build(a) {
      const g = G(this.id);
      const cup = (horn) => {
        const o = G('popcorn_cup');
        add(o, stripedCup(0.085, 0.068, 0.1, RED, CREAM), 0, 0, 0);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 4, 12), mat(CREAM));
        rim.rotation.x = Math.PI / 2;
        add(o, rim, 0, 0.05, 0);
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * Math.PI * 2;
          add(o, popcorn(0.03), Math.sin(ang) * 0.055, 0.065 + (i % 2) * 0.012, Math.cos(ang) * 0.055);
        }
        if (!horn) add(o, new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.15, 6), mat('#f4e9de')), 0, 0.12, 0); // 沒有角的角色：附一個小角造型
        return o;
      };
      placePair(g, a, a.fit.pairTop, () => cup(true), () => pairHeadband(g, a, () => { const c = cup(false); c.scale.setScalar(0.8); return c; }));
      return g;
    },
  },
  {
    id: 'popcorn_tray_apron', name: '點心托盤圍裙', cat: 'clothes', tags: ['點心'], zones: ['waist'],
    build(a) {
      const g = G(this.id), f = a.fit.waist;
      g.add(loopBand(a, f.y, 0.05, 0.03, mat('#b9a3e6'), { lift: f.lift + 0.012, tilt: f.tilt }));
      const k = Math.sqrt(Math.max(0.05, 1 - (f.y / a.R.y) ** 2));
      const r = a.R.x * k + f.lift + 0.02, zs = a.R.z / a.R.x;
      // 裙片：一片一片，中間留縫
      for (let i = 0; i < 9; i++) {
        const t0 = (i / 9) * Math.PI * 2 + 0.04, t1 = ((i + 1) / 9) * Math.PI * 2 - 0.04;
        const p = capePanel(r, r + 0.06, 0.13, t0, t1, '#c4b0ec', zs);
        p.position.set(a.C.x, a.C.y + f.y - 0.01, a.C.z);
        g.add(p);
      }
      const gp = loopPoint(a, f.y, 0.9, f.lift + 0.04, f.tilt);
      add(g, gem(MINT, 0.026), gp.x, gp.y, gp.z);
      // 前面的奶油色托盤＋爆米花
      const fp = loopPoint(a, f.y - 0.03, 0, f.lift + 0.05, f.tilt);
      const tray = G('tray');
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.03, 10, 1, false, -Math.PI / 2, Math.PI), mat(CREAM));
      tray.add(plate);
      for (const [x, z, s] of [[0, 0.04, 1.2], [-0.05, 0.03, 1], [0.05, 0.03, 1], [-0.025, 0.07, 0.9], [0.03, 0.075, 0.9], [-0.075, 0.06, 0.8], [0.08, 0.06, 0.8]]) add(tray, popcorn(0.03 * s), x, 0.03, z);
      tray.position.copy(fp);
      g.add(tray);
      return g;
    },
  },
  {
    id: 'popcorn_tail_spoon', name: '尾部攪糖匙', cat: 'tail', tags: ['點心'], zones: ['tail'],
    build(a) {
      const g = G(this.id), o = G('spoon');
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8, 1, true), mat('#b9a3e6', { side: THREE.DoubleSide }));
      o.add(cuff);
      const holder = add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.045, 8, 1, true), mat('#b9a3e6', { side: THREE.DoubleSide })), 0, 0, 0.075);
      holder.rotation.x = 0.4;
      const spoon = G('spoon_body');
      add(spoon, new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.2, 5), gold()), 0, 0.02, 0);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(GOLD, { roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
      bowl.scale.set(1, 0.45, 1.25);
      bowl.rotation.x = Math.PI / 2;
      add(spoon, bowl, 0, 0.13, 0.0);
      spoon.position.set(0, 0, 0.075);
      spoon.rotation.x = 0.4 - Math.PI / 2 + Math.PI;
      o.add(spoon);
      placeTail(g, a, o);
      return g;
    },
  },
  // ---- 深海廣播員 ----
  {
    id: 'radio_antenna', name: '訊號天線', cat: 'head', tags: ['廣播'], zones: ['head_r'],
    build(a) {
      const g = G(this.id), o = G('antenna');
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.025, 8), mat('#b9a3e6')));
      o.add(tube([V(0, 0, 0), V(-0.01, 0.08, 0), V(-0.02, 0.17, 0)], 0.014, '#b9a3e6'));
      o.add(tube([V(0, 0.05, 0), V(0.04, 0.09, 0), V(0.07, 0.11, 0)], 0.012, '#b9a3e6'));
      add(o, lowBall('#a8e3cf', 0.036, 1), -0.02, 0.19, 0);
      add(o, lowBall('#a8e3cf', 0.028, 1), 0.075, 0.125, 0);
      const x = 0.42 * a.R.x, y = 0.86 * a.R.y;
      o.position.copy(a.surf.point(x, y, 0.005, false));
      const n = a.surf.normal(x, y);
      o.quaternion.setFromUnitVectors(V(0, 1, 0), n.clone().lerp(V(0, 1, 0), 0.5).normalize());
      g.add(o);
      return g;
    },
  },
  {
    id: 'radio_tuning_ring', name: '收音調頻環', cat: 'neckwaist', tags: ['廣播'], zones: ['waist'],
    build(a) {
      const g = G(this.id), f = a.fit.waist;
      g.add(loopBand(a, f.y, 0.04, 0.024, mat('#a8e3cf'), { lift: f.lift, tilt: f.tilt }));
      const gp = loopPoint(a, f.y, -0.85, f.lift + 0.03, f.tilt);
      add(g, gem(MINT, 0.032), gp.x, gp.y, gp.z);
      const th = 0.5, p = loopPoint(a, f.y, th, f.lift + 0.035, f.tilt);
      const panel = G('panel');
      add(panel, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.065, 0.03), mat(CREAM)));
      for (let i = 0; i < 3; i++) add(panel, lowBall('#a993e0', 0.02, 0), -0.07 + i * 0.045, 0, 0.022);
      for (let i = 0; i < 4; i++) add(panel, new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.012 + i * 0.008, 0.01), gold()), 0.05 + i * 0.013, -0.01 + i * 0.004, 0.02);
      panel.position.copy(p);
      panel.rotation.y = th;
      g.add(panel);
      return g;
    },
  },
  {
    id: 'radio_tentacle_mic', name: '觸手麥克風', cat: 'prop', tags: ['廣播'],
    zones: (a) => (a.fit.mic ? ['tentacle'] : a.fit.tail ? ['tail'] : ['side_r']),
    build(a) {
      const g = G(this.id), o = G('mic');
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.018, 5, 14), mat('#a8e3cf'));
      ring.rotation.x = Math.PI / 2;
      o.add(ring);
      add(o, lowBall('#b9a3e6', 0.018, 0), 0.09, 0, 0);
      o.add(tube([V(0.09, 0, 0), V(0.11, 0.05, 0), V(0.12, 0.1, 0)], 0.012, '#b9a3e6'));
      const head = G('mic_head');
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 10), gold());
      disc.rotation.x = Math.PI / 2;
      head.add(disc);
      for (let i = 0; i < 3; i++) add(head, new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.011, 0.01), mat(DARK)), 0, -0.02 + i * 0.02, 0.02);
      head.position.set(0.12, 0.15, 0);
      o.add(head);
      if (onPart(g, a, a.fit.mic, o)) return g;
      if (a.fit.tail) { placeTail(g, a, o); return g; }
      const s = sideSpot(a, 1, 0.02, -0.04);
      o.position.copy(s.p).addScaledVector(s.n, -0.02);
      o.rotation.y = s.phi - Math.PI / 2;
      o.scale.setScalar(0.85);
      g.add(o);
      return g;
    },
  },
  // ---- 雨滴收集員 ----
  {
    id: 'dew_umbrella', name: '透明集雨傘', cat: 'head', tags: ['雨滴', '露水'], zones: ['above'],
    build(a) {
      const g = G(this.id);
      const base = standBase(a, g);
      const topY = Math.max(a.top + 0.13, base.y + 0.28);
      const R = Math.max(0.46, a.R.x * 1.35), TH = 1.15, SY = 0.62; // 圓頂透明傘
      const rimY = topY - R * SY * (1 - Math.cos(TH)) * 0.35;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, topY + R * SY * 0.6 - base.y, 6), mat('#b9a3e6'));
      pole.position.set(base.x, (base.y + topY + R * SY * 0.6) / 2, base.z);
      g.add(pole);
      // Y 字支架
      for (const sx of [-1, 1]) g.add(tube([V(base.x, topY - 0.1, base.z), V(base.x + 0.06 * sx, topY - 0.04, base.z), V(base.x + 0.12 * sx, topY + 0.02, base.z)], 0.014, '#b9a3e6'));
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(R, 10, 4, 0, Math.PI * 2, 0, TH), glassMat('#bff0f0', 0.38));
      canopy.scale.y = SY;
      const cy = rimY - R * SY * Math.cos(TH);
      canopy.position.set(base.x, cy, base.z);
      canopy.renderOrder = 2;
      g.add(canopy);
      // 傘骨
      for (let i = 0; i < 10; i++) {
        const th = (i / 10) * Math.PI * 2, pts = [];
        for (let k = 0; k <= 5; k++) {
          const ph = (TH * k) / 5;
          pts.push(V(base.x + Math.sin(th) * Math.sin(ph) * (R + 0.006), cy + Math.cos(ph) * R * SY, base.z + Math.cos(th) * Math.sin(ph) * (R + 0.006)));
        }
        g.add(tube(pts, 0.006, '#c9b3f0'));
        add(g, lowBall('#c9b3f0', 0.022, 0), pts[5].x, pts[5].y - 0.01, pts[5].z);
      }
      add(g, gem(MINT, 0.035), base.x, cy + R * SY + 0.03, base.z);
      return g;
    },
  },
  {
    id: 'dew_side_bottles', name: '雙側露水瓶', cat: 'backside', tags: ['雨滴', '露水'], zones: ['waist', 'side_l', 'side_r'],
    build(a) {
      const g = G(this.id), f = a.fit.waist;
      g.add(loopBand(a, f.y, 0.03, 0.02, mat('#9fc48a'), { lift: f.lift, tilt: f.tilt }));
      for (const sx of [-1, 1]) {
        const th = (Math.PI / 2) * sx, p = loopPoint(a, f.y, th, f.lift + 0.075, f.tilt);
        const b = G('bottle');
        const glass = glassMat('#e6fbff', 0.45);
        add(b, new THREE.Mesh(new THREE.IcosahedronGeometry(0.065, 1), glass), 0, -0.07, 0);
        add(b, new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.06, 6), glass), 0, -0.01, 0);
        add(b, new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 6), mat('#4fd3d9', { emissive: '#4fd3d9', emissiveIntensity: 0.2 })), 0, -0.06, 0);
        add(b, lowBall('#4fd3d9', 0.03, 1), 0, -0.085, 0);
        add(b, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.03, 8), mat('#c9b3f0')), 0, 0.025, 0);
        add(b, new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.03), mat('#9fc48a')), 0, 0.055, -0.02);
        b.add(tube([V(0, 0.04, 0), V(0.02, 0.12, 0.0), V(0.0, 0.2, -0.01), V(-0.025, 0.24, -0.01)], 0.011, '#cfeff2', { material: glassMat('#cfeff2', 0.7) }));
        b.position.copy(p);
        b.rotation.y = th + (sx > 0 ? Math.PI : 0) - Math.PI / 2 * sx + (sx > 0 ? 0 : Math.PI);
        g.add(b);
      }
      return g;
    },
  },
  {
    id: 'dew_rain_boots', name: '小雨靴', cat: 'tail', tags: ['雨滴'], zones: ['feet'],
    build(a) {
      const g = G(this.id);
      const boot = () => {
        const o = G('boot');
        add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.08, 8, 1, true), mat(YELLOW, { side: THREE.DoubleSide })), 0, 0.0, 0);
        add(o, lowBall(YELLOW, 1, 1, [0.07, 0.035, 0.09]), 0, -0.045, 0.02);
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 4, 10), mat('#a8e3cf'));
        cuff.rotation.x = Math.PI / 2;
        add(o, cuff, 0, 0.04, 0);
        return o;
      };
      placePair(g, a, a.fit.feet, () => boot(), () => {
        // 沒有腳的角色：一雙小雨靴用細繩掛在身體下方
        for (const sx of [-1, 1]) {
          const top = a.surf.point(0.12 * sx, Math.max(a.fit.below.y, -a.R.y) * 0.92, 0);
          const len = 0.1;
          const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 4), mat('#b9a3e6'));
          thread.position.copy(top).add(V(0, -len / 2, 0));
          g.add(thread);
          const b = boot();
          b.scale.setScalar(0.8);
          b.position.copy(top).add(V(0, -len - 0.03, 0));
          g.add(b);
        }
      });
      return g;
    },
  },
  // ---- 夢境裁縫師 ----
  {
    id: 'tailor_spools', name: '觸角線軸套', cat: 'head', tags: ['裁縫'],
    zones: (a) => (a.fit.pairTop ? ['pair_top'] : ['crown']),
    build(a) {
      const g = G(this.id);
      const spool = (sx) => {
        const o = G('spool');
        add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.065, 10), mat('#e59ab3')));
        for (const y of [-0.04, 0.04]) add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.016, 10), mat(CREAM)), 0, y, 0);
        if (sx > 0) o.add(tube([V(0.045, 0.0, 0), V(0.1, 0.0, 0.01), V(0.12, 0.05, 0), V(0.09, 0.07, 0), V(0.085, 0.045, 0)], 0.009, '#b18ee0'));
        return o;
      };
      placePair(g, a, a.fit.pairTop, spool, () => pairHeadband(g, a, spool));
      return g;
    },
  },
  {
    id: 'tailor_tool_belt', name: '裁縫工具腰帶', cat: 'neckwaist', tags: ['裁縫'], zones: ['waist'],
    build(a) {
      const g = G(this.id), f = a.fit.waist;
      g.add(loopBand(a, f.y, 0.045, 0.026, mat(CREAM), { lift: f.lift, tilt: f.tilt }));
      // 金色剪刀
      const th1 = -0.6, p1 = loopPoint(a, f.y, th1, f.lift + 0.03, f.tilt);
      const sc1 = G('scissors');
      for (const sx of [-1, 1]) {
        const ring = add(sc1, new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 4, 10), gold()), 0.025 * sx, 0.03, 0);
        ring.rotation.z = 0.3 * sx;
        const blade = add(sc1, new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.1, 4), gold()), 0.012 * sx, -0.035, 0);
        blade.rotation.z = Math.PI + 0.2 * sx;
      }
      sc1.position.copy(p1);
      sc1.rotation.set(0, th1, 0.4);
      g.add(sc1);
      // 薄荷色頂針
      const th2 = 0.6, p2 = loopPoint(a, f.y - 0.02, th2, f.lift + 0.05, f.tilt);
      const th = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.08, 8), mat('#a8e3cf'));
      add(g, th, p2.x, p2.y, p2.z);
      add(g, lowBall('#a8e3cf', 0.035, 1, [1, 0.6, 1]), p2.x, p2.y + 0.04, p2.z);
      return g;
    },
  },
  {
    id: 'tailor_ruler_clips', name: '翅膀量尺夾', cat: 'prop', tags: ['裁縫'], zones: ['wingclip'],
    build(a) {
      const g = G(this.id);
      const clip = () => {
        const o = G('ruler_clip');
        add(o, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.05), mat('#a8e3cf')));
        for (let i = 0; i < 3; i++) add(o, new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.025, 0.006), gold()), -0.02 + i * 0.018, 0.005, 0.027);
        add(o, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.065, 0.065), mat('#b9a3e6')), 0.06, 0, 0);
        return o;
      };
      placePair(g, a, a.fit.clips, clip, () => {
        for (const sx of [-1, 1]) {
          const s = sideSpot(a, sx, 0.03, 0.05);
          const c = clip();
          c.position.copy(s.p);
          c.rotation.y = s.phi - Math.PI / 2;
          g.add(c);
        }
      });
      return g;
    },
  },
  // ---- 星圖測繪員 ----
  {
    id: 'chart_astrolabe', name: '背部星盤', cat: 'backside', tags: ['星星', '測繪'], zones: ['above'],
    build(a) {
      const g = G(this.id), o = G('astrolabe');
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.04, 8), mat('#b9a3e6')));
      for (const sx of [-1, 1]) add(o, lowBall(GOLD, 0.014, 0), 0.085 * sx, 0.02, 0.03).material = gold();
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 5), mat('#9f8fc8')), 0, 0.17, 0);
      const ringG = add(o, new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 4, 16), gold()), 0, 0.17, 0);
      ringG.rotation.y = 0.5;
      const ringM = add(o, new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 4, 16), mat('#a8e3cf')), 0, 0.17, 0);
      ringM.rotation.y = -0.9;
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4), mat('#9f8fc8')), 0, 0.17, 0).rotation.z = Math.PI / 2;
      const st = add(o, new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), gold()), 0, 0.17, 0);
      st.scale.set(0.75, 1.3, 0.5);
      add(o, gem(GOLD, 0.03), 0, 0.33, 0).material = gold();
      for (const sx of [-1, 1]) add(o, gem(MINT, 0.022), Math.cos(-0.9) * 0.125 * sx, 0.17, Math.sin(0.9) * 0.125 * sx).rotation.z = Math.PI / 2;
      if (!onPart(g, a, a.fit.shellTop, o)) {
        o.position.copy(standBase(a, g)).add(V(0, 0.01, 0));
        o.scale.setScalar(sc(a));
        g.add(o);
      }
      return g;
    },
  },
  {
    id: 'chart_star_map', name: '折疊星圖', cat: 'prop', tags: ['星星', '測繪'], zones: ['side_r'],
    build(a) {
      const g = G(this.id), o = G('star_map');
      for (const sx of [-1, 1]) {
        const page = G('page');
        add(page, new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.012), mat('#b9a3e6')));
        add(page, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.006), mat(DARK)), 0, 0, 0.008);
        page.position.x = 0.065 * sx;
        const hinge = G('hinge');
        hinge.rotation.y = -0.3 * sx;
        hinge.add(page);
        o.add(hinge);
      }
      // 星星與連線（在右頁）
      const pts = [V(-0.09, 0.04, 0.02), V(0.04, 0.0, 0.03), V(-0.05, -0.05, 0.02)];
      for (const p of pts) add(o, star(0.022, GOLD, 0.01), p.x, p.y, p.z + 0.012);
      for (let i = 0; i < 2; i++) {
        const A = pts[i], B = pts[i + 1], len = A.distanceTo(B);
        const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, len, 4), mat(MINT));
        ln.position.copy(A).add(B).multiplyScalar(0.5).add(V(0, 0, 0.01));
        ln.quaternion.setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize());
        o.add(ln);
      }
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.19, 8), mat(CREAM)), -0.14, 0, -0.02);
      const s = sideSpot(a, 1, 0.12, 0.04);
      o.position.copy(s.p);
      o.rotation.y = s.phi - 0.5;
      o.scale.setScalar(0.95);
      g.add(o);
      return g;
    },
  },
  {
    id: 'chart_tail_compass', name: '尾部指南針', cat: 'tail', tags: ['測繪'], zones: ['tail'],
    build(a) {
      const g = G(this.id), o = G('compass');
      o.add(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.055, 8, 1, true), mat('#b9a3e6', { side: THREE.DoubleSide })));
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.022, 10), gold());
      disc.rotation.x = Math.PI / 2;
      add(o, disc, 0, 0, 0.065);
      const needle = add(o, new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), mat(MINT, { emissive: MINT, emissiveIntensity: 0.15 })), 0, 0, 0.08);
      needle.scale.set(0.45, 1.1, 0.3);
      needle.rotation.z = 0.6;
      for (const sx of [-1, 1]) add(o, lowBall(GOLD, 0.012, 0), 0.062 * sx, 0, 0.04).material = gold();
      placeTail(g, a, o);
      return g;
    },
  },
  // ---- 移動點心屋 ----
  {
    id: 'bakery_awning', name: '螺殼遮棚', cat: 'backside', tags: ['點心', '麵包'], zones: ['above'],
    build(a) {
      const g = G(this.id), o = G('awning');
      const W = 0.5, D = 0.3, NX = 8;
      let geo = new THREE.PlaneGeometry(W, D, NX, 3);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i), x = p.getX(i);
        p.setY(i, 0.08 - Math.abs(z) * 0.45 - (x / W) ** 2 * 0.06);
      }
      geo = geo.toNonIndexed();
      const cols = [], cM = new THREE.Color('#9fe0c6'), cC = new THREE.Color('#fbf3dc');
      for (let i = 0; i < geo.attributes.position.count; i += 3) {
        const x = (geo.attributes.position.getX(i) + geo.attributes.position.getX(i + 1) + geo.attributes.position.getX(i + 2)) / 3;
        const c = Math.floor(((x + W / 2) / W) * NX) % 2 ? cC : cM;
        for (let j = 0; j < 3; j++) cols.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      geo.computeVertexNormals();
      add(o, new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide })), 0, 0.2, 0);
      // 前後的波浪邊
      for (const sz of [-1, 1]) for (let i = 0; i < NX; i++) {
        const x = -W / 2 + (i + 0.5) * (W / NX);
        const sc2 = lowBall(i % 2 ? '#fbf3dc' : '#9fe0c6', 1, 0, [W / NX / 2, 0.03, 0.012]);
        sc2.position.set(x, 0.2 + 0.08 - (D / 2) * 0.45 - (x / W) ** 2 * 0.06 - 0.025, (sz * D) / 2);
        o.add(sc2);
      }
      for (const sx of [-1, 1]) {
        add(o, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.035), mat('#a993e0')), 0.17 * sx, 0.09, 0);
        add(o, gem('#f2d9f5', 0.02), 0.17 * sx, 0.0, 0.025);
      }
      if (!onPart(g, a, a.fit.shellTop, o)) {
        const base = standBase(a, g);
        const lift = Math.max(0, a.top - base.y - 0.12);
        o.position.copy(base);
        o.children.forEach((c) => { c.position.y += lift; });
        if (lift > 0) for (const sx of [-1, 1]) add(o, new THREE.Mesh(new THREE.BoxGeometry(0.03, lift + 0.02, 0.03), mat('#a993e0')), 0.17 * sx, lift / 2, 0);
        o.scale.setScalar(sc(a));
        g.add(o);
      }
      return g;
    },
  },
  {
    id: 'bakery_croissant_case', name: '可頌展示櫃', cat: 'prop', tags: ['點心', '麵包'], zones: ['side_l'],
    build(a) {
      const g = G(this.id), o = G('case');
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.13), mat(CREAM)));
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 6, 1, false, 0, Math.PI), glassMat('#e2d8ff', 0.35));
      dome.rotation.z = Math.PI / 2;
      dome.scale.set(1, 1, 1.05);
      add(o, dome, 0, 0.012, 0);
      for (const x of [-0.055, 0.055]) {
        const cr = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.017, 5, 8, Math.PI * 1.2), mat('#f0c766'));
        cr.rotation.set(Math.PI / 2, 0, -Math.PI * 0.1);
        add(o, cr, x, 0.03, 0);
      }
      for (const sx of [-1, 1]) {
        add(o, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.03), mat('#a993e0')), 0.09 * sx, -0.045, -0.04);
        add(o, gem('#f2d9f5', 0.014), 0.09 * sx, -0.07, -0.02);
      }
      const s = sideSpot(a, -1, 0.1, 0.02);
      o.position.copy(s.p);
      o.rotation.y = s.phi - Math.PI / 2 + Math.PI;
      g.add(o);
      return g;
    },
  },
  {
    id: 'bakery_oven_door', name: '迷你烤箱門', cat: 'backside', tags: ['點心', '麵包'], zones: ['back'],
    build(a) {
      const g = G(this.id), o = G('oven_door');
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.19, 0.04), mat('#f3b8c8')));
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.02), mat('#f6d77a', { emissive: '#f6c94a', emissiveIntensity: 0.25 })), 0, 0.025, 0.018);
      const handle = add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 6), gold()), 0, -0.055, 0.04);
      handle.rotation.z = Math.PI / 2;
      for (const sx of [-1, 1]) add(o, new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.025), gold()), 0.05 * sx, -0.055, 0.028);
      for (const y of [-0.05, 0.05]) add(o, gem(GOLD, 0.016), -0.092, y, 0).material = gold();
      if (!onPart(g, a, a.fit.shellBack, o)) {
        const y = a.fit.back.y;
        o.position.copy(a.surf.point(0, y, 0.035, true));
        o.quaternion.setFromUnitVectors(Z, a.surf.normal(0, y, true));
        g.add(o);
      }
      return g;
    },
  },
  // ====== 貝貝專屬：海葵花語（海底花園的小精靈）、月光螺潮（特別服裝）；推薦貝貝，所有角色都能穿 ======
  // ---- 海葵花語 ----
  {
    id: 'beibei_anemone_halo', name: '海葵花冠', cat: 'head', tags: ['海洋', '花'], zones: ['crown'],
    build(a) {
      const g = G(this.id);
      const halo = G('anemone_halo');
      const X = 0.72 * a.R.x, Y = 0.97 * a.R.y;
      // 短弧形底座
      const xy = [];
      for (let i = 0; i <= 16; i++) {
        const phi = 0.55 + ((Math.PI - 1.1) * i) / 16;
        xy.push([Math.cos(phi) * X, Math.sin(phi) * Y]);
      }
      halo.add(surfBand(a, xy, 0.02, 0.048, 0.034, mat(LAV)));
      // 海葵觸鬚：中間粉橘最高，往外淡紫、粉橘交錯、越外側越短，末端圓潤
      const K = [[0, 0.2, PEACH], [0.29, 0.17, LAV], [-0.29, 0.17, LAV], [0.56, 0.14, PEACH], [-0.56, 0.14, PEACH], [0.82, 0.105, LAV], [-0.82, 0.105, LAV], [1.02, 0.07, LAV], [-1.02, 0.07, LAV]];
      for (const [k, h, c] of K) {
        const phi = Math.PI / 2 - k;
        const x = Math.cos(phi) * X, y = Math.sin(phi) * Y;
        const p = petal(h, c);
        p.position.copy(a.surf.point(x, y, 0.025));
        p.rotation.set(-0.34, 0, -k * 0.8);
        halo.add(p);
      }
      const px = Math.cos(Math.PI / 2 - 0.45) * X, py = Math.sin(Math.PI / 2 - 0.45) * Y;
      const pearl = add(halo, lowBall(CREAM, 0.026, 1, [1, 1, 1], { material: pearlMat() }), ...a.surf.point(px, py, 0.075).toArray());
      pearl.position.y += 0.05;
      // 整頂花冠繞頭部中心往後仰，戴在頭部偏後：雙耳和額頭水晶都露出來
      const ax = V(1, 0, 0), tilt = -0.42;
      for (const c of halo.children) { c.position.sub(a.C).applyAxisAngle(ax, tilt).add(a.C); c.rotateOnWorldAxis(ax, tilt); }
      // 以頭部中心為軸做很輕微的左右擺動
      const pivot = G('halo_pivot');
      pivot.position.copy(a.C);
      for (const c of [...halo.children]) { c.position.sub(a.C); pivot.add(c); }
      g.add(pivot);
      g.userData.sway = (t) => { pivot.rotation.z = Math.sin(t * 0.8) * 0.022; };
      return g;
    },
  },
  {
    id: 'beibei_petal_skirt', name: '花瓣裙飾', cat: 'clothes', tags: ['花'], zones: ['skirt'],
    build(a) {
      const g = G(this.id), f = skirtFit(a);
      // 細薄腰環
      g.add(loopBand(a, f.y, 0.02, 0.018, mat(MINT_D), { lift: f.lift + 0.006, tilt: f.tilt }));
      // 一圈向下展開的海洋花瓣：粉橘、粉紅、淡紫漸變，交錯前後疊在一起
      const k = Math.sqrt(Math.max(0.05, 1 - (f.y / a.R.y) ** 2));
      const girth = (a.R.x + a.R.z) * 0.5 * k;
      const N = Math.round(Math.max(11, Math.min(16, girth * 34)));
      const colors = [PEACH, PINK, LAV, PINK];
      const petals = [];
      for (let i = 0; i < N; i++) {
        const th = (i / N) * Math.PI * 2;
        const w = (girth * Math.PI * 2 / N) * 1.45, h = Math.max(0.1, Math.min(0.17, girth * 0.5));
        const p = skirtPetal(w, h, colors[i % colors.length]);
        const sw = G('petal_swing');
        sw.position.copy(loopPoint(a, f.y - 0.004, th, f.lift + 0.016 + (i % 2) * 0.006, f.tilt));
        sw.rotation.set(0, th, 0);
        sw.rotateX(-f.flare);
        sw.add(p);
        sw.userData.bx = sw.rotation.x;
        g.add(sw);
        petals.push(sw);
      }
      const fp = loopPoint(a, f.y, 0, f.lift + 0.024, f.tilt);
      add(g, lowBall(CREAM, 0.022, 1, [1, 1, 1], { material: pearlMat() }), fp.x, fp.y, fp.z);
      // 每片花瓣有一點時間差地輕晃
      g.userData.sway = (t) => {
        for (const [i, p] of petals.entries()) { p.rotation.set(0, (i / N) * Math.PI * 2, 0); p.rotateX(-f.flare + Math.sin(t * 1.5 - i * 0.55) * 0.05); }
      };
      return g;
    },
  },
  {
    id: 'beibei_pearl_lamp', name: '珍珠花苞燈', cat: 'prop', tags: ['花', '珍珠'], zones: ['side_r'],
    build(a) {
      const g = G(this.id);
      const lamp = G('pearl_lamp');
      // 柔光珍珠（亮度會慢慢呼吸，心跳時亮一下）
      const glow = glowMat('#fff3d6', '#ffe2a0', 0.5);
      add(lamp, new THREE.Mesh(new THREE.IcosahedronGeometry(0.048, 1), glow), 0, 0.07, 0.012);
      // 淡紫花瓣包覆：後面高、前面低，珍珠朝前露出來
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + Math.PI / 5;
        const front = (1 + Math.cos(ang)) / 2;
        const p = lowBall(i % 2 ? LAV : LAV_D, 1, 1, [0.038, 0.06 - front * 0.016, 0.02]);
        p.position.set(Math.sin(ang) * 0.044, 0.055 - front * 0.008, Math.cos(ang) * 0.044);
        p.rotation.set(0, ang, 0);
        p.rotateX(0.32 + front * 0.35);
        lamp.add(p);
      }
      // 薄荷綠花萼＋兩片葉子
      add(lamp, lowBall(MINT_D, 0.034, 1, [1, 0.6, 1]), 0, 0.022, 0);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.04, 4), mat(MINT_D));
        s.position.set(Math.sin(ang) * 0.03, 0.03, Math.cos(ang) * 0.03);
        s.rotation.set(Math.cos(ang) * 0.6, 0, -Math.sin(ang) * 0.6);
        lamp.add(s);
      }
      for (const sx of [-1, 1]) {
        const leaf = lowBall(SAGE_L, 1, 1, [0.07, 0.014, 0.03]);
        leaf.position.set(0.06 * sx, 0.008, 0.01);
        leaf.rotation.set(0, 0.25 * sx, -0.3 * sx);
        lamp.add(leaf);
      }
      // 背面的夾子（可拆卸掛載結構）
      add(lamp, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 0.014), mat(LAV_D)), 0, 0.02, -0.04);
      // 貝貝：夾在扇貝右側殼緣、珍珠朝鏡頭；其他角色：身體右側的小支架
      if (!onPart(g, a, a.fit.lamp, lamp)) {
        const s = sideSpot(a, 1, 0.02, 0);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5), mat(LAV_D));
        arm.position.copy(s.p).addScaledVector(s.n, 0.035);
        facing(arm, s.n).rotateX(Math.PI / 2);
        g.add(arm);
        lamp.position.copy(s.p).addScaledVector(s.n, 0.085).add(V(0, -0.03, 0));
        lamp.rotation.y = s.phi * 0.45; // 往前轉，珍珠朝向鏡頭
        g.add(lamp);
      }
      let pulse = 0, last = 0;
      g.userData.beat = () => { pulse = 1; };
      g.userData.sway = (t) => { pulse = Math.max(0, pulse - (t - last) * 2.5); last = t; glow.emissiveIntensity = 0.42 + Math.sin(t * 1.1) * 0.14 + pulse * 0.35; };
      return g;
    },
  },
  // ---- 月光螺潮（特別服裝） ----
  {
    id: 'beibei_jelly_clip', name: '水母海螺髮夾', cat: 'head', tags: ['海洋', '月亮'], zones: ['head_r'],
    build(a) {
      const g = G(this.id);
      const clip = G('jelly_clip');
      // 透明水母傘：波浪傘緣
      const domeGeo = new THREE.SphereGeometry(0.085, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      const p = domeGeo.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.012) { const ang = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) - 0.008 - 0.008 * Math.cos(ang * 6)); }
      domeGeo.computeVertexNormals();
      const dome = thin(new THREE.Mesh(domeGeo, thinGlass('#d7c6ff', 0.42)));
      dome.scale.set(1, 0.85, 1);
      clip.add(dome);
      // 傘罩內側的奶油粉海螺（透過透明傘看得到螺旋）
      const conch = conchShell(0.032);
      conch.position.set(0, 0.012, 0);
      conch.rotation.set(0.25, 0, -0.9);
      clip.add(conch);
      // 兩條短流蘇，末端小珍珠（會輕輕擺動）
      const tassels = [];
      for (const sx of [-1, 1]) {
        const len = sx < 0 ? 0.075 : 0.06;
        const t = G('tassel');
        t.position.set(0.028 * sx, -0.01, 0.012);
        add(t, new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 5), mat(LAV_D)), 0, -len / 2, 0);
        add(t, lowBall(CREAM, 0.018, 1, [1, 1, 1], { material: pearlMat() }), 0, -len - 0.01, 0);
        clip.add(t);
        tassels.push(t);
      }
      // 側邊的小夾環
      const ring = add(clip, new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.008, 4, 10), mat(LAV_D)), 0.095, 0.015, 0);
      ring.rotation.y = Math.PI / 2;
      clip.scale.setScalar(Math.max(0.85, Math.min(1.1, a.R.x / 0.36)));
      // 頭部單側、靠近耳根（避開眼睛、雙耳、額頭水晶）
      const fx = a.fit.hairclip || { x: 0.6, y: 0.62 };
      const x = fx.x * a.R.x, y = fx.y * a.R.y;
      clip.position.copy(a.surf.point(x, y, 0.05));
      a.surf.orient(clip, x, y);
      clip.rotateX(Math.PI / 2 - 0.55); // 傘頂朝外上方
      clip.rotateY(0.4);
      g.add(clip);
      g.userData.sway = (t) => { for (const [i, s] of tassels.entries()) s.rotation.z = Math.sin(t * 1.7 + i * 1.3) * 0.12; };
      return g;
    },
  },
  {
    id: 'beibei_tidal_skirt', name: '潮汐輕紗裙飾', cat: 'clothes', tags: ['海洋', '月亮'], zones: ['skirt'],
    build(a) {
      const g = G(this.id), f = skirtFit(a);
      // 單一腰環＋前方珍珠扣
      g.add(loopBand(a, f.y, 0.024, 0.02, mat(MINT_D), { lift: f.lift + 0.006, tilt: f.tilt }));
      const fp = loopPoint(a, f.y, 0, f.lift + 0.026, f.tilt);
      add(g, lowBall(CREAM, 0.024, 1, [1, 1, 1], { material: pearlMat() }), fp.x, fp.y, fp.z);
      // 左右兩側的短波浪飄帶（從腰環往外捲）
      const ribbons = [];
      for (const sx of [-1, 1]) {
        const pts = [], nrms = [];
        for (let i = 0; i <= 14; i++) {
          const s = i / 14, th = (0.35 + s * 0.95) * sx;
          const p = loopPoint(a, f.y + 0.012 * Math.sin(s * Math.PI * 3), th, f.lift + 0.018 + s * 0.035, f.tilt);
          pts.push(p);
          nrms.push(V(Math.sin(th), 0.35, Math.cos(th)));
        }
        const rb = ribbon(pts, nrms, 0.034, 0.012, mat(MINT), false);
        g.add(rb);
        ribbons.push(rb);
      }
      // 腰環下方的扇形鰭紗（水藍到淡紫），前面兩片小、兩側兩片大
      const k = Math.sqrt(Math.max(0.05, 1 - (f.y / a.R.y) ** 2));
      const girth = (a.R.x + a.R.z) * 0.5 * k;
      const fans = [];
      for (const [th, r] of [[0.55, 0.85], [-0.55, 0.85], [1.45, 1], [-1.45, 1], [2.5, 0.85], [-2.5, 0.85]]) {
        const fan = fanVeil(Math.max(0.11, Math.min(0.19, girth * 0.58)) * r);
        const sw = G('fan_swing');
        sw.position.copy(loopPoint(a, f.y - 0.01, th, f.lift + 0.02, f.tilt));
        sw.rotation.set(0, th, 0);
        sw.rotateX(-f.flare * 0.6);
        sw.add(fan);
        sw.userData.th = th;
        g.add(sw);
        fans.push(sw);
      }
      // 鰭紗與飄帶緩慢起伏
      g.userData.sway = (t) => {
        for (const [i, s] of fans.entries()) { s.rotation.set(0, s.userData.th, 0); s.rotateX(-f.flare * 0.6 + Math.sin(t * 1.2 - i * 0.8) * 0.07); }
        for (const [i, r] of ribbons.entries()) r.position.y = Math.sin(t * 1.4 + i * Math.PI) * 0.004;
      };
      return g;
    },
  },
  {
    id: 'beibei_conch_lantern', name: '海螺露滴晶燈', cat: 'prop', tags: ['海洋', '月亮'], zones: ['side_l'],
    build(a) {
      const g = G(this.id);
      const o = G('conch_lantern');
      // 上方掛環
      const ring = add(o, new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 4, 10), mat(LAV_D)), 0, 0.085, -0.01);
      ring.rotation.y = Math.PI / 2;
      // 海螺：螺尖朝上後方，螺口朝外（+z）
      const conch = conchShell(0.05);
      conch.rotation.set(-Math.PI * 0.42, 0, 0);
      o.add(conch);
      // 內嵌薄荷色切面水晶（光集中在螺口裡，慢慢明暗）
      const glow = glowMat(MINT, MINT, 0.55);
      const gm = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), glow);
      gm.scale.set(1, 1.3, 0.7);
      gm.position.set(0, -0.004, 0.02);
      o.add(gm);
      // 下方兩顆透明小露滴（輕晃）
      const drops = [];
      for (const sx of [-1, 1]) {
        const d = hangingDrop(0.03, 0.015);
        d.position.set(0.02 * sx, -0.035, 0.03);
        o.add(d);
        drops.push(d);
      }
      // 貝貝：掛在扇貝左側殼緣；其他角色：身體左側的小支架
      if (!onPart(g, a, a.fit.lantern, o)) {
        const s = sideSpot(a, -1, 0.02, 0.02);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 5), mat(LAV_D));
        arm.position.copy(s.p).addScaledVector(s.n, 0.035);
        facing(arm, s.n).rotateX(Math.PI / 2);
        g.add(arm);
        o.position.copy(s.p).addScaledVector(s.n, 0.085).add(V(0, -0.06, 0));
        o.rotation.y = s.phi * 0.45;
        g.add(o);
      }
      g.userData.sway = (t) => {
        glow.emissiveIntensity = 0.45 + Math.sin(t * 0.9) * 0.2;
        for (const [i, d] of drops.entries()) d.rotation.z = Math.sin(t * 1.8 + i * 1.7) * 0.15;
      };
      return g;
    },
  },
  {
    id: 'beibei_dewdrop_trim', name: '貝緣露滴飾條', cat: 'hanging', tags: ['露水', '月亮'],
    zones: (a) => (a.fit.trim ? ['trim'] : ['trim_back']),
    build(a) {
      const g = G(this.id);
      const drops = [];
      // 短弧形淡紫支架（兩端小環），三顆露滴垂在下面；弧形中心在 -z
      const make = (span, r) => {
        const o = G('dewdrop_trim');
        const pts = [], nrms = [];
        for (let i = 0; i <= 14; i++) {
          const th = -span + (2 * span * i) / 14;
          pts.push(V(Math.sin(th) * r, 0, Math.cos(th) * r - r));
          nrms.push(V(Math.sin(th), 0, Math.cos(th)));
        }
        o.add(ribbon(pts, nrms, 0.022, 0.02, mat(LAV), false));
        for (const sx of [-1, 1]) {
          const end = add(o, new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.007, 4, 8), mat(LAV_D)), Math.sin(span * sx) * r, 0, Math.cos(span) * r - r);
          end.rotation.y = span * sx;
        }
        for (const k of [-0.55, 0, 0.55]) {
          const th = k * span;
          const d = hangingDrop(k === 0 ? 0.034 : 0.026, k === 0 ? 0.022 : 0.019);
          d.position.set(Math.sin(th) * r, -0.008, Math.cos(th) * r - r + 0.008);
          o.add(d);
          drops.push(d);
        }
        return o;
      };
      // 三顆露滴略有時間差地輕晃
      g.userData.sway = (t) => { for (const [i, d] of drops.entries()) { d.rotation.x = Math.sin(t * 1.6 + i * 0.9) * 0.1; d.rotation.z = Math.sin(t * 1.3 + i * 1.4) * 0.06; } };
      // 貝貝：固定在扇貝前緣，露滴朝外垂下
      if (a.fit.trim && onPart(g, a, a.fit.trim, make(0.26, 0.95))) return g;
      if (a.fit.trimBack && onPart(g, a, a.fit.trimBack, make(0.75, 0.24))) return g;
      // 其他角色：背部下緣的短弧形掛飾（不和前面的裙飾擠在一起）
      const y = Math.max(a.fit.waist.y - 0.06, -0.8 * a.R.y);
      const k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
      const r = a.R.z * k + 0.025;
      const o = make(0.55, r);
      o.position.copy(loopPoint(a, y, Math.PI, 0.025));
      o.rotation.y = Math.PI;
      g.add(o);
      return g;
    },
  },
];

// 短披風的共用版型（星紋短披風、冒險短披風）：領口往前傾，前緣落在臉的下方，不擋眼睛和腮紅
// o：{ stars 金色小星星, trim 滾邊顏色（下襬做成尖角，下襬和前緣各一道寬邊，上面再一道細線） }
function shortCape(g, a, color, collarColor, claspColor, o) {
  // 版型：領圈高度、前後傾斜、外擴、長度、布的範圍（θ=0 在正前方）。有翅膀的角色背後留開口
  const TAU = Math.PI * 2, wings = a.fit.wings, D = wings ? { y: a.fit.neck.y + 0.02, tilt: -0.16, flare: 0.07, h: 0.2, spans: [[0.5, 2.0], [TAU - 2.0, TAU - 0.5]] } : { y: a.fit.neck.y + 0.145, tilt: 0.3, flare: 0.07, h: 0.22, spans: [[0.42, TAU - 0.42]] };
  const f = { ...D, ...a.fit.cape }, yAt = typeof f.y === 'function' ? f.y : () => f.y;
  const cape = G('cape');
  cape.position.copy(a.C);
  cape.rotation.x = f.tilt;
  g.add(cape);
  // girth(θ, y)：身體（和裡面的衣物）在這個方向、這個高度的半徑。領圈貼著它繞一圈，布料從領圈垂下、遇到突出的地方就蓋過去
  const draw = (girth) => {
    for (const c of [...cape.children]) { cape.remove(c); c.traverse((m) => m.geometry?.dispose()); }
    const NT = 72, NV = 16, pick = (T, fn) => T.map((_, i) => fn(i)), at = (T, i) => T[(i + NT) % NT];
    const smooth = (T, k, grow) => { let S = grow ? pick(T, (i) => Math.max(at(T, i - 1), T[i], at(T, i + 1))) : T; for (let q = 0; q < k; q++) { const R = S; S = pick(R, (i) => (at(R, i - 1) + 2 * R[i] + at(R, i + 1)) / 4); } return S; };
    const th = Array.from({ length: NT }, (_, i) => (i / NT) * TAU);
    const neck = smooth(th.map((t) => Math.max(...[-0.03, 0, 0.03].map((d) => girth(t, yAt(t) + d))) + 0.02), 4, true);
    const rows = [neck];
    for (let j = 1; j <= NV; j++) { const v = j / NV, B = smooth(th.map((t) => girth(t, yAt(t) - f.h * v) + 0.02), 3, true); rows.push(pick(neck, (i) => Math.max(rows[j - 1][i], neck[i] + f.flare * v, B[i]))); }
    const r = (t, v) => { const u = ((((t / TAU) * NT) % NT) + NT) % NT, w = Math.max(0, Math.min(NV - 0.001, v * NV)), i = Math.floor(u) % NT, j = Math.floor(w), p = u - Math.floor(u), q = w - j, l = (R) => R[i] * (1 - p) + R[(i + 1) % NT] * p; return l(rows[j]) * (1 - q) + l(rows[j + 1]) * q; };
    const spot = (t, v, lift = 0, len = f.h) => { const R = r(t, v) + lift; return V(Math.sin(t) * R, yAt(t) - len * v, Math.cos(t) * R); };
    for (const [t0, t1] of f.spans) capeCloth(cape, spot, f.h, t0, t1, color, o.trim);
    const ring = th.filter((_, i) => i % 2 === 0);
    cape.add(ribbon(ring.map((t) => spot(t, 0, 0.004)), ring.map(outward), 0.055, 0.034, mat(collarColor), true));
    const clasp = add(cape, gem(claspColor, 0.036), ...spot(0, 0, 0.05).toArray());
    clasp.scale.z = 1.25; // 後側插進領子，前面露得夠多，加厚列印時才不會被領子埋住
    if (claspColor === GOLD) clasp.material = gold();
    if (o.stars) for (const [t0, t1] of f.spans) {
      const n = Math.round((t1 - t0) / 0.55);
      for (let i = 0; i < n; i++) { const t = t0 + ((t1 - t0) * (i + 0.5)) / n; facing(add(cape, star(0.026, GOLD, 0.012), ...spot(t, i % 2 ? 0.78 : 0.42, 0.012).toArray()), outward(t)); }
    }
  };
  // 還沒穿到角色身上（縮圖）時先照橢球身形
  draw((t, y) => Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2)) / Math.hypot(Math.sin(t) / a.R.x, Math.cos(t) / a.R.z));
  g.userData.wrap = { node: cape, draw };
  if (a.girth) g.userData.rigid = true; // 直接依實際外形裁切，不再逐點變形
  return g;
}
// 披風的布：θ 從 t0 到 t1、往下 h。spot(θ, v, 離布面的距離, 長度) 給出布面上的點
function capeCloth(g, spot, h, t0, t1, color, trim) {
  const n = Math.max(8, Math.round((t1 - t0) / 0.13)), points = Math.max(2, Math.round((t1 - t0) / 0.68)), T = (i) => t0 + ((t1 - t0) * i) / n;
  const wave = (i) => { const u = (i / n) * points; return trim ? 0.04 * (1 - 2 * Math.abs(u - Math.round(u))) - 0.04 : 0; }; // 尖角下襬：邊界最長、中間縮短
  const at = (i, v, lift = 0) => spot(T(i), v, lift, h + wave(i));
  const rows = 6, pos = [], put = (...l) => { for (const p of l) pos.push(p.x, p.y, p.z); };
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const p = at(i, j / rows), q = at(i, (j + 1) / rows), r = at(i + 1, (j + 1) / rows), s = at(i + 1, j / rows);
    put(p, q, r, p, r, s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide })));
  if (!trim) return;
  // 滾邊：有厚度的扁條，兩條邊線 A、B 之間，外面凸出布面、裡面包住布邊
  const strip = (A, B) => {
    const L = A.length, tri = [], quad = (a1, b1, c1, d1) => tri.push(a1, b1, c1, a1, c1, d1), IN = -0.006, OUT = 0.012;
    const c = Array.from({ length: L }, (_, i) => [A[i](OUT), B[i](OUT), B[i](IN), A[i](IN)]);
    for (let i = 0; i + 1 < L; i++) for (let k = 0; k < 4; k++) quad(c[i][k], c[i][(k + 1) % 4], c[i + 1][(k + 1) % 4], c[i + 1][k]);
    quad(c[0][3], c[0][2], c[0][1], c[0][0]); quad(...c[L - 1]);
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((p) => [p.x, p.y, p.z]), 3));
    s.computeVertexNormals();
    g.add(new THREE.Mesh(s, mat(trim)));
  };
  const line = (v) => Array.from({ length: n + 1 }, (_, i) => (d) => at(i, v, d)), side = (i) => Array.from({ length: rows + 1 }, (_, j) => (d) => at(i, (j / rows) * 0.98, d + 0.0015));
  const e = (0.036 / Math.hypot(spot(t0, 0.5).x, spot(t0, 0.5).z) / (t1 - t0)) * n; // 前緣的寬度換算成格數
  strip(line(0.8), line(1.02));
  strip(line(0.57), line(0.66));
  strip(side(0), side(e));
  strip(side(n - e), side(n));
}

ITEMS.push(...FANTASY_ITEMS, ...FESTIVAL_ITEMS, ...HOLIDAY_ITEMS);

// ---------- 套裝：推薦搭配（任何角色都能套用，套裝只是多款單品的預設組合） ----------
export const SETS = [
  { id: 'set_beibei_anemone', name: '海葵花語', pet: 'beibei', items: ['beibei_anemone_halo', 'beibei_petal_skirt', 'beibei_pearl_lamp'] },
  { id: 'set_beibei_lunar', name: '月光螺潮', pet: 'beibei', special: true, items: ['beibei_jelly_clip', 'beibei_tidal_skirt', 'beibei_conch_lantern', 'beibei_dewdrop_trim'] },
  { id: 'set_rabbit_dream', name: '星夜好眠', pet: 'rabbit', items: ['rabbit_nightcap', 'rabbit_star_necklace', 'rabbit_star_cape'] },
  { id: 'set_axolotl_bubble', name: '泡泡潛水', pet: 'axolotl', items: ['axolotl_bubble_helmet', 'axolotl_shell_necklace', 'axolotl_coral'] },
  { id: 'set_dragon_adventure', name: '小小冒險家', pet: 'dragon', items: ['dragon_crown', 'dragon_cape', 'dragon_bag'] },
  { id: 'set_jelly_starlight', name: '星光小禮帽', pet: 'jelly', items: ['jelly_star_clip', 'jelly_pearls', 'jelly_clear_hat'] },
  { id: 'set_sprout_garden', name: '晨露花園', pet: 'sprout', items: ['sprout_flower', 'sprout_acorn_bag', 'sprout_dew_necklace'] },
  { id: 'set_moth_dusk', name: '暮色月光', pet: 'moth', items: ['moth_moon_clip', 'moth_scarf', 'moth_stardust_belt'] },
  { id: 'set_ray_river', name: '星河漫遊', pet: 'ray', items: ['ray_wave_band', 'ray_star_back', 'ray_tail_ribbon'] },
  { id: 'set_snail_post', name: '苔蘚郵差', pet: 'snail', items: ['snail_leaf_cap', 'snail_star_charm', 'snail_mail_bag'] },
  { id: 'set_moon_mechanic', name: '月亮維修員', pet: 'rabbit', items: ['moon_headlamp', 'moon_tool_bib', 'moon_repair_clamp'] },
  { id: 'set_bubble_soda', name: '泡泡汽水師', pet: 'axolotl', items: ['soda_spiral_straw', 'soda_bubble_tank', 'soda_bubble_wheel'] },
  { id: 'set_popcorn_chef', name: '焦糖爆米花師', pet: 'dragon', items: ['popcorn_horn_cups', 'popcorn_tray_apron', 'popcorn_tail_spoon'] },
  { id: 'set_deep_sea_radio', name: '深海廣播員', pet: 'jelly', items: ['radio_antenna', 'radio_tuning_ring', 'radio_tentacle_mic'] },
  { id: 'set_dew_collector', name: '雨滴收集員', pet: 'sprout', items: ['dew_umbrella', 'dew_side_bottles', 'dew_rain_boots'] },
  { id: 'set_dream_tailor', name: '夢境裁縫師', pet: 'moth', items: ['tailor_spools', 'tailor_tool_belt', 'tailor_ruler_clips'] },
  { id: 'set_star_cartographer', name: '星圖測繪員', pet: 'ray', items: ['chart_astrolabe', 'chart_star_map', 'chart_tail_compass'] },
  { id: 'set_snail_bakery', name: '移動點心屋', pet: 'snail', items: ['bakery_awning', 'bakery_croissant_case', 'bakery_oven_door'] },
  // 第三批：華麗加飾版（每套 A 主服裝＋B、C 配飾＋D 新增配飾）
  ...FANTASY_SETS, ...FESTIVAL_SETS, ...HOLIDAY_SETS,
];
for (const s of SETS) for (const id of s.items) { const it = ITEMS.find((x) => x.id === id); it.set = s.id; it.pet = s.pet; }

export const itemById = (id) => ITEMS.find((x) => x.id === id);
export const setById = (id) => SETS.find((x) => x.id === id);
// 這件單品在這隻角色身上佔用的位置（含角色的位置別名，例如水母的腰與傘緣是同一圈）
export function zonesFor(item, a) {
  const z = typeof item.zones === 'function' ? item.zones(a) : item.zones;
  return [...new Set(z.map((k) => a.fit.alias?.[k] || k))];
}
