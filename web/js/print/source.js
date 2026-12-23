// 模型來源：借用網頁角色的 PetStage（同一套角色、配件、互斥規則），擺成固定的靜止姿勢後，
// 把每個看得見的網格展開成三角形零件交給列印引擎。原本的角色頁和主頁完全不受影響。
import * as THREE from 'three';
import { PetStage, PETS } from '../pets/stage.js';
import { ITEMS, SETS, itemById } from '../pets/accessories.js';
import { tickDrape } from '../pets/drape.js';

// 零件掛在哪個部位上（重建外形、收進貝殼時要一起移動）
const ON = /^(shell_lid|shell_bottom|motion|fin_[LR]|tail(_\d+)?)$/;

export { PETS, SETS, ITEMS, PetStage };

export function makeSource(host) {
  const stage = new PetStage(host, { transparent: true, storeKey: 'magicPrintOutfit', preview: true });
  stage.renderer.setAnimationLoop(null); // 只拿模型，不需要一直畫

  // 固定姿勢：平靜、眼睛張開、呼吸與漂浮在中間點，每次匯出都一樣
  function pose() {
    const pet = stage.pet;
    pet.setState('calm'); pet.setArousal(0); pet.arousal = 0; pet.glow = 0; pet.react = -1; pet.blinkAt = 9;
    pet.w = { calm: 1, happy: 0, comfort: 0 };
    pet.update(0, 0);
    // 魟魚：身體擺正、雙鰭攤平，重建外形時才有固定的基準
    if (pet.fins) { pet.lean.rotation.set(0, 0, 0); pet.lean.position.x = 0; for (const f of pet.fins) f.rotation.set(0, 0, 0); }
    pet.root.updateMatrixWorld(true);
    for (const w of stage.worn.values()) { w.obj.userData.sway?.(0, 0); tickDrape(w.obj, 0, 0); }
    pet.root.updateMatrixWorld(true);
  }

  function collect({ moon = true } = {}) {
    if (stage.pet.parts.moon) stage.pet.parts.moon.visible = moon;
    pose();
    const root = stage.pet.root, inv = root.matrixWorld.clone().invert(), parts = [], v = new THREE.Vector3(), c = new THREE.Color(), base = new THREE.Color(), I = new THREE.Matrix4();
    const ownerOf = new Map();
    for (const [id, w] of stage.worn) { ownerOf.set(w.obj, id); for (const [, o] of w.obj.userData.extra || []) ownerOf.set(o, id); }
    const names = { body: stage.def.name };
    for (const id of stage.worn.keys()) names[id] = itemById(id).name;
    root.traverse((o) => {
      if (!o.isMesh) return;
      let own = 'body', name = '', on = '';
      for (let q = o; q; q = q.parent) { if (!q.visible) return; if (own === 'body' && ownerOf.has(q)) own = ownerOf.get(q); if (!name && q.name) name = q.name; if (!on && ON.test(q.name)) on = q.name; }
      const m = Array.isArray(o.material) ? o.material[0] : o.material, pos = o.geometry?.attributes?.position;
      if (!pos || m?.visible === false) return;
      const col = m.vertexColors ? o.geometry.attributes.color : null, ix = o.geometry.index, n = ix ? ix.count : pos.count;
      base.copy(m.color || new THREE.Color('#ffffff'));
      const inst = o.isInstancedMesh, clear = !!m.transparent && m.opacity < 0.9 && !/^blush/.test(name);
      for (let j = 0; j < (inst ? o.count : 1); j++) {
        const M = inv.clone().multiply(o.matrixWorld);
        if (inst) { o.getMatrixAt(j, I); M.multiply(I); }
        const P = new Float32Array(n * 3), C = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const k = ix ? ix.getX(i) : i;
          v.fromBufferAttribute(pos, k).applyMatrix4(M);
          c.copy(base); if (col) { c.r *= col.getX(k); c.g *= col.getY(k); c.b *= col.getZ(k); }
          c.convertLinearToSRGB();
          P.set([v.x, v.y, v.z], i * 3); C.set([c.r, c.g, c.b], i * 3);
        }
        parts.push({ key: `${own}/${name}`, name, own, on, bead: !!inst, clear, gem: o.geometry.type === 'OctahedronGeometry', P, C });
      }
    });
    return { petId: stage.def.id, petName: stage.def.name, floating: stage.pet.floating, names, parts };
  }
  return { stage, collect };
}
