// 原有的 9 款配件（青蛙帽、小熊帽…），從舊的貓狗角色移植過來，八隻魔法生物都能戴。
// build(a) 拿到角色的錨點 a = { C: 臉所在的球心, R: 球半徑 (x,y,z), surf: 表面工具, eyeX, eyeY }，
// 物件座標是角色的 body 掛載點（臉所在那一層的原點）。造型與材質保留原樣。

import * as THREE from 'three';

export function gloss(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.08, ...extra });
}


const Z = new THREE.Vector3(0, 0, 1);
const g = () => new THREE.Group();

// 貼著頭頂的帽子圓頂
function dome(a, thetaMax, color, grow = 1.06) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 28, 0, Math.PI * 2, 0, thetaMax), gloss(color, { side: THREE.DoubleSide }));
  m.position.copy(a.C);
  m.scale.copy(a.R).multiplyScalar(grow);
  return m;
}
const topY = (a, k = 1) => a.C.y + a.R.y * k;
const ball = (r, color, extra) => new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), gloss(color, extra));

// 眼睛前方的位置（眼鏡用）
function eyeFront(a, sx, lift = 0.05) { return a.surf.point(a.eyeX * sx, a.eyeY, lift); }

function heartShape(s) {
  const h = new THREE.Shape();
  h.moveTo(0, -0.9 * s);
  h.bezierCurveTo(-1.3 * s, -0.1 * s, -0.9 * s, 0.9 * s, 0, 0.35 * s);
  h.bezierCurveTo(0.9 * s, 0.9 * s, 1.3 * s, -0.1 * s, 0, -0.9 * s);
  return h;
}

export const CLASSIC_ACCESSORIES = [
  {
    id: 'classic_frog', classic: true, name: '青蛙帽', slot: 'head', mount: 'body',
    build(a) {
      const o = g();
      o.add(dome(a, Math.PI * 0.42, '#8fd16a', 1.07));
      for (const sx of [-1, 1]) {
        const e = ball(0.12, '#8fd16a');
        e.position.set(a.C.x + 0.24 * sx, topY(a, 0.86), a.C.z + 0.12);
        o.add(e);
        const w = ball(0.08, '#ffffff', { roughness: 0.25 });
        w.position.copy(e.position).add(new THREE.Vector3(0, 0.02, 0.07));
        o.add(w);
        const p = ball(0.045, '#241a3a', { roughness: 0.2 });
        p.position.copy(w.position).add(new THREE.Vector3(0, 0, 0.05));
        o.add(p);
      }
      return o;
    },
  },
  {
    id: 'classic_bear', classic: true, name: '小熊帽', slot: 'head', mount: 'body',
    build(a) {
      const o = g();
      o.add(dome(a, Math.PI * 0.42, '#b9825a', 1.07));
      for (const sx of [-1, 1]) {
        const ear = ball(0.13, '#b9825a');
        ear.scale.set(1, 1, 0.6);
        ear.position.set(a.C.x + 0.34 * sx, topY(a, 0.82), a.C.z);
        o.add(ear);
        const inner = ball(0.075, '#f2c9a5');
        inner.scale.set(1, 1, 0.4);
        inner.position.copy(ear.position).add(new THREE.Vector3(0, -0.01, 0.06));
        o.add(inner);
      }
      return o;
    },
  },
  {
    id: 'classic_cap', classic: true, name: '棒球帽', slot: 'head', mount: 'body',
    build(a) {
      const o = g();
      o.add(dome(a, Math.PI * 0.3, '#3d4f9a', 1.07));
      const ry = Math.cos(Math.PI * 0.3) * a.R.y * 1.07;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.025, 40, 1, false, -Math.PI / 2, Math.PI), gloss('#2f3e7e'));
      brim.position.set(a.C.x, a.C.y + ry - 0.01, a.C.z + 0.3);
      brim.rotation.x = 0.18;
      o.add(brim);
      const btn = ball(0.04, '#ff6f8f');
      btn.position.set(a.C.x, topY(a, 1.07) + 0.01, a.C.z);
      o.add(btn);
      return o;
    },
  },
  {
    id: 'classic_crown', classic: true, name: '皇冠', slot: 'head', mount: 'body',
    build(a) {
      const o = g();
      const gold = gloss('#ffd36e', { metalness: 0.55, roughness: 0.22, side: THREE.DoubleSide });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.1, 32, 1, true), gold);
      band.position.set(0, 0, 0);
      o.add(band);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 12), gold);
        spike.position.set(Math.sin(ang) * 0.18, 0.1, Math.cos(ang) * 0.18);
        o.add(spike);
        const tip = ball(0.022, '#fff3c4', { metalness: 0.3 });
        tip.position.set(Math.sin(ang) * 0.18, 0.165, Math.cos(ang) * 0.18);
        o.add(tip);
      }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.04, 0), gloss('#ff5d8f', { roughness: 0.1, flatShading: true }));
      gem.position.set(0, 0, 0.2);
      o.add(gem);
      o.position.set(a.C.x, topY(a, 1) + 0.02, a.C.z);
      o.rotation.z = 0.12;
      return o;
    },
  },
  {
    id: 'classic_flower', classic: true, name: '花草花冠', slot: 'head', mount: 'body',
    build(a) {
      const o = g();
      const y = topY(a, 0.72);
      const r = a.R.x * Math.sin(Math.acos(0.72)) * 1.04;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 10, 64), gloss('#6cbf4f'));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(a.C.x, y, a.C.z);
      o.add(ring);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const leaf = ball(0.06, '#7fcf5c');
        leaf.scale.set(0.5, 0.3, 1.1);
        leaf.position.set(a.C.x + Math.sin(ang) * r, y + 0.02, a.C.z + Math.cos(ang) * r);
        leaf.rotation.y = ang + Math.PI / 2;
        o.add(leaf);
      }
      for (const [ang, c] of [[-0.6, '#ff9fcf'], [0, '#fff3b0'], [0.6, '#c9b6ff']]) {
        const f = ball(0.055, c);
        f.position.set(a.C.x + Math.sin(ang) * r, y + 0.04, a.C.z + Math.cos(ang) * r);
        o.add(f);
        const center = ball(0.022, '#ffd36e');
        center.position.copy(f.position).add(new THREE.Vector3(0, 0, 0.05));
        o.add(center);
      }
      return o;
    },
  },
  {
    id: 'classic_headphones', classic: true, name: '耳機', slot: 'head', mount: 'body',
    build(a) {
      const o = g();
      const R = a.R.x + 0.05;
      const band = new THREE.Mesh(new THREE.TorusGeometry(R, 0.035, 12, 64, Math.PI), gloss('#b79cff'));
      band.position.set(a.C.x, a.C.y + 0.02, a.C.z - 0.04);
      band.scale.set(1, (a.R.y + 0.07) / R, 1);
      o.add(band);
      for (const sx of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 32), gloss('#b79cff'));
        cup.rotation.z = Math.PI / 2;
        cup.position.set(a.C.x + (a.R.x + 0.03) * sx, a.C.y + 0.02, a.C.z - 0.04);
        o.add(cup);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 28), gloss('#ffc2dc'));
        pad.rotation.z = Math.PI / 2;
        pad.position.copy(cup.position).add(new THREE.Vector3(0.06 * sx, 0, 0));
        o.add(pad);
      }
      return o;
    },
  },
  {
    id: 'classic_sunglasses', classic: true, name: '墨鏡', slot: 'face', mount: 'body',
    build(a) {
      const o = g();
      const lensMat = gloss('#1f1b2e', { roughness: 0.12, metalness: 0.4 });
      const pts = [];
      for (const sx of [-1, 1]) {
        const p = eyeFront(a, sx, 0.06);
        pts.push(p);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.025, 32), lensMat);
        lens.position.copy(p);
        lens.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.surf.normal(a.eyeX * sx, a.eyeY));
        lens.scale.set(1.2, 1, 0.9);
        o.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.1, 4, 8), lensMat);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.copy(pts[0]).add(pts[1]).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.035, 0.01));
      o.add(bridge);
      return o;
    },
  },
  {
    id: 'classic_hearts', classic: true, name: '愛心眼鏡', slot: 'face', mount: 'body',
    build(a) {
      const o = g();
      const mat = gloss('#ff5d8f', { roughness: 0.25 });
      const geo = new THREE.ExtrudeGeometry(heartShape(0.1), { depth: 0.025, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 });
      geo.center();
      const pts = [];
      for (const sx of [-1, 1]) {
        const p = eyeFront(a, sx, 0.06);
        pts.push(p);
        const h = new THREE.Mesh(geo, mat);
        h.position.copy(p);
        h.quaternion.setFromUnitVectors(Z, a.surf.normal(a.eyeX * sx, a.eyeY));
        o.add(h);
      }
      const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.1, 4, 8), mat);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.copy(pts[0]).add(pts[1]).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.03, 0.01));
      o.add(bridge);
      return o;
    },
  },
  {
    id: 'classic_bow', classic: true, name: '蝴蝶結', slot: 'head_side', mount: 'body',
    build(a) {
      const o = g();
      const m = gloss('#ff8fc8');
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 24), m);
        wing.rotation.z = (Math.PI / 2) * sx;
        wing.position.set(0.08 * sx, 0, 0);
        wing.scale.set(1, 1, 0.55);
        o.add(wing);
      }
      o.add(ball(0.045, '#ff6fae'));
      const p = a.surf.point(0.3, a.R.y * 0.62, 0.02);
      o.position.copy(p);
      o.quaternion.setFromUnitVectors(Z, a.surf.normal(0.3, a.R.y * 0.62));
      o.rotateZ(-0.3);
      return o;
    },
  },
];
