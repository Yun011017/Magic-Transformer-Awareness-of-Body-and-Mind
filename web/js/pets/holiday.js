// 假日系列：成套穿戴與單品混搭共用同一組掛點。
import * as THREE from 'three';
import { V, mat } from './core.js';
import { G, add, flower, pipe, fit3, cloth, leafShape } from './fantasy.js';
import { oval, box, ring, rod, group, surface, mount, belt, shell } from './festival.js';

const cream = '#fff3da',
  mint = '#81d6bc',
  aqua = '#62c7c3',
  pink = '#ff9cac',
  red = '#ef5065',
  gold = '#ffc554',
  honey = '#eda35a',
  green = '#77ae76',
  ink = '#4f3956',
  white = '#fff8f5',
  plum = '#763f67',
  sides = [-1, 1],
  tau = 2 * Math.PI;
export const HOLIDAY_ITEMS = [],
  HOLIDAY_SETS = [];
function set(pet, name, ...pieces) {
  const items = pieces.map(([key, label, cat, zones, make]) => {
    const id = 'holiday_' + pet + '_' + key;
    HOLIDAY_ITEMS.push({
      id,
      name: label,
      cat,
      zones,
      tags: ['假日'],
      build(a) {
        const g = G(id);
        make(a, g);
        return g;
      },
    });
    return id;
  });
  HOLIDAY_SETS.push({ id: 'set_holiday_' + pet, pet, name, items, special: true });
}
function panel(o, color, points, depth = 0.025) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
  geo.translate(0, 0, -depth / 2);
  return add(o, new THREE.Mesh(geo, mat(color)));
}
function cylinder(o, c, x, y, z, r, b, h, n = 12) {
  return add(o, new THREE.Mesh(new THREE.CylinderGeometry(r, b, h, n), mat(c)), x, y, z);
}
function trim(g, c, v, color, r = 0.009) {
  const { th0, th1 } = c.userData.params;
  g.add(
    pipe(
      Array.from({ length: 41 }, (_, i) => c.userData.at(th0 + ((th1 - th0) * i) / 40, v, 0.003).p),
      r,
      mat(color),
    ),
  );
}
function patch(g, c, t, v, lift = 0.012) {
  const q = c.userData.at(t, v, lift),
    o = group(g);
  o.position.copy(q.p);
  o.rotation.y = t;
  return o;
}
function leaf(o, x, y, z, angle, size = 0.1, c = green) {
  add(o, leafShape(size, size * 0.52, mat(c, { side: THREE.DoubleSide }), 0.09), x, y, z).rotation.z = angle;
}
set(
  'beibei',
  '海鹽泡泡浴',
  [
    'duck',
    '小鴨浴巾帽',
    'head',
    ['head_r'],
    (a, g) => {
      const o = surface(a, g, 0.45, 0.78, 0.038);
      o.rotation.z = -0.34;
      for (let i = 0; i < 3; i++)
        oval(o, i === 1 ? '#ffeff1' : white, 0, i * 0.06, 0, 0.233 - i * 0.04, 0.092, 0.184 - i * 0.026).rotation.z = 0.16 * (i - 1);
      const d = group(o, -0.03, 0.241, 0);
      d.rotation.z = 0.34;
      oval(d, gold, 0, 0, 0, 0.112, 0.07, 0.074);
      oval(d, gold, -0.057, 0.075, 0, 0.069);
      oval(d, '#ff993f', -0.113, 0.066, 0.031, 0.049, 0.021, 0.04);
      oval(d, ink, -0.066, 0.09, 0.065, 0.012);
      oval(d, '#ffe180', 0.022, 0.005, 0.057, 0.065, 0.034, 0.023);
    },
  ],
  [
    'foam',
    '彩光泡泡簇',
    'prop',
    ['lantern', 'neck'],
    (a, g) => {
      const o = mount(a, g, a.parts?.shell_bottom, [-0.41, 0.21, 0.79], -0.82, -0.31);
      for (const [x, y, r, c] of [
        [-0.071, 0.09, 0.122, '#c2dcff'],
        [0.098, 0.051, 0.095, '#ffdfed'],
        [-0.004, 0.022, 0.055, '#abdedd'],
      ]) {
        const m = oval(o, c, x, y, 0, r);
        m.material = mat(c, { roughness: 0.18, transparent: true, opacity: 0.81 });
        oval(o, white, x - 0.033, y + 0.035, r * 0.88, r * 0.22, r * 0.14, 0.01);
      }
    },
  ],
  [
    'soap',
    '愛心香皂盤',
    'prop',
    ['lamp'],
    (a, g) => {
      const o = mount(a, g, a.parts?.shell_bottom, [0.47, 0.2, 0.75], 0.82, -0.3);
      o.rotation.y = 0.37;
      box(o, mint, 0, 0, 0, 0.34, 0.079, 0.225, 0.034);
      box(o, '#ffc3af', 0, 0.083, 0, 0.235, 0.135, 0.123, 0.04);
      for (const s of sides) oval(o, '#ea8f85', s * 0.015, 0.084, 0.063, 0.019, 0.036, 0.008).rotation.z = -s * 0.73;
    },
  ],
);
set(
  'rabbit',
  '月亮畫家',
  [
    'splash',
    '顏料飛濺夾',
    'head',
    ['head_r'],
    (a, g) => {
      const o = surface(a, g, 0.55, 0.68, 0.043);
      o.rotation.y = 0.37;
      oval(o, aqua, 0, 0, 0, 0.092, 0.083, 0.034);
      for (let i = 0; i < 5; i++) {
        const t = (i * tau) / 5 + 0.26;
        oval(o, aqua, 0.078 * Math.sin(t), 0.078 * Math.cos(t), 0, 0.043, i % 2 ? 0.055 : 0.077, 0.03).rotation.z = -t;
      }
      oval(o, pink, 0.137, 0.102, 0, 0.055, 0.024, 0.022).rotation.z = 0.42;
      oval(o, gold, 0.167, 0.047, 0, 0.033, 0.021, 0.021);
    },
  ],
  [
    'apron',
    '三色口袋圍裙',
    'clothes',
    ['torso'],
    (a, g) => {
      const y = fit3(a).garb.top,
        c = cloth(a, {
          th0: -1.06,
          th1: 1.06,
          top: (t) => y - 0.01 + 0.04 * Math.abs(t),
          bot: y - 0.174,
          lift: 0.037,
          flare: 0.063,
          color: cream,
          lining: cream,
        });
      g.add(c);
      trim(g, c, 0, white);
      for (const s of sides) {
        const o = patch(g, c, 0.78 * s, 0.04);
        box(o, cream, 0, 0.012, 0, 0.074, 0.094, 0.027);
        oval(o, gold, 0, 0.021, 0.021, 0.019);
      }
      for (let i = -1; i <= 1; i++) patch(g, c, i * 0.223, 0.24).add(ovalDrop([pink, gold, aqua][i + 1]));
      box(patch(g, c, 0, 0.72), mint, 0, 0, 0, 0.184, 0.079, 0.031);
    },
  ],
  [
    'palette',
    '月牙畫筆與調色盤',
    'prop',
    ['seat'],
    (a, g) => {
      const o = mount(a, g, a.parts?.moon, [-0.371, -0.176, 0.153], -0.87, -0.36);
      oval(o, '#f7c998', 0, 0, 0, 0.157, 0.106, 0.039).rotation.z = -0.31;
      for (const [x, y, c] of [
        [-0.079, 0.02, pink],
        [0, -0.04, gold],
        [0.076, 0.011, aqua],
      ])
        oval(o, c, x, y, 0.04, 0.037, 0.027, 0.017);
      const b = mount(a, g, a.parts?.moon, [0.418, -0.087, 0.159], 0.87, -0.26);
      b.rotation.z = -0.35;
      cylinder(b, honey, 0, 0, 0, 0.028, 0.021, 0.268);
      cylinder(b, cream, 0, 0.093, 0, 0.039, 0.033, 0.074);
      oval(b, white, 0, 0.171, 0, 0.045, 0.07, 0.045);
      oval(b, '#b792e0', 0, 0.206, 0, 0.04, 0.042, 0.041);
    },
  ],
);
function ovalDrop(c) {
  const o = G('paint');
  oval(o, c, 0, 0, 0, 0.022, 0.024, 0.014);
  cylinder(o, c, 0, 0.017, 0, 0.002, 0.021, 0.038, 8);
  return o;
}
set(
  'axolotl',
  '西瓜野餐',
  [
    'melon',
    '西瓜切片夾',
    'head',
    ['head_r'],
    (a, g) => {
      const o = surface(a, g, 0.56, 0.72);
      o.rotation.y = 0.32;
      o.rotation.z = -0.28;
      for (const [i, c] of [green, cream, red].entries()) {
        const r = 0.195 - i * 0.019;
        const p = panel(o, c, [
          [0, 0.109],
          ...Array.from({ length: 11 }, (_, k) => [r * Math.sin((k - 5) * 0.135), 0.109 - r * Math.cos((k - 5) * 0.135)]),
        ]);
        p.position.z = i * 0.014;
      }
      for (const [x, y] of [
        [0, 0.041],
        [-0.043, -0.006],
        [0.043, -0.006],
      ])
        oval(o, ink, x, y, 0.049, 0.009, 0.016, 0.006);
    },
  ],
  [
    'check',
    '野餐格紋領巾',
    'clothes',
    ['neck'],
    (a, g) => {
      const y = a.pet === 'axolotl' ? -0.105 : fit3(a).garb.top;
      const c = cloth(a, {
        top: y,
        bot: (t) => y - 0.076 - 0.138 * Math.max(0, 1 - Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) / 0.96),
        lift: 0.058,
        flare: 0.1,
        nTh: 40,
        nV: 6,
        color: white,
        lining: pink,
      });
      const m = c.userData.outer,
        geo = m.geometry.toNonIndexed(),
        cols = geo.attributes.color;
      for (let i = 0; i < cols.count; i += 6) {
        const k = i / 6,
          x = k % 40,
          v = Math.floor(k / 40);
        const col = new THREE.Color([white, '#ffafb2', red][(x % 2) + (Math.floor(v / 2) % 2)]);
        for (let j = 0; j < 6; j++) cols.setXYZ(i + j, col.r, col.g, col.b);
      }
      m.geometry.dispose();
      m.geometry = geo;
      g.add(c);
    },
  ],
  [
    'basket',
    '櫻桃野餐籃',
    'prop',
    ['side_r'],
    (a, g) => {
      const o = surface(a, g, 0.79, -0.41, 0.146);
      o.rotation.y = 0.52;
      cylinder(o, '#f3bd71', 0, 0, 0, 0.15, 0.113, 0.155);
      ring(o, gold, 0, 0.069, 0, 0.14, 0.019).rotation.x = Math.PI / 2;
      ring(o, '#efb969', 0, 0.087, 0, 0.099, 0.021);
      for (const s of sides) {
        rod(o, green, 0.009, [0, 0.11, 0.126], [s * 0.023, 0.063, 0.141], [s * 0.041, 0.008, 0.15]);
        oval(o, red, s * 0.042, 0, 0.148, 0.042);
      }
    },
  ],
);
set(
  'dragon',
  '小小消防員',
  [
    'helmet',
    '水滴消防帽',
    'head',
    ['head_r'],
    (a, g) => {
      const o = group(g, 0, a.C.y + a.R.y * 0.724, 0);
      o.scale.setScalar(a.R.x / 0.44);
      oval(o, '#de4245', 0, 0, 0, 0.465, 0.055, 0.42);
      const hood = add(o, new THREE.Mesh(new THREE.SphereGeometry(0.378, 16, 6, 0, tau, 0, Math.PI / 2), mat('#fa5b58')));
      hood.scale.set(1, 0.588, 0.93);
      panel(o, '#eda12e', [
        [0, 0.24],
        [0.09, 0.153],
        [0.071, 0.067],
        [0, 0.044],
        [-0.071, 0.067],
        [-0.09, 0.153],
      ]).position.z = 0.315;
      const d = add(o, ovalDrop(gold), 0, 0.124, 0.341);
      d.scale.setScalar(2.2);
    },
  ],
  [
    'hydrant',
    '水箱與消防水帶',
    'prop',
    ['neck', 'side_r', 'sleeves'],
    (a, g) => {
      const y = fit3(a).garb.top - 0.082;
      belt(a, g, y, 0.074, '#d84653', 0.069);
      const o = surface(a, g, 0.889, -0.132, 0.11);
      o.rotation.y = 0.48;
      cylinder(o, '#85bee9', 0, 0, 0, 0.106, 0.106, 0.257);
      for (const s of sides) cylinder(o, cream, 0, s * 0.105, 0, 0.111, 0.111, 0.031);
      cylinder(o, gold, 0, 0.147, 0, 0.051, 0.051, 0.041);
      add(o, ovalDrop(white), 0, -0.012, 0.111).scale.setScalar(1.38);
      rod(o, cream, 0.022, [0, -0.136, 0], [-0.023, -0.21, 0.061], [0.097, -0.265, 0.098]);
      box(o, gold, 0.138, -0.267, 0.1, 0.117, 0.065, 0.072).rotation.z = -0.19;
    },
  ],
  [
    'boots',
    '消防防滑靴',
    'seat',
    ['feet'],
    (a, g) => {
      for (const s of sides) {
        const part = a.parts?.[s === 1 ? 'foot_R' : 'foot_L'];
        const o = part ? mount(a, g, part, [0, 0.002, 0]) : group(g, s * a.R.x * 0.44, a.C.y - a.R.y + 0.017, 0.106);
        cylinder(o, '#ffbb32', 0, 0.033, 0, 0.106, 0.082, 0.144);
        ring(o, gold, 0, 0.096, 0, 0.103, 0.014).rotation.x = Math.PI / 2;
        oval(o, '#ffc134', 0, -0.015, 0.039, 0.113, 0.085, 0.148);
        oval(o, cream, 0, -0.074, 0.039, 0.112, 0.027, 0.148);
      }
    },
  ],
);
set(
  'jelly',
  '雨天水母',
  [
    'rainbow',
    '彩虹雲朵夾',
    'head',
    ['head_r'],
    (a, g) => {
      const o = surface(a, g, 0.384, 0.875, 0.029);
      o.rotation.z = -0.4;
      o.rotation.y = 0.21;
      for (const [i, c] of [aqua, '#ffe478', pink].entries())
        add(o, new THREE.Mesh(new THREE.TorusGeometry(0.152 + i * 0.045, 0.026, 7, 20, Math.PI), mat(c)));
      for (const s of sides)
        for (let i = -1; i <= 1; i++)
          oval(o, white, s * 0.197 + i * 0.059, i === 0 ? 0.028 : 0, 0.02, 0.066, i ? 0.055 : 0.076, 0.062);
    },
  ],
  [
    'raincoat',
    '晴空透明雨披',
    'clothes',
    ['waist', 'torso'],
    (a, g) => {
      const jelly = a.pet === 'jelly',
        y = jelly ? -0.062 : fit3(a).garb.top;
      const c = cloth(a, {
        top: y,
        bot: (t) => y - 0.037 - 0.188 * Math.min(1, Math.abs(Math.sin(t / 2) * 2.7) ** 0.56),
        lift: jelly ? 0.079 : 0.036,
        flare: jelly ? 0.142 : 0.092,
        nTh: 64,
        color: '#a1deff',
        material: mat('#a1deff', { transparent: true, opacity: 0.77, side: THREE.DoubleSide, depthWrite: false }),
      });
      g.add(c);
      trim(g, c, 1, white, 0.013);
      trim(g, c, 0, '#dcf8ff', 0.008);
      oval(patch(g, c, 0, 0.41, 0.02), gold, 0, 0, 0, 0.038);
    },
  ],
  [
    'boat',
    '晴雨紙帆船',
    'wingtail',
    ['cuffs'],
    (a, g) => {
      const o = mount(a, g, a.parts?.tentacle_5, [0.356, -0.16, 0.288], 0.92, -0.32);
      if (a.parts?.tentacle_5) {
        o.rotation.z = -0.14;
        rod(o, '#b1b1eb', 0.043, [-0.31, -0.17, -0.285], [-0.18, -0.214, -0.138], [-0.049, -0.174, -0.045], [0, -0.077, 0]);
      }
      panel(
        o,
        '#ffac85',
        [
          [-0.161, 0.04],
          [0.161, 0.04],
          [0.085, -0.068],
          [-0.085, -0.068],
        ],
        0.071,
      );
      panel(
        o,
        '#ffceaa',
        [
          [-0.154, 0.038],
          [0, -0.018],
          [0.154, 0.038],
        ],
        0.018,
      ).position.z = 0.041;
      panel(o, mint, [
        [-0.015, 0.041],
        [-0.015, 0.168],
        [0.102, 0.041],
      ]);
      panel(o, cream, [
        [-0.022, 0.04],
        [-0.022, 0.133],
        [-0.102, 0.04],
      ]);
    },
  ],
);
set(
  'sprout',
  '蜂蜜採集員',
  [
    'bee',
    '蜜蜂葉夾',
    'head',
    ['head_r'],
    (a, g) => {
      const o = mount(a, g, a.parts?.leaf_R, [0, 0.225, 0.068], 0.64, 0.62);
      if (a.parts?.leaf_R) o.rotation.z = 1.02;
      oval(o, gold, 0, 0, 0, 0.117, 0.073, 0.071);
      for (const x of [-0.006, 0.057])
        cylinder(o, '#694541', x, 0, 0, x > 0 ? 0.065 : 0.074, x > 0 ? 0.065 : 0.074, 0.03).rotation.z = Math.PI / 2;
      oval(o, ink, -0.072, 0.012, 0.053, 0.015);
      for (const s of sides) oval(o, cream, s * 0.041, 0.087, 0, 0.041, 0.068, 0.026).rotation.z = -s * 0.57;
    },
  ],
  [
    'bib',
    '蜂巢吊帶裙',
    'clothes',
    ['torso', 'feet'],
    (a, g) => {
      const y = fit3(a).garb.top + 0.064;
      const c = cloth(a, {
        th0: -1.24,
        th1: 1.24,
        top: y,
        bot: (t) => y - 0.137 - 0.019 * Math.cos(12 * t),
        lift: (t, v) => 0.145 - 0.038 * v,
        flare: 0.056,
        color: '#ffbf47',
        lining: '#ffdc78',
      });
      g.add(c);
      trim(g, c, 1, gold);
      for (const s of sides) {
        const o = patch(g, c, s * 0.69, 0);
        box(o, '#996345', 0, 0.041, -0.028, 0.048, 0.138, 0.026).rotation.x = -0.65;
        oval(o, cream, 0, 0, 0.017, 0.036);
      }
      cylinder(patch(g, c, 0, 0.44, 0.014), cream, 0, 0, 0, 0.065, 0.062, 0.021, 6).rotation.x = Math.PI / 2;
    },
  ],
  [
    'pot',
    '蜂蜜罐斜背包',
    'prop',
    ['side_r'],
    (a, g) => {
      const o = surface(a, g, 0.85, -0.52, 0.187);
      o.rotation.y = 0.45;
      rod(o, '#a86d41', 0.022, [-0.102, 0.035, 0], [-0.178, 0.108, 0.012], [-0.227, 0.202, -0.056]);
      oval(o, '#db852f', 0, 0, 0, 0.123, 0.132, 0.123);
      ring(o, gold, 0, 0.093, 0, 0.099, 0.022).rotation.x = Math.PI / 2;
      for (let i = -1; i <= 1; i++) oval(o, gold, 0.057 * i, 0.069, 0.095 - 0.021 * Math.abs(i), 0.033, i ? 0.042 : 0.065, 0.03);
      const stick = group(o, 0.039, 0.148, 0);
      stick.rotation.z = -0.55;
      cylinder(stick, honey, 0, 0, 0, 0.014, 0.014, 0.198);
      for (let i = 0; i < 4; i++) cylinder(stick, '#bc713c', 0, 0.079 + i * 0.021, 0, 0.043, 0.043, 0.016);
    },
  ],
);
set(
  'moth',
  '櫻花茶師',
  [
    'comb',
    '櫻花梳',
    'head',
    ['head_r'],
    (a, g) => {
      const o = surface(a, g, -0.56, 0.698, 0.034);
      o.rotation.z = 0.29;
      box(o, gold, 0, -0.033, 0, 0.188, 0.041, 0.037);
      for (let i = -2; i <= 2; i++) oval(o, honey, i * 0.034, -0.072, 0, 0.012, 0.047, 0.014);
      leaf(o, 0.036, 0.01, 0, -1.16, 0.125);
      add(o, flower(0.083, pink, gold), 0, 0.027, 0.039);
      oval(o, '#ffc7cf', -0.116, -0.008, 0.031, 0.032, 0.055, 0.029).rotation.z = -0.72;
    },
  ],
  [
    'kimono',
    '藤櫻振袖和服',
    'clothes',
    ['torso', 'wingcharm'],
    (a, g) => {
      const y = fit3(a).garb.top - 0.009;
      const silk = (t, v) => new THREE.Color('#ffece7').lerp(new THREE.Color('#bb94d7'), v);
      const c = cloth(a, {
        top: y,
        bot: (t) => y - 0.243 + 0.034 * Math.max(0, Math.cos(t * 4)) ** 5,
        lift: 0.03,
        flare: 0.207,
        color: silk,
        lining: '#e8c2da',
      });
      g.add(c);
      trim(g, c, 1, '#ffda95');
      for (const s of sides) {
        const sleeve = patch(g, c, s * 1.25, 0.46, 0.028);
        sleeve.rotation.y = s * 0.32;
        sleeve.rotation.z = s * 0.45;
        const drape = panel(
          sleeve,
          '#dec0e7',
          [
            [-0.079, 0.105],
            [0.079, 0.105],
            [0.109, -0.098],
            [0.061, -0.148],
            [-0.071, -0.148],
            [-0.111, -0.101],
          ],
          0.125,
        );
        drape.rotation.x = -0.19;
        for (const dx of [-0.028, 0.028]) oval(sleeve, cream, dx, -0.081 + dx, 0.095, 0.017, 0.033, 0.012).rotation.z = dx * 17;
        for (const [r, col, z] of [
          [0.036, cream, 0.015],
          [0.011, '#e76185', 0.044],
        ]) {
          const pts = Array.from({ length: 13 }, (_, i) => c.userData.at(s * (0.77 - i * 0.072), i / 31, z).p);
          g.add(pipe(pts, r, mat(col)));
        }
      }
      const obi = cloth(a, {
        top: y - 0.081,
        bot: y - 0.151,
        lift: 0.046,
        flare: (t, v) => 0.207 * ((0.081 + 0.07 * v) / 0.221) ** 2,
        color: plum,
        lining: plum,
      });
      g.add(obi);
      trim(g, obi, 0.54, '#ffd995', 0.008);
      const knot = patch(g, obi, 0, 0.54, 0.023);
      for (const s of sides) {
        ring(knot, '#ffe0a1', s * 0.042, 0.012, 0, 0.034, 0.009).scale.set(1.24, 0.84, 1);
        rod(knot, '#ffdb8a', 0.008, [0, 0, 0], [s * 0.021, -0.039, 0.012], [s * 0.031, -0.077, 0.014]);
      }
      oval(knot, gold, 0, 0, 0.01, 0.019);
    },
  ],
  [
    'teapot',
    '花茶壺小包',
    'prop',
    ['side_r'],
    (a, g) => {
      const o = surface(a, g, 0.701, -0.45, 0.226);
      o.rotation.y = 0.37;
      ring(o, honey, 0, 0.076, 0, 0.112, 0.015);
      oval(o, cream, 0, 0, 0, 0.131, 0.104, 0.116);
      rod(o, cream, 0.032, [0.073, -0.013, 0], [0.148, 0.01, 0], [0.185, 0.078, 0]);
      oval(o, mint, 0, 0.088, 0, 0.082, 0.033, 0.077);
      oval(o, green, 0, 0.127, 0, 0.027);
      add(o, flower(0.039, pink, gold), 0.015, 0.002, 0.114);
    },
  ],
);
set(
  'ray',
  '海風衝浪手',
  [
    'glasses',
    '珊瑚墨鏡',
    'head',
    ['head_r'],
    (a, g) => {
      const o = surface(a, g, 0, 0.826, 0.063);
      if (a.wing) {
        o.position.set(0, 0.399, 0.219);
        g.userData.rigid = true;
      }
      box(o, '#ff856e', 0, 0.031, 0, 0.133, 0.039, 0.034);
      for (const s of sides) {
        const lens = group(o, 0.131 * s, 0, 0);
        lens.rotation.z = 0.12 * s;
        oval(lens, '#ff826e', 0, 0, 0, 0.123, 0.096, 0.034);
        oval(lens, ink, 0, 0.001, 0.017, 0.097, 0.073, 0.031);
        oval(lens, white, -0.039, 0.022, 0.044, 0.027, 0.009, 0.005).rotation.z = 0.7;
        rod(lens, '#ff8675', 0.014, [0.103 * s, 0.02, 0], [0.108 * s, 0.017, -0.085], [0.081 * s, -0.018, -0.176]);
      }
    },
  ],
  [
    'board',
    '薄荷條紋衝浪板',
    'wingtail',
    ['sleeves'],
    (a, g) => {
      let o;
      if (a.wing) {
        const x = 0.622,
          { fin, line } = a.wing(x);
        const front = Math.max(...line.map((v) => v.p.z));
        o = mount(a, g, a.parts.fin_R, [x - fin.x, -fin.y, front + 0.061 - fin.z]);
        g.userData.rigid = true;
        o.rotation.z = -0.22;
        o.userData.ride = { x, pos: o.position.clone(), quat: o.quaternion.clone() };
      } else {
        o = surface(a, g, 0.93, -0.28, 0.109);
        o.scale.multiplyScalar(0.71);
        o.rotation.y = 0.66;
      }
      oval(o, '#ffe490', 0, 0, 0, 0.137, 0.419, 0.051);
      oval(o, mint, 0, 0, 0.01, 0.026, 0.419, 0.05);
      for (const s of sides) {
        box(o, '#ff8d75', 0, s * 0.115, 0, 0.284, 0.045, 0.129);
        box(o, cream, 0.058, s * 0.115, 0.07, 0.061, 0.06, 0.026);
      }
      panel(
        o,
        aqua,
        [
          [0.046, -0.245],
          [0.154, -0.371],
          [0.034, -0.339],
        ],
        0.04,
      );
    },
  ],
  [
    'hibiscus',
    '扶桑花尾夾',
    'wingtail',
    ['tail'],
    (a, g) => {
      const o = mount(a, g, a.mounts?.tail, [0, -0.035, 0.064], 0.87, -0.34);
      leaf(o, 0, 0, 0, -2.44, 0.191);
      add(o, flower(0.101, '#ff7298', gold));
      rod(o, gold, 0.012, [0, 0, 0.02], [0.041, 0.057, 0.057], [0.085, 0.104, 0.084]);
      oval(o, gold, 0.085, 0.104, 0.084, 0.023);
    },
  ],
);
set(
  'snail',
  '移動花店',
  [
    'roof',
    '薄荷玻璃溫室',
    'prop',
    ['shell_top'],
    (a, g) => {
      const o = shell(a, g, [0, 0.49, 0], 0, 0.99);
      const pts = [
        [-0.4, 0],
        [-0.4, 0.079],
        [-0.231, 0.237],
        [0.231, 0.237],
        [0.4, 0.079],
        [0.4, 0],
      ];
      const glass = panel(o, '#b4eff2', pts, 0.451);
      glass.material = mat('#a2e8ef', { transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide });
      for (const z of [-0.232, 0.232]) {
        for (let i = 0; i < pts.length; i++) {
          const [x, y] = pts[i];
          rod(o, mint, 0.015, [x, y, z], [...pts[(i + 1) % pts.length], z]);
          if (y) rod(o, mint, 0.014, [x, y, 0], [x, y, z]);
        }
        for (const s of sides) box(o, honey, s * 0.236, -0.039, z, 0.039, 0.122, 0.041);
      }
    },
  ],
  [
    'tulips',
    '鬱金香木花箱',
    'prop',
    ['shell_side'],
    (a, g) => {
      const o = shell(a, g, [0.505, -0.15, 0.052], 0.84, -0.29);
      for (let i = 0; i < 2; i++) box(o, i ? honey : '#dda064', 0, i * 0.081 - 0.035, 0, 0.517, 0.081, 0.154);
      for (const s of sides) for (const t of sides) oval(o, cream, s * 0.215, t * 0.04, 0.081, 0.012);
      for (let i = -1; i <= 1; i++) {
        const p = group(o, 0.157 * i, 0.075, 0);
        p.rotation.z = -i * 0.127;
        cylinder(p, green, 0, 0.092, 0, 0.013, 0.013, 0.184, 7);
        for (const s of sides) leaf(p, 0, 0.012, 0.031, s * 0.59, 0.143);
        const c = i ? pink : gold;
        oval(p, c, 0, 0.199, 0, 0.084, 0.097, 0.081);
        for (const s of sides) oval(p, c, s * 0.042, 0.227, 0.036, 0.037, 0.081, 0.044).rotation.z = -s * 0.254;
      }
    },
  ],
  [
    'sign',
    '雛菊葉招牌',
    'prop',
    ['shellfront'],
    (a, g) => {
      const o = shell(a, g, [0.187, 0.454, -0.397], -0.8, -0.29);
      box(o, '#bf8757', 0.15, 0.01, 0, 0.465, 0.047, 0.044);
      ring(o, gold, 0.329, -0.028, 0, 0.039, 0.012);
      const sign = group(o, 0.329, -0.184, 0);
      oval(sign, mint, 0, 0, 0, 0.103, 0.142, 0.033).rotation.z = -0.43;
      add(sign, flower(0.06, cream, gold), 0, 0, 0.033);
    },
  ],
);
