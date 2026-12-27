// 08 晶殼蝸：奶油白至淡紫色身體、兩根短觸角、粉紫色幾何螺旋殼，殼上嵌薄荷色水晶
import * as THREE from 'three';
import { Creature, V, mat, lowBall, tube, crystal, crystalMat, Surface, buildFace, paintVertices, ease, span, bump } from '../core.js';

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
    this.shellKids = shell.children.length; // 殼自己的零件數，多出來的就是配件
    this.actDur = 6;
    this.actStars = [0.78, 0.92];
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

    // 表演「縮殼轉圈圈」：頭和觸角縮進殼裡 → 轉到側邊露出螺旋，殼像輪子滾一圈 → 轉回來先伸出一根觸角、再伸另一根探路 → 整顆頭冒出來
    const k = P.act, shell = this.parts.shell, foot = this.parts.foot;
    const hide = span(k, 0.04, 0.18, 0.7, 0.8), look = [span(k, 0.56, 0.61, 0.72, 0.78), span(k, 0.63, 0.68, 0.72, 0.78)], tada = bump((k - 0.74) / 0.18);
    this.neck.scale.setScalar(1 - hide * 0.42);
    this.neck.position.y += -hide * 0.02 + tada * 0.1;
    this.neck.position.z -= hide * (0.36 - look[0] * 0.05 - look[1] * 0.06);
    this.neck.rotation.x += hide * 0.2 - tada * 0.12;
    foot.scale.z *= 1 - hide * 0.3;
    foot.position.z = -0.05 - hide * 0.12;
    this.antennae.forEach((a, i) => {
      const inside = hide * (1 - look[i]);
      a.scale.setScalar(Math.max(0.05, 1 - inside * 0.95 + look[i] * hide * 0.9));
      a.rotation.x += look[i] * hide * 1.15; // 從殼口往前伸，不從殼頂穿出來
      a.rotation.z += look[i] * hide * Math.sin(k * 60 + i) * 0.25;
    });
    // 殼上有遮棚、披肩這類配件時改成前後搖，配件才不會轉到地板下
    const loaded = shell.children.length > this.shellKids;
    shell.rotation.x = loaded ? span(k, 0.18, 0.24, 0.42, 0.5) * Math.sin((k - 0.18) * 48) * 0.28 : ease(k, 0.22, 0.48) * Math.PI * 2;
    this.actor.rotation.y = -0.95 * span(k, 0.14, 0.24, 0.47, 0.57);
    shell.position.y = 0.6 + bump((k - 0.2) / 0.13) * 0.05 + bump((k - 0.33) / 0.13) * 0.05;
    this.actor.rotation.z = span(k, 0.18, 0.24, 0.42, 0.5) * Math.sin((k - 0.18) * 50) * 0.07;
    if (k > 0.75 && k < 0.97) this.showFace({ smile: true, rosy: 1 });
  }
}
