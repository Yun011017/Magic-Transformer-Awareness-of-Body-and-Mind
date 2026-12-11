// 圓滾滾的夥伴角色，美術風格跟「貝貝」一致：
// 一顆亮面圓球當頭＋身體、圓錐耳朵、亮晶晶的大眼睛、粉紅腮紅、額頭寶石。
// 六隻角色共用同一副骨架，只換顏色、花紋、頭套與尾巴（設定在 characters/index.js）。
//
// 表情與動作（依參考圖的 CALM／HAPPY／COMFORT 三列）：
//   calm    平穩：大部分時間閉眼微笑，偶爾睜眼看你
//   alert   有變化：睜大眼睛、東張西望
//   comfort 變化明顯：皺眉、耳朵下垂 → 手放胸口 → 閉眼放鬆
//   happy   開心：^^ 眼、張嘴、跳起來揮手（點牠、完成基準或情境時）
//   sleep   沒放手指：閉眼、慢慢呼吸

import * as THREE from 'three';

const Z = new THREE.Vector3(0, 0, 1);
const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));

// 貝貝的材質：柔和亮面，身體會微微透出寶石的光
export function gloss(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, ...extra });
}

// 依照每個頂點的方向（單位向量 n）上色，用來畫花紋；取周圍幾個點平均讓邊緣柔順
const JIT = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
export function paintedSphere(paint, w = 96, h = 72) {
  const g = new THREE.SphereGeometry(1, w, h);
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const n = new THREE.Vector3(), q = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const c = new THREE.Color();
  const e = 0.045;
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i).normalize();
    u.set(-n.z, 0, n.x);
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(n, u);
    let rr = 0, gg = 0, bb = 0;
    for (const [a, b] of JIT) {
      q.copy(n).addScaledVector(u, a * e).addScaledVector(v, b * e).normalize();
      c.set(paint(q));
      rr += c.r; gg += c.g; bb += c.b;
    }
    cols[i * 3] = rr / JIT.length; cols[i * 3 + 1] = gg / JIT.length; cols[i * 3 + 2] = bb / JIT.length;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

// 橢球表面：給 (x, y) 算出表面上的點與法線（座標相對於球心）
export class Surface {
  constructor(center, radii) { this.c = center; this.r = radii; }
  local(x, y) {
    const { r } = this;
    const k = Math.max(0, 1 - (x / r.x) ** 2 - (y / r.y) ** 2);
    return new THREE.Vector3(x, y, r.z * Math.sqrt(k));
  }
  normal(x, y) {
    const p = this.local(x, y), { r } = this;
    return new THREE.Vector3(p.x / r.x ** 2, p.y / r.y ** 2, p.z / r.z ** 2).normalize();
  }
  point(x, y, lift = 0) { return this.local(x, y).addScaledVector(this.normal(x, y), lift).add(this.c); }
}

// 貼著臉的細線（閉眼、嘴巴、眉毛）
function faceLine(surf, pts2d, color, radius = 0.012) {
  const pts = pts2d.map(([x, y]) => surf.point(x, y, 0.004));
  const curve = new THREE.CatmullRomCurve3(pts);
  const m = new THREE.MeshBasicMaterial({ color });
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 8, false), m));
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), m);
    cap.position.copy(p);
    grp.add(cap);
  }
  return grp;
}

// 貼在臉上的扁圓（腮紅、斑點、鼻子）
export function facePatch(surf, x, y, geo, mat, scale = [1, 1, 0.4], lift = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(surf.point(x, y, lift));
  m.quaternion.setFromUnitVectors(Z, surf.normal(x, y));
  m.scale.set(...scale);
  return m;
}

export class Chibi {
  constructor(spec) {
    this.spec = spec;
    this.id = spec.id;
    this.name = spec.name;
    this.lines = spec.lines;
    this.group = new THREE.Group();
    this.p = { eye: 1, happyEye: 0, mouth: 0, brow: 0, droop: 0, wave: 0, chest: 0, jump: 0, nod: 0, tilt: 0, look: 0, breath: 0 };
    this.build();
  }

  build() {
    const s = this.spec;
    const C = s.colors;
    const root = (this.root = new THREE.Group());
    this.group.add(root);
    const body = (this.body = new THREE.Group());
    root.add(body);

    // ---------- 身體：一顆圓球（跟貝貝一樣） ----------
    const BC = new THREE.Vector3(0, 0.56, 0);
    const BR = new THREE.Vector3(0.56, 0.52, 0.52);
    this.BC = BC; this.BR = BR;
    this.bodyMat = gloss('#ffffff', { vertexColors: true, emissive: '#6fe3d4', emissiveIntensity: 0.04 * (s.glow ?? 1) });
    const ball = new THREE.Mesh(paintedSphere((n) => s.paint(n, C)), this.bodyMat);
    ball.position.copy(BC);
    ball.scale.copy(BR);
    body.add(ball);
    this.surf = new Surface(BC, BR);

    // 小腳
    const footMat = gloss(C.foot ?? C.base);
    for (const sx of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 20), footMat);
      foot.position.set(0.22 * sx, 0.07, 0.3);
      foot.scale.set(1, 0.6, 1.15);
      body.add(foot);
    }

    // 小手（揮手、放胸口時會移動）
    this.paws = [];
    const pawMat = gloss(C.paw ?? C.foot ?? C.base);
    for (const sx of [-1, 1]) {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.105, 28, 18), pawMat);
      paw.scale.set(1, 0.85, 1);
      paw.userData.rest = new THREE.Vector3(0.43 * sx, 0.33, 0.3);
      paw.position.copy(paw.userData.rest);
      body.add(paw);
      this.paws.push(paw);
    }

    // 尾巴
    this.tail = new THREE.Group();
    body.add(this.tail);
    if (s.tail === 'curl') {
      this.tail.position.set(0.05, 0.42, -0.5);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.065, 16, 40), gloss(C.tailIn ?? '#fbf1e4'));
      this.tail.add(ring);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), gloss(C.tail ?? C.base));
      core.scale.set(1, 1, 0.7);
      this.tail.add(core);
    } else {
      this.tail.position.set(0.18, 0.22, -0.42);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.12, 0.06, -0.12), new THREE.Vector3(0.2, 0.22, -0.14), new THREE.Vector3(0.16, 0.38, -0.08),
      ]);
      const m = gloss(C.tail ?? C.base);
      this.tail.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.055, 14, false), m));
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), m);
      tip.position.copy(curve.getPoint(1));
      this.tail.add(tip);
    }

    // ---------- 耳朵（貝貝的圓錐耳） ----------
    this.ears = [];
    this.topDeco = new THREE.Group(); // 頭頂裝飾（草莓葉、瓜蒂），戴帽子時會藏起來
    body.add(this.topDeco);
    if (s.ears !== false) {
      const outer = gloss(C.ear ?? C.base);
      const inner = gloss(C.earIn ?? '#f7a8c4');
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(0.27 * sx, BC.y + 0.36, -0.02);
        pivot.rotation.z = -0.42 * sx;
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 32), outer);
        ear.position.y = 0.14;
        ear.scale.z = 0.78;
        pivot.add(ear);
        const earIn = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 28), inner);
        earIn.position.set(0, 0.1, 0.07);
        earIn.scale.z = 0.45;
        pivot.add(earIn);
        pivot.userData.sx = sx;
        pivot.userData.baseZ = pivot.rotation.z;
        body.add(pivot);
        this.ears.push(pivot);
      }
    }

    if (s.hood) this.buildHood(C);

    // ---------- 寶石（同貝貝，對應實體的 WS2812B 寶石燈） ----------
    this.gemMat = new THREE.MeshStandardMaterial({
      color: '#6fe3d4', emissive: '#6fe3d4', emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.4, flatShading: true,
    });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(s.hood ? 0.07 : 0.075, 0), this.gemMat);
    if (s.hood) {
      this.gem.position.copy(this.surf.point(0, -0.36, 0.05)); // 頭套角色：掛在胸前
    } else {
      this.gem.position.copy(this.surf.point(0, 0.33, 0.02)); // 額頭
      this.gem.quaternion.setFromUnitVectors(Z, this.surf.normal(0, 0.33));
    }
    this.gem.scale.set(1, 1.3, 0.6);
    body.add(this.gem);

    this.buildFace(C);
    if (s.extras) s.extras(this.face, this.surf, (c) => gloss(c), facePatch, this);

    // 配飾掛在身體上，跟著彈跳
    this.accHolder = new THREE.Group();
    body.add(this.accHolder);
    this.accAnchor = { C: BC, R: BR, surf: this.surf, eyeX: 0.19, eyeY: 0.06 };
  }

  buildHood(C) {
    const s = this.spec;
    const BC = this.BC, F = this.surf;
    // 臉的開口圓邊
    const pts = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      pts.push(F.point(Math.sin(a) * s.face.rx * this.BR.x, (s.face.cy + Math.cos(a) * s.face.ry) * this.BR.y, 0));
    }
    this.body.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 128, 0.042, 12, true), gloss(C.hood)));

    if (s.hood === 'strawberry') {
      const seedMat = gloss(C.seed, { roughness: 0.3 });
      const seedGeo = new THREE.SphereGeometry(0.02, 10, 8);
      let k = 0;
      for (let lat = -0.2; lat <= 0.95; lat += 0.2) {
        for (let lon = 0; lon < Math.PI * 2; lon += 0.42) {
          const a = lon + (k++ % 2) * 0.21;
          const n = new THREE.Vector3(Math.sin(a) * Math.cos(lat), Math.sin(lat), Math.cos(a) * Math.cos(lat));
          if (s.isFace(n, 0.12)) continue;
          const seed = new THREE.Mesh(seedGeo, seedMat);
          seed.position.set(n.x * this.BR.x, n.y * this.BR.y, n.z * this.BR.z).add(BC);
          seed.quaternion.setFromUnitVectors(Z, n);
          seed.scale.set(0.75, 1.25, 0.5);
          this.body.add(seed);
        }
      }
      const leafMat = gloss(C.leaf);
      const top = new THREE.Vector3(0, BC.y + this.BR.y - 0.03, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 12), leafMat);
        leaf.position.copy(top).add(new THREE.Vector3(Math.sin(a) * 0.1, 0.02, Math.cos(a) * 0.1));
        leaf.lookAt(leaf.position.clone().add(new THREE.Vector3(Math.sin(a), 0.4, Math.cos(a))));
        leaf.scale.set(0.55, 0.25, 1.3);
        this.topDeco.add(leaf);
      }
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.1, 12), leafMat);
      stem.position.copy(top).add(new THREE.Vector3(0, 0.07, 0));
      this.topDeco.add(stem);
    } else if (s.hood === 'melon') {
      const stemMat = gloss(C.stem);
      const top = new THREE.Vector3(0, BC.y + this.BR.y - 0.02, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.16, 14), stemMat);
      stem.position.copy(top).add(new THREE.Vector3(0, 0.07, 0));
      this.topDeco.add(stem);
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.18, 6, 12), stemMat);
      bar.rotation.z = Math.PI / 2 + 0.08;
      bar.position.copy(top).add(new THREE.Vector3(0, 0.16, 0));
      this.topDeco.add(bar);
    }
    // 脖子的花瓣領
    if (C.collar) {
      const m = gloss(C.collar);
      for (let i = 0; i < 7; i++) {
        const x = (i / 6 - 0.5) * 0.8;
        const y = -0.27 - Math.abs(x) * 0.1;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12), m);
        leaf.position.copy(F.point(x, y, 0.025));
        leaf.quaternion.setFromUnitVectors(Z, F.normal(x, y));
        leaf.scale.set(1.05, 0.72, 0.32);
        this.body.add(leaf);
      }
    }
  }

  buildFace(C) {
    const s = this.spec;
    const F = this.surf;
    const f = (this.face = new THREE.Group());
    this.body.add(f);
    const ex = 0.19, ey = 0.06;
    const ink = C.ink ?? '#241a3a';

    // 睜開的眼睛（貝貝的亮面大眼）
    this.eyesOpen = [];
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#241a3a', roughness: 0.2 });
    const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.copy(F.point(ex * sx, ey, -0.03));
      eye.quaternion.setFromUnitVectors(Z, F.normal(ex * sx, ey));
      if (s.eye === 'green') {
        eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.092, 28, 18), new THREE.MeshStandardMaterial({ color: '#a8e23c', roughness: 0.2, emissive: '#3c5c00', emissiveIntensity: 0.35 })));
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), eyeMat);
        pupil.position.z = 0.045;
        eye.add(pupil);
      } else {
        eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.082, 28, 18), eyeMat));
      }
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 8), shineMat);
      shine.position.set(0.024, 0.03, 0.07);
      eye.add(shine);
      const shine2 = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), shineMat);
      shine2.position.set(-0.025, -0.025, 0.075);
      eye.add(shine2);
      f.add(eye);
      this.eyesOpen.push(eye);
    }

    // 閉眼（︶）、開心眼（^）
    const w = 0.06;
    this.eyesClosed = new THREE.Group();
    this.eyesHappy = new THREE.Group();
    for (const sx of [-1, 1]) {
      const x = ex * sx;
      this.eyesClosed.add(faceLine(F, [[x - w, ey + 0.012], [x, ey - 0.02], [x + w, ey + 0.012]], ink));
      this.eyesHappy.add(faceLine(F, [[x - w, ey - 0.02], [x, ey + 0.03], [x + w, ey - 0.02]], ink));
    }
    f.add(this.eyesClosed, this.eyesHappy);

    // 擔心的眉毛（COMFORT）
    this.brows = new THREE.Group();
    for (const sx of [-1, 1]) {
      const x = ex * sx;
      this.brows.add(faceLine(F, [[x + 0.065 * sx, ey + 0.115], [x - 0.04 * sx, ey + 0.145]], ink, 0.01));
    }
    f.add(this.brows);

    // 鼻子與嘴巴 ω
    const ny = ey - 0.075;
    if (s.nose) f.add(facePatch(F, 0, ny, new THREE.SphereGeometry(0.035, 16, 12), gloss(s.nose, { roughness: 0.25 }), [1.2, 0.8, 0.7]));
    const my = ny - (s.nose ? 0.035 : 0.0);
    const mw = 0.042;
    this.mouthClosed = new THREE.Group();
    this.mouthClosed.add(faceLine(F, [[0, my + 0.004], [-mw * 0.5, my - 0.026], [-mw, my - 0.004]], ink, 0.009));
    this.mouthClosed.add(faceLine(F, [[0, my + 0.004], [mw * 0.5, my - 0.026], [mw, my - 0.004]], ink, 0.009));
    f.add(this.mouthClosed);
    this.mouthOpen = new THREE.Group();
    this.mouthOpen.add(facePatch(F, 0, my - 0.03, new THREE.SphereGeometry(0.042, 20, 14), gloss('#7a2b44', { roughness: 0.5 }), [1, 0.85, 0.3]));
    this.mouthOpen.add(facePatch(F, 0, my - 0.048, new THREE.SphereGeometry(0.026, 16, 12), gloss('#ff8fae'), [1, 0.7, 0.3], 0.008));
    f.add(this.mouthOpen);
    if (s.tongue) {
      this.tongue = new THREE.Group();
      this.tongue.add(this.mouthClosed.clone());
      this.tongue.add(facePatch(F, 0, my - 0.045, new THREE.SphereGeometry(0.03, 16, 12), gloss('#ff8fae'), [1, 1.25, 0.45], 0.01));
      f.add(this.tongue);
    }

    // 腮紅（貝貝的粉紅圓）
    if (s.blush !== false) {
      const blush = new THREE.MeshBasicMaterial({ color: '#ff9fcf', transparent: true, opacity: 0.6 });
      for (const sx of [-1, 1]) f.add(facePatch(F, 0.32 * sx, ey - 0.12, new THREE.CircleGeometry(0.068, 28), blush, [1.1, 0.95, 1], 0.006));
    }

    // 鬍鬚
    if (s.whisker) {
      const wm = new THREE.MeshBasicMaterial({ color: s.whisker });
      for (const sx of [-1, 1]) {
        for (const [dy, ang] of [[-0.03, 0.1], [-0.09, -0.12]]) {
          const wh = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.12, 4, 6), wm);
          wh.position.copy(F.point(0.44 * sx, ey + dy, 0.02)).add(new THREE.Vector3(0.05 * sx, 0, 0));
          wh.rotation.z = Math.PI / 2 + ang * sx;
          f.add(wh);
        }
      }
    }
  }

  setAccessory(acc) {
    this.accHolder.clear();
    for (const e of this.ears) e.visible = true;
    this.topDeco.visible = true;
    if (!acc || !acc.build) return;
    this.accHolder.add(acc.build(this.accAnchor));
    if (acc.hat) this.topDeco.visible = false;
    if (acc.hidesEars) for (const e of this.ears) e.visible = false;
  }

  // ---------- 動畫 ----------
  // ctx: { t, dt, I, beat, bpm, active, mood, moodT, scenario }
  update(ctx) {
    const { t, dt, beat, bpm, mood, moodT, scenario } = ctx;
    const p = this.p;
    const T = { eye: 1, happyEye: 0, mouth: 0, brow: 0, droop: 0, wave: 0, chest: 0, jump: 0, nod: 0, tilt: 0, look: 0, breath: 0 };
    const blink = (t % 3.7) < 0.13;

    if (mood === 'happy') {
      T.happyEye = 1; T.mouth = 1; T.eye = 0;
      T.jump = moodT < 1.5 ? Math.max(0, Math.sin(Math.PI * ((moodT / 0.75) % 1))) * 0.22 : 0;
      T.wave = moodT < 2.2 ? 1 : 0;
      T.tilt = 0.1 * Math.sin(t * 5);
    } else if (mood === 'comfort') {
      const c = moodT % 7.5;
      if (c < 2.6) { T.brow = 1; T.droop = 1; T.nod = 0.5; T.eye = blink ? 0.1 : 0.85; }
      else if (c < 5.2) { T.brow = 0.5; T.droop = 0.4; T.chest = 1; T.nod = 0.2; }
      else { T.eye = 0; T.chest = 0.5; T.nod = 0.25; }
    } else if (mood === 'alert') {
      T.eye = blink ? 0.08 : 1.1;
      T.look = Math.sin(t * 0.8) * 0.3;
      T.tilt = Math.sin(t * 0.5) * 0.08;
    } else if (mood === 'sleep') {
      T.eye = 0; T.nod = 0.6; T.droop = 0.25;
    } else {
      const c = t % 8;
      T.eye = c > 4.5 && c < 6.3 ? (blink ? 0.1 : 1) : 0;
      T.look = Math.sin(t * 0.35) * 0.12;
    }

    // 情境探索的專屬動作
    if (scenario === 'breath' && mood !== 'happy') {
      const c = t % 12; // 吸 4 秒、停 2 秒、吐 6 秒
      T.breath = c < 4 ? c / 4 : c < 6 ? 1 : 1 - (c - 6) / 6;
      T.eye = 0; T.brow = 0; T.chest = 1; T.nod = 0.1 - T.breath * 0.25;
    } else if (scenario === 'math' && mood !== 'happy') {
      T.tilt = 0.22; T.look = 0.18; T.eye = blink ? 0.1 : 1;
    } else if (scenario === 'music' && mood !== 'happy') {
      T.tilt = Math.sin(t * (bpm / 60) * Math.PI) * 0.14; T.eye = 0;
    } else if (scenario === 'happy' && mood !== 'comfort') {
      T.happyEye = 1; T.eye = 0; T.mouth = 0.6;
    }

    for (const key in T) p[key] = damp(p[key], T[key], key === 'jump' ? 18 : 7, dt);

    const showOpen = p.eye > 0.18 && p.happyEye < 0.5;
    for (const e of this.eyesOpen) { e.visible = showOpen; e.scale.set(1, Math.max(0.1, p.eye), 1); }
    this.eyesClosed.visible = !showOpen && p.happyEye < 0.5;
    this.eyesHappy.visible = p.happyEye >= 0.5;
    this.brows.visible = p.brow > 0.15;
    this.mouthOpen.visible = p.mouth > 0.5;
    this.mouthClosed.visible = !this.mouthOpen.visible && !this.tongue;
    if (this.tongue) this.tongue.visible = !this.mouthOpen.visible;

    for (const ear of this.ears) {
      const sx = ear.userData.sx;
      ear.rotation.z = ear.userData.baseZ - p.droop * 0.7 * sx;
      ear.rotation.x = -p.droop * 0.3;
    }

    // 手：左手揮手、右手放胸口
    const [L, R] = this.paws;
    L.position.copy(L.userData.rest).lerp(new THREE.Vector3(-0.6, 0.78 + Math.sin(t * 14) * 0.05, 0.22), p.wave);
    R.position.copy(R.userData.rest).lerp(new THREE.Vector3(0.1, 0.36, 0.5), p.chest);

    // 整顆身體點頭、歪頭、轉頭
    this.body.rotation.set(p.nod * 0.16, p.look, p.tilt);

    const wagSpeed = (bpm / 60) * (mood === 'happy' ? 3 : mood === 'alert' ? 1.6 : 0.8);
    if (this.spec.tail === 'curl') this.tail.rotation.z = Math.sin(t * wagSpeed * Math.PI) * 0.18;
    else this.tail.rotation.y = Math.sin(t * wagSpeed * Math.PI) * 0.35;

    // 心跳彈跳（同貝貝：壓扁再彈回）、呼吸、跳躍
    const sq = 1 + beat * 0.08 + p.breath * 0.05;
    this.root.scale.set(sq, 1 - beat * 0.08 + p.breath * 0.03, sq);
    this.root.position.y = p.jump + Math.sin(t * (bpm / 60) * Math.PI) * 0.012;
  }

  setGlow(color, beat) {
    this.gemMat.color.copy(color);
    this.gemMat.emissive.copy(color);
    this.gemMat.emissiveIntensity = 0.5 + beat * 2.2;
    if (this.spec.hood) this.gem.rotation.y += 0.03;
    this.bodyMat.emissive.copy(color);
    this.bodyMat.emissiveIntensity = (0.04 + beat * 0.18) * (this.spec.glow ?? 1);
  }

  get jumpHeight() { return this.p.jump; }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }
}
