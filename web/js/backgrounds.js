// 舞台背景圖（CSS 背景，3D 畫布透明疊在上面）。light：配合背景的燈光色調
// pet：這張背景是哪隻角色的專屬推薦（只是推薦，任何角色都可以選）
// solid：整片單色（沒有圖片）；light.shadow: false 不畫地上的陰影（陰影疊在純黑上會變成一塊灰紫）
export const BACKGROUNDS = [
  { id: 'room', name: '午後暖光小屋', image: 'bg/room.jpg', light: { sky: '#fff1e0', ground: '#d9a77c', hemi: 1.6, key: '#fff4e6', keyI: 1.5 } },
  { id: 'forest', name: '薄荷晨光森林', image: 'bg/forest.jpg', light: { sky: '#f4fff2', ground: '#a8cf72', hemi: 1.6, key: '#fffbe8', keyI: 1.5 } },
  { id: 'night', name: '夢幻星夜', image: 'bg/night.jpg', light: { sky: '#e4dcff', ground: '#8a78c0', hemi: 1.5, key: '#fff2dc', keyI: 1.4 } },
  { id: 'magic', pet: 'beibei', name: '魔法星空', image: null, light: { sky: '#e0d8ff', ground: '#6a5a9a', hemi: 1.5, key: '#ffffff', keyI: 1.5 } },
  // 純黑：AMOLED 的黑色像素不發光，同步到圓形螢幕最省電
  { id: 'black', name: '純黑', image: null, solid: '#000000', light: { sky: '#eeeaff', ground: '#6f6496', hemi: 1.5, key: '#ffffff', keyI: 1.5, shadow: false } },
  // 八款新角色專屬背景（魔法星空是貝貝的推薦背景）
  { id: 'moon_sea', pet: 'rabbit', name: '月光雲海', image: 'bg/moon_sea.jpg', light: { sky: '#ebe3ff', ground: '#a491d4', hemi: 1.55, key: '#fff3e2', keyI: 1.4 } },
  { id: 'bubble_pool', pet: 'axolotl', name: '淺海泡泡池', image: 'bg/bubble_pool.jpg', light: { sky: '#e8fbff', ground: '#8fd3d6', hemi: 1.6, key: '#ffffff', keyI: 1.5 } },
  { id: 'crystal_valley', pet: 'dragon', name: '水晶山谷', image: 'bg/crystal_valley.jpg', light: { sky: '#f4edff', ground: '#b9a6e6', hemi: 1.6, key: '#fff6ea', keyI: 1.5 } },
  { id: 'star_water', pet: 'jelly', name: '幽藍星光水域', image: 'bg/star_water.jpg', light: { sky: '#e1e8ff', ground: '#7d8fd0', hemi: 1.55, key: '#f4f2ff', keyI: 1.4 } },
  { id: 'morning_forest', pet: 'sprout', name: '晨光森林', image: 'bg/morning_forest.jpg', light: { sky: '#f6fff0', ground: '#b3d48c', hemi: 1.6, key: '#fff8e4', keyI: 1.5 } },
  { id: 'dusk_garden', pet: 'moth', name: '暮色花園', image: 'bg/dusk_garden.jpg', light: { sky: '#ffeaf1', ground: '#c49ac6', hemi: 1.55, key: '#ffeede', keyI: 1.45 } },
  { id: 'star_river', pet: 'ray', name: '漂浮星河', image: 'bg/star_river.jpg', light: { sky: '#e6e0ff', ground: '#8c7fc9', hemi: 1.55, key: '#fff4e6', keyI: 1.4 } },
  // 海洋魔法系列；fx：背景動態（js/bgfx.js）
  { id: 'moon_loom', name: '月光織夢廳', image: 'bg/moon_loom.jpg', fx: 'moon_loom', light: { sky: '#efe6ff', ground: '#a993d6', hemi: 1.55, key: '#fff6ec', keyI: 1.4 } },
  { id: 'cloud_harbor', name: '雲海風鈴港', image: 'bg/cloud_harbor.jpg', fx: 'cloud_harbor', light: { sky: '#fff0ec', ground: '#d9aec6', hemi: 1.6, key: '#ffeedd', keyI: 1.45 } },
  { id: 'tide_hourglass', name: '潮汐沙漏庭', image: 'bg/tide_hourglass.jpg', fx: 'tide_hourglass', light: { sky: '#eafcff', ground: '#c7b6e4', hemi: 1.6, key: '#fff8f0', keyI: 1.45 } },
  { id: 'dew_lake', name: '露滴鏡湖', image: 'bg/dew_lake.jpg', fx: 'dew_lake', light: { sky: '#eef6ff', ground: '#a6d6d4', hemi: 1.6, key: '#fffaf0', keyI: 1.45 } },
  // 海洋魔法系列・低多邊形版本
  { id: 'lp_moon_loom', name: '月光編織廳', image: 'bg/lp_moon_loom.jpg', fx: 'lp_moon_loom', light: { sky: '#efe6ff', ground: '#a993d6', hemi: 1.55, key: '#fff6ec', keyI: 1.4 } },
  { id: 'lp_cloud_harbor', name: '雲港月牙浮島', image: 'bg/lp_cloud_harbor.jpg', fx: 'lp_cloud_harbor', light: { sky: '#fff0ec', ground: '#d9aec6', hemi: 1.6, key: '#ffeedd', keyI: 1.45 } },
  { id: 'lp_tide_hourglass', name: '潮汐沙漏庭院', image: 'bg/lp_tide_hourglass.jpg', fx: 'lp_tide_hourglass', light: { sky: '#eafcff', ground: '#c7b6e4', hemi: 1.6, key: '#fff8f0', keyI: 1.45 } },
  { id: 'lp_dew_lake', name: '露珠鏡湖', image: 'bg/lp_dew_lake.jpg', fx: 'lp_dew_lake', light: { sky: '#eef6ff', ground: '#a6d6d4', hemi: 1.6, key: '#fffaf0', keyI: 1.45 } },
  { id: 'moss_garden', pet: 'snail', name: '露水苔蘚庭園', image: 'bg/moss_garden.jpg', light: { sky: '#effff4', ground: '#9cc9a4', hemi: 1.6, key: '#fffbea', keyI: 1.5 } },
];

// 給 CSS background-image 用；沒有圖片也不是單色時回傳空字串，由各頁決定底色（魔法星空）
export const bgCss = (bg) => (bg.image ? `url(${bg.image})` : bg.solid ? `linear-gradient(${bg.solid}, ${bg.solid})` : '');
