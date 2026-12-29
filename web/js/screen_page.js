// 圓形螢幕動作預覽（screen.html）：跑螢幕那份程式（screen_sim.js），看九隻角色的動作、觸碰反應和各種場景。
// 角色素材（screen/*.bin）和「同步到變身器螢幕」傳的是同一種，事先拍好，打開才不用等。
// 改了螢幕韌體要重跑 tools/screen_sim/build.sh；改了角色、配件或 screen_moves.js 要重跑 tools/screen_sim/packs.js。
import { localSec } from './health_log.js';

const $ = (id) => document.getElementById(id);
const SCR = 466, MID = SCR / 2;
// 每隻角色：原地歪頭時的樣子、招牌動作
const PETS = [
  { id: 'beibei', name: '貝貝', tilt: '臉歪一點，上殼多打開一些', act: '縮進殼裡，偷看一下，再彈出來' },
  { id: 'rabbit', name: '月眠兔', tilt: '靠近的耳朵先豎起，另一耳慢半拍', act: '蹲一下再連跳兩下' },
  { id: 'axolotl', name: '泡泡螈', tilt: '靠近那側的外鰓先動', act: '鼓起臉頰，吐一顆會破的泡泡' },
  { id: 'dragon', name: '晶角龍', tilt: '角跟著頭歪，尾巴往反方向', act: '短促拍翅，角尖閃火花' },
  { id: 'jelly', name: '星鈴水母', tilt: '傘面微斜，觸手慢慢跟上', act: '往上游一段，柔和落回' },
  { id: 'sprout', name: '芽芽靈', tilt: '頂芽先站直，葉片最後才彎', act: '開一朵小花再收起' },
  { id: 'moth', name: '夢織蛾', tilt: '一根觸角先抬，翅膀停半拍', act: '展翅一次，抖落星粉' },
  { id: 'ray', name: '浮光魟', tilt: '眼睛先看，雙鰭一高一低', act: '沿短弧線游出去再回來' },
  { id: 'snail', name: '晶殼蝸', tilt: '一根觸角變長、一根變短，殼不動', act: '縮回殼裡，觸角先出來，臉再出來' },
];

// ---------- 動作（編號是 appearance.h 的 PetClip） ----------
const CLIP = { curious: 5, coy: 9, listenL: 10, listenR: 12, act: 14 };
const LISTEN = '眼睛先看過去，頭跟著歪，停住聽你說，再慢慢回正。';
const MOVES = [
  ['左歪頭', () => play(CLIP.listenL), LISTEN],
  ['右歪頭', () => play(CLIP.listenR), LISTEN],
  ['歪頭湊近', () => play(CLIP.curious), '睜大眼睛，左右歪著靠近你。'],
  ['招牌動作', () => play(CLIP.act), () => `${pet.act}。`],
  ['撒嬌', () => play(CLIP.coy), '身體微微轉動。摸完也會出現。'],
  ['才藝表演', () => { sims.forEach((s) => s._sim_move(-1)); sims[0]._sim_move(100); }, '唱自己的歌、跟著節拍跳舞。真的螢幕把 BOOT 鍵設成「角色才藝表演」就能按。'],
  ['示範：撫摸', () => gesture((k) => [MID + Math.sin(k * 26) * 34, 235], 1.9), '瞇眼、往手指蹭、偶爾冒愛心，放開後撒嬌。'],
  ['示範：甩出去', () => gesture((k) => [205 + k * 200, 255 - k * 60], 0.24), '碰到圓框會壓扁一點，彈回來，再回到原位。'],
  ['恢復待機', () => sims.forEach((s) => s._sim_move(-1)), '眼睛看著你，安靜呼吸。'],
];

// ---------- 場景：快轉到那個時候 ----------
const STRETCH_MIN = 10;
const SCENES = [
  ['沒接感測器', (s) => { s.board = 0; skip(s, 3); }],
  ['1 等待手指', (s) => { fresh(s); s.finger = 0; skip(s, 4); }],
  ['2 連結成功', (s) => { fresh(s); skip(s, 1.6); }],
  ['3 建立基準', (s) => { fresh(s); skip(s, 5.5); }],
  ['4 基準完成', (s) => { fresh(s); skip(s, 14.6); }],
  ['5 平穩', (s) => calm(s)],
  ['6 有變化', (s) => { calm(s); s.gsr = 0.07; s.bpm = 82; skip(s, 1.5); }],
  ['7 變化明顯', (s) => { calm(s); s.gsr = 0.18; s.bpm = 92; skip(s, 1.5); }],
  ['8 恢復平穩', (s) => { calm(s); s.gsr = 0.18; skip(s, 2); s.gsr = 0; skip(s, 1); }],
  ['9 每次心跳', (s) => { calm(s); s.bpm = 84; skip(s, 1); }],
  ['10 心率偏快', (s) => { calm(s); s.bpm = 114; skip(s, 20); }],
  ['11 邀請深呼吸', (s) => { calm(s); s.gsr = 0.18; skip(s, 13); }],
  ['12 深呼吸引導', (s) => { calm(s); s.gsr = 0.18; skip(s, 13); tap(s); s.gsr = 0; }],
  // 收到設定時，伸展提醒會重新計時；快轉到時間剛到
  ['13 伸展提醒', (s) => { sendSettings(s); const from = s.time; calm(s); skip(s, STRETCH_MIN * 60 + 0.5 - (s.time - from) / 1000); }],
  ['14 點角色', (s) => { calm(s); tap(s); }],
  ['15 長按重新認識', (s) => { calm(s); s._sim_touch(MID, 260, 1); skip(s, 1.7); s._sim_touch(MID, 260, 0); skip(s, 0.1); }],
  ['健康紀錄：今天', (s) => health(s, 1)],
  ['健康紀錄：本週', (s) => health(s, 2)],
  ['健康紀錄：本月', (s) => health(s, 3)],
];
const HEALTH = SCENES.length - 3;   // 健康紀錄從第幾個場景開始
// 健康紀錄用示範資料；真的螢幕由網頁對時後，顯示自己記下來的
function health(s, page) {
  s.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'clock', now: localSec(), demo: true })]);
  calm(s);
  s._sim_page(page);
}

const sims = [], packs = new Map();
let pet = PETS[0], wear = true, eco = false, pair = true, slow = false, busy = true, rev = 0, demo = null, job = 0;

// ---------- 模擬的感測器板 ----------
function step(s, ms) {
  s.time += ms;
  s._sim_board(s.board);
  if (s.board) {
    if (s.finger) { s.phase += (s.bpm / 60000) * ms; if (s.phase >= 1) { s.phase -= 1; s.beats++; } }
    s.wait += ms;
    if (s.wait >= 40) { s.wait = 0; s._sim_frame(0.8 + s.gsr + (Math.random() - 0.5) * 0.004, s.finger ? s.bpm + Math.random() * 1.5 : 0, s.beats); }
  }
  s._sim_step(ms);
}
function skip(s, sec) { s._sim_skip(1); for (let i = 0; i < sec * 50; i++) step(s, 20); s._sim_skip(0); }
function fresh(s) { s._sim_page(0); s.board = 0; skip(s, 3.2); Object.assign(s, { board: 1, finger: 1, bpm: 70, gsr: 0 }); }   // 剛接上感測器、剛放手指
function calm(s) { fresh(s); skip(s, 19); }                                                                     // 建立好基準、訊號平穩
function tap(s) { s._sim_touch(MID, 260, 1); skip(s, 0.08); s._sim_touch(MID, 260, 0); skip(s, 0.06); }
function sendSettings(s) {
  s.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'settings', rev: ++rev, flip: false, bright: 78, stretchMin: STRETCH_MIN, eco })]);
  skip(s, 3.2);              // 跳過「收到新的設定囉」
}

// 右邊固定播歪頭湊近，和左邊比較
function play(clip) { sims[0]._sim_move(clip); if (pair) sims[1]._sim_move(CLIP.curious); }
function gesture(path, sec) { demo = { path, sec, k: 0 }; }

// ---------- 角色素材 ----------
const PACKS = 1;             // 素材重拍後加一，瀏覽器才不會拿到暫存的舊檔
async function packOf(id) {
  if (!packs.has(id)) {
    const r = await fetch(`screen/${id}.bin?v=${PACKS}`);
    if (!r.ok) throw new Error(`screen/${id}.bin ${r.status}`);
    packs.set(id, new Uint8Array(await r.arrayBuffer()));
  }
  return packs.get(id);
}
function load(s, pack) {
  const p = s._malloc(pack.length);
  s.HEAPU8.set(pack, p);
  const ok = s._sim_load(p, pack.length);
  s._free(p);
  if (!ok) throw new Error('這套素材在螢幕上打不開');
  skip(s, 4);                // 跳過換裝的歡呼
}
async function change() {
  const mine = ++job;
  busy = true; demo = null; show();
  $('state').textContent = '';
  $('load').hidden = false; $('load').textContent = '換裝中…';
  try {
    const pack = await packOf(wear ? pet.id : `${pet.id}-bare`);
    if (mine !== job) return;
    for (const s of sims) load(s, pack);
    $('load').hidden = true; busy = false;
  } catch (err) {
    console.error(err);
    if (mine === job) $('load').textContent = '角色載入失敗，請重新整理再試';
  }
}

// ---------- 畫面 ----------
const views = ['a', 'b'].map((id) => $(id));
const pens = views.map((c) => c.getContext('2d'));
function paint(i) {
  const s = sims[i], b = s._sim_bright() / 255;
  pens[i].putImageData(new ImageData(new Uint8ClampedArray(s.HEAPU8.buffer, s._sim_rgba(), SCR * SCR * 4), SCR), 0, 0);
  views[i].style.filter = `brightness(${b ? 0.35 + 0.65 * Math.min(1, b / 0.78) : 0})`;
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(60, now - last);
  if (real < 24) return;                         // 約 30 FPS，接近真的螢幕
  last = now;
  if (busy) return;
  const ms = Math.max(1, Math.round(real * (slow ? 0.3 : 1)));
  if (demo) {
    demo.k = Math.min(1, demo.k + ms / 1000 / demo.sec);
    const [x, y] = demo.path(demo.k);
    sims[0]._sim_touch(Math.round(x), Math.round(y), demo.k < 1 ? 1 : 0);
    if (demo.k >= 1) demo = null;
  }
  for (let i = 0; i < (pair ? 2 : 1); i++) { step(sims[i], ms); paint(i); }
}

const press = (id, on) => $(id).setAttribute('aria-pressed', on);
function show() {
  press('wear', wear); press('eco', eco); press('pair', pair); press('slow', slow);
  $('main').classList.toggle('solo', !pair);
  for (const b of $('pets').children) b.setAttribute('aria-pressed', b.dataset.id === pet.id);
  $('nameA').textContent = pet.name;
  $('tiltA').textContent = `原地歪頭：${pet.tilt}`;
}
const markScene = (i) => [...$('scenes').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));

function buttons(box, names, click) {
  names.forEach((name, i) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.addEventListener('click', () => click(i));
    $(box).append(b);
  });
}
function doMove(i) {
  if (busy) return;
  // 動作和場景分開看：先回到沒接感測器的待機
  if (sims[0].board || sims[0]._sim_page(-1)) { for (const s of sims) { s._sim_page(0); s.board = 0; skip(s, 3.4); } markScene(-1); }
  demo = null;
  sims[0]._sim_touch(0, 0, 0);
  const [, run, text] = MOVES[i];
  run();
  $('state').textContent = typeof text === 'function' ? text() : text;
}
function doScene(i) {
  if (busy) return;
  demo = null;
  for (const s of sims) SCENES[i][1](s);
  markScene(i);
  $('state').textContent = i >= HEALTH ? '左右滑換頁，點一下到下一頁，30 秒沒碰會自己回到角色。這是示範資料。' : '';
}
buttons('pets', PETS.map((p) => p.name), (i) => { if (!sims.length || pet === PETS[i]) return; pet = PETS[i]; markScene(-1); change(); });
[...$('pets').children].forEach((b, i) => { b.dataset.id = PETS[i].id; });
buttons('moves', MOVES.map((m) => m[0]), doMove);
buttons('scenes', SCENES.map((m) => m[0]), doScene);
markScene(-1);
$('wear').onclick = () => { if (!sims.length) return; wear = !wear; change(); };
$('eco').onclick = () => {
  if (busy) return;
  eco = !eco;
  for (const s of sims) sendSettings(s);
  show();
  $('state').textContent = eco ? '背景純黑、亮度最多 30%。小動作變少、不放特效，點牠還是會反應。' : '';
};
$('slow').onclick = () => { slow = !slow; show(); };
$('pair').onclick = () => { pair = !pair; show(); };

const canvas = views[0];
const at = (e) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * (SCR - 1), ((e.clientY - r.top) / r.height) * (SCR - 1)].map(Math.round); };
let down = false;
canvas.addEventListener('pointerdown', (e) => { if (busy) return; canvas.setPointerCapture(e.pointerId); down = true; demo = null; sims[0]._sim_touch(...at(e), 1); });
canvas.addEventListener('pointermove', (e) => { if (down) sims[0]._sim_touch(...at(e), 1); });
const up = (e) => { if (down) sims[0]._sim_touch(...at(e), 0); down = false; };
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('keydown', (e) => {
  const i = { ArrowLeft: 0, ArrowRight: 1, Enter: 3, ' ': 3 }[e.key];
  if (i !== undefined) { e.preventDefault(); doMove(i); }
});

show();
try {
  for (const s of await Promise.all([makeSim(), makeSim()])) {
    sims.push(Object.assign(s, { time: 0, board: 0, finger: 1, bpm: 70, gsr: 0, phase: 0, wait: 0, beats: 0 }));
    s._sim_boot();
    sendSettings(s);
  }
  await change();
  requestAnimationFrame(frame);
  if (location.hash === '#health') { pair = false; show(); doScene(HEALTH); }
  else if (!matchMedia('(prefers-reduced-motion: reduce)').matches) doMove(0);
} catch (err) {
  console.error(err);
  $('load').textContent = '這個瀏覽器無法執行預覽';
}
