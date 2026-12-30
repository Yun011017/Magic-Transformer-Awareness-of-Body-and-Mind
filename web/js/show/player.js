// 演出的聲音：單音在背景算好，照譜排進 Web Audio。時間以聲音時鐘為準，舞蹈和字幕都看 now()，不會越跳越歪。
import { bandEvents, clipsOf, SEC } from './song.js';
import { instruments, BAND_RATE } from './band.js';

const AHEAD = 0.4;
const pcms = new Map();                        // 算好的單音，換人唱時可以重複用
let pool = null, jobs = [];
function workers() {
  if (pool) return pool;
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  pool = Array.from({ length: n }, () => {
    const w = new Worker(new URL('./voice_worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => { const j = w.job; w.job = null; pcms.set(data.key, { ...data, d: j.clip.d }); feed(); j.done(); };
    w.onerror = (e) => { const j = w.job; w.job = null; j?.fail(new Error(e.message || '聲音準備失敗')); };
    return w;
  });
  return pool;
}
const feed = () => { for (const w of workers()) if (!w.job && jobs.length) { w.job = jobs.shift(); w.postMessage(w.job.clip); } };

/**
 * 準備這首歌要用的單音，依出場順序算。progress(0–1)
 * 前 20 秒要用的都好了、剩下的也來得及在唱到之前算完，就可以先開演；早開演時回傳，其餘在背景繼續算
 */
export async function prepare(song, progress) {
  const need = clipsOf(song).filter((c) => !(pcms.get(c.key)?.d >= c.d - 1e-6)), t0 = performance.now();
  if (!need.length) return;
  const soon = new Set(song.notes.filter((n) => n.at * SEC < 20).map((n) => n.clip)), must = need.filter((c) => soon.has(c.key)).length;
  jobs = [];                                   // 換歌了，上一首還沒算的不用算
  let n = 0;
  await new Promise((go, fail) => {
    for (const clip of need) jobs.push({ clip, fail, done: () => {
      n++;
      const left = ((performance.now() - t0) / n) * (need.length - n) / 1000;
      progress?.(Math.min(1, Math.min(n / Math.max(1, must), Math.max(n / need.length, 12 / Math.max(12, left)))));
      if (n === need.length || (n >= must && left < 12)) go();
    } });
    feed();
  });
}

export const clipsLeft = (song) => song.notes.filter((n) => !pcms.has(n.clip)).length;

/** 所有聲音事件：{ t 秒, pcm, rate, d, g, pan, voice } */
function eventsOf(song, band, panOf) {
  const out = [];
  for (const n of song.notes) { out.push({ t: n.at * SEC, buf: n.clip, rate: n.rate, d: n.d * SEC * 0.96, g: n.g, pan: panOf(n.id), voice: true }); }
  for (const e of bandEvents(song)) { const i = band[e.inst]; out.push({ t: e.at * SEC, buf: `band.${e.inst}`, pcm: i.pcm, sr: BAND_RATE, rate: ['kick', 'clap', 'hat', 'crash', 'rise'].includes(e.inst) ? 1 : 2 ** ((e.m - i.midi) / 12), d: i.hold ? e.d * SEC : Infinity, g: i.gain * e.g, pan: 0 }); }
  return out.sort((a, b) => a.t - b.t);
}
// 混音：伴奏和歌聲各一軌，歌聲加一點點舞台殘響
function desk(ctx, out) {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.16;
  const level = ctx.createGain(); level.gain.value = 0.52;       // 留一點餘裕，大合唱才不會爆音
  const voice = ctx.createGain(), band = ctx.createGain(), wet = ctx.createGain(), hall = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate);
  for (const c of [0, 1]) { const x = ir.getChannelData(c); let y = 0; for (let i = 0; i < x.length; i++) { y += (Math.random() * 2 - 1 - y) * 0.5; x[i] = y * Math.exp(-i / ctx.sampleRate * 5); } }
  hall.buffer = ir; wet.gain.value = 0.28; voice.gain.value = 1.5; band.gain.value = 0.62;
  voice.connect(comp); voice.connect(hall).connect(wet).connect(comp); band.connect(comp); comp.connect(level).connect(out);
  return { voice, band };
}
function place(ctx, buffers, to, e, when) {
  if (!e.pcm) { const c = pcms.get(e.buf); if (!c) return null; e.pcm = c.pcm; e.sr = c.rate; } // 還沒算好的音就先不唱
  let b = buffers.get(e.buf);
  if (!b || b.src !== e.pcm) { b = ctx.createBuffer(1, e.pcm.length, e.sr); b.copyToChannel(e.pcm, 0); b.src = e.pcm; buffers.set(e.buf, b); }
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; s.playbackRate.value = e.rate; g.gain.value = e.g;
  if (e.d < b.duration / e.rate) { g.gain.setValueAtTime(e.g, when + e.d); g.gain.linearRampToValueAtTime(0, when + e.d + 0.07); }
  let node = s.connect(g);
  if (e.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = e.pan; node = node.connect(p); }
  node.connect(e.voice ? to.voice : to.band);
  s.start(when);
  if (e.d < b.duration / e.rate) s.stop(when + e.d + 0.08); // 要先 start 才能排 stop
  return s;
}

export class ShowPlayer {
  constructor() { this.volume = 0.7; this.playing = false; this.live = new Set(); this.buffers = new Map(); }
  /** 要在使用者按下時呼叫，瀏覽器才讓出聲 */
  unlock() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.ctx.createGain(); this.out.gain.value = this.volume; this.out.connect(this.ctx.destination);
      this.band = instruments();
    }
    return this.ctx.resume();
  }
  setVolume(v) { this.volume = v; this.out?.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  /** 從頭開始 */
  start(song, panOf) {
    this.stop();
    this.bus = this.ctx.createGain(); this.bus.connect(this.out);
    this.desk = desk(this.ctx, this.bus);
    this.events = eventsOf(song, this.band, panOf); this.next = 0;
    this.zero = this.ctx.currentTime + 0.25;
    this.playing = true;
    this.timer = setInterval(() => this.pump(), 90);
    this.pump();
  }
  pump() {
    const t = this.now() + AHEAD;
    while (this.next < this.events.length && this.events[this.next].t < t) {
      const e = this.events[this.next++], when = this.zero + e.t;
      if (when < this.ctx.currentTime - 0.05) continue;       // 分頁卡住時錯過的就不補
      const s = place(this.ctx, this.buffers, this.desk, e, Math.max(when, this.ctx.currentTime));
      if (!s) continue;
      this.live.add(s); s.onended = () => this.live.delete(s);
    }
  }
  now() { return this.playing ? this.ctx.currentTime - this.zero : 0; }
  pause() { return this.ctx?.suspend(); }
  resume() { return this.ctx?.resume(); }
  stop() {
    clearInterval(this.timer);
    this.playing = false;
    if (this.bus) { const b = this.bus; b.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); setTimeout(() => b.disconnect(), 300); this.bus = null; }
    for (const s of this.live) try { s.stop(this.ctx.currentTime + 0.12); } catch {}
    this.live.clear();
  }
  /** 臨時插一聲（點角色時的叫聲） */
  shout(key, pcm, sr, pan, g = 0.7) { if (this.bus) place(this.ctx, this.buffers, this.desk, { buf: key, pcm, sr, rate: 1, d: Infinity, g, pan, voice: true }, this.ctx.currentTime); }
  /** 整首離線混成一段（做預覽影片用） */
  static async mixdown(song, panOf, only, sr = 44100) {
    const ctx = new OfflineAudioContext(2, Math.ceil((song.seconds + 2) * sr), sr), to = desk(ctx, ctx.destination), bufs = new Map();
    for (const e of eventsOf(song, instruments(), panOf)) if (only === undefined || !!e.voice === only) place(ctx, bufs, to, e, e.t);
    return ctx.startRendering();
  }
}
