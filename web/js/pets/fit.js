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
    // 第三批幻想服飾
    garb: { top: -0.1, bottom: -0.3 },
    foam: { x: 0.74, y: 0.5 },
    trail: { part: 'shell_bottom', pos: [0.63, 0.14, 0.56], rot: [0, 0.85, 0] },
    rings: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0, 0.03, 0], r: 0.078 })),
    wrap: { part: 'ear_R', child: 0, pos: [0, -0.05, 0], rx: 0.082, rz: 0.082, h: 0.05 },
    helmet: { back: true, rho: 0.6, dy: 0.06 }, // 耳朵短，整個包在泡泡裡
    crown: { y: 0.2, tilt: -0.05 },
    neck: { y: -0.15 },
    waist: { y: -0.25 },
    side: { y: -0.12 },
    alias: { brow: 'crown' }, // 額頭有寶石
    // 圓錐耳朵：角套、線軸套在耳朵根部
    pairTop: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0, 0.02, 0], rot: [0, 0, 0], scale: 0.85 })),
    clips: pair('ear_L', 'ear_R', (sx, part) => ({ part, pos: [0.07 * sx, 0.1, 0], rot: [0, 0, 0.4 * sx], scale: 0.6 })),
    above: { y: 0.3, z: -0.2 },
    // 扇貝：珍珠花苞燈夾在右前方的殼緣，露珠垂飾掛在殼的正前緣
    lamp: { part: 'shell_bottom', pos: [0.45, 0.19, 0.74], rot: [0.35, 0.3, 0], scale: 1.05 },
    lantern: { part: 'shell_bottom', pos: [-0.42, 0.21, 0.79], rot: [0.1, -0.45, 0], scale: 1.05 },
    skirt: { y: -0.16, flare: 0.5 }, // 身體下緣坐在貝殼裡：花瓣往外翻開，不卡住殼緣
    trim: { part: 'shell_bottom', pos: [0, 0.17, 0.965], rot: [0, 0, 0], scale: 1 },
  },
  rabbit: {
    // 第三批幻想服飾
    garb: { top: -0.13, bottom: -0.31 },
    wrap: { part: 'ear_R', child: 0, pos: [0, -0.13, 0], rx: 0.125, rz: 0.068, h: 0.09 },
    rings: pair('ear_L', 'ear_R', (sx, part) => ({ part, child: 0, pos: [0, 0.2, 0], rx: 0.1, rz: 0.055 })),
    seat: { part: 'moon' },
    cuffs: pair('paw_L', 'paw_R', (sx, part) => ({ part, pos: [0, 0.01, 0], r: 0.085 })),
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
    clamp: { part: 'moon', pos: [0.476, -0.205, 0], rot: [0, 0, Math.atan2(-0.205, 0.476)] },
    above: { y: 0.24, z: -0.2 },
  },
  axolotl: {
    // 第三批幻想服飾
    garb: { top: -0.04, bottom: -0.39, vdip: 0.22 },
    sash: { y: -0.17, tilt: -0.07 },
    bows: { x: 0.8, y: 0.3 },
    wrap: { part: 'gill_R2', child: 0, pos: [-0.07, 0, 0], rot: [0, 0, Math.PI / 2], rx: 0.062, rz: 0.08, h: 0.05 },
    rings: pair('gill_L1', 'gill_R1', (sx, part) => ({ part, child: 0, pos: [-0.075 * sx, 0, 0], rot: [0, 0, Math.PI / 2], rx: 0.058, rz: 0.078 })),
    cuffs: pair('leg_FL', 'leg_FR', (sx, part) => ({ part, pos: [0, 0.02, 0], r: 0.09, comp: true })),
    helmet: { rho: 0.62, dy: 0.03, open: 0.48, ports: [{ part: 'gill_L1', r: 0.075 }, { part: 'gill_L2', r: 0.075 }, { part: 'gill_L3', r: 0.075 }, { part: 'gill_R1', r: 0.075 }, { part: 'gill_R2', r: 0.075 }, { part: 'gill_R3', r: 0.075 }] },
    crown: { y: 0.3 },
    neck: { y: -0.33, tilt: 0.02 },
    waist: { y: -0.17 },
    back: { y: 0.0 },
    side: { y: -0.18 },
    // 鰓：量尺夾夾在中間那對鰓；螺旋吸管夾夾在右上方的鰓
    clips: pair('gill_L2', 'gill_R2', (sx, part) => ({ part, pos: [0.21 * sx, 0, 0], rot: [0, 0, sx > 0 ? 0 : PI], scale: 0.85 })),
    straw: { part: 'gill_R1', pos: [0.17, 0, 0], rot: [0, 0, -0.55] },
    feet: pair('leg_FL', 'leg_FR', (sx, part) => ({ part, pos: [0, -0.02, 0], scale: 0.95, comp: true })),
    tail: { mount: 'tail', axis: 'z', scale: 1.15 },
    above: { y: 0.24, z: -0.25 },
  },
  dragon: {
    // 第三批幻想服飾
    garb: { top: -0.03, bottom: -0.38 },
    rings: pair('horn_L', 'horn_R', (sx, part) => ({ part, pos: [0, -0.085, 0], r: 0.068 })),
    wrap: { part: 'horn_R', pos: [0, -0.03, 0], rx: 0.055, rz: 0.055, h: 0.05 },
    cuffs: pair('foot_L', 'foot_R', (sx, part) => ({ part, pos: [0, 0.02, 0], r: 0.088 })),
    charms: pair('wing_L', 'wing_R', (sx, part) => ({ part, pos: [0.3 * sx, -0.1, 0.02], scale: 0.7 })),
    sleeves: pair('wing_L', 'wing_R', (sx, part) => ({ part, pos: [0.07 * sx, 0.015, 0], axis: 'x', rx: 0.095, rz: 0.045, len: 0.08 })),
    helmet: { ports: [{ part: 'horn_L', r: 0.07 }, { part: 'horn_R', r: 0.07 }, { part: 'wing_L', r: 0.1, oval: 1.6 }, { part: 'wing_R', r: 0.1, oval: 1.6 }] },
    crown: { y: 0.41 },
    neck: { y: -0.1, tilt: -0.07, lift: 0.03 },
    waist: { y: -0.27 },
    back: { y: -0.1 },
    side: { y: -0.2, phiFront: 1.05, phiBack: 1.8 },
    wings: true,
    // 兩根短角：角套套在角的根部，角尖從爆米花裡冒出來
    pairTop: pair('horn_L', 'horn_R', (sx, part) => ({ part, pos: [0, -0.06, 0], rot: [0, 0, 0], scale: 1 })),
    clips: pair('wing_L', 'wing_R', (sx, part) => ({ part, child: 0, pos: [0.4, -0.04, 0.0], rot: [0, 0, 0], scale: 0.62 })),
    feet: pair('foot_L', 'foot_R', (sx, part) => ({ part, pos: [0, -0.01, 0], scale: 1 })),
    tail: { mount: 'tail', axis: 'z', scale: 1.1 },
    above: { y: 0.05, z: -0.34, back: true },
  },
  jelly: {
    // 第三批幻想服飾：衣服圍在傘體下半、蓋過傘緣
    garb: { top: 0.2, bottom: -0.05, swell: 0.11, vdip: 0 },
    sash: { y: -0.02 },
    hood: { veil: true, top: 0.5, arch: 0.38, hem: -0.14, hemLift: 0.13, open: 1.3 },
    cuffs: pair('tentacle_1', 'tentacle_5', (sx, part) => ({ part, pos: [0, -0.3, 0], r: 0.07 })),
    wrap: { part: 'tentacle_5', pos: [0, -0.2, 0], rx: 0.07, rz: 0.07, h: 0.06 },
    helmet: { rho: 0.7, dy: 0.05, open: 0.35 },
    crown: { y: 0.46 },
    // 頸部飾品戴在傘緣，腰部飾品戴在傘緣下的荷葉邊外圈，兩圈分開才不會擠在一起
    neck: { y: 0.07, tilt: 0.035, lift: 0.025 },
    waist: { y: -0.02, tilt: 0.03, lift: 0.075 },
    back: { y: 0.2 },
    side: { y: 0.1 },
    below: { y: -0.15 },
    clips: pair('tentacle_1', 'tentacle_5', (sx, part) => ({ part, pos: [0, -0.33, 0], rot: [0, 0, PI / 2], scale: 0.8 })),
    feet: pair('tentacle_2', 'tentacle_4', (sx, part) => ({ part, pos: [0, -0.56, 0], scale: 0.8 })),
    mic: { part: 'tentacle_5', pos: [0, -0.24, 0] },
    above: { y: 0.3, z: -0.25 },
  },
  sprout: {
    // 第三批幻想服飾
    garb: { top: -0.2, bottom: -0.43 },
    sash: { y: -0.29, tilt: 0.03 },
    rings: pair('leaf_L', 'leaf_R', (sx, part) => ({ part, child: 0, pos: [0, -0.17, 0], rx: 0.15, rz: 0.055 })),
    wrap: { part: 'leaf_R', child: 0, pos: [0, -0.08, 0], rx: 0.175, rz: 0.058, h: 0.07 },
    cuffs: pair('root_L', 'root_R', (sx, part) => ({ part, pos: [0, -0.04, 0], r: 0.052 })),
    helmet: { rho: 0.82, dy: 0.12, open: 0.45, ports: [{ part: 'leaf_L', r: 0.09 }, { part: 'leaf_R', r: 0.09 }] },
    crown: { y: 0.4 },
    neck: { y: -0.045, lift: 0.022, pend: 0.62 },
    waist: { y: -0.25 },
    chest: { lift: 0.075 },
    back: { y: 0.0 },
    side: { y: -0.2, phiBack: 2.0 },
    clips: pair('leaf_L', 'leaf_R', (sx, part) => ({ part, pos: [0, 0.46, 0], rot: [0, 0.65 * sx, PI / 2], scale: 0.85 })),
    feet: pair('root_L', 'root_R', (sx, part) => ({ part, pos: [0, 0.03, 0], rot: [PI, 0, 0], scale: 0.85 })),
    above: { y: 0.3, z: -0.28 },
  },
  moth: {
    // 第三批幻想服飾（衣服背面留開口給四片翅膀）
    garb: { top: -0.1, bottom: -0.38 },
    rings: pair('antenna_L', 'antenna_R', (sx, part) => ({ part, pos: [0.012 * sx, 0.1, 0], rot: [0, 0, -0.12 * sx], r: 0.032 })),
    wrap: { part: 'antenna_R', pos: [0.012, 0.1, 0], rot: [0, 0, -0.12], rx: 0.034, rz: 0.034, h: 0.05 },
    charms: pair('wing_LL', 'wing_LR', (sx, part) => ({ part, child: 0, pos: [0.4, -0.1, 0.02], rot: [0, 0, 0.62], scale: 0.9 })),
    sleeves: pair('wing_UL', 'wing_UR', (sx, part) => ({ part, child: 0, pos: [0.1, 0, 0], axis: 'x', rx: 0.165, rz: 0.06, len: 0.1 })),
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
    // 寬扁菱形身體（半寬 0.31、上半高 0.285、正面厚 0.1），雙鰭根部在身體側面內側
    helmet: { ports: [{ part: 'fin_L', r: 0.16, oval: 1.9 }, { part: 'fin_R', r: 0.16, oval: 1.9 }] },
    crown: { y: 0.2, lift: 0.03 },
    brow: { y: 0.18 },
    neck: { y: -0.08 },
    waist: { y: -0.16 },
    back: { y: 0.02 },
    side: { y: -0.04, phi: 0.95 },
    below: { y: -0.27 },
    wings: true,
    clips: pair('fin_L', 'fin_R', (sx, part) => ({ part, child: 0, pos: [0.4, 0.03, 0], rot: [0, 0, 0], scale: 0.8 })),
    tail: { mount: 'tail', axis: 'y', scale: 0.7 },
    above: { y: 0.1, z: -0.2, back: true },
    garb: { top: -0.03, bottom: -0.235 },
    hood: { tunic: true, top: 0.284, arch: 0.27, hem: -0.07, hemLift: 0.02, open: 1.35 },
    sleeves: pair('fin_L', 'fin_R', (sx, part) => ({ part, pos: [0.13 * sx, 0.02, 0], axis: 'x', rx: 0.19, rz: 0.075, len: 0.12 })),
    charms: pair('fin_L', 'fin_R', (sx, part) => ({ part, pos: [0.46 * sx, -0.045, 0], scale: 0.85 })),
    wrap: { part: 'fin_R', pos: [0.3, 0.035, 0], axis: 'x', rx: 0.14, rz: 0.055, h: 0.07 },
  },
  snail: {
    // 第三批幻想服飾（頭部座標）
    garb: { top: -0.14, bottom: -0.33, swell: 0.04 },
    collar: { top: -0.17, bottom: -0.34, flare: 0.09 },
    rings: pair('antenna_L', 'antenna_R', (sx, part) => ({ part, pos: [0.026 * sx, 0.12, 0], rot: [0, 0, -0.2 * sx], r: 0.04 })),
    wrap: { part: 'antenna_R', pos: [0.026, 0.12, 0], rot: [0, 0, -0.2], rx: 0.042, rz: 0.042, h: 0.05 },
    shellwrap: { part: 'shell', r: 0.5, half: 0.33 },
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
  // 角色在「臉那一層」座標裡的最高點（遮棚、集雨傘要架在角、葉子、觸角的上面）
  pet.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pet.root, true);
  const m = new THREE.Vector3();
  pet.mounts.body.getWorldPosition(m);
  a.top = box.max.y - m.y;
  a.bottom = box.min.y - m.y;
  return a;
}

// 縮圖用的中性錨點：一顆球，沒有任何部位，配件會用替代掛法呈現
export function neutralAnchor(Surface) {
  const C = new THREE.Vector3(0, 0, 0), R = new THREE.Vector3(0.4, 0.4, 0.38);
  const a = { surf: new Surface(C, R), C, R, eyeX: 0.15, eyeY: 0.08, eyeR: 0.075, blushY: -0.03, blushR: 0.06, parts: null, mounts: null, pet: null, top: 0.4, bottom: -0.4 };
  a.fit = fitFor(a);
  return a;
}
