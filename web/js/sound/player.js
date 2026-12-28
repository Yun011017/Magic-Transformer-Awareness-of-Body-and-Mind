// 播放器：一個主聲（叫聲）＋一個輔助聲（動作音）。新的主聲會讓前一個淡出，不會疊成一串。
import { render, RATE } from './synth.js';

let ctx = null, out = null, volume = 0.6;
const cache = new Map(), channels = { main: null, aux: null };

// 瀏覽器規定要在使用者按下時才能開聲音，所以第一次播放才建立
function audio() {
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = volume; out.connect(ctx.destination); }
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}
export function setVolume(v) { volume = v; if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.02); }
export const output = () => { audio(); return { ctx, out }; };

function release(name) {
  const c = channels[name];
  if (!c) return;
  channels[name] = null;
  c.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.012); // 淡出，避免喀一聲
  c.src.stop(ctx.currentTime + 0.08);
}
export function stop() { release('main'); release('aux'); }

/**
 * @param {string} key 快取用名稱（同一個聲音、同樣的調整只算一次）
 * @param {object[]} layers
 * @param {object} o { pitch, speed, gain, aux 放在輔助聲道, onend }
 * @returns {number} 長度（秒）
 */
export function play(key, layers, { pitch = 0, speed = 1, gain = 1, aux = false, onend } = {}) {
  audio();
  const id = `${key}|${pitch}|${speed}`;
  if (!cache.has(id)) {
    if (cache.size > 200) cache.clear();
    const pcm = render(layers, { pitch, speed }), b = ctx.createBuffer(1, pcm.length, RATE);
    b.copyToChannel(pcm, 0);
    cache.set(id, b);
  }
  const name = aux ? 'aux' : 'main', src = ctx.createBufferSource(), g = ctx.createGain();
  release(name);
  src.buffer = cache.get(id);
  g.gain.value = gain;
  src.connect(g).connect(out);
  const me = (channels[name] = { src, gain: g });
  src.onended = () => { if (channels[name] === me) channels[name] = null; onend?.(); };
  src.start();
  return src.buffer.duration;
}
