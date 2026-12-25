// 3D 列印輸出平台（print.html）的介面：選角色和配件 → 背景執行緒建模 → 預覽、標示、檢查、匯出
import { makeSource, MOODS, PETS, PetStage } from './source.js';
import { mountOutfitPanel } from '../pets/outfit_ui.js';
import { mountFavorites } from '../pets/favorites.js';
import { makeViewer } from './viewer.js';
import { to3MF, toSTL, zip } from './export.js';
import { partLabel } from './labels.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const src = makeSource($('src')), stage = src.stage, viewer = makeViewer($('view'));
const omit = new Set();
let res = null, worker = null, job = 0, timer = 0, refit = true, stale = true, anyway = false, mood = 'calm';

// ---------- 角色與配件 ----------
const thumbs = PetStage.renderThumbs(120), dock = $('petDock');
const closeAll = () => { dock.classList.remove('open'); $('petToggle').setAttribute('aria-expanded', 'false'); };
for (const def of PETS) {
  const b = el('button', 'pet-chip'); b.dataset.pet = def.id;
  const t = el('span', 'thumb'), x = el('span', 'txt'); t.style.backgroundImage = `url(${thumbs[def.id]})`;
  x.append(el('b', '', def.name), el('small', '', def.no)); b.append(t, x);
  b.onclick = () => { closeAll(); choose(def.id); };
  $('petList').appendChild(b);
}
$('petToggle').onclick = (e) => { e.stopPropagation(); const open = !dock.classList.contains('open'); panel.setBag(false); dock.classList.toggle('open', open); $('petToggle').setAttribute('aria-expanded', String(open)); };
$('petList').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', closeAll);
const panel = mountOutfitPanel(stage, { dock, row: dock.querySelector('.dock-row'), toastHost: $('stage'), closeOthers: closeAll });

function choose(id) {
  omit.clear(); refit = true;
  stage.setPet(id);
  try { localStorage.setItem('magicPrintPet', id); } catch { /* 不能存就算了 */ }
  for (const b of $('petList').children) b.classList.toggle('active', b.dataset.pet === id);
  $('petCur').style.backgroundImage = `url(${thumbs[id]})`; $('petCurName').textContent = stage.def.name;
  $('moonRow').hidden = id !== 'rabbit'; $('moonRow').style.display = id === 'rabbit' ? '' : 'none';
  queue(30);
}
stage.on('accessories', () => { omit.clear(); queue(80); });

// 收藏：一次換好角色和服裝，不會先用舊服裝重算一次
mountFavorites({ stage, host: $('favs'), pets: PETS, apply(pet, items) { closeAll(); panel.setBag(false); stage.outfit = [...items]; choose(pet); stage.changed(); } });

// ---------- 建模 ----------
const bedOf = () => ($('bed').value === 'custom' ? ['bx', 'by', 'bz'].map((k) => Math.max(50, +$(k).value || 200)) : $('bed').value.split(',').map(Number));
const height = () => Math.min(200, Math.max(40, +$('hNum').value || 80));
function queue(ms = 350) {
  stale = true; anyway = false; buttons();
  clearTimeout(timer); timer = setTimeout(run, ms);
}
function run() {
  worker?.terminate(); // 設定又變了：上一次還沒算完的直接停掉
  const id = ++job, input = src.collect({ moon: $('moon').checked, mood }), opts = { height: height(), base: $('base').value, delFail: $('delFail').checked, delWeak: $('delWeak').checked, omit: [...omit], splitClear: $('splitClear').checked, bed: bedOf() };
  const clear = [...new Set(input.parts.filter((p) => p.clear && p.own !== 'body').map((p) => input.names[p.own]))];
  $('clearNote').textContent = clear.length ? `預設和角色同一種材料。勾選後，${clear.join('、')}會分開輸出，可換透明材料。` : '這組沒有透明零件。';
  $('clearRow').classList.toggle('off', !clear.length); $('splitClear').disabled = !clear.length;
  busy('讀取模型', 0.03); viewer.dim(!!res);
  worker = new Worker(new URL('./worker.js?v=6', import.meta.url), { type: 'module' });
  worker.onerror = (e) => { if (id === job) failed(e.message || '背景程式無法啟動'); };
  worker.onmessage = ({ data }) => {
    if (data.id !== job) return;
    if (data.progress) return busy(data.progress, data.k);
    worker.terminate(); worker = null;
    if (data.error) return failed(data.error);
    res = data.res; res.input = { pet: input.petId, name: input.petName, names: input.names, mood: MOODS[mood] };
    stale = false; $('busy').hidden = true; viewer.dim(false);
    viewer.show(res, opts.bed, refit); refit = false;
    report(); buttons();
  };
  worker.postMessage({ id, input, opts }, input.parts.flatMap((p) => [p.P.buffer, p.C.buffer]));
}
function busy(text, k) { $('busy').hidden = false; $('busyText').textContent = text; if (k !== undefined) $('busyBar').style.width = `${Math.round(k * 100)}%`; }
function failed(msg) {
  $('busy').hidden = true; viewer.dim(true); $('checks').replaceChildren(); $('risks').replaceChildren();
  $('warns').replaceChildren(el('p', 'bad', `建模沒有成功：${msg}。請換一個尺寸或拿掉一件配件再試。`));
}

// ---------- 結果 ----------
const mm = (v) => v.toFixed(1);
function report() {
  const main = res.pieces[0], total = res.pieces.length;
  $('who').textContent = `${res.input.name} · ${res.input.mood} · ${$('accCurName').textContent}`;
  const vol = res.pieces.reduce((a, p) => a + p.volume, 0) / 1000;
  const d = $('dims'); d.replaceChildren(el('b', '', `總高 ${mm(res.height)} mm`), el('small', '', res.base ? `底座與支撐另加 ${mm(Math.max(0, res.total - figure()))} mm` : '沒有底座'), el('span', '', `主體 ${main.size.map(mm).join(' × ')} mm`), el('small', '', `${total} 件 · 實心體積 ${mm(vol)} cm³`));

  // 風險清單
  const n = (c) => res.risks.filter((r) => r.cls === c).reduce((a, r) => a + r.count, 0), box = $('risks');
  $('nFail').textContent = n('fail') ? `加粗後仍小於 0.8 mm，共 ${n('fail')} 處` : '這個尺寸沒有這類零件';
  $('nWeak').textContent = n('weak') ? `0.8–1.2 mm，共 ${n('weak')} 處` : '這個尺寸沒有這類零件';
  box.replaceChildren(...res.risks.map((r) => {
    const row = el('div', `risk ${r.cls}`), byAll = $(r.cls === 'fail' ? 'delFail' : 'delWeak').checked, a = el('span'), lab = el('label'), cb = el('input');
    a.append(`${res.input.names[r.own] || r.own}`, el('small', '', `${partLabel(r.name)} · ${r.count} 處`));
    cb.type = 'checkbox'; cb.checked = byAll || omit.has(r.id); cb.disabled = byAll;
    cb.onchange = () => { cb.checked ? omit.add(r.id) : omit.delete(r.id); queue(500); };
    lab.append(cb, '省略'); row.classList.toggle('gone', r.dropped > 0);
    row.append(a, el('span', 'w', `${r.min.toFixed(2)} mm`), lab); return row;
  }));

  // 檢查
  $('checks').replaceChildren(...res.pieces.map((p) => {
    const row = el('div', 'chk'), t = el('div', 't'), r = el('div', 'r'), c = p.check;
    t.append(el('b', '', p.name), el('span', '', `${p.size.map((v) => v.toFixed(0)).join('×')} mm`));
    const items = [['封閉', c.closed], ['無破洞', !c.holes], ['無分離零件', c.single], ['放得進列印範圍', c.bed]]; if (!p.main && !p.pin) items.push(['裝得上', c.fit]);
    for (const [k, ok] of items) r.append(el('span', ok ? '' : 'no', `${ok ? '✓' : '✕'} ${k}`));
    row.append(t, r); if (p.how) row.append(el('small', '', `${p.how}${!p.pin && p.pegs ? ` · ${p.pegs} 個卡榫` : ''}${p.pin ? '' : ' · 間隙 0.2 mm'}`));
    return row;
  }));
  const W = res.warnings.map((w) => el('p', w.level === 'bad' ? 'bad' : '', w.text)), kept = (c) => res.risks.filter((r) => r.cls === c).reduce((a, r) => a + r.count - r.dropped, 0);
  if (kept('fail')) W.unshift(el('p', '', `檔案裡還有 ${kept('fail')} 處印不出的零件，列印時可能會消失或斷掉。可以放大尺寸，或勾選刪除。`));
  else if (kept('weak')) W.unshift(el('p', '', `檔案裡還有 ${kept('weak')} 處易失敗的零件，取下支撐時請小心。`));
  $('warns').replaceChildren(...W);
}
// 主體最高點可能低於配件最高點，所以用整組的最高點來算底座多出的高度
const figure = () => { let top = 0; for (const p of res.pieces) { const V = p.asm.V; for (let i = 2; i < V.length; i += 3) if (V[i] > top) top = V[i]; } return res.total - (top - res.height); };

const lock = (off) => { for (const k of ['out3mf', 'outStl', 'outStep']) $(k).disabled = off; };
function buttons() {
  const n = res?.pieces.length || 1;
  lock(stale || !res);
  $('stlNote').textContent = n > 1 ? `${n} 件，每件一個檔案，打包成 zip` : '一個檔案';
  $('outNote').textContent = '單位 mm，Z 軸朝上。標示線不會寫入檔案。';
}

// ---------- 匯出 ----------
function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
// .stp 要化簡和合併平面，大的套裝要幾秒，所以也在背景執行緒做
const makeSTEP = (pieces, title) => new Promise((ok, no) => {
  const w = new Worker(new URL('./worker.js?v=6', import.meta.url), { type: 'module' });
  w.onerror = (e) => { w.terminate(); no(new Error(e.message || '背景程式無法啟動')); };
  w.onmessage = ({ data }) => { w.terminate(); data.error ? no(new Error(data.error)) : ok(data.step); };
  w.postMessage({ step: { title, pieces: pieces.map((p) => ({ name: p.name, at: p.at, print: p.print })) } });
});
async function out(kind) {
  if (!res || stale) return;
  if (!res.ok && !anyway) { anyway = true; $('outNote').textContent = '檢查還有紅色項目，直接列印可能會失敗。確定要匯出的話，請再按一次。'; return; }
  const r = res, base = `${r.input.name}_${r.input.mood}_${r.height}mm`, safe = (s) => s.replace(/[\\/:*?"<>|]/g, '_');
  lock(true);
  try {
    if (kind === '3mf') { const f = await to3MF(r.pieces, base); save(f.blob, `${base}.3mf`); $('outNote').textContent = `已匯出 ${base}.3mf（${r.pieces.length} 件、${f.colors} 種顏色、${(f.blob.size / 1e6).toFixed(1)} MB）。`; }
    else if (kind === 'step') {
      $('outNote').textContent = '正在轉成 .stp，配件多的套裝要等幾秒。';
      const f = await makeSTEP(r.pieces, base), mb = f.blob.size / 1e6; save(f.blob, `${base}.stp`);
      $('outNote').textContent = `已匯出 ${base}.stp（${r.pieces.length} 件、${f.faces.toLocaleString()} 個面、${f.colors} 種顏色、${mb.toFixed(1)} MB）。${mb > 8 ? '檔案較大，CAD 軟體開啟會比較久。' : ''}`;
    } else if (r.pieces.length === 1) { save(new Blob([toSTL(r.pieces[0])], { type: 'model/stl' }), `${base}.stl`); $('outNote').textContent = `已匯出 ${base}.stl。`; }
    else { save(await zip(r.pieces.map((p, i) => [safe(`${i + 1}_${p.name}.stl`), toSTL(p)])), `${base}_STL.zip`); $('outNote').textContent = `已匯出 ${base}_STL.zip（${r.pieces.length} 個 STL）。`; }
  } catch (e) { $('outNote').textContent = `匯出沒有成功：${e.message}`; }
  lock(stale);
}
$('out3mf').onclick = () => out('3mf');
$('outStl').onclick = () => out('stl');
$('outStep').onclick = () => out('step');

// ---------- 設定 ----------
// 表情：只換臉，尺寸和配件不變。記住上次的選擇，換角色也沿用
function setMood(m) {
  mood = m in MOODS ? m : 'calm';
  for (const b of $('moodSeg').children) { const on = b.dataset.mood === mood; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  try { localStorage.setItem('magicPrintMood', mood); } catch { /* 不能存就算了 */ }
}
for (const b of $('moodSeg').children) b.onclick = () => { if (b.dataset.mood === mood) return; setMood(b.dataset.mood); omit.clear(); queue(30); };
$('hRange').oninput = () => { $('hNum').value = $('hRange').value; queue(); };
$('hNum').onchange = () => { $('hNum').value = height(); $('hRange').value = height(); queue(50); };
$('bed').onchange = () => { $('bedCustom').hidden = $('bed').value !== 'custom'; queue(50); };
for (const id of ['bx', 'by', 'bz']) $(id).onchange = () => queue(50);
for (const id of ['base', 'splitClear', 'delFail', 'delWeak', 'moon']) $(id).onchange = () => queue(50);

// ---------- 預覽 ----------
const seg = (id, key, fn) => { for (const b of $(id).children) b.onclick = () => { for (const x of $(id).children) x.classList.toggle('on', x === b); fn(b.dataset[key]); }; };
seg('modeSeg', 'mode', (m) => { viewer.setMode(m); $('legend').classList.toggle('nocolor', m === 'color'); });
seg('laySeg', 'lay', (l) => viewer.setLay(l));
for (const b of $('camBar').querySelectorAll('[data-view]')) b.onclick = () => { for (const x of $('camBar').querySelectorAll('[data-view]')) x.classList.toggle('on', x === b); viewer.frame(b.dataset.view); };
$('zoomIn').onclick = () => viewer.zoom(0.85);
$('zoomOut').onclick = () => viewer.zoom(1.18);
$('showRisk').onchange = (e) => viewer.setRisk(e.target.checked);
for (const r of document.querySelectorAll('[data-axis]')) r.oninput = () => { r.nextElementSibling.textContent = `${r.value}°`; viewer.rotate(r.dataset.axis, +r.value); };
$('axReset').onclick = () => { for (const r of document.querySelectorAll('[data-axis]')) { r.value = 0; r.nextElementSibling.textContent = '0°'; } viewer.resetRot(); };

window.printApp = { stage, viewer, get res() { return res; }, get stale() { return stale; }, choose, setMood, to3MF, toSTL };
let first = 'beibei', face = 'calm'; try { first = localStorage.getItem('magicPrintPet') || first; face = localStorage.getItem('magicPrintMood') || face; } catch { /* 用預設 */ }
setMood(face);
choose(PETS.some((p) => p.id === first) ? first : PETS[0].id);
