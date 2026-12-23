// 匯出 STEP（.stp，ISO 10303-21，AP214）：給 CAD 軟體編輯用的實體模型。單位 mm、Z 軸朝上。
//
//   lighten(M, piece)     先化簡：面數太多時 CAD 會打不開，誤差最多 0.2 mm（一層列印高度）
//   toSTEP(pieces, title) 每一件是一個有名字的封閉實體；多件時組成一個組合件，位置和預覽的列印板相同
//
// 面是平面（ADVANCED_FACE＋PLANE）：同一個平面上、同顏色的三角形會合併成一個多邊形面，
// 共線的邊也會接成一條，所以在 CAD 裡選得到完整的面。沒有平滑曲面（NURBS），角色本來就是低多邊形。
const LIMIT = 12000, TOL = [0.02, 0.05, 0.1, 0.15, 0.2]; // 整組的三角形目標、逐步放寬的誤差（mm）

// ---------- 化簡 ----------
// 顏色跟著頂點走：同一個位置有幾種顏色就分成幾個頂點，再告訴 Manifold 它們是同一點
function toManifold(M, { V, F, C }) {
  const vp = [], tri = new Uint32Array(F.length), ids = new Map(), first = new Map(), from = [], to = [];
  for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) {
    const v = F[t + k], c = (C[t] << 16) | (C[t + 1] << 8) | C[t + 2], key = v * 16777216 + c;
    let id = ids.get(key);
    if (id === undefined) {
      id = vp.length / 6; ids.set(key, id);
      vp.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2], C[t], C[t + 1], C[t + 2]);
      if (first.has(v)) { from.push(id); to.push(first.get(v)); } else first.set(v, id);
    }
    tri[t + k] = id;
  }
  return new M.Manifold(new M.Mesh({ numProp: 6, vertProperties: Float32Array.from(vp), triVerts: tri, mergeFromVert: Uint32Array.from(from), mergeToVert: Uint32Array.from(to) }));
}
function fromManifold(man) {
  const m = man.getMesh(), n = m.vertProperties.length / m.numProp, at = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < m.mergeFromVert.length; i++) at[m.mergeFromVert[i]] = m.mergeToVert[i];
  const root = (i) => { while (at[i] !== i) i = at[i]; return i; }, id = new Map(), V = [], F = [], C = [];
  for (let t = 0; t < m.triVerts.length; t += 3) {
    // 顏色：三個頂點取多數，化簡後的交界才不會混色
    const c = [0, 1, 2].map((k) => { const p = m.triVerts[t + k] * m.numProp; return [3, 4, 5].map((q) => Math.round(m.vertProperties[p + q])); });
    C.push(...(String(c[1]) === String(c[2]) ? c[1] : c[0]));
    for (let k = 0; k < 3; k++) {
      const v = root(m.triVerts[t + k]); let u = id.get(v);
      if (u === undefined) { u = V.length / 3; id.set(v, u); const p = v * m.numProp; V.push(m.vertProperties[p], m.vertProperties[p + 1], m.vertProperties[p + 2]); }
      F.push(u);
    }
  }
  return { V, F, C };
}
// 化簡時偶爾會夾斷出肉眼看不到的碎屑：丟掉碎屑後要仍然是原本那幾塊，否則回傳 null
const DUST = 0.05; // mm³
function whole(M, q, count) {
  const all = q.decompose(), keep = all.filter((x) => x.volume() > DUST);
  return keep.length !== count ? null : keep.length === all.length ? q : M.Manifold.union(keep);
}
export function lighten(M, pieces) {
  const total = pieces.reduce((s, p) => s + p.print.F.length / 3, 0);
  let tol = 0;
  const out = pieces.map((p) => {
    const limit = Math.max(500, LIMIT * (p.print.F.length / 3 / total)); // 依各件大小分配
    let man; try { man = toManifold(M, p.print); } catch { return p; }
    const count = man.decompose().filter((x) => x.volume() > DUST).length;
    let best = null;
    for (const e of TOL) { // 至少做一次最小的化簡，去掉細長的碎三角形
      const q = whole(M, man.simplify(e), count);
      if (!q) break;
      best = q; tol = Math.max(tol, e);
      if (q.numTri() <= limit) break;
    }
    return best ? { ...p, print: fromManifold(best) } : p;
  });
  return { pieces: out, tol };
}

// ---------- 面 ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
const FLAT = 5e-4; // 離平面多近算在同一個平面上（mm）

// 把三角形合併成平面多邊形：回傳 [{ n, color, loops: [[頂點…]…] }]，第一圈是外框，其他是洞
function facesOf({ V, F, C }) {
  const nt = F.length / 3, P = (v) => [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]], N = [], A = [], color = [], edge = new Map(), key = (a, b) => a * 4194304 + b;
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [F[t * 3], F[t * 3 + 1], F[t * 3 + 2]], n = cross(sub(P(b), P(a)), sub(P(c), P(a))), l = len(n);
    N.push(l ? n.map((x) => x / l) : [0, 0, 0]); A.push(l / 2); color.push((C[t * 3] << 16) | (C[t * 3 + 1] << 8) | C[t * 3 + 2]);
    edge.set(key(a, b), t); edge.set(key(b, c), t); edge.set(key(c, a), t);
  }
  const group = new Int32Array(nt).fill(-1), order = Array.from({ length: nt }, (_, i) => i).sort((x, y) => A[y] - A[x]), out = [];
  const outline = (list, g, n) => {
    // 外框的邊依左手邊的面走一圈；在同一點相碰的兩圈會各自分開
    const loops = [], left = new Set();
    for (const t of list) for (let k = 0; k < 3; k++) { const a = F[t * 3 + k], b = F[t * 3 + ((k + 1) % 3)]; if (group[edge.get(key(b, a))] !== g) left.add(t * 3 + k); }
    const total = left.size;
    while (left.size) {
      const loop = []; let e = left.values().next().value;
      while (left.has(e)) {
        left.delete(e); loop.push(F[e]);
        let t = Math.floor(e / 3), k = (e % 3 + 1) % 3; // 從這條邊的終點，在同一群的面裡轉到下一條外框邊
        for (let s = 0; s < nt; s++) { const o = edge.get(key(F[t * 3 + ((k + 1) % 3)], F[t * 3 + k])); if (group[o] !== g) break; const v = F[t * 3 + k]; t = o; k = [0, 1, 2].find((q) => F[t * 3 + q] === v); }
        e = t * 3 + k;
      }
      if (loop.length < 3 || new Set(loop).size !== loop.length) return null;
      loops.push(loop);
    }
    if (!total) return null;
    const area = loops.map((l) => { const s = [0, 0, 0]; for (let i = 1; i + 1 < l.length; i++) { const c = cross(sub(P(l[i]), P(l[0])), sub(P(l[i + 1]), P(l[0]))); for (let q = 0; q < 3; q++) s[q] += c[q]; } return dot(s, n) / 2; });
    const outer = area.reduce((b, x, i) => (x > area[b] ? i : b), 0);
    if (area.some((x, i) => (i === outer ? x <= 0 : x >= 0)) || new Set(loops.flat()).size !== loops.flat().length) return null; // 形狀不單純（洞碰到外框）就不合併
    return [loops[outer], ...loops.filter((_, i) => i !== outer)];
  };
  for (const s of order) {
    if (group[s] >= 0) continue;
    const g = s, n = N[s], d = dot(n, P(F[s * 3])), list = [s]; group[s] = g;
    if (A[s] > 1e-4) for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const t = edge.get(key(F[list[i] * 3 + ((k + 1) % 3)], F[list[i] * 3 + k]));
      if (t === undefined || group[t] >= 0 || color[t] !== color[s] || (A[t] > 1e-3 && dot(N[t], n) < 0.9999) || dot(N[t], n) < 0) continue;
      if ([0, 1, 2].some((q) => Math.abs(dot(n, P(F[t * 3 + q])) - d) > FLAT)) continue;
      group[t] = g; list.push(t);
    }
    let loops = outline(list, g, n);
    if (!loops) { for (const t of list) group[t] = t; for (const t of list) out.push({ n: N[t], color: color[t], loops: [[F[t * 3], F[t * 3 + 1], F[t * 3 + 2]]] }); continue; }
    out.push({ n, color: color[s], loops });
  }
  return out;
}

// 只有兩個面共用、而且在直線上的頂點可以拿掉，邊就會接成一條
function straighten(faces, V) {
  const P = (v) => [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]], near = new Map(), uses = new Map();
  for (const f of faces) for (const l of f.loops) l.forEach((v, i) => { const s = near.get(v) || near.set(v, new Set()).get(v); s.add(l[(i + 1) % l.length]); s.add(l[(i + l.length - 1) % l.length]); uses.set(v, (uses.get(v) || 0) + 1); });
  const drop = new Set(), left = new Map(), on = new Map(); // 每一圈剩幾個頂點、每個頂點在哪幾圈上
  for (const f of faces) for (const l of f.loops) { left.set(l, l.length); for (const v of l) (on.get(v) || on.set(v, []).get(v)).push(l); }
  for (const [v, s] of near) {
    if (s.size !== 2 || uses.get(v) !== 2 || on.get(v).some((l) => left.get(l) <= 3)) continue;
    const [a, b] = [...s]; if (drop.has(a) || drop.has(b)) continue;
    const x = sub(P(v), P(a)), y = sub(P(b), P(a)), l = len(y);
    if (l > 1e-3 && len(cross(x, y)) / l < 2e-4 && dot(x, y) > 0) { drop.add(v); for (const q of on.get(v)) left.set(q, left.get(q) - 1); }
  }
  for (const f of faces) f.loops = f.loops.map((l) => l.filter((v) => !drop.has(v)));
}

// ---------- 寫檔 ----------
const num = (v, n = 5) => { const s = v.toFixed(n).replace(/0+$/, ''); return s === '-0.' ? '0.' : s; };
// 中文名稱依規格寫成 \X2\…\X0\
const text = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]+/g, (m) => `\\X2\\${Array.from({ length: m.length }, (_, i) => m.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join('')}\\X0\\`);

export function toSTEP(pieces, title) {
  const L = []; let id = 0, faces = 0;
  const add = (s) => { L.push(`#${++id}=${s};`); return `#${id}`; };
  const app = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const pctx = add(`PRODUCT_CONTEXT('',${app},'mechanical')`), dctx = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const mm = add('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))'), rad = add('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))'), sr = add('(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
  const tol = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),${mm},'distance_accuracy_value','confusion accuracy')`);
  const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${tol})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);
  const dirs = new Map(), dir = (v) => { const l = len(v) || 1, s = v.map((x) => num(x / l, 9)).join(','); let q = dirs.get(s); if (!q) dirs.set(s, (q = add(`DIRECTION('',(${s}))`))); return q; };
  const O = add("CARTESIAN_POINT('',(0.,0.,0.))"), axis = add(`AXIS2_PLACEMENT_3D('',${O},${dir([0, 0, 1])},${dir([1, 0, 0])})`);
  const product = (name) => {
    const q = text(name), p = add(`PRODUCT('${q}','${q}','',(${pctx}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);
    const def = add(`PRODUCT_DEFINITION('design','',${add(`PRODUCT_DEFINITION_FORMATION('','',${p})`)},${dctx})`);
    return { def, shape: add(`PRODUCT_DEFINITION_SHAPE('','',${def})`) };
  };
  const paint = new Map(), styleOf = (c) => {
    let s = paint.get(c); if (s) return s;
    const rgb = add(`COLOUR_RGB('',${[16, 8, 0].map((k) => num(((c >> k) & 255) / 255)).join(',')})`);
    s = add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${rgb})`)}))`)})`)}))`)})`)}))`);
    paint.set(c, s); return s;
  };
  const styled = [], parts = [];
  for (const p of pieces) {
    const V = p.print.V, list = facesOf(p.print); straighten(list, V);
    const pt = new Map(), vx = new Map(), ed = new Map(), at = (v) => [V[v * 3] + p.at[0], V[v * 3 + 1] + p.at[1], V[v * 3 + 2]].map((x) => Math.round(x * 1e5) / 1e5); // 方向由寫進檔案的座標算，邊的兩端才會剛好落在頂點上
    const point = (v) => { let q = pt.get(v); if (!q) pt.set(v, (q = add(`CARTESIAN_POINT('',(${at(v).map((x) => num(x)).join(',')}))`))); return q; };
    const vertex = (v) => { let q = vx.get(v); if (!q) vx.set(v, (q = add(`VERTEX_POINT('',${point(v)})`))); return q; };
    const along = (a, b) => {
      const lo = Math.min(a, b), hi = Math.max(a, b), k = `${lo}_${hi}`; let q = ed.get(k);
      if (!q) ed.set(k, (q = add(`EDGE_CURVE('',${vertex(lo)},${vertex(hi)},${add(`LINE('',${point(lo)},${add(`VECTOR('',${dir(sub(at(hi), at(lo)))},1.)`)})`)},.T.)`)));
      return add(`ORIENTED_EDGE('',*,*,${q},${a === lo ? '.T.' : '.F.'})`);
    };
    // 整件用最常見的顏色，其他顏色標在各個面上
    const area = new Map(); for (const f of list) area.set(f.color, (area.get(f.color) || 0) + 1);
    const main = [...area].reduce((a, b) => (b[1] > a[1] ? b : a))[0], ids = [];
    for (const f of list) {
      const o = f.loops[0], plane = add(`PLANE('',${add(`AXIS2_PLACEMENT_3D('',${point(o[0])},${dir(f.n)},${dir(sub(at(o[1]), at(o[0])))})`)})`);
      const bounds = f.loops.map((l, i) => add(`${i ? 'FACE_BOUND' : 'FACE_OUTER_BOUND'}('',${add(`EDGE_LOOP('',(${l.map((v, k) => along(v, l[(k + 1) % l.length])).join(',')}))`)},.T.)`));
      const face = add(`ADVANCED_FACE('',(${bounds.join(',')}),${plane},.T.)`); ids.push(face);
      if (f.color !== main) styled.push([face, f.color]);
    }
    faces += ids.length;
    const solid = add(`MANIFOLD_SOLID_BREP('${text(p.name)}',${add(`CLOSED_SHELL('',(${ids.join(',')}))`)})`);
    styled.unshift([solid, main]); parts.push({ name: p.name, solid });
  }
  // 一件：直接是一個零件；多件：每件一個零件，組成組合件
  const rep = (items) => add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${items.join(',')}),${ctx})`);
  if (parts.length === 1) add(`SHAPE_DEFINITION_REPRESENTATION(${product(title).shape},${rep([axis, parts[0].solid])})`);
  else {
    const top = product(title), kids = parts.map((p) => { const q = product(p.name), at = add(`AXIS2_PLACEMENT_3D('',${O},${dir([0, 0, 1])},${dir([1, 0, 0])})`), r = rep([axis, p.solid]); add(`SHAPE_DEFINITION_REPRESENTATION(${q.shape},${r})`); return { ...p, ...q, at, r }; });
    const whole = add(`SHAPE_REPRESENTATION('',(${[axis, ...kids.map((k) => k.at)].join(',')}),${ctx})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${top.shape},${whole})`);
    kids.forEach((k, i) => {
      const use = add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}','${text(k.name)}','',${top.def},${k.def},$)`), move = add(`ITEM_DEFINED_TRANSFORMATION('','',${axis},${k.at})`);
      const link = add(`(REPRESENTATION_RELATIONSHIP('','',${k.r},${whole}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${move}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
      add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${link},${add(`PRODUCT_DEFINITION_SHAPE('','',${use})`)})`);
    });
  }
  add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.map(([x, c]) => add(`STYLED_ITEM('color',(${styleOf(c)}),${x})`)).join(',')}),${ctx})`);
  const head = ['ISO-10303-21;', 'HEADER;', `FILE_DESCRIPTION(('${text(title)}'),'2;1');`, `FILE_NAME('${text(title)}.stp','${new Date().toISOString().slice(0, 19)}',(''),(''),'Magic Transformer 3D Print','Magic Transformer 3D Print','');`, "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;', 'DATA;'];
  return { text: `${[...head, ...L].join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`, faces, colors: paint.size };
}
