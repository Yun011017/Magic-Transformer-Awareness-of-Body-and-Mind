// 把目前角色（含已穿戴配件）輸出成 OBJ 與 FBX（ASCII）。
// 和 GLB 一樣只含「當下的姿勢」，座標用模型單位、Y 軸朝上；動畫沒有烘焙。
//   OBJ：每個部件一個 object（o）＋法線，不含材質（OBJ 要另外的 .mtl 檔，這裡只給形狀）。
//   FBX：每個部件一個 Mesh＋法線＋一個簡單的漫反射顏色（材質的底色，透明度與發光不輸出）。

import * as THREE from 'three';

const num = (n) => (Math.abs(n) < 1e-9 ? '0' : +n.toFixed(6) + '');

// 取出所有看得見的網格，座標轉到 root 的座標系（等同 GLB 匯出的姿勢）
export function collectMeshes(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = [];
  const used = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    for (let p = o.parent; p; p = p.parent) if (!p.visible) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mat && mat.visible === false) return;
    const pos = o.geometry?.attributes?.position;
    if (!pos) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const nor = o.geometry.attributes.normal;
    const idx = o.geometry.index;
    const count = idx ? idx.count : pos.count;
    const P = new Float32Array(count * 3), N = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const s = idx ? idx.getX(i) : i;
      v.fromBufferAttribute(pos, s).applyMatrix4(m);
      P.set([v.x, v.y, v.z], i * 3);
      if (nor) v.fromBufferAttribute(nor, s).applyMatrix3(nm).normalize();
      else v.set(0, 1, 0);
      N.set([v.x, v.y, v.z], i * 3);
    }
    let rgb = [0.8, 0.8, 0.8];
    if (mat?.color) { const c = { r: 0, g: 0, b: 0 }; mat.color.getRGB(c, THREE.SRGBColorSpace); rgb = [c.r, c.g, c.b]; }
    let name = (o.name || o.parent?.name || 'part').replace(/[^\w\-]/g, '_');
    const k = (used.get(name) || 0) + 1; used.set(name, k);
    if (k > 1) name += '_' + k;
    out.push({ name, P, N, count, rgb });
  });
  return out;
}

export function objFromObject(root) {
  const parts = collectMeshes(root);
  const L = ['# 魔法變身器 · 目前角色（Y 軸朝上，模型單位，只含當下姿勢）'];
  let base = 1, tris = 0;
  for (const p of parts) {
    L.push(`o ${p.name}`);
    for (let i = 0; i < p.count; i++) L.push(`v ${num(p.P[i * 3])} ${num(p.P[i * 3 + 1])} ${num(p.P[i * 3 + 2])}`);
    for (let i = 0; i < p.count; i++) L.push(`vn ${num(p.N[i * 3])} ${num(p.N[i * 3 + 1])} ${num(p.N[i * 3 + 2])}`);
    for (let i = 0; i < p.count; i += 3) { const a = base + i; L.push(`f ${a}//${a} ${a + 1}//${a + 1} ${a + 2}//${a + 2}`); tris++; }
    base += p.count;
  }
  return { text: L.join('\n') + '\n', faces: tris, parts: parts.length };
}

export function fbxFromObject(root, { name = 'pet' } = {}) {
  const parts = collectMeshes(root);
  const O = [], C = [];
  let id = 1000;
  const list = (arr) => Array.from(arr, num).join(',');
  let tris = 0;
  for (const p of parts) {
    const gid = ++id, mid = ++id, matId = ++id;
    const nTri = p.count / 3;
    tris += nTri;
    // 每個三角形各自的 3 個頂點（不合併），多邊形最後一個索引要取反（-i-1）
    const idxs = [];
    for (let i = 0; i < p.count; i += 3) idxs.push(i, i + 1, -(i + 2) - 1);
    O.push(`\tGeometry: ${gid}, "Geometry::${p.name}", "Mesh" {
\t\tVertices: *${p.count * 3} {
\t\t\ta: ${list(p.P)}
\t\t}
\t\tPolygonVertexIndex: *${idxs.length} {
\t\t\ta: ${idxs.join(',')}
\t\t}
\t\tGeometryVersion: 124
\t\tLayerElementNormal: 0 {
\t\t\tVersion: 101
\t\t\tName: ""
\t\t\tMappingInformationType: "ByPolygonVertex"
\t\t\tReferenceInformationType: "Direct"
\t\t\tNormals: *${p.count * 3} {
\t\t\t\ta: ${list(p.N)}
\t\t\t}
\t\t}
\t\tLayerElementMaterial: 0 {
\t\t\tVersion: 101
\t\t\tName: ""
\t\t\tMappingInformationType: "AllSame"
\t\t\tReferenceInformationType: "IndexToDirect"
\t\t\tMaterials: *1 {
\t\t\t\ta: 0
\t\t\t}
\t\t}
\t\tLayer: 0 {
\t\t\tVersion: 100
\t\t\tLayerElement:  {
\t\t\t\tType: "LayerElementNormal"
\t\t\t\tTypedIndex: 0
\t\t\t}
\t\t\tLayerElement:  {
\t\t\t\tType: "LayerElementMaterial"
\t\t\t\tTypedIndex: 0
\t\t\t}
\t\t}
\t}`);
    O.push(`\tModel: ${mid}, "Model::${p.name}", "Mesh" {
\t\tVersion: 232
\t\tProperties70:  {
\t\t\tP: "InheritType", "enum", "", "",1
\t\t\tP: "DefaultAttributeIndex", "int", "Integer", "",0
\t\t}
\t\tShading: T
\t\tCulling: "CullingOff"
\t}`);
    O.push(`\tMaterial: ${matId}, "Material::${p.name}_mat", "" {
\t\tVersion: 102
\t\tShadingModel: "lambert"
\t\tMultiLayer: 0
\t\tProperties70:  {
\t\t\tP: "DiffuseColor", "Color", "", "A",${num(p.rgb[0])},${num(p.rgb[1])},${num(p.rgb[2])}
\t\t\tP: "Diffuse", "Vector3D", "Vector", "",${num(p.rgb[0])},${num(p.rgb[1])},${num(p.rgb[2])}
\t\t\tP: "Opacity", "double", "Number", "",1
\t\t}
\t}`);
    C.push(`\tC: "OO",${mid},0`, `\tC: "OO",${gid},${mid}`, `\tC: "OO",${matId},${mid}`);
  }
  const text = `; FBX 7.4.0 project file
; 魔法變身器 · ${name}（Y 軸朝上，模型單位，只含當下姿勢，沒有動畫）
FBXHeaderExtension:  {
\tFBXHeaderVersion: 1003
\tFBXVersion: 7400
\tCreator: "magic-transformer"
}
GlobalSettings:  {
\tVersion: 1000
\tProperties70:  {
\t\tP: "UpAxis", "int", "Integer", "",1
\t\tP: "UpAxisSign", "int", "Integer", "",1
\t\tP: "FrontAxis", "int", "Integer", "",2
\t\tP: "FrontAxisSign", "int", "Integer", "",1
\t\tP: "CoordAxis", "int", "Integer", "",0
\t\tP: "CoordAxisSign", "int", "Integer", "",1
\t\tP: "UnitScaleFactor", "double", "Number", "",100
\t}
}
Definitions:  {
\tVersion: 100
\tCount: ${parts.length * 3 + 1}
\tObjectType: "GlobalSettings" {
\t\tCount: 1
\t}
\tObjectType: "Model" {
\t\tCount: ${parts.length}
\t}
\tObjectType: "Geometry" {
\t\tCount: ${parts.length}
\t}
\tObjectType: "Material" {
\t\tCount: ${parts.length}
\t}
}
Objects:  {
${O.join('\n')}
}
Connections:  {
${C.join('\n')}
}
`;
  return { text, faces: tris, parts: parts.length };
}
