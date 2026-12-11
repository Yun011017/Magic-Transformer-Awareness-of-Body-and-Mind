// 配件：每隻角色 3 款專屬配件（依參考圖），加上原有的 9 款通用配件（classic.js）。
// 每款都是獨立的 3D 物件，掛在角色的掛載點上，跟著該部位一起動。
//   slot：同一個 slot 互斥；不同 slot 可以同時穿戴
//   mount：掛在哪個掛載點。'body' 是臉所在那一層的原點，可以用 a.surf 貼著身體表面做造型
//   build(a)：a = 角色錨點 { surf, C, R, eyeX, eyeY, eyeR }，回傳的物件座標是掛載點的區域座標

import * as THREE from 'three';
import { V, mat, lowBall, starGeometry } from './core.js';
import { CLASSIC_ACCESSORIES } from './classic.js';

// ---------- 柔和粉彩色票（取自參考圖） ----------
const GOLD = '#f1d488', LAV = '#cdb7f0', LAV_D = '#b39be3', PURPLE = '#ad94e0', MINT = '#9de6cf', PINK = '#f5b3cc',
  PEACH = '#f6cdb6', CREAM = '#fbf1e0', SAGE = '#a7b98a', MAUVE = '#c48fb8';
const gold = () => mat(GOLD, { roughness: 0.4, metalness: 0.3 });
const gemMat = (c) => mat(c, { roughness: 0.25, emissive: c, emissiveIntensity: 0.18 });
const glassMat = (color, opacity) => new THREE.MeshStandardMaterial({
  color, transparent: true, opacity, roughness: 0.08, metalness: 0.1, flatShading: true, depthWrite: false, side: THREE.DoubleSide,
});
const Z = V(0, 0, 1);
const G = (name) => { const g = new THREE.Group(); g.name = name; return g; };
const add = (parent, obj, x = 0, y = 0, z = 0) => { obj.position.set(x, y, z); parent.add(obj); return obj; };

function gem(color, size = 0.03) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), gemMat(color));
  m.scale.set(1, 1.3, 0.7);
  return m;
}
const star = (r, color = GOLD, depth = 0.025) => new THREE.Mesh(starGeometry(r, depth, 0.48), color === GOLD ? gold() : mat(color));
const facing = (obj, dir) => { obj.quaternion.setFromUnitVectors(Z, dir.clone().normalize()); return obj; };

// 沿曲線的扁平帶子（項鍊、頭帶、背帶、披風領口）。nrms：每點的「厚度」方向
function ribbon(pts, nrms, w, th, material, closed = false) {
  const n = pts.length, pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = b.clone().sub(a).normalize();
    const nr = nrms[i].clone().normalize();
    const bi = new THREE.Vector3().crossVectors(t, nr).normalize();
    for (const [sw, sn] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const p = pts[i].clone().addScaledVector(bi, (sw * w) / 2).addScaledVector(nr, (sn * th) / 2);
      pos.push(p.x, p.y, p.z);
    }
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      idx.push(i * 4 + k, j * 4 + k, j * 4 + k2, i * 4 + k, j * 4 + k2, i * 4 + k2);
    }
  }
  if (!closed) idx.push(0, 2, 1, 0, 3, 2, (n - 1) * 4, (n - 1) * 4 + 1, (n - 1) * 4 + 2, (n - 1) * 4, (n - 1) * 4 + 2, (n - 1) * 4 + 3);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// 繞身體一圈（y：相對球心的高度；tilt>0 前面低後面高；θ=0 在正前方）
function loopPoint(a, y, th, lift = 0.02, tilt = 0) {
  const yy = y - tilt * Math.cos(th);
  const k = Math.sqrt(Math.max(0.04, 1 - (yy / a.R.y) ** 2));
  return V(a.C.x + (a.R.x * k + lift) * Math.sin(th), a.C.y + yy, a.C.z + (a.R.z * k + lift) * Math.cos(th));
}
function loop(a, y, { lift = 0.02, tilt = 0, n = 36, from = 0, to = Math.PI * 2 } = {}) {
  const closed = to - from >= Math.PI * 2 - 1e-6;
  const pts = [], nrms = [];
  for (let i = 0; i < n; i++) {
    const th = from + ((to - from) * i) / (closed ? n : n - 1);
    pts.push(loopPoint(a, y, th, lift, tilt));
    nrms.push(V(Math.sin(th), 0, Math.cos(th)));
  }
  return { pts, nrms, closed };
}
const loopBand = (a, y, w, th, material, o) => { const L = loop(a, y, o); return ribbon(L.pts, L.nrms, w, th, material, L.closed); };
const outward = (th) => V(Math.sin(th), 0, Math.cos(th));
// 貼著正面表面的曲線（x,y 是表面座標）
function surfBand(a, xy, lift, w, th, material, back = false) {
  const pts = xy.map(([x, y]) => a.surf.point(x, y, lift, back));
  const nrms = xy.map(([x, y]) => a.surf.normal(x, y, back));
  return ribbon(pts, nrms, w, th, material, false);
}
// 側邊背帶：在身體側面繞過「肩膀」的一圈（φ：從正前方往 +x 的角度）
function sideStrap(a, phiFront, phiBack, yLow, yTop, lift, w, color, extraLift = () => 0) {
  const pts = [], nrms = [];
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const phi = phiFront + (phiBack - phiFront) * s;
    const y = yLow + (yTop - yLow) * Math.sin(Math.PI * s);
    pts.push(loopPoint(a, y, phi, lift + extraLift(y)));
    nrms.push(V(Math.sin(phi), (y / a.R.y) * 0.8, Math.cos(phi)));
  }
  return ribbon(pts, nrms, w, w * 0.45, mat(color), false);
}
// 往下彎、尖端下垂的圓錐（睡帽、葉帽）
function bentCone(r, h, segs, bendX, droop, color) {
  const g = new THREE.ConeGeometry(r, h, segs, 4, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = (p.getY(i) + h / 2) / h;
    p.setX(i, p.getX(i) + bendX * f * f);
    p.setY(i, p.getY(i) - droop * f * f * f);
  }
  g.computeVertexNormals();
  g.translate(0, h / 2, 0);
  return new THREE.Mesh(g, mat(color, { side: THREE.DoubleSide }));
}
// 開口斗篷片：θ=0 正前方，從 th0 到 th1
function capePanel(rTop, rBot, h, th0, th1, color, zScale = 1) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 9, 1, true, th0, th1 - th0);
  g.translate(0, -h / 2, 0);
  const m = new THREE.Mesh(g, mat(color, { side: THREE.DoubleSide }));
  m.scale.z = zScale;
  return m;
}
// 掛在項鍊上的小環
function bail(r = 0.016, color = GOLD) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.35, 4, 8), color === GOLD ? gold() : mat(color));
  return m;
}
// 一支小枝珊瑚：主幹＋兩根分枝，尖端小圓球
function coral(h, color) {
  const g = G('coral');
  const m = mat(color);
  const stick = (x, y, len, rz, r) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r, len, 5), m);
    c.position.set(x - (Math.sin(rz) * len) / 2, y + (Math.cos(rz) * len) / 2, 0);
    c.rotation.z = rz;
    g.add(c);
    const tip = lowBall(color, r * 1.05, 0);
    tip.position.set(x - Math.sin(rz) * len, y + Math.cos(rz) * len, 0);
    g.add(tip);
  };
  stick(0, 0, h, 0, 0.026);
  stick(0, h * 0.45, h * 0.55, 0.85, 0.02);
  stick(0, h * 0.55, h * 0.5, -0.85, 0.02);
  return g;
}
// 小蝴蝶結（兩個三角翼＋結＋兩條尾巴），面向 +z
function bow(size, color) {
  const g = G('bow');
  const m = mat(color);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(size * 0.55, size, 4), m);
    wing.rotation.z = (Math.PI / 2) * sx;
    wing.scale.set(1, 1, 0.5);
    wing.position.x = size * 0.5 * sx;
    g.add(wing);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(size * 0.22, size * 0.9, 4), m);
    tail.rotation.z = Math.PI - 0.45 * sx;
    tail.scale.z = 0.4;
    tail.position.set(size * 0.22 * sx, -size * 0.45, -0.005);
    g.add(tail);
  }
  g.add(lowBall(color, size * 0.24, 0));
  return g;
}
// 髮夾（細長的扁環），沿 +x 方向
function snapClip(len, color) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(len / 2, len * 0.055, 4, 14), mat(color));
  m.scale.set(1, 0.36, 1);
  return m;
}

const PET_ACCESSORIES = [
  // ---------- 01 月眠兔：小睡帽、星星項鍊、星紋短披風 ----------
  {
    id: 'rabbit_nightcap', pet: 'rabbit', name: '小睡帽', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = 0.27;
      g.add(loopBand(a, y, 0.06, 0.04, mat(CREAM), { lift: 0.022, tilt: -0.04, n: 28 }));
      const k = Math.sqrt(1 - (y / a.R.y) ** 2);
      const cone = bentCone(a.R.x * k + 0.01, 0.3, 8, 0.16, 0.07, LAV);
      cone.scale.z = a.R.z / a.R.x;
      add(g, cone, a.C.x, a.C.y + y + 0.02, a.C.z - 0.01);
      const s = add(g, star(0.042, GOLD, 0.02), a.C.x + 0.17, a.C.y + y + 0.25, a.C.z);
      s.rotation.z = -0.4;
      // 耳洞：耳朵從帽子兩側的孔穿出來
      for (const sx of [-1, 1]) {
        const hole = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 4, 10), mat(LAV_D));
        hole.position.set(a.C.x + 0.2 * sx, a.C.y + y + 0.07, a.C.z - 0.06);
        hole.rotation.set(-Math.PI / 2 + 0.2, 0, -0.85 * sx);
        g.add(hole);
      }
      return g;
    },
  },
  {
    id: 'rabbit_star_necklace', pet: 'rabbit', name: '星星項鍊', slot: 'neck', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = -0.19;
      g.add(loopBand(a, y, 0.026, 0.02, gold(), { lift: 0.015, tilt: 0.02 }));
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.03), gold()), ...loopPoint(a, y, Math.PI, 0.02, 0.02).toArray());
      const front = loopPoint(a, y, 0, 0.02, 0.02);
      const b = add(g, bail(), front.x, front.y - 0.02, front.z + 0.005);
      b.rotation.y = Math.PI / 2;
      add(g, star(0.05, GOLD, 0.024), front.x, front.y - 0.075, front.z + 0.012);
      add(g, gem(MINT, 0.018), front.x, front.y - 0.075, front.z + 0.035);
      return g;
    },
  },
  {
    id: 'rabbit_star_cape', pet: 'rabbit', name: '星紋短披風', slot: 'back', mount: 'body',
    build(a) {
      const g = G(this.id);
      // 整件往後上方傾斜：背後掛得比較高，前面在下巴下方用水晶扣起來
      const cape = G('cape');
      const y = -0.06, h = 0.22;
      const k = Math.sqrt(1 - (y / a.R.y) ** 2);
      const rTop = a.R.x * k + 0.03, zs = a.R.z / a.R.x;
      add(cape, capePanel(rTop, rTop + 0.13, h, 0.42, Math.PI * 2 - 0.42, PURPLE, zs), 0, y + 0.01, 0);
      cape.add(loopBand({ ...a, C: V(0, 0, 0) }, y + 0.015, 0.055, 0.035, mat('#9c82d6'), { lift: 0.035, n: 30 }));
      const f = loopPoint({ ...a, C: V(0, 0, 0) }, y + 0.015, 0, 0.06);
      add(cape, gem(MINT, 0.03), f.x, f.y, f.z);
      for (const [th, yy] of [[1.2, -0.1], [-1.2, -0.1], [2.1, -0.07], [-2.1, -0.07], [Math.PI, -0.12], [1.7, -0.17], [-1.7, -0.17], [2.6, -0.17], [-2.6, -0.17]]) {
        const r = rTop + ((-yy - 0.01) / h) * 0.13 + 0.014;
        const s = add(cape, star(0.026, GOLD, 0.012), Math.sin(th) * r, y + yy, Math.cos(th) * r * zs);
        facing(s, outward(th));
      }
      cape.position.copy(a.C);
      cape.rotation.x = 0.3;
      g.add(cape);
      return g;
    },
  },

  // ---------- 02 泡泡螈：透明泡泡頭罩、貝殼項鍊、珊瑚頭飾 ----------
  {
    id: 'axolotl_bubble_helmet', pet: 'axolotl', name: '透明泡泡頭罩', slot: 'helmet', mount: 'body',
    build(a) {
      const g = G(this.id);
      const S = a.C.clone().add(V(0, 0.03, 0)), rho = 0.62, yOpen = -0.27;
      const thMax = Math.acos((yOpen - 0.03) / rho);
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(rho, 16, 10, 0, Math.PI * 2, 0, thMax), glassMat('#dcf5ff', 0.2));
      bubble.position.copy(S);
      bubble.renderOrder = 2;
      g.add(bubble);
      const rRing = Math.sqrt(rho * rho - (yOpen - 0.03) ** 2);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rRing, 0.028, 5, 28), mat(MINT));
      ring.rotation.x = Math.PI / 2;
      add(g, ring, S.x, a.C.y + yOpen, S.z);
      // 三對鰓從兩側的薄荷色圓環孔穿出來；圓環套在鰓上，鰓擺動時一起動
      const angles = [0.55, 0.18, -0.2];
      g.userData.extra = [];
      for (const sx of [-1, 1]) {
        angles.forEach((ang, i) => {
          const P = V(a.C.x + 0.34 * sx, a.C.y + 0.25 - i * 0.12, -0.05);
          const d = V(Math.cos(ang) * sx, Math.sin(ang), 0);
          const m = P.clone().sub(S);
          const bq = m.dot(d), cq = m.lengthSq() - rho * rho;
          const t = -bq + Math.sqrt(bq * bq - cq);
          const hit = P.clone().addScaledVector(d, t);
          const port = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 5, 12), mat(MINT));
          port.name = `bubble_port_${sx < 0 ? 'L' : 'R'}${i + 1}`;
          const pivot = a.parts?.[`gill_${sx < 0 ? 'L' : 'R'}${i + 1}`];
          if (pivot) {
            // 換算到鰓轉軸的座標（以鰓的基本角度）
            const rz = -ang * sx;
            port.position.copy(hit.clone().sub(P).applyAxisAngle(Z, rz));
            facing(port, hit.clone().sub(S).applyAxisAngle(Z, rz));
            g.userData.extra.push([pivot, port]);
          } else {
            port.position.copy(hit);
            facing(port, hit.clone().sub(S));
            g.add(port);
          }
        });
      }
      const hi = lowBall('#ffffff', 0.05, 1, [1.6, 0.7, 0.3], { material: glassMat('#ffffff', 0.55) });
      hi.position.copy(S).add(V(-0.3, 0.38, 0.33));
      hi.rotation.z = 0.6;
      g.add(hi);
      return g;
    },
  },
  {
    id: 'axolotl_shell_necklace', pet: 'axolotl', name: '貝殼項鍊', slot: 'neck', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = -0.33, tilt = 0.02;
      g.add(loopBand(a, y, 0.045, 0.026, gold(), { lift: 0.02, tilt }));
      for (const dx of [-0.026, 0.026]) {
        const c = loopPoint(a, y, Math.PI + dx * 3, 0.03, tilt);
        add(g, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.03), gold()), c.x, c.y, c.z);
      }
      const f = loopPoint(a, y, 0, 0.025, tilt);
      add(g, bail(0.014), f.x, f.y - 0.03, f.z).rotation.y = Math.PI / 2;
      // 扇形貝殼：五片圓瓣
      const shell = G('shell');
      for (let i = 0; i < 5; i++) {
        const ang = -0.75 + i * 0.375;
        const lobe = lowBall(PINK, 1, 1, [0.024, 0.045, 0.018]);
        lobe.position.set(Math.sin(ang) * 0.03, -Math.cos(ang) * 0.03, 0);
        lobe.rotation.z = ang;
        shell.add(lobe);
      }
      add(shell, lowBall(PINK, 0.018, 0), 0, 0.005, 0);
      add(shell, gem(MINT, 0.014), 0, -0.03, 0.022);
      add(g, shell, f.x, f.y - 0.06, f.z + 0.02);
      return g;
    },
  },
  {
    id: 'axolotl_coral', pet: 'axolotl', name: '珊瑚頭飾', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      // 薄荷色頭箍：從頭頂兩側跨過，避開兩側的鰓
      const xy = [];
      for (let i = 0; i <= 16; i++) {
        const phi = 0.78 + ((Math.PI - 1.56) * i) / 16;
        xy.push([Math.cos(phi) * 0.3, Math.sin(phi) * 0.405]);
      }
      g.add(surfBand(a, xy, 0.018, 0.05, 0.03, mat(MINT)));
      for (const [x, h, sc] of [[0, 0.13, 1], [-0.15, 0.09, 0.8], [0.15, 0.09, 0.8]]) {
        const y = Math.sqrt(1 - (x / 0.3) ** 2 * 0.5) * 0.405 * (x ? 0.93 : 1);
        const p = a.surf.point(x, y, 0.02);
        const c = coral(h, PINK);
        c.scale.setScalar(sc);
        c.position.copy(p);
        c.rotation.z = -x * 1.6;
        g.add(c);
      }
      const front = a.surf.point(0, 0.39, 0.05);
      add(g, gem(MINT, 0.026), front.x, front.y, front.z);
      return g;
    },
  },

  // ---------- 03 晶角龍：小皇冠、冒險短披風、斜背小包 ----------
  {
    id: 'dragon_crown', pet: 'dragon', name: '小皇冠', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      const N = 10, R = 0.112, H = 0.08;
      const geo = new THREE.CylinderGeometry(R, R * 1.06, H, N, 1, true);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0 && (i % (N + 1)) % 2 === 0) p.setY(i, p.getY(i) + 0.065); // 尖角
      }
      geo.computeVertexNormals();
      const band = new THREE.Mesh(geo, mat(GOLD, { roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
      const crown = G('crown_body');
      crown.add(band);
      add(crown, gem('#f39ac6', 0.03), 0, 0.01, R + 0.012);
      // 下緣小拱門
      for (let i = 0; i < 4; i++) {
        const th = Math.PI / 4 + (i * Math.PI) / 2;
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.008, 4, 8, Math.PI), mat('#e3be62'));
        arch.position.set(Math.sin(th) * R * 1.03, -H / 2 + 0.002, Math.cos(th) * R * 1.03);
        arch.rotation.y = th;
        crown.add(arch);
      }
      crown.position.set(a.C.x, a.C.y + a.R.y - 0.035, a.C.z + 0.11);
      crown.rotation.x = 0.32;
      g.add(crown);
      return g;
    },
  },
  {
    id: 'dragon_cape', pet: 'dragon', name: '冒險短披風', slot: 'back', mount: 'body',
    build(a) {
      const g = G(this.id);
      // 披在肩上：前面分開扣金色菱形扣，背後留出翅膀和尾巴的開口
      const y = -0.1, h = 0.22, tilt = -0.07;
      const k = Math.sqrt(1 - (y / a.R.y) ** 2);
      const rTop = a.R.x * k + 0.04, zs = a.R.z / a.R.x;
      for (const [t0, t1] of [[0.5, 2.0], [Math.PI * 2 - 2.0, Math.PI * 2 - 0.5]]) {
        const pnl = capePanel(rTop, rTop + 0.12, h, t0, t1, MAUVE, zs);
        pnl.position.set(a.C.x, a.C.y + y + 0.01, a.C.z);
        pnl.rotation.x = -0.12;
        g.add(pnl);
      }
      g.add(loopBand(a, y + 0.02, 0.06, 0.04, mat('#b47ea8'), { lift: 0.045, n: 30, tilt }));
      const f = loopPoint(a, y + 0.02, 0, 0.075, tilt);
      const clasp = add(g, gem(GOLD, 0.036), f.x, f.y, f.z);
      clasp.material = gold();
      return g;
    },
  },
  {
    id: 'dragon_bag', pet: 'dragon', name: '斜背小包', slot: 'side', mount: 'body',
    build(a) {
      const g = G(this.id);
      // 背帶從右側肩膀繞過，前後都避開翅膀根部
      g.add(sideStrap(a, 1.05, 1.8, -0.2, 0.33, 0.035, 0.04, LAV, (y) => (y < -0.02 ? (-0.02 - y) * 0.9 : 0)));
      const phi = 1.42, y = -0.27;
      const c = loopPoint(a, y, phi, 0.2);
      const bag = G('bag');
      bag.scale.setScalar(1.25);
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.075, 6), mat(PEACH));
      hex.rotation.set(Math.PI / 2, 0, Math.PI / 6);
      bag.add(hex);
      const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.082, 6, 1, false, -Math.PI / 2, Math.PI), mat(LAV));
      flap.rotation.set(Math.PI / 2, 0, Math.PI / 6 + Math.PI / 2);
      flap.scale.set(1, 1, 0.55);
      flap.position.y = 0.03;
      bag.add(flap);
      add(bag, gem(MINT, 0.024), 0, 0.03, 0.05);
      for (const sx of [-1, 1]) add(bag, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), gold()), 0.085 * sx, 0.075, 0);
      bag.position.copy(c);
      facing(bag, outward(phi));
      bag.rotateY(0); // 包包正面朝外
      g.add(bag);
      return g;
    },
  },

  // ---------- 04 星鈴水母：星形髮夾、珍珠環、透明小圓帽 ----------
  {
    id: 'jelly_star_clip', pet: 'jelly', name: '星形髮夾', slot: 'head_side', mount: 'body',
    build(a) {
      const g = G(this.id);
      const clip = G('clip');
      add(clip, snapClip(0.15, LAV), 0.05, 0, 0);
      add(clip, star(0.07, GOLD, 0.03), -0.01, 0, 0.025);
      clip.position.copy(a.surf.point(0.29, 0.33, 0.012));
      a.surf.orient(clip, 0.29, 0.33);
      clip.rotateZ(0.5);
      g.add(clip);
      return g;
    },
  },
  {
    id: 'jelly_pearls', pet: 'jelly', name: '珍珠環', slot: 'neck', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = 0.07, tilt = 0.035;
      g.add(loopBand(a, y, 0.022, 0.018, mat(LAV), { lift: 0.025, tilt }));
      for (const th of [0, -0.3, 0.3, -0.6, 0.6]) {
        const p = loopPoint(a, y, th, 0.045, tilt);
        add(g, lowBall(CREAM, 0.036, 1), p.x, p.y, p.z);
      }
      const back = loopPoint(a, y, Math.PI, 0.035, tilt);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.03), mat(LAV_D)), back.x, back.y, back.z);
      return g;
    },
  },
  {
    id: 'jelly_clear_hat', pet: 'jelly', name: '透明小圓帽', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      const hat = G('hat');
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), glassMat('#d9ccff', 0.42));
      hat.add(dome);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.022, 16), glassMat('#d2c4fb', 0.55));
      hat.add(brim);
      add(hat, gem(MINT, 0.03), 0.2, 0.035, 0.1);
      hat.position.set(a.C.x, a.C.y + 0.46, a.C.z);
      hat.rotation.z = -0.12;
      g.add(hat);
      return g;
    },
  },

  // ---------- 05 芽芽靈：小花頭飾、橡實斜背包、露珠項鍊 ----------
  {
    id: 'sprout_flower', pet: 'sprout', name: '小花頭飾', slot: 'head_side', mount: 'body',
    build(a) {
      const g = G(this.id);
      const clip = G('clip');
      add(clip, snapClip(0.15, MINT), 0.06, 0, 0);
      const flower = G('flower');
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + Math.PI / 2;
        const petal = lowBall(PEACH, 1, 1, [0.055, 0.062, 0.024]);
        petal.position.set(Math.cos(ang) * 0.064, Math.sin(ang) * 0.064, 0);
        petal.rotation.z = ang - Math.PI / 2;
        flower.add(petal);
      }
      add(flower, gem(GOLD, 0.03), 0, 0, 0.024).material = gold();
      add(clip, flower, 0, 0, 0.022);
      clip.position.copy(a.surf.point(0.25, 0.3, 0.012));
      a.surf.orient(clip, 0.25, 0.3);
      clip.rotateZ(0.6);
      g.add(clip);
      return g;
    },
  },
  {
    id: 'sprout_acorn_bag', pet: 'sprout', name: '橡實斜背包', slot: 'side', mount: 'body',
    build(a) {
      const g = G(this.id);
      // 葉片領口那一圈比較凸，背帶經過時抬高一點
      g.add(sideStrap(a, 1.1, 2.0, -0.18, 0.36, 0.03, 0.042, SAGE, (y) => (y < 0.02 && y > -0.24 ? 0.06 : 0)));
      const phi = 1.5, y = -0.28;
      const c = loopPoint(a, y, phi, 0.15);
      const bag = G('acorn');
      bag.scale.setScalar(1.3);
      add(bag, lowBall('#efd8b8', 0.09, 1, [1, 1.08, 0.95]), 0, -0.02, 0);
      add(bag, lowBall(SAGE, 0.1, 1, [1.02, 0.55, 1]), 0, 0.045, 0);
      const stem = add(bag, new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.05, 5), mat('#93a777')), 0.005, 0.1, 0);
      stem.rotation.z = -0.3;
      const gm = add(bag, gem(GOLD, 0.02), 0, 0.04, 0.095);
      gm.material = gold();
      bag.position.copy(c);
      facing(bag, outward(phi));
      g.add(bag);
      return g;
    },
  },
  {
    id: 'sprout_dew_necklace', pet: 'sprout', name: '露珠項鍊', slot: 'neck', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = -0.045;
      g.add(loopBand(a, y, 0.02, 0.016, gold(), { lift: 0.022 }));
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.025), gold()), ...loopPoint(a, y, Math.PI, 0.025).toArray());
      // 正前方有芽芽靈的黃水晶，露珠吊墜掛在旁邊不擋住
      const th = 0.62, p = loopPoint(a, y, th, 0.03);
      add(g, bail(0.013), p.x, p.y - 0.022, p.z).rotation.y = th + Math.PI / 2;
      const drop = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.065, 6), glassMat('#a8eef0', 0.85));
      drop.material.depthWrite = true;
      const ball = lowBall('#a8eef0', 0.038, 1, [1, 1, 1], { material: drop.material });
      const tear = G('dewdrop');
      add(tear, drop, 0, 0.03, 0);
      tear.add(ball);
      add(g, tear, p.x + Math.sin(th) * 0.03, p.y - 0.08, p.z + Math.cos(th) * 0.03);
      return g;
    },
  },

  // ---------- 06 夢織蛾：月牙髮飾、小圍巾、星塵腰環 ----------
  {
    id: 'moth_moon_clip', pet: 'moth', name: '月牙髮飾', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      // 頭箍從觸角前方跨過頭頂
      const xy = [];
      for (let i = 0; i <= 18; i++) {
        const phi = 0.25 + ((Math.PI - 0.5) * i) / 18;
        xy.push([Math.cos(phi) * 0.35, Math.sin(phi) * 0.355]);
      }
      g.add(surfBand(a, xy, 0.016, 0.05, 0.028, mat(LAV)));
      // 兩側的小孔
      for (const sx of [-1, 1]) {
        for (const k of [0.6, 0.9]) {
          const x = Math.cos(Math.PI / 2 - k * sx) * 0.35, y = Math.sin(Math.PI / 2 - k * sx) * 0.355;
          const hole = lowBall(LAV_D, 0.013, 0, [1.5, 0.7, 0.5]);
          hole.position.copy(a.surf.point(x, y, 0.031));
          a.surf.orient(hole, x, y);
          g.add(hole);
        }
      }
      const top = a.surf.point(0, 0.355, 0.03);
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.022, 4, 12, Math.PI * 1.15), gold());
      moon.position.copy(top).add(V(0, 0.06, 0.012));
      moon.rotation.z = -Math.PI * 0.075 + Math.PI;
      moon.rotation.x = -0.25;
      g.add(moon);
      add(g, lowBall(MINT, 0.021, 1), top.x, top.y, top.z + 0.014);
      return g;
    },
  },
  {
    id: 'moth_scarf', pet: 'moth', name: '小圍巾', slot: 'neck', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = -0.19, tilt = 0.03;
      g.add(loopBand(a, y, 0.075, 0.04, mat('#e7b6dc'), { lift: 0.03, tilt }));
      const th = 0.5, k = loopPoint(a, y, th, 0.065, tilt);
      add(g, lowBall('#e7b6dc', 0.045, 1), k.x, k.y, k.z);
      for (const [rz, dx] of [[0.25, -0.02], [-0.35, 0.03]]) {
        const tail = lowBall('#e7b6dc', 1, 1, [0.04, 0.085, 0.015]);
        tail.position.set(k.x + dx, k.y - 0.08, k.z + 0.01);
        tail.rotation.set(0, th, rz);
        g.add(tail);
      }
      return g;
    },
  },
  {
    id: 'moth_stardust_belt', pet: 'moth', name: '星塵腰環', slot: 'waist', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = -0.29;
      g.add(loopBand(a, y, 0.024, 0.02, gold(), { lift: 0.03 }));
      add(g, new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.034, 0.03), gold()), ...loopPoint(a, y, Math.PI, 0.035).toArray());
      for (const [th, c] of [[-0.65, PINK], [0, MINT], [0.65, PINK]]) {
        const p = loopPoint(a, y, th, 0.035);
        add(g, bail(0.011), p.x, p.y - 0.018, p.z).rotation.y = th + Math.PI / 2;
        add(g, gem(c, 0.03), p.x, p.y - 0.065, p.z + 0.004);
      }
      return g;
    },
  },

  // ---------- 07 浮光魟：波浪額飾、星形背飾、尾部小緞帶 ----------
  {
    id: 'ray_wave_band', pet: 'ray', name: '波浪額飾', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = 0.3, rx = 0.215, rz = 0.135;
      const pts = [], nrms = [];
      for (let i = 0; i <= 18; i++) {
        const th = -1.45 + (2.9 * i) / 18;
        pts.push(V(a.C.x + Math.sin(th) * rx, a.C.y + y - (1 - Math.cos(th)) * 0.025, a.C.z + Math.cos(th) * rz));
        nrms.push(V(Math.sin(th) / rx, 0, Math.cos(th) / rz));
      }
      g.add(ribbon(pts, nrms, 0.042, 0.026, mat('#dccbf7')));
      // 薄荷色雙波浪
      const wave = G('wave');
      for (const sx of [-1, 1]) {
        const lobe = lowBall(MINT, 1, 1, [0.085, 0.04, 0.025]);
        lobe.position.set(0.065 * sx, 0.012, 0);
        lobe.rotation.z = -0.22 * sx;
        wave.add(lobe);
        const curl = lowBall(MINT, 1, 1, [0.035, 0.028, 0.02]);
        curl.position.set(0.145 * sx, -0.005, -0.008);
        curl.rotation.z = 0.5 * sx;
        wave.add(curl);
      }
      wave.scale.setScalar(1.25);
      wave.position.set(a.C.x, a.C.y + y + 0.035, a.C.z + rz + 0.008);
      wave.rotation.x = -0.25;
      g.add(wave);
      return g;
    },
  },
  {
    id: 'ray_star_back', pet: 'ray', name: '星形背飾', slot: 'back', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = 0.04;
      g.add(loopBand(a, y, 0.045, 0.022, mat(LAV), { lift: 0.012, from: Math.PI - 0.9, to: Math.PI + 0.9, n: 14 }));
      const p = loopPoint(a, y, Math.PI, 0.03);
      const s = add(g, star(0.085, '#f6dc86', 0.035), p.x, p.y, p.z);
      s.rotation.y = Math.PI;
      add(g, gem(MINT, 0.022), p.x, p.y, p.z - 0.03);
      return g;
    },
  },
  {
    id: 'ray_tail_ribbon', pet: 'ray', name: '尾部小緞帶', slot: 'tail', mount: 'tail',
    build() {
      const g = G(this.id);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.013, 5, 14), mat(LAV));
      ring.rotation.x = Math.PI / 2;
      add(g, ring, 0, -0.05, 0);
      const b = bow(0.095, '#f2a7c3');
      add(g, b, 0, -0.035, 0.06);
      return g;
    },
  },

  // ---------- 08 晶殼蝸：葉子小帽、殼側星形吊飾、小郵差包 ----------
  {
    id: 'snail_leaf_cap', pet: 'snail', name: '葉子小帽', slot: 'head', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = 0.2;
      const k = Math.sqrt(1 - (y / a.R.y) ** 2);
      const cap = G('leaf_cap');
      const cone = new THREE.Mesh(new THREE.ConeGeometry(a.R.x * k + 0.045, 0.19, 8, 2, true), mat('#a9e2c4', { side: THREE.DoubleSide }));
      cone.position.y = 0.095;
      cone.scale.z = (a.R.z * k + 0.045) / (a.R.x * k + 0.045);
      cap.add(cone);
      // 葉柄小勾
      const stem = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 4, 8, Math.PI * 1.1), mat('#cfe9c8'));
      stem.position.set(0, 0.2, -0.03);
      stem.rotation.y = Math.PI / 2;
      cap.add(stem);
      cap.position.set(a.C.x, a.C.y + y, a.C.z - 0.01);
      cap.rotation.x = -0.08;
      g.add(cap);
      return g;
    },
  },
  {
    id: 'snail_star_charm', pet: 'snail', name: '殼側星形吊飾', slot: 'shell', mount: 'shell',
    build() {
      const g = G(this.id);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 8), mat(LAV));
      cap.rotation.z = Math.PI / 2;
      g.add(cap);
      const l1 = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.007, 4, 8), mat(LAV)), 0.02, -0.035, 0);
      l1.rotation.y = Math.PI / 2;
      add(g, new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.007, 4, 8), mat(LAV)), 0.02, -0.065, 0);
      const s = add(g, star(0.066, GOLD, 0.028), 0.022, -0.135, 0);
      s.rotation.y = Math.PI / 2;
      return g;
    },
  },
  {
    id: 'snail_mail_bag', pet: 'snail', name: '小郵差包', slot: 'side', mount: 'body',
    build(a) {
      const g = G(this.id);
      const y = -0.2;
      g.add(loopBand(a, y, 0.045, 0.026, mat(LAV), { lift: 0.02 }));
      const th = -Math.PI / 2, p = loopPoint(a, y, th, 0.06);
      const bag = G('mail_bag');
      bag.scale.setScalar(1.15);
      add(bag, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.07), mat(PEACH)), 0, -0.07, 0);
      // 信封蓋（倒三角）
      const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 3), mat('#f9dccb'));
      flap.rotation.set(Math.PI / 2, 0, 0);
      flap.scale.set(1, 1, 0.62);
      add(bag, flap, 0, -0.03, 0.037);
      add(bag, gem(MINT, 0.022), 0, -0.068, 0.045);
      for (const sx of [-1, 1]) add(bag, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.09), mat(LAV)), 0.055 * sx, 0.0, -0.005);
      bag.position.copy(p);
      facing(bag, outward(th));
      g.add(bag);
      return g;
    },
  },
];

export const ACCESSORIES = [...PET_ACCESSORIES, ...CLASSIC_ACCESSORIES];
export { PET_ACCESSORIES, CLASSIC_ACCESSORIES };
export const accById = (id) => ACCESSORIES.find((x) => x.id === id);
// 某隻角色可以用的配件：自己的 3 款專屬配件＋原有 9 款
export const accessoriesFor = (petId) => ACCESSORIES.filter((x) => !x.pet || x.pet === petId);
export const petSet = (petId) => PET_ACCESSORIES.filter((x) => x.pet === petId);
