// 圓形螢幕的設定：預設值、選項、檢查與同步訊息
// 欄位名稱和數值範圍要和 firmware/amoled_beibei/amoled_beibei.ino 的 parseSettings() 一致
import { SCREEN_GLYPHS } from './screen_glyphs.js';

export const SETTINGS_VERSION = 1;
const STORE_KEY = 'screenSettings';
const SYNC_KEY = 'screenLastSync';
export const ECO_BRIGHT = 30;   // 省電模式的亮度上限（%）

// 角色、背景（下面的 BACKGROUNDS）：只影響螢幕內建的貝貝。設定頁不再提供選項（改在主畫面搭配），
// 但欄位照舊送出目前存著的值，套用設定時才不會把螢幕原本的樣子改掉
// 角色：之後加新角色時在這裡加一項（韌體 CHARACTER_KEYS 也要加）
export const CHARACTERS = { beibei: '貝貝' };

// 配色：平穩、有變化、變化明顯（和韌體 PALETTES 相同）
export const PALETTES = {
  classic: { name: '經典', colors: ['#6fe3d4', '#ff8fc8', '#b58bff'] },
  ocean: { name: '海洋', colors: ['#6fd3ff', '#4f8bff', '#7a5cff'] },
  sunset: { name: '夕陽', colors: ['#ffd36f', '#ff9f6f', '#ff6f8f'] },
  mono: { name: '單色', colors: ['#e8e8f0', '#b8b8d0', '#9090b8'] },
};

// 背景：平穩底色、變化明顯底色、地面（和韌體 BACKGROUNDS 相同）
export const BACKGROUNDS = {
  stars: { name: '星空', colors: ['#141a33', '#2b1640', '#251d47'] },
  ocean: { name: '海底', colors: ['#082236', '#161d4a', '#123040'] },
  gradient: { name: '漸層', colors: ['#1a1638', '#30143a', '#221a40'] },
  black: { name: '純黑省電', colors: ['#000000', '#000000', '#000000'] },
};

// 深呼吸節奏（毫秒）：吸氣、停住、吐氣、停住
export const BREATHS = {
  426: { name: '4-2-6（吸 4、停 2、吐 6 秒）', ms: [4000, 2000, 6000, 0] },
  4444: { name: '4-4-4-4 方塊呼吸', ms: [4000, 4000, 4000, 4000] },
};

// BOOT 鍵可以選的功能（和韌體 BTN_KEYS 相同）
export const BUTTONS = {
  none: '不做任何事',
  sound: '聲音開關',
  vol: '調音量（20% → 100% 循環）',
  bright: '調亮度（25% → 100% 循環）',
  breath: '開始／停止深呼吸引導',
  base: '重新建立基準（沒連感測器時切換模擬數值）',
  eco: '省電模式開關',
  health: '健康紀錄（今天 → 本週 → 本月）',
  show: '角色才藝表演（再按一次停止）',
};

// 預設值和 firmware/amoled_beibei/config.h 相同
export const DEFAULTS = {
  character: 'beibei',
  palette: 'classic',
  bg: 'stars',
  careBreath: true,
  careBpm: true,
  careStretch: true,
  careIdle: true,
  stretchMin: 10,
  bpmHigh: 100,
  breath: '426',
  rounds: 3,
  bright: 78,
  flip: true,
  dim: true,
  sound: true,
  vol: 60,
  sndPet: true,
  sndSys: true,
  sndHeart: false,
  eco: false,   // 省電模式：1.2 版以前的螢幕程式會忽略這一欄
  btnTap: 'sound',    // BOOT 鍵：短按、按兩下、長按（1.6 版以前的螢幕會忽略）
  btnDbl: 'breath',
  btnHold: 'base',
  nick: '',
};

const RANGES = { stretchMin: [1, 120], bpmHigh: [60, 180], rounds: [1, 10], bright: [5, 100], vol: [0, 100] };
const CHOICES = { character: CHARACTERS, palette: PALETTES, bg: BACKGROUNDS, breath: BREATHS, btnTap: BUTTONS, btnDbl: BUTTONS, btnHold: BUTTONS };
export const NICK_MAX = 8;

// 暱稱裡螢幕字型沒有的字（英數與常用標點螢幕都有）
export function missingGlyphs(nick) {
  const out = [];
  for (const ch of nick) {
    if (ch.codePointAt(0) < 0x80) continue;
    if (!SCREEN_GLYPHS.includes(ch) && !out.includes(ch)) out.push(ch);
  }
  return out;
}

// 整理設定：缺的欄位補預設值、數值夾到範圍內
export function normalize(s) {
  const o = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    const v = s?.[k];
    if (v === undefined || v === null) continue;
    if (CHOICES[k]) { if (String(v) in CHOICES[k]) o[k] = String(v); }
    else if (typeof DEFAULTS[k] === 'boolean') o[k] = !!v;
    else if (RANGES[k]) {
      const n = Math.round(Number(v));
      if (Number.isFinite(n)) o[k] = Math.min(RANGES[k][1], Math.max(RANGES[k][0], n));
    } else if (k === 'nick') o.nick = String(v).trim().replace(/["\\]/g, '').slice(0, 20);
  }
  return o;
}

// 檢查設定，回傳要給使用者看的問題（空陣列 = 沒問題）
export function validate(s) {
  const errs = [];
  if ([...s.nick].length > NICK_MAX) errs.push(`暱稱最多 ${NICK_MAX} 個字`);
  const miss = missingGlyphs(s.nick);
  if (miss.length) errs.push(`螢幕沒有這些字：${miss.join('、')}，換個寫法或先清空暱稱`);
  return errs;
}

// 送給感測器板的訊息（扁平 JSON，螢幕不需要完整的 JSON 解析器）
export function toMessage(s, rev) {
  return { cmd: 'settings', v: SETTINGS_VERSION, rev, ...normalize(s) };
}

export function loadSettings() {
  try { return normalize(JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) { localStorage.setItem(STORE_KEY, JSON.stringify(s)); }

export function loadLastSync() {
  try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch { return null; }
}
export function saveLastSync(info) { localStorage.setItem(SYNC_KEY, JSON.stringify(info)); }
