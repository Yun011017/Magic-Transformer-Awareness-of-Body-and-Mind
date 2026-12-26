// 01 月眠兔：淡紫色球形身體、長垂耳、小圓腳、額頭薄荷色水晶，坐在淡黃色月牙上
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace, ease, span, bump } from '../core.js';

// 月牙：外緣圓弧＋內緣（中間厚、兩端尖）擠出成低多邊形
function moonGeometry() {
  const s = new THREE.Shape();
  const N = 18, a0 = Math.PI * 0.97, a1 = Math.PI * 2.03, R = 0.52;
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N;
    const p = [Math.cos(a) * R, Math.sin(a) * R];
    i ? s.lineTo(...p) : s.moveTo(...p);
  }
  for (let i = N; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / N;
    const r = R - 0.2 * Math.sin((Math.PI * i) / N);
    s.lineTo(Math.cos(a) * r, Math.sin(a) * r + 0.035);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -0.065);
  return g;
}

export class MoonRabbit extends Creature {
  build() {
    const C = { body: '#d3c8f3', ear: '#ddc9f4', moon: '#f7e4a2', gem: '#6fe3cf' };
    // 月牙（獨立物件，可隱藏）
    const moon = this.part('moon', new THREE.Mesh(moonGeometry(), mat(C.moon)));
    moon.position.set(0, 0.6, 0.1);

    const bodyPivot = this.part('bodyPivot', new THREE.Group());
    bodyPivot.position.set(0, 0.3, 0);
    const BC = V(0, 0.36, 0), BR = V(0.36, 0.36, 0.34);
    const body = this.part('body', lowBall(C.body, 1, 3, [BR.x, BR.y, BR.z]), bodyPivot);
    body.position.copy(BC);
    const surf = (this.surf = new Surface(BC, BR));

    // 長垂耳：從頭頂往外上方長，末端往下垂
    this.ears = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'ear_L' : 'ear_R', new THREE.Group(), bodyPivot);
      // 耳根在頭頂兩側；寬扁的長耳先略高過頭頂，再往外下方垂到臉頰外側
      pivot.position.set(0.24 * sx, BC.y + 0.3, -0.06);
      const ear = lowBall(C.ear, 1, 2, [0.12, 0.37, 0.06]);
      ear.position.set(0.2 * sx, -0.14, 0);
      ear.rotation.set(0, 0.25 * sx, 0.78 * sx);
      pivot.add(ear);
      pivot.userData.sx = sx;
      this.ears.push(pivot);
    }
    // 小圓手（抓著月牙）與腳
    for (const sx of [-1, 1]) {
      const paw = this.part(sx < 0 ? 'paw_L' : 'paw_R', lowBall(C.body, 0.085, 2), bodyPivot);
      paw.position.copy(surf.point(0.15 * sx, -0.27, 0.03));
    }
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.075, 1.2), bodyPivot).position.copy(surf.point(0, 0.24, 0.035));
    this.faceParts = buildFace(bodyPivot, surf, { skin: C.body, eyeX: 0.135, eyeY: 0.06, eyeR: 0.055, blushX: 0.21, blushY: -0.06, blushR: 0.045 });

    this.mount('head', bodyPivot, V(0, BC.y + BR.y - 0.02, 0));
    this.mount('neck', bodyPivot, surf.point(0, -0.2, 0.01));
    this.mount('back', bodyPivot, V(0, BC.y + 0.02, -BR.z + 0.02));
    this.bodyPivot = bodyPivot;
    this.actDur = 5.6;
    this.actStars = [0.7, 0.88];
  }

  animate(P) {
    const { t, speed, happy, comfort, shrink, r } = P;
    // 月牙輕晃
    this.parts.moon.rotation.z = Math.sin(t * 0.8 * speed) * 0.06;
    this.parts.moon.rotation.x = Math.sin(t * 0.6 * speed) * 0.03;
    // 開心或點擊：從月牙上輕跳
    const hop = Math.abs(Math.sin(t * 5)) * 0.08 * happy + r * 0.25;
    this.bodyPivot.position.y = 0.3 + hop;
    this.bodyPivot.rotation.z = this.parts.moon.rotation.z * 0.5;
    // 耳朵：平靜慢擺；開心時往上翹；緊張時往下貼
    this.ears.forEach((e, i) => {
      const sx = e.userData.sx;
      const sway = Math.sin(t * 1.3 * speed + i) * 0.06;
      e.rotation.z = sx * (0.3 * happy + 0.3 * r - 0.12 * shrink + sway);
      e.rotation.x = -0.35 * shrink + 0.1 * comfort;
    });

    // 表演「月亮溜滑梯」：在月牙的弧面上來回滑兩趟，月牙跟著翹；最後蹲一下、轉一圈跳起來，落回月牙
    const k = P.act, body = this.bodyPivot;
    const go = span(k, 0.02, 0.1, 0.54, 0.62), lean = go * Math.sin(ease(k, 0.02, 0.62) * Math.PI * 4) * 0.55;
    const crouch = bump((k - 0.6) / 0.1) + bump((k - 0.86) / 0.1) * 0.8, jump = bump((k - 0.68) / 0.2);
    body.position.x = Math.sin(lean) * 0.34;
    body.position.y += (1 - Math.cos(lean)) * 0.34 + jump * 0.22 - crouch * 0.03;
    body.rotation.z -= lean * 0.75;
    body.rotation.y = ease(k, 0.68, 0.88) * Math.PI * 2;
    body.scale.set(1 + crouch * 0.05, 1 - crouch * 0.1, 1 + crouch * 0.05);
    this.parts.moon.rotation.z -= lean * 0.45;
    this.parts.moon.position.y = 0.6 - bump((k - 0.86) / 0.12) * 0.05;
    // 耳朵慢半拍，往反方向甩；跳起來時往上飛
    for (const e of this.ears) e.rotation.z += lean * 0.45 + e.userData.sx * jump * 0.55;
    if (k > 0.66 && k < 0.95) this.showFace({ smile: true, rosy: 1 });
  }
}
