// 把目前角色（含已穿戴配件）輸出成 STEP（.stp，AP214）。
// STEP 是 CAD 的格式，這裡輸出的是「三角面」版本：每個三角形一個平面（封閉的部件是實體 MANIFOLD_SOLID_BREP，沒封閉的是曲面殼），
// 不是平滑的曲面（NURBS），所以在 CAD 裡看起來會有稜角；每個三角形是一個平面（ADVANCED_FACE＋PLANE），邊共用，匯入後會縫合成殼。
// 只含當下的姿勢與形狀；顏色、材質、動畫不會輸出。
//
//   stepFromObject(root, { name }) → { text, faces, parts }
//   單位：mm，1 個模型單位 = 100 mm（貝貝約 15 cm 寬、9 cm 高）；模型轉成 Z 軸朝上，底部貼在 Z=0、中心在原點。

import * as THREE from 'three';
import { placements } from './meshio.js';

const UNIT_MM = 100;
const f = (n) => (Math.abs(n) < 1e-9 ? '0.' : n.toFixed(5).replace(/0+$/, '').replace(/\.$/, '.'));
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, '_');

// 取出一個 Mesh 在 root 座標系下的三角形（Y 朝上 → Z 朝上：x, -z, y）；m：這一份網格的矩陣
function trianglesOf(mesh, m) {
  const pos = mesh.geometry?.attributes?.position;
  if (!pos) return null;
  const idx = mesh.geometry.index;
  const v = new THREE.Vector3();
  const pts = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    pts.push([v.x * UNIT_MM, -v.z * UNIT_MM, v.y * UNIT_MM]);
  }
  const n = idx ? idx.count : pos.count;
  const tris = [];
  for (let i = 0; i < n; i += 3) tris.push(idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2]);
  return { pts, tris };
}

export function stepFromObject(root, { name = 'pet', author = '' } = {}) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    for (let p = o.parent; p; p = p.parent) if (!p.visible) return;
    if (o.material && o.material.visible === false) return;
    // 珠鏈的每一顆珠子各自是一個實體
    for (const m of placements(o, new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld))) {
      const t = trianglesOf(o, m);
      if (t && t.tris.length) parts.push({ name: o.name || o.parent?.name || 'part', ...t });
    }
  });

  // 把整體移到原點、底部貼 Z=0
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity;
  for (const p of parts) for (const [x, y, z] of p.pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); minZ = Math.min(minZ, z); }
  const ox = (minX + maxX) / 2, oy = (minY + maxY) / 2, oz = minZ;

  const lines = [];
  let id = 0;
  const add = (s) => { lines.push(`#${++id}=${s};`); return id; };
  const ref = (n) => `#${n}`;

  const app = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ref(app)})`);
  const pctx = add(`PRODUCT_CONTEXT('',${ref(app)},'mechanical')`);
  const prod = add(`PRODUCT('${esc(name)}','${esc(name)}','',(${ref(pctx)}))`);
  const pdf = add(`PRODUCT_DEFINITION_FORMATION('','',${ref(prod)})`);
  const pdc = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${ref(app)},'design')`);
  const pd = add(`PRODUCT_DEFINITION('design','',${ref(pdf)},${ref(pdc)})`);
  const pds = add(`PRODUCT_DEFINITION_SHAPE('','',${ref(pd)})`);
  const sdrSlot = id + 1; // SHAPE_DEFINITION_REPRESENTATION 先佔位，等形狀建好再補上
  lines.push(''); id += 1;
  const lenU = add("(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))");
  const angU = add('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))');
  const solU = add('(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
  const unc = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),${ref(lenU)},'distance_accuracy_value','confusion accuracy')`);
  const ctx = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${ref(unc)})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${ref(lenU)},${ref(angU)},${ref(solU)})) REPRESENTATION_CONTEXT('','3D'))`);
  const o0 = add("CARTESIAN_POINT('',(0.,0.,0.))");
  const dz = add("DIRECTION('',(0.,0.,1.))");
  const dx = add("DIRECTION('',(1.,0.,0.))");
  const axis = add(`AXIS2_PLACEMENT_3D('',${ref(o0)},${ref(dz)},${ref(dx)})`);

  const items = [axis];
  let faces = 0, k = 0;
  for (const part of parts) {
    // 合併位置相同的頂點，才看得出殼是不是封閉
    const key = new Map(), map = new Array(part.pts.length), P = [], pids = [], vids = [];
    part.pts.forEach(([x, y, z], i) => {
      const kk = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
      let u = key.get(kk);
      if (u === undefined) {
        u = P.length; key.set(kk, u);
        const q = [x - ox, y - oy, z - oz];
        P.push(q);
        pids.push(add(`CARTESIAN_POINT('',(${f(q[0])},${f(q[1])},${f(q[2])}))`));
        vids.push(null); // 頂點與邊用到才建立
      }
      map[i] = u;
    });
    const vertex = (u) => (vids[u] ??= add(`VERTEX_POINT('',${ref(pids[u])})`));
    const dirId = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return add(`DIRECTION('',(${f(x / l)},${f(y / l)},${f(z / l)}))`); };
    const edges = new Map(); // 「小頂點_大頂點」→ { id, count }
    const edgeOf = (a, b) => {
      const lo = a < b ? a : b, hi = a < b ? b : a, e = `${lo}_${hi}`;
      let E = edges.get(e);
      if (!E) {
        const d = [P[hi][0] - P[lo][0], P[hi][1] - P[lo][1], P[hi][2] - P[lo][2]];
        const vec = add(`VECTOR('',${ref(dirId(...d))},${f(Math.hypot(...d))})`);
        const line = add(`LINE('',${ref(pids[lo])},${ref(vec)})`);
        E = { id: add(`EDGE_CURVE('',${ref(vertex(lo))},${ref(vertex(hi))},${ref(line)},.T.)`), count: 0 };
        edges.set(e, E);
      }
      E.count++;
      return add(`ORIENTED_EDGE('',*,*,${ref(E.id)},${a < b ? '.T.' : '.F.'})`);
    };
    const fs = [];
    for (const [a0, b0, c0] of part.tris) {
      const a = map[a0], b = map[b0], c = map[c0];
      if (a === b || b === c || a === c) continue; // 退化的三角形 CAD 會拒絕
      const A = P[a], B = P[b], C = P[c];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (Math.hypot(nx, ny, nz) < 1e-6) continue; // 面積幾乎是 0
      // 平面：以第一個頂點為原點，法線朝外（逆時針為外），參考方向沿第一條邊
      const plane = add(`PLANE('',${ref(add(`AXIS2_PLACEMENT_3D('',${ref(pids[a])},${ref(dirId(nx, ny, nz))},${ref(dirId(ux, uy, uz))})`))})`);
      const loop = add(`EDGE_LOOP('',(${ref(edgeOf(a, b))},${ref(edgeOf(b, c))},${ref(edgeOf(c, a))}))`);
      const bound = add(`FACE_OUTER_BOUND('',${ref(loop)},.T.)`);
      fs.push(add(`ADVANCED_FACE('',(${ref(bound)}),${ref(plane)},.T.)`));
    }
    if (!fs.length) continue;
    faces += fs.length;
    const closed = edges.size > 0 && [...edges.values()].every((E) => E.count === 2);
    const list = fs.map(ref).join(',');
    const label = `${esc(part.name)}_${++k}`;
    if (closed) {
      const shell = add(`CLOSED_SHELL('',(${list}))`);
      items.push(add(`MANIFOLD_SOLID_BREP('${label}',${ref(shell)})`));
    } else {
      const shell = add(`OPEN_SHELL('',(${list}))`);
      items.push(add(`SHELL_BASED_SURFACE_MODEL('${label}',(${ref(shell)}))`));
    }
  }
  const rep = add(`SHAPE_REPRESENTATION('${esc(name)}',(${items.map(ref).join(',')}),${ref(ctx)})`);
  lines[sdrSlot - 1] = `#${sdrSlot}=SHAPE_DEFINITION_REPRESENTATION(${ref(pds)},${ref(rep)});`;

  const date = new Date().toISOString().slice(0, 19);
  const text = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('${esc(name)} faceted model'),'2;1');`,
    `FILE_NAME('${esc(name)}.stp','${date}',('${esc(author)}'),(''),'magic-transformer','magic-transformer','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
  return { text, faces, parts: parts.length };
}
