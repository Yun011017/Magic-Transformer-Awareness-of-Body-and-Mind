// 圓形預覽的「看會動的樣子」：直接在網頁裡跑螢幕那份程式（screen_sim.js，由 firmware/amoled_beibei 編出來），
// 放進同一份角色素材，所以動作、台詞、字的位置都和真的螢幕一樣。
import { localSec } from './health_log.js';

const SCR = 466;
const RISE = [0, 0.07, 0.18];     // 示意訊號：平穩、有變化、變化明顯（GSR 比基準高幾伏特）
const RATE = [72, 84, 96];

let loading = null;
function loadSim() {
  // screen_sim.js 約 0.5 MB，按了才下載
  return (loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('./screen_sim.js?v=10', import.meta.url).href;
    s.onload = () => resolve(window.makeSim);
    s.onerror = () => { s.remove(); loading = null; reject(new Error('動態預覽載入失敗，請重新整理再試；從感測器板打開的網頁沒有這項功能。')); };
    document.head.append(s);
  }));
}

export class ScreenLive {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SCR;
    this.g = this.canvas.getContext('2d');
    this.on = false;
    this.level = 0;
    this.feed = null;       // 有接訊號來源時：() => ({ finger, bpm, gsr, beats })
    this.reset();
  }
  reset() { this.beats = 0; this.phase = 0; this.wait = 0; this.last = 0; }

  async start({ pack, show }, settings) {
    const make = await loadSim();
    if (!this.sim) { this.sim = await make(); this.sim._sim_boot(); }
    const s = this.sim;
    this.apply(settings);
    // 健康紀錄那幾頁放示範資料（真的螢幕才有自己的紀錄）
    s.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'clock', now: localSec(), demo: true })]);
    const load = (data) => {
      const p = s._malloc(data.length);
      s.HEAPU8.set(data, p);
      const ok = s._sim_load(p, data.length);
      s._free(p);
      return ok;
    };
    const ok = load(pack);
    if (ok && show) load(show);
    if (!ok) throw new Error('這套素材在螢幕上打不開，請換一套再試。');
    s._sim_board(0);
    this.reset();
    this.level = 0;
    this.skip(4);                    // 跳過換裝的歡呼
    s._sim_board(1);
    if (!this.feed?.()) this.skip(19);   // 示意訊號：直接跳到建立好基準之後
    this.on = true;
  }
  stop() { this.on = false; if (this.sim) this.sim._sim_touch(0, 0, 0); }

  // 螢幕倒著放時真的螢幕會把畫面轉 180 度；預覽一律正著看
  apply(settings) {
    this.sim?.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'settings', rev: (this.rev = (this.rev || 0) + 1), ...settings, flip: false })]);
  }
  touch(x, y, down) { if (this.on) this.sim._sim_touch(Math.round(x), Math.round(y), down ? 1 : 0); }

  skip(sec) {
    this.quiet = true;
    this.sim._sim_skip(1);
    for (let i = 0; i < sec * 50; i++) this.step(20);
    this.sim._sim_skip(0);
    this.quiet = false;
  }
  step(ms) {
    const s = this.sim, real = this.feed?.();
    this.wait += ms;
    if (!real) {
      this.phase += (RATE[this.level] / 60000) * ms;
      if (this.phase >= 1) { this.phase -= 1; this.beats++; }
    }
    if (this.wait >= 40) {
      this.wait = 0;
      if (real?.board) {   // 感測器板的判斷也一起給，才會和真的螢幕一樣
        const b = real.board;
        s.ccall('sim_data', null, ['string'], [JSON.stringify({ gsr: real.gsr, bpm: real.bpm, beats: b.hb, hb: b.hb, level: b.level, settle: real.settle, worn: +b.worn, base: b.base, bv: b.gsr, bp: 50 })]);
      } else if (real) s._sim_frame(real.gsr, real.bpm, real.beats);
      else s._sim_frame(0.52 + RISE[this.level], RATE[this.level], this.beats);
    }
    s._sim_step(ms);
    // 螢幕程式每次發聲會印一行「# sound: 名字」
    for (const line of s.ccall('sim_out', 'string', [], []).split('\n')) if (!this.quiet && line.startsWith('# sound: ')) this.onSound?.(line.slice(9).trim());
  }
  // 每一幀呼叫；約 30 FPS，接近真的螢幕。兩個預覽共用，同一時刻只會前進一次
  tick(now) {
    const ms = Math.min(60, now - this.last);
    if (ms < 24) return;
    this.last = now;
    this.step(Math.round(ms));
    this.g.putImageData(new ImageData(new Uint8ClampedArray(this.sim.HEAPU8.buffer, this.sim._sim_rgba(), SCR * SCR * 4), SCR), 0, 0);
  }
}
