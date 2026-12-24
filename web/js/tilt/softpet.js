// 圓形螢幕裡的軟身體角色：身體是一圈 48 個點，被重力拉著滑，碰到圓形邊框會被壓扁。
// 只有數學、沒有畫面，座標用螢幕的 466×466 像素，之後可以照抄成韌體的 C++ 版本。
//
// 每個點受四種力：
//   1. 重力（螢幕傾斜）和很弱的「回到中央」的力
//   2. 形狀彈簧：把點拉回原本的圓身體
//   3. 相鄰點的拉力：讓變形平順、不出現尖角
//   4. 內部壓力：被壓扁的一邊把體積擠到旁邊
// 最後把超出圓框的點放回框上，所以不管多用力都不會跑出螢幕。

export const SCR = 466, CENTER = SCR / 2;
export const WALL = CENTER - 5;      // 角色能到的最大半徑（留 5 px 給描邊）
export const BODY_R = 82;
const N = 48;
const STEP = 1 / 240;                // 固定時間步長，畫面張數不同時手感也一樣
const TAU = Math.PI * 2;
const G = 1550;                      // 滑動加速度的上限，px/s²
const SENSE = 2.2;                   // 靈敏度：傾斜 20 度左右就接近上限，再斜也不會壓得太扁
const HOMING = 3;                    // 放平時慢慢回到中央
const EAR_PUSH = 11;                 // 耳朵被夾住時把頭頂開的力道

const rest = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * TAU;
  return { x: Math.cos(a) * BODY_R * 1.03, y: Math.sin(a) * BODY_R * 0.94 };
});
const area = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; }
  return s / 2;
};
const REST_AREA = area(rest);
const SXX = rest.reduce((s, q) => s + q.x * q.x, 0), SYY = rest.reduce((s, q) => s + q.y * q.y, 0);

export class SoftPet {
  constructor() {
    this.softness = 0.65;  // 0 結實、1 軟綿綿
    this.slip = 0.6;       // 0 慢慢滑、1 很滑
    this.reset();
  }

  reset() {
    this.p = rest.map((q) => ({ x: q.x, y: q.y, vx: 0, vy: 0, hit: false }));
    this.ears = [-1, 1].map((side) => ({ side, x: side * BODY_R * 0.6, y: -BODY_R * 1.42, vx: 0, vy: 0 }));
    this.x = this.y = this.vx = this.vy = 0;
    this.earX = this.earY = 0;  // 耳朵頂住邊框的反作用力
    this.m = [1, 0, 0, 1];  // 身體目前的變形（給五官用）
    this.press = 0;         // 0～1，靠在邊框上被壓扁的程度
    this.contact = 0;       // 碰到邊框的點數
    this.touching = false;
    this.lastHit = -1;
    this.time = 0;
    this.acc = 0;
    this.onHit = null;      // (angle, strength) 撞上邊框時呼叫
  }

  // gx, gy：螢幕平面上的重力分量（單位 g，右、下為正）
  update(dt, gx, gy) {
    this.acc += Math.min(dt, 0.05);
    while (this.acc >= STEP) { this.step(STEP, gx, gy); this.acc -= STEP; }
  }

  step(h, gx, gy) {
    const p = this.p;
    this.time += h;
    const w = 32 - this.softness * 19, k = w * w;
    const damp = 2 * 0.24 * w, link = k * 5, drag = 3.4 - this.slip * 2.8;
    const pressure = (k * BODY_R * 0.9 * (REST_AREA - area(p))) / REST_AREA;
    const tilt = Math.hypot(gx, gy), pull = tilt ? (G * Math.tanh(tilt * SENSE)) / tilt : 0;
    const ax = gx * pull - HOMING * this.x - drag * this.vx + this.earX;
    const ay = gy * pull - HOMING * this.y - drag * this.vy + this.earY;
    const d = p.map((a, i) => ({ x: a.x - this.x - rest[i].x, y: a.y - this.y - rest[i].y }));

    for (let i = 0; i < N; i++) {
      const a = p[i], l = (i + N - 1) % N, r = (i + 1) % N;
      const nx = p[r].y - p[l].y, ny = p[l].x - p[r].x, nl = Math.hypot(nx, ny) || 1;
      a.vx += h * (ax - k * d[i].x + link * (d[l].x + d[r].x - 2 * d[i].x) - damp * (a.vx - this.vx) + (pressure * nx) / nl);
      a.vy += h * (ay - k * d[i].y + link * (d[l].y + d[r].y - 2 * d[i].y) - damp * (a.vy - this.vy) + (pressure * ny) / nl);
    }

    let hits = 0, hx = 0, hy = 0, impact = 0;
    for (const a of p) {
      a.x += a.vx * h; a.y += a.vy * h;
      const r = Math.hypot(a.x, a.y);
      a.hit = r >= WALL;
      if (!a.hit) continue;
      const nx = a.x / r, ny = a.y / r, vn = a.vx * nx + a.vy * ny;
      a.x = nx * WALL; a.y = ny * WALL;
      if (vn > 0) { a.vx -= vn * nx; a.vy -= vn * ny; impact = Math.max(impact, vn); }
      const grip = 1 - h * 2.5;      // 貼著邊框滑動時的摩擦
      a.vx *= grip; a.vy *= grip;
      hits++; hx += nx; hy += ny;
    }

    // 重心、速度，以及整體變形（最小平方法求 2×2 矩陣）
    let sx = 0, sy = 0, svx = 0, svy = 0;
    for (const a of p) { sx += a.x; sy += a.y; svx += a.vx; svy += a.vy; }
    this.x = sx / N; this.y = sy / N; this.vx = svx / N; this.vy = svy / N;
    let a = 0, b = 0, c = 0, e = 0;
    p.forEach((q, i) => {
      const X = q.x - this.x, Y = q.y - this.y;
      a += X * rest[i].x; b += Y * rest[i].x; c += X * rest[i].y; e += Y * rest[i].y;
    });
    this.m = [a / SXX, b / SXX, c / SYY, e / SYY];

    // 撞擊與持續被壓的程度
    this.contact = hits;
    if (hits && !this.touching && impact > 90 && this.time - this.lastHit > 0.25) {
      this.lastHit = this.time;
      this.onHit?.(Math.atan2(hy, hx), Math.min(1, impact / 700));
    }
    if (hits) { this.touching = true; this.lastTouch = this.time; }
    else if (this.time - this.lastTouch > 0.08) this.touching = false;
    this.press += (Math.min(1, hits / 13) - this.press) * Math.min(1, h * 12);

    this.stepEars(h, ax, ay);
  }

  // 耳朵尖端用彈簧掛在頭上，會慢半拍。碰到邊框就沿著框攤平，並輕輕把頭頂開
  stepEars(h, ax, ay) {
    const k = 19 * 19, damp = 2 * 0.22 * 19;
    this.earX = this.earY = 0;
    for (const t of this.ears) {
      const g = this.at(t.side * BODY_R * 0.6, -BODY_R * 1.42), gr = Math.hypot(g.x, g.y), over = gr - WALL;
      if (over > 0) {
        const nx = g.x / gr, ny = g.y / gr, ox = g.x - this.x, oy = g.y - this.y;
        // 朝耳朵原本歪的那一側攤開
        const s = Math.max(-1, Math.min(1, (2.4 * (nx * oy - ny * ox)) / Math.hypot(ox, oy)));
        g.x = nx * WALL - ny * s * over * 1.05; g.y = ny * WALL + nx * s * over * 1.05;
        this.earX -= nx * over * EAR_PUSH; this.earY -= ny * over * EAR_PUSH;
      }
      t.vx += h * (ax * 0.5 - k * (t.x - g.x) - damp * (t.vx - this.vx));
      t.vy += h * (ay * 0.5 - k * (t.y - g.y) - damp * (t.vy - this.vy));
      t.x += t.vx * h; t.y += t.vy * h;
      const r = Math.hypot(t.x, t.y);
      if (r > WALL) {
        const nx = t.x / r, ny = t.y / r, vn = t.vx * nx + t.vy * ny;
        t.x = nx * WALL; t.y = ny * WALL;
        if (vn > 0) { t.vx -= vn * nx; t.vy -= vn * ny; }
      }
    }
  }

  // 身體座標 → 螢幕中心座標（跟著身體一起被壓扁）
  at(x, y) {
    const m = this.m;
    return { x: this.x + m[0] * x + m[2] * y, y: this.y + m[1] * x + m[3] * y };
  }
}
