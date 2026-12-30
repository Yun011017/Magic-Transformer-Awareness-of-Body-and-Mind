// 網頁的聲音：主畫面（main.js）和角色頁（pets/demo.js）共用。
// - 預設關著，按「開啟聲音」才會出聲（瀏覽器也規定要先按過）；開關和音量存在瀏覽器裡，兩頁通用
// - 角色：點牠會叫，招牌動作演到那一格才放動作音；沒人理時牠自己表演，保持安靜
// - 系統音效：sys('done') 這樣呼叫；名字見 system.js
// - 同一件事只由一邊出聲：螢幕連著、而且會出聲時由螢幕負責，見 screenPlays
import { play, stop, setVolume } from './player.js';
import { soundOf, PICKS } from './bank.js';
import { VOICES } from './voices.js';
import { SONGS, scoreOf, humOf, calmOf, beatAt } from './songs.js';

const KEY = 'magicSound';
const S = { on: false, vol: 40 };
try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) { S.on = !!d.on; if (d.vol >= 0 && d.vol <= 100) S.vol = +d.vol; } } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const SCREEN_TOO = ['finger', 'begin', 'base', 'done', 'set']; // 螢幕自己也會響的

export const sound = {
  screenPlays: () => false,
  stop,
  // 圓形螢幕預覽印出的聲音名字；stop 是表演提早結束
  fromScreen(name) {
    if (name === 'stop') stop('song');
    else this.play(name, { aux: /\.(step|act|heart)/.test(name) });
  },
  play(name, { aux = false, level = 1, onend } = {}) {
    if (!S.on || document.hidden || navigator.userActivation?.hasBeenActive === false) return; // 還沒按過任何東西時瀏覽器不讓出聲
    const { layers, gain, tune } = soundOf(name);
    play(name, layers, { ...tune, gain: gain * level, aux, song: /\.(song|hum|calm)$/.test(name), onend });
    return true;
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
    if (this.singing) return;                  // 唱歌時不插嘴
    const now = performance.now();
    if (now - (this.callAt ?? -1e9) < 800 || now - (this.sysAt ?? -1e9) < 1200) return;
    this.callAt = now;
    this.play(`${id}.${mood}`);
  },
};

/** 讓舞台上的角色出聲 */
export function attachPet(stage) {
  let show = null, hops = null, state = stage.petState, mood = null, moodAt = -1e9;
  // 互動時哼一句自己的歌：點牠輪到、摸久一點、穿上整套新造型。安撫、呼吸時不唱；建立基準時唱另一段（calm）
  // 摸久一點哼的歌隔 30 秒才會再哼；換套裝每次都唱
  let humAt = -1e9, humNo = 0, dressAt = 0;   // dressAt：換好套裝、等著開唱的時間，0 表示沒有
  const hush = () => { if (sound.singing === 'hum') { sound.singing = false; stop('song'); } };
  const hum = (why) => {
    const id = stage.def.id, s = SONGS[id], part = humOf(id), now = performance.now();
    if (stage.show || stage.quiet || stage.petState === 'comfort' || (why === 'pet' && now - humAt < 30000)) return;
    const no = ++humNo;                        // 被下一段接掉的歌，結束時不要動到新的這一段
    if (sound.play(`${id}.hum`, { onend: () => { if (no === humNo && sound.singing === 'hum') sound.singing = false; } })) sound.singing = 'hum';
    else if (why !== 'tap') return;            // 聲音關著：只有點牠時跳舞
    humAt = now;
    if (why === 'pet') { stage.moves.swing = (t) => (beatAt(s, (t - now) / 1000) / s.dance.every) * Math.PI * 2; return; }
    stage.startShow({ ...s.dance, twist: why === 'dressed' ? 0.8 : s.dance.twist, hum: true, beatAt: (t) => beatAt(s, t), seconds: part.seconds + 0.3, mouth: (t) => part.notes.some((n) => n.sung && t >= n.t && t < n.t + n.d * 0.8) });
  };
  stage.on('hum', hum);
  // 建立基準的十秒：輕輕唱、小幅搖擺，讓人放鬆。螢幕自己會唱的時候，網頁只跳舞
  let calmTimer = 0;
  stage.on('calm', (on) => {
    clearTimeout(calmTimer);
    if (!on) { if (stage.show?.calm) stage.stopShow(); return; }
    calmTimer = setTimeout(() => {             // 等「開始記錄」的音效響完
      if (stage.petState === 'comfort' || !stage.quiet) return;
      const id = stage.def.id, d = SONGS[id].dance, part = calmOf(id), sung = part.notes.filter((n) => n.sung);
      stage.stopShow();
      const no = ++humNo;
      if (!sound.screenPlays() && sound.play(`${id}.calm`, { onend: () => { if (no === humNo && sound.singing === 'hum') sound.singing = false; } })) sound.singing = 'hum';
      stage.startShow({ every: d.every, sway: d.sway * 0.8, hop: d.hop * 0.35, twist: d.twist * 0.6, hum: true, calm: true, beatAt: part.beatAt, seconds: part.seconds + 1.5, mouth: (t) => sung.some((n) => t >= n.t && t < n.t + n.d * 0.8) });
    }, 500);
  });
  // 換上套裝：停掉正在哼的，等換裝的音效響完再唱；連續換的時候只唱最後一套。「才藝表演」唱到一半就讓牠唱完
  const stopHum = () => { if (stage.show?.hum) stage.stopShow(); hush(); };
  stage.on('dressed', () => { if (stage.show && (!stage.show.hum || stage.show.calm)) return; stopHum(); dressAt = performance.now() + 700; });
  const singDressed = () => {
    if (!dressAt || performance.now() < dressAt) return;
    if (stage.pet.act >= 0 || stage.moves?.kind === 'act' || stage.drag) return; // 招牌動作演完、手放開再唱
    dressAt = 0;
    if (stage.show && (!stage.show.hum || stage.show.calm)) return;
    stopHum();
    hum('dressed');
  };
  stage.on('show', (on, done) => { if (!on && !done) hush(); });
  stage.on('state', (s) => { if (s === 'comfort') hush(); });
  stage.on('pet', () => { hush(); dressAt = 0; show = hops = null; sound.sys('change'); });
  stage.on('accessories', (e) => { if (!e.petChanged) sound.sys('change'); });
  // 圓形螢幕上的動作：有人碰牠才出聲，自己動的時候安靜；歪頭聽的時候也安靜
  stage.on('move', (kind, auto) => {
    if (auto) return;
    const id = stage.def.id;
    if (kind === 'act') {
      show = { id, last: -1, at: () => stage.moves.at('act'), cues: VOICES[id].screen.cues.map(([at], i) => ({ at, run: () => sound.play(`${id}.act${i}`, { aux: true }) })) };
      sound.call(id, 'happy');
    }
    if (kind === 'hit') sound.play(`${id}.step`, { aux: true });
    if (kind === 'pout') { hush(); sound.callAt = -1e9; }  // 戳太多下，一定要抗議
    const mood = { coy: 'cuddle', pet: 'petted', pout: 'protest' }[kind];
    if (mood) sound.call(id, mood);
  });
  stage.on('poke', () => {
    const id = stage.def.id;
    if (stage.petState === 'comfort') { sound.call(id, 'comfort'); return; } // 安撫時不鬧牠
    if (stage.moves?.kind || stage.show) return;             // 由上面的 move 出聲
    if (stage.pet.act < 0) { sound.call(id, 'happy'); return; }
    const v = VOICES[id], first = stage.pet.act < 0.05;
    if (!first) return;                        // 正在表演時再點，不重來
    show = { id, last: -1, at: () => stage.pet.act, cues: v.action.cues.map(([at], i) => ({ at, run: () => sound.play(`${id}.web${i}`, { aux: true }) })) };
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
    singDressed();
    if (show) {
      const k = stage.def.id === show.id ? show.at() : -1;
      if (k < 0) show = null;
      else { for (const c of show.cues) if (c.at <= k && c.at > show.last) c.run(); show.last = k; }
    }
    if (pet.mood !== mood) { mood = pet.mood; if (mood === 'curious') feel('curious'); if (mood === 'sleep' && performance.now() - loaded > 3000) feel('sleepy'); }
    // 開心時身高是 |sin(4.2t)|（core.js），每過一個半週期落地一次；只有前三下出聲
    if (stage.petState === 'happy' && pet.act < 0 && !sound.singing && seen()) {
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
    if (e.target.closest('button') && !e.target.closest('.sound-btn, .show-btn') && performance.now() - (sound.sysAt ?? -1e9) > 60) sound.play('sys.tap', { aux: true });
  });
  document.addEventListener('change', (e) => { if (e.target.type === 'checkbox') sound.play(e.target.checked ? 'sys.on' : 'sys.off', { aux: true }); });
}

/**
 * 「才藝表演」按鈕：角色唱自己的歌、跟著節拍跳舞。再按一次、點角色、換角色就停。
 * @param {(text: string, ms: number) => void} say 顯示台詞
 */
export function mountShow(box, stage, say) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn show-btn' });
  const label = () => { const on = stage.show && !stage.show.hum; b.textContent = on ? '⏹ 停止表演' : '🎵 才藝表演'; b.setAttribute('aria-pressed', !!on); };
  b.onclick = () => {
    if (stage.show) { const { hum } = stage.show; stage.stopShow(); if (!hum) return; }
    const id = stage.def.id, s = SONGS[id];
    if (stage.quiet || stage.petState === 'comfort') { say('現在先放鬆，等一下再表演給你看', 3000); return; }
    if (!S.on) soundSwitch?.();                // 按了表演就是想聽，順便把聲音打開
    const score = scoreOf(id), sung = score.notes.filter((n) => n.sung);
    if (!sound.play(`${id}.song`)) return;
    sound.singing = true;
    stage.startShow({ ...s.dance, beatAt: (t) => beatAt(s, t), seconds: score.seconds + 0.6, mouth: (t) => sung.some((n) => t >= n.t && t < n.t + n.d * 0.8) });
    say(`♪ ${s.title}（${s.by}）`, score.seconds * 1000);
  };
  stage.on('show', (on, done) => {
    label();
    if (on || sound.singing !== true) return;
    sound.singing = false;
    if (done) sound.call(stage.def.id, 'happy'); // 唱完叫一聲謝幕
    else stop('song');
    say('', 0);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stage.stopShow(); });
  box.prepend(b);
  label();
}
let soundSwitch = null;

/** 聲音開關＋音量。hello：打開時叫一聲 */
export function mountSoundControl(box, hello) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn sound-btn' });
  const v = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, step: 5, value: S.vol, className: 'sound-vol' });
  v.setAttribute('aria-label', '音量');
  const show = () => { b.textContent = S.on ? '🔊 聲音開' : '🔇 開啟聲音'; b.setAttribute('aria-pressed', S.on); v.hidden = !S.on; setVolume(S.vol / 100); };
  b.onclick = () => { S.on = !S.on; save(); show(); if (S.on) hello?.(); else stop(); };
  soundSwitch = () => { S.on = true; save(); show(); };
  v.oninput = () => { S.vol = +v.value; setVolume(S.vol / 100); save(); };
  v.onchange = () => sound.play('sys.tap');
  box.append(b, v);
  show();
  addEventListener('storage', (e) => { if (e.key !== KEY || !e.newValue) return; try { Object.assign(S, JSON.parse(e.newValue)); v.value = S.vol; show(); if (!S.on) stop(); } catch {} });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }); // 切走就停，回來也不補播
}
