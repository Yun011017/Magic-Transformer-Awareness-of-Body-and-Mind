// 會動的 3D 低多邊形背景：自己一個 canvas，放在角色 canvas 後面，用固定的廣角鏡頭拍場景，
// 構圖和其他背景圖一樣（兩側是裝飾、中央是空地留給角色），而且場景裡的小動畫會一直播。
// 角色的鏡頭怎麼轉，背景都不跟著動（和 CSS 背景圖的感覺一樣）。

import * as THREE from 'three';
import { SCENES, buildScene } from './scenes.js';

const sceneById = (id) => SCENES.find((s) => s.id === id);

const EYE = new THREE.Vector3(0, 1.45, 6.4);
const LOOK = new THREE.Vector3(0, 1.0, -2.4);

export class Backdrop {
  constructor(container) {
    this.container = container;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.outputColorSpace = THREE.SRGBColorSpace;
    const c = r.domElement;
    Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', pointerEvents: 'none' });
    c.className = 'backdrop';
    // 放在角色 canvas 和其他疊在舞台上的元素後面（但在容器的 CSS 背景圖前面）
    c.style.zIndex = '-1';
    container.style.isolation = 'isolate';
    container.insertBefore(c, container.firstChild);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#cccccc', 1.5);
    this.key = new THREE.DirectionalLight('#ffffff', 1.4);
    this.key.position.set(3, 5, 4);
    this.fill = new THREE.DirectionalLight('#ffffff', 0.35);
    this.fill.position.set(-3, 2, 3);
    this.scene.add(this.hemi, this.key, this.fill);
    this.resize();
  }
  set(id) {
    const def = sceneById(id);
    if (!def) return false;
    this.clearScene();
    this.bg = buildScene(def);
    this.scene.add(this.bg.group);
    this.id = id;
    const L = def.light;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemi;
    this.key.color.set(L.key); this.key.intensity = L.keyI;
    this.scene.fog = new THREE.Fog(def.fog, 8, 24);
    this.renderer.domElement.style.display = 'block';
    this.bg.tick(0, 0);
    return true;
  }
  clearScene() {
    if (this.bg) { this.scene.remove(this.bg.group); this.bg.dispose(); this.bg = null; }
    this.id = null;
  }
  hide() { this.clearScene(); this.renderer.domElement.style.display = 'none'; }
  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.frame(w / h);
  }
  // 依畫面比例調整視角：直的畫面加大視角，兩側的裝飾才不會全被切掉
  frame(aspect) {
    const cam = this.camera;
    cam.aspect = aspect;
    const halfW = 3.4, dist = EYE.distanceTo(LOOK);
    const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(halfW / (dist * aspect)));
    cam.fov = THREE.MathUtils.clamp(vfov, 34, 62);
    cam.position.copy(EYE);
    cam.lookAt(LOOK);
    cam.updateProjectionMatrix();
  }
  tick(t, dt) {
    if (!this.bg) return;
    this.bg.tick(t, dt);
    this.renderer.render(this.scene, this.camera);
  }
  // 產生一張靜態圖（選單縮圖用）
  snapshot(w, h, t = 3) {
    const r = this.renderer, old = new THREE.Vector2();
    r.getSize(old);
    r.setSize(w, h, false);
    this.frame(w / h);
    this.bg?.tick(t, 0);
    r.render(this.scene, this.camera);
    const url = r.domElement.toDataURL('image/jpeg', 0.9);
    r.setSize(old.x, old.y, false);
    this.frame(old.x / old.y);
    return url;
  }
  dispose() {
    this.clearScene();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
