// 07 浮光魟：淡紫藍色寬扁菱形身體、從身體兩側寬廣展開的雙鰭、細長漸細的小捲尾、額頭及尾端薄荷色水晶
// 朝向：背面（臉）朝向鏡頭，頭朝上，像在水裡往上游
//
// 比例（以中央身體寬度 W 為基準）：正面高度約 0.9W、厚度約 0.3W、含雙鰭總寬約 2.4W、尾巴沿中心線約 1.4W
// 身體、雙鰭、尾巴各自建模，不靠整體縮放壓扁。
import * as THREE from 'three';
import { Creature, V, mat, lowBall, crystal, crystalMat, Surface, buildFace } from '../core.js';

const TOP = '#b7b4f4', BELLY = '#d3d1f8';
// 中央身體：半寬 A、上半高 BT、下半高 BB、正面厚度 ZF、背面厚度 ZB
const A = 0.31, BT = 0.285, BB = 0.27, ZF = 0.1, ZB = 0.085;
// 略帶菱形的輪廓：超橢圓指數（越小越尖）；頭部圓潤收尖、下方往尾巴收
const PT = 1.38, PB = 1.55;
const sup = (c, s, p) => Math.pow(Math.pow(Math.abs(c), p) + Math.pow(Math.abs(s), p), -1 / p);
const outline = (phi) => {
  const c = Math.cos(phi), s = Math.sin(phi);
  const r = sup(c, s, s >= 0 ? PT : PB);
  return [A * r * c, (s >= 0 ? BT : BB) * r * s];
};

// 扁平身體表面：五官、水晶、配件都貼在這個表面上（輪廓是菱形，厚度沿半徑方向變薄）
class RaySurface extends Surface {
  constructor() { super(V(0, 0, 0), V(A, (BT + BB) / 2, ZF)); }
  // 表面座標 (x, y) → 對應的「輪廓比例」ρ（0 在中心、1 在邊緣）
  rho(x, y) {
    const b = y >= 0 ? BT : BB;
    const phi = Math.atan2(y / b, x / A);
    const [ox, oy] = outline(phi);
    const edge = Math.hypot(ox / A, oy / b);
    return Math.hypot(x / A, y / b) / edge;
  }
  local(x, y, back = false) {
    const k = Math.max(0, 1 - this.rho(x, y) ** 2);
    return V(x, y, (back ? -ZB : ZF) * Math.sqrt(k));
  }
  normal(x, y, back) {
    // z = h(x,y)：正面法線 (-hx, -hy, 1)，背面朝 -z
    const e = 0.004, s = back ? -1 : 1;
    const hx = (this.local(x + e, y, back).z - this.local(x - e, y, back).z) / (2 * e);
    const hy = (this.local(x, y + e, back).z - this.local(x, y - e, back).z) / (2 * e);
    return V(-hx * s, -hy * s, s).normalize();
  }
}

// 鰭：根部（x=0）埋進身體側面、寬度約與身體同高，往 +x 逐漸變窄變薄，末端柔和收尖
const FIN_L = 0.62, FIN_X = 0.12;
// 頂點顏色：上面淡紫藍、下方腹面淺色，中間柔和漸層（不做鋸齒交界）
const ct = new THREE.Color(TOP), cb = new THREE.Color(BELLY);
const shade = (y, back) => (back ? cb.clone() : ct.clone().lerp(cb, THREE.MathUtils.smoothstep(-y, 0.02, 0.13)));
function finGeometry() {
  const U = 10, S = 10, pos = [], col = [];
  const sec = (u) => ({
    top: 0.2 * (1 - u) + 0.075 * Math.sin(Math.PI * u) * Math.pow(1 - u, 0.3),   // 上緣：從頭側一路順到鰭尖，和身體連成一片
    bot: -0.215 * Math.pow(1 - u, 1.25),                       // 下緣：從身體下側往外收到鰭尖
    th: 0.075 * Math.pow(1 - u, 0.85) + 0.004,              // 厚度：根部厚、末端薄
    x: FIN_L * u,
    sag: -0.035 * u * u,                                     // 鰭尖略往後彎
  });
  const pt = (i, k) => {
    const u = i / U, s = sec(u);
    const t = (k / S) * Math.PI * 2;
    const mid = (s.top + s.bot) / 2, half = (s.top - s.bot) / 2;
    return [s.x, mid + half * Math.cos(t), s.sag + s.th * Math.sin(t)];
  };
  for (let i = 0; i < U; i++) for (let k = 0; k < S; k++) {
    const q = [pt(i, k), pt(i + 1, k), pt(i, k + 1), pt(i + 1, k + 1)];
    for (const t of [[0, 2, 1], [1, 2, 3]]) for (const j of t) {
      const c = shade(q[j][1], q[j][2] < -0.01);
      pos.push(...q[j]); col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// 中央身體：極座標網格（φ 繞一圈、ρ 由中心到邊緣），正反兩面在邊緣接合
function bodyGeometry() {
  const N = 32, M = 7, pos = [], col = [];
  const P = (i, j, back) => {
    const phi = (i / N) * Math.PI * 2, rho = j / M;
    const [ox, oy] = outline(phi);
    const z = (back ? -ZB : ZF) * Math.sqrt(Math.max(0, 1 - rho * rho));
    return [ox * rho, oy * rho, z];
  };
  for (const back of [false, true]) for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const q = [P(i, j, back), P(i + 1, j, back), P(i, j + 1, back), P(i + 1, j + 1, back)];
    const tris = back ? [[0, 2, 1], [1, 2, 3]] : [[0, 1, 2], [1, 3, 2]];
    for (const t of tris) for (const k of t) { const c = shade(q[k][1], back); pos.push(...q[k]); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// 尾巴：從身體後下方中央長出，一節一節漸細，最後幾節小幅捲起
const TAIL_SEG = 0.11;
const TAIL_CURL = [0, 0.12, 0.25, 0.38, 0.5, 0.6, 0.62];
const tailR = (i) => 0.038 - i * 0.0036;

export class GlowRay extends Creature {
  build() {
    const C = { gem: '#6fe3cf' };
    const lean = this.part('lean', new THREE.Group());
    lean.position.y = 0.95;
    lean.rotation.x = -0.15;
    const body = new THREE.Mesh(bodyGeometry(), mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
    this.part('body', body, lean);
    const surf = (this.surf = new RaySurface());

    // 雙鰭：轉軸在鰭根（身體側面內側），鰭根埋在身體裡，上下波動時不會露出縫
    this.fins = [];
    const fg = finGeometry();
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'fin_L' : 'fin_R', new THREE.Group(), lean);
      pivot.position.set(FIN_X * sx, 0.0, -0.005);
      const fin = new THREE.Mesh(fg, mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
      fin.scale.x = sx;
      pivot.add(fin);
      pivot.userData = { sx };
      this.fins.push(pivot);
    }
    // 細長尾巴：根部一顆圓球和身體平順銜接
    let parent = this.part('tail', new THREE.Group(), lean);
    parent.position.set(0, -BB + 0.035, -0.012);
    parent.add(lowBall(BELLY, tailR(0) * 1.15, 1));
    this.tailSegs = [parent];
    TAIL_CURL.forEach((c, i) => {
      const r0 = tailR(i), r1 = tailR(i + 1);
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, TAIL_SEG, 7), mat(BELLY));
      seg.position.y = -TAIL_SEG / 2;
      parent.add(seg);
      const next = new THREE.Group();
      next.name = `tail_${i + 1}`;
      next.position.y = -TAIL_SEG;
      next.rotation.z = c;
      next.add(lowBall(BELLY, r1, 1)); // 關節小圓球，彎曲時不出現斷層
      parent.add(next);
      next.userData.base = c;
      this.tailSegs.push(next);
      parent = next;
    });
    this.addCrystal('tail_crystal', crystal(crystalMat(C.gem), 0.042, 1.25), parent).position.y = -0.035;
    // 額頭水晶：貼在頭部前端的表面上，不往上凸出成尖角
    const gem = this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.05, 1.15), lean);
    gem.position.copy(surf.point(0, 0.2, 0.012));
    surf.orient(gem, 0, 0.2);

    this.faceParts = buildFace(lean, surf, { skin: TOP, eyeX: 0.105, eyeY: 0.07, eyeR: 0.05, blushX: 0.178, blushY: -0.012, blushR: 0.04 });
    this.mount('head', lean, surf.point(0, 0.2, 0.01));
    this.mount('back', lean, surf.point(-0.1, -0.08, 0, true));
    this.mount('tail', this.tailSegs[4], V(0, -0.02, 0));
    this.lean = lean;
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 雙鰭柔和前後波動；開心時滑翔大幅擺動；緊張時往前包起
    const rate = (1.6 + happy * 2 + r * 4) * speed;
    for (const f of this.fins) {
      const { sx } = f.userData;
      f.rotation.y = (Math.sin(t * rate) * (0.32 + happy * 0.2 + r * 0.28) - shrink * 0.6) * -sx;
      f.rotation.z = Math.sin(t * rate - 0.8) * 0.06 * sx;
    }
    // 尾巴：連續的波動
    this.tailSegs.forEach((s, i) => {
      if (i === 0) return;
      s.rotation.z = s.userData.base * (1 + shrink * 0.5) + Math.sin(t * 2 * speed - i * 0.7) * 0.1;
    });
    // 開心：滑翔（左右滑動＋側傾）
    const glide = happy * Math.sin(t * 1.5) + r * Math.sin(P.react * Math.PI * 2);
    this.lean.position.x = glide * 0.25;
    this.lean.rotation.z = -glide * 0.25;
    this.lean.rotation.x = -0.15 + shrink * 0.2;
  }
}
