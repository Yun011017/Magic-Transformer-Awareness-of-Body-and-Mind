// 首頁舞台的背景圖（CSS 背景，3D 畫布透明疊在上面）。light：配合背景的燈光色調
export const BACKGROUNDS = [
  { id: 'room', name: '午後暖光小屋', image: 'bg/room.jpg', light: { sky: '#fff1e0', ground: '#d9a77c', hemi: 1.6, key: '#fff4e6', keyI: 1.5 } },
  { id: 'forest', name: '薄荷晨光森林', image: 'bg/forest.jpg', light: { sky: '#f4fff2', ground: '#a8cf72', hemi: 1.6, key: '#fffbe8', keyI: 1.5 } },
  { id: 'night', name: '夢幻星夜', image: 'bg/night.jpg', light: { sky: '#e4dcff', ground: '#8a78c0', hemi: 1.5, key: '#fff2dc', keyI: 1.4 } },
  { id: 'magic', name: '魔法星空', image: null, light: { sky: '#e0d8ff', ground: '#6a5a9a', hemi: 1.5, key: '#ffffff', keyI: 1.5 } },
];
