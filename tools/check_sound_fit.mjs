#!/usr/bin/env node
// 檢查圓形螢幕九隻角色的聲音和動作長度：每個聲音都要在動作結束前播完（最多晚 0.1 秒，那時只剩很輕的尾音）。
// 改了聲音（重跑 make_screen_sounds.mjs）或動作（重跑 screen_sim/packs.js）之後執行：node tools/check_sound_fit.mjs
import { readFileSync } from 'node:fs';
const read = (p, e) => readFileSync(new URL(`../${p}`, import.meta.url), e);
const h = read('firmware/amoled_beibei/pet_sound_data.h', 'utf8'), web = read('web/js/pets/live_moves.js', 'utf8');
const RATE = +h.match(/SOUND_RATE\s+(\d+)/)[1];
const ms = [...h.match(/SOUND_CLIPS\[\][^=]*=\s*\{([\s\S]*?)\n\};/)[1].matchAll(/\{([^}]*)\}/g)].map((m) => m[1].split(',').map(Number)).map((v) => (v[1] * 1000) / RATE);
const pets = [...h.match(/PET_SOUNDS\[\] = \{([\s\S]*?)\n\};/)[1].matchAll(/\{(\d+), (\d+), (\d+), \{([^}]*)\}, (\d+), (\d+), \{([^}]*)\}\}/g)].map((m) => ({ first: +m[1], act: +m[2], at: m[4].split(',').map(parseFloat), web: +m[5], webAt: m[7].split(',').map(parseFloat) }));
const IDS = ['beibei', 'rabbit', 'axolotl', 'dragon', 'jelly', 'sprout', 'moth', 'ray', 'snail'], CALL = { curious: 1, happy: 2, protest: 3, petted: 4, cuddle: 5 };
const clipMs = (file, i) => read(`web/screen/${file}.bin`).readUInt16LE(48 + i * 5 + 2);
const LONG = web.match(/LONG = \[([^\]]*)\]/)[1], POUT = +web.match(/POUT_MS = (\d+)/)[1];
const songs = [...h.matchAll(/"♪ [^"]*", "[^"]*", \d+, (\d+), \d+, (\d+), \d+\}/g)], hums = songs.map((m) => +m[1]), calms = songs.map((m) => +m[2]);
let bad = 0, n = 0;
IDS.forEach((id, i) => {
  const p = pets[i], act = clipMs(id, 14), show = clipMs(`${id}-show`, 0), call = (c) => ms[p.first + CALL[c]];
  const coy = Math.ceil(call('cuddle') / 1904) * 1904, pout = Math.max(1200, call('protest') + 500);
  const test = (name, end, len) => { n++; const late = end - len; if (late > 100) { bad++; console.log(`✗ ${id} ${name}：聲音到 ${Math.round(end)} ms，動作只有 ${Math.round(len)} ms`); } };
  p.at.forEach((k, j) => test(`螢幕招牌動作音 ${j}`, k * act + ms[p.act + j], act));
  p.webAt.forEach((k, j) => test(`招牌表演音 ${j}`, k * show + ms[p.web + j], show));
  test('被點', call('happy'), 1300);
  test('撒嬌（螢幕）', call('cuddle'), coy);
  test('撒嬌（網頁）', call('cuddle'), 1904 * (LONG.includes(id) ? 2 : 1));
  test('抗議（螢幕）', call('protest'), pout);
  test('抗議（網頁）', call('protest'), POUT);
  test('湊近', call('curious') + 400, 3000);
  test('轉身', call('curious'), clipMs(`${id}-show`, 1));
  if (!(hums[i] >= 1500 && hums[i] <= 5000)) { bad++; console.log(`✗ ${id} 哼的一句 ${hums[i]} ms`); }
  if (!(calms[i] >= 8000 && calms[i] <= 9300)) { bad++; console.log(`✗ ${id} 建立基準唱的 ${calms[i]} ms，要在 10 秒內唱完`); }
  console.log(`${id}：哼歌 ${hums[i]}、建立基準 ${calms[i]}、招牌動作 ${act}、招牌表演 ${show}、撒嬌 ${coy}（叫聲 ${Math.round(call('cuddle'))}）、抗議 ${Math.round(pout)}（叫聲 ${Math.round(call('protest'))}）`);
});
console.log(bad ? `${bad} 個超出` : `${n} 項都在動作裡播完`);
process.exit(bad ? 1 : 0);
