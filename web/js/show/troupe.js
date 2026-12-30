// 演出的角色：站位、穿表演服、對拍跳舞、對嘴唱歌，還有跟著走的鏡頭。
import * as THREE from 'three';
import { PetStage } from '../pets/stage.js';
import { PETS, petById } from '../pets/data.js';
import { SETS } from '../pets/accessories.js';
import { anchorFor } from '../pets/fit.js';
import { tickDrape } from '../pets/drape.js';
import { Theater, TIER, ARC } from './theater.js';
import { LIMBS, moveAt, poseAt } from './dance.js';
import { SEC } from './song.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), V = (x, y, z) => new THREE.Vector3(x, y, z);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const NOTE = ['#ff9fd0', '#7fe9dc', '#ffd98a', '#b7a6ff'];
const arc = (x, r) => ARC + Math.sqrt(r * r - x * x);

// 借用 PetStage 的穿脫規則（位置重疊會互相替換、裡外分層），但不要它的畫布和鏡頭
class Wardrobe {
  constructor(pet, clock) { Object.assign(this, { pet, def: pet.def, clock, opts: {}, worn: new Map(), hidden: [], outfit: [], anchor: anchorFor(pet) }); }
  wear(ids) { for (const id of this.wornIds()) this.detach(id); this.outfit = [...ids]; this.dressUp(); }
}
for (const k of ['allowed', 'wornIds', 'isWorn', 'zonesOf', 'clashWith', 'dressUp', 'attach', 'putOn', 'takeOff', 'restack', 'detach']) Wardrobe.prototype[k] = PetStage.prototype[k];

export class Troupe {
  constructor(box) {
    this.box = box;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.ratio = Math.min(devicePixelRatio, 2);
    box.append(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
    this.clock = new THREE.Clock();
    this.theater = new Theater(this.scene);
    this.actors = new Map();
    this.look = V(0, 1, 0); this.eye = V(0, 3, 14);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), k = g.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, 'rgba(18,8,50,.6)'); k.addColorStop(1, 'rgba(18,8,50,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    new ResizeObserver(() => this.resize()).observe(box);
    this.resize();
  }
  resize() {
    const w = this.box.clientWidth || 1, h = this.box.clientHeight || 1;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.tall = w / h < 0.95;                  // 直的畫面排成三排，每隻才看得清楚
    this.cut = true;
  }
  // 角色只建一次，換歌時沿用
  actor(id) {
    let a = this.actors.get(id);
    if (a) return a;
    const pet = new (petById(id).cls)(petById(id)), hold = new THREE.Group(), shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), this.shadowMat);
    shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1;
    pet.actStars = null;
    a = { id, pet, hold, shadow, closet: new Wardrobe(pet, this.clock), at: V(0, 0, 0), boost: -1, sung: -1, n: PETS.findIndex((p) => p.id === id) };
    pet.update(0, 0);
    hold.add(pet.root); this.scene.add(hold, shadow);
    this.actors.set(id, a);
    return a;
  }
  /** @param dress 'show' 表演服、'mine' 主頁的搭配、'none' 不穿 */
  dress(dress) {
    let mine = [];
    try { mine = JSON.parse(localStorage.getItem('magicPetOutfit'))?.outfit || []; } catch {}
    for (const a of this.actors.values()) {
      const key = dress === 'mine' ? mine.join() : dress;
      if (a.dressed === key) continue;
      a.dressed = key;
      a.pet.act = -1; a.hold.position.set(0, 0, 0); a.hold.quaternion.identity(); a.hold.scale.set(1, 1, 1);
      a.pet.update(0, 0); a.hold.updateMatrixWorld(true);
      a.closet.wear(dress === 'show' ? SETS.find((s) => s.pet === a.id && s.deluxe)?.items || [] : dress === 'mine' ? mine : []);
    }
  }
  cast(song) {
    this.song = song;
    for (const id of song.cast) this.actor(id);
    for (const a of this.actors.values()) { a.hold.visible = a.shadow.visible = song.cast.includes(a.id); a.notes = song.notes.filter((n) => n.id === a.id); a.sung = -1; a.boost = -1; a.fresh = true; }
    this.theater.clear(); this.lastBar = -1; this.cut = true;
  }
  panOf = (id) => (this.song.solo ? 0 : Math.max(-0.6, Math.min(0.6, this.slot(this.actors.get(id), null).x * 0.17)));

  // 站位。第 k 個位置：橫的畫面前四後五，直的畫面三排
  slot(a, m) {
    const { song, tall } = this, n = song.cast.indexOf(a.id);
    if (song.solo) return V(0, 0, 0.9);
    const lead = m?.s.lead ? song.cast.indexOf(m.s.lead) : 0, k = (n - lead + 9) % 9;     // 副歌換中間那一隻
    if (m?.solo) {
      if (m.move === 'act') { const i = m.s.trios.find((t) => t.includes(a.id)).indexOf(a.id) - 1; return V(i * (tall ? 1.55 : 2.1), 0, 1.6 - Math.abs(i) * 0.4); }
      return V(0, 0, 2.1);
    }
    if (tall) { // 前三、中四、後二，錯開站才不會擋住臉
      if (k < 3) { const x = [0, -1.6, 1.6][k]; return V(x, 0, 0.9 - Math.abs(x) * 0.12); }
      if (k < 7) { const x = [-0.8, 0.8, -2.2, 2.2][k - 3]; return V(x, TIER, arc(x, 5.4)); }
      const x = k === 7 ? -1.5 : 1.5; return V(x, TIER * 2 + 0.15, arc(x, 4.1));
    }
    const front = m?.s.type === 'chorus' || m?.s.type === 'end';
    if (front) { if (k < 5) { const x = [0, -1.55, 1.55, -3.1, 3.1][k]; return V(x, 0, 1.5 - Math.abs(x) * 0.33); } const x = [-0.8, 0.8, -2.4, 2.4][k - 5]; return V(x, TIER, arc(x, 5.4)); }
    if (n < 4) { const x = [-3.45, -1.75, 1.75, 3.45][n]; return V(x, 0, 0.7 - Math.abs(x) * 0.1); }
    const x = (n - 6) * 1.55; return V(x, TIER, arc(x, 5.4));
  }

  /** 畫一格。t：歌唱到第幾秒（負的是還沒開始） */
  tick(t, dt) {
    const { song } = this, beat = t / SEC, sec = song.sections.find((s) => beat >= s.from && beat < s.to), calm = reduced.matches, amp = calm ? 0.4 : 1, time = (this.time = (this.time || 0) + dt);
    let lead = null, bar = Math.floor(beat / 4);
    if (bar !== this.lastBar) { this.lastBar = bar; if (sec && sec.bar === bar && sec.type === 'chorus') this.theater.burst(sec.final ? 160 : 90); if (sec?.type === 'end' && sec.bar === bar) this.theater.burst(160); }
    for (const id of song.cast) {
      const a = this.actors.get(id), { pet, hold } = a, m = moveAt(song, beat, id), p = poseAt(song, beat, id, a.n), goal = this.slot(a, m);
      if (a.fresh) { a.fresh = false; a.at.copy(goal); a.enter = t < 1; }
      // 走位：滑到新位置的路上小跳
      const far = Math.hypot(goal.x - a.at.x, goal.z - a.at.z);
      a.at.x = damp(a.at.x, goal.x, 5, dt); a.at.y = damp(a.at.y, goal.y, 8, dt); a.at.z = damp(a.at.z, goal.z, 5, dt);
      const walk = Math.min(1, far * 1.2) * Math.abs(Math.sin(beat * Math.PI * 2)) * 0.18;
      // 進場：前奏一隻接一隻從台下跳上來
      const inK = a.enter && beat < 6 ? Math.max(0, Math.min(1, (beat + 0.2 - a.n * (song.solo ? 0 : 0.35)) / 1.2)) : 1;
      if (a.boost >= 0) { a.boost += dt; if (a.boost > 0.9) a.boost = -1; }
      const up = a.boost >= 0 ? Math.sin((a.boost / 0.9) * Math.PI) : 0;
      // 唱：對到音就張嘴
      while (a.sung + 1 < a.notes.length && a.notes[a.sung + 1].at <= beat) { a.sung++; const n = a.notes[a.sung]; if (!this.quiet && beat - n.at < 0.3 && (p.solo || song.solo || (a.sung + a.n) % 5 === 0)) this.theater.note(V(a.at.x + (Math.random() - 0.5) * 0.9, a.at.y + 1.25 + p.hop, a.at.z + 0.2), NOTE[(a.sung + a.n) % 4]); }
      const cur = a.notes[a.sung], singing = !this.quiet && !!cur && beat < cur.at + cur.d * 0.82;
      pet.setState('calm'); pet.setMood(null); pet.setArousal(0.75);
      if (p.thump > 0.5 && !a.beat) pet.heartbeat(); a.beat = p.thump > 0.5;
      if (p.act >= 0) pet.act = p.act; else pet.act = -1;
      pet.actDur = 1e6;                        // 招牌表演的進度跟著音樂走，不自己往前
      pet.singing = p.act >= 0 ? null : { mouth: singing };
      pet.update(dt, time);
      pet.showFace({ smile: p.act >= 0 ? pet.act > 0.7 : !!p.joy || up > 0.2, open: beat % 9 > 0.2, rosy: p.solo ? 1 : 0.5 });
      if (pet.faceParts) pet.faceParts.oh.visible = singing;
      const arms = { ...p, L: Math.min(1, p.L * amp + up), R: Math.min(1, p.R * amp + up), w: p.w * amp, hop: p.hop * amp };
      if (p.act < 0) LIMBS[id](pet, arms);
      const face = song.solo ? 0 : -a.at.x * 0.05, sq = p.sq * amp;
      hold.position.set(a.at.x + p.x * amp, a.at.y + p.hop * amp + walk + up * 0.55 - (1 - inK) * 1.6 + Math.sin(inK * Math.PI) * 0.7 * (inK < 1), a.at.z);
      hold.rotation.set(p.pitch * amp, face + (calm ? 0 : p.yaw) + (a.boost >= 0 ? (a.boost / 0.9) * Math.PI * 2 : 0), p.roll * amp, 'YXZ');
      const s = Math.max(0.05, inK); hold.scale.set(s * (1 + sq * 0.6), s * (1 - sq), s * (1 + sq * 0.6)); hold.visible = inK > 0.02;
      a.shadow.position.set(hold.position.x, a.at.y + 0.02, a.at.z); a.shadow.scale.setScalar(Math.max(0.3, 1 - (hold.position.y - a.at.y) * 0.5) * s);
      hold.updateMatrixWorld(true);
      if (hold.visible) for (const w of a.closet.worn.values()) {   // 縮到看不見時不算布料，垂墜才不會亂掉
        w.obj.userData.sway?.(time, dt); tickDrape(w.obj, time, dt); }
      if (p.solo && p.act < 0) lead = a.at;
    }
    if (song.solo && sec) lead = this.actors.get(song.who).at;
    this.theater.tick({ beat, dt, type: sec?.type || (beat < 0 ? 'intro' : 'end'), lead, calm });
    this.film(beat, sec, dt, calm);
    this.renderer.render(this.scene, this.camera);
  }
  // 鏡頭：合唱看全景慢慢繞，獨唱推近，間奏低一點
  film(beat, sec, dt, calm) {
    const { song, tall, camera } = this, solo = song.solo, type = sec?.type;
    let half = solo ? 1.75 : tall ? 2.75 : 4.35, high = solo ? 1.9 : tall ? 2.5 : 2.1, look = V(0, solo ? 0.85 : tall ? 1.35 : 1.0, solo ? 0.9 : 0.2), az = calm ? 0 : Math.sin(beat * 0.055) * (solo ? 0.35 : 0.2), el = tall && !solo ? 0.27 : 0.17;
    if (type === 'verse' && !solo) { const near = (beat - sec.from) % 8 < 6.4; if (near) { half = tall ? 1.5 : 2.5; high = tall ? 2 : 1.5; look = V(0, 0.95, 1.7); az *= 1.4; el = 0.13; } }
    if (type === 'verse' && solo) { half = 1.35; high = 1.45; }
    if (type === 'break') { half = solo ? 1.6 : tall ? 2.4 : 3.5; high = solo ? 1.7 : 1.9; look.y = solo ? 0.9 : 0.95; if (!solo) look.z = 1.1; el = 0.1; }
    if (this.quiet) { half *= 1.2; high = solo ? 2.3 : tall ? 3.1 : 3; }      // 開場：上面留給標題，下面留給按鈕
    const f = Math.tan((camera.fov / 2) * Math.PI / 180), d = Math.max(half / (f * camera.aspect), high / f);
    look.y -= high * (this.quiet ? (solo ? -0.16 : -0.04) : 0.12);                     // 下面留給歌詞
    const eye = V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(look), k = this.cut ? 1 : 1 - Math.exp(-dt * (calm ? 1.5 : 2.6));
    this.cut = false;
    this.eye.lerp(eye, k); this.look.lerp(look, k);
    camera.position.copy(this.eye); camera.lookAt(this.look);
  }
  /** 點到哪一隻 */
  pick(x, y) {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    let best = null;
    for (const id of this.song.cast) { const a = this.actors.get(id), h = ray.intersectObject(a.pet.root, true)[0]; if (h && (!best || h.distance < best.d)) best = { id, d: h.distance }; }
    return best?.id;
  }
  cheer(id) { const a = this.actors.get(id); if (a.boost < 0) a.boost = 0; }
}
