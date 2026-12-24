/* 「使用教學」按鈕：在平台裡開視窗，內容讀 print-guide.html，教學只要維護那一份 */
const $ = (id) => document.getElementById(id);
const btn = $('guideBtn'), box = $('guideBox'), body = $('guideText');
let ready = null;

const load = () => (ready ??= fetch(btn.href, { cache: 'no-cache' })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then((t) => { body.replaceChildren(...new DOMParser().parseFromString(t, 'text/html').getElementById('guideBody').childNodes); })
  .catch((e) => { ready = null; throw e; }));

btn.addEventListener('click', async (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return; // 使用者想另開分頁，照連結走
  e.preventDefault();
  box.showModal();
  try { await load(); } catch { body.textContent = '教學沒有載入成功，請按右上角的「另開分頁」。'; }
});
$('guideClose').addEventListener('click', () => box.close());
box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // 點視窗外面也能關
