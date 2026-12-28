// 以 Canvas 2D 繪製即時波形（不需額外函式庫，方便放進 ESP32 的 LittleFS）

function fit(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function grid(ctx, w, h) {
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += w / 6) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += h / 4) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
}

function label(ctx, text, x, y, color = 'rgba(255,255,255,0.55)') {
  ctx.fillStyle = color;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(text, x, y);
}

// PPG 波形 + 比較器脈衝（下方色條）
export function drawPpg(canvas, data, now) {
  const { ctx, w, h } = fit(canvas);
  grid(ctx, w, h);
  if (data.length < 2) { label(ctx, '等待訊號…', 10, 18); return; }
  const span = 6000;
  let min = Infinity, max = -Infinity;
  for (const d of data) { min = Math.min(min, d.v); max = Math.max(max, d.v); }
  const pad = Math.max(20, (max - min) * 0.15);
  min -= pad; max += pad;
  const X = (t) => w - ((now - t) / span) * w;
  const Y = (v) => h - 14 - ((v - min) / (max - min)) * (h - 20);

  // 脈衝區段
  ctx.fillStyle = 'rgba(255, 211, 110, 0.18)';
  for (let i = 1; i < data.length; i++) {
    if (data[i].pulse) ctx.fillRect(X(data[i - 1].t), 0, X(data[i].t) - X(data[i - 1].t) + 0.5, h);
  }
  ctx.strokeStyle = '#ff8fc8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  data.forEach((d, i) => (i ? ctx.lineTo(X(d.t), Y(d.v)) : ctx.moveTo(X(d.t), Y(d.v))));
  ctx.stroke();
  label(ctx, `${max.toFixed(0)} mV`, 6, 12);
  label(ctx, `${min.toFixed(0)} mV`, 6, h - 3);
  label(ctx, '黃色區段：LM393 脈衝 HIGH', w - 150, h - 3, 'rgba(255,211,110,0.8)');
}

// 心跳節奏：每偵測到一次心跳（GPIO6 的比較器脈衝）畫一個波。
// 波的時間是真的，形狀和高度是固定的示意，不代表脈搏強弱；不使用 GPIO4（PPG_ADC）。
// steady = false（還沒有可靠的心率）時畫平線，避免雜訊脈衝看起來像心跳
const BEAT_MS = 520;
function beatShape(ms) {
  if (ms < 0 || ms > BEAT_MS) return 0;
  if (ms < 110) return Math.sin((ms / 110) * Math.PI / 2);
  const fall = (ms - 110) / (BEAT_MS - 110);
  return (1 - fall) ** 2 + 0.16 * Math.sin(fall * Math.PI) ** 2;
}

export function drawBeats(canvas, data, now, steady) {
  const { ctx, w, h } = fit(canvas);
  grid(ctx, w, h);
  if (data.length < 2) { label(ctx, '等待訊號…', 10, 18); return; }
  const span = 6000;
  const beats = steady ? data.filter((d) => d.beat).map((d) => d.t) : [];
  ctx.strokeStyle = steady ? '#ff8fc8' : 'rgba(255,143,200,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= w; x++) {
    const t = now - ((w - x) / w) * span;
    let v = 0;
    for (const b of beats) v = Math.max(v, beatShape(t - b));
    const y = h - 22 - v * (h - 44);
    if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.stroke();
  label(ctx, steady ? '每個波 = 偵測到一次心跳（波形為示意）' : '還沒有穩定的心跳，請輕放手指', 6, h - 5);
}

// GSR 趨勢 + 基準線 + 分級門檻
export function drawGsr(canvas, data, now, baseline, levels) {
  const { ctx, w, h } = fit(canvas);
  grid(ctx, w, h);
  if (data.length < 2) { label(ctx, '等待訊號…', 10, 18); return; }
  const span = 60000;
  let min = Infinity, max = -Infinity;
  for (const d of data) { min = Math.min(min, d.v); max = Math.max(max, d.v); }
  if (baseline) { min = Math.min(min, baseline); max = Math.max(max, baseline); }
  const pad = Math.max(0.1, (max - min) * 0.2);
  min = Math.max(0, min - pad); max += pad;
  const X = (t) => w - ((now - t) / span) * w;
  const Y = (v) => h - 6 - ((v - min) / (max - min)) * (h - 12);

  if (baseline) {
    // 基準上下各畫兩段門檻（電壓差 levels[0]、levels[1]）
    const bands = [
      [baseline + levels[0], baseline + levels[1], 'rgba(255,143,200,0.08)'],
      [baseline + levels[1], max, 'rgba(169,139,255,0.12)'],
      [baseline - levels[1], baseline - levels[0], 'rgba(255,143,200,0.08)'],
      [min, baseline - levels[1], 'rgba(169,139,255,0.12)'],
    ];
    for (const [a, b, c] of bands) {
      const lo = Math.max(a, min), hi = Math.min(b, max);
      if (hi > lo) { ctx.fillStyle = c; ctx.fillRect(0, Y(hi), w, Y(lo) - Y(hi)); }
    }
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(111,227,212,0.9)';
    ctx.beginPath(); ctx.moveTo(0, Y(baseline)); ctx.lineTo(w, Y(baseline)); ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, `基準 ${baseline.toFixed(2)} V`, w - 90, Y(baseline) - 4, 'rgba(111,227,212,0.9)');
  }
  ctx.strokeStyle = '#6fe3d4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  data.forEach((d, i) => (i ? ctx.lineTo(X(d.t), Y(d.v)) : ctx.moveTo(X(d.t), Y(d.v))));
  ctx.stroke();
  label(ctx, `${max.toFixed(2)} V`, 6, 12);
  label(ctx, `${min.toFixed(2)} V`, 6, h - 3);
}

// 回顧頁：整段歷程（BPM 與 GSR 雙軸）
export function drawHistory(canvas, history, scenarios) {
  const { ctx, w, h } = fit(canvas);
  grid(ctx, w, h);
  if (history.length < 2) { label(ctx, '尚無紀錄', 10, 18); return; }
  const t0 = history[0].t, t1 = history[history.length - 1].t;
  const X = (t) => ((t - t0) / Math.max(1, t1 - t0)) * (w - 20) + 10;

  // 情境區段底色
  const colors = { breath: '111,227,212', happy: '255,211,110', math: '255,143,200', music: '169,139,255' };
  for (let i = 0; i < history.length - 1; i++) {
    const s = history[i].scenario;
    if (s) {
      ctx.fillStyle = `rgba(${colors[s] || '255,255,255'},0.14)`;
      ctx.fillRect(X(history[i].t), 0, X(history[i + 1].t) - X(history[i].t) + 0.5, h);
    }
  }

  const series = (key, color, lo, hi) => {
    const pts = history.filter((d) => d[key] !== null && d[key] !== undefined);
    if (pts.length < 2) return;
    let mn = lo ?? Math.min(...pts.map((d) => d[key]));
    let mx = hi ?? Math.max(...pts.map((d) => d[key]));
    if (mx - mn < 1e-6) { mx += 1; mn -= 1; }
    const Y = (v) => h - 10 - ((v - mn) / (mx - mn)) * (h - 24);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    pts.forEach((d, i) => (i ? ctx.lineTo(X(d.t), Y(d[key])) : ctx.moveTo(X(d.t), Y(d[key]))));
    ctx.stroke();
  };
  series('bpm', '#ff8fc8');
  series('gsr', '#6fe3d4');
  label(ctx, '— 心率', 8, 14, '#ff8fc8');
  label(ctx, '— GSR', 56, 14, '#6fe3d4');
  let x = 104;
  for (const [k, name] of Object.entries(scenarios)) {
    label(ctx, '■ ' + name, x, 14, `rgba(${colors[k]},0.9)`);
    x += 14 + name.length * 12;
  }
}
