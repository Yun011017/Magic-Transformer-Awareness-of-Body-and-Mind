// 把目前搭配好的角色變成圓形螢幕用的素材，再分塊傳過去。
//
// 新格式（PETA）：背景一張＋去背的角色動畫格。每一格只拍「四肢和表情」，
// 呼吸、彈跳、漂浮、心跳脹縮由螢幕即時算，所以動作會跟著感測器。
// 舊韌體不認得新格式（不會回應），就改傳原本的三張 160×160 合成圖。
//
// appearancePixels() 的回傳值請當成不透明的物件，直接交給 sendAppearance()。
import { Box3, Sphere, Vector3, Vector2, Quaternion } from 'three';
import { tickDrape } from './pets/drape.js';
import { PETS } from './pets/data.js';
import { LISTEN_AT, LISTEN_MS, LISTEN_HOLD, listen, gaze, actOf, actFrames, snapshot, anchors } from './screen_moves.js';

const LEGACY = 160;              // 舊格式的邊長
const BOX_W = 344, BOX_H = 262;  // 角色在 466×466 螢幕上最大的寬、高
const BG_SIDE = 233;             // 背景邊長，螢幕平滑放大兩倍
const VIEW_AZ = 0, VIEW_EL = 0.03;  // 正面、幾乎平視：角色一直看著螢幕前的人
const MAX_CANVAS = 170000;       // 每一格最多幾個像素（和韌體的 CANVAS_MAX 相同）
const MAX_PACK = 860 * 1024;     // 和韌體的 PACK_MAX 相同
const CHUNK = 960;               // 每塊位元組數（base64 後 1280 字；加上欄位要放得進一個 TCP 封包 1436，舊版感測器板不會接回拆開的訊息）
const NONE = 255;

// 動作（順序要和 firmware/amoled_beibei/appearance.h 的 PetClip 相同）
// span：拍攝的時間長度（秒）。播放時來回一趟，兩端放慢，所以看不出接點。
// of：和哪個動作同一組姿勢，只換表情
// yaw：從第一格到最後一格，身體由左轉到右的角度（弧度）；眼睛仍然看著正前方
const CLIPS = [
  { key: 'calm', n: 8, span: 2.6, state: 'calm', arousal: 0.2, face: {} },
  { key: 'closed', of: 'calm', face: { open: false } },
  { key: 'drowsy', of: 'calm', face: { drowsy: true } },
  { key: 'smile', of: 'calm', face: { smile: true, rosy: 1 } },
  { key: 'pout', of: 'calm', face: { sulk: true, rosy: 0.6 } },
  { key: 'curious', n: 6, span: 1.5, state: 'calm', arousal: 0.75, face: { curious: true } },
  { key: 'happy', n: 8, span: 0.62, state: 'happy', arousal: 0.4, yaw: 0.2, face: { smile: true, rosy: 1 } },
  { key: 'comfort', n: 7, span: 2.6, state: 'comfort', arousal: 0.3, yaw: 0.16, face: { sulk: true } },
  { key: 'poke', n: 7, once: true, state: 'calm', arousal: 0.3, face: { smile: true, rosy: 0.6 } },
  { key: 'coy', n: 11, span: 1.1, state: 'calm', arousal: 0.4, yaw: 0.38, face: { rosy: 1 } },
  // 原地歪頭聆聽（左、右）和停住時的慢眨眼、招牌反應：見 screen_moves.js
  { key: 'listenL', side: -1, state: 'calm', arousal: 0.2, face: {} },
  { key: 'blinkL', side: -1, blink: true, state: 'calm', arousal: 0.2, face: { open: false } },
  { key: 'listenR', side: 1, state: 'calm', arousal: 0.2, face: {} },
  { key: 'blinkR', side: 1, blink: true, state: 'calm', arousal: 0.2, face: { open: false } },
  { key: 'act', act: true, state: 'calm', arousal: 0.2, face: {} },
];
const isMove = (c) => c.side || c.act;
// 加長動作（第二份素材，順序和 CLIP_SHOW、CLIP_TURN 相同）：網頁上的招牌表演（species/*.js 的 P.act）、轉身看造型
const SHOW_N = 45, TURN_N = 17, TURN = 0.95, TURN_MS = 4200;

// ---------- 拍攝 ----------
function pose(stage, t, dt, yaw = 0, extra) {
  const m = stage.pet;
  m.update(dt, t);
  // 整體的縮放和位移留給螢幕算
  m.motion.scale.set(1, 1, 1);
  m.motion.position.y = m.hover;
  m.motion.rotation.set(0, yaw, 0);
  extra?.();
  m.root.updateMatrixWorld(true);
  for (const w of stage.worn.values()) { w.obj.userData.sway?.(t, dt); tickDrape(w.obj, t, dt); }
}

// 眼睛本來跟著臉的弧度往外偏，拍的時候轉向正前方，兩眼的反光一致才像在看你
const turn = new Quaternion();
function lookAhead(m, k = 1) {
  for (const e of m.faceParts?.eyes || []) {
    e.parent.getWorldQuaternion(turn);
    e.quaternion.slerp(turn.invert(), 0.75 * k);
    e.updateMatrixWorld(true);
  }
}

// 依序擺好每一格，擺好就呼叫 shot(clipIndex, i)
// keys：只演這幾個動作；still：每個動作只要第一格（給網頁預覽用）
function play(stage, shot, keys, still) {
  const m = stage.pet, eyes = (m.faceParts?.eyes || []).map((e) => [e, e.quaternion.clone(), e.position.clone()]);
  for (const c of CLIPS) {
    if (c.of || (keys && !keys.includes(c.key))) continue;
    if (isMove(c)) { playMove(stage, c, eyes, shot); continue; }
    const faces = CLIPS.filter((x) => x === c || x.of === c.key);
    let t = 0;
    m.w = { calm: 0, happy: 0, comfort: 0, [c.state]: 1 };
    m.state = c.state; m.stateT = 3; m.arousal = m.arousalTarget = c.arousal; m.react = m.act = -1; m.glow = 0;
    const yaw = (k) => (c.yaw && !still ? c.yaw * (2 * k - 1) : 0);
    for (let i = 0; i < 40; i++) pose(stage, t += 0.05, 0.05, yaw(0));
    const span = c.once ? m.reactDur * 0.98 : c.span;
    if (c.once) m.react = 0;
    for (let i = 0; i < (still ? 1 : c.n); i++) {
      if (i) for (let k = 0, h = span / (c.n - 1) / 4; k < 4; k++) pose(stage, t += h, h, yaw((i - 1 + (k + 1) / 4) / (c.n - 1)));
      for (const f of faces) {
        m.showFace(f.face);
        eyes.forEach(([e, q]) => e.quaternion.copy(q));
        lookAhead(m);
        for (const x of m.crystals) x.material.emissiveIntensity = 0.24;
        shot(CLIPS.indexOf(f), i);
      }
    }
  }
  eyes.forEach(([e, q]) => e.quaternion.copy(q));
}

// 有時間軸的動作。原本的待機擺動放慢成四分之一，才像停下來專心聽，結束時也接得回平靜的第一格
function playMove(stage, c, eyes, shot) {
  const m = stage.pet, id = CLIPS.indexOf(c), act = c.act && actOf(m);
  const at = act ? actFrames(m) : c.blink ? [LISTEN_AT[LISTEN_HOLD]] : LISTEN_AT, total = act ? act.ms : LISTEN_MS;
  let t = 0;
  m.w = { calm: 1, happy: 0, comfort: 0 };
  m.state = 'calm'; m.stateT = 3; m.arousal = m.arousalTarget = c.arousal; m.react = m.act = -1; m.glow = 0;
  for (let i = 0; i < 40; i++) pose(stage, t += 0.05, 0.05);
  const restore = snapshot(m);
  if (act?.setup) m.extra = act.setup(m);
  at.forEach((ms, i) => {
    let eye = 0;
    // 從上一格走過來，布料才會跟著飄
    const from = i ? at[i - 1] : c.blink ? 0 : ms, steps = c.blink ? 12 : i ? 3 : 1;
    for (let k = 1; k <= steps; k++) {
      const now = from + ((ms - from) * k) / steps;
      restore();
      m.motion.scale.set(1, 1, 1);
      pose(stage, t + 0.25 * Math.sin((Math.PI * now) / total), (ms - from) / steps / 1000, 0, () => {
        if (act) act.draw(m, now / total);
        else eye = listen(m, now, c.side);
      });
    }
    m.showFace(act ? act.face(ms / total) : c.face);
    eyes.forEach(([e, q, p]) => { e.quaternion.copy(q); e.position.copy(p); });
    lookAhead(m);
    if (!act) gaze(m, c.side, eye);
    for (const x of m.crystals) x.material.emissiveIntensity = 0.24;
    m.root.updateMatrixWorld(true);
    const k = act ? act.track(ms / total) : { x: 0, y: 0, rot: 0, sq: 0 };
    // 下一格換了表情（睜眼 → 瞇眼）：那一段快速切換，不要慢慢混，眼睛才不會疊影
    const cut = act && JSON.stringify(act.face(ms / total)) !== JSON.stringify(act.face((at[i + 1] ?? total) / total));
    shot(id, i, { cut, ms: (at[i + 1] ?? total + (act ? 60 : 0)) - ms, track: [k.x, k.y, k.rot * 4, k.sq * 10] });
  });
  restore();
  m.extra?.removeFromParent(); m.extra = null;
  eyes.forEach(([e, q, p]) => { e.quaternion.copy(q); e.position.copy(p); });
}

// ---------- 加長動作 ----------
// 擺出表演進度 k 的姿勢。呼吸和漂浮由螢幕算，所以扣掉同一時刻平常的樣子
function showPose(stage, k, t, dt) {
  const m = stage.pet, dur = m.actDur;
  m.actDur = 1e9; m.blinkAt = 9;
  m.act = -1; m.update(0, t);
  const y = m.motion.position.y - m.hover, sc = m.motion.scale.clone();
  m.act = k; m.update(dt, t);
  m.actDur = dur;
  m.motion.position.y -= y; m.motion.scale.divide(sc);
  m.root.updateMatrixWorld(true);
  for (const w of stage.worn.values()) { w.obj.userData.sway?.(t, dt); tickDrape(w.obj, t, dt); }
}
// 每一格放在哪個進度：動得多的地方拍密一點，轉圈才不會疊影
function showFrames(m, n) {
  const N = 240, nodes = [], was = new Map(), sum = [0], v = new Vector3(), q = new Vector3(), size = new Vector3();
  m.root.traverse((o) => { if (o.isMesh && o.userData.pet) { o.geometry.computeBoundingBox(); nodes.push([o, o.geometry.boundingBox.max.clone(), size.copy(o.geometry.boundingBox.min).clone()]); } });
  return (go) => {
    for (let i = 0; i <= N; i++) {
      go(i / N);
      let d = 0;
      for (const [o, a, b] of nodes) for (const [j, p] of [[0, a], [1, b]]) {
        v.copy(p).applyMatrix4(o.matrixWorld);
        const key = o.uuid + j, old = was.get(key);
        if (old) d = Math.max(d, q.copy(v).sub(old).length()), old.copy(v); else was.set(key, v.clone());
      }
      if (i) sum.push(sum[i - 1] + Math.min(d, 0.12) + 0.004);
    }
    return Array.from({ length: n }, (_, i) => { const want = (sum[N] * i) / (n - 1); let k = 0; while (k < N && sum[k] < want - 1e-9) k++; return k / N; });
  };
}
// 依序擺好加長動作的每一格，呼叫 shot(第幾個動作, i, more)
function playExtra(stage, shot, plan) {
  const m = stage.pet, eyes = (m.faceParts?.eyes || []).map((e) => [e, e.quaternion.clone()]), T = 2, front = new Vector3();
  const root = m.root.rotation.y, soft = [], start = () => {
    m.w = { calm: 1, happy: 0, comfort: 0 };
    m.state = 'calm'; m.stateT = 3; m.arousal = m.arousalTarget = 0.2; m.react = m.act = -1; m.glow = 0; m.mood = null; m.singing = null;
    for (let i = 0; i < 40; i++) showPose(stage, -1, T - 2 + i * 0.05, 0.05);
  };
  const eyesAt = () => {
    eyes.forEach(([e, q]) => e.quaternion.copy(q));
    m.root.updateMatrixWorld(true);
    front.setFromMatrixColumn((m.faceParts?.face || m.root).matrixWorld, 2).normalize();
    lookAhead(m, Math.max(0, Math.min(1, (front.z - 0.6) / 0.35)));
    for (const x of m.crystals) x.material.emissiveIntensity = 0.24;
  };
  // 半透明的泡泡、光環：圖上沒有半透明，拍的時候畫濃一點才留得住
  for (const { obj } of m.props) obj.traverse((o) => { if (o.material?.transparent && o.material.opacity < 0.6) { soft.push([o.material, o.material.opacity]); o.material.opacity = 0.72; } });
  start();
  plan.at ||= showFrames(m, SHOW_N)((k) => showPose(stage, k, T, 0));
  start();
  const ms = plan.at.map((k) => Math.round((k * m.actDur * 1000) / 10) * 10);
  plan.at.forEach((k, i) => {
    const from = i ? plan.at[i - 1] : 0;
    for (let j = 1; j <= (i ? 3 : 1); j++) showPose(stage, from + ((k - from) * j) / 3 || 0, T, ((k - from) * m.actDur) / 3);
    if (k >= 1 || k <= 0) showPose(stage, -1, T, 0);
    const closed = m.faceParts.happy.visible;
    eyesAt();
    shot(0, i, { ms: i < plan.at.length - 1 ? ms[i + 1] - ms[i] : 60, face: closed });
  });
  start();
  for (let i = 0; i < TURN_N; i++) {
    const to = TURN * ((2 * i) / (TURN_N - 1) - 1), from = i ? to - (TURN * 2) / (TURN_N - 1) : 0;
    for (let j = 1; j <= (i ? 3 : 12); j++) { m.root.rotation.y = root + from + ((to - from) * j) / (i ? 3 : 12); showPose(stage, -1, T, 0.05); }
    eyesAt();
    shot(1, i, { ms: 100 });
  }
  m.root.rotation.y = root; m.act = -1;
  for (const [x, o] of soft) x.opacity = o;
  eyes.forEach(([e, q]) => e.quaternion.copy(q));
}

function capture(stage, keys) {
  const m = stage.pet, R = stage.renderer;
  const keep = Object.fromEntries(['state', 'stateT', 'react', 'glow', 'arousal', 'arousalTarget', 'mood', 'blinkAt', 'act'].map((k) => [k, m[k]]));
  stage.stopMove?.();
  const keepW = { ...m.w }, size = R.getSize(new Vector2()), ratio = R.getPixelRatio();
  const hidden = [stage.fx, stage.shadow, stage.ring, stage.ringGlow].map((o) => [o, o.visible]);
  const cam = stage.camera.clone();
  cam.aspect = 1; cam.clearViewOffset();
  const out = {};
  try {
    for (const [o] of hidden) o.visible = false;
    R.setPixelRatio(1);
    m.mood = null;
    pose(stage, 0, 0);
    const ball = new Box3().setFromObject(m.root, true).getBoundingSphere(new Sphere());
    const dist = (ball.radius * 1.25) / Math.sin((cam.fov * Math.PI) / 360);
    cam.position.copy(ball.center).addScaledVector(new Vector3(Math.sin(VIEW_AZ) * Math.cos(VIEW_EL), Math.sin(VIEW_EL), Math.cos(VIEW_AZ) * Math.cos(VIEW_EL)), dist);
    cam.near = 0.05; cam.lookAt(ball.center); cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // 第一輪：小圖找外框。原本的動作決定角色多大；新動作只讓畫布變大，角色不會跟著縮小
    const S = 200, small = canvas2d(S, S);
    const box = () => ({ x0: S, y0: S, x1: 0, y1: 0 }), b = box(), all = box();
    R.setSize(S, S, false);
    play(stage, (c) => {
      if (CLIPS[c].of) return;
      R.render(stage.scene, cam);
      small.clearRect(0, 0, S, S); small.drawImage(R.domElement, 0, 0);
      const a = small.getImageData(0, 0, S, S).data, list = isMove(CLIPS[c]) ? [all] : [b, all];
      for (let y = 0, k = 3; y < S; y++) for (let x = 0; x < S; x++, k += 4) if (a[k] > 60) for (const q of list) {
        if (x < q.x0) q.x0 = x; if (x > q.x1) q.x1 = x; if (y < q.y0) q.y0 = y; if (y > q.y1) q.y1 = y;
      }
    }, keys && CLIPS.filter((c) => !isMove(c)).map((c) => c.key));   // 只拍幾張時，大小也要照全部動作來算，才和螢幕上一樣大
    for (const q of [b, all]) { q.x0 = Math.max(0, q.x0 - 1.5); q.y0 = Math.max(0, q.y0 - 1.5); q.x1 = Math.min(S, q.x1 + 2.5); q.y1 = Math.min(S, q.y1 + 2.5); }

    // 第二輪：正式拍，用兩倍大小再縮小，邊緣才平滑
    const zoom = Math.min(BOX_W / (b.x1 - b.x0), BOX_H / (b.y1 - b.y0));
    const w = Math.round((b.x1 - b.x0) * zoom) & ~1, h = Math.round((b.y1 - b.y0) * zoom) & ~1;
    // 畫布：角色站好時的框，往外多出 ox（左）、oy（下）
    const ox = Math.round((b.x0 - all.x0) * zoom), oy = Math.round((all.y1 - b.y1) * zoom);
    const cw = Math.min(466, w + ox + Math.round((all.x1 - b.x1) * zoom) + 1) & ~1, ch = Math.min(466, h + oy + Math.round((b.y0 - all.y0) * zoom) + 1) & ~1;
    if (cw * ch > MAX_CANVAS) throw new Error('這套造型太大，請少戴一兩件配件再試');
    const left = b.x0 - ox / zoom, top = b.y1 + oy / zoom - ch / zoom;
    const full = Math.min(2048, Math.round(S * zoom * 2)), k = full / S;
    const g = canvas2d(cw, ch), v = new Vector3();
    g.imageSmoothingQuality = 'high';
    R.setSize(full, full, false);
    const shots = CLIPS.map(() => []);
    // 轉身時螢幕要補中間的動作：身體轉軸在圖上的 x，和臉離轉軸多遠（像素）
    const spot = (p) => ((p.project(cam).x + 1) / 2 * S - left) * zoom;
    const side = m.root.getWorldPosition(new Vector3()), eye = new Vector3();
    m.faceParts.eyes.forEach((e) => eye.add(e.getWorldPosition(v)));
    const depth = eye.divideScalar(m.faceParts.eyes.length).z - side.z;
    side.y = eye.y; side.z = eye.z;
    const edge = side.clone(); edge.x += depth;
    const axis = spot(side), reach = spot(edge) - axis;
    // 圖上的位置（一半解析度，放得進一個位元組）
    const half = (p) => {
      p.project(cam);
      const px = ((p.x + 1) / 2 * S - left) * zoom, py = ((1 - p.y) / 2 * S - top) * zoom;
      return px < 0 || py < 0 || px >= cw || py >= ch ? [NONE, NONE] : [px >> 1, py >> 1];
    };
    const fx = anchors(m).flatMap(half);
    play(stage, (c, i, more) => {
      R.render(stage.scene, cam);
      g.clearRect(0, 0, cw, ch);
      g.drawImage(R.domElement, left * k, top * k, cw / zoom * k, ch / zoom * k, 0, 0, cw, ch);
      const gems = m.crystals.slice(0, 2).flatMap((x) => half(new Box3().setFromObject(x).getCenter(v)));
      while (gems.length < 4) gems.push(NONE);
      shots[c][i] = { rgba: g.getImageData(0, 0, cw, ch).data, gems, ms: more?.ms || 0, cut: more?.cut, track: more?.track || [0, 0, 0, 0] };
    }, keys, !!keys);
    Object.assign(out, { w, h, cw, ch, ox, oy, fx, shots, axis, reach });
    if (keys) return out;

    // 加長動作：同樣的大小，畫布另外算
    const wide = { ...b }, plan = {};
    R.setSize(S, S, false);
    playExtra(stage, () => {
      R.render(stage.scene, cam);
      small.clearRect(0, 0, S, S); small.drawImage(R.domElement, 0, 0);
      const a = small.getImageData(0, 0, S, S).data;
      for (let y = 0, q = 3; y < S; y++) for (let x = 0; x < S; x++, q += 4) if (a[q] > 60) { wide.x0 = Math.min(wide.x0, x - 1.5); wide.x1 = Math.max(wide.x1, x + 2.5); wide.y0 = Math.min(wide.y0, y - 1.5); wide.y1 = Math.max(wide.y1, y + 2.5); }
    }, plan);
    const X = { ox: Math.round(Math.max(0, (b.x0 - wide.x0) * zoom)), oy: Math.round(Math.max(0, (wide.y1 - b.y1) * zoom)) };
    let r = Math.round(Math.max(0, (wide.x1 - b.x1) * zoom)), up = Math.round(Math.max(0, (b.y0 - wide.y0) * zoom));
    // 圓形螢幕看不到的地方不用存；還是太大就從空最多的那邊裁
    X.ox = Math.min(X.ox, (466 - w) >> 1); r = Math.min(r, (466 - w) >> 1); up = Math.min(up, 358 - h > 0 ? 358 - h : 0);
    while ((w + X.ox + r) * (h + X.oy + up) > MAX_CANVAS - 2000) { if (X.ox + r > up * 2 + 40) { X.ox = Math.max(0, X.ox - 1); r = Math.max(0, r - 1); } else if (up) up--; else X.oy = Math.max(0, X.oy - 1); }
    X.cw = (w + X.ox + r + 1) & ~1; X.ch = (h + X.oy + up + 1) & ~1;
    const xl = b.x0 - X.ox / zoom, xt = b.y1 + X.oy / zoom - X.ch / zoom, g2 = canvas2d(X.cw, X.ch), list = [[], []];
    g2.imageSmoothingQuality = 'high';
    R.setSize(full, full, false);
    playExtra(stage, (c, i, more) => {
      R.render(stage.scene, cam);
      g2.clearRect(0, 0, X.cw, X.ch);
      g2.drawImage(R.domElement, xl * k, xt * k, X.cw / zoom * k, X.ch / zoom * k, 0, 0, X.cw, X.ch);
      const gems = m.crystals.slice(0, 2).flatMap((x) => {
        const p = new Box3().setFromObject(x).getCenter(v).project(cam), px = ((p.x + 1) / 2 * S - xl) * zoom, py = ((1 - p.y) / 2 * S - xt) * zoom;
        return px < 0 || py < 0 || px >= X.cw || py >= X.ch ? [NONE, NONE] : [px >> 1, py >> 1];
      });
      while (gems.length < 4) gems.push(NONE);
      list[c][i] = { rgba: g2.getImageData(0, 0, X.cw, X.ch).data, gems, ms: more.ms, face: more.face, track: [0, 0, 0, 0] };
    }, plan);
    list[0].forEach((f, i) => { f.cut = list[0][i + 1] && f.face !== list[0][i + 1].face; });
    out.extra = { ...X, w, h, shots: list, axis: axis - ox + X.ox, reach, fx: [NONE, NONE, NONE, NONE, NONE, NONE], stars: (m.actStars || [2, 2]).map((x) => Math.round(x * 100)) };
  } finally {
    Object.assign(m, keep); m.w = keepW;
    for (const [o, v] of hidden) o.visible = v;
    R.setPixelRatio(ratio); R.setSize(size.x, size.y, false);
    m.update(0, stage.clock.elapsedTime);
    m.root.updateMatrixWorld(true);
    for (const w of stage.worn.values()) tickDrape(w.obj, stage.clock.elapsedTime, 0);
  }
  return out;
}

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c.getContext('2d', { willReadFrequently: true });
}

// ---------- 共用調色盤（0 號是透明，1～254 是顏色，255 代表「和參考格一樣」） ----------
const SAME = 255;
const to565 = (r, g, b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
function buildPalette(shots) {
  const count = new Uint32Array(65536);
  for (const list of shots) for (const { rgba: a } of list) for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 127) count[to565(a[i], a[i + 1], a[i + 2])]++;
  const colors = [];
  for (let c = 0; c < 65536; c++) if (count[c]) colors.push({ c, v: [(c >> 11) << 3, ((c >> 5) & 63) << 2, (c & 31) << 3], n: Math.sqrt(count[c]) });
  // 中位切割：每次切開「色差 × 面積」最大的一箱
  const wrap = (list) => {
    let axis = 0, range = -1, n = 0;
    for (let k = 0; k < 3; k++) {
      let lo = 255, hi = 0;
      for (const q of list) { if (q.v[k] < lo) lo = q.v[k]; if (q.v[k] > hi) hi = q.v[k]; }
      if (hi - lo > range) { range = hi - lo; axis = k; }
    }
    for (const q of list) n += q.n;
    return { list, axis, score: list.length > 1 ? range * Math.sqrt(n) : -1 };
  };
  const boxes = colors.length ? [wrap(colors)] : [];
  while (boxes.length && boxes.length < 254) {
    let at = 0;
    for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[at].score) at = i;
    const { list, axis, score } = boxes[at];
    if (score < 0) break;
    list.sort((p, q) => p.v[axis] - q.v[axis]);
    let half = list.reduce((s, q) => s + q.n, 0) / 2, cut = 0;
    while (cut < list.length - 1 && half > 0) half -= list[cut++].n;
    cut = Math.max(1, Math.min(list.length - 1, cut));
    boxes.splice(at, 1, wrap(list.slice(0, cut)), wrap(list.slice(cut)));
  }
  const palette = new Uint16Array(256), index = new Uint8Array(65536);
  boxes.forEach(({ list }, i) => {
    const s = [0, 0, 0]; let n = 0;
    for (const q of list) { n += q.n; for (let k = 0; k < 3; k++) s[k] += q.v[k] * q.n; index[q.c] = i + 1; }
    palette[i + 1] = to565(...s.map((x) => Math.min(255, Math.round(x / n) + 2)));
  });
  return { palette, index };
}

// ---------- 背景 ----------
async function drawBackground(g, side, bg) {
  if (bg.solid) { g.fillStyle = bg.solid; g.fillRect(0, 0, side, side); return; }
  const grad = g.createLinearGradient(0, 0, side, side);
  grad.addColorStop(0, '#3a2a6e'); grad.addColorStop(1, '#141a33');
  g.fillStyle = grad; g.fillRect(0, 0, side, side);
  if (!bg.image) return;
  const tex = new Image();
  tex.src = bg.image;
  await tex.decode();
  const s = Math.min(tex.width, tex.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(tex, (tex.width - s) / 2, (tex.height - s) / 2, s, s, 0, 0, side, side);
}

async function deflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// ---------- 打包 ----------
function encodeFrames(body, frames, refs, size, palette, index, loose) {
  const rgb = Array.from(palette, (c) => [(c >> 11) << 3, ((c >> 5) & 63) << 2, (c & 31) << 3]);
  const full = [], limit = loose * loose;
  frames.forEach(({ rgba: a }, f) => {
    const q = new Uint8Array(size), ref = full[refs[f]], o = f * size;
    for (let i = 0, k = 0; i < size; i++, k += 4) {
      const last = ref ? ref[i] : 0;
      if (a[k + 3] > 127) {
        if (last) {
          const [r, g, b] = rgb[last], dr = r - a[k], dg = g - a[k + 1], db = b - a[k + 2];
          q[i] = dr * dr * 0.7 + dg * dg * 1.6 + db * db * 0.7 <= limit ? last : index[to565(a[k], a[k + 1], a[k + 2])];
        } else q[i] = index[to565(a[k], a[k + 1], a[k + 2])];
      }
      body[o + i] = ref && q[i] === last ? SAME : q[i];
    }
    full[f] = q;
  });
  return full;
}

// 這一格在螢幕記憶體裡佔多少（算法和韌體的 squeeze() 相同）
const ARENA = 5200000 - 20000;
function squeezed(s) {
  const n = s.length;
  let o = 0;
  for (let i = 0; i < n;) {
    let run = 1;
    while (run < 128 && i + run < n && s[i + run] === s[i]) run++;
    if (run >= 3) { o += 2; i += run; continue; }
    let lit = 0;
    while (lit < 128 && i + lit < n && !(i + lit + 2 < n && s[i + lit] === s[i + lit + 1] && s[i + lit] === s[i + lit + 2])) lit++;
    o += lit + 1; i += lit;
  }
  return o;
}
// 加長動作抽掉幾格，省記憶體：表演平均抽（時間併到前一格），轉身剩一半
function thin([show, turn], n) {
  const at = Array.from({ length: n }, (_, i) => Math.round((i * (show.length - 1)) / (n - 1)));
  const list = at.map((k, i) => { const part = show.slice(k, at[i + 1] ?? k + 1); return { ...show[k], ms: part.reduce((s, f) => s + f.ms, 0), cut: part.some((f) => f.cut) }; });
  return [list, turn.filter((_, i) => i % 2 === 0)];
}

async function pack(stage, bg, petId, floating, { w, h, cw, ch, ox, oy, fx, shots, axis, reach, stars }) {
  const more = !!stars, clips = more ? [{ key: 'show', ms: shots[0].reduce((s, f) => s + f.ms, 0) }, { key: 'turn', ms: TURN_MS, yaw: TURN }] : CLIPS;
  const frames = shots.flat(), size = cw * ch;
  const { palette, index } = buildPalette(shots);
  const start = []; shots.reduce((n, l, i) => (start[i] = n, n + l.length), 0);
  // 每一格只存和參考格不同的地方：參考同動作的前一格，或同姿勢的原表情
  const refs = clips.flatMap((c, k) => shots[k].map((_, i) => {
    if (c.of) return start[CLIPS.findIndex((x) => x.key === c.of)] + i;
    if (c.blink) return start[k - 1] + LISTEN_HOLD;
    return i ? start[k] + i - 1 : k ? 0 : NONE;
  }));
  const side = bg.solid ? 0 : BG_SIDE;
  const body = new Uint8Array(size * frames.length + side * side * 2);
  let solid = 0;
  if (side) {
    const g = canvas2d(side, side);
    await drawBackground(g, side, bg);
    const a = g.getImageData(0, 0, side, side).data;
    // 分成高、低兩個位元組平面，各自存和左邊像素的差
    const o = size * frames.length, P = side * side;
    for (let y = 0, i = 0; y < side; y++) for (let x = 0, last = 0; x < side; x++, i++) {
      const c = to565(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]);
      body[o + i] = (c >> 8) ^ (last >> 8); body[o + P + i] = (c ^ last) & 255;
      last = c;
    }
  } else {
    const n = parseInt(bg.solid.slice(1), 16);
    solid = to565(n >> 16, (n >> 8) & 255, n & 255);
  }

  // 顏色差一點點的地方沿用參考格，檔案小很多也看不出來；配件多、放不下時再放寬
  let z, used;
  for (const loose of [10, 16, 24, 34]) {
    const full = encodeFrames(body, frames, refs, size, palette, index, loose);
    used = full.reduce((s, q) => s + squeezed(q), 0);
    z = await deflate(body);
    if (z.length < MAX_PACK - 2048) break;
  }
  const HEAD = 48, FRAME = 10, at = HEAD + clips.length * 5 + frames.length * FRAME, out = new Uint8Array(at + 512 + z.length), d = new DataView(out.buffer);
  out.set([80, 69, 84, more ? 66 : 65, 2, PETS.findIndex((p) => p.id === petId), floating ? 1 : 0, 0]);
  [w, h, frames.length, clips.length, side, solid].forEach((v, i) => d.setUint16(8 + i * 2, v, true));
  d.setUint32(20, body.length, true);
  d.setUint32(24, z.length, true);
  d.setUint16(28, Math.max(0, Math.round(axis)), true);
  d.setUint16(30, Math.max(0, Math.round(reach)), true);
  [cw, ch, ox, oy].forEach((v, i) => d.setUint16(32 + i * 2, v, true));
  out.set(fx, 40);
  if (more) out.set(stars, 46);
  clips.forEach((c, i) => {
    const o = HEAD + i * 5, src = c.of ? CLIPS.find((x) => x.key === c.of) : c;
    out[o] = start[i]; out[o + 1] = shots[i].length;
    d.setUint16(o + 2, Math.round(c.ms ? c.ms : c.once ? 1300 : isMove(c) ? shots[i].reduce((s, f) => s + f.ms, 0) : src.span * 2000), true);
    out[o + 4] = Math.round((c.yaw || 0) * 100);
  });
  frames.forEach((f, i) => {
    const o = HEAD + clips.length * 5 + i * FRAME;
    out.set([refs[i], ...f.gems, Math.round(f.ms / 10) | (f.cut ? 128 : 0)], o);
    f.track.forEach((v, j) => d.setInt8(o + 6 + j, Math.max(-127, Math.min(127, Math.round(v)))));
  });
  palette.forEach((c, i) => d.setUint16(at + i * 2, c, true));
  out.set(z, at + 512);
  if (out.length > MAX_PACK) throw new Error(`這套造型的素材太大（${Math.round(out.length / 1024)} KB），請少戴一兩件配件再試`);
  return { data: out, used };
}

// 網頁的圓形預覽用：和螢幕同樣取景的去背姿勢圖。
// below：站好時腳底離圖的下緣幾個像素（垂下來的緞帶、水滴不算，算法和韌體的 openPack() 相同）
export function lookPoses(stage, keys = ['calm', 'happy', 'comfort']) {
  const { w, h, cw, ch, ox, oy, shots } = capture(stage, keys);
  const poses = {};
  for (const key of keys) {
    const g = canvas2d(w, h);
    g.putImageData(new ImageData(shots[CLIPS.findIndex((c) => c.key === key)][0].rgba, cw, ch), -ox, h + oy - ch);
    poses[key] = g.canvas;
  }
  const a = poses[keys[0]].getContext('2d').getImageData(0, 0, w, h).data;
  let below = 0;
  for (; below < h / 2; below++) {
    let n = 0;
    for (let x = 0, i = (h - 1 - below) * w * 4 + 3; x < w; x++, i += 4) n += a[i] > 127;
    if (n > w / 12) break;
  }
  return { w, h, below, floating: stage.pet.floating, poses };
}

// 舊韌體用的三張合成圖
async function legacyPixels(bg, { w, h, cw, ch, ox, oy, shots }) {
  const n = LEGACY, pixels = [];
  const back = canvas2d(n, n), g = canvas2d(n, n), one = canvas2d(w, h);
  await drawBackground(back, n, bg);
  for (const key of ['calm', 'happy', 'comfort']) {
    const s = shots[CLIPS.findIndex((c) => c.key === key)][0];
    one.putImageData(new ImageData(s.rgba, cw, ch), -ox, h + oy - ch);
    const k = key === 'comfort' ? 0.29 : 0.33;
    g.drawImage(back.canvas, 0, 0);
    g.drawImage(one.canvas, (n - w * k) / 2, 126 - h * k, w * k, h * k);
    const a = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < a.length; i += 4) pixels.push(to565(a[i], a[i + 1], a[i + 2]));
  }
  return pixels;
}

export async function appearancePixels(stage, bg) {
  // 拍攝是同步完成的：之後使用者換裝也不會影響這次傳送的造型
  const petId = stage.def.id, floating = stage.pet.floating, look = capture(stage);
  bg = { ...bg };
  const { data: main, used } = await pack(stage, bg, petId, floating, look);
  // 加長動作放不下時不傳：螢幕改演原本的招牌動作
  let show = null;
  for (const n of [0, 45, 36, 28, 22]) {
    try {
      const x = await pack(stage, { solid: '#000000' }, petId, floating, n ? { ...look.extra, shots: thin(look.extra.shots, n) } : look.extra);
      if (used + x.used <= ARENA) { show = x.data; break; }
    } catch (err) { console.warn('加長動作放不下：', err.message); }
  }
  return { pack: main, show, legacy: () => legacyPixels(bg, look) };
}

// ---------- 傳送 ----------
const base64 = (bytes) => btoa(String.fromCharCode(...bytes));

const NO_REPLY = '螢幕未回應，請確認兩塊板的連線與韌體後重試';
const REJECTED = '螢幕無法接收素材，請重試';
const TRIES = 5;                 // 同一塊最多送幾次
const PATIENCE = 45000;          // Wi-Fi 斷線時，最多等多久接著傳
const LOST = 'lost';

// send(obj)：送一筆訊息（Wi-Fi 或 USB）；listen(fn)：登記接收螢幕回覆的函式
// progress(百分比, 是否在等連線)；resume：斷線後等它自己連回來，從斷掉的那一塊接著傳（Wi-Fi 用）
export async function sendAppearance(send, look, listen, progress, resume = false) {
  let extra = false;             // 這塊螢幕收得下加長動作（回覆裡有 show）
  const newId = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  // 送一筆並等螢幕的下一個回覆；等不到就回傳 null。回覆的 next 小於等於 after 是之前重送留下來的，不算
  const ask = (msg, ms, after = -1) => new Promise((resolve, reject) => {
    let timer;
    const finish = (error, next) => { clearTimeout(timer); listen(null); error ? reject(error) : resolve(next); };
    listen((e) => {
      if (e.evt === 'closed' || (e.evt === 'screen' && !e.online)) resume ? finish(null, LOST) : finish(new Error('連線中斷，請重新同步'));
      else if (e.evt === 'lookAck' && e.id === msg.id && (e.next < 0 || e.next > after)) { extra ||= !!e.show; finish(null, e.next); }
    });
    timer = setTimeout(() => finish(null, null), ms);
    if (msg.cmd) Promise.resolve(send(msg)).catch(() => (resume ? finish(null, LOST) : finish(new Error('傳送失敗，請確認連線後重試'))));
  });
  // 等手機和螢幕都連回感測器板：每 2 秒問一次螢幕在不在
  const waitBack = (until) => new Promise((resolve) => {
    let timer;
    const finish = (ok) => { clearTimeout(timer); listen(null); resolve(ok); };
    const poll = () => {
      if (Date.now() > until) return finish(false);
      timer = setTimeout(poll, 2000);
      Promise.resolve(send({ cmd: 'getScreen' })).catch(() => {});
    };
    listen((e) => { if (e.evt === 'screen' && e.online) finish(true); });
    timer = setTimeout(poll, 500);
  });

  let data = look.pack, done = 0;
  const whole = () => look.pack.length + (extra && look.show ? look.show.length : 0);
  const percent = (at) => Math.min(99, Math.floor((100 * (done + at)) / whole()));
  // 傳完整份。成功回傳 'ok'；第一塊就不收（舊韌體）回傳 'old'；中途兩邊對不上、要從頭再傳回傳 'again'
  const sendAll = async () => {
    const id = newId();
    let late = 0;                // 重送過、可能還會晚到的回覆有幾個
    for (let at = 0; at < data.length;) {
      const end = Math.min(data.length, at + CHUNK), last = end === data.length;
      const msg = { cmd: 'look', id, v: 2, total: data.length, offset: at, n: end - at, b64: base64(data.subarray(at, end)) };
      let got = false, silent = false, refused = 0, sent = 0;
      const until = Date.now() + PATIENCE;
      while (!got) {
        if (sent >= (at ? TRIES : 3) && !(resume && at && Date.now() < until)) { if (!at) return 'old'; throw new Error(NO_REPLY); }
        sent++; late++;
        // 最後一塊：螢幕要存檔和解壓縮，等久一點
        const ms = last ? 25000 : 2500;
        let next = await ask(msg, ms, at);
        while (next === -1 && late > 1 && sent === 1) { late--; next = await ask({ id }, ms, at); }   // 上一塊重送的回覆晚到
        if (next === LOST) {                                  // 這一塊可能收到了，也可能沒有：連回來再送一次就知道
          progress(percent(at), true);
          if (!(await waitBack(until))) throw new Error('連線中斷太久，請確認兩塊板都有電、手機還連著 MagicTransformer');
          silent = true;
          if (!at) sent = 0;
          continue;
        }
        if (next === null) { silent = true; continue; }
        late--;
        if (next === end) got = true;
        else if (next !== -1) return 'again';                 // 這一塊少了幾個字，螢幕記的位置已經不對
        else if (silent && at && !last) got = true;           // 其實上次就收到了，只是回覆沒傳回來
        else if (++refused === 2 || last) return at ? 'again' : 'old';
      }
      at = end;
      progress(percent(at));
    }
    return 'ok';
  };

  let result = await sendAll();
  for (let i = 0; i < 3 && result === 'again'; i++) result = await sendAll();
  if (result === 'again') throw new Error(REJECTED);
  if (result === 'old') {
    const step = async (msg, next, ms) => {
      const got = await ask(msg, ms);
      if (got !== next) throw new Error(got === null || got === LOST ? NO_REPLY : REJECTED);
    };
    return sendLegacy(await look.legacy(), newId(), step, progress);
  }
  // 角色已經換好了。加長動作另外傳；傳不完也不影響這次同步，螢幕會演原本的招牌動作
  if (extra && look.show) {
    done = data.length; data = look.show;
    try { if ((await sendAll()) !== 'ok') await sendAll(); } catch (err) { console.warn('加長動作沒傳完：', err.message); }
  }
  progress(100);
}

async function sendLegacy(pixels, id, step, progress) {
  for (let offset = 0; offset < pixels.length;) {
    const chunk = pixels.slice(offset, offset + 192), end = offset + chunk.length;
    await step({ cmd: 'look', id, offset, data: chunk.map((v) => v.toString(16).padStart(4, '0')).join('') }, end, 4500);
    offset = end;
    progress(Math.round((100 * offset) / pixels.length));
  }
}
