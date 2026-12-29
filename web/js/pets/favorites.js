// 側邊的「我的收藏」（四個網頁共用同一份）：把目前的角色＋服裝組合存起來，點一下就換回來。只存在這台裝置的瀏覽器
// 低多邊形頁會把其他紀錄分開存，只有 magicFavorites 不分開（見 pets-lowpoly.html）
import { itemById } from './accessories.js';

const KEY = 'magicFavorites', el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter((f) => f && f.id && f.pet && Array.isArray(f.items)) : []; } catch { return []; }
}
const sig = (pet, items) => `${pet}:${[...items].sort().join()}`;

// 縮圖：用另一台相機拍一張平靜表情，不動到畫面上的鏡頭；不含地上的光環、陰影和狀態特效
function snap(stage, size = 160) {
  const off = [stage.shadow, stage.ring, stage.ringGlow, stage.fx].map((o) => [o, o.visible]), r = stage.renderer, cam = stage.camera.clone(), resume = stage.settle();
  for (const [o] of off) o.visible = false;
  try {
    stage.pet.showFace({ smile: false, sulk: false, rosy: 0 }); // 下一次更新（或建模）會換回原本的表情
    const box = stage.measure(), at = box.getCenter(cam.position.clone()), half = (cam.fov * Math.PI) / 360;
    const dist = (box.min.distanceTo(box.max) / 2) / Math.sin(Math.atan(Math.tan(half) * Math.min(1, cam.aspect))), az = 0.5, el = 0.16;
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(at);
    cam.lookAt(at); cam.updateMatrixWorld(true);
    r.render(stage.scene, cam);
    const src = r.domElement, s = Math.min(1, 480 / Math.min(src.width, src.height)), W = Math.round(src.width * s), H = Math.round(src.height * s), t = document.createElement('canvas'), c = document.createElement('canvas');
    t.width = W; t.height = H; c.width = c.height = size;
    const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, W, H);
    // 裁掉四周空白，角色才會佔滿縮圖
    const D = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (D[(y * W + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 <= x0) { x0 = y0 = 0; x1 = W; y1 = H; }
    const d = Math.max(x1 - x0, y1 - y0) * 1.06, k = size / d;
    c.getContext('2d').drawImage(t, size / 2 - ((x0 + x1) / 2) * k, size / 2 - ((y0 + y1) / 2) * k, W * k, H * k);
    return c.toDataURL('image/webp', 0.85);
  } finally { for (const [o, v] of off) o.visible = v; resume(); r.render(stage.scene, stage.camera); }
}

/**
 * heart：主頁場景右上角的愛心，按一下收藏、再按一下取消；有給的話就不放「收藏目前搭配」那顆大按鈕。
 * toast：清單不在眼前時，把結果顯示在場景上
 * @param {{ stage, host: HTMLElement, pets: {id,name}[], apply(pet: string, items: string[]): void, heart?: HTMLButtonElement, toast?(text: string): void }} o
 */
export function mountFavorites({ stage, host, pets, apply, heart = null, toast = () => {} }) {
  const petName = (id) => pets.find((p) => p.id === id)?.name;
  const add = el('button', 'fav-add'), msg = el('p', 'fav-msg'), list = el('div', 'fav-list');
  host.classList.add('fav-box'); add.id = 'favAdd'; msg.setAttribute('role', 'status'); list.id = 'favList';
  host.append(...(heart ? [] : [add]), msg, list);
  let favs = read(), editing = null, gone = null;

  const now = () => ({ pet: stage.def.id, items: stage.wornIds() });
  const same = () => { const n = now(), s = sig(n.pet, n.items); return favs.find((f) => sig(f.pet, f.items) === s); };
  function write(next) {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { say('瀏覽器的儲存空間滿了，或不允許儲存，這次沒有存成功。'); return false; }
    favs = next; return true;
  }
  function say(text, undo) {
    msg.replaceChildren(text);
    if (undo) { const b = el('button', 'fav-undo', '復原'); b.onclick = undo; msg.append(b); }
  }
  const hint = () => say(favs.length ? '點一下收藏，就會換回當時的角色和服裝。' : `還沒有收藏。穿好喜歡的服裝後，按${heart ? '場景右上角的 ♡ ' : '上面的按鈕'}存起來。`);

  // 名稱：完整套裝用套裝名，其他用「自訂搭配」；重複時加編號
  function nameFor() {
    const st = stage.outfitStatus(), base = st.kind === 'set' ? st.name : '自訂搭配', used = new Set(favs.map((f) => f.name));
    let n = base; for (let i = 2; used.has(n); i++) n = `${base} ${i}`;
    return n;
  }

  function save() {
    favs = read(); // 可能在另一個分頁改過
    if (!stage.worn.size || same()) return render();
    const n = now(), back = gone && sig(gone.f.pet, gone.f.items) === sig(n.pet, n.items) ? gone.f : null; // 剛取消的又加回來：名稱和縮圖照舊
    const f = back || { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: nameFor(), ...n, img: snap(stage) };
    const ok = write([f, ...favs]);
    if (ok) say(`已收藏「${f.name}」。按 ✎ 可以改名。`);
    toast(ok ? '♥ 已收藏，到「0 搭配同步」可以換回來' : msg.textContent);
    render(); list.scrollTop = list.scrollLeft = 0;
  }
  add.onclick = save;
  if (heart) heart.onclick = () => {
    favs = read();
    const cur = same();
    if (!stage.worn.size) return toast('先穿上配件才能收藏');
    if (!cur) return save();
    remove(cur, true);
    toast(same() ? msg.textContent : '已取消收藏，再按一次愛心就會加回來');
  };

  function remove(f, byHeart = false) {
    favs = read(); const i = favs.findIndex((x) => x.id === f.id); if (i < 0) return render();
    if (!write(favs.filter((x) => x.id !== f.id))) return;
    gone = { f, i };
    say(`已刪除「${f.name}」。`, () => { const next = read(); if (!next.some((x) => x.id === gone.f.id)) next.splice(Math.min(gone.i, next.length), 0, gone.f); if (write(next)) hint(); render(); (heart || add).focus(); });
    render(); if (!byHeart) msg.querySelector('button').focus();
  }
  function rename(f, name) {
    if (editing !== f.id) return; editing = null; name = name.trim();
    if (name && name !== f.name && write(read().map((x) => (x.id === f.id ? { ...x, name } : x)))) say(`已改名為「${name}」。`);
    render(); list.querySelector(`[data-fav="${f.id}"] .fav-edit`)?.focus();
  }

  function card(f, on) {
    const c = el('div', `fav${on ? ' on' : ''}`); c.dataset.fav = f.id;
    const go = el('button', 'fav-go'), pic = el('span', 'fav-pic'), names = f.items.map((id) => itemById(id)?.name).filter(Boolean);
    if (/^data:image\//.test(f.img || '')) pic.style.backgroundImage = `url("${f.img}")`;
    go.title = `${petName(f.pet)}：${names.join('、')}`;
    go.setAttribute('aria-label', `換上收藏「${f.name}」，${petName(f.pet)}`); go.setAttribute('aria-pressed', String(on));
    go.append(pic); go.append(el('b', '', editing === f.id ? '\u00a0' : f.name)); go.append(el('small', '', petName(f.pet)));
    go.onclick = () => { apply(f.pet, f.items.filter((id) => itemById(id))); say(`已換上「${f.name}」。`); };
    const ed = el('button', 'fav-edit', '✎'), del = el('button', 'fav-del', '✕');
    ed.title = '改名'; ed.setAttribute('aria-label', `將「${f.name}」改名`); ed.onclick = () => { editing = f.id; render(); };
    del.title = '刪除'; del.setAttribute('aria-label', `刪除收藏「${f.name}」`); del.onclick = () => remove(f);
    c.append(go, ed, del);
    if (editing === f.id) {
      const inp = el('input', 'fav-name'); inp.value = f.name; inp.maxLength = 20; inp.setAttribute('aria-label', '收藏名稱');
      inp.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Enter') rename(f, inp.value); else if (e.key === 'Escape') rename(f, ''); };
      inp.onblur = () => rename(f, inp.value);
      c.append(inp); queueMicrotask(() => { inp.focus(); inp.select(); });
    }
    return c;
  }
  function render() {
    const cur = same(), empty = !stage.worn.size;
    add.disabled = empty || !!cur; add.classList.toggle('done', !!cur && !empty);
    add.textContent = empty ? '♡ 先穿上配件才能收藏' : cur ? `♥ 已收藏「${cur.name}」` : '♡ 收藏目前搭配';
    if (heart) {
      const on = !!cur && !empty, tip = empty ? '先穿上配件才能收藏' : on ? `已收藏「${cur.name}」，按一下取消` : '收藏目前搭配';
      heart.classList.toggle('on', on); heart.classList.toggle('empty', empty);
      heart.setAttribute('aria-pressed', String(on)); heart.setAttribute('aria-label', tip); heart.title = tip;
    }
    list.replaceChildren(...favs.filter((f) => petName(f.pet)).map((f) => card(f, f === cur)));
  }

  stage.on('accessories', () => { if (editing === null) render(); });
  addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { favs = read(); render(); } });
  hint(); render();
}
