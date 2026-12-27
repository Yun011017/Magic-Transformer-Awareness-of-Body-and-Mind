// 圓形螢幕的「目前搭配預覽」：主畫面和螢幕設定頁共用同一份資料（view），所以兩邊一定一樣。
// 平常畫一張靜態的示意圖，版面位置照 firmware/amoled_beibei（466×466）；按「看會動的樣子」就改放 view.live，跑螢幕那份程式。
import { PALETTES, BREATHS, ECO_BRIGHT } from './screen_settings.js';

const SCR = 466, CX = 233;
const FOOT = 358, FLOAT = 16;                          // 和韌體的 PET_FOOT、PET_FLOAT 相同
export const POSES = ['calm', 'curious', 'comfort'];   // 平穩、有變化、變化明顯各用哪個姿勢
const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, t))));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const WHITE = [255, 255, 255], PANEL = [16, 12, 32], GREY = '#c4c6dc', HEART = '#ff6fa8';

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
  // view：{ settings, level（0～2）, message, look（lookPoses() 的結果）, bg（backgrounds.js 的一項）, breathUntil, live（ScreenLive） }
  constructor(canvas, view) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.view = view;
    this.loop = this.loop.bind(this);
    // 動態預覽開著時可以直接點、摸、拖角色
    const send = (e, down) => {
      const r = canvas.getBoundingClientRect();
      view.live.touch(((e.clientX - r.left) / r.width) * (SCR - 1), ((e.clientY - r.top) / r.height) * (SCR - 1), down);
    };
    let held = false;
    canvas.addEventListener('pointerdown', (e) => { if (!view.live.on) return; held = true; canvas.setPointerCapture(e.pointerId); send(e, true); });
    canvas.addEventListener('pointermove', (e) => { if (held) send(e, true); });
    for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, (e) => { if (held) send(e, false); held = false; });
    requestAnimationFrame(this.loop);
  }

  loop(now) {
    if (this.view.settings && this.c.offsetParent !== null) this.draw(now);
    requestAnimationFrame(this.loop);
  }

  draw(now) {
    const g = this.g, v = this.view, s = v.settings;
    const size = Math.round(this.c.clientWidth * (window.devicePixelRatio || 1));
    if (this.c.width !== size || this.c.height !== size) this.c.width = this.c.height = size;
    g.setTransform(size / SCR, 0, 0, size / SCR, 0, 0);

    g.save();
    g.beginPath(); g.arc(CX, CX, CX, 0, Math.PI * 2); g.clip();
    if (v.live?.on) {
      v.live.tick(now);
      g.drawImage(v.live.canvas, 0, 0);
    } else {
      const col = hex(PALETTES[s.palette].colors[v.level]);
      this.drawBackground(g, s.eco ? null : v.bg);
      const pet = this.place();
      if (now < v.breathUntil) this.drawBreath(g, now, s, col);
      if (pet) {
        if (!s.eco && !v.bg?.solid) this.drawShadow(g, pet);
        this.drawBeat(g, now, col, pet.ground);
        g.drawImage(pet.pose, CX - pet.w / 2, pet.foot - pet.h, pet.w, pet.h);
      }
      this.drawBubble(g, v.message);
      this.drawHud(g, col);
    }
    // 亮度只畫個大概：設定越暗，預覽也越暗
    const bright = s.eco ? Math.min(s.bright, ECO_BRIGHT) : s.bright;
    g.fillStyle = `rgba(0,0,0,${((100 - bright) / 100) * 0.55})`;
    g.fillRect(0, 0, SCR, SCR);
    g.restore();
  }

  // 角色站的位置和大小，照 pet_player.h 的 updatePet()：有變化時湊近一點，變化明顯時退後縮小
  place() {
    const { look, level } = this.view;
    if (!look) return null;
    const size = [1, 1.035, 0.84][level], ground = FOOT - (level === 2 ? 14 : 0);
    return { pose: look.poses[POSES[level]], w: look.w * size, h: look.h * size, ground, foot: ground - (look.floating ? FLOAT : 0) + look.below * size };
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

  drawShadow(g, { w, ground }) {
    g.save();
    g.translate(CX, ground - 4); g.scale(w * 0.42, 15);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grd.addColorStop(0, `rgba(0,0,0,${this.view.look.floating ? 0.28 : 0.53})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  // 改了呼吸節奏時，示範一輪引導圈
  drawBreath(g, now, s, col) {
    const b = BREATHS[s.breath].ms, c = (now - this.view.breathFrom) % (b[0] + b[1] + b[2] + b[3]);
    const p = c < b[0] ? 0.5 - 0.5 * Math.cos((Math.PI * c) / b[0]) : c < b[0] + b[1] ? 1
      : c < b[0] + b[1] + b[2] ? 0.5 + 0.5 * Math.cos((Math.PI * (c - b[0] - b[1])) / b[2]) : 0;
    const r = 172 + p * 46;
    for (const [add, width, c2, a] of [[2.5, 5, mix(col, WHITE, 0.3), 0.7], [10, 2, col, 0.35]]) {
      g.strokeStyle = css(c2, a); g.lineWidth = width;
      g.beginPath(); g.arc(CX, CX, r + add, 0, Math.PI * 2); g.stroke();
    }
  }

  // 心跳光環：每一下心跳從腳下往外擴
  drawBeat(g, now, col, ground) {
    const beat = 60000 / SAMPLE[this.view.level].bpm;
    for (let at = now % beat; at < 1200; at += beat) {
      const k = at / 1200, rx = 84 * (1 + k * 1.3);
      g.strokeStyle = css(mix(col, WHITE, 0.25), 0.88 * (1 - k)); g.lineWidth = 3;
      g.beginPath(); g.ellipse(CX, ground - 6, rx, rx * 0.24, 0, 0, Math.PI * 2); g.stroke();
    }
  }

  // 文字底下的半透明深色
  panel(g, x, y, w, h, r, a) { g.fillStyle = css(PANEL, a); g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }

  drawHud(g, col) {
    const d = SAMPLE[this.view.level], base = 401;
    const big = `36px ${FONT}`, small = `22px ${FONT}`;
    // 一行裡大小字混排，整組置中
    const list = [['♥', small, HEART, 6], [String(d.bpm), big, '#fff', 4], ['BPM', small, GREY, 24], ['GSR', small, GREY, 5], [d.gsr, big, '#fff', 4], ['V', small, GREY, 0]];
    const w = list.map(([t, f, , gap]) => { g.font = f; return g.measureText(t).width + gap; }), all = w.reduce((a, b) => a + b, 0);
    let x = CX - all / 2;
    this.panel(g, x - 16, 363, all + 32, 48, 22, 0.56);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    list.forEach(([t, f, c], i) => { g.font = f; g.fillStyle = c; g.fillText(t, x, base); x += w[i]; });
    g.font = `24px ${FONT}`; g.textAlign = 'center';
    const tw = g.measureText(d.text).width;
    this.panel(g, CX - tw / 2 - 14, 411, tw + 28, 36, 16, 0.56);
    g.fillStyle = css(mix(col, WHITE, 0.25));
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
    const lh = 34, bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 32, bh = lines.length * lh + 14;
    const by = lines.length >= 3 ? 46 : lines.length === 2 ? 52 : 66;
    this.panel(g, CX - bw / 2, by, bw, bh, 20, 0.69);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, CX, by + 7 + (i + 0.5) * lh));
  }
}
