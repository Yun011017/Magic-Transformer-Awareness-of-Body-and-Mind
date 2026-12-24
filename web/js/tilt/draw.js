// 把軟身體角色畫到圓形 canvas（座標 466×466，和 AMOLED 螢幕相同）
import { SCR, CENTER, WALL, BODY_R } from './softpet.js';

const TAU = Math.PI * 2, R = BODY_R;
const INK = '#140e28';
const STARS = Array.from({ length: 46 }, (_, i) => {
  const a = i * 2.39996, r = 14 + 212 * Math.sqrt((i + 0.5) / 46);
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: 0.3 + ((i * 37) % 10) / 14, ph: i * 1.7, s: 1 + (i % 3) * 0.7 };
});

function smoothPath(g, p) {
  const n = p.length, mid = (i) => [(p[i].x + p[(i + 1) % n].x) / 2, (p[i].y + p[(i + 1) % n].y) / 2];
  g.beginPath();
  g.moveTo(...mid(n - 1));
  for (let i = 0; i < n; i++) g.quadraticCurveTo(p[i].x, p[i].y, ...mid(i));
  g.closePath();
}
const clamp = (q) => { const r = Math.hypot(q.x, q.y); return r > WALL ? { x: q.x * WALL / r, y: q.y * WALL / r } : q; };

export class Painter {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.ripples = [];
    this.wince = 0;
    this.look = { x: 0, y: 0 };
    this.sky = { x: 0, y: 0 };
    this.blinkAt = 2;
  }

  hit(angle, strength) {
    this.ripples.push({ angle, strength, age: 0 });
    if (strength > 0.35) this.wince = 0.25 + strength * 0.35;
  }

  draw(pet, t, dt, tilt) {
    const g = this.g, size = Math.round(this.c.clientWidth * Math.min(3, devicePixelRatio || 1)) || SCR;
    if (this.c.width !== size) this.c.width = this.c.height = size;
    g.setTransform(size / SCR, 0, 0, size / SCR, size / 2, size / 2);
    const ease = 1 - Math.exp(-dt * 7);
    this.wince = Math.max(0, this.wince - dt);
    for (const k of ['x', 'y']) {
      const want = Math.max(-1, Math.min(1, pet['v' + k] / 260 + tilt[k] * 1.6));
      this.look[k] += (want - this.look[k]) * ease;
      this.sky[k] += (tilt[k] * 34 - this.sky[k]) * ease * 0.5;
    }

    g.save();
    g.beginPath(); g.arc(0, 0, CENTER, 0, TAU); g.clip();
    g.fillStyle = '#141a33'; g.fillRect(-CENTER, -CENTER, SCR, SCR);
    for (const s of STARS) {
      g.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.6 + s.ph)) * s.z;
      g.fillStyle = '#ffe9a8';
      g.beginPath(); g.arc(s.x - this.sky.x * s.z, s.y - this.sky.y * s.z, s.s, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    this.drawRipples(g, dt);
    pet.ears.forEach((e) => this.drawEar(g, pet, e));
    this.drawBody(g, pet);
    this.drawFace(g, pet, t);
    g.restore();
  }

  // 撞到邊框時，沿著框亮起一段光並散開
  drawRipples(g, dt) {
    this.ripples = this.ripples.filter((r) => (r.age += dt) < 0.7);
    g.lineCap = 'round';
    for (const r of this.ripples) {
      const k = r.age / 0.7, half = 0.28 + (1 - (1 - k) ** 2) * (0.5 + r.strength * 0.7);
      g.globalAlpha = (1 - k) ** 1.5 * (0.35 + r.strength * 0.6);
      g.strokeStyle = '#6fe3d4'; g.lineWidth = 7 * (1 - k) + 2;
      g.beginPath(); g.arc(0, 0, CENTER - 3, r.angle - half, r.angle + half); g.stroke();
    }
    g.globalAlpha = 1;
  }

  drawEar(g, pet, e) {
    const s = e.side;
    const ear = (inner, outer, lift, tip) => {
      const a = pet.at(s * R * outer, -R * 0.42), b = pet.at(s * R * inner, -R * 0.8);
      const ca = clamp({ x: a.x * 0.42 + tip.x * 0.58 + s * lift, y: a.y * 0.42 + tip.y * 0.58 });
      const cb = clamp({ x: b.x * 0.5 + tip.x * 0.5 - s * lift * 0.4, y: b.y * 0.5 + tip.y * 0.5 });
      g.beginPath(); g.moveTo(a.x, a.y);
      g.quadraticCurveTo(ca.x, ca.y, tip.x, tip.y);
      g.quadraticCurveTo(cb.x, cb.y, b.x, b.y);
      g.closePath();
    };
    const tip = clamp({ x: e.x * 0.985, y: e.y * 0.985 });
    g.lineJoin = 'round'; g.lineWidth = 7;
    ear(0.12, 0.88, 7, tip);
    g.fillStyle = g.strokeStyle = '#cdbfe8'; g.fill(); g.stroke();
    const base = pet.at(s * R * 0.5, -R * 0.6);
    ear(0.32, 0.7, 3, { x: base.x + (tip.x - base.x) * 0.72, y: base.y + (tip.y - base.y) * 0.72 });
    g.fillStyle = '#f6b8d8'; g.fill();
  }

  drawBody(g, pet) {
    const p = pet.p, m = pet.m;
    smoothPath(g, p);
    g.save();
    g.clip();
    // 光影跟著身體變形
    g.transform(m[0], m[1], m[2], m[3], pet.x, pet.y);
    const f = g.createRadialGradient(-R * 0.22, -R * 0.36, R * 0.06, 0, 0, R * 1.12);
    f.addColorStop(0, '#ffffff'); f.addColorStop(0.45, '#f1eafb'); f.addColorStop(0.78, '#d9cbf0'); f.addColorStop(1, '#a793d2');
    g.fillStyle = f; g.fillRect(-R * 2, -R * 2, R * 4, R * 4);
    g.restore();
    // 貼在「玻璃」上的那一段：亮邊和淡粉色，看得出被壓住
    const at = p.findIndex((a, i) => a.hit && !p[(i + p.length - 1) % p.length].hit);
    if (at >= 0 && pet.press > 0.05) {
      g.save();
      smoothPath(g, p); g.clip();
      g.beginPath();
      for (let i = 0; i < p.length && p[(at + i) % p.length].hit; i++) g.lineTo(p[(at + i) % p.length].x, p[(at + i) % p.length].y);
      g.lineCap = g.lineJoin = 'round';
      for (const [w, a, c] of [[34, 0.16, '#ff9fcf'], [20, 0.22, '#ff9fcf'], [7, 0.75, '#ffffff']]) {
        g.globalAlpha = a * Math.min(1, pet.press * 1.6); g.strokeStyle = c; g.lineWidth = w; g.stroke();
      }
      g.restore();
    }
  }

  drawFace(g, pet, t) {
    const m = pet.m, L = this.look, speed = Math.hypot(pet.vx, pet.vy);
    g.save();
    smoothPath(g, pet.p); g.clip();   // 五官不會超出身體
    g.transform(m[0], m[1], m[2], m[3], pet.x, pet.y);
    g.translate(L.x * 9, L.y * 7);
    g.lineCap = g.lineJoin = 'round';

    // 腮紅：被擠壓時鼓起來
    const puff = 1 + pet.press * 0.28;
    g.fillStyle = 'rgba(255,140,196,.6)';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * R * 0.61, R * 0.28, R * 0.16 * puff, R * 0.11 * puff, 0, 0, TAU); g.fill(); }

    // 眼睛：撞到時瞇成 ><，被壓著時微瞇，平常會眨眼
    if (t > this.blinkAt + 0.13) this.blinkAt = t + 2.2 + Math.abs(Math.sin(t * 7)) * 2.4;
    const er = R * 0.2, blink = t > this.blinkAt;
    g.strokeStyle = INK; g.lineWidth = 6;
    for (const s of [-1, 1]) {
      const ex = s * R * 0.35, ey = 0;
      if (this.wince > 0) {
        g.beginPath(); g.moveTo(ex + s * er * 0.7, ey - er * 0.62); g.lineTo(ex - s * er * 0.55, ey); g.lineTo(ex + s * er * 0.7, ey + er * 0.62); g.stroke();
      } else if (blink) {
        g.beginPath(); g.moveTo(ex - er * 0.8, ey + 2); g.quadraticCurveTo(ex, ey + 7, ex + er * 0.8, ey + 2); g.stroke();
      } else {
        const open = 1.06 - pet.press * 0.24;
        g.fillStyle = INK; g.beginPath(); g.ellipse(ex, ey, er, er * open, 0, 0, TAU); g.fill();
        g.fillStyle = '#37307a'; g.beginPath(); g.ellipse(ex, ey + er * 0.36, er * 0.6, er * 0.4 * open, 0, 0, TAU); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(ex + er * 0.32 + L.x * 2, ey - er * 0.36 * open + L.y * 2, er * 0.29, 0, TAU); g.fill();
        g.beginPath(); g.arc(ex - er * 0.34 + L.x * 2, ey + er * 0.18, er * 0.12, 0, TAU); g.fill();
      }
    }

    // 嘴巴：滑得快時變成小 o，被壓著時抿成波浪
    const my = R * 0.3;
    g.lineWidth = 4;
    if (this.wince <= 0 && speed > 190) {
      g.fillStyle = '#8c3f6b'; g.beginPath(); g.ellipse(0, my + 2, 6, 7.5, 0, 0, TAU); g.fill();
    } else if (this.wince > 0 || pet.press > 0.55) {
      g.beginPath(); g.moveTo(-12, my + 2); g.quadraticCurveTo(-6, my - 5, 0, my + 1); g.quadraticCurveTo(6, my + 7, 12, my); g.stroke();
    } else {
      g.beginPath(); g.moveTo(-9, my - 2); g.quadraticCurveTo(-4.5, my + 6, 0, my - 1); g.quadraticCurveTo(4.5, my + 6, 9, my - 2); g.stroke();
    }

    // 額頭寶石
    const gy = -R * 0.53, w = R * 0.14, h = R * 0.21;
    const tri = (c, ...q) => { g.fillStyle = c; g.beginPath(); q.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fill(); };
    tri('#5cc9bd', [0, gy - h], [-w, gy], [0, gy]);
    tri('#c9f8f0', [0, gy - h], [w, gy], [0, gy]);
    tri('#3fa79f', [0, gy + h], [-w, gy], [0, gy]);
    tri('#7fe6d9', [0, gy + h], [w, gy], [0, gy]);
    g.restore();
  }
}
