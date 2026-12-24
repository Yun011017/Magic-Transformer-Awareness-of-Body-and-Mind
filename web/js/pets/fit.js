// 角色適配資料：每隻角色的掛載位置（相對於臉所在那層的表面球心 C），
// 以及需要掛在會動部位上的配件（角、觸角、翅膀、腳、尾巴、螺殼…）該放在哪裡。
// 配件的 build(a) 會讀 a.fit；沒有對應部位的角色，配件會改用替代的掛法（頭箍、側掛支架、下方懸掛…）。
//
// 高度 y 都是相對於表面球心 C 的位置（單位與角色相同，身高約 1）。

import * as THREE from 'three';

const PI = Math.PI;

// 一側一個的成對部位。pos/rot 是在該部位區域座標裡的位置與旋轉；sx 會自動帶入（左 -1、右 +1）
const pair = (L, R, fn) => [fn(-1, L), fn(1, R)];

export const FIT = {
  beibei: {
    helmet: { back: true, rho: 0.6, dy: 0.06 }, // 耳朵短，整個包在泡泡裡
    crown: { y: 0.2, tilt: -0.05 },
    nightcap: { rear: 0.72 }, // 上蓋緊貼在頭後面，睡帽後緣要收進來
    neck: { y: -0.15 },
    waist: { y: -0.25 },
    side: { y: -0.12 },
    alias: { brow: 'crown' }, // 額頭有寶石
    // 圓錐耳朵：角套、線軸套在耳朵根部
    pairTop: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0, 0.07, 0], rot: [0, 0, 0], scale: 1.05 })),
    clips: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0.07 * sx, 0.1, 0], rot: [0, 0, 0.4 * sx], scale: 0.6 })),
    above: { y: 0.3, z: -0.2 },
    // 扇貝：珍珠花苞燈夾在右前方的殼緣，露珠垂飾掛在殼的正前緣
    lamp: { part: 'shell_bottom', pos: [0.45, 0.19, 0.74], rot: [0.35, 0.3, 0], scale: 1.05 },
    lantern: { part: 'shell_bottom', pos: [-0.42, 0.21, 0.79], rot: [0.1, -0.45, 0], scale: 1.05 },
    skirt: { y: -0.16, flare: 0.5 }, // 身體下緣坐在貝殼裡：花瓣往外翻開，不卡住殼緣
    trim: { part: 'shell_bottom', pos: [0, 0.17, 0.965], rot: [0, 0, 0], scale: 1 },
  },
  rabbit: {
    helmet: { rho: 0.6, dy: 0.04, open: 0.5, ports: [{ part: 'ear_L', r: 0.08 }, { part: 'ear_R', r: 0.08 }] },
    crown: { y: 0.27, tilt: -0.04 },
    brow: { y: 0.3 },
    neck: { y: -0.19, tilt: 0.02 },
    waist: { y: -0.27 },
    back: { y: 0.02 },
    side: { y: -0.16 },
    alias: { brow: 'crown' }, // 額頭有月眠兔的水晶，額飾改戴在頭頂那一圈
    // 耳朵：量尺夾夾在耳朵下半段
    clips: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0.376 * sx, -0.318, 0], rot: [0, 0, 0.78 * sx], scale: 0.9 })),
    feet: pair('paw_L', 'paw_R', (sx, part) => ({ part, pos: [0, -0.03, 0.01], rot: [0, 0, 0], scale: 0.85 })),
    bagUnder: ['moon'], // 側背的包包掛在月亮外面，不會陷進月亮裡
    // 月亮擋在身體兩側：側邊的掛飾掛在月亮正面
    shellSide: { part: 'moon', pos: [0.37, -0.14, 0.14], rot: [0, -PI / 2, 0], scale: 0.9 },
    lantern: { part: 'moon', pos: [-0.37, -0.2, 0.16], rot: [0, -0.2, 0] },
    clamp: { part: 'moon', pos: [0.476, -0.205, 0], rot: [0, 0, Math.atan2(-0.205, 0.476)] },
    above: { y: 0.24, z: -0.2 },
  },
  axolotl: {
    helmet: { rho: 0.62, dy: 0.03, open: 0.48, ports: [{ part: 'gill_L1', r: 0.075 }, { part: 'gill_L2', r: 0.075 }, { part: 'gill_L3', r: 0.075 }, { part: 'gill_R1', r: 0.075 }, { part: 'gill_R2', r: 0.075 }, { part: 'gill_R3', r: 0.075 }] },
    crown: { y: 0.3 },
    neck: { y: -0.33, tilt: 0.02 },
    waist: { y: -0.17 },
    back: { y: 0.0 },
    side: { y: -0.18 },
    // 鰓：量尺夾夾在中間那對鰓；螺旋吸管夾夾在右上方的鰓
    clips: pair('gill_L2', 'gill_R2', (sx, part) => ({ part, pos: [0.21 * sx, 0, 0.05], rot: [0, 0, sx > 0 ? 0 : PI], scale: 1 })),
    straw: { part: 'gill_R1', pos: [0.17, 0, 0], rot: [0, 0, -0.55] },
    feet: pair('leg_FL', 'leg_FR', (sx, part) => ({ part, pos: [0, -0.02, 0], scale: 0.95, comp: true })),
    tail: { mount: 'tail', axis: 'z', scale: 1.15 },
    above: { y: 0.24, z: -0.25 },
  },
  dragon: {
    helmet: { ports: [{ part: 'horn_L', r: 0.07 }, { part: 'horn_R', r: 0.07 }, { part: 'wing_L', r: 0.1, oval: 1.6 }, { part: 'wing_R', r: 0.1, oval: 1.6 }] },
    crown: { y: 0.41 },
    nightcap: { lift: 0.042, clear: 0.05 }, // 睡帽稍微大一點，蓋過頭頂的背棘
    neck: { y: -0.1, tilt: -0.07, lift: 0.03 },
    waist: { y: -0.27 },
    back: { y: -0.1 },
    side: { y: -0.2, phiFront: 1.05, phiBack: 1.8 },
    under: ['belly'],
    wings: true,
    // 兩根短角：角套套在角的根部，角尖從爆米花裡冒出來
    pairTop: pair('horn_L', 'horn_R', (sx, part) => ({ part, pos: [0, -0.06, 0], rot: [0, 0, 0], scale: 1 })),
    clips: pair('wing_L', 'wing_R', (sx, part) => ({ part, child: 0, pos: [0.4, -0.04, 0.0], rot: [0, 0, 0], scale: 0.62 })),
    feet: pair('foot_L', 'foot_R', (sx, part) => ({ part, pos: [0, -0.01, 0], scale: 1 })),
    tail: { mount: 'tail', axis: 'z', scale: 1.1 },
    above: { y: 0.05, z: -0.34, back: true },
  },
  jelly: {
    helmet: { rho: 0.7, dy: 0.05, open: 0.35 },
    crown: { y: 0.46 },
    // 頸部飾品戴在傘緣，腰部飾品戴在傘緣下的荷葉邊外圈，兩圈分開才不會擠在一起
    neck: { y: 0.07, tilt: 0.035, lift: 0.025 },
    waist: { y: -0.02, tilt: 0.03, lift: 0.075 },
    back: { y: 0.2 },
    side: { y: 0.1 },
    below: { y: -0.15 },
    cape: { y: 0.13, tilt: 0.16, flare: 0.05 }, // 短披風的領圈貼著傘頂，布料往下蓋過傘緣的波浪邊
    clips: pair('tentacle_1', 'tentacle_5', (sx, part) => ({ part, pos: [0, -0.33, 0.045], rot: [0, 0, PI / 2], scale: 0.95 })),
    feet: pair('tentacle_2', 'tentacle_4', (sx, part) => ({ part, pos: [0, -0.56, 0], scale: 0.8 })),
    mic: { part: 'tentacle_5', pos: [0, -0.24, 0] },
    above: { y: 0.3, z: -0.25 },
  },
  sprout: {
    helmet: { rho: 0.82, dy: 0.12, open: 0.45, ports: [{ part: 'leaf_L', r: 0.09 }, { part: 'leaf_R', r: 0.09 }] },
    crown: { y: 0.4 },
    nightcap: { starFront: true },
    neck: { y: -0.045, lift: 0.022, pend: 0.62 },
    waist: { y: -0.25 },
    chest: { lift: 0.075 },
    under: ['collar'], // 短披風蓋在葉領外面
    back: { y: 0.0 },
    side: { y: -0.2, phiBack: 2.0 },
    clips: pair('leaf_L', 'leaf_R', (sx, part) => ({ part, pos: [0.02 * sx, 0.42, 0.045], rot: [0, 0.65 * sx, PI / 2], scale: 1 })),
    feet: pair('root_L', 'root_R', (sx, part) => ({ part, pos: [0, 0.03, 0], rot: [PI, 0, 0], scale: 0.85 })),
    above: { y: 0.3, z: -0.28 },
  },
  moth: {
    helmet: { ports: [{ part: 'antenna_L', r: 0.06 }, { part: 'antenna_R', r: 0.06 }, { part: 'wing_UL', r: 0.1, oval: 1.6 }, { part: 'wing_UR', r: 0.1, oval: 1.6 }, { part: 'wing_LL', r: 0.1, oval: 1.6 }, { part: 'wing_LR', r: 0.1, oval: 1.6 }] },
    crown: { y: 0.3 },
    neck: { y: -0.19, tilt: 0.03 },
    waist: { y: -0.29 },
    back: { y: -0.05 },
    side: { y: -0.2 },
    wings: true,
    pairTop: pair('antenna_L', 'antenna_R', (sx, part) => ({ part, pos: [0.012 * sx, 0.1, 0], rot: [0, 0, -0.12 * sx], scale: 0.75 })),
    clips: pair('wing_LL', 'wing_LR', (sx, part) => ({ part, child: 0, pos: [0.43, 0, 0], rot: [0, 0, 0], scale: 0.85 })),
    above: { y: 0.3, z: -0.22 },
  },
  ray: {
    helmet: { rho: 0.98, dy: -0.05, open: 0.45 }, // 雙翼和身體連成一片，整隻包在泡泡裡，尾巴從下面伸出來
    crown: { y: 0.3, lift: 0.03 },
    brow: { y: 0.3 },
    neck: { y: -0.1 },
    waist: { y: -0.2 },
    back: { y: 0.04 },
    side: { y: -0.12, phi: 0.95 },
    // 短披風：領圈從下巴斜斜繞過肚子一圈（雙翼下面），整圈貼著身體
    cape: { y: (t) => -0.255 + 0.065 * Math.cos(t) - 0.03 * (1 - Math.cos(2 * t)), tilt: 0, flare: 0.03, h: 0.17, spans: [[0.45, PI * 2 - 0.45]] },
    wings: true,
    clips: pair('fin_L', 'fin_R', (sx, part) => ({ part, pos: [0.45 * sx, 0.05, 0.06], rot: [0, 0, 0], scale: 0.95 })),
    tail: { mount: 'tail', axis: 'y', scale: 0.8 },
    above: { y: 0.3, z: -0.12, back: true },
  },
  snail: {
    helmet: { back: true, ports: [{ part: 'antenna_L', r: 0.06 }, { part: 'antenna_R', r: 0.06 }] },
    crown: { y: 0.2 },
    neck: { y: -0.16 },
    waist: { y: -0.22 },
    back: { y: 0.0 },
    side: { y: -0.2 },
    pairTop: pair('antenna_L', 'antenna_R', (sx, part) => ({ part, pos: [0.02 * sx, 0.1, 0], rot: [0, 0, -0.2 * sx], scale: 0.8 })),
    // 螺殼：殼底兩側的量尺夾、殼頂的遮棚與星盤、殼後面的烤箱門
    clips: pair('shell', 'shell', (sx, part) => ({ part, pos: [0.3 * sx, -0.33, 0.25], rot: [0.6, 0, 0], scale: 0.8 })),
    feet: pair('foot', 'foot', (sx, part) => ({ part, pos: [0.15 * sx, -0.06, 0.5], scale: 0.9, comp: true })),
    shellTop: { part: 'shell', pos: [0, 0.49, 0] },
    shellBack: { part: 'shell', pos: [0, -0.02, -0.5], rot: [0, PI, 0] },
    shellSide: { part: 'shell', pos: [0.4, -0.14, 0.12] },
    trimBack: { part: 'shell', pos: [0, -0.12, -0.5], rot: [0, PI, 0] },
    // 尾端露在殼的後下方：尾部配件套在腳的尾端，不會埋進殼裡
    tailEnd: { part: 'foot', pos: [0, 0.06, -0.68], rot: [0, PI, 0], scale: 0.85, comp: true },
  },
};

// 沒寫在 FIT 裡的值，依五官位置推算
export function fitFor(a) {
  const R = a.R;
  const faceBottom = Math.min(a.eyeY - a.eyeR * 1.9, (a.blushY ?? a.eyeY - 0.1) - (a.blushR ?? 0.06) * 1.1);
  const F = FIT[a.pet] || {};
  const d = {
    crown: { y: 0.74 * R.y, tilt: -0.03, lift: 0.022 },
    brow: { y: a.eyeY + a.eyeR * 2.4 },
    neck: { y: faceBottom - 0.05, tilt: 0.02, lift: 0.018, pend: 0 },
    waist: { y: faceBottom - 0.17, tilt: 0, lift: 0.025 },
    chest: { lift: 0.022 },
    back: { y: 0 },
    side: { y: -0.3 * R.y, phi: 1.45, phiFront: 1.05, phiBack: 1.85 },
    below: { y: -R.y },
    above: { y: 0.6 * R.y, z: -0.3 * R.z },
    alias: {},
  };
  const out = { ...d, ...F };
  for (const k of Object.keys(d)) if (typeof d[k] === 'object' && F[k]) out[k] = { ...d[k], ...F[k] };
  return out;
}

// 角色錨點＋適配資料（給配件 build 用）
export function anchorFor(pet) {
  const a = { ...pet.anchor };
  a.fit = fitFor(a);
  if (pet.refit) a.refit = (obj) => pet.refit(obj);
  if (pet.place) a.place = (p) => pet.place(p);
  if (pet.girth) a.girth = (t, y) => pet.girth(t, y);
  if (pet.wing) a.wing = (x) => pet.wing(x);
  // 角色在「臉那一層」座標裡的最高點（遮棚、集雨傘要架在角、葉子、觸角的上面）
  pet.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pet.root, true);
  const m = new THREE.Vector3();
  pet.mounts.body.getWorldPosition(m);
  a.top = box.max.y - m.y;
  a.bottom = box.min.y - m.y;
  return a;
}

// 建立一件配件；外形和配件版型不同的角色（浮光魟）再移到實際外形上
export function buildItem(def, a) {
  const obj = def.build(a);
  if (!a.refit) return obj;
  const out = a.refit(obj);
  out.traverse((o) => o.userData.reshape?.()); // 移過去之後需要重新整形的零件（睡帽帽身）
  return out;
}

// 縮圖用的中性錨點：一顆球，沒有任何部位，配件會用替代掛法呈現
export function neutralAnchor(Surface) {
  const C = new THREE.Vector3(0, 0, 0), R = new THREE.Vector3(0.4, 0.4, 0.38);
  const a = { surf: new Surface(C, R), C, R, eyeX: 0.15, eyeY: 0.08, eyeR: 0.075, blushY: -0.03, blushR: 0.06, parts: null, mounts: null, pet: null, top: 0.4, bottom: -0.4 };
  a.fit = fitFor(a);
  return a;
}
