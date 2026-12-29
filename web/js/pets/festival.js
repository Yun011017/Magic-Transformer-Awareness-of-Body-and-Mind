// 九套角色專屬造型。沿用原單品 ID，收藏和穿戴紀錄仍能讀取。
import * as THREE from 'three';
import { V, mat, starGeometry } from './core.js';
import { G, add, ball, pearl, soft, sparkle, crescent, leafShape, flower, pipe, fit3, cloth, sc, headSpot } from './fantasy.js';

const mint = '#8bdecb',
  pink = '#f58eac',
  coral = '#fc846f',
  lavender = '#b39cdc',
  blue = '#5088b6',
  ink = '#514774';
const sides = [-1, 1];
const tau = Math.PI * 2,
  cream = '#fff3da',
  gold = '#ffce72';
function headdress(a, d) {
  const g = G(d.pet),
    o = headSpot(a, 1, 0.63, a.pet === 'jelly' ? 0.77 : 0.64, 0.036);
  g.add(o);
  o.scale.setScalar(sc(a));
  o.rotateY(-0.42);
  o.rotateX(a.pet === 'jelly' ? 0.97 : d.pet === 'axolotl' ? 0.75 : 0.4);
  const leaf = (x, y, angle, len, w, col, z = 0) => {
    add(o, leafShape(len, w, soft(col), 0.1), x, y, z).rotation.z = angle;
  };
  const oval = (x, y, z, w, h, depth, col) => {
    const m = add(o, ball(1, soft(col)), x, y, z);
    m.scale.set(w, h, depth);
  };
  switch (d.pet) {
    case 'rabbit':
      add(o, crescent(0.105, soft(gold)), 0, 0.045, 0).rotation.z = 0.48;
      for (const s of [-1, 1]) add(o, flower(0.036, s < 0 ? cream : d.collar, d.base), s * 0.043, -0.018, 0.039);
      add(o, sparkle(0.045, soft(cream)), 0.044, 0.088, 0.025);
      break;
    case 'axolotl':
      oval(0, 0.044, 0, 0.158, 0.087, 0.135, cream);
      oval(0, -0.008, 0, 0.149, 0.036, 0.135, d.base);
      add(o, ball(0.05, soft(d.accent)), 0, 0.136, 0);
      leaf(0, 0.16, -1, 0.08, 0.043, '#80bb81');
      add(o, sparkle(0.03, soft(gold)), 0, 0, 0.138);
      break;
  }
  return g;
}
function oval(o, c, x, y, z, w, h = w, b = w) {
  const m = add(o, ball(1, mat(c), 1), x, y, z);
  m.scale.set(w, h, b);
  return m;
}
function box(o, c, x, y, z, w, h, b, r = 0.012) {
  const s = new THREE.Shape(),
    u = w / 2 - r,
    v = h / 2 - r;
  s.moveTo(-u, -v);
  s.lineTo(u, -v);
  s.lineTo(u, v);
  s.lineTo(-u, v);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: b - 2 * r, bevelThickness: r, bevelSize: r, bevelSegments: 1 });
  geo.center();
  return add(o, new THREE.Mesh(geo, mat(c)), x, y, z);
}
const ring = (o, c, x, y, z, r, t) => add(o, new THREE.Mesh(new THREE.TorusGeometry(r, t, 7, 24), mat(c)), x, y, z);
const star = (o, c, x, y, z, r) => add(o, new THREE.Mesh(starGeometry(r, r * 0.28, 0.53), mat(c)), x, y, z);
const rod = (o, c, r, ...points) =>
  o.add(
    pipe(
      points.map((p) => V(...p)),
      r,
      mat(c),
    ),
  );
const group = (g, x = 0, y = 0, z = 0) => add(g, G('piece'), x, y, z);
function surface(a, g, x, y, lift = 0.04) {
  const o = group(g);
  o.position.copy(a.surf.point(x * a.R.x, y * a.R.y, lift));
  o.scale.setScalar(sc(a));
  return o;
}
// 特殊部位不存在時改用身體表面的掛點。
function mount(a, g, target, pos, x, y) {
  if (!target) return surface(a, g, x, y, 0.08);
  const o = G('clip');
  o.position.set(...pos);
  (g.userData.extra ??= []).push([target, o]);
  return o;
}
function belt(a, g, y, width, color, lift = 0.03) {
  const c = cloth(a, { top: y + width / 2, bot: y - width / 2, lift, nTh: 32, nV: 2, color, lining: color, thick: 0.014 });
  for (const m of c.children) m.material = mat(color, { side: THREE.DoubleSide });
  g.add(c);
}
const sets = [];
function design(pet, name, ...parts) {
  sets.push({ pet, name, parts });
}
const item = (name, cat, zone, build) => ({ name, cat, zone, build });
const head = (name, build) => item(name, 'head', 'head_r', build);
const prop = (name, zone, build) => item(name, 'prop', zone, build);
const wing = (name, zone, build) => item(name, 'wingtail', zone, build);
const neck = (name, build) => item(name, 'clothes', 'neck', build);

// 兩件甜點共用一顆切面草莓，大小依帽頂和蛋糕調整。
function berry(o, x, y, z, size) {
  const b = group(o, x, y, z);
  b.scale.setScalar(size);
  const fruit = oval(b, '#ef6076', 0, 0, 0, 0.067, 0.083, 0.063);
  const pos = fruit.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 1 + 0.31 * pos.getY(i);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  fruit.geometry.computeVertexNormals();
  for (let i = 0; i < 5; i++) {
    const t = (i * tau) / 5;
    oval(b, '#74b99b', 0.032 * Math.sin(t), 0.069, 0.032 * Math.cos(t), 0.023, 0.014, 0.043).rotation.y = t;
  }
  for (const [dx, dy, dz] of [
    [0, 0.03, 0.067],
    [-0.035, 0.002, 0.055],
    [0.035, 0.002, 0.055],
    [0, -0.031, 0.05],
  ])
    oval(b, cream, dx, dy, dz, 0.005, 0.009, 0.005);
  b.rotation.z = -0.24;
}
design(
  'beibei',
  '草莓奶霜師',
  neck('奶霜蝴蝶結短衫', (a, g) => {
    const f = fit3(a).garb,
      top = f.top - 0.006;
    const coat = cloth(a, {
      top,
      bot: f.bot,
      lift: (t, v) => 0.02 + (f.swell + 0.014) * v,
      flare: 0.053,
      nTh: 36,
      nV: 5,
      color: '#f29bb5',
      lining: '#d57c99',
    });
    g.add(coat);
    // 兩片奶油翻領沿前襟包覆，中央留給薄荷緞帶。
    for (const s of sides) {
      const collar = cloth(a, {
        th0: s < 0 ? -1.82 : 0,
        th1: s < 0 ? 0 : 1.82,
        top: top + 0.008,
        bot: (t) => top - 0.025 - 0.075 * Math.sin((Math.abs(t) * Math.PI) / 1.82) ** 0.65,
        lift: 0.036,
        flare: 0.025,
        nTh: 16,
        nV: 4,
        color: cream,
        lining: '#ffd7bc',
      });
      g.add(collar);
    }
    const bow = group(g, 0, a.C.y + top - 0.068, a.surf.point(0, top - 0.055, 0.073).z);
    for (const s of sides) {
      oval(bow, '#79cabb', s * 0.072, 0.008, 0, 0.073, 0.054, 0.035).rotation.z = s * 0.26;
      oval(bow, mint, s * 0.071, 0.015, 0.013, 0.064, 0.041, 0.029).rotation.z = s * 0.26;
    }
    add(bow, pearl(0.041), 0, 0, 0.034);
  }),
  head('莓果貝雷帽', (a, g) => {
    const o = surface(a, g, 0.57, 0.696, 0.048);
    o.rotation.z = -0.37;
    o.rotation.y = 0.24;
    oval(o, '#ce718e', 0, -0.012, 0, 0.16, 0.048, 0.143);
    oval(o, '#ffafbd', 0, 0.033, 0, 0.195, 0.086, 0.168);
    for (let i = 0; i < 6; i++)
      oval(o, cream, 0.047 * Math.sin((i * tau) / 6), 0.111, 0.043 * Math.cos((i * tau) / 6), 0.052, 0.042, 0.047);
    berry(o, 0.007, 0.183, 0, 0.98);
  }),
  prop('草莓蛋糕捲', 'lamp', (a, g) => {
    const o = mount(a, g, a.parts?.shell_bottom, [0.472, 0.19, 0.756], 0.8, -0.35);
    o.rotation.y = 0.29;
    oval(o, '#70bdb6', 0, 0, 0, 0.228, 0.037, 0.162);
    oval(o, '#b6ecdd', 0, 0.019, 0, 0.222, 0.025, 0.159);
    const roll = add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.137, 0.137, 0.19, 20), mat('#f4be7c')), 0, 0.17, 0);
    roll.rotation.x = Math.PI / 2;
    const spiral = Array.from({ length: 42 }, (_, i) => {
      const r = 0.005 + (0.11 * i) / 41,
        t = (i / 41) * Math.PI * 3.57;
      return V(Math.cos(t) * r, 0.17 + Math.sin(t) * r, 0.097);
    });
    o.add(pipe(spiral, 0.019, mat(cream)));
    for (const s of sides) oval(o, cream, 0.035 * s, 0.302, 0, 0.058, 0.038, 0.069);
    berry(o, 0, 0.372, 0, 0.8);
  }),
);

design(
  'rabbit',
  '月光攝影師',
  prop('薄荷拍立得', 'torso', (a, g) => {
    const y = fit3(a).garb.top - 0.064;
    const o = group(g, 0, a.C.y + y, a.surf.point(0, y, 0.094).z);
    rod(o, ink, 0.016, [-0.14, 0.04, 0], [-0.26, 0.077, -0.11], [-0.3, 0.087, -0.23]);
    rod(o, ink, 0.016, [0.14, 0.04, 0], [0.26, 0.077, -0.11], [0.3, 0.087, -0.23]);
    box(o, mint, 0, 0, 0, 0.345, 0.185, 0.116, 0.024);
    box(o, cream, 0, 0.048, 0.005, 0.347, 0.073, 0.117);
    box(o, gold, -0.096, 0.107, 0, 0.074, 0.03, 0.054);
    box(o, ink, 0.107, 0.052, 0.068, 0.057, 0.036, 0.03, 0.007);
    oval(o, ink, 0, -0.008, 0.084, 0.086, 0.086, 0.045);
    ring(o, cream, 0, -0.008, 0.109, 0.072, 0.014);
    oval(o, '#b7edff', -0.021, 0.013, 0.129, 0.018);
  }),
  head('桂花彎月簪', (a, g) => g.add(headdress(a, { pet: 'rabbit', collar: '#f6cd79', base: '#6971ac' }))),
  prop('月牙相片夾', 'seat', (a, g) => {
    const o = mount(a, g, a.parts?.moon, [0.436, -0.177, 0.137], 0.85, -0.32);
    o.rotation.z = -0.24;
    box(o, cream, 0, 0, 0, 0.175, 0.207, 0.029, 0.006);
    box(o, lavender, 0, 0.014, 0.018, 0.144, 0.141, 0.01, 0.003);
    star(o, gold, 0, 0.016, 0.033, 0.052);
    box(o, pink, 0, 0.102, 0.032, 0.035, 0.064, 0.035, 0.007);
  }),
);

design(
  'axolotl',
  '蜜橘救生員',
  neck('海風水手領', (a, g) => {
    const y = a.pet === 'axolotl' ? -0.132 : fit3(a).garb.top - 0.035;
    belt(a, g, y, 0.078, blue);
    const o = group(g, 0, a.C.y + y, a.surf.point(0, y, 0.05).z);
    for (const s of sides) {
      const p = group(o, s * 0.114, -0.035, -0.018);
      p.rotation.y = s * 0.28;
      p.rotation.z = s * 0.39;
      box(p, cream, 0, 0, 0, 0.221, 0.064, 0.044);
      box(p, blue, 0, 0, 0.024, 0.209, 0.016, 0.009, 0.003);
    }
    oval(o, '#ff9c48', 0, -0.074, 0.034, 0.059);
  }),
  head('蜜橘水手帽', (a, g) => g.add(headdress(a, { pet: 'axolotl', base: '#408caa', accent: '#ff9c48' }))),
  prop('橘瓣救生圈', 'side_r', (a, g) => {
    const o = surface(a, g, 0.93, -0.35, 0.116);
    o.rotation.y = 0.72;
    ring(o, cream, 0, 0, 0, 0.148, 0.047);
    for (let i = 0; i < 4; i++)
      add(o, new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.051, 7, 3, tau / 8), mat('#ff9054'))).rotation.z = (i * tau) / 4 - tau / 16;
    rod(o, blue, 0.014, [-0.054, 0.176, 0], [-0.073, 0.204, -0.092], [-0.114, 0.194, -0.14]);
  }),
);

design(
  'dragon',
  '雲端飛行員',
  neck('迎風短圍巾', (a, g) => {
    const y = a.pet === 'dragon' ? -0.105 : fit3(a).garb.top - 0.04;
    belt(a, g, y, 0.097, '#dc5865', 0.055);
    const o = group(g, a.R.x, a.C.y + y, 0.09);
    oval(o, coral, 0, 0, 0, 0.087);
    for (const s of sides) {
      const p = group(o);
      p.rotation.z = -1.49 + s * 0.29;
      p.rotation.y = 0.38;
      box(p, '#e85d66', 0, 0.16, 0, 0.091, 0.34, 0.043);
      box(p, cream, 0, 0.269, 0, 0.093, 0.027, 0.046);
    }
  }),
  head('焦糖飛行鏡', (a, g) => {
    const o = surface(a, g, 0, 0.735, 0.04);
    o.rotation.x = -0.52;
    box(o, '#99644d', 0, 0, 0, 0.086, 0.049, 0.04);
    for (const s of sides) {
      const p = group(o, s * 0.137, 0, -0.019);
      p.rotation.y = s * 0.38;
      oval(p, '#6eaccb', 0, 0, 0, 0.114, 0.114, 0.053);
      ring(p, '#ac705a', 0, 0, 0, 0.113, 0.029);
      ring(p, gold, 0, 0, 0.029, 0.102, 0.012);
      oval(p, cream, -0.03, 0.037, 0.047, 0.034, 0.015, 0.01).rotation.z = 0.5;
    }
  }),
  wing('雙翼螺旋槳', 'sleeves', (a, g) => {
    for (const s of sides) {
      const part = a.parts?.[s < 0 ? 'wing_L' : 'wing_R'];
      const o = mount(a, g, part, [s * 0.273, 0.054, 0.056], s * 0.92, 0.08);
      oval(o, blue, 0, 0, 0, 0.069, 0.069, 0.09);
      for (let i = 0; i < 3; i++) {
        const b = group(o, 0, 0, 0.09);
        b.rotation.z = (tau * i) / 3 + 0.3;
        oval(b, cream, 0, 0.072, 0, 0.032, 0.071, 0.017);
      }
      oval(o, gold, 0, 0, 0.11, 0.041);
    }
  }),
);

design(
  'jelly',
  '星際小飛碟',
  item('環形太空艙', 'neckwaist', 'waist', (a, g) => {
    const y = a.pet === 'jelly' ? -0.057 : fit3(a).garb.top - 0.055,
      r = Math.max(a.R.x, a.R.z) + 0.112;
    const o = group(g, 0, a.C.y + y, 0);
    ring(o, '#8581be', 0, 0, 0, r, 0.082).rotation.x = Math.PI / 2;
    ring(o, mint, 0, -0.045, 0, r + 0.048, 0.022).rotation.x = Math.PI / 2;
    for (let i = 0; i < 12; i++)
      oval(o, i % 2 ? gold : cream, Math.sin((tau * i) / 12) * (r + 0.075), 0.008, Math.cos((tau * i) / 12) * (r + 0.075), 0.037);
  }),
  head('星球接收器', (a, g) => {
    const o = group(g, 0, a.C.y + a.R.y, 0);
    oval(o, lavender, 0, 0, 0, 0.095, 0.049, 0.095);
    rod(o, ink, 0.015, [0, 0, 0], [0, 0.16, 0]);
    oval(o, '#ffac82', 0, 0.185, 0, 0.097);
    const r = ring(o, cream, 0, 0.185, 0, 0.135, 0.018);
    r.rotation.set(1.27, 0.35, 0);
  }),
  wing('雙星推進器', 'cuffs', (a, g) => {
    for (const s of sides) {
      const o = mount(a, g, a.parts?.[s < 0 ? 'tentacle_1' : 'tentacle_5'], [0, -0.393, 0], s * 0.8, -0.58);
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.1, 0.139, 10), mat('#8581be')));
      ring(o, mint, 0, 0.055, 0, 0.078, 0.014).rotation.x = Math.PI / 2;
      add(o, new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.172, 8), mat('#ffab64')), 0, -0.15, 0).rotation.x = Math.PI;
      star(o, cream, 0, 0, 0.092, 0.042);
    }
  }),
);

design(
  'sprout',
  '小小園丁',
  prop('薄荷澆水壺', 'side_r', (a, g) => {
    const o = surface(a, g, 0.78, -0.46, 0.14);
    o.rotation.y = 0.36;
    ring(o, mint, -0.124, 0, 0, 0.086, 0.02);
    add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.129, 0.182, 12), mat(mint)));
    rod(o, mint, 0.031, [0.08, -0.052, 0], [0.162, -0.009, 0], [0.237, 0.092, 0]);
    add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.071, 0.027, 0.079, 10), mat(gold)), 0.25, 0.11, 0).rotation.z = -0.69;
    add(o, flower(0.043, cream, gold), 0, 0, 0.122);
  }),
  head('穿芽草帽', (a, g) => {
    const o = group(g, 0, a.C.y + a.R.y - 0.042, 0);
    oval(o, '#f6d494', 0, 0, 0, 0.38, 0.048, 0.355);
    add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.229, 0.141, 14), mat('#ffdd9a')), 0, 0.059, 0);
    add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.229, 0.046, 14), mat('#e77b65')), 0, 0.055, 0);
    add(o, flower(0.052, cream, gold), 0.12, 0.062, 0.19);
  }),
  item('雙色雨靴', 'seat', 'feet', (a, g) => {
    for (const s of sides) {
      const o = group(g, s * a.R.x * 0.39, a.C.y - a.R.y - 0.026, 0.033);
      add(o, new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.082, 0.159, 10), mat('#ffc557')));
      oval(o, '#ffc557', 0, -0.051, 0.055, 0.104, 0.074, 0.158);
      ring(o, coral, 0, 0.074, 0, 0.095, 0.016).rotation.x = Math.PI / 2;
      oval(o, coral, 0, -0.098, 0.055, 0.104, 0.027, 0.158);
    }
  }),
);

design(
  'moth',
  '晚安雲朵',
  prop('抱抱雲枕', 'torso', (a, g) => {
    const o = surface(a, g, 0, -0.54, 0.114);
    oval(o, '#d2e6ff', 0, -0.027, 0, 0.317, 0.117, 0.104);
    for (const s of sides) oval(o, '#d2e6ff', s * 0.178, 0.025, 0, 0.126, 0.11, 0.089);
    oval(o, '#d2e6ff', 0, 0.054, 0, 0.144, 0.141, 0.097);
    for (const s of sides) rod(o, ink, 0.008, [s * 0.059, 0.028, 0.1], [s * 0.088, 0.014, 0.102], [s * 0.12, 0.026, 0.098]);
    star(o, gold, 0.225, 0.084, 0.064, 0.069);
  }),
  head('奶莓眼罩', (a, g) => {
    const o = surface(a, g, 0, 0.681, 0.086);
    o.rotation.x = -0.56;
    o.rotation.z = 0.16;
    box(o, pink, 0, 0.017, 0, 0.32, 0.091, 0.053);
    for (const s of sides) {
      oval(o, pink, s * 0.119, 0, 0, 0.143, 0.109, 0.05);
      rod(o, ink, 0.009, [s * 0.061, 0.004, 0.049], [s * 0.116, -0.026, 0.053], [s * 0.176, 0.004, 0.049]);
    }
  }),
  wing('翅尖星燈', 'wingcharm', (a, g) => {
    for (const s of sides) {
      const o = mount(a, g, a.parts?.[s < 0 ? 'wing_UL' : 'wing_UR']?.children[0], [0.648, 0, 0.042], s * 0.91, 0.28);
      oval(o, gold, 0, 0, 0, 0.034);
      rod(o, cream, 0.011, [0, 0, 0], [-0.079, -0.174, 0]);
      star(o, gold, -0.084, -0.208, 0, 0.099);
    }
  }),
);

design(
  'ray',
  '順風小郵差',
  wing('航空條紋鰭帶', 'sleeves', (a, g) => {
    const d = { base: blue, collar: coral };
    if (!a.wing) {
      belt(a, g, fit3(a).garb.top - 0.045, 0.08, blue);
      return;
    }
    g.userData.rigid = true;
    g.userData.extra = [];
    for (const side of [-1, 1]) {
      const band = G('mail_band'),
        x = 0.49,
        { fin } = a.wing(x);
      for (const [offset, r, color] of [
        [0, 0.032, d.base],
        [-0.038, 0.011, gold],
        [0.038, 0.011, d.collar],
      ]) {
        const { line } = a.wing(x + offset);
        const path = line.map(({ p, n }) =>
          p
            .clone()
            .addScaledVector(n, 0.016)
            .setX(side * (x + offset)),
        );
        band.add(pipe(path, r, soft(color), true));
        if (!offset) {
          const front = path.reduce((a, b) => (a.z > b.z ? a : b));
          add(band, sparkle(0.059, soft(cream)), front.x, front.y, front.z + 0.032);
        }
      }
      band.position.set(-side * fin.x, -fin.y, -fin.z);
      band.userData.ride = { x: x * side, pos: band.position.clone(), quat: band.quaternion.clone() };
      g.userData.extra.push([a.parts[side < 0 ? 'fin_L' : 'fin_R'], band]);
    }
  }),
  head('飛翼郵差帽', (a, g) => {
    const o = group(g, 0, a.C.y + a.R.y + 0.011, -0.028);
    if (a.pet === 'ray') {
      g.userData.rigid = true;
      o.position.set(0, 0.395, 0.15);
      o.rotation.x = 0.18;
    }
    oval(o, blue, 0, 0.059, 0, 0.246, 0.094, 0.176);
    oval(o, ink, 0, 0.009, 0.107, 0.204, 0.025, 0.149);
    box(o, cream, 0, 0.067, 0.176, 0.126, 0.081, 0.027, 0.006);
    rod(o, coral, 0.007, [-0.053, 0.094, 0.194], [0, 0.06, 0.194], [0.053, 0.094, 0.194]);
    for (const s of sides)
      for (let i = 0; i < 2; i++)
        oval(o, cream, s * (0.224 - i * 0.016), 0.112 - i * 0.052, 0.013, 0.108 - i * 0.023, 0.033, 0.032).rotation.z = s * 0.49;
  }),
  wing('愛心信封尾夾', 'tail', (a, g) => {
    const o = mount(a, g, a.mounts?.tail, [0, 0, 0.045], 0.88, -0.35);
    o.rotation.z = 0.24;
    box(o, cream, 0, 0, 0, 0.255, 0.174, 0.052);
    rod(o, blue, 0.009, [-0.118, 0.068, 0.03], [0, -0.01, 0.03], [0.118, 0.068, 0.03]);
    for (const s of sides) oval(o, coral, s * 0.018, 0, 0.045, 0.027, 0.043, 0.017).rotation.z = -s * 0.65;
  }),
);

function shell(a, g, pos, x, y) {
  const o = mount(a, g, a.parts?.shell, pos, x, y);
  if (a.parts?.shell) o.rotation.y = 1.19;
  else o.scale.multiplyScalar(0.56);
  return o;
}
design(
  'snail',
  '暖燈蘑菇屋',
  prop('紅傘菇屋頂', 'shell_top', (a, g) => {
    const o = shell(a, g, [0, 0.466, 0], 0, 0.99);
    oval(o, cream, 0, 0.008, 0, 0.455, 0.112, 0.411);
    oval(o, '#ec786a', 0, 0.098, 0, 0.468, 0.214, 0.419);
    for (let i = 0; i < 7; i++)
      oval(o, cream, 0.38 * Math.sin((i * tau) / 7), 0.199, 0.336 * Math.cos((i * tau) / 7), 0.063, 0.037, 0.055);
    oval(o, cream, 0, 0.299, 0, 0.097, 0.021, 0.095);
  }),
  prop('拱門小木窗', 'shell_side', (a, g) => {
    const o = shell(a, g, [0.449, -0.046, 0], 0.86, -0.26);
    oval(o, '#925f62', 0, 0, -0.047, 0.209, 0.209, 0.088);
    oval(o, '#ffda79', 0, 0, 0.01, 0.161, 0.161, 0.042);
    ring(o, cream, 0, 0, 0.03, 0.161, 0.027);
    box(o, cream, 0, 0, 0.054, 0.313, 0.029, 0.03, 0.006);
    box(o, cream, 0, 0, 0.054, 0.029, 0.313, 0.03, 0.006);
    box(o, '#996866', 0, -0.185, 0.035, 0.423, 0.061, 0.13);
  }),
  prop('雛菊花槽', 'shellfront', (a, g) => {
    const o = shell(a, g, [0.51, -0.303, 0.038], -0.79, -0.36);
    box(o, mint, 0, 0, 0, 0.371, 0.113, 0.165, 0.021);
    for (let i = -1; i <= 1; i++) add(o, flower(0.052, i ? cream : pink, gold), i * 0.121, 0.087, 0.104);
  }),
);

export const FESTIVAL_ITEMS = [],
  FESTIVAL_SETS = [];
for (const { pet, name, parts } of sets) {
  const items = parts.map(({ name, cat, zone, build }, i) => {
    const id = 'festival_' + pet + '_' + ['dress', 'hat', 'pin'][i];
    FESTIVAL_ITEMS.push({
      id,
      name,
      cat,
      zones: [zone],
      tags: ['遊園會'],
      build(a) {
        const g = G(id);
        build(a, g);
        return g;
      },
    });
    return id;
  });
  FESTIVAL_SETS.push({ id: 'set_festival_' + pet, pet, name, items, special: true });
}

// 讓後續系列沿用相同的幾何尺寸、掛點與替代位置。
export { oval, box, ring, rod, group, surface, mount, belt, shell };
