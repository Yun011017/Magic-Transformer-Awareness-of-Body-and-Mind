import { SimSource, WsSource, SerialSource } from './sources.js';
import { SignalState, CONFIG, LEVEL_TEXT } from './signal.js';
import { drawPpg, drawBeats, drawGsr, drawHistory } from './charts.js';
import { Pet3D } from './pet3d.js';
import { PETS, petById } from './pets/data.js';
import { BACKGROUNDS, bgCss } from './backgrounds.js';
import {
  PALETTES, BREATHS, BUTTONS, DEFAULTS, ECO_BRIGHT, normalize, validate, toMessage,
  loadSettings, saveSettings, loadLastSync, saveLastSync,
} from './screen_settings.js';
import { ScreenPreview, POSES } from './screen_preview.js';
import { ScreenLive } from './screen_live.js';
import { ScreenUsbLink, usbSupported } from './screen_usb.js';
import { appearancePixels, lookPoses, sendAppearance } from './screen_appearance.js';
import { LookState, LOOK_TEXT, lookSig } from './look_state.js';
import { mountOutfitPanel } from './pets/outfit_ui.js';
import { mountFavorites } from './pets/favorites.js';
import { mountHealth } from './health_page.js';
import { sound, attachPet, mountSoundControl, mountShow, mountTaps } from './sound/game.js';

const $ = (id) => document.getElementById(id);

const SCENARIOS = {
  breath: { name: '深呼吸', rounds: 3 },   // 節奏和螢幕設定的呼吸引導相同，見 breathStep()
  happy: { name: '想開心的事', prompts: ['閉上眼睛，想一件最近讓你開心的事', '那時候你在哪裡？身邊有誰？', '感受一下現在身體的感覺'] },
  math: { name: '心算挑戰', prompts: ['從 100 開始，每次減 7：100、93…', '繼續往下算，不要停！', '快到了，加油！'] },
  music: { name: '聽音樂', prompts: ['播放一段你喜歡的音樂', '跟著節奏感受身體', '注意寶石顏色的變化'] },
};
const SCENARIO_MS = 30000;

const state = new SignalState();
const pet = new Pet3D($('petCanvas'));
attachPet(pet.stage);
mountTaps();
mountSoundControl($('soundBox'), () => sound.call(pet.stage.def.id, 'greet'));
mountShow($('soundBox'), pet.stage, (text, ms) => holdLine(text, ms));
let source = null;
let lastSay = '';
let lineHold = 0;  // 在這個時間之前，對白不會被一般狀態覆蓋
let phase = 'baseline';
let scenarioRun = null; // {key, start}
const scenarioResults = {}; // key -> {bpm, gsrDelta}

// ---------- 訊號來源 ----------
function setStatus(kind, text) {
  const el = $('connStatus');
  const sim = kind === 'on' && source instanceof SimSource;   // 沒有接感測器，數字是模擬的
  el.className = 'status ' + (sim ? 'sim' : kind);
  el.textContent = sim ? '模擬訊號' : text;
}

let lastFrameAt = -Infinity, loggedAt = 0;
function onFrame(f) {
  state.push(f);
  lastFrameAt = performance.now();
  // 接著真的感測器時，每秒記一次健康紀錄；跟著資料走，分頁在背景也會記
  const sec = Math.floor(lastFrameAt / 1000);
  if (sec === loggedAt || source instanceof SimSource) return;
  loggedAt = sec;
  health.tick({ worn: state.fingerOn(), bpm: state.bpm || 0, level: state.baseline ? state.level() : null });
}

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
let onBgChange = null;
function chooseBg(id) {
  const bg = BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];
  pet.setBackground(bg.id);
  localStorage.setItem('bgId', bg.id);
  document.querySelectorAll('[data-bg]').forEach((b) => b.classList.toggle('active', b.dataset.bg === bg.id));
  $('bgCurName').textContent = bg.name;
  $('bgCur').style.backgroundImage = bgImage(bg);
  onBgChange?.();
}
const bgImage = (bg) => bgCss(bg) || 'radial-gradient(circle at 30% 20%, #3a2a6e, #141a33)';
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
mountFavorites({ stage: pet.stage, host: $('favs'), pets: PETS, heart: $('favHeart'), toast: outfit.toast, apply(id, items) { closeDocks(); pet.stage.outfit = [...items]; choosePet(id); pet.stage.changed(); } });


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
  state.settle = 0;
  if (state.board) { state.board = null; state.baseline = state.collecting = null; state.lastBeatAt = 0; }   // 換來源：不留上一塊板子的判斷
  wsScreen = null;
  wsWaiting = kind === 'ws';
  if (wsWaiting) { look.newDevice(); renderLook(); }   // 可能換了一塊板子
  source.start();
  renderLink();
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

// ---------- 階段切換：第 0 頁是搭配和同步到螢幕，1～4 是體驗流程 ----------
function setPhase(p) {
  phase = p;
  document.querySelectorAll('.phase').forEach((b) => b.classList.toggle('active', b.dataset.phase === p));
  document.querySelectorAll('[data-panel]').forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== p));
  if (p === 'reflection') renderSummary();
}
document.querySelectorAll('.phase').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.phase !== 'look' && view.live.on) stopLive();   // 離開第 0 頁：看不到的動態預覽不要繼續跑、繼續出聲
  setPhase(b.dataset.phase);
}));

// ---------- 1. 建立基準 ----------
// 剛開機約 1 分鐘內，指套的電壓還在往上升，這時建立的基準不準，所以先停用並倒數
let baselineText = '開始建立基準（10 秒）';
function renderBaselineBtn() {
  const left = state.collecting ? 0 : state.settle;
  $('baselineBtn').disabled = !!state.collecting || left > 0;
  $('baselineBtn').textContent = left > 1 ? `指套暖機中，還有 ${left} 秒` : left ? '指套暖機中，快好了…' : baselineText;
  $('warmupNote').classList.toggle('hidden', !left);
}
$('baselineBtn').addEventListener('click', () => {
  if (state.settle > 0) return;
  source?.send?.({ cmd: 'baseline' });
  if (state.board) return;   // 感測器板會開始記錄，畫面跟著它送回來的狀態
  state.startBaseline();
});
// 開始記錄：自己按的，或感測器板戴好後自動開始
function baselineStarted() {
  sound.sys('begin');
  renderBaselineBtn();
  $('baselineInfo').textContent = '記錄中，請保持放鬆…';
}

// ---------- 3. 情境探索 ----------
document.querySelectorAll('[data-scenario]').forEach((b) => b.addEventListener('click', () => {
  if (!state.baseline) { say('請先完成「建立基準」喔！'); setPhase('baseline'); return; }
  if (scenarioRun?.key === 'breath') sound.stop();
  scenarioRun = { key: b.dataset.scenario, start: performance.now(), bpm: [], gsr: [] };
  state.scenario = scenarioRun.key;
  document.querySelectorAll('[data-scenario]').forEach((x) => x.classList.toggle('active', x === b));
}));

// 深呼吸：吸、停、吐照螢幕設定選的節奏；換階段的那一刻出聲
function breathStep(sc, run) {
  const { ms } = BREATHS[screenSettings.breath], cycle = ms.reduce((a, b) => a + b, 0);
  run.ms = cycle * sc.rounds;
  let t = Math.min(performance.now() - run.start, run.ms - 1) % cycle, i = 0;
  while (t >= ms[i]) t -= ms[i++];
  if (run.step !== i) {
    run.step = i;
    if (i === 0 || i === 2) sound.play(`sys.${i ? 'out' : 'in'}${ms[i]}`);
  }
  return `${['慢慢吸氣', '停住', '慢慢吐氣', '停住'][i]} ${ms[i] / 1000} 秒…`;
}

function updateScenario() {
  if (!scenarioRun) return;
  const sc = SCENARIOS[scenarioRun.key], breath = scenarioRun.key === 'breath' && breathStep(sc, scenarioRun);
  const total = scenarioRun.ms || SCENARIO_MS, k = (performance.now() - scenarioRun.start) / total;
  $('scenarioBar').style.width = `${Math.min(100, k * 100)}%`;
  $('scenarioPrompt').textContent = breath || sc.prompts[Math.min(sc.prompts.length - 1, Math.floor(k * sc.prompts.length))];
  if (state.bpm) scenarioRun.bpm.push(state.bpm);
  const d = state.gsrDelta();
  if (d !== null) scenarioRun.gsr.push(d);
  $('scenarioInfo').textContent = `「${sc.name}」進行中，剩 ${Math.max(0, Math.ceil((1 - k) * total / 1000))} 秒`;
  if (k >= 1) {
    const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    const maxAbs = (a) => (a.length ? a.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0) : null);
    scenarioResults[scenarioRun.key] = { bpm: mean(scenarioRun.bpm), gsrMean: mean(scenarioRun.gsr), gsrPeak: maxAbs(scenarioRun.gsr) };
    $('scenarioInfo').textContent = `「${sc.name}」完成！可以再試其他情境，或到「結果回顧」看看。`;
    pet.celebrate();
    if (breath && sensorOn()) health.breathDone();
    sound.play(breath ? 'sys.calm' : 'sys.base');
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
  if (!state.baseline && state.settle > 0) return '指套正在暖機，等倒數完就能建立基準喔！';
  if (!state.baseline && state.board) return '先放鬆一下，等心跳穩定，就會自動建立基準。';
  if (!state.baseline) return '共鳴連結成功！按「開始建立基準」吧。';
  if (scenarioRun) return SCENARIOS[scenarioRun.key].name + '中…我在感受你的身體訊號';
  return rotate([L.calm, L.alert, L.comfort][state.level()]);
}

let lastUi = 0, collectWas = null, fingerWas = false, fingerAt = -1e9;
function tick() {
  const now = performance.now();
  if (state.fingerOn() !== fingerWas) {      // 接觸不穩時，10 秒內不重複響
    fingerWas = !fingerWas;
    if (fingerWas && now - fingerAt > 10000) { fingerAt = now; sound.sys('finger'); }
  }
  if (state.collecting !== collectWas) {
    collectWas = state.collecting;
    if (collectWas) baselineStarted();
    else if (!state.board || state.board.base < 2) $('baselineInfo').textContent = '尚未建立基準';   // 記錄到一半拿下手指
  }
  if (state.updateBaseline()) {
    collectWas = null;
    const b = state.baseline;
    $('baselineInfo').textContent = `基準完成：心率 ${fmtBpm(b.bpm)} BPM、GSR ${b.gsr.toFixed(2)} V`;
    baselineText = '重新建立基準';
    document.querySelector('[data-phase=baseline]').classList.add('done');
    setTimeout(() => { if (phase !== 'look') setPhase('perception'); }, 800);   // 正在搭配或同步就不打斷
    pet.celebrate();
    sound.sys('base');
    holdLine('基準建立好了！我記住你了 ✨', 3000);
  }
  $('baselineBar').style.width = `${state.baselineProgress() * 100}%`;
  updateScenario();

  pet.setState({ intensity: state.intensity(), bpm: state.bpm, active: state.fingerOn(), waiting: !!source && !state.fingerOn(), level: state.level(), scenario: scenarioRun?.key });

  pet.stage.quiet = state.collecting || scenarioRun?.key === 'breath'; // 這時要放鬆，角色不自動表演
  // 接真的板子時只用心跳脈衝（GPIO6）畫節奏；模擬訊號才有完整的 PPG 波形
  const ppgNow = state.ppg.length ? state.ppg[state.ppg.length - 1].t : now;
  if (source instanceof SimSource) drawPpg($('ppgChart'), state.ppg, ppgNow);
  else drawBeats($('ppgChart'), state.ppg, ppgNow, !!state.bpm && state.fingerOn());
  drawGsr($('gsrChart'), state.gsr, state.gsr.length ? state.gsr[state.gsr.length - 1].t : now,
    state.baseline?.gsr, CONFIG.gsrLevels);

  if (now - lastUi > 200) {
    lastUi = now;
    renderBaselineBtn();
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

// ---------- 手機版：次要的區塊先收起來，點標題才展開；電腦版全部展開 ----------
const phone = matchMedia('(max-width: 900px)');
function foldAll() {
  document.querySelectorAll('[data-fold]').forEach((d) => { d.open = !phone.matches || d.dataset.fold === 'first'; });
}
phone.addEventListener('change', foldAll);
foldAll();

// ---------- 圓形螢幕：頁面切換與目前搭配預覽 ----------
let screenSettings = loadSettings();
const form = $('screenForm');

// 三個分頁：夥伴、健康紀錄、螢幕設定。網址後面的 #health、#screen 可以直接打開那一頁
const PAGES = ['pet', 'health', 'screen'];
function setPage() {
  const [name, extra] = location.hash.slice(1).split('-'), page = PAGES.includes(name) ? name : 'pet';
  document.querySelectorAll('[data-page-of]').forEach((el) => el.classList.toggle('hidden', el.dataset.pageOf !== page));
  document.querySelectorAll('[data-page]').forEach((a) => { if (a.dataset.page === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (page === 'pet' && extra === 'look') setPhase('look');   // #pet-look：直接打開搭配同步
  health.show(page === 'health', extra === 'demo');
  scrollTo(0, 0);
}
$('goMain').addEventListener('click', () => { location.hash = '#pet-look'; });

// 頂部固定的高度（換行時會變高），舞台和預覽黏在它下面
const setTopHeight = () => {
  const el = getComputedStyle($('top')).display === 'contents' ? $('deviceBar') : $('top');
  document.documentElement.style.setProperty('--top-h', `${el.offsetHeight}px`);
};
new ResizeObserver(setTopHeight).observe($('deviceBar'));
addEventListener('resize', setTopHeight);
setTopHeight();

// 兩頁的圓形預覽都畫這一份
const view = { settings: screenSettings, level: 0, message: '', look: null, bg: null, breathFrom: 0, breathUntil: 0, live: new ScreenLive() };
new ScreenPreview($('screenPreview'), view);
new ScreenPreview($('lookPreview'), view);

document.querySelectorAll('[data-levels]').forEach((box) => LEVEL_TEXT.forEach((text, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.dataset.level = i;
  b.textContent = text;
  b.addEventListener('click', () => setPreviewLevel(i));
  box.append(b);
}));
function setPreviewLevel(i) {
  view.level = view.live.level = i;
  document.querySelectorAll('[data-level]').forEach((b) => b.classList.toggle('active', Number(b.dataset.level) === i));
  view.message = previewMessage(screenSettings);
}
function previewMessage(s) {
  const nick = s.nick ? `${s.nick}，` : '';
  if (view.level === 2 && s.careBreath) return `${nick}你好像有點緊繃，點我一起深呼吸好嗎？`;
  if (!s.careIdle) return '';
  const { calm, alert, comfort } = pet.character.lines;   // 螢幕上也是說這隻角色自己的台詞
  return [calm, alert, comfort][view.level][0];
}

// ---------- 動態預覽：跑螢幕那份程式 ----------
if (servedByEsp) document.querySelectorAll('[data-live]').forEach((b) => b.classList.add('hidden'));   // 板子放不下那份程式
const LIVE_TEXT = ['▶ 看會動的樣子', '準備動畫中…', '■ 停止'];
const LIVE_NOTE = '這是螢幕那份程式在跑，可以直接點、摸、拖；從角色旁邊往左滑是健康紀錄。';
function showLive(i, note = '') {
  document.querySelectorAll('[data-live]').forEach((b) => { b.textContent = LIVE_TEXT[i]; b.disabled = i === 1; b.setAttribute('aria-pressed', i === 2); });
  document.querySelectorAll('[data-live-note]').forEach((p) => { p.textContent = note; });
  document.querySelectorAll('.screen-preview').forEach((c) => c.classList.toggle('live', i === 2));
}
function stopLive() { view.live.stop(); showLive(0); }
let beatCount = 0;
state.on('beat', () => beatCount++);
// 接著真的感測器就跟著量測走；沒有的話用示意訊號，由「平穩／有變化／變化明顯」切換
const sensorOn = () => !!source && !(source instanceof SimSource) && performance.now() - lastFrameAt < 2000;
view.live.feed = () => sensorOn() ? { gsr: state.gsrNow, bpm: state.fingerOn() ? state.bpm || 0 : 0, beats: beatCount, board: state.board, settle: state.settle } : null;
document.querySelectorAll('[data-live]').forEach((b) => b.addEventListener('click', async () => {
  if (view.live.on) { stopLive(); return; }
  if (lookBusy) return;
  showLive(1);
  await new Promise((r) => setTimeout(r, 50));     // 拍動畫會卡住畫面幾秒，先讓「準備動畫中」顯示出來
  try {
    const sig = currentSig(), art = await lookArt();
    if (sig !== currentSig()) { showLive(0); return; }   // 準備的時候又換裝了
    setPreviewLevel(0);
    view.live.onSound = (name) => sound.fromScreen(name);
    await view.live.start(art, screenSettings);
    showLive(2, LIVE_NOTE + (sensorOn() ? '數字跟著現在的感測器。' : '數字是示意，用上面的按鈕切換狀態。'));
  } catch (err) { view.live.stop(); showLive(0, err.message); }
}));

// ---------- 螢幕連線（和同步結果分開顯示，連線變化不會蓋掉同步失敗的原因） ----------
const usb = new ScreenUsbLink();
let lookBusy = false;    // 正在傳角色素材
let wsScreen = null;     // 感測器板回報螢幕在不在線；null = 沒連上感測器板
let wsWaiting = false;   // 正在連感測器板（第一次連；斷線重試時算未連線）
const wsConnected = () => source instanceof WsSource && source.connected;
const viaWifi = () => wsConnected() && wsScreen === true;

// 螢幕會自己出聲時，兩邊都有的提示就讓螢幕放。經 Wi-Fi 時讀不到螢幕有沒有喇叭，照設定當作有
sound.screenPlays = () => view.live.on || (screenSettings.sound && !screenSettings.eco && (usb.connected ? usb.info?.snd === 1 : viaWifi()));
let linkWas = false;
function renderLink() {
  const linked = usb.connected || viaWifi();
  if (linked !== linkWas) { linkWas = linked; sound.sys(linked ? 'link' : 'unlink'); if (linked) health.linked(); }
  const [kind, text, detail] = usb.connected ? ['on', 'USB 已連線', 'USB 直接連著螢幕']
    : viaWifi() ? ['on', 'Wi-Fi 已連線', '經感測器板的 Wi-Fi']
    : usb.opening || wsWaiting ? ['wait', '連線中', usb.opening ? '等待 USB 序列埠' : '正在連感測器板的 Wi-Fi']
    : wsScreen === false ? ['off', '未連線', '感測器板在線，螢幕沒有連上']
    : ['off', '未連線', '未連線'];
  $('screenLink').className = `status ${kind}`;
  $('screenLink').textContent = text;
  $('screenLink').title = detail;
  $('linkDetail').textContent = detail;
  $('btnNote').classList.toggle('hidden', !(usb.connected && parseFloat(usb.info?.fw || 0) < 1.6));
  $('fwVer').textContent = usb.info?.fw || (viaWifi() ? 'Wi-Fi 連線時讀不到' : '--');
  $('usbBtn').textContent = usb.connected ? '中斷 USB 連線' : '用 USB 連接螢幕';
  $('usbBtn').disabled = !usbSupported() || !!usb.opening;
  const hint = linkHint();
  document.querySelectorAll('[data-link-hint]').forEach((el) => { el.textContent = hint; el.closest('.hint-box')?.classList.toggle('hidden', !hint); });
  renderEco();
  const old = usb.connected && usb.info?.snd === undefined;
  $('sndNote').textContent = old ? '這塊螢幕的程式還不會出聲，更新螢幕程式後才有聲音。' : '螢幕回報音訊晶片沒有回應，所以不會出聲。';
  $('sndNote').classList.toggle('hidden', !(usb.connected && !usb.info?.snd));
}

function linkHint() {
  if (usb.connected || viaWifi()) return '';
  if (wsScreen === false) return '感測器板在線，但螢幕還沒連上：確認螢幕有開機，或用 USB 線把螢幕接到這台電腦。';
  // https 網頁不能連感測器板的 ws://，只能改開板子上的網頁
  const wifi = `連 Wi-Fi「MagicTransformer」，${location.protocol === 'https:' ? '打開 http://192.168.4.1' : '上方訊號來源選「ESP32 Wi-Fi」再按連線'}`;
  if (usbSupported()) return `還沒連上螢幕：用 USB 線接到這台電腦，按下按鈕後選「USB JTAG/serial」；或${wifi}。`;
  return `這個瀏覽器不能用 USB：請改用電腦版 Chrome 或 Edge；或${wifi}。`;
}

// 省電模式要螢幕和感測器板的新程式才會生效；新程式會在 hello／screen 回報 eco 欄位
let screenEco;   // undefined = 還不知道或舊程式
function renderEco() {
  const on = screenSettings.eco, linked = usb.connected || viaWifi();
  $('ecoTag').classList.toggle('hidden', !on);
  $('ecoNote').textContent = screenEco !== undefined ? ''
    : linked ? '這塊螢幕的程式還不支援省電模式：設定會先存著，更新螢幕和感測器板的程式後才會生效。'
    : '需要新版的螢幕和感測器板程式才會生效；舊程式會忽略這一項。';
  $('ecoNote').classList.toggle('hidden', screenEco !== undefined);
}

// 確保 USB 已連上圓形螢幕；失敗時用 say(kind, text) 說明原因並回傳 false
async function ensureUsb(say) {
  if (usb.connected) return true;
  say('wait', '請在跳出的視窗選螢幕的序列埠（通常叫 USB JTAG/serial 或 usbmodem）…');
  const opening = usb.open();
  renderLink();
  try {
    await opening;
  } catch (e) {
    if (e.name === 'NotFoundError') say('err', '沒有選擇序列埠。清單裡沒看到螢幕的話，確認 USB 線有接好、是可以傳資料的線。');
    else if (e.message === 'not-screen') say('err', '這個 USB 裝置沒有回應：確認選的是圓形螢幕，而且螢幕程式是支援 USB 同步的版本。');
    else say('err', '序列埠打不開：可能被 Arduino 的 Serial Monitor 或上方訊號來源「ESP32 USB」占用，關掉後再試一次。');
    return false;
  } finally {
    renderLink();
  }
  screenEco = usb.info.eco;
  look.newDevice();       // 可能換了一塊螢幕
  renderLook();
  onScreenRev(usb.info.settingsRev);
  renderLink();
  return true;
}
$('usbBtn').addEventListener('click', async () => {
  if (usb.connected) { await usb.close(); return; }
  const say = (kind, text) => { $('usbMsg').className = `sync-msg ${kind}`; $('usbMsg').textContent = text; };
  if (await ensureUsb(say)) say('', '');
});

let lookListener = null, lookLink = '';   // 傳穿搭時接收螢幕回覆；只聽正在用的那條線（usb／wifi）
usb.onLine = (o) => { if (o.evt === 'health') health.onScreen(o); else if (lookLink === 'usb') lookListener?.(o); };
usb.onClose = () => {
  if (!viaWifi()) screenEco = undefined;
  renderLink();
  if (lookLink === 'usb') lookListener?.({ evt: 'closed' });
};

// 感測器板傳來的狀態
function onBoardEvent(e) {
  if (e.evt === 'health') { health.onScreen(e); return; }
  if (lookLink === 'wifi') lookListener?.(e);
  if (e.evt === 'closed') { setWifi(null); return; }
  if (e.evt === 'screen') {
    if (!usb.connected) screenEco = e.online ? e.eco : undefined;
    setWifi(!!e.online);
    if (e.online) onScreenRev(e.settingsRev);
  } else if (e.evt === 'settingsSaved') onBoardSaved(e);
}
function setWifi(online) {
  wsWaiting = false;
  wsScreen = online;
  renderLink();
}

// ---------- 健康紀錄（同一條連線；正在同步角色時先不插隊） ----------
const health = mountHealth({
  petName: () => pet.character.name,
  link: {
    name: () => (lookBusy ? '' : usb.connected ? 'USB' : viaWifi() ? 'Wi-Fi' : ''),
    ask(m) {
      if (lookBusy) return false;
      if (usb.connected) { usb.write(m).catch(() => {}); return true; }
      return viaWifi() && !!source.send?.(m);
    },
    async open(say) {
      if (lookBusy) { say('', '正在同步角色，等它完成再更新'); return false; }
      if (!usbSupported()) { say('', linkHint()); return false; }
      return ensureUsb(say);
    },
  },
});

// ---------- 同步穿搭與背景（主畫面的「同步到變身器螢幕」） ----------
const look = new LookState();
const currentBg = () => BACKGROUNDS.find((b) => b.id === pet.container.dataset.bg) || BACKGROUNDS[0];
const currentSig = () => lookSig(pet.stage.def.id, pet.stage.wornIds(), currentBg().id);
const timeText = (at) => new Date(at).toLocaleString('zh-TW', { hour12: false });

function renderLook() {
  const [kind, text] = LOOK_TEXT[look.of(currentSig())];
  for (const id of ['lookState', 'lookState2']) { $(id).className = `status ${kind}`; $(id).textContent = text; }
  document.querySelector('[data-phase=look]').classList.toggle('done', look.of(currentSig()) === 'synced');
  $('lookTime').textContent = look.last ? timeText(look.last.at) : '從未同步';
}
function setLookMsg(kind, text, percent = null) {
  $('lookMsg').className = `sync-msg ${kind}`;
  $('lookMsg').textContent = text;
  $('lookProgress').classList.toggle('hidden', percent === null);
  $('lookProgress').firstElementChild.style.width = `${percent || 0}%`;
}

// 角色、配件或背景一變就更新狀態；預覽圖等停手再重拍
let framesTimer = 0;
function lookChanged() {
  view.bg = currentBg();
  if (!lookBusy && $('lookMsg').classList.contains('ok')) setLookMsg('', '');   // 換裝後「已收到」就不成立了；失敗原因留著
  renderLook();
  view.message = previewMessage(screenSettings);
  if (view.live.on) stopLive();                    // 搭配變了，動畫要重新拍
  clearTimeout(framesTimer);
  framesTimer = setTimeout(() => {
    if (lookBusy) return;
    const resume = pet.stage.settle();
    try { view.look = lookPoses(pet.stage, POSES); } finally { resume(); }
  }, 200);
}
pet.stage.on('accessories', lookChanged);
onBgChange = lookChanged;

// 傳穿搭相關的指令共用：選好連線、擋重複按、把失敗原因留在畫面上；回傳有沒有成功
async function lookJob(run) {
  if (lookBusy) return false;
  lookBusy = true;
  $('lookSync').disabled = $('lookReset').disabled = true;
  try {
    const wifi = !usb.connected && viaWifi();
    if (!wifi && !usb.connected && !usbSupported()) throw new Error(linkHint());
    if (!wifi && !(await ensureUsb(setLookMsg))) return false;
    lookLink = wifi ? 'wifi' : 'usb';
    await run(wifi ? async (m) => { if (!source.send?.(m)) throw new Error('closed'); } : (m) => usb.write(m));
    return true;
  } catch (err) {
    setLookMsg('err', err.message);
    sound.sys('fail');
    return false;
  } finally {
    lookListener = null;
    lookLink = '';
    lookBusy = false;
    $('lookSync').disabled = $('lookReset').disabled = false;
    renderLook();
  }
}

$('lookSync').addEventListener('click', async () => {
  if (lookBusy) return;
  $('lookSync').textContent = '同步中…';
  $('lookSync').textContent = (await lookJob(sendLook)) ? '同步到變身器螢幕' : '重新嘗試';
});
async function sendLook(send) {
  setLookMsg('wait', '準備素材…', 0);
  await new Promise((r) => setTimeout(r, 50));     // 先讓「準備素材」顯示出來
  // 從這裡開始固定成現在這一套；傳送途中再換裝，算下一次的變更
  const sig = currentSig(), art = await lookArt();
  let quarter = 0, at = 0;
  try {
    await sendAppearance(send, art, (fn) => { lookListener = fn; }, (n, waiting) => {
      at = n;
      setLookMsg('wait', waiting ? `連線斷了一下，等它連回來再接著傳（${n}%）` : `同步中 ${n}%`, n);
      const q = Math.min(3, Math.floor(n / 25));
      if (q > quarter) { quarter = q; sound.play(`sys.send${q - 1}`); }
    }, lookLink === 'wifi');
  } catch (err) {
    throw new Error(`同步失敗（停在 ${at}%）：${err.message}。沒傳完時螢幕會維持原本的樣子，這套搭配也還在。`);
  }
  look.done(sig);
  sound.sys('done');
  setLookMsg('ok', sig === currentSig() ? '✓ 螢幕已收到這套搭配' : '✓ 剛才那套已經傳到螢幕；之後換的還沒同步');
}

// 目前這套搭配的螢幕素材。動態預覽和同步用同一份，所以預覽看到的就是螢幕會收到的
let artSig = '', art = null;
function lookArt() {
  const sig = currentSig();
  if (artSig !== sig || !art) {
    const resume = pet.stage.settle(); // 正在表演的話先回到平常的姿勢再拍
    try { art = appearancePixels(pet.stage, currentBg()); } finally { resume(); }
    artSig = sig;
    art.catch(() => { artSig = ''; });
  }
  return art;
}

// 恢復螢幕內建、會動的貝貝。帶空的 offset／data，舊版螢幕程式才會回 -1（不支援），原本的穿搭不受影響
$('lookReset').addEventListener('click', () => lookJob(async (send) => {
  setLookMsg('wait', '正在恢復預設貝貝…');
  const id = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  const next = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('螢幕沒有回應，請確認連線後再試一次。')), 4500);
    lookListener = (e) => {
      if (e.evt === 'closed' || (e.evt === 'screen' && !e.online)) { clearTimeout(timer); reject(new Error('連線中斷，請重新連線後再試一次。')); }
      else if (e.evt === 'lookAck' && e.id === id) { clearTimeout(timer); resolve(e.next); }
    };
    send({ cmd: 'look', id, reset: true, offset: 0, data: '' }).catch(() => { clearTimeout(timer); reject(new Error('傳送失敗，請確認連線後再試一次。')); });
  });
  if (next !== 0) throw new Error('這塊螢幕的程式還不支援恢復預設貝貝，更新螢幕程式後才能用。螢幕畫面沒有變動。');
  look.doneBuiltin();
  sound.sys('done');
  setLookMsg('ok', '✓ 螢幕已換回預設貝貝；網頁的搭配和收藏都還在');
}));

// ---------- 螢幕設定（「套用設定」只送設定，不送圖片） ----------
// 選項按鈕（光環與文字顏色、呼吸節奏）
const swatch = (colors) => `<b class="swatch">${colors.map((c) => `<i style="background:${c}"></i>`).join('')}</b>`;
const OPTION_SETS = {
  palette: Object.entries(PALETTES).map(([k, p]) => [k, swatch(p.colors) + p.name]),
  breath: Object.entries(BREATHS).map(([k, b]) => [k, b.name]),
};
for (const k of ['btnTap', 'btnDbl', 'btnHold']) form.querySelector(`[name=${k}]`).innerHTML = Object.entries(BUTTONS).map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
for (const [name, opts] of Object.entries(OPTION_SETS)) {
  form.querySelector(`[data-name=${name}]`).innerHTML = opts.map(([k, html]) =>
    `<label><input type="radio" name="${name}" value="${k}"><span>${html}</span></label>`).join('');
}

function fillForm(s) {
  for (const [k, v] of Object.entries(s)) {
    form.querySelectorAll(`[name=${k}]`).forEach((el) => {
      if (el.type === 'radio') el.checked = el.value === String(v);
      else if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    });
  }
  refreshForm();
}

function readForm() {
  const o = { ...screenSettings };   // 表單沒有的欄位（舊的角色、背景）保留原值，才不會被改回預設
  for (const k of Object.keys(DEFAULTS)) {
    const els = [...form.querySelectorAll(`[name=${k}]`)];
    if (!els.length) continue;
    if (els[0].type === 'radio') o[k] = els.find((e) => e.checked)?.value;
    else if (els[0].type === 'checkbox') o[k] = els[0].checked;
    else if (els[0].type === 'text' || els[0].tagName === 'SELECT') o[k] = els[0].value;
    else o[k] = Number(els[0].value);
  }
  return normalize(o);
}

function refreshForm() {
  const s = readForm();
  const errs = validate(s);
  $('nickErr').textContent = errs.join('；');
  if (errs.length) $('nickErr').closest('details').open = true;   // 手機上這一組可能收著
  $('brightOut').textContent = s.eco && s.bright > ECO_BRIGHT ? `${s.bright}%（省電中最多 ${ECO_BRIGHT}%）` : `${s.bright}%`;
  $('volOut').textContent = `${s.vol}%`;
  for (const k of ['vol', 'sndPet', 'sndSys', 'sndHeart']) form.querySelector(`[name=${k}]`).disabled = !s.sound;
  form.querySelector('[name=bpmHigh]').disabled = !s.careBpm;
  form.querySelector('[name=stretchMin]').disabled = !s.careStretch;
  form.querySelector('[name=rounds]').disabled = !s.careBreath;
  view.settings = s;
  view.message = previewMessage(s);
  if (view.live.on && !errs.length) view.live.apply(s);
  if (!errs.length) { screenSettings = s; saveSettings(s); }
  renderEco();
  renderSet();
  return { s, errs };
}

const clearSetOk = () => { if ($('syncMsg').classList.contains('ok')) setSyncMsg('', ''); };   // 又改了設定，「已套用」就不成立了
form.addEventListener('input', (e) => {
  refreshForm();
  clearSetOk();
  if (e.target.name === 'breath') {   // 換節奏時在預覽示範一輪
    view.breathFrom = performance.now();
    view.breathUntil = view.breathFrom + BREATHS[screenSettings.breath].ms.reduce((a, b) => a + b, 0);
  }
});
form.addEventListener('submit', (e) => e.preventDefault());
$('resetBtn').addEventListener('click', () => {
  const { character, bg } = screenSettings;
  fillForm({ ...DEFAULTS, character, bg });
  clearSetOk();
});

function setSyncMsg(kind, text) {
  $('syncMsg').className = `sync-msg ${kind}`;
  $('syncMsg').textContent = text;
}

// 設定的套用狀態。applied：{ at, rev, set }，螢幕確認過的最後一份；waiting：已經送出、還沒確認的
let applied = loadLastSync();
let waiting = applied?.pending || null;   // { rev, set, timer, saved }；saved = 感測器板已存好，螢幕還沒上線
let setConfirmed = false;  // 目前接著的螢幕回報的版本就是 applied
const settingsKey = (s) => JSON.stringify(normalize(s));

function renderSet() {
  const same = applied?.set === settingsKey(screenSettings);
  const [kind, text] = waiting?.saved ? ['warn', '已儲存，等待螢幕套用']
    : waiting ? ['wait', '套用中…']
    : !applied?.at ? ['off', '尚未套用']
    : applied.set && !same ? ['warn', '有變更，尚未套用']
    : same && setConfirmed ? ['on', '已套用']
    : ['off', '尚未確認'];
  $('setState').className = `status ${kind}`;
  $('setState').textContent = text;
  $('lastSync').textContent = applied?.at ? timeText(applied.at) : '從未套用';
}

// 螢幕回報它套用到哪一版設定（USB 的 hello、感測器板的 screen）
function onScreenRev(rev) {
  if (waiting && rev === waiting.rev) { settingsDone(); return; }
  setConfirmed = !!applied?.rev && rev === applied.rev;
  renderSet();
}
function settingsDone() {
  clearTimeout(waiting.timer);
  const ecoOf = (rec) => !!rec?.set && JSON.parse(rec.set).eco;
  const eco = ecoOf(waiting), ecoTouched = eco || ecoOf(applied);
  applied = { at: Date.now(), rev: waiting.rev, set: waiting.set };
  waiting = null;
  setConfirmed = true;
  sound.sys('set');
  saveLastSync(applied);
  $('syncBtn').disabled = false;
  if (eco && screenEco === undefined) setSyncMsg('ok', '✓ 設定已套用；省電模式要更新螢幕程式後才會生效');
  // 省電還要感測器板一起調暗燈環、關掉震動；只接 USB 時碰不到感測器板
  else if (ecoTouched && !wsConnected()) setSyncMsg('wait', '螢幕已套用，等待感測器板同步');
  else setSyncMsg('ok', '✓ 設定已套用');
  renderSet();
}
function settingsFailed(text) {
  clearTimeout(waiting?.timer);
  waiting = null;
  $('syncBtn').disabled = false;
  setSyncMsg('err', text);
  sound.sys('fail');
  renderSet();
}

$('syncBtn').addEventListener('click', async () => {
  const { s, errs } = refreshForm();
  if (errs.length) { setSyncMsg('err', '請先修正：' + errs.join('；')); return; }
  if (!wsConnected() && !usb.connected && !usbSupported()) { setSyncMsg('err', linkHint()); return; }
  $('syncBtn').disabled = true;
  if (!wsConnected() && !(await ensureUsb(setSyncMsg))) { $('syncBtn').disabled = false; return; }
  clearTimeout(waiting?.timer);
  waiting = { rev: Math.floor(Date.now() / 1000), set: settingsKey(s) };
  const msg = toMessage(s, waiting.rev);
  setSyncMsg('wait', '套用中…');
  renderSet();
  if (wsConnected()) applyOverWifi(msg);
  if (usb.connected && !viaWifi()) await applyOverUsb(msg);
});

// Wi-Fi：網頁 → 感測器板（存起來）→ 螢幕；結果由 onBoardSaved()、onScreenRev() 收
function applyOverWifi(msg) {
  waiting.timer = setTimeout(() => {
    if (waiting?.rev === msg.rev && !waiting.saved) settingsFailed('沒有收到螢幕的回覆：確認螢幕已開機、連上感測器板後再按一次。');
  }, 5000);
  source.send(msg);
}
function onBoardSaved(e) {
  if (waiting?.rev !== e.rev || e.screenOnline || usb.connected) return;
  // 感測器板已經存好；螢幕連上時會自動補送
  clearTimeout(waiting.timer);
  waiting = { rev: waiting.rev, set: waiting.set, saved: true };
  saveLastSync({ ...applied, pending: waiting });   // 重新整理網頁後還記得在等
  $('syncBtn').disabled = false;
  setSyncMsg('wait', '設定已儲存，等待螢幕套用（螢幕連上後會自動補送）');
  renderSet();
}

// USB：網頁 → 螢幕（不經過感測器板）
async function applyOverUsb(msg) {
  try {
    await usb.sendSettings(msg);
  } catch {
    if (waiting?.rev === msg.rev) settingsFailed('沒有收到螢幕的回覆：拔掉 USB 線再插上後重按一次。');
    return;
  }
  if (waiting?.rev === msg.rev) settingsDone();
}

setPreviewLevel(0);
fillForm(screenSettings);
lookChanged();
renderLink();
setPage();
addEventListener('hashchange', setPage);

// 打開網頁就自動連線：從 ESP32 開啟時接 Wi-Fi，否則先用模擬訊號
connect();
requestAnimationFrame(tick);
