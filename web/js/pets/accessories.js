// 配件系統：單品（ITEMS）與套裝（SETS）分開管理。所有角色都能穿戴所有單品與套裝，
// 「推薦角色」只用來標示與排序。每件單品依角色的適配資料（fit.js）調整位置與掛法。
//   cat：介面分類（頭飾、衣服…）
//   zones：實際佔用的位置；位置重疊才互斥，不同位置可以混搭
//   build(a)：a = 角色錨點＋適配資料 { surf, C, R, eyeX, eyeY, eyeR, parts, mounts, fit, top }
//             回傳掛在 body 掛載點的群組；需要跟著角、翅膀、尾巴等部位動的零件放在 userData.extra

import * as THREE from 'three';
import { V, mat, lowBall, starGeometry, tube } from './core.js';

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
// 往下彎、尖端下垂的圓錐（睡帽、葉帽）
function bentCone(r, h, segs, bendX, droop, color) {
  const g = new THREE.ConeGeometry(r, h, segs, 4, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = (p.getY(i) + h / 2) / h;
    p.setX(i, p.getX(i) + bendX * f * f);
    p.setY(i, p.getY(i) - droop * f * f * f);
  }
  g.computeVertexNormals();
  g.translate(0, h / 2, 0);
  return new THREE.Mesh(g, mat(color, { side: THREE.DoubleSide }));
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

// ---------- 第三批：九款「生物延伸的幻想服飾」用的版型工具 ----------
// 橢球表面上高度 y、方位 θ 的點（θ=0 正前方），沿表面法線往外 lift；回傳點與法線
function ePoint(a, y, th, lift = 0) {
  const yy = Math.max(-a.R.y * 0.995, Math.min(a.R.y * 0.995, y));
  const k = Math.sqrt(Math.max(0, 1 - (yy / a.R.y) ** 2));
  const p = V(a.R.x * k * Math.sin(th), yy, a.R.z * k * Math.cos(th));
  const n = V(p.x / a.R.x ** 2, p.y / a.R.y ** 2, p.z / a.R.z ** 2).normalize();
  return { p: p.add(a.C).addScaledVector(n, lift), n };
}
// 物件的 +Z 對準法線、+Y 盡量朝上（沿表面往上）
function orientTo(obj, n, up = V(0, 1, 0)) {
  const z = n.clone().normalize();
  let x = new THREE.Vector3().crossVectors(up, z);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return obj;
}
// 服裝的上下緣（相對表面球心）；fit.garb 可以逐角色覆寫
function garbFit(a) {
  return { top: a.fit.neck.y - 0.02, bottom: -0.84 * a.R.y, swell: 0, vdip: 0.06, ...(a.fit.garb || {}) };
}
const asFn = (v) => (typeof v === 'function' ? v : () => v);
// 一片貼著身體的衣料：θ 從 th0 到 th1，每個 θ 由 top(θ) 往下到 bot(θ)
// lift(θ,v)：離表面距離；flare(θ,v)：水平往外張；color(θ,v)：每一面的顏色（低多邊形分面著色）
// 回傳的網格附 at(θ,v)：取衣料上的點，給滾邊、扣子對齊用
function garment(a, { th0 = 0, th1 = Math.PI * 2, top, bot, lift = 0.02, flare = 0, color = '#ffffff', nTh = 30, nV = 6, material }) {
  const T = asFn(top), B = asFn(bot), L = asFn(lift), CF = asFn(color);
  const F = typeof flare === 'function' ? flare : (th, v) => flare * v * v;
  const zr = a.R.z / a.R.x;
  const at = (th, v, out = 0) => {
    const y = T(th) + (B(th) - T(th)) * v;
    const q = ePoint(a, y, th, L(th, v, y) + out);
    const f = F(th, v);
    q.p.x += Math.sin(th) * f;
    q.p.z += Math.cos(th) * f * zr;
    return q;
  };
  const grid = [];
  for (let j = 0; j <= nV; j++) {
    const row = [];
    for (let i = 0; i <= nTh; i++) row.push(at(th0 + ((th1 - th0) * i) / nTh, j / nV).p);
    grid.push(row);
  }
  const pos = [], col = [], c = new THREE.Color();
  for (let j = 0; j < nV; j++) for (let i = 0; i < nTh; i++) {
    const a0 = grid[j][i], a1 = grid[j][i + 1], b0 = grid[j + 1][i], b1 = grid[j + 1][i + 1];
    c.set(CF(th0 + ((th1 - th0) * (i + 0.5)) / nTh, (j + 0.5) / nV));
    for (const p of [a0, b0, a1, a1, b0, b1]) { pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material || mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
  m.userData.at = at;
  return m;
}
// 沿衣料邊緣的滾邊：samples = [[θ, v], …]
function edgeTrim(cloth, samples, w, t, material, out = 0.007) {
  const q = samples.map(([th, v]) => cloth.userData.at(th, v, out));
  return ribbon(q.map((x) => x.p), q.map((x) => x.n), w, t, material, false);
}
const sweep = (th0, th1, v, n = 24) => Array.from({ length: n + 1 }, (_, i) => [th0 + ((th1 - th0) * i) / n, v]);
const down = (th, n = 8) => Array.from({ length: n + 1 }, (_, i) => [th, i / n]);
// 鱗片、葉片、花瓣：上緣掛在 (y, θ)，往下垂，下緣往外翻 tilt
function shingle(a, y, th, { w, h, d = 0.022, color, lift = 0.03, tilt = 0.25, detail = 1, material, flare = 0 }) {
  const q = ePoint(a, y - h * 0.45, th, lift);
  const m = lowBall(color, 1, detail, [w / 2, h / 2, d], material ? { material } : undefined);
  m.position.copy(q.p).add(V(Math.sin(th) * flare, 0, Math.cos(th) * flare));
  orientTo(m, q.n);
  m.rotateX(-tilt);
  return m;
}
// 掛在會動部位上的「框架」：可以沿用部位裡某個子物件（耳朵、鰓瓣、翅膀）的位置與方向，
// 讓套環、袖帶貼著那個形狀；spec = { part, child?, pos, rot?, scale?, comp? }
function frameOn(g, a, spec, obj) {
  const p = spec && a.parts?.[spec.part];
  if (!p) return false;
  const host = G('frame');
  if (spec.child != null) {
    const c = p.children[spec.child];
    if (!c) return false;
    host.position.copy(c.position);
    host.quaternion.copy(c.quaternion);
    host.scale.set(Math.sign(c.scale.x) || 1, 1, 1); // 左右鏡像的翅膀、鰭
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
// 橢圓套環（沿 Y 軸）：rx、rz 是兩個方向的半徑，h 是寬度
function band(rx, rz, h, color, opts = {}) {
  const geo = new THREE.CylinderGeometry(1, 1, h, opts.seg || 12, 1, true);
  const m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide }));
  m.scale.set(rx, 1, rz);
  const o = G('band');
  o.add(m);
  if (opts.rim) for (const y of [-h / 2, h / 2]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 4, opts.seg || 12), mat(opts.rim));
    r.rotation.x = Math.PI / 2;
    r.scale.set(rx, rz, (rx + rz) * 0.5);
    r.position.y = y;
    o.add(r);
  }
  return o;
}
// 小方扣（方框）
function buckle(s, color) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(s, s * 0.22, 3, 4), mat(color, { roughness: 0.35, metalness: 0.45 }));
  m.rotation.z = Math.PI / 4;
  return m;
}
// 頭側的固定點（髮夾類）：表面座標 x、y 以身體半徑為單位
function headSpot(a, side = 1, fx = 0.62, fy = 0.62, lift = 0.04) {
  const x = fx * a.R.x * side, y = fy * a.R.y;
  const o = G('spot');
  o.position.copy(a.surf.point(x, y, lift));
  a.surf.orient(o, x, y);
  return o;
}
// 半透明薄片（浮紗、鰭葉）：寫入深度關掉、雙面，畫在其他東西之後
const gauzeMat = () => shared('gauze', () => new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.05, flatShading: true, depthWrite: false, side: THREE.DoubleSide }));
// 垂墜的流蘇（掛點在原點、往 -y）
function tassel(len, r, color, capColor) {
  const o = G('tassel');
  add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, len * 0.35, 4), mat(capColor)), 0, -len * 0.17, 0);
  add(o, lowBall(capColor, r * 0.8, 0), 0, -len * 0.36, 0);
  const body = new THREE.Mesh(new THREE.ConeGeometry(r, len * 0.62, 6), mat(color));
  body.position.y = -len * 0.36 - len * 0.31;
  o.add(body);
  return o;
}
// 波浪飄帶（從原點往 dir 方向飄，末端呈波浪）
function waveRibbon(len, w, color, dir = 1, phase = 0) {
  const pts = [], nrms = [];
  for (let i = 0; i <= 14; i++) {
    const s = i / 14;
    pts.push(V(dir * s * len, -s * len * 0.55 + Math.sin(s * Math.PI * 2 + phase) * 0.018, Math.sin(s * Math.PI * 1.5) * 0.02));
    nrms.push(V(0, 0.2, 1));
  }
  const m = ribbon(pts, nrms, w * 1, 0.008, mat(color, { side: THREE.DoubleSide }), false);
  return m;
}

// ---------- 單品 ----------
// cat：介面分類；zones：實際佔用的位置（同位置互斥），可以依角色決定；set：所屬套裝（只用來標示推薦）
export const CATEGORIES = [
  { id: 'all', name: '全部' },
  { id: 'head', name: '頭飾' },
  { id: 'face', name: '臉部飾品' },
  { id: 'clothes', name: '衣服' },
  { id: 'neckwaist', name: '頸部／腰部' },
  { id: 'backside', name: '背部／側掛' },
  { id: 'prop', name: '道具' },
  { id: 'tail', name: '尾部／下方' },
  { id: 'hanging', name: '掛飾' },
];

export const ITEMS = [
  // ====== 第一批：八款角色主題套裝（依參考圖，全角色適配） ======
  {
    id: 'rabbit_nightcap', name: '小睡帽', cat: 'head', tags: ['睡前'], zones: ['crown'],
    build(a) {
      const g = G(this.id), f = a.fit.crown;
      const y = f.y;
      g.add(loopBand(a, y, 0.06, 0.04, mat(CREAM), { lift: f.lift, tilt: f.tilt, n: 28 }));
      const k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
      const cone = bentCone(a.R.x * k + 0.01, 0.3, 8, 0.16, 0.07, LAV);
      cone.scale.z = a.R.z / a.R.x;
      add(g, cone, a.C.x, a.C.y + y + 0.02, a.C.z - 0.01);
      const s = add(g, star(0.042, GOLD, 0.02), a.C.x + 0.17, a.C.y + y + 0.25, a.C.z);
      s.rotation.z = -0.4;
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
    build(a) {
      const g = G(this.id);
      const zs = a.R.z / a.R.x;
      if (a.fit.wings) return mantle(g, a, PURPLE, '#9c82d6', MINT, true);
      const cape = G('cape');
      const A0 = { ...a, C: V(0, 0, 0) };
      const y = a.fit.neck.y + 0.13, h = 0.22;
      const k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
      const rTop = a.R.x * k + 0.03;
      add(cape, capePanel(rTop, rTop + 0.13, h, 0.42, Math.PI * 2 - 0.42, PURPLE, zs), 0, y + 0.01, 0);
      cape.add(loopBand(A0, y + 0.015, 0.055, 0.035, mat('#9c82d6'), { lift: 0.035, n: 30 }));
      const f = loopPoint(A0, y + 0.015, 0, 0.06);
      add(cape, gem(MINT, 0.03), f.x, f.y, f.z);
      for (const [th, yy] of [[1.2, -0.1], [-1.2, -0.1], [2.1, -0.07], [-2.1, -0.07], [Math.PI, -0.12], [1.7, -0.17], [-1.7, -0.17], [2.6, -0.17], [-2.6, -0.17]]) {
        const r = rTop + ((-yy - 0.01) / h) * 0.13 + 0.014;
        const s = add(cape, star(0.026, GOLD, 0.012), Math.sin(th) * r, y + yy, Math.cos(th) * r * zs);
        facing(s, outward(th));
      }
      cape.position.copy(a.C);
      cape.rotation.x = 0.3;
      g.add(cape);
      return g;
    },
  },
  {
    id: 'axolotl_bubble_helmet', name: '透明泡泡頭罩', cat: 'head', tags: ['泡泡'], zones: ['helmet'],
    build(a) {
      const g = G(this.id);
      const H = a.fit.helmet || {};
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
      g.add(crown);
      return g;
    },
  },
  {
    id: 'dragon_cape', name: '冒險短披風', cat: 'clothes', tags: ['冒險'], zones: ['back'],
    build(a) { return mantle(G(this.id), a, MAUVE, '#b47ea8', GOLD, false); },
  },
  {
    id: 'dragon_bag', name: '斜背小包', cat: 'backside', tags: ['冒險'], zones: ['side_r'],
    build(a) {
      const g = G(this.id), f = a.fit.side;
      g.add(sideStrap(a, f.phiFront, f.phiBack, f.y + 0.04, 0.75 * a.R.y, 0.035, 0.04, LAV, (y) => (y < f.y + 0.2 ? (f.y + 0.2 - y) * 0.4 : 0)));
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
      g.add(sideStrap(a, f.phiFront, f.phiBack, f.y + 0.02, 0.77 * a.R.y, 0.03, 0.042, SAGE, collar));
      const phi = (f.phiFront + f.phiBack) / 2, y = f.y - 0.08;
      const c = loopPoint(a, y, phi, 0.15);
      const bag = G('acorn');
      bag.scale.setScalar(1.3);
      add(bag, lowBall('#efd8b8', 0.09, 1, [1, 1.08, 0.95]), 0, -0.02, 0);
      add(bag, lowBall(SAGE, 0.1, 1, [1.02, 0.55, 1]), 0, 0.045, 0);
      add(bag, new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.05, 5), mat('#93a777')), 0.005, 0.1, 0).rotation.z = -0.3;
      add(bag, gem(GOLD, 0.02), 0, 0.04, 0.095).material = gold();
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
      if (!onPart(g, a, a.fit.clamp, clamp)) {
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
      g.add(loopBand(a, f.y + 0.06, 0.04, 0.022, mat(LAV), { lift: 0.025, from: -Math.PI + 0.4, to: -0.35, n: 16 }));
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
      const base = aboveBase(a);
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
        o.position.copy(aboveBase(a)).add(V(0, 0.01, 0));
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
        const base = aboveBase(a);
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
    id: 'beibei_anemone_halo', name: '海葵花冠', cat: 'head', tags: ['海洋', '花'], zones: ['crown'], preview: true,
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
    id: 'beibei_petal_skirt', name: '花瓣裙飾', cat: 'clothes', tags: ['花'], zones: ['skirt'], preview: true,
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
    id: 'beibei_pearl_lamp', name: '珍珠花苞燈', cat: 'prop', tags: ['花', '珍珠'], zones: ['side_r'], preview: true,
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
    id: 'beibei_jelly_clip', name: '水母海螺髮夾', cat: 'head', tags: ['海洋', '月亮'], zones: ['head_r'], preview: true,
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
    id: 'beibei_tidal_skirt', name: '潮汐輕紗裙飾', cat: 'clothes', tags: ['海洋', '月亮'], zones: ['skirt'], preview: true,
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
    id: 'beibei_conch_lantern', name: '海螺露滴晶燈', cat: 'prop', tags: ['海洋', '月亮'], zones: ['side_l'], preview: true,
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
    id: 'beibei_dewdrop_trim', name: '貝緣露滴飾條', cat: 'hanging', tags: ['露水', '月亮'], preview: true,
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

  // ====== 第三批：九款「生物延伸的幻想服飾」（每套一件主服裝＋兩件配件，全角色適配） ======
  // ---- 汐光貝襟（推薦：貝貝） ----
  {
    id: 'tide_shell_jacket', name: '貝襟短外衣', cat: 'clothes', tags: ['海洋', '珍珠'], zones: ['torso', 'skirt'], preview: true,
    build(a) {
      const g = G(this.id), f = garbFit(a);
      const top = f.top, bot = f.bottom, swell = f.swell;
      const lift = (th, v) => 0.018 + swell * v * v;
      // 側面與背面：湖水藍短衣身，前面留開口
      const body = garment(a, { th0: 0.55, th1: Math.PI * 2 - 0.55, top: top - 0.02, bot, lift, flare: 0.025, color: (th, v) => (v > 0.82 ? '#93c4dd' : '#a9d4ea') });
      g.add(body);
      g.add(edgeTrim(body, sweep(0.55, Math.PI * 2 - 0.55, 1, 30), 0.014, 0.012, mat('#cbb8ec')));
      g.add(edgeTrim(body, sweep(0.55, Math.PI * 2 - 0.55, 0, 30), 0.014, 0.012, mat('#cbb8ec')));
      // 前面兩片霧白扇貝衣襟：外緣高、往中間下方收，表面有放射折面
      for (const sx of [-1, 1]) {
        const c0 = 0.04 * sx, c1 = 1.25 * sx;
        const lo = Math.min(c0, c1), hi = Math.max(c0, c1);
        const lap = garment(a, {
          th0: lo, th1: hi, nTh: 16, nV: 5,
          top: (th) => { const s = (th - lo) / (hi - lo); const u = sx > 0 ? s : 1 - s; return top + 0.01 + 0.05 * Math.sin(u * Math.PI * 0.85); },
          bot: (th) => bot + 0.01,
          lift: (th, v) => 0.034 + swell * v * v + 0.016 * Math.abs(Math.sin(((th - lo) / (hi - lo)) * Math.PI * 4)),
          flare: 0.035,
          color: (th, v) => (Math.floor(((th - lo) / (hi - lo)) * 8) % 2 ? '#fbfcff' : v > 0.6 ? '#dfe6f2' : '#eef2f9'),
        });
        g.add(lap);
        g.add(edgeTrim(lap, sweep(lo, hi, 0, 16), 0.016, 0.012, mat('#cbb8ec'), 0.008));
        g.add(edgeTrim(lap, down(sx > 0 ? lo : hi, 6), 0.016, 0.012, mat('#cbb8ec'), 0.008));
        // 兩側小珍珠扣
        const q = lap.userData.at(0.2 * sx, 0.55, 0.02);
        const pearl = add(g, lowBall(CREAM, 0.02, 1, [1, 1, 1], { material: pearlMat() }), q.p.x, q.p.y, q.p.z);
        pearl.userData.noClash = true;
      }
      return g;
    },
  },
  {
    id: 'tide_foam_clip', name: '泡沫耳夾', cat: 'head', tags: ['海洋', '珍珠'], zones: ['head_r'], preview: true,
    build(a) {
      const g = G(this.id);
      const o = G('foam_clip');
      // 三顆大小不同的奶油白珍珠
      for (const [x, y, r] of [[0, 0, 0.03], [0.035, -0.022, 0.022], [-0.006, -0.04, 0.018]]) add(o, lowBall(CREAM, r, 1, [1, 1, 1], { material: pearlMat() }), x, y, 0.02);
      // 兩片半透明薄荷鰭葉
      const fins = [];
      for (const [ang, s] of [[0.5, 1], [1.05, 0.82]]) {
        const fin = G('fin');
        const leaf = lowBall('#b5ead8', 1, 1, [0.05 * s, 0.02 * s, 0.008], { material: softGlass('#b5ead8', 0.72) });
        leaf.position.x = 0.05 * s;
        fin.add(leaf);
        fin.rotation.z = ang;
        fin.position.set(0.02, 0.012, 0.01);
        o.add(fin);
        fins.push(fin);
      }
      // 背面的簡單夾具
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.018, 0.012), mat('#cbb8ec')), 0, -0.01, -0.004);
      const spot = headSpot(a, 1, a.fit.foam?.x ?? 0.7, a.fit.foam?.y ?? 0.52, 0.035);
      o.scale.setScalar(sc(a) * 1.35);
      spot.add(o);
      g.add(spot);
      g.userData.sway = (t) => { for (const [i, f] of fins.entries()) f.rotation.y = Math.sin(t * 1.6 + i) * 0.18; };
      return g;
    },
  },
  {
    id: 'tide_ribbon_tails', name: '浪尾飄帶', cat: 'hanging', tags: ['海洋'], zones: ['trail'], preview: true,
    build(a) {
      const g = G(this.id);
      const o = G('ribbon_tails');
      // 可拆卸固定座：淡紫圓角座＋兩顆珍珠
      add(o, lowBall('#cbb8ec', 1, 1, [0.055, 0.032, 0.024]), 0, 0, 0);
      for (const sx of [-1, 1]) add(o, lowBall(CREAM, 0.011, 0, [1, 1, 1], { material: pearlMat() }), 0.022 * sx, 0.004, 0.018);
      // 兩條短飄帶（薄荷綠、淡紫），往外下方飄，末端波浪
      const rbs = [];
      for (const [col, ph, dy] of [['#b5ead8', 0, 0], ['#d4c2f0', 1.4, -0.016]]) {
        const sw = G('swing');
        sw.position.set(0.03, dy, 0.004);
        sw.add(waveRibbon(0.27, 0.04, col, 1, ph));
        o.add(sw);
        rbs.push(sw);
      }
      if (!frameOn(g, a, a.fit.trail, o)) {
        const s = sideSpot(a, 1, 0.03, -0.06);
        o.position.copy(s.p);
        orientTo(o, s.n);
        g.add(o);
      }
      g.userData.sway = (t) => { for (const [i, r] of rbs.entries()) { r.rotation.z = Math.sin(t * 1.5 + i * 1.1) * 0.12; r.rotation.y = Math.sin(t * 1.1 + i) * 0.1; } };
      return g;
    },
  },
  // ---- 月蝕游俠（推薦：月眠兔） ----
  {
    id: 'eclipse_vest', name: '弧月短背心', cat: 'clothes', tags: ['月亮', '旅行'], zones: ['torso', 'skirt'], preview: true,
    build(a) {
      const g = G(this.id), f = garbFit(a);
      const CH = '#5d5670', MV = '#9d8fbf', SV = mat('#dcdbe6', { roughness: 0.35, metalness: 0.4 });
      const lift = (th, v) => 0.02 + f.swell * v * v;
      // 霧灰紫底：整圈短背心
      const base = garment(a, { top: f.top, bot: f.bottom, lift, flare: 0.02, color: (th, v) => (v > 0.85 ? '#8f80b3' : MV) });
      g.add(base);
      g.add(edgeTrim(base, sweep(0, Math.PI * 2, 0, 36), 0.014, 0.012, SV));
      g.add(edgeTrim(base, sweep(0, Math.PI * 2, 1, 36), 0.014, 0.012, SV));
      // 炭灰弧形衣片：從左肩斜斜包到右前方（兩片弧形交疊）
      const diag = (th) => { const s = (th + 2.4) / 3.1; return f.top + (f.bottom - f.top) * (0.25 + 0.75 * s); };
      const over = garment(a, { th0: -2.4, th1: 0.7, nTh: 24, top: f.top - 0.002, bot: diag, lift: (th, v) => lift(th, v) + 0.012, flare: 0.022, color: (th, v) => (Math.floor(v * 4) === 2 ? '#665e7b' : CH) });
      g.add(over);
      g.add(edgeTrim(over, sweep(-2.4, 0.7, 1, 24), 0.016, 0.012, SV, 0.008));
      // 月牙扣（柔銀）
      const q = over.userData.at(0.62, 0.7, 0.02);
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 4, 10, Math.PI * 1.4), SV);
      moon.position.copy(q.p);
      orientTo(moon, q.n);
      moon.rotateZ(0.6);
      g.add(moon);
      return g;
    },
  },
  {
    id: 'eclipse_ear_wrap', name: '單耳纏帶', cat: 'head', tags: ['月亮', '旅行'], zones: ['wrap_r'], preview: true,
    build(a) {
      const g = G(this.id);
      const w = a.fit.wrap;
      const make = (rx, rz, h) => {
        const o = G('ear_wrap');
        const strip = band(rx * 1.06, rz * 1.12, h, '#7d6fa3', { rim: '#5d5670', seg: 12 });
        o.add(strip);
        const bk = buckle(Math.min(0.022, h * 0.42), '#dcdbe6');
        bk.position.set(0, 0, rz * 1.2 + 0.006);
        o.add(bk);
        return o;
      };
      if (w && a.parts) {
        const o = make(w.rx, w.rz, w.h ?? 0.06);
        if (w.axis === 'x') o.rotation.z = Math.PI / 2;
        const holder = G('wrap_axis');
        holder.add(o);
        if (frameOn(g, a, { ...w, rot: w.rot }, holder)) return g;
      }
      // 沒有長耳的角色：頭部右側一小段纏帶＋扣
      const strap = garment(a, { th0: 1.05, th1: 1.75, nTh: 8, nV: 2, top: 0.62 * a.R.y, bot: 0.46 * a.R.y, lift: 0.02, color: '#7d6fa3' });
      g.add(strap);
      const q = strap.userData.at(1.4, 0.5, 0.012);
      const bk = buckle(0.018, '#dcdbe6');
      bk.position.copy(q.p);
      orientTo(bk, q.n);
      bk.rotateZ(Math.PI / 4);
      g.add(bk);
      return g;
    },
  },
  {
    id: 'eclipse_moon_cushion', name: '月牙座護墊', cat: 'tail', tags: ['月亮', '旅行'], zones: ['seat'], preview: true,
    build(a) {
      const g = G(this.id);
      const PAD = '#9d8fbf', STRAP = '#4e475f';
      // 沿弧線的軟墊（tube）＋兩條固定帶
      const make = (pts, r) => {
        const o = G('cushion');
        const curve = new THREE.CatmullRomCurve3(pts);
        o.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, r, 7, false), mat(PAD)));
        for (const u of [0, 1]) add(o, lowBall(PAD, r, 1), ...curve.getPoint(u).toArray());
        // 縫線（淡色細環）
        for (const u of [0.2, 0.4, 0.6, 0.8]) {
          const p = curve.getPoint(u), t = curve.getTangent(u);
          const s = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, 0.003, 3, 10), mat('#b3a6d1'));
          s.position.copy(p);
          s.quaternion.setFromUnitVectors(V(0, 0, 1), t);
          o.add(s);
        }
        for (const u of [0.3, 0.7]) {
          const p = curve.getPoint(u), t = curve.getTangent(u);
          const s = new THREE.Mesh(new THREE.TorusGeometry(r * 1.08, 0.012, 4, 10), mat(STRAP));
          s.position.copy(p);
          s.quaternion.setFromUnitVectors(V(0, 0, 1), t);
          s.scale.z = 2.2;
          o.add(s);
        }
        return o;
      };
      // 月眠兔：沿月牙內緣、在身體前方
      if (a.fit.seat && a.parts?.[a.fit.seat.part]) {
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const ang = Math.PI * (1.2 + (0.6 * i) / 12);
          const s = (ang - Math.PI * 0.97) / (Math.PI * 1.06);
          const r = 0.52 - 0.2 * Math.sin(Math.PI * s) - 0.045;
          pts.push(V(Math.cos(ang) * r, Math.sin(ang) * r + 0.035, 0));
        }
        const o = make(pts, 0.056);
        o.scale.z = 1.5;
        frameOn(g, a, { part: a.fit.seat.part, pos: [0, 0, 0.125] }, o);
        return g;
      }
      // 其他角色：身體正下方前緣的一條弧形軟墊
      const y = Math.max(a.fit.below.y * 0.9, -0.86 * a.R.y);
      const pts = [];
      for (let i = 0; i <= 10; i++) pts.push(ePoint(a, y, -1.1 + (2.2 * i) / 10, 0.05).p);
      g.add(make(pts, 0.045));
      return g;
    },
  },
  // ---- 溪石水紋（推薦：泡泡螈） ----
  {
    id: 'ripple_tunic', name: '水紋交襟衣', cat: 'clothes', tags: ['溪流', '水紋'], zones: ['torso', 'skirt'], preview: true,
    build(a) {
      const g = G(this.id), f = garbFit(a);
      const WATER = '#b9d8ee', GT = '#7fa9a8', CR = '#f3ead6';
      // 交襟：前面 V 字領口（露出胸前水晶），兩到三條寬水紋
      const vd = Math.max(0.06, f.vdip);
      const top = (th) => { const d = Math.max(0, 1 - Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) / 0.95); return f.top - vd * d; };
      const cloth = garment(a, {
        top, bot: (th) => f.bottom + 0.012 * Math.sin(th * 6), lift: (th, v) => 0.02 + f.swell * v * v, flare: 0.035, nV: 12, nTh: 44,
        color: (th, v) => { const s = v + 0.07 * Math.sin(th * 5); return (s > 0.42 && s < 0.54) || (s > 0.74 && s < 0.86) ? GT : WATER; },
      });
      g.add(cloth);
      // 奶油白領口滾邊（較寬）＋下擺
      g.add(edgeTrim(cloth, sweep(-Math.PI, Math.PI, 0, 40), 0.03, 0.014, mat(CR), 0.006));
      g.add(edgeTrim(cloth, sweep(-Math.PI, Math.PI, 1, 40), 0.016, 0.012, mat(CR), 0.006));
      // 灰青交疊前襟：從右肩斜到左下
      const pts = [];
      for (let i = 0; i <= 12; i++) { const s = i / 12; pts.push([0.95 - 1.75 * s, 0.05 + 0.75 * s]); }
      g.add(edgeTrim(cloth, pts, 0.045, 0.014, mat(GT), 0.012));
      return g;
    },
  },
  {
    id: 'ripple_gill_ribbons', name: '外鰓飄帶', cat: 'head', tags: ['溪流', '緞帶'], zones: ['side_bows'], preview: true,
    build(a) {
      const g = G(this.id);
      const b = a.fit.bows || { x: 0.82, y: 0.3 };
      const tails = [];
      for (const sx of [-1, 1]) {
        const x = b.x * a.R.x * sx, y = b.y * a.R.y;
        const o = G('gill_bow');
        o.position.copy(a.surf.point(x, y, 0.025));
        a.surf.orient(o, x, y);
        const bw = bow(0.05, '#b9d8ee');
        o.add(bw);
        // 兩條長一點的飄帶
        for (const k of [-1, 1]) {
          const t = G('tail');
          t.position.set(0.01 * k, -0.01, 0.004);
          const r = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.1, 0.006), mat('#a8cde6'));
          r.position.y = -0.05;
          t.add(r);
          t.rotation.z = 0.18 * k;
          o.add(t);
          tails.push(t);
        }
        o.scale.setScalar(sc(a));
        g.add(o);
      }
      g.userData.sway = (t) => { for (const [i, s] of tails.entries()) s.rotation.x = Math.sin(t * 1.7 + i * 0.9) * 0.15; };
      return g;
    },
  },
  {
    id: 'ripple_river_stones', name: '溪石腰飾', cat: 'neckwaist', tags: ['溪流'], zones: ['waist'], preview: true,
    build(a) {
      const g = G(this.id);
      const s = { ...a.fit.waist, ...(a.fit.sash || {}) };
      g.add(loopBand(a, s.y, 0.028, 0.016, mat('#6f9c9b'), { lift: (s.lift ?? 0.025) + 0.028, tilt: s.tilt || 0 }));
      // 右側：三顆扁圓溪石＋小蝴蝶結
      const th = 0.95;
      const p = loopPoint(a, s.y - (s.tilt || 0) * Math.cos(th), th, (s.lift ?? 0.025) + 0.05);
      const o = G('stones');
      o.position.copy(p);
      orientTo(o, outward(th));
      for (const [x, y, r, c] of [[0, 0, 0.042, '#b9d8ee'], [0.045, -0.018, 0.03, '#e6e6e0'], [0.03, 0.03, 0.024, '#8fb3b2']]) add(o, lowBall(c, 1, 0, [r, r * 0.9, r * 0.55]), x, y, 0.004);
      const bw = bow(0.04, '#5f8f8f');
      bw.position.set(-0.05, 0.008, 0);
      o.add(bw);
      o.scale.setScalar(sc(a));
      g.add(o);
      return g;
    },
  },
  // ---- 琥珀鱗衛（推薦：晶角龍） ----
  {
    id: 'amber_scale_vest', name: '圓鱗護衣', cat: 'clothes', tags: ['守護', '鱗片'], zones: ['torso', 'skirt'], preview: true,
    build(a) {
      const g = G(this.id), f = garbFit(a);
      const COLS = ['#f0a33c', '#f6bd57', '#e48d35'];
      const open = 0.58;
      const lift = (th, v) => 0.016 + f.swell * v * v;
      // 底布（填滿鱗片之間的空隙）
      const under = garment(a, { th0: open, th1: Math.PI * 2 - open, top: f.top, bot: f.bottom, lift, flare: 0.02, color: '#d9832f' });
      g.add(under);
      // 三排寬大圓角鱗片，上排壓在下排上面
      const H = f.top - f.bottom, rows = 3, dy = H / rows;
      const k = Math.sqrt(Math.max(0.2, 1 - ((f.top + f.bottom) / 2 / a.R.y) ** 2));
      const girth = (a.R.x + a.R.z) * 0.5 * k;
      for (let r = 0; r < rows; r++) {
        const y = f.top - r * dy + 0.01;
        const n = Math.max(6, Math.round(((Math.PI * 2 - 2 * open) * girth) / 0.1));
        for (let i = 0; i < n; i++) {
          const th = open + 0.05 + ((Math.PI * 2 - 2 * open - 0.1) * (i + (r % 2) * 0.5)) / n;
          if (th > Math.PI * 2 - open - 0.02) continue;
          const v = (r + 0.5) / rows;
          g.add(shingle(a, y, th, { w: 0.1, h: dy * 1.45, d: 0.02, color: COLS[(i + r) % 3], lift: lift(th, v) + 0.012 + (rows - r) * 0.007, tilt: 0.2, flare: 0.02 * v }));
        }
      }
      // 奶油色滾邊：前襟兩側＋領口
      const cream = mat('#f2dcb4');
      g.add(edgeTrim(under, down(open, 8), 0.03, 0.016, cream, 0.03));
      g.add(edgeTrim(under, down(Math.PI * 2 - open, 8), 0.03, 0.016, cream, 0.03));
      g.add(edgeTrim(under, sweep(open, Math.PI * 2 - open, 0, 30), 0.026, 0.016, cream, 0.03));
      return g;
    },
  },
  {
    id: 'amber_horn_bands', name: '雙角束環', cat: 'head', tags: ['守護'],
    zones: (a) => (a.fit.rings ? ['pair_top'] : ['crown']), preview: true,
    build(a) {
      const g = G(this.id);
      const ring = (sx, r = 0.07, rz = r) => {
        const o = G('horn_band');
        const t = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 0.034, 10, 1, true), mat('#c27a4e', { side: THREE.DoubleSide, roughness: 0.4, metalness: 0.35 }));
        t.scale.set(r + 0.012, 1, rz + 0.012);
        o.add(t);
        for (const y of [-0.017, 0.017]) { const e = new THREE.Mesh(new THREE.TorusGeometry(1, 0.15, 3, 10), mat('#a8643f')); e.rotation.x = Math.PI / 2; e.scale.set(r + 0.014, rz + 0.014, 0.06); e.position.y = y; o.add(e); }
        // 外側的奶油棕短帶＋結
        const knot = add(o, lowBall('#f2dcb4', 0.018, 0), (r + 0.02) * sx, 0, 0.012);
        for (const k of [-1, 1]) {
          const tail = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.07, 4), mat('#f2dcb4'));
          tail.rotation.z = Math.PI + 0.35 * k * sx;
          tail.scale.z = 0.35;
          tail.position.set(knot.position.x + 0.012 * k * sx, -0.035, 0.012);
          o.add(tail);
        }
        return o;
      };
      if (pairOn(g, a, a.fit.rings, (sx, s) => ring(sx, s.rx ?? s.r, s.rz ?? s.r))) return g;
      pairHeadband(g, a, (sx) => { const o = ring(sx, 0.03); o.scale.setScalar(0.9); return o; });
      return g;
    },
  },
  {
    id: 'amber_tail_sleeve', name: '尾部鱗套', cat: 'tail', tags: ['守護', '鱗片'], zones: ['tail'], preview: true,
    build(a) {
      const g = G(this.id);
      const o = G('tail_sleeve');
      // 兩到三節輕量鱗片護套（沿 Y 軸）
      for (let i = 0; i < 3; i++) {
        const r = 0.085 - i * 0.008;
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r, 0.075, 8, 1, true), mat(i % 2 ? '#f6bd57' : '#f0a33c', { side: THREE.DoubleSide }));
        seg.position.y = 0.06 - i * 0.06;
        o.add(seg);
        // 上側一片圓鱗
        add(o, lowBall(i % 2 ? '#f0a33c' : '#f6bd57', 1, 1, [0.04, 0.035, 0.014]), 0, seg.position.y, r * 0.95);
      }
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.087, 0.012, 4, 10), mat('#f2dcb4'));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.098;
      o.add(rim);
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.03, 0.012), mat('#f2dcb4')), 0, 0.01, 0.092);
      placeTail(g, a, o);
      return g;
    },
  },
  // ---- 極光浮紗（推薦：星鈴水母） ----
  {
    id: 'aurora_gauze', name: '漸層浮紗罩衣', cat: 'clothes', tags: ['極光', '薄紗'], preview: true,
    zones: (a) => (a.fit.hood?.veil ? ['torso', 'skirt'] : ['back']),
    build(a) {
      const g = G(this.id);
      const cTop = new THREE.Color('#bfe3f5'), cMid = new THREE.Color('#a8e6d8'), cBot = new THREE.Color('#e5bfe9'), c = new THREE.Color();
      const grad = (th, v) => (v < 0.5 ? c.copy(cTop).lerp(cMid, v * 2) : c.copy(cMid).lerp(cBot, (v - 0.5) * 2)).getHex();
      const h = a.fit.hood;
      let cloth;
      if (h?.veil) {
        // 星鈴水母：從傘頂披下，前面拱形開口露出臉，下擺蓋過傘緣、呈波浪
        const open = h.open;
        const bot = (th) => {
          const w = Math.atan2(Math.sin(th), Math.cos(th));
          // 圓拱形開口：中間最高、往兩側圓順地降到下擺
          const s = Math.abs(w) < open ? Math.pow(Math.cos((w / open) * (Math.PI / 2)), 0.45) : 0;
          return h.hem + 0.022 * Math.sin(th * 7) * (1 - s) + (h.arch - h.hem) * s;
        };
        cloth = garment(a, { top: h.top, bot, nV: 9, nTh: 40, lift: (th, v, y) => 0.03 + h.hemLift * THREE.MathUtils.smoothstep(-y, -0.12, h.hem * -1), color: grad, material: gauzeMat() });
      } else {
        // 其他角色：披在肩背的薄紗短罩衣，前面開放
        const f = garbFit(a);
        cloth = garment(a, { th0: 0.8, th1: Math.PI * 2 - 0.8, top: a.fit.neck.y + 0.02, bot: (th) => f.bottom + 0.02 * Math.sin(th * 7), nV: 7, lift: (th, v) => 0.035 + f.swell * v * v, flare: 0.07, color: grad, material: gauzeMat() });
      }
      g.add(thin(cloth));
      // 青綠細滾邊
      const edge = thin(edgeTrim(cloth, sweep(h?.veil ? -Math.PI : 0.8, h?.veil ? Math.PI : Math.PI * 2 - 0.8, 1, 48), 0.01, 0.006, softGlass('#a8e6d8', 0.9), 0.004));
      g.add(edge);
      g.userData.sway = (t) => { cloth.scale.y = 1 + Math.sin(t * 1.1) * 0.012; edge.scale.y = cloth.scale.y; };
      return g;
    },
  },
  {
    id: 'aurora_side_knot', name: '極光側結', cat: 'head', tags: ['極光', '薄紗'], zones: ['head_r'], preview: true,
    build(a) {
      const g = G(this.id);
      const o = G('side_knot');
      const m = softGlass('#c9b6f2', 0.8);
      for (const [sx, s] of [[-1, 0.75], [1, 1]]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.045 * s, 0.11 * s, 4), m);
        wing.rotation.z = (Math.PI / 2) * sx + 0.25;
        wing.scale.z = 0.45;
        wing.position.set(0.055 * s * sx, 0.012, 0);
        o.add(wing);
      }
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), softGlass('#d7c6ff', 0.8));
      tail.rotation.z = Math.PI - 0.5;
      tail.scale.z = 0.4;
      tail.position.set(0.035, -0.05, -0.004);
      o.add(tail);
      o.add(lowBall('#b9c6f4', 0.026, 0, [1, 1, 1], { material: softGlass('#b9c6f4', 0.9) }));
      const spot = headSpot(a, 1, 0.66, 0.6, a.fit.hood?.veil ? 0.07 : 0.04);
      o.scale.setScalar(sc(a) * 1.3);
      spot.add(o);
      g.add(spot);
      return g;
    },
  },
  {
    id: 'aurora_ice_cuffs', name: '冰滴觸手環', cat: 'hanging', tags: ['極光', '露水'], zones: ['cuffs'], preview: true,
    build(a) {
      const g = G(this.id);
      const drops = [];
      const cuff = (sx, r = 0.075) => {
        const o = G('ice_cuff');
        const b = band(r + 0.012, r + 0.012, 0.04, '#a8e6d8', { rim: '#c9b6f2' });
        o.add(b);
        const gm = gem('#c9b6f2', 0.022);
        gm.position.set(0, 0, r + 0.02);
        o.add(gm);
        const d = hangingDrop(0.028, 0.016);
        d.position.set(0, -0.025, r + 0.02);
        o.add(d);
        drops.push(d);
        return o;
      };
      if (!pairOn(g, a, a.fit.cuffs, (sx, s) => cuff(sx, s.r))) {
        // 沒有觸手或腳的角色：掛在身體兩側腰際
        for (const sx of [-1, 1]) {
          const s = sideSpot(a, sx, 0.04, -0.02);
          const o = cuff(sx, 0.03);
          o.position.copy(s.p);
          o.rotation.z = Math.PI / 2;
          g.add(o);
        }
      }
      g.userData.sway = (t) => { for (const [i, d] of drops.entries()) d.rotation.z = Math.sin(t * 1.8 + i * 1.6) * 0.16; };
      return g;
    },
  },
  // ---- 秋實苔衣（推薦：芽芽靈） ----
  {
    id: 'moss_leaf_coat', name: '層葉短外衣', cat: 'clothes', tags: ['森林', '秋天'], zones: ['torso', 'skirt'], preview: true,
    build(a) {
      const g = G(this.id), f = garbFit(a);
      const open = 0.42;
      const lift = (th, v) => 0.016 + f.swell * v * v;
      g.add(garment(a, { th0: open, th1: Math.PI * 2 - open, top: f.top, bot: f.bottom, lift, flare: 0.02, color: '#6f8a47' }));
      // 兩排寬葉：外層苔綠、內側陶橘（往下露一點）
      const H = f.top - f.bottom;
      const k = Math.sqrt(Math.max(0.2, 1 - ((f.top + f.bottom) / 2 / a.R.y) ** 2));
      const girth = (a.R.x + a.R.z) * 0.5 * k;
      for (let r = 0; r < 2; r++) {
        const y = f.top - r * H * 0.42 + 0.015;
        const n = Math.max(5, Math.round(((Math.PI * 2 - 2 * open) * girth) / 0.17));
        for (let i = 0; i < n; i++) {
          const th = open + 0.08 + ((Math.PI * 2 - 2 * open - 0.16) * (i + 0.5 * r)) / (n - 0.5 + 0.5 * r);
          if (th > Math.PI * 2 - open) continue;
          const v = r * 0.5 + 0.25;
          const lf = lift(th, v) + 0.02 + (1 - r) * 0.014;
          const hh = H * 0.6;
          // 陶橘內層（略大、往下露出一圈）＋苔綠外層
          g.add(shingle(a, y - 0.016, th, { w: 0.19, h: hh * 1.04, d: 0.018, color: '#d98a52', lift: lf - 0.008, tilt: 0.32, flare: 0.03 * v }));
          g.add(shingle(a, y, th, { w: 0.18, h: hh * 0.92, d: 0.022, color: (i + r) % 2 ? '#7f9a52' : '#8ea85c', lift: lf, tilt: 0.3, flare: 0.03 * v }));
        }
      }
      return g;
    },
  },
  {
    id: 'moss_berry_sash', name: '漿果束帶', cat: 'neckwaist', tags: ['森林', '秋天'], zones: ['waist'], preview: true,
    build(a) {
      const g = G(this.id);
      const s = { ...a.fit.waist, ...(a.fit.sash || {}) };
      const lift = (s.lift ?? 0.025) + 0.04;
      g.add(loopBand(a, s.y, 0.034, 0.016, mat('#efe4cc'), { lift, tilt: (s.tilt || 0) + 0.05 }));
      // 右側漿果：兩顆霧紅、一顆奶油色、兩片小葉
      const th = 0.85;
      const p = loopPoint(a, s.y - ((s.tilt || 0) + 0.05) * Math.cos(th), th, lift + 0.03);
      const o = G('berries');
      o.position.copy(p);
      orientTo(o, outward(th));
      for (const [x, y, r, c] of [[0, 0, 0.032, '#b9584e'], [0.038, -0.012, 0.027, '#b9584e'], [0.02, 0.03, 0.025, '#f2d9a8']]) add(o, lowBall(c, r, 1), x, y, 0.01);
      for (const [x, y, rz] of [[0.06, 0.03, -0.5], [-0.035, 0.03, 0.5]]) { const lf = lowBall('#7f9a52', 1, 0, [0.04, 0.016, 0.006]); lf.position.set(x, y, -0.004); lf.rotation.z = rz; o.add(lf); }
      o.scale.setScalar(sc(a));
      g.add(o);
      return g;
    },
  },
  {
    id: 'moss_seed_booties', name: '種子腳套', cat: 'tail', tags: ['森林', '秋天'], zones: ['feet'], preview: true,
    build(a) {
      const g = G(this.id);
      const bootie = () => {
        const o = G('seed_bootie');
        // 半開的種殼：圓杯＋前後兩片尖瓣
        const cup = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#e7d6b0', { side: THREE.DoubleSide }));
        cup.position.y = 0.01;
        o.add(cup);
        for (const sz of [-1, 1]) {
          const lobe = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.07, 4), mat(sz > 0 ? '#d9bf8c' : '#c4a06c'));
          lobe.scale.z = 0.35;
          lobe.position.set(0, 0.035, 0.05 * sz);
          lobe.rotation.x = -0.25 * sz;
          o.add(lobe);
        }
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.01, 4, 10), mat('#d9bf8c'));
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.012;
        o.add(rim);
        return o;
      };
      placePair(g, a, a.fit.feet, () => bootie(), () => {
        // 沒有腳的角色：用細繩掛在身體下方
        for (const sx of [-1, 1]) {
          const top = a.surf.point(0.12 * sx, Math.max(a.fit.below.y, -a.R.y) * 0.92, 0);
          const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.1, 4), mat('#c4a06c'));
          thread.position.copy(top).add(V(0, -0.05, 0));
          g.add(thread);
          const b = bootie();
          b.scale.setScalar(0.8);
          b.position.copy(top).add(V(0, -0.13, 0));
          g.add(b);
        }
      });
      return g;
    },
  },
  // ---- 晨露花舞（推薦：夢織蛾） ----
  {
    id: 'bloom_bodice', name: '花苞束衣', cat: 'clothes', tags: ['花', '露水'], zones: ['torso', 'skirt'], preview: true,
    build(a) {
      const g = G(this.id), f = garbFit(a);
      // 背面留開口給翅膀根部（夢織蛾四片翅膀在身體後側）
      const span = a.fit.wings ? 1.75 : 2.4;
      // 四片寬大花瓣衣片：前面兩片交疊、兩側兩片，上緣圓潤
      const petals = [[-1.2, 0.62, '#fdf3e4', 0], [1.2, 0.62, '#fad6c4', 0], [-0.38, 0.6, '#fad6c4', 1], [0.42, 0.58, '#fdf3e4', 2]];
      if (span > 2) petals.unshift([Math.PI, 0.9, '#fbf0df', 0]);
      let front;
      for (const [c, hw, col, layer] of petals) {
        const lo = Math.max(-span, c - hw), hi = Math.min(span, c + hw);
        const shade = new THREE.Color(col).lerp(new THREE.Color('#f2b9a3'), 0.25).getHex();
        const p = garment(a, {
          th0: lo, th1: hi, nTh: 14, nV: 6,
          top: (th) => f.top - 0.02 + 0.06 * Math.cos(((th - c) / hw) * (Math.PI / 2)),
          bot: f.bottom,
          lift: (th, v) => 0.02 + layer * 0.01 + f.swell * v * v + 0.012 * Math.sin(Math.PI * v),
          flare: 0.045,
          color: (th, v) => (v > 0.7 ? shade : col),
        });
        g.add(p);
        if (layer === 2) front = p;
      }
      // 下緣灰綠花萼
      const n = 9;
      for (let i = 0; i < n; i++) {
        const th = -span + 0.1 + ((2 * span - 0.2) * i) / (n - 1);
        g.add(shingle(a, f.bottom + 0.05, th, { w: 0.09, h: 0.11, d: 0.016, color: i % 2 ? '#a9bb98' : '#97ac86', lift: 0.05 + f.swell, tilt: 0.55, detail: 0 }));
      }
      // 透明露珠
      for (const [th, v, r] of [[0.32, 0.35, 0.016], [0.42, 0.5, 0.011]]) {
        const q = front.userData.at(th, v, 0.014);
        add(g, lowBall(AQUA, r, 1, [1, 1, 1], { material: dewMat() }), q.p.x, q.p.y, q.p.z).userData.noClash = true;
      }
      return g;
    },
  },
  {
    id: 'bloom_calyx_cuffs', name: '觸角花萼環', cat: 'head', tags: ['花'],
    zones: (a) => (a.fit.rings ? ['pair_top'] : ['crown']), preview: true,
    build(a) {
      const g = G(this.id);
      const calyx = (sx, r = 0.034, rz = r) => {
        const o = G('calyx_cuff');
        o.add(band(r + 0.01, rz + 0.01, 0.036, '#a9bb98', { rim: '#97ac86' }));
        // 三片奶油白小花瓣（托住觸角）＋一顆淡杏粉側珠
        for (let i = 0; i < 3; i++) {
          const ang = (i / 3) * Math.PI * 2 + 0.4;
          const p = lowBall('#fbf0df', 1, 1, [0.026, 0.04, 0.012]);
          p.position.set(Math.sin(ang) * (r + 0.018), 0.03, Math.cos(ang) * (rz + 0.018));
          p.rotation.set(0, ang, 0);
          p.rotateX(-0.45);
          o.add(p);
        }
        add(o, lowBall('#f6c6ae', 0.014, 1), (r + 0.022) * sx, 0, 0.005);
        return o;
      };
      if (pairOn(g, a, a.fit.rings, (sx, s) => calyx(sx, s.rx ?? s.r, s.rz ?? s.r))) return g;
      pairHeadband(g, a, (sx) => calyx(sx, 0.024));
      return g;
    },
  },
  {
    id: 'bloom_dew_charms', name: '蝶翼露珠鏈', cat: 'hanging', tags: ['花', '露水'], zones: ['wingcharm'], preview: true,
    build(a) {
      const g = G(this.id);
      const drops = [];
      const charm = () => {
        const o = G('dew_charm');
        // 淡杏粉小夾具
        add(o, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.026, 0.02), mat('#f2a99a')), 0, 0, 0);
        // 短弧形奶油白珠鏈
        for (let i = 0; i <= 5; i++) {
          const s = i / 5, x = -0.05 + 0.1 * s, y = -0.025 - Math.sin(Math.PI * s) * 0.028;
          add(o, lowBall(CREAM, 0.009, 0, [1, 1, 1], { material: pearlMat() }), x, y, 0);
        }
        // 兩顆透明水滴
        for (const [x, len] of [[-0.022, 0.02], [0.02, 0.032]]) {
          const d = hangingDrop(len, 0.015);
          d.position.set(x, -0.05, 0);
          o.add(d);
          drops.push(d);
        }
        return o;
      };
      if (!pairOn(g, a, a.fit.charms, () => charm())) {
        // 沒有翅膀的角色：掛在身體兩側
        for (const sx of [-1, 1]) {
          const s = sideSpot(a, sx, 0.035, 0.02);
          const o = charm();
          o.position.copy(s.p);
          orientTo(o, s.n);
          g.add(o);
        }
      }
      g.userData.sway = (t) => { for (const [i, d] of drops.entries()) d.rotation.z = Math.sin(t * 2 + i * 1.3) * 0.18; };
      return g;
    },
  },
  // ---- 洋流織帶（推薦：浮光魟） ----
  {
    id: 'current_back_tunic', name: '流線背罩衣', cat: 'clothes', tags: ['海洋', '洋流'], preview: true,
    zones: (a) => (a.fit.hood?.tunic ? ['torso', 'skirt'] : ['back']),
    build(a) {
      const g = G(this.id);
      const NAVY = '#4b4f8f', RICE = mat('#f1e6d2');
      const h = a.fit.hood?.tunic ? a.fit.hood : null;
      let cloth, edges;
      if (h) {
        // 浮光魟：從頭頂往後包住身體後半，前面弧形開口露出臉與額頭水晶
        const bot = (th) => {
          const w = Math.atan2(Math.sin(th), Math.cos(th));
          const d = Math.max(0, 1 - Math.abs(w) / h.open);
          const s = d * d * (3 - 2 * d);
          return h.hem + (h.arch - h.hem) * s;
        };
        cloth = garment(a, { top: h.top, bot, nV: 8, nTh: 40, lift: (th, v) => 0.025 + h.hemLift * v, color: (th, v) => (v > 0.88 ? '#40447c' : NAVY) });
        edges = [sweep(-Math.PI, Math.PI, 1, 48)];
      } else {
        // 其他角色：貼合背部的短罩衣（前面開放）
        const f = garbFit(a);
        cloth = garment(a, { th0: 1.05, th1: Math.PI * 2 - 1.05, top: Math.min(0.55 * a.R.y, a.fit.crown.y - 0.04), bot: f.bottom + 0.06, lift: (th, v) => 0.03 + f.swell * v * v, flare: 0.02, color: NAVY });
        edges = [sweep(1.05, Math.PI * 2 - 1.05, 1, 30), down(1.05, 8), down(Math.PI * 2 - 1.05, 8), sweep(1.05, Math.PI * 2 - 1.05, 0, 30)];
      }
      g.add(cloth);
      for (const e of edges) g.add(edgeTrim(cloth, e, 0.02, 0.012, RICE, 0.006));
      // 兩側米白方框紋
      for (const sx of [-1, 1]) {
        const q = cloth.userData.at(h ? 1.45 * sx : Math.PI - 0.9 * sx, h ? 0.62 : 0.45, 0.012);
        const sq = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 3, 4), RICE);
        sq.position.copy(q.p);
        orientTo(sq, q.n);
        sq.rotateZ(Math.PI / 4);
        g.add(sq);
      }
      return g;
    },
  },
  {
    id: 'current_fin_sleeves', name: '雙鰭袖帶', cat: 'clothes', tags: ['海洋', '洋流'], zones: ['sleeves'], preview: true,
    build(a) {
      const g = G(this.id);
      const sleeve = (s) => {
        const o = G('fin_sleeve');
        const b = band(s.rx, s.rz, s.len, '#9fd0c8', { rim: '#f1e6d2', seg: 10 });
        if (s.axis === 'x') b.rotation.z = Math.PI / 2;
        o.add(b);
        return o;
      };
      if (pairOn(g, a, a.fit.sleeves, (sx, s) => sleeve(s))) return g;
      // 沒有鰭或翅膀的角色：身體兩側的短袖帶
      for (const sx of [-1, 1]) {
        const y = a.fit.side.y;
        const lo = sx > 0 ? 1.15 : -1.95, hi = sx > 0 ? 1.95 : -1.15;
        const c = garment(a, { th0: lo, th1: hi, nTh: 8, nV: 2, top: y + 0.07, bot: y - 0.05, lift: 0.03, color: '#9fd0c8' });
        g.add(c);
        g.add(edgeTrim(c, sweep(lo, hi, 0, 8), 0.016, 0.012, mat('#f1e6d2'), 0.005));
        g.add(edgeTrim(c, sweep(lo, hi, 1, 8), 0.016, 0.012, mat('#f1e6d2'), 0.005));
      }
      return g;
    },
  },
  {
    id: 'current_tail_tassel', name: '尾端流蘇環', cat: 'tail', tags: ['海洋', '洋流'], zones: ['tail'], preview: true,
    build(a) {
      const g = G(this.id);
      const o = G('tail_tassel');
      o.add(band(0.06, 0.06, 0.04, '#9fd0c8', { rim: '#f1e6d2' }));
      add(o, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.026, 0.01), mat('#f1e6d2')), 0, 0, 0.066);
      const ts = [];
      for (const [x, c] of [[-0.016, '#4b4f8f'], [0.016, '#f1e6d2']]) {
        const t = tassel(0.11, 0.022, c, '#9fd0c8');
        t.position.set(x, -0.02, 0.068);
        o.add(t);
        ts.push(t);
      }
      placeTail(g, a, o);
      g.userData.sway = (t) => { for (const [i, s] of ts.entries()) s.rotation.x = Math.sin(t * 1.8 + i) * 0.14; };
      return g;
    },
  },
  // ---- 雨林蕨影（推薦：晶殼蝸） ----
  {
    id: 'fern_shell_mantle', name: '半殼蕨葉披衣', cat: 'clothes', tags: ['森林', '雨林'], preview: true,
    zones: (a) => (a.fit.shellwrap ? ['shellwrap'] : ['back']),
    build(a) {
      const g = G(this.id);
      const D = '#3f7a45', L = '#a6cf5a';
      const leaf = (w, h, col = D) => {
        const o = G('fern_leaf');
        add(o, lowBall(L, 1, 1, [w * 0.56, h * 0.56, 0.02]), 0, 0, -0.006);
        add(o, lowBall(col, 1, 1, [w * 0.5, h * 0.5, 0.024]), 0, 0.006, 0.004);
        add(o, new THREE.Mesh(new THREE.BoxGeometry(0.008, h * 0.8, 0.008), mat(L)), 0, 0, 0.026);
        return o;
      };
      // 晶殼蝸：只包螺殼的上側與後側，兩側螺紋與水晶露出來
      const sw = a.fit.shellwrap;
      if (sw && a.parts?.[sw.part]) {
        const o = G('fern_mantle');
        for (let i = 0; i <= 8; i++) {
          const phi = -0.62 + (3.0 * i) / 8;
          const n = V(0, Math.cos(phi), -Math.sin(phi));
          for (const x of [-0.16, 0, 0.16]) {
            const lf = leaf(0.34, 0.3, (i + (x > 0 ? 1 : 0)) % 2 ? D : '#4c8a4f');
            const r = sw.r * Math.sqrt(Math.max(0, 1 - (x / sw.half) ** 2)) + (x ? 0.03 : 0.045);
            lf.position.copy(n).multiplyScalar(r).add(V(x, 0, 0));
            // 葉面貼著殼緣：Z 朝外、兩側的葉片往外下方垂
            const out = n.clone().add(V(x * 4, 0, 0)).normalize();
            orientTo(lf, out, V(1, 0, 0));
            o.add(lf);
          }
        }
        frameOn(g, a, { part: sw.part, pos: [0, 0, 0] }, o);
        return g;
      }
      // 其他角色：披在背後上方的蕨葉披肩
      for (let r = 0; r < 2; r++) {
        const y = (0.42 - r * 0.32) * a.R.y;
        const n = 6 - r;
        for (let i = 0; i < n; i++) {
          const th = Math.PI - 1.25 + (2.5 * (i + 0.5 * r)) / (n - 1 + 0.5 * r);
          const q = ePoint(a, y - 0.06, th, 0.035 + (1 - r) * 0.012);
          const lf = leaf(0.17, 0.2, (i + r) % 2 ? D : '#4c8a4f');
          lf.position.copy(q.p);
          orientTo(lf, q.n);
          lf.rotateX(-0.25);
          g.add(lf);
        }
      }
      return g;
    },
  },
  {
    id: 'fern_rain_collar', name: '短領雨披', cat: 'clothes', tags: ['森林', '雨林'], zones: ['neck'], preview: true,
    build(a) {
      const g = G(this.id);
      const c = a.fit.collar || {};
      const top = c.top ?? a.fit.neck.y, bot = c.bottom ?? top - 0.17;
      const cloth = garment(a, {
        th0: 0.2, th1: Math.PI * 2 - 0.2, nTh: 36, nV: 4, top,
        bot: (th) => bot + 0.025 * Math.abs(Math.sin(th * 4)),
        lift: (th, v) => (c.lift ?? 0.02) + 0.01 * v, flare: c.flare ?? 0.08,
        color: (th, v) => (v > 0.8 ? '#467f48' : '#3f7a45'),
      });
      g.add(cloth);
      g.add(edgeTrim(cloth, sweep(0.2, Math.PI * 2 - 0.2, 1, 48), 0.024, 0.012, mat('#a6cf5a'), 0.004));
      g.add(edgeTrim(cloth, sweep(0.2, Math.PI * 2 - 0.2, 0, 36), 0.018, 0.012, mat('#467f48'), 0.004));
      // 前面的奶油色葉形扣
      for (const sx of [-1, 1]) {
        const q = cloth.userData.at(0.24 * sx, 0.12, 0.02);
        const lf = lowBall('#efe4c4', 1, 0, [0.026, 0.016, 0.01]);
        lf.position.copy(q.p);
        orientTo(lf, q.n);
        lf.rotateZ(0.4 * sx);
        g.add(lf);
      }
      return g;
    },
  },
  {
    id: 'fern_dew_cuffs', name: '觸角露珠環', cat: 'head', tags: ['森林', '露水'],
    zones: (a) => (a.fit.rings ? ['pair_top'] : ['crown']), preview: true,
    build(a) {
      const g = G(this.id);
      const drops = [];
      const cuff = (sx, r = 0.04, rz = r) => {
        const o = G('dew_cuff');
        o.add(band(r + 0.008, rz + 0.008, 0.03, '#a6cf5a', { rim: '#8fbf4a' }));
        // 側邊一顆透明小露珠
        const d = hangingDrop(0.022, 0.017);
        d.position.set((r + 0.016) * sx, -0.01, 0);
        o.add(d);
        drops.push(d);
        add(o, lowBall('#efe4c4', 0.008, 0), (r + 0.016) * sx, -0.006, 0);
        return o;
      };
      if (!pairOn(g, a, a.fit.rings, (sx, s) => cuff(sx, s.rx ?? s.r, s.rz ?? s.r))) pairHeadband(g, a, (sx) => cuff(sx, 0.024));
      g.userData.sway = (t) => { for (const [i, d] of drops.entries()) d.rotation.z = Math.sin(t * 1.9 + i * 1.5) * 0.16; };
      return g;
    },
  },
];

// 有翅膀（或大鰭）的角色：披風改成披在肩上、背後留開口
function mantle(g, a, color, collarColor, claspColor, stars) {
  const f = a.fit.neck, y = f.y, h = 0.22, tilt = a.fit.wings ? -0.07 : -0.04;
  const k = Math.sqrt(Math.max(0.05, 1 - (y / a.R.y) ** 2));
  const rTop = a.R.x * k + 0.04, zs = a.R.z / a.R.x;
  const back = a.fit.wings ? 2.0 : 2.6;
  for (const [t0, t1] of [[0.5, back], [Math.PI * 2 - back, Math.PI * 2 - 0.5]]) {
    const pnl = capePanel(rTop, rTop + 0.12, h, t0, t1, color, zs);
    pnl.position.set(a.C.x, a.C.y + y + 0.01, a.C.z);
    pnl.rotation.x = -0.12;
    g.add(pnl);
    if (stars) for (const t of [t0 + 0.4, (t0 + t1) / 2 + 0.1, t1 - 0.4]) {
      const r = rTop + 0.06 + 0.012;
      const s = star(0.026, GOLD, 0.012);
      s.position.set(a.C.x + Math.sin(t) * r, a.C.y + y - 0.1, a.C.z + Math.cos(t) * r * zs);
      facing(s, outward(t));
      g.add(s);
    }
  }
  g.add(loopBand(a, y + 0.02, 0.06, 0.04, mat(collarColor), { lift: 0.045, n: 30, tilt }));
  const fp = loopPoint(a, y + 0.02, 0, 0.075, tilt);
  const clasp = add(g, gem(claspColor, 0.034), fp.x, fp.y, fp.z);
  if (claspColor === GOLD) clasp.material = gold();
  return g;
}

// ---------- 套裝：推薦搭配（任何角色都能套用，套裝只是多款單品的預設組合） ----------
export const SETS = [
  { id: 'set_beibei_anemone', name: '海葵花語', pet: 'beibei', preview: true, items: ['beibei_anemone_halo', 'beibei_petal_skirt', 'beibei_pearl_lamp'] },
  { id: 'set_beibei_lunar', name: '月光螺潮', pet: 'beibei', special: true, preview: true, items: ['beibei_jelly_clip', 'beibei_tidal_skirt', 'beibei_conch_lantern', 'beibei_dewdrop_trim'] },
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
  // ---- 第三批：生物延伸的幻想服飾 ----
  { id: 'set_tide_shell', name: '汐光貝襟', pet: 'beibei', preview: true, items: ['tide_shell_jacket', 'tide_foam_clip', 'tide_ribbon_tails'] },
  { id: 'set_eclipse_ranger', name: '月蝕游俠', pet: 'rabbit', preview: true, items: ['eclipse_vest', 'eclipse_ear_wrap', 'eclipse_moon_cushion'] },
  { id: 'set_river_ripple', name: '溪石水紋', pet: 'axolotl', preview: true, items: ['ripple_tunic', 'ripple_gill_ribbons', 'ripple_river_stones'] },
  { id: 'set_amber_guard', name: '琥珀鱗衛', pet: 'dragon', preview: true, items: ['amber_scale_vest', 'amber_horn_bands', 'amber_tail_sleeve'] },
  { id: 'set_aurora_gauze', name: '極光浮紗', pet: 'jelly', preview: true, items: ['aurora_gauze', 'aurora_side_knot', 'aurora_ice_cuffs'] },
  { id: 'set_autumn_moss', name: '秋實苔衣', pet: 'sprout', preview: true, items: ['moss_leaf_coat', 'moss_berry_sash', 'moss_seed_booties'] },
  { id: 'set_dew_blossom', name: '晨露花舞', pet: 'moth', preview: true, items: ['bloom_bodice', 'bloom_calyx_cuffs', 'bloom_dew_charms'] },
  { id: 'set_current_weave', name: '洋流織帶', pet: 'ray', preview: true, items: ['current_back_tunic', 'current_fin_sleeves', 'current_tail_tassel'] },
  { id: 'set_fern_shade', name: '雨林蕨影', pet: 'snail', preview: true, items: ['fern_shell_mantle', 'fern_rain_collar', 'fern_dew_cuffs'] },
];
for (const s of SETS) for (const id of s.items) { const it = ITEMS.find((x) => x.id === id); it.set = s.id; it.pet = s.pet; }

export const itemById = (id) => ITEMS.find((x) => x.id === id);
export const setById = (id) => SETS.find((x) => x.id === id);
// 這件單品在這隻角色身上佔用的位置（含角色的位置別名，例如水母的腰與傘緣是同一圈）
export function zonesFor(item, a) {
  const z = typeof item.zones === 'function' ? item.zones(a) : item.zones;
  return [...new Set(z.map((k) => a.fit.alias?.[k] || k))];
}
