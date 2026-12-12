// 配件實際外形的重疊檢查：把配件表面切成小方格（約 1.4% 身高），
// 兩件配件佔到同一批方格就算「疊在一起」。
// 用途：佔用位置（zones）不同、但在某隻角色身上剛好擠在一起的配件（例如頭箍和髮夾、項鍊和披風），
//       也要互相替換，避免同一個地方疊很多件。
// 座標以角色 root 為準，所以舞台縮放、角色位置都不影響結果；抽樣是固定的（不用亂數），每次結果都一樣。

import * as THREE from 'three';

const CELL = 0.014;      // 方格大小
const LIMIT = 0.03;      // 小的那件有多少比例的方格和另一件重疊，就算衝突
const STEP = 0.009;      // 三角形內抽樣間距

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();

function meshesOf(obj) {
  const out = [];
  obj.traverse((o) => o.isMesh && out.push(o));
  for (const [, e] of obj.userData.extra || []) e.traverse((o) => o.isMesh && out.push(o));
  return out;
}

// 配件表面佔到的方格（Set of "x,y,z"）
export function cellsOf(obj, root) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const cells = new Set();
  const put = (v) => cells.add(`${Math.floor(v.x / CELL)},${Math.floor(v.y / CELL)},${Math.floor(v.z / CELL)}`);
  for (const me of meshesOf(obj)) {
    if (me.userData.noClash) continue;
    _m.multiplyMatrices(_inv, me.matrixWorld);
    const pos = me.geometry.attributes.position, idx = me.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      _a.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(_m);
      _b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(_m);
      _c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(_m);
      const k = Math.min(24, Math.ceil(Math.max(_a.distanceTo(_b), _b.distanceTo(_c), _c.distanceTo(_a)) / STEP));
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const u = i / k || 0, v = j / k || 0;
        _p.copy(_a).multiplyScalar(1 - u - v).addScaledVector(_b, u).addScaledVector(_c, v);
        put(_p);
      }
    }
  }
  return cells;
}

// 兩組方格的重疊比例（以小的那組為分母）
export function overlapRatio(A, B) {
  const [s, l] = A.size <= B.size ? [A, B] : [B, A];
  if (!s.size) return 0;
  let hit = 0;
  for (const k of s) if (l.has(k)) hit++;
  return hit / s.size;
}

export const clashes = (A, B) => overlapRatio(A, B) > LIMIT;
