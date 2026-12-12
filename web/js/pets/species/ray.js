// 07 浮光魟：淡紫藍色扁平菱形身體、舒展雙鰭、細長捲曲尾巴、額頭及尾端薄荷色水晶
// 朝向：背面（臉）朝向鏡頭，頭朝上，像在水裡往上游
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace, paintVertices } from '../core.js';

const TOP = '#b7b4f4', BELLY = '#d3d1f8';

// 鰭：從身體側邊（原點）往 +x 的楔形低多邊形
function finGeometry() {
  const v = [
    [0, 0.27, 0.12], [0, 0.27, -0.07], [0, -0.24, 0.08], [0, -0.24, -0.07], // 根部四角
    [0.36, 0.1, 0.06], [0.36, 0.05, -0.05], // 中段
    [0.68, -0.01, 0],                         // 尖端
  ];
  const f = [[0, 2, 4], [2, 6, 4], [0, 4, 6], [1, 5, 3], [3, 5, 6], [1, 6, 5], [0, 6, 1], [2, 3, 6], [0, 1, 2], [1, 3, 2], [4, 6, 0]];
  const pos = [];
  for (const tri of f) for (const i of tri) pos.push(...v[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paintVertices(g, (p) => (p.y < -0.06 ? BELLY : TOP));
}

export class GlowRay extends Creature {
  build() {
    const C = { gem: '#6fe3cf' };
    const lean = this.part('lean', new THREE.Group());
    lean.position.y = 0.95;
    lean.rotation.x = -0.25;
    const BR = V(0.3, 0.36, 0.21);
    const geo = paintVertices(new THREE.IcosahedronGeometry(1, 2), (p) => (p.y < -0.15 ? BELLY : TOP));
    const body = new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true }));
    body.scale.copy(BR);
    this.part('body', body, lean);
    // 頭頂尖一點
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.2, 6), mat(TOP));
    head.position.y = 0.36;
    head.scale.z = 0.55;
    this.part('head_tip', head, lean);
    const surf = (this.surf = new Surface(V(0, 0, 0), BR));

    // 雙鰭：轉軸在身體側邊
    this.fins = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'fin_L' : 'fin_R', new THREE.Group(), lean);
      pivot.position.set(0.18 * sx, 0.02, 0);
      const fin = new THREE.Mesh(finGeometry(), mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
      fin.scale.x = sx;
      pivot.add(fin);
      pivot.userData = { sx };
      this.fins.push(pivot);
    }
    // 細長捲曲尾巴：一節一節，連續擺動
    let parent = this.part('tail', new THREE.Group(), lean);
    parent.position.set(0, -0.32, 0);
    this.tailSegs = [parent];
    const curl = [0, 0.15, 0.35, 0.55, 0.65, 0.7, 0.6];
    curl.forEach((c, i) => {
      const r = 0.045 - i * 0.004;
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, 0.07, 2, 6), mat(BELLY));
      seg.position.y = -0.05;
      parent.add(seg);
      const next = new THREE.Group();
      next.name = `tail_${i + 1}`;
      next.position.y = -0.1;
      next.rotation.z = c;
      parent.add(next);
      next.userData.base = c;
      this.tailSegs.push(next);
      parent = next;
    });
    this.addCrystal('tail_crystal', crystal(crystalMat(C.gem), 0.06), parent).position.y = -0.05;
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.065), lean).position.set(0, 0.42, 0.05);

    this.faceParts = buildFace(lean, surf, { skin: TOP, eyeX: 0.12, eyeY: 0.14, eyeR: 0.055, blushX: 0.2, blushY: 0.04, blushR: 0.045 });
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
