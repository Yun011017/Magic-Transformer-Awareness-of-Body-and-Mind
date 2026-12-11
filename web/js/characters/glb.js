// 自訂模型：把 Blender 匯出的 pet.glb 放進 web/models/，就會多一個「自訂模型」角色
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export class GlbCharacter {
  static load(url) {
    return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject));
  }

  constructor(gltf) {
    this.id = 'custom';
    this.name = '自訂模型';
    this.lines = { calm: ['你的訊號很平穩～'], alert: ['訊號在變化喔！'], comfort: ['變化好明顯，我陪你深呼吸'], happy: ['好開心！'], poke: ['嗨！'], sleep: ['把手指放上感測區吧！'] };
    this.group = new THREE.Group();
    this.jumpHeight = 0;
    const model = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    model.scale.setScalar(1.3 / Math.max(size.x, size.y, size.z));
    box.setFromObject(model);
    model.position.y -= box.min.y;
    this.model = model;
    this.group.add(model);
    this.gemMat = new THREE.MeshStandardMaterial({ color: '#6fe3d4', emissive: '#6fe3d4', roughness: 0.15, flatShading: true });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), this.gemMat);
    this.gem.position.set(0, 1.5, 0);
    this.group.add(this.gem);
    if (gltf.animations.length) {
      this.mixer = new THREE.AnimationMixer(model);
      gltf.animations.forEach((clip) => this.mixer.clipAction(clip).play());
    }
  }

  update({ t, dt, beat, bpm, mood }) {
    if (this.mixer) { this.mixer.timeScale = bpm / 72; this.mixer.update(dt); }
    this.jumpHeight = mood === 'happy' ? Math.abs(Math.sin(t * 8)) * 0.2 : 0;
    this.model.position.y = this.jumpHeight;
    const sq = 1 + beat * 0.06;
    this.group.scale.set(sq, 2 - sq, sq);
  }

  setGlow(color, beat) {
    this.gemMat.color.copy(color);
    this.gemMat.emissive.copy(color);
    this.gemMat.emissiveIntensity = 0.5 + beat * 2.4;
    this.gem.rotation.y += 0.03;
  }

  setAccessory() {}

  dispose() { this.group.remove(this.model); }
}
