// 背景動態：疊在 CSS 背景圖上、3D 畫布下面的一層小動畫（紗幕輕晃、風鈴擺動、星砂落下、湖面漣漪…）
// 背景圖是正方形，舞台用 cover＋center 72% 顯示；這裡用同樣的方式算出圖片在舞台上的位置，
// 動畫元素都用「圖片座標（%）」擺放，換舞台大小也會對齊。
//   mountBgFx(stageEl, { posY }) → { set(bg) }    posY：背景圖的垂直位置（background-position 的 %）    bg.fx：效果名稱（沒有就清空）
// 系統設定「減少動態效果」時不播放。

const IMG_POS_Y = 0.72; // 和 .stage 的 background-position: center 72% 一致

const el = (cls, style = {}, parent) => {
  const d = document.createElement('div');
  d.className = cls;
  Object.assign(d.style, style);
  parent?.appendChild(d);
  return d;
};
const pct = (v) => `${v}%`;
// 從背景圖切出一塊做成可以擺動的小片（box：x0,y0,x1,y1；pivot：吊掛點，皆為圖片 %）
function swinger(layer, image, [x0, y0, x1, y1], [px, py], { amp = 2.2, dur = 4, delay = 0 } = {}) {
  const d = el('fx-swing', {
    left: pct(x0), top: pct(y0), width: pct(x1 - x0), height: pct(y1 - y0),
    backgroundImage: `url(${image})`,
    backgroundSize: `${(100 / (x1 - x0)) * 100}% ${(100 / (y1 - y0)) * 100}%`,
    backgroundPosition: `${(x0 / (100 - (x1 - x0))) * 100}% ${(y0 / (100 - (y1 - y0))) * 100}%`,
    transformOrigin: `${((px - x0) / (x1 - x0)) * 100}% ${((py - y0) / (y1 - y0)) * 100}%`,
    animationDuration: `${dur}s`, animationDelay: `${delay}s`,
  }, layer);
  d.style.setProperty('--amp', `${amp}deg`);
  return d;
}

const FX = {
  // 月光織夢廳：紗幕輕晃、織環裡的光絲流動、月光微微閃動
  moon_loom(layer) {
    for (const [x, w, dl] of [[-4, 34, 0], [70, 34, 1.6], [24, 52, 0.8]]) el('fx-veil', { left: pct(x), width: pct(w), animationDelay: `${dl}s` }, layer);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.classList.add('fx-svg');
    // 兩個懸浮織環（中心、半徑），每個環裡三條流動的光絲
    for (const [cx, cy, rx, ry] of [[20.4, 13.3, 8.6, 4.4], [84, 16.8, 6, 3.1]]) {
      for (let i = 0; i < 3; i++) {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const k = (i - 1) * 0.45;
        p.setAttribute('d', `M ${cx - rx * 0.9} ${cy + ry * k * 0.6} Q ${cx - rx * 0.2} ${cy - ry * (0.9 - k)} ${cx + rx * 0.25} ${cy + ry * k * 0.3} T ${cx + rx * 0.9} ${cy - ry * k * 0.5}`);
        p.setAttribute('class', 'fx-thread');
        p.style.animationDelay = `${-i * 1.1}s`;
        svg.appendChild(p);
      }
    }
    layer.appendChild(svg);
    el('fx-moonbeam', {}, layer);
  },
  // 雲海風鈴港：貝殼風鈴擺動、雲海漂移
  cloud_harbor(layer, bg) {
    swinger(layer, bg.image, [10.3, 10.8, 19.2, 35], [14.2, 11.2], { amp: 3, dur: 3.6 });
    swinger(layer, bg.image, [17.8, 14.6, 27.2, 36.5], [22.5, 15], { amp: 2.6, dur: 4.2, delay: -1.3 });
    swinger(layer, bg.image, [79.6, 20.8, 88.4, 39.5], [84, 21.2], { amp: 2.6, dur: 4, delay: -2.1 });
    swinger(layer, bg.image, [86.3, 21.6, 94.2, 36.5], [90.2, 22], { amp: 3, dur: 3.4, delay: -0.6 });
    for (const [y, s, dur, dl] of [[44, 26, 46, 0], [52, 34, 60, -20], [38, 20, 52, -34], [58, 30, 70, -10]]) el('fx-cloud', { top: pct(y), width: pct(s), height: pct(s * 0.32), animationDuration: `${dur}s`, animationDelay: `${dl}s` }, layer);
  },
  // 潮汐沙漏庭：沙漏裡星砂落下、地面水光流轉、右側水晶球輕晃
  tide_hourglass(layer, bg) {
    const stream = el('fx-sand', { left: pct(19.3), top: pct(29.5), width: pct(1.4), height: pct(11) }, layer);
    for (let i = 0; i < 9; i++) el('fx-grain', { left: `${20 + ((i * 37) % 60)}%`, animationDelay: `${-i * 0.27}s` }, stream);
    for (let i = 0; i < 7; i++) el('fx-twinkle', { left: pct(12 + ((i * 13) % 17)), top: pct(19 + ((i * 7) % 8)), animationDelay: `${-i * 0.6}s` }, layer);
    el('fx-caustic', {}, layer);
    swinger(layer, bg.image, [84.6, 33, 91.6, 42.5], [88.1, 33.3], { amp: 3.5, dur: 3.8 });
  },
  // 露滴鏡湖：大露珠輕晃、湖面漣漪
  dew_lake(layer, bg) {
    swinger(layer, bg.image, [11.8, 3.6, 29.2, 27.5], [19.6, 4], { amp: 1.8, dur: 4.6 });
    swinger(layer, bg.image, [9.6, 26.6, 17.4, 37.6], [13.5, 27], { amp: 3, dur: 3.6, delay: -1.2 });
    swinger(layer, bg.image, [75.8, 13.6, 90.4, 33.6], [83.4, 14], { amp: 2, dur: 4.2, delay: -2.4 });
    for (const [x, y, dl, s] of [[50, 74, 0, 1], [50, 74, -2.4, 1], [30, 66, -1.1, 0.6], [72, 82, -3.3, 0.7]]) el('fx-ripple', { left: pct(x), top: pct(y), animationDelay: `${dl}s`, '--s': s }, layer);
    el('fx-lakeshine', {}, layer);
  },
  // ---- 低多邊形版本（bg/lp_*.jpg）：同樣的動態，位置對齊新圖 ----
  lp_moon_loom(layer) {
    for (const [x, w, dl] of [[-4, 34, 0], [70, 34, 1.6], [24, 52, 0.8]]) el('fx-veil', { left: pct(x), width: pct(w), animationDelay: `${dl}s` }, layer);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.classList.add('fx-svg');
    for (const [cx, cy, rx, ry] of [[19.7, 15.2, 8.6, 3.6], [83.7, 18.7, 5.8, 2.7]]) {
      for (let i = 0; i < 3; i++) {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const k = (i - 1) * 0.45;
        p.setAttribute('d', `M ${cx - rx * 0.9} ${cy + ry * k * 0.6} Q ${cx - rx * 0.2} ${cy - ry * (0.9 - k)} ${cx + rx * 0.25} ${cy + ry * k * 0.3} T ${cx + rx * 0.9} ${cy - ry * k * 0.5}`);
        p.setAttribute('class', 'fx-thread');
        p.style.animationDelay = `${-i * 1.1}s`;
        svg.appendChild(p);
      }
    }
    layer.appendChild(svg);
    el('fx-moonbeam', { left: pct(53), top: pct(24), width: pct(18), height: pct(40) }, layer);
  },
  lp_cloud_harbor(layer, bg) {
    swinger(layer, bg.image, [10.6, 13.5, 17.6, 36], [14.4, 14], { amp: 3, dur: 3.6 });
    swinger(layer, bg.image, [18.2, 13.8, 25.6, 40], [21.6, 14.2], { amp: 2.6, dur: 4.2, delay: -1.3 });
    swinger(layer, bg.image, [79.4, 21.5, 86, 40], [82.9, 22.2], { amp: 2.6, dur: 4, delay: -2.1 });
    swinger(layer, bg.image, [86.3, 14.5, 93.4, 38], [89.8, 15], { amp: 3, dur: 3.4, delay: -0.6 });
    for (const [y, s, dur, dl] of [[40, 26, 46, 0], [48, 34, 60, -20], [36, 20, 52, -34], [54, 30, 70, -10]]) el('fx-cloud', { top: pct(y), width: pct(s), height: pct(s * 0.32), animationDuration: `${dur}s`, animationDelay: `${dl}s` }, layer);
  },
  lp_tide_hourglass(layer, bg) {
    const stream = el('fx-sand', { left: pct(20.3), top: pct(33), width: pct(1.4), height: pct(9) }, layer);
    for (let i = 0; i < 9; i++) el('fx-grain', { left: `${20 + ((i * 37) % 60)}%`, animationDelay: `${-i * 0.27}s` }, stream);
    for (let i = 0; i < 7; i++) el('fx-twinkle', { left: pct(13 + ((i * 13) % 16)), top: pct(21 + ((i * 7) % 6)), animationDelay: `${-i * 0.6}s` }, layer);
    el('fx-caustic', {}, layer);
    swinger(layer, bg.image, [85, 32, 91.5, 44], [88.2, 32.3], { amp: 3.5, dur: 3.8 });
  },
  lp_dew_lake(layer, bg) {
    swinger(layer, bg.image, [11.6, 6.5, 29.1, 28.5], [20.3, 7], { amp: 1.8, dur: 4.6 });
    swinger(layer, bg.image, [8.6, 29.5, 16.4, 39.8], [12.8, 30], { amp: 3, dur: 3.6, delay: -1.2 });
    swinger(layer, bg.image, [75.4, 14.5, 90.5, 36], [83, 15], { amp: 2, dur: 4.2, delay: -2.4 });
    for (const [x, y, dl, s] of [[50, 68, 0, 1], [50, 68, -2.4, 1], [30, 60, -1.1, 0.6], [70, 78, -3.3, 0.7]]) el('fx-ripple', { left: pct(x), top: pct(y), animationDelay: `${dl}s`, '--s': s }, layer);
    el('fx-lakeshine', {}, layer);
  },
};

export function mountBgFx(stageEl, { posY = IMG_POS_Y } = {}) {
  const wrap = el('bgfx');
  stageEl.insertBefore(wrap, stageEl.firstChild);
  const layer = el('bgfx-img', {}, wrap);
  const fit = () => {
    const W = stageEl.clientWidth, H = stageEl.clientHeight, S = Math.max(W, H);
    Object.assign(layer.style, { width: `${S}px`, height: `${S}px`, left: `${(W - S) / 2}px`, top: `${(H - S) * posY}px` });
  };
  new ResizeObserver(fit).observe(stageEl);
  fit();
  return {
    set(bg) {
      layer.replaceChildren();
      const make = bg?.fx && FX[bg.fx];
      wrap.hidden = !make;
      if (make) make(layer, bg);
    },
  };
}
