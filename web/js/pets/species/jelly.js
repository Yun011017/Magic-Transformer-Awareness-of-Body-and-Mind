// 04 星鈴水母：粉藍色傘狀身體、波浪傘緣、五條短觸手、下方懸掛淡紫色水晶
import * as THREE from 'three';
import { Creature, V, mat, crystal, crystalMat, Surface, buildFace, starGeometry, ease, span, bump } from '../core.js';

const BELL_Y = 0.86; // 傘體高度（觸手末端剛好離地）
// 表演後半段「飛起轉圈」：進度 k 時飛多高（0→1）、轉到幾度（共兩圈）
const flyAt = (k) => span(k, 0.46, 0.6, 0.8, 0.98);
const spinAt = (k) => ease(k, 0.48, 0.92) * Math.PI * 4;
const LIFT = 0.24, ORBIT = 0.13;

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
    // 表演用的鈴聲波紋：平常藏起來
    this.rings = [0, 1, 2].map((i) => {
      const g = this.part(`act_ring_${i + 1}`, new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 5, 40), mat('#fff0b8', { transparent: true, opacity: 0.8, emissive: '#ffe08a', emissiveIntensity: 0.7, depthWrite: false, name: `ring${i}` })), this.actor);
      g.material = g.material.clone(); // 每圈各自淡出
      g.rotation.x = Math.PI / 2;
      g.visible = false;
      g.scale.setScalar(0.001); // 藏起來時縮成一點，量外形才不會算進去
      return g;
    });
    // 飛起轉圈時灑下的光點：沿著飛過的路徑一顆一顆出現，慢慢飄落
    const starGeo = starGeometry(0.078, 0.016);
    this.trail = Array.from({ length: 16 }, (_, i) => {
      const c = ['#ffe9a8', '#ffc2e2', '#bff3ea'][i % 3];
      const st = this.part(`act_trail_${i + 1}`, new THREE.Mesh(starGeo, mat(c, { emissive: c, emissiveIntensity: 0.4 })), this.root);
      st.visible = false;
      st.scale.setScalar(0.001);
      return st;
    });
    this.actDur = 7;
    this.actStars = [0.56, 0.86];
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

    // 表演「搖鈴小仙子」：身體當鈴鐺左右搖，水晶是鈴舌，敲一下就盪出一圈聲波
    // → 觸手收攏往上一衝 → 觸手像裙襬張開，轉兩圈繞著飛、灑下光點 → 慢慢飄下來
    const k = P.act;
    const ringing = span(k, 0.03, 0.08, 0.33, 0.41), swing = Math.sin(ease(k, 0.03, 0.41) * Math.PI * 4) * ringing;
    const squeeze = bump((k - 0.38) / 0.12), dart = span(k, 0.46, 0.54, 0.56, 0.64), open = span(k, 0.53, 0.63, 0.84, 0.99);
    const fly = flyAt(k), spin = spinAt(k);
    this.bell.rotation.z = swing * 0.26;
    this.bell.scale.x *= 1 + squeeze * 0.1 - dart * 0.08 + open * 0.05; this.bell.scale.z *= 1 + squeeze * 0.1 - dart * 0.08 + open * 0.05;
    this.bell.scale.y *= 1 - squeeze * 0.16 + dart * 0.1;
    this.motion.position.y += fly * LIFT;
    this.actor.position.set(Math.sin(spin) * ORBIT * fly, 0, (Math.cos(spin) - 1) * ORBIT * fly);
    this.actor.rotation.set(0, spin, open * 0.13);
    h.rotation.z -= swing * 0.95;
    h.rotation.x -= open * 0.5; // 轉起來時水晶往外甩
    for (const tn of this.tents) {
      const { i } = tn.userData, side = i - 2;
      tn.rotation.z += -swing * 0.4 + side * (open * 0.24 - dart * 0.06);
      tn.rotation.x += open * (i % 2 ? 0.5 : -0.4);
    }
    this.trail.forEach((st, i) => {
      const at = 0.5 + i * 0.024, life = (k - at) / 0.17, a = spinAt(at) + Math.PI * 0.9;
      st.visible = life > 0 && life < 1;
      st.scale.setScalar(st.visible ? Math.min(1, life * 6) * (1 - life * life) : 0.001);
      st.position.set(Math.sin(spinAt(at)) * ORBIT + Math.sin(a) * 0.64, this.hover + BELL_Y - 0.12 + flyAt(at) * LIFT - life * 0.3 + (i % 4) * 0.05, Math.cos(a) * 0.64);
      st.rotation.set(0, 0.3, life * 3 + i);
    });
    this.rings.forEach((g, i) => {
      const u = ease(k, 0.09 + i * 0.09, 0.26 + i * 0.09);
      g.visible = u > 0 && u < 1;
      g.position.y = BELL_Y - 0.02 + this.motion.position.y;
      g.scale.setScalar(g.visible ? 0.5 + u * 0.32 : 0.001);
      g.material.opacity = 0.85 * (1 - u);
    });
    if (k > 0.5 && k < 0.97) this.showFace({ smile: true, rosy: 1 });
  }
}
