// 預覽：Z 軸朝上的列印座標（mm）。拖曳環繞，三支滑桿讓模型繞 X／Y／Z 軸轉。標示線只畫在這裡，不會進匯出檔
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const STRUCT = { 0: '#c9c7d1', 1: '#7ea6e8', 2: '#35b58a', 3: '#f6cf94', 4: '#f0a3a7' };
const LINE = { fail: '#e0353f', weak: '#ef8a00' };
const VIEWS = { iso: [-0.62, -1, 0.5], front: [0, -1, 0.06], side: [1, 0, 0.06], back: [0, 1, 0.06], top: [0, -0.001, 1], bottom: [0, -0.001, -1] };

// 摺線（模型結構用）和風險零件的輪廓線
function edges(mesh) {
  const { V, F, T } = mesh, n = F.length / 3, N = new Float32Array(F.length), half = new Map(), crease = [], fail = [], weak = [];
  for (let t = 0; t < n; t++) {
    const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3, ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], wx = V[c] - V[a], wy = V[c + 1] - V[a + 1], wz = V[c + 2] - V[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l;
  }
  const push = (L, i, j) => L.push(V[i * 3], V[i * 3 + 1], V[i * 3 + 2], V[j * 3], V[j * 3 + 1], V[j * 3 + 2]);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const i = F[t * 3 + k], j = F[t * 3 + (k + 1) % 3], o = half.get(j * 2097152 + i);
    if (o === undefined) { half.set(i * 2097152 + j, t); continue; }
    const dot = N[t * 3] * N[o * 3] + N[t * 3 + 1] * N[o * 3 + 1] + N[t * 3 + 2] * N[o * 3 + 2], cls = Math.max(T[t], T[o]);
    if (cls >= 3 && (T[t] !== T[o] || dot < 0.93)) push(cls === 4 ? fail : weak, i, j);
    if (dot < 0.86 || (T[t] !== T[o] && dot < 0.995)) push(crease, i, j);
  }
  return { crease, fail, weak, N };
}

export function makeViewer(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 1, 4000);
  cam.up.set(0, 0, 1);
  const ctl = new OrbitControls(cam, renderer.domElement);
  ctl.minDistance = 20; ctl.maxDistance = 1800;
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9b2cc', 1.9));
  const sun = new THREE.DirectionalLight('#ffffff', 1.9); cam.add(sun); sun.position.set(-0.6, 1.1, 1); scene.add(cam);
  const turn = new THREE.Group(), model = new THREE.Group(), floor = new THREE.Group(), axes = new THREE.Group();
  turn.add(model); scene.add(turn, floor, axes);

  let mode = 'structure', lay = 'asm', res = null, bed = [256, 256, 256], showRisk = true, items = [], box = new THREE.Box3(), dirty = true, view = 'iso', focus = null;
  const rot = { x: 0, y: 0, z: 0 };
  const paint = () => { dirty = true; };
  ctl.addEventListener('change', paint);

  function label(text, color) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.font = '700 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 64, 34);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); return s;
  }
  function drop(o) { o.traverse((x) => { x.geometry?.dispose(); (Array.isArray(x.material) ? x.material : [x.material]).forEach((m) => { m?.map?.dispose(); m?.dispose(); }); }); o.clear(); }

  function drawFloor() {
    drop(floor);
    const [w, d] = bed, pts = [];
    for (let x = 0; x <= w + 0.01; x += 10) pts.push(x - w / 2, -d / 2, 0, x - w / 2, d / 2, 0);
    for (let y = 0; y <= d + 0.01; y += 10) pts.push(-w / 2, y - d / 2, 0, w / 2, y - d / 2, 0);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#8d86a8', transparent: true, opacity: 0.22 })); grid.position.z = -0.15;
    const f = [-w / 2, -d / 2, 0, w / 2, -d / 2, 0, w / 2, d / 2, 0, -w / 2, d / 2, 0], fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(f, 3));
    const frame = new THREE.LineLoop(fg, new THREE.LineBasicMaterial({ color: '#8d86a8', transparent: true, opacity: 0.7 })); frame.position.z = -0.15;
    floor.add(grid, frame);
  }

  // 列印座標軸，放在模型左側
  function drawAxes() {
    drop(axes); if (box.isEmpty()) return;
    const o = new THREE.Vector3(0, 0, 0), L = Math.max(12, (box.max.z - box.min.z) * 0.22); axes.position.set(box.min.x - L * 0.6, box.max.y, 0);
    [['X', '#d64550', [1, 0, 0]], ['Y', '#3a9a55', [0, 1, 0]], ['Z', '#3d74d6', [0, 0, 1]]].forEach(([t, c, v]) => {
      const dir = new THREE.Vector3(...v); axes.add(new THREE.ArrowHelper(dir, o, L, c, L * 0.22, L * 0.13));
      const s = label(t, c); s.scale.set(L * 0.56, L * 0.28, 1); s.position.addScaledVector(dir, L * 1.18); axes.add(s);
    });
  }

  function build() {
    drop(model); items = []; box.makeEmpty();
    if (!res) return paint();
    const spread = res.height * 0.45, single = res.pieces.length === 1;
    for (const p of res.pieces) {
      const M = lay === 'plate' ? p.print : p.asm, e = edges(M), n = M.F.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 3), S = new Float32Array(n * 3), c = new THREE.Color();
      const pal = Object.fromEntries(Object.entries(STRUCT).map(([k, v]) => { const q = new THREE.Color(v); return [k, [q.r, q.g, q.b]]; }));
      for (let i = 0; i < n; i++) {
        const v = M.F[i] * 3, t = (i / 3) | 0;
        for (let k = 0; k < 3; k++) { P[i * 3 + k] = M.V[v + k]; N[i * 3 + k] = e.N[t * 3 + k]; S[i * 3 + k] = pal[M.T[t]][k]; }
        if (i % 3 === 0) c.setRGB(M.C[t * 3] / 255, M.C[t * 3 + 1] / 255, M.C[t * 3 + 2] / 255, THREE.SRGBColorSpace);
        K[i * 3] = c.r; K[i * 3 + 1] = c.g; K[i * 3 + 2] = c.b;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      const col = { structure: new THREE.BufferAttribute(S, 3), color: new THREE.BufferAttribute(K, 3) };
      g.setAttribute('color', col[mode]);
      const skin = (sheer) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...(sheer ? { transparent: true, opacity: sheer, depthWrite: false } : {}) });
      const obj = new THREE.Group(), mesh = new THREE.Mesh(g, skin(p.glass && 0.28)); // 玻璃罩畫成透明，才看得到裡面
      if (p.glass) mesh.renderOrder = 1;
      obj.add(mesh);
      // 傘面、帽身這類透明的部分另外畫成半透明，傘骨和傘柄維持不透明
      if (!p.glass && M.S?.some((v) => v)) {
        const pick = (on) => { const L = []; M.S.forEach((v, t) => { if (!!v === on) L.push(t * 3, t * 3 + 1, t * 3 + 2); }); return L; }, solid = pick(false), sheer = pick(true);
        g.setIndex([...solid, ...sheer]); g.addGroup(0, solid.length, 0); g.addGroup(solid.length, sheer.length, 1);
        mesh.material = [mesh.material, skin(0.45)]; mesh.renderOrder = 1;
      }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(e.crease, 3));
      const crease = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#3a3352', transparent: true, opacity: 0.3 })); obj.add(crease);
      const marks = [];
      for (const cls of ['weak', 'fail']) {
        if (!e[cls].length) continue;
        const lg = new LineSegmentsGeometry(); lg.setPositions(e[cls]);
        // 被擋住的地方也用淡線畫出來，才不會漏看
        for (const hid of [true, false]) { const l = new LineSegments2(lg, new LineMaterial({ color: LINE[cls], linewidth: hid ? 1.4 : 2.6, transparent: true, opacity: hid ? 0.22 : 1, depthTest: !hid })); l.renderOrder = hid ? 2 : 3; obj.add(l); marks.push(l); }
      }
      if (lay === 'plate') obj.position.set(p.at[0], p.at[1], 0);
      if (lay === 'explode' && !single && !p.main) {
        const d = p.pin ? [0, 0, 0] : p.dir || [0, 0, 1], k = p.pin ? 0 : spread; obj.position.set(d[0] * k, d[1] * k, d[2] * k + (p.pin ? spread : 0));
      }
      model.add(obj); items.push({ p, g, col, crease, marks });
      g.computeBoundingBox(); box.union(g.boundingBox.clone().translate(obj.position));
    }
    drawAxes(); look(); apply();
  }
  function look() {
    for (const it of items) { it.g.setAttribute('color', it.col[mode]); it.crease.visible = mode === 'structure'; for (const l of it.marks) l.visible = showRisk; }
    paint();
  }
  // 三軸旋轉：繞模型中心轉；沒有轉的時候貼在列印板上
  function apply() {
    const c = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    model.position.copy(c).negate(); turn.position.copy(c);
    turn.rotation.set(rot.x * Math.PI / 180, rot.y * Math.PI / 180, rot.z * Math.PI / 180, 'ZYX');
    floor.visible = !(rot.x || rot.y); paint();
  }
  function frame(name = view, keep = false) {
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), r = s.length() / 2, v = Math.tan((cam.fov / 2) * Math.PI / 180), dist = (r / Math.min(v, v * cam.aspect)) * 1.12;
    const dir = keep ? cam.position.clone().sub(ctl.target).normalize() : new THREE.Vector3(...VIEWS[name]).normalize();
    if (!keep) view = name;
    // 下方有旋轉滑桿，畫面中心略往下移
    ctl.target.copy(c); if (Math.abs(dir.z) < 0.9) ctl.target.z -= r * 0.06;
    cam.position.copy(ctl.target).addScaledVector(dir, dist); ctl.update(); paint();
  }
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); paint(); }
  new ResizeObserver(resize).observe(host); resize(); drawFloor();
  const draw = () => { renderer.render(scene, cam); dirty = false; };
  renderer.setAnimationLoop(() => { if (dirty) draw(); });

  return {
    draw, frame,
    show(r, b, refit) { res = r; if (b.join() !== bed.join()) { bed = b; drawFloor(); } build(); frame(view, !refit); },
    setMode(m) { mode = m; look(); },
    setLay(l) { lay = l; build(); frame(view, true); },
    setRisk(on) { showRisk = on; look(); },
    rotate(axis, deg) { rot[axis] = deg; apply(); },
    resetRot() { rot.x = rot.y = rot.z = 0; apply(); },
    zoom(f) { cam.position.sub(ctl.target).multiplyScalar(f).add(ctl.target); ctl.update(); paint(); },
    dim(on) { renderer.domElement.style.opacity = on ? 0.45 : 1; },
    canvas: renderer.domElement,
  };
}
