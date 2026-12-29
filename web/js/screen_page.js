// 圓形螢幕動作預覽（screen.html）：跑螢幕那份程式（screen_sim.js），看九隻角色的動作、觸碰反應和各種場景。
// 角色素材（screen/*.bin）和「同步到變身器螢幕」傳的是同一種，事先拍好，打開才不用等。
// 改了螢幕韌體要重跑 tools/screen_sim/build.sh；改了角色、配件或 screen_moves.js 要重跑 tools/screen_sim/packs.js。
import { localSec } from './health_log.js';

const $ = (id) => document.getElementById(id);
const SCR = 466, MID = SCR / 2;
// 每隻角色：原地歪頭時的樣子、招牌動作
const PETS = [
  { id: 'beibei', name: '貝貝', tilt: '臉歪一點，上殼多打開一些', act: '縮進殼裡，偷看一下，再彈出來', show: '躲貓貓：躲好、偷看、整個跳出來' },
  { id: 'rabbit', name: '月眠兔', tilt: '靠近的耳朵先豎起，另一耳慢半拍', act: '蹲一下再連跳兩下', show: '在月亮上溜滑梯，最後轉圈跳下來' },
  { id: 'axolotl', name: '泡泡螈', tilt: '靠近那側的外鰓先動', act: '鼓起臉頰，吐一顆會破的泡泡', show: '吹一顆大泡泡，跟著浮起來' },
  { id: 'dragon', name: '晶角龍', tilt: '角跟著頭歪，尾巴往反方向', act: '短促拍翅，角尖閃火花', show: '起飛盤旋，吐出水晶火花' },
  { id: 'jelly', name: '星鈴水母', tilt: '傘面微斜，觸手慢慢跟上', act: '往上游一段，柔和落回', show: '搖鈴、往上衝，撒下一圈光點' },
  { id: 'sprout', name: '芽芽靈', tilt: '頂芽先站直，葉片最後才彎', act: '開一朵小花再收起', show: '縮成種子發芽，再當葉子竹蜻蜓飛起來' },
  { id: 'moth', name: '夢織蛾', tilt: '一根觸角先抬，翅膀停半拍', act: '展翅一次，抖落星粉', show: '包成繭，張開翅膀滑翔織夢' },
  { id: 'ray', name: '浮光魟', tilt: '眼睛先看，雙鰭一高一低', act: '沿短弧線游出去再回來', show: '翻身滑翔一圈' },
  { id: 'snail', name: '晶殼蝸', tilt: '一根觸角變長、一根變短，殼不動', act: '縮回殼裡，觸角先出來，臉再出來', show: '縮進殼裡滾圈圈，再探出頭' },
];

// ---------- 動作（編號是 appearance.h 的 PetClip） ----------
const CLIP = { curious: 5, coy: 9, listenL: 10, listenR: 12, act: 14, show: 15, turn: 16 };
const LISTEN = '眼睛先看過去，頭跟著歪，停住聽你說，再慢慢回正。';
const MOVES = [
  ['左歪頭', () => play(CLIP.listenL), LISTEN],
  ['右歪頭', () => play(CLIP.listenR), LISTEN],
  ['歪頭湊近', () => play(CLIP.curious), '睜大眼睛，左右歪著靠近你。'],
  ['招牌動作', () => play(CLIP.act), () => `${pet.act}。`],
  ['招牌表演', () => play(CLIP.show), () => `${pet.show}。和網頁上的表演一樣。`],
  ['轉身看造型', () => play(CLIP.turn), '左右各轉一次，看看側面和身上的配件。同步完新造型也會自己轉一圈。'],
  ['撒嬌', () => play(CLIP.coy), '身體微微轉動。摸完也會出現。'],
  ['哼一句歌', () => sims[0]._sim_move(101), '自己那首歌的第一句。點牠輪到、摸久一點、換好新造型、練習後覺得舒服一些，都會哼。聲音請到主頁的圓形預覽聽。'],
  ['才藝表演', () => { sims.forEach((s) => s._sim_move(-1)); sims[0]._sim_move(100); }, '唱自己的歌、跟著節拍跳舞。真的螢幕把 BOOT 鍵設成「角色才藝表演」就能按。'],
  ['示範：撫摸', () => gesture((k) => [MID + Math.sin(k * 60) * 34, 235], 5), '瞇眼、往手指蹭、偶爾冒愛心；摸久一點會哼歌，放開後撒嬌。'],
  ['示範：甩出去', () => gesture((k) => [205 + k * 200, 255 - k * 60], 0.24), '碰到圓框會壓扁一點，彈回來，再回到原位。'],
  ['恢復待機', () => sims.forEach((s) => s._sim_move(-1)), '眼睛看著你，安靜呼吸。'],
];

// ---------- 場景：快轉到那個時候 ----------
const STRETCH_MIN = 10;
const CLOCK = '從角色旁邊往右滑一次就到，會一直開著。點一下可以換字；時間由手機網頁對。';
const HEALTH = '左右滑換頁，點一下到下一頁，30 秒沒碰會自己回到角色。這是示範資料。';
const SCENES = [
  ['沒接感測器', (s) => { s.board = 0; skip(s, 3); }],
  ['1 搜尋心跳中', (s) => { fresh(s); s.finger = 0; skip(s, 4); }],
  ['2 連結成功', (s) => { fresh(s); skip(s, 1.6); }],
  ['3 建立基準', (s) => { fresh(s); skip(s, 5.5); }],
  ['4 基準完成', (s) => { fresh(s); skip(s, 14.6); }],
  ['5 平穩', (s) => calm(s)],
  ['6 有變化', (s) => { calm(s); s.gsr = 0.07; s.bpm = 82; skip(s, 1.5); }],
  ['7 變化明顯', (s) => { calm(s); s.gsr = 0.18; s.bpm = 92; skip(s, 1.5); }],
  ['8 恢復平穩', (s) => { calm(s); s.gsr = 0.18; skip(s, 2); s.gsr = 0; skip(s, 1); }],
  ['9 每次心跳', (s) => { calm(s); s.bpm = 84; skip(s, 1); }],
  ['10 心率偏快', (s) => { calm(s); s.bpm = 114; skip(s, 20); }],
  ['11 主動關心', (s) => { calm(s); s.gsr = 0.18; skip(s, 19); }],
  ['12 深呼吸引導', (s) => { calm(s); practice(s, 9); skip(s, 1); }],
  // 收到設定時，伸展提醒會重新計時；快轉到時間剛到
  ['13 伸展提醒', (s) => { sendSettings(s); const from = s.time; calm(s); skip(s, STRETCH_MIN * 60 + 0.5 - (s.time - from) / 1000); }],
  ['14 點角色', (s) => { calm(s); tap(s); }],
  ['15 長按重新認識', (s) => { calm(s); s._sim_touch(MID, 260, 1); skip(s, 1.7); s._sim_touch(MID, 260, 0); skip(s, 0.1); }],
  ['健康紀錄：今天', (s) => health(s, 1), HEALTH],
  ['健康紀錄：本週', (s) => health(s, 2), HEALTH],
  ['健康紀錄：本月', (s) => health(s, 3), HEALTH],
  ['時鐘', (s) => health(s, 5), CLOCK],
  ['時鐘：點陣字', (s) => clock(s, 233), CLOCK],
  ['時鐘：指針', (s) => clock(s, 350), CLOCK],
  ['時鐘：電子字', (s) => clock(s, 116), CLOCK],
  ['時鐘設定', (s) => health(s, 4), '在時鐘上點一下就到這裡，可以選三種字。'],
];
// 健康紀錄用示範資料；真的螢幕由網頁對時後，顯示自己記下來的
function health(s, page) {
  s.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'clock', now: localSec(), demo: true })]);
  calm(s);
  s._sim_page(page);
}

// 到設定頁選一種字，再回到時鐘
function clock(s, x) { health(s, 4); press1(s, x, 169); skip(s, 0.3); s._sim_page(5); }

// ---------- 陪伴流程：照著點螢幕上的按鈕，跳到那一步（編號是 care.h 的感受順序） ----------
const YES = [168, 382], NO = [298, 382];
function feel(s, i) {        // 點最下面有小愛心的狀態，翻到那一頁，選一種感受
  press1(s, 233, 428);
  for (let p = 0; p < Math.floor(i / 3); p++) press1(s, 320, 361);
  press1(s, 233, [144, 215, 286][i % 3]);
}
function practice(s, i, other = 0) { feel(s, i); while (other--) press1(s, 298, 368); press1(s, 168, 368); }
const CARE = [
  ['角色先問', (s) => { calm(s); s.gsr = 0.07; s.bpm = 86; skip(s, 19); }, '心跳和皮膚電都有變化，持續 12 秒才問。不回答的話 40 秒後自己收起來。'],
  ['選感受', (s) => { calm(s); press1(s, 233, 428); skip(s, 0.5); }, '左右箭頭換頁，一共 14 種。'],
  ['一起呼吸', (s) => { calm(s); practice(s, 9); }, '節奏和輪數照「螢幕設定」，可以暫停或結束。'],
  ['五感練習', (s) => { calm(s); practice(s, 2); }, '做完一步自己點「下一步」，不趕時間。'],
  ['放鬆肩膀', (s) => { calm(s); practice(s, 1); }, '外圈是這一步剩下的進度，做三輪。'],
  ['抱一下', (s) => { calm(s); practice(s, 4); }, '選了「難過」，由你決定要不要抱。'],
  ['安靜陪伴', (s) => { calm(s); practice(s, 11); }, '畫面調暗、不出聲，也不催你。'],
  ['斷線時暫停', (s) => { s._sim_fresh(); calm(s); practice(s, 1); skip(s, 2); s.board = 0; skip(s, 10.5); }, '練習到一半感測器斷線，先停下來問要不要繼續。'],
  ['問感覺', (s) => { calm(s); practice(s, 1); press1(s, ...NO); skip(s, 0.5); }, '點「更不舒服」會停下所有節奏。'],
  ['更不舒服', (s) => { calm(s); practice(s, 1); press1(s, ...NO); press1(s, 175, 409); skip(s, 0.5); }, '不再推薦別的練習，只陪著或讓你離開。'],
  ['再量一次', (s) => { calm(s); s.bpm = 86; skip(s, 8); practice(s, 1); press1(s, ...NO); press1(s, 165, 351); s.bpm = 78; press1(s, ...YES); skip(s, 11.5); }, '只列出前後的數字，舒不舒服由你判斷。'],
];
const SIGNALS = [
  ['平穩', (s) => { s.bpm = 70; s.gsr = 0; }, '心跳 70，皮膚電和基準一樣。'],
  ['心跳加快', (s) => { s.bpm = 86; s.gsr = 0; }, '心跳比基準快 16 下，皮膚電沒變。'],
  ['皮膚電變化', (s) => { s.bpm = 70; s.gsr = 0.15; }, '皮膚電比基準高 0.15 V，心跳沒變。'],
  ['兩個都變', (s) => { s.bpm = 86; s.gsr = 0.07; }, '心跳快 16 下，皮膚電高 0.07 V。'],
  ['手指離開', (s) => { s.finger = 0; }, '量不到的時候不判讀，也不會問。'],
  ['快轉 10 秒', (s) => skip(s, 10), ''],
];

const sims = [], packs = new Map();
let pet = PETS[0], wear = true, eco = false, pair = false, slow = false, busy = true, rev = 0, demo = null, job = 0;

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
function fresh(s) { s._sim_fresh(); s._sim_page(0); s.board = 0; skip(s, 10.5); Object.assign(s, { board: 1, finger: 1, bpm: 70, gsr: 0 }); }   // 剛接上感測器、剛放手指
function calm(s) { fresh(s); skip(s, 19); }                                                                     // 建立好基準、訊號平穩
function press1(s, x, y) { s._sim_touch(x, y, 1); skip(s, 0.08); s._sim_touch(x, y, 0); skip(s, 0.06); }
function tap(s) { press1(s, MID, 260); }
function sendSettings(s) {
  s.ccall('sim_serial', null, ['string'], [JSON.stringify({ cmd: 'settings', rev: ++rev, flip: false, bright: 78, stretchMin: STRETCH_MIN, eco })]);
  skip(s, 3.2);              // 跳過「收到新的設定囉」
}

// 右邊固定播歪頭湊近，和左邊比較
function play(clip) { sims[0]._sim_move(clip); if (pair) sims[1]._sim_move(CLIP.curious); }
function gesture(path, sec) { demo = { path, sec, k: 0 }; }

// ---------- 角色素材 ----------
const PACKS = 2;             // 素材重拍後加一，瀏覽器才不會拿到暫存的舊檔
async function packOf(id) {
  if (!packs.has(id)) {
    packs.set(id, await Promise.all([id, `${id}-show`].map(async (name) => {
      const r = await fetch(`screen/${name}.bin?v=${PACKS}`);
      if (!r.ok) throw new Error(`screen/${name}.bin ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    })));
  }
  return packs.get(id);
}
function load(s, pack) {
  const p = s._malloc(pack.length);
  s.HEAPU8.set(pack, p);
  const ok = s._sim_load(p, pack.length);
  s._free(p);
  if (!ok) throw new Error('這套素材在螢幕上打不開');
}
async function change() {
  const mine = ++job;
  busy = true; demo = null; show();
  $('state').textContent = '';
  $('load').hidden = false; $('load').textContent = '換裝中…';
  try {
    const pack = await packOf(wear ? pet.id : `${pet.id}-bare`);
    if (mine !== job) return;
    for (const s of sims) for (const part of pack) load(s, part);
    for (const s of sims) { skip(s, 4); s._sim_move(-1); }   // 跳過換裝的歡呼和轉圈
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
const mark = (box, i) => ['scenes', 'care', 'signals'].forEach((id) => [...$(id).children].forEach((b, k) => b.setAttribute('aria-pressed', id === box && k === i)));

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
  if (sims[0].board || sims[0]._sim_page(-1)) { for (const s of sims) { s._sim_fresh(); s._sim_page(0); s.board = 0; skip(s, 10.5); } mark(null); }
  demo = null;
  sims[0]._sim_touch(0, 0, 0);
  const [, run, text] = MOVES[i];
  run();
  $('state').textContent = typeof text === 'function' ? text() : text;
}
function doScene(box, list, i) {
  if (busy) return;
  demo = null;
  for (const s of sims) list[i][1](s);
  mark(box, i);
  $('state').textContent = list[i][2] || '';
}
function doSignal(i) {
  if (busy) return;
  const keep = i === SIGNALS.length - 1;       // 快轉不換訊號
  for (const s of sims) {
    if (!keep) { if (!s.board) calm(s); s.finger = 1; }
    SIGNALS[i][1](s);
  }
  if (keep) return;
  mark('signals', i);
  $('state').textContent = SIGNALS[i][2];
}
buttons('pets', PETS.map((p) => p.name), (i) => { if (!sims.length || pet === PETS[i]) return; pet = PETS[i]; mark(null); change(); });
[...$('pets').children].forEach((b, i) => { b.dataset.id = PETS[i].id; });
buttons('moves', MOVES.map((m) => m[0]), doMove);
buttons('scenes', SCENES.map((m) => m[0]), (i) => doScene('scenes', SCENES, i));
buttons('care', CARE.map((m) => m[0]), (i) => doScene('care', CARE, i));
buttons('signals', SIGNALS.map((m) => m[0]), doSignal);
mark(null);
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
  if (location.hash === '#health') { doScene('scenes', SCENES, SCENES.findIndex((x) => x[2] === HEALTH)); }
  else if (!matchMedia('(prefers-reduced-motion: reduce)').matches) doMove(0);
} catch (err) {
  console.error(err);
  $('load').textContent = '這個瀏覽器無法執行預覽';
}
