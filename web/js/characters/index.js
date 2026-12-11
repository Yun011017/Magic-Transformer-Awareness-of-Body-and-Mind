// 所有可選的夥伴角色。要新增角色：在 CHARACTERS 加一筆設定即可。
//   paintHead / paintBody / paintHood / paintFace(n, C)：n 是球面上的方向（單位向量，x 右、y 上、z 朝前），回傳顏色
//   lines：角色在各狀態說的話（calm 平穩、alert 有變化、comfort 變化明顯、happy 開心、poke 被點、sleep 沒放手指）

import * as THREE from 'three';
import { Chibi } from './chibi.js';
import { ShellSpirit } from './shell.js';

const ax = Math.abs;

export const CHARACTERS = [
  {
    id: 'mochi', name: '麻糬', desc: '灰白貓', swatch: ['#f3e6d6', '#8f7a72'],
    colors: { head: '#f5ebdf', patch: '#8f7b73', body: '#f3e7d8', tail: '#8f7b73', ear: '#8f7b73', toe: '#d8c6b4' },
    whisker: '#6a5850',
    paintHead: (n, C) => (n.y > -0.02 && !(n.z > 0.15 && n.y < 0.55 - 1.5 * ax(n.x)) ? C.patch : C.head),
    paintBody: (n, C) => C.body,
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
    id: 'coal', name: '煤球', desc: '綠眼黑貓', swatch: ['#2d2b30', '#a6e03a'], eye: 'green',
    colors: { head: '#2f2d33', body: '#2f2d33', tail: '#2f2d33', ear: '#2f2d33', earIn: '#f0a3b4', ink: '#8d8794', toe: '#1d1b20', ribbon: '#a6e03a' },
    whisker: '#55525a', blush: false,
    paintHead: (n, C) => C.head,
    paintBody: (n, C) => C.body,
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
    id: 'berry', name: '莓莓', desc: '草莓裝貓', swatch: ['#e8524a', '#5fb84a'], hood: 'strawberry', collar: 'petals',
    colors: { hood: '#e65650', seed: '#f2c870', leaf: '#62b84c', face: '#f7ebdf', body: '#f5e9dc', tail: '#f5e9dc', collar: '#e65650', earIn: '#f6c9c4', toe: '#dccab8' },
    paintHood: (n, C) => C.hood,
    paintFace: (n, C) => C.face,
    paintBody: (n, C) => C.body,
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
    id: 'melon', name: '瓜瓜', desc: '哈密瓜裝貓', swatch: ['#8cc84b', '#f0a54a'], hood: 'melon', collar: 'petals',
    colors: { hood: '#8dc64f', net: '#c9e58e', stem: '#5f9e3c', face: '#f7ebdf', patch: '#f0a54a', body: '#f5e9dc', tail: '#f5e9dc', collar: '#79bd45', toe: '#dccab8' },
    paintHood: (n, C) => {
      const lon = Math.atan2(n.x, n.z), lat = Math.asin(n.y);
      return ax(Math.sin(lon * 4 + lat * 3)) < 0.1 || ax(Math.sin(lat * 6 - lon * 2.2)) < 0.1 ? C.net : C.hood;
    },
    paintFace: (n, C) => (n.x > 0.12 && n.y > 0.05 ? C.patch : C.face),
    paintBody: (n, C) => (n.x > 0.5 && n.y > -0.35 && n.z < 0.55 ? C.patch : C.body),
    extras: (face, F, mat, patch) => {
      // 額頭的小斑點
      face.add(patch(F, -0.1, 0.17, new THREE_SPHERE(0.035), mat('#d9b9a0'), [1, 0.8, 0.3], 0.002));
    },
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
    id: 'shiba', name: '豆柴', desc: '柴犬', swatch: ['#eaa64e', '#f6ead8'], tail: 'curl', tongue: true, nose: '#1d1418',
    colors: { head: '#eba650', cream: '#f8eedf', body: '#eba650', hip: '#eba650', arm: '#f6ead8', paw: '#f8eedf', tail: '#eba650', tailIn: '#f6ead8', ear: '#eba650', earIn: '#f4b2b2', ribbon: '#e65650', toe: '#dccab8' },
    whisker: '#d38f38',
    paintHead: (n, C) => (n.z > 0 && n.y < -0.08 + 0.35 * ax(n.x) ? C.cream : C.head),
    paintBody: (n, C) => (n.z > 0.3 && ax(n.x) < 0.5 ? C.cream : C.body),
    extras: (face, F, mat, patch) => {
      // 柴犬的麻呂眉
      const m = mat('#f8eedf');
      for (const sx of [-1, 1]) face.add(patch(F, 0.13 * sx, 0.17, new THREE_SPHERE(0.04), m, [1.1, 0.8, 0.5], 0.005));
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
    id: 'taro', name: '芋圓', desc: '紫色貓', swatch: ['#b9a2df', '#f5ebdf'],
    colors: { head: '#bba5e0', mask: '#f6ecdf', body: '#bba5e0', tail: '#ad95d6', ear: '#bba5e0', paw: '#efe6f5', ribbon: '#ffd36e', toe: '#cdbfe0' },
    whisker: '#9d86c9',
    paintHead: (n, C) => (n.z > 0.2 && (n.y < 0.38 - 1.6 * ax(n.x) || n.y < -0.05) ? C.mask : C.head),
    paintBody: (n, C) => (n.z > 0.2 && ax(n.x) * 1.4 + ax(n.y - 0.15) < 0.32 ? C.mask : C.body),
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

function THREE_SPHERE(r) { return new THREE.SphereGeometry(r, 16, 12); }

export function createCharacter(id) {
  const spec = CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
  return spec.kind === 'shell' ? new ShellSpirit(spec) : new Chibi(spec);
}

// 背景：圖片放在 web/bg/，light 是配合背景的燈光
export const BACKGROUNDS = [
  { id: 'room', name: '午後暖光小屋', image: 'bg/room.jpg', light: { sky: '#fff1e0', ground: '#d9a77c', hemi: 1.5, key: '#fff4e6', keyI: 1.7 }, floor: false, spark: 'normal' },
  { id: 'night', name: '夢幻星夜', image: 'bg/night.jpg', light: { sky: '#d8ccff', ground: '#6a55a8', hemi: 1.35, key: '#fff2dc', keyI: 1.5 }, floor: false, spark: 'add' },
  { id: 'magic', name: '魔法星空', image: null, light: { sky: '#cfc6ff', ground: '#2a1840', hemi: 1.1, key: '#ffffff', keyI: 1.6 }, floor: true, spark: 'add' },
];
