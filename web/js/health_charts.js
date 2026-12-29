// 健康紀錄的圖表（SVG）。每張圖都可以用滑鼠、手指或 Tab 鍵看每一格的數字；同樣的數字在頁面下方的表格也有
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};
const text = (parent, x, y, s, cls = 'tick', anchor = 'middle') => { const t = el('text', { x, y, class: cls, 'text-anchor': anchor }, parent); t.textContent = s; return t; };

// ---------- 浮動說明 ----------
let tip = null;
export function showTip(target, title, rows) {
  tip ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'h-tip' }));
  tip.replaceChildren();
  tip.append(Object.assign(document.createElement('b'), { textContent: title }));
  for (const [color, value, label] of rows) {
    const p = document.createElement('p'), i = document.createElement('i'), s = document.createElement('strong');
    if (color) i.style.background = color; else i.className = 'none';
    s.textContent = value;
    p.append(i, s, document.createTextNode(label));
    tip.append(p);
  }
  tip.hidden = false;
  const r = target.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  const top = r.top - h - 8;
  tip.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${top < 8 ? Math.min(innerHeight - h - 8, r.bottom + 8) : top}px`;
}
export const hideTip = () => { if (tip) tip.hidden = true; };
addEventListener('scroll', hideTip, { passive: true });

// 刻度：取整齊的數字
function ticks(lo, hi, want = 4) {
  const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-6; v += step) out.push(v);
  return out;
}

const M = { l: 34, r: 8, t: 14, b: 22 };

/**
 * 共用的框：cols = [{ label, tip: [標題, 列], go }]，label 空的就不寫；edge：字寫在那一格的左邊界（時間軸）；回傳畫圖用的座標
 */
function frame(host, { cols, lo, hi, height, name, onPick, step, edge }) {
  const W = Math.max(260, host.clientWidth), H = height, svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': name });
  const iw = W - M.l - M.r, ih = H - M.t - M.b, band = iw / cols.length;
  const X = (i) => M.l + band * (i + 0.5), Y = (v) => M.t + ih * (1 - (v - lo) / (hi - lo));
  for (const v of step || ticks(lo, hi)) {
    el('line', { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), class: v === lo ? 'axis' : 'grid' }, svg);
    text(svg, M.l - 6, Y(v) + 4, v, 'tick', 'end');
  }
  cols.forEach((c, i) => { if (c.label) text(svg, edge ? X(i) - band / 2 : X(i), H - 6, c.label, c.now ? 'tick now' : 'tick'); });
  const marks = el('g', {}, svg);
  // 感應區比圖形大：整條直欄都算
  cols.forEach((c, i) => {
    if (!c.tip) return;
    const r = el('rect', { x: M.l + band * i, y: M.t, width: band, height: ih, class: 'hit', tabindex: 0, role: c.go === undefined ? 'img' : 'button', 'aria-label': `${c.tip[0]}：${c.tip[1].map((x) => `${x[2]} ${x[1]}`).join('，')}` }, svg);
    const on = () => showTip(r, ...c.tip);
    r.addEventListener('pointerenter', on);
    r.addEventListener('pointerleave', hideTip);
    r.addEventListener('focus', on);
    r.addEventListener('blur', hideTip);
    if (c.go !== undefined) {
      r.addEventListener('click', () => { hideTip(); onPick(c.go); });
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hideTip(); onPick(c.go); } });
    }
  });
  host.replaceChildren(svg);
  return { svg, marks, band, X, Y, W };
}

/** 心率：每一欄從最低到最高一條，圓點是平均；ref = 這段期間的平均。只有一格一格的一天時，平均連成線 */
export function heartChart(host, { cols, ref, color, name, line, onPick, edge, height = 210 }) {
  const got = cols.filter((c) => c.avg);
  const lo = Math.min(50, ...got.map((c) => Math.floor((c.lo - 3) / 10) * 10)), hi = Math.max(110, ...got.map((c) => Math.ceil((c.hi + 3) / 10) * 10));
  const f = frame(host, { cols, lo, hi, height, name, onPick, edge });
  const w = Math.max(2, Math.min(18, f.band * 0.55));
  for (const [i, c] of cols.entries()) if (c.avg) el('rect', { x: f.X(i) - w / 2, y: f.Y(c.hi), width: w, height: Math.max(w, f.Y(c.lo) - f.Y(c.hi)), rx: w / 2, fill: color, opacity: line ? 0.3 : 0.38 }, f.marks);
  if (ref) {
    el('line', { x1: M.l, x2: f.W - M.r, y1: f.Y(ref), y2: f.Y(ref), class: 'ref' }, f.marks);
    text(f.marks, f.W - M.r, f.Y(ref) - 5, `平均 ${Math.round(ref)}`, 'ref-label', 'end');
  }
  if (line) {
    let d = '', prev = -9;
    cols.forEach((c, i) => { if (!c.avg) return; d += `${i - prev > 1 ? 'M' : 'L'}${f.X(i).toFixed(1)} ${f.Y(c.avg).toFixed(1)}`; prev = i; });
    if (d) el('path', { d, class: 'line', stroke: color }, f.marks);
  } else for (const [i, c] of cols.entries()) if (c.avg) el('circle', { cx: f.X(i), cy: f.Y(c.avg), r: Math.min(5, Math.max(2.5, f.band * 0.3)), fill: color, class: 'dot' }, f.marks);
  // 一天裡只有零星幾格時，單獨一格沒有線，補一個點
  if (line) cols.forEach((c, i) => { if (c.avg && !cols[i - 1]?.avg && !cols[i + 1]?.avg) el('circle', { cx: f.X(i), cy: f.Y(c.avg), r: 3, fill: color }, f.marks); });
}

/** 變化程度：每一欄疊三段（分鐘），平穩在最下面 */
export function levelChart(host, { cols, colors, name, onPick, unit, edge }) {
  const top = Math.max(unit === 60 ? 60 : 10, ...cols.map((c) => c.lv.reduce((a, b) => a + b, 0)));
  const step = [5, 10, 15, 20, 30, 60, 120, 240, 480].find((s) => top / s <= 4.01) || 720, hi = Math.ceil(top / step) * step;
  const f = frame(host, { cols, lo: 0, hi, height: 180, name, onPick, edge, step: Array.from({ length: hi / step + 1 }, (_, i) => i * step) });
  const w = Math.min(24, f.band * 0.66), gap = 2;
  cols.forEach((c, i) => {
    let y = f.Y(0);
    const last = c.lv.reduce((m, v, k) => (v > 0 ? k : m), -1);
    c.lv.forEach((v, k) => {
      if (v <= 0) return;
      const h = f.Y(0) - f.Y(v), x = f.X(i) - w / 2, y1 = y - h, bh = Math.max(1, h - (k === last ? 0 : gap)), r = k === last ? Math.min(4, bh, w / 2) : 0;
      const t = k === last ? y1 : y1 + gap;
      el('path', { d: `M${x} ${t + bh}V${t + r}Q${x} ${t} ${x + r} ${t}H${x + w - r}Q${x + w} ${t} ${x + w} ${t + r}V${t + bh}Z`, fill: colors[k] }, f.marks);
      y = y1;
    });
  });
}

/** 目標圈：兩圈，外圈配戴、內圈深呼吸 */
export function goalRings(host, rings, label) {
  const S = 168, c = S / 2, svg = el('svg', { viewBox: `0 0 ${S} ${S}`, class: 'rings', role: 'img', 'aria-label': label });
  rings.forEach(({ value, color }, i) => {
    const r = c - 9 - i * 19, len = 2 * Math.PI * r, k = Math.min(1, value);
    el('circle', { cx: c, cy: c, r, class: 'track', stroke: color }, svg);
    if (k > 0) el('circle', { cx: c, cy: c, r, class: 'arc', stroke: color, 'stroke-dasharray': `${Math.max(0.1, len * k)} ${len}`, transform: `rotate(-90 ${c} ${c})` }, svg);
  });
  host.replaceChildren(svg);
}
