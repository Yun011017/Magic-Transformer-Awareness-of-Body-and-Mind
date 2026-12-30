// 正式使用的聲音：選了哪一版、每個名字對應哪一段合成。網頁和圓形螢幕（tools/make_screen_sounds.mjs）共用這一份。
//
// 名字：<角色>.<表情>（叫聲）、<角色>.step（落地）、<角色>.web0…（網頁招牌動作音）、<角色>.act0…（螢幕招牌動作音）、
//       <角色>.song（才藝表演）、<角色>.hum（互動時哼的第一句）、<角色>.calm（建立基準時唱的一段；都見 songs.js）、
//       sys.<事件>（系統音效，見 system.js；分級的加數字 sys.heart0–2、sys.send0–2，呼吸是 sys.in4000 這種「階段＋毫秒」）
import { VOICES, perform, moodLevel } from './voices.js';
import { SYSTEM, systemLayers } from './system.js';
import { songPcm, SONG_GAIN } from './songs.js';

// 2026-12-29 在試聽室選定的版本。之後要換：改這裡，重跑 tools/make_screen_sounds.mjs，再重新燒錄螢幕。
// voice：叫聲 A／B 和微調（pitch 半音、speed 倍率）；system：A 水晶、B 軟糖、O 第一版原音；timing：招牌動作的叫聲放在一開始或最高點
export const PICKS = {
  timing: 'start',
  voice: {
    beibei: { v: 'B' }, rabbit: { v: 'B', pitch: -4, speed: 0.9 }, axolotl: { v: 'A' }, dragon: { v: 'B' }, jelly: { v: 'A' },
    sprout: { v: 'B', pitch: -5, speed: 0.85 }, moth: { v: 'B', pitch: -5 }, ray: { v: 'B', pitch: -5 }, snail: { v: 'B', pitch: -6, speed: 0.7 },
  },
  system: {
    tap: 'A', on: 'B', off: 'A', change: 'A', link: 'O', unlink: 'B', send: 'A', done: 'A', set: 'A', fail: 'A', finger: 'A', begin: 'A', base: 'A',
    heart: 'A', invite: 'A', breath: 'A', calm: 'A', care: 'A', stretch: 'A', boot: 'A', eco: 'A',
  },
};
export const PET_IDS = Object.keys(VOICES);
export const CALLS = ['greet', 'curious', 'happy', 'protest', 'petted', 'cuddle', 'comfort', 'sleepy'];

/** @returns {{ layers: object[], gain: number, tune: { pitch?: number, speed?: number } }} */
export function soundOf(name) {
  const [who, what] = name.split('.');
  if (who === 'sys') {
    const [, key, n] = what.match(/^([a-z]+?)(\d*)$/i);
    if (key === 'in' || key === 'out') return { layers: systemLayers('breath', PICKS.system.breath, { phase: key, ms: +n }), gain: SYSTEM.breath.level, tune: {} };
    return { layers: systemLayers(key, PICKS.system[key], { step: +n || 0 }), gain: SYSTEM[key].level, tune: {} };
  }
  const v = VOICES[who];
  if (what === 'song') return { layers: () => songPcm(who), gain: SONG_GAIN, tune: {} };
  if (what === 'hum') return { layers: () => songPcm(who, 'hum'), gain: SONG_GAIN * 0.8, tune: {} };   // 互動時哼一句，比表演輕一點
  if (what === 'calm') return { layers: () => songPcm(who, 'calm'), gain: SONG_GAIN * 0.65, tune: {} }; // 建立基準時輕輕唱
  if (what === 'step') return { layers: v.step, gain: 1, tune: {} };
  const cue = what.match(/^(web|act)(\d+)$/);
  if (cue) { const d = cue[1] === 'web' ? v.action : v.screen, c = d.cues[cue[2]]; return { layers: c[2] || d.layers, gain: c[1] * 0.7, tune: {} }; }
  const { v: pick, ...tune } = PICKS.voice[who];
  return { layers: perform(v.call[pick].layers, what), gain: moodLevel(what), tune };
}
