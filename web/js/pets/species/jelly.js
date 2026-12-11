// 04 星鈴水母：粉藍色傘狀身體、波浪傘緣、五條短觸手、下方懸掛淡紫色水晶
import * as THREE from 'three';
import { Creature, V, mat, crystal, crystalMat, Surface, buildFace } from '../core.js';

const BELL_Y = 0.86; // 傘體高度（觸手末端剛好離地）

export class StarJelly extends Creature {
  build() {
    const C = { bell: '#b8c7f4', rim: '#cfc7f6', tent: '#aebfef', gem: '#b79cf0' };
    const bell = this.part('bell', new THREE.Group());
    bell.position.y = BELL_Y;
    // 傘體：圓頂旋轉體（低多邊形）
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.sin(a) * 0.5 + 0.0001, Math.cos(a) * 0.5));
    }
    pts.push(new THREE.Vector2(0.52, -0.04));
    const dome = new THREE.Mesh(new THREE.LatheGeometry(pts.reverse(), 16), mat(C.bell, { side: THREE.DoubleSide }));
    dome.name = 'bell_dome';
    bell.add(dome);
    // 波浪傘緣
    const rimGeo = new THREE.TorusGeometry(0.52, 0.075, 6, 72);
    const p = rimGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const a = Math.atan2(y, x);
      p.setZ(i, p.getZ(i) * 0.7 + Math.sin(a * 10) * 0.03);
    }
    rimGeo.computeVertexNormals();
    const rim = new THREE.Mesh(rimGeo, mat(C.rim));
    rim.name = 'bell_rim';
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -0.03;
    bell.add(rim);
    // 傘底
    const under = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), mat(C.rim, { side: THREE.DoubleSide }));
    under.rotation.x = Math.PI / 2;
    under.position.y = -0.03;
    bell.add(under);

    // 五條觸手：前後排成一列，中間最長；每條各自擺動
    this.tents = [];
    const lens = [0.4, 0.5, 0.58, 0.5, 0.4];
    lens.forEach((len, i) => {
      const x = (i - 2) * 0.155;
      const pivot = this.part(`tentacle_${i + 1}`, new THREE.Group(), bell);
      pivot.position.set(x, -0.06, 0.08 - Math.abs(i - 2) * 0.06);
      pivot.rotation.z = (i - 2) * 0.07;
      const tm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, len, 3, 7), mat(C.tent));
      tm.position.y = -len / 2 - 0.04;
      pivot.add(tm);
      pivot.userData = { base: pivot.rotation.z, i };
      this.tents.push(pivot);
    });
    // 懸掛的水晶
    const hang = this.part('crystal_hanger', new THREE.Group(), bell);
    hang.position.set(0, -0.08, 0.2);
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 4), mat('#d9d0f7'));
    thread.position.y = -0.05;
    hang.add(thread);
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.075, 1.3), hang).position.y = -0.17;

    const surf = (this.surf = new Surface(V(0, 0, 0), V(0.5, 0.5, 0.5)));
    this.faceParts = buildFace(bell, surf, { skin: C.bell, eyeX: 0.16, eyeY: 0.2, eyeR: 0.06, blushX: 0.27, blushY: 0.09, blushR: 0.05 });
    this.mount('head', bell, V(0, 0.49, 0));
    this.mount('head_side', bell, surf.point(0.3, 0.3, 0.0));
    this.mount('neck', bell, V(0, -0.03, 0)); // 傘緣
    this.bell = bell;
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 傘體收縮：平靜慢、開心彈動、緊張時縮小
    const pulse = Math.sin(t * 1.8 * speed);
    const sq = 1 + pulse * (0.04 + happy * 0.04) + r * 0.12 * Math.sin(P.react * Math.PI * 4);
    this.bell.scale.set(sq * (1 - shrink * 0.08), (2 - sq) * (1 - shrink * 0.1), sq * (1 - shrink * 0.08));
    this.bell.position.y = BELL_Y + Math.max(0, -pulse) * 0.03 + happy * Math.abs(Math.sin(t * 3)) * 0.06 + r * 0.15;
    // 觸手與水晶各自擺動
    for (const tn of this.tents) {
      const { base, i } = tn.userData;
      tn.rotation.z = base * (1 - shrink * 0.7) + Math.sin(t * 2 * speed - i * 0.8) * (0.12 + happy * 0.1);
      tn.rotation.x = Math.sin(t * 1.6 * speed + i) * 0.1 + shrink * 0.35;
    }
    const h = this.parts.crystal_hanger;
    h.rotation.z = Math.sin(t * 1.3 * speed + 1) * 0.15;
    h.rotation.x = Math.sin(t * 1.1 * speed) * 0.1;
  }
}
