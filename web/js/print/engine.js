// 列印平台的建模核心：把網頁角色（一堆三角形零件）重做成可以 3D 列印的封閉實體。
// 不碰 DOM，worker 和 Node 測試都能用。
//   buildPrint(Manifold, input, opts, progress) → { pieces, risks, warnings, … }
//   input.parts：[{ key, name, own, bead, clear, P, C }]，P 是模型座標（Y 軸朝上），C 是 sRGB 0–1
// 流程：外形調整 → 換算成 mm、Z 軸朝上 → 薄面加厚、細件加粗、尖端修鈍 → 重新量寬度判斷風險
//      → 大件分開 → 懸空的配件貼到表面、合成一體並補連接
//      → 底部貼平／底座 → 做卡榫、確認裝得上 → 匯出前檢查
import { weld, components, openEdges, bounds, volumeArea, flipAll, offsetNormals, moved, wallSamples, median, capHoles, solidify, prism, box, surfacePoints, PointGrid, blunt, sharpCorners, flatness } from './geom.js';
import { reshape } from './shape.js?v=2';
import { JAR } from './jar.js';

export const RULES = {
  sheet: 1.2, // 沒厚度的面加到 1.2 mm
  line: 1.2, // 線條、小零件加粗的目標
  relief: 1, reliefMin: 0.8, // 臉上的線條背面整條長在身體裡，不會斷，粗細照網頁、不加太粗
  pole: 3, // 分開印大件的支柱
  bead: 1.6, // 珠子加粗的目標
  grow: 0.8, growRatio: 1.5, // 加粗上限：最多 +0.8 mm、最多變成原本的 2.5 倍；再粗就會糊成一團
  fail: 0.8, weak: 1.2, // <0.8 印不出；0.8–1.2 易失敗
  tip: 1.1, // 尖端修成的圓頭半徑（80 mm 高時；其他尺寸依比例，最少 0.8）
  gemTip: 0.4, // 寶石的角只稍微收一點（80 mm 高時，其他尺寸依比例），切面和輪廓要保留
  embed: 0.55, // 貼到表面時沉進去的深度，印出來才黏得住
  gap: 0.2, // 卡榫與分件的間隙（每一側）
  peg: 3.2, pegDepth: 5,
};
// 分開印的大件
export const SPLIT = ['bakery_awning', 'dew_umbrella', 'axolotl_bubble_helmet', 'rabbit_nightcap', 'jelly_clear_hat', 'snail_leaf_cap'];
const WHOLE = new Set(['rabbit_nightcap']), HEAD = /^(body|head|head_tip|bell|bell_dome|bell_rim)$/; // 會被其他部位割出缺口時就不分開印
const SHEER = new Set(['dew_umbrella', 'jelly_clear_hat']); // 透明的部分（傘面、帽身）和玻璃罩用同樣的呈現方式
const GLASS = [0xdc / 255, 0xf5 / 255, 1];
const SOLID = new Set(['bell_dome']); // 本體上本來就要封成實心的罩子
const STRUT = [0.86, 0.83, 0.92], BASE = [0.88, 0.85, 0.95];
const EPS = 0.02; // 小於這個體積（mm³）的碎屑不算零件

export function buildPrint(M, input, opts = {}, progress = () => {}) {
  const o = { height: 80, base: 'auto', delFail: false, delWeak: false, omit: [], splitClear: false, bed: [256, 256, 256], ...opts };
  const { Manifold } = M, uni = (list) => (list.length === 1 ? list[0] : Manifold.union(list));
  const warnings = [], infos = [];
  const omit = new Set(o.omit);

  // ---------- 0. 外形調整（貝貝坐進殼裡、魟魚重建） ----------
  if (!input.shaped) input = reshape(input, RULES.sheet / o.height);
  // 傘面、透明帽身和玻璃罩同一種顏色，才看得出是同一種透明材料
  input = { ...input, parts: input.parts.map((p) => (p.clear && SHEER.has(p.own) ? { ...p, C: Float32Array.from(p.C, (_, i) => GLASS[i % 3]) } : p)) };

  // ---------- 1. 換算 ----------
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of input.parts) { const b = bounds(p.P); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.lo[k]); hi[k] = Math.max(hi[k], b.hi[k]); } }
  const s = o.height / (hi[1] - lo[1]), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
  const toMM = (P) => { const Q = new Float64Array(P.length); for (let i = 0; i < P.length; i += 3) { Q[i] = (P[i] - cx) * s; Q[i + 1] = -(P[i + 2] - cz) * s; Q[i + 2] = (P[i + 1] - lo[1]) * s; } return Q; };
  const src = input.parts.map((p) => ({ ...p, Q: toMM(p.P) }));
  const ctr = [0, 0, 0]; let cn = 0;
  for (const p of src) if (p.own === 'body') for (let i = 0; i < p.Q.length; i += 3) { for (let k = 0; k < 3; k++) ctr[k] += p.Q[i + k]; cn++; }
  for (let k = 0; k < 3; k++) ctr[k] /= cn || 1;

  // ---------- 2. 每個零件：加厚、加粗、量寬度 ----------
  const toMan = (m) => {
    // 位置相同、顏色不同的角拆成不同頂點，再用 merge 告訴 Manifold 它們是同一點
    const vp = [], tri = new Uint32Array(m.F.length), first = new Map(), seen = new Map(), mf = [], mt = [];
    for (let i = 0; i < m.F.length; i++) {
      const v = m.F[i], r = m.K[i * 3], g = m.K[i * 3 + 1], b = m.K[i * 3 + 2], key = `${v},${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)}`;
      let id = seen.get(key);
      if (id === undefined) {
        id = vp.length / 6; seen.set(key, id); vp.push(m.V[v * 3], m.V[v * 3 + 1], m.V[v * 3 + 2], r, g, b);
        if (first.has(v)) { mf.push(id); mt.push(first.get(v)); } else first.set(v, id);
      }
      tri[i] = id;
    }
    const mesh = new M.Mesh({ numProp: 6, vertProperties: new Float32Array(vp), triVerts: tri, mergeFromVert: new Uint32Array(mf), mergeToVert: new Uint32Array(mt) });
    const man = new M.Manifold(mesh);
    // 網頁模型的細分遠超過噴頭解析度：先化簡（誤差 0.02 mm 內），合成才不會慢
    return (man.numTri() > 300 ? man.simplify(0.02) : man).asOriginal();
  };
  const solid = (m) => { if (volumeArea(m).vol < 0) flipAll(m); return toMan(m); };
  // 建不成封閉實體時的備案：用外包的凸形代替
  const hullOf = (m) => { const pts = []; for (let i = 0; i < m.V.length; i += 3) pts.push([m.V[i], m.V[i + 1], m.V[i + 2]]); const c = m.K.slice(0, 3); return M.Manifold.hull(pts).setProperties(3, (n) => { n[0] = c[0]; n[1] = c[1]; n[2] = c[2]; }).asOriginal(); };

  // 片狀造型的尖角用三個小斜面削成圓角
  const chamfer = (m) => {
    const cuts = sharpCorners(m, tipR); if (!cuts.length) return m;
    try {
      if (volumeArea(m).vol < 0) flipAll(m);
      const v0 = volumeArea(m).vol, man = solid(m).subtract(uni(cuts.map((c) => solid(prism(c.p, c.p.map((v, k) => v + c.n[k] * 20), 60, 60, 4, c.color))))), q = man.getMesh();
      if (man.volume() < v0 * 0.7 || man.decompose().length !== 1) return m;
      const P = [], C = []; for (const v of q.triVerts) { P.push(...q.vertProperties.slice(v * 6, v * 6 + 3)); C.push(...q.vertProperties.slice(v * 6 + 3, v * 6 + 6)); }
      const w = weld(P, C, 1e-4); if (openEdges(w).length) return m;
      stat.tips += cuts.length / 3; return w;
    } catch { return m; }
  };

  const units = []; // 每一塊實體：{ man, mesh, part, w, cls, kind }
  const stat = { sheet: 0, fat: 0, cap: 0, hull: 0, tips: 0, settled: 0 }, tipR = Math.max(0.8, (RULES.tip * o.height) / 80);
  const soft = (m, gem = false) => { const q = blunt(m, tipR, gem ? (RULES.gemTip * o.height) / 80 : 0); stat.tips += q.tips; return q; };
  src.forEach((p, pi) => {
    if (pi % 40 === 0) progress(`處理零件 ${pi + 1}／${src.length}`, 0.05 + 0.35 * (pi / src.length));
    for (let c of components(weld(p.Q, p.C))) {
      if (c.F.length < 3) continue;
      const size = Math.max(...bounds(c.V).size);
      if (size < 0.02) continue;
      let kind = 'keep', h = wallSamples(c);
      const open = openEdges(c).length > 0;
      let sheet = false;
      if (open && !SOLID.has(p.name)) sheet = h.filter((x) => x < 4).length < h.length / 2 && size > 4;
      if (open && !sheet) {
        const k = capHoles(c), q = volumeArea(k);
        if (Math.abs(q.vol) < q.area * 0.02) sheet = true; // 本來就是平的小片，補起來也沒有體積
        else { c = k; stat.cap++; h = wallSamples(c); }
      }
      let w;
      // 分開印的帽子、罩子往外加厚，裡面才不會擠到頭；其他往內
      if (sheet) { c = solidify(soft(c), RULES.sheet, ctr, SPLIT.includes(p.own)); kind = 'sheet'; stat.sheet++; w = RULES.sheet; } else {
        if (volumeArea(c).vol < 0) { flipAll(c); h = wallSamples(c); }
        w = median(h);
        // 分開印的大件：直立的支柱（傘柄、遮棚柱）要撐住整件，加粗到 3 mm
        const e = bounds(c.V).size, pole = SPLIT.includes(p.own) && e[2] > 5 && e[2] > 2.5 * Math.max(e[0], e[1]) && Math.max(e[0], e[1]) < 5;
        const target = pole ? RULES.pole : p.bead ? RULES.bead : p.relief ? RULES.relief : RULES.line;
        let left = pole ? 3 : Math.min(RULES.grow, w * RULES.growRatio);
        if (w < target - 0.03 && !SOLID.has(p.name)) {
          for (let it = 0; it < 4 && w < target - 0.03 && left > 0.01; it++) {
            const d = Math.min(target - w, left); left -= d;
            c = moved(c, offsetNormals(c), d / 2); w = median(wallSamples(c));
          }
          kind = 'fat'; stat.fat++;
        }
        c = p.own === input.jar?.own ? c : p.gem ? soft(c, true) : chamfer(soft(c)); // 寶石的切面和稜線要清楚，不削斜面
      }
      const cls = w < RULES.fail ? 'fail' : w < (p.relief ? RULES.reliefMin : RULES.weak - 0.04) ? 'weak' : 'ok';
      let man;
      try { man = solid(c); if (man.volume() <= 0) throw 0; } catch { try { man = hullOf(c); stat.hull++; } catch { continue; } if (man.volume() < 1e-4) continue; }
      // 同一個零件裡疊在同一位置的重複殼（例如花瓣共用的花心）只留一個，不然合成會切出幾十萬個碎面
      const q = man.boundingBox(), vol = man.volume();
      if (units.some((u) => u.part.own === p.own && u.part.name === p.name && Math.abs(u.vol - vol) < vol * 0.08 && u.box.min.every((v, k) => Math.abs(v - q.min[k]) < 0.05) && u.box.max.every((v, k) => Math.abs(v - q.max[k]) < 0.05))) continue;
      units.push({ man, mesh: c, part: p, w, cls, kind, id: man.originalID(), box: q, vol });
    }
  });

  // ---------- 3. 依勾選拿掉風險零件 ----------
  const dropped = units.filter((u) => u.part.own !== undefined && (omit.has(u.part.key + '|' + u.cls) || (o.delFail && u.cls === 'fail') || (o.delWeak && u.cls === 'weak')));
  const dropSet = new Set(dropped), keep = units.filter((u) => !dropSet.has(u));
  if (!keep.length) throw new Error('所有零件都被刪除了');

  // ---------- 4. 分成一體的本體和分開印的件 ----------
  // 由裡到外裝：帽子先戴，雨傘和遮棚其次，罩子最後才罩上去；順序反了，裡面的配件會被罩子擋掉整件消失
  const layer = (own) => (own === JAR ? 2 : own === 'dew_umbrella' || own === 'bakery_awning' ? 1 : 0);
  const jar = input.jar, owns = [...new Set(keep.map((u) => u.part.own))].sort((a, b) => layer(a) - layer(b));
  const clearOwn = (own) => keep.some((u) => u.part.own === own && u.part.clear);
  const wantSplit = owns.filter((w) => w !== 'body' && !(o._keep || []).includes(w) && (SPLIT.includes(w) || (o.splitClear && clearOwn(w))));
  const pos = (man) => man.decompose().filter((c) => c.volume() > EPS).sort((a, b) => b.volume() - a.volume());
  const arr = (man) => { const g = man.getMesh(), n = g.numProp, V = new Float64Array((g.vertProperties.length / n) * 3); for (let i = 0, j = 0; i < g.vertProperties.length; i += n) { V[j++] = g.vertProperties[i]; V[j++] = g.vertProperties[i + 1]; V[j++] = g.vertProperties[i + 2]; } return { V, F: g.triVerts, g, n }; };
  const strutIds = new Set();

  // 懸空的配件不用長柱子撐著：整塊移到最近的表面貼住。小的往大的靠，零散的小件先自己併成一塊再一起移
  function settle(us) {
    const info = { n: 0, max: 0, list: [], man: uni(us.map((u) => u.man)) }; if (us.length < 2) return info;
    const of = new Map(us.map((u) => [u.id, u])), isl = pos(info.man).map((man) => { const a = arr(man); return { list: [...new Set(a.g.runOriginalID.filter((_, k) => a.g.runIndex[k + 1] > a.g.runIndex[k]))].map((id) => of.get(id)).filter(Boolean), pts: surfacePoints(a.V, a.F, 12000, 3), vol: man.volume() }; });
    if (isl.length < 2) return info;
    let C = isl.map((c) => ({ ...c, own: c.list.every((u) => u.part.own === c.list[0].part.own) ? c.list[0].part.own : '' }));
    let skin = null;
    for (let round = 0; round < 40 && C.length > 1; round++) {
      const grid = new PointGrid(1.5); C.forEach((c, i) => grid.add(c.pts, i));
      const closest = (c, ok, limit = Infinity) => { const step = Math.max(1, Math.floor(c.pts.length / 3 / 900)) * 3; let b = null; for (let j = 0; j < c.pts.length; j += step) { const r = grid.nearest(c.pts[j], c.pts[j + 1], c.pts[j + 2], ok, b ? b.d : limit); if (r && (!b || r.d < b.d)) b = { ...r, a: c.pts.slice(j, j + 3) }; } return b; };
      const want = [];
      C.forEach((c, i) => {
        let b = closest(c, (l) => l !== i);
        // 離表面還有一段距離時，同一件配飾的零件先併起來，才不會各走各的
        if (b && b.d > 1 && c.own !== 'body') { const m = closest(c, (l) => l !== i && C[l].own === c.own, Math.max(2.5, b.d * 1.3)); if (m) b = m; }
        if (b && (c.vol < C[b.label].vol || (c.vol === C[b.label].vol && i > b.label))) want.push({ i, ...b });
      });
      want.sort((x, y) => x.d - y.d);
      const used = new Set(), still = new Set(), into = new Map();
      for (let w of want) {
        if (used.has(w.i) || still.has(w.i) || used.has(w.label)) continue;
        used.add(w.i); still.add(w.label); into.set(w.i, w.label);
        const c = C[w.i];
        if (w.d > 1 && C[w.label].own !== c.own && lean(c, w, grid)) w = { ...closest(c, (l) => l === w.label), i: w.i };
        const mid = [0, 1, 2].map((k) => { let t = 0; for (let j = k; j < c.pts.length; j += 3) t += c.pts[j]; return t / (c.pts.length / 3); });
        let d = w.p.map((v, k) => v - w.a[k]), l = w.d; if (l < 0.15) { d = w.a.map((v, k) => v - mid[k]); l = Math.hypot(...d) || 1; }
        const go = w.d + RULES.embed, t = d.map((v) => (v / l) * go);
        for (let j = 0; j < c.pts.length; j++) c.pts[j] += t[j % 3];
        for (const u of c.list) u.shift = (u.shift || [0, 0, 0]).map((v, k) => v + t[k]);
        if (w.d > 0.3 && C[w.label].own !== c.own) { skin ||= uni(us.filter((u) => u.part.own === 'body').map((u) => u.man)); drape(c, d.map((v) => -v / l), skin); }
        info.n++; info.max = Math.max(info.max, w.d); globalThis.DBG && info.list.push(`${c.list[0].part.key}×${c.list.length}→${C[w.label].list[0].part.key} ${w.d.toFixed(1)}`);
      }
      if (!used.size) break;
      for (const [i, j] of into) { const a = C[i], b = C[j]; b.list.push(...a.list); for (const v of a.pts) b.pts.push(v); b.vol += a.vol; if (a.own !== b.own) b.own = ''; }
      C = C.filter((_, i) => !used.has(i));
    }
    for (const u of us) bake(u);
    if (info.n) info.man = uni(us.map((u) => u.man));
    return info;
  }

  function bake(u) { const t = u.shift; if (!t) return; u.man = u.man.translate(...t); u.mesh = { ...u.mesh, V: u.mesh.V.map((v, i) => v + t[i % 3]) }; u.shift = null; }
  // 扁平的配件（星圖冊、徽章）側著懸空時，先轉成平貼表面的角度再移過去
  function lean(c, w, grid) {
    if (!c.own || c.own === 'body' || Math.max(...bounds(c.pts).size) < 5) return false;
    const f = flatness(c.pts); if (f.thin > 0.1 || f.mid < 0.15) return false;
    const q = grid.nearest(...f.center, (l) => l === w.label), out = f.center.map((v, k) => (v - q.p[k]) / (q.d || 1)); let a = f.axis, cos = a[0] * out[0] + a[1] * out[1] + a[2] * out[2];
    if (cos < 0) { a = a.map((v) => -v); cos = -cos; }
    if (cos > 0.9) return false;
    const x = [a[1] * out[2] - a[2] * out[1], a[2] * out[0] - a[0] * out[2], a[0] * out[1] - a[1] * out[0]], k = 1 / (1 + cos), m = f.center;
    const turn = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? cos : 0) + x[i] * x[j] * k + (i === j ? 0 : (j === (i + 1) % 3 ? -1 : 1) * x[3 - i - j])));
    const go = (P) => { for (let i = 0; i < P.length; i += 3) { const v = [P[i] - m[0], P[i + 1] - m[1], P[i + 2] - m[2]]; for (let r = 0; r < 3; r++) P[i + r] = m[r] + turn[r][0] * v[0] + turn[r][1] * v[1] + turn[r][2] * v[2]; } return P; };
    const at = go([0, 0, 0]); go(c.pts);
    for (const u of c.list) { bake(u); u.man = u.man.transform([turn[0][0], turn[1][0], turn[2][0], 0, turn[0][1], turn[1][1], turn[2][1], 0, turn[0][2], turn[1][2], turn[2][2], 0, ...at, 1]); u.mesh = { ...u.mesh, V: go(Array.from(u.mesh.V)) }; }
    globalThis.DBG && console.log('lean', c.list[0].part.key, (Math.acos(cos) * 57.3).toFixed(0));
    return true;
  }

  // 貼住之後，扁平又軟的配件（蝴蝶結、緞帶）順著表面彎，兩端才不會翹在半空中
  function drape(c, out, skin) {
    const f = flatness(c.pts), size = Math.max(...bounds(c.pts).size); if (!c.own || c.own === 'body' || f.thin > 0.1 || f.mid < 0.04 || size < 5 || size > o.height * 0.45) return;
    if (Math.abs(f.axis[0] * out[0] + f.axis[1] * out[1] + f.axis[2] * out[2]) < 0.8) return;
    const dot = (P, i) => P[i] * out[0] + P[i + 1] * out[1] + P[i + 2] * out[2], down = (P, i) => { const p = [P[i], P[i + 1], P[i + 2]], h = skin.rayCast(p.map((v, k) => v + out[k] * 40), p.map((v, k) => v - out[k] * 40)); return h.length ? dot(h[0].position, 0) : null; };
    const all = []; for (let i = 0; i < c.pts.length; i += 3 * Math.max(1, Math.floor(c.pts.length / 1500))) all.push(dot(c.pts, i)); all.sort((a, b) => a - b);
    const back = all[Math.floor(all.length * 0.03)], hs = []; for (let i = 0; i < c.pts.length; i += 3 * Math.max(1, Math.floor(c.pts.length / 600))) { const h = down(c.pts, i); if (h !== null) hs.push(h); }
    if (hs.length < 20) return; const lo = Math.min(...hs), hi = Math.max(...hs); if (hi - lo < 0.6 || hi - lo > size * 0.36) return;
    const bend = (P) => { for (let i = 0; i < P.length; i += 3) { const h = down(P, i), t = (h === null ? lo : h) - RULES.embed - back; for (let k = 0; k < 3; k++) P[i + k] += out[k] * t; } return P; }, next = [];
    for (const u of c.list) { bake(u); const mesh = { ...u.mesh, V: bend(Array.from(u.mesh.V)) }; try { const man = solid(mesh); if (man.volume() < u.man.volume() * 0.6) return; next.push([u, mesh, man]); } catch { return; } }
    for (const [u, mesh, man] of next) { u.mesh = mesh; u.man = man; u.id = man.originalID(); }
    bend(c.pts); globalThis.DBG && console.log('drape', c.own, (hi - lo).toFixed(1), 'size', size.toFixed(1));
  }

  // 把分離的塊用短柱接成一塊
  function connect(U) {
    const made = []; let first = 0, maxGap = 0;
    for (let it = 0; it < 30; it++) {
      const C = pos(U.simplify(0.01)); // 只靠一點點邊碰在一起的也算沒接好
      if (!it) first = C.length;
      if (C.length <= 1) return { man: C[0] || U, first, made, maxGap };
      const grid = new PointGrid(1.5), pts = C.map((c, i) => { const a = arr(c), q = surfacePoints(a.V, a.F, i ? 6000 : 60000, 3); grid.add(q, i); return { q, a, size: Math.max(...bounds(a.V).size) }; });
      const add = [];
      for (let i = 1; i < C.length; i++) {
        const { q, a, size } = pts[i], step = Math.max(1, Math.floor(q.length / 3 / 700)) * 3;
        const near = (ok) => { let b = null; for (let j = 0; j < q.length; j += step) { const r = grid.nearest(q[j], q[j + 1], q[j + 2], ok, b ? b.d : Infinity); if (r && (!b || r.d < b.d)) b = { ...r, a: q.slice(j, j + 3) }; } return b; };
        let b = near((l) => l !== i); if (!b) continue;
        // 大塊優先接到本體，不要橫著接到旁邊的小零件
        if (size > o.height * 0.15 && b.label !== 0) { const m = near((l) => l === 0); if (m && m.d < Math.max(3, b.d * 1.6)) b = m; }
        const col = Array.from(a.g.vertProperties.slice(3, 6)), R = size < 3 ? 0.5 : size < 12 ? 0.8 : size < 30 ? 1.4 : 2.6;
        const joints = [b];
        if (size > 12) { // 大塊接兩點才不會轉動
          let c = null;
          for (let j = 0; j < q.length; j += step) { if (Math.hypot(q[j] - b.a[0], q[j + 1] - b.a[1], q[j + 2] - b.a[2]) < size * 0.45) continue; const r = grid.nearest(q[j], q[j + 1], q[j + 2], (l) => l !== i, c ? c.d : Math.max(1, b.d)); if (r && (!c || r.d < c.d)) c = { ...r, a: q.slice(j, j + 3) }; }
          if (c) joints.push(c);
        }
        for (const t of joints) {
          const e = size < 3 ? 0.6 : Math.min(1, 0.6 + R * 0.3), d = t.d > 1e-3 ? [0, 1, 2].map((k) => (t.p[k] - t.a[k]) / t.d) : [0, 0, 1];
          const m = prism(t.a.map((v, k) => v - d[k] * e), t.p.map((v, k) => v + d[k] * e), R, R, 14, col), man = solid(m);
          strutIds.add(man.originalID()); add.push(man); made.push({ mesh: m, man, gap: t.d, id: man.originalID() }); maxGap = Math.max(maxGap, t.d);
        }
      }
      if (!add.length) break;
      U = uni([...C, ...add]); // 用化簡過的繼續接，後面幾輪才不會越來越慢
    }
    const C = pos(U);
    return { man: U, first, made, maxGap, failed: C.length > 1 };
  }

  progress('合成一體', 0.45);
  const mainUnits = () => keep.filter((u) => !split.includes(u.part.own));
  const split = wantSplit;
  // 接好之後再補強：每個零件往內縮 0.1 mm 還連得住才算接牢，只輕輕碰到的地方加一小段連接，印出來才不會一碰就斷
  const joinGroup = (us) => {
    const near = settle(us); stat.settled += near.n; globalThis.DBG && console.log('settle', near.n, near.max.toFixed(1), near.list.join(' | '));
    const g = { near, ...connect(near.man), units: us }, thin = (m) => { try { const q = solid(moved(m, offsetNormals(m), -0.1)); return q.volume() > EPS ? q : null; } catch { return null; } };
    const core = connect(uni([...us.map((u) => (u.w < 0.4 ? u.man : thin(u.mesh) || u.man)), ...g.made.map((t) => thin(t.mesh) || solid(t.mesh))]));
    if (!core.made.length) return g;
    return { ...g, man: pos(uni([g.man, ...core.made.map((t) => t.man)]))[0], made: [...g.made, ...core.made], weld: core.made.length };
  };
  let main = joinGroup(mainUnits());

  // 刪除零件之後才出現的懸空
  let dangling = 0;
  if (dropped.length) {
    const before = pos(uni([...mainUnits(), ...dropped.filter((u) => !split.includes(u.part.own))].map((u) => u.man))).length;
    dangling = Math.max(0, main.near.n + 1 - before);
    if (dangling) warnings.push({ id: 'dangling', text: `刪除零件後有 ${dangling} 處變成懸空，已自動移到最近的表面貼住（最遠移動 ${main.near.max.toFixed(1)} mm）。請在預覽確認位置。` });
  }

  // ---------- 5. 分開印的件：間隙、能不能裝上、卡榫 ----------
  // 本體往外脹 gap，分件扣掉它，就有固定間隙
  const fatParts = (g, d) => [...g.units.map((u) => { try { return solid(moved(u.mesh, offsetNormals(u.mesh), d)); } catch { return u.man; } }), ...g.made.map((t) => solid(moved(t.mesh, offsetNormals(t.mesh), d)))].map(part);
  const part = (man) => { let convex = false; try { convex = man.volume() > man.hull().volume() * 0.985; } catch { /* 當成凹形處理 */ } return { man: convex ? man.hull() : man.simplify(0.03), convex, b: bb(man) }; };
  const pieces = [], names = input.names || {};
  let obstacle = null, obstacleRaw = null, obsParts = [];
  const boxMan = (l, h, c = STRUT) => solid(box(l, h, c));
  const bb = (m) => { const b = m.boundingBox(); return { lo: [...b.min], hi: [...b.max] }; };
  const add3 = (d, k) => d.map((x) => x * k);
  // 沿 dir 拿下來的路上會撞到的範圍
  function sweep(piece, obs, dir) {
    const p = bb(piece), q = bb(obs), ax = dir.findIndex((x) => x), sg = dir[ax];
    const travel = Math.max(0, sg > 0 ? q.hi[ax] - p.lo[ax] : p.hi[ax] - q.lo[ax]);
    if (travel <= 0) return { obs: null, travel };
    // 只留下分件經過的那一段
    const l = p.lo.map((v) => v - 1), h = p.hi.map((v) => v + 1);
    if (sg > 0) h[ax] = q.hi[ax] + 1; else l[ax] = q.lo[ax] - 1;
    return { obs: obs.intersect(boxMan(l, h)), travel };
  }
  // 把本體沿拿下來的反方向掃過去，分件扣掉掃過的範圍就一定拿得下來。凸形零件掃出來是精確的外形，凹形的用小步距疊
  // 切出來的新表面沿用配件自己的顏色
  const tint = (man, c) => man.setProperties(3, (n) => { n[0] = c[0]; n[1] = c[1]; n[2] = c[2]; });
  function carve(piece, dir) {
    const own = Array.from(piece.getMesh().vertProperties.slice(3, 6));
    const { travel } = sweep(piece, obstacle, dir), v0 = piece.subtract(obstacle).volume(), p = bb(piece), ax = dir.findIndex((x) => x), sg = dir[ax], list = [];
    const l = p.lo.map((v) => v - 1), h = p.hi.map((v) => v + 1);
    if (sg > 0) h[ax] = 1e4; else l[ax] = -1e4;
    for (const q of obsParts) {
      if ([0, 1, 2].some((k) => q.b.lo[k] > h[k] || q.b.hi[k] < l[k])) continue;
      const len = sg > 0 ? q.b.hi[ax] - p.lo[ax] : p.hi[ax] - q.b.lo[ax];
      if (len <= 0) continue;
      if (q.convex) { list.push(M.Manifold.hull([q.man, q.man.translate(...add3(dir, -len))])); continue; }
      const near = q.man.intersect(boxMan(l, h)); if (near.isEmpty()) continue;
      // 面很多的布料先化簡再掃，誤差仍在 0.2 mm 間隙以內；最後會用原始形狀實際走一遍
      let rough = near.simplify(0.03); if (rough.numTri() > 300) rough = near.simplify(0.1);
      list.push(near, ...sweepTris(rough, dir, len));
    }
    if (!list.length || travel <= 0) { const cut = tint(obstacle, own); return { man: piece.subtract(cut), lost: 0, cut }; }
    const cut = tint(uni([obstacle, uni(list).intersect(boxMan(p.lo.map((v) => v - 9), p.hi.map((v) => v + 9)))]), own), man = piece.subtract(cut);
    return { man, lost: 1 - man.volume() / v0, cut };
  }
  // 凹形零件：每個迎面的三角面沿路徑拉成一根柱子，合起來就是精確的掃過範圍
  function sweepTris(man, dir, len) {
    const { V, F } = arr(man), out = [];
    for (let i = 0; i < F.length; i += 3) {
      const t = [0, 1, 2].map((k) => [0, 1, 2].map((j) => V[F[i + k] * 3 + j])), [u, w] = [1, 2].map((k) => t[k].map((v, j) => v - t[0][j]));
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] > -0.002) continue;
      out.push(M.Manifold.hull([...t, ...t.map((p) => p.map((v, k) => v - dir[k] * len))]));
    }
    return out;
  }
  // 實際走一遍：每一步都不能碰到本體（原始尺寸，不含間隙）
  function insertOk(piece, dir) {
    const { obs, travel } = sweep(piece, obstacleRaw, dir);
    if (!obs || obs.isEmpty()) return 0;
    let worst = 0; const n = Math.min(45, Math.max(3, Math.ceil(travel / 0.9)));
    for (let i = 0; i <= n; i++) worst = Math.max(worst, piece.translate(...add3(dir, (travel * i) / n)).intersect(obs).volume());
    return worst;
  }
  const hit = (man, a, b) => man.rayCast(a, b);
  // 找適合放方形卡榫的位置（沿 -dir 插進本體）
  function pegSpots(piece, dir) {
    const ax = dir.findIndex((x) => x), sg = dir[ax], [u, v] = [0, 1, 2].filter((k) => k !== ax), p = bb(piece), out = [];
    const half = RULES.peg / 2, FAR = 400, step = Math.max(0.8, Math.max(p.hi[u] - p.lo[u], p.hi[v] - p.lo[v]) / 45);
    const line = (a, b) => { const P = [0, 0, 0], Q = [0, 0, 0]; P[u] = Q[u] = a; P[v] = Q[v] = b; P[ax] = -sg * FAR; Q[ax] = sg * FAR; return [P, Q]; }; // 從插入端往拿下的方向
    const at = (h) => sg * h.position[ax];
    for (let a = p.lo[u] + step / 2; a < p.hi[u]; a += step) for (let b = p.lo[v] + step / 2; b < p.hi[v]; b += step) {
      const [P, Q] = line(a, b), hp = hit(piece, P, Q);
      if (hp.length < 2) continue;
      const bottom = at(hp[0]), top = at(hp[1]); let floorId = -1, base = Infinity, depth = Infinity, high = -Infinity, full = 0, ok = true;
      for (const [du, dv] of [[0, 0], [-half, -half], [half, -half], [-half, half], [half, half]]) {
        const [P2, Q2] = line(a + du, b + dv), hm = hit(obstacleRaw, P2, Q2).filter((h) => at(h) < bottom + 1.5);
        if (hm.length < 2) { ok = false; break; }
        const mt = at(hm[hm.length - 1]), mb = at(hm[hm.length - 2]);
        if (mt < base) floorId = hm[hm.length - 1].originalID; base = Math.min(base, mt); high = Math.max(high, mt); depth = Math.min(depth, mt - mb);
        if (du) { const h2 = hit(piece, P2, Q2); if (h2.length > 1 && Math.abs(at(h2[0]) - bottom) < 4) full++; }
      }
      const thick = top - bottom;
      if (!ok || thick < 0.6 || depth < 4 || high - base > 6) continue;
      if (full < 4 && thick < 4) continue; // 比卡榫細的地方，只有直立支柱可以套上接腳
      const g = bottom - base; if (g > 14) continue;
      out.push({ a, b, pinCol: colorOf(hp[0].originalID), holeCol: colorOf(floorId), base, top: full < 4 ? Math.min(top, bottom + 3) : top + 2, collar: full < 4, bottom, gap: g, d: Math.min(RULES.pegDepth, depth - 1.5), score: g - Math.min(4, thick) * 0.4, u, v, ax, sg });
    }
    // 直立支柱：接腳對準柱子中心
    for (const t of out) if (t.collar) { const n = out.filter((q) => q.collar && Math.hypot(q.a - t.a, q.b - t.b) < 2.4); t.a2 = n.reduce((v, q) => v + q.a, 0) / n.length; t.b2 = n.reduce((v, q) => v + q.b, 0) / n.length; }
    for (const t of out) if (t.collar) { t.a = t.a2; t.b = t.b2; }
    return out.sort((x, y) => x.score - y.score);
  }
  // 卡榫沿用旁邊零件的顏色，露出來的部分才不會突兀
  function colorOf(id) { const u = units.find((q) => q.id === id); return u ? Array.from(u.mesh.K.slice(0, 3)) : STRUT; }
  const pegBox = (t, grow, tipExtra, topTo) => {
    const l = [0, 0, 0], h = [0, 0, 0], r = RULES.peg / 2 + grow;
    l[t.u] = t.a - r; h[t.u] = t.a + r; l[t.v] = t.b - r; h[t.v] = t.b + r;
    const z0 = t.base - t.d - tipExtra, z1 = topTo;
    if (t.sg > 0) { l[t.ax] = z0; h[t.ax] = z1; } else { l[t.ax] = -z1; h[t.ax] = -z0; }
    return [l, h];
  };

  const DIRS = { up: [0, 0, 1], front: [0, -1, 0], back: [0, 1, 0], right: [1, 0, 0], left: [-1, 0, 0] };
  const dirName = { up: '由上往下套', front: '由前方裝上', back: '由後方裝上' };
  // 透明配件不一定適合拆：散成很多顆、或小到拿不住的，先挑出來維持一體，只重算一次
  const groups = new Map(split.map((own) => [own, joinGroup(keep.filter((u) => u.part.own === own))])), refuse = new Map();
  for (const [own, g] of groups) {
    if (SPLIT.includes(own)) continue;
    const v = g.man.volume();
    if (Math.max(g.near.max, g.maxGap) > 2.5) refuse.set(own, '由分散的小零件組成，拆開後要靠長連接條才拿得起來');
    else if (v < 100) refuse.set(own, '太小，拆開後不好黏');
  }
  globalThis.DBG && console.log([...groups].map(([k, g]) => `${k} gap=${g.maxGap.toFixed(1)} made=${g.made.length} vol=${g.man.volume().toFixed(0)}`).join(' | '));
  if (refuse.size) return again();
  function again() {
    const r = buildPrint(M, input, { ...o, _keep: [...(o._keep || []), ...refuse.keys()] }, progress);
    r.warnings.unshift(...[...refuse].map(([k, why]) => ({ id: 'nosplit', text: `「${names[k] || k}」${why}，所以維持和角色一體成型（同材料）。` })));
    return r;
  }
  // 頭以外的部位（角、觸角、葉子…）穿過這件配件的體積
  const pierced = (g) => { const own = keep.filter((u) => u.part.own === 'body'), out = own.filter((u) => !HEAD.test(u.part.name)), head = own.filter((u) => HEAD.test(u.part.name)); if (!out.length || !head.length) return 0; return uni(out.map((u) => u.man)).intersect(g.man).subtract(uni(head.map((u) => u.man))).volume(); };
  for (const own of split) {
    progress(`分件：${names[own] || own}`, 0.6);
    const g = groups.get(own);
    if (!obstacle) { obsParts = fatParts(main, RULES.gap); obstacle = uni(obsParts.map((q) => q.man)); obstacleRaw = main.man; }
    const orig = g.man, must = SPLIT.includes(own), plan = [];
    if (own === jar?.own) { place(own, { list: [{ d: 'up', man: orig }] }, orig, g); continue; }
    const single = (d) => { const c = carve(orig, DIRS[d]); return { list: [{ d, man: c.man, cut: c.cut }], lost: c.lost }; };
    plan.push(single('up'));
    if (plan[0].lost > 0.035) {
      // 開口太小、套不進去：剖成兩片，從兩側合起來
      const b = bb(orig), mid = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2];
      const half = (n, off, d1, d2) => {
        const side = boxMan(n.map((v) => (v ? off : -1e3)), [1e3, 1e3, 1e3], Array.from(orig.getMesh().vertProperties.slice(3, 6))), A = orig.intersect(side), B = orig.subtract(side), a = carve(A, DIRS[d1]), c = carve(B, DIRS[d2]), va = A.volume(), vb = B.volume();
        return { list: [{ d: d1, man: a.man, cut: a.cut }, { d: d2, man: c.man, cut: c.cut }], lost: (a.lost * va + c.lost * vb) / (va + vb) + 0.08, cut: { n, off } };
      };
      if (must) { plan.push(half([0, 1, 0], mid[1], 'back', 'front')); plan.push(half([1, 0, 0], mid[0], 'right', 'left')); }
      for (const d of ['front', 'back']) plan.push(single(d));
    }
    plan.sort((x, y) => x.lost - y.lost); globalThis.DBG && console.log(own, plan.map((x) => x.list.map((y) => y.d).join('+') + ' ' + x.lost.toFixed(3)).join(', '));
    // 帽身要保持完整：角、觸角、葉子會在帽子上割出長缺口的，就和角色一體成型
    if (WHOLE.has(own) && pierced(g) > 30 * (o.height / 80) ** 3) { refuse.set(own, '被頭上的耳朵、角、觸角、葉子或寶石穿過，分開印會留下缺口'); return again(); }
    if (!must && plan[0].lost > 0.12) { refuse.set(own, '包得太緊，拆開後裝不回去'); return again(); }
    place(own, plan[0], orig, g);
  }

  // ---------- 6. 底部貼平／底座 ----------
  progress('底部與底座', 0.78);
  const com = (mans) => { let v = 0; const c = [0, 0, 0]; for (const m of mans) { const { V, F } = arr(m); for (let i = 0; i < F.length; i += 3) { const a = F[i] * 3, b = F[i + 1] * 3, d = F[i + 2] * 3; const t = (V[a] * (V[b + 1] * V[d + 2] - V[b + 2] * V[d + 1]) + V[a + 1] * (V[b + 2] * V[d] - V[b] * V[d + 2]) + V[a + 2] * (V[b] * V[d + 1] - V[b + 1] * V[d])) / 6; v += t; for (let k = 0; k < 3; k++) c[k] += (t * (V[a + k] + V[b + k] + V[d + k])) / 4; } } return c.map((x) => x / v); };
  const solidPieces = pieces.filter((p) => !p.pin);
  let mb = bb(main.man), z0 = mb.lo[2], trim = 0, baseMan = null, posts = [], stable = false, contact = 0;
  const G = com([main.man, ...solidPieces.map((p) => p.man)]), foot = (mb.hi[0] - mb.lo[0]) * (mb.hi[1] - mb.lo[1]);
  for (let t = 0.3; t <= Math.max(1.5, o.height * 0.03) && !stable; t += 0.3) {
    const c = main.man.slice(z0 + t), area = c.area(); if (area < Math.max(25, foot * 0.03)) continue;
    const hull = c.hull(), b = hull.bounds(), m = 1.5;
    // 重心要落在接觸面的外圍範圍內才站得住
    const inside = hull.intersect(M.CrossSection.square([2 * m, 2 * m], true).translate([G[0], G[1]])).area() > 4 * m * m * 0.95;
    if (inside && b.max[0] - b.min[0] > 6) { stable = true; trim = t; contact = area; }
  }
  const useBase = o.base === 'always' || (o.base === 'auto' && (input.floating || !stable || pieces.some((p) => p.own === jar?.own)));
  if (useBase) {
    const r = Math.max(12, Math.min(0.5 * Math.hypot(mb.hi[0] - mb.lo[0], mb.hi[1] - mb.lo[1]) * 0.62, 60)), H = 3, cxy = jar ? [(jar.x - cx) * s, -(jar.z - cz) * s] : [G[0], G[1]]; let top = 0;
    // 玻璃罩：罩口站在底座外圈，中間凸起的圓台卡住罩口，不會滑動；角色站在圓台上
    const glass = jar && pieces.find((p) => p.own === jar.own), rim = glass ? bb(glass.man).lo[2] : 0, big = glass && jar.out * s + 2, plug = glass && jar.r * s - RULES.gap;
    // 站著的角色直接沉進底座；最低點不在底座上（例如垂下來的配件）時，改用支撐柱
    for (const gapB of glass ? [z0 - rim - 1.5] : input.floating ? [Math.max(3, o.height * 0.05)] : [-0.8, 1.5]) {
      top = z0 - gapB; posts = [];
      const parts = glass ? [solid(prism([...cxy, rim - H], [...cxy, rim], big - 0.8, big, 64, BASE)), solid(prism([...cxy, rim - 1], [...cxy, top], plug, plug - 0.4, 64, BASE))] : [solid(prism([...cxy, top - H], [...cxy, top], r, r - 0.8, 48, BASE))];
      if (gapB > 0) {
        // 支撐柱：從底座往上找到本體底面，插進去 1.5 mm
        const at = (x, y) => { const h = main.man.rayCast([x, y, top - 1], [x, y, mb.hi[2] + 5]); return h.length ? h[0].position[2] : null; };
        const spots = []; const R = Math.max(2.2, o.height * 0.035);
        for (let k = 0; k <= 5 && !spots.length; k++) for (let i = 0; i < 12; i++) { const x = cxy[0] + Math.cos((i / 12) * 6.2832) * k * 2, y = cxy[1] + Math.sin((i / 12) * 6.2832) * k * 2, z = at(x, y); if (z !== null) { spots.push([x, y, z]); break; } }
        // 另外找 2 個離中心遠一點、又低的點，三點撐住才穩
        const low = []; for (let i = 0; i < 24; i++) for (const q of [0.35, 0.55, 0.75]) { const x = cxy[0] + Math.cos((i / 24) * 6.2832) * r * q, y = cxy[1] + Math.sin((i / 24) * 6.2832) * r * q, z = at(x, y); if (z !== null) low.push([x, y, z]); }
        low.sort((a, b) => a[2] - b[2]);
        for (const c of low) { if (spots.length >= 3) break; if (spots.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) > r * 0.45)) spots.push(c); }
        if (!spots.length) { const c = low[0]; if (c) spots.push(c); }
        for (const [x, y, z] of spots) { const m = solid(prism([x, y, top - 1], [x, y, z + 1.5], R, R * 0.7, 20, BASE)); parts.push(m); posts.push(z - top); }
      }
      const ps = pos(uni([main.man, ...parts]));
      if (ps.length > 1 && gapB < 0) continue;
      main.man = ps[0]; if (ps.length > 1) warnings.push({ id: 'base', level: 'bad', text: '底座沒有接到角色，請換一種底座設定。' });
      // 支撐柱不能擋到已經做好的分件
      for (const p of solidPieces) { const v = p.man.intersect(uni(parts)).volume(); if (v > 0.05) p.man = p.man.subtract(uni(parts)); }
      break;
    }
    trim = 0; z0 = (glass ? rim : top) - H; stable = true; baseMan = { r: glass ? big : r, H, posts: posts.length };
  } else {
    if (!stable) { trim = 0.6; warnings.push({ id: 'stand', text: input.floating ? '這隻是漂浮角色，沒有底座站不住。請在切片軟體加支撐，或把底座改成「自動」。' : '底部接觸面太小，可能站不穩。請在切片軟體加支撐或邊緣（brim），或加底座。' }); }
    const body = units.find((u) => u.part.own === 'body' && bounds(u.mesh.V).lo[2] < z0 + trim) || units[0];
    main.man = pos(main.man.subtract(boxMan([-1e3, -1e3, z0 - 99], [1e3, 1e3, z0 + trim], colorOf(body.id))))[0];
    z0 += trim;
    for (const p of pieces) if (p.own === jar?.own) { p.how = '由上往下罩住整隻，罩口直接站在桌面上'; p.man = p.man.subtract(boxMan([-1e3, -1e3, z0 - 99], [1e3, 1e3, z0], Array.from(p.man.getMesh().vertProperties.slice(3, 6)))); } // 沒有底座時，罩口和角色站在同一個平面
  }
  // 含配件總高調成指定尺寸（不含底座）
  const all = [main.man, ...pieces.map((p) => p.man)], topZ = Math.max(...all.map((m) => bb(m).hi[2])), figBottom = useBase ? (jar ? z0 + 3 : mb.lo[2]) : z0, k = o.height / (topZ - figBottom);
  const norm = (man) => man.translate(0, 0, -z0).scale(k);

  // ---------- 7. 匯出前檢查 ----------
  progress('匯出前檢查', 0.88);
  const unitById = new Map(units.map((u) => [u.id, u]));
  const strutSet = new Set(strutIds), fat = new Set(units.filter((u) => u.kind !== 'keep').map((u) => u.id));
  const visible = new Set();
  // 分件列印時的擺法：六個方向裡，挑貼床面積大、懸空少的
  const ROT = [[0, 0, 0], [180, 0, 0], [90, 0, 0], [-90, 0, 0], [0, 90, 0], [0, -90, 0]];
  function lay(p) {
    if (p.main || p.own === jar?.own) return p.man;
    let best = null;
    for (const r of ROT) {
      const m = p.man.rotate(...r), b = bb(m), { V, F } = arr(m); let over = 0;
      for (let i = 0; i < F.length; i += 3) { const a = F[i] * 3, c = F[i + 1] * 3, d = F[i + 2] * 3; const nx = (V[c + 1] - V[a + 1]) * (V[d + 2] - V[a + 2]) - (V[c + 2] - V[a + 2]) * (V[d + 1] - V[a + 1]), ny = (V[c + 2] - V[a + 2]) * (V[d] - V[a]) - (V[c] - V[a]) * (V[d + 2] - V[a + 2]), nz = (V[c] - V[a]) * (V[d + 1] - V[a + 1]) - (V[c + 1] - V[a + 1]) * (V[d] - V[a]), l = Math.hypot(nx, ny, nz); if (nz / l < -0.75 && Math.min(V[a + 2], V[c + 2], V[d + 2]) > b.lo[2] + 0.3) over += l / 2; }
      const sc = m.slice(b.lo[2] + 0.15).area() * 3 - over;
      if (!best || sc > best.sc + 1) best = { sc, m };
    }
    return best.m;
  }
  const list = [{ own: 'body', name: input.petName || '角色', man: main.man, main: true, fit: true, pegs: 0 }, ...pieces];
  const outPieces = list.map((p) => {
    const raw = norm(p.man), slim = raw.simplify(0.01), man = pos(slim).length > pos(raw).length ? raw : slim, parts = pos(man), one = parts[0] || man;
    const laid = lay({ ...p, man: one });
    const conv = (m) => {
      const g = m.getMesh(), n = g.numProp, nv = g.vertProperties.length / n, re = new Int32Array(nv).fill(-1);
      for (let i = 0; i < g.mergeFromVert.length; i++) re[g.mergeFromVert[i]] = g.mergeToVert[i];
      const id = new Int32Array(nv), V = [], top = new Int32Array(nv).fill(-1);
      for (let i = 0; i < nv; i++) { let r = i; while (re[r] >= 0 && re[r] !== r) r = re[r]; if (top[r] < 0) { top[r] = V.length / 3; V.push(g.vertProperties[r * n], g.vertProperties[r * n + 1], g.vertProperties[r * n + 2]); } id[i] = top[r]; }
      const nt = g.triVerts.length / 3, F = [], C = [], T = [];
      let run = 0;
      for (let t = 0; t < nt; t++) {
        while (run + 1 < g.runOriginalID.length && g.runIndex[run + 1] <= t * 3) run++;
        const a = g.triVerts[t * 3], b = g.triVerts[t * 3 + 1], c = g.triVerts[t * 3 + 2];
        if (id[a] === id[b] || id[b] === id[c] || id[a] === id[c]) continue;
        F.push(id[a], id[b], id[c]);
        for (let q = 3; q < 6; q++) C.push(Math.max(0, Math.min(255, Math.round(((g.vertProperties[a * n + q] + g.vertProperties[b * n + q] + g.vertProperties[c * n + q]) / 3) * 255))));
        T.push(g.runOriginalID[run]);
      }
      return outer({ V, F, C, T });
    };
    const A = conv(one), L = conv(laid);
    const tag = (T) => Uint8Array.from(T, (id) => { const u = unitById.get(id); if (u) { visible.add(u); return u.cls === 'fail' ? 4 : u.cls === 'weak' ? 3 : fat.has(id) ? 1 : 0; } return strutSet.has(id) ? 2 : 0; });
    const sheer = (T) => Uint8Array.from(T, (id) => { const q = unitById.get(id)?.part; return q && q.clear && SHEER.has(q.own) ? 1 : 0; });
    A.S = sheer(A.T); L.S = sheer(L.T);
    A.T = tag(A.T); L.T = tag(L.T);
    const closed = watertight(L.V, L.F) === true, b = bounds(L.V), size = b.size;
    const fitsBed = (size[0] <= o.bed[0] && size[1] <= o.bed[1] || size[1] <= o.bed[0] && size[0] <= o.bed[1]) && size[2] <= o.bed[2];
    for (let i = 0; i < L.V.length; i += 3) { L.V[i] -= (b.lo[0] + b.hi[0]) / 2; L.V[i + 1] -= (b.lo[1] + b.hi[1]) / 2; L.V[i + 2] -= b.lo[2]; }
    L.V = separate(L.V, L.F); // 移到原點之後尾數會變，再確認一次沒有剛好重疊的點
    return { own: p.own, name: p.name, main: !!p.main, pin: !!p.pin, how: p.how, pegs: p.pegs, dir: p.dir, glass: p.own === JAR && !p.pin, asm: A, print: L, size, volume: one.volume(), check: { closed, holes: !closed, single: parts.length === 1, bed: fitsBed, fit: p.fit } };
  });
  for (const p of outPieces) {
    if (!p.check.closed) warnings.push({ id: 'closed', level: 'bad', text: `「${p.name}」有破洞或沒有封閉。` });
    if (!p.check.single) warnings.push({ id: 'single', level: 'bad', text: `「${p.name}」還有分離的零件。` });
    if (!p.check.bed) warnings.push({ id: 'bed', level: 'bad', text: `「${p.name}」${p.size.map((v) => v.toFixed(0)).join('×')} mm，超出列印範圍 ${o.bed.join('×')} mm。` });
  }
  // 排在列印板上：本體放前面，其他依序排
  { let x = 0, y = 0, row = 0; const gap = 6, W = o.bed[0]; for (const p of outPieces) { if (x && x + p.size[0] > W) { x = 0; y += row + gap; row = 0; } p.at = [x + p.size[0] / 2, y + p.size[1] / 2]; x += p.size[0] + gap; row = Math.max(row, p.size[1]); } const w = Math.max(...outPieces.map((p) => p.at[0] + p.size[0] / 2)), h = y + row; for (const p of outPieces) { p.at[0] -= w / 2; p.at[1] -= h / 2; } if (h > o.bed[1] && outPieces.every((p) => p.check.bed)) warnings.push({ id: 'plate', text: '所有零件放不進同一片列印板，請分批列印。' }); }

  // ---------- 8. 風險清單 ----------
  const risks = new Map();
  for (const u of units) {
    if (u.cls === 'ok') continue;
    const gone = dropSet.has(u); if (!gone && !visible.has(u)) continue; // 整個埋在裡面的不用警告
    const id = u.part.key + '|' + u.cls, r = risks.get(id) || { id, own: u.part.own, name: u.part.name, cls: u.cls, count: 0, min: 9, dropped: 0 };
    r.count++; r.min = Math.min(r.min, u.w); if (gone) r.dropped++; risks.set(id, r);
  }
  const b = bounds(outPieces[0].asm.V);
  return {
    pieces: outPieces, risks: [...risks.values()].sort((a, c) => (a.cls === c.cls ? a.min - c.min : a.cls === 'fail' ? -1 : 1)), warnings, infos,
    stat: { ...stat, struts: main.made.length + pieces.reduce((a, p) => a + (p.strutIds && !p.name.includes('（前') && !p.name.includes('（左') ? p.strutIds.length : 0), 0), dropped: dropped.length, dangling, islands: main.first },
    base: baseMan, trim, contact, height: o.height, total: b.hi[2], ok: outPieces.every((p) => Object.entries(p.check).every(([n, v]) => (n === 'holes' ? !v : v))),
  };

  // 做卡榫、確認裝得上，加進 pieces
  function place(own, plan, orig, g) {
    const two = plan.list.length > 1, made = [], pins = [];
    // 兩半之間：在剖面外緣加小耳片，一半是方榫、一半是孔
    const halves = plan.list.map((x) => ({ ...x }));
    let lugs = 0;
    if (two) {
      const { n, off } = plan.cut, ax = n.findIndex((x) => x), o1 = ax ? 0 : 1, b = bb(orig), mid = (b.lo[o1] + b.hi[o1]) / 2, cz = (b.lo[2] + b.hi[2]) / 2;
      const thin = orig.intersect(boxMan([0, 1, 2].map((k) => (k === ax ? off - 0.3 : b.lo[k] - 1)), [0, 1, 2].map((k) => (k === ax ? off + 0.3 : b.hi[k] + 1))));
      const cand = [];
      for (let i = 0; i < 24; i++) {
        const th = (i / 24) * Math.PI * 2, R = 400, P = [0, 0, 0], Q = [0, 0, 0];
        P[ax] = Q[ax] = off; Q[o1] = mid; Q[2] = cz; P[o1] = mid + Math.cos(th) * R; P[2] = cz + Math.sin(th) * R;
        const h = thin.rayCast(P, Q); if (!h.length) continue;
        const c = h[0].position, r = 2.4, dir1 = [0, 0, 0]; dir1[o1] = Math.cos(th); dir1[2] = Math.sin(th);
        const m = [0, 1, 2].map((k) => (k === ax ? off : c[k] + dir1[k] * 1.2));
        const l = m.map((v, k) => v - (k === ax ? 3.6 : r)), hh = m.map((v, k) => v + (k === ax ? 3.6 : r));
        if (l[2] < 0.3) continue;
        if (boxMan(l, hh).intersect(obstacle).volume() > 0.01) continue;
        cand.push({ th, m, r, l, hh });
      }
      const pick = []; for (const want of [Math.PI / 2, Math.PI * 1.15, Math.PI * 1.85, 0, Math.PI]) {
        const c = cand.map((x) => ({ x, d: Math.abs(Math.atan2(Math.sin(x.th - want), Math.cos(x.th - want))) })).sort((a, z) => a.d - z.d)[0];
        if (c && c.d < 0.6 && pick.length < 3 && !pick.some((p) => Math.hypot(...p.m.map((v, k) => v - c.x.m[k])) < 9)) pick.push(c.x);
      }
      const col = Array.from(orig.getMesh().vertProperties.slice(3, 6));
      for (const c of pick) {
        const cut = (s1) => { const l = [...c.l], h = [...c.hh]; if (s1 > 0) l[ax] = off; else h[ax] = off; return [l, h]; };
        const hole = (dep, sg) => { const l = c.m.map((v) => v - 1.1 - RULES.gap), h = c.m.map((v) => v + 1.1 + RULES.gap); l[ax] = sg > 0 ? off - 1 : off - dep; h[ax] = sg > 0 ? off + dep : off + 1; return boxMan(l, h, col); };
        halves[0].man = halves[0].man.add(boxMan(...cut(1), col)).subtract(hole(2.5, 1));
        halves[1].man = halves[1].man.add(boxMan(...cut(-1), col)).subtract(hole(2.7, -1));
        const l = c.m.map((v) => v - 1.1), h = c.m.map((v) => v + 1.1); l[ax] = off - 2.4; h[ax] = off + 2.2;
        pins.push(boxMan(l, h, col));
        lugs++;
      }
      // 兩半之間也留間隙
      const sl = [0, 1, 2].map((k) => (k === ax ? off - RULES.gap : b.lo[k] - 20)), sh = [0, 1, 2].map((k) => (k === ax ? off : b.hi[k] + 20));
      halves[1].man = halves[1].man.subtract(boxMan(sl, sh, col));
    }
    halves.forEach((x, i) => {
      const dir = DIRS[x.d];
      let man = x.man, pegs = 0;
      // 讓出裝配路徑後若被切成好幾塊：小碎塊捨棄，大塊接起來，再確認連接處也不擋路
      const isl = pos(man), vol = isl.reduce((q, m) => q + m.volume(), 0), big = isl.filter((m) => m.volume() > vol * 0.06);
      if (big.length > 1) { man = pos(connect(uni(big)).man.subtract(x.cut))[0]; } else man = big[0] || man;
      if (two) man = pos(man.subtract(x.cut))[0] || man; // 定位耳片也不能擋路
      if (man.volume() < vol * 0.9) warnings.push({ id: 'trimmed', text: `「${names[own] || own}」為了裝得上，讓開了部分形狀（少了約 ${Math.round((1 - man.volume() / vol) * 100)}%），請在預覽確認。` });
      if (!two && own !== jar?.own) {
        const spots = pegSpots(man, dir), use = [], skinCol = Array.from(g.units.reduce((a, u) => (u.vol > a.vol ? u : a)).mesh.K.slice(0, 3)); // 最大那塊（帽身）的顏色
        for (const t of spots) { if (use.length >= 2) break; if (use.length && Math.hypot(t.a - use[0].a, t.b - use[0].b) < 7) continue; if (use.length && t.gap > use[0].gap + 4) continue; use.push(t); }
        for (const t of use) {
          const col = WHOLE.has(own) || own === 'jelly_clear_hat' ? skinCol : t.pinCol; // 透明帽的卡榫看得到，跟帽身同色
          const hole = boxMan(...pegBox(t, RULES.gap, 0.4, t.base + 40), t.holeCol);
          const tip = boxMan(...pegBox(t, 0, 0, t.bottom + 0.3), col);
          // 卡榫上端收在配件外形以內，不會從帽子外面冒出來
          const root = boxMan(...pegBox({ ...t, base: t.bottom - 0.8, d: 0 }, 0, 0, t.top), col);
          const test = uni([man, tip, t.collar ? root : root.intersect(tint(WHOLE.has(own) ? orig : man.hull(), col))]);
          const cutMain = main.man.subtract(hole), after = pos(cutMain);
          if (after.length !== 1 || (main.man.volume() - after[0].volume()) > RULES.peg * RULES.peg * 14) continue;
          const save = obstacleRaw; obstacleRaw = after[0];
          if (insertOk(test, dir) > 0.6) { obstacleRaw = save; continue; }
          man = test; main.man = after[0]; pegs++;
          obstacle = obstacle.subtract(boxMan(...pegBox(t, 0, 0, t.base + 40), col));
        }
      }
      const bump = insertOk(man, dir), nm = names[own] || own;
      if (bump > 0.6) warnings.push({ id: 'insert', level: 'bad', text: `「${nm}」裝上時會卡到（重疊 ${bump.toFixed(1)} mm³），請改尺寸或換配件。` });
      if (!two && !pegs && own !== jar?.own) warnings.push({ id: 'peg', text: `「${nm}」找不到夠厚的位置放卡榫，需要用膠黏合。` });
      if (two && !i && !lugs) warnings.push({ id: 'peg', text: `「${nm}」的兩半沒有空間放定位榫，需要用膠黏合。` });
      made.push({ own, name: nm + (two ? (i ? '（後片 B）' : '（前片 A）') : ''), man, pegs: two ? (i ? 0 : lugs) : pegs, fit: bump <= 0.6, how: two ? (plan.cut.n[0] ? '左右兩片，用定位銷合起來' : '前後兩片，用定位銷合起來') : own === jar?.own ? '由上往下罩住整隻，罩口卡在底座圓台外圍' : dirName[x.d], dir });
    });
    if (two) { const n0 = plan.cut.n; if (n0[0]) { made[0].name = `${names[own] || own}（右片）`; made[1].name = `${names[own] || own}（左片）`; } else { made[0].name = `${names[own] || own}（後片）`; made[1].name = `${names[own] || own}（前片）`; } }
    for (const m of made) { m.cutN = two ? plan.cut.n.map((v) => v * (m === made[0] ? -1 : 1)) : null; m.strutIds = g.made; pieces.push(m); obstacleRaw = uni([obstacleRaw, m.man]); }
    pins.forEach((man, i) => pieces.push({ own, name: `${names[own] || own}定位銷 ${i + 1}`, man, pin: true, fit: true, pegs: 0, how: '插在兩片之間' }));
    obstacle = uni([obstacle, ...made.map((m) => m.man)]); obsParts.push(...made.map((m) => part(m.man)));
  }
}

// 只留最外層的表面：封在裡面的空腔印出來只會浪費支撐，直接填實
function outer({ V, F, C, T }) {
  const up = Int32Array.from({ length: V.length / 3 }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < F.length; t += 3) { up[root(F[t + 1])] = root(F[t]); up[root(F[t + 2])] = root(F[t]); }
  const n = new Map(); for (let t = 0; t < F.length; t += 3) { const r = root(F[t]), a = F[t] * 3, b = F[t + 1] * 3, c = F[t + 2] * 3; n.set(r, (n.get(r) || 0) + V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) + V[a + 1] * (V[b + 2] * V[c] - V[b] * V[c + 2]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c])); }
  const keep = [...n].sort((x, y) => y[1] - x[1])[0]?.[0], re = new Int32Array(V.length / 3).fill(-1), W = [], G = [], K = [], U = [];
  for (let t = 0; t < F.length; t += 3) { if (root(F[t]) !== keep) continue; for (let k = 0; k < 3; k++) { const v = F[t + k]; if (re[v] < 0) { re[v] = W.length / 3; W.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); } G.push(re[v]); K.push(C[t + k]); } U.push(T[t / 3]); }
  return { V: separate(W, G, 1e-3), F: new Uint32Array(G), C: new Uint8Array(K), T: U };
}

// 兩塊表面剛好碰在同一點或同一條邊時，切片軟體會當成「非流形」。把這些點往各自的內側挪 0.004 mm 分開
// grid：差多近算同一點；0 表示存成 float32 之後完全相同
function separate(V, F, grid = 0) {
  const near = grid ? (v) => Math.round(v / grid) : Math.fround;
  for (let round = 0; round < 8; round++) {
    const at = new Map(), same = new Set();
    for (let i = 0; i < V.length / 3; i++) { const k = `${near(V[i * 3])},${near(V[i * 3 + 1])},${near(V[i * 3 + 2])}`; if (at.has(k)) { same.add(i); same.add(at.get(k)); } else at.set(k, i); }
    if (!same.size) break;
    const sum = new Map([...same].map((i) => [i, [0, 0, 0]]));
    for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) { const q = sum.get(F[t + k]); if (!q) continue; const a = F[t + k] * 3; for (const o of [F[t + (k + 1) % 3] * 3, F[t + (k + 2) % 3] * 3]) { const d = [0, 1, 2].map((j) => V[o + j] - V[a + j]), l = Math.hypot(...d) || 1; for (let j = 0; j < 3; j++) q[j] += d[j] / l; } }
    for (const [i, d] of sum) { const l = Math.hypot(...d) || 1; for (let j = 0; j < 3; j++) V[i * 3 + j] += (d[j] / l) * 0.004 + (((i * [7, 13, 29][j] + round * 5) % 31) / 31 - 0.5) * 0.004; } // 尾數各點不同，保證分得開
  }
  return new Float32Array(V);
}

// 照實際座標檢查（STL 只有座標）：每條邊剛好屬於兩個方向相反的三角面＝封閉、沒有破洞
export function watertight(V, F) {
  const at = new Map(), id = new Int32Array(V.length / 3), m = new Map();
  for (let i = 0; i < id.length; i++) { const k = `${V[i * 3]},${V[i * 3 + 1]},${V[i * 3 + 2]}`; let q = at.get(k); if (q === undefined) at.set(k, (q = at.size)); id[i] = q; }
  for (let i = 0; i < F.length; i += 3) {
    const t = [id[F[i]], id[F[i + 1]], id[F[i + 2]]]; if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
    for (let k = 0; k < 3; k++) { const e = t[k] * 2097152 + t[(k + 1) % 3]; m.set(e, (m.get(e) || 0) + 1); }
  }
  let bad = 0; for (const [e, n] of m) { const a = Math.floor(e / 2097152), b = e % 2097152; if (m.get(b * 2097152 + a) !== n) return false; if (n > 1) bad++; }
  return bad === 0 || { shared: bad };
}
