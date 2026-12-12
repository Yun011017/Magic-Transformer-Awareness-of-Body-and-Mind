// 8 款 3D 背景場景。裝飾集中在兩側與後方，中央留給角色；上方留給狀態文字、下方留給按鈕。
// 每個場景：{ id, name, sky: [上, 下], fog, ground, light, particles, build(g) }

import * as THREE from 'three';
import { V, mat, lowBall, crystalMat, clearMat } from './core.js';
import { OCEAN_SCENES } from './scenes_ocean.js';

const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const sides = (fn, pairs) => { for (const [x, z, s] of pairs) { fn(x, z, s); fn(-x * 1.05, z + 0.3, s * 0.92); } };

// ---------- 小物件 ----------
function cloud(g, x, y, z, s, color = '#f4efff') {
  const c = new THREE.Group();
  for (const [dx, dy, r] of [[0, 0, 0.5], [0.5, -0.08, 0.38], [-0.48, -0.1, 0.36], [0.2, 0.25, 0.32]]) {
    const b = lowBall(color, r, 1);
    b.position.set(dx, dy, 0);
    c.add(b);
  }
  c.position.set(x, y, z);
  c.scale.setScalar(s);
  g.add(c);
  return c;
}
function stone(g, x, z, s, color = '#d9d3cc') {
  const st = lowBall(color, 0.3 * s, 1, [1.2, 0.7, 1]);
  st.position.set(x, 0.12 * s, z);
  st.rotation.y = rand() * 3;
  g.add(st);
}
function tree(g, x, z, s) {
  const t = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 6), mat('#c9946a'));
  trunk.position.y = 0.6;
  t.add(trunk);
  for (const [dx, dy, r] of [[0, 1.45, 0.62], [0.42, 1.2, 0.42], [-0.4, 1.25, 0.45], [0.1, 1.85, 0.4]]) {
    const b = lowBall(rand() > 0.5 ? '#a9d98a' : '#9acd7c', r, 1);
    b.position.set(dx, dy, 0);
    t.add(b);
  }
  t.position.set(x, 0, z);
  t.scale.setScalar(s);
  g.add(t);
}
function bush(g, x, z, s, color = '#9fd17f') {
  const b = lowBall(color, 0.35 * s, 1, [1.2, 0.8, 1]);
  b.position.set(x, 0.2 * s, z);
  g.add(b);
}
function sproutTuft(g, x, z, s) {
  for (const sx of [-1, 1]) {
    const l = lowBall('#b9e08f', 0.12 * s, 0, [1, 0.3, 0.5]);
    l.position.set(x + sx * 0.08 * s, 0.12 * s, z);
    l.rotation.z = -0.6 * sx;
    g.add(l);
  }
}
function coral(g, x, z, s, color) {
  const c = new THREE.Group();
  const m = mat(color);
  const arm = (px, py, h, rz) => {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, h, 5), m);
    cyl.position.set(px - Math.sin(rz) * h / 2, py + Math.cos(rz) * h / 2, 0);
    cyl.rotation.z = rz;
    c.add(cyl);
    const tip = lowBall(color, 0.07, 0);
    tip.position.set(px - Math.sin(rz) * h, py + Math.cos(rz) * h, 0);
    c.add(tip);
  };
  arm(0, 0, 0.6, 0); arm(0, 0.25, 0.4, 0.7); arm(0, 0.3, 0.35, -0.8); arm(0, 0.45, 0.25, 0.4);
  c.position.set(x, 0, z);
  c.scale.setScalar(s);
  c.rotation.y = rand() * 3;
  g.add(c);
}
function crystalCluster(g, x, z, s, color) {
  const c = new THREE.Group();
  const m = crystalMat(color);
  m.emissiveIntensity = 0.12;
  for (const [dx, h, rz] of [[0, 0.9, 0], [0.2, 0.6, -0.35], [-0.18, 0.55, 0.4], [0.08, 0.4, 0.2]]) {
    const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), m);
    k.scale.set(0.8, h * 2.2, 0.8);
    k.position.set(dx, h * 0.35, 0);
    k.rotation.z = rz;
    c.add(k);
  }
  c.position.set(x, 0, z);
  c.scale.setScalar(s);
  g.add(c);
}
function mountain(g, x, z, s, color) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.4, 6), mat(color));
  m.position.set(x, 1.1 * s, z);
  m.scale.setScalar(s);
  m.rotation.y = rand();
  g.add(m);
}
function seaweed(g, x, z, s, color) {
  const w = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const seg = lowBall(color, 0.1, 0, [0.7, 1.6, 0.5]);
    seg.position.set(Math.sin(i * 0.9) * 0.08, 0.15 + i * 0.28, 0);
    w.add(seg);
  }
  w.position.set(x, 0, z);
  w.scale.setScalar(s);
  w.userData.sway = rand() * 3;
  g.add(w);
  return w;
}
function flower(g, x, z, s, petal, center = '#f8e08a') {
  const f = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.2, 5), mat('#8fbf7a'));
  stem.position.y = 0.6;
  f.add(stem);
  const head = new THREE.Group();
  head.position.y = 1.25;
  head.rotation.x = 0.5;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = lowBall(petal, 0.22, 0, [1, 0.6, 0.35]);
    p.position.set(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0);
    p.rotation.z = a;
    head.add(p);
  }
  head.add(lowBall(center, 0.13, 1, [1, 1, 0.6]));
  f.add(head);
  const leaf = lowBall('#a3cf8a', 0.18, 0, [1, 0.3, 0.5]);
  leaf.position.set(0.15, 0.45, 0);
  leaf.rotation.z = -0.5;
  f.add(leaf);
  f.position.set(x, 0, z);
  f.scale.setScalar(s);
  g.add(f);
}
function moss(g, x, z, s) {
  const m = lowBall(rand() > 0.5 ? '#a8cf86' : '#9cc47a', 0.4 * s, 1, [1.3, 0.45, 1]);
  m.position.set(x, 0.06 * s, z);
  g.add(m);
}
function leafBig(g, x, z, s, rot) {
  const l = lowBall('#b3d892', 0.5 * s, 1, [0.5, 0.06, 1]);
  l.position.set(x, 0.3 * s, z);
  l.rotation.set(0.6, rot, 0.3);
  g.add(l);
}
function dew(g, x, y, z, s = 1) {
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.06 * s, 10, 8), clearMat('#e6fbff', 0.55));
  d.position.set(x, y, z);
  g.add(d);
}

// ---------- 場景 ----------
export const SCENES = [
  {
    id: 'moon_sea', name: '月光雲海', pet: 'rabbit', sky: ['#3d3a7a', '#a99ad8'], ground: '#d8d0f2', fog: '#a99ad8',
    light: { sky: '#e6e0ff', ground: '#6d64b0', hemi: 1.3, key: '#fff6e0', keyI: 1.4 },
    particles: { count: 40, color: '#fff3c4', size: 0.05, drift: 0.05 },
    build(g) {
      sides((x, z, s) => cloud(g, x, 0.25, z, s, '#f2edff'), [[2.6, -1.2, 1.1], [3.4, -3.2, 1.5], [2.2, -4.5, 1.2]]);
      cloud(g, 0.6, 2.8, -7, 1.3, '#dcd3fb');
      const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), new THREE.MeshStandardMaterial({ color: '#fff2b8', emissive: '#ffe9a0', emissiveIntensity: 0.6, flatShading: true }));
      moon.position.set(2.8, 3.6, -8);
      g.add(moon);
    },
  },
  {
    id: 'bubble_pool', name: '淺海泡泡池', pet: 'axolotl', sky: ['#6fcbd0', '#d6f4ee'], ground: '#f2e6c9', fog: '#bfe9e6',
    light: { sky: '#e8fffb', ground: '#9ccfc3', hemi: 1.45, key: '#ffffff', keyI: 1.4 },
    particles: { count: 30, color: '#ffffff', size: 0.07, rise: 0.25, bubble: true },
    build(g) {
      sides((x, z, s) => coral(g, x, z, s, '#ff9fa8'), [[2.4, -1.4, 1.2], [3.2, -2.8, 1.5]]);
      sides((x, z, s) => coral(g, x, z, s, '#ffc38f'), [[1.9, -2.6, 0.9]]);
      sides((x, z, s) => stone(g, x, z, s, '#e0d6c8'), [[2.0, -0.6, 1], [2.9, -2.0, 1.3], [1.5, -3.4, 0.8]]);
    },
  },
  {
    id: 'crystal_valley', name: '水晶山谷', pet: 'dragon', sky: ['#f1c9de', '#fdeef3'], ground: '#f4dfe6', fog: '#f7e3ec',
    light: { sky: '#fff0f6', ground: '#d7a9bd', hemi: 1.4, key: '#fff8ef', keyI: 1.5 },
    particles: { count: 24, color: '#ffffff', size: 0.04, drift: 0.04 },
    build(g) {
      sides((x, z, s) => mountain(g, x, z, s, '#e8c3d6'), [[3.2, -5, 1.4], [5, -7, 1.9]]);
      mountain(g, 0.5, -9, 2.2, '#efd2e0');
      sides((x, z, s) => crystalCluster(g, x, z, s, '#f4a8d2'), [[2.2, -1.2, 1.1], [2.9, -2.6, 1.4]]);
      sides((x, z, s) => crystalCluster(g, x, z, s, '#c9b2f2'), [[1.8, -3.2, 0.9]]);
    },
  },
  {
    id: 'star_water', name: '幽藍星光水域', pet: 'jelly', sky: ['#14214f', '#3d5da6'], ground: '#2b437e', fog: '#2d4889',
    light: { sky: '#bcd0ff', ground: '#22346a', hemi: 1.35, key: '#d8e4ff', keyI: 1.2 },
    particles: { count: 45, color: '#cfe1ff', size: 0.05, drift: 0.06 },
    build(g) {
      this.weeds = [];
      sides((x, z, s) => this.weeds.push(seaweed(g, x, z, s, '#5d8fb8')), [[2.3, -1.2, 1.3], [3.0, -2.4, 1.7], [2.0, -3.4, 1.4]]);
      sides((x, z, s) => stone(g, x, z, s, '#45609a'), [[1.8, -0.5, 0.9]]);
    },
    tick(t) { for (const w of this.weeds || []) w.rotation.z = Math.sin(t * 0.7 + w.userData.sway) * 0.08; },
  },
  {
    id: 'morning_forest', name: '晨光森林', pet: 'sprout', sky: ['#bfeadb', '#fbf6dc'], ground: '#cfe6a4', fog: '#e1f2d8',
    light: { sky: '#fbfff0', ground: '#a6c98a', hemi: 1.45, key: '#fff3d6', keyI: 1.6 },
    particles: { count: 20, color: '#fff7c8', size: 0.05, drift: 0.03 },
    build(g) {
      sides((x, z, s) => tree(g, x, z, s), [[2.8, -1.8, 1.1], [3.6, -4, 1.4], [1.6, -5.5, 1.2]]);
      sides((x, z, s) => bush(g, x, z, s), [[1.9, -0.8, 1], [2.4, -3, 1.2]]);
      sides((x, z, s) => sproutTuft(g, x, z, s), [[1.5, -0.2, 1.2], [1.2, -1.8, 1]]);
    },
  },
  {
    id: 'dusk_garden', name: '暮色花園', pet: 'moth', sky: ['#5d4b90', '#f3b9c7'], ground: '#c9a7c9', fog: '#d9a8c2',
    light: { sky: '#ffe6f0', ground: '#7c5c95', hemi: 1.3, key: '#ffd9c2', keyI: 1.3 },
    particles: { count: 26, color: '#fff2a0', size: 0.06, drift: 0.08, firefly: true },
    build(g) {
      sides((x, z, s) => flower(g, x, z, s, '#f6b6d6'), [[2.3, -1.3, 1.3], [3.2, -3, 1.7]]);
      sides((x, z, s) => flower(g, x, z, s, '#c8b4f4', '#fff3c4'), [[1.8, -2.6, 1.0]]);
      sides((x, z, s) => bush(g, x, z, s, '#9fbf96'), [[2.0, -0.4, 0.9]]);
    },
  },
  {
    id: 'star_river', name: '漂浮星河', pet: 'ray', sky: ['#1a1440', '#3b2c70'], ground: null, fog: '#2a2058',
    light: { sky: '#cdc4ff', ground: '#2a2058', hemi: 1.35, key: '#e8e2ff', keyI: 1.3 },
    particles: { count: 60, color: '#fff7dc', size: 0.045, drift: 0.02 },
    build(g) {
      this.shards = [];
      sides((x, z, s) => {
        const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.25 * s, 0), crystalMat(rand() > 0.5 ? '#9fe8de' : '#c4b6f6'));
        k.material.emissiveIntensity = 0.15;
        k.position.set(x, 0.6 + rand() * 1.6, z);
        k.userData.y = k.position.y;
        g.add(k);
        this.shards.push(k);
      }, [[2.2, -1.0, 1], [2.8, -2.3, 1.3], [2.0, -3.5, 0.9], [3.4, -1.6, 0.7]]);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 24), new THREE.MeshBasicMaterial({ color: '#5a4aa6', transparent: true, opacity: 0.25 }));
      disc.rotation.x = -Math.PI / 2;
      g.add(disc);
    },
    tick(t) { (this.shards || []).forEach((k, i) => { k.rotation.y = t * 0.3 + i; k.position.y = k.userData.y + Math.sin(t * 0.6 + i) * 0.08; }); },
  },
  {
    id: 'moss_garden', name: '露水苔蘚庭園', pet: 'snail', sky: ['#cfe6d0', '#f6f8ea'], ground: '#bcd89c', fog: '#e2efda',
    light: { sky: '#fbfff2', ground: '#9fc187', hemi: 1.45, key: '#fff6e2', keyI: 1.5 },
    particles: { count: 16, color: '#ffffff', size: 0.04, drift: 0.02 },
    build(g) {
      sides((x, z, s) => stone(g, x, z, s, '#d8d4ca'), [[2.1, -0.8, 1.3], [2.8, -2.6, 1.6]]);
      sides((x, z, s) => moss(g, x, z, s), [[1.7, -1.6, 1.2], [2.6, -1.6, 1], [3.2, -3.6, 1.6]]);
      sides((x, z, s) => leafBig(g, x, z, s, -0.6), [[2.4, -3.0, 1.6]]);
      sides((x, z) => dew(g, x, 0.45, z), [[2.0, -0.85], [1.7, -1.55]]);
    },
  },
];
// 海洋魔法系列（月光織夢廳、雲海風鈴港、潮汐沙漏庭、露滴鏡湖）
SCENES.push(...OCEAN_SCENES);

// 建立場景物件（天空漸層、地面、裝飾、粒子）
export function buildScene(def) {
  const g = new THREE.Group();
  g.name = `scene_${def.id}`;
  // 天空：大球內側的上下漸層
  const skyGeo = new THREE.SphereGeometry(40, 24, 12);
  const top = new THREE.Color(def.sky[0]), bot = new THREE.Color(def.sky[1]);
  const p = skyGeo.attributes.position, cols = [];
  for (let i = 0; i < p.count; i++) {
    const k = THREE.MathUtils.clamp((p.getY(i) / 40) * 1.6 + 0.35, 0, 1);
    const c = bot.clone().lerp(top, k);
    cols.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  sky.name = 'sky';
  g.add(sky);
  if (def.ground) {
    const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 40), mat(def.ground));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.005;
    ground.name = 'ground';
    g.add(ground);
  }
  const deco = new THREE.Group();
  deco.name = 'decor';
  const ctx = { ...def };
  def.build.call(ctx, deco);
  g.add(deco);
  // 粒子：少量、緩慢
  const P = def.particles;
  const pos = new Float32Array(P.count * 3);
  const seeds = [];
  for (let i = 0; i < P.count; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (0.9 + rand() * 3), y = rand() * 3.2, z = -0.5 - rand() * 4;
    pos.set([x, y, z], i * 3);
    seeds.push({ x, y, z, s: 0.5 + rand() });
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ color: P.color, size: P.size, transparent: true, opacity: 0.7, depthWrite: false });
  const points = new THREE.Points(pg, pm);
  points.name = 'particles';
  g.add(points);
  return {
    group: g,
    def,
    tick(t, dt) {
      ctx.tick?.(t, dt);
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        if (P.rise) { s.y += dt * P.rise * s.s; if (s.y > 3.4) s.y = 0; }
        const y = s.y + Math.sin(t * 0.5 * s.s + i) * (P.drift ?? 0) * 3;
        pos[i * 3] = s.x + Math.sin(t * 0.3 * s.s + i) * (P.drift ?? 0.02) * 2;
        pos[i * 3 + 1] = y;
      }
      pg.attributes.position.needsUpdate = true;
      if (P.firefly) pm.opacity = 0.55 + Math.sin(t * 1.2) * 0.15;
    },
    dispose() { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); },
  };
}
