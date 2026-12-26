import { SimSource, WsSource, SerialSource } from './sources.js';
import { SignalState, CONFIG, LEVEL_TEXT } from './signal.js';
import { drawPpg, drawGsr, drawHistory } from './charts.js';
import { Pet3D } from './pet3d.js';
import { PETS, petById } from './pets/data.js';
import { BACKGROUNDS } from './backgrounds.js';
import {
  CHARACTERS as SCREEN_CHARACTERS, PALETTES, BACKGROUNDS as SCREEN_BACKGROUNDS, BREATHS, DEFAULTS, normalize, validate, toMessage,
  loadSettings, saveSettings, loadLastSync, saveLastSync,
} from './screen_settings.js';
import { ScreenPreview } from './screen_preview.js';
import { ScreenUsbLink, usbSupported } from './screen_usb.js';
import { appearancePixels, sendAppearance } from './screen_appearance.js';
import { mountOutfitPanel } from './pets/outfit_ui.js';
import { mountFavorites } from './pets/favorites.js';

const $ = (id) => document.getElementById(id);

const SCENARIOS = {
  breath: { name: '深呼吸', prompts: ['慢慢吸氣 4 秒…', '停住 2 秒…', '慢慢吐氣 6 秒…'] },
  happy: { name: '想開心的事', prompts: ['閉上眼睛，想一件最近讓你開心的事', '那時候你在哪裡？身邊有誰？', '感受一下現在身體的感覺'] },
  math: { name: '心算挑戰', prompts: ['從 100 開始，每次減 7：100、93…', '繼續往下算，不要停！', '快到了，加油！'] },
  music: { name: '聽音樂', prompts: ['播放一段你喜歡的音樂', '跟著節奏感受身體', '注意寶石顏色的變化'] },
};
const SCENARIO_MS = 30000;

const state = new SignalState();
const pet = new Pet3D($('petCanvas'));
let source = null;
let lastSay = '';
let lineHold = 0;  // 在這個時間之前，對白不會被一般狀態覆蓋
let phase = 'baseline';
let scenarioRun = null; // {key, start}
const scenarioResults = {}; // key -> {bpm, gsrDelta}

// ---------- 訊號來源 ----------
function setStatus(kind, text) {
  const el = $('connStatus');
  el.className = 'status ' + kind;
  el.textContent = text;
}

function onFrame(f) { state.push(f); }

state.on('beat', () => pet.beat());

// ---------- 選擇夥伴（左上角）與背景（右上角） ----------
let petSpec = null;
let thumbs = {};
function setThumb(el, id) {
  const c = PETS.find((x) => x.id === id);
  const grad = c ? `radial-gradient(circle at 50% 40%, #fff, ${c.color})` : 'linear-gradient(135deg, #ffd36e, #ff8fc8)';
  el.style.backgroundImage = thumbs[id] ? `url(${thumbs[id]}), ${grad}` : grad;
  el.classList.toggle('has-img', !!thumbs[id]);
}
let outfit = null; // 配件面板（下面建立）
function closeDocks(except) {
  for (const d of ['petDock', 'bgDock']) {
    if (d === except) continue;
    $(d).classList.remove('open');
    $(d).querySelector('.dock-btn').setAttribute('aria-expanded', 'false');
  }
  if (except !== 'bag') outfit?.setBag(false);
}
function toggleDock(id) {
  closeDocks(id);
  outfit?.setBag(false);
  const open = $(id).classList.toggle('open');
  $(id).querySelector('.dock-btn').setAttribute('aria-expanded', String(open));
}
$('petToggle').addEventListener('click', (e) => { e.stopPropagation(); toggleDock('petDock'); });
$('bgToggle').addEventListener('click', (e) => { e.stopPropagation(); toggleDock('bgDock'); });
document.addEventListener('click', (e) => { if (!e.target.closest('.dock')) closeDocks(); });

function choosePet(id, { keepBg = false } = {}) {
  petSpec = petById(id);
  id = petSpec.id;
  pet.setCharacter(id);
  localStorage.setItem('petId', id);
  document.querySelectorAll('[data-pet]').forEach((b) => b.classList.toggle('active', b.dataset.pet === id));
  markBgRecommend();
  $('petName').textContent = pet.character.name;
  $('petCurName').textContent = pet.character.name;
  setThumb($('petCur'), id);
  lineHold = 0;
}
function chooseBg(id) {
  const bg = BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];
  pet.setBackground(bg.id);
  localStorage.setItem('bgId', bg.id);
  document.querySelectorAll('[data-bg]').forEach((b) => b.classList.toggle('active', b.dataset.bg === bg.id));
  $('bgCurName').textContent = bg.name;
  $('bgCur').style.backgroundImage = bgImage(bg);
}
const bgImage = (bg) => (bg.image ? `url(${bg.image})` : 'radial-gradient(circle at 30% 20%, #3a2a6e, #141a33)');
function petButton(id, name, desc) {
  const b = document.createElement('button');
  b.className = 'pet-chip';
  b.dataset.pet = id;
  b.innerHTML = `<span class="thumb"></span><span class="txt"><b>${name}</b><small>${desc}</small></span>`;
  setThumb(b.querySelector('.thumb'), id);
  b.addEventListener('click', () => { choosePet(id); closeDocks(); });
  $('petList').appendChild(b);
}
for (const c of PETS) petButton(c.id, c.name, c.desc);
for (const bg of BACKGROUNDS) {
  const b = document.createElement('button');
  b.className = 'bg-chip';
  b.dataset.bg = bg.id;
  b.style.backgroundImage = bgImage(bg);
  b.innerHTML = `<em class="tag" hidden></em><span>${bg.name}</span>`;
  b.addEventListener('click', () => { chooseBg(bg.id); closeDocks(); });
  $('bgList').appendChild(b);
}
chooseBg(localStorage.getItem('bgId') || 'room');
choosePet(localStorage.getItem('petId') || PETS[0].id, { keepBg: true });
// 角色縮圖（用 3D 實際畫出來）
setTimeout(() => {
  thumbs = Pet3D.renderThumbs();
  document.querySelectorAll('[data-pet] .thumb').forEach((el) => setThumb(el, el.closest('[data-pet]').dataset.pet));
  setThumb($('petCur'), petSpec.id);
}, 300);
// 角色的推薦背景只是標記，不會自動切換
function markBgRecommend() {
  const cur = pet.character.id;
  document.querySelectorAll('#bgList [data-bg]').forEach((b) => {
    const bg = BACKGROUNDS.find((x) => x.id === b.dataset.bg);
    const tag = b.querySelector('.tag');
    tag.hidden = bg.pet !== cur;
    tag.textContent = '★ 推薦';
  });
}
markBgRecommend();
// 配件：「選擇夥伴」旁的「配件」按鈕（套裝區＋單品背包，和 pets.html 共用同一份搭配）
outfit = mountOutfitPanel(pet.stage, {
  dock: $('petDock'), row: $('petDock').querySelector('.dock-row'), toastHost: $('petCanvas').parentElement,
  closeOthers: () => closeDocks('bag'),
});
// 收藏：四個網頁共用同一份
mountFavorites({ stage: pet.stage, host: $('favs'), pets: PETS, apply(id, items) { closeDocks(); pet.stage.outfit = [...items]; choosePet(id); pet.stage.changed(); } });


// 點角色：開心跳起來，說一句話
pet.onPoke = () => holdLine(pick(pet.character.lines.poke), 3000);

async function connect() {
  if (source) await source.stop();
  const kind = $('sourceSelect').value;
  $('simPanel').classList.toggle('hidden', kind !== 'sim');
  if (kind === 'sim') {
    source = new SimSource(onFrame, setStatus);
    applySim();
  } else if (kind === 'ws') {
    const host = $('wsHost').value.trim() || '192.168.4.1';
    localStorage.setItem('wsHost', host);
    source = new WsSource(onFrame, setStatus, host);
    source.onEvent = onBoardEvent;
  } else {
    source = new SerialSource(onFrame, setStatus);
  }
  source.start();
  if (kind !== 'ws') setScreenOnline(null);
}

$('connectBtn').addEventListener('click', connect);
$('sourceSelect').addEventListener('change', () => {
  $('wsHost').classList.toggle('hidden', $('sourceSelect').value !== 'ws');
});

// 如果網頁是由 ESP32 提供（非 localhost / 檔案），預設使用 Wi-Fi 連到同一台主機
const servedByEsp = location.protocol === 'http:' && !['localhost', '127.0.0.1', ''].includes(location.hostname);
$('wsHost').value = servedByEsp ? location.host : (localStorage.getItem('wsHost') || '192.168.4.1');
$('sourceSelect').value = servedByEsp ? 'ws' : 'sim';
$('wsHost').classList.toggle('hidden', $('sourceSelect').value !== 'ws');

// ---------- 模擬控制 ----------
function applySim() {
  if (!(source instanceof SimSource)) return;
  source.freq = parseFloat($('w1Freq').value);
  source.w2 = parseFloat($('w2Volt').value);
  source.realistic = $('simShape').checked;
  source.finger = $('simFinger').checked;
  $('w1Out').textContent = `${source.freq.toFixed(2)} Hz ≈ ${Math.round(source.freq * 60)} BPM`;
  $('w2Out').textContent = `${source.w2.toFixed(2)} V`;
}
for (const id of ['w1Freq', 'w2Volt', 'simShape', 'simFinger']) $(id).addEventListener('input', applySim);
document.querySelectorAll('[data-w1]').forEach((b) => b.addEventListener('click', () => { $('w1Freq').value = b.dataset.w1; applySim(); }));
document.querySelectorAll('[data-w2]').forEach((b) => b.addEventListener('click', () => { $('w2Volt').value = b.dataset.w2; applySim(); }));

// ---------- 階段切換 ----------
function setPhase(p) {
  phase = p;
  document.querySelectorAll('.phase').forEach((b) => b.classList.toggle('active', b.dataset.phase === p));
  document.querySelectorAll('.panel').forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== p));
  if (p === 'reflection') renderSummary();
}
document.querySelectorAll('.phase').forEach((b) => b.addEventListener('click', () => setPhase(b.dataset.phase)));

// ---------- 1. 建立基準 ----------
$('baselineBtn').addEventListener('click', () => {
  state.startBaseline();
  source?.send?.({ cmd: 'baseline' });
  $('baselineBtn').disabled = true;
  $('baselineInfo').textContent = '記錄中，請保持放鬆…';
});

// ---------- 3. 情境探索 ----------
document.querySelectorAll('[data-scenario]').forEach((b) => b.addEventListener('click', () => {
  if (!state.baseline) { say('請先完成「建立基準」喔！'); setPhase('baseline'); return; }
  scenarioRun = { key: b.dataset.scenario, start: performance.now(), bpm: [], gsr: [] };
  state.scenario = scenarioRun.key;
  document.querySelectorAll('[data-scenario]').forEach((x) => x.classList.toggle('active', x === b));
}));

function updateScenario() {
  if (!scenarioRun) return;
  const k = (performance.now() - scenarioRun.start) / SCENARIO_MS;
  const sc = SCENARIOS[scenarioRun.key];
  $('scenarioBar').style.width = `${Math.min(100, k * 100)}%`;
  $('scenarioPrompt').textContent = sc.prompts[Math.min(sc.prompts.length - 1, Math.floor(k * sc.prompts.length))];
  if (state.bpm) scenarioRun.bpm.push(state.bpm);
  const d = state.gsrDelta();
  if (d !== null) scenarioRun.gsr.push(d);
  $('scenarioInfo').textContent = `「${sc.name}」進行中，剩 ${Math.max(0, Math.ceil((1 - k) * SCENARIO_MS / 1000))} 秒`;
  if (k >= 1) {
    const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    const maxAbs = (a) => (a.length ? a.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0) : null);
    scenarioResults[scenarioRun.key] = { bpm: mean(scenarioRun.bpm), gsrMean: mean(scenarioRun.gsr), gsrPeak: maxAbs(scenarioRun.gsr) };
    $('scenarioInfo').textContent = `「${sc.name}」完成！可以再試其他情境，或到「結果回顧」看看。`;
    pet.celebrate();
    holdLine(`「${sc.name}」完成！你好棒～`, 3000);
    $('scenarioPrompt').textContent = '';
    document.querySelectorAll('[data-scenario]').forEach((x) => x.classList.remove('active'));
    scenarioRun = null;
    state.scenario = null;
  }
}

// ---------- 4. 結果回顧 ----------
function fmtPct(x) { return x === null || x === undefined ? '--' : `${x >= 0 ? '+' : ''}${x.toFixed(3)} V`; }   // GSR 與基準的電壓差
function fmtBpm(x) { return x ? x.toFixed(0) : '--'; }

function renderSummary() {
  const el = $('summary');
  const b = state.baseline;
  if (!b) { el.innerHTML = '<p class="muted">尚未建立基準。</p>'; drawHistory($('historyChart'), state.history, {}); return; }
  const bpms = state.history.map((h) => h.bpm).filter(Boolean);
  const rows = Object.entries(scenarioResults).map(([k, r]) => `
    <tr><td>${SCENARIOS[k].name}</td><td>${fmtBpm(r.bpm)}${r.bpm && b.bpm ? `（${r.bpm - b.bpm >= 0 ? '+' : ''}${(r.bpm - b.bpm).toFixed(0)}）` : ''}</td>
    <td>${fmtPct(r.gsrMean)}</td><td>${fmtPct(r.gsrPeak)}</td></tr>`).join('');
  el.innerHTML = `
    <ul class="stats">
      <li><span>基準心率</span><b>${fmtBpm(b.bpm)} BPM</b></li>
      <li><span>基準 GSR</span><b>${b.gsr.toFixed(2)} V</b></li>
      <li><span>本次心率範圍</span><b>${bpms.length ? `${Math.min(...bpms).toFixed(0)}–${Math.max(...bpms).toFixed(0)}` : '--'}</b></li>
      <li><span>紀錄長度</span><b>${state.history.length} 秒</b></li>
    </ul>
    ${rows ? `<table><tr><th>情境</th><th>平均心率</th><th>GSR 平均變化</th><th>GSR 最大變化</th></tr>${rows}</table>`
      : '<p class="muted">還沒有完成的情境探索。</p>'}
    <p class="muted">這些數字描述的是身體訊號相對於你自己基準的變化，不代表特定情緒。</p>`;
  const used = {};
  for (const k of Object.keys(scenarioResults)) used[k] = SCENARIOS[k].name;
  drawHistory($('historyChart'), state.history, used);
}

$('exportBtn').addEventListener('click', () => {
  const lines = ['time_s,bpm,gsr_v,level,scenario'];
  for (const h of state.history) {
    lines.push([h.t.toFixed(1), h.bpm ? h.bpm.toFixed(1) : '', h.gsr?.toFixed(4) ?? '', h.level, h.scenario || ''].join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `magic-transformer-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
  a.click();
});

// ---------- 畫面更新 ----------
function say(text) {
  if (performance.now() < lineHold) return;
  if (text !== lastSay) { $('petText').textContent = text; lastSay = text; }
}
function holdLine(text, ms) {
  lineHold = 0;
  say(text);
  lineHold = performance.now() + ms;
}
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
// 同一種狀態每 6 秒換一句話
function rotate(arr) { return arr[Math.floor(performance.now() / 6000) % arr.length]; }

function petLine() {
  const L = pet.character.lines;
  if (!source) return '按右上角「連線」開始。';
  if (!state.fingerOn()) return rotate(L.sleep);
  if (state.collecting) return '正在認識你…保持放鬆 ✨';
  if (!state.baseline) return '共鳴連結成功！按「開始建立基準」吧。';
  if (scenarioRun) return SCENARIOS[scenarioRun.key].name + '中…我在感受你的身體訊號';
  return rotate([L.calm, L.alert, L.comfort][state.level()]);
}

let lastUi = 0;
function tick() {
  const now = performance.now();
  if (state.updateBaseline()) {
    const b = state.baseline;
    $('baselineInfo').textContent = `基準完成：心率 ${fmtBpm(b.bpm)} BPM、GSR ${b.gsr.toFixed(2)} V`;
    $('baselineBtn').disabled = false;
    $('baselineBtn').textContent = '重新建立基準';
    document.querySelector('[data-phase=baseline]').classList.add('done');
    setTimeout(() => setPhase('perception'), 800);
    pet.celebrate();
    holdLine('基準建立好了！我記住你了 ✨', 3000);
  }
  $('baselineBar').style.width = `${state.baselineProgress() * 100}%`;
  updateScenario();

  pet.setState({ intensity: state.intensity(), bpm: state.bpm, active: state.fingerOn(), waiting: !!source && !state.fingerOn(), level: state.level(), scenario: scenarioRun?.key });

  drawPpg($('ppgChart'), state.ppg, state.ppg.length ? state.ppg[state.ppg.length - 1].t : now);
  drawGsr($('gsrChart'), state.gsr, state.gsr.length ? state.gsr[state.gsr.length - 1].t : now,
    state.baseline?.gsr, CONFIG.gsrLevels);

  if (now - lastUi > 200) {
    lastUi = now;
    $('hudBpm').textContent = fmtBpm(state.bpm);
    $('hudGsr').textContent = state.gsrNow !== null ? state.gsrNow.toFixed(2) : '--';
    $('hudLevel').textContent = state.baseline ? LEVEL_TEXT[state.level()] : '--';
    $('ppgMeta').textContent = state.bpm ? `（${state.bpm.toFixed(1)} BPM）` : '';
    $('pBaseBpm').textContent = state.baseline ? fmtBpm(state.baseline.bpm) : '--';
    $('pBpm').textContent = fmtBpm(state.bpm);
    $('pBaseGsr').textContent = state.baseline ? `${state.baseline.gsr.toFixed(2)} V` : '--';
    $('pGsrDelta').textContent = fmtPct(state.gsrDelta());
    $('resonance').textContent = state.fingerOn() ? '✦ 共鳴連結成功！' : '共鳴連結中…請放上手指';
    say(petLine());
    if (phase === 'reflection') renderSummary();
  }
  requestAnimationFrame(tick);
}

// ---------- 螢幕設定（網頁設定 → 感測器板 → 圓形螢幕）----------
let screenSettings = loadSettings();
let pendingSync = null;   // { rev, timer, offline }
let previewLevel = 0;
const preview = new ScreenPreview($('screenPreview'));
const form = $('screenForm');

function setPage(screen) {
  $('screenPage').classList.toggle('hidden', !screen);
  document.querySelectorAll('[data-main]').forEach((el) => el.classList.toggle('hidden', screen));
  $('screenPageBtn').classList.toggle('on', screen);
  $('screenPageBtn').textContent = screen ? '← 回到主畫面' : '⌚ 螢幕設定';
}
$('screenPageBtn').addEventListener('click', () => setPage($('screenPage').classList.contains('hidden')));

// 選項按鈕（角色、配色、背景、呼吸節奏）
const swatch = (colors) => `<b class="swatch">${colors.map((c) => `<i style="background:${c}"></i>`).join('')}</b>`;
const OPTION_SETS = {
  character: Object.entries(SCREEN_CHARACTERS).map(([k, name]) => [k, name]),
  palette: Object.entries(PALETTES).map(([k, p]) => [k, swatch(p.colors) + p.name]),
  bg: Object.entries(SCREEN_BACKGROUNDS).map(([k, b]) => [k, swatch(b.colors) + b.name]),
  breath: Object.entries(BREATHS).map(([k, b]) => [k, b.name]),
};
for (const [name, opts] of Object.entries(OPTION_SETS)) {
  form.querySelector(`[data-name=${name}]`).innerHTML = opts.map(([k, html]) =>
    `<label><input type="radio" name="${name}" value="${k}"><span>${html}</span></label>`).join('');
}

function fillForm(s) {
  for (const [k, v] of Object.entries(s)) {
    const els = form.querySelectorAll(`[name=${k}]`);
    els.forEach((el) => {
      if (el.type === 'radio') el.checked = el.value === String(v);
      else if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    });
  }
  refreshForm();
}

function readForm() {
  const o = {};
  for (const k of Object.keys(DEFAULTS)) {
    const els = [...form.querySelectorAll(`[name=${k}]`)];
    if (!els.length) continue;
    if (els[0].type === 'radio') o[k] = els.find((e) => e.checked)?.value;
    else if (els[0].type === 'checkbox') o[k] = els[0].checked;
    else if (els[0].type === 'text') o[k] = els[0].value;
    else o[k] = Number(els[0].value);
  }
  return normalize(o);
}

function previewMessage(s) {
  const nick = s.nick ? `${s.nick}，` : '';
  if (previewLevel === 2 && s.careBreath) return `${nick}你好像有點緊繃，點我一起深呼吸好嗎？`;
  if (!s.careIdle) return '';
  return [`${nick}今天辛苦了，記得喝口水喔`, '我感覺到你的訊號在變化！', '哇！訊號變化好明顯，貝殼都打開了！'][previewLevel];
}

function refreshForm() {
  const s = readForm();
  const errs = validate(s);
  $('nickErr').textContent = errs.join('；');
  $('brightOut').textContent = `${s.bright}%`;
  form.querySelector('[name=bpmHigh]').disabled = !s.careBpm;
  form.querySelector('[name=stretchMin]').disabled = !s.careStretch;
  form.querySelector('[name=rounds]').disabled = !s.careBreath;
  preview.set(s, previewLevel, previewMessage(s));
  return { s, errs };
}

form.addEventListener('input', () => {
  const { s, errs } = refreshForm();
  if (!errs.length) { screenSettings = s; saveSettings(s); }
});
$('resetBtn').addEventListener('click', () => { fillForm({ ...DEFAULTS }); screenSettings = readForm(); saveSettings(screenSettings); });
document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => {
  previewLevel = Number(b.dataset.level);
  document.querySelectorAll('[data-level]').forEach((x) => x.classList.toggle('active', x === b));
  refreshForm();
}));

function setSyncMsg(kind, text) {
  $('syncMsg').className = 'sync-msg ' + kind;
  $('syncMsg').textContent = text;
}

// 圓形螢幕的狀態：Wi-Fi（經感測器板）回報的在線與否，或 USB 直接連著
const usb = new ScreenUsbLink();
let wsScreen = null; // null = 沒連上感測器板，true／false = 感測器板回報螢幕在線／未連線
function setScreenOnline(online) {
  if (online !== undefined) wsScreen = online;
  if (wsScreen !== null && $('syncMsg').classList.contains('hint')) setSyncMsg('', '');
  const el = $('screenOnline');
  if (usb.connected) {
    el.className = 'status on';
    el.textContent = 'USB 已連線';
    return;
  }
  el.className = 'status ' + (wsScreen === null ? 'off' : wsScreen ? 'on' : 'err');
  el.textContent = wsScreen === null ? '未連線' : wsScreen ? '在線（Wi-Fi）' : '感測器板在，螢幕未連線';
}
usb.onClose = () => {
  setScreenOnline();
  if (!wsConnected()) setSyncMsg('hint', 'USB 已拔除。重新插上後再按「同步到螢幕」。');
};

const wsConnected = () => source instanceof WsSource && source.connected;
const NO_LINK_HINT = usbSupported()
  ? '目前沒有連上感測器板。用 USB 線把圓形螢幕接到這台電腦，按「同步到螢幕」選它的序列埠就能直接傳；或連 Wi-Fi「MagicTransformer」，打開 http://192.168.4.1。'
  : '目前沒有連上感測器板。請連 Wi-Fi「MagicTransformer」，打開 http://192.168.4.1 再同步；或改用電腦版 Chrome／Edge 開這頁，用 USB 線直接接螢幕。';

function showLastSync() {
  const last = loadLastSync();
  $('lastSync').textContent = last ? new Date(last.at).toLocaleString('zh-TW', { hour12: false }) : '從未同步';
}

function syncDone(rev) {
  clearTimeout(pendingSync?.timer);
  pendingSync = null;
  saveLastSync({ at: Date.now(), rev });
  showLastSync();
  setSyncMsg('ok', '✓ 同步成功');
  $('syncBtn').disabled = false;
}

// ---------- 同步穿搭與背景（主頁的「同步到變身器螢幕」） ----------
// 把目前預覽的生物、服裝、配件、背景畫成三張姿勢圖送給螢幕；Wi-Fi 或 USB 都可以
let lookListener = null;
usb.onLine = (o) => lookListener?.(o);
const prevOnClose = usb.onClose;
usb.onClose = () => { prevOnClose(); lookListener?.({ evt: 'closed' }); };
$('lookSync').onclick = async () => {
  const status = $('lookStatus');
  const say = (kind, text) => { status.textContent = text; };
  const viaWifi = wsConnected() && wsScreen === true;
  if (!viaWifi && !usbSupported() && !usb.connected) {
    say('err', '請連感測器板 Wi-Fi 並確認螢幕在線；或改用電腦版 Chrome／Edge，以 USB 線直接接螢幕');
    return;
  }
  $('lookSync').disabled = true;
  try {
    if (!viaWifi && !(await ensureUsb(say))) return;
    say('wait', '準備素材…');
    const bg = BACKGROUNDS.find((b) => b.id === pet.container.dataset.bg);
    const pixels = await appearancePixels(pet.stage, bg);
    const send = viaWifi ? (m) => source.send(m) : (m) => usb.write(m);
    await sendAppearance(send, pixels, (fn) => { lookListener = fn; }, (n) => say('wait', `同步中 ${n}%`));
    say('ok', viaWifi ? '螢幕已套用' : '螢幕已套用（USB）');
  } catch (err) {
    say('err', err.message);
  } finally {
    lookListener = null;
    $('lookSync').disabled = false;
  }
};

// 感測器板傳來的狀態
function onBoardEvent(e) {
  lookListener?.(e);
  if (e.evt === 'closed' || e.evt === 'screen') {
    const on = e.evt === 'screen' && e.online;
    if (!$('lookSync').disabled && !usb.connected) $('lookStatus').textContent = on ? '螢幕在線（Wi-Fi）' : '螢幕未連線：可用 USB 線直接接，或連感測器板 Wi-Fi';
  }
  if (e.evt === 'closed') { setScreenOnline(null); return; }
  if (e.evt === 'screen') {
    setScreenOnline(!!e.online);
    if (pendingSync && e.online && e.settingsRev === pendingSync.rev) syncDone(pendingSync.rev);
  } else if (e.evt === 'settingsSaved' && pendingSync && e.rev === pendingSync.rev) {
    if (!e.screenOnline) {
      // 感測器板已經存好；螢幕連上時會自動補送
      clearTimeout(pendingSync.timer);
      pendingSync.offline = true;
      setSyncMsg('wait', '螢幕未連線，連上後會自動同步');
      $('syncBtn').disabled = false;
    }
  }
}

$('syncBtn').addEventListener('click', async () => {
  const { s, errs } = refreshForm();
  if (errs.length) { setSyncMsg('err', '請先修正：' + errs.join('；')); return; }
  screenSettings = s;
  saveSettings(s);
  const rev = Math.floor(Date.now() / 1000);
  if (wsConnected()) syncOverWifi(s, rev);
  else if (usbSupported()) await syncOverUsb(s, rev);
  else setSyncMsg('err', NO_LINK_HINT);
});

// Wi-Fi：網頁 → 感測器板 → 螢幕
function syncOverWifi(s, rev) {
  clearTimeout(pendingSync?.timer);
  pendingSync = { rev, offline: false };
  pendingSync.timer = setTimeout(() => {
    if (!pendingSync || pendingSync.offline) return;
    setSyncMsg('err', '同步逾時：螢幕沒有回應，請確認螢幕已開機、連上感測器板後再按一次');
    $('syncBtn').disabled = false;
    pendingSync = null;
  }, 5000);
  $('syncBtn').disabled = true;
  setSyncMsg('wait', '同步中…');
  source.send(toMessage(s, rev));
}

// 確保 USB 已連上圓形螢幕；失敗時用 say(kind, text) 說明原因並回傳 false
async function ensureUsb(say) {
  if (usb.connected) return true;
  say('wait', '請在跳出的視窗選圓形螢幕的序列埠（通常叫 USB JTAG/serial 或 usbmodem）…');
  try {
    await usb.open();
  } catch (e) {
    if (e.name === 'NotFoundError') say('err', '沒有選擇序列埠。沒看到螢幕的話，確認 USB 線有接好、是可以傳資料的線。');
    else if (e.message === 'not-screen') say('err', '這個 USB 裝置沒有回應：確認選的是圓形螢幕，而且螢幕程式已更新到支援 USB 同步的版本。');
    else say('err', '序列埠打不開：可能被 Arduino 的 Serial Monitor 或上方訊號來源「ESP32 USB」占用，關掉後再試一次。');
    return false;
  }
  setScreenOnline();
  return true;
}

// USB：網頁 → 螢幕（不經過感測器板）
async function syncOverUsb(s, rev) {
  $('syncBtn').disabled = true;
  try {
    if (!(await ensureUsb(setSyncMsg))) return;
    setSyncMsg('wait', '同步中（USB）…');
    try {
      await usb.sendSettings(toMessage(s, rev));
      syncDone(rev);
      setSyncMsg('ok', '✓ 同步成功（USB）');
    } catch {
      setSyncMsg('err', '同步逾時：螢幕沒有回應，拔掉 USB 線再插上後重按一次。');
    }
  } finally {
    $('syncBtn').disabled = false;
  }
}

fillForm(screenSettings);
showLastSync();
setScreenOnline(null);
$('lookStatus').textContent = '尚未連線：可用 USB 線直接接螢幕，或連感測器板 Wi-Fi';
if (!servedByEsp) setSyncMsg('hint', NO_LINK_HINT);

// 打開網頁就自動連線：從 ESP32 開啟時接 Wi-Fi，否則先用模擬訊號
connect();
requestAnimationFrame(tick);
