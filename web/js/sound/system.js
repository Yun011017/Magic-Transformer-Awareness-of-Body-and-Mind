// 系統音效：操作、連線、量測、呼吸、關懷。九隻角色共用，換角色意思也不變；叫聲在 voices.js。
// 兩套材質 A 水晶／B 軟糖，走同樣的音高（往上＝完成、往下＝結束、低的兩聲＝沒成功、尾音上揚＝邀請）。
// 分類沿用第一版試聽室（sound-preview.html）；O 就是第一版原本的聲音，[分類, 第幾個] 對應 classic.js。
//
// notes：[[秒, 離 C5 幾個半音, 音量, 餘音秒數]…]；level 整體音量；extra 只加在那一套的點綴
const C5 = 523.25, hz = (n) => C5 * 2 ** (n / 12);

const bell = ([t, n, g = 1, dec = 0.16]) => [{ type: 'modal', t, m: [[hz(n), 1, dec], [hz(n) * 2.01, 0.22, dec * 0.6], [hz(n) * 3.9, 0.08, dec * 0.25]], g }];
const gummy = ([t, n, g = 1, dec = 0.16]) => [
  { type: 'tone', t, d: 0.1 + dec * 0.5, f: [[0, hz(n) * 0.62], [0.28, hz(n) * 1.05], [0.5, hz(n)], [1, hz(n)]], a: 0.006, g },
  { type: 'modal', t: t + 0.012, m: [[hz(n), 0.35, dec * 0.45], [hz(n) * 3, 0.07, 0.02]], g }];
const glitter = (t, d, g = 0.35) => ({ type: 'noise', t, d, f: [[0, 4200], [1, 7600]], q: 3, a: d * 0.3, r: d * 0.6, grain: 60, g });
const puff = (t, d, g = 0.4) => ({ type: 'noise', t, d, f: [[0, 700], [1, 1900]], q: 1, a: 0.02, r: d * 0.7, g });
const pop = (t, g = 0.7) => ({ type: 'tone', t, d: 0.05, f: [[0, 620], [1, 1700]], g });

export const SETS = { A: '水晶', B: '軟糖', O: '原版' };
export const GROUPS = { use: '操作', link: '連線與同步', body: '量測', care: '呼吸與關懷', power: '開機與省電' };

export const SYSTEM = {
  tap: { group: 'use', on: ['web'], name: '按鈕', when: '按下按鈕，很輕的一點', level: 0.4, notes: [[0, 12, 1, 0.05]], old: ['crystal', 0] },
  on: { group: 'use', on: ['web'], name: '開關打開', when: '兩個音往上', level: 0.5, notes: [[0, 7, 0.8, 0.06], [0.07, 12, 1, 0.09]] },
  off: { group: 'use', on: ['web'], name: '開關關閉', when: '同樣兩個音往下', level: 0.45, notes: [[0, 12, 0.8, 0.06], [0.07, 7, 1, 0.09]] },
  change: { group: 'use', on: ['web'], name: '換角色、換裝', when: '新角色出現的那一刻', level: 0.75, notes: [[0, 4, 0.5, 0.08], [0.06, 7, 0.6, 0.08], [0.12, 11, 0.7, 0.1], [0.18, 16, 1, 0.2]], extra: { A: [glitter(0.05, 0.5)], B: [puff(0, 0.24), pop(0.3)] }, old: ['magic', 0] },

  link: { group: 'link', on: ['web', 'screen'], name: '連上裝置', when: '狀態變成已連線', level: 0.7, notes: [[0, 7, 0.8, 0.1], [0.12, 14, 1, 0.2]], old: ['crystal', 1] },
  unlink: { group: 'link', on: ['web', 'screen'], name: '斷線', when: '連線掉了，輕輕往下', level: 0.6, notes: [[0, 9, 0.8, 0.1], [0.14, 2, 1, 0.18]] },
  send: { group: 'link', on: ['web'], name: '同步中', when: '傳到 25%、50%、75% 各一聲，越來越高', level: 0.35, steps: [0, 1, 2], notes: [[0, 7, 1, 0.06]] },
  done: { group: 'link', on: ['web', 'screen'], name: '同步完成，變身', when: '螢幕換上新造型', level: 0.9, notes: [[0, 0, 0.6, 0.12], [0.09, 4, 0.7, 0.12], [0.18, 7, 0.8, 0.14], [0.3, 12, 1, 0.3], [0.3, 16, 0.5, 0.3]], extra: { A: [glitter(0.28, 0.8)], B: [pop(0.28), puff(0.3, 0.3, 0.3)] }, old: ['magic', 2] },
  set: { group: 'link', on: ['web', 'screen'], name: '設定已套用', when: '收到新設定', level: 0.6, notes: [[0, 9, 0.8, 0.08], [0.09, 12, 1, 0.16]], old: ['crystal', 2] },
  fail: { group: 'link', on: ['web'], name: '沒有成功', when: '同步失敗。低低的兩聲，不刺耳', level: 0.65, notes: [[0, 3, 1, 0.09], [0.17, 0, 0.9, 0.16]] },

  finger: { group: 'body', on: ['web', 'screen'], name: '共鳴連結成功', when: '手指放上去', level: 0.7, notes: [[0, 4, 0.8, 0.14], [0.13, 11, 1, 0.26]] },
  begin: { group: 'body', on: ['web', 'screen'], name: '開始認識你', when: '開始建立基準，之後 10 秒安靜', level: 0.5, notes: [[0, 7, 1, 0.3]] },
  base: { group: 'body', on: ['web', 'screen'], name: '基準完成', when: '記住你的平靜狀態', level: 0.8, notes: [[0, 4, 0.7, 0.12], [0.11, 7, 0.8, 0.12], [0.22, 12, 1, 0.3]], extra: { A: [glitter(0.22, 0.5, 0.25)], B: [pop(0.2, 0.5)] }, old: ['crystal', 1] },
  heart: { group: 'body', on: ['screen'], name: '心跳', when: '每跳一下響一次，GSR 變化越大音越高。正式版預設關閉', level: 0.45, steps: [0, 1, 2], old: ['heart', 0] },

  invite: { group: 'care', on: ['screen'], name: '邀請深呼吸', when: '變化明顯持續 12 秒，尾音往上問', level: 0.6, notes: [[0, 4, 0.8, 0.16], [0.2, 2, 0.7, 0.14], [0.38, 9, 1, 0.3]] },
  breath: { group: 'care', on: ['screen'], name: '呼吸引導', when: '圓圈變大時漸漸升高，停住時安靜，縮小時漸漸降低', level: 0.5, old: ['breath', 0] },
  calm: { group: 'care', on: ['screen'], name: '深呼吸完成', when: '最後一次吐氣結束', level: 0.6, notes: [[0, 12, 0.7, 0.26], [0.2, 7, 0.8, 0.28], [0.42, 4, 1, 0.4]] },
  care: { group: 'care', on: ['screen'], name: '心跳偏快提醒', when: '偏快持續 15 秒。輕輕提醒，不像警報', level: 0.55, notes: [[0, 7, 0.8, 0.2], [0.26, 4, 1, 0.3]] },
  stretch: { group: 'care', on: ['screen'], name: '起來伸展', when: '每陪伴一段時間提醒一次', level: 0.65, notes: [[0, 0, 0.7, 0.1], [0.12, 7, 0.8, 0.1], [0.24, 4, 0.7, 0.1], [0.36, 12, 1, 0.26]] },

  boot: { group: 'power', on: ['screen'], name: '開機', when: '畫面亮起來', level: 0.8, notes: [[0, 0, 0.6, 0.2], [0.16, 7, 0.7, 0.22], [0.34, 14, 0.9, 0.3], [0.52, 16, 1, 0.4]], extra: { A: [glitter(0.3, 0.9, 0.3)], B: [pop(0.5, 0.5)] }, old: ['magic', 1] },
  eco: { group: 'power', on: ['screen'], name: '進入省電', when: '螢幕變暗前收一聲，之後全部安靜', level: 0.5, notes: [[0, 12, 0.8, 0.14], [0.14, 7, 0.8, 0.16], [0.3, 0, 1, 0.3]] },
};
export const versionsOf = (key) => ['A', 'B', ...(SYSTEM[key].old ? ['O'] : [])];

// 心跳：咚咚兩下。放在小喇叭放得出來的中頻，GSR 分三級往上（和感測器板原本的 C5／E5／G5 同樣走向）
function heartbeat(set, step) {
  const f = [330, 415, 494][step], beat = (t, k, g) => (set === 'A'
    ? { type: 'modal', t, m: [[f * k * 2, 1, 0.05], [f * k * 4.02, 0.16, 0.025]], g }
    : { type: 'tone', t, d: 0.12, f: [[0, f * k * 2.1], [0.4, f * k * 1.5], [1, f * k * 1.3]], a: 0.006, g });
  return [beat(0, 1, 1), beat(0.16, 0.84, 0.6)];
}
// 呼吸：長度跟著實際階段（ms），4-2-6 和 4-4-4-4 都適用。水晶是空氣聲帶一點泛音，軟糖是閉嘴哼
function breathing(set, phase, ms) {
  const d = ms / 1000, up = phase === 'in', a = d * (up ? 0.6 : 0.2), r = d * (up ? 0.3 : 0.75);
  const path = (lo, hi) => [[0, up ? lo : hi], [1, up ? hi : lo]];
  return set === 'A'
    ? [{ type: 'noise', t: 0, d, f: path(700, 1900), q: 1.4, a, r, g: 0.8 }, { type: 'voice', t: 0, d, f0: path(hz(-5), hz(0)), v: [[0, 'u'], [1, 'u']], a, r, tilt: 1.5, breath: 0.3, g: 0.35 }]
    : [{ type: 'voice', t: 0, d, f0: path(hz(-8), hz(-1)), v: [[0, 'm'], [0.5, up ? 'u' : 'o'], [1, 'm']], a, r, tilt: 1, breath: 0.25, vib: [4.5, 0.12], shift: 1.1, g: 1 }];
}

// 第一版的「連續指引」（classic.js 的 crystal 1）改寫成圖層，螢幕才能用；衰減時間照原本的包絡換算
const CLASSIC_GUIDE = [[0, 660, 1, 0.078], [0.17, 660 * 2 ** (4 / 12), 1, 0.078], [0.34, 990, 0.58, 0.073]].map(([t, f, g, dec], i) => ({ type: 'modal', t, m: i === 2 ? [[f, 1, dec], [f * 3, 0.11, dec]] : [[f, 1, dec]], g }));

/** @param {object} o { step 第幾級（心跳、同步中）, phase 'in'／'out', ms 呼吸階段長度 } */
export function systemLayers(key, set, { step = 0, phase = 'in', ms = 4000 } = {}) {
  if (key === 'link' && set === 'O') return CLASSIC_GUIDE;
  if (key === 'heart') return heartbeat(set, step);
  if (key === 'breath') return breathing(set, phase, ms);
  const s = SYSTEM[key], one = set === 'A' ? bell : gummy;
  return [...s.notes.flatMap(([t, n, g, dec]) => one([t, n + (s.steps ? [0, 2, 5][step] : 0), g, dec])), ...(s.extra?.[set] || [])];
}
