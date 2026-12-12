// 垂墜與飄動：配件的二次動態（程序式、輕量，不用物理引擎）
//
//   Dangle  吊飾／水滴／流蘇：以掛點為支點的阻尼彈簧擺。永遠往世界的「下方」垂，
//           掛點被帶著移動（振翅、跳、擺尾）時會延遲回擺，停下來後慢慢回到靜止。
//   Chain   珠鏈：兩端固定，中段沿下垂弧線排珠（實例化），下垂的弧心也是一個小彈簧。
//   Flutter 飄帶、薄紗、衣襬：頂點變形。每個頂點有權重 w（固定處 0 → 自由端 1），
//           位移 = w² ×（掛點加速度造成的延遲位移 + 沿長度傳遞的波）。
//
// 每個配件把這些物件放在 g.userData.drape 裡，舞台每一幀呼叫 tickDrape(g, t, dt)。
// dt = 0 代表「直接擺到靜止姿勢」（剛穿上、縮圖、切回分頁時用），不會突然大幅甩動。

import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

// ---------- 吊飾 ----------
// pivot：掛點群組（吊飾本體往 -Y 垂），len：支點到重心的長度（本地單位）
// 只模擬「水平方向的延遲」：掛點移動時重心先留在原地、再被彈簧拉回正下方；
// 上下彈跳不會讓吊飾翻上去（短吊飾在跳動時也穩定）。
export class Dangle {
  constructor(pivot, { len = 0.05, stiff = 30, damp = 4.5, max = 0.9, wind = 0.05, phase = 0 } = {}) {
    Object.assign(this, { pivot, len, stiff, damp, max, wind, phase });
    this.off = new THREE.Vector3();  // 重心相對掛點的水平偏移（世界座標）
    this.v = new THREE.Vector3();
    this.last = null;
  }
  tick(t, dt) {
    const parent = this.pivot.parent;
    if (!parent) return;
    this.pivot.updateWorldMatrix(true, false);
    parent.getWorldQuaternion(_q);
    parent.getWorldScale(_s);
    const L = this.len * (Math.abs(_s.y) || 1);
    const anchor = this.pivot.getWorldPosition(_a);
    const lim = L * Math.sin(Math.min(this.max, 1.4));
    // 微風：靜止位置稍微偏一點
    const wx = Math.sin(t * 1.3 + this.phase) * this.wind * L, wz = Math.sin(t * 0.9 + this.phase * 1.7) * this.wind * L * 0.6;
    if (!this.last || dt <= 0 || this.last.distanceTo(anchor) > L * 6) {
      this.last = anchor.clone();
      this.off.set(wx, 0, wz);
      this.v.set(0, 0, 0);
    } else {
      const h = Math.min(dt, 1 / 30);
      // 掛點水平移動 → 重心暫時留在原地（偏移反向）
      this.off.x -= anchor.x - this.last.x;
      this.off.z -= anchor.z - this.last.z;
      this.last.copy(anchor);
      // 彈簧強度跟長度有關（短的吊飾擺得快、長的慢），分成小步積分才穩定
      const k = Math.max(this.stiff, 10 / Math.max(L, 0.005)), c = Math.max(this.damp, 0.38 * Math.sqrt(k));
      const n = Math.min(8, Math.ceil((h * Math.sqrt(k)) / 0.25)), hh = h / n;
      for (let i = 0; i < n; i++) {
        this.v.x += (-(this.off.x - wx) * k - this.v.x * c) * hh;
        this.v.z += (-(this.off.z - wz) * k - this.v.z * c) * hh;
        this.off.x += this.v.x * hh;
        this.off.z += this.v.z * hh;
      }
      const d = Math.hypot(this.off.x, this.off.z);
      if (d > lim) { this.off.multiplyScalar(lim / d); this.v.multiplyScalar(0.5); }
    }
    const dy = Math.sqrt(Math.max(1e-8, L * L - this.off.x ** 2 - this.off.z ** 2));
    // 世界方向 → 父層座標的旋轉
    _c.set(this.off.x, -dy, this.off.z).normalize().applyQuaternion(_q.invert());
    const ang = _c.angleTo(DOWN);
    if (ang > this.max) _c.lerp(DOWN, 1 - this.max / ang).normalize();
    this.pivot.quaternion.setFromUnitVectors(DOWN, _c);
  }
}

// ---------- 珠鏈 ----------
// 兩端在 holder 的本地座標（A、B），珠子沿往世界下方的弧線排列；mesh 是 InstancedMesh（n 顆）
export class Chain {
  constructor(holder, mesh, A, B, { sag = 0.03, stiff = 22, damp = 3.5, scale = null, pendant = null } = {}) {
    Object.assign(this, { holder, mesh, A: A.clone(), B: B.clone(), sag, stiff, damp, scale, pendant });
    this.off = new THREE.Vector3(); // 弧心偏移（本地），彈簧
    this.vel = new THREE.Vector3();
    this.last = null;
    this.n = mesh.count;
  }
  tick(t, dt) {
    const h = this.holder;
    h.updateWorldMatrix(true, false);
    h.getWorldQuaternion(_q);
    const downL = _a.copy(DOWN).applyQuaternion(_q.invert()).normalize(); // 世界下方在本地的方向
    const wp = h.getWorldPosition(_b);
    if (!this.last || dt <= 0) { this.last = wp.clone(); this.off.set(0, 0, 0); this.vel.set(0, 0, 0); }
    else {
      const hh = Math.min(dt, 1 / 30);
      // 掛點移動 → 弧心往反方向延遲（轉回本地）
      _c.copy(wp).sub(this.last).applyQuaternion(_q);
      this.last.copy(wp);
      this.vel.addScaledVector(_c, -20);
      this.vel.addScaledVector(this.off, -this.stiff * hh).multiplyScalar(Math.max(0, 1 - this.damp * hh));
      this.off.addScaledVector(this.vel, hh).clampLength(0, this.sag * 1.2);
    }
    const mid = _c.copy(this.A).add(this.B).multiplyScalar(0.5).addScaledVector(downL, this.sag * 2).add(this.off);
    const p = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const u = this.n === 1 ? 0.5 : i / (this.n - 1);
      // 二次貝茲：A → mid → B
      p.copy(this.A).multiplyScalar((1 - u) * (1 - u)).addScaledVector(mid, 2 * u * (1 - u)).addScaledVector(this.B, u * u);
      const s = this.scale ? this.scale(u, i) : 1;
      _m.makeScale(s, s, s).setPosition(p);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    // 中央吊墜跟著弧底
    if (this.pendant) { p.copy(this.A).multiplyScalar(0.25).addScaledVector(mid, 0.5).addScaledVector(this.B, 0.25); this.pendant.position.copy(p); }
  }
}

// ---------- 頂點變形：飄帶、薄紗、衣襬 ----------
// mesh 的每個頂點：w（0 固定 → 1 自由）、s（沿長度位置，0~1，用來傳遞波）、dir（主要擺動方向，本地）
// opts.amp：待機波動幅度；opts.lag：掛點移動造成的延遲位移倍率；opts.speed、opts.wave（沿長度的相位差）
export class Flutter {
  constructor(mesh, { weight, phase, dir, amp = 0.012, lag = 0.6, speed = 1.6, wave = 2.5, stiff = 16, damp = 4, limit = 0.06 }) {
    const pos = mesh.geometry.attributes.position;
    this.mesh = mesh;
    this.base = Float32Array.from(pos.array);
    this.n = pos.count;
    this.w = new Float32Array(this.n);
    this.ph = new Float32Array(this.n);
    this.dir = new Float32Array(this.n * 3);
    const v = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      v.fromBufferAttribute(pos, i);
      this.w[i] = weight(v, i);
      this.ph[i] = phase ? phase(v, i) : 0;
      d.copy(dir ? dir(v, i) : new THREE.Vector3(0, 0, 1));
      this.dir.set([d.x, d.y, d.z], i * 3);
    }
    Object.assign(this, { amp, lag, speed, wave, stiff, damp, limit });
    this.off = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.last = null;
    this.followers = [];
  }
  tick(t, dt) {
    const m = this.mesh;
    m.updateWorldMatrix(true, false);
    const wp = m.getWorldPosition(_a);
    m.getWorldQuaternion(_q);
    m.getWorldScale(_s);
    const sc = Math.abs(_s.x) || 1;
    if (!this.last || dt <= 0) { this.last = wp.clone(); this.off.set(0, 0, 0); this.vel.set(0, 0, 0); }
    else {
      const h = Math.min(dt, 1 / 30);
      // 掛點位移（轉成本地）讓自由端往反方向延遲，再用彈簧拉回
      _b.copy(wp).sub(this.last).applyQuaternion(_q.invert()).divideScalar(sc);
      this.last.copy(wp);
      this.vel.addScaledVector(_b, -this.lag * 30);
      this.vel.addScaledVector(this.off, -this.stiff * h).multiplyScalar(Math.max(0, 1 - this.damp * h));
      this.off.addScaledVector(this.vel, h).clampLength(0, this.limit);
    }
    const pos = m.geometry.attributes.position, arr = pos.array, b = this.base, D = this.dir;
    const ox = this.off.x, oy = this.off.y, oz = this.off.z;
    for (let i = 0; i < this.n; i++) {
      const w = this.w[i], w2 = w * w, k = i * 3;
      if (w <= 0) { arr[k] = b[k]; arr[k + 1] = b[k + 1]; arr[k + 2] = b[k + 2]; continue; }
      const wv = Math.sin(t * this.speed - this.ph[i] * this.wave) * this.amp * w2;
      arr[k] = b[k] + D[k] * wv + ox * w2;
      arr[k + 1] = b[k + 1] + D[k + 1] * wv + oy * w2;
      arr[k + 2] = b[k + 2] + D[k + 2] * wv + oz * w2;
    }
    pos.needsUpdate = true;
    if (dt > 0) m.geometry.computeVertexNormals();
    // 跟著某個頂點走的小物件（薄紗邊上的珍珠、下擺的水滴）
    for (const f of this.followers) {
      const k = f.i * 3;
      f.obj.position.set(f.base.x + arr[k] - b[k], f.base.y + arr[k + 1] - b[k + 1], f.base.z + arr[k + 2] - b[k + 2]);
    }
  }
  // obj 和 mesh 在同一個父層；i：要跟隨的頂點（預設找最近的）
  follow(obj, i = null) {
    if (i == null) {
      let best = Infinity;
      const b = this.base;
      for (let j = 0; j < this.n; j++) {
        const d = (b[j * 3] - obj.position.x) ** 2 + (b[j * 3 + 1] - obj.position.y) ** 2 + (b[j * 3 + 2] - obj.position.z) ** 2;
        if (d < best) { best = d; i = j; }
      }
    }
    this.followers.push({ obj, i, base: obj.position.clone() });
    return obj;
  }
}

// 每一幀更新一件配件裡的所有動態（含掛在會動部位上的零件）
export function tickDrape(g, t, dt) {
  for (const d of g.userData.drape || []) d.tick(t, dt);
}
