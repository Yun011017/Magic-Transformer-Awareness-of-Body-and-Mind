// 配件面板（首頁與 pets.html 共用）：左上角「配件」按鈕＋套裝區／單品背包
//   mountOutfitPanel(stage, { dock, row, toastHost, closeOthers, onChange })
//     dock：放面板的 .dock 元素；row：放「配件」按鈕的那一排；toastHost：放提示的舞台
//     closeOthers()：打開面板前關掉其他下拉；onChange(status, names)：搭配改變時通知頁面
import { PetStage } from './stage.js';
import { PETS } from './data.js';
import { SETS, CATEGORIES, itemById, catGroup } from './accessories.js';
import { SCENES } from './scenes.js';

const petName = (id) => PETS.find((p) => p.id === id)?.name || '';
const sceneName = (id) => SCENES.find((s) => s.id === id)?.name || '';
const setOf = (id) => SETS.find((s) => s.items.includes(id));
const nameList = (defs) => defs.map((d) => d.name).join('、');

export function mountOutfitPanel(stage, { dock, row, toastHost, closeOthers = () => {}, onChange = () => {} }) {
  const btn = document.createElement('button');
  btn.className = 'dock-btn';
  btn.id = 'accToggle';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'bag');
  btn.innerHTML = '<span class="thumb acc empty" id="accCur"></span><span class="lbl">配件<small id="accCurName">未穿戴</small></span>';
  row.appendChild(btn);

  const bag = document.createElement('div');
  bag.className = 'bag';
  bag.id = 'bag';
  bag.setAttribute('aria-label', '配件');
  bag.innerHTML = `
    <div class="bag-head">
      <div class="tabs" role="tablist">
        <button role="tab" data-tab="sets" class="on" aria-selected="true">套裝</button>
        <button role="tab" data-tab="items" aria-selected="false">單品</button>
      </div>
      <button class="bag-close" id="bagClose" title="收合配件面板">收合 ▴</button>
    </div>
    <div class="bag-body">
      <section class="pane on" data-pane="sets">
        <p class="pane-note">套裝是推薦搭配，每隻角色都能穿；套用時只換下位置重疊的配件，其他配件會保留，之後也能到單品區再加減。</p>
        <div class="set-grid" id="setGrid"></div>
      </section>
      <section class="pane" data-pane="items">
        <div class="cat-bar" id="catBar"></div>
        <div class="item-grid" id="itemGrid"></div>
      </section>
    </div>
    <div class="bag-foot"><span id="outfitStatus">未穿戴配件</span><button id="bagClear">移除全部配件</button></div>`;
  dock.appendChild(bag);
  const toastEl = document.createElement('div');
  toastEl.className = 'toast';
  toastEl.id = 'toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastHost.appendChild(toastEl);

  const q = (sel) => bag.querySelector(sel);
  const setGrid = q('#setGrid'), itemGrid = q('#itemGrid'), catBar = q('#catBar');
  let itemThumbs = null, setThumbs = null, curCat = 'all';
  const ITEMS_ = stage.items(), SETS_ = stage.sets();

  function setBag(open) {
    dock.classList.toggle('bag-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (open) ensureThumbs();
  }
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !dock.classList.contains('bag-open');
    closeOthers();
    setBag(open);
  });
  q('#bagClose').onclick = () => setBag(false);
  bag.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => setBag(false));
  for (const b of bag.querySelectorAll('.tabs [data-tab]')) b.onclick = () => showTab(b.dataset.tab);
  function showTab(tab) {
    for (const b of bag.querySelectorAll('.tabs [data-tab]')) { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', String(b.dataset.tab === tab)); }
    for (const p of bag.querySelectorAll('.pane')) p.classList.toggle('on', p.dataset.pane === tab);
  }

  // 套裝卡片：目前角色推薦的排前面；每隻角色都能套用任何一套（只換下位置重疊的配件）
  function renderSets() {
    const cur = stage.def.id;
    const list = [...SETS_].sort((a, b) => (b.pet === cur) - (a.pet === cur));
    setGrid.innerHTML = '';
    for (const set of list) {
      const b = document.createElement('button');
      b.className = 'set-card';
      b.dataset.set = set.id;
      b.title = `套用「${set.name}」：${set.items.map((id) => itemById(id).name).join('、')}`;
      b.classList.toggle('special', !!set.special);
      b.classList.toggle('deluxe', !!set.deluxe);
      const badge = set.special ? '<i class="badge">特別服裝</i>' : set.deluxe ? '<i class="badge deluxe">華麗加飾</i>' : '';
      const count = set.deluxe ? `${set.items.length} 組單品` : `${set.items.length} 件`;
      const scene = set.scene ? `<small class="scene">推薦背景：${sceneName(set.scene)}（可自行切換）</small>` : '';
      b.innerHTML = `<span class="sthumb"></span><span class="txt"><b>${set.name}${badge}</b><small>${count} · 推薦：${petName(set.pet)}${set.pet === cur ? ' ★' : ''}</small>${scene}<em class="full">✓ 完整穿戴</em></span>`;
      b.onclick = () => { const removed = stage.applySet(set.id); toast(removed.length ? `已套用「${set.name}」，位置重疊換下：${nameList(removed)}` : `已套用「${set.name}」`); };
      setGrid.appendChild(b);
    }
    paintThumbs();
    markWorn();
  }
  // 分類（每件單品只屬於一個主要分類，「全部」不會重複）
  for (const c of CATEGORIES) {
    const n = c.id === 'all' ? ITEMS_.length : ITEMS_.filter((it) => catGroup(it.cat) === c.id).length;
    if (!n) continue;
    const b = document.createElement('button');
    b.className = 'cat' + (c.id === 'all' ? ' on' : '');
    b.dataset.cat = c.id;
    b.innerHTML = `${c.name}<small>${n}</small>`;
    b.onclick = () => { curCat = c.id; for (const x of catBar.children) x.classList.toggle('on', x === b); filterItems(); };
    catBar.appendChild(b);
  }
  for (const it of ITEMS_) {
    const b = document.createElement('button');
    b.className = 'item-card';
    b.dataset.item = it.id;
    b.dataset.cat = catGroup(it.cat);
    const set = setOf(it.id);
    b.title = `${it.name}${set ? `（${set.name}）` : ''}：點一下穿上，再點一下拿下`;
    b.innerHTML = `<span class="ithumb"></span><span class="nm">${it.name}</span><span class="ck" aria-hidden="true">✓</span>`;
    b.onclick = () => { const removed = stage.toggle(it.id); if (removed?.length) toast(`位置重疊，已換下：${nameList(removed)}`); };
    itemGrid.appendChild(b);
  }
  function filterItems() { for (const b of itemGrid.children) b.hidden = curCat !== 'all' && b.dataset.cat !== curCat; }
  q('#bagClear').onclick = () => stage.clearAccessories();

  // 單品縮圖依目前角色畫（和實際穿上的樣子一致）；套裝縮圖畫一次就好
  let thumbPet = null;
  function ensureThumbs() {
    if (thumbPet === stage.def.id && itemThumbs) return;
    thumbPet = stage.def.id;
    itemThumbs = stage.itemThumbs(84);
    setThumbs ||= PetStage.renderSetThumbs(96);
    paintThumbs();
    markWorn();
  }
  function paintThumbs() {
    if (!itemThumbs) return;
    for (const b of itemGrid.children) b.querySelector('.ithumb').style.backgroundImage = `url(${itemThumbs[b.dataset.item]})`;
    for (const b of setGrid.children) b.querySelector('.sthumb').style.backgroundImage = `url(${setThumbs[b.dataset.set]})`;
  }

  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), Math.max(2200, msg.length * 110));
  }

  function markWorn() {
    const st = stage.outfitStatus();
    const complete = new Set(stage.completeSets().map((s) => s.id));
    for (const b of itemGrid.children) {
      const id = b.dataset.item, hid = stage.isHidden(id);
      b.classList.toggle('worn', stage.isWorn(id));
      b.classList.toggle('stowed', hid);
      const base = b.title.split('｜')[0];
      b.title = hid ? `${base}｜在${stage.def.name}身上和後選的配件位置重疊，先收起來了；點一下拿掉` : base;
    }
    for (const b of setGrid.children) b.classList.toggle('worn', complete.has(b.dataset.set));
    const names = st.ids.map((id) => itemById(id).name);
    const stowed = stage.hidden.length ? ` · ${stage.hidden.length} 件收起` : '';
    q('#outfitStatus').textContent = (st.kind === 'none' ? '未穿戴配件' : st.kind === 'set' ? `${st.name}（完整穿戴）` : st.base ? `自訂搭配 · ${st.base.name}＋${st.extra} 件` : `自訂搭配 · ${names.length} 件`) + stowed;
    btn.querySelector('#accCurName').textContent = st.kind === 'none' ? '未穿戴' : st.kind === 'set' ? st.name : '自訂搭配';
    const cur = btn.querySelector('#accCur');
    const url = st.kind === 'set' ? setThumbs?.[st.set.id] : st.ids.length ? itemThumbs?.[st.ids[st.ids.length - 1]] : null;
    cur.style.backgroundImage = url ? `url(${url})` : '';
    cur.classList.toggle('empty', !st.ids.length);
    onChange(st, names);
  }
  stage.on('accessories', (e) => {
    markWorn();
    // 換角色時，有配件因為在新角色身上位置重疊而收起來，就提示一下
    if (e?.petChanged && e.hidden?.length) toast(`${stage.def.name}身上位置重疊，先收起：${nameList(e.hidden)}（以後選的為主）`);
  });
  stage.on('pet', () => { renderSets(); if (dock.classList.contains('bag-open')) ensureThumbs(); });
  if (stage.def) renderSets();
  // 縮圖在背景慢慢畫好（第一次打開面板時也會補畫）
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(ensureThumbs, { timeout: 1500 }) : ensureThumbs()), 400);

  return { setBag, isOpen: () => dock.classList.contains('bag-open'), toast };
}
