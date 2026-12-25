// 圓形螢幕滑動試玩頁：手機水平儀、拖曳、方向鍵、自動示範四種輸入，最後都換成同一個傾斜值
import { SoftPet } from './softpet.js';
import { Painter } from './draw.js';
import { TiltSensor } from './sensor.js';

const $ = (id) => document.getElementById(id);
const pet = new SoftPet(), paint = new Painter($('screen')), sensor = new TiltSensor();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX = 24 * Math.PI / 180;      // 拖曳和方向鍵最多傾斜 24 度
const tilt = { x: 0, y: 0 }, want = { x: 0, y: 0 }, keys = new Set();
let mode = calm ? 'hand' : 'demo', drag = null, shakeAt = -9, now = 0, demoStart = 0;

pet.onHit = (a, s) => paint.hit(a, s);

const HINT = {
  demo: '自動示範中，按住螢幕拖曳就換你控制',
  hand: '按住螢幕往任一方向拖曳，放開就回到水平',
  sensor: '傾斜或晃動手機，貝貝會跟著滑',
};
function setMode(m) {
  mode = m;
  demoStart = now;
  $('hint').textContent = HINT[m];
  $('demo').setAttribute('aria-pressed', m === 'demo');
  $('phone').setAttribute('aria-pressed', m === 'sensor');
  $('level').disabled = m !== 'sensor';
}

// 自動示範：右、左下、上、放平、左右小晃
const DEMO = [[0.9, 0.1, 1.7], [-0.7, 0.75, 1.9], [0.1, -1, 1.8], [0, 0, 1.6], [-1, 0, 1.4], [1, 0, 1.4], [0, 1, 1.8], [0, 0, 1.8]];
function demoTilt(t) {
  t %= DEMO.reduce((s, d) => s + d[2], 0);
  const d = DEMO.find((q) => (t -= q[2]) < 0) || DEMO[0];
  return { x: d[0] * Math.sin(MAX * 0.8), y: d[1] * Math.sin(MAX * 0.8) };
}

const dev = $('device');
dev.addEventListener('pointerdown', (e) => {
  dev.setPointerCapture(e.pointerId);
  if (mode !== 'sensor') setMode('hand');
  drag = { x: e.clientX, y: e.clientY };
});
dev.addEventListener('pointermove', (e) => {
  if (!drag || mode === 'sensor') return;
  let x = (e.clientX - drag.x) / 110, y = (e.clientY - drag.y) / 110;
  const l = Math.max(1, Math.hypot(x, y));
  want.x = (x / l) * Math.sin(MAX); want.y = (y / l) * Math.sin(MAX);
});
for (const n of ['pointerup', 'pointercancel']) dev.addEventListener(n, () => { drag = null; want.x = want.y = 0; });

const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => {
  if (!DIR[e.key] || e.target.matches('input')) return;
  e.preventDefault();
  keys.add(e.key);
  if (mode === 'demo') setMode('hand');
});
addEventListener('keyup', (e) => keys.delete(e.key));
addEventListener('blur', () => keys.clear());

$('demo').onclick = () => setMode(mode === 'demo' ? 'hand' : 'demo');
$('shake').onclick = () => { shakeAt = now; if (mode === 'demo') setMode('hand'); };
$('level').onclick = () => sensor.setLevel();
$('phone').onclick = async () => {
  if (mode === 'sensor') return setMode('hand');
  $('hint').textContent = '正在讀取手機的水平儀…';
  let ok = false;
  try { ok = await sensor.start(); } catch { /* 沒有授權或瀏覽器不支援 */ }
  if (ok) return setMode('sensor');
  setMode('hand');
  $('hint').textContent = '這裡讀不到水平儀，請用手機開公開網址並允許動作感測。現在先用拖曳試玩';
};
for (const id of ['softness', 'slip']) {
  $(id).oninput = () => { pet[id] = $(id).value / 100; $(id + 'Out').textContent = $(id).value; };
  $(id).oninput();
}

let last = performance.now();
function frame(ms) {
  const dt = Math.min(0.05, (ms - last) / 1000);
  last = ms; now += dt;
  if (mode === 'sensor') Object.assign(tilt, sensor.read());
  else {
    let goal = mode === 'demo' ? demoTilt(now - demoStart) : { ...want };
    for (const k of keys) { goal.x += DIR[k][0] * Math.sin(MAX); goal.y += DIR[k][1] * Math.sin(MAX); }
    const ease = 1 - Math.exp(-dt * 11);
    tilt.x += (goal.x - tilt.x) * ease; tilt.y += (goal.y - tilt.y) * ease;
  }
  // 晃一下：左右來回的慣性
  const s = now - shakeAt, jolt = s < 0.9 ? Math.sin(s * 21) * (1 - s / 0.9) * 1.7 : 0;
  pet.update(dt, tilt.x + jolt, tilt.y + jolt * 0.35);
  paint.draw(pet, now, dt, tilt);

  const deg = (v) => Math.asin(Math.max(-1, Math.min(1, v))) * 180 / Math.PI;
  if (mode !== 'sensor') dev.style.transform = `translateX(${jolt * 9}px) rotateX(${-deg(tilt.y)}deg) rotateY(${deg(tilt.x)}deg)`;
  else dev.style.transform = '';
  const l = Math.hypot(tilt.x, tilt.y), k = Math.min(1, l / 0.42) / (l || 1);
  $('bubble').style.transform = `translate(${tilt.x * k * 24}px, ${tilt.y * k * 24}px)`;
  $('angle').textContent = `${Math.round(deg(l))}°`;
  requestAnimationFrame(frame);
}
setMode(mode);
requestAnimationFrame(frame);
