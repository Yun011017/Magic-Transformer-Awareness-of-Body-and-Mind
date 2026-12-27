// 07 浮光魟：有厚度的淡紫藍色身體，雙翼和身體連成一片、邊緣圓潤，漸細的捲曲尾巴，額頭及尾端薄荷色水晶
// 朝向：背面（臉）朝向鏡頭，頭朝上，像在水裡往上游
import * as THREE from 'three';
import { Creature, V, mat, crystal, crystalMat, Surface, buildFace, ease, span } from '../core.js';
import { TOP, BELLY, FORM, TAIL, rayGeometry, rayFit, finForm } from './ray_shape.js';
import { refit, settle, shift, boundsOf, motionsOf } from '../refit.js';

const Z = V(0, 0, 1);
const ROOT = 0.34, SPAN = 0.55, HINGE = -0.11; // 雙翼從 |x| = ROOT 開始彎，彎曲的中線高度
const UPRIGHT = new Set(['chart_star_map', 'bakery_croissant_case']); // 要正面看得到圖案的配件：移過去但不跟著肚子的斜面朝下
const RINGS = 17, SIDES = 9; // 尾巴的圈數、每圈點數
const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

export class GlowRay extends Creature {
  build() {
    const C = { gem: '#6fe3cf' };
    const fit = rayFit();
    const lean = this.part('lean', new THREE.Group());
    lean.position.y = 0.95;
    this.lean = lean;
    // 身體和雙翼是同一個封閉網格，拍翅時彎曲頂點
    const body = this.part('body', new THREE.Mesh(rayGeometry(), mat('#ffffff', { vertexColors: true, emissive: '#c9c6ff', emissiveIntensity: 0.2 })), lean); // 自發光：腹面和背面在陰影裡也維持淺色，和列印平台看到的一樣
    this.flat = Float32Array.from(body.geometry.attributes.position.array);

    // 雙鰭的掛點：固定在鰭根，掛在上面的配件由 flap() 逐件帶著走。
    // 裡面看不見的網格是配件量尺寸用的版型
    this.fins = [];
    for (const sx of [-1, 1]) {
      const pivot = this.part(sx < 0 ? 'fin_L' : 'fin_R', new THREE.Group(), lean);
      pivot.position.set(FORM.fin[0] * sx, FORM.fin[1], FORM.fin[2]);
      const form = new THREE.Mesh(finForm(), mat(TOP));
      form.name = 'fin_form';
      form.scale.x = sx;
      form.visible = false;
      form.raycast = () => {};
      pivot.add(form);
      pivot.userData = { sx };
      this.fins.push(pivot);
    }

    // 尾巴：一節一節的關節帶著一條由粗到細的管子，連續擺動
    let joint = this.part('tail', new THREE.Group(), lean);
    joint.position.set(0, -0.32 - TAIL.drop, 0);
    this.tailSegs = [joint];
    for (const [i, c] of [0, 0.15, 0.35, 0.55, 0.65, 0.7, 0.6].entries()) {
      const next = new THREE.Group();
      next.name = `tail_${i + 1}`;
      next.position.y = -0.1;
      next.rotation.z = c;
      next.userData.base = c;
      joint.add(next);
      this.tailSegs.push(next);
      joint = next;
    }
    const tube = new THREE.BufferGeometry(), faces = ((RINGS - 1) * 2 + 2) * SIDES - 4;
    tube.setAttribute('position', new THREE.BufferAttribute(new Float32Array(faces * 9), 3));
    this.tube = new THREE.Mesh(tube, mat(BELLY, { emissive: '#c9c6ff', emissiveIntensity: 0.2 }));
    this.tube.name = 'tail_skin';
    this.tube.frustumCulled = false;
    lean.add(this.tube);
    this.addCrystal('tail_crystal', crystal(crystalMat(C.gem), 0.0704), joint).position.y = -0.064;
    this.addCrystal('crystal', crystal(crystalMat(C.gem), 0.0926), lean).position.set(0, 0.395, fit.now.z(0, 0.35, true));

    // 配件依橢球版型設計（surf），穿上後再由 refit() 移到實際外形上
    const surf = (this.surf = new Surface(V(0, 0, 0), V(...FORM.R)));
    this.faceParts = buildFace(lean, surf, { skin: TOP, eyeX: 0.12, eyeY: 0.14, eyeR: 0.055, blushX: 0.2, blushY: 0.04, blushR: 0.045 });
    this.setFace(surf, fit);
    this.mount('head', lean, fit.move(surf.point(0, 0.27, 0.01)));
    this.mount('back', lean, fit.move(surf.point(-0.12, -0.1, 0)));
    this.mount('tail', this.tailSegs[3], V(0, -0.03, 0));
    this.flap(null);
    this.wag(0, 1, 0);
    this.actDur = 5.4;
    this.actStars = [0.45, 0.8];
  }

  // 五官：從正前方投影到新的臉上，正面看是圓的，側面看順著斜面
  setFace(surf, { now, normal }) {
    const F = this.faceParts, GROW = 1.1;
    const EYE = [[F.eyeX, F.eyeY], [0.172, 0.1]], BLUSH = [[F.blushX, F.blushY], [0.278, -0.026]], MID = [[0, F.eyeY], [0, EYE[1][1]]];
    const place = (node, [from, to], s) => {
      const move = (p) => {
        const x = to[0] * s + (p.x - from[0] * s) * GROW, y = to[1] + (p.y - from[1]) * GROW;
        return p.set(x, y, now.z(x, y, true) + (p.z - surf.local(p.x, p.y).z) * 0.9);
      };
      node.updateMatrix();
      // 先移動節點本身（眨眼、腮紅放大是以它為中心），再貼合每個網格
      const old = node.matrix.clone(), at = move(node.position.clone());
      node.position.copy(at); node.updateMatrix();
      const bake = (o, was, is) => {
        if (o.isMesh) {
          const g = (o.geometry = new THREE.BufferGeometry().copy(o.geometry)), P = g.attributes.position, inv = is.clone().invert(), v = V();
          for (let i = 0; i < P.count; i++) { move(v.fromBufferAttribute(P, i).applyMatrix4(was)).applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z); }
          g.computeVertexNormals();
        }
        for (const c of o.children) { c.updateMatrix(); bake(c, was.clone().multiply(c.matrix), is.clone().multiply(c.matrix)); }
      };
      bake(node, old, node.matrix);
    };
    const side = (node) => { node.updateMatrix(); const x = boundsOf(node, node.matrix, { chains: new Map() }).getCenter(V()).x; return Math.abs(x) < 0.02 ? 0 : Math.sign(x); };
    const put = (node, map) => { const s = side(node); place(node, s ? map : MID, s); };
    for (const l of F.lids) l.removeFromParent();
    for (const e of F.eyes) put(e, EYE);
    for (const g of [F.closed, F.happy]) for (const c of g.children) put(c, EYE);
    for (const b of F.blush.children) put(b, BLUSH);
    // 安撫表情的眉毛和嘟嘴：額頭是往後倒的斜面，靠近眼睛一點，看起來的距離才和其他生物一樣。
    // 眉毛依新的臉重畫一條平順的弧線（端點、中間貼著表面，跨過折角的地方整條墊高）
    const w = F.eyeR * GROW * 0.85, [ox, oy] = [EYE[1][0], 0.213];
    for (const c of F.sulky.children) {
      const s = side(c);
      if (!s) { place(c, [[0, F.eyeY - F.eyeR * 1.75], [0, 0.002]], s); continue; }
      const curve = new THREE.QuadraticBezierCurve3(...[[1, -0.3], [0.1, 0.16], [-0.8, 0.2]].map(([u, v]) => V((ox + u * w) * s, oy + v * w, now.z((ox + u * w) * s, oy + v * w, true))));
      const n = normal(ox * s, oy), lift = Math.max(...curve.getPoints(20).map((p) => (now.z(p.x, p.y, true) - p.z) * n.z)) + 0.004;
      for (const p of [curve.v0, curve.v1, curve.v2]) p.addScaledVector(n, lift);
      const [line, ...ends] = c.children;
      line.geometry = new THREE.TubeGeometry(curve, 12, 0.0082, 6, false);
      ends.forEach((e, i) => e.position.copy(curve.getPoint(i)));
    }
    // 半垂的眼睛和其他生物同一個做法：眼球、眼皮保持原形，整組貼著臉的斜面，不跟著斜面拉長
    for (const [i, eye] of F.eyes.entries()) {
      const s = i ? 1 : -1, [x, y] = EYE[1], lid = F.lids[i], n = normal(x * s, y);
      const at = V(x * s, y, now.z(x * s, y, true)).addScaledVector(n, -F.eyeR * GROW * 0.35);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(F.eyeR, 20, 14), eye.children[0].material);
      ball.name = 'eye_half';
      ball.scale.z = 0.75 / lid.scale.z;
      lid.add(ball);
      const turn = eye.quaternion.clone().invert();
      lid.position.copy(at).sub(eye.position).applyQuaternion(turn);
      lid.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(Z, n)).premultiply(turn);
      lid.scale.multiplyScalar(GROW);
      eye.add(lid);
    }
  }

  // 翼上離身體 s 的地方：中線位置（x 往外、y 往上）與角度
  station(s) {
    const c = this.curve, k = Math.max(0, Math.min(c.length - 1.001, (s / SPAN) * (c.length - 1))), i = Math.floor(k), f = k - i;
    return [0, 1, 2].map((m) => c[i][m] + (c[i + 1][m] - c[i][m]) * f);
  }
  // 拍翅：lift(s) 是翼上各處往上彎的角度；null = 攤平
  flap(lift) {
    const n = 16, ds = SPAN / n;
    this.curve = [[0, 0, 0]];
    for (let i = 1; i <= n; i++) { const [x, y] = this.curve[i - 1], a = lift ? lift((i - 0.5) / n) : 0; this.curve.push([x + Math.cos(a) * ds, y + Math.sin(a) * ds, lift ? lift(i / n) : 0]); }
    const g = this.parts.body.geometry, P = g.attributes.position, b = this.flat;
    for (let i = 0; i < b.length; i += 3) {
      const s = Math.abs(b[i]) - ROOT;
      if (s <= 0) continue;
      const [x, y, a] = this.station(s), r = b[i + 1] - HINGE;
      P.array[i] = Math.sign(b[i]) * (ROOT + x - Math.sin(a) * r);
      P.array[i + 1] = HINGE + y + Math.cos(a) * r;
    }
    P.needsUpdate = true;
    g.computeVertexNormals();
    // 掛在翼上的配件：跟著它所在位置的那一段走
    for (const f of this.fins) for (const o of f.children) {
      const ride = o.userData.ride;
      if (!ride) continue;
      const { sx } = f.userData, s = Math.max(0, ride.x * sx - ROOT), [x, y, a] = this.station(s), q = new THREE.Quaternion().setFromAxisAngle(Z, a * sx);
      const hub = V(sx * (ROOT + s), HINGE, 0);
      o.position.copy(ride.pos).add(f.position).sub(hub).applyQuaternion(q).add(V(sx * (ROOT + x), HINGE + y, 0)).sub(f.position);
      o.quaternion.copy(ride.quat).premultiply(q);
    }
  }

  // 尾巴：連續的波動，再把管子沿著關節重新鋪一次
  wag(phase, tight, amp) {
    const line = [];
    let x = 0, y = this.tailSegs[0].position.y, a = 0;
    this.tailSegs.forEach((s, i) => {
      if (i > 0) s.rotation.z = s.userData.base * tight + Math.sin(phase - i * 0.7) * amp;
      a += s.rotation.z;
      const at = (d) => [x + Math.sin(a) * d, y - Math.cos(a) * d]; // 關節往下 d 的位置
      if (i === 0) line.push(at(-0.07));
      line.push(at(i < 7 ? 0.05 : 0.009));
      [x, y] = at(0.1);
    });
    const pt = (k) => line[Math.max(0, Math.min(line.length - 1, k))];
    const spine = Array.from({ length: RINGS }, (_, i) => {
      const q = (i / (RINGS - 1)) * (line.length - 1), k = Math.min(line.length - 2, Math.floor(q)), f = q - k;
      return [0, 1].map((m) => { const [p0, p1, p2, p3] = [pt(k - 1)[m], pt(k)[m], pt(k + 1)[m], pt(k + 2)[m]]; return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3); });
    });
    const rings = spine.map((p, i) => {
      const b = spine[Math.max(0, i - 1)], c = spine[Math.min(RINGS - 1, i + 1)], l = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, r = TAIL.radius(i / (RINGS - 1));
      return Array.from({ length: SIDES }, (_, k) => { const t = (k / SIDES) * Math.PI * 2, u = Math.cos(t) * r; return [p[0] - ((c[1] - b[1]) / l) * u, p[1] + ((c[0] - b[0]) / l) * u, Math.sin(t) * r]; });
    });
    const P = this.tube.geometry.attributes.position;
    let at = 0;
    const tri = (...list) => { for (const v of list) { P.array.set(v, at); at += 3; } };
    for (let i = 0; i + 1 < RINGS; i++) for (let k = 0; k < SIDES; k++) { const n = (k + 1) % SIDES, A = rings[i], B = rings[i + 1]; tri(A[k], B[n], B[k]); tri(A[k], A[n], B[n]); }
    const A = rings[0], B = rings[RINGS - 1];
    for (let k = 1; k + 1 < SIDES; k++) { tri(A[0], A[k + 1], A[k]); tri(B[0], B[k], B[k + 1]); }
    P.needsUpdate = true;
    this.tube.geometry.computeVertexNormals();
  }

  // 攤平、擺正的固定姿勢（3D 列印用）
  rest() {
    this.lean.rotation.set(0, 0, 0);
    this.lean.position.x = 0;
    this.flap(null);
  }

  // 身體在方向 t（0 = 正前方）、高度 y 的半徑：披風照這個裁
  girth(t, y) {
    const { now } = rayFit(), sx = Math.sin(t), cz = Math.cos(t), front = cz >= 0;
    let r = 0;
    for (; r < 0.9; r += 0.008) { const x = sx * r, [lo, hi] = now.span(x); if (y < lo || y > hi || Math.abs(cz * r) > Math.max(0, now.z(x, y, front) * (front ? 1 : -1))) break; }
    return r;
  }
  // 翅膀在離中心 x 處的切面輪廓（攤平時），給繞在翅膀上的帶子用
  wing(x) {
    const { now } = rayFit(), [lo, hi] = now.span(x), N = 9, pt = [];
    for (const front of [true, false]) for (let i = 0; i <= N; i++) { const k = front ? i : N - i, y = (lo + hi) / 2 + ((hi - lo) / 2) * 0.985 * Math.cos((k / N) * Math.PI); pt.push(V(x, y, now.z(x, y, front))); }
    const line = pt.map((p, i) => { const a = pt[(i + pt.length - 1) % pt.length], b = pt[(i + 1) % pt.length]; return { p, n: V(0, b.z - a.z, a.y - b.y).normalize() }; });
    return { x, fin: V(...FORM.fin), line };
  }
  // 版型上的一點 → 實際外形上的位置
  place(p) { return rayFit().move(p); }

  // 穿上配件：從橢球版型移到實際外形。配件建好、掛到部位之前呼叫一次
  refit(obj) {
    if (obj.userData.rigid) return obj; // 雨傘、遮棚、泡泡：已經照實際外形擺好，不變形
    const fit = rayFit(), K = motionsOf(obj), I = new THREE.Matrix4(), { R } = FORM;
    // 版型上的法線 → 新表面的法線
    const formNormal = (p) => (Math.abs(p.x) < R[0] && Math.abs(p.y) < R[1] ? V(p.x / R[0] ** 2, p.y / R[1] ** 2, p.z / R[2] ** 2).normalize() : V(0, 0, Math.sign(p.z) || 1));
    const body = {
      move: fit.move, small: 0.15,
      turn: (from, to) => (Math.abs(from.z) < 0.04 || from.y > fit.was.span(from.x)[1] || from.y < fit.was.span(from.x)[0] ? null : new THREE.Quaternion().setFromUnitVectors(formNormal(from), fit.normal(to.x, to.y, from.z > 0))),
    };
    // 尾巴上的配件：往外撐開到新的粗細
    const grow = TAIL.radius(3.5 / 8) - TAIL.form(3.5 / 8);
    const tail = { small: 0, move: (p) => { const d = Math.hypot(p.x, p.z); if (d > 1e-6 && d < 0.16) { p.x += (p.x / d) * grow; p.z += (p.z / d) * grow; } return p; } };

    obj.updateMatrix();
    const box = boundsOf(obj, obj.matrix, K), size = box.getSize(V()), c = box.getCenter(V());
    const around = box.min.z < -0.05 && box.max.z > 0.05 && size.z > 0.25;
    // 整件都在同一面的配件（別針、星盤、書…）整件移過去，不逐點變形
    if (!box.isEmpty() && size.x < 0.42 && size.y < 0.5 && !around && Math.abs(c.z) > 0.04) { const to = fit.move(c.clone()); shift(obj, I, c, to, UPRIGHT.has(obj.name) ? null : body.turn(c, to)); }
    else refit(obj, I, body, K);
    for (const [part, host] of obj.userData.extra || []) {
      const fin = this.fins.includes(part);
      refit(host, fin ? I.clone().makeTranslation(...part.position.toArray()) : I, fin ? body : tail, K);
      if (!fin) continue;
      host.updateMatrix();
      const x = boundsOf(host, host.matrix, K).getCenter(V()).x + part.position.x;
      host.userData.ride = { x, pos: host.position.clone(), quat: host.quaternion.clone() };
    }
    settle(K);
    return obj;
  }

  animate(P) {
    const { t, speed, happy, shrink, r } = P;
    // 雙翼上下波動，波從身體往翼尖傳；開心時大幅拍動；緊張時往下收攏
    const rate = (1.6 + happy * 2 + r * 4) * speed, amp = 0.32 + happy * 0.2 + r * 0.25;
    // 表演「翻身滑翔」：先往兩邊各滑一段、大大拍翼 → 雙翼收攏轉一整圈露出肚子 → 張開翅膀停住
    const a = P.act, sweep = span(a, 0.03, 0.12, 0.38, 0.48), tuck = span(a, 0.42, 0.52, 0.7, 0.8), show = span(a, 0.74, 0.82, 0.9, 1);
    this.flap((k) => smooth(k * 1.6) * (Math.sin(t * rate - k * 1.1) * amp * (1 - shrink * 0.6) * (1 - Math.max(sweep, tuck, show)) - shrink * 0.75
      + sweep * Math.sin(a * 48 - k * 1.1) * 0.6 - tuck * 0.55 + show * 0.4));
    this.wag(t * 2 * speed, 1 + shrink * 0.5 - tuck * 0.35, 0.12 + sweep * 0.12);
    // 開心：滑翔（左右滑動＋側傾）
    const glide = happy * Math.sin(t * 1.5) + r * Math.sin(P.react * Math.PI * 2);
    this.lean.position.x = glide * 0.25;
    this.lean.rotation.z = -glide * 0.25;
    this.lean.rotation.x = shrink * 0.2;
    const side = sweep * Math.sin(ease(a, 0.03, 0.48) * Math.PI * 2);
    this.lean.position.x += side * 0.16;
    this.lean.rotation.z -= side * 0.36;
    this.lean.rotation.y = ease(a, 0.46, 0.78) * Math.PI * 2;
    if (a > 0.76 && a < 0.97) this.showFace({ smile: true, rosy: 1 });
  }

  // 半垂的眼睛自帶眼球（見 setFace），原本的眼球先收起來
  showFace(o) {
    super.showFace(o);
    for (const e of this.faceParts.eyes) e.children[0].visible = !o.sulk;
  }
}
