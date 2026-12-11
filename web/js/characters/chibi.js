// Q 版坐姿小動物（貓、柴犬），全部用 three.js 基本幾何體畫出來。
// 六隻角色共用同一副骨架，只換顏色、花紋、頭套與尾巴（見 characters/index.js 的設定）。
//
// 表情與動作（依參考圖的 CALM／HAPPY／COMFORT 三列）：
//   calm    平穩：大部分時間閉眼微笑，偶爾睜眼看你
//   alert   有變化：睜大眼睛、耳朵豎起、東張西望
//   comfort 變化明顯：皺眉、耳朵下垂 → 手放胸口 → 閉眼放鬆（陪你一起平復）
//   happy   開心：^^ 眼、張嘴、跳起來揮手（點牠、完成基準或情境時）
//   sleep   沒放手指：閉眼、慢慢呼吸

import * as THREE from 'three';

const Z = new THREE.Vector3(0, 0, 1);
const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));

function clay(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...extra });
}

// 依照每個頂點的方向（單位向量 n）上色，用來畫頭上的花紋
// 每個頂點取周圍 9 個點平均，讓花紋邊緣柔順、不會有鋸齒
const JIT = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
function paintedSphere(r, paint, w = 96, h = 72) {
  const g = new THREE.SphereGeometry(r, w, h);
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const n = new THREE.Vector3(), q = new THREE.Vector3();
  const u = new THREE.Vector3(), v = new THREE.Vector3();
  const c = new THREE.Color();
  const e = 0.035;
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

// 橢球表面：給 (x, y) 算出表面上的點與法線
class Surface {
  constructor(center, radii) { this.c = center; this.r = radii; }
  point(x, y, lift = 0) {
    const { r } = this;
    const k = Math.max(0, 1 - (x / r.x) ** 2 - (y / r.y) ** 2);
    const p = new THREE.Vector3(x, y, r.z * Math.sqrt(k));
    const n = this.normalAt(p);
    return p.addScaledVector(n, lift).add(this.c);
  }
  normalAt(p) {
    const { r } = this;
    return new THREE.Vector3(p.x / r.x ** 2, p.y / r.y ** 2, p.z / r.z ** 2).normalize();
  }
  normal(x, y) { return this.normalAt(this.point(x, y).sub(this.c)); }
}

// 貼著臉的細線（閉眼、嘴巴、眉毛）
function faceLine(surf, pts2d, color = '#2a1d22', radius = 0.011) {
  const pts = pts2d.map(([x, y]) => surf.point(x, y, 0.004));
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, 24, radius, 8, false);
  const grp = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color });
  grp.add(new THREE.Mesh(g, m));
  // 兩端加圓頭
  for (const p of [pts[0], pts[pts.length - 1]]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), m);
    cap.position.copy(p);
    grp.add(cap);
  }
  return grp;
}

// 貼在臉上的扁圓（腮紅、眼睛）
function facePatch(surf, x, y, geo, mat, scale = [1, 1, 0.4], lift = 0) {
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
    this.mats = [];
    this.build();
  }

  mat(color, extra) { const m = clay(color, extra); this.mats.push(m); return m; }

  build() {
    const s = this.spec;
    const C = s.colors;
    const root = (this.root = new THREE.Group());
    this.group.add(root);

    // ---------- 身體 ----------
    const body = (this.body = new THREE.Group());
    root.add(body);
    const bodyMat = this.mat('#ffffff', { vertexColors: true });
    this.bodyMat = bodyMat;
    const torso = new THREE.Mesh(paintedSphere(0.36, (n) => s.paintBody(n, C)), bodyMat);
    torso.position.set(0, 0.36, 0);
    torso.scale.set(1, 1.05, 0.95);
    body.add(torso);

    // 後腿（坐姿的大腿）與後腳掌
    const legMat = this.mat(C.hip ?? C.body);
    const pawMat = this.mat(C.paw ?? C.body);
    for (const sx of [-1, 1]) {
      const hip = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 24), legMat);
      hip.position.set(0.24 * sx, 0.14, 0.02);
      hip.scale.set(0.8, 0.78, 1.15);
      body.add(hip);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), pawMat);
      foot.position.set(0.28 * sx, 0.045, 0.2);
      foot.scale.set(0.95, 0.6, 1.25);
      body.add(foot);
    }

    // 前腳：以肩膀為軸，可以揮手、把手放胸口
    this.arms = [];
    const armMat = this.mat(C.arm ?? C.body);
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.12 * sx, 0.44, 0.17);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.22, 8, 16), armMat);
      arm.position.set(0, -0.19, 0.02);
      pivot.add(arm);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.08, 24, 16), pawMat);
      paw.position.set(0, -0.34, 0.05);
      paw.scale.set(1, 0.72, 1.2);
      pivot.add(paw);
      // 腳趾的小凹線
      for (const tx of [-0.025, 0.025]) {
        const toe = faceLineSimple(new THREE.Vector3(tx, -0.33, 0.145), new THREE.Vector3(tx, -0.37, 0.135), C.toe ?? '#c9b6a6');
        pivot.add(toe);
      }
      body.add(pivot);
      this.arms.push(pivot);
    }

    // 尾巴
    this.tail = new THREE.Group();
    this.tail.position.set(0.12, 0.12, -0.28);
    body.add(this.tail);
    if (s.tail === 'curl') this.buildCurlTail(C);
    else this.buildTail(C);

    // ---------- 項圈與寶石（對應實體裝置的 WS2812B 寶石燈） ----------
    if (s.collar === 'petals') this.buildPetalCollar(C);
    else {
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 10, 48), this.mat(C.ribbon ?? '#ff9fc6'));
      ribbon.rotation.x = Math.PI / 2 - 0.12;
      ribbon.position.set(0, 0.64, 0.02);
      body.add(ribbon);
    }
    this.gemMat = new THREE.MeshStandardMaterial({
      color: '#6fe3d4', emissive: '#6fe3d4', emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.3, flatShading: true,
    });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), this.gemMat);
    this.gem.position.set(0, 0.56, 0.31);
    this.gem.scale.set(1, 1.3, 0.6);
    body.add(this.gem);

    // ---------- 頭 ----------
    const head = (this.head = new THREE.Group());
    head.position.set(0, 0.62, 0);
    body.add(head);
    const R = new THREE.Vector3(0.52, 0.45, 0.47);
    const HC = new THREE.Vector3(0, 0.36, 0);
    this.headR = R;

    if (s.hood) this.buildHood(HC, R, C);
    else {
      const headMesh = new THREE.Mesh(paintedSphere(1, (n) => s.paintHead(n, C)), this.mat('#ffffff', { vertexColors: true }));
      headMesh.position.copy(HC);
      headMesh.scale.copy(R);
      head.add(headMesh);
      this.faceSurf = new Surface(HC, R);
      this.buildEars(HC, R, C.ear ?? C.head, C.earIn ?? '#f4a9b8', head);
    }
    this.buildFace(C);
  }

  buildTail(C) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.14, 0.02, -0.12), new THREE.Vector3(0.26, 0.16, -0.12),
      new THREE.Vector3(0.28, 0.36, -0.06), new THREE.Vector3(0.2, 0.48, -0.02),
    ]);
    const m = this.mat(C.tail ?? C.body);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.058, 14, false), m);
    this.tail.add(tube);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), m);
    tip.position.copy(curve.getPoint(1));
    this.tail.add(tip);
  }

  buildCurlTail(C) {
    // 柴犬捲尾巴：甜甜圈 + 中心螺旋
    this.tail.position.set(0, 0.34, -0.3);
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.075, 16, 40), this.mat(C.tailIn ?? '#f6ead8'));
    outer.scale.set(1, 1, 0.8);
    this.tail.add(outer);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), this.mat(C.tail ?? C.body));
    inner.scale.set(1, 1, 0.75);
    inner.position.z = -0.03;
    this.tail.add(inner);
    this.tail.rotation.y = Math.PI;
  }

  buildPetalCollar(C) {
    const m = this.mat(C.collar);
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * Math.PI * 1.25; // 只做前半圈
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 12), m);
      leaf.position.set(Math.sin(a) * 0.24, 0.62, Math.cos(a) * 0.22);
      leaf.rotation.y = a;
      leaf.rotation.x = 0.5;
      leaf.scale.set(1.1, 0.35, 0.9);
      this.body.add(leaf);
    }
  }

  buildEars(HC, R, outerColor, innerColor, parent, scale = 1) {
    this.ears = [];
    const outer = this.mat(outerColor);
    const inner = this.mat(innerColor);
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.copy(HC).add(new THREE.Vector3(0.29 * sx * scale, 0.3 * scale, -0.02));
      pivot.rotation.z = -0.38 * sx;
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.32 * scale, 28), outer);
      ear.position.y = 0.11 * scale;
      ear.scale.z = 0.62;
      pivot.add(ear);
      const earIn = new THREE.Mesh(new THREE.ConeGeometry(0.095 * scale, 0.22 * scale, 24), inner);
      earIn.position.set(0, 0.09 * scale, 0.045 * scale);
      earIn.scale.z = 0.4;
      pivot.add(earIn);
      pivot.userData.sx = sx;
      pivot.userData.baseZ = pivot.rotation.z;
      parent.add(pivot);
      this.ears.push(pivot);
    }
  }

  buildHood(HC, R, C) {
    const s = this.spec;
    const hoodR = R.clone().multiplyScalar(1.1);
    const hood = new THREE.Mesh(paintedSphere(1, (n) => s.paintHood(n, C)), this.mat('#ffffff', { vertexColors: true }));
    hood.position.copy(HC);
    hood.scale.copy(hoodR);
    this.head.add(hood);

    // 從頭套開口露出的臉
    const FC = HC.clone().add(new THREE.Vector3(0, -0.06, 0.3));
    const FR = new THREE.Vector3(0.37, 0.31, 0.25);
    const face = new THREE.Mesh(paintedSphere(1, (n) => s.paintFace(n, C)), this.mat('#ffffff', { vertexColors: true }));
    face.position.copy(FC);
    face.scale.copy(FR);
    this.head.add(face);
    this.faceSurf = new Surface(FC, FR);

    // 頭套開口的圓邊
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 14, 56), this.mat(C.hood));
    rim.position.copy(FC).add(new THREE.Vector3(0, 0.0, 0.07));
    rim.scale.set(1.04, 0.9, 1);
    this.head.add(rim);

    if (s.hood === 'strawberry') {
      this.buildEars(HC, hoodR, C.hood, C.earIn ?? '#f6c6c6', this.head, 1.05);
      // 草莓籽
      const seedMat = this.mat(C.seed);
      const seedGeo = new THREE.SphereGeometry(0.022, 10, 8);
      const surf = new Surface(HC, hoodR);
      let k = 0;
      for (let lat = -0.55; lat <= 0.75; lat += 0.21) {
        for (let lon = 0; lon < Math.PI * 2; lon += 0.42) {
          const a = lon + (k++ % 2) * 0.21;
          const n = new THREE.Vector3(Math.sin(a) * Math.cos(lat), Math.sin(lat), Math.cos(a) * Math.cos(lat));
          if (n.z > 0.45 && n.y < 0.45) continue; // 臉的位置不放
          const p = new THREE.Vector3(n.x * hoodR.x, n.y * hoodR.y, n.z * hoodR.z);
          const seed = new THREE.Mesh(seedGeo, seedMat);
          seed.position.copy(p).add(HC);
          seed.quaternion.setFromUnitVectors(Z, surf.normalAt(p));
          seed.scale.set(0.7, 1.2, 0.5);
          this.head.add(seed);
        }
      }
      // 頂端葉子
      const leafMat = this.mat(C.leaf);
      const top = HC.clone().add(new THREE.Vector3(0, hoodR.y - 0.02, 0));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 6, 12), leafMat);
        leaf.position.copy(top).add(new THREE.Vector3(Math.sin(a) * 0.09, 0.03, Math.cos(a) * 0.09));
        leaf.rotation.set(Math.cos(a) * 1.15, 0, -Math.sin(a) * 1.15);
        leaf.scale.set(1, 1, 0.55);
        this.head.add(leaf);
      }
      const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.06, 6, 10), leafMat);
      stem.position.copy(top).add(new THREE.Vector3(0, 0.08, 0));
      this.head.add(stem);
    } else if (s.hood === 'melon') {
      this.ears = [];
      // 頂端 T 字形瓜蒂
      const stemMat = this.mat(C.stem);
      const top = HC.clone().add(new THREE.Vector3(0, hoodR.y - 0.02, 0));
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.18, 14), stemMat);
      stem.position.copy(top).add(new THREE.Vector3(0, 0.08, 0));
      this.head.add(stem);
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 6, 12), stemMat);
      bar.rotation.z = Math.PI / 2 + 0.08;
      bar.position.copy(top).add(new THREE.Vector3(0, 0.18, 0));
      this.head.add(bar);
    }
  }

  buildFace(C) {
    const s = this.spec;
    const F = this.faceSurf;
    const f = (this.face = new THREE.Group());
    this.head.add(f);
    const k = s.hood ? 0.72 : 1; // 頭套角色臉比較小
    const ex = 0.19 * k, ey = (s.hood ? -0.0 : -0.01);
    const ink = C.ink ?? '#2a1d22';

    // 睜開的眼睛
    this.eyesOpen = [];
    const black = new THREE.MeshStandardMaterial({ color: '#1d1418', roughness: 0.25 });
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      const x = ex * sx;
      eye.position.copy(F.point(x, ey, 0));
      eye.quaternion.setFromUnitVectors(Z, F.normal(x, ey));
      if (s.eye === 'green') {
        const iris = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), new THREE.MeshStandardMaterial({ color: '#a6e03a', roughness: 0.3, emissive: '#3c5c00', emissiveIntensity: 0.3 }));
        iris.scale.set(1, 1.05, 0.35);
        eye.add(iris);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), black);
        pupil.position.z = 0.02;
        pupil.scale.set(1, 1.1, 0.4);
        eye.add(pupil);
      } else {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.058 * (s.hood ? 0.92 : 1), 24, 16), black);
        ball.scale.set(1, 1.12, 0.45);
        eye.add(ball);
      }
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), white);
      shine.position.set(0.018 * sx, 0.024, 0.04);
      eye.add(shine);
      f.add(eye);
      this.eyesOpen.push(eye);
    }

    // 閉眼（︶）、開心眼（^）
    const w = 0.055 * (s.eye === 'green' ? 1.3 : 1);
    this.eyesClosed = new THREE.Group();
    this.eyesHappy = new THREE.Group();
    for (const sx of [-1, 1]) {
      const x = ex * sx;
      this.eyesClosed.add(faceLine(F, [[x - w, ey + 0.012], [x, ey - 0.018], [x + w, ey + 0.012]], ink));
      this.eyesHappy.add(faceLine(F, [[x - w, ey - 0.018], [x, ey + 0.026], [x + w, ey - 0.018]], ink));
    }
    f.add(this.eyesClosed, this.eyesHappy);

    // 擔心的眉毛（COMFORT）
    this.brows = new THREE.Group();
    for (const sx of [-1, 1]) {
      const x = ex * sx;
      this.brows.add(faceLine(F, [[x + 0.06 * sx, ey + 0.1], [x - 0.04 * sx, ey + 0.125]], ink, 0.009));
    }
    f.add(this.brows);

    // 鼻子
    const ny = ey - 0.075 * k - 0.01;
    const noseMat = new THREE.MeshStandardMaterial({ color: s.nose ?? '#2a1d22', roughness: 0.3 });
    const nose = facePatch(F, 0, ny, new THREE.SphereGeometry(s.nose ? 0.04 : 0.022, 16, 12), noseMat, s.nose ? [1.1, 0.75, 0.7] : [1.2, 0.8, 0.6]);
    f.add(nose);

    // 嘴巴 ω
    const my = ny - (s.nose ? 0.04 : 0.02);
    const mw = 0.05;
    this.mouthClosed = new THREE.Group();
    this.mouthClosed.add(faceLine(F, [[0, my + 0.005], [-mw * 0.5, my - 0.03], [-mw, my - 0.005]], ink, 0.009));
    this.mouthClosed.add(faceLine(F, [[0, my + 0.005], [mw * 0.5, my - 0.03], [mw, my - 0.005]], ink, 0.009));
    f.add(this.mouthClosed);
    // 張開的嘴（HAPPY）
    this.mouthOpen = new THREE.Group();
    this.mouthOpen.add(facePatch(F, 0, my - 0.03, new THREE.SphereGeometry(0.045, 20, 14), new THREE.MeshStandardMaterial({ color: '#7a2b34', roughness: 0.5 }), [1, 0.85, 0.3]));
    this.mouthOpen.add(facePatch(F, 0, my - 0.05, new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshStandardMaterial({ color: '#f07a8c', roughness: 0.5 }), [1, 0.7, 0.3], 0.008));
    f.add(this.mouthOpen);
    // 柴犬吐舌頭
    if (s.tongue) {
      this.tongue = facePatch(F, 0, my - 0.045, new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshStandardMaterial({ color: '#f07a8c', roughness: 0.45 }), [1, 1.25, 0.45], 0.01);
      f.add(this.tongue);
    }

    // 腮紅
    const blush = new THREE.MeshBasicMaterial({ color: '#ff9fb2', transparent: true, opacity: 0.75 });
    if (s.blush !== false) for (const sx of [-1, 1]) {
      f.add(facePatch(F, 0.3 * k * sx, ey - 0.1 * k, new THREE.CircleGeometry(0.055 * k, 24), blush, [1.15, 0.85, 1], 0.006));
    }

    // 鬍鬚
    if (s.whisker) {
      const wm = new THREE.MeshStandardMaterial({ color: s.whisker, roughness: 0.6 });
      for (const sx of [-1, 1]) {
        for (const [dy, ang] of [[-0.06, 0.12], [-0.12, -0.1]]) {
          const p = F.point(0.4 * sx, dy, -0.01);
          const wh = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.13, 4, 6), wm);
          wh.position.copy(p).add(new THREE.Vector3(0.06 * sx, 0, 0));
          wh.rotation.z = Math.PI / 2 + ang * sx;
          f.add(wh);
        }
      }
    }

    // 其他臉部小裝飾（柴犬的眉點、哈密瓜貓的額頭斑點…）
    if (s.extras) s.extras(f, F, (c) => this.mat(c), facePatch);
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
      const k = moodT / 0.75;
      T.jump = moodT < 1.5 ? Math.max(0, Math.sin(Math.PI * (k % 1))) * 0.22 : 0;
      T.wave = moodT < 2.2 ? 1 : 0;
      T.tilt = 0.12 * Math.sin(t * 5);
    } else if (mood === 'comfort') {
      const c = moodT % 7.5;
      if (c < 2.6) { T.brow = 1; T.droop = 1; T.nod = 0.6; T.eye = blink ? 0.1 : 0.85; }
      else if (c < 5.2) { T.brow = 0.5; T.droop = 0.4; T.chest = 1; T.eye = 1; T.nod = 0.2; }
      else { T.eye = 0; T.chest = 0.4; T.nod = 0.3; }
    } else if (mood === 'alert') {
      T.eye = blink ? 0.08 : 1.12;
      T.look = Math.sin(t * 0.8) * 0.35;
      T.tilt = Math.sin(t * 0.5) * 0.1;
    } else if (mood === 'sleep') {
      T.eye = 0; T.nod = 0.7; T.droop = 0.25;
    } else {
      // calm：閉眼 → 睜眼看你 → 再閉眼
      const c = t % 8;
      T.eye = c > 4.5 && c < 6.3 ? (blink ? 0.1 : 1) : 0;
      T.look = Math.sin(t * 0.35) * 0.12;
    }

    // 情境探索時的專屬動作
    if (scenario === 'breath' && mood !== 'happy') {
      // 吸 4 秒、停 2 秒、吐 6 秒
      const c = t % 12;
      T.breath = c < 4 ? c / 4 : c < 6 ? 1 : 1 - (c - 6) / 6;
      T.eye = 0; T.brow = 0; T.chest = 1; T.nod = 0.15 - T.breath * 0.3;
    } else if (scenario === 'math' && mood !== 'happy') {
      T.tilt = 0.28; T.look = 0.2; T.eye = blink ? 0.1 : 1;
    } else if (scenario === 'music' && mood !== 'happy') {
      T.tilt = Math.sin(t * (bpm / 60) * Math.PI) * 0.18;
      T.eye = 0; T.happyEye = 0;
    } else if (scenario === 'happy' && mood !== 'comfort') {
      T.happyEye = 1; T.eye = 0; T.mouth = 0.6;
    }

    for (const key in T) p[key] = damp(p[key], T[key], key === 'jump' ? 18 : 7, dt);

    // 眼睛
    const showOpen = p.eye > 0.18 && p.happyEye < 0.5;
    for (const e of this.eyesOpen) { e.visible = showOpen; e.scale.set(1, Math.max(0.1, p.eye), 1); }
    this.eyesClosed.visible = !showOpen && p.happyEye < 0.5;
    this.eyesHappy.visible = p.happyEye >= 0.5;
    this.brows.visible = p.brow > 0.15;
    this.mouthOpen.visible = p.mouth > 0.5;
    this.mouthClosed.visible = !this.mouthOpen.visible;
    if (this.tongue) this.tongue.visible = !this.mouthOpen.visible;

    // 耳朵下垂
    for (const ear of this.ears || []) {
      const sx = ear.userData.sx;
      ear.rotation.z = ear.userData.baseZ - p.droop * 0.75 * sx;
      ear.rotation.x = -p.droop * 0.35;
    }

    // 手：左手揮手、右手放胸口
    const [L, Rr] = this.arms;
    L.rotation.x = -p.wave * 2.5;
    L.rotation.z = -p.wave * (0.25 + 0.35 * Math.sin(t * 14));
    Rr.rotation.x = -p.chest * 1.25;
    Rr.rotation.z = p.chest * 0.55;

    // 頭
    this.head.rotation.x = p.nod * 0.22;
    this.head.rotation.z = p.tilt;
    this.head.rotation.y = p.look;

    // 尾巴擺動：心率越快擺越快
    const wagSpeed = (bpm / 60) * (mood === 'happy' ? 3 : mood === 'alert' ? 1.6 : 0.8);
    if (this.spec.tail === 'curl') this.tail.rotation.z = Math.sin(t * wagSpeed * Math.PI) * 0.15;
    else this.tail.rotation.y = Math.sin(t * wagSpeed * Math.PI) * 0.35;

    // 呼吸、心跳彈跳、跳躍
    const idle = Math.sin(t * (bpm / 60) * Math.PI) * 0.012;
    const sq = 1 + beat * 0.07 + p.breath * 0.06;
    this.body.scale.set(sq, 2 - (1 + beat * 0.07) + p.breath * 0.04, sq);
    this.root.position.y = p.jump + idle;
    this.root.rotation.z = scenario === 'music' && mood !== 'happy' ? Math.sin(t * (bpm / 60) * Math.PI) * 0.06 : 0;
  }

  // 寶石顏色、心跳發光與身體微微透出的光
  setGlow(color, beat) {
    this.gemMat.color.copy(color);
    this.gemMat.emissive.copy(color);
    this.gemMat.emissiveIntensity = 0.5 + beat * 2.4;
    this.gem.rotation.y += 0.03;
  }

  get jumpHeight() { return this.p.jump; }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }
}

function faceLineSimple(a, b, color) {
  const g = new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 2, 0.006, 6, false);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color }));
}
