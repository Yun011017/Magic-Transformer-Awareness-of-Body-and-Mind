// PetStage：魔法生物的 3D 舞台。
// 負責：渲染器、燈光、相機自動取景、背景場景、浮空光環／接觸陰影、點擊互動、
//      配件穿脫（佔用位置重疊才互斥，換角色時整套重新適配）、縮圖、GLB 匯出，以及對外 API：
//      setPetState(state) / setHeartRate(bpm) / triggerHeartbeat() / setArousalLevel(value)
// opts.live（魔法變身器首頁、角色展示頁）：角色會做專屬表演，左右拖曳可以轉動看造型

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PETS, petById } from './data.js';
import { ITEMS, SETS, CATEGORIES, itemById, setById, zonesFor } from './accessories.js';
import { anchorFor, neutralAnchor, buildItem } from './fit.js';
import { SCENES, buildScene } from './scenes.js';
import { STATES, damp, starGeometry, lowBall, Surface } from './core.js';
import { cellsOf, clashes } from './overlap.js';
import { layerOf, layOver, stacks } from './layers.js';
import { tickDrape } from './drape.js';
import { LiveMoves } from './live_moves.js';

const sceneById = (id) => SCENES.find((s) => s.id === id);
const sameSet = (a, b) => SETS.some((s) => s.items.includes(a) && s.items.includes(b));
const VIEWS = { front: 0, three_quarter: 0.5 };
const TURN = 1.35; // 拖曳最多轉到離鏡頭正面約 77 度
const GAZE = 2.5; // 點擊互動演完後，再看著人幾秒才轉回側面
const UP = new THREE.Vector3(0, 1, 0);
const noMotion = matchMedia('(prefers-reduced-motion: reduce)');

function softTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let noteTex = null;
function noteTexture() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 96;
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineWidth = 8; g.lineCap = 'round';
  g.beginPath(); g.ellipse(34, 72, 16, 12, -0.4, 0, 7); g.fill();
  g.beginPath(); g.moveTo(47, 70); g.lineTo(47, 16); g.quadraticCurveTo(52, 34, 72, 40); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PetStage {
  /**
   * @param {HTMLElement} container 放 canvas 的元素
   * @param {object} opts { transparent: 背景用 CSS 圖片時設 true, insets: {top,bottom} 上下預留比例, live: 會表演、可拖曳轉動 }
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.insets = { top: 0.14, bottom: 0.16, ...(opts.insets || {}) };
    this.listeners = {};
    this.clock = new THREE.Clock();
    this.worn = new Map(); // id -> { def, obj, zones }（目前角色身上實際戴著的）
    this.hidden = []; // 在搭配裡、但在目前角色身上和後選的配件重疊，暫時收起來的
    this.thumbCache = {}; // 單品縮圖（依角色）
    // 目前的搭配（換角色時保留，依新角色重新適配）；存在 localStorage，已移除的舊配件 id 會被略過
    this.storeKey = opts.storeKey || null;
    this.outfit = [];
    try {
      const saved = this.storeKey && JSON.parse(localStorage.getItem(this.storeKey));
      // 舊版的配件 id 換成新名稱，已移除的略過
      const RENAMED = { beibei_petal_wrap: 'beibei_petal_skirt', beibei_tidal_veil: 'beibei_tidal_skirt' };
      if (Array.isArray(saved?.outfit)) this.outfit = [...new Set(saved.outfit.map((id) => RENAMED[id] || id))].filter((id) => this.allowed(itemById(id)));
    } catch {}
    this.bpm = 0;
    this.nextBeat = Infinity;
    this.view = 'three_quarter';
    this.rotateMode = false;
    this.zoom = 1;
    this.turn = this.turnGoal = 0; // 拖曳轉動的角度
    this.turnHold = 0; // 放開後停一下再轉回來
    this.gaze = false; // 點擊互動時轉正看著人
    this.lookUp = 0; // 看著人時微微抬頭（鏡頭比角色高一點）
    this.actWait = 5; // 幾秒後自動表演
    this.moves = opts.live ? new LiveMoves(this) : null; // 圓形螢幕上的動作：歪頭聽、撒嬌、被摸…
    this.quiet = false; // 建立基準、呼吸情境時設 true，不自動表演

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0x000000, 0);
    container.appendChild(r.domElement);
    r.domElement.style.touchAction = 'none';

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.enableRotate = false;
    this.controls.enableZoom = false;

    // 柔和燈光：半球光＋主光＋補光（不做強烈發光）
    this.hemi = new THREE.HemisphereLight('#ffffff', '#c9b8e0', 1.4);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight('#ffffff', 1.4);
    this.key.position.set(2.5, 4.5, 4);
    this.scene.add(this.key);
    this.fill = new THREE.DirectionalLight('#ffe9f4', 0.45);
    this.fill.position.set(-3, 1.5, 2.5);
    this.scene.add(this.fill);

    // 角色腳下：接觸陰影（地面角色）與淡青色光環（浮空角色）
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: softTexture('rgba(40,30,70,0.38)', 'rgba(40,30,70,0)'), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.004;
    this.shadow.renderOrder = 1;
    this.scene.add(this.shadow);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 48),
      new THREE.MeshBasicMaterial({ color: '#9ff3ec', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.01;
    this.scene.add(this.ring);
    this.ringGlow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 48),
      new THREE.MeshBasicMaterial({ map: softTexture('rgba(160,245,236,0.45)', 'rgba(160,245,236,0)'), transparent: true, depthWrite: false }));
    this.ringGlow.rotation.x = -Math.PI / 2;
    this.ringGlow.position.y = 0.006;
    this.scene.add(this.ringGlow);

    // 狀態特效：開心冒小星星、安撫時頭上一朵淡淡的小雲
    this.fx = new THREE.Group();
    this.fx.name = 'state_fx';
    this.scene.add(this.fx);
    this.sparkles = [];
    this.sparkGeo = starGeometry(0.07, 0.015);
    this.sparkT = 0;
    const cloud = (this.cloud = new THREE.Group());
    cloud.name = 'comfort_cloud';
    this.cloudMat = new THREE.MeshStandardMaterial({ color: '#f4f1ff', roughness: 0.9, flatShading: true, transparent: true, opacity: 0 });
    for (const [x, y, r] of [[0, 0, 0.11], [0.11, -0.02, 0.08], [-0.11, -0.02, 0.085], [0.04, 0.07, 0.075]]) {
      const b = lowBall('#fff', r, 1, [1, 0.85, 0.85], { material: this.cloudMat });
      b.position.set(x, y, 0);
      cloud.add(b);
    }
    this.fx.add(cloud);

    this.holder = new THREE.Group();
    this.holder.name = 'pet_holder';
    this.scene.add(this.holder);

    // 點擊角色 → 轉正看著人並表演（或一次性回應）；左右拖曳 → 轉動看造型
    this.ray = new THREE.Raycaster();
    let down = null;
    this.drag = null;
    r.domElement.addEventListener('pointerdown', (e) => {
      down = [e.clientX, e.clientY];
      if (opts.live && !this.rotateMode && e.isPrimary && e.button === 0) this.drag = { x: e.clientX, last: e.clientX, at: e.timeStamp, v: 0, dir: 0, leg: 0, back: 0, hit: this.hits(e), from: this.turnGoal, on: false };
    });
    r.domElement.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || !e.isPrimary) return;
      if (this.stroke(d, e)) return;
      if (!d.on) {
        if (Math.abs(e.clientX - d.x) <= 6) return;
        d.on = true;
        this.gaze = false;
        this.moves.stop();
        r.domElement.style.cursor = 'grabbing';
        this.emit('turn');
      }
      const mid = VIEWS[this.view] ?? 0;
      this.turnGoal = THREE.MathUtils.clamp(d.from + (e.clientX - d.x) * 0.008, mid - TURN, mid + TURN);
    });
    const drop = (e) => {
      const d = this.drag;
      this.drag = null;
      if (d?.petting) this.moves.letGo();
      else if (d?.on) {
        this.turnHold = 1.5;
        // 在牠身上快速一甩：滑出去再彈回來；慢慢拖是轉動看造型
        if (e.type === 'pointerup' && d.hit && e.timeStamp - d.at < 300 && Math.abs(d.v) > 0.9 && this.canMove()) { this.turnGoal = d.from; this.lookAtViewer(); this.moves.play('fling', { side: Math.sign(d.v) }); }
      }
      this.touchMode();
    };
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) r.domElement.addEventListener(k, drop);
    this.touchMode();
    r.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      if (this.hits(e)) this.poke();
      else if (this.canMove() && this.pet.act < 0 && !this.moves.kind) { // 點牠旁邊：看過去、歪頭聽
        const rect = r.domElement.getBoundingClientRect();
        this.lookAtViewer();
        this.moves.play('listen', { side: e.clientX < rect.left + rect.width / 2 ? -1 : 1 });
      }
    });

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.setPet(opts.pet || PETS[0].id);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // ---------- 手勢 ----------
  hits(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    return !!this.pet && this.ray.intersectObject(this.pet.root, true).length > 0;
  }
  canMove() { return !!this.moves && !this.rotateMode && !this.show && this.pet.state !== 'comfort'; }
  // 在牠身上小幅來回：是在摸牠，不是要轉牠
  stroke(d, e) {
    const now = e.timeStamp, dx = e.clientX - d.last, dir = Math.sign(dx);
    if (dx) {
      d.v = d.v * 0.5 + (dx / Math.max(1, now - (d.moved ?? d.at))) * 0.5;
      d.moved = now;
      if (d.dir && dir !== d.dir) { if (d.leg > 8) d.back++; d.leg = 0; }
      d.leg += Math.abs(dx); d.dir = dir; d.last = e.clientX;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!d.petting && d.hit && d.back >= 2 && now - d.at < 1600 && Math.abs(e.clientX - d.x) < 110 && this.canMove()) {
      d.petting = true;
      this.lookAtViewer();
      this.moves.play('pet');
    }
    if (d.petting) this.moves.finger = Math.max(-1, Math.min(1, (e.clientX - rect.left - rect.width / 2) / (rect.width * 0.2)));
    return !!d.petting;
  }

  // ---------- 事件 ----------
  on(name, fn) { (this.listeners[name] ||= []).push(fn); return this; }
  emit(name, ...args) { for (const fn of this.listeners[name] || []) fn(...args); }

  // ---------- 角色 ----------
  setPet(id, { keepScene = false } = {}) {
    this.stopShow();
    this.stopMove();
    const def = petById(id);
    const prev = this.pet;
    if (prev) { this.holder.remove(prev.root); prev.dispose(); }
    this.worn.clear();
    this.def = def;
    this.pet = new def.cls(def);
    this.anchor = this.pet.anchor ? anchorFor(this.pet) : null; // 在戴配件之前量好角色外形
    this.dressUp();
    this.pet.setState(prev?.state || 'calm');
    this.pet.setArousal(prev?.arousalTarget ?? 0.3);
    this.holder.add(this.pet.root);
    this.ring.visible = this.ringGlow.visible = this.pet.floating;
    this.shadow.visible = this.groundShadow !== false;
    if (!keepScene && !this.opts.transparent) this.setScene(def.scene);
    this.fit();
    this.emit('pet', def);
    this.emit('accessories', { ids: this.wornIds(), removed: [], hidden: this.hidden, petChanged: true });
    return def;
  }

  // ---------- 配件 ----------
  // 單品可以自由混搭；佔用位置（zones）重疊、或在這隻角色身上外形實際擠在一起的，才會互相替換。
  // 規則一律是「後選的優先」：新穿上的留下，先前穿的換下來。
  allowed(def) { return !!def && (!def.preview || !!this.opts.preview); }
  items() { return ITEMS.filter((it) => this.allowed(it)); }
  sets() { return SETS.filter((s) => this.allowed(s)); }
  wornIds() { return [...this.worn.keys()]; }
  isWorn(id) { return this.worn.has(id); }
  isHidden(id) { return this.hidden.some((d) => d.id === id); }
  zonesOf(def) { return this.anchor ? zonesFor(def, this.anchor) : []; }
  // 已經戴著的配件裡，和 def（已掛上、物件為 obj）衝突的
  clashWith(def, obj) {
    const z = this.zonesOf(def);
    const others = [...this.worn.values()].filter((w) => w.def.id !== def.id);
    const out = others.filter((w) => w.zones.some((k) => z.includes(k)));
    // 同一套裝裡的單品是搭配好一起穿的（例如披風領口壓著項鍊），外形碰在一起不算衝突
    const rest = others.filter((w) => !out.includes(w) && !sameSet(w.def.id, def.id) && !stacks(w.def, def)); // 背包、披風、項鍊可以分層穿
    if (obj && rest.length) {
      const root = this.pet.root, mine = cellsOf(obj, root);
      for (const w of rest) if (clashes(mine, cellsOf(w.obj, root))) out.push(w);
    }
    return out.map((w) => w.def);
  }
  // 換角色時依搭配重新穿上：從最後選的開始穿，和已穿上的衝突的先收起來（保留在搭配裡，換回別的角色會再出現）
  dressUp() {
    this.hidden = [];
    for (const id of [...this.outfit].reverse()) {
      const def = itemById(id);
      if (!this.allowed(def)) continue;
      const w = this.attach(def);
      if (!w) continue;
      if (this.clashWith(def, w.obj).length) { this.detach(id); this.hidden.unshift(def); }
    }
    // 依搭配順序排好，讓 wornIds() 的順序和選的順序一致
    const order = new Map(this.outfit.map((id, i) => [id, i]));
    this.worn = new Map([...this.worn.entries()].sort((a, b) => order.get(a[0]) - order.get(b[0])));
    this.restack();
  }
  attach(def) {
    const obj = this.putOn(def);
    if (!obj) return null;
    const w = { def, obj, zones: this.zonesOf(def), over: '' };
    this.worn.set(def.id, w);
    return w;
  }
  putOn(def) {
    const mount = this.pet.mounts.body;
    if (!mount || !this.anchor) return null;
    let obj;
    try { obj = buildItem(def, this.anchor); } catch (e) { console.warn('配件建立失敗', def.id, e); return null; }
    obj.name = `acc_${def.id}`;
    obj.traverse((o) => { if (o.isMesh) o.userData.pet = this.def.id; });
    mount.add(obj);
    // 有些配件的一部分要掛在會動的部位上（角、翅膀、尾巴…），跟著動畫一起動
    for (const [parent, o] of obj.userData.extra || []) { o.traverse((m) => { if (m.isMesh) m.userData.pet = this.def.id; }); parent.add(o); }
    // 有些配件會讓角色身上的小零件讓位（例如睡帽下的額頭寶石），脫下時移回原位
    for (const m of obj.userData.moves || []) { m[2] = m[0].position.clone(); m[0].position.copy(m[1]); }
    this.pet.root.updateMatrixWorld(true);
    tickDrape(obj, this.clock.elapsedTime, 0); // 剛穿上：直接擺到靜止姿勢
    return obj;
  }
  // 移除時一起釋放幾何與這件配件自己的發光材質，不留下舊物件或動畫
  takeOff(obj) {
    const free = (o) => { o.geometry?.dispose(); if (o.material?.userData?.own) o.material.dispose(); };
    obj.parent?.remove(obj);
    obj.traverse(free);
    for (const [parent, o] of obj.userData.extra || []) { parent.remove(o); o.traverse(free); }
    for (const [o, , back] of obj.userData.moves || []) o.position.copy(back);
  }
  // 分層：披風蓋在項鍊外面、背包背在衣服和披風外面。裡層有變動時，外層重做一次
  restack() {
    const list = [...this.worn.values()];
    for (const L of [1, 2]) for (const w of list) {
      if (layerOf(w.def) !== L) continue;
      const under = list.filter((q) => layerOf(q.def) < L && stacks(q.def, w.def)), key = `/${under.map((q) => q.def.id).sort().join()}`;
      if (w.over === key) continue;
      if (w.over) { const obj = this.putOn(w.def); if (!obj) continue; this.takeOff(w.obj); w.obj = obj; }
      layOver(w.def, w.obj, this.anchor, this.pet.mounts.body, under.map((q) => q.obj));
      w.over = key;
    }
  }
  detach(id) {
    const w = this.worn.get(id);
    if (!w) return;
    this.takeOff(w.obj);
    this.worn.delete(id);
  }
  // 戴上一件；回傳因位置重疊被換下的單品（後選的優先）
  wear(id, { silent = false } = {}) {
    const def = itemById(id);
    if (!this.allowed(def)) return [];
    if (this.isWorn(id)) return [];
    const resume = this.settle(); // 用平常的姿勢判斷配件會不會擠在一起
    try { return this.putOver(def, id, silent); } finally { resume(); }
  }
  putOver(def, id, silent) {
    const w = this.attach(def);
    if (!w) return [];
    const removed = this.clashWith(def, w.obj);
    for (const r of removed) { this.detach(r.id); this.outfit = this.outfit.filter((x) => x !== r.id); }
    // 換下的、以及先前收起來但和這件衝突的，都從搭配裡拿掉
    this.restack();
    this.outfit = [...this.outfit.filter((x) => x !== id), id];
    this.hidden = this.hidden.filter((d) => this.outfit.includes(d.id) && d.id !== id);
    if (!silent) this.changed(removed);
    return removed;
  }
  remove(id) {
    this.outfit = this.outfit.filter((x) => x !== id);
    this.hidden = this.hidden.filter((d) => d.id !== id);
    if (this.isWorn(id)) { const resume = this.settle(); this.detach(id); this.restack(); resume(); }
    this.changed([]);
  }
  toggle(id) { if (this.isWorn(id) || this.isHidden(id)) { this.remove(id); return []; } return this.wear(id); }
  clearAccessories() { for (const id of this.wornIds()) this.detach(id); this.outfit = []; this.hidden = []; this.changed([]); }
  // 套用套裝：整套穿上，只換下和套裝單品位置重疊的配件，其他相容的配件保留；之後可以再到單品區自己加減
  applySet(setId) {
    const set = setById(setId);
    if (!this.allowed(set)) return [];
    const removed = [];
    for (const id of set.items) for (const r of this.wear(id, { silent: true })) if (!set.items.includes(r.id) && !removed.includes(r)) removed.push(r);
    this.changed(removed);
    this.emit('dressed', set);
    return removed;
  }
  // 完整穿戴的套裝；搭配剛好等於某一套時回傳那一套，否則是自訂搭配
  completeSets() { return this.sets().filter((s) => s.items.every((id) => this.isWorn(id))); }
  outfitStatus() {
    const ids = this.wornIds();
    if (!ids.length) return { kind: 'none', name: '未穿戴配件', ids };
    const exact = this.sets().find((s) => s.items.length === ids.length && s.items.every((id) => this.isWorn(id)));
    if (exact) return { kind: 'set', set: exact, name: exact.name, ids };
    // 完整穿著某一套、另外加了其他配件，也算自訂搭配（標示是哪一套加幾件）
    const base = this.completeSets().sort((a, b) => b.items.length - a.items.length)[0];
    return { kind: 'custom', name: '自訂搭配', base, extra: base ? ids.length - base.items.length : 0, ids };
  }
  // 單品縮圖：在目前角色身上實際穿起來的樣子（角套套在角上、量尺夾夾在翅膀上…），只拍配件本身
  itemThumbs(size = 84) {
    const key = `${this.def.id}@${size}`;
    if (!this.thumbCache[key]) this.thumbCache[key] = PetStage.renderItemThumbs(size, this.def.id, this.items());
    return this.thumbCache[key];
  }
  changed(removed = []) {
    // 戴上比較大的配件（例如集雨傘、泡泡頭罩）時，若超出目前取景範圍就重新取景，避免被裁切
    if (this.box && !this.rotateMode) {
      const box = this.measure();
      if (!this.box.containsBox(box)) this.fit();
    }
    if (this.storeKey) try { localStorage.setItem(this.storeKey, JSON.stringify({ outfit: this.outfit })); } catch {}
    this.emit('accessories', { ids: this.wornIds(), removed, hidden: this.hidden });
  }

  // ---------- 背景 ----------
  setScene(id) {
    const def = sceneById(id);
    if (!def) return;
    if (this.bg) { this.scene.remove(this.bg.group); this.bg.dispose(); }
    this.bg = buildScene(def);
    this.scene.add(this.bg.group);
    this.sceneId = id;
    const L = def.light;
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemi;
    this.key.color.set(L.key);
    this.key.intensity = L.keyI;
    this.scene.fog = new THREE.Fog(def.fog, 9, 26);
    this.emit('scene', def);
  }
  // 背景用 CSS 圖片時，只調整燈光配合背景色調
  setLight(L) {
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemi;
    this.key.color.set(L.key); this.key.intensity = L.keyI;
    this.shadow.visible = this.groundShadow = L.shadow !== false; // 純黑背景不畫地上的陰影
  }
  clearScene() {
    if (this.bg) { this.scene.remove(this.bg.group); this.bg.dispose(); this.bg = null; }
    this.scene.fog = null;
    this.sceneId = null;
    this.hemi.color.set('#fff6ec'); this.hemi.groundColor.set('#d7b9a4'); this.hemi.intensity = 1.4;
    this.key.color.set('#ffffff'); this.key.intensity = 1.4;
  }

  // ---------- 對外 API ----------
  setPetState(state) {
    if (!STATES.includes(state)) return false;
    if (state === 'comfort' && this.pet.state !== 'comfort' && this.moves && this.pet.act < 0) { this.pet.setState(state); this.moves.play('shy', { auto: true }); } // 嚇一跳往後退，再慢慢靠回來
    this.pet.setState(state);
    this.emit('state', state);
    return true;
  }
  get petState() { return this.pet.state; }
  setHeartRate(bpm) {
    this.bpm = Math.max(0, Math.min(200, +bpm || 0));
    const now = this.clock.elapsedTime;
    this.nextBeat = this.bpm > 0 ? Math.min(this.nextBeat, now + 60 / this.bpm) : Infinity;
  }
  triggerHeartbeat() { this.pet.heartbeat(); for (const w of this.worn.values()) w.obj.userData.beat?.(); this.emit('beat'); }
  setArousalLevel(v) { this.pet.setArousal(+v); }
  // 才藝表演：跟著節拍搖擺、小跳、轉身，最後鞠躬。只在畫面上動，量尺寸、匯出、同步的圖不受影響。
  // o：{ beatAt(t) 第 t 秒是第幾拍, seconds, every 幾拍搖一個來回, sway, hop, twist, mouth(t) 這一刻有沒有在唱 }
  startShow(o) {
    this.stopMove();
    this.pet.act = -1;
    this.show = { ...o, t: 0, beat: -1 };
    this.lookAtViewer();
    this.emit('show', true);
  }
  stopShow(done = false) { // done：演完了，不是被打斷
    if (!this.show) return;
    this.show = null;
    this.pet.singing = null;
    this.emit('show', false, done);
  }
  tickShow(dt) {
    const s = this.show;
    s.t += dt;
    if (s.t >= s.seconds || (this.quiet && !s.calm) || this.pet.state === 'comfort') { this.stopShow(s.t >= s.seconds); return; }
    this.pet.singing = { mouth: s.mouth(s.t) };
    if (!this.drag) this.lookAtViewer();
    const beat = Math.floor(s.beatAt(s.t));
    if (beat !== s.beat) { s.beat = beat; if (s.t < s.seconds - (s.hum ? 0.3 : 0.8)) this.floatNote(beat); }
  }
  // 從身邊飄起的音符
  floatNote(n) {
    noteTex ||= noteTexture();
    const half = this.box ? (this.box.max.x - this.box.min.x) / 2 : 0.5, side = n % 2 ? 1 : -1;
    const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex, color: ['#ff8fc8', '#8f7bff', '#3fc9ba', '#ffb23f'][n % 4], transparent: true, depthWrite: false }));
    st.position.set(side * half * (0.75 + Math.random() * 0.35), (this.topY ?? 1.2) * (0.45 + Math.random() * 0.3), 0.1);
    st.userData = { life: 0, max: 1.5, spin: 0, size: 0.2 };
    this.fx.add(st);
    this.sparkles.push(st);
  }
  danceMove(h) {
    const s = this.show;
    if (!s || noMotion.matches) return;
    const amp = Math.min(1, s.t / 0.5) * Math.min(1, Math.max(0, (s.seconds - (s.hum ? 0 : 1.3) - s.t) / 0.4)), b = s.beatAt(s.t), w = Math.sin((2 * Math.PI * b) / s.every);
    const bow = s.hum ? 0 : Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (s.t - s.seconds + 1.2) / 1.1))));
    h.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(bow * 0.32, amp * s.twist * Math.sin((Math.PI * b) / s.every), -amp * s.sway * w * 0.1)));
    h.position.set(amp * s.sway * w * 0.05, amp * s.hop * Math.abs(Math.sin(Math.PI * b)) * 0.13, 0);
  }

  poke() {
    if (this.show) { this.stopShow(); return; } // 表演中點牠：停下來
    if (this.opts.live && this.pet.state !== 'comfort') this.moves.tap(); // 安撫時不鬧它，只輕輕回應
    else this.pet.poke();
    if (this.opts.live) this.lookAtViewer();
    this.emit('poke', this.def);
  }
  // 平常側著身；點擊互動時轉到正對鏡頭，和人對看
  lookAtViewer() {
    const d = this.camera.position.clone().sub(this.controls.target);
    this.turnGoal = Math.atan2(d.x, d.z);
    this.turnHold = GAZE;
    this.gaze = true;
  }
  // 角色專屬表演（貝貝躲貓貓、月眠兔溜月亮…），內容寫在 species/*.js 的 animate()
  perform() { this.stopMove(); this.pet.perform(); }
  stopMove() { this.moves?.stop(); }
  // 量外形、拍照前先回到平常的姿勢；呼叫回傳的函式就接著演
  settle() {
    this.moves?.rest();
    const pet = this.pet, act = pet.act, pose = () => { pet.update(0, this.clock.elapsedTime); pet.root.updateMatrixWorld(true); };
    if (act < 0) return () => {};
    pet.act = -1;
    pose();
    return () => { pet.act = act; pose(); };
  }

  // ---------- 相機 ----------
  // 依角色在「靜止姿勢」的外框球體取景，保證耳朵、翅膀、尾巴不被裁到
  measure() {
    const root = this.pet.root, resume = this.settle();
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    resume();
    // 動畫會擺動，預留一點空間
    box.expandByScalar(0.08);
    // 浮空角色的光環在地面，要一起入鏡
    box.expandByPoint(new THREE.Vector3(0, 0, 0));
    this.topY = box.max.y;
    box.expandByPoint(new THREE.Vector3(0, box.max.y + 0.14, 0)); // 頭上留空間給安撫小雲
    return box;
  }
  fit() {
    const box = this.measure();
    this.box = box;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const cam = this.camera;
    const vfov = THREE.MathUtils.degToRad(cam.fov);
    const usableV = 1 - this.insets.top - this.insets.bottom; // 上方留給狀態文字，下方留給按鈕
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
    const radius = Math.max(size.x, size.z) * 0.5;
    const dV = (size.y * 0.5) / Math.tan((vfov * usableV) / 2) + radius;
    const dH = (Math.hypot(size.x, size.z) * 0.5 * 1.08) / Math.tan(hfov / 2 * 0.86) + radius * 0.4;
    this.baseDist = Math.max(dV, dH, 2.2);
    // 讓角色在可用區域（扣掉上下預留）裡置中
    const shift = (this.insets.top - this.insets.bottom) * 0.5; // 正數 = 角色往下移
    const worldPerUnit = 2 * Math.tan(vfov / 2) * this.baseDist;
    this.target = center.clone().add(new THREE.Vector3(0, shift * worldPerUnit, 0));
    this.applyView(true);
  }
  applyView(snap = false) {
    const az = VIEWS[this.view] ?? 0;
    const el = 0.16;
    const d = this.baseDist / this.zoom;
    const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d).add(this.target);
    this.camGoal = { pos, target: this.target.clone() };
    if (snap || !this.rotateMode) { this.camera.position.copy(pos); this.controls.target.copy(this.target); }
    this.controls.minDistance = this.baseDist * 0.45;
    this.controls.maxDistance = this.baseDist * 1.8;
    this.camera.near = 0.05;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }
  setView(v) { if (v in VIEWS) { this.view = v; this.turnGoal = 0; this.gaze = false; this.rotateMode && this.setRotateMode(false); this.applyView(); } }
  setRotateMode(on) {
    this.rotateMode = !!on;
    this.controls.enableRotate = this.rotateMode;
    this.controls.enableZoom = this.rotateMode;
    if (on) { this.turnGoal = 0; this.gaze = false; }
    this.touchMode();
    if (!on) this.applyView();
    this.emit('rotate', this.rotateMode);
  }
  // 手機：左右滑是轉角色，上下滑照樣捲動頁面
  touchMode() {
    if (!this.opts.live) return;
    const s = this.renderer.domElement.style;
    s.touchAction = this.rotateMode ? 'none' : 'pan-y';
    s.cursor = 'grab';
  }
  zoomBy(f) {
    if (this.rotateMode) {
      const dir = this.camera.position.clone().sub(this.controls.target);
      const len = THREE.MathUtils.clamp(dir.length() / f, this.controls.minDistance, this.controls.maxDistance);
      this.camera.position.copy(this.controls.target).addScaledVector(dir.normalize(), len);
    } else {
      this.zoom = THREE.MathUtils.clamp(this.zoom * f, 0.6, 2.2);
      this.applyView();
    }
  }
  resetCamera() { this.zoom = 1; this.view = 'three_quarter'; this.setRotateMode(false); this.fit(); }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.pet) this.fit();
  }

  // ---------- 每一幀 ----------
  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    if (t >= this.nextBeat) { this.triggerHeartbeat(); this.nextBeat = this.bpm > 0 ? t + 60 / this.bpm : Infinity; }
    if (this.show) this.tickShow(dt);
    if (this.opts.live) this.tickLive(dt);
    this.moves?.rest();
    this.pet.update(dt, t);
    this.moves?.tick(dt);
    // 會輕晃的配件（觸鬚、花瓣裙、鰭紗）與垂墜動態（吊飾、珠鏈、飄帶、薄紗）：先更新世界座標，動態才知道掛點在哪
    if (this.worn.size) this.pet.root.updateMatrixWorld(true);
    for (const w of this.worn.values()) { w.obj.userData.sway?.(t, dt); tickDrape(w.obj, t, dt); }
    this.bg?.tick(t, dt);
    // 光環與陰影跟著角色高度變化
    const h = Math.max(0, this.pet.motion.position.y);
    const sz = (this.box ? Math.max(this.box.max.x - this.box.min.x, this.box.max.z - this.box.min.z) : 1) * 0.75;
    this.shadow.scale.setScalar(sz * (1 - h * 0.35));
    this.shadow.material.opacity = this.pet.floating ? 0.45 : 1;
    const rs = sz * 0.75 * (1 + this.pet.glow * 0.08);
    this.ring.scale.setScalar(rs);
    this.ringGlow.scale.setScalar(rs * 1.15);
    this.ring.material.opacity = 0.45 + this.pet.glow * 0.3;
    this.tickFx(dt, t);
    this.controls.update();
    // 只有畫這一格時轉過去，畫完就擺正：量尺寸、配件垂墜、同步到螢幕的圖都還是正面
    const h3 = this.holder, turned = this.turn || this.lookUp || this.show || this.moves?.kind;
    if (turned) {
      h3.quaternion.setFromAxisAngle(UP, this.turn);
      if (this.lookUp) h3.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion), -this.lookUp));
      this.danceMove(h3);
      if (this.moves?.kind) this.moves.apply(h3);
    }
    this.renderer.render(this.scene, this.camera);
    if (turned) { h3.position.set(0, 0, 0); h3.scale.set(1, 1, 1); h3.quaternion.identity(); h3.updateWorldMatrix(false, false); for (const o of [this.shadow, this.ring, this.ringGlow]) o.position.x = o.position.z = 0; }
  }

  tickLive(dt) {
    const pet = this.pet;
    if (this.gaze && (pet.act >= 0 || pet.react >= 0 || this.moves.kind)) this.turnHold = GAZE; // 演完才開始倒數
    if (!this.drag && (this.turnHold -= dt) <= 0) { this.turnGoal = 0; this.gaze = false; }
    this.turn = damp(this.turn, this.turnGoal, this.drag ? 14 : this.gaze ? 6 : 3.5, dt);
    this.lookUp = damp(this.lookUp, this.gaze ? 0.1 : 0, 5, dt);
    if (!this.drag && !this.gaze && !this.turnGoal && Math.abs(this.turn) + this.lookUp < 0.004) this.turn = this.lookUp = 0;
    // 平靜時每隔十幾秒自己動一動（表演、張望、歪頭、撒嬌…）；正在看造型、建立基準、安撫時不打擾
    if (this.show || pet.act >= 0 || this.moves.kind || this.drag || this.turn || this.quiet || pet.state === 'comfort' || noMotion.matches) { this.actWait = Math.max(this.actWait, pet.act >= 0 || this.moves.kind ? 8 + Math.random() * 6 : 3); return; }
    if ((this.actWait -= dt) <= 0) this.moves.idle();
  }

  tickFx(dt, t) {
    const w = this.pet.w;
    const top = this.topY ?? 1.2;
    const half = this.box ? (this.box.max.x - this.box.min.x) / 2 : 0.5;
    // 開心、表演到高潮：從身體兩側往上飄的小星星
    const { act, actStars } = this.pet, show = actStars && act >= actStars[0] && act <= actStars[1];
    this.sparkT -= dt;
    if ((w.happy > 0.5 || show) && this.sparkT <= 0 && this.sparkles.length < 14) {
      this.sparkT = 0.22;
      const colors = ['#ffe9a8', '#ffc2e2', '#bff3ea'];
      const m = new THREE.MeshBasicMaterial({ color: colors[this.sparkles.length % 3], transparent: true, opacity: 1, depthWrite: false });
      const st = new THREE.Mesh(this.sparkGeo, m);
      const side = Math.random() < 0.5 ? -1 : 1;
      st.position.set(side * (half * (0.6 + Math.random() * 0.5)), top * (0.3 + Math.random() * 0.5), (Math.random() - 0.3) * 0.4);
      st.userData = { life: 0, max: 1.1 + Math.random() * 0.5, spin: (Math.random() - 0.5) * 4 };
      this.fx.add(st);
      this.sparkles.push(st);
    }
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const st = this.sparkles[i], u = st.userData;
      u.life += dt;
      const k = u.life / u.max;
      st.position.y += dt * (u.vy ?? 0.35); st.position.x += dt * (u.vx ?? 0);
      st.rotation.z += dt * u.spin;
      st.scale.setScalar((k < 0.2 ? k / 0.2 : 1) * (u.size ?? 1));
      st.material.opacity = 1 - Math.max(0, (k - 0.5) / 0.5);
      if (k >= 1) { this.fx.remove(st); st.material.dispose(); this.sparkles.splice(i, 1); }
    }
    // 安撫：頭上一朵慢慢飄的小雲
    this.cloudMat.opacity = damp(this.cloudMat.opacity, w.comfort > 0.5 ? 0.85 : 0, 3, dt);
    this.cloud.visible = this.cloudMat.opacity > 0.02;
    this.cloud.position.set(half * 0.55 + Math.sin(t * 0.5) * 0.04, top + 0.02 + Math.sin(t * 0.8) * 0.025, 0.05);
  }

  // ---------- 截圖 / 匯出 ----------
  snapshot() { return this.renderer.domElement.toDataURL('image/png'); }

  // 匯出目前角色＋已穿戴配件（只含當下姿勢，動畫沒有烘焙進 GLB）
  async exportGLB() {
    const [{ GLTFExporter }, { bakeInstances }] = await Promise.all([import('three/addons/exporters/GLTFExporter.js'), import('./meshio.js')]);
    const exporter = new GLTFExporter();
    const resume = this.settle(), root = this.pet.root, undo = bakeInstances(root); // 珠鏈先展開成一般網格
    let buf;
    try { buf = await new Promise((res, rej) => exporter.parse(root, res, rej, { binary: true, onlyVisible: true })); } finally { undo(); resume(); }
    const blob = new Blob([buf], { type: 'model/gltf-binary' });
    const names = this.wornIds().map((id) => id.split('_').slice(1).join('_'));
    const file = `${this.def.id}${names.length ? '_' + names.join('+') : ''}.glb`;
    return { blob, file, bytes: buf.byteLength };
  }
  async downloadGLB() {
    const { blob, file, bytes } = await this.exportGLB();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return { file, bytes };
  }

  // 匯出 OBJ / FBX（ASCII，只含當下姿勢）
  async downloadMesh(kind) {
    const m = await import('./meshio.js');
    const names = this.wornIds().map((id) => id.split('_').slice(1).join('_'));
    const base = `${this.def.id}${names.length ? '_' + names.join('+') : ''}`;
    const resume = this.settle();
    const r = kind === 'fbx' ? m.fbxFromObject(this.pet.root, { name: base }) : m.objFromObject(this.pet.root);
    resume();
    const blob = new Blob([r.text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${base}.${kind}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return { file: `${base}.${kind}`, bytes: blob.size, faces: r.faces, parts: r.parts };
  }
  // 匯出 STEP（.stp，三角面版本，只含當下的形狀，不含顏色與動畫）
  async downloadSTEP() {
    const { stepFromObject } = await import('./stp.js');
    const names = this.wornIds().map((id) => id.split('_').slice(1).join('_'));
    const base = `${this.def.id}${names.length ? '_' + names.join('+') : ''}`;
    const resume = this.settle();
    const { text, faces, parts } = stepFromObject(this.pet.root, { name: base });
    resume();
    const blob = new Blob([text], { type: 'application/step' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${base}.stp`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return { file: `${base}.stp`, bytes: blob.size, faces, parts };
  }

  // ---------- 縮圖（離屏渲染一次） ----------
  static renderThumbs(size = 112, az = 0.45) {
    const { r, scene, cam, done } = offscreen(size);
    const out = {};
    for (const def of PETS) {
      const pet = new def.cls(def);
      pet.update(0.016, 0.5);
      scene.add(pet.root);
      frame(cam, pet.root, az);
      r.render(scene, cam);
      out[def.id] = r.domElement.toDataURL('image/png');
      scene.remove(pet.root);
      pet.dispose();
    }
    done();
    return out;
  }
  // 單品縮圖：在指定角色身上建立（依那隻角色的部位掛好），只拍配件本身（角色身體不入鏡）
  static renderItemThumbs(size = 84, petId = null, items = ITEMS) {
    const { r, scene, cam, done } = offscreen(size);
    const out = {};
    let pet = null, a;
    if (petId) {
      const def = petById(petId);
      pet = new def.cls(def);
      pet.update(0.016, 0.5);
      scene.add(pet.root);
      a = anchorFor(pet);
      pet.root.traverse((o) => o.layers.set(2)); // 角色本身放在不拍的圖層
    } else a = neutralAnchor(Surface);
    cam.layers.set(0);
    const ghost = new THREE.MeshBasicMaterial({ color: '#cbbfe8', transparent: true, opacity: 0.5 });
    for (const it of items) {
      let obj;
      try { obj = buildItem(it, a); } catch (e) { console.warn(it.id, e); continue; }
      const parts = [obj];
      if (pet) {
        pet.mounts.body.add(obj);
        for (const [parent, o] of obj.userData.extra || []) { parent.add(o); parts.push(o); }
      } else scene.add(obj);
      for (const p of parts) p.traverse((o) => o.layers.set(0));
      scene.updateMatrixWorld(true);
      tickDrape(obj, 0.5, 0);
      frame(cam, parts, 0.5, 0.5, pet ? 0.2 : 0); // 從斜上方拍，項鍊、腰帶這類一圈的配件才看得出是環
      if (pet) {
        // 先畫一層淡淡的角色剪影當參考（看得出配件掛在哪裡），再畫配件本身
        r.autoClear = false;
        r.clear();
        cam.layers.set(2);
        scene.overrideMaterial = ghost;
        r.render(scene, cam);
        scene.overrideMaterial = null;
        cam.layers.set(0);
        r.render(scene, cam);
        r.autoClear = true;
      } else r.render(scene, cam);
      out[it.id] = r.domElement.toDataURL('image/png');
      for (const p of parts) { p.parent?.remove(p); p.traverse((o) => o.geometry?.dispose()); }
    }
    if (pet) { scene.remove(pet.root); pet.dispose(); }
    done();
    return out;
  }
  // 套裝縮圖：推薦角色穿著整套
  static renderSetThumbs(size = 96) {
    const { r, scene, cam, done } = offscreen(size);
    const out = {};
    for (const set of SETS) {
      const def = petById(set.pet);
      const pet = new def.cls(def);
      const a = anchorFor(pet);
      const on = [];
      for (const def of set.items.map(itemById).sort((p, q) => layerOf(p) - layerOf(q))) {
        const obj = buildItem(def, a);
        pet.mounts.body.add(obj);
        for (const [parent, o] of obj.userData.extra || []) parent.add(o);
        layOver(def, obj, a, pet.mounts.body, on.filter((q) => layerOf(q.def) < layerOf(def) && stacks(q.def, def)).map((q) => q.obj));
        on.push({ def, obj });
      }
      pet.update(0.016, 0.5);
      scene.add(pet.root);
      scene.updateMatrixWorld(true);
      for (const c of pet.mounts.body.children) tickDrape(c, 0.5, 0);
      frame(cam, pet.root, 0.45);
      r.render(scene, cam);
      out[set.id] = r.domElement.toDataURL('image/png');
      scene.remove(pet.root);
      pet.root.traverse((o) => o.geometry?.dispose());
      pet.dispose();
    }
    done();
    return out;
  }
}

function offscreen(size) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size);
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#e4dcf2', 1.9));
  const k = new THREE.DirectionalLight('#ffffff', 1.3);
  k.position.set(2, 4, 4);
  scene.add(k);
  const f = new THREE.DirectionalLight('#fff4fa', 0.5);
  f.position.set(-3, 1, 3);
  scene.add(f);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  return { r, scene, cam, done: () => { r.dispose(); r.forceContextLoss(); } };
}
function frame(cam, obj, az = 0.45, elev = 0.18, minR = 0) {
  const list = Array.isArray(obj) ? obj : [obj];
  const box = new THREE.Box3();
  for (const o of list) { o.updateWorldMatrix(true, true); box.expandByObject(o, true); }
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  sphere.radius = Math.max(sphere.radius, minR);
  const d = (sphere.radius * 1.12) / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2));
  cam.position.set(Math.sin(az) * d, sphere.center.y + d * elev, Math.cos(az) * d).add(new THREE.Vector3(sphere.center.x, 0, sphere.center.z));
  cam.lookAt(sphere.center);
}

export { PETS, SCENES, ITEMS, SETS, CATEGORIES, itemById, setById };
