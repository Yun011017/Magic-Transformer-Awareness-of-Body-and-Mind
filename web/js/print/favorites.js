// 側邊的「我的收藏」：把目前的角色＋服裝組合存起來，點一下就換回來。只存在這台裝置的瀏覽器
import { itemById } from '../pets/accessories.js';

const KEY = 'magicFavorites', el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v.filter((f) => f && f.id && f.pet && Array.isArray(f.items)) : []; } catch { return []; }
}
const sig = (pet, items) => `${pet}:${[...items].sort().join()}`;

// 縮圖：借用模型來源的畫面拍一張正面偏側的平靜表情，不含地上的光環和陰影
function snap(stage, size = 160) {
  const keep = stage.insets, off = [stage.shadow, stage.ring, stage.ringGlow].map((o) => [o, o.visible]);
  stage.insets = { top: 0, bottom: 0 }; for (const [o] of off) o.visible = false;
  try {
    stage.pet.showFace({ smile: false, sulk: false, rosy: 0 }); // 建模前會依選好的表情重新擺一次，不影響匯出
    stage.fit(); stage.renderer.render(stage.scene, stage.camera);
    const src = stage.renderer.domElement, W = src.width, H = src.height, t = document.createElement('canvas'), c = document.createElement('canvas');
    t.width = W; t.height = H; c.width = c.height = size;
    const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
    // 裁掉四周空白，角色才會佔滿縮圖
    const D = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (D[(y * W + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 <= x0) { x0 = y0 = 0; x1 = W; y1 = H; }
    const d = Math.max(x1 - x0, y1 - y0) * 1.06, k = size / d;
    c.getContext('2d').drawImage(t, size / 2 - ((x0 + x1) / 2) * k, size / 2 - ((y0 + y1) / 2) * k, W * k, H * k);
    return c.toDataURL('image/webp', 0.85);
  } finally { stage.insets = keep; for (const [o, v] of off) o.visible = v; stage.fit(); }
}

/** @param {{ stage, host: HTMLElement, pets: {id,name}[], apply(pet: string, items: string[]): void }} o */
export function mountFavorites({ stage, host, pets, apply }) {
  const petName = (id) => pets.find((p) => p.id === id)?.name;
  const add = el('button', 'fav-add'), msg = el('p', 'note fav-msg'), list = el('div', 'fav-list');
  add.id = 'favAdd'; msg.setAttribute('role', 'status'); list.id = 'favList';
  host.append(add, msg, list);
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
  const hint = () => say(favs.length ? '點一下收藏，就會換回當時的角色和服裝。' : '還沒有收藏。穿好喜歡的服裝後，按上面的按鈕存起來。');

  // 名稱：完整套裝用套裝名，其他用「自訂搭配」；重複時加編號
  function nameFor() {
    const st = stage.outfitStatus(), base = st.kind === 'set' ? st.name : '自訂搭配', used = new Set(favs.map((f) => f.name));
    let n = base; for (let i = 2; used.has(n); i++) n = `${base} ${i}`;
    return n;
  }

  add.onclick = () => {
    favs = read(); // 可能在另一個分頁改過
    if (!stage.worn.size || same()) return render();
    const f = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: nameFor(), ...now(), img: snap(stage) };
    if (write([f, ...favs])) say(`已收藏「${f.name}」。按 ✎ 可以改名。`);
    render(); list.scrollTop = 0;
  };

  function remove(f) {
    favs = read(); const i = favs.findIndex((x) => x.id === f.id); if (i < 0) return render();
    if (!write(favs.filter((x) => x.id !== f.id))) return;
    gone = { f, i };
    say(`已刪除「${f.name}」。`, () => { const next = read(); next.splice(Math.min(gone.i, next.length), 0, gone.f); if (write(next)) hint(); render(); add.focus(); });
    render(); msg.querySelector('button').focus();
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
    list.replaceChildren(...favs.filter((f) => petName(f.pet)).map((f) => card(f, f === cur)));
  }

  stage.on('accessories', () => { if (editing === null) render(); });
  addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { favs = read(); render(); } });
  hint(); render();
}
