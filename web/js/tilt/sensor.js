// 手機的水平儀：把加速度計讀數換成「螢幕平面上往哪邊倒」，單位 g，右、下為正。
// 「設為水平」時記住當下的重力方向，之後只看相對的傾斜，所以平放或直立拿著都能玩。
// 韌體接上加速度計後用同一套算法（feel = 讀數取負號，再乘 levelMatrix）。

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };

// 把方向 g0 轉到「垂直指進螢幕」(0,0,-1) 的旋轉矩陣
export function levelMatrix(g0) {
  const [x, y, z] = norm(g0);
  const c = -z;
  if (c < -0.999) return [[1, 0, 0], [0, -1, 0], [0, 0, -1]];   // 螢幕朝下
  const vx = -y, vy = x, k = 1 / (1 + c);                         // g0 × (0,0,-1)
  return [
    [1 - k * vy * vy, k * vx * vy, vy],
    [k * vx * vy, 1 - k * vx * vx, -vx],
    [-vy, vx, c],
  ];
}
export const rotate = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);

export class TiltSensor {
  constructor() {
    this.down = null;      // 由方向感測得到的重力方向（裝置座標，y 朝上）
    this.feel = null;      // 重力加上移動的慣性
    this.slow = null;      // 平滑後的重力，用來設定水平
    this.level = null;
    this.listening = false;
  }

  // 要在按鈕點擊時呼叫（iPhone 會跳出授權視窗）。成功回傳 true
  async start() {
    for (const E of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) {
      if (typeof E?.requestPermission === 'function' && await E.requestPermission() !== 'granted') return false;
    }
    if (!this.listening) {
      this.listening = true;
      addEventListener('deviceorientation', (e) => this.onOrientation(e));
      addEventListener('devicemotion', (e) => this.onMotion(e));
    }
    for (let i = 0; i < 15 && !this.feel; i++) await new Promise((r) => setTimeout(r, 100));
    if (!this.feel) return false;
    this.setLevel();
    return true;
  }

  onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
    this.down = [Math.cos(b) * Math.sin(g), -Math.sin(b), -Math.cos(b) * Math.cos(g)];
    if (!this.hasMotion) this.push(this.down);
  }

  onMotion(e) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || !this.down) return;
    const v = [a.x / 9.81, a.y / 9.81, a.z / 9.81];
    // iPhone 和 Android 的正負號相反，和重力方向比對後統一
    const dot = v[0] * this.down[0] + v[1] * this.down[1] + v[2] * this.down[2];
    if (Math.abs(dot) > 0.5 && !this.sign) this.sign = Math.sign(dot);
    if (!this.sign) return;
    this.hasMotion = true;
    this.push(v.map((c) => c * this.sign));
  }

  push(v) {
    this.feel = v;
    this.slow = this.slow ? this.slow.map((c, i) => c + (v[i] - c) * 0.1) : v;
  }

  setLevel() { if (this.slow) this.level = levelMatrix(this.slow); }

  // 目前的傾斜 {x, y}
  read() {
    if (!this.level) return { x: 0, y: 0 };
    const [x, y] = rotate(this.level, this.feel);
    const a = (screen.orientation?.angle ?? 0) * Math.PI / 180, sx = x, sy = -y;   // 螢幕座標 y 朝下
    return { x: sx * Math.cos(a) + sy * Math.sin(a), y: -sx * Math.sin(a) + sy * Math.cos(a) };
  }
}
