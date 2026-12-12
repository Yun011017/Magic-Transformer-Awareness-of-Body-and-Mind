// 08 晶殼蝸：奶油白至淡紫色身體、兩根短觸角、粉紫色幾何螺旋殼，殼上嵌薄荷色水晶
import * as THREE from 'three';
import { Creature, V, mat, lowBall, tube, crystal, crystalMat, Surface, buildFace, paintVertices } from '../core.js';

export class CrystalSnail extends Creature {
  build() {
    const C = { top: '#fbeee8', bottom: '#d6c6ee', shell: ['#e0aee0', '#c995cf', '#ddb0e0', '#c58fcb'], ant: '#f4e1dc', gem: '#6fdccf' };
    // 腳（身體下半部，會緩慢伸縮）
    const footGeo = paintVertices(new THREE.IcosahedronGeometry(1, 2), (p) => (p.y > 0.2 ? '#e6d8f2' : C.bottom));
    const foot = this.part('foot', new THREE.Mesh(footGeo, mat('#fff', { vertexColors: true })));
    foot.scale.set(0.3, 0.12, 0.62);
    foot.position.set(0, 0.12, -0.05);

    // 頭頸（可以抬頭、縮回）
    const neck = this.part('neck', new THREE.Group());
    neck.position.set(0, 0.18, 0.3);
    const headGeo = paintVertices(new THREE.IcosahedronGeometry(1, 2), (p) => (p.y < -0.45 ? '#eadcf3' : C.top));
    const HR = V(0.3, 0.34, 0.28), HC = V(0, 0.32, 0.02);
    const head = new THREE.Mesh(headGeo, mat('#fff', { vertexColors: true }));
    head.scale.copy(HR);
    head.position.copy(HC);
    this.part('head', head, neck);
    const surf = (this.surf = new Surface(HC, HR));
    // 觸角
    this.antennae = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'antenna_L' : 'antenna_R', new THREE.Group(), neck);
      pivot.position.set(0.1 * sx, HC.y + 0.28, 0.0);
      pivot.add(tube([V(0, 0, 0), V(0.03 * sx, 0.14, 0), V(0.07 * sx, 0.27, -0.02)], 0.028, C.ant));
      const tip = lowBall(C.ant, 0.07, 1);
      tip.position.set(0.07 * sx, 0.29, -0.02);
      pivot.add(tip);
      pivot.userData = { sx };
      this.antennae.push(pivot);
    }
    this.faceParts = buildFace(neck, surf, { skin: C.top, eyeX: 0.12, eyeY: 0.04, eyeR: 0.058, blushX: 0.2, blushY: -0.07, blushR: 0.05 });
    this.mount('head', neck, V(0, HC.y + HR.y - 0.02, 0));

    // 螺旋殼：軸朝向側面（x），一圈一圈往中心縮
    const shell = this.part('shell', new THREE.Group());
    shell.position.set(0, 0.6, -0.3);
    const disk = lowBall(C.shell[0], 1, 3, [0.33, 0.5, 0.5]);
    shell.add(disk);
    for (const sx of [-1, 1]) {
      [[0.36, 0.085, 1], [0.23, 0.07, 2], [0.11, 0.055, 3]].forEach(([rad, tubeR, k]) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, tubeR, 4, 12), mat(C.shell[k]));
        ring.rotation.y = Math.PI / 2;
        ring.position.x = (0.235 + k * 0.04) * sx;
        shell.add(ring);
      });
      const gem = this.addCrystal(sx < 0 ? 'crystal_L' : 'crystal_R', crystal(crystalMat(C.gem), 0.08, 1.3), shell);
      gem.position.x = 0.4 * sx;
      gem.rotation.y = Math.PI / 2;
    }
    this.mount('shell', shell, V(0.4, -0.14, 0.12));
    this.mount('side', this.motion, V(0, 0.2, 0.05));
    this.neck = neck;
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 身體緩慢伸縮
    const stretch = Math.sin(t * 0.9 * speed) * 0.05;
    this.parts.foot.scale.z = 0.62 * (1 + stretch) * (1 - shrink * 0.12);
    // 頭：開心與點擊時抬頭；緊張時縮回殼邊
    const lift = happy * 0.08 + r * 0.14;
    this.neck.position.set(0, 0.18 + lift, 0.3 + stretch * 0.4 - shrink * 0.16);
    this.neck.rotation.x = -lift * 1.2 + shrink * 0.25;
    this.neck.rotation.z = Math.sin(t * 0.7 * speed) * 0.05;
    for (const a of this.antennae) {
      const { sx } = a.userData;
      a.rotation.z = Math.sin(t * (2 + happy * 5 + r * 8) * speed + sx) * (0.12 + happy * 0.12) * sx - shrink * 0.4 * sx;
      a.rotation.x = shrink * 0.6;
    }
    this.parts.shell.rotation.z = Math.sin(t * 0.9 * speed) * 0.02;
  }
}
