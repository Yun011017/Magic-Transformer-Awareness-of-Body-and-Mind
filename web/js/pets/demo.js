// 角色展示頁（pets.html）的介面邏輯
import { PetStage, PETS, accessoriesFor, accById } from './stage.js';
import { BACKGROUNDS } from '../backgrounds.js';

const $ = (id) => document.getElementById(id);
const STATE_NAME = { calm: '平靜', happy: '開心', comfort: '緊張・需要安撫' };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const narrow = () => matchMedia('(max-width: 820px)').matches;
const INSETS = () => (narrow() ? { top: 0.34, bottom: 0.25 } : { top: 0.27, bottom: 0.22 });
const stage = new PetStage($('stage'), { transparent: true, insets: INSETS(), storeKey: 'magicPetAccessories' });
matchMedia('(max-width: 820px)').addEventListener('change', () => { stage.insets = INSETS(); stage.fit(); });
window.petStage = stage;
// 對外 API（之後接真實感測器時直接呼叫這四個）
window.petAPI = {
  setPetState: (s) => stage.setPetState(s),
  setHeartRate: (bpm) => stage.setHeartRate(bpm),
  triggerHeartbeat: () => stage.triggerHeartbeat(),
  setArousalLevel: (v) => stage.setArousalLevel(v),
};

// ---------- 角色選擇 ----------
const thumbs = PetStage.renderThumbs(160);
const grid = $('petGrid');
for (const def of PETS) {
  const b = document.createElement('button');
  b.dataset.pet = def.id;
  b.title = `${def.no} ${def.name}`;
  b.innerHTML = `<img alt="" src="${thumbs[def.id]}"><span>${def.name}</span>`;
  b.onclick = () => choose(def.id);
  grid.appendChild(b);
}
function say(kind) {
  const def = stage.def;
  $('petName').textContent = `${def.no} ${def.name}`;
  $('petLine').textContent = pick(def.lines[kind] || def.lines.calm);
  $('petMeta').textContent = `狀態：${STATE_NAME[stage.petState]}`;
}
function choose(id) {
  stage.setPet(id);
  localStorage.setItem('magicPet', id);
  for (const b of grid.children) b.classList.toggle('on', b.dataset.pet === id);
  for (const b of $('petList').children) b.classList.toggle('active', b.dataset.pet === id);
  $('petCurName').textContent = stage.def.name;
  $('petCur').style.backgroundImage = `url(${thumbs[id]})`;
  buildWheel();
  markBgRecommend();
  $('moonRow').style.display = id === 'rabbit' ? '' : 'none';
  if (id === 'rabbit') stage.pet.parts.moon.visible = $('moonToggle').checked;
  stage.setArousalLevel(+$('arousal').value / 100);
  say(stage.petState);
}
$('moonToggle').onchange = (e) => { if (stage.pet.parts.moon) stage.pet.parts.moon.visible = e.target.checked; };

// ---------- 狀態 ----------
function setState(s, speak = true) {
  stage.setPetState(s);
  for (const b of $('stateBar').children) b.classList.toggle('on', b.dataset.state === s);
  if (speak) say(s);
}
for (const b of $('stateBar').children) b.onclick = () => { $('autoState').checked = false; setState(b.dataset.state); };
stage.on('poke', () => say('poke'));

// ---------- 鏡頭 ----------
const viewBtns = [...document.querySelectorAll('[data-view]')];
const markView = () => {
  for (const b of viewBtns) b.classList.toggle('on', !stage.rotateMode && b.dataset.view === stage.view);
  $('rotateBtn').classList.toggle('on', stage.rotateMode);
};
for (const b of viewBtns) b.onclick = () => { stage.setView(b.dataset.view); markView(); };
$('rotateBtn').onclick = () => { stage.setRotateMode(!stage.rotateMode); markView(); };
$('zoomIn').onclick = () => stage.zoomBy(1.15);
$('zoomOut').onclick = () => stage.zoomBy(1 / 1.15);
$('resetCam').onclick = () => { stage.resetCamera(); markView(); };

// ---------- 展示模式 ----------
const togglePresent = (on) => {
  $('app').classList.toggle('presenting', on);
  $('presentBtn').textContent = on ? '離開展示' : '展示模式';
};
$('presentBtn').onclick = () => togglePresent(!$('app').classList.contains('presenting'));
addEventListener('keydown', (e) => { if (e.key === 'Escape') togglePresent(false); });

// ---------- 模擬訊號 ----------
const hr = $('hr'), ar = $('arousal');
hr.oninput = () => { $('hrOut').value = hr.value; stage.setHeartRate(+hr.value); };
ar.oninput = () => {
  const v = +ar.value / 100;
  $('arOut').value = v.toFixed(2);
  stage.setArousalLevel(v);
  if ($('autoState').checked) autoState(v);
};
// 示範用：激發程度低→平靜、中→開心、高→安撫
function autoState(v) {
  const s = v > 0.7 ? 'comfort' : v > 0.4 ? 'happy' : 'calm';
  if (s !== stage.petState) setState(s);
}
$('autoState').onchange = (e) => e.target.checked && autoState(+ar.value / 100);
$('beatBtn').onclick = () => stage.triggerHeartbeat();
stage.setHeartRate(+hr.value);

// ---------- 匯出 ----------
$('exportBtn').onclick = async () => {
  $('exportBtn').disabled = true;
  try {
    const { file, bytes } = await stage.downloadGLB();
    $('exportNote').textContent = `已匯出 ${file}（${(bytes / 1024).toFixed(0)} KB）。GLB 只包含目前的姿勢，動畫沒有烘焙進檔案。`;
  } catch (err) {
    $('exportNote').textContent = '匯出失敗：' + err.message;
  }
  $('exportBtn').disabled = false;
};
$('shotBtn').onclick = () => {
  const a = document.createElement('a');
  a.href = stage.snapshot();
  a.download = `${stage.def.id}.png`;
  a.click();
};

// ---------- 左上：選擇夥伴（下拉） ----------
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
for (const def of PETS) {
  const b = document.createElement('button');
  b.className = 'pet-chip';
  b.dataset.pet = def.id;
  b.innerHTML = `<span class="thumb" style="background-image:url(${thumbs[def.id]})"></span><span class="txt"><b>${def.name}</b><small>${def.desc || ''}</small></span>`;
  b.addEventListener('click', () => { choose(def.id); closeDocks(); });
  $('petList').appendChild(b);
}

// ---------- 右上：背景（下拉）。手動選的背景不會因為換角色或配件被改掉 ----------
const PLAIN = { id: 'plain', name: '柔和淡紫', image: null, light: { sky: '#ffffff', ground: '#c9b8e0', hemi: 1.4, key: '#ffffff', keyI: 1.4 } };
const BG_LIST = [PLAIN, ...BACKGROUNDS];
const MAGIC_SKY = 'radial-gradient(900px 500px at 50% 0%, #2b1f55 0%, #141a33 70%)';
const bgCss = (bg) => (bg.image ? `url(${bg.image})` : bg.id === 'magic' ? MAGIC_SKY : '');
for (const bg of BG_LIST) {
  const b = document.createElement('button');
  b.className = 'bg-chip' + (bg.id === 'plain' ? ' plain' : '');
  b.dataset.bg = bg.id;
  if (bgCss(bg)) b.style.backgroundImage = bgCss(bg);
  b.innerHTML = `<span class="tag" hidden></span><span class="nm">${bg.name}</span>`;
  b.addEventListener('click', () => { chooseBg(bg.id); closeDocks(); });
  $('bgList').appendChild(b);
}
function chooseBg(id) {
  const bg = BG_LIST.find((b) => b.id === id) || PLAIN;
  $('stage').style.backgroundImage = bgCss(bg);
  stage.setLight(bg.light);
  localStorage.setItem('magicBg', bg.id);
  for (const b of $('bgList').children) b.classList.toggle('active', b.dataset.bg === bg.id);
  $('bgCurName').textContent = bg.name;
  const cur = $('bgCur');
  cur.style.backgroundImage = bgCss(bg) || 'radial-gradient(120% 90% at 50% 30%, #fbf9ff 0%, #ddd3f1 100%)';
}
// 角色的專屬背景只是「推薦」標記，不會自動切換
function markBgRecommend() {
  for (const b of $('bgList').children) {
    const bg = BG_LIST.find((x) => x.id === b.dataset.bg);
    const tag = b.querySelector('.tag');
    tag.hidden = !bg.pet;
    tag.textContent = bg.pet === stage.def.id ? `★ ${stage.def.name}推薦` : bg.pet ? PETS.find((p) => p.id === bg.pet).name : '';
    b.title = bg.pet === stage.def.id ? '目前角色的專屬推薦背景' : '';
  }
}

// ---------- 左上：配飾轉盤（停在哪一格就戴上；再點一下中間那格可以拿下） ----------
const ITEM_H = 46;
const accThumbs = {};
let wheelItems = [], accItems = [], accIndex = 0, accTimer = 0, quietScroll = false;
function buildWheel() {
  const pet = stage.def;
  accItems = [
    { type: 'clear', name: '移除全部配件' },
    { type: 'set', name: '專屬套裝' },
    ...accessoriesFor(pet.id).map((a) => ({ type: 'acc', id: a.id, name: a.name, own: !!a.pet })),
  ];
  const list = $('accList');
  list.innerHTML = '';
  wheelItems = accItems.map((it, i) => {
    const el = document.createElement('div');
    el.className = 'wheel-item' + (it.type === 'set' ? ' set' : '');
    el.dataset.i = i;
    if (it.id) el.dataset.acc = it.id;
    el.innerHTML = `<span class="acc-thumb${it.type === 'clear' ? ' none' : ''}"></span><span class="nm">${it.name}</span><span class="ck">✓</span>`;
    el.title = it.type === 'acc' ? `${it.name}（再點一下可以戴上／拿下）` : it.name;
    el.addEventListener('click', () => {
      const centered = Math.round(list.scrollTop / ITEM_H) === i;
      if (centered) applyAcc(i, true);
      else scrollToAcc(i);
    });
    list.appendChild(el);
    return el;
  });
  accIndex = 0;
  quietScroll = true; // 換角色時把轉盤轉回最上面，不要觸發「移除全部」
  list.scrollTo({ top: 0, behavior: 'auto' });
  setTimeout(() => { quietScroll = false; }, 200);
  drumEffect();
  markWorn();
  // 縮圖：依角色身形畫一次
  const paint = () => wheelItems.forEach((el, i) => {
    const it = accItems[i];
    const url = it.type === 'set' ? accThumbs[pet.id].__set : accThumbs[pet.id][it.id];
    if (url) el.querySelector('.acc-thumb').style.backgroundImage = `url(${url})`;
  });
  if (accThumbs[pet.id]) paint();
  else setTimeout(() => { accThumbs[pet.id] ||= PetStage.renderAccessoryThumbs(pet.id); if (stage.def.id === pet.id) paint(); }, 30);
}
function scrollToAcc(i, smooth = true) {
  i = Math.max(0, Math.min(accItems.length - 1, i));
  $('accList').scrollTo({ top: i * ITEM_H, behavior: smooth ? 'smooth' : 'auto' });
}
// toggle=true：點中間那格（已戴的拿下、沒戴的戴上）；false：轉盤停下來（戴上）
function applyAcc(i, toggle = false) {
  const it = accItems[i];
  if (!it) return;
  accIndex = i;
  if (it.type === 'clear') stage.clearAccessories();
  else if (it.type === 'set') toggle && stage.isSetWorn() ? stage.setIds().forEach((id) => stage.remove(id)) : stage.wearSet();
  else if (toggle) stage.toggle(it.id);
  else stage.wear(it.id);
  wheelItems.forEach((el, k) => el.classList.toggle('active', k === i));
}
function markWorn() {
  wheelItems.forEach((el, k) => {
    const it = accItems[k];
    el.classList.toggle('worn', it.type === 'acc' ? stage.isWorn(it.id) : it.type === 'set' ? stage.isSetWorn() : false);
  });
  const names = stage.wornIds().map((id) => accById(id).name);
  $('accNow').textContent = names.length ? `目前配件：${names.join('、')}` : '目前沒有配件';
}
stage.on('accessories', markWorn);
function drumEffect() {
  const top = $('accList').scrollTop;
  wheelItems.forEach((el, k) => {
    const d = k - top / ITEM_H;
    el.style.transform = `perspective(240px) rotateX(${(-d * 32).toFixed(1)}deg) scale(${(1 - Math.min(1, Math.abs(d)) * 0.18).toFixed(3)})`;
    el.style.opacity = String(Math.max(0.15, 1 - Math.abs(d) * 0.55));
  });
}
$('accList').addEventListener('scroll', () => {
  drumEffect();
  clearTimeout(accTimer);
  accTimer = setTimeout(() => {
    const i = Math.round($('accList').scrollTop / ITEM_H);
    if (quietScroll) { quietScroll = false; return; }
    if (i !== accIndex || accItems[i]?.type === 'acc') applyAcc(i);
  }, 140);
});
$('accUp').addEventListener('click', () => scrollToAcc(Math.round($('accList').scrollTop / ITEM_H) - 1));
$('accDown').addEventListener('click', () => scrollToAcc(Math.round($('accList').scrollTop / ITEM_H) + 1));
$('setBtn').onclick = () => stage.wearSet();
$('clearAccBtn').onclick = () => stage.clearAccessories();

chooseBg(localStorage.getItem('magicBg') || 'plain');
choose(localStorage.getItem('magicPet') || PETS[0].id);
markView();
