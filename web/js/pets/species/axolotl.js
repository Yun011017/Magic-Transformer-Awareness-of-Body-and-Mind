// 02 泡泡螈：淡薄荷色圓身體、左右各三支粉色外鰓、短小四肢、扁平尾鰭、胸前水晶
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace, shineMat, ease, span } from '../core.js';

const bubbleMat = () => mat('#e4f8ff', { transparent: true, opacity: 0.42, roughness: 0.1, flatShading: false, depthWrite: false });
const TAIL_Y = -0.62; // 尾鰭朝左後方伸出（正面看得到）

export class BubbleAxolotl extends Creature {
  build() {
    const C = { body: '#c9eee4', gill: '#ef93b5', fin: '#d3f1ea', leg: '#cdeee5', gem: '#5fd6c8' };
    const BC = V(0, 0.5, 0), BR = V(0.44, 0.42, 0.42);
    this.part('body', lowBall(C.body, 1, 3, [BR.x, BR.y, BR.z])).position.copy(BC);
    const surf = (this.surf = new Surface(BC, BR));

    // 外鰓：每支都有自己的轉軸（在頭側）
    this.gills = [];
    const angles = [0.55, 0.18, -0.2];
    for (const sx of [-1, 1]) {
      angles.forEach((ang, i) => {
        const pivot = this.part(`gill_${sx < 0 ? 'L' : 'R'}${i + 1}`, new THREE.Group());
        pivot.position.set(BC.x + 0.34 * sx, BC.y + 0.25 - i * 0.12, -0.05);
        pivot.rotation.z = ang * sx;
        // 粗短多切面的鰓瓣
        const g = lowBall(C.gill, 1, 1, [0.16 - i * 0.012, 0.062, 0.085]);
        g.position.x = 0.15 * sx;
        pivot.add(g);
        pivot.userData = { base: ang * sx, sx, i };
        this.gills.push(pivot);
      });
    }
    // 短小四肢
    this.legs = [];
    for (const [x, z, n] of [[-0.2, 0.2, 'leg_FL'], [0.2, 0.2, 'leg_FR'], [-0.22, -0.2, 'leg_BL'], [0.22, -0.2, 'leg_BR']]) {
      const leg = this.part(n, lowBall(C.leg, 1, 1, [0.085, 0.1, 0.09]));
      leg.position.set(x * 1.1, 0.08, z * 1.15);
      this.legs.push(leg);
    }
    // 扁平尾鰭（轉軸在身體後方）
    const tail = this.part('tail', new THREE.Group());
    tail.position.set(0.22, 0.2, -0.3);
    tail.rotation.y = TAIL_Y;
    const fin = lowBall(C.fin, 1, 1, [0.06, 0.12, 0.34]);
    fin.position.z = -0.32;
    fin.rotation.x = 0.12;
    tail.add(fin);
    this.mount('tail', tail, V(0, 0.05, -0.4));

    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.08, 1.15), this.motion).position.copy(surf.point(0, -0.24, 0.04));
    this.faceParts = buildFace(this.motion, surf, { skin: C.body, eyeX: 0.15, eyeY: 0.08, eyeR: 0.062, blushX: 0.25, blushY: -0.05, blushR: 0.05 });

    this.mount('head', this.motion, V(0, BC.y + BR.y - 0.02, 0));
    this.mount('neck', this.motion, surf.point(0, -0.12, 0.01));

    // 表演用的泡泡：平常藏起來
    this.mouth = surf.point(0, -0.06, 0.02);
    this.bubbles = [[-0.27, 0.08, 0.17], [0.16, 0.2, 0.09], [0.36, 0.1, 0.11]].map(([x, y, size], i) => {
      const b = this.part(`act_bubble_${i + 1}`, new THREE.Group(), this.actor);
      b.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), bubbleMat()));
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), shineMat());
      shine.position.set(-0.42, 0.5, 0.62);
      b.add(shine);
      b.visible = false;
      b.scale.setScalar(0.001); // 藏起來時縮成一點，量外形才不會算進去
      b.userData = { x, y, size };
      return b;
    });
    this.actDur = 5.2;
    this.actStars = [0.84, 0.92];
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 外鰓：各自錯開相位擺動；開心時加快；緊張時往後收
    for (const g of this.gills) {
      const { base, sx, i } = g.userData;
      const amp = 0.12 + happy * 0.14 + r * 0.2;
      g.rotation.z = base * (1 - shrink * 0.5) + Math.sin(t * (2 + happy * 4) * speed + i * 1.1) * amp * sx;
      g.rotation.y = -shrink * 0.7 * sx;
    }
    // 尾巴：平靜慢擺，開心快速擺動，點擊時大擺
    const tail = this.parts.tail;
    tail.rotation.y = TAIL_Y + Math.sin(t * (1.6 + happy * 6 + r * 8) * speed) * (0.15 + happy * 0.2 + r * 0.35) + shrink * 0.4;
    // 開心時小跳
    this.motion.position.y += r * 0.12;
    this.motion.rotation.z += Math.sin(t * 6) * 0.05 * r;

    // 表演「吹泡泡」：吸飽氣鼓起來、鰓張開 → 從嘴邊吹出一顆大泡泡和兩顆小的 → 泡泡飄走，開心搖尾巴
    const k = P.act;
    const puff = span(k, 0.04, 0.2, 0.26, 0.5), blow = span(k, 0.24, 0.32, 0.54, 0.62), glad = span(k, 0.66, 0.74, 0.88, 1);
    this.actor.scale.set(1 + puff * 0.09 - blow * 0.03, 1 + puff * 0.07 - blow * 0.03, 1 + puff * 0.07);
    this.actor.rotation.x = blow * 0.1 - puff * 0.1;
    this.actor.rotation.z = glad * Math.sin((k - 0.66) * 50) * 0.09;
    for (const g of this.gills) g.rotation.z += (puff * 0.35 - blow * 0.15 + glad * 0.2) * g.userData.sx;
    tail.rotation.y += glad * Math.sin((k - 0.66) * 60) * 0.45;
    this.bubbles.forEach((b, i) => {
      const { x, y, size } = b.userData, at = 0.27 + i * 0.09, grow = ease(k, at, at + 0.22), up = ease(k, at + 0.2, at + 0.44), pop = ease(k, at + 0.4, at + 0.45);
      b.visible = k > at && pop < 1;
      const s = size * grow * (1 + pop * 0.35);
      b.scale.set(s * (1 + Math.sin(k * 40 + i) * 0.05), s * (1 - Math.sin(k * 40 + i) * 0.05), s);
      b.position.set(this.mouth.x + x * (0.3 + up), this.mouth.y + (y + 0.3) * up + Math.sin(k * 14 + i) * 0.02 * up, this.mouth.z + s + 0.02);
    });
    if (k > 0.66 && k < 0.95) this.showFace({ smile: true, rosy: 1 });
    else if (puff > 0.5) this.showFace({ rosy: 1 });
  }
}
