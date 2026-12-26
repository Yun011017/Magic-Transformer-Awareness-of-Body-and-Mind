// 06 夢織蛾：奶油色卵圓身體、兩根短觸角、四片粉紫色幾何翅膀、薄荷色菱形翅紋
import * as THREE from 'three';
import { Creature, V, mat, lowBall, tube, crystalMat, Surface, buildFace, ease, span, bump } from '../core.js';

// 幾何翅膀：從根部往外的菱形，往 +x 延伸
function wingMesh(len, wid, color) {
  const m = lowBall(color, 1, 0, [len / 2, wid / 2, 0.07]);
  m.position.x = len / 2;
  return m;
}

export class DreamMoth extends Creature {
  build() {
    const C = { body: '#f7ece4', wing: '#e6b3de', mark: '#bfe9d6', ant: '#dcb3e6' };
    const BC = V(0, 0.8, 0), BR = V(0.38, 0.4, 0.37);
    this.part('body', lowBall(C.body, 1, 3, [BR.x, BR.y, BR.z])).position.copy(BC);
    const surf = (this.surf = new Surface(BC, BR));

    // 觸角
    this.antennae = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'antenna_L' : 'antenna_R', new THREE.Group());
      pivot.position.set(0.11 * sx, BC.y + 0.35, 0.04);
      pivot.add(tube([V(0, 0, 0), V(0.02 * sx, 0.16, 0), V(0.1 * sx, 0.3, 0.02)], 0.02, C.ant));
      const tip = lowBall(C.ant, 0.055, 1);
      tip.position.set(0.1 * sx, 0.31, 0.02);
      pivot.add(tip);
      pivot.userData = { sx };
      this.antennae.push(pivot);
    }
    // 四片翅膀，各自有轉軸（在身體側後方）
    this.wings = [];
    const spec = [['wing_UL', -1, 0.1, 0.74, 0.44, 0.42], ['wing_UR', 1, 0.1, 0.74, 0.44, 0.42], ['wing_LL', -1, -0.12, 0.5, 0.3, -0.62], ['wing_LR', 1, -0.12, 0.5, 0.3, -0.62]];
    for (const [name, sx, y, len, wid, tilt] of spec) {
      const pivot = this.part(name, new THREE.Group());
      pivot.position.set(0.2 * sx, BC.y + y, -0.1);
      const inner = new THREE.Group();
      inner.rotation.z = tilt * sx;
      inner.scale.x = sx;
      inner.add(wingMesh(len, wid, C.wing));
      // 薄荷色菱形翅紋
      const mark = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), mat(C.mark));
      mark.scale.set(len * 0.1, wid * 0.2, 0.02);
      mark.position.set(len * 0.58, 0, 0.06);
      inner.add(mark);
      pivot.add(inner);
      pivot.userData = { sx, upper: y > 0, x: pivot.position.x, z: pivot.position.z };
      this.wings.push(pivot);
    }
    this.faceParts = buildFace(this.motion, surf, { skin: C.body, eyeX: 0.13, eyeY: 0.05, eyeR: 0.058, blushX: 0.23, blushY: -0.05, blushR: 0.05 });
    // 夢織蛾的水晶就是翅紋，心跳時讓翅紋發亮
    this.wings.forEach((w) => {
      const mark = w.children[0].children[1];
      mark.material = crystalMat(C.mark);
      this.crystals.push(mark);
    });
    this.mount('head', this.motion, surf.point(-0.2, 0.28, 0.0)); // 觸角旁的額側
    this.mount('neck', this.motion, V(0, BC.y - 0.12, 0));
    this.mount('waist', this.motion, V(0, BC.y - 0.24, 0));
    this.actDur = 5.4;
    this.actStars = [0.38, 0.9];
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 振翅：平靜慢、開心與點擊快；緊張時翅膀往後合起
    const rate = (2 + happy * 10 + r * 14) * speed;
    const amp = 0.22 + happy * 0.3 + r * 0.35;
    for (const w of this.wings) {
      const { sx, upper } = w.userData;
      w.rotation.y = (0.12 + shrink * 1.0) * sx + Math.sin(t * rate + (upper ? 0 : 0.5)) * amp * sx;
    }
    for (const a of this.antennae) {
      const { sx } = a.userData;
      a.rotation.z = Math.sin(t * 2.2 * speed + sx) * 0.12 - shrink * 0.25 * sx;
      a.rotation.x = -shrink * 0.3;
    }
    this.motion.position.y += r * 0.2;

    // 表演「破繭織夢」：翅膀往前合攏把自己包成繭 → 整個張開灑下夢粉 → 左右滑翔畫一個 8 字
    const k = P.act;
    const cocoon = span(k, 0.04, 0.2, 0.32, 0.4), burst = span(k, 0.32, 0.4, 0.44, 0.56), glide = span(k, 0.44, 0.54, 0.86, 1), u = ease(k, 0.44, 1) * Math.PI * 2;
    for (const w of this.wings) {
      const { sx, x, z, upper } = w.userData;
      w.position.x = x + sx * cocoon * 0.24;
      w.position.z = z + cocoon * 0.3;
      w.rotation.y = w.rotation.y * (1 - cocoon) - sx * (cocoon * 2.05 + burst * 0.25) + sx * glide * Math.sin(u * 3) * 0.4;
      w.rotation.z = sx * (upper ? 1 : -1) * (burst * 0.2 - cocoon * 0.12);
    }
    this.actor.scale.setScalar(1 - cocoon * 0.08 + burst * 0.04);
    this.actor.position.set(glide * Math.sin(u) * 0.14, glide * Math.sin(u * 2) * 0.06, 0);
    this.actor.rotation.z = -glide * Math.cos(u) * 0.2;
    this.actor.rotation.y = glide * Math.sin(u) * 0.3;
    for (const a of this.antennae) a.rotation.z -= a.userData.sx * (burst * 0.35 - cocoon * 0.3);
    if (k > 0.36 && k < 0.95) this.showFace({ smile: true, rosy: 1 });
    else if (cocoon > 0.6) this.showFace({ open: false });
  }
}
