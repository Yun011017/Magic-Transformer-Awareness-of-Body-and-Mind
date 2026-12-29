// 共用架構：低多邊形粉彩材質、幾何工具、五官、水晶與角色基底類別 Creature
//
// 每隻角色（species/*.js）都繼承 Creature，並且：
//   - 在 build() 裡建立身體與活動部位，放進 this.parts（有清楚的名字）
//   - 用 this.mount(name, parent, position) 建立配件掛載點（mount_head、mount_neck…）
//   - 實作 animate(P) 讓各部位依狀態擺動；P.act（0→1）是角色專屬表演的進度，-1 代表沒在表演
// 共用的呼吸、漂浮、眨眼、水晶心跳亮度、狀態平滑過渡都在這裡處理。

import * as THREE from 'three';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Zaxis = V(0, 0, 1);
export const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));
export const bump = (k) => (k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k)); // 0→1→0
// 表演的時間軸（k = P.act；沒在表演時是 -1，兩個都會是 0）
export const ease = (k, a, b) => { const c = Math.max(0, Math.min(1, (k - a) / (b - a))); return c * c * (3 - 2 * c); }; // a→b 之間平順地 0→1
export const span = (k, a, b, c, d) => ease(k, a, b) * (1 - ease(k, c, d)); // a→b 升起、停住、c→d 收回

// ---------- 材質（共用快取） ----------
const matCache = new Map();
// 低多邊形粉彩：平面著色保留切面，柔和霧面
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, flatShading: true, ...opts }));
  }
  return matCache.get(key);
}
// 亮面眼睛、白色高光、平面腮紅
export const eyeMat = () => mat('#2a1638', { roughness: 0.18, flatShading: false });
export const shineMat = () => mat('#ffffff', { roughness: 0.1, flatShading: false, emissive: '#ffffff', emissiveIntensity: 0.9 });
export function blushMat() {
  if (!matCache.has('blush')) matCache.set('blush', new THREE.MeshBasicMaterial({ color: '#ff9fcf', transparent: true, opacity: 0.85, depthWrite: false }));
  return matCache.get('blush');
}
// 水晶：每隻角色各自一份，心跳時會亮一下
export function crystalMat(color) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.25, metalness: 0.1, flatShading: true });
}
export function clearMat(color = '#dff6ff', opacity = 0.28) {
  return new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
}

// ---------- 幾何 ----------
// 低多邊形圓球（二十面體細分），scale 做出橢圓
export function lowBall(color, r = 1, detail = 2, scale = [1, 1, 1], opts) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), opts?.material ?? mat(color, opts));
  m.scale.set(...scale);
  return m;
}
export function crystal(material, size = 0.08, stretch = 1.35) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), material);
  m.scale.set(1, stretch, 0.75);
  return m;
}
// 依頂點位置上色（例如上淺下深的漸層、肚子顏色）
export function paintVertices(geo, fn) {
  const p = geo.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const v = V(), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(fn(v));
    cols.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}
// 五角星（用在項鍊、背飾）
export function starGeometry(r = 0.08, depth = 0.03, inner = 0.45) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 ? r * inner : r;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: depth * 0.3, bevelThickness: depth * 0.3, bevelSegments: 1 });
  g.center();
  return g;
}
// 沿曲線的管子（尾巴、觸角、背帶）
export function tube(points, radius, color, opts) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 16, radius, 6, false), opts?.material ?? mat(color, opts));
}

// 橢球表面：五官與配件貼在身體上用
export class Surface {
  constructor(center, radii) { this.c = center.clone(); this.r = radii.clone(); }
  local(x, y, back = false) {
    const { r } = this;
    const k = Math.max(0, 1 - (x / r.x) ** 2 - (y / r.y) ** 2);
    return V(x, y, (back ? -1 : 1) * r.z * Math.sqrt(k));
  }
  normal(x, y, back) {
    const p = this.local(x, y, back), { r } = this;
    return V(p.x / r.x ** 2, p.y / r.y ** 2, p.z / r.z ** 2).normalize();
  }
  point(x, y, lift = 0, back = false) { return this.local(x, y, back).addScaledVector(this.normal(x, y, back), lift).add(this.c); }
  orient(obj, x, y, back) { obj.quaternion.setFromUnitVectors(Zaxis, this.normal(x, y, back)); return obj; }
}

// 細線（閉眼、開心眼）
function arcLine(surf, pts2d, radius = 0.012, m = eyeMat(), lift = 0.006) {
  const pts = pts2d.map(([x, y]) => surf.point(x, y, lift));
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, radius, 6, false), m));
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), m);
    cap.position.copy(p);
    g.add(cap);
  }
  return g;
}

// 五官：大而亮的黑紫色眼睛＋白色高光、平面粉色腮紅；嘴巴省略
// opts: { eyeX, eyeY, eyeR, blushX, blushY, blushR, side }  side：只有側臉時（目前不用）
export function buildFace(parent, surf, o) {
  // 參考圖：眼睛大、間距寬，腮紅大而圓
  o = { ...o, eyeR: o.eyeR * 1.3, eyeX: o.eyeX * 1.12, blushR: o.blushR * 1.3 };
  const face = new THREE.Group();
  face.name = 'face';
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.name = sx < 0 ? 'eye_L' : 'eye_R';
    eye.position.copy(surf.point(o.eyeX * sx, o.eyeY, -o.eyeR * 0.35));
    surf.orient(eye, o.eyeX * sx, o.eyeY);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(o.eyeR, 20, 14), eyeMat());
    ball.scale.set(1, 1.08, 0.75);
    eye.add(ball);
    const hi = new THREE.Mesh(new THREE.SphereGeometry(o.eyeR * 0.32, 10, 8), shineMat());
    hi.position.set(o.eyeR * 0.32, o.eyeR * 0.36, o.eyeR * 0.62);
    eye.add(hi);
    const hi2 = new THREE.Mesh(new THREE.SphereGeometry(o.eyeR * 0.13, 8, 6), shineMat());
    hi2.position.set(-o.eyeR * 0.3, -o.eyeR * 0.3, o.eyeR * 0.68);
    eye.add(hi2);
    face.add(eye);
    eyes.push(eye);
  }
  const w = o.eyeR * 0.85;
  const closed = new THREE.Group(); closed.name = 'eyes_closed';
  const happy = new THREE.Group(); happy.name = 'eyes_happy';
  for (const sx of [-1, 1]) {
    const x = o.eyeX * sx, y = o.eyeY;
    closed.add(arcLine(surf, [[x - w, y + 0.008], [x, y - w * 0.38], [x + w, y + 0.008]]));
    happy.add(arcLine(surf, [[x - w, y - w * 0.3], [x, y + w * 0.38], [x + w, y - w * 0.3]]));
  }
  face.add(closed, happy);
  // 鬧彆扭臉（安撫狀態）：半垂眼皮＋眼皮線、淡色細眉、小小的嘟嘴
  const skin = new THREE.Color(o.skin || '#e8e0f5');
  const lidMat = mat('#' + skin.getHexString(), { flatShading: false, roughness: 0.6 });
  const softInk = mat('#' + skin.clone().lerp(new THREE.Color('#3a2448'), 0.55).getHexString(), { flatShading: false });
  const lineInk = mat('#3d2547', { flatShading: false, roughness: 0.4 });
  const sulky = new THREE.Group(); sulky.name = 'face_sulky';
  const lids = [];
  for (const [i, sx] of [[0, -1], [1, 1]]) {
    const lid = new THREE.Group();
    lid.name = sx < 0 ? 'eyelid_L' : 'eyelid_R';
    const R = o.eyeR * 1.06, th = 1.2; // 眼皮蓋住上半部約 40%
    const cap = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 10, 0, Math.PI * 2, 0, th), lidMat);
    lid.add(cap);
    const edge = [];
    for (let k = 0; k <= 16; k++) {
      const ph = -Math.PI * 0.55 + (Math.PI * 1.1 * k) / 16;
      edge.push(V(R * Math.sin(th) * Math.sin(ph), R * Math.cos(th), R * Math.sin(th) * Math.cos(ph)));
    }
    const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 20, o.eyeR * 0.075, 6, false), lineInk);
    line.name = 'lid_line';
    lid.add(line);
    lid.scale.set(1, 1.08, 0.78);
    lid.rotation.z = -0.13 * sx; // 外眼角往下、內眼角微高：悶悶的，不是生氣
    eyes[i].add(lid);
    // 眼皮下方的小高光
    const hi = new THREE.Mesh(new THREE.SphereGeometry(o.eyeR * 0.17, 10, 8), shineMat());
    hi.name = 'glint';
    hi.position.set(-o.eyeR * 0.28 * sx, -o.eyeR * 0.02, o.eyeR * 0.7);
    lid.add(hi);
    lids.push(lid);
  }
  for (const sx of [-1, 1]) {
    // 淡色細眉：比膚色深一點，內側微微上揚
    const x = o.eyeX * sx, y = o.eyeY + o.eyeR * 1.75;
    const brow = arcLine(surf, [[x + sx * w * 1.05, y - w * 0.12], [x + sx * w * 0.2, y + w * 0.1], [x - sx * w * 0.75, y + w * 0.2]], 0.0075, softInk, 0.004);
    brow.name = sx < 0 ? 'brow_L' : 'brow_R';
    sulky.add(brow);
  }
  // 嘟嘴：小小的「︿」
  const mw = o.eyeR * 0.5, my = o.eyeY - o.eyeR * 1.75;
  const mouth = arcLine(surf, [[-mw, my - mw * 0.35], [-mw * 0.45, my - mw * 0.02], [0, my + mw * 0.28], [mw * 0.45, my - mw * 0.02], [mw, my - mw * 0.35]], 0.0075, lineInk, 0.004);
  mouth.name = 'mouth';
  sulky.add(mouth);
  // 好奇臉（訊號有變化）：眼睛睜大、小小的「o」嘴
  const oh = new THREE.Mesh(new THREE.CircleGeometry(o.eyeR * 0.27, 16), mat('#7d3f63', { flatShading: false, roughness: 0.6 }));
  oh.name = 'mouth_oh';
  oh.position.copy(surf.point(0, my, 0.006));
  surf.orient(oh, 0, my);
  oh.scale.set(0.85, 1.1, 1);
  oh.visible = false;
  face.add(oh);
  sulky.visible = false;
  for (const l of lids) l.visible = false;
  face.add(sulky);
  const blush = new THREE.Group(); blush.name = 'blush';
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CircleGeometry(o.blushR, 20), blushMat());
    b.position.copy(surf.point(o.blushX * sx, o.blushY, 0.008));
    surf.orient(b, o.blushX * sx, o.blushY);
    b.scale.set(1.1, 0.9, 1);
    blush.add(b);
  }
  face.add(blush);
  parent.add(face);
  return { face, eyes, closed, happy, blush, sulky, lids, oh, eyeX: o.eyeX, eyeY: o.eyeY, eyeR: o.eyeR, blushX: o.blushX, blushY: o.blushY, blushR: o.blushR };
}

// ---------- 角色基底 ----------
export const STATES = ['calm', 'happy', 'comfort'];

export class Creature {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.root = new THREE.Group();
    this.root.name = `${def.id}_root`;
    this.motion = new THREE.Group(); // 共用的呼吸、漂浮、縮起都套在這層
    this.motion.name = 'motion';
    // 表演時整隻縮小、轉身用這層；跳高才用 motion（圓形螢幕拍動畫時會把 motion 歸零）
    this.actor = new THREE.Group();
    this.actor.name = 'actor';
    this.actor.add(this.motion);
    this.root.add(this.actor);
    this.parts = {};
    this.mounts = {};
    this.crystals = [];
    this.props = [];
    this.floating = !!def.floating; // 浮空角色：下方顯示淡青色光環
    this.hover = def.hover ?? 0;
    this.state = 'calm';
    this.w = { calm: 1, happy: 0, comfort: 0 };
    this.stateT = 0;
    this.mood = null; // 平靜時的細部表情：'sleep' 打瞌睡（沒放手指）、'curious' 好奇（訊號有變化）
    this.react = -1; // 點擊回應進度（秒），-1 表示沒有
    this.reactDur = def.reactDur ?? 1.4;
    this.singing = null; // 才藝表演中：{ mouth 嘴巴有沒有張開 }，由 stage.startShow() 控制
    this.act = -1; // 專屬表演進度 0→1，-1 表示沒有
    this.actDur = 4.5; // 表演秒數，各角色在 build() 裡設定
    this.actStars = null; // [起, 迄]：表演到這段時冒小星星
    this.arousal = 0.3;
    this.arousalTarget = 0.3;
    this.glow = 0;
    this.blinkAt = 2 + Math.random() * 2;
    this.build();
    // 配件用：臉所在那層（頭／身體）的原點掛載點，以及表面資訊
    const F = this.faceParts;
    if (F && this.surf) {
      this.mount('body', F.face.parent, V(0, 0, 0));
      this.anchor = { surf: this.surf, C: this.surf.c, R: this.surf.r, eyeX: F.eyeX, eyeY: F.eyeY, eyeR: F.eyeR, blushY: F.blushY, blushR: F.blushR, parts: this.parts, mounts: this.mounts, pet: def.id };
    }
    this.root.traverse((o) => { if (o.isMesh) o.userData.pet = this.id; });
  }

  part(name, obj, parent = this.motion) {
    obj.name = name;
    parent.add(obj);
    this.parts[name] = obj;
    return obj;
  }

  // 表演用的小道具（泡泡、火花、星星）：animate() 裡設 visible 才出現
  // 沒出現時縮成一點、收在身體中心 home，量外形（縮圖、取景、同步到螢幕）才不會被撐大
  prop(name, obj, parent, home) {
    this.part(name, obj, parent);
    this.props.push({ obj, home });
    obj.visible = false;
    this.stow();
    return obj;
  }
  stow() { for (const { obj, home } of this.props) if (!obj.visible) { obj.position.copy(home); obj.scale.setScalar(0.001); } }

  // 配件掛載點：配件會跟著這個節點的父層一起動
  mount(name, parent, pos, rot) {
    const m = new THREE.Group();
    m.name = `mount_${name}`;
    m.position.copy(pos);
    if (rot) m.rotation.set(...rot);
    parent.add(m);
    this.mounts[name] = m;
    return m;
  }

  addCrystal(name, obj, parent) {
    this.part(name, obj, parent);
    this.crystals.push(obj);
    return obj;
  }

  setState(s) {
    if (!STATES.includes(s) || s === this.state) return;
    this.state = s;
    this.stateT = 0;
  }
  setArousal(v) { this.arousalTarget = Math.max(0, Math.min(1, v)); }
  heartbeat() { this.glow = 1; }
  setMood(m) { this.mood = m; }
  poke() { this.react = 0; }
  perform() { if (this.act < 0) this.act = 0; }

  // 每一幀呼叫
  update(dt, t) {
    this.stateT += dt;
    for (const s of STATES) this.w[s] = damp(this.w[s], s === this.state ? 1 : 0, 3, dt);
    this.arousal = damp(this.arousal, this.arousalTarget, 1.5, dt);
    this.glow = Math.max(0, this.glow - dt * 2.5);
    if (this.react >= 0) { this.react += dt; if (this.react > this.reactDur) this.react = -1; }
    // 表演到一半轉成安撫時快轉收尾，不會突然跳回原位
    if (this.act >= 0) { this.act += (dt / this.actDur) * (this.state === 'comfort' ? 5 : 1); if (this.act > 1) this.act = -1; }

    const a = this.arousal;
    const speed = 0.75 + a * 0.7 + this.w.happy * 0.45 - this.w.comfort * 0.3;
    // 緊張待安撫：先縮起來，再慢慢恢復
    const shrink = this.w.comfort * (0.45 + 0.55 * Math.exp(-this.stateT / 6));
    const P = {
      t, dt, a, speed,
      calm: this.w.calm, happy: this.w.happy * (1 - span(this.act, 0, 0.08, 0.92, 1)), comfort: this.w.comfort, shrink,
      react: this.react >= 0 ? this.react / this.reactDur : -1,
      act: this.act,
      beat: this.glow,
    };
    P.r = P.react >= 0 ? bump(P.react) : 0; // 點擊回應的強度 0→1→0

    // 共用：呼吸、漂浮、縮起
    // 安撫時改成很慢、比較深的呼吸（看得出在「吸——吐——」）
    const bRate = 1.6 * speed * (1 - this.w.comfort * 0.45);
    const joy = P.happy; // 表演時先不彈跳，動作才不會打架
    const breath = Math.sin(t * bRate) * (0.018 + a * 0.012 + this.w.comfort * 0.022);
    const s = 1 - shrink * 0.16;
    // 開心：彈跳時有一點壓扁拉長
    const hopK = Math.abs(Math.sin(t * 4.2));
    const squash = joy * (hopK < 0.25 ? (0.25 - hopK) * 0.25 : 0);
    this.motion.scale.set(s * (1 + breath + squash), s * (1 - breath * 0.6 - squash) + this.glow * 0.015, s * (1 + breath + squash));
    const bob = this.floating ? Math.sin(t * 1.1 * speed) * (0.04 + a * 0.02) * (1 - shrink * 0.6) : 0;
    this.motion.position.y = this.hover + bob - shrink * 0.05 + joy * hopK * 0.07;
    this.motion.rotation.z = joy * Math.sin(t * 2.1) * 0.06;
    this.motion.rotation.x = shrink * 0.08; // 安撫：微微低頭

    // 共用：眨眼、開心眼、縮起時眼睛微瞇
    this.blinkAt -= dt;
    let open = 1;
    if (this.blinkAt < 0) { open = 0; if (this.blinkAt < -0.13) this.blinkAt = 2.5 + Math.random() * 3; }
    const happyEyes = (this.w.happy > 0.5 && t % 2.4 < 1.7) || P.r > 0.35 || (!!this.singing && t % 3.2 < 2.2);
    // 打瞌睡：多半閉著眼，偶爾撐開一半；好奇：眼睛睜大不眨
    const mood = this.w.calm > 0.6 && !happyEyes ? this.mood : null;
    const drowsy = mood === 'sleep' && t % 6 < 1.6;
    this.showFace({
      open: mood === 'sleep' ? drowsy : mood === 'curious' || open > 0,
      smile: happyEyes, sulk: this.w.comfort > 0.4 && !happyEyes, rosy: this.w.happy, drowsy, curious: mood === 'curious',
    });
    if (this.singing && this.faceParts) this.faceParts.oh.visible = this.singing.mouth; // 唱到音符時張嘴
    // 水晶：心跳時亮一下
    for (const c of this.crystals) c.material.emissiveIntensity = 0.22 + this.glow * 0.9 + this.w.happy * 0.08;

    this.animate(P);
    this.stow();
  }

  animate() {}

  // 換表情：smile 笑眼、sulk 半垂眼＋眉毛＋嘟嘴、open 眼睛張開（眨眼時為 false）、rosy 腮紅變大的程度 0–1
  // drowsy 眼皮半垂（沒有眉毛和嘟嘴）、curious 眼睛睜大加小嘴
  showFace({ open = true, smile = false, sulk = false, rosy = 0, drowsy = false, curious = false }) {
    const F = this.faceParts;
    if (!F) return;
    F.sulky.visible = sulk;
    for (const l of F.lids) l.visible = sulk || drowsy;
    F.oh.visible = curious;
    for (const e of F.eyes) {
      e.visible = open && !smile; e.scale.setScalar(curious ? 1.14 : 1);
      e.children[1].visible = e.children[2].visible = !sulk && !drowsy; // 原本的大高光收起來
    }
    // 腮紅：開心變大變明顯
    const bs = 1 + rosy * 0.3;
    for (const b of F.blush.children) b.scale.set(1.1 * bs, 0.9 * bs, 1);
    F.closed.visible = !open && !smile;
    F.happy.visible = !!smile;
  }

  dispose() {
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material && !Array.from(matCache.values()).includes(o.material)) o.material.dispose();
    });
  }
}
