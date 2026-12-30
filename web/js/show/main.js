// 唱跳展示頁：開場畫面、選角色、播放控制、歌詞字幕。
import { PetStage } from '../pets/stage.js';
import { PETS, petById } from '../pets/data.js';
import { render, RATE } from '../sound/synth.js';
import { soundOf } from '../sound/bank.js';
import { buildSong, SEC, TITLE } from './song.js';
import { ShowPlayer, prepare, clipsLeft } from './player.js';
import { Troupe } from './troupe.js';

const $ = (id) => document.getElementById(id), KEY = 'magicDemo';
const S = { vol: 70, dress: 'show', loop: true };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY))); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const app = $('app'), troupe = new Troupe($('stage')), player = new ShowPlayer();
player.setVolume(S.vol / 100);

let song = null, ready = null, token = 0, mode = 'open';   // open 開場、loading 準備中、play、pause
let frozen = false;                                        // 做預覽影片時由外面一格一格畫
const setMode = (m) => { mode = m; app.dataset.mode = m; $('playBtn').textContent = m === 'play' ? '⏸ 暫停' : '▶ 播放'; };
const nameOf = (id) => (id === 'all' ? '大家一起' : petById(id).name);

/** 換陣容：'all' 或角色 id。先在台上跳，聲音在背景準備 */
function choose(who) {
  const my = ++token;
  player.stop();
  song = buildSong(who);
  troupe.cast(song); troupe.dress(S.dress);
  for (const b of $('cast').children) { b.classList.toggle('on', b.dataset.id === who); b.setAttribute('aria-pressed', b.dataset.id === who); }
  $('who').textContent = who === 'all' ? '九隻角色合唱版' : `${nameOf(who)}獨唱版`;
  meter(0);
  ready = prepare(song, (k) => { if (my === token) meter(k); }).then(() => { if (my === token) meter(1); });
  ready.catch((e) => { if (my === token) { console.error(e); setMode('open'); $('startBtn').textContent = '聲音準備失敗，重新整理再試一次'; } });
}
const meter = (k) => { $('meter').style.width = `${Math.round(k * 100)}%`; if (mode === 'loading') $('startBtn').textContent = `正在開嗓… ${Math.round(k * 100)}%`; };

async function start() {
  const my = token;
  setMode('loading');
  $('startBtn').textContent = '正在開嗓…';
  const awake = player.unlock();
  try { await Promise.all([awake, ready]); } catch { return; }
  if (my !== token || mode !== 'loading') return;
  troupe.cast(song);
  player.start(song, troupe.panOf);
  $('startBtn').textContent = '▶ 開始表演';
  setMode('play'); wake();
}
const pause = () => { if (mode === 'play') { player.pause(); setMode('pause'); } };
const toggle = () => { if (mode === 'play') pause(); else if (mode === 'pause') { player.resume(); setMode('play'); wake(); } else if (mode === 'open') start(); };
const change = (who) => { const go = mode !== 'open'; choose(who); if (go) start(); };
function finish() {
  if (S.loop) { troupe.cast(song); player.start(song, troupe.panOf); return; }
  player.stop(); setMode('open'); $('startBtn').textContent = '▶ 再看一次'; subtitle(-99);
}

// ---------- 歌詞：唱到哪個字，哪個字就亮 ----------
let line = null, chars = [];
function subtitle(beat) {
  const L = song.lines.find((l) => beat >= l.from - 0.5 && beat < l.to - 0.5) || null;
  if (L !== line) {
    line = L;
    $('singer').textContent = L ? `♪ ${nameOf(L.who)}` : '';
    $('singer').style.setProperty('--c', L && L.who !== 'all' ? petById(L.who).color : '#ffd98a');
    chars = (L?.chars || []).map((c) => Object.assign(document.createElement('span'), { textContent: c.c }));
    $('lyric').replaceChildren(...chars);
  }
  line?.chars.forEach((c, i) => { chars[i].className = beat >= c.at ? (beat < c.at + c.d ? 'now' : 'sung') : ''; });
}

// ---------- 每一格 ----------
let last = performance.now(), slow = 0, idle = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const gap = (now - last) / 1000, dt = Math.min(gap, 0.05); last = now;
  if (frozen || !song || document.hidden) return;
  if (mode === 'pause') { troupe.quiet = false; troupe.tick(player.now(), 0); return; }
  if (mode === 'play') {
    const t = player.now();
    troupe.quiet = false;
    troupe.tick(t, dt); subtitle(t / SEC);
    $('bar').style.width = `${Math.max(0, Math.min(100, (t / song.seconds) * 100))}%`;
    if (t > song.seconds + 2.2) finish();
  } else { // 開場：安靜地跳副歌
    const c = song.sections.find((s) => s.type === 'chorus');
    idle = (idle + dt) % (32 * SEC);
    troupe.quiet = true;
    troupe.tick(c.from * SEC + idle, dt);
  }
  // 畫不動就降一點解析度，舞步才跟得上拍子
  if (gap < 0.5) { slow = slow * 0.97 + gap * 0.03; if (slow > 0.036 && troupe.ratio > 0.75) { troupe.ratio = Math.max(0.75, troupe.ratio * 0.75); troupe.resize(); slow = 0; } }
}

// ---------- 操作 ----------
let hide = 0;
function wake() { app.classList.remove('still'); clearTimeout(hide); hide = setTimeout(() => { if (mode === 'play' && !app.querySelector('.bar :focus-visible')) app.classList.add('still'); }, 3500); }
for (const e of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(e, wake);
$('startBtn').onclick = () => { if (mode === 'open') start(); };
$('playBtn').onclick = toggle;
$('againBtn').onclick = () => { if (mode === 'pause') player.resume(); if (mode !== 'loading') { player.stop(); start(); } };
$('loopBtn').onclick = () => { S.loop = !S.loop; save(); show(); };
$('dress').onchange = (e) => { S.dress = e.target.value; save(); troupe.dress(S.dress); };
$('vol').oninput = (e) => { S.vol = +e.target.value; player.setVolume(S.vol / 100); save(); };
$('fullBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
if (!document.fullscreenEnabled) $('fullBtn').hidden = true;
function show() { $('loopBtn').textContent = S.loop ? '🔁 循環：開' : '🔁 循環：關'; $('loopBtn').setAttribute('aria-pressed', S.loop); $('dress').value = S.dress; $('vol').value = S.vol; }
addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, button, a') && e.key !== 'f' && e.key !== 'F') return;
  if (e.key === ' ') { e.preventDefault(); toggle(); } else if (e.key.toLowerCase() === 'f') $('fullBtn').click();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); // 切走就暫停，回來再按播放
// 點角色：跳起來轉一圈，叫一聲
const calls = {};
$('stage').addEventListener('click', (e) => {
  const id = troupe.pick(e.clientX, e.clientY);
  if (!id) return;
  troupe.cheer(id);
  if (mode === 'play') { const s = soundOf(`${id}.happy`); calls[id] ||= render(s.layers, s.tune); player.shout(`call.${id}`, calls[id], RATE, troupe.panOf(id)); }
});

// ---------- 開場 ----------
$('song').textContent = `〈${TITLE}〉`;
const chip = (id, name) => { const b = Object.assign(document.createElement('button'), { type: 'button', title: name }); b.dataset.id = id; b.append(Object.assign(document.createElement('i'), { textContent: id === 'all' ? '✦' : '' }), name); b.onclick = () => change(id); return b; };
$('cast').append(chip('all', '全員'), ...PETS.map((p) => chip(p.id, p.name)));
show(); setMode('open');
const ask = new URLSearchParams(location.search).get('pet');
choose(PETS.some((p) => p.id === ask) ? ask : 'all');
requestAnimationFrame(loop);
setTimeout(() => { const t = PetStage.renderThumbs(88); for (const b of $('cast').children) if (t[b.dataset.id]) b.firstChild.style.backgroundImage = `url(${t[b.dataset.id]})`; }, 300);

// 給測試和預覽影片用
window.demoAPI = {
  play: (who) => { choose(who || 'all'); return start(); }, get mode() { return mode; }, get time() { return player.now(); }, get song() { return song; }, troupe,
  freeze(on) { frozen = on; if (on) { player.stop(); app.dataset.mode = 'play'; app.classList.add('still'); troupe.quiet = false; troupe.cast(song); } },
  frame(t, dt) { troupe.tick(t, dt); subtitle(t / SEC); $('bar').style.width = `${Math.min(100, (t / song.seconds) * 100)}%`; },
  mix: async (only) => { while (clipsLeft(song)) await new Promise((r) => setTimeout(r, 200)); return ShowPlayer.mixdown(song, troupe.panOf, only); },
};
