// 第一版試聽室（sound-preview.html）的 18 個音效，合成方式照原樣搬過來；收藏沿用同一個鍵 magic-sounds
import { output } from './player.js';

export const CLASSIC = [
  { id: 'bebe', name: '貝貝互動', versions: ['啵啵問候', '貝貝撒嬌', '收到啦'] },
  { id: 'bounce', name: '彈跳碰撞', versions: ['軟 Q 彈跳', '水晶碰撞', '小小落地'] },
  { id: 'magic', name: '魔法變身', versions: ['星光展開', '覺醒變身', '完成變身'] },
  { id: 'crystal', name: '水晶提示', versions: ['一顆水晶', '連續指引', '柔光確認'] },
  { id: 'heart', name: '心跳回饋', versions: ['穩定心跳', '加速心跳', '安心脈動'] },
  { id: 'breath', name: '呼吸引導', versions: ['吸氣', '吐氣', '完整一息'] },
];
let bus = null;
export function stopClassic() { if (bus) { bus.gain.setTargetAtTime(0, bus.context.currentTime, 0.012); bus = null; } }
export function playClassic(kind, index) {
  const { ctx, out } = output(), now = ctx.currentTime + 0.02;
  stopClassic();
  const g0 = (bus = ctx.createGain());
  g0.connect(out);
  const tone = (freq, x, dur, type = 'sine', gain = 0.16, slide = 0, filter = 2600) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), start = now + x;
    o.type = type; o.frequency.setValueAtTime(freq, start);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + dur);
    f.type = 'lowpass'; f.frequency.value = filter;
    g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(gain, start + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(f).connect(g).connect(g0); o.start(start); o.stop(start + dur + 0.03);
  };
  const up = (n) => 2 ** (n / 12);
  if (kind === 'bebe') { const b = [330, 392, 494][index]; tone(b, 0, 0.12, 'triangle', 0.16, 40); tone(b * 1.5, 0.105, 0.18, 'sine', 0.13, 80); if (index === 1) tone(b * 1.01, 0.28, 0.22, 'triangle', 0.07, b * 0.03); }
  if (kind === 'bounce') { const f = [170, 260, 130][index]; tone(f, 0, 0.12, 'sine', 0.2, -f * 0.5, 900); tone(f * (index === 1 ? 1.7 : 1.35), 0.12, 0.1, 'triangle', 0.12, -f * 0.3, 1400); }
  if (kind === 'magic') { const b = 110; [0, 4, 7, 12, 16].forEach((n, j) => tone(b * up(n), j * 0.11, 0.28, 'sawtooth', 0.045, 0, 2200)); tone(b * 2.5, 0.48, 0.55, 'sine', 0.15, b * 2, 5000); if (index === 1) tone(b * 0.5, 0, 0.7, 'triangle', 0.1, b * 3, 1800); }
  if (kind === 'crystal') { const b = [880, 660, 740][index]; [0, index === 1 ? 4 : 7].forEach((n, j) => tone(b * up(n), j * 0.17, 0.55, 'sine', 0.12, 0, 6000)); if (index === 1) tone(b * 1.5, 0.34, 0.48, 'triangle', 0.07, 0, 6000); }
  if (kind === 'heart') { const n = index === 1 ? 4 : 2, gap = index === 2 ? 0.48 : 0.28; for (let j = 0; j < n; j++) { tone(62, j * gap, 0.13, 'sine', 0.26, -12, 400); tone(48, j * gap + 0.1, 0.16, 'sine', 0.18, -8, 350); } }
  if (kind === 'breath') { const d = index === 2 ? 3.2 : 2.4; if (index !== 1) tone(196, 0, d, 'sine', 0.12, 120, 1200); if (index !== 0) tone(146, index === 2 ? 1.6 : 0, d, 'sine', 0.1, -80, 900); }
}
