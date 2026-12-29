// 健康紀錄頁：日、週、月三種期間，心率、變化程度、配戴時間、深呼吸
// 資料在 health_log.js，圖表在 health_charts.js
import {
  HealthLog, sampleLog, period, shift, sum, slotInfo, sessions, today, dayName, timeOf, weekday, localSec,
  loadGoal, saveGoal, cleanGoal, PER_DAY, SLOT,
} from './health_log.js';
import { heartChart, levelChart, goalRings } from './health_charts.js';
import { LEVEL_TEXT } from './signal.js';

const $ = (id) => document.getElementById(id);
const HEART = '#e8694f', WEAR = '#c98a12', BREATH = '#3f8fe0', LEVELS = ['#009080', '#e76fa8', '#7f5cf0'];
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const dot = (color) => { const i = make('i'); i.style.background = color; return i; };
const mins = (m) => { const n = Math.round(m); return n < 60 ? `${n} 分` : n % 60 ? `${Math.floor(n / 60)} 小時 ${n % 60} 分` : `${n / 60} 小時`; };
const bpm = (v) => (v ? String(Math.round(v)) : '--');
const pct = (a, b) => Math.round((a / b) * 100);

/**
 * link.ask(msg)：把訊息送給螢幕，沒連上回傳 false；link.name()：現在用哪條線；petName()：目前夥伴的名字
 */
export function mountHealth({ link, petName }) {
  const real = new HealthLog();
  let log = real, kind = 'day', p = period('day', today()), goal = loadGoal(), shown = false, pulledAt = 0;

  $('hLegend').replaceChildren(...LEVEL_TEXT.map((t, i) => make('li', {}, dot(LEVELS[i]), t)));

  // ---------- 內容 ----------
  function render() {
    if (!shown) return;
    const slots = log.days(p.start, p.end), s = sum(slots), before = shift(p, -1), was = sum(log.days(before.start, before.end));
    for (const b of $('hKind').children) b.setAttribute('aria-pressed', b.dataset.kind === kind);
    $('hName').textContent = p.name;
    $('hSub').textContent = p.sub === p.name ? '' : p.sub;
    $('hPrev').disabled = p.start <= log.first;
    $('hNext').disabled = p.now;
    $('hNow').classList.toggle('hidden', p.now);
    $('hDemo').classList.toggle('hidden', log === real);
    $('hPull').disabled = log !== real;
    $('hEmpty').classList.toggle('hidden', s.n > 0);
    $('hBody').classList.toggle('hidden', !s.n);
    $('hDemoOn').classList.toggle('hidden', log !== real || real.size > 0);
    renderSrc();
    renderTable(slots);
    if (!s.n) return;

    const days = [];
    for (let d = p.start; d < p.end; d++) { const x = sum(log.days(d, d + 1)); days.push({ day: d, ...x, met: x.min >= goal.wear, breathMet: x.breath >= goal.breath }); }
    renderGoal(s, days);
    renderTiles(s, was, days);
    kind === 'day' ? renderDay(slots, s) : renderDays(days, s);
    renderSay(slots, s, was, days);
  }

  function renderGoal(s, days) {
    const past = days.filter((d) => d.day <= today()).length, one = kind === 'day';
    const met = days.filter((d) => d.met).length, bmet = days.filter((d) => d.breathMet).length;
    const rows = one
      ? [[WEAR, '配戴', mins(s.min), `目標 ${mins(goal.wear)}`, s.min / goal.wear], [BREATH, '深呼吸', `${s.breath} 次`, `目標 ${goal.breath} 次`, s.breath / goal.breath]]
      : [[WEAR, '配戴達標', `${met} 天`, `共 ${past} 天，每天 ${mins(goal.wear)}`, met / past], [BREATH, '深呼吸達標', `${bmet} 天`, `共 ${past} 天，每天 ${goal.breath} 次`, bmet / past]];
    goalRings($('hRings'), rows.map(([color, , , , value]) => ({ color, value })), rows.map((r) => `${r[1]} ${r[2]}，${r[3]}`).join('；'));
    $('hGoals').replaceChildren(...rows.map(([color, name, value, note, k]) => make('li', {}, dot(color), make('span', { textContent: name }), make('b', { textContent: value + (k >= 1 ? ' ✓' : '') }), make('small', { textContent: note }))));
  }

  function tile(name, value, unit, note) {
    return make('div', { className: 'card h-tile' }, make('span', { textContent: name }), make('b', { textContent: value }, make('em', { textContent: unit })), make('small', { textContent: note }));
  }
  const diff = (a, b, unit, prev) => {
    if (!a || !b) return `${prev}沒有資料可比`;
    const d = Math.round(a) - Math.round(b);
    return d ? `比${prev}${d > 0 ? '高' : '低'} ${Math.abs(d)}${unit}` : `和${prev}一樣`;
  };
  function renderTiles(s, was, days) {
    const lv = s.lv.reduce((a, b) => a + b, 0), worn = days.filter((d) => d.worn).length;
    $('hTiles').replaceChildren(
      tile('平均心率', bpm(s.avg), 'BPM', diff(s.avg, was.avg, '', p.prev)),
      tile('平穩時的心率', bpm(s.calm), 'BPM', diff(s.calm, was.calm, '', p.prev)),
      tile('心率範圍', s.lo ? `${s.lo}–${s.hi}` : '--', 'BPM', '配戴時的最低和最高'),
      tile('平穩的時間', lv ? String(pct(s.lv[0], lv)) : '--', '%', lv ? `共 ${mins(s.lvMin[0])}` : '還沒建立基準'),
      ...(kind === 'day' ? [] : [
        tile('總配戴時間', mins(s.min), '', `${worn} 天有戴，平均一天 ${mins(s.min / Math.max(1, worn))}`),
        tile('深呼吸', String(s.breath), '次', was.n ? `${p.prev} ${was.breath} 次` : `${p.prev}沒有資料可比`),
      ]),
    );
  }

  const tipOf = (title, x) => [title, [
    ...(x.avg ? [[HEART, `${bpm(x.avg)} BPM`, '平均心率'], [null, `${x.lo}–${x.hi}`, '最低到最高']] : []),
    ...x.lvMin.map((m, i) => [LEVELS[i], mins(m), LEVEL_TEXT[i]]),
    [WEAR, mins(x.min), '配戴'],
  ]];
  const heartTip = (title, x) => { const [t, rows] = tipOf(title, x); return [t, rows.slice(0, 2)]; };
  const levelTip = (title, x) => { const [t, rows] = tipOf(title, x); return [t, rows.slice(x.avg ? 2 : 0)]; };

  function renderDay(slots, s) {
    // 只畫有戴的那幾個小時（前後各多一小時，至少 6 小時），短短的時段才看得清楚；兩張圖同一個範圍
    const byT = new Map(slots.map((r) => [r[0], slotInfo(r)])), base = p.start * PER_DAY;
    const h0 = Math.floor((slots[0][0] - base) / 6), h1 = Math.floor((slots[slots.length - 1][0] - base) / 6) + 1;
    let from = Math.max(0, h0 - 1), to = Math.min(24, h1 + 1);
    while (to - from < 6) { if (from > 0) from--; if (to < 24) to++; }
    const every = [1, 2, 3, 4].find((k) => (to - from) / k <= 8), label = (h) => ((h - from) % every ? '' : `${h}:00`);
    const cols = Array.from({ length: (to - from) * 6 }, (_, i) => {
      const t = base + from * 6 + i, x = byT.get(t), o = { label: i % 6 ? '' : label(from + i / 6) };
      return x ? { ...x, ...o, tip: heartTip(`${timeOf(t)} 起 10 分鐘`, x) } : o;
    });
    $('hHeartNote').textContent = '每 10 分鐘的最低到最高，線是平均';
    heartChart($('hHeart'), { cols, ref: s.avg, color: HEART, name: '一天的心率', line: true, edge: true });
    $('hLevelNote').textContent = '每小時各有幾分鐘';
    const hours = Array.from({ length: to - from }, (_, i) => {
      const h = from + i, x = sum(slots.filter((r) => Math.floor((r[0] - base) / 6) === h));
      return { lv: x.lvMin, label: label(h), ...(x.n && { tip: levelTip(`${h}:00 – ${h + 1}:00`, x) }) };
    });
    levelChart($('hLevel'), { cols: hours, colors: LEVELS, name: '每小時的變化程度', unit: 60, edge: true });
    $('hListName').textContent = '配戴時段';
    $('hList').replaceChildren(make('ul', { className: 'h-sessions' }, ...sessions(slots).map((x) => make('li', {},
      make('b', { textContent: `${timeOf(x.start)} – ${timeOf(x.end)}` }),
      make('span', { textContent: `配戴 ${mins(x.min)}${x.avg ? `，平均 ${bpm(x.avg)} BPM` : ''}${x.lv[2] ? `，變化明顯 ${mins(x.lvMin[2])}` : ''}${x.breath ? `，深呼吸 ${x.breath} 次` : ''}` }),
      bar(x)))));
  }
  function bar(x) {
    const b = make('i', { className: 'h-bar-lv' });
    x.lv.forEach((v, i) => { if (v) { const k = make('i'); k.style.cssText = `flex:${v};background:${LEVELS[i]}`; b.append(k); } });
    return b;
  }

  function renderDays(days, s) {
    const label = (d) => (kind === 'week' ? `週${'一二三四五六日'[weekday(d.day)]}` : (d.day - p.start) % 5 === 0 ? String(d.day - p.start + 1) : '');
    const cols = days.map((d) => ({ ...d, label: label(d), now: d.day === today(), lv: d.lvMin, ...(d.n && { go: d.day }) }));
    $('hHeartNote').textContent = '每天的最低到最高，圓點是平均。點一天看當天';
    heartChart($('hHeart'), { cols: cols.map((c) => ({ ...c, ...(c.n && { tip: heartTip(dayName(c.day), days[c.day - p.start]) }) })), ref: s.avg, color: HEART, name: '每天的心率', onPick: openDay, height: kind === 'month' && innerWidth > 900 ? 296 : 210 });
    $('hLevelNote').textContent = '每天各有幾分鐘';
    levelChart($('hLevel'), { cols: cols.map((c) => ({ ...c, ...(c.n && { tip: levelTip(dayName(c.day), days[c.day - p.start]) }) })), colors: LEVELS, name: '每天的變化程度', onPick: openDay });
    $('hListName').textContent = '每日目標';
    const grid = make('div', { className: 'h-cal' }, ...[...'一二三四五六日'].map((w) => make('span', { textContent: w })));
    for (let i = 0; i < weekday(p.start); i++) grid.append(make('span'));
    for (const d of days) {
      const b = make('button', { type: 'button', disabled: !d.n, title: `${dayName(d.day)}　配戴 ${mins(d.min)}` }, make('b', { textContent: dayName(d.day).split('/')[1].split('（')[0] }));
      b.style.setProperty('--k', d.n ? 0.16 + 0.74 * Math.min(1, d.min / goal.wear) : 0);
      b.classList.toggle('met', d.met);
      b.classList.toggle('now', d.day === today());
      b.setAttribute('aria-label', `${dayName(d.day)}，配戴 ${mins(d.min)}${d.met ? '，達標' : ''}`);
      b.addEventListener('click', () => openDay(d.day));
      grid.append(b);
    }
    $('hList').replaceChildren(grid, make('p', { className: 'muted small', textContent: `顏色越亮戴得越久，✓ 是當天配戴滿 ${mins(goal.wear)}。` }));
  }

  // 只描述數字，不解讀情緒或健康狀況
  function renderSay(slots, s, was, days) {
    const out = [], lv = s.lv.reduce((a, b) => a + b, 0);
    if (kind === 'day') {
      if (p.now) out.push(s.min >= goal.wear ? `今天已經戴了 ${mins(s.min)}，配戴目標達成了。` : `今天戴了 ${mins(s.min)}，再 ${mins(goal.wear - s.min)}就達標。`);
      const top = slots.filter((r) => r[7]).sort((a, b) => b[7] - a[7])[0];
      if (top) out.push(`心率最高是 ${top[7]} BPM，在 ${timeOf(top[0])} 左右。`);
    } else {
      const streak = longest(days);
      if (streak > 1) out.push(`最長連續 ${streak} 天達到配戴目標。`);
      if (s.avg && was.avg) { const d = Math.round(s.avg) - Math.round(was.avg); out.push(d ? `平均心率比${p.prev}${d > 0 ? '高' : '低'} ${Math.abs(d)} BPM。` : `平均心率和${p.prev}一樣。`); }
    }
    if (lv) {
      // 兩小時一段，配戴滿 10 分鐘才比
      const part = Array.from({ length: 12 }, () => [0, 0]);
      for (const r of slots) { const h = Math.floor((r[0] % PER_DAY) / 12); part[h][0] += r[4]; part[h][1] += r[2] + r[3] + r[4]; }
      const most = part.map(([a, b], h) => ({ h, k: b >= 60 ? a / b : 0 })).sort((a, b) => b.k - a.k)[0];
      if (most.k > 0.1) out.push(`${most.h * 2}–${most.h * 2 + 2} 點「變化明顯」的比例最高，佔 ${Math.round(most.k * 100)}%。`);
    }
    if (s.breath < (kind === 'day' ? goal.breath : 1) && p.now) out.push(kind === 'day' ? '找個空檔一起做一次深呼吸吧。' : `${p.name}還沒有一起深呼吸，想到的時候可以找我。`);
    if (s.est) out.push('有一段時間螢幕還沒對時，那幾筆的日期是推估的。');
    $('hSayName').textContent = `${petName()}的觀察`;
    $('hSay').replaceChildren(...out.map((t) => make('li', { textContent: t })));
  }
  const longest = (days) => { let best = 0, n = 0; for (const d of days) { n = d.met ? n + 1 : 0; best = Math.max(best, n); } return best; };

  function renderTable(slots) {
    if (!$('hTable').closest('details').open) return;
    const rows = kind === 'day' ? slots.map((r) => [timeOf(r[0]), slotInfo(r)])
      : [...Array(p.end - p.start).keys()].map((i) => [dayName(p.start + i), sum(log.days(p.start + i, p.start + i + 1))]).filter((r) => r[1].n);
    const cells = ([name, x]) => [name, bpm(x.avg), x.lo ? `${x.lo}–${x.hi}` : '--', ...x.lvMin.map((m) => Math.round(m)), Math.round(x.min), x.breath];
    $('hTable').replaceChildren(rows.length ? make('table', {},
      make('thead', {}, make('tr', {}, ...[kind === 'day' ? '時間' : '日期', '平均心率', '範圍', ...LEVEL_TEXT.map((t) => `${t}（分）`), '配戴（分）', '深呼吸'].map((t) => make('th', { textContent: t, scope: 'col' })))),
      make('tbody', {}, ...rows.map((r) => make('tr', {}, ...cells(r).map((c) => make('td', { textContent: c })))))) : make('p', { className: 'muted', textContent: '這段時間沒有紀錄。' }));
  }
  document.querySelectorAll('.h-more').forEach((d) => d.addEventListener('toggle', render));

  // ---------- 切換期間 ----------
  function go(next) { p = next; kind = p.kind; render(); }
  function openDay(day) { go(period('day', day)); scrollTo({ top: 0 }); }
  $('hKind').addEventListener('click', (e) => { const k = e.target.dataset.kind; if (k) go(period(k, Math.min(today(), p.end - 1))); });
  $('hPrev').addEventListener('click', () => go(shift(p, -1)));
  $('hNext').addEventListener('click', () => go(shift(p, 1)));
  $('hNow').addEventListener('click', () => go(period(kind, today())));
  const demo = (on) => { log = on ? sampleLog() : real; go(period(kind, today())); };
  $('hDemoOn').addEventListener('click', () => demo(true));
  $('hDemoOff').addEventListener('click', () => demo(false));

  // ---------- 目標、匯出、清除 ----------
  const PULL_KEY = 'healthPulled';   // 上次從螢幕拿到哪一格
  const form = $('hGoalForm');
  const fill = () => { form.wear.value = goal.wear; form.breath.value = goal.breath; };
  fill();
  form.addEventListener('change', () => { goal = cleanGoal({ wear: form.wear.value, breath: form.breath.value }); saveGoal(goal); fill(); render(); sendClock(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('hCsv').addEventListener('click', () => {
    const lines = ['date,time,worn_min,calm_min,changing_min,marked_min,bpm_min,bpm_avg,bpm_max,bpm_calm,breath,time_estimated'];
    for (const r of log.all()) lines.push([new Date(Math.floor(r[0] / PER_DAY) * 86400000).toISOString().slice(0, 10), timeOf(r[0]), ...r.slice(1, 5).map((v) => (v / 6).toFixed(1)), ...r.slice(5, 9).map((v) => v || ''), r[9], r[10] || 0].join(','));
    const a = make('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })), download: `magic-transformer-health${log === real ? '' : '-demo'}.csv` });
    a.click();
    URL.revokeObjectURL(a.href);
  });
  let sure = 0;
  $('hClear').addEventListener('click', () => {
    const b = $('hClear'), note = $('hClearNote');
    if (!sure) {
      b.textContent = '確定清除，不能復原';
      note.textContent = link.name() ? '會清掉這個瀏覽器和螢幕裡的紀錄。' : '螢幕沒有連上，只會清掉這個瀏覽器的紀錄；下次從螢幕更新時會再出現。';
      sure = setTimeout(() => { sure = 0; b.textContent = '清除全部紀錄'; note.textContent = ''; }, 6000);
      return;
    }
    clearTimeout(sure); sure = 0;
    b.textContent = '清除全部紀錄';
    real.clear();
    localStorage.removeItem(PULL_KEY);
    const both = link.ask({ cmd: 'health', clear: true });
    note.textContent = both ? '已清除這個瀏覽器和螢幕裡的紀錄。' : '已清除這個瀏覽器的紀錄。';
    demo(false);
  });

  // ---------- 從螢幕拿紀錄 ----------
  // 先對時，再一段一段要；螢幕回 {"evt":"health","rec":[…],"next":下一段從哪裡開始（0 = 沒有了）}
  let pulling = null;   // { timer, got }
  const sendClock = () => link.ask({ cmd: 'clock', now: localSec(), wear: goal.wear, breath: goal.breath });
  function ask(from) {
    clearTimeout(pulling.timer);
    pulling.timer = setTimeout(() => { const got = pulling.got; pulling = null; msg = got ? '更新到一半斷了，再按一次會接著拿' : '螢幕沒有回應。螢幕程式要更新到 1.9 版才會記錄'; renderSrc(); }, 4000);
    if (!link.ask({ cmd: 'health', from })) { clearTimeout(pulling.timer); pulling = null; renderSrc(); }
  }
  let msg = '';
  function pull() {
    if (pulling || !link.name()) { renderSrc(); return; }
    pulling = { got: 0 };
    msg = '';
    sendClock();
    renderSrc();
    ask(lastFromScreen());
  }
  // 記著上次從這塊螢幕拿到哪裡；那一格可能還沒記完，所以從它開始再拿一次
  const lastFromScreen = () => { const t = Number(localStorage.getItem(PULL_KEY)) || 0; return t * SLOT > localSec() ? 0 : t; };
  function onScreen(e) {
    if (e.evt !== 'health' || !pulling || !Array.isArray(e.rec)) return;
    pulling.got += e.rec.length;
    real.merge(e.rec);
    const last = e.rec[e.rec.length - 1]?.[0];
    if (last) try { localStorage.setItem(PULL_KEY, last); } catch {}
    if (e.next > 0) { ask(e.next); renderSrc(); return; }
    clearTimeout(pulling.timer);
    pulling = null;
    pulledAt = Date.now();
    render();
    renderSrc();
  }
  function renderSrc() {
    const on = link.name();
    $('hSrc').textContent = pulling ? `更新中，已拿到 ${pulling.got} 筆…` : msg || (pulledAt ? `已從螢幕更新 ${new Date(pulledAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}` : on ? '螢幕已連線' : '螢幕沒有連上，顯示網頁存的紀錄');
    $('hPull').disabled = !!pulling || log !== real;
  }
  $('hPull').addEventListener('click', async () => { if (!link.name() && !(await link.open((k, t) => { msg = t; renderSrc(); }))) return; msg = ''; pull(); });

  // ---------- 給主程式用 ----------
  addEventListener('resize', () => { clearTimeout(render.t); render.t = setTimeout(render, 150); });
  addEventListener('pagehide', () => real.save());
  let lastDay = today();
  return {
    show(on, sample = false) {
      shown = on;
      if (!on) return;
      if (sample && log === real) demo(true);
      if (p.now === false && lastDay !== today()) go(period(kind, today()));
      lastDay = today();
      render();
      if (link.name() && log === real && Date.now() - pulledAt > 60000) pull();
    },
    /** 螢幕剛連上：對時，順便把新的紀錄拿回來 */
    linked() { msg = ''; pull(); },
    onScreen,
    tick(now) { real.tick(now); if (shown && log === real && real.cur?.sec % 30 === 0) render(); },
    breathDone() { real.addBreath(); render(); },
  };
}
