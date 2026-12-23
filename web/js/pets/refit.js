// 把做好的配件移到另一個外形上（角色的實際外形和配件版型不同時用，例如浮光魟）
//
// 大片的衣料、束帶、滾邊逐點貼過去；小件（珍珠、扣子、吊飾）整件移過去並順著新表面轉向，不會被拉歪。
// 飄動、吊飾、珠鏈（drape.js）的基準位置也一起更新，所以動態照常。
//
// warp：{ move(p) 就地移動一個點, turn(from, to) 回傳小件要轉的四元數（可為 null）, small 小件的尺寸上限 }
import * as THREE from 'three';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3();
const _I = new THREE.Matrix4();

// 配件裡需要特別處理的動態零件
export function motionsOf(obj) {
  const drape = obj.userData.drape || [];
  return {
    pivots: new Set(drape.filter((d) => d.pivot).map((d) => d.pivot)),
    chains: new Map(drape.filter((d) => d.holder).map((d) => [d.mesh, d])),
    flutters: drape.filter((d) => d.followers),
    swings: drape.filter((d) => d.axis),
  };
}

// 節點（含子物件）在外層座標裡的範圍
export function boundsOf(node, M, K, box = new THREE.Box3()) {
  if (node.isMesh) {
    const chain = K.chains.get(node), pos = node.geometry.attributes.position;
    if (chain) for (const p of [chain.A, chain.B]) box.expandByPoint(_v.copy(p).applyMatrix4(M));
    else for (let j = 0; j < (node.isInstancedMesh ? node.count : 1); j++) {
      const A = M.clone();
      if (node.isInstancedMesh) { node.getMatrixAt(j, _I); A.multiply(_I); }
      for (let i = 0; i < pos.count; i++) box.expandByPoint(_v.fromBufferAttribute(pos, i).applyMatrix4(A));
    }
  }
  for (const c of node.children) { c.updateMatrix(); boundsOf(c, M.clone().multiply(c.matrix), K, box); }
  return box;
}

// 整件搬動：from → to，並繞自己轉 q
export function shift(node, parent, from, to, q = null) {
  const T = new THREE.Matrix4().makeTranslation(to.x, to.y, to.z);
  if (q) T.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
  T.multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
  node.matrix.premultiply(parent.clone().invert().multiply(T).multiply(parent));
  node.matrix.decompose(node.position, node.quaternion, node.scale);
  node.updateMatrix();
}

function bend(mesh, M, warp) {
  const g = (mesh.geometry = new THREE.BufferGeometry().copy(mesh.geometry)), P = g.attributes.position, N = g.attributes.normal, inv = M.clone().invert(), nm = new THREE.Matrix3().getNormalMatrix(M), back = new THREE.Matrix3().getNormalMatrix(inv), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const e = 0.004;
  for (let i = 0; i < P.count; i++) {
    _v.fromBufferAttribute(P, i).applyMatrix4(M);
    if (N) {
      // 法線：把切面上的兩個方向一起移過去，再取外積
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      _t.set(Math.abs(n.x) < 0.6 ? 1 : 0, Math.abs(n.x) < 0.6 ? 0 : 1, 0).cross(n).normalize();
      _u.crossVectors(n, _t);
      a.copy(_v).addScaledVector(_t, e); b.copy(_v).addScaledVector(_u, e);
      warp.move(a); warp.move(b);
    }
    _w.copy(_v); warp.move(_w);
    if (N) {
      a.sub(_w); b.sub(_w); a.cross(b);
      if (a.lengthSq() > 1e-14) n.copy(a).normalize();
      n.applyMatrix3(back).normalize();
      N.setXYZ(i, n.x, n.y, n.z);
    }
    _w.applyMatrix4(inv);
    P.setXYZ(i, _w.x, _w.y, _w.z);
  }
  P.needsUpdate = true;
  if (N) N.needsUpdate = true;
  g.boundingBox = g.boundingSphere = null;
}

export function refit(node, parent, warp, K) {
  node.updateMatrix();
  const M = parent.clone().multiply(node.matrix);
  // 吊飾：移動掛點就好，角度由重力決定
  if (K.pivots.has(node)) { const p = _w.setFromMatrixPosition(M).clone(); shift(node, parent, p, warp.move(p.clone())); return; }
  const box = boundsOf(node, M, K);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  if (Math.max(size.x, size.y, size.z) < warp.small) {
    const c = box.getCenter(new THREE.Vector3()), to = warp.move(c.clone());
    shift(node, parent, c, to, warp.turn?.(c, to));
    return;
  }
  const chain = K.chains.get(node);
  if (chain) { const inv = M.clone().invert(); for (const p of [chain.A, chain.B]) warp.move(p.applyMatrix4(M)).applyMatrix4(inv); }
  else if (node.isInstancedMesh) {
    const inv = M.clone().invert();
    for (let j = 0; j < node.count; j++) {
      node.getMatrixAt(j, _I);
      _v.setFromMatrixPosition(_I).applyMatrix4(M);
      _I.setPosition(warp.move(_v).applyMatrix4(inv));
      node.setMatrixAt(j, _I);
    }
    node.instanceMatrix.needsUpdate = true;
  } else if (node.isMesh) bend(node, M, warp);
  for (const c of [...node.children]) refit(c, M, warp, K);
}

// 全部移完之後，更新飄動零件的基準
export function settle(K) {
  for (const f of K.flutters) { f.base = Float32Array.from(f.mesh.geometry.attributes.position.array); for (const o of f.followers) o.base.copy(o.obj.position); }
  for (const s of K.swings) s.base = s.obj.rotation[s.axis];
}
