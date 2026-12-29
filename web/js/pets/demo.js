// 角色展示頁（pets.html）的介面邏輯
import { PetStage, PETS } from './stage.js';
import { mountOutfitPanel } from './outfit_ui.js';
import { mountFavorites } from './favorites.js';
import { mountTurnHint } from './turn_hint.js';
import { BACKGROUNDS, bgCss as imageCss } from '../backgrounds.js';
import { mountBgFx } from '../bgfx.js';
import { sound, attachPet, mountSoundControl, mountShow, mountTaps } from '../sound/game.js';

const $ = (id) => document.getElementById(id);
const STATE_NAME = { calm: '平靜', happy: '開心', comfort: '緊張・需要安撫' };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const narrow = () => matchMedia('(max-width: 820px)').matches;
const INSETS = () => (narrow() ? { top: 0.34, bottom: 0.25 } : { top: 0.27, bottom: 0.22 });
const stage = new PetStage($('stage'), { transparent: true, insets: INSETS(), storeKey: 'magicPetOutfit', preview: true, live: true });
mountTurnHint(stage);
matchMedia('(max-width: 820px)').addEventListener('change', () => { stage.insets = INSETS(); stage.fit(); });
window.petStage = stage;
attachPet(stage);
mountTaps();
mountSoundControl($('soundBox'), () => sound.call(stage.def.id, 'greet'));
mountShow($('soundBox'), stage, (text) => { if (text) $('petLine').textContent = text; else say(stage.petState); });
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
const MOOD_NAME = { curious: '好奇', sleep: '打瞌睡' };
function say(kind) {
  const def = stage.def;
  $('petName').textContent = `${def.no} ${def.name}`;
  $('petLine').textContent = pick(def.lines[kind] || def.lines.calm);
  $('petMeta').textContent = `狀態：${MOOD_NAME[stage.pet.mood] || STATE_NAME[stage.petState]}`;
}
function choose(id) {
  stage.setPet(id);
  localStorage.setItem('magicPet', id);
  for (const b of grid.children) b.classList.toggle('on', b.dataset.pet === id);
  for (const b of $('petList').children) b.classList.toggle('active', b.dataset.pet === id);
  $('petCurName').textContent = stage.def.name;
  $('petCur').style.backgroundImage = `url(${thumbs[id]})`;
  markBgRecommend();
  $('moonRow').style.display = id === 'rabbit' ? '' : 'none';
  if (id === 'rabbit') stage.pet.parts.moon.visible = $('moonToggle').checked;
  stage.setArousalLevel(+$('arousal').value / 100);
  setState($('stateBar').querySelector('.on')?.dataset.state || 'calm');
}
$('moonToggle').onchange = (e) => { if (stage.pet.parts.moon) stage.pet.parts.moon.visible = e.target.checked; };

// ---------- 狀態 ----------
function setState(s, speak = true) {
  // 好奇、打瞌睡是平靜時的表情變化
  const mood = s === 'curious' || s === 'sleep' ? s : null;
  stage.setPetState(mood ? 'calm' : s);
  stage.pet.setMood(mood);
  for (const b of $('stateBar').children) b.classList.toggle('on', b.dataset.state === s);
  if (speak) say(s === 'curious' ? 'alert' : s);
}
for (const b of $('stateBar').children) b.onclick = () => {
  const mood = { happy: 'happy', comfort: 'comfort', curious: 'curious', sleep: 'sleepy' }[b.dataset.state];
  if (mood) sound.call(stage.def.id, mood);
  $('autoState').checked = false; setState(b.dataset.state);
};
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
$('stpBtn').onclick = async () => {
  $('stpBtn').disabled = true;
  $('exportNote').textContent = '正在轉成 STEP…';
  try {
    await new Promise((r) => setTimeout(r, 30)); // 先讓提示顯示出來
    const { file, bytes, faces } = await stage.downloadSTEP();
    $('exportNote').textContent = `已匯出 ${file}（${(bytes / 1048576).toFixed(1)} MB，${faces.toLocaleString()} 個三角面）。STEP 是三角面版本，只含當下形狀，沒有顏色與動畫；單位 mm（1 個模型單位 = 100 mm）。`;
  } catch (err) {
    $('exportNote').textContent = '匯出 STEP 失敗：' + err.message;
  }
  $('stpBtn').disabled = false;
};
for (const [btn, kind, note] of [['objBtn', 'obj', 'OBJ 只含形狀與法線，沒有顏色（OBJ 的顏色要另外的 .mtl 檔）。'], ['fbxBtn', 'fbx', 'FBX 含形狀、法線與每個部件的底色，沒有動畫。']]) {
  $(btn).onclick = async () => {
    $(btn).disabled = true;
    try {
      const { file, bytes, faces } = await stage.downloadMesh(kind);
      $('exportNote').textContent = `已匯出 ${file}（${(bytes / 1048576).toFixed(1)} MB，${faces.toLocaleString()} 個三角面）。${note}只含當下姿勢，Y 軸朝上，模型單位。`;
    } catch (err) {
      $('exportNote').textContent = `匯出 ${kind.toUpperCase()} 失敗：` + err.message;
    }
    $(btn).disabled = false;
  };
}
// ---------- 匯出格式說明（按小驚嘆號顯示） ----------
const FMT_INFO = {
  "glb": [
    "GLB",
    "最通用的 3D 檔，有顏色、材質和部位名稱。Blender、Unity、網頁、Windows 3D 檢視器都能直接打開。想拿去做動畫或展示，選這個。"
  ],
  "stp": [
    "STEP（.stp）",
    "CAD 用的格式，給機構設計、做外殼、3D 列印前量尺寸用。這裡是三角面版本（有稜角），只有形狀，沒有顏色；單位 mm。檔案較大。"
  ],
  "obj": [
    "OBJ",
    "最簡單通用的 3D 格式，幾乎所有 3D 軟體和切片軟體都能開。只有形狀，沒有顏色（顏色要另外的 .mtl 檔）。"
  ],
  "fbx": [
    "FBX",
    "Maya、3ds Max、Unity、Unreal 等常用的格式。這裡含形狀和每個部件的底色，沒有骨架和動畫。"
  ],
  "png": [
    "PNG",
    "目前畫面的截圖，用在報告和簡報。不是 3D 檔。"
  ]
};
document.querySelectorAll('#fmtRow .info').forEach((btn) => {
  btn.onclick = () => {
    const box = $('fmtInfo'), on = btn.classList.contains('on');
    document.querySelectorAll('#fmtRow .info').forEach((b) => b.classList.remove('on'));
    if (on) { box.hidden = true; return; }
    btn.classList.add('on');
    const [name, text] = FMT_INFO[btn.dataset.fmt];
    box.innerHTML = '';
    const b = document.createElement('b'); b.textContent = name + '：';
    box.append(b, text);
    box.hidden = false;
  };
});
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
const bgCss = (bg) => imageCss(bg) || (bg.id === 'magic' ? MAGIC_SKY : '');
for (const bg of BG_LIST) {
  const b = document.createElement('button');
  b.className = 'bg-chip' + (bg.id === 'plain' ? ' plain' : '');
  b.dataset.bg = bg.id;
  if (bgCss(bg)) b.style.backgroundImage = bgCss(bg);
  b.innerHTML = `<span class="tag" hidden></span><span class="nm">${bg.name}</span>`;
  b.addEventListener('click', () => { chooseBg(bg.id); closeDocks(); });
  $('bgList').appendChild(b);
}
const bgFx = mountBgFx($('stage'));
function chooseBg(id) {
  const bg = BG_LIST.find((b) => b.id === id) || PLAIN;
  $('stage').style.backgroundImage = bgCss(bg);
  bgFx.set(bg);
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

// ---------- 左上：配件（套裝區＋單品背包，和首頁共用） ----------
const outfit = mountOutfitPanel(stage, {
  dock: $('petDock'), row: $('petDock').querySelector('.dock-row'), toastHost: $('stage'),
  closeOthers: () => closeDocks('bag'),
  onChange: (st, names) => { $('accNow').textContent = names.length ? `目前搭配（${st.name}）：${names.join('、')}` : '目前沒有配件'; },
});
const setBag = (open) => outfit.setBag(open);
$('openBagBtn').onclick = (e) => { e.stopPropagation(); closeDocks('bag'); setBag(true); };
$('clearAccBtn').onclick = () => stage.clearAccessories();
// 收藏：四個網頁共用同一份
mountFavorites({ stage, host: $('favs'), pets: PETS, apply(pet, items) { closeDocks(); setBag(false); stage.outfit = [...items]; choose(pet); stage.changed(); } });

chooseBg(localStorage.getItem('magicBg') || 'plain');
choose(localStorage.getItem('magicPet') || PETS[0].id);
markView();
