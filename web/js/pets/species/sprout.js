// 05 芽芽靈：淡綠色種子狀身體、頭頂兩片大嫩葉、葉片領口、小根腳、金黃色胸前水晶
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace, ease, span, bump } from '../core.js';

export class SproutSpirit extends Creature {
  build() {
    const C = { body: '#e2ebcd', leaf: '#b7d39a', collar: '#a3c682', root: '#efe5c9', gem: '#f6d965' };
    const BC = V(0, 0.6, 0), BR = V(0.42, 0.47, 0.42);
    this.part('body', lowBall(C.body, 1, 3, [BR.x, BR.y, BR.z])).position.copy(BC);
    const surf = (this.surf = new Surface(BC, BR));

    // 頭頂：莖＋兩片大嫩葉（各自轉軸在莖頂）
    const stem = this.part('stem', new THREE.Group());
    stem.position.set(0, BC.y + BR.y - 0.03, 0);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.16, 6), mat(C.leaf));
    stalk.position.y = 0.08;
    stem.add(stalk);
    this.leaves = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'leaf_L' : 'leaf_R', new THREE.Group(), stem);
      pivot.position.y = 0.15;
      pivot.rotation.z = -1.2 * sx;
      const leaf = lowBall(C.leaf, 1, 1, [0.17, 0.3, 0.05]);
      leaf.position.y = 0.29;
      leaf.rotation.y = 0.65 * sx; // 葉面朝上偏前，正面看得到寬葉片
      pivot.add(leaf);
      pivot.userData = { sx, base: pivot.rotation.z };
      this.leaves.push(pivot);
    }
    // 葉片領口：一圈往外微張的帶子，下緣是鋸齒狀葉尖
    const CY = BC.y - 0.06, N = 20;
    const rTop = BR.x * Math.sqrt(1 - ((CY - BC.y) / BR.y) ** 2) + 0.012;
    const cg = new THREE.CylinderGeometry(rTop, rTop + 0.06, 0.12, N, 1, true);
    const cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      if (cp.getY(i) > 0) continue;               // 只改下緣
      const k = i % (N + 1);
      cp.setY(i, cp.getY(i) - (k % 2 === 0 ? 0.07 : 0)); // 偶數點往下成葉尖
    }
    cg.computeVertexNormals();
    const collar = this.part('collar', new THREE.Mesh(cg, mat(C.collar, { side: THREE.DoubleSide })));
    collar.position.y = CY - 0.06;
    // 小根腳
    for (const sx of [-1, 1]) {
      const r = this.part(sx < 0 ? 'root_L' : 'root_R', new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.17, 5), mat(C.root)));
      r.position.set(0.15 * sx, 0.1, 0.02);
      r.rotation.set(Math.PI, 0, 0.18 * sx);
    }
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.09, 1.2), this.motion).position.copy(surf.point(0, -0.13, 0.11));
    this.faceParts = buildFace(this.motion, surf, { skin: C.body, eyeX: 0.14, eyeY: 0.14, eyeR: 0.06, blushX: 0.25, blushY: 0.03, blushR: 0.05 });

    this.mount('head', stem, V(0.1, 0.04, 0.06));    // 莖旁邊（不取代葉片）
    this.mount('neck', this.motion, surf.point(0, -0.05, 0.03));
    this.mount('side', this.motion, BC.clone());
    this.actDur = 5.2;
    this.actStars = [0.78, 0.92];
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 頭頂雙葉：平靜慢搖、開心與點擊時大搖、緊張時下垂收起
    for (const l of this.leaves) {
      const { sx, base } = l.userData;
      const sway = Math.sin(t * (1.4 + happy * 4 + r * 6) * speed + (sx > 0 ? 0.8 : 0)) * (0.1 + happy * 0.18 + r * 0.3);
      l.rotation.z = base * (1 + shrink * 0.3) + sway * sx;
      l.rotation.x = -shrink * 0.5;
    }
    this.parts.stem.rotation.z = Math.sin(t * 1.1 * speed) * 0.06;
    this.motion.position.y += r * 0.16;

    // 表演「葉子竹蜻蜓」：縮成一顆種子、葉子垂下 → 莖抽高、葉子像竹蜻蜓轉起來，把自己帶離地面 → 落地攤開葉子曬太陽
    const k = P.act, stem = this.parts.stem;
    const seed = span(k, 0.03, 0.14, 0.18, 0.28), grow = span(k, 0.2, 0.34, 0.74, 0.92), lift = span(k, 0.34, 0.46, 0.62, 0.76), sun = span(k, 0.76, 0.84, 0.92, 1), land = bump((k - 0.74) / 0.1);
    this.actor.scale.set(1 + (seed + land * 0.6) * 0.06, 1 - (seed + land * 0.6) * 0.14 + lift * 0.04, 1 + (seed + land * 0.6) * 0.06);
    stem.scale.y = 1 + grow * 0.35 - seed * 0.3;
    stem.rotation.y = ease(k, 0.28, 0.76) * Math.PI * 6;
    this.motion.position.y += lift * 0.24;
    this.motion.rotation.z += lift * Math.sin(k * 30) * 0.06;
    for (const l of this.leaves) l.rotation.z += l.userData.sx * (-seed * 0.7 - lift * 0.18 + sun * 0.22);
    for (const [n, sx] of [['root_L', -1], ['root_R', 1]]) this.parts[n].rotation.x = Math.PI + lift * Math.sin(k * 60) * 0.45 * sx;
    if (k > 0.76 && k < 0.97) this.showFace({ smile: true, rosy: 1 });
  }
}
