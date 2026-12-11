// 3D 虛擬寵物舞台（three.js）
// 這個檔案只管「場景」：相機、燈光、背景、星光、心跳光環、點擊互動。
// 角色本身放在 js/characters/，可以用 setCharacter(id) 切換。
//
// - 每一次心跳：角色彈一下、寶石閃光、地上放出一圈光環
// - GSR 相對基準的變化程度（level 0/1/2）決定角色的情緒動作：平穩 calm／有變化 alert／變化明顯 comfort
// - 點一下角色：開心跳起來、冒出愛心
// - 若 models/pet.glb 存在，會多一個「自訂模型」角色可以選

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CHARACTERS, BACKGROUNDS, createCharacter } from './characters/index.js';
import { GlbCharacter } from './characters/glb.js';
import { ACCESSORIES } from './characters/accessories.js';
import { Surface } from './characters/chibi.js';

const CALM = new THREE.Color('#6fe3d4');
const MID = new THREE.Color('#ff8fc8');
const HIGH = new THREE.Color('#b58bff');
const MOODS = ['calm', 'alert', 'comfort'];

export class Pet3D {
  constructor(container) {
    this.container = container;
    this.intensity = 0;
    this.smoothI = 0;
    this.beatGlow = 0;
    this.bpm = 72;
    this.active = false;
    this.level = 0;
    this.scenario = null;
    this.mood = 'sleep';
    this.moodStart = 0;
    this.happyUntil = 0;
    this.clock = new THREE.Clock();
    this.rings = [];
    this.hearts = [];
    this.onPoke = null;

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0x000000, 0);
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;

    this.hemi = new THREE.HemisphereLight('#fff1e0', '#d9a77c', 1.4);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight('#ffffff', 1.6);
    this.key.position.set(2.5, 4, 4);
    this.scene.add(this.key);
    const fill = new THREE.DirectionalLight('#ffe6f2', 0.5);
    fill.position.set(-3, 2, 2);
    this.scene.add(fill);

    this.buildFloor();
    this.buildShadow();
    this.buildSparkles();
    this.heartTex = makeHeartTexture();

    this.bindClick();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    r.setAnimationLoop(() => this.render());
  }

  // ---------- 角色與背景 ----------
  setCharacter(id) {
    if (this.character) {
      this.scene.remove(this.character.group);
      this.character.dispose();
    }
    const spec = CHARACTERS.find((c) => c.id === id);
    this.character = id === 'custom' && this.glb ? new GlbCharacter(this.glb) : createCharacter(id);
    this.scene.add(this.character.group);
    this.character.setAccessory(ACCESSORIES.find((a) => a.id === this.accId));
    this.shadow.visible = spec?.kind !== 'shell';
    // 貝殼比較大，相機放遠一點
    const far = spec?.kind === 'shell';
    this.camera.position.set(0, far ? 2.2 : 1.2, far ? 6.2 : 5.6);
    this.controls.target.set(0, far ? 0.6 : 0.85, 0);
    this.controls.minDistance = far ? 3.5 : 3.2;
    this.controls.maxDistance = far ? 10 : 9;
    this.controls.minAzimuthAngle = far ? -Infinity : -0.9;
    this.controls.maxAzimuthAngle = far ? Infinity : 0.9;
    this.controls.minPolarAngle = 0.9;
    this.controls.maxPolarAngle = Math.PI * 0.53;
    this.controls.update();
    this.happyUntil = this.clock.elapsedTime + 1.6; // 換角色時先打個招呼
    return this.character;
  }

  setAccessory(id) {
    this.accId = id;
    this.character?.setAccessory(ACCESSORIES.find((a) => a.id === id));
  }

  setBackground(id) {
    const bg = BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];
    this.bg = bg;
    const st = this.container.style;
    st.backgroundImage = bg.image ? `url(${bg.image})` : '';
    this.container.dataset.bg = bg.id;
    this.hemi.color.set(bg.light.sky);
    this.hemi.groundColor.set(bg.light.ground);
    this.hemi.intensity = bg.light.hemi;
    this.key.color.set(bg.light.key);
    this.key.intensity = bg.light.keyI;
    this.floor.visible = bg.floor;
    this.sparkMat.blending = bg.spark === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.sparkMat.needsUpdate = true;
  }

  // 有 models/pet.glb 時回傳 true
  async loadCustomModel() {
    try {
      const head = await fetch('models/pet.glb', { method: 'HEAD' });
      if (!head.ok) return false;
      this.glb = await GlbCharacter.load('models/pet.glb');
      return true;
    } catch { return false; }
  }

  // ---------- 外部呼叫 ----------
  beat() {
    this.beatGlow = 1;
    this.spawnRing();
  }

  setState({ intensity, bpm, active, level, scenario }) {
    this.intensity = intensity;
    if (bpm) this.bpm = bpm;
    this.active = active;
    this.level = level ?? 0;
    this.scenario = scenario ?? null;
  }

  // 開心一下（完成基準、完成情境、被點）
  celebrate(seconds = 2.4) {
    this.happyUntil = this.clock.elapsedTime + seconds;
    this.spawnHearts(4);
  }

  // ---------- 場景元件 ----------
  buildFloor() {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: '#251d47', roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    this.floor = floor;
    this.scene.add(floor);
  }

  buildShadow() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(80,40,30,0.55)');
    grad.addColorStop(1, 'rgba(80,40,30,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.0), m);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.002;
    this.scene.add(this.shadow);
  }

  buildSparkles() {
    const N = 220;
    const pos = new Float32Array(N * 3);
    this.sparkSeed = [];
    for (let i = 0; i < N; i++) {
      const r = 1.1 + Math.random() * 2.2, a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * r, Math.random() * 2.6, Math.sin(a) * r], i * 3);
      this.sparkSeed.push({ a, r, y: pos[i * 3 + 1], s: 0.2 + Math.random() * 0.6 });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sparkMat = new THREE.PointsMaterial({ color: '#ffe9a8', size: 0.05, transparent: true, opacity: 0.5, depthWrite: false });
    this.sparkles = new THREE.Points(g, this.sparkMat);
    this.scene.add(this.sparkles);
  }

  spawnRing() {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.015, 8, 64),
      new THREE.MeshBasicMaterial({ color: this.currentColor(), transparent: true, opacity: 0.8, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.03, 0);
    ring.userData.life = 0;
    this.scene.add(ring);
    this.rings.push(ring);
  }

  spawnHearts(n) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, depthWrite: false }));
      s.position.set((Math.random() - 0.5) * 0.8, 1.2 + Math.random() * 0.3, 0.3);
      s.scale.setScalar(0.16 + Math.random() * 0.08);
      s.userData = { life: -i * 0.12, vx: (Math.random() - 0.5) * 0.3 };
      this.scene.add(s);
      this.hearts.push(s);
    }
  }

  bindClick() {
    const ray = new THREE.Raycaster();
    let down = null;
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; // 拖曳旋轉不算點擊
      const rect = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      if (this.character && ray.intersectObject(this.character.group, true).length) {
        this.celebrate(2.2);
        this.onPoke?.();
      }
    });
    el.style.cursor = 'pointer';
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  currentColor() {
    const i = this.smoothI;
    return i < 0.5 ? CALM.clone().lerp(MID, i * 2) : MID.clone().lerp(HIGH, (i - 0.5) * 2);
  }

  // 目前的情緒動作
  computeMood(t) {
    let m;
    if (this.happyUntil > t) m = 'happy';
    else if (!this.active) m = 'sleep';
    else m = MOODS[this.level] || 'calm';
    if (m !== this.mood) { this.mood = m; this.moodStart = t; }
    return m;
  }

  render() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    this.smoothI += (this.intensity - this.smoothI) * (1 - Math.exp(-dt * 2));
    this.beatGlow = Math.max(0, this.beatGlow - dt * 3);
    const I = this.smoothI;
    const color = this.currentColor();
    const mood = this.computeMood(t);

    const ch = this.character;
    if (ch) {
      ch.update({ t, dt, I, beat: this.beatGlow, bpm: this.bpm, active: this.active, mood, moodT: t - this.moodStart, scenario: this.scenario });
      ch.setGlow(color, this.beatGlow);
      const jump = ch.jumpHeight || 0;
      this.shadow.scale.setScalar(1 - Math.min(0.5, jump * 1.5));
      this.shadow.material.opacity = 1 - Math.min(0.6, jump * 2);
    }

    // 變化程度越大，舞台周圍的光暈越明顯（CSS 疊在背景圖上）
    this.container.style.setProperty('--glow', `#${color.getHexString()}`);
    this.container.style.setProperty('--glow-a', (I * 0.55).toFixed(3));

    // 星光：數量與速度隨變化程度增加
    const p = this.sparkles.geometry.attributes.position;
    for (let i = 0; i < this.sparkSeed.length; i++) {
      const s = this.sparkSeed[i];
      s.a += dt * s.s * (0.1 + I * 0.8);
      s.y += dt * s.s * (0.1 + I * 0.6);
      if (s.y > 2.8) s.y = 0;
      p.setXYZ(i, Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r);
    }
    p.needsUpdate = true;
    this.sparkMat.opacity = 0.2 + I * 0.7;
    this.sparkMat.color.copy(color).lerp(new THREE.Color('#ffe9a8'), 0.5);

    // 心跳光環
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.userData.life += dt;
      const k = ring.userData.life / 1.2;
      ring.scale.setScalar(1 + k * 2.5);
      ring.material.opacity = 0.7 * (1 - k);
      if (k >= 1) { this.scene.remove(ring); ring.geometry.dispose(); ring.material.dispose(); this.rings.splice(i, 1); }
    }

    // 愛心
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.userData.life += dt;
      const k = h.userData.life;
      h.visible = k > 0;
      if (k > 0) {
        h.position.y += dt * 0.5;
        h.position.x += dt * h.userData.vx;
        h.material.opacity = Math.max(0, 1 - k / 1.4);
      }
      if (k > 1.4) { this.scene.remove(h); h.material.dispose(); this.hearts.splice(i, 1); }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  // 產生角色縮圖（給「選擇夥伴」按鈕用）與配飾縮圖（給滾輪用）
  static thumbRenderer(size) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(size, size);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#fff1e0', '#d9a77c', 1.5));
    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(2.5, 4, 4);
    scene.add(key);
    return { r, scene, done() { r.dispose(); r.forceContextLoss?.(); } };
  }

  static renderAccessoryThumbs(size = 96) {
    const { r, scene, done } = Pet3D.thumbRenderer(size);
    const R = new THREE.Vector3(0.56, 0.52, 0.52);
    const a = { C: new THREE.Vector3(0, 0.56, 0), R, surf: new Surface(new THREE.Vector3(0, 0.56, 0), R), eyeX: 0.19, eyeY: 0.06 };
    const out = {};
    for (const acc of ACCESSORIES) {
      if (!acc.build) continue;
      const obj = acc.build(a);
      scene.add(obj);
      const box = new THREE.Box3().setFromObject(obj);
      const c = box.getCenter(new THREE.Vector3());
      const sz = box.getSize(new THREE.Vector3()).length();
      const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
      cam.position.copy(c).add(new THREE.Vector3(0.35, 0.45, 1).normalize().multiplyScalar(sz * 1.75));
      cam.lookAt(c);
      r.render(scene, cam);
      out[acc.id] = r.domElement.toDataURL('image/png');
      scene.remove(obj);
      obj.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    }
    done();
    return out;
  }

  static renderThumbs(ids, size = 160) {
    const { r, scene, done } = Pet3D.thumbRenderer(size);
    const out = {};
    for (const id of ids) {
      const spec = CHARACTERS.find((c) => c.id === id);
      const ch = createCharacter(id);
      ch.update({ t: 5.5, dt: 1, I: 0, beat: 0, bpm: 72, active: true, mood: 'alert', moodT: 0, scenario: null });
      ch.setGlow(CALM, 0);
      scene.add(ch.group);
      const far = spec?.kind === 'shell';
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      cam.position.set(far ? 0 : 0.45, far ? 2.4 : 1.0, far ? 6.5 : 3.7);
      cam.lookAt(0, far ? 0.6 : 0.62, 0);
      r.render(scene, cam);
      out[id] = r.domElement.toDataURL('image/png');
      scene.remove(ch.group);
      ch.dispose();
    }
    done();
    return out;
  }
}

function makeHeartTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = '52px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ff6f9a';
  g.fillText('♥', 32, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
