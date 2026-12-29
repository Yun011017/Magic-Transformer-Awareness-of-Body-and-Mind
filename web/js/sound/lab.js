// 聲音試聽室（sound-lab.html）：看網頁與圓形螢幕的動作配音效、選聲線、比較、盲聽、匯出選版。只影響試聽，不會送到裝置。
import { PETS } from '../pets/data.js';
import { VOICES, MOODS, SCHEMA_VERSION, SOUND_PACK, perform, moodLevel } from './voices.js';
import { render } from './synth.js';
import { play, stop, setVolume, setSmallSpeaker } from './player.js';
import { ScreenView } from './screen_view.js';
import { SYSTEM, SETS, GROUPS, versionsOf, systemLayers } from './system.js';
import { CLASSIC, playClassic, stopClassic } from './classic.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const nameOf = (id) => PETS.find((p) => p.id === id).name;
const KEY = 'magic-voice-lab';
const TUNE = { pitch: 0, speed: 1, gain: 1 };
const LIMITS = { pitch: [-6, 6, 1], speed: [0.7, 1.4, 0.05], gain: [0.3, 1.5, 0.05] };
const FMT = { pitch: (v) => `${v > 0 ? '+' : ''}${v} 半音`, speed: (v) => `${Math.round(v * 100)}%`, gain: (v) => `${Math.round(v * 100)}%` };
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>';

// ---------- 保存 ----------
const blank = () => ({ pack: SOUND_PACK, volume: 60, pet: PETS[0].id, picks: {}, tune: {}, favs: [], blind: [], timing: 'peak', small: true, sys: {}, sysNote: '' });
let S = blank();
try { const d = JSON.parse(localStorage.getItem(KEY)) || {}; S = { ...S, ...clean(d.pack === SOUND_PACK ? d : notesOnly(d)) }; } catch {}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
// 聲音重做過以後，舊的 A／B 指的是別的聲音：只留備註和盲聽紀錄，請使用者重選
function notesOnly(d) {
  const picks = {};
  for (const id in VOICES) if (d.picks?.[id]?.note) picks[id] = { note: d.picks[id].note };
  return { ...d, picks, tune: {}, favs: [] };
}
// 只留認得的角色、版本和範圍內的數值
function clean(d) {
  const r = {}, slot = (k) => { const [p, s, more] = String(k).split(':'); return !more && p in VOICES && ['A', 'B', 'act'].includes(s); };
  if (d.volume >= 0 && d.volume <= 100) r.volume = +d.volume;
  if (Object.hasOwn(VOICES, d.pet)) r.pet = d.pet;
  if (['start', 'peak'].includes(d.timing)) r.timing = d.timing;
  if (typeof d.small === 'boolean') r.small = d.small;
  if (d.sys) { r.sys = {}; for (const k in SYSTEM) if (versionsOf(k).includes(d.sys[k])) r.sys[k] = d.sys[k]; }
  if (d.sysNote) r.sysNote = String(d.sysNote).slice(0, 500);
  if (d.picks) {
    r.picks = {};
    for (const id in VOICES) { const p = d.picks[id]; if (p) r.picks[id] = { voice: ['A', 'B'].includes(p.voice) ? p.voice : null, action: ['keep', 'change'].includes(p.action) ? p.action : null, screen: ['keep', 'change'].includes(p.screen) ? p.screen : null, note: String(p.note || '').slice(0, 500) }; }
  }
  if (d.tune) {
    r.tune = {};
    for (const k in d.tune) if (slot(k)) { r.tune[k] = {}; for (const n in TUNE) { const v = Number(d.tune[k]?.[n] ?? TUNE[n]); r.tune[k][n] = Number.isFinite(v) ? Math.min(LIMITS[n][1], Math.max(LIMITS[n][0], v)) : TUNE[n]; } }
  }
  if (Array.isArray(d.favs)) r.favs = [...new Set(d.favs.filter(slot))];
  if (Array.isArray(d.blind)) r.blind = d.blind.filter((b) => b && Array.isArray(b.rounds)).slice(-20).map((b) => ({ device: String(b.device || '').slice(0, 20), date: String(b.date || '').slice(0, 20), rounds: b.rounds.filter((q) => q?.pet in VOICES).map((q) => ({ pet: q.pet, guess: q.guess in VOICES ? q.guess : null })) })).filter((b) => b.rounds.length);
  return r;
}
const pickOf = (id) => (S.picks[id] ||= { voice: null, action: null, screen: null, note: '' });
const tuneOf = (key) => S.tune[key] || TUNE;
const layersOf = (id, slot) => (slot === 'act' ? VOICES[id].action : VOICES[id].call[slot]).layers;

// ---------- 播放 ----------
let lit = null;
function light(btn) { lit?.classList.remove('playing'); lit = btn || null; lit?.classList.add('playing'); }
function silence() { queue++; show = null; hops = null; stopUi(); stop(); stopClassic(); light(null); }
function sound(id, slot, { mood = 'greet', aux, level = 1, btn, layers, tag = '' } = {}) {
  const key = `${id}:${slot}`, t = tuneOf(key);
  if (btn) light(btn);
  return play(`${key}:${mood}${tag}`, layers || (slot === 'act' ? layersOf(id, slot) : perform(layersOf(id, slot), mood)), {
    pitch: t.pitch, speed: t.speed, gain: t.gain * level * moodLevel(mood), aux, onend: () => { if (btn && lit === btn) light(null); },
  });
}
const chosen = (id) => pickOf(id).voice || 'A';

// 依序播放；中途按別的就停
let queue = 0;
async function playAll(list) {
  silence();
  const me = queue;
  for (const [id, mood, btn] of list) {
    if (me !== queue) return;
    if (id !== S.pet) choosePet(id, false);
    face(mood);
    const d = sound(id, mood === 'act' ? 'act' : chosen(id), { mood: mood === 'act' ? 'greet' : mood, btn });
    await new Promise((r) => setTimeout(r, d * 1000 + 350));
  }
}

// ---------- 動作配音效：動畫演到那一格才發聲 ----------
// dev：'web' 3D 角色、'screen' 圓形螢幕。同一個角色兩邊的動作不同，動作音各有一套
let dev = 'web', stage = null, view = null, show = null, thumbs = {}, faceTimer = 0, nowTimer = 0;
const signOf = (d, id = S.pet) => (d === 'web' ? { ...VOICES[id].action, peak: VOICES[id].peak } : VOICES[id].screen);
let saidAt = 0;
function caption(text) { // 幾乎同時的兩個聲音寫在一起
  const t = performance.now(), both = t - saidAt < 60 && $('now').textContent;
  saidAt = t;
  $('now').textContent = both ? `${both}＋${text}` : text; $('now').classList.remove('off');
  clearTimeout(nowTimer);
  nowTimer = setTimeout(() => $('now').classList.add('off'), 700);
}
function hot(i) {
  for (const e of document.querySelectorAll(`#sign [data-cue="${i}"]`)) { e.classList.add('hot'); setTimeout(() => e.classList.remove('hot'), 450); }
}
function call(mood, text) { sound(S.pet, chosen(S.pet), { mood }); caption(text || `叫聲：${MOODS[mood].name}`); }
function effect(layers, tag, level, text) { sound(S.pet, 'act', { aux: true, level, layers, tag: `#${tag}` }); caption(text); }
const landing = (n, text = '落地') => effect(VOICES[S.pet].step, 'step', [0.6, 0.4, 0.25][n] ?? 0.25, n ? `${text}，更輕` : text);

// 招牌動作：進度從 last 走到 k 之間的聲音都放出來
function beginSign(d, silent) {
  const v = signOf(d);
  show = { d, id: S.pet, last: -1, cues: v.cues.map(([at, level, layers, text], i) => ({ at, i, run: () => effect(layers || v.layers, d + i, level * 0.7, text) })) };
  if (!silent) show.cues.unshift({ at: S.timing === 'peak' ? v.peak : 0, i: 'call', run: () => call('greet', `叫聲：${VOICES[S.pet].call[chosen(S.pet)].name}`) });
}
function progress(k) {
  if (!show) return;
  for (const c of show.cues) if (c.at <= k && c.at > show.last) { c.run(); hot(c.i); }
  show.last = k;
  const head = document.querySelector('#sign .track b');
  if (head) head.style.left = `${k * 100}%`;
}

// ---------- 網頁：3D 角色 ----------
let hops = null;
const WEB_MOVES = [
  ['happy', '開心彈跳', '開心地叫一聲，落地輕輕三下，之後安靜'],
  ['curious', '好奇', '睜大眼睛的那一刻，尾音往上問'],
  ['comfort', '縮起來、需要安撫', '縮起來時輕輕低低地哼一聲'],
  ['sleepy', '打瞌睡', '閉上眼睛時拉長、帶氣音'],
];
function webMove(m) {
  silence();
  if (!stage) { sound(S.pet, chosen(S.pet), { mood: m === 'sign' ? 'greet' : m }); return; }
  setFace('calm', null);
  stage.pet.act = -1;
  if (m === 'sign') {
    stage.pet.act = 0;
    stage.lookAtViewer();
    beginSign('web');
    tickWeb();
    return;
  }
  face(m, m === 'comfort' ? 4500 : 3200);
  call(m);
  if (m === 'happy') { hops = { n: 0, beat: null }; tickHops(); }
}
function tickWeb() {
  if (show?.d !== 'web') return;
  const k = stage.pet.act;
  if (stage.def.id !== show.id || k < 0) { show = null; return; }
  progress(k);
  requestAnimationFrame(tickWeb);
}
// 開心時身高是 |sin(4.2t)|（core.js），每過一個半週期就是落地一次
function tickHops() {
  if (!hops) return;
  const beat = Math.floor(stage.clock.elapsedTime * 4.2 / Math.PI);
  if (hops.beat !== null && beat !== hops.beat && stage.pet.w.happy > 0.4) { landing(hops.n); hops.n++; }
  hops.beat = beat;
  if (hops.n < 3 && stage.petState === 'happy') requestAnimationFrame(tickHops); else hops = null;
}

// ---------- 圓形螢幕 ----------
const SCREEN_MOVES = [
  ['tap', '點一下', '先叫一聲、跳兩下，再接招牌動作；20 秒內再點會改成撒嬌'],
  ['petted', '撫摸', '確認在摸才軟軟哼一聲，放開後撒嬌不重複叫'],
  ['cuddle', '撒嬌', '連叫兩段，第二段拖長'],
  ['curious', '歪頭湊近', '湊過來時尾音往上問'],
  ['fling', '甩出去', '碰到圓框才有碰撞聲，慢慢貼邊不響'],
  ['protest', '一直戳', '第一下有回應，戳太多就小聲抗議'],
  ['comfort', '訊號變化明顯，縮起來', '後退的第一拍輕輕低哼'],
  ['listen', '原地歪頭聆聽', '刻意安靜，像在等你說話'],
];
function screenEvent(e, data) {
  if (dev !== 'screen' || tab === 'system') return; // 系統音效頁只聽系統的聲音
  if (e === 'act') beginSign('screen', data.afterTap); // 點一下時已經叫過，招牌動作只留動作音
  else if (e === 'progress') { if (show?.d === 'screen') { progress(data); if (data >= 1) show = null; } }
  else if (e === 'tap') { show = null; if (performance.now() - lastCall > 800) { lastCall = performance.now(); call('happy', '叫聲：被點到，開心'); } }
  else if (e === 'land') landing(data);
  else if (e === 'hit') effect(VOICES[S.pet].step, 'step', 0.8, '碰到圓框');
  else if (e === 'listen') caption('安靜聽你說');
  else if (e === 'idle') show = null;
  else call(e);
}
let lastCall = 0;
function screenMove(m) { silence(); lastCall = 0; if (view?.ready) view.play(m); }
async function openScreen() {
  view ||= new ScreenView($('screen'), screenEvent, sysEvent);
  if (view.id === S.pet && view.ready) return;
  $('screenMsg').hidden = false; $('screenMsg').textContent = '圓形螢幕載入中…';
  try { if (await view.setPet(S.pet)) $('screenMsg').hidden = true; } catch (err) { console.error(err); view.id = null; $('screenMsg').textContent = '圓形螢幕載入失敗，請重新整理再試'; }
}

// ---------- 網頁動作／螢幕動作這兩頁 ----------
function renderMoves() {
  const id = S.pet, v = signOf(dev), p = pickOf(id), slot = dev === 'web' ? 'action' : 'screen', run = dev === 'web' ? webMove : screenMove;
  $('movesHead').replaceChildren(el('h2', { textContent: `${nameOf(id)}在${dev === 'web' ? '網頁' : '圓形螢幕'}上` }), el('p', { textContent: dev === 'web' ? '按動作，左邊會演給你看，也可以直接點左邊的角色。' : '左邊跑的是螢幕那份程式，可以直接點、摸、拖，聲音會跟著反應。' }));
  const at = S.timing === 'peak' ? v.peak : 0, all = [{ k: at, i: 'call', text: `叫聲 ${VOICES[id].call[chosen(id)].name}` }, ...v.cues.map(([k, , , text], i) => ({ k, i, text }))].sort((a, b) => a.k - b.k);
  const track = el('div', { className: 'track' }, el('b'));
  const list = el('ul', { className: 'cues' });
  for (const c of all) {
    const dot = el('i', { className: c.i === 'call' ? 'call' : '' }); dot.style.left = `${c.k * 100}%`; dot.dataset.cue = c.i; track.append(dot);
    const b = el('button', { className: c.i === 'call' ? 'call' : '', textContent: c.text, onclick: () => { silence(); if (c.i === 'call') call('greet', c.text); else { const [, level, layers] = v.cues[c.i]; effect(layers || v.layers, dev + c.i, level, c.text); } } });
    b.dataset.cue = c.i; list.append(el('li', {}, b));
  }
  const row = el('div', { className: 'row' });
  for (const [val, label] of [['keep', '保留'], ['change', '需要修改']]) { const b = el('button', { textContent: label, className: p[slot] === val ? 'on' : '', onclick: () => { p[slot] = p[slot] === val ? null : val; save(); renderMoves(); } }); b.setAttribute('aria-pressed', p[slot] === val); row.append(b); }
  const timing = el('div', { className: 'row' }, el('span', { className: 'timing', textContent: '叫聲放在' }));
  for (const [val, label] of [['peak', '動作最高點'], ['start', '一開始']]) { const b = el('button', { textContent: label, className: S.timing === val ? 'on' : '', onclick: () => { S.timing = val; save(); renderMoves(); } }); b.setAttribute('aria-pressed', S.timing === val); timing.append(b); }
  const go = el('button', { className: 'play primary', innerHTML: PLAY, onclick: () => run('sign') });
  go.setAttribute('aria-label', '播放招牌動作');
  $('sign').className = `card${p[slot] === 'keep' ? ' chosen' : ''}`;
  $('sign').replaceChildren(el('div', { className: 'card-main' }, go, el('div', {}, el('h3', { textContent: '招牌動作' }), el('p', { textContent: v.note }))), track, list, timing, row);
  $('moves').replaceChildren(...(dev === 'web' ? WEB_MOVES : SCREEN_MOVES).map(([m, name, note]) => { const b = el('button', { onclick: () => run(m) }, el('b', { textContent: name }), el('small', { textContent: note })); b.dataset.move = m; return b; }));
  $('smallBtn').parentElement.hidden = dev !== 'screen';
  $('smallBtn').classList.toggle('on', S.small); $('smallBtn').setAttribute('aria-pressed', S.small);
  $('note2').value = p.note;
}
$('smallBtn').onclick = () => { S.small = !S.small; setSmallSpeaker(S.small); save(); renderMoves(); };
$('note2').oninput = (e) => { pickOf(S.pet).note = e.target.value.slice(0, 500); save(); };

function setFace(state, mood) { stage.setPetState(state); stage.pet.setMood(mood); }
function face(mood, ms = 2200) {
  if (!stage || !(mood in MOODS)) return;
  const F = { curious: ['calm', 'curious'], happy: ['happy', null], petted: ['happy', null], cuddle: ['happy', null], protest: ['comfort', null], comfort: ['comfort', null], sleepy: ['calm', 'sleep'] }[mood] || ['calm', null];
  setFace(...F);
  clearTimeout(faceTimer);
  faceTimer = setTimeout(() => setFace('calm', null), ms);
}
async function load3D() {
  try {
    const { PetStage } = await import('../pets/stage.js');
    thumbs = PetStage.renderThumbs(128);
    const st = new PetStage($('stage'), { transparent: true, live: true, insets: { top: 0.08, bottom: 0.1 } });
    st.quiet = true; // 不自動表演，畫面動的時候一定有對應的聲音
    st.setPet(S.pet);
    st.on('poke', () => webMove('sign'));
    stage = st;
    window.soundLab = { stage, state: () => S, view: () => view };
    $('stageMsg').remove();
    renderPets();
  } catch (err) {
    console.error(err);
    $('stageMsg').textContent = '這個瀏覽器開不了 3D 畫面，聲音仍可正常試聽';
  }
}

// ---------- 系統音效：九隻共用。網頁用小面板示範，螢幕讓螢幕程式走到那個狀態 ----------
let tab = 'web', sysDev = 'web', sysNow = null, uiTimers = [];
const NUM = SETS, sysPick = (k) => S.sys[k] || null;
function sysSound(key, o = {}, text = SYSTEM[key].name) {
  const set = sysNow?.set || 'A', gain = SYSTEM[key].level;
  if (set === 'O' && SYSTEM[key].old) { const [kind, i] = SYSTEM[key].old; stop(); playClassic(kind, key === 'breath' && o.phase === 'out' ? 1 : i); } else {
    const v = set === 'O' ? 'A' : set;
    play(`sys:${v}:${key}:${o.step ?? ''}${o.phase ?? ''}${o.ms ?? ''}`, systemLayers(key, v, o), { gain });
  }
  caption(text);
}
const PHASE = { in: ['吸氣，漸漸升高', 4000], out: ['吐氣，漸漸降低', 6000] };
function sysEvent(e, data) {
  if (tab !== 'system' || dev !== 'screen' || !sysNow) return;
  const k = sysNow.key;
  if (e === 'beat') { if (k === 'heart') sysSound('heart', { step: data }, `心跳${['', '，GSR 有變化', '，GSR 變化明顯'][data]}`); return; }
  if (e === 'hold') { if (k === 'breath') caption('停住，安靜'); return; }
  if (PHASE[e]) { if (k === 'breath') sysSound('breath', { phase: e, ms: PHASE[e][1] }, PHASE[e][0]); return; }
  if (e === k || (k === 'breath' && e === 'calm')) sysSound(e);
}
// 網頁這邊的畫面示範：文字照主畫面的，不會真的連線或傳資料
function stopUi() { uiTimers.forEach(clearTimeout); uiTimers = []; sysNow = null; }
function ui(o) {
  if ('chip' in o) $('uiChip').textContent = o.chip;
  if ('btn' in o) $('uiBtn').textContent = o.btn;
  if ('text' in o) $('uiText').textContent = o.text;
  if ('bar' in o) $('uiBar').style.width = `${o.bar}%`;
  if ('on' in o) { $('uiSwitch').classList.toggle('on', o.on); }
  $('uiBtn').classList.toggle('down', !!o.down);
}
const base0 = { chip: '螢幕未連線', btn: '同步到變身器螢幕', text: '', bar: 0, on: false };
const linked = { ...base0, chip: 'Wi-Fi 已連線' };
const say = (key, o, text) => () => sysSound(key, o, text);
const hello = () => face('happy', 1800);
const other = () => PETS[(PETS.findIndex((p) => p.id === S.pet) + 1) % PETS.length].id;
const WEB_UI = {
  tap: [[0, linked], [500, { down: true }, say('tap')], [650, {}]],
  on: [[0, { ...linked, btn: '模擬小喇叭' }], [500, { on: true }, say('on')]],
  off: [[0, { ...linked, on: true }], [500, { on: false }, say('off')]],
  change: [[0, { ...linked, text: '換角色' }, () => stage?.setPet(other())], [900, {}, () => { stage?.setPet(S.pet); hello(); sysSound('change'); }]],
  link: [[0, { ...base0, chip: '連線中…' }], [1000, { chip: 'Wi-Fi 已連線' }, say('link')]],
  unlink: [[0, linked], [900, { chip: '螢幕未連線' }, say('unlink')]],
  send: [[0, { ...linked, btn: '同步中…', text: '準備素材…' }], ...[25, 50, 75].map((n, i) => [700 * (i + 1), { text: `同步中 ${n}%`, bar: n }, say('send', { step: i }, `同步中 ${n}%`)]), [2800, { text: '同步中 99%', bar: 99 }]],
  done: [[0, { ...linked, btn: '同步中…', text: '同步中 90%', bar: 90 }], [900, { btn: '同步到變身器螢幕', text: '✓ 螢幕已收到這套搭配', bar: 100 }, () => { hello(); sysSound('done'); }]],
  set: [[0, { ...linked, btn: '套用設定' }], [400, { down: true }], [1000, { text: '✓ 設定已套用' }, say('set')]],
  fail: [[0, { ...linked, btn: '同步中…', text: '同步中 40%', bar: 40 }], [900, { btn: '重新嘗試', text: '同步失敗。螢幕會維持原本的樣子，這套搭配也還在。', bar: 0 }, say('fail')]],
  finger: [[0, { ...linked, btn: '開始建立基準（10 秒）', text: '共鳴連結中…請放上手指' }], [900, { text: '✦ 共鳴連結成功！' }, say('finger')]],
  begin: [[0, { ...linked, btn: '開始建立基準（10 秒）' }], [500, { down: true }], [650, { text: '記錄中，請保持放鬆…' }, say('begin')], ...[1, 2, 3, 4].map((n) => [650 + n * 700, { bar: n * 7 }])],
  base: [[0, { ...linked, btn: '開始建立基準（10 秒）', text: '記錄中，請保持放鬆…', bar: 85 }], [500, { bar: 93 }], [1000, { btn: '重新建立基準', text: '基準建立好了！我記住你了 ✨', bar: 100 }, () => { hello(); sysSound('base'); }]],
};
async function playSys(key, set) {
  silence();
  sysNow = { key, set };
  for (const b of document.querySelectorAll('#sysList [data-ver]')) b.classList.toggle('playing', b.dataset.ver === `${key}:${set}`);
  if (dev === 'screen') { try { await view?.playSys(key, other()); } catch (err) { console.error(err); $('now').textContent = '這個畫面載入失敗，請再按一次'; } return; }
  stage?.pet && setFace('calm', null);
  for (const [t, o, run] of WEB_UI[key]) uiTimers.push(setTimeout(() => { ui(o); run?.(); }, t));
}
function choose(key, set) { if (S.sys[key] === set) delete S.sys[key]; else S.sys[key] = set; save(); renderSystem(); }
function renderSystem() {
  const list = Object.keys(SYSTEM).filter((k) => SYSTEM[k].on.includes(sysDev)), n = Object.keys(SYSTEM).filter(sysPick).length;
  for (const b of $('sysDev').children) { b.classList.toggle('on', b.dataset.dev === sysDev); b.setAttribute('aria-pressed', b.dataset.dev === sysDev); }
  $('sysCount').textContent = `已選 ${n}／${Object.keys(SYSTEM).length}`;
  $('sysList').replaceChildren(...Object.entries(GROUPS).flatMap(([g, title]) => {
    const keys = list.filter((k) => SYSTEM[k].group === g);
    return keys.length ? [el('h3', { className: 'sub', textContent: title }), ...keys.map((k) => {
      const d = SYSTEM[k], row = el('div', { className: 'vers' });
      for (const v of versionsOf(k)) {
        const go = el('button', { innerHTML: PLAY, onclick: () => playSys(k, v) }), pick = el('button', { textContent: NUM[v], className: sysPick(k) === v ? 'on' : '', onclick: () => choose(k, v) });
        go.append(el('span', { textContent: NUM[v] })); go.dataset.ver = `${k}:${v}`; go.setAttribute('aria-label', `播放${d.name}，${NUM[v]}`);
        if (sysNow?.key === k && sysNow.set === v) go.classList.add('playing');
        pick.textContent = sysPick(k) === v ? '已選' : '選'; pick.setAttribute('aria-label', `${d.name}選${NUM[v]}`); pick.setAttribute('aria-pressed', sysPick(k) === v);
        row.append(el('span', { className: 'ver' }, go, pick));
      }
      return el('article', { className: 'sys' }, el('div', {}, el('b', { textContent: d.name }), el('small', { textContent: d.when })), row);
    })] : [];
  }));
  $('sysNote').value = S.sysNote;
  $('sysSmall').hidden = sysDev !== 'screen'; $('sysSmall').classList.toggle('on', S.small); $('sysSmall').setAttribute('aria-pressed', S.small);
}
for (const b of $('sysDev').children) b.onclick = () => { sysDev = b.dataset.dev; openTab('system'); };
for (const b of document.querySelectorAll('[data-all]')) b.onclick = () => { for (const k in SYSTEM) S.sys[k] = b.dataset.all; save(); renderSystem(); };
$('sysNote').oninput = (e) => { S.sysNote = e.target.value.slice(0, 500); save(); };
$('sysSmall').onclick = () => { S.small = !S.small; setSmallSpeaker(S.small); save(); renderSystem(); };

// ---------- 逐隻選聲 ----------
function choosePet(id, quiet = true) {
  if (quiet) silence();
  S.pet = id;
  stage?.setPet(id);
  save(); renderPets(); renderPick(); renderMoves();
  if (dev === 'screen') openScreen();
}
function renderPets() {
  $('stage').style.setProperty('--pet', PETS.find((p) => p.id === S.pet).color);
  $('pets').replaceChildren(...PETS.map((p) => {
    const i = el('i'), v = pickOf(p.id).voice;
    if (thumbs[p.id]) i.style.backgroundImage = `url(${thumbs[p.id]})`;
    const b = el('button', { className: p.id === S.pet ? 'on' : '', onclick: () => choosePet(p.id) }, i, p.name, el('small', { textContent: v ? `選 ${v}` : '' }));
    b.setAttribute('aria-pressed', p.id === S.pet);
    return b;
  }));
}
function drawWave(canvas, id, slot) {
  const t = tuneOf(`${id}:${slot}`), x = render(layersOf(id, slot), t), W = 480, H = 80, g = canvas.getContext('2d'), n = 96, span = 32000 * 1.05;
  canvas.width = W; canvas.height = H; // 每張圖都是同樣的時間長度，看得出誰長誰短
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent');
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = Math.floor(i * span / n); j < (i + 1) * span / n && j < x.length; j++) m = Math.max(m, Math.abs(x[j]));
    const h = Math.max(2, Math.min(1, m * 1.5) * H);
    g.globalAlpha = m > 0.004 ? 1 : 0.18;
    g.fillRect(i * W / n, (H - h) / 2, W / n - 2, h);
  }
}
function card(id, slot) {
  const key = `${id}:${slot}`, d = VOICES[id].call[slot], p = pickOf(id);
  const wave = el('canvas', { className: 'wave' }), btn = el('button', { className: 'play primary', innerHTML: PLAY });
  btn.setAttribute('aria-label', `播放 ${d.name}`);
  btn.dataset.key = key;
  btn.onclick = () => { silence(); sound(id, slot, { btn }); };
  const fav = el('button', { className: 'fav' + (S.favs.includes(key) ? ' on' : ''), textContent: S.favs.includes(key) ? '已收藏' : '收藏候選' });
  fav.onclick = () => { S.favs = S.favs.includes(key) ? S.favs.filter((k) => k !== key) : [...S.favs, key]; save(); renderPick(); };
  const row = el('div', { className: 'row' });
  const option = (label, on, set) => { const b = el('button', { textContent: label, className: on ? 'on' : '', onclick: () => { set(); save(); renderPets(); renderPick(); } }); b.setAttribute('aria-pressed', on); row.append(b); };
  option(p.voice === slot ? '正式版' : '選為正式版', p.voice === slot, () => { p.voice = p.voice === slot ? null : slot; });

  row.append(fav);

  const tune = el('div', { className: 'tune' });
  for (const [k, label] of [['pitch', '音高'], ['speed', '速度'], ['gain', '音量']]) {
    const [min, max, step] = LIMITS[k], iid = `t-${id}-${slot}-${k}`, out = el('output', { textContent: FMT[k](tuneOf(key)[k]) });
    const input = el('input', { type: 'range', id: iid, min, max, step, value: tuneOf(key)[k] });
    input.oninput = () => { S.tune[key] = { ...tuneOf(key), [k]: +input.value }; out.textContent = FMT[k](+input.value); };
    input.onchange = () => { save(); drawWave(wave, id, slot); silence(); sound(id, slot, { btn }); };
    tune.append(el('label', { htmlFor: iid, textContent: label }), input, out);
  }
  const reset = el('button', { textContent: '調回預設', onclick: () => { delete S.tune[key]; opened.add(key); save(); renderPick(); } });
  const more = el('details', { open: opened.has(key), ontoggle: () => opened[more.open ? 'add' : 'delete'](key) }, el('summary', { textContent: S.tune[key] ? '微調（已調整）' : '微調' }), tune, reset);
  const title = `叫聲 ${slot}：${d.name}`;
  drawWave(wave, id, slot);
  return el('article', { className: 'card' + (p.voice === slot ? ' chosen' : '') },
    el('div', { className: 'card-main' }, btn, el('div', {}, el('h3', { textContent: title }), el('p', { textContent: d.note }), wave)), row, more);
}
const opened = new Set();
function renderPick() {
  const id = S.pet, v = VOICES[id];
  $('petHead').replaceChildren(el('h2', { textContent: `${nameOf(id)}「${v.say}」` }), el('p', { textContent: v.feel }));
  $('cards').replaceChildren(...['A', 'B'].map((s) => card(id, s)));
  $('note').value = pickOf(id).note;
}
$('note').oninput = (e) => { pickOf(S.pet).note = e.target.value.slice(0, 500); save(); };

// ---------- 換角色、換表情 ----------
const COLS = { ...Object.fromEntries(Object.entries(MOODS).map(([k, m]) => [k, m.name])), act: '網頁動作音' };
function renderMatrix() {
  const cell = {}, head = el('tr', {}, el('th'));
  for (const c in COLS) head.append(el('th', {}, el('button', { textContent: COLS[c], title: `九隻依序播「${COLS[c]}」`, onclick: () => playAll(PETS.map((p) => [p.id, c, cell[p.id + c]])) })));
  const body = el('tbody');
  for (const p of PETS) {
    const tr = el('tr', {}, el('th', {}, el('button', { textContent: p.name, title: `${p.name}依序播所有表情`, onclick: () => playAll(Object.keys(COLS).map((c) => [p.id, c, cell[p.id + c]])) })));
    for (const c in COLS) {
      const b = (cell[p.id + c] = el('button', { innerHTML: PLAY, onclick: () => playAll([[p.id, c, b]]) }));
      b.setAttribute('aria-label', `${p.name} ${COLS[c]}`);
      tr.append(el('td', {}, b));
    }
    body.append(tr);
  }
  $('matrix').replaceChildren(el('thead', {}, head), body);
}

// ---------- 盲聽：每隻兩次，隨機順序 ----------
let quiz = null;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hits = (r) => r.rounds.filter((q) => q.guess === q.pet).length;
function mixups(rounds) {
  const n = {};
  for (const q of rounds) if (q.guess && q.guess !== q.pet) { const k = [q.pet, q.guess].sort().map(nameOf).join('和'); n[k] = (n[k] || 0) + 1; }
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k}（${c} 次）`).join('、');
}
function renderBlind() {
  const box = $('blind');
  if (!quiz) {
    const dev = el('select', { id: 'device' }, ...['電腦喇叭', '手機喇叭', '耳機', '實體小喇叭'].map((t) => el('option', { textContent: t })));
    box.replaceChildren(el('h2', { textContent: '只靠聲音，認得出是哪一隻嗎？' }), el('p', { textContent: '九隻各播兩次，順序隨機，共 18 題。先到「逐隻選聲」把九隻都聽過一輪再來。' }),
      el('label', { className: 'note', textContent: '這次用什麼聽' }, dev),
      el('div', { className: 'row' }, el('button', { className: 'primary', textContent: '開始盲聽', onclick: () => {
        quiz = { device: dev.value, rounds: shuffle([...PETS, ...PETS].map((p) => ({ pet: p.id, guess: null }))), i: 0, open: false };
        renderBlind(); ask();
      } })));
    if (S.blind.length) box.append(el('h3', { textContent: '之前的結果' }), ...S.blind.slice().reverse().map((r) => el('p', { textContent: `${r.date}　${r.device}：${r.rounds.length} 題對 ${hits(r)} 題${mixups(r.rounds) ? `，混淆 ${mixups(r.rounds)}` : ''}` })));
    return;
  }
  const q = quiz.rounds[quiz.i], bar = el('i'), last = quiz.i === quiz.rounds.length - 1;
  bar.style.width = `${(quiz.i + (quiz.open ? 1 : 0)) / quiz.rounds.length * 100}%`;
  const next = () => {
    if (!last) { quiz.i++; quiz.open = false; renderBlind(); ask(); return; }
    const d = new Date(), r = { device: quiz.device, date: `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, rounds: quiz.rounds };
    S.blind = [...S.blind, r].slice(-20); quiz = null; save(); renderBlind();
    box.prepend(el('p', { className: 'big', textContent: `${r.rounds.length} 題對 ${hits(r)} 題` }), el('p', { textContent: mixups(r.rounds) ? `最常混淆：${mixups(r.rounds)}` : '沒有把任何兩隻認錯' }));
  };
  box.replaceChildren(el('div', { className: 'bar' }, bar), el('h2', { textContent: `第 ${quiz.i + 1} 題，這是誰？` }),
    el('div', { className: 'row' }, el('button', { textContent: '重播', onclick: ask }), quiz.open ? el('button', { className: 'primary', textContent: last ? '看結果' : '下一題', onclick: next }) : el('button', { textContent: '不知道，揭曉', onclick: () => answer(null) }), el('button', { textContent: '結束', onclick: () => { silence(); quiz = null; renderBlind(); } })),
    el('div', { className: 'answers' }, ...PETS.map((p) => el('button', { textContent: p.name, disabled: quiz.open, className: quiz.open ? (p.id === q.pet ? 'right' : p.id === q.guess ? 'wrong' : '') : '', onclick: () => answer(p.id) }))),
    el('p', { textContent: quiz.open ? (q.guess === q.pet ? `答對了，是${nameOf(q.pet)}` : `是${nameOf(q.pet)}`) : '' }));
}
function ask() { silence(); const id = quiz.rounds[quiz.i].pet; sound(id, chosen(id), {}); }
function answer(id) { quiz.rounds[quiz.i].guess = id; quiz.open = true; renderBlind(); }

// ---------- 選版清單、匯出匯入 ----------
function renderSummary() {
  const done = PETS.filter((p) => pickOf(p.id).voice).length;
  const tuned = (k) => { const t = S.tune[k]; return t ? `（音高 ${FMT.pitch(t.pitch)}、速度 ${FMT.speed(t.speed)}、音量 ${FMT.gain(t.gain)}）` : ''; };
  const rows = PETS.map((p) => {
    const k = pickOf(p.id);
    return el('tr', {}, el('td', {}, el('button', { textContent: p.name, onclick: () => { choosePet(p.id); openTab('pick'); } })), el('td', { textContent: k.voice ? `${k.voice} ${VOICES[p.id].call[k.voice].name}${tuned(`${p.id}:${k.voice}`)}` : '還沒選' }),
      ...['action', 'screen'].map((x) => el('td', { textContent: { keep: '保留', change: '需要修改' }[k[x]] || '還沒選' })), el('td', { textContent: k.note }));
  });
  const sys = Object.entries(SYSTEM).map(([k, d]) => el('tr', {}, el('td', { textContent: d.name }), el('td', { textContent: d.on.map((x) => ({ web: '網頁', screen: '螢幕' })[x]).join('、') }), el('td', { textContent: SETS[S.sys[k]] || '還沒選' })));
  $('summary').replaceChildren(el('h2', { textContent: `已選定 ${done}／9 隻的叫聲` }), el('p', { textContent: '選完後把 JSON 傳給 Claude，就會照這份接到網站和圓形螢幕。' }),
    el('table', { className: 'list' }, el('thead', {}, el('tr', {}, ...['角色', '叫聲', '網頁動作音', '螢幕動作音', '備註'].map((t) => el('th', { textContent: t })))), el('tbody', {}, ...rows)),
    el('h3', { className: 'sub', textContent: '系統音效' }), el('table', { className: 'list' }, el('thead', {}, el('tr', {}, ...['時機', '用在', '選擇'].map((t) => el('th', { textContent: t })))), el('tbody', {}, ...sys)));
  if (S.sysNote) $('summary').append(el('p', { textContent: `備註：${S.sysNote}` }));
}
function exported() {
  const tune = (k) => { const t = tuneOf(k); return { gain: t.gain, pitchSemitones: t.pitch, speed: t.speed }; };
  return JSON.stringify({
    type: 'magic-pet-voice-picks', schemaVersion: SCHEMA_VERSION, soundPackVersion: SOUND_PACK, callTiming: S.timing,
    pets: PETS.map(({ id }) => { const p = pickOf(id); return { petId: id, voiceId: p.voice && `${id}.call.${p.voice}`, ...(p.voice && tune(`${id}:${p.voice}`)), action: { voiceId: `${id}.action`, decision: p.action, ...tune(`${id}:act`) }, screenAction: { voiceId: `${id}.screen`, decision: p.screen }, note: p.note }; }),
    system: { voices: Object.fromEntries(Object.keys(SYSTEM).map((k) => [k, S.sys[k] || null])), sets: SETS, note: S.sysNote },
    lab: { sys: S.sys, sysNote: S.sysNote, picks: S.picks, tune: S.tune, favs: S.favs, blind: S.blind, timing: S.timing },
  }, null, 2);
}
function importText(text) {
  try {
    const d = JSON.parse(text);
    if (d?.type !== 'magic-pet-voice-picks' || !d.lab) throw new Error('這不是試聽室匯出的檔案');
    if (d.schemaVersion > SCHEMA_VERSION) throw new Error('這份檔案是比較新的格式');
    S = { ...blank(), volume: S.volume, pet: S.pet, ...clean({ ...(d.soundPackVersion === SOUND_PACK ? d.lab : notesOnly(d.lab)), volume: undefined, pet: undefined }) };
    save(); refresh();
    $('ioMsg').textContent = `匯入完成${d.soundPackVersion !== SOUND_PACK ? `。這份是聲音包 ${d.soundPackVersion} 選的，現在是 ${SOUND_PACK}，只帶入備註，請重新選聲音` : ''}`;
  } catch (err) { $('ioMsg').textContent = `匯入失敗：${err instanceof SyntaxError ? '內容不是完整的 JSON' : err.message}`; }
}
$('exportBtn').onclick = async () => {
  const filename = 'pet-voice-picks.json', data = exported();
  try {
    if (window.claude?.use) { // 放在 claude.ai 上預覽時，下載要透過它
      const d = await window.claude.use('downloads');
      if (!d) throw new Error('這裡不能下載，請改用「複製 JSON」');
      await d.save({ filename, data });
    } else {
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      el('a', { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    $('ioMsg').textContent = `已匯出 ${filename}`;
  } catch (err) { $('ioMsg').textContent = `沒有下載：${err.message}`; }
};
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(exported()); $('ioMsg').textContent = '已複製'; } catch { $('paste').value = exported(); $('paste').select(); $('ioMsg').textContent = '瀏覽器不讓我複製，內容放在下面的欄位，請自己複製'; }
};
$('importFile').onchange = async (e) => { const f = e.target.files[0]; if (f) importText(await f.text()); e.target.value = ''; };
$('pasteBtn').onclick = () => importText($('paste').value);
let sure = 0;
$('resetBtn').onclick = (e) => {
  const b = e.currentTarget;
  if (!sure) { b.textContent = '再按一次就清除'; sure = setTimeout(() => { sure = 0; b.textContent = '清除全部選擇'; }, 3000); return; }
  clearTimeout(sure); sure = 0; b.textContent = '清除全部選擇';
  S = { ...blank(), volume: S.volume, pet: S.pet }; save(); refresh(); $('ioMsg').textContent = '已清除';
};

// ---------- 第一版 18 個音效 ----------
let old = new Set();
try { old = new Set(JSON.parse(localStorage.getItem('magic-sounds') || '[]')); } catch {}
$('classic').append(...CLASSIC.flatMap((c) => [el('h3', { textContent: c.name }), el('div', { className: 'row' }, ...c.versions.flatMap((n, i) => {
  const key = `${c.id}-${i}`, heart = el('button', { className: 'fav' + (old.has(key) ? ' on' : ''), textContent: old.has(key) ? '♥' : '♡', onclick: () => {
    old.has(key) ? old.delete(key) : old.add(key);
    heart.textContent = old.has(key) ? '♥' : '♡'; heart.classList.toggle('on', old.has(key));
    try { localStorage.setItem('magic-sounds', JSON.stringify([...old])); } catch {}
  } });
  heart.setAttribute('aria-label', `收藏 ${n}`);
  return [el('button', { textContent: n, onclick: () => { silence(); playClassic(c.id, i); } }), heart];
}))]));

// ---------- 分頁與共用控制 ----------
function openTab(id) {
  silence();
  for (const b of $('tabs').children) { b.classList.toggle('on', b.dataset.tab === id); b.setAttribute('aria-current', b.dataset.tab === id ? 'page' : 'false'); }
  tab = id;
  const moves = id === 'web' || id === 'screen', withPet = moves || id === 'system' || id === 'pick' || id === 'compare';
  dev = id === 'screen' || (id === 'system' && sysDev === 'screen') ? 'screen' : 'web';
  $('main').classList.toggle('system', id === 'system');
  $('ui').hidden = !(id === 'system' && dev === 'web');
  if (id === 'system') { ui(base0); renderSystem(); }
  view?.leaveSys?.();
  for (const s of document.querySelectorAll('[data-page]')) s.hidden = s.dataset.page !== (moves ? 'moves' : id);
  $('show').hidden = document.querySelector('.side').hidden = !withPet; // 盲聽時不能看到角色
  $('main').classList.toggle('solo', !withPet);
  $('stage').hidden = dev === 'screen'; $('device3').hidden = dev !== 'screen';
  $('now').textContent = '';
  setSmallSpeaker(dev === 'screen' && S.small);
  if (view) view.active = dev === 'screen';
  if (moves) renderMoves();
  if (id === 'pick') renderPick();
  if (dev === 'screen') { openScreen(); view.active = true; }
  try { history.replaceState(null, '', `#${id}`); } catch {}
  if (id === 'blind') { quiz = null; renderBlind(); }
  if (id === 'result') renderSummary();
}
for (const b of $('tabs').children) b.onclick = () => openTab(b.dataset.tab);
const startTab = () => { const h = location.hash.slice(1); return [...$('tabs').children].some((b) => b.dataset.tab === h) ? h : 'web'; };
addEventListener('hashchange', () => openTab(startTab()));
const vol = $('volume');
const applyVolume = () => { $('volumeOut').textContent = `${S.volume}%`; setVolume(S.volume / 100); };
vol.value = S.volume;
vol.oninput = () => { S.volume = +vol.value; applyVolume(); save(); };
$('stopAll').onclick = silence;
// 切到別的分頁就停，回來也不補播
document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
function refresh() { renderPets(); renderPick(); renderSummary(); }

applyVolume(); refresh(); renderMatrix(); openTab(startTab());
load3D();
