// 貝貝和浮光魟的泡泡頭罩（只影響列印平台）：頭罩會卡在貝殼或雙翼上，印出來像破掉。
// 列印時改成鐘形玻璃罩，把整隻罩在裡面，罩口站在底座上。輸入、輸出都是網頁模型座標（Y 軸朝上）。
export const JAR = 'axolotl_bubble_helmet';
const N = 48, WALL = 1.6, AIR = 2.5, LIP = 1.4, BAND = 3; // 邊數；罩壁、和模型的距離、罩口外緣加寬、罩口高度（mm）

// 拿掉頭罩，回傳它的玻璃和圓環顏色
export function takeJar(out) {
  const old = out.parts.filter((p) => p.own === JAR); if (!['beibei', 'ray'].includes(out.petId) || !old.length) return null;
  out.parts = out.parts.filter((p) => p.own !== JAR);
  const color = (p) => p && Array.from(p.C.slice(0, 3));
  const glass = color(old.find((p) => p.clear)) || [0.86, 0.96, 1];
  return { glass, rim: color(old.find((p) => !p.clear)) || glass };
}

// perMM：1 mm 佔總高的比例
export function putJar(out, colors, perMM) {
  const legs = out.floating ? Math.max(3, 0.05 / perMM) + 1.5 : 0; // 漂浮角色下面留支撐柱的高度（mm）
  let lo = Infinity, hi = -Infinity; const far = Array.from({ length: 96 }, () => ({ d: -Infinity }));
  const dirs = far.map((_, i) => [Math.cos((i / 96) * Math.PI * 2), Math.sin((i / 96) * Math.PI * 2)]);
  for (const { P } of out.parts) for (let i = 0; i < P.length; i += 3) {
    lo = Math.min(lo, P[i + 1]); hi = Math.max(hi, P[i + 1]);
    dirs.forEach(([a, b], k) => { const d = P[i] * a + P[i + 2] * b; if (d > far[k].d) far[k] = { d, x: P[i], z: P[i + 2] }; });
  }
  // 由上往下看的最小外接圓
  let cx = 0, cz = 0; for (const q of far) { cx += q.x / 96; cz += q.z / 96; }
  const most = () => far.reduce((m, q) => { const d = Math.hypot(q.x - cx, q.z - cz); return d > m.d ? { d, q } : m; }, { d: -1 });
  for (let i = 1; i < 2000; i++) { const { q } = most(); cx += (q.x - cx) / (i + 1); cz += (q.z - cz) / (i + 1); }
  const wide = most().d;

  // 直壁加上圓頂：直壁只留到剛好容得下貝殼的高度。總高含罩子，所以 1 mm 的大小要反覆算幾次
  let mm = (hi - lo) * perMM * 1.15, r, dome, wall, foot;
  for (let it = 0; it < 6; it++) {
    foot = lo - legs * mm; r = (wide + AIR * mm) / Math.cos(Math.PI / N); dome = r * 0.88; wall = foot + BAND * 2 * mm;
    for (const { P } of out.parts) for (let i = 0; i < P.length; i += 3) {
      const q = Math.min(1, (Math.hypot(P[i] - cx, P[i + 2] - cz) + AIR * mm) / (r * Math.cos(Math.PI / N)));
      wall = Math.max(wall, P[i + 1] + AIR * mm - dome * Math.sqrt(1 - q * q));
    }
    mm = (wall + dome + WALL * mm - foot) * perMM;
  }
  const t = WALL * mm, line = [], arc = 14; // 剖面：從內側頂點往下到罩口，再從外側往上
  for (let i = 0; i <= arc; i++) { const a = (1 - i / arc) * Math.PI / 2; line.push([r * Math.cos(a), wall + dome * Math.sin(a), 0]); }
  line.push([r, foot, 1], [r + t + LIP * mm, foot, 1], [r + t + LIP * mm, foot + BAND * mm, 1], [r + t, foot + (BAND + LIP) * mm, 0]);
  for (let i = 0; i <= arc; i++) { const a = (i / arc) * Math.PI / 2; line.push([(r + t) * Math.cos(a), wall + (dome + t) * Math.sin(a), 0]); }
  line[0][0] = line.at(-1)[0] = 0;
  const P = [], C = [], at = ([d, y], k) => { const a = ((k % N) / N) * Math.PI * 2; return [cx + d * Math.cos(a), y, cz + d * Math.sin(a)]; };
  const tri = (c, ...v) => { for (const p of v) { P.push(...p); C.push(...c); } };
  for (let i = 0; i + 1 < line.length; i++) for (let k = 0; k < N; k++) {
    const a = line[i], b = line[i + 1], c = a[2] ? colors.rim : colors.glass;
    if (b[0]) tri(c, at(a, k), at(b, k), at(b, k + 1));
    if (a[0]) tri(c, at(a, k), at(b, k + 1), at(a, k + 1));
  }
  out.parts.push({ key: `${JAR}/jar`, name: 'jar', own: JAR, on: '', bead: false, clear: true, P: Float32Array.from(P), C: Float32Array.from(C) });
  out.names = { ...out.names, [JAR]: '透明玻璃罩' };
  out.jar = { own: JAR, x: cx, z: cz, r: r * Math.cos(Math.PI / N), out: r + t + LIP * mm };
}
