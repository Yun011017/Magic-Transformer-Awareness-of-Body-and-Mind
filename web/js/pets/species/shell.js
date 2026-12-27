// 00 貝貝：坐在粉紅扇貝裡的白色小精靈（最早的夥伴角色，改成和其他魔法生物一致的低多邊形風格）
// 圓滾滾的身體、兩個小圓錐耳朵、額頭薄荷色寶石；貝殼上蓋會跟著狀態開合，裡面有一顆珍珠
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace, ease, span, bump } from '../core.js';

// 扇貝外形：u 為角度、v 為半徑，加上放射狀稜線與向上彎曲（低多邊形）
function shellGeometry(R, flip) {
  const U = 22, VV = 5, ribs = 11;
  const pos = [], idx = [];
  for (let j = 0; j <= VV; j++) {
    const v = j / VV;
    for (let i = 0; i <= U; i++) {
      const u = (i / U - 0.5) * Math.PI * 0.95;
      const rr = R * v * (0.9 + 0.1 * Math.cos(u * 2));
      const rib = 0.045 * R * Math.abs(Math.sin((i / U) * ribs * Math.PI)) * v;
      pos.push(Math.sin(u) * rr, (0.17 * R * v * v + rib) * (flip ? -1 : 1), Math.cos(u) * rr);
    }
  }
  for (let j = 0; j < VV; j++) for (let i = 0; i < U; i++) {
    const a = j * (U + 1) + i, b = a + U + 1;
    if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1);
    else idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

export class ShellSpirit extends Creature {
  build() {
    const C = { body: '#fbf0f7', shell: '#ffd3e6', pearl: '#fff6e8', gem: '#6fe3d4' };
    const SR = 0.95, hingeZ = -0.52;
    const shellMat = mat(C.shell, { side: THREE.DoubleSide, roughness: 0.45, emissive: '#7a3b62', emissiveIntensity: 0.22 });
    const bottom = this.part('shell_bottom', new THREE.Mesh(shellGeometry(SR, false), shellMat), this.root);
    bottom.position.set(0, 0.02, hingeZ);
    const lid = this.part('shell_lid', new THREE.Group(), this.root);
    lid.position.set(0, 0.05, hingeZ - 0.02);
    lid.add(new THREE.Mesh(shellGeometry(SR, true), shellMat));
    const pearl = this.part('pearl', lowBall(C.pearl, 0.075, 1, [1, 1, 1], { material: mat(C.pearl, { roughness: 0.2, metalness: 0.25 }) }), this.root);
    pearl.position.set(-0.33, 0.1, -0.02);

    // 小精靈本體（呼吸、跳動都在 motion 層）
    const BC = V(0, 0.5, 0.02), BR = V(0.37, 0.34, 0.35);
    this.part('body', lowBall(C.body, 1, 3, [BR.x, BR.y, BR.z])).position.copy(BC);
    const surf = (this.surf = new Surface(BC, BR));
    this.ears = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'ear_L' : 'ear_R', new THREE.Group());
      pivot.position.copy(surf.point(0.2 * sx, 0.25, -0.03)).add(V(0, 0, -0.02));
      pivot.rotation.z = -0.4 * sx;
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 6), mat(C.body));
      ear.position.y = 0.1;
      pivot.add(ear);
      pivot.userData = { sx, base: pivot.rotation.z };
      this.ears.push(pivot);
    }
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.07, 1.25), this.motion).position.copy(surf.point(0, 0.23, 0.03));
    this.faceParts = buildFace(this.motion, surf, { skin: C.body, eyeX: 0.13, eyeY: 0.04, eyeR: 0.055, blushX: 0.22, blushY: -0.06, blushR: 0.045 });
    this.mount('head', this.motion, V(0, BC.y + BR.y - 0.02, 0));
    this.mount('neck', this.motion, surf.point(0, -0.18, 0.02));
    this.actDur = 5;
    this.actStars = [0.7, 0.86];
  }

  animate(P) {
    const { t, speed, happy, shrink, r, a } = P;
    // 貝殼上蓋在身後像扇子一樣立起來：平靜微微開合、開心整個打開、緊張時往前闔一點保護自己；點擊時開一下
    const open = 1.32 + a * 0.1 + happy * 0.22 + r * 0.2 - shrink * 0.22 + Math.sin(t * 0.9 * speed) * 0.04;
    this.parts.shell_lid.rotation.x = -open;
    // 耳朵：平靜慢擺、開心翹高、緊張往後貼
    for (const e of this.ears) {
      const { sx, base } = e.userData;
      e.rotation.z = base + sx * (-0.18 * happy - 0.2 * r + 0.25 * shrink + Math.sin(t * 1.5 * speed + sx) * 0.05);
      e.rotation.x = -0.35 * shrink;
    }
    this.motion.position.y += r * 0.12;
    this.motion.rotation.y = Math.sin(t * 0.6 * speed) * 0.12 * (1 - shrink);
    this.parts.pearl.rotation.y = t * 0.3;

    // 表演「躲貓貓」：縮進貝殼闔上 → 開一條縫左右偷看 → 再闔上 → 整個彈開跳出來，珍珠跟著跳
    // 身體比上蓋先縮、比上蓋晚長大，頭才不會穿過貝殼；闔上時上蓋抬高，兩片的邊緣剛好對齊
    const k = P.act;
    const lid = span(k, 0.07, 0.2, 0.68, 0.73), gap = span(k, 0.34, 0.4, 0.57, 0.63), pop = span(k, 0.68, 0.74, 0.86, 1);
    const hide = span(k, 0.03, 0.17, 0.69, 0.76), peek = span(k, 0.36, 0.43, 0.54, 0.6);
    const shiver = Math.sin(k * 160) * 0.025 * lid * (1 - gap);
    this.parts.shell_lid.rotation.x = -(open * (1 - lid) + lid * (0.03 + gap * 0.57) + pop * 0.2) + shiver;
    this.parts.shell_lid.position.y = 0.05 + lid * (0.34 - gap * 0.16);
    const size = 1 - hide * 0.78 + peek * 0.3, land = bump((k - 0.84) / 0.1);
    this.actor.scale.set(size * (1 + land * 0.05), size * (1 + pop * 0.05 - land * 0.1), size * (1 + land * 0.05));
    this.actor.position.set(0, hide * 0.05, hide * 0.08 + peek * 0.14);
    this.actor.rotation.y = peek * Math.sin(ease(k, 0.4, 0.56) * Math.PI * 2) * 0.6;
    this.motion.position.y += bump((k - 0.7) / 0.16) * 0.14;
    this.parts.pearl.position.y = 0.1 + bump((k - 0.7) / 0.2) * 0.3;
    this.parts.pearl.rotation.x = ease(k, 0.7, 0.9) * Math.PI * 2;
    if (k > 0.7 && k < 0.95) this.showFace({ smile: true, rosy: 1 });
  }
}
