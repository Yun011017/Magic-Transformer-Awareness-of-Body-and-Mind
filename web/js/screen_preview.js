// 圓形螢幕的「目前搭配預覽」：主畫面和螢幕設定頁共用同一份資料（view），所以兩邊一定一樣。
// 畫的是網頁現在的搭配和設定，不是螢幕實際的畫面。版面位置照 firmware/amoled_beibei 的 drawFrame()（466×466）。
import { PALETTES, BREATHS, ECO_BRIGHT } from './screen_settings.js';

const SCR = 466, CX = 233, BODY_Y = 250, BOWL_Y = 332;
const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, t))));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const WHITE = [255, 255, 255], GREY = '#a8a2c8', HEART = '#ff6f9f', INK = '#2a1d4a', BUBBLE = '#eeeef4';

// 示意用的量測數字（平穩、有變化、變化明顯）
const SAMPLE = [
  { bpm: 72, gsr: '0.52', text: '平穩' },
  { bpm: 84, gsr: '0.58', text: '有變化' },
  { bpm: 96, gsr: '0.66', text: '變化明顯' },
];

const images = new Map();
function imageOf(url) {
  if (!images.has(url)) { const im = new Image(); im.src = url; images.set(url, im); }
  const im = images.get(url);
  return im.complete && im.naturalWidth ? im : null;
}

export class ScreenPreview {
  // view：{ settings, level（0～2）, message, frames（三張姿勢圖）, bg（backgrounds.js 的一項）, breathUntil }
  constructor(canvas, view) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.view = view;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  loop(now) {
    if (this.view.settings && this.c.offsetParent !== null) this.draw(now);
    requestAnimationFrame(this.loop);
  }

  draw(now) {
    const g = this.g, v = this.view, s = v.settings;
    const size = Math.round(this.c.clientWidth * (window.devicePixelRatio || 1));
    if (this.c.width !== size) this.c.width = this.c.height = size;
    g.setTransform(size / SCR, 0, 0, size / SCR, 0, 0);
    const col = hex(PALETTES[s.palette].colors[v.level]);

    g.save();
    g.beginPath(); g.arc(CX, CX, CX, 0, Math.PI * 2); g.clip();
    this.drawBackground(g, s.eco ? null : v.bg);
    // 角色圖是 calm、happy、comfort；變化明顯時螢幕會換成 comfort
    const frame = v.frames?.[v.level === 2 ? 2 : 0];
    if (frame) g.drawImage(frame, 0, 0, SCR, SCR);
    this.drawBreath(g, now, s, col);
    this.drawBeat(g, now, col);
    this.drawBubble(g, v.message);
    this.drawHud(g, col);

    // 亮度只畫個大概：設定越暗，預覽也越暗
    const bright = s.eco ? Math.min(s.bright, ECO_BRIGHT) : s.bright;
    g.fillStyle = `rgba(0,0,0,${((100 - bright) / 100) * 0.55})`;
    g.fillRect(0, 0, SCR, SCR);
    g.restore();
  }

  // bg 是 null：省電模式的黑底
  drawBackground(g, bg) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, SCR, SCR);
    if (!bg) return;
    if (bg.solid) { g.fillStyle = bg.solid; g.fillRect(0, 0, SCR, SCR); return; }
    const im = bg.image && imageOf(bg.image);
    if (im) {
      const side = Math.min(im.naturalWidth, im.naturalHeight);
      g.drawImage(im, (im.naturalWidth - side) / 2, (im.naturalHeight - side) / 2, side, side, 0, 0, SCR, SCR);
    } else if (!bg.image) {   // 魔法星空：和同步出去的漸層相同
      const grd = g.createLinearGradient(0, 0, SCR, SCR);
      grd.addColorStop(0, '#3a2a6e'); grd.addColorStop(1, '#141a33');
      g.fillStyle = grd; g.fillRect(0, 0, SCR, SCR);
    }
  }

  // 改了呼吸節奏時，示範一輪引導圈
  drawBreath(g, now, s, col) {
    if (!(now < this.view.breathUntil)) return;
    const b = BREATHS[s.breath].ms, c = (now - this.view.breathFrom) % (b[0] + b[1] + b[2] + b[3]);
    const p = c < b[0] ? 0.5 - 0.5 * Math.cos((Math.PI * c) / b[0]) : c < b[0] + b[1] ? 1
      : c < b[0] + b[1] + b[2] ? 0.5 + 0.5 * Math.cos((Math.PI * (c - b[0] - b[1])) / b[2]) : 0;
    const r = 112 + p * 70;
    g.strokeStyle = css(col, 0.7); g.lineWidth = 4;
    g.beginPath(); g.arc(CX, BODY_Y, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = css(col, 0.3); g.lineWidth = 2;
    g.beginPath(); g.arc(CX, BODY_Y, r + 10, 0, Math.PI * 2); g.stroke();
  }

  // 心跳光環：每一下心跳從腳下往外擴
  drawBeat(g, now, col) {
    const beat = 60000 / SAMPLE[this.view.level].bpm;
    for (let at = now % beat; at < 1200; at += beat) {
      const k = at / 1200, rx = 90 * (1 + k * 1.5);
      g.strokeStyle = css(col, 0.85 * (1 - k)); g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(CX, BOWL_Y - 4, rx, rx * 0.28, 0, 0, Math.PI * 2); g.stroke();
    }
  }

  drawHud(g, col) {
    const d = SAMPLE[this.view.level], base = 400;
    const big = `700 38px ${FONT}`, small = `22px ${FONT}`;
    const parts = (cx, list) => {   // 一行裡大小字混排，整組置中
      const w = list.map(([t, f]) => { g.font = f; return g.measureText(t).width; });
      let x = cx - w.reduce((a, b) => a + b, 0) / 2;
      const left = x;
      list.forEach(([t, f, c], i) => { g.font = f; g.fillStyle = c; g.fillText(t, x, base); x += w[i]; });
      return left;
    };
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const x = parts(158, [[String(d.bpm), big, '#fff'], [' BPM', small, GREY]]);
    g.fillStyle = HEART; g.fillText('♥', x - 26, base - 4);
    parts(308, [['GSR ', small, GREY], [d.gsr, big, '#fff'], [' V', small, GREY]]);
    g.font = `24px ${FONT}`; g.textAlign = 'center'; g.fillStyle = css(mix(col, WHITE, 0.1));
    g.fillText(d.text, CX, 438);
  }

  drawBubble(g, msg) {
    if (!msg) return;
    g.font = `24px ${FONT}`;
    const lines = [];
    let cur = '';
    for (const ch of msg) {
      if (g.measureText(cur + ch).width > 290 && cur) { lines.push(cur); cur = ''; }
      cur += ch;
    }
    if (cur) lines.push(cur);
    lines.splice(3);
    const lh = 34, bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 32, bh = lines.length * lh + 16;
    const bx = CX - bw / 2, by = lines.length >= 3 ? 46 : 58;
    g.fillStyle = BUBBLE;
    g.beginPath(); g.roundRect(bx, by, bw, bh, Math.min(22, bh / 2)); g.fill();
    g.beginPath(); g.moveTo(CX - 10, by + bh - 1); g.lineTo(CX + 10, by + bh - 1); g.lineTo(CX, by + bh + 10); g.fill();
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l, CX, by + 12 + i * lh));
  }
}
