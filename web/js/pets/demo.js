// 角色展示頁（pets.html）的介面邏輯
import { PetStage, PETS, ITEMS, SETS, CATEGORIES, itemById } from './stage.js';
import { BACKGROUNDS } from '../backgrounds.js';

const $ = (id) => document.getElementById(id);
const STATE_NAME = { calm: '平靜', happy: '開心', comfort: '緊張・需要安撫' };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const narrow = () => matchMedia('(max-width: 820px)').matches;
const INSETS = () => (narrow() ? { top: 0.34, bottom: 0.25 } : { top: 0.27, bottom: 0.22 });
const stage = new PetStage($('stage'), { transparent: true, insets: INSETS(), storeKey: 'magicPetOutfit' });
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
  renderSets();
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
  if (except !== 'bag') setBag(false);
}
function toggleDock(id) {
  closeDocks(id);
  setBag(false);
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

// ---------- 左上：配件（套裝區＋單品背包） ----------
const petName = (id) => PETS.find((p) => p.id === id)?.name || '';
const setOf = (id) => SETS.find((s) => s.items.includes(id));
let itemThumbs = null, setThumbs = null, curCat = 'all', curTab = 'sets';
function setBag(open) {
  $('petDock').classList.toggle('bag-open', open);
  $('accToggle').setAttribute('aria-expanded', String(open));
  if (open) ensureThumbs();
}
$('accToggle').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = !$('petDock').classList.contains('bag-open');
  closeDocks('bag');
  setBag(open);
});
$('bagClose').onclick = () => setBag(false);
$('openBagBtn').onclick = (e) => { e.stopPropagation(); closeDocks('bag'); setBag(true); };
$('bag').addEventListener('click', (e) => e.stopPropagation());
for (const b of document.querySelectorAll('.tabs [data-tab]')) b.onclick = () => showTab(b.dataset.tab);
function showTab(tab) {
  curTab = tab;
  for (const b of document.querySelectorAll('.tabs [data-tab]')) { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', String(b.dataset.tab === tab)); }
  for (const p of document.querySelectorAll('.pane')) p.classList.toggle('on', p.dataset.pane === tab);
}

// 套裝卡片：目前角色推薦的排前面；每隻角色都能套用任何一套
function renderSets() {
  const grid = $('setGrid');
  const cur = stage.def.id;
  const list = [...SETS].sort((a, b) => (b.pet === cur) - (a.pet === cur));
  grid.innerHTML = '';
  for (const set of list) {
    const b = document.createElement('button');
    b.className = 'set-card';
    b.dataset.set = set.id;
    b.title = `套用「${set.name}」：${set.items.map((id) => itemById(id).name).join('、')}`;
    b.innerHTML = `<span class="sthumb"></span><span class="txt"><b>${set.name}</b><small>${set.items.length} 件 · 推薦：${petName(set.pet)}${set.pet === cur ? ' ★' : ''}</small><em class="full">✓ 完整穿戴</em></span>`;
    b.onclick = () => { const removed = stage.applySet(set.id); if (removed.length) toast(`已換成「${set.name}」`); };
    grid.appendChild(b);
  }
  paintThumbs();
  markWorn();
}
// 分類（每件單品只屬於一個主要分類，「全部」不會重複）
for (const c of CATEGORIES) {
  const n = c.id === 'all' ? ITEMS.length : ITEMS.filter((it) => it.cat === c.id).length;
  if (!n) continue;
  const b = document.createElement('button');
  b.className = 'cat' + (c.id === 'all' ? ' on' : '');
  b.dataset.cat = c.id;
  b.innerHTML = `${c.name}<small>${n}</small>`;
  b.onclick = () => { curCat = c.id; for (const x of $('catBar').children) x.classList.toggle('on', x === b); filterItems(); };
  $('catBar').appendChild(b);
}
for (const it of ITEMS) {
  const b = document.createElement('button');
  b.className = 'item-card';
  b.dataset.item = it.id;
  b.dataset.cat = it.cat;
  const set = setOf(it.id);
  b.title = `${it.name}${set ? `（${set.name}）` : ''}：點一下穿上，再點一下拿下`;
  b.innerHTML = `<span class="ithumb"></span><span class="nm">${it.name}</span><span class="ck" aria-hidden="true">✓</span>`;
  b.onclick = () => { const removed = stage.toggle(it.id); toastRemoved(removed); };
  $('itemGrid').appendChild(b);
}
function filterItems() { for (const b of $('itemGrid').children) b.hidden = curCat !== 'all' && b.dataset.cat !== curCat; }
$('bagClear').onclick = () => stage.clearAccessories();
$('clearAccBtn').onclick = () => stage.clearAccessories();

function ensureThumbs() {
  if (itemThumbs) return;
  itemThumbs = PetStage.renderItemThumbs(84);
  setThumbs = PetStage.renderSetThumbs(96);
  paintThumbs();
  markWorn();
}
function paintThumbs() {
  if (!itemThumbs) return;
  for (const b of $('itemGrid').children) b.querySelector('.ithumb').style.backgroundImage = `url(${itemThumbs[b.dataset.item]})`;
  for (const b of $('setGrid').children) b.querySelector('.sthumb').style.backgroundImage = `url(${setThumbs[b.dataset.set]})`;
}

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
function toastRemoved(removed) {
  if (removed?.length) toast(`位置重疊，已換下：${removed.map((d) => d.name).join('、')}`);
}

function markWorn() {
  const st = stage.outfitStatus();
  const complete = new Set(stage.completeSets().map((s) => s.id));
  for (const b of $('itemGrid').children) b.classList.toggle('worn', stage.isWorn(b.dataset.item));
  for (const b of $('setGrid').children) b.classList.toggle('worn', complete.has(b.dataset.set));
  const names = st.ids.map((id) => itemById(id).name);
  const label = st.kind === 'none' ? '未穿戴配件' : st.kind === 'set' ? `${st.name}（完整穿戴）` : `自訂搭配 · ${names.length} 件`;
  $('outfitStatus').textContent = label;
  $('accCurName').textContent = st.kind === 'none' ? '未穿戴' : st.kind === 'set' ? st.name : '自訂搭配';
  $('accNow').textContent = names.length ? `目前搭配（${st.name}）：${names.join('、')}` : '目前沒有配件';
  const cur = $('accCur');
  const url = st.kind === 'set' ? setThumbs?.[st.set.id] : st.ids.length ? itemThumbs?.[st.ids[st.ids.length - 1]] : null;
  cur.style.backgroundImage = url ? `url(${url})` : '';
  cur.classList.toggle('empty', !st.ids.length);
}
stage.on('accessories', () => markWorn());

chooseBg(localStorage.getItem('magicBg') || 'plain');
choose(localStorage.getItem('magicPet') || PETS[0].id);
markView();
// 縮圖在背景慢慢畫好（第一次打開面板時也會補畫）
setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(ensureThumbs, { timeout: 1500 }) : ensureThumbs()), 400);
