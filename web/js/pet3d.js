// 3D 虛擬寵物：貝殼裡的小精靈（three.js）
// - 每一次心跳：寶石閃光、身體彈跳、放出一圈光環
// - GSR 相對基準的變化程度（intensity 0~1）：貝殼張開、顏色、星光數量、背景
// - 若 models/pet.glb 存在，會自動載入取代內建角色（動畫速度跟著心率）

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CALM = new THREE.Color('#6fe3d4');
const MID = new THREE.Color('#ff8fc8');
const HIGH = new THREE.Color('#b58bff');
const BG_CALM = new THREE.Color('#141a33');
const BG_HIGH = new THREE.Color('#2b1640');

export class Pet3D {
  constructor(container) {
    this.container = container;
    this.intensity = 0;
    this.smoothI = 0;
    this.beatGlow = 0;
    this.bpm = 72;
    this.active = false;
    this.clock = new THREE.Clock();
    this.rings = [];

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = BG_CALM.clone();
    this.scene.fog = new THREE.Fog(this.scene.background, 8, 18);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 2.2, 6.2);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(0, 0.6, 0);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 10;
    this.controls.maxPolarAngle = Math.PI * 0.55;

    this.scene.add(new THREE.HemisphereLight('#cfc6ff', '#2a1840', 1.1));
    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    this.gemLight = new THREE.PointLight(CALM, 2, 6);
    this.gemLight.position.set(0, 1.2, 0.6);
    this.scene.add(this.gemLight);

    this.buildFloor();
    this.buildShell();
    this.buildCreature();
    this.buildSparkles();
    this.tryLoadGlb();

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    r.setAnimationLoop(() => this.render());
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  buildFloor() {
    const g = new THREE.CircleGeometry(4, 64);
    const m = new THREE.MeshStandardMaterial({ color: '#251d47', roughness: 0.9 });
    const floor = new THREE.Mesh(g, m);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    this.scene.add(floor);
  }

  // 扇貝外形：u 為角度、v 為半徑，加上放射狀稜線與向上彎曲
  shellGeometry(flip) {
    const U = 96, V = 24, ribs = 11;
    const pos = [], idx = [];
    for (let j = 0; j <= V; j++) {
      const v = j / V;
      for (let i = 0; i <= U; i++) {
        const u = (i / U - 0.5) * Math.PI * 0.95;
        const rr = 1.6 * v * (0.9 + 0.1 * Math.cos(u * 2));
        const rib = 0.07 * Math.abs(Math.sin(((i / U) * ribs) * Math.PI)) * v;
        const x = Math.sin(u) * rr;
        const z = Math.cos(u) * rr;
        const y = (0.45 * v * v + rib) * (flip ? -1 : 1);
        pos.push(x, y, z);
      }
    }
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < U; i++) {
        const a = j * (U + 1) + i, b = a + U + 1;
        if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  buildShell() {
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffd9ec', roughness: 0.35, metalness: 0.15, side: THREE.DoubleSide,
      emissive: '#3a1d3a', emissiveIntensity: 0.4,
    });
    this.shellMat = mat;
    const hingeZ = -1.05, baseY = 0.05;
    // 下殼：碗狀，鉸鏈在後方、扇面朝向相機
    const bottom = new THREE.Mesh(this.shellGeometry(false), mat);
    bottom.position.set(0, baseY, hingeZ);
    this.scene.add(bottom);

    // 上殼：圓頂狀，以後方鉸鏈為軸打開
    this.lidPivot = new THREE.Group();
    this.lidPivot.position.set(0, baseY + 0.9, hingeZ);
    const lid = new THREE.Mesh(this.shellGeometry(true), mat);
    this.lidPivot.add(lid);
    this.scene.add(this.lidPivot);

    // 鉸鏈上的小珍珠
    const pearl = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 24, 16),
      new THREE.MeshStandardMaterial({ color: '#fff6e8', roughness: 0.15, metalness: 0.3 })
    );
    pearl.position.set(0, baseY + 0.45, hingeZ - 0.05);
    this.scene.add(pearl);
  }

  buildCreature() {
    const c = (this.creature = new THREE.Group());
    c.position.set(0, 0.85, -0.05);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#fff3fb', roughness: 0.45, emissive: CALM.clone(), emissiveIntensity: 0.15,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), this.bodyMat);
    body.scale.set(1, 0.92, 0.95);
    c.add(body);

    // 耳朵
    const earGeo = new THREE.ConeGeometry(0.16, 0.38, 24);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, this.bodyMat);
      ear.position.set(0.3 * s, 0.5, 0);
      ear.rotation.z = -0.4 * s;
      c.add(ear);
    }

    // 眼睛
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#241a3a', roughness: 0.2 });
    const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(0.19 * s, 0.06, 0.47);
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), eyeMat));
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), shineMat);
      shine.position.set(0.025, 0.03, 0.07);
      eye.add(shine);
      c.add(eye);
      this.eyes.push(eye);
    }
    // 臉頰
    const blushMat = new THREE.MeshBasicMaterial({ color: '#ff9fcf', transparent: true, opacity: 0.6 });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), blushMat);
      b.position.set(0.32 * s, -0.08, 0.44);
      b.rotation.y = 0.5 * s;
      c.add(b);
    }

    // 額頭寶石：跟著心跳閃爍
    this.gemMat = new THREE.MeshStandardMaterial({
      color: CALM.clone(), emissive: CALM.clone(), emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.4,
      flatShading: true,
    });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), this.gemMat);
    this.gem.position.set(0, 0.36, 0.42);
    this.gem.scale.set(1, 1.3, 0.6);
    c.add(this.gem);

    this.scene.add(c);
  }

  buildSparkles() {
    const N = 260;
    const pos = new Float32Array(N * 3);
    this.sparkSeed = [];
    for (let i = 0; i < N; i++) {
      const r = 1.5 + Math.random() * 2.5, a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * r, Math.random() * 3.2, Math.sin(a) * r], i * 3);
      this.sparkSeed.push({ a, r, y: pos[i * 3 + 1], s: 0.2 + Math.random() * 0.6 });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sparkMat = new THREE.PointsMaterial({
      color: '#ffe9a8', size: 0.06, transparent: true, opacity: 0.5, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkles = new THREE.Points(g, this.sparkMat);
    this.scene.add(this.sparkles);
  }

  async tryLoadGlb() {
    try {
      const head = await fetch('models/pet.glb', { method: 'HEAD' });
      if (!head.ok) return;
    } catch { return; }
    new GLTFLoader().load('models/pet.glb', (gltf) => {
      const model = gltf.scene;
      // 縮放到約 1.2 單位高
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const s = 1.2 / Math.max(size.x, size.y, size.z);
      model.scale.setScalar(s);
      box.setFromObject(model);
      model.position.y -= box.min.y;
      this.creature.clear();
      this.creature.add(model);
      this.creature.add(this.gem);
      this.gem.position.set(0, 1.3, 0);
      this.eyes = [];
      if (gltf.animations.length) {
        this.mixer = new THREE.AnimationMixer(model);
        gltf.animations.forEach((clip) => this.mixer.clipAction(clip).play());
      }
      console.info('已載入 models/pet.glb');
    }, undefined, (e) => console.warn('pet.glb 載入失敗', e));
  }

  // ---- 外部呼叫 ----
  beat() {
    this.beatGlow = 1;
    this.spawnRing();
  }

  setState({ intensity, bpm, active }) {
    this.intensity = intensity;
    if (bpm) this.bpm = bpm;
    this.active = active;
  }

  spawnRing() {
    const color = this.currentColor().clone();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.02, 8, 64),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.45, -0.05);
    ring.userData.life = 0;
    this.scene.add(ring);
    this.rings.push(ring);
  }

  currentColor() {
    const i = this.smoothI;
    return i < 0.5 ? CALM.clone().lerp(MID, i * 2) : MID.clone().lerp(HIGH, (i - 0.5) * 2);
  }

  render() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    this.smoothI += (this.intensity - this.smoothI) * (1 - Math.exp(-dt * 2));
    this.beatGlow = Math.max(0, this.beatGlow - dt * 3);
    const I = this.smoothI;
    const color = this.currentColor();

    // 貝殼開合：平穩時微開，變化越大開得越大
    const open = this.active ? 0.45 + I * 0.5 : 0.3;
    this.lidPivot.rotation.x += (-open - this.lidPivot.rotation.x) * (1 - Math.exp(-dt * 3));

    // 角色：呼吸般上下浮動、心跳彈跳
    const c = this.creature;
    const bob = Math.sin(t * (this.bpm / 60) * Math.PI) * 0.03 * (this.active ? 1 : 0.4);
    c.position.y = 0.85 + bob + this.beatGlow * 0.08;
    const sq = 1 + this.beatGlow * 0.1;
    c.scale.set(sq, 2 - sq, sq);
    c.rotation.y = Math.sin(t * 0.6) * 0.25 * (0.4 + I);
    for (const e of this.eyes) {
      // 眨眼 + 變化大時眼睛變大
      const blink = (t % 4) < 0.12 ? 0.15 : 1;
      const big = 1 + I * 0.35;
      e.scale.set(big, big * blink, big);
    }

    // 寶石與光
    this.gemMat.color.copy(color);
    this.gemMat.emissive.copy(color);
    this.gemMat.emissiveIntensity = 0.4 + this.beatGlow * 2.2;
    this.gem.rotation.y += dt * (0.6 + I * 2);
    this.gemLight.color.copy(color);
    this.gemLight.intensity = 1 + this.beatGlow * 6;
    this.bodyMat.emissive.copy(color);
    this.bodyMat.emissiveIntensity = 0.08 + this.beatGlow * 0.25;

    // 背景
    this.scene.background.copy(BG_CALM).lerp(BG_HIGH, I);
    this.scene.fog.color.copy(this.scene.background);

    // 星光：數量與速度隨變化程度增加
    const p = this.sparkles.geometry.attributes.position;
    for (let i = 0; i < this.sparkSeed.length; i++) {
      const s = this.sparkSeed[i];
      s.a += dt * s.s * (0.1 + I * 0.8);
      s.y += dt * s.s * (0.1 + I * 0.6);
      if (s.y > 3.4) s.y = 0;
      p.setXYZ(i, Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r);
    }
    p.needsUpdate = true;
    this.sparkMat.opacity = 0.15 + I * 0.75;
    this.sparkMat.color.copy(color).lerp(new THREE.Color('#ffe9a8'), 0.5);

    // 心跳光環
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.userData.life += dt;
      const k = ring.userData.life / 1.2;
      ring.scale.setScalar(1 + k * 3);
      ring.material.opacity = 0.8 * (1 - k);
      if (k >= 1) {
        this.scene.remove(ring);
        ring.geometry.dispose();
        ring.material.dispose();
        this.rings.splice(i, 1);
      }
    }

    if (this.mixer) {
      this.mixer.timeScale = this.bpm / 72;
      this.mixer.update(dt);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
