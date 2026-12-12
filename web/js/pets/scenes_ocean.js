// 海洋魔法系列的 4 款 3D 背景場景（低多邊形、柔和粉彩，和其他場景同一種做法）：
//   月光織夢廳、雲海風鈴港、潮汐沙漏庭、露滴鏡湖
// 裝飾集中在兩側與後方，中央留給角色；每個場景都有自己的小動畫（tick）。
// 格式和 scenes.js 的 SCENES 相同：{ id, name, sky: [上, 下], ground, fog, light, particles, build(g) }
// build 裡可以設定 this.tick = (t, dt) => {...}

import * as THREE from 'three';
import { V, mat, lowBall, crystalMat, clearMat } from './core.js';

const rnd = (() => { let s = 11; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const PI = Math.PI;
const add = (g, o, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); g.add(o); return o; };
const glow = (color, k = 0.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k, roughness: 0.3, flatShading: true });
const veilMat = (color, opacity) => new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.6, flatShading: true, side: THREE.DoubleSide, depthWrite: false });

// ---------- 共用小物件 ----------
// 柱子：底座、柱身、柱頭
function pillar(g, x, z, h, color = '#f4ecf6') {
  const p = new THREE.Group();
  add(p, new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.2, 8), mat(color)), 0, 0.1, 0);
  add(p, new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 4, 10), mat(color)), 0, 0.24, 0).rotation.x = PI / 2;
  add(p, new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, h, 8), mat(color)), 0, 0.2 + h / 2, 0);
  add(p, new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.18, 8), mat(color)), 0, 0.29 + h, 0);
  p.position.set(x, 0, z);
  g.add(p);
  return p;
}
// 半圓拱（兩根柱子＋拱圈），開口朝 +z
function arch(g, x, z, w, h, color = '#f4ecf6', thick = 0.16) {
  const a = new THREE.Group();
  for (const sx of [-1, 1]) add(a, new THREE.Mesh(new THREE.BoxGeometry(thick, h, thick), mat(color)), (w / 2) * sx, h / 2, 0);
  const ring = add(a, new THREE.Mesh(new THREE.TorusGeometry(w / 2, thick * 0.5, 4, 14, PI), mat(color)), 0, h, 0);
  ring.scale.z = 1;
  a.position.set(x, 0, z);
  g.add(a);
  return a;
}
// 扇貝（開著，裡面一顆珍珠）
function scallop(g, x, y, z, s, color = '#fbe3ee') {
  const sh = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const ang = -0.95 + i * 0.32;
    const r = lowBall(color, 1, 1, [0.09, 0.32, 0.05]);
    r.position.set(Math.sin(ang) * 0.24, Math.cos(ang) * 0.24, -0.05);
    r.rotation.z = -ang;
    sh.add(r);
  }
  const lid = sh.clone();
  lid.rotation.x = -1.1;
  const bottom = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const ang = -0.95 + i * 0.32;
    const r = lowBall(color, 1, 1, [0.09, 0.05, 0.3]);
    r.position.set(Math.sin(ang) * 0.24, 0, Math.cos(ang) * 0.2);
    r.rotation.y = ang;
    bottom.add(r);
  }
  const o = new THREE.Group();
  o.add(lid, bottom);
  add(o, lowBall('#fff8ee', 0.1, 1, [1, 1, 1], { material: mat('#fff8ee', { roughness: 0.15, metalness: 0.3 }) }), 0, 0.09, 0.12);
  o.position.set(x, y, z);
  o.scale.setScalar(s);
  g.add(o);
  return o;
}
function crystals(g, x, z, s, color = '#d9b8f2') {
  const c = new THREE.Group();
  const m = crystalMat(color);
  m.emissiveIntensity = 0.15;
  for (const [dx, h, rz] of [[0, 0.8, 0], [0.18, 0.5, -0.4], [-0.16, 0.45, 0.45]]) {
    const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), m);
    k.scale.set(0.8, h * 2.2, 0.8);
    k.position.set(dx, h * 0.33, 0);
    k.rotation.z = rz;
    c.add(k);
  }
  c.position.set(x, 0, z);
  c.scale.setScalar(s);
  g.add(c);
}
function rock(g, x, y, z, s, color = '#e2d3e6', sy = 0.6) {
  const r = lowBall(color, 0.4 * s, 1, [1.3, sy, 1]);
  r.position.set(x, y + 0.12 * s, z);
  r.rotation.y = rnd() * 3;
  g.add(r);
  return r;
}
function cloudPuff(color, s = 1) {
  const c = new THREE.Group();
  for (const [dx, dy, r] of [[0, 0, 0.5], [0.52, -0.1, 0.38], [-0.5, -0.12, 0.36], [0.2, 0.24, 0.34], [-0.25, 0.18, 0.3]]) add(c, lowBall(color, r, 1), dx, dy, 0);
  c.scale.setScalar(s);
  return c;
}
function leafSprig(g, x, z, s, color = '#a9d4a2') {
  const o = new THREE.Group();
  for (const [ang, h] of [[-0.6, 0.35], [0.5, 0.3], [0, 0.45]]) {
    const l = lowBall(color, 0.16, 0, [0.55, 1, 0.25]);
    l.position.set(Math.sin(ang) * 0.12, h, 0);
    l.rotation.z = -ang * 1.2;
    o.add(l);
  }
  o.position.set(x, 0, z);
  o.scale.setScalar(s);
  g.add(o);
}
function blossom(g, x, y, z, s, petal = '#f6b9d0') {
  const f = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    const p = lowBall(petal, 0.13, 0, [1, 0.6, 0.35]);
    p.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0);
    p.rotation.z = a;
    f.add(p);
  }
  f.add(lowBall('#f8df8a', 0.07, 1, [1, 1, 0.6]));
  f.position.set(x, y, z);
  f.rotation.x = -0.5;
  f.scale.setScalar(s);
  g.add(f);
}
// 垂墜的紗幕：上緣固定、往下有波浪，tick 時整片輕晃
function drape(w, h, color, opacity = 0.55, cols = 10, rows = 8) {
  const geo = new THREE.PlaneGeometry(w, h, cols, rows);
  geo.translate(0, -h / 2, 0);
  const base = Float32Array.from(geo.attributes.position.array);
  const m = new THREE.Mesh(geo, veilMat(color, opacity));
  m.userData.wave = (t, amp = 0.06, ph = 0) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      const k = -y / h; // 越下面擺越多
      p.setZ(i, base[i * 3 + 2] + Math.sin(x * 4 + t * 1.3 + ph) * amp * k + Math.sin(t * 0.8 + ph) * amp * 1.2 * k);
      p.setX(i, x + Math.sin(t * 0.7 + ph) * amp * 0.8 * k * k);
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
  };
  m.userData.wave(0);
  return m;
}
// 水滴形（尖端朝上），透明
function teardrop(r, material) {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, a = t * PI;
    const rr = Math.sin(a) * r * (1 - 0.55 * Math.max(0, t - 0.5) * 2) ** 1.3;
    pts.push(new THREE.Vector2(Math.max(0.0001, rr), -Math.cos(a) * r * (t > 0.5 ? 1.6 : 1)));
  }
  pts[pts.length - 1].x = 0.0001;
  return new THREE.Mesh(new THREE.LatheGeometry(pts.reverse(), 10), material);
}

// ---------- 場景 ----------
export const OCEAN_SCENES = [
  // 月光織夢廳：垂墜紗幕、懸浮織環、月光拱窗｜紗幕輕晃、光絲流動
  {
    id: 'moon_loom', name: '月光織夢廳', sky: ['#7d6bbf', '#e9def8'], ground: '#ddd0ef', fog: '#cfc0ea',
    light: { sky: '#f4ecff', ground: '#a993d6', hemi: 1.5, key: '#fff4e8', keyI: 1.35 },
    particles: { count: 18, color: '#fff8e6', size: 0.035, drift: 0.02, firefly: true },
    build(g) {
      // 後牆＋月光拱窗
      const wall = add(g, new THREE.Mesh(new THREE.BoxGeometry(9, 4.2, 0.3), mat('#cbb9ea')), 0, 2.1, -5.2);
      wall.name = 'wall';
      add(g, new THREE.Mesh(new THREE.CircleGeometry(0.95, 16, 0, PI), mat('#7c86c8')), 0, 1.75, -5.03);
      add(g, new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.75), mat('#8d95d2')), 0, 0.875, -5.03);
      const moon = add(g, new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), glow('#fff6dc', 0.85)), 0.25, 1.95, -5.0);
      moon.scale.z = 0.4;
      for (const [x, s] of [[-0.45, 0.9], [0.5, 0.7]]) add(g, cloudPuff('#c3b5ea', 0.35 * s), x, 0.55, -4.98);
      const frame = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.1, 4, 16, PI), mat('#f6eefa')), 0, 1.75, -4.98);
      frame.name = 'window_frame';
      for (const sx of [-1, 1]) add(g, new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.75, 0.22), mat('#f6eefa')), 0.98 * sx, 0.875, -4.98);
      // 月光光束（會慢慢明暗）
      const beamGeo = new THREE.CylinderGeometry(0.25, 1.1, 4.6, 10, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({ color: '#fff6dc', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const beam = add(g, new THREE.Mesh(beamGeo, beamMat), 0.1, 1.05, -3.0);
      beam.rotation.x = 1.0;
      // 地上的月光圓斑
      const spot = add(g, new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), new THREE.MeshBasicMaterial({ color: '#fff6ea', transparent: true, opacity: 0.22, depthWrite: false })), 0.1, 0.01, -1.4);
      spot.rotation.x = -PI / 2;
      spot.scale.set(1.4, 0.7, 1);
      // 兩側柱子
      for (const [x, z] of [[-2.3, -1.6], [2.3, -1.6], [-3.0, -3.8], [3.0, -3.8]]) pillar(g, x, z, 3.2);
      // 頂上與兩側的垂墜紗幕
      const drapes = [];
      for (const [x, z, w, h, c, ph] of [[-2.0, -1.4, 1.5, 2.6, '#c7a6f0', 0], [2.0, -1.4, 1.5, 2.6, '#c7a6f0', 1.5], [-0.9, -3.4, 2.4, 1.3, '#d3b6f4', 0.7], [0.9, -3.4, 2.4, 1.2, '#d3b6f4', 2.2], [-2.8, -3.6, 1.2, 3.2, '#bea0ec', 1.1], [2.8, -3.6, 1.2, 3.2, '#bea0ec', 2.8]]) {
        const d = add(g, drape(w, h, c, 0.42), x, 3.55, z);
        d.userData.ph = ph;
        drapes.push(d);
      }
      // 懸浮織環：奶油色圓環，裡面三條薄荷光絲，光珠沿著光絲流動
      const looms = [];
      for (const [x, y, z, s, ph] of [[-1.55, 2.45, -2.2, 0.55, 0], [1.6, 2.3, -2.6, 0.45, 1.7]]) {
        const lg = add(g, new THREE.Group(), x, y, z);
        lg.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 5, 24), mat('#fbf3e6', { roughness: 0.35, metalness: 0.2 })));
        // 吊繩
        add(lg, new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.2, 4), mat('#f2e8f0')), 0, 2.1, 0);
        const curves = [];
        for (let i = 0; i < 3; i++) {
          const k = (i - 1) * 0.4;
          const c = new THREE.CatmullRomCurve3([V(-0.93, k * 0.4, 0), V(-0.4, 0.5 - k, 0.03), V(0.15, -0.3 + k * 0.5, -0.03), V(0.6, 0.35 - k * 0.3, 0.02), V(0.93, -k * 0.35, 0)]);
          lg.add(new THREE.Mesh(new THREE.TubeGeometry(c, 30, 0.02, 4, false), glow('#9ff2d4', 0.5)));
          curves.push(c);
        }
        const beads = [];
        for (let i = 0; i < 6; i++) {
          const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), glow('#e9fff6', 1.2));
          lg.add(b);
          beads.push({ b, c: curves[i % 3], off: i / 6 });
        }
        // 下方的珍珠墜
        for (const sx of [-1, 1]) {
          add(lg, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), mat('#f2e8f0')), 0.75 * sx, -0.95, 0);
          add(lg, lowBall('#fff8ee', 0.06, 1), 0.75 * sx, -1.22, 0);
        }
        lg.scale.setScalar(s);
        lg.rotation.y = -x * 0.15;
        looms.push({ lg, beads, y, ph });
      }
      // 側邊：扇貝珍珠座、水晶、水母燈、垂掛布
      add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.3, 10), mat('#f1e6f6')), -1.9, 0.15, -2.6);
      scallop(g, -1.9, 0.3, -2.6, 1.3);
      crystals(g, -1.35, -3.3, 0.9, '#e7b6e2');
      crystals(g, 1.5, -3.4, 1, '#d7b2f2');
      add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.45, 10), mat('#f1e6f6')), 2.0, 0.22, -2.8);
      const jelly = new THREE.Group();
      jelly.add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 5, 0, PI * 2, 0, PI / 2), new THREE.MeshStandardMaterial({ color: '#efe6ff', emissive: '#d8c8ff', emissiveIntensity: 0.4, transparent: true, opacity: 0.8, flatShading: true })));
      for (let i = 0; i < 5; i++) add(jelly, new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.012, 0.45, 4), clearMat('#e8ddff', 0.6)), Math.cos(i * 1.25) * 0.16, -0.22, Math.sin(i * 1.25) * 0.16);
      add(g, jelly, 2.0, 1.0, -2.8);
      for (const [x, z] of [[-1.5, -2.2], [2.5, -2.4]]) add(g, lowBall('#fff1d6', 0.12, 1, [1, 0.8, 1], { material: glow('#fff1d6', 0.6) }), x, 0.12, z);
      leafSprig(g, -2.5, -2.2, 1.3);
      leafSprig(g, 2.6, -3.0, 1.2);
      // 前景兩角：水晶、扇貝珍珠、圓坐墊
      crystals(g, -2.7, 0.9, 1.5, '#d7b2f2');
      rock(g, -2.2, 0, 1.5, 1.0, '#e6d8f0', 0.5);
      rock(g, 2.5, 0, 1.0, 1.3, '#e6d8f0', 0.5);
      scallop(g, 2.5, 0.38, 1.05, 1.1);
      crystals(g, 3.0, 0.4, 1.0, '#e7b6e2');
      leafSprig(g, -1.9, 1.3, 1.1);
      for (const [x, z] of [[-2.0, 0.3], [2.0, 1.6]]) add(g, lowBall('#fff1d6', 0.1, 1, [1, 0.8, 1], { material: glow('#fff1d6', 0.6) }), x, 0.1, z);
      this.tick = (t) => {
        for (const d of drapes) d.userData.wave(t, 0.07, d.userData.ph);
        for (const L of looms) {
          L.lg.position.y = L.y + Math.sin(t * 0.7 + L.ph) * 0.06;
          L.lg.rotation.z = Math.sin(t * 0.4 + L.ph) * 0.05;
          for (const B of L.beads) B.b.position.copy(B.c.getPointAt((t * 0.12 + B.off) % 1));
        }
        beamMat.opacity = 0.1 + Math.sin(t * 0.6) * 0.04;
      };
    },
  },
  // 雲海風鈴港：雲端渡口、貝殼風鈴、月牙浮台｜風鈴擺動、雲海漂移
  {
    id: 'cloud_harbor', name: '雲海風鈴港', sky: ['#b9e4dc', '#fbd2c6'], ground: '#f7e1e3', fog: '#f8d6d2',
    light: { sky: '#fff2ea', ground: '#dcaec4', hemi: 1.55, key: '#ffe9d6', keyI: 1.45 },
    particles: { count: 14, color: '#fff6ee', size: 0.035, drift: 0.02 },
    build(g) {
      // 夕陽
      add(g, new THREE.Mesh(new THREE.CircleGeometry(0.8, 20), new THREE.MeshBasicMaterial({ color: '#ffe7b8', fog: false })), 0.3, 0.75, -9);
      // 遠方雲海（會慢慢漂移、循環）
      const drift = [];
      for (let i = 0; i < 16; i++) {
        const c = cloudPuff(i % 3 ? '#fbe2ea' : '#f2d9f0', 0.7 + rnd() * 0.8);
        const z = -4 - rnd() * 4, y = -0.1 + rnd() * 0.7;
        c.position.set(-7 + rnd() * 14, y, z);
        g.add(c);
        drift.push({ c, v: 0.05 + rnd() * 0.08 });
      }
      // 近處兩側的雲團（地面邊緣）
      for (const [x, z, s] of [[-2.7, -0.4, 1.0], [2.8, -0.3, 0.95], [-3.5, -2.0, 1.4], [3.6, -2.2, 1.3], [-2.4, 1.2, 0.8], [2.5, 1.3, 0.8]]) add(g, cloudPuff('#f9e6ee', s), x, 0.1, z);
      // 雲端渡口：中間一條木棧道伸進雲海，盡頭有兩根繫船柱
      for (let i = 0; i < 9; i++) {
        const z = -1.7 - i * 0.36;
        const pl = add(g, new THREE.Mesh(new THREE.BoxGeometry(1.1 - i * 0.03, 0.07, 0.3), mat(i % 2 ? '#f0d6c4' : '#ecd0bf')), (rnd() - 0.5) * 0.04, 0.05, z);
        pl.rotation.y = (rnd() - 0.5) * 0.06;
      }
      for (const sx of [-1, 1]) for (const z of [-2.0, -3.2, -4.6]) {
        add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 6), mat('#d9b8a8')), 0.58 * sx, 0.2, z);
        add(g, lowBall('#fff1dc', 0.06, 1, [1, 1, 1], { material: glow('#fff1dc', 0.6) }), 0.58 * sx, 0.5, z);
      }
      // 兩側的拱門，拱下掛著貝殼風鈴
      const chimes = [];
      for (const sx of [-1, 1]) {
        const ax = 2.25 * sx, az = -2.3;
        arch(g, ax, az, 1.2, 1.9, '#c9b2e6', 0.2);
        for (const dx of [-0.6, 0.6]) add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.2, 8), mat('#eadbe6')), ax + dx, 0.1, az);
        add(g, lowBall('#fff8ee', 0.09, 1), ax, 2.6, az + 0.05);
        // 薄荷色垂布，掛在拱的外側
        const cloth = add(g, drape(0.45, 1.1, '#a8e3cc', 0.8, 4, 6), ax + 0.62 * sx, 2.2, az + 0.12);
        cloth.rotation.z = 0.12 * sx;
        cloth.userData.ph = sx;
        chimes.push({ cloth });
        // 風鈴：一個透明鈴鐺、一個貝殼鈴，各自擺動
        for (const [dx, kind, len, ph] of [[-0.22, 'bell', 0.6, 0], [0.2, 'shell', 0.85, 1.3]]) {
          const pivot = add(g, new THREE.Group(), ax + dx * 1.2, 2.3, az + 0.05);
          add(pivot, new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 4), mat('#e3c7a0')), 0, -len / 2, 0);
          const body = new THREE.Group();
          body.position.y = -len - 0.12;
          if (kind === 'bell') {
            body.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 5, 0, PI * 2, 0, PI * 0.55), new THREE.MeshStandardMaterial({ color: '#c8eef0', transparent: true, opacity: 0.75, roughness: 0.15, flatShading: true, side: THREE.DoubleSide })));
          } else {
            for (let i = 0; i < 5; i++) {
              const ang = -0.8 + i * 0.4;
              const r = lowBall('#fbd9d4', 1, 1, [0.05, 0.17, 0.04]);
              r.position.set(Math.sin(ang) * 0.1, 0.02 + Math.cos(ang) * 0.1, 0);
              r.rotation.z = -ang;
              body.add(r);
            }
          }
          add(body, lowBall('#fff8ee', 0.045, 1), 0, -0.14, 0);
          add(body, lowBall('#a8e3cc', 1, 0, [0.04, 0.1, 0.02]), 0, -0.3, 0);
          pivot.add(body);
          chimes.push({ pivot, ph: ph + sx });
        }
        // 扇貝珍珠與水晶
        rock(g, ax + 0.2 * sx, 0, az + 1.3, 1.0, '#f1dde2', 0.55);
        scallop(g, ax + 0.15 * sx, 0.3, az + 1.35, 1.1, '#fbe0ea');
        crystals(g, ax - 0.7 * sx, az + 1.2, 0.7, '#dcb9f4');
        leafSprig(g, ax + 0.75 * sx, az + 0.8, 1.2, '#a5d2a0');
      }
      // 遠方兩座月牙浮台，中間串著珍珠燈串
      const floats = [];
      for (const [x, y, z, s, flip] of [[-1.3, 1.25, -5, 1, 1], [1.5, 1.0, -5.6, 0.8, -1]]) {
        const f = add(g, new THREE.Group(), x, y, z);
        add(f, new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.35, 0.18, 10), mat('#f3e3ea')), 0, 0, 0);
        const moon = add(f, new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.11, 5, 14, PI * 1.1), mat('#f7ecd9')), -0.35 * flip, 0.45, -0.1);
        moon.rotation.z = flip > 0 ? PI * 0.15 : PI * 0.75;
        add(f, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 5), mat('#c9b2e6')), 0.35 * flip, 0.25, 0);
        f.scale.setScalar(s);
        floats.push({ f, y, ph: x });
      }
      const string = new THREE.CatmullRomCurve3([V(-0.95, 1.5, -5), V(0, 0.9, -5.3), V(1.25, 1.25, -5.6)]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(string, 20, 0.008, 3, false), mat('#f2dcb8')));
      for (let i = 1; i < 9; i++) add(g, new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), glow('#fff4dc', 0.9)), ...string.getPointAt(i / 9).toArray());
      this.tick = (t, dt) => {
        for (const d of drift) { d.c.position.x += d.v * dt; if (d.c.position.x > 7.5) d.c.position.x = -7.5; }
        for (const c of chimes) {
          if (c.pivot) { c.pivot.rotation.z = Math.sin(t * 1.6 + c.ph) * 0.14; c.pivot.rotation.x = Math.sin(t * 1.1 + c.ph) * 0.06; }
          if (c.cloth) c.cloth.userData.wave(t, 0.05, c.cloth.userData.ph);
        }
        for (const F of floats) F.f.position.y = F.y + Math.sin(t * 0.6 + F.ph) * 0.06;
      };
    },
  },
  // 潮汐沙漏庭：海水與星砂沙漏、珍珠拱廊｜星砂落下、水光流轉
  {
    id: 'tide_hourglass', name: '潮汐沙漏庭', sky: ['#8fd3d6', '#eaf6f2'], ground: '#f3e6ea', fog: '#d7ecec',
    light: { sky: '#effcff', ground: '#c7b6e4', hemi: 1.55, key: '#fff6ee', keyI: 1.4 },
    particles: { count: 18, color: '#ffffff', size: 0.035, drift: 0.015, rise: 0.08 },
    build(g) {
      // 後方的珍珠拱廊：一排拱門，拱頂有扇貝與珍珠
      for (const [x, z, s] of [[-0.9, -5.2, 1], [0.9, -5.2, 1], [-2.6, -4.8, 0.9], [2.7, -4.8, 0.9]]) {
        const a = arch(g, x, z, 1.4 * s, 1.6 * s, '#f5ecf2', 0.18);
        scallop(g, x, 1.6 * s + 0.75 * s, z + 0.05, 0.9 * s, '#f8e1ec');
      }
      add(g, new THREE.Mesh(new THREE.BoxGeometry(7, 0.18, 0.4), mat('#f5ecf2')), 0, 2.45, -5.25);
      // 臺階
      for (let i = 0; i < 3; i++) add(g, new THREE.Mesh(new THREE.BoxGeometry(2.4 - i * 0.4, 0.12, 0.5), mat('#f2e6f0')), 0, 0.06 + i * 0.12, -4.2 - i * 0.35);
      // 左邊的大沙漏：上半是海水、下半是淡紫星砂，中間星砂一顆顆落下
      const hg = add(g, new THREE.Group(), -1.75, 0, -2.4);
      const glassPts = [];
      for (let i = 0; i <= 16; i++) {
        const y = i / 16 * 1.8;
        const k = Math.abs(y - 0.9) / 0.9;
        glassPts.push(new THREE.Vector2(0.06 + 0.5 * Math.sin(Math.min(1, k) * PI / 2) ** 1.6 * (k > 0.95 ? (1 - k) * 18 : 1), y));
      }
      const glass = add(hg, new THREE.Mesh(new THREE.LatheGeometry(glassPts, 14), clearMat('#e8fbff', 0.3)), 0, 0.3, 0);
      glass.renderOrder = 2;
      // 上半海水
      const waterPts = glassPts.filter((p) => p.y >= 1.05 && p.y <= 1.55).map((p) => new THREE.Vector2(p.x * 0.94, p.y));
      waterPts.unshift(new THREE.Vector2(0.0001, waterPts[0].y));
      waterPts.push(new THREE.Vector2(0.0001, waterPts[waterPts.length - 1].y));
      add(hg, new THREE.Mesh(new THREE.LatheGeometry(waterPts, 14), new THREE.MeshStandardMaterial({ color: '#9fe8d8', transparent: true, opacity: 0.7, roughness: 0.1, flatShading: true })), 0, 0.3, 0);
      for (const [x, y] of [[-0.12, 1.55], [0.1, 1.6], [0, 1.5]]) add(hg, lowBall('#fff8ee', 0.05, 1), x, y, 0.1);
      // 下半星砂堆
      const sand = add(hg, new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.32, 12), mat('#d8c3f2', { emissive: '#c9b0f0', emissiveIntensity: 0.15 })), 0, 0.46, 0);
      // 框架：上下圓盤＋三根彎柱＋頂上的扇貝珍珠
      for (const y of [0.3, 2.1]) add(hg, new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.12, 12), mat('#f6eef3')), 0, y, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2 + 0.5;
        add(hg, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 5), mat('#f6eef3')), Math.cos(a) * 0.6, 1.2, Math.sin(a) * 0.6);
      }
      scallop(hg, 0, 2.18, 0, 1.3, '#f8e1ec');
      add(hg, new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.3, 12), mat('#f1e3ee')), 0, 0.15, 0);
      // 落下的星砂
      const grains = [];
      for (let i = 0; i < 10; i++) {
        const gr = add(hg, new THREE.Mesh(new THREE.IcosahedronGeometry(0.018, 0), glow('#fff4ff', 0.9)), 0, 1.2, 0);
        grains.push({ gr, off: i / 10 });
      }
      // 右邊的水晶球吊架（會輕晃）
      add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.25, 10), mat('#f1e3ee')), 1.95, 0.12, -2.6);
      const stand = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 5, 16, PI * 1.3), mat('#f6eef3')), 1.95, 0.85, -2.6);
      stand.rotation.z = -PI * 0.15;
      scallop(g, 1.95, 1.38, -2.6, 0.7, '#f8e1ec');
      const orbPivot = add(g, new THREE.Group(), 1.95, 1.25, -2.6);
      add(orbPivot, new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 4), mat('#e6d6e6')), 0, -0.15, 0);
      add(orbPivot, new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 1), clearMat('#c9f4ee', 0.45)), 0, -0.45, 0);
      add(orbPivot, new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshStandardMaterial({ color: '#9fe8d8', transparent: true, opacity: 0.8, flatShading: true })), 0, -0.5, 0);
      // 地面的水光（緩慢流轉）
      const caustics = [];
      const cm = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthWrite: false });
      for (let i = 0; i < 12; i++) {
        const c = add(g, new THREE.Mesh(new THREE.CircleGeometry(0.3 + rnd() * 0.35, 6), cm), -3 + rnd() * 6, 0.012, -0.5 - rnd() * 3.5);
        c.rotation.x = -PI / 2;
        c.scale.set(1.8, 0.6, 1);
        caustics.push({ c, x: c.position.x, z: c.position.z, ph: rnd() * 6 });
      }
      // 兩側的扇貝、海草、玻璃珠
      for (const [x, z, s] of [[-2.7, -1.3, 1.1], [2.6, -1.2, 1], [3.1, -3.4, 1.2]]) scallop(g, x, 0.2, z, s, '#f8e1ec');
      const weeds = [];
      for (const [x, z, s] of [[-2.9, -2.6, 1.2], [-1.0, -3.4, 0.9], [2.9, -2.2, 1.1], [1.1, -3.6, 0.9]]) {
        const w = new THREE.Group();
        for (let i = 0; i < 5; i++) add(w, lowBall('#a9d6b4', 0.1, 0, [0.7, 1.7, 0.4]), Math.sin(i * 0.9) * 0.07, 0.15 + i * 0.27, 0);
        w.position.set(x, 0, z);
        w.scale.setScalar(s);
        g.add(w);
        weeds.push(w);
      }
      for (const [x, z] of [[-2.2, -0.9], [-2.5, -0.7], [2.2, -0.8], [2.0, -1.0]]) add(g, lowBall('#9fe2d3', 0.09, 1, [1, 0.7, 1], { material: new THREE.MeshStandardMaterial({ color: '#9fe2d3', transparent: true, opacity: 0.8, roughness: 0.1, flatShading: true }) }), x, 0.06, z);
      this.tick = (t) => {
        for (const G of grains) {
          const k = (t * 0.55 + G.off) % 1;
          G.gr.position.set(Math.sin(G.off * 20) * 0.015, 1.2 - k * 0.5, 0);
        }
        sand.scale.y = 1 + Math.sin(t * 0.2) * 0.03;
        orbPivot.rotation.z = Math.sin(t * 1.2) * 0.12;
        for (const C of caustics) { C.c.position.x = C.x + Math.sin(t * 0.35 + C.ph) * 0.25; C.c.position.z = C.z + Math.cos(t * 0.3 + C.ph) * 0.15; C.c.rotation.z = t * 0.1 + C.ph; }
        cm.opacity = 0.18 + Math.sin(t * 0.8) * 0.05;
        for (const [i, w] of weeds.entries()) w.rotation.z = Math.sin(t * 0.9 + i) * 0.08;
      };
    },
  },
  // 露滴鏡湖：巨型露珠映照花園、柔軟垂葉｜露珠輕晃、湖面漣漪
  {
    id: 'dew_lake', name: '露滴鏡湖', sky: ['#bba9ea', '#eef0fb'], ground: '#bfe6e2', fog: '#dcd9f2',
    light: { sky: '#f2f4ff', ground: '#a6d6d4', hemi: 1.55, key: '#fffaf0', keyI: 1.45 },
    particles: { count: 14, color: '#ffffff', size: 0.035, drift: 0.02 },
    build(g) {
      // 湖面：地面本身是淡青色，再疊一層會反光的水面
      const water = add(g, new THREE.Mesh(new THREE.CircleGeometry(10, 40), new THREE.MeshStandardMaterial({ color: '#c6ece8', roughness: 0.15, metalness: 0.25, transparent: true, opacity: 0.85, flatShading: true })), 0, 0.004, 0);
      water.rotation.x = -PI / 2;
      // 遠方：紫色山、紫藤花拱、小瀑布
      for (const [x, z, s, c] of [[-3.8, -9, 1.3, '#d3c8ef'], [3.6, -9.5, 1.5, '#cfc4ee'], [0.4, -11, 1.8, '#dad0f3']]) {
        const m = add(g, new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.6, 6), mat(c)), x, 1.2 * s, z);
        m.scale.setScalar(s);
      }
      add(g, new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 0.7, 10), mat('#d9c8ea')), 0, 0.35, -5.6);
      const wa = arch(g, 0, -5.4, 1.5, 1.2, '#efe3f2', 0.16);
      wa.position.y = 0.7;
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * PI;
        const w = add(g, lowBall(i % 2 ? '#b9a0e8' : '#c8b2f0', 0.14, 0, [1, 1.6, 1]), Math.cos(a) * 0.78, 0.7 + 1.2 + Math.sin(a) * 0.78 - 0.12, -5.3);
        w.rotation.z = rnd();
      }
      const fallMat = new THREE.MeshBasicMaterial({ color: '#eafcff', transparent: true, opacity: 0.55, depthWrite: false });
      const falls = [];
      for (const x of [-0.5, 0.45]) {
        const f = add(g, new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.7, 1, 6), fallMat), x, 0.35, -4.95);
        falls.push(f);
      }
      // 岸邊粉色踏石與小花
      for (const [x, z, s] of [[-2.3, -0.4, 0.9], [-2.9, 0.3, 0.8], [2.3, -0.3, 0.9], [2.9, 0.4, 0.8], [-1.9, -2.8, 1.1], [2.1, -3.0, 1.1]]) {
        const st = add(g, new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.46 * s, 0.12, 7), mat('#f1d3e3')), x, 0.06, z);
        st.rotation.y = rnd();
      }
      for (const [x, z] of [[-2.6, -1.8], [-3.1, -2.6], [2.7, -1.9], [3.0, -2.8], [-1.6, -3.3], [1.7, -3.5]]) {
        rock(g, x, 0, z, 1.0, '#ddd0ec', 0.7);
        blossom(g, x + 0.2, 0.42, z + 0.25, 0.9);
        leafSprig(g, x - 0.25, z + 0.15, 1, '#a7d7a6');
      }
      // 兩側彎彎的淡紫莖、柔軟垂葉，葉尖掛著巨型露珠（會輕晃）
      const dews = [];
      const dewMat = new THREE.MeshStandardMaterial({ color: '#f2faff', transparent: true, opacity: 0.38, roughness: 0.02, metalness: 0.3, flatShading: false, depthWrite: false });
      for (const [sx, z, s, len] of [[-1, -1.9, 1.15, 0.75], [1, -2.2, 1, 0.6], [-1, -3.4, 0.9, 0.4]]) {
        const base = V(2.9 * sx, 0, z);
        const stem = new THREE.CatmullRomCurve3([base, V(2.8 * sx, 1.4 * s, z), V(2.3 * sx, 2.5 * s, z + 0.1), V(1.7 * sx, 2.6 * s, z + 0.2)]);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(stem, 16, 0.07 * s, 5, false), mat('#c6aee6')));
        const tip = stem.getPointAt(1);
        const leaf = add(g, lowBall('#b5dcae', 0.6 * s, 1, [1.1, 0.12, 0.7]), tip.x - 0.1 * sx, tip.y + 0.05, tip.z);
        leaf.rotation.set(0.2, 0, 0.35 * sx);
        // 露珠吊在葉尖下
        const pivot = add(g, new THREE.Group(), tip.x - 0.35 * sx * s, tip.y - 0.05, tip.z + 0.1);
        add(pivot, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, len * 0.4, 5), dewMat), 0, -len * 0.2, 0);
        const drop = add(pivot, teardrop(0.32 * s, dewMat), 0, -len * 0.4 - 0.35 * s, 0);
        drop.renderOrder = 3;
        // 露珠裡映著小小的花園（迷你紫藤拱與花）
        const mini = add(pivot, new THREE.Group(), 0, -len * 0.4 - 0.42 * s, 0);
        add(mini, new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 3, 8, PI), mat('#efe3f2')), 0, 0, 0);
        for (let i = 0; i < 4; i++) add(mini, lowBall('#c0a6ee', 0.03, 0), -0.09 + i * 0.06, 0.1, 0);
        add(mini, lowBall('#f6b9d0', 0.035, 0), -0.12, -0.08, 0.02);
        add(mini, lowBall('#f6b9d0', 0.035, 0), 0.12, -0.08, 0.02);
        mini.scale.setScalar(s * 1.1);
        // 葉面上的小水珠
        add(g, new THREE.Mesh(new THREE.SphereGeometry(0.07 * s, 10, 6), dewMat), tip.x - 0.25 * sx, tip.y + 0.14, tip.z + 0.05).scale.y = 0.6;
        dews.push({ pivot, ph: z * 2 });
      }
      // 湖面漣漪：一圈圈擴散
      const ripples = [];
      for (const [x, z, ph, s] of [[0, 0.2, 0, 1.4], [0, 0.2, 2.2, 1.4], [-1.4, -1.6, 1.1, 0.8], [1.5, -1.4, 3.1, 0.9], [0.4, -2.8, 0.6, 0.8]]) {
        const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
        const r = add(g, new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40), m), x, 0.015, z);
        r.rotation.x = -PI / 2;
        ripples.push({ r, m, ph, s });
      }
      this.tick = (t) => {
        for (const D of dews) { D.pivot.rotation.z = Math.sin(t * 0.9 + D.ph) * 0.06; D.pivot.rotation.x = Math.sin(t * 0.7 + D.ph) * 0.04; }
        for (const R of ripples) {
          const k = ((t + R.ph) / 4.4) % 1;
          R.r.scale.setScalar(0.15 + k * R.s);
          R.m.opacity = 0.5 * (1 - k) * Math.min(1, k * 6);
        }
        for (const f of falls) f.material.opacity = 0.45 + Math.sin(t * 3) * 0.08;
      };
    },
  },
];
