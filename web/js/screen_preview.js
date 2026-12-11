// 螢幕設定頁的圓形預覽：用 2D canvas 畫出和圓形螢幕相近的畫面
// 只是示意（字型、細節和實機略有不同），版面位置照 466×466 的螢幕座標
import { PALETTES, BACKGROUNDS, BREATHS } from './screen_settings.js';

const SCR = 466, CX = 233, BODY_Y = 250, BODY_R = 86, BOWL_Y = 332;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, t))));
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
const SHELL = hex('#8a62b0'), SHELL_DK = hex('#3b2b4d'), BODY_EDGE = hex('#9c8ac4'), BODY_MID = hex('#e6dcf4');
const EYE = hex('#140e28'), BLUSH = hex('#ff9fcf'), STAR = hex('#ffe9a8'), INK = hex('#2a1d4a'), BUBBLE = hex('#eeeef4');

export class ScreenPreview {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.settings = null;
    this.level = 0;          // 預覽用的變化程度 0～2
    this.message = '';
    this.t0 = performance.now();
    this.stars = Array.from({ length: 60 }, (_, i) => ({
      x: 40 + ((i * 97) % 386), y: 20 + ((i * 53) % 325), sp: 0.4 + ((i * 37) % 10) / 10, ph: i * 1.7,
    }));
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  set(settings, level, message) {
    this.settings = settings;
    this.level = level;
    this.message = message;
  }

  loop(now) {
    if (this.settings && this.c.isConnected && this.c.offsetParent !== null) this.draw(now);
    requestAnimationFrame(this.loop);
  }

  draw(now) {
    const g = this.g, s = this.settings;
    const t = (now - this.t0) / 1000;
    const dpr = window.devicePixelRatio || 1;
    const size = this.c.clientWidth * dpr;
    if (this.c.width !== size) { this.c.width = size; this.c.height = size; }
    g.setTransform(size / SCR, 0, 0, size / SCR, 0, 0);

    const pal = PALETTES[s.palette].colors.map(hex);
    const bgs = BACKGROUNDS[s.bg].colors.map(hex);
    const k = this.level / 2;
    const col = k < 0.5 ? mix(pal[0], pal[1], k * 2) : mix(pal[1], pal[2], (k - 0.5) * 2);
    const bg = mix(bgs[0], bgs[1], k);

    g.save();
    g.beginPath(); g.arc(CX, CX, CX, 0, Math.PI * 2); g.clip();

    // 背景
    if (s.bg === 'gradient') {
      const top = mix(bg, col, 0.28), bottom = mix(bg, BLACK, 0.5);
      for (let i = 0; i < 30; i++) {
        g.fillStyle = css(mix(top, bottom, i / 29));
        g.fillRect(0, (SCR * i) / 30, SCR, SCR / 30 + 1);
      }
    } else {
      g.fillStyle = css(bg); g.fillRect(0, 0, SCR, SCR);
    }
    if (s.bg !== 'black') {
      if (s.bg === 'ocean') {
        g.fillStyle = css(mix(bg, WHITE, 0.05));
        for (let i = 0; i < 3; i++) {
          const x = 120 + i * 120 + Math.sin(t * 0.3 + i) * 25;
          g.beginPath(); g.moveTo(x - 18, 0); g.lineTo(x + 18, 0); g.lineTo(x + 60, 330); g.fill();
        }
      }
      g.fillStyle = css(mix(bgs[2], bg, 0.3));
      g.beginPath(); g.ellipse(CX, BOWL_Y + 20, 236, 70, 0, 0, Math.PI * 2); g.fill();
      const n = 12 + Math.round(k * 48);
      const sc = mix(col, s.bg === 'ocean' ? WHITE : STAR, 0.5);
      for (let i = 0; i < n; i++) {
        const st = this.stars[i];
        const y = 15 + ((((st.y - 15 - t * st.sp * (6 + k * 40)) % 330) + 330) % 330);
        const sz = 2 + (i % 3);
        if (s.bg === 'ocean') {
          g.strokeStyle = css(mix(bg, sc, 0.3 + k * 0.4)); g.lineWidth = 1;
          g.beginPath(); g.arc(st.x, y, sz + 1, 0, Math.PI * 2); g.stroke();
        } else {
          const tw = 0.5 + 0.5 * Math.sin(t * 3 + st.ph);
          g.fillStyle = css(mix(bg, sc, (0.25 + k * 0.6) * tw)); g.fillRect(st.x, y, sz, sz);
        }
      }
    }

    // 深呼吸圈（預覽用目前選的節奏）
    const b = BREATHS[s.breath].ms, cyc = b[0] + b[1] + b[2] + b[3];
    const c = (now % cyc);
    const bp = c < b[0] ? 0.5 - 0.5 * Math.cos(Math.PI * c / b[0]) : c < b[0] + b[1] ? 1
      : c < b[0] + b[1] + b[2] ? 0.5 + 0.5 * Math.cos(Math.PI * (c - b[0] - b[1]) / b[2]) : 0;
    g.strokeStyle = css(mix(bg, col, 0.35)); g.lineWidth = 3;
    g.beginPath(); g.arc(CX, BODY_Y, BODY_R + 22 + bp * 40, 0, Math.PI * 2); g.stroke();

    this.drawBeibei(g, t, col, bp);
    this.drawBowl(g, col);
    this.drawHud(g, col);
    this.drawBubble(g, bg);
    g.restore();
  }

  drawBeibei(g, t, col, bp) {
    const y = BODY_Y + Math.sin(t * Math.PI * 1.2) * 3 - bp * 4;
    const open = 0.35 + (0.45 + (this.level / 2) * 0.5) * 0.7;
    // 上殼（扇形）
    const light = mix(mix(SHELL, col, 0.22), WHITE, 0.12);
    for (let i = -4; i <= 4; i++) {
      const a = -Math.PI / 2 + i * 0.2 * open * 1.6;
      g.fillStyle = css(mix(light, SHELL, Math.abs(i) / 5));
      g.beginPath(); g.moveTo(CX, y + 10);
      g.arc(CX, y + 10, 150, a - 0.12, a + 0.12); g.fill();
    }
    // 身體
    const grd = g.createRadialGradient(CX - 25, y - 30, 10, CX, y, BODY_R);
    grd.addColorStop(0, css(WHITE)); grd.addColorStop(0.55, css(BODY_MID)); grd.addColorStop(1, css(BODY_EDGE));
    g.fillStyle = grd; g.beginPath(); g.arc(CX, y, BODY_R, 0, Math.PI * 2); g.fill();
    // 眼睛、腮紅
    for (const dx of [-30, 30]) {
      g.fillStyle = css(EYE); g.beginPath(); g.arc(CX + dx, y - 8, 14, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(CX + dx + 5, y - 13, 4, 0, Math.PI * 2); g.fill();
      g.fillStyle = css(mix(BLUSH, BODY_MID, 0.2)); g.beginPath(); g.ellipse(CX + dx * 1.75, y + 12, 13, 8, 0, 0, Math.PI * 2); g.fill();
    }
    // 寶石
    const gem = mix(col, WHITE, 0.15 + (0.5 + 0.5 * Math.sin(t * 7)) * 0.3);
    const gx = CX, gy = y + 34;
    g.fillStyle = css(gem);
    g.beginPath(); g.moveTo(gx, gy - 16); g.lineTo(gx + 11, gy); g.lineTo(gx, gy + 14); g.lineTo(gx - 11, gy); g.fill();
    g.fillStyle = css(mix(gem, WHITE, 0.55));
    g.beginPath(); g.moveTo(gx, gy - 16); g.lineTo(gx + 11, gy); g.lineTo(gx, gy); g.fill();
  }

  drawBowl(g, col) {
    const c = mix(SHELL_DK, col, 0.1), rim = mix(mix(SHELL, col, 0.2), WHITE, 0.15);
    g.fillStyle = css(c);
    g.beginPath(); g.ellipse(CX, BOWL_Y + 8, 150, 30, 0, 0, Math.PI * 2); g.fill();
    for (let i = -4; i <= 4; i++) {
      const x = CX + i * 34, y = BOWL_Y - 6 + i * i;
      g.fillStyle = css(c); g.beginPath(); g.arc(x, y, 19, 0, Math.PI * 2); g.fill();
      g.strokeStyle = css(mix(c, rim, 0.6)); g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, 17.5, Math.PI * 205 / 180, Math.PI * 335 / 180); g.stroke();
    }
  }

  drawHud(g, col) {
    g.textBaseline = 'top'; g.textAlign = 'center';
    g.font = '700 36px system-ui, sans-serif';
    g.fillStyle = '#fff';
    g.fillText(['72', '84', '96'][this.level] + ' BPM', 158, 366);
    g.fillText(['0.52', '0.58', '0.66'][this.level] + ' V', 308, 366);
    g.font = '24px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    g.fillStyle = css(col);
    g.fillText(['平穩', '有變化', '變化明顯'][this.level], CX, 414);
  }

  drawBubble(g, bg) {
    const msg = this.message;
    if (!msg) return;
    g.font = '24px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    const lines = [];
    let cur = '';
    for (const ch of msg) {
      if (g.measureText(cur + ch).width > 290 && cur) { lines.push(cur); cur = ''; }
      cur += ch;
    }
    if (cur) lines.push(cur);
    lines.splice(3);
    const lh = 34, w = Math.max(...lines.map((l) => g.measureText(l).width));
    const bw = w + 32, bh = lines.length * lh + 16, bx = CX - bw / 2, by = lines.length >= 3 ? 46 : 58;
    g.fillStyle = css(BUBBLE);
    g.beginPath(); g.roundRect(bx, by, bw, bh, Math.min(22, bh / 2)); g.fill();
    g.beginPath(); g.moveTo(CX - 10, by + bh - 1); g.lineTo(CX + 10, by + bh - 1); g.lineTo(CX, by + bh + 10); g.fill();
    g.fillStyle = css(INK); g.textAlign = 'center'; g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l, CX, by + 10 + i * lh));
  }
}
