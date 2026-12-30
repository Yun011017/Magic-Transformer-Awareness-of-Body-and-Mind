// 伴奏樂器：直接算成 PCM，不需要任何音檔。每種樂器一個音，播放時再變調。
const R = 32000, TAU = Math.PI * 2;
const make = (sec, fn) => { const x = new Float32Array(Math.ceil(sec * R)); for (let i = 0; i < x.length; i++) x[i] = fn(i / R, i); return x; };
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const high = (k = 0.7) => { let p = 0, y = 0; return (x) => { y = k * (y + x - p); p = x; return y; }; };
const low = (k) => { let y = 0; return (x) => (y += (x - y) * k); };
const fade = (t, d, r = 0.02) => Math.min(1, Math.max(0, (d - t) / r));

export const BAND_RATE = R;
/** 樂器 → { pcm, midi 原本的音高, gain, hold 會不會依音長收尾 } */
export function instruments() {
  const h1 = high(0.55), h2 = high(0.8), h3 = high(0.5), l1 = low(0.25), l2 = low(0.18), l3 = low(0.3);
  let ph = 0, ph2 = 0;
  const saw = (f, t) => { let s = 0; for (let k = 1; k < 9; k++) s += Math.sin(TAU * f * k * t) / k; return s; };
  return {
    kick: { pcm: make(0.32, (t) => { ph += (48 + 130 * Math.exp(-t * 32)) / R; return Math.sin(TAU * ph) * Math.exp(-t * 9) * fade(t, 0.32) + noise() * 0.12 * Math.exp(-t * 300); }), midi: 60, gain: 0.8 },
    clap: { pcm: make(0.24, (t) => h1(l3(noise()) * 2.4) * (Math.exp(-t * 26) + 0.8 * Math.exp(-(((t % 0.011) * 220))) * (t < 0.033))), midi: 60, gain: 0.5 },
    hat: { pcm: make(0.07, (t) => h2(noise()) * Math.exp(-t * 75)), midi: 60, gain: 0.32 },
    tom: { pcm: make(0.35, (t) => { ph2 += (hz(50) * (1 + 0.5 * Math.exp(-t * 25))) / R; return Math.sin(TAU * ph2) * Math.exp(-t * 11); }), midi: 50, gain: 0.55 },
    crash: { pcm: make(1.6, (t) => h3(noise()) * Math.exp(-t * 3.2) * fade(t, 1.6, 0.2)), midi: 60, gain: 0.2 },
    rise: { pcm: make(2, (t) => l1(noise()) * (t / 2) ** 2 * (1 + Math.sin(TAU * (2 + t * 6) * t) * 0.3) * fade(t, 2)), midi: 60, gain: 0.35 },
    bass: { pcm: make(2.2, (t) => l2(saw(hz(38), t)) * 1.2 * Math.min(1, t / 0.006) * (0.55 + 0.45 * Math.exp(-t * 6)) + Math.sin(TAU * hz(38) * t) * 0.35), midi: 38, gain: 0.42, hold: true },
    pluck: { pcm: make(0.7, (t) => { let s = 0; for (let k = 1; k < 8; k++) s += Math.sin(TAU * hz(66) * k * t) * Math.exp(-t * (6 + k * 5)) / k; return s * Math.min(1, t / 0.002) * fade(t, 0.7, 0.1); }), midi: 66, gain: 0.4 },
    bell: { pcm: make(1.1, (t) => (Math.sin(TAU * hz(78) * t) * Math.exp(-t * 5) + 0.35 * Math.sin(TAU * hz(78) * 3.01 * t) * Math.exp(-t * 12) + 0.12 * Math.sin(TAU * hz(78) * 5.4 * t) * Math.exp(-t * 22)) * Math.min(1, t / 0.002) * fade(t, 1.1, 0.1)), midi: 78, gain: 0.4 },
    pad: { pcm: make(3.2, (t) => { let s = 0; for (const det of [-0.12, 0, 0.12]) for (let k = 1; k < 5; k++) s += Math.sin(TAU * hz(62 + det) * k * t + det * 9) / (k * k); return s * 0.33 * Math.min(1, t / 0.12); }), midi: 62, gain: 0.21, hold: true },
  };
}
