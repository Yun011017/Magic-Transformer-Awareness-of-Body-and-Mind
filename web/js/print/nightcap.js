// 列印用的小睡帽：網頁上的帽子只是一片錐面加一圈帽簷，兩者沒有相連，列印時會各自滑開、被頭頂穿破。
// 這裡依帽簷的形狀重建成一整塊實心的帽子：底邊整圈埋進帽簷，帽身每一處都高過頭頂。
// 分開印時，引擎會再依頭形把裡面挖空；一體成型時直接和頭合在一起。
const OWN = 'rabbit_nightcap', N = 14, LEVELS = [0, 0.14, 0.3, 0.48, 0.66, 0.84];

export function nightcap(input, wall) {
  const { parts } = input, mine = parts.filter((p) => p.own === OWN); if (!mine.length) return;
  // 最大的錐面（淡紫色）是帽身、奶油色的一圈是帽簷、另一個是星星
  const width = (p) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < p.P.length; i += 3) { lo = Math.min(lo, p.P[i]); hi = Math.max(hi, p.P[i]); } return hi - lo; };
  const [a, b] = [...mine].sort((p, q) => width(q) - width(p)), cone = a.P.length < b.P.length ? a : b, band = cone === a ? b : a;

  // 帽簷：依角度找出中線（內外緣的中間）和上下緣
  const O = [0, 0, 0]; { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < band.P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], band.P[i]); hi[i % 3] = Math.max(hi[i % 3], band.P[i]); } for (let k = 0; k < 3; k++) O[k] = (lo[k] + hi[k]) / 2; }
  const rim = Array.from({ length: N }, (_, i) => {
    const t = (i / N) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t); let r0 = 1e9, r1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let j = 0; j < band.P.length; j += 9) for (let e = 0; e < 3; e++) { // 帽簷的邊和這個方向的交點
      const p = j + e * 3, q = j + ((e + 1) % 3) * 3, d = (k) => (band.P[k] - O[0]) * c - (band.P[k + 2] - O[2]) * s, f = d(p) / (d(p) - d(q)); if (!(f >= 0 && f <= 1)) continue;
      const v = [0, 1, 2].map((k) => band.P[p + k] + (band.P[q + k] - band.P[p + k]) * f), r = (v[0] - O[0]) * s + (v[2] - O[2]) * c; if (r <= 0) continue;
      r0 = Math.min(r0, r); r1 = Math.max(r1, r); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]);
    }
    return { s, c, r: (r0 + r1) / 2, y0, y1 };
  });
  const base = rim.reduce((q, v) => q + v.y1, 0) / N, low = rim.reduce((q, v) => q + v.y0, 0) / N;
  let tip = [0, -1e9, 0]; for (let i = 0; i < cone.P.length; i += 3) if (cone.P[i + 1] > tip[1]) tip = Array.from(cone.P.slice(i, i + 3));

  // 頭的表面：從帽簷中心往外射線，帽子的點不夠遠就推出去
  const head = parts.filter((p) => p.own === 'body' && /^(body|head|head_tip|bell|bell_dome)$/.test(p.name)), C = [O[0], low, O[2]];
  const lid = parts.filter((p) => p.name === 'shell_lid');
  const reach = (d, list = head, far = 0, pick = Math.max) => { for (const { P } of list) for (let i = 0; i < P.length; i += 9) {
    const e1 = [0, 1, 2].map((k) => P[i + 3 + k] - P[i + k]), e2 = [0, 1, 2].map((k) => P[i + 6 + k] - P[i + k]), h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(det) < 1e-12) continue;
    const s = [0, 1, 2].map((k) => C[k] - P[i + k]), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (v < 0 || u + v > 1) continue;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; if (t > 0) far = pick(far, t);
  } return far; };
  // 往外推到離頭至少 gap；貝貝的上蓋就在頭後面，帽子最多靠到上蓋內側，不從殼背後穿出去
  const clear = (p, gap = wall) => { const d = p.map((v, k) => v - C[k]), l = Math.hypot(...d) || 1e-9, n = d.map((v) => v / l), r = Math.min(Math.max(l, gap === null ? 0 : reach(n) + gap), reach(n, lid, 1e9, Math.min)); return r === l ? p : C.map((v, k) => v + n[k] * r); };

  // 帽身：底邊在帽簷中線，往上慢慢收，帽尖往旁邊彎
  const H = tip[1] - base, ring = (f) => rim.map((q) => { const k = 1 - f ** 1.25, y = q.y1 + (base - q.y1) * f + (H + 0.05) * f - 0.05 * f ** 3; return clear([O[0] + q.s * q.r * k + (tip[0] - O[0]) * f * f, y, O[2] + q.c * q.r * k + (tip[2] - O[2]) * f]); });
  const edge = (f, gap) => rim.map((q) => clear([O[0] + q.s * q.r, q.y0 + (q.y1 - q.y0) * f, O[2] + q.c * q.r], gap)), foot = edge(0.3, null), top0 = edge(0.9, wall * 0.2);
  const rings = [foot, top0, ...LEVELS.slice(1).map(ring)], P = [], K = [], col = Array.from(cone.C.slice(0, 3)), tri = (...v) => { for (const p of v) { P.push(...p); K.push(...col); } };
  const mid = [O[0], foot.reduce((q, v) => q + v[1], 0) / N, O[2]];
  for (let i = 0; i < N; i++) {
    const n = (i + 1) % N; tri(mid, foot[n], foot[i]); tri(rings.at(-1)[i], rings.at(-1)[n], tip);
    for (let r = 0; r + 1 < rings.length; r++) { const [u, v] = [rings[r], rings[r + 1]]; tri(u[i], u[n], v[n]); tri(u[i], v[n], v[i]); }
  }
  cone.P = Float32Array.from(P); cone.C = Float32Array.from(K);

  // 幾乎整塊埋在頭和帽子裡的小背棘拿掉，不然只會冒出一個小尖點
  const inHat = (x, y, z) => { let n = 0; for (let i = 0; i < P.length; i += 9) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.slice(i, i + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue; const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u >= 0 && v >= 0 && u + v <= 1 && u * ay + v * by + (1 - u - v) * cy > y) n++; } return n % 2 === 1; };
  const inHead = (...p) => { const d = p.map((v, k) => v - C[k]), l = Math.hypot(...d) || 1e-9; return reach(d.map((v) => v / l)) > l; };
  input.parts = parts.filter((p) => {
    if (p.own !== 'body' || !/^crest/.test(p.name)) return true;
    let n = 0, all = 0, hat = 0; for (let i = 0; i < p.P.length; i += 3) { const q = p.P.slice(i, i + 3), h = inHat(...q); all++; if (h) hat++; if (h || inHead(...q)) n++; }
    return !hat || n < all * 0.6;
  });

  // 額頭的寶石如果被帽子蓋住一半，就整顆往外移，嵌在帽子正面
  const box = (Q) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < Q.length; i++) { lo[i % 3] = Math.min(lo[i % 3], Q[i]); hi[i % 3] = Math.max(hi[i % 3], Q[i]); } return { lo, hi, mid: lo.map((v, k) => (v + hi[k]) / 2) }; };
  for (const p of parts) {
    if (p.own !== 'body' || p.name !== 'crystal') continue;
    const q = box(p.P), m = q.mid; if (m[1] < (low + base) / 2 || m[2] < O[2]) continue;
    const h = Math.max(m[1], base + (q.hi[1] - q.lo[1]) * 0.35); let z = -1e9;
    for (let i = 0; i < P.length; i += 9) { // 這個高度上帽子最前面的位置
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.slice(i, i + 9), d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-12) continue;
      const u = ((by - cy) * (m[0] - cx) + (cx - bx) * (h - cy)) / d, v = ((cy - ay) * (m[0] - cx) + (ax - cx) * (h - cy)) / d; if (u < 0 || v < 0 || u + v > 1) continue; z = Math.max(z, u * az + v * bz + (1 - u - v) * cz);
    }
    if (z < -1e8) continue;
    for (let i = 0; i < p.P.length; i += 3) { p.P[i + 1] += h - m[1]; p.P[i + 2] += Math.max(0, z - m[2]); }
  }
}
