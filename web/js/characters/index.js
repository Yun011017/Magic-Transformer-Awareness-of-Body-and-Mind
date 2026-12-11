// 所有可選的夥伴角色。要新增角色：在 CHARACTERS 加一筆設定即可。
//   paint(n, C)：n 是身體圓球上的方向（單位向量，x 右、y 上、z 朝前），回傳該處顏色，用來畫花紋
//   lines：角色在各狀態說的話（calm 平穩、alert 有變化、comfort 變化明顯、happy 開心、poke 被點、sleep 沒放手指）

import * as THREE from 'three';
import { Chibi } from './chibi.js';
import { ShellSpirit } from './shell.js';

const ax = Math.abs;
// 頭套角色的臉（橢圓開口）
const FACE = { rx: 0.6, ry: 0.48, cy: 0.04 };
const isFace = (n, pad = 0) => n.z > 0 && (n.x / (FACE.rx + pad)) ** 2 + ((n.y - FACE.cy) / (FACE.ry + pad)) ** 2 < 1;
const sphere = (r) => new THREE.SphereGeometry(r, 16, 12);

export const CHARACTERS = [
  {
    id: 'mochi', name: '麻糬', desc: '灰白貓', swatch: ['#fbf3ea', '#9a857d'],
    colors: { base: '#fdf6ee', patch: '#a8938a', tail: '#a8938a', ear: '#a8938a' },
    whisker: '#8a7670',
    paint: (n, C) => (n.y > 0.22 - 0.2 * ax(n.x) && !(n.z > 0.1 && n.y < 0.7 - 1.25 * ax(n.x)) ? C.patch : C.base),
    lines: {
      calm: ['你的訊號很平穩，我也跟著放鬆了～', '呼嚕嚕…這樣的節奏剛剛好', '我們就這樣安安靜靜待一下吧'],
      alert: ['咦？我感覺到你的訊號在變化', '你的身體好像注意到了什麼', '我在這裡，一起觀察看看'],
      comfort: ['訊號變化好明顯，我陪你一起慢慢呼吸', '沒關係，先把注意力放回手指上', '吸氣…吐氣…我們一起'],
      happy: ['好開心！', '耶～我們完成了！'],
      poke: ['喵～摸摸頭好舒服', '你找我嗎？', '嘿嘿，被你發現了'],
      sleep: ['把手指放上感測區，我們來建立你的基準吧！'],
    },
  },
  {
    id: 'coal', name: '煤球', desc: '綠眼黑貓', swatch: ['#2e2c34', '#a8e23c'], eye: 'green', blush: false, glow: 0,
    colors: { base: '#34313b', earIn: '#f4a3be', ink: '#a69fb2' },
    whisker: '#6d6878',
    paint: (n, C) => C.base,
    lines: {
      calm: ['…（瞇眼）你的節奏很穩定', '安靜的感覺，我喜歡', '嗯，一切都很好'],
      alert: ['（耳朵動了一下）有變化喔', '我的綠眼睛看到了你的訊號在動', '別擔心，我盯著呢'],
      comfort: ['變化有點大，我把爪子放在胸口陪你', '跟著我，慢一點…再慢一點', '你做得很好，我們一起平復'],
      happy: ['喵！（難得的大笑）', '好吧，我承認我很開心'],
      poke: ['…再摸一下也可以', '喵？', '別一直戳啦（其實很喜歡）'],
      sleep: ['手指放上來，我才感覺得到你'],
    },
  },
  {
    id: 'berry', name: '莓莓', desc: '草莓裝貓', swatch: ['#ef5a5a', '#6cc24f'], hood: 'strawberry', face: FACE, isFace,
    colors: { base: '#fbf1e6', hood: '#ef5a5a', face: '#fbf1e6', seed: '#ffd27a', leaf: '#6cc24f', collar: '#ef5a5a', ear: '#ef5a5a', earIn: '#ffc6c6' },
    paint: (n, C) => (isFace(n) ? C.face : n.y < -0.62 ? C.base : C.hood),
    lines: {
      calm: ['甜甜的平穩感～像草莓牛奶一樣', '你的心跳好溫柔', '莓莓也跟著放鬆了'],
      alert: ['哇，訊號在變化耶！', '有什麼讓你在意的事嗎？', '我的葉子都豎起來了'],
      comfort: ['變化好明顯，莓莓抱抱你', '我們一起數三下：一、二、三～', '慢慢來，不急喔'],
      happy: ['莓～好開心！', '一起跳起來！'],
      poke: ['被你戳到草莓帽了！', '要聞聞看香不香嗎？', '嘻嘻～'],
      sleep: ['手指放上來，讓莓莓認識你吧！'],
    },
  },
  {
    id: 'melon', name: '瓜瓜', desc: '哈密瓜裝貓', swatch: ['#93cc55', '#f5a94e'], hood: 'melon', ears: false, face: FACE, isFace,
    colors: { base: '#fbf1e6', hood: '#93cc55', net: '#d3ee9c', face: '#fbf1e6', patch: '#f5a94e', stem: '#5f9e3c', collar: '#7cc148' },
    paint: (n, C) => {
      if (isFace(n)) return n.x > 0.12 && n.y > 0.14 ? C.patch : C.face;
      if (n.y < -0.62) return n.x > 0.35 ? C.patch : C.base;
      const lon = Math.atan2(n.x, n.z), lat = Math.asin(n.y);
      return ax(Math.sin(lon * 4 + lat * 3)) < 0.09 || ax(Math.sin(lat * 6 - lon * 2.2)) < 0.09 ? C.net : C.hood;
    },
    extras: (face, F, mat, patch) => face.add(patch(F, -0.12, 0.2, sphere(0.03), mat('#e3c3a8'), [1.2, 0.8, 0.3], 0.004)),
    lines: {
      calm: ['夏天的午後，好舒服～', '瓜瓜跟你一樣平靜', '慢慢的，很好'],
      alert: ['咦，訊號有點不一樣了', '瓜瓜的瓜蒂感應到了！', '我們來看看發生什麼事'],
      comfort: ['變化有點大，瓜瓜陪你深呼吸', '把肩膀放鬆，像融化的冰淇淋', '我在你旁邊喔'],
      happy: ['瓜瓜好開心！', '甜度滿分！'],
      poke: ['不要敲我的瓜！（笑）', '熟了沒？還沒喔～', '嘿！'],
      sleep: ['把手指放上感測區，瓜瓜等你喔'],
    },
  },
  {
    id: 'shiba', name: '豆柴', desc: '柴犬', swatch: ['#f0ac55', '#fdf3e4'], tail: 'curl', tongue: true, nose: '#241a3a',
    colors: { base: '#f0ac55', cream: '#fdf3e4', foot: '#fdf3e4', tail: '#f0ac55', tailIn: '#fdf3e4', ear: '#f0ac55', earIn: '#ffc0c0' },
    whisker: '#d98f3a',
    paint: (n, C) => ((n.z > 0.25 && n.y < 0.02 + 0.28 * ax(n.x)) || (n.z > 0.1 && n.y < -0.4 && ax(n.x) < 0.5) ? C.cream : C.base),
    extras: (face, F, mat, patch) => {
      const m = mat('#fdf3e4');
      for (const sx of [-1, 1]) face.add(patch(F, 0.14 * sx, 0.24, sphere(0.04), m, [1.15, 0.8, 0.5], 0.006));
    },
    lines: {
      calm: ['汪～你的心跳很穩喔', '豆柴陪你一起放鬆', '尾巴慢慢搖～'],
      alert: ['汪！訊號在變化！', '豆柴的耳朵豎起來了', '有發現什麼嗎？'],
      comfort: ['變化好明顯，豆柴陪著你', '一起慢慢呼吸，汪', '沒事的，我在這裡守護你'],
      happy: ['汪汪！好開心！', '尾巴停不下來了！'],
      poke: ['汪！要玩嗎？', '再摸摸嘛～', '（搖尾巴）'],
      sleep: ['手指放上來，豆柴就醒了！'],
    },
  },
  {
    id: 'taro', name: '芋圓', desc: '紫色貓', swatch: ['#c3aee8', '#fbf3ea'],
    colors: { base: '#c3aee8', mask: '#fbf3ea', paw: '#f4eefb', foot: '#f4eefb', tail: '#b49ce0', ear: '#c3aee8' },
    whisker: '#9d86c9',
    paint: (n, C) => {
      if (n.z > 0.2 && n.y > -0.42 && (n.y < 0.42 - 1.5 * ax(n.x) || n.y < -0.02)) return C.mask;
      if (n.z > 0.3 && ax(n.x) * 1.3 + ax(n.y + 0.62) < 0.16) return C.mask;
      return C.base;
    },
    lines: {
      calm: ['軟綿綿的平穩感～', '芋圓也覺得很安心', '就這樣慢慢的'],
      alert: ['訊號在變化喔，芋圓注意到了', '咦？咦？', '我們一起看看寶石的顏色'],
      comfort: ['變化有點大，芋圓把手放在胸口陪你', '跟我一起，吸～吐～', '你不是一個人喔'],
      happy: ['芋圓好開心！', 'Q 彈 Q 彈跳起來！'],
      poke: ['被戳到軟軟的地方了！', '芋圓喜歡你～', '嘿嘿'],
      sleep: ['手指放上來，芋圓想認識你'],
    },
  },
  {
    id: 'shell', name: '貝貝', desc: '貝殼小精靈', swatch: ['#ffd9ec', '#6fe3d4'], kind: 'shell', defaultBg: 'magic',
    lines: {
      calm: ['你的訊號很平穩，我也跟著放鬆了～'],
      alert: ['我感覺到你的訊號在變化！'],
      comfort: ['哇！訊號變化好明顯，貝殼都打開了！'],
      happy: ['好開心！'],
      poke: ['貝殼被敲了一下！', '嗨～'],
      sleep: ['把手指放上感測區，我們來建立你的基準吧！'],
    },
  },
];


export function createCharacter(id) {
  const spec = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
  return spec.kind === 'shell' ? new ShellSpirit(spec) : new Chibi(spec);
}

// 背景：圖片放在 web/bg/，light 是配合背景的燈光
export const BACKGROUNDS = [
  { id: 'room', name: '午後暖光小屋', image: 'bg/room.jpg', light: { sky: '#fff1e0', ground: '#d9a77c', hemi: 1.5, key: '#fff4e6', keyI: 1.7 }, floor: false, spark: 'normal' },
  { id: 'forest', name: '薄荷晨光森林', image: 'bg/forest.jpg', light: { sky: '#f4fff2', ground: '#a8cf72', hemi: 1.5, key: '#fffbe8', keyI: 1.6 }, floor: false, spark: 'normal' },
  { id: 'night', name: '夢幻星夜', image: 'bg/night.jpg', light: { sky: '#d8ccff', ground: '#6a55a8', hemi: 1.35, key: '#fff2dc', keyI: 1.5 }, floor: false, spark: 'add' },
  { id: 'magic', name: '魔法星空', image: null, light: { sky: '#cfc6ff', ground: '#2a1840', hemi: 1.1, key: '#ffffff', keyI: 1.6 }, floor: true, spark: 'add' },
];
