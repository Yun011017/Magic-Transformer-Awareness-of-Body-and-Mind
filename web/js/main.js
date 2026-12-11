import { SimSource, WsSource, SerialSource } from './sources.js';
import { SignalState, CONFIG, LEVEL_TEXT } from './signal.js';
import { drawPpg, drawGsr, drawHistory } from './charts.js';
import { Pet3D } from './pet3d.js';
import { CHARACTERS, BACKGROUNDS } from './characters/index.js';
import { ACCESSORIES } from './characters/accessories.js';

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
  const c = CHARACTERS.find((x) => x.id === id);
  const grad = c ? `linear-gradient(135deg, ${c.swatch[0]}, ${c.swatch[1]})` : 'linear-gradient(135deg, #ffd36e, #ff8fc8)';
  el.style.backgroundImage = thumbs[id] ? `url(${thumbs[id]}), ${grad}` : grad;
  el.classList.toggle('has-img', !!thumbs[id]);
}
function closeDocks(except) {
  for (const d of ['petDock', 'bgDock']) {
    if (d === except) continue;
    $(d).classList.remove('open');
    $(d).querySelector('.dock-btn').setAttribute('aria-expanded', 'false');
  }
}
function toggleDock(id) {
  closeDocks(id);
  const open = $(id).classList.toggle('open');
  $(id).querySelector('.dock-btn').setAttribute('aria-expanded', String(open));
}
$('petToggle').addEventListener('click', (e) => { e.stopPropagation(); toggleDock('petDock'); });
$('bgToggle').addEventListener('click', (e) => { e.stopPropagation(); toggleDock('bgDock'); });
document.addEventListener('click', (e) => { if (!e.target.closest('.dock')) closeDocks(); });

function choosePet(id, { keepBg = false } = {}) {
  petSpec = CHARACTERS.find((c) => c.id === id) || { id, name: '自訂模型' };
  pet.setCharacter(id);
  localStorage.setItem('petId', id);
  document.querySelectorAll('[data-pet]').forEach((b) => b.classList.toggle('active', b.dataset.pet === id));
  $('petName').textContent = pet.character.name;
  $('petCurName').textContent = pet.character.name;
  setThumb($('petCur'), id);
  if (!keepBg && petSpec.defaultBg) chooseBg(petSpec.defaultBg);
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
for (const c of CHARACTERS) petButton(c.id, c.name, c.desc);
for (const bg of BACKGROUNDS) {
  const b = document.createElement('button');
  b.className = 'bg-chip';
  b.dataset.bg = bg.id;
  b.style.backgroundImage = bgImage(bg);
  b.innerHTML = `<span>${bg.name}</span>`;
  b.addEventListener('click', () => { chooseBg(bg.id); closeDocks(); });
  $('bgList').appendChild(b);
}
chooseBg(localStorage.getItem('bgId') || 'room');
choosePet(localStorage.getItem('petId') || 'mochi', { keepBg: true });
// 角色縮圖（用 3D 實際畫出來）
setTimeout(() => {
  thumbs = Pet3D.renderThumbs(CHARACTERS.map((c) => c.id));
  document.querySelectorAll('[data-pet] .thumb').forEach((el) => setThumb(el, el.closest('[data-pet]').dataset.pet));
  setThumb($('petCur'), localStorage.getItem('petId') || 'mochi');
}, 300);
// ---------- 配飾滾輪 ----------
const ITEM_H = 46;
const accItems = ACCESSORIES.map((acc, i) => {
  const el = document.createElement('div');
  el.className = 'wheel-item';
  el.dataset.acc = acc.id;
  el.dataset.i = i;
  el.innerHTML = `<span class="acc-thumb${acc.build ? '' : ' none'}"></span><span>${acc.name}</span>`;
  el.addEventListener('click', () => scrollToAcc(i));
  $('accList').appendChild(el);
  return el;
});
let accIndex = Math.max(0, ACCESSORIES.findIndex((a) => a.id === (localStorage.getItem('accId') || 'none')));
function scrollToAcc(i, smooth = true) {
  i = Math.max(0, Math.min(ACCESSORIES.length - 1, i));
  $('accList').scrollTo({ top: i * ITEM_H, behavior: smooth ? 'smooth' : 'auto' });
}
function applyAcc(i) {
  if (i === accIndex && pet.accId === ACCESSORIES[i].id) return;
  accIndex = i;
  pet.setAccessory(ACCESSORIES[i].id);
  localStorage.setItem('accId', ACCESSORIES[i].id);
  accItems.forEach((el, k) => el.classList.toggle('active', k === i));
}
// 捲動時做出滾輪的立體感，停下來就選中間那個
let accTimer = 0;
function drumEffect() {
  const top = $('accList').scrollTop;
  accItems.forEach((el, k) => {
    const d = k - top / ITEM_H;
    el.style.transform = `perspective(240px) rotateX(${(-d * 32).toFixed(1)}deg) scale(${(1 - Math.min(1, Math.abs(d)) * 0.18).toFixed(3)})`;
    el.style.opacity = String(Math.max(0.15, 1 - Math.abs(d) * 0.55));
  });
}
$('accList').addEventListener('scroll', () => {
  drumEffect();
  clearTimeout(accTimer);
  accTimer = setTimeout(() => applyAcc(Math.round($('accList').scrollTop / ITEM_H)), 120);
});
$('accUp').addEventListener('click', () => scrollToAcc(Math.round($('accList').scrollTop / ITEM_H) - 1));
$('accDown').addEventListener('click', () => scrollToAcc(Math.round($('accList').scrollTop / ITEM_H) + 1));
pet.setAccessory(ACCESSORIES[accIndex].id);
accItems.forEach((el, k) => el.classList.toggle('active', k === accIndex));
requestAnimationFrame(() => { scrollToAcc(accIndex, false); drumEffect(); });
setTimeout(() => {
  const at = Pet3D.renderAccessoryThumbs();
  document.querySelectorAll('[data-acc] .acc-thumb').forEach((el) => {
    const url = at[el.parentElement.dataset.acc];
    if (url) el.style.backgroundImage = `url(${url})`;
  });
}, 500);

pet.loadCustomModel().then((ok) => { if (ok) petButton('custom', '自訂模型', 'models/pet.glb'); });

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
  } else {
    source = new SerialSource(onFrame, setStatus);
  }
  source.start();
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

  pet.setState({ intensity: state.intensity(), bpm: state.bpm, active: state.fingerOn(), level: state.level(), scenario: scenarioRun?.key });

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

// 打開網頁就自動連線：從 ESP32 開啟時接 Wi-Fi，否則先用模擬訊號
connect();
requestAnimationFrame(tick);
