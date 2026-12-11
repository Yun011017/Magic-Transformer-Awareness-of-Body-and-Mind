// 24 款專屬配件（每隻角色 3 款）。每款都是獨立 3D 物件，掛在角色的掛載點上，跟著該部位一起動。
// slot：同一個 slot 的配件互斥；不同 slot 可以一起穿戴。
// build() 回傳的物件座標是「掛載點的區域座標」。

import * as THREE from 'three';
import { V, mat, lowBall, crystal, crystalMat, clearMat, starGeometry, tube } from './core.js';

const G = (name) => { const g = new THREE.Group(); g.name = name; return g; };
const star = (r, color, depth = 0.025) => new THREE.Mesh(starGeometry(r, depth), mat(color));
// 項鍊繩：水平的一圈（radius 是半徑，可以壓扁成橢圓）
function necklace(rx, rz, color = '#f3e7c8', thick = 0.012) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(1, thick, 4, 28), mat(color));
  m.rotation.x = Math.PI / 2;
  m.scale.set(rx, rz, 1);
  return m;
}
// 斜背帶：從右肩到左腰繞過身體
function strap(r, color, tilt = 0.6) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 4, 32), mat(color));
  m.rotation.set(Math.PI / 2, tilt, 0);
  return m;
}
// 披風：身體背後的一段圓弧布
function cape(r, h, color, arc = 2.3) {
  const g = new THREE.CylinderGeometry(r, r * 1.25, h, 10, 1, true, Math.PI - arc / 2, arc);
  const m = new THREE.Mesh(g, mat(color, { side: THREE.DoubleSide }));
  m.position.y = -h / 2;
  return m;
}

export const ACCESSORIES = [
  // ---------- 01 月眠兔 ----------
  {
    id: 'rabbit_nightcap', pet: 'rabbit', name: '小睡帽', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.34, 7), mat('#8e86d8'));
      cone.position.y = 0.15;
      cone.rotation.z = 0.35;
      g.add(cone);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 4, 14), mat('#f6f0ff'));
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.0;
      g.add(band);
      const pom = lowBall('#f6f0ff', 0.055, 1);
      pom.position.set(0.17, 0.28, 0);
      g.add(pom);
      g.position.set(0, -0.02, 0.02);
      return g;
    },
  },
  {
    id: 'rabbit_star_necklace', pet: 'rabbit', name: '星星項鍊', slot: 'neck', mount: 'neck',
    build() {
      const g = G(this.id);
      const n = necklace(0.24, 0.2, '#f3e3a8');
      n.position.set(0, 0.03, -0.15);
      g.add(n);
      const s = star(0.05, '#f5d867');
      s.position.set(0, -0.03, 0.03);
      g.add(s);
      return g;
    },
  },
  {
    id: 'rabbit_star_cape', pet: 'rabbit', name: '短版星紋披風', slot: 'back', mount: 'back',
    build() {
      const g = G(this.id);
      const c = cape(0.3, 0.3, '#6e67c4');
      c.position.set(0, 0.14, 0.3);
      g.add(c);
      for (const [x, y] of [[-0.14, -0.02], [0.12, -0.08], [0.0, 0.06]]) {
        const s = star(0.03, '#f5d867', 0.01);
        s.position.set(x, y, -0.04);
        s.rotation.y = Math.PI;
        g.add(s);
      }
      return g;
    },
  },
  // ---------- 02 泡泡螈 ----------
  {
    id: 'axolotl_bubble_helmet', pet: 'axolotl', name: '透明泡泡頭罩', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.56, 2), clearMat('#dff7ff', 0.22));
      b.position.y = -0.3;
      g.add(b);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 4, 24), mat('#9fe0e6'));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.72;
      g.add(ring);
      const hi = lowBall('#ffffff', 0.05, 1, [1, 0.6, 0.3]);
      hi.position.set(-0.22, 0.05, 0.38);
      g.add(hi);
      return g;
    },
  },
  {
    id: 'axolotl_shell_necklace', pet: 'axolotl', name: '貝殼項鍊', slot: 'neck', mount: 'neck',
    build() {
      const g = G(this.id);
      const n = necklace(0.34, 0.3, '#f6e9cf');
      n.position.set(0, 0.04, -0.3);
      g.add(n);
      const shell = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.07, 6, 1, false, 0, Math.PI), mat('#ffc6c9'));
      shell.rotation.set(Math.PI / 2, 0, Math.PI);
      shell.position.set(0, -0.05, 0.03);
      g.add(shell);
      return g;
    },
  },
  {
    id: 'axolotl_coral', pet: 'axolotl', name: '小型珊瑚頭飾', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const m = mat('#ff9fa8');
      const branch = (x, y, h, rz) => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, h, 5), m);
        c.position.set(x, y + h / 2, 0);
        c.rotation.z = rz;
        g.add(c);
        const tip = lowBall('#ffb4bb', 0.03, 0);
        tip.position.set(x - Math.sin(rz) * h, y + Math.cos(rz) * h, 0);
        g.add(tip);
      };
      branch(0, 0, 0.16, 0);
      branch(0.02, 0.06, 0.1, -0.7);
      branch(-0.02, 0.05, 0.09, 0.8);
      g.position.set(0.2, -0.05, 0.05);
      g.rotation.z = -0.4;
      return g;
    },
  },
  // ---------- 03 晶角龍 ----------
  {
    id: 'dragon_crown', pet: 'dragon', name: '小皇冠', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const gold = mat('#f5d36a', { roughness: 0.4, metalness: 0.3 });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.06, 8, 1, true), gold);
      band.material.side = THREE.DoubleSide;
      g.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 4), gold);
        sp.position.set(Math.sin(a) * 0.095, 0.06, Math.cos(a) * 0.095);
        g.add(sp);
      }
      const gem = crystal(mat('#f19ad0'), 0.025);
      gem.position.set(0, 0, 0.1);
      g.add(gem);
      g.position.y = 0.02;
      return g;
    },
  },
  {
    id: 'dragon_cape', pet: 'dragon', name: '冒險短披風', slot: 'back', mount: 'back',
    build() {
      const g = G(this.id);
      const c = cape(0.36, 0.26, '#7fb6a8', 2.0);
      c.position.set(0, 0.06, 0.36);
      g.add(c);
      const clasp = lowBall('#f5d36a', 0.035, 0);
      clasp.position.set(0, 0.05, 0.66);
      g.add(clasp);
      return g;
    },
  },
  {
    id: 'dragon_bag', pet: 'dragon', name: '斜背小包', slot: 'side', mount: 'side',
    build() {
      const g = G(this.id);
      const s = strap(0.455, '#b98a62', 0.65);
      g.add(s);
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.07), mat('#d6a679'));
      bag.position.set(-0.33, -0.22, 0.24);
      bag.rotation.y = -0.6;
      g.add(bag);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.05, 0.075), mat('#b98a62'));
      flap.position.set(-0.33, -0.17, 0.245);
      flap.rotation.y = -0.6;
      g.add(flap);
      return g;
    },
  },
  // ---------- 04 星鈴水母 ----------
  {
    id: 'jelly_star_clip', pet: 'jelly', name: '星形髮夾', slot: 'head_side', mount: 'head_side',
    build() {
      const g = G(this.id);
      const s = star(0.065, '#f6d86b');
      s.rotation.y = 0.5;
      s.rotation.z = 0.3;
      g.add(s);
      return g;
    },
  },
  {
    id: 'jelly_pearls', pet: 'jelly', name: '細緻珍珠環', slot: 'neck', mount: 'neck',
    build() {
      const g = G(this.id);
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), mat('#fbf6ff', { flatShading: false, roughness: 0.25 }));
        p.position.set(Math.sin(a) * 0.53, -0.04 + Math.sin(a * 8) * 0.025, Math.cos(a) * 0.53);
        g.add(p);
      }
      return g;
    },
  },
  {
    id: 'jelly_clear_hat', pet: 'jelly', name: '透明小圓帽', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), clearMat('#e9e6ff', 0.4));
      g.add(dome);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.015, 14), clearMat('#e9e6ff', 0.45));
      g.add(brim);
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.04, 14, 1, true), mat('#b79cf0', { side: THREE.DoubleSide }));
      ribbon.position.y = 0.025;
      g.add(ribbon);
      g.position.y = -0.03;
      g.rotation.z = -0.15;
      return g;
    },
  },
  // ---------- 05 芽芽靈 ----------
  {
    id: 'sprout_flower', pet: 'sprout', name: '小花頭飾', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const p = lowBall('#ffd1e3', 0.045, 0, [1, 1, 0.5]);
        p.position.set(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0);
        g.add(p);
      }
      const c = lowBall('#f6d965', 0.03, 0);
      c.position.z = 0.02;
      g.add(c);
      g.rotation.y = 0.4;
      return g;
    },
  },
  {
    id: 'sprout_acorn_bag', pet: 'sprout', name: '橡實斜背包', slot: 'side', mount: 'side',
    build() {
      const g = G(this.id);
      g.add(strap(0.44, '#a77c55', -0.6));
      const nut = lowBall('#c99766', 0.08, 1, [1, 1.15, 0.8]);
      nut.position.set(0.34, -0.25, 0.22);
      g.add(nut);
      const cap = lowBall('#8a6141', 0.085, 1, [1, 0.55, 0.85]);
      cap.position.set(0.34, -0.18, 0.22);
      g.add(cap);
      return g;
    },
  },
  {
    id: 'sprout_dew_necklace', pet: 'sprout', name: '露珠項鍊', slot: 'neck', mount: 'neck',
    build() {
      const g = G(this.id);
      const n = necklace(0.43, 0.43, '#cfe3b5');
      n.position.set(0, 0.02, -0.4);
      g.add(n);
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), clearMat('#bfeaff', 0.6));
      drop.scale.set(1, 1.3, 1);
      drop.position.set(0.12, -0.05, 0.0);
      g.add(drop);
      return g;
    },
  },
  // ---------- 06 夢織蛾 ----------
  {
    id: 'moth_moon_clip', pet: 'moth', name: '月牙髮飾', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 4, 10, Math.PI * 1.2), mat('#f5e29a'));
      m.rotation.z = -0.6;
      g.add(m);
      return g;
    },
  },
  {
    id: 'moth_scarf', pet: 'moth', name: '小圍巾', slot: 'neck', mount: 'neck',
    build() {
      const g = G(this.id);
      const s = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 5, 20), mat('#a9d7f0'));
      s.rotation.x = Math.PI / 2;
      s.scale.set(1, 0.95, 1);
      g.add(s);
      const tail = lowBall('#a9d7f0', 1, 1, [0.05, 0.12, 0.03]);
      tail.position.set(0.12, -0.12, 0.32);
      tail.rotation.z = 0.3;
      g.add(tail);
      return g;
    },
  },
  {
    id: 'moth_stardust_belt', pet: 'moth', name: '星塵腰環', slot: 'waist', mount: 'waist',
    build() {
      const g = G(this.id);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const s = star(0.025, i % 2 ? '#fff3c4' : '#f5d867', 0.01);
        s.position.set(Math.sin(a) * 0.32, 0, Math.cos(a) * 0.3);
        s.rotation.y = a;
        g.add(s);
      }
      return g;
    },
  },
  // ---------- 07 浮光魟 ----------
  {
    id: 'ray_wave_band', pet: 'ray', name: '波浪額飾', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const x = -0.15 + (i / 8) * 0.3;
        pts.push(V(x, Math.sin(i * 1.6) * 0.015, -Math.abs(x) * 0.35));
      }
      g.add(tube(pts, 0.014, '#8fe3d8'));
      return g;
    },
  },
  {
    id: 'ray_star_back', pet: 'ray', name: '星形背飾', slot: 'back', mount: 'back',
    build() {
      const g = G(this.id);
      const s = star(0.06, '#f6d86b');
      s.position.z = 0.02;
      g.add(s);
      return g;
    },
  },
  {
    id: 'ray_tail_ribbon', pet: 'ray', name: '尾部小緞帶', slot: 'tail', mount: 'tail',
    build() {
      const g = G(this.id);
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 4), mat('#ff9fc8'));
        w.rotation.z = (Math.PI / 2) * sx;
        w.position.x = 0.035 * sx;
        w.scale.z = 0.5;
        g.add(w);
      }
      g.add(lowBall('#ff7fb2', 0.022, 0));
      return g;
    },
  },
  // ---------- 08 晶殼蝸 ----------
  {
    id: 'snail_leaf_cap', pet: 'snail', name: '葉子小帽', slot: 'head', mount: 'head',
    build() {
      const g = G(this.id);
      const leaf = lowBall('#9fcf7a', 1, 1, [0.16, 0.03, 0.12]);
      leaf.rotation.z = 0.15;
      g.add(leaf);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.06, 4), mat('#6f9e4d'));
      stem.position.set(0.02, 0.04, 0);
      g.add(stem);
      return g;
    },
  },
  {
    id: 'snail_star_charm', pet: 'snail', name: '殼側星形吊飾', slot: 'shell', mount: 'shell',
    build() {
      const g = G(this.id);
      const th = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.1, 4), mat('#f3e3a8'));
      th.position.y = -0.05;
      g.add(th);
      const s = star(0.05, '#f6d86b');
      s.position.y = -0.13;
      s.rotation.y = Math.PI / 2;
      g.add(s);
      return g;
    },
  },
  {
    id: 'snail_mail_bag', pet: 'snail', name: '小郵差包', slot: 'side', mount: 'side',
    build() {
      const g = G(this.id);
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.2), mat('#e7a07a'));
      bag.position.set(-0.3, 0.02, 0.05);
      g.add(bag);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.05, 0.205), mat('#c97f5c'));
      flap.position.set(-0.3, 0.075, 0.05);
      g.add(flap);
      const letter = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.05, 0.08), mat('#fff8ec'));
      letter.position.set(-0.335, 0.02, 0.05);
      g.add(letter);
      return g;
    },
  },
];

export const accessoriesFor = (petId) => ACCESSORIES.filter((a) => a.pet === petId);
