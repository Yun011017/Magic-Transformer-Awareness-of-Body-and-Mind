// 07 浮光魟（低多邊形試做版）：依角色轉面圖重做
// - 身體與雙鰭連成一片的菱形輪廓：頭頂收成圓鈍的尖、薄荷水晶在頭頂；兩側鰭從身體順順延伸成尖翼
// - 背面（臉）淡紫藍，腹面與下半部米白淡紫；鰭的下緣也帶一點腹色
// - 一條由粗到細、往側邊捲起的長尾巴，尾尖一顆薄荷水晶
// 只在 pets-lowpoly.html 用 import map 取代 species/ray.js；部位名稱、掛點、表面座標都跟原版一樣，
// 所以所有配件（含洋流織帶、罩紗、袖帶）可以直接穿。
import * as THREE from 'three';
import { Creature, V, mat, crystal, crystalMat, Surface, buildFace, paintVertices } from '../core.js';

const TOP = '#b3acf3', TOP_D = '#a59ded', BELLY = '#ebe8fb', BELLY_D = '#dedaf7';

// 身體：二十面體細分後再捏成菱形——頭頂收尖、肚子往尾根收，背面（-z）較平
function bodyGeometry(BR) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position, v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    // 頭頂：越往上越窄，形成圓鈍的菱形尖（水晶坐在尖上）
    if (y > 0.35) { const k = (y - 0.35) / 0.65; const s = 1 - 0.62 * k ** 1.2; x *= s; z *= s; y *= 1 + 0.16 * k; }
    // 下半：往尾根收，但保留圓潤的肚子
    if (y < -0.45) { const k = (-0.45 - y) / 0.55; const s = 1 - 0.45 * k ** 1.4; x *= s; z *= s; }
    // 側邊在鰭根的高度往外鼓一點，讓鰭跟身體接得順
    const fin = Math.exp(-(((y - 0.02) / 0.35) ** 2));
    x *= 1 + 0.12 * fin;
    // 腹面（-z）比較平
    if (z < 0) z *= 0.82;
    p.setXYZ(i, x, y, z);
  }
  g.scale(BR.x, BR.y, BR.z);
  g.computeVertexNormals();
  return paintVertices(g, (q) => (q.y < -0.1 ? (q.y < -0.26 ? BELLY_D : BELLY) : q.z < -0.03 && q.y < 0.12 ? BELLY : q.y > 0.22 ? TOP_D : TOP));
}

// 鰭：從原點（身體裡面）往 +x 延伸的尖翼，截面是扁的透鏡形；上緣微微拱起、下緣內凹，尖端略低
function finGeometry() {
  const L = 0.66, NS = 7, NA = 10;
  const sec = [];
  for (let i = 0; i <= NS; i++) {
    const s = i / NS;
    const yT = -0.02 + 0.32 * (1 - s) ** 1.2 + 0.05 * Math.sin(Math.PI * s) * (1 - s);
    const yB = -0.03 - 0.23 * (1 - s) ** 0.85 + 0.03 * Math.sin(Math.PI * s);
    const t = 0.15 * (1 - s) ** 1.1 + 0.006, zc = 0.025 * (1 - s);
    const ring = [];
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const ym = (yT + yB) / 2, h = (yT - yB) / 2;
      ring.push(V(s * L, ym + h * Math.sign(c) * Math.abs(c) ** 0.75, zc + (t / 2) * Math.sign(sn) * Math.abs(sn) ** 0.9));
    }
    sec.push(ring);
  }
  const tip = V(L + 0.035, -0.035, 0);
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < NS; i++) for (let j = 0; j < NA; j++) {
    const a = sec[i][j], b = sec[i][(j + 1) % NA], c = sec[i + 1][j], d = sec[i + 1][(j + 1) % NA];
    tri(a, c, b); tri(b, c, d);
  }
  for (let j = 0; j < NA; j++) tri(sec[NS][j], tip, sec[NS][(j + 1) % NA]);
  // 根部封口（藏在身體裡）
  const r0 = sec[0], cen = V(0, 0.02, 0.02);
  for (let j = 0; j < NA; j++) tri(cen, r0[j], r0[(j + 1) % NA]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paintVertices(g, (q) => {
    const s = q.x / L;
    const yB = -0.03 - 0.23 * (1 - s) ** 0.85;
    const under = q.z < 0.025 * (1 - s) - 0.004; // 腹面
    const low = q.y < yB + 0.05 * (1 - s) + 0.012; // 下緣
    return under || low ? BELLY : s > 0.55 ? TOP_D : TOP;
  });
}

export class GlowRay extends Creature {
  build() {
    const C = { gem: '#6fe3cf' };
    const lean = this.part('lean', new THREE.Group());
    lean.position.y = 0.95;
    lean.rotation.x = -0.25;
    const BR = V(0.3, 0.36, 0.21);
    const body = new THREE.Mesh(bodyGeometry(BR), mat('#ffffff', { vertexColors: true }));
    this.part('body', body, lean);
    const surf = (this.surf = new Surface(V(0, 0, 0), BR));

    // 雙鰭：轉軸在身體側邊，鰭根埋進身體
    this.fins = [];
    const finGeo = finGeometry();
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'fin_L' : 'fin_R', new THREE.Group(), lean);
      pivot.position.set(0.18 * sx, 0.02, 0);
      const fin = new THREE.Mesh(finGeo, mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
      fin.scale.x = sx;
      pivot.add(fin);
      pivot.userData = { sx };
      this.fins.push(pivot);
    }

    // 尾巴：一節一節，但每節是由粗到細的錐段＋關節小球，看起來是一條連續、越來越細的尾巴
    let parent = this.part('tail', new THREE.Group(), lean);
    parent.position.set(0, -0.3, -0.01);
    this.tailSegs = [parent];
    const curl = [0, 0.12, 0.3, 0.5, 0.62, 0.7, 0.66];
    const tailMat = mat(BELLY);
    curl.forEach((c, i) => {
      const r0 = 0.058 - i * 0.0072, r1 = 0.058 - (i + 1) * 0.0072;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, 0.105, 7), tailMat);
      seg.position.y = -0.0525;
      parent.add(seg);
      const joint = new THREE.Mesh(new THREE.IcosahedronGeometry(r1, 1), tailMat);
      joint.position.y = -0.105;
      parent.add(joint);
      const next = new THREE.Group();
      next.name = `tail_${i + 1}`;
      next.position.y = -0.105;
      next.rotation.z = c;
      parent.add(next);
      next.userData.base = c;
      this.tailSegs.push(next);
      parent = next;
    });
    this.addCrystal('tail_crystal', crystal(crystalMat(C.gem), 0.055), parent).position.y = -0.045;
    // 頭頂水晶：坐在菱形的尖上
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.065), lean).position.set(0, 0.44, 0.02);

    this.faceParts = buildFace(lean, surf, { skin: TOP, eyeX: 0.12, eyeY: 0.14, eyeR: 0.058, blushX: 0.2, blushY: 0.04, blushR: 0.045 });
    this.mount('head', lean, surf.point(0, 0.27, 0.01));
    this.mount('back', lean, surf.point(-0.12, -0.1, 0.0));
    this.mount('tail', this.tailSegs[3], V(0, -0.03, 0));
    this.lean = lean;
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 雙鰭柔和上下波動；開心時滑翔大幅擺動；緊張時往前包起
    const rate = (1.6 + happy * 2 + r * 4) * speed;
    for (const f of this.fins) {
      const { sx } = f.userData;
      f.rotation.y = (Math.sin(t * rate) * (0.35 + happy * 0.2 + r * 0.3) - shrink * 0.7) * -sx;
      f.rotation.z = Math.sin(t * rate - 0.8) * 0.12 * sx;
    }
    // 尾巴：連續的波動
    this.tailSegs.forEach((s, i) => {
      if (i === 0) return;
      s.rotation.z = s.userData.base * (1 + shrink * 0.5) + Math.sin(t * 2 * speed - i * 0.7) * 0.12;
    });
    // 開心：滑翔（左右滑動＋側傾）
    const glide = happy * Math.sin(t * 1.5) + r * Math.sin(P.react * Math.PI * 2);
    this.lean.position.x = glide * 0.25;
    this.lean.rotation.z = -glide * 0.25;
    this.lean.rotation.x = -0.25 + shrink * 0.2;
  }
}
