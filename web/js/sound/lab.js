// 聲音試聽室（sound-lab.html）：選聲線、比較、盲聽、匯出選版。只影響試聽，不會送到裝置。
import { PETS } from '../pets/data.js';
import { VOICES, MOODS, SCHEMA_VERSION, SOUND_PACK, perform, moodLevel } from './voices.js';
import { render } from './synth.js';
import { play, stop, setVolume } from './player.js';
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
const blank = () => ({ pack: SOUND_PACK, volume: 60, pet: PETS[0].id, picks: {}, tune: {}, favs: [], blind: [] });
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
  if (d.picks) {
    r.picks = {};
    for (const id in VOICES) { const p = d.picks[id]; if (p) r.picks[id] = { voice: ['A', 'B'].includes(p.voice) ? p.voice : null, action: ['keep', 'change'].includes(p.action) ? p.action : null, note: String(p.note || '').slice(0, 500) }; }
  }
  if (d.tune) {
    r.tune = {};
    for (const k in d.tune) if (slot(k)) { r.tune[k] = {}; for (const n in TUNE) { const v = Number(d.tune[k]?.[n] ?? TUNE[n]); r.tune[k][n] = Number.isFinite(v) ? Math.min(LIMITS[n][1], Math.max(LIMITS[n][0], v)) : TUNE[n]; } }
  }
  if (Array.isArray(d.favs)) r.favs = [...new Set(d.favs.filter(slot))];
  if (Array.isArray(d.blind)) r.blind = d.blind.filter((b) => b && Array.isArray(b.rounds)).slice(-20).map((b) => ({ device: String(b.device || '').slice(0, 20), date: String(b.date || '').slice(0, 20), rounds: b.rounds.filter((q) => q?.pet in VOICES).map((q) => ({ pet: q.pet, guess: q.guess in VOICES ? q.guess : null })) })).filter((b) => b.rounds.length);
  return r;
}
const pickOf = (id) => (S.picks[id] ||= { voice: null, action: null, note: '' });
const tuneOf = (key) => S.tune[key] || TUNE;
const layersOf = (id, slot) => (slot === 'act' ? VOICES[id].action : VOICES[id].call[slot]).layers;

// ---------- 播放 ----------
let lit = null;
function light(btn) { lit?.classList.remove('playing'); lit = btn || null; lit?.classList.add('playing'); }
function silence() { queue++; show = null; stop(); stopClassic(); light(null); }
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

// ---------- 3D 角色：動畫演到那一格才發聲 ----------
let stage = null, show = null, thumbs = {}, faceTimer = 0;
function startShow() {
  silence();
  const id = S.pet, v = VOICES[id];
  if (!stage) { sound(id, chosen(id), {}); return; }
  setFace('calm', null);
  stage.pet.act = 0;
  stage.lookAtViewer();
  show = { id, last: -1, cues: [[v.callAt, 1, null], ...v.action.cues] };
  tickShow();
}
function tickShow() {
  if (!show) return;
  const k = stage.pet.act;
  if (stage.def.id !== show.id || k < 0) { show = null; return; }
  show.cues.forEach(([at, level, layers], i) => {
    if (at > k || at <= show.last) return;
    if (i === 0) sound(show.id, chosen(show.id), {});
    else sound(show.id, 'act', { aux: true, level: level * 0.7, layers, tag: layers ? `#${i}` : '' });
  });
  show.last = k;
  requestAnimationFrame(tickShow);
}
function setFace(state, mood) { stage.setPetState(state); stage.pet.setMood(mood); }
function face(mood) {
  if (!stage || !(mood in MOODS)) return;
  const F = { curious: ['calm', 'curious'], happy: ['happy', null], petted: ['happy', null], cuddle: ['happy', null], protest: ['comfort', null], comfort: ['comfort', null], sleepy: ['calm', 'sleep'] }[mood] || ['calm', null];
  setFace(...F);
  clearTimeout(faceTimer);
  faceTimer = setTimeout(() => setFace('calm', null), 2200);
}
async function load3D() {
  try {
    const { PetStage } = await import('../pets/stage.js');
    thumbs = PetStage.renderThumbs(128);
    const st = new PetStage($('stage'), { transparent: true, live: true, insets: { top: 0.08, bottom: 0.1 } });
    st.quiet = true; // 不自動表演，畫面動的時候一定有對應的聲音
    st.setPet(S.pet);
    st.on('poke', startShow);
    stage = st;
    window.soundLab = { stage, state: () => S };
    $('stageMsg').remove();
    renderPets();
  } catch (err) {
    console.error(err);
    $('stageMsg').textContent = '這個瀏覽器開不了 3D 畫面，聲音仍可正常試聽';
  }
}

// ---------- 逐隻選聲 ----------
function choosePet(id, quiet = true) {
  if (quiet) silence();
  S.pet = id;
  stage?.setPet(id);
  save(); renderPets(); renderPick();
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
  const key = `${id}:${slot}`, act = slot === 'act', d = act ? VOICES[id].action : VOICES[id].call[slot], p = pickOf(id);
  const wave = el('canvas', { className: 'wave' }), btn = el('button', { className: 'play primary', innerHTML: PLAY });
  btn.setAttribute('aria-label', `播放 ${d.name}`);
  btn.dataset.key = key;
  btn.onclick = () => { silence(); sound(id, slot, { btn }); };
  const fav = el('button', { className: 'fav' + (S.favs.includes(key) ? ' on' : ''), textContent: S.favs.includes(key) ? '已收藏' : '收藏候選' });
  fav.onclick = () => { S.favs = S.favs.includes(key) ? S.favs.filter((k) => k !== key) : [...S.favs, key]; save(); renderPick(); };
  const row = el('div', { className: 'row' });
  const option = (label, on, set) => { const b = el('button', { textContent: label, className: on ? 'on' : '', onclick: () => { set(); save(); renderPets(); renderPick(); } }); b.setAttribute('aria-pressed', on); row.append(b); };
  if (act) {
    option('保留這個動作音', p.action === 'keep', () => { p.action = p.action === 'keep' ? null : 'keep'; });
    option('需要修改', p.action === 'change', () => { p.action = p.action === 'change' ? null : 'change'; });
  } else option(p.voice === slot ? '正式版' : '選為正式版', p.voice === slot, () => { p.voice = p.voice === slot ? null : slot; });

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
  const title = act ? `動作音：${d.name}` : `叫聲 ${slot}：${d.name}`;
  drawWave(wave, id, slot);
  return el('article', { className: 'card' + ((act ? p.action === 'keep' : p.voice === slot) ? ' chosen' : '') },
    el('div', { className: 'card-main' }, btn, el('div', {}, el('h3', { textContent: title }), el('p', { textContent: d.note }), wave)), row, more);
}
const opened = new Set();
function renderPick() {
  const id = S.pet, v = VOICES[id];
  $('petHead').replaceChildren(el('h2', { textContent: `${nameOf(id)}「${v.say}」` }), el('p', { textContent: v.feel }));
  $('cards').replaceChildren(...['A', 'B', 'act'].map((s) => card(id, s)));
  $('note').value = pickOf(id).note;
}
$('note').oninput = (e) => { pickOf(S.pet).note = e.target.value.slice(0, 500); save(); };

// ---------- 換角色、換表情 ----------
const COLS = { ...Object.fromEntries(Object.entries(MOODS).map(([k, m]) => [k, m.name])), act: '動作音' };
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
      el('td', { textContent: (k.action === 'keep' ? '保留' : k.action === 'change' ? '需要修改' : '還沒選') + tuned(`${p.id}:act`) }), el('td', { textContent: k.note }));
  });
  $('summary').replaceChildren(el('h2', { textContent: `已選定 ${done}／9 隻的叫聲` }), el('p', { textContent: '選完後把 JSON 傳給 Claude，就會照這份接到網站和圓形螢幕。' }),
    el('table', { className: 'list' }, el('thead', {}, el('tr', {}, ...['角色', '叫聲', '動作音', '備註'].map((t) => el('th', { textContent: t })))), el('tbody', {}, ...rows)));
}
function exported() {
  const tune = (k) => { const t = tuneOf(k); return { gain: t.gain, pitchSemitones: t.pitch, speed: t.speed }; };
  return JSON.stringify({
    type: 'magic-pet-voice-picks', schemaVersion: SCHEMA_VERSION, soundPackVersion: SOUND_PACK,
    pets: PETS.map(({ id }) => { const p = pickOf(id); return { petId: id, voiceId: p.voice && `${id}.call.${p.voice}`, ...(p.voice && tune(`${id}:${p.voice}`)), action: { voiceId: `${id}.action`, decision: p.action, ...tune(`${id}:act`) }, note: p.note }; }),
    lab: { picks: S.picks, tune: S.tune, favs: S.favs, blind: S.blind },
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
  for (const s of document.querySelectorAll('[data-page]')) s.hidden = s.dataset.page !== id;
  const with3D = id === 'pick' || id === 'compare';
  $('show').hidden = !with3D; // 盲聽時不能看到角色
  $('main').classList.toggle('solo', !with3D);
  if (id === 'blind') { quiz = null; renderBlind(); }
  if (id === 'result') renderSummary();
}
for (const b of $('tabs').children) b.onclick = () => openTab(b.dataset.tab);
const vol = $('volume');
const applyVolume = () => { $('volumeOut').textContent = `${S.volume}%`; setVolume(S.volume / 100); };
vol.value = S.volume;
vol.oninput = () => { S.volume = +vol.value; applyVolume(); save(); };
$('stopAll').onclick = silence;
$('showBtn').onclick = startShow;
// 切到別的分頁就停，回來也不補播
document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
function refresh() { renderPets(); renderPick(); renderSummary(); }

applyVolume(); refresh(); renderMatrix(); openTab('pick');
load3D();
