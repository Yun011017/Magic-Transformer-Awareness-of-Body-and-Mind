// 夜晚的舞台：貝殼背板（一片一片跟著鼓點亮）、三層圓台、發光地磚、聚光燈、台下的螢光棒、彩紙和音符。
import * as THREE from 'three';

export const TIER = 0.5, ARC = -6.6;                       // 每層高度、後面兩層的圓心
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = (c) => new THREE.Color(c);
const PALETTE = { intro: ['#6b5bd6', '#8f7be0', '#6fdccf'], verse: ['#5b6fd8', '#8f7be0', '#f3a6d0'], chorus: ['#ff8fc8', '#ffc56b', '#6fdccf', '#9b8cff'], break: ['#6fdccf', '#5b8dff', '#c98bff'], end: ['#ffd98a', '#ff9fcf', '#fff0c8'] };

function canvasTexture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const flat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...o });
function noteTexture() {
  return canvasTexture(96, 96, (g) => { g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.ellipse(34, 72, 16, 12, -0.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(47, 70); g.lineTo(47, 16); g.quadraticCurveTo(52, 34, 72, 40); g.stroke(); });
}

export class Theater {
  constructor(scene) {
    this.scene = scene;
    scene.background = canvasTexture(16, 512, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); for (const [a, c] of [[0, '#130d33'], [0.45, '#2b1d63'], [0.75, '#53358c'], [1, '#2a1a55']]) k.addColorStop(a, c); g.fillStyle = k; g.fillRect(0, 0, w, h); });
    scene.fog = new THREE.Fog('#2b1d63', 16, 46);
    scene.add(this.hemi = new THREE.HemisphereLight('#efe8ff', '#7a5fb0', 1.45));
    this.key = new THREE.DirectionalLight('#fff3e4', 1.5); this.key.position.set(2.5, 6, 7); scene.add(this.key);
    this.washes = [-1, 1].map((s) => { const l = new THREE.PointLight('#ff9fd0', 22, 14, 1.6); l.position.set(s * 4.6, 3.2, 1.5); scene.add(l); return l; });
    this.floor(); this.shell(); this.sky(); this.beams(); this.crowd(); this.particles();
  }
  floor() {
    const g = new THREE.Group(), disc = (r, y, z, h, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.08, h, 56), flat(c)); m.position.set(0, y - h / 2, z); g.add(m); return m; };
    disc(6.2, 0, -2.2, 0.7, '#4a3a86'); disc(6, TIER, ARC, TIER, '#5a479b'); disc(4.75, TIER * 2, ARC, TIER, '#6a55b0');
    // 每層邊緣一圈小燈
    const spots = [];
    const rim = (r, y, z, n, a0, a1) => { for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i / (n - 1)); spots.push([Math.sin(a) * r, y, z + Math.cos(a) * r]); } };
    rim(6.26, -0.16, -2.2, 41, -1.5, 1.5); rim(6.06, TIER - 0.14, ARC, 31, -0.95, 0.95); rim(4.81, TIER * 2 - 0.14, ARC, 25, -1.1, 1.1);
    this.bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.055, 1), new THREE.MeshBasicMaterial(), spots.length);
    spots.forEach((p, i) => { this.bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p)); this.bulbs.setColorAt(i, C('#fff')); });
    g.add(this.bulbs);
    // 地磚：六角形，從中間往外亮
    const tiles = []; const s = 0.44;
    for (let r = -9; r <= 9; r++) for (let q = -9; q <= 9; q++) { const x = s * 1.76 * (q + (r % 2 ? 0.5 : 0)), z = s * 1.53 * r + 1.2; if (Math.hypot(x, z + 2.2) < 5.8 && Math.hypot(x, z - ARC) > 6.4) tiles.push([x, z]); }
    this.tiles = new THREE.InstancedMesh(new THREE.CylinderGeometry(s * 0.93, s * 0.93, 0.03, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6 }), tiles.length);
    tiles.forEach(([x, z], i) => { this.tiles.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.002, z)); this.tiles.setColorAt(i, C('#000')); });
    this.tilePos = tiles; g.add(this.tiles);
    this.scene.add(g);
  }
  // 扇貝背板：11 片肋，每片中間鼓起來；尖端是珍珠
  shell() {
    const g = new THREE.Group(), N = 11, SPREAD = 2.75; g.position.set(0, TIER * 2 - 0.25, -4.9);
    this.ribs = [];
    for (let i = 0; i < N; i++) {
      const a0 = -SPREAD / 2 + (SPREAD * i) / N, a1 = a0 + SPREAD / N, mid = (a0 + a1) / 2, R = 4.7 - Math.abs(mid) * 0.35, pos = [], rows = [0.35, 0.8, 1.5, 2.4, 3.4, 4.2, R];
      const at = (a, r, z) => [Math.sin(a) * r, Math.cos(a) * r, z];
      const ring = (r, k) => { const end = k === rows.length - 1, pull = end ? 0.93 : 1; return [at(a0 + 0.012, r * pull, 0), at(mid, r * (end ? 1.03 : 1), 0.1 + r * 0.05), at(a1 - 0.012, r * pull, 0)]; };
      for (let k = 0; k + 1 < rows.length; k++) { const A = ring(rows[k], k), B = ring(rows[k + 1], k + 1); for (const j of [0, 1]) pos.push(...A[j], ...A[j + 1], ...B[j + 1], ...A[j], ...B[j + 1], ...B[j]); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#c9a6e6', emissive: '#ff8fc8', emissiveIntensity: 0.2, roughness: 0.55, flatShading: true, side: THREE.DoubleSide }));
      g.add(m);
      const pearl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 2), new THREE.MeshStandardMaterial({ color: '#fff6ea', emissive: '#ffe6c0', emissiveIntensity: 0.6, roughness: 0.25 }));
      pearl.position.set(...at(mid, R * 1.03 + 0.12, 0.3)); g.add(pearl);
      this.ribs.push({ m: m.material, p: pearl.material, i, off: Math.abs(i - (N - 1) / 2) });
    }
    this.scene.add(g);
  }
  sky() {
    const n = 420, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = (Math.random() - 0.5) * 2.6, r = 24 + Math.random() * 8; p.set([Math.sin(a) * r, -1 + Math.random() ** 0.8 * 18, -Math.cos(a) * r], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.scene.add(this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff3d8', size: 0.13, transparent: true, opacity: 0.85, fog: false })));
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 2), new THREE.MeshBasicMaterial({ color: '#ffeec2', fog: false })); moon.position.set(-9.5, 9.2, -22); this.scene.add(moon);
  }
  beams() {
    const tex = canvasTexture(4, 128, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, 'rgba(255,255,255,.75)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, w, h); });
    const geo = new THREE.ConeGeometry(1.25, 9, 20, 1, true); geo.translate(0, -4.5, 0);
    this.lamps = [-5.2, -2.6, 2.6, 5.2].map((x, i) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      m.position.set(x, 7.6, -2.6); m.renderOrder = 3; this.scene.add(m); return { m, x, i };
    });
    // 主唱的聚光燈：地上一圈光
    const ring = canvasTexture(128, 128, (g) => { const k = g.createRadialGradient(64, 64, 4, 64, 64, 64); k.addColorStop(0, 'rgba(255,250,225,.95)'); k.addColorStop(0.7, 'rgba(255,240,200,.5)'); k.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128); });
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), new THREE.MeshBasicMaterial({ map: ring, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); this.pool.rotation.x = -Math.PI / 2; this.scene.add(this.pool);
    this.spot = new THREE.Mesh(geo, this.lamps[0].m.material.clone()); this.spot.material.color.set('#fff0cf'); this.spot.renderOrder = 3; this.scene.add(this.spot);
  }
  crowd() {
    const n = 54, sticks = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.045, 0.42, 3, 8), new THREE.MeshBasicMaterial(), n), heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 2), new THREE.MeshBasicMaterial({ color: '#1c1240' }), n);
    this.fans = Array.from({ length: n }, (_, i) => { const row = i % 3, k = Math.floor(i / 3) / (n / 3 - 1); return { x: (k - 0.5) * 13 + (row - 1) * 0.28 + (Math.random() - 0.5) * 0.2, y: -0.72 - row * 0.3, z: 4.5 + row * 0.6, ph: Math.random() * 0.5 }; });
    const cs = ['#ff9fd0', '#7fe9dc', '#ffd98a', '#b7a6ff'];
    this.fans.forEach((f, i) => { sticks.setColorAt(i, C(cs[i % 4])); heads.setMatrixAt(i, new THREE.Matrix4().makeTranslation(f.x, f.y, f.z)); });
    sticks.frustumCulled = heads.frustumCulled = false;
    this.sticks = sticks; this.scene.add(sticks, heads);
  }
  particles() {
    const n = 160;
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.15), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    this.confetti.frustumCulled = false;
    this.bits = Array.from({ length: n }, (_, i) => { this.confetti.setColorAt(i, C(['#ff9fd0', '#7fe9dc', '#ffd98a', '#b7a6ff', '#fff'][i % 5])); this.confetti.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); return { life: 0, p: V(0, 0, 0), v: V(0, 0, 0), r: Math.random() * 6 }; });
    this.scene.add(this.confetti);
    const tex = noteTexture();
    this.notes = Array.from({ length: 26 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.visible = false; this.scene.add(s); return { s, life: 9 }; });
  }
  burst(count = 150) {
    this.bits.slice(0, count).forEach((b, i) => { const s = i % 2 ? 1 : -1; b.life = 4.5; b.p.set(s * (4.6 + Math.random()), 0.6, 0.6 + Math.random()); b.v.set(-s * (1 + Math.random() * 4.2), 5 + Math.random() * 4, (Math.random() - 0.6) * 2.4); });
  }
  note(pos, color) {
    const n = this.notes.find((x) => x.life > 1.5); if (!n) return;
    n.life = 0; n.s.position.copy(pos); n.s.material.color.set(color); n.vx = (Math.random() - 0.5) * 0.5; n.s.visible = true;
  }
  clear() { for (const n of this.notes) { n.life = 9; n.s.visible = false; } for (const b of this.bits) b.life = 0; }

  /** @param {object} o { beat, dt, type 段落, lead 主唱的位置, calm 減少動態 } */
  tick({ beat, dt, type = 'intro', lead = null, calm = false }) {
    const pal = PALETTE[type] || PALETTE.intro, bar = Math.floor(beat / 4), k = beat < 0 ? 0 : (1 - (beat % 1)) ** 2 * (calm ? 0.3 : 1), quiet = type === 'verse' ? 0.45 : type === 'intro' ? 0.6 : 1, c = new THREE.Color();
    const pick = (i) => c.set(pal[((i % pal.length) + pal.length) % pal.length]);
    const ease = 1 - Math.exp(-dt * 9);
    for (const r of this.ribs) { const lag = Math.max(0, 1 - Math.abs(((beat * 2) % 8) - r.off) / 2.2); r.m.emissive.lerp(pick(r.off + bar), ease); r.m.emissiveIntensity = 0.16 + (k * 0.22 + lag * 0.3) * quiet; r.p.emissiveIntensity = 0.45 + k * 0.6 * quiet; }
    this.tilePos.forEach(([x, z], i) => { const d = Math.hypot(x, z - 1), w = Math.max(0, 1 - Math.abs(d - (beat % 4) * 1.5) / 1.3); pick(Math.floor(d * 0.9) + bar); c.multiplyScalar((0.1 + w * 0.42 * quiet + k * 0.08) * (calm ? 0.7 : 1)); this.tiles.setColorAt(i, c); });
    this.tiles.instanceColor.needsUpdate = true;
    for (let i = 0; i < this.bulbs.count; i++) { c.set((i + Math.floor(beat * 2)) % 3 ? '#8a78c8' : '#fff0c2'); this.bulbs.setColorAt(i, c); }
    this.bulbs.instanceColor.needsUpdate = true;
    this.washes.forEach((l, i) => { l.color.lerp(pick(i + bar), ease); l.intensity = 16 + k * 14 * quiet; });
    for (const { m, i } of this.lamps) { m.material.color.lerp(pick(i + bar), ease); m.material.opacity = 0.1 + 0.1 * quiet; const s = calm ? 0 : Math.sin(beat * Math.PI / 4 + i * 1.3); m.rotation.set(-0.12, 0, (i < 2 ? 1 : -1) * 0.22 + s * 0.3); }
    const want = lead ? 1 : 0, mat = this.pool.material; mat.opacity += (want * 0.75 - mat.opacity) * ease; this.spot.material.opacity = mat.opacity * 0.3; this.spot.visible = this.pool.visible = mat.opacity > 0.02;
    if (lead) { this.pool.position.set(lead.x, lead.y + 0.03, lead.z); this.spot.position.set(lead.x, lead.y + 8.8, lead.z - 0.4); this.spot.scale.set(0.95, 1, 0.95); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), one = V(1, 1, 1), Z = V(0, 0, 1);
    this.fans.forEach((f, i) => { const a = Math.sin((beat + f.ph) * Math.PI / 2) * (calm ? 0.15 : 0.45); q.setFromAxisAngle(Z, -a); M.compose(V(f.x + 0.2 + Math.sin(a) * 0.42, f.y + 0.34 + Math.cos(a) * 0.36 + k * 0.05, f.z), q, one); this.sticks.setMatrixAt(i, M); });
    this.sticks.instanceMatrix.needsUpdate = true;
    this.bits.forEach((b, i) => { if (b.life <= 0) { M.makeScale(0, 0, 0); } else { b.life -= dt; b.v.multiplyScalar(Math.exp(-dt * 1.5)); b.v.y -= dt * 3; b.p.addScaledVector(b.v, dt); b.r += dt * 5; q.setFromEuler(new THREE.Euler(b.r, b.r * 0.7, i)); M.compose(b.p, q, V(1, 1, 1).multiplyScalar(Math.min(1, Math.max(0, b.life)))); } this.confetti.setMatrixAt(i, M); });
    this.confetti.instanceMatrix.needsUpdate = true;
    for (const n of this.notes) if (n.life <= 1.5) { n.life += dt; const u = n.life / 1.5; n.s.position.y += dt * 0.7; n.s.position.x += dt * n.vx; n.s.scale.setScalar(0.3 * Math.min(1, u * 5)); n.s.material.opacity = 1 - Math.max(0, (u - 0.5) * 2); if (u >= 1) n.s.visible = false; }
  }
}
