// 角色聲音合成器：把 voices.js 的聲音定義算成單聲道 PCM（Float32Array）。
// 純計算，不碰 Web Audio，瀏覽器和 Node 都能跑；之後可以用同一份定義產生韌體要的取樣。
//
// 聲音 = 一串圖層（依 t 疊在一起），單位都是秒、Hz：
//   voice  有聲叫聲：{ t, d, f0:[[位置0–1, Hz]…], v:[[位置, 母音]…], a 起音, r 收尾, tilt 高頻衰減,
//                     breath 氣音 0–1, rough 粗糙 0–1, vib:[Hz, 半音], purr:[Hz, 深度 0–1] 呼嚕,
//                     amp:[[位置, 音量]…] 音量起伏, shift 體型（>1 更小隻）, g }
//   tone   單一滑音（水滴、泡泡）：{ t, d, f:[[位置, Hz]…], a, g }
//   modal  敲擊（木頭、玻璃、殼）：{ t, m:[[Hz, 音量, 衰減秒數]…], g }
//   noise  氣流、布料、水浪：{ t, d, f:[[位置, Hz]…], q, a, r, grain 顆粒每秒幾次, g }

export const RATE = 32000;

// 小生物的母音共振峰（比人聲高）：[Hz, 音量, 頻寬]
const VOWELS = {
  u: [[430, 1, 130], [1000, 0.35, 170], [3000, 0.05, 300]],
  o: [[640, 1, 150], [1150, 0.6, 190], [3200, 0.08, 320]],
  a: [[1000, 1, 200], [1700, 0.75, 240], [3500, 0.2, 380]],
  i: [[420, 0.8, 130], [2800, 0.6, 300], [3800, 0.4, 380]],
  e: [[650, 1, 160], [2300, 0.55, 280], [3500, 0.25, 380]],
  y: [[400, 1, 130], [1900, 0.4, 260], [3000, 0.12, 320]], // ㄩ，嘟嘴
  m: [[330, 1, 100], [1000, 0.08, 220], [2500, 0.03, 320]], // 閉著嘴哼
  n: [[360, 1, 110], [1300, 0.14, 260], [2700, 0.07, 340]], // 鼻音（嗯、咪的開頭）
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
const semis = (n) => 2 ** (n / 12);

// 折線取值；頻率用對數內插，聽起來才是平均滑動
function at(points, u, log) {
  if (u <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [u1, v1] = points[i], [u0, v0] = points[i - 1];
    if (u <= u1) { const k = smooth((u - u0) / (u1 - u0)); return log ? v0 * (v1 / v0) ** k : v0 + (v1 - v0) * k; }
  }
  return points[points.length - 1][1];
}
function formantsAt(path, u) {
  let i = 1;
  while (i < path.length - 1 && u > path[i][0]) i++;
  const [u0, a] = path[Math.max(0, i - 1)], [u1, b] = path[Math.min(i, path.length - 1)];
  const k = u1 > u0 ? smooth((u - u0) / (u1 - u0)) : 0;
  return VOWELS[a].map((f, n) => f.map((x, m) => x + (VOWELS[b][n][m] - x) * k));
}
// 固定種子的亂數：同一個聲音每次算出來都一樣
function random(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const envelope = (x, d, a, r) => smooth(x / a) * smooth((d - x) / r);

// 狀態變數帶通濾波器（中心頻率可以邊播邊動）
function bandpass() {
  let lo = 0, bp = 0;
  return (x, hz, q) => {
    const g = Math.tan(Math.PI * Math.min(hz, RATE * 0.45) / RATE), k = 1 / q, h = (x - lo - (g + k) * bp) / (1 + g * (g + k));
    const v = g * h + bp; bp = g * h + v;
    const w = g * v + lo; lo = g * v + w;
    return v * k;
  };
}

const LAYERS = {
  voice(out, L, i0, rnd) {
    const { d, f0, v = [[0, 'u']], a = 0.02, r = 0.06, tilt = 1, breath = 0, rough = 0, vib = [0, 0], purr, amp, shift = 1 } = L;
    const n = Math.round(d * RATE), air = [bandpass(), bandpass(), bandpass()], amps = new Float64Array(40);
    let ph = 0, F = null, count = 0, wob = 0, shim = 0;
    for (let i = 0; i < n; i++) {
      const x = i / RATE, u = i / n;
      wob += (rnd() * 2 - 1 - wob) * 0.004; // 緩慢的自然抖動
      shim += (rnd() * 2 - 1 - shim) * 0.006; // 音量也微微不穩，才像活的
      const hz = at(f0, u, true) * semis(vib[1] * Math.sin(2 * Math.PI * vib[0] * x) * smooth(u * 2.5) + wob * (0.8 + rough * 6));
      ph += hz / RATE;
      if (i % 64 === 0) { // 泛音音量每 2 ms 更新一次
        F = formantsAt(v, u);
        count = Math.min(amps.length, Math.floor(RATE * 0.42 / hz));
        for (let h = 1; h <= count; h++) {
          let e = 0.02;
          for (const [f, g, bw] of F) { const z = (h * hz - f * shift) / (bw * 1.6); e += g / (1 + z * z); }
          amps[h - 1] = e / h ** tilt;
        }
      }
      let s = 0;
      for (let h = 1; h <= count; h++) s += amps[h - 1] * Math.sin(2 * Math.PI * h * ph);
      if (rough) s *= 1 - rough * 0.65 * (0.5 + 0.5 * Math.sin(Math.PI * ph)); // 半頻的起伏：喉音、低吼
      if (purr) s *= 1 - purr[1] * (0.5 - 0.5 * Math.cos(2 * Math.PI * purr[0] * x));
      let b = 0;
      if (breath) { const w = rnd() * 2 - 1; for (let k = 0; k < 3; k++) b += air[k](w, F[k][0] * shift, 2.2) * F[k][1]; }
      out[i0 + i] += (s * (1 - breath * 0.75) + b * breath * 2.2) * envelope(x, d, a, r) * (amp ? at(amp, u) : 1) * (1 + shim * 1.5) * L.g;
    }
  },
  tone(out, L, i0) {
    const n = Math.round(L.d * RATE), a = L.a ?? 0.004;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      ph += at(L.f, u, true) / RATE;
      out[i0 + i] += Math.sin(2 * Math.PI * ph) * smooth(i / RATE / a) * (1 - u) ** 1.6 * L.g;
    }
  },
  modal(out, L, i0) {
    for (const [hz, g, dec] of L.m) {
      const n = Math.min(out.length - i0, Math.round(dec * 5 * RATE));
      for (let i = 0; i < n; i++) {
        const x = i / RATE;
        out[i0 + i] += Math.sin(2 * Math.PI * hz * x) * Math.exp(-x / dec) * smooth(x / 0.0015) * smooth((n - i) / 200) * g * L.g;
      }
    }
  },
  noise(out, L, i0, rnd) {
    const n = Math.round(L.d * RATE), f = bandpass(), { a = 0.03, r = 0.08, q = 1, grain = 0 } = L;
    let puff = 0;
    for (let i = 0; i < n; i++) {
      if (grain && rnd() < grain / RATE) puff = 0.4 + rnd() * 0.6;
      puff *= 0.9965; // 每一粒約 10 ms
      const w = (rnd() * 2 - 1) * (grain ? puff * 1.8 : 1);
      out[i0 + i] += f(w, at(L.f, i / n, true), q) * 2 * envelope(i / RATE, L.d, a, r) * L.g;
    }
  },
};
// 很短的小房間殘響：讓聲音軟一點、不乾
function room(x, mix) {
  const y = Float32Array.from(x);
  for (const [ms, g] of [[11.3, 0.5], [17.9, 0.42], [26.7, 0.34], [38.1, 0.25], [53.3, 0.17], [71.9, 0.1]]) {
    const d = Math.round(ms / 1000 * RATE);
    let lp = 0;
    for (let i = d; i < x.length; i++) { lp += (x[i - d] - lp) * 0.35; y[i] += lp * g * mix; }
  }
  return y;
}
const lengthOf = (L) => L.t + (L.type === 'modal' ? Math.max(...L.m.map((m) => m[2])) * 5 : L.d);

// 聽感音量：先濾掉小喇叭放不出來的低頻，再取最大聲那 100 ms 的平均
export function loudness(x) {
  let lp = 0, sum = 0, best = 0;
  const W = Math.round(RATE * 0.1), y = new Float32Array(x.length), k = 1 - Math.exp(-2 * Math.PI * 300 / RATE);
  for (let i = 0; i < x.length; i++) { lp += (x[i] - lp) * k; y[i] = x[i] - lp; }
  for (let i = 0; i < y.length; i++) { sum += y[i] ** 2; if (i >= W) sum -= y[i - W] ** 2; best = Math.max(best, sum); }
  return Math.sqrt(best / W);
}

/**
 * @param {object[]} layers 聲音定義
 * @param {object} o { pitch 半音, speed 倍率, level 目標音量（各聲音會調到一樣大聲） }
 */
export function render(layers, { pitch = 0, speed = 1, level = 0.16 } = {}) {
  const p = semis(pitch), body = semis(pitch * 0.4); // 共振峰只跟著動一點，變調後還像同一隻
  const mul = (pts) => pts.map(([u, hz]) => [u, hz * p]);
  const list = layers.map((L) => ({
    ...L, t: L.t / speed, d: L.d && L.d / speed, a: L.a && L.a / speed, r: L.r && L.r / speed, g: L.g ?? 1,
    f0: L.f0 && mul(L.f0), f: L.f && mul(L.f), m: L.m && L.m.map(([hz, g, dec]) => [hz * p, g, dec]), shift: (L.shift ?? 1) * body,
  }));
  let out = new Float32Array(Math.ceil((Math.max(...list.map(lengthOf)) + 0.085) * RATE));
  list.forEach((L, i) => LAYERS[L.type](out, L, Math.round(L.t * RATE), random(i * 7919 + 17)));
  out = room(out, 0.45);
  let peak = 1e-6;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  const gain = Math.min(level / (loudness(out) || 1e-6), 0.85 / peak);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}
