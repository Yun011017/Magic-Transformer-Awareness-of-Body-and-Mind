// 模型來源：借用網頁角色的 PetStage（同一套角色、配件、互斥規則），擺成固定的靜止姿勢後，
// 把每個看得見的網格展開成三角形零件交給列印引擎。原本的角色頁和主頁完全不受影響。
import * as THREE from 'three';
import { PetStage, PETS } from '../pets/stage.js';
import { ITEMS, SETS, itemById } from '../pets/accessories.js';
import { tickDrape } from '../pets/drape.js';

// 零件掛在哪個部位上（重建外形、收進貝殼時要一起移動）
const ON = /^(shell_lid|shell_bottom|motion|fin_[LR]|tail(_\d+)?)$/;

// 臉上的線條：網頁上是浮貼在表面的細管，列印時背面往臉裡長進去（LINE_ROOT），才會牢牢連在身體上
const LINE = /^(eyes_happy|brow_[LR]|mouth|lid_line)$/, LINE_ROOT = 0.03;

// 腮紅是一片沒有厚度的圓：做成背面埋在臉裡的圓柱，放大的開心腮紅邊緣才不會懸空
function plug(g, depth) {
  const P = g.attributes.position, n = P.count - 2, pos = [], at = (i, z) => [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1) + z]; // CircleGeometry：第 0 點是圓心，後面是一圈
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, [a, b, c, d] = [at(i, 0), at(j, 0), at(i, -depth), at(j, -depth)];
    pos.push(...at(-1, 0), ...a, ...b, ...at(-1, -depth), ...d, ...c, ...a, ...c, ...d, ...a, ...d, ...b);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}

// 可以匯出的表情：和網頁上三種狀態的臉一樣，身體維持同一個靜止姿勢
export const MOODS = { calm: '平靜', happy: '開心', comfort: '安撫' };

export { PETS, SETS, ITEMS, PetStage };

export function makeSource(host) {
  const stage = new PetStage(host, { transparent: true, storeKey: 'magicPrintOutfit', preview: true });
  stage.renderer.setAnimationLoop(null); // 只拿模型，不需要一直畫

  // 固定姿勢：呼吸與漂浮在中間點，每次匯出都一樣；只有臉依選擇的表情改變
  function pose(mood) {
    const pet = stage.pet;
    pet.setState('calm'); pet.setArousal(0); pet.arousal = 0; pet.glow = 0; pet.react = -1; pet.blinkAt = 9;
    pet.w = { calm: 1, happy: 0, comfort: 0 };
    pet.update(0, 0);
    pet.rest?.(); // 浮光魟：身體擺正、雙翼攤平
    pet.showFace({ smile: mood === 'happy', sulk: mood === 'comfort', rosy: mood === 'happy' ? 1 : 0 });
    pet.root.updateMatrixWorld(true);
    for (const w of stage.worn.values()) { w.obj.userData.sway?.(0, 0); tickDrape(w.obj, 0, 0); }
    pet.root.updateMatrixWorld(true);
  }

  function collect({ moon = true, mood = 'calm' } = {}) {
    if (stage.pet.parts.moon) stage.pet.parts.moon.visible = moon;
    pose(mood);
    const root = stage.pet.root, inv = root.matrixWorld.clone().invert(), parts = [], v = new THREE.Vector3(), c = new THREE.Color(), base = new THREE.Color(), I = new THREE.Matrix4(), N3 = new THREE.Matrix3(), w = new THREE.Vector3();
    const ownerOf = new Map();
    for (const [id, w] of stage.worn) { ownerOf.set(w.obj, id); for (const [, o] of w.obj.userData.extra || []) ownerOf.set(o, id); }
    const names = { body: stage.def.name };
    for (const id of stage.worn.keys()) names[id] = itemById(id).name;
    root.traverse((o) => {
      if (!o.isMesh) return;
      let own = 'body', name = '', on = '';
      for (let q = o; q; q = q.parent) { if (!q.visible) return; if (own === 'body' && ownerOf.has(q)) own = ownerOf.get(q); if (!name && q.name) name = q.name; if (!on && ON.test(q.name)) on = q.name; }
      const m = Array.isArray(o.material) ? o.material[0] : o.material, geo = own === 'body' && name === 'blush' ? plug(o.geometry, LINE_ROOT * 2) : o.geometry, pos = geo?.attributes?.position, relief = own === 'body' && LINE.test(name);
      if (!pos || m?.visible === false) return;
      const col = m.vertexColors ? geo.attributes.color : null, ix = geo.index, n = ix ? ix.count : pos.count;
      base.copy(m.color || new THREE.Color('#ffffff'));
      const inst = o.isInstancedMesh, clear = !!m.transparent && m.opacity < 0.9 && !/^blush/.test(name);
      for (let j = 0; j < (inst ? o.count : 1); j++) {
        const M = inv.clone().multiply(o.matrixWorld);
        if (inst) { o.getMatrixAt(j, I); M.multiply(I); }
        const P = new Float32Array(n * 3), C = new Float32Array(n * 3), nor = relief && name !== 'lid_line' ? o.geometry.attributes.normal : null;
        if (nor) N3.getNormalMatrix(M);
        // 半垂眼的小高光在網頁上靠反光呈現，列印時要真的凸出眼球表面
        const push = name === 'glint' ? stage.pet.faceParts.eyeR * 0.2 : 0;
        for (let i = 0; i < n; i++) {
          const k = ix ? ix.getX(i) : i;
          v.fromBufferAttribute(pos, k).applyMatrix4(M);
          if (nor && w.fromBufferAttribute(nor, k).applyMatrix3(N3).z < -1e-3) v.z -= LINE_ROOT;
          v.z += push;
          c.copy(base); if (col) { c.r *= col.getX(k); c.g *= col.getY(k); c.b *= col.getZ(k); }
          c.convertLinearToSRGB();
          P.set([v.x, v.y, v.z], i * 3); C.set([c.r, c.g, c.b], i * 3);
        }
        parts.push({ key: `${own}/${name}`, name, own, on, bead: !!inst, clear, relief, gem: o.geometry.type === 'OctahedronGeometry', P, C });
      }
    });
    return { petId: stage.def.id, petName: stage.def.name, floating: stage.pet.floating, names, parts };
  }
  return { stage, collect };
}
