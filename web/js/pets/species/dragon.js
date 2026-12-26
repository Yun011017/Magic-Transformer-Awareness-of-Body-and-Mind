// 03 晶角龍：蜜桃粉身體、奶油色肚子、兩根短角、蝙蝠狀小翅膀、彎曲尾巴與水晶尾尖
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace, ease, span, bump } from '../core.js';

// 蝙蝠翅膀：根部在原點，往 +x 展開，下緣有三個弧形缺口
function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.04);
  s.lineTo(0.18, 0.2);
  s.lineTo(0.46, 0.18);
  s.quadraticCurveTo(0.4, 0.04, 0.42, -0.08);
  s.quadraticCurveTo(0.33, -0.02, 0.27, -0.12);
  s.quadraticCurveTo(0.2, -0.04, 0.12, -0.1);
  s.quadraticCurveTo(0.08, -0.02, 0, -0.04);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 3 });
  g.translate(0, 0, -0.012);
  return g;
}

const TAIL_Y = -1.15;   // 尾巴往左後方伸出（正面看得到）
const TAIL_CURL = 0.32; // 每節往上彎，尾尖水晶朝上

export class CrystalDragon extends Creature {
  build() {
    const C = { body: '#f5c2c0', belly: '#f8ead8', horn: '#f4e9de', crest: '#ee9fbe', wing: '#f3b7c4', bone: '#e893ac', foot: '#f0a6c3', gem: '#f19ad0' };
    const BC = V(0, 0.5, 0), BR = V(0.44, 0.44, 0.42);
    this.part('body', lowBall(C.body, 1, 3, [BR.x, BR.y, BR.z])).position.copy(BC);
    const surf = (this.surf = new Surface(BC, BR));
    // 奶油色肚子
    const belly = this.part('belly', lowBall(C.belly, 1, 3, [0.3, 0.2, 0.12]));
    belly.position.copy(surf.point(0, -0.25, -0.075));
    surf.orient(belly, 0, -0.25);

    // 兩根短角
    for (const sx of [-1, 1]) {
      const horn = this.part(sx < 0 ? 'horn_L' : 'horn_R', new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.27, 6), mat(C.horn)));
      horn.position.set(0.19 * sx, BC.y + 0.48, 0.0);
      horn.rotation.z = -0.22 * sx;
    }
    // 頭頂到背後的冠
    for (const [ang, sz] of [[0.3, 1.25], [-0.15, 1.15], [-0.6, 0.95]]) {
      const c = this.part(`crest_${ang}`, lowBall(C.crest, 1, 0, [0.045, 0.12 * sz, 0.1 * sz]));
      c.position.set(0, BC.y + Math.cos(ang) * (BR.y + 0.02), Math.sin(ang) * (BR.z + 0.02));
      c.rotation.x = ang;
    }
    // 雙翼：各自的轉軸在肩膀後方
    this.wings = [];
    const wg = wingGeometry();
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'wing_L' : 'wing_R', new THREE.Group());
      pivot.position.set(0.27 * sx, BC.y + 0.12, -0.2);
      pivot.scale.setScalar(1.45);
      const w = new THREE.Mesh(wg, mat(C.wing, { side: THREE.DoubleSide }));
      w.scale.set(sx, 1, 1);
      pivot.add(w);
      for (const [x, y] of [[0.46, 0.18], [0.42, -0.08], [0.27, -0.12]]) {
        const len = Math.hypot(x, y);
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, len, 5), mat(C.bone));
        bone.position.set((x / 2) * sx, y / 2 + 0.02, 0.02);
        bone.rotation.z = -Math.atan2(x * sx, y + 0.02);
        pivot.add(bone);
      }
      pivot.userData = { sx };
      this.wings.push(pivot);
    }
    // 尾巴：一節一節，尾尖是水晶
    let parent = this.part('tail', new THREE.Group());
    parent.position.set(0.2, 0.2, -0.3);
    parent.rotation.y = TAIL_Y;
    this.tailSegs = [parent];
    for (let i = 0; i < 4; i++) {
      const seg = lowBall(C.body, 1, 2, [0.085 - i * 0.013, 0.085 - i * 0.013, 0.1]);
      seg.position.z = -0.06;
      parent.add(seg);
      const next = new THREE.Group();
      next.name = `tail_${i + 1}`;
      next.position.z = -0.12;
      next.rotation.x = TAIL_CURL;
      parent.add(next);
      this.tailSegs.push(next);
      parent = next;
    }
    const tip = this.addCrystal('tail_crystal', crystal(crystalMat(C.gem), 0.095, 1.2), parent);
    tip.position.z = -0.08;
    tip.rotation.x = -Math.PI / 2;
    this.mount('tail', this.tailSegs[2], V(0, 0, -0.04));

    // 小腳
    for (const sx of [-1, 1]) this.part(sx < 0 ? 'foot_L' : 'foot_R', lowBall(C.foot, 0.085, 1)).position.set(0.18 * sx, 0.07, 0.22);

    // 額頭沒有水晶：胸前小水晶藏在肚子上方
    this.faceParts = buildFace(this.motion, surf, { skin: C.body, eyeX: 0.15, eyeY: 0.1, eyeR: 0.062, blushX: 0.26, blushY: -0.02, blushR: 0.05 });
    this.mount('head', this.motion, V(0, BC.y + BR.y - 0.01, 0.04));
    this.mount('back', this.motion, V(0, BC.y - 0.12, -BR.z + 0.03)); // 翅膀根部以下，披風不擋翅膀
    this.mount('side', this.motion, V(0, BC.y, 0));
    this.BR = BR; this.BC = BC;
    // 表演用的水晶火花：平常藏起來
    this.mouth = surf.point(0, -0.05, 0.02);
    this.sparks = ['#ff9ec4', '#ffd48a', '#9ff0e4', '#d8b4ff', '#ffb6a0'].map((c, i) => {
      const s = this.part(`act_spark_${i + 1}`, crystal(crystalMat(c), 0.085, 1.2), this.actor);
      s.visible = false;
      s.scale.setScalar(0.001); // 藏起來時縮成一點，量外形才不會算進去
      return s;
    });
    this.actDur = 5;
    this.actStars = [0.5, 0.72];
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 翅膀：平靜慢慢開合；開心、點擊時快速拍翅；緊張時收到背後
    const rate = (1.4 + happy * 9 + r * 12) * speed;
    const amp = 0.18 + happy * 0.3 + r * 0.4;
    for (const w of this.wings) {
      const sx = w.userData.sx;
      w.rotation.y = (0.22 + shrink * 0.9) * sx + Math.sin(t * rate) * amp * sx;
      w.rotation.z = (0.15 - shrink * 0.3) * sx;
    }
    // 尾巴：連續擺動，緊張時捲起來
    this.tailSegs.forEach((s, i) => {
      if (i === 0) s.rotation.y = TAIL_Y + Math.sin(t * 1.5 * speed) * (0.2 + happy * 0.2) + shrink * 0.5;
      else s.rotation.y = Math.sin(t * 1.5 * speed - i * 0.6) * 0.15, s.rotation.x = TAIL_CURL + shrink * 0.25;
    });
    this.motion.position.y += r * 0.18;

    // 表演「起飛吐水晶火花」：蹲低收翅 → 大翅膀拍四下飛起來 → 往前吐出一串小水晶 → 落地彈一下
    const k = P.act;
    const crouch = bump((k - 0.02) / 0.14) + bump((k - 0.86) / 0.12) * 0.7, fly = span(k, 0.14, 0.3, 0.74, 0.88), roar = span(k, 0.42, 0.48, 0.64, 0.7);
    for (const w of this.wings) {
      const { sx } = w.userData, flap = fly * Math.sin(ease(k, 0.14, 0.88) * Math.PI * 8);
      w.rotation.y += sx * (crouch * 0.5 - fly * 0.15);
      w.rotation.z += sx * (fly * 0.15 + flap * 0.6 - crouch * 0.25);
    }
    this.motion.position.y += fly * 0.18;
    this.actor.scale.set(1 + crouch * 0.05, 1 - crouch * 0.12, 1 + crouch * 0.05);
    this.actor.rotation.x = roar * 0.12 - span(k, 0.34, 0.42, 0.44, 0.48) * 0.16;
    this.tailSegs.forEach((s, i) => { if (i) s.rotation.x += fly * 0.12; });
    this.sparks.forEach((s, i) => {
      const u = ease(k, 0.43 + i * 0.03, 0.66 + i * 0.03), a = (i - 2) * 0.32;
      s.visible = u > 0 && u < 1;
      s.position.set(this.mouth.x + Math.sin(a) * u * 0.5, this.mouth.y + fly * 0.16 + (0.12 + Math.cos(i * 2.4) * 0.16) * u, this.mouth.z + 0.05 + u * 0.42);
      s.scale.setScalar(Math.max(0.001, Math.min(1, bump(u) * 2)));
      s.rotation.set(u * 5, u * 7 + i, 0);
    });
    if (k > 0.72 && k < 0.96) this.showFace({ smile: true, rosy: 1 });
  }
}
