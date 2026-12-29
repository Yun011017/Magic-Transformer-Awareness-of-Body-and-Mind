// 健康紀錄：每 10 分鐘一格，記心率、變化程度、配戴時間、深呼吸次數
// 圓形螢幕會自己記（firmware/amoled_beibei/health_log.h），網頁接著感測器時也記一份；
// 兩邊同一格都有時，留配戴比較久的那一份，不會重複加。
//
// 一格 = [t, 配戴, 平穩, 有變化, 變化明顯, 最低, 平均, 最高, 平穩時平均, 深呼吸次數, 時間是推估的]
//   t：當地時間從 1970 年起算的第幾個 10 分鐘；配戴和三種程度的單位是 10 秒（一格最多 60）；心率 0 = 沒有
// 順序要和 health_log.h 的 hlSend() 一樣

export const SLOT = 600;          // 一格幾秒
export const PER_DAY = 144;       // 一天幾格
const KEY = 'healthLog', GOAL_KEY = 'healthGoal';
const KEEP_DAYS = 400;            // 網頁留多久
const F = { t: 0, worn: 1, lv: 2, lo: 5, avg: 6, hi: 7, calm: 8, breath: 9, est: 10 };

// ---------- 時間（一律用當地時間） ----------
export const localSec = (ms = Date.now()) => Math.floor(ms / 1000) - new Date(ms).getTimezoneOffset() * 60;
export const today = () => Math.floor(localSec() / 86400);
const dateOf = (day) => new Date(day * 86400000);          // 用 getUTC… 讀
export const weekday = (day) => (day + 3) % 7;              // 0 = 週一
const WEEK = '一二三四五六日';
const md = (day) => { const d = dateOf(day); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
export const dayName = (day) => `${md(day)}（${WEEK[weekday(day)]}）`;
export const timeOf = (t) => { const m = (t % PER_DAY) * 10; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const monthStart = (day) => day - dateOf(day).getUTCDate() + 1;

/** 包含某一天的那一日／週（週一開始）／月；end 不含 */
export function period(kind, day) {
  const now = today();
  if (kind === 'day') return { kind, start: day, end: day + 1, name: day === now ? '今天' : day === now - 1 ? '昨天' : dayName(day), sub: dayName(day), prev: '前一天', now: day === now };
  if (kind === 'week') {
    const start = day - weekday(day), w = Math.round((now - weekday(now) - start) / 7);
    return { kind, start, end: start + 7, name: w === 0 ? '本週' : w === 1 ? '上週' : `${md(start)} 那週`, sub: `${md(start)} – ${md(start + 6)}`, prev: '前一週', now: w === 0 };
  }
  const start = monthStart(day), end = monthStart(start + 31), d = dateOf(start);
  return { kind, start, end, name: start === monthStart(now) ? '本月' : `${d.getUTCMonth() + 1} 月`, sub: `${d.getUTCFullYear()} 年 ${d.getUTCMonth() + 1} 月`, prev: '前一個月', now: start === monthStart(now) };
}
export const shift = (p, n) => period(p.kind, n < 0 ? p.start - 1 : p.end);

// ---------- 統計 ----------
/** 把幾格加起來；沒有心率時 avg、lo、hi、calm 是 0 */
export function sum(slots) {
  const s = { worn: 0, lv: [0, 0, 0], lo: 0, hi: 0, avg: 0, calm: 0, breath: 0, est: false, n: 0 };
  let a = 0, an = 0, c = 0, cn = 0;
  for (const r of slots) {
    s.n++;
    s.worn += r[F.worn];
    for (let i = 0; i < 3; i++) s.lv[i] += r[F.lv + i];
    s.breath += r[F.breath];
    if (r[F.est]) s.est = true;
    if (r[F.avg]) {
      a += r[F.avg] * r[F.worn]; an += r[F.worn];
      s.lo = s.lo ? Math.min(s.lo, r[F.lo]) : r[F.lo];
      s.hi = Math.max(s.hi, r[F.hi]);
    }
    if (r[F.calm]) { c += r[F.calm] * r[F.lv]; cn += r[F.lv]; }
  }
  s.avg = an ? a / an : 0;
  s.calm = cn ? c / cn : 0;
  s.min = s.worn / 6;                       // 配戴幾分鐘
  s.lvMin = s.lv.map((v) => v / 6);
  return s;
}
export const slotInfo = (r) => ({ t: r[F.t], ...sum([r]) });

/** 連續戴著的時段；中間空超過一格就算另一段 */
export function sessions(slots) {
  const out = [];
  for (const r of slots) {
    if (!r[F.worn]) continue;
    const last = out[out.length - 1];
    if (last && r[F.t] - last.end <= 1) { last.end = r[F.t] + 1; last.slots.push(r); }
    else out.push({ start: r[F.t], end: r[F.t] + 1, slots: [r] });
  }
  return out.map((s) => ({ start: s.start, end: s.end, ...sum(s.slots) }));
}

// ---------- 存放 ----------
export function loadGoal() {
  try { const g = JSON.parse(localStorage.getItem(GOAL_KEY)); if (g) return cleanGoal(g); } catch {}
  return { wear: 30, breath: 2 };
}
const clamp = (v, lo, hi, def) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : def);
export const cleanGoal = (g) => ({ wear: clamp(g.wear, 5, 600, 30), breath: clamp(g.breath, 1, 20, 2) });
export function saveGoal(g) { try { localStorage.setItem(GOAL_KEY, JSON.stringify(g)); } catch {} }

const valid = (r) => Array.isArray(r) && r.length >= 10 && r.every((v) => Number.isFinite(v) && v >= 0) && r[F.t] < 6e6;

export class HealthLog {
  constructor({ store = true } = {}) {
    this.map = new Map();
    this.store = store;
    this.cur = null;            // 正在累計的這一格
    this.dirty = false;
    if (store) this.read();
  }
  read() {
    try { for (const r of JSON.parse(localStorage.getItem(KEY) || '[]')) this.put(r); } catch {}
  }
  // 同一格留配戴比較久的；深呼吸次數取多的
  put(r) {
    if (!valid(r)) return;
    const old = this.map.get(r[F.t]);
    if (!old) { this.map.set(r[F.t], r); this.sorted = null; return; }
    const best = [...(r[F.worn] >= old[F.worn] ? r : old)];
    best[F.breath] = Math.max(r[F.breath], old[F.breath]);
    this.map.set(r[F.t], best);
    this.sorted = null;
  }
  merge(list) { for (const r of list) this.put(r); this.dirty = true; this.save(); }
  save() {
    if (!this.store || !this.dirty) return;
    this.read();                // 另一個分頁可能也在記
    const from = (today() - KEEP_DAYS) * PER_DAY;
    for (const t of this.map.keys()) if (t < from) this.map.delete(t);
    this.sorted = null;
    try { localStorage.setItem(KEY, JSON.stringify(this.all())); this.dirty = false; } catch {}
  }
  clear() { this.map.clear(); this.sorted = null; this.cur = null; this.dirty = false; if (this.store) try { localStorage.removeItem(KEY); } catch {} }
  all() { return (this.sorted ??= [...this.map.values()].sort((a, b) => a[F.t] - b[F.t])); }
  get size() { return this.map.size; }
  /** 第 a 天到第 b 天（不含）的每一格 */
  days(a, b) { return this.all().filter((r) => r[F.t] >= a * PER_DAY && r[F.t] < b * PER_DAY); }
  get first() { return this.size ? Math.floor(this.all()[0][F.t] / PER_DAY) : today(); }

  /** 接著感測器時每秒呼叫一次。level = null：還沒有基準 */
  tick({ worn, bpm, level }) {
    const t = Math.floor(localSec() / SLOT);
    if (!worn) { this.save(); return; }
    if (this.cur?.t !== t) { this.save(); this.cur = this.resume(t); }
    const c = this.cur;
    c.sec++;
    if (level !== null) c.lv[level]++;
    if (bpm >= 35 && bpm <= 220) {
      c.sum += bpm; c.n++;
      c.lo = c.lo ? Math.min(c.lo, bpm) : bpm;
      c.hi = Math.max(c.hi, bpm);
      if (level === 0) { c.calmSum += bpm; c.calmN++; }
    }
    if (c.sec >= 10 && c.sec % 10 === 0) this.flush();
    if (c.sec % 60 === 0) this.save();
  }
  // 重新整理後接著同一格繼續算
  resume(t) {
    const r = this.map.get(t), sec = (i) => (r ? r[i] * 10 : 0);
    return {
      t, sec: sec(F.worn), lv: [0, 1, 2].map((i) => sec(F.lv + i)), lo: r?.[F.lo] || 0, hi: r?.[F.hi] || 0,
      sum: r ? r[F.avg] * sec(F.worn) : 0, n: r?.[F.avg] ? sec(F.worn) : 0,
      calmSum: r ? r[F.calm] * sec(F.lv) : 0, calmN: r?.[F.calm] ? sec(F.lv) : 0,
    };
  }
  flush() {
    const c = this.cur, u = (s) => Math.min(60, Math.round(s / 10));
    this.put([c.t, u(c.sec), ...c.lv.map(u), Math.round(c.lo), c.n ? Math.round(c.sum / c.n) : 0, Math.round(c.hi), c.calmN ? Math.round(c.calmSum / c.calmN) : 0, 0, 0]);
    this.dirty = true;
  }
  addBreath() {
    const t = Math.floor(localSec() / SLOT), r = [...(this.map.get(t) || [t, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])];
    r[F.breath]++;
    this.map.set(t, r);
    this.sorted = null;
    this.dirty = true;
    this.save();
  }
}

/** 示範資料：每次打開都一樣，到今天為止約兩個月 */
export function sampleLog() {
  const log = new HealthLog({ store: false }), now = today(), nowT = Math.floor(localSec() / SLOT);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let ago = 62; ago >= 0; ago--) {
    const day = now - ago, wd = weekday(day);
    if (rnd() < 0.12 && ago > 2) continue;                          // 有幾天沒戴
    const base = 71 + 2.5 * Math.sin(ago / 9) + ago * 0.05 + (rnd() - 0.5) * 3;
    const starts = [[8, 2 + rnd() * 2], [13, 2 + rnd() * 3], [21, 2 + rnd() * 3]].filter((_, i) => i === 1 || rnd() < 0.62);
    for (const [hour, len] of starts) {
      const busy = hour === 13 && wd < 5 ? 0.45 : hour === 21 ? 0.12 : 0.25;
      const from = day * PER_DAY + hour * 6 + Math.floor(rnd() * 5);
      for (let i = 0; i < len; i++) {
        const t = from + i;
        if (t >= nowT) break;
        const worn = i > len - 1 ? 20 + Math.floor(rnd() * 30) : 54 + Math.floor(rnd() * 7);
        const hot = Math.min(1, Math.max(0, busy + (rnd() - 0.5) * 0.5)), high = Math.round(worn * hot * 0.45), mid = Math.round(worn * hot * 0.55);
        const avg = Math.round(base + hot * 16 + (hour === 21 ? -4 : 0) + (rnd() - 0.5) * 3);
        log.put([t, worn, worn - high - mid, mid, high, avg - 6 - Math.floor(rnd() * 5), avg, avg + 8 + Math.floor(rnd() * 8 + hot * 14), avg - Math.round(hot * 9), i === 0 && rnd() < (hour === 21 ? 0.85 : 0.4) ? 1 : 0, 0]);
      }
    }
  }
  return log;
}
