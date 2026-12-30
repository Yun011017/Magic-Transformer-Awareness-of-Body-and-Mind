// 唱跳展示的原創歌〈噗通噗通〉：旋律、和弦、歌詞、段落都在這裡。純資料和計算，瀏覽器和 Node 都能跑。
// 每隻角色沿用才藝表演的嗓音（sound/songs.js 的 voice），照歌詞的韻母換嘴型，所以聽起來像在唱這些字。
//
// 旋律寫法：「音名＋八度@第幾拍:幾拍」；歌詞寫法：「字拼音」，一個字配一個音。
import { SONGS } from '../sound/songs.js';

export const TITLE = '噗通噗通';
export const BPM = 124;
export const SEC = 60 / BPM;                       // 一拍幾秒
const KEY = 2, LIFT = 2;                           // 整首升幾個半音；最後一次副歌再升
export const ORDER = ['beibei', 'rabbit', 'axolotl', 'dragon', 'jelly', 'sprout', 'moth', 'ray', 'snail'];
const HIGH = ['jelly', 'moth'], LOW = ['dragon', 'ray']; // 合唱時唱高、低和聲，其他唱主旋律

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, SCALE = [0, 2, 4, 5, 7, 9, 11];
const midi = (s) => STEP[s[0]] + 12 * (+s.at(-1) + 1);
// C 大調裡往上或往下幾度
const third = (m, n) => { const o = Math.floor(m / 12), i = SCALE.indexOf(m % 12) + n; return 12 * (o + Math.floor(i / 7)) + SCALE[((i % 7) + 7) % 7]; };
const tune = (s) => s.split(' ').map((w) => { const [n, r] = w.split('@'), [at, d] = r.split(':'); return { m: midi(n), at: +at, d: +d }; });
const words = (s) => s.split(' ').map((w) => [w[0], w.slice(1)]);

// ---------- 副歌：四句，每句兩小節 ----------
const PU = [0, 0.5, 2, 2.5, 4, 4.5, 5, 5.5, 6], PD = [0.5, 1.2, 0.5, 1.2, 0.5, 0.5, 0.5, 0.5, 1.6];
const on = (notes, at = PU, d = PD) => tune(notes.split(' ').map((n, i) => `${n}@${at[i]}:${d[i]}`).join(' '));
const CHORUS = [
  { text: words('噗pu 通tong 噗pu 通tong 心xin 跳tiao 在zai 唱chang 歌ge'), notes: on('G4 C5 G4 C5 B4 C5 B4 A4 G4') },
  { text: words('搖yao 呀ya 搖yao 呀ya 煩fan 惱nao 變bian 泡pao 沫mo'), notes: on('A4 C5 A4 C5 C5 B4 A4 G4 A4') },
  { text: words('噗pu 通tong 噗pu 通tong 我wo 們men 一yi 起qi 跳tiao'), notes: on('G4 C5 G4 C5 D5 C5 B4 C5 D5') },
  { text: words('吸xi 氣qi 吐tu 氣qi 閃shan 閃shan 地de 發fa 光guang'), notes: on('A4 C5 C5 A4 B4 C5 D5 B4 C5', [0, 1, 2, 3, 4, 4.5, 5, 5.5, 6], [0.9, 0.9, 0.9, 0.9, 0.5, 0.5, 0.5, 0.5, 1.8]) },
];
const CHORUS_CHORDS = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G C'];

// ---------- 主歌：每句七個字＋三個字的口頭禪 ----------
const SEVEN = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 4.5, 5], SD = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 1.2];
const verse = (s) => on(s, SEVEN, SD);
const VERSE = [
  { notes: verse('E4 G4 G4 A4 G4 E4 G4 A4 B4 C5'), chords: ['C', 'Am'] },
  { notes: verse('F4 A4 A4 B4 A4 F4 A4 G4 A4 B4'), chords: ['F', 'G'] },
  { notes: verse('G4 G4 A4 G4 E4 D4 E4 A4 C5 A4'), chords: ['C', 'Am'] },
  { notes: verse('A4 A4 B4 C5 B4 A4 B4 D5 B4 D5'), chords: ['F', 'G'] },
  { notes: verse('F4 A4 C5 A4 F4 A4 C5 B4 C5 D5'), chords: ['F', 'G'] },
];
const OWN = {
  beibei: '貝bei 殼ke 打da 開kai 唱chang 首shou 歌ge 啵bo 啵bo 啵bo',
  rabbit: '月yue 亮liang 彎wan 彎wan 當dang 滑hua 梯ti 咻xiu 咻xiu 咻xiu',
  axolotl: '泡pao 泡pao 一yi 顆ke 接jie 一yi 顆ke 咕gu 嚕lu 嚕lu',
  dragon: '小xiao 小xiao 翅chi 膀bang 拍pai 一yi 拍pai 嘎ga 嗚wu 嗚wu',
  jelly: '星xing 星xing 掛gua 在zai 裙qun 襬bai 上shang 叮ding 鈴ling 鈴ling',
  sprout: '曬shai 曬shai 太tai 陽yang 長zhang 高gao 高gao 啾jiu 啾jiu 啾jiu',
  moth: '轉zhuan 個ge 圈quan 圈quan 灑sa 星xing 光guang 撲pu 撲pu 撲pu',
  ray: '星xing 河he 當dang 作zuo 溜liu 冰bing 場chang 嗚wu 嗚wu 嗚wu',
  snail: '慢man 慢man 走zou 也ye 趕gan 得de 上shang 嘿hei 嘿hei 嘿hei',
};
const SOLO = [
  '跟gen 著zhe 我wo 呀ya 動dong 一yi 動dong 左zuo 右you 左zuo',
  '不bu 用yong 怕pa 呀ya 放fang 輕qing 鬆song 深shen 呼hu 吸xi',
  '開kai 心xin 就jiu 要yao 跳tiao 起qi 來lai 一yi 二er 三san',
];
const BREAK_CHORDS = ['Am', 'F', 'C', 'G'];
const HOOK = [[84, 0, 0.5], [79, 0.5, 0.5], [81, 1, 0.5], [84, 1.5, 1], [83, 3, 0.5], [81, 3.5, 0.5]]; // 前奏和間奏的鈴聲，跟著和弦走

/** 拼音 → 起音種類＋嘴型。沒有真的子音，只有一點氣音和鼻音，像小動物學人唱歌 */
const FINAL = { a: 'a', o: 'o', e: 'oe', i: 'i', u: 'u', v: 'y', ai: 'ai', ei: 'ei', ao: 'au', ou: 'ou', an: 'an', en: 'en', ang: 'an', eng: 'on', ong: 'un', er: 'oe',
  ia: 'ia', ie: 'ie', iao: 'iau', iu: 'iou', ian: 'ien', in: 'in', iang: 'ian', ing: 'in', iong: 'yun', ua: 'ua', uo: 'uo', uai: 'uai', ui: 'uei', uan: 'uan', un: 'un', uang: 'uan', ve: 'ye', van: 'yan', vn: 'yn' };
export function mouth(py) {
  let s = py.replace(/^y([^iu])/, 'i$1').replace(/^yi/, 'i').replace(/^yu/, 'v').replace(/^wu/, 'u').replace(/^w/, 'u').replace(/^([jqx])u/, '$1v');
  s = s.replace(/^iou$/, 'iu').replace(/^uei$/, 'ui').replace(/^uen$/, 'un').replace(/^iong$/, 'iong');
  const [, c, f] = s.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs]?)(.+)$/), hiss = /^(zh|ch|sh|[fhjqxzcs])$/.test(c);
  const v = /^(zh|ch|sh|[rzcs])$/.test(c) && f === 'i' ? 'e' : FINAL[f];
  if (!v) throw new Error(`沒有這個韻母：${py}`);
  return { start: /[mnl]/.test(c) ? (c === 'm' ? 'm' : 'n') : hiss ? 'hiss' : c && c !== 'r' ? 'pop' : '', v };
}

/**
 * @param {string} who 'all' 全員，或一隻角色的 id（獨唱版）
 * @returns 一整首：段落、每句歌詞、每隻角色什麼時候唱哪個音、伴奏
 */
export function buildSong(who = 'all') {
  const all = who === 'all', cast = all ? ORDER : [who];
  const sections = [], lines = [], notes = [], band = [];
  let bar = 0;
  const add = (type, bars, extra = {}) => { const s = { type, bar, bars, from: bar * 4, to: (bar + bars) * 4, ...extra }; sections.push(s); bar += bars; return s; };
  const sing = (from, { text, notes: list }, singers, up, chorus) => {
    lines.push({ from, to: from + 8, who: singers.length === 1 ? singers[0] : 'all', chars: text.map(([c], i) => ({ c, at: from + list[i].at, d: list[i].d })) });
    for (const id of singers) list.forEach((n, i) => {
      const m = !chorus || singers.length === 1 ? n.m : HIGH.includes(id) ? third(n.m, 2) : LOW.includes(id) ? third(n.m, -5) : n.m;
      notes.push({ id, at: from + n.at, d: n.d, m: m + KEY + up, ...mouth(text[i][1]), g: singers.length === 1 ? 1 : HIGH.includes(id) || LOW.includes(id) ? 0.25 : 0.3 });
    });
  };
  const shout = (at, py, d = 0.45) => { for (const id of cast) notes.push({ id, at, d, m: (LOW.includes(id) && all ? 60 : 72) + KEY, ...mouth(py), g: all ? 0.36 : 0.8 }); };
  const chords = (from, list, style, up = 0) => list.forEach((c, i) => { const two = c.split(' '); two.forEach((n, k) => band.push({ kind: style, at: from + i * 4 + k * 2, beats: 4 / two.length, chord: n, up: up + KEY, bar: i, last: i === list.length - 1 && k === two.length - 1 })); });
  const chorus = (up, extra) => {
    const s = add('chorus', 8, extra);
    CHORUS.forEach((L, i) => sing(s.from + i * 8, L, cast, up, true));
    chords(s.from, CHORUS_CHORDS, 'chorus', up);
  };
  const solos = (list, first) => {
    const s = add('verse', list.length * 2, { singers: list.map((x) => x.id) });
    list.forEach(({ id, text }, i) => { const V = VERSE[first + i]; sing(s.from + i * 8, { text: words(text), notes: V.notes }, [id], 0); chords(s.from + i * 8, V.chords, 'verse'); });
  };

  const intro = add('intro', all ? 4 : 2);
  chords(intro.from, all ? ['C', 'G', 'F', 'G'] : ['F', 'G'], 'intro');
  shout(intro.to - 1, 'hei'); shout(intro.to - 0.5, 'hei', 0.4);
  if (all) {
    solos(ORDER.slice(0, 4).map((id) => ({ id, text: OWN[id] })), 0);
    chorus(0, { lead: 'dragon' });
    solos(ORDER.slice(4).map((id) => ({ id, text: OWN[id] })), 0);
    chorus(0, { lead: 'snail' });
  } else {
    solos([OWN[who], ...SOLO].map((text) => ({ id: who, text })), 0);
    chorus(0, { lead: who });
  }
  const brk = add('break', all ? 8 : 4, { trios: all ? [['beibei', 'jelly', 'dragon'], ['rabbit', 'moth', 'sprout'], ['axolotl', 'ray', 'snail']] : [[who]] });
  for (let i = 0; i < brk.bars; i += 4) chords(brk.from + i * 4, BREAK_CHORDS, 'break');
  for (let i = 1; i < brk.bars; i += 2) { shout(brk.from + i * 4 + 2, 'hei'); shout(brk.from + i * 4 + 3, 'hei'); }
  chorus(LIFT, { lead: all ? 'beibei' : who, final: true });
  const end = add('end', 2);
  chords(end.from, ['C'], 'end', LIFT);
  lines.push({ from: end.from, to: end.to, who: all ? 'all' : who, chars: [['噗', 0, 0.5], ['通', 0.5, 0.6], ['！', 1.4, 0.2]].map(([c, at, d]) => ({ c, at: end.from + at, d })) });
  for (const id of cast) [['pu', 0, 0.5, 67], ['tong', 0.5, 2.6, 72]].forEach(([py, at, d, m]) => notes.push({ id, at: end.from + at, d, m: (all && LOW.includes(id) ? m - 12 : HIGH.includes(id) && all ? m + 4 : m) + KEY + LIFT, ...mouth(py), g: all ? 0.42 : 0.9 }));

  notes.sort((a, b) => a.at - b.at);
  return { who, cast, sections, lines, notes, band, beats: bar * 4, seconds: bar * 4 * SEC, solo: !all };
}

// ---------- 嗓音：同一隻、同一個嘴型、差不多高的音共用一段 ----------
const SPAN = 4; // 每段負責幾個半音，播放時再微調音高
export function clipsOf(song) {
  const clips = new Map();
  for (const n of song.notes) {
    const base = Math.floor(n.m / SPAN) * SPAN + 1.5, key = `${n.id}|${base}|${n.start}|${n.v}`, rate = 2 ** ((n.m - base) / 12), d = (n.d * SEC + 0.08) * rate;
    n.clip = key; n.rate = rate;
    const c = clips.get(key) || { key, d: 0, id: n.id, base, start: n.start, v: n.v };
    c.d = Math.max(c.d, d);
    clips.set(key, c);
  }
  return [...clips.values()];
}
export function layersOf({ id, base, start, v, d }) {
  const { bell, chirp = 0.7, v: _, breath = 0.04, ...voice } = SONGS[id].voice, f = 440 * 2 ** ((base - 69) / 12), k = (s) => Math.min(0.5, s / d);
  const path = [...v], nasal = start === 'm' || start === 'n', from = nasal ? 0.07 : 0, to = Math.max(0.2, Math.min(0.75, 0.42 / d));
  // 第一個母音很快到位，最後的鼻音收尾才閉嘴
  const mouthPath = path.length === 1 ? [[k(from + 0.03), path[0]]] : path.map((x, i) => [k(from + 0.03) + (to - k(from + 0.03)) * (i / (path.length - 1)) ** (path.at(-1) === 'n' ? 0.7 : 1), x]);
  if (nasal) mouthPath.unshift([0, start]);
  if (mouthPath.at(-1)[0] < 1) mouthPath.push([1, path.at(-1)]);
  const u = k(0.05), layers = [{ type: 'voice', t: start === 'pop' ? 0.018 : start === 'hiss' ? 0.04 : 0, d, f0: [[0, f * 2 ** (-chirp / 12)], [u, f], [1, f]], amp: [[0, 0.9], [u, 1], [1, 0.75]], a: 0.014, r: 0.05, ...voice, breath: breath * 0.6, tilt: Math.min(voice.tilt, 0.95), v: mouthPath }];
  if (start === 'pop') layers.push({ type: 'noise', t: 0, d: 0.03, f: [[0, 1500], [1, 900]], q: 0.8, a: 0.002, r: 0.02, g: 0.45 });
  if (start === 'hiss') layers.push({ type: 'noise', t: 0, d: 0.075, f: [[0, 5200], [1, 3600]], q: 1.2, a: 0.02, r: 0.04, g: 0.22 });
  if (bell) layers.push({ type: 'modal', t: 0.02, g: bell * 0.6, m: [[f * 2, 1, 0.2], [f * 4.1, 0.2, 0.08]] });
  return layers;
}

// ---------- 伴奏：把和弦變成每一下鼓、貝斯、撥弦、鈴聲 ----------
const ROOT = { C: 0, G: 7, Am: 9, F: 5 };
export function bandEvents(song) {
  const out = [], hit = (inst, at, g = 1, m = 60, d = 0.3) => out.push({ inst, at, g, m, d });
  for (const b of song.band) {
    const root = ROOT[b.chord], tri = [0, b.chord.endsWith('m') ? 3 : 4, 7].map((x) => root + x), near = (m, lo) => { while (m < lo) m += 12; while (m >= lo + 12) m -= 12; return m + b.up; };
    const A = b.at, N = b.beats, breathe = b.kind === 'chorus' && b.bar === 6;       // 「吸氣吐氣」那一小節鼓停下來
    const pad = (g) => tri.forEach((x) => hit('pad', A, g, near(x, 55), N));
    if (b.kind === 'end') {
      tri.forEach((x) => { hit('pluck', A + 0.5, 0.9, near(x, 60)); hit('bell', A + 0.5, 0.5, near(x, 72)); hit('pad', A + 0.5, 0.5, near(x, 55), 4); });
      hit('kick', A); hit('kick', A + 0.5); hit('clap', A + 0.5); hit('crash', A + 0.5, 0.9); hit('bass', A, 1, near(root, 36), 0.4); hit('bass', A + 0.5, 1, near(root, 36), 2.5);
      continue;
    }
    for (let i = 0; i < N; i++) {
      const t = A + i, beat = i + (N === 2 && b.last ? 2 : 0);
      if (!breathe) {
        if (b.kind === 'chorus' || b.kind === 'break' || (b.kind === 'intro' && b.bar > 0) || beat % 2 === 0) hit('kick', t, b.kind === 'verse' ? 0.8 : 1);
        if (beat % 2 && b.kind !== 'intro') hit('clap', t, b.kind === 'verse' ? 0.6 : 0.85);
        hit('hat', t + 0.5, 0.5); if (b.kind !== 'verse') { hit('hat', t, 0.2); hit('hat', t + 0.75, 0.22); }
        if (b.kind === 'break') { hit('tom', t + (beat % 2 ? 0.75 : 0.5), 0.5, beat % 2 ? 57 : 50); }
      }
      if (b.kind === 'chorus' && !breathe) for (const h of [0, 0.5]) hit('bell', t + h, 0.2, near(tri[(i * 2 + (h ? 1 : 0)) % 3], 72));
      if (!breathe && b.kind !== 'intro') tri.forEach((x) => hit('pluck', t + 0.5, b.kind === 'verse' ? 0.36 : 0.42, near(x, 60)));
    }
    if (breathe) { pad(0.75); hit('bass', A, 0.8, near(root, 36), 3.6); hit('rise', A + 1, 0.5, 60, 3); [2, 2.5, 3, 3.25, 3.5, 3.75].forEach((x, i) => hit('clap', A + x, 0.25 + i * 0.08)); }
    else {
      if (b.kind !== 'verse') pad(0.4);
      for (const [x, d] of b.kind === 'verse' ? [[0, 0.8], [1.5, 0.4], [2, 0.8], [3.5, 0.4]] : [[0, 0.45], [0.75, 0.3], [1.5, 0.45], [2, 0.45], [2.75, 0.3], [3.5, 0.45]]) if (x < N && !(b.kind === 'intro' && !b.bar)) hit('bass', A + x, 0.9, near(root, 36) + (x % 1 === 0.75 ? 12 : 0), d);
    }
    if (b.kind === 'intro' || b.kind === 'break') for (const [m, x, d] of HOOK) if (x < N) hit('bell', A + x, 0.62, m - 12 + b.up, d);
    if (b.kind === 'chorus' && b.bar === 0) hit('crash', A, 0.7);
    if (b.last && b.kind === 'verse' && b.bar === 1) [3, 3.25, 3.5, 3.75].forEach((x, i) => hit('tom', A + x, 0.3 + i * 0.05, 60 - i * 3));
  }
  return out.sort((a, b) => a.at - b.at);
}
