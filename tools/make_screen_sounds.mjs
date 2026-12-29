#!/usr/bin/env node
// 把 web/js/sound/ 的聲音算好，存成圓形螢幕用的 firmware/amoled_beibei/pet_sound_data.h（16 kHz、IMA ADPCM 4-bit）。
// 換了聲音版本（bank.js 的 PICKS）或改了聲音定義之後要重跑，再重新編譯燒錄：
//   node tools/make_screen_sounds.mjs            加 --wav 資料夾 可以把解壓縮後的聲音存成 WAV 檢查
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url), use = (p) => import(new URL(`web/js/sound/${p}`, root).href);
const { soundOf, PET_IDS } = await use('bank.js');
const { VOICES } = await use('voices.js');
const { render, RATE } = await use('synth.js');
const { SONGS, scoreOf, humOf, calmOf, SONG_GAIN, SONG_RELEASE } = await use('songs.js');
const OUT = 16000;

const CALLS = ['greet', 'curious', 'happy', 'protest', 'petted', 'cuddle', 'comfort'];   // 和 pet_sound.h 的順序一致
const SYS = ['link', 'unlink', 'done', 'set', 'finger', 'begin', 'base', 'heart0', 'heart1', 'heart2', 'invite', 'in4000', 'out6000', 'out4000', 'calm', 'care', 'stretch', 'boot', 'eco'];

// 32 kHz → 16 kHz，並切掉小喇叭放不出來、只會讓它抖動的低音
function resample(x) {
  const taps = 63, h = [];
  for (let i = 0; i < taps; i++) { const n = i - 31, w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / 62) + 0.08 * Math.cos(4 * Math.PI * i / 62); h.push(w * (n ? Math.sin(Math.PI * n * 0.46) / (Math.PI * n) : 0.46)); }
  const y = new Float32Array(Math.ceil(x.length / 2));
  for (let i = 0; i < y.length; i++) { let s = 0; for (let k = 0; k < taps; k++) s += h[k] * (x[i * 2 + k - 31] || 0); y[i] = s; }
  const k = 1 - Math.exp(-2 * Math.PI * 200 / OUT);
  let lp = 0;
  for (let i = 0; i < y.length; i++) { lp += (y[i] - lp) * k; y[i] -= lp; }
  return y;
}
const trim = (x) => { let n = x.length; while (n > 1 && Math.abs(x[n - 1]) < 0.0015) n--; return x.subarray(0, n); };

// ---------- IMA ADPCM ----------
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
const STEP = [];
[7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767].forEach((v, i) => { STEP[i] = v; });
function encode(x) {
  const codes = [], back = new Float32Array(x.length);
  let p = 0, i = 0;
  for (let n = 0; n < x.length; n++) {
    const s = STEP[i];
    let d = Math.round(Math.max(-1, Math.min(1, x[n])) * 32767) - p, c = 0, v = s >> 3;
    if (d < 0) { c = 8; d = -d; }
    if (d >= s) { c |= 4; d -= s; v += s; }
    if (d >= s >> 1) { c |= 2; d -= s >> 1; v += s >> 1; }
    if (d >= s >> 2) { c |= 1; v += s >> 2; }
    p = Math.max(-32768, Math.min(32767, c & 8 ? p - v : p + v));
    i = Math.max(0, Math.min(88, i + IDX[c & 7]));
    codes.push(c); back[n] = p / 32768;
  }
  return { codes, back };
}

// ---------- 組合 ----------
const names = [], cues = [];
for (const id of PET_IDS) {
  for (const c of [...CALLS, 'step']) names.push(`${id}.${c}`);
  cues.push({ at: names.length, list: VOICES[id].screen.cues.map(([k]) => k) });
  VOICES[id].screen.cues.forEach((_, i) => names.push(`${id}.act${i}`));
  Object.assign(cues.at(-1), { webAt: names.length, web: VOICES[id].action.cues.map(([k]) => k) });   // 網頁那套招牌表演，螢幕也會演
  VOICES[id].action.cues.forEach((_, i) => names.push(`${id}.web${i}`));
}
const sysAt = names.length;
names.push(...SYS.map((s) => `sys.${s}`));

const data = [], clips = [], pack = (codes) => {
  const at = data.length;
  while (codes.length % 8) codes.push(0);
  for (let i = 0; i < codes.length; i += 8) data.push(codes.slice(i, i + 8).reduce((w, c, k) => w + c * 16 ** k, 0));
  return at;
}, wav = process.argv.indexOf('--wav');
let worst = 99, seconds = 0;
for (const name of names) {
  const { layers, gain, tune } = soundOf(name), x = trim(resample(render(layers, tune))), { codes, back } = encode(x);
  let e = 0, s = 0;
  x.forEach((v, i) => { s += v * v; e += (v - back[i]) ** 2; });
  worst = Math.min(worst, 10 * Math.log10(s / e)); seconds += x.length / OUT;
  clips.push({ at: pack(codes), n: x.length, gain: Math.round(gain * 255) });
  if (wav > 0) {
    const dir = process.argv[wav + 1], b = Buffer.alloc(44 + back.length * 2);
    mkdirSync(dir, { recursive: true });
    b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(OUT, 24); b.writeUInt32LE(OUT * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(back.length * 2, 40);
    back.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767 * gain), 44 + i * 2));
    writeFileSync(`${dir}/${name}.wav`, b);
  }
}
// 才藝表演：每隻存幾個單音和一份譜，螢幕自己照譜變調、疊起來（和網頁 songs.js 的 mixSong 同一套）
const before = data.length, songClips = [], songNotes = [], songs = [];
for (const id of PET_IDS) {
  const s = SONGS[id], score = scoreOf(id), hum = humOf(id), calm = calmOf(id), base = songClips.length, first = songNotes.length, [rushAt, rush] = s.rush || [999, s.bpm];
  for (const c of score.clips) { const x = trim(resample(render(c.layers))); seconds += x.length / OUT; songClips.push({ at: pack(encode(x).codes), n: x.length }); }
  for (const n of score.notes) songNotes.push([Math.round(n.t * 1000), Math.round(n.d * 1000), Math.round(n.rate * 4096), base + n.clip, Math.round(n.g * SONG_GAIN * 255)]);
  songs.push(`  {${first}, ${score.notes.length}, ${Math.round(score.seconds * 1000)}, ${s.bpm}, ${rushAt}, ${rush}, ${Math.round(s.dance.sway * 100)}, ${Math.round(s.dance.hop * 100)}, ${s.dance.every}, "${id}.song", "♪ ${s.title}", "${s.say}", ${hum.notes.length}, ${Math.round(hum.seconds * 1000)}, ${calm.notes.length}, ${Math.round(calm.seconds * 1000)}, ${calm.bpm}},`);
}
const songKB = ((data.length - before) * 4 + songNotes.length * 8) / 1024;
const most = Math.max(...cues.flatMap((c) => [c.list.length, c.web.length]));
const rows = []; for (let i = 0; i < data.length; i += 16) rows.push('  ' + data.slice(i, i + 16).map((w) => '0x' + w.toString(16)).join(',') + ',');
const h = `#pragma once
// 自動產生，不要直接改：來源是 web/js/sound/，用 node tools/make_screen_sounds.mjs 重新產生
// ${names.length} 段聲音，共 ${seconds.toFixed(1)} 秒，${(data.length * 4 / 1024).toFixed(0)} KB（16 kHz 單聲道，IMA ADPCM，每個字 8 個取樣，低位在前）
#define SOUND_RATE ${OUT}
#define SYS_FIRST ${sysAt}
struct SoundClip { uint32_t at, n; uint8_t gain; const char *name; };
const SoundClip SOUND_CLIPS[] = {
${clips.map((c, i) => `  {${c.at}, ${c.n}, ${c.gain}, "${names[i]}"},`).join('\n')}
};
// 每隻角色：第一段的編號（後面依序是 ${CALLS.join('、')}、落地），招牌動作音的編號、數量，和發聲的進度（0～1）；web 是網頁那套招牌表演
struct PetSounds { uint16_t first, act; uint8_t cues; float at[${most}]; uint16_t web; uint8_t webCues; float webAt[${most}]; };
const PetSounds PET_SOUNDS[] = {
${cues.map((c) => `  {${c.at - 8}, ${c.at}, ${c.list.length}, {${c.list.map((v) => v + 'f').join(', ')}}, ${c.webAt}, ${c.web.length}, {${c.web.map((v) => v + 'f').join(', ')}}},`).join('\n').replace(/([{, ])(\d+)f/g, '$1$2.0f')}
};
// 才藝表演：rushAt 拍之後改成每分鐘 rush 拍；sway、hop 是百分比，every 幾拍左右搖一個來回；humN、humMs 是互動時哼的第一句有幾個音、多長；calm 開頭的是建立基準時唱的一段和速度
struct PetSong { uint16_t first, n, ms, bpm, rushAt, rush, sway, hop; uint8_t every; const char *name, *title, *say; uint16_t humN, humMs, calmN, calmMs, calmBpm; };
const PetSong PET_SONGS[] = {
${songs.join('\n')}
};
#ifdef ARDUINO_ARCH_ESP32   // 網頁預覽只需要名字，不用整包聲音
#define SONG_RELEASE_MS ${Math.round(SONG_RELEASE * 1000)}
struct SongClip { uint32_t at, n; };
const SongClip SONG_CLIPS[] = {
${songClips.map((c) => `  {${c.at}, ${c.n}},`).join('\n')}
};
struct SongNote { uint16_t ms, len, rate; uint8_t clip, gain; };   // rate 4096 = 原速
const SongNote SONG_NOTES[] = {
${songNotes.map((n) => `  {${n.join(',')}},`).reduce((r, s, i) => r + (i % 8 ? '' : '\n') + s, '').slice(1)}
};
const uint32_t SOUND_DATA[] = {
${rows.join('\n')}
};
#endif
`;
writeFileSync(fileURLToPath(new URL('firmware/amoled_beibei/pet_sound_data.h', root)), h);
console.log(`才藝表演 ${songKB.toFixed(0)} KB；${names.length} 段、${seconds.toFixed(1)} 秒、${(data.length * 4 / 1024).toFixed(0)} KB，壓縮後最差訊噪比 ${worst.toFixed(1)} dB`);
