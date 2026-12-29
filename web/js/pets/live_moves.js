// 圓形螢幕上的動作，網頁上的角色也會做：歪頭聽、張望、湊近看、螢幕版的招牌動作、撒嬌、被摸、鼓臉抗議、被甩出去、嚇一跳後退。
// 姿勢用 screen_moves.js 同一份，疊在 species/*.js 的 animate() 之後；每一格先還原再疊，不會越疊越多。
// 整隻的位移、歪斜、縮放只在畫這一格時套用（和才藝表演一樣），量尺寸、同步到螢幕的圖都不受影響。
import * as THREE from 'three';
import { LISTEN_MS, actOf, anchors, ease, gaze, listen, snapshot } from '../screen_moves.js';
import { clearMat } from './core.js';

const noMotion = matchMedia('(prefers-reduced-motion: reduce)');
const SWING = 1904;                          // 撒嬌左右扭一個來回（毫秒），和螢幕一樣
const LONG = ['jelly', 'ray', 'snail'];      // 撒嬌的叫聲比一個來回長，扭兩次（tools/check_sound_fit.mjs 會核對）
export const POUT_MS = 1500;
export const coyMs = (id) => SWING * (LONG.includes(id) ? 2 : 1);
const HOLD = 700;                            // 歪頭後停住聽的時刻
const arc = (k, a, b) => (k > a && k < b ? Math.sin(((k - a) / (b - a)) * Math.PI) : 0);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let heartTex = null;
function heart() {
  if (heartTex) return heartTex;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 64;
  g.fillStyle = '#ff8fb8';
  g.beginPath(); g.moveTo(32, 56); g.bezierCurveTo(-6, 30, 8, 4, 32, 20); g.bezierCurveTo(56, 4, 70, 30, 32, 56); g.fill();
  heartTex = new THREE.CanvasTexture(c);
  heartTex.colorSpace = THREE.SRGBColorSpace;
  return heartTex;
}

export class LiveMoves {
  constructor(stage) {
    this.stage = stage;
    this.kind = null;
    this.off = { x: 0, y: 0, rot: 0, yaw: 0, s: 1, sq: 0 };   // 畫的時候整隻要移多少（x、y 以身高為 1）
    this.taps = [];
    this.turn = 0;
    this.finger = 0;                 // 摸的時候手指在左（-1）或右（1）
  }
  /** 目前這個動作演到幾成；沒在演是 -1 */
  at(kind) { return this.kind === kind ? this.ms / this.total : -1; }
  play(kind, { side = 0, auto = false, then = null } = {}) {
    this.stop();
    const m = this.stage.pet, act = actOf(m);
    m.act = -1;
    Object.assign(this, { kind, side: side || pick([-1, 1]), auto, then, ms: 0, fxAt: -1, hit: false, pet: m });
    this.total = { listen: LISTEN_MS + (auto ? 0 : 1200), peek: 900, near: 3000, act: act.ms, coy: coyMs(m.id), pout: POUT_MS, pet: Infinity, fling: 1700, shy: 2600 }[kind];
    if (kind === 'act' && act.setup) m.extra = act.setup(m);
    this.stage.emit('move', kind, auto);
  }
  stop() {
    this.rest();
    const m = this.pet;
    if (m?.extra) { m.extra.removeFromParent(); m.extra.traverse((o) => o.geometry?.dispose()); m.extra = null; }
    if (this.bubble) { this.bubble.removeFromParent(); this.bubble.geometry.dispose(); this.bubble.material.dispose(); this.bubble = null; }
    this.kind = this.pet = this.swing = null;
    Object.assign(this.off, { x: 0, y: 0, rot: 0, yaw: 0, s: 1, sq: 0 });
  }
  /** 還原成 animate() 擺好的樣子；下一次 pet.update() 之前一定要先呼叫 */
  rest() { this.back?.(); this.back = null; }

  // 點牠：招牌表演 → 螢幕版招牌動作 → 哼一句歌 → 撒嬌，輪流；一直戳就鼓臉抗議
  tap() {
    const now = performance.now(), m = this.stage.pet;
    this.taps = [...this.taps.filter((t) => now - t < 3500), now];
    if (this.taps.length >= 5 && this.kind !== 'pout') { this.taps = []; this.play('pout'); return; }
    if (m.act >= 0 || ['act', 'coy', 'pout'].includes(this.kind)) return;
    const next = this.turn++ % 4;
    if (next === 2) { this.stop(); this.stage.emit('hum', 'tap'); }     // 歌在 sound/game.js
    else if (next) this.play(next === 1 ? 'act' : 'coy');
    else { this.stop(); m.perform(); }
  }
  // 沒人理牠時自己動一動，不連續重複，也不出聲
  idle() {
    let k;
    do k = pick(['show', 'show', 'act', 'act', 'listen', 'peek', 'peek', 'near', 'coy']); while (k === this.lastIdle);
    this.lastIdle = k;
    if (k === 'show') this.stage.perform();
    else this.play(k, { auto: true, then: k === 'peek' ? 'peek' : null });   // 左右各看一次
  }
  letGo() { if (this.kind === 'pet') this.play('coy', { auto: true }); }     // 摸完接著撒嬌；剛才已經叫過了

  tick(dt) {
    const st = this.stage, m = st.pet;
    if (!this.kind) return;
    if (m !== this.pet || st.show || m.act >= 0 || (m.state === 'comfort') !== (this.kind === 'shy') || (this.auto && st.quiet)) { this.stop(); return; }
    this.ms += dt * 1000;
    if (this.ms >= this.total) {
      const { then, side } = this;
      this.stop();
      if (then) this.play(then, { side: -side, auto: true });
      return;
    }
    const back = snapshot(m), eyes = m.faceParts.eyes.map((e) => [e, e.position.clone(), e.quaternion.clone()]);
    this.back = () => { back(); for (const [e, p, q] of eyes) { e.position.copy(p); e.quaternion.copy(q); } if (m.extra) m.extra.visible = false; };
    const { ms, side, off } = this, k = ms / this.total, T = ms / 1000;
    const inOut = Math.min(1, ms / 250) * Math.min(1, (this.total - ms) / 250);
    Object.assign(off, { x: 0, y: 0, rot: 0, yaw: 0, s: 1, sq: 0 });
    if (this.kind === 'listen') {
      const extra = this.total - LISTEN_MS, at = ms < HOLD ? ms : Math.max(HOLD, ms - extra);
      gaze(m, side, listen(m, at, side));
    } else if (this.kind === 'peek') gaze(m, side, ease(k, 0, 0.14) * (1 - ease(k, 0.8, 1)));
    else if (this.kind === 'near') {
      const w = Math.sin(T * Math.PI * 4 / 3) * inOut;
      m.showFace({ curious: true, rosy: 0.4 });
      Object.assign(off, { x: w * 0.03, rot: w * 0.06, s: 1 + 0.05 * inOut });
    } else if (this.kind === 'coy') {
      const w = Math.sin((ms / SWING) * Math.PI * 2);
      m.showFace({ rosy: 1, smile: k > 0.3 && k < 0.8 });
      Object.assign(off, { x: w * 0.02 * inOut, rot: -w * 0.085 * inOut, yaw: w * 0.38 * inOut });
    } else if (this.kind === 'pet') {
      const w = Math.min(1, ms / 200);
      m.showFace({ smile: true, rosy: 1 });
      this.lean = (this.lean ?? 0) + (this.finger - (this.lean ?? 0)) * Math.min(1, dt * 8);
      Object.assign(off, { x: this.lean * 0.05 * w, rot: (this.lean * 0.085 + (this.swing ? Math.sin(this.swing(performance.now())) * 0.05 : Math.sin(T * 5) * 0.02)) * w, sq: 0.02 * w });
      if (ms > 2600 && !this.hit) { this.hit = true; st.emit('hum', 'pet'); }   // 摸久一點，牠會哼起歌
      if (Math.floor(T / 1.1) !== this.fxAt) { this.fxAt = Math.floor(T / 1.1); this.puff(new THREE.Vector3((Math.random() - 0.5) * 0.4, st.topY * 0.85, 0.3), { map: heart(), color: '#fff', size: 0.16, max: 1.3 }); }
    } else if (this.kind === 'pout') {
      m.showFace({ sulk: true, rosy: 0.8 });
      off.x = Math.sin(ms * 0.022) * 0.022 * (1 - ease(k, 0.35, 0.6));    // 搖兩下頭
      off.yaw = -Math.sin(ms * 0.022) * 0.25 * (1 - ease(k, 0.35, 0.6));
      off.sq = 0.03 * inOut;
    } else if (this.kind === 'shy') {
      off.s = 1 - 0.2 * ease(k, 0, 0.08) * (1 - ease(k, 0.3, 1));
      off.x = Math.sin(T * 38) * 0.012 * Math.exp(-T * 1.6);
    } else if (this.kind === 'fling') this.fling(m, ms);
    else if (this.kind === 'act') {
      const act = actOf(m), tr = act.track(k);
      act.draw(m, k);
      m.showFace(act.face(k));
      Object.assign(off, { x: tr.x / 260, y: tr.y / 260, rot: tr.rot * Math.PI / 180, sq: tr.sq / 100 });
      this.fx(m, k);
    }
    if (noMotion.matches) Object.assign(off, { x: 0, y: 0, rot: 0, yaw: 0, s: 1, sq: 0 });
  }
  // 滑出去、碰到畫面邊、彈回來
  fling(m, ms) {
    const st = this.stage, d = st.camera.position.distanceTo(st.controls.target), H = st.topY || 1;
    const wide = Math.tan(THREE.MathUtils.degToRad(st.camera.fov / 2)) * d * st.camera.aspect, half = (st.box.max.x - st.box.min.x) / 2;
    const far = Math.min(1.1, Math.max(0.25, (wide - half * 1.15) / H)), GO = 240;
    if (ms < GO) { const u = ms / GO; this.off.x = this.side * far * u * (2 - u); this.off.rot = this.side * 0.12 * u; m.showFace({ curious: true }); return; }
    if (!this.hit) { this.hit = true; st.emit('move', 'hit', false); }
    const s = (ms - GO) / 1000, left = 1 - ease(ms, this.total - 300, this.total);
    this.off.x = this.side * far * Math.exp(-3.2 * s) * Math.cos(5.2 * s) * left;
    this.off.y = Math.abs(Math.sin(5.2 * s)) * 0.1 * Math.exp(-2 * s) * left;
    this.off.rot = this.side * 0.12 * Math.exp(-4 * s) * Math.cos(9 * s) * left;
    this.off.sq = 0.1 * arc(s, 0, 0.18);
    m.showFace(s < 0.26 ? { curious: true } : { smile: true, rosy: 1 });
  }
  // 招牌動作的特效：泡泡、角尖火花、星粉（螢幕上是另外畫的，網頁用 3D 做）
  fx(m, k) {
    const st = this.stage, step = Math.floor(k * 30);
    if (m.id === 'axolotl') {
      const [mouth] = anchors(m);
      if (k > 0.28 && k < 0.74) {
        if (!this.bubble) st.fx.add(this.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), clearMat('#d8f6ff', 0.5)));
        const g = ease(k, 0.28, 0.52), up = ease(k, 0.46, 0.74);
        this.bubble.scale.setScalar(0.02 + g * 0.11);
        this.bubble.position.copy(mouth).add(new THREE.Vector3(up * 0.14 + Math.sin(k * 22) * 0.012, up * 0.32, 0.1 + g * 0.08));
      } else if (this.bubble?.visible && k >= 0.74) {
        this.bubble.visible = false;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; this.puff(this.bubble.position, { color: '#9fe6ff', vx: Math.cos(a) * 0.5, vy: Math.sin(a) * 0.5, size: 0.6, max: 0.35 }); }
      }
    }
    if (step === this.fxAt) return;
    this.fxAt = step;
    if (m.id === 'dragon' && k > 0.34 && k < 0.62 && step % 2) anchors(m).slice(1).forEach((p, i) => this.puff(p, { color: pick(['#ffe9a8', '#ffb46a']), vx: (i ? 1 : -1) * (0.1 + Math.random() * 0.4), vy: 0.5, size: 0.8, max: 0.6 }));
    if (m.id === 'moth' && k > 0.3 && k < 0.6) this.puff(new THREE.Vector3((Math.random() - 0.5) * 1.2, st.topY * (0.45 + Math.random() * 0.3), 0.2), { color: pick(['#ffe9a8', '#f6c6ee']), vy: -0.3, size: 0.5, max: 1 });
  }
  puff(pos, { color, map, vx = 0, vy = 0.35, size = 1, max = 1 }) {
    const st = this.stage;
    const o = map ? new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false }))
      : new THREE.Mesh(st.sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    o.position.copy(pos);
    o.userData = { life: 0, max, spin: map ? 0 : (Math.random() - 0.5) * 4, size, vx, vy };
    st.fx.add(o);
    st.sparkles.push(o);
  }
  /** 畫這一格時，把整隻的位移套到 holder 上（畫完由 stage 還原） */
  apply(h) {
    const { x, y, rot, yaw, s, sq } = this.off, H = this.stage.topY || 1;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.stage.camera.quaternion), front = new THREE.Vector3(-right.z, 0, right.x);   // 指向鏡頭
    const q = new THREE.Quaternion();
    if (yaw) h.quaternion.premultiply(q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    if (rot) h.quaternion.premultiply(q.setFromAxisAngle(front, -rot));
    h.position.addScaledVector(right, x * H); h.position.y += y * H;
    for (const o of [this.stage.shadow, this.stage.ring, this.stage.ringGlow]) { o.position.x = right.x * x * H; o.position.z = right.z * x * H; }   // 影子跟著走
    h.scale.set(s * (1 + sq * 0.6), s * (1 - sq), s * (1 + sq * 0.6));
  }
}
