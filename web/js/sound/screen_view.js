// 圓形螢幕那一邊：跑螢幕韌體的網頁版（screen_sim.js），依「角色現在在做什麼」通知要發什麼聲音。
// 聲音只看狀態變化，不看按了哪個按鈕，所以直接在畫面上點、摸、拖也會有對應的聲音；之後韌體接音效也照這個規則。
import { actOf } from '../screen_moves.js';

// 從放上手指（或變緊繃）到事件發生前約一秒，要快轉幾秒；事件本身仍由螢幕程式決定
const WAIT = { base: 12, invite: 11, care: 14, stretch: 59 };
const SCR = 466, MID = SCR / 2, PACKS = 1; // PACKS 和 screen_page.js 一致
// 編號是 firmware/amoled_beibei/appearance.h 的 PetClip、pet_player.h 的手勢
const CLIP = { smile: 3, pout: 4, curious: 5, comfort: 7, poke: 8, coy: 9, listenL: 10, listenR: 12, act: 14 };
const G_PET = 2, G_FLING = 4;
// 韌體印出的台詞 → 系統事件。台詞換了才印一次，所以不會重複響
const SAYS = [['共鳴連結成功', 'finger'], ['正在認識你', 'begin'], ['記住你的平靜', 'base'], ['一起深呼吸', 'invite'], ['慢慢吸氣', 'in'], ['停住', 'hold'], ['慢慢吐氣', 'out'], ['我也覺得好平靜', 'calm'], ['心跳有點快', 'care'], ['起來伸展', 'stretch'], ['收到新的設定', 'set']];
export const actMs = (id) => actOf({ id }).ms;

function script(src) {
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error(`${src} 載入失敗`)); document.head.append(s); });
}

// 放在 claude.ai 預覽時不能帶 .bin，改帶同名的 .json（內容是 base64 字串）
async function packOf(id) {
  let r = await fetch(`screen/${id}-bare.bin?v=${PACKS}`);
  if (r.ok) return new Uint8Array(await r.arrayBuffer());
  r = await fetch(`screen/${id}-bare.json`);
  if (!r.ok) throw new Error(`角色素材 ${r.status}`);
  return Uint8Array.from(atob(await r.json()), (c) => c.charCodeAt(0));
}

export class ScreenView {
  // on(event, data)：'act' 招牌開始／'progress' 招牌進度 0–1／'tap'／'land' 落地第幾下／'hit' 碰到圓框／
  //                  'petted'／'curious'／'cuddle'／'protest'／'comfort'／'listen'／'idle'
  // 沒人理的時候角色會自己動一動，那些動作保持安靜
  // onSys(event, data)：系統事件，另外有 'link'／'unlink'／'done' 換上新造型／'beat' 心跳（data＝第幾級）／'boot'／'eco'
  constructor(canvas, on, onSys = () => {}) {
    this.onSys = onSys; this.script = []; this.rev = 0; this.quiet = false;
    this.canvas = canvas; this.pen = canvas.getContext('2d'); this.idle = 0;
    this.on = (e, data) => { if (this.idle < 8000) on(e, data); };
    this.ready = false; this.active = false; this.demo = null; this.packs = new Map(); this.job = 0; this.last = 0;
    const at = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * (SCR - 1), ((e.clientY - r.top) / r.height) * (SCR - 1)].map(Math.round); };
    let down = false;
    canvas.addEventListener('pointerdown', (e) => { if (!this.ready) return; canvas.setPointerCapture(e.pointerId); down = true; this.idle = 0; this.demo = null; if (!this.inSys) this.leaveBoard(); this.sim._sim_touch(...at(e), 1); });
    canvas.addEventListener('pointermove', (e) => { if (down) { this.idle = 0; this.sim._sim_touch(...at(e), 1); } });
    for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, (e) => { if (down) this.sim._sim_touch(...at(e), 0); down = false; });
  }

  async setPet(id) {
    const mine = ++this.job;
    this.ready = false; this.id = id; this.demo = null;
    if (!this.sim) {
      this.booting ||= (async () => {
        await script('js/screen_sim.js?v=10');
        const s = await window.makeSim();
        s._sim_boot();
        return s;
      })();
      this.sim = await this.booting;
      if (!this.rev) this.settings();
      requestAnimationFrame((t) => this.frame(t));
    }
    if (!this.packs.has(id)) {
      this.packs.set(id, await packOf(id));
    }
    if (mine !== this.job) return false;
    this.script = []; this.inSys = false;
    if (this.dark) this.settings();
    this.wear(id);
    this.board = 0; this.sim._sim_board(0);
    this.skip(7); // 跳過換裝的歡呼
    this.reset();
    this.ready = true;
    return true;
  }

  wear(id) {
    const s = this.sim, pack = this.packs.get(id), p = s._malloc(pack.length);
    s.HEAPU8.set(pack, p);
    const ok = s._sim_load(p, pack.length);
    s._free(p);
    if (!ok) throw new Error('這套素材在螢幕上打不開');
  }
  // 預設是上下顛倒裝的，這裡轉正；深呼吸只做一輪，試聽不用等三輪
  settings(o = {}) { this.dark = !!o.eco; this.sim.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'settings', rev: ++this.rev, flip: false, bright: 78, stretchMin: 120, rounds: 1, eco: false, ...o })]); }

  // ---------- 模擬 ----------
  step(ms) {
    const s = this.sim;
    s._sim_board(this.board);
    if (this.board) {
      this.phase += (this.bpm / 60000) * ms;
      if (this.finger && this.phase >= 1) { this.phase -= 1; this.beats++; if (!this.quiet) this.onSys('beat', this.gsr > 0.12 ? 2 : this.gsr > 0.03 ? 1 : 0); }
      if ((this.wait += ms) >= 40) { this.wait = 0; s._sim_frame(0.8 + this.gsr, this.finger ? this.bpm : 0, this.beats); }
    }
    s._sim_step(ms);
    for (const line of s.ccall('sim_out', 'string', [], []).split('\n')) {
      if (this.quiet || !line.startsWith('# say: ')) continue;
      const hit = SAYS.find(([t]) => line.includes(t));
      if (hit) this.onSys(hit[1]);
    }
  }
  skip(sec) { this.quiet = true; this.sim._sim_skip(1); for (let i = 0; i < sec * 50; i++) this.step(20); this.sim._sim_skip(0); this.quiet = false; }
  leaveBoard() { if (this.board) { this.board = 0; this.skip(3.4); this.reset(); } }
  reset() { this.clip = -1; this.kind = 0; this.was = 0; this.ms = 0; this.lands = 0; this.wonder = false; this.idle = 0; }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const real = Math.min(60, now - this.last);
    if (real < 24) return; // 約 30 FPS，接近真的螢幕
    this.last = now;
    if (this.ready && this.active) this.advance(Math.round(real));
  }
  advance(ms) {
    if (this.demo) {
      const d = this.demo;
      d.t += ms / 1000;
      const [x, y, on] = d.path(Math.min(1, d.t / d.sec), d.t);
      const end = d.t >= d.sec;
      this.sim._sim_touch(Math.round(x), Math.round(y), end ? 0 : on ?? 1);
      if (end) this.demo = null;
    }
    if (this.script.length) {
      this.clock += ms;
      while (this.script.length && this.clock >= this.script[0][0]) this.script.shift()[1]();
    }
    this.step(ms);
    this.idle += ms;
    this.watch(ms);
    const s = this.sim;
    const b = this.off ? 0 : s._sim_bright() / 255; // 省電、開機時畫面真的會變暗
    this.canvas.style.filter = b >= 0.7 ? '' : `brightness(${b ? 0.35 + 0.65 * Math.min(1, b / 0.78) : 0})`;
    this.pen.putImageData(new ImageData(new Uint8ClampedArray(s.HEAPU8.buffer, s._sim_rgba(), SCR * SCR * 4), SCR), 0, 0);
  }

  // ---------- 狀態變化 → 聲音事件 ----------
  watch(ms) {
    const st = this.sim._sim_state(), clip = st % 100, kind = Math.floor(st / 100), was = this.clip;
    const changed = clip !== was, hands = kind !== this.kind;
    this.clip = clip; this.kind = kind;
    if (changed) this.ms = 0; else this.ms += ms;
    if (hands && kind === G_PET) { this.was = 'pet'; this.on('petted'); }
    if (kind === G_FLING && clip === CLIP.curious && changed) this.on('hit');
    if (changed && !kind) {
      if (clip === CLIP.act) { this.on('act', { afterTap: this.was === 'tap' }); this.was = 0; }
      this.wonder = clip === CLIP.curious;
      if (clip === CLIP.coy && !this.was) this.on('cuddle'); // 摸完、點完接著撒嬌時已經叫過了
      if (clip === CLIP.pout) this.on('protest');
      if (clip === CLIP.comfort) this.on('comfort');
      if (clip === CLIP.listenL || clip === CLIP.listenR) this.on('listen');
    }
    // 接著感測器時，好奇可能只是縮起來前的過渡，等一下確定了才出聲
    if (this.wonder && clip === CLIP.curious && this.ms >= (this.board ? 400 : 0)) { this.wonder = false; this.on('curious'); }
    if (changed && clip === CLIP.poke) { this.was = 'tap'; this.lands = 0; this.on('tap'); }
    // 被點之後跳兩下，落地在 300、600 ms
    if (clip === CLIP.poke) while (this.lands < 2 && this.ms >= (this.lands + 1) * 300) this.on('land', this.lands++);
    if (clip === CLIP.act) this.on('progress', Math.min(1, this.ms / actMs(this.id)));
    if (changed && clip < CLIP.smile) { this.was = 0; this.on('idle'); }
  }

  // ---------- 播放動作 ----------
  play(move) {
    if (!this.ready) return;
    this.leaveSys();
    this.leaveBoard();
    this.sim._sim_touch(0, 0, 0);
    this.sim._sim_move(-1);
    this.skip(0.4);
    this.reset();
    const hand = (sec, path) => { this.demo = { sec, t: 0, path }; };
    ({
      sign: () => this.sim._sim_move(CLIP.act),
      tap: () => hand(0.12, () => [MID, 260]),
      curious: () => this.sim._sim_move(CLIP.curious),
      cuddle: () => this.sim._sim_move(CLIP.coy),
      listen: () => this.sim._sim_move(CLIP.listenL),
      petted: () => hand(1.9, (k) => [MID + Math.sin(k * 26) * 34, 235]),
      fling: () => hand(0.24, (k) => [205 + k * 200, 255 - k * 60]),
      protest: () => hand(1.75, (k, t) => [MID, 260, t % 0.34 < 0.12 ? 1 : 0]),
      comfort: () => { this.plug(); this.skip(19); this.reset(); this.gsr = 0.18; this.bpm = 92; },
    })[move]();
  }

  // ---------- 系統事件：讓螢幕程式真的走到那個狀態 ----------
  plug(finger = 1) { Object.assign(this, { board: 1, finger, bpm: 70, gsr: 0, phase: 0, wait: 0, beats: 0 }); }
  leaveSys() { this.script = []; this.off = false; this.inSys = false; if (this.dark) { this.settings(); this.skip(3.4); } }
  /** @param {string} key system.js 的事件；other 同步示範時，換裝前先穿的角色 */
  async playSys(key, other) {
    if (!this.ready) return;
    const mine = ++this.job;
    if (key === 'done' && !this.packs.has(other)) this.packs.set(other, await packOf(other));
    if (mine !== this.job) return;
    this.demo = null; this.leaveSys(); this.leaveBoard();
    this.sim._sim_touch(0, 0, 0); this.sim._sim_move(-1); this.skip(0.4);
    this.inSys = true; this.clock = 0;
    const at = (...list) => { this.script = list; }, tense = () => { this.plug(); this.skip(19); this.gsr = 0.18; };
    ({
      link: () => at([700, () => { this.plug(0); this.onSys('link'); }]),
      unlink: () => { this.plug(0); this.skip(2); at([900, () => { this.board = 0; this.onSys('unlink'); }]); },
      done: () => { this.wear(other); this.skip(4); at([900, () => { this.wear(this.id); this.onSys('done'); }]); },
      set: () => at([700, () => this.settings()]),
      finger: () => { this.plug(0); this.skip(2); at([800, () => { this.finger = 1; }]); },
      begin: () => { this.plug(); this.skip(2); },
      base: () => { this.plug(); this.skip(WAIT.base); },
      heart: () => { this.plug(); this.skip(19); at([4500, () => { this.gsr = 0.06; }], [9000, () => { this.gsr = 0.18; }], [13500, () => { this.finger = 0; }]); },
      invite: () => { tense(); this.skip(WAIT.invite); },
      breath: () => { tense(); this.skip(WAIT.invite + 3); at([500, () => this.sim._sim_touch(MID, 260, 1)], [620, () => this.sim._sim_touch(MID, 260, 0)]); },
      calm: () => { tense(); this.skip(WAIT.invite + 3); this.sim._sim_touch(MID, 260, 1); this.skip(0.12); this.sim._sim_touch(MID, 260, 0); this.skip(10.8); },
      care: () => { this.plug(); this.skip(19); this.bpm = 112; this.skip(WAIT.care); },
      stretch: () => { this.settings({ stretchMin: 1 }); this.plug(); this.skip(WAIT.stretch); },
      boot: () => { this.off = true; at([700, () => { this.off = false; this.onSys('boot'); }]); },
      eco: () => at([800, () => { this.onSys('eco'); this.settings({ eco: true }); }]),
    })[key]();
    this.reset();
  }
}
