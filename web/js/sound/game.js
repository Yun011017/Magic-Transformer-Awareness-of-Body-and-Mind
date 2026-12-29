// 網頁的聲音：主畫面（main.js）和角色頁（pets/demo.js）共用。
// - 預設關著，按「開啟聲音」才會出聲（瀏覽器也規定要先按過）；開關和音量存在瀏覽器裡，兩頁通用
// - 角色：點牠會叫，招牌動作演到那一格才放動作音；沒人理時牠自己表演，保持安靜
// - 系統音效：sys('done') 這樣呼叫；名字見 system.js
// - 同一件事只由一邊出聲：螢幕連著、而且會出聲時由螢幕負責，見 screenPlays
import { play, stop, setVolume } from './player.js';
import { soundOf, PICKS } from './bank.js';
import { VOICES } from './voices.js';

const KEY = 'magicSound';
const S = { on: false, vol: 40 };
try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) { S.on = !!d.on; if (d.vol >= 0 && d.vol <= 100) S.vol = +d.vol; } } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const SCREEN_TOO = ['finger', 'begin', 'base', 'done', 'set']; // 螢幕自己也會響的

export const sound = {
  screenPlays: () => false,
  stop,
  play(name, { aux = false, level = 1 } = {}) {
    if (!S.on || document.hidden || navigator.userActivation?.hasBeenActive === false) return; // 還沒按過任何東西時瀏覽器不讓出聲
    const { layers, gain, tune } = soundOf(name);
    play(name, layers, { ...tune, gain: gain * level, aux });
  },
  sys(key) {
    if (SCREEN_TOO.includes(key) && this.screenPlays()) return;
    const now = performance.now();
    if (key === this.sysKey && now - this.sysAt < 300) return; // 一次操作可能通知好幾遍
    this.sysKey = key; this.sysAt = now;
    this.play(`sys.${key}`);
  },
  // 叫聲至少隔 0.8 秒；剛響過系統音效就不插嘴
  call(id, mood) {
    const now = performance.now();
    if (now - (this.callAt ?? -1e9) < 800 || now - (this.sysAt ?? -1e9) < 1200) return;
    this.callAt = now;
    this.play(`${id}.${mood}`);
  },
};

/** 讓舞台上的角色出聲 */
export function attachPet(stage) {
  let show = null, hops = null, state = stage.petState, mood = null, moodAt = -1e9;
  stage.on('pet', () => { show = hops = null; sound.sys('change'); });
  stage.on('accessories', (e) => { if (!e.petChanged) sound.sys('change'); });
  stage.on('poke', () => {
    const id = stage.def.id;
    if (stage.petState === 'comfort') { sound.call(id, 'comfort'); return; } // 安撫時不鬧牠
    if (stage.pet.act < 0) { sound.call(id, 'happy'); return; }
    const v = VOICES[id], first = stage.pet.act < 0.05;
    if (!first) return;                        // 正在表演時再點，不重來
    show = { id, last: -1, cues: v.action.cues.map(([at], i) => ({ at, run: () => sound.play(`${id}.web${i}`, { aux: true }) })) };
    show.cues.push({ at: PICKS.timing === 'start' ? 0 : v.peak, run: () => sound.call(id, 'happy') });
  });
  // 表情由訊號或按鈕改變時叫一聲；訊號在門檻上下跳時，30 秒內不重複同一種
  let said = {};
  const feel = (m) => { if (!seen()) return; const now = performance.now(); if (now - (said[m] ?? -1e9) < 30000 && now - moodAt < 30000) return; said[m] = moodAt = now; sound.call(stage.def.id, m); };
  stage.on('state', (s) => { if (s === state) return; state = s; if (s === 'comfort') feel('comfort'); });
  const seen = () => stage.container.offsetParent !== null;   // 切到螢幕設定頁時舞台看不到，角色也不出聲
  const tick = () => {
    requestAnimationFrame(tick);
    const pet = stage.pet;
    if (show) {
      if (stage.def.id !== show.id || pet.act < 0) show = null;
      else { for (const c of show.cues) if (c.at <= pet.act && c.at > show.last) c.run(); show.last = pet.act; }
    }
    if (pet.mood !== mood) { mood = pet.mood; if (mood === 'curious') feel('curious'); if (mood === 'sleep' && performance.now() - loaded > 3000) feel('sleepy'); }
    // 開心時身高是 |sin(4.2t)|（core.js），每過一個半週期落地一次；只有前三下出聲
    if (stage.petState === 'happy' && pet.act < 0 && seen()) {
      const beat = Math.floor(stage.clock.elapsedTime * 4.2 / Math.PI);
      hops ||= { n: 0, beat };
      if (beat !== hops.beat && pet.w.happy > 0.4 && hops.n < 3) sound.play(`${stage.def.id}.step`, { aux: true, level: [0.6, 0.4, 0.25][hops.n++] });
      hops.beat = beat;
    } else if (stage.petState !== 'happy') hops = null;
  };
  const loaded = performance.now();
  tick();
}

/** 按鈕輕輕一點、勾選框開和關 */
export function mountTaps() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('button') && !e.target.closest('.sound-btn') && performance.now() - (sound.sysAt ?? -1e9) > 60) sound.play('sys.tap', { aux: true });
  });
  document.addEventListener('change', (e) => { if (e.target.type === 'checkbox') sound.play(e.target.checked ? 'sys.on' : 'sys.off', { aux: true }); });
}

/** 聲音開關＋音量。hello：打開時叫一聲 */
export function mountSoundControl(box, hello) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn sound-btn' });
  const v = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, step: 5, value: S.vol, className: 'sound-vol' });
  v.setAttribute('aria-label', '音量');
  const show = () => { b.textContent = S.on ? '🔊 聲音開' : '🔇 開啟聲音'; b.setAttribute('aria-pressed', S.on); v.hidden = !S.on; setVolume(S.vol / 100); };
  b.onclick = () => { S.on = !S.on; save(); show(); if (S.on) hello?.(); else stop(); };
  v.oninput = () => { S.vol = +v.value; setVolume(S.vol / 100); save(); };
  v.onchange = () => sound.play('sys.tap');
  box.append(b, v);
  show();
  addEventListener('storage', (e) => { if (e.key !== KEY || !e.newValue) return; try { Object.assign(S, JSON.parse(e.newValue)); v.value = S.vol; show(); if (!S.on) stop(); } catch {} });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }); // 切走就停，回來也不補播
}
