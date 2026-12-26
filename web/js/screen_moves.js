// 圓形螢幕專用的動作：原地歪頭聆聽、每隻角色的招牌反應。
// 只在拍攝素材時使用（screen_appearance.js），疊在 species/*.js 的 animate() 之後，不影響網頁上的角色。
//
// 時間都是毫秒。招牌反應裡，整隻的位移、旋轉、縮放不拍進圖裡，
// 而是寫在 track（像素、度、百分比），由螢幕即時計算，動作才會平順。
import * as THREE from 'three';
import { mat } from './pets/core.js';

const RAD = Math.PI / 180;
export const ease = (k, a, b) => { const c = Math.max(0, Math.min(1, (k - a) / (b - a))); return c * c * (3 - 2 * c); };
const span = (k, a, b, c, d) => ease(k, a, b) * (1 - ease(k, c, d));
const arc = (k, a, b) => (k > a && k < b ? Math.sin(((k - a) / (b - a)) * Math.PI) : 0);

// ---------- 原地歪頭聆聽 ----------
// 眼睛先看過去 → 頭跟上、略過頭一點再收回 → 停住聽 → 慢慢回正，附屬部位最後停
export const LISTEN_AT = [0, 60, 120, 165, 205, 245, 285, 325, 365, 410, 460, 520, 600, 1150, 1210, 1265, 1320, 1375, 1430, 1490, 1560];
export const LISTEN_MS = 1640;      // 最後一格再停 80 ms
export const LISTEN_HOLD = 12;      // 停住聆聽的那一格
const head = (ms) => ease(ms, 110, 375) * (1 - 0.14 * ease(ms, 375, 480)) * (1 - ease(ms, 1150, 1500));
const listenAt = (ms, sd) => ({
  sd, ms,
  eye: ease(ms, 0, 115) * (1 - ease(ms, 1120, 1400)),
  h: head(ms),
  lag: ms < 700 ? ease(ms, 200, 440) * (1 + 0.35 * arc(ms, 380, 600)) : 1 - ease(ms, 1240, 1560) , // 慢半拍才到、最後才停
  lead: ease(ms, 60, 220) * (1 - ease(ms, 1200, 1500)),                                            // 先動的那一邊
});

// 以 (0, y) 為支點歪向 sd 那一側；keep 裡的部位留在原地
function lean(obj, y, deg, sd, keep = []) {
  const a = -deg * RAD * sd, c = Math.cos(a), s = Math.sin(a);
  obj.updateMatrix();
  const was = obj.matrix.clone();
  obj.rotation.z += a;
  obj.position.x += s * y;
  obj.position.y += y * (1 - c);
  if (!keep.length) return;
  obj.updateMatrix();
  const back = obj.matrix.clone().invert().multiply(was);
  for (const o of keep) { o.updateMatrix(); o.matrix.premultiply(back).decompose(o.position, o.quaternion, o.scale); }
}
const near = (L, sx) => sx === L.sd;   // 靠近目標的那一側

// 浮光魟左右翼分開擺（flap() 兩邊用同一條曲線）
function flapBoth(m, left, right) {
  const P = m.parts.body.geometry.attributes.position, fin = m.fins.find((f) => f.userData.sx < 0);
  m.flap(left);
  const keep = P.array.slice(), kids = fin.children.map((o) => [o, o.position.clone(), o.quaternion.clone()]);
  m.flap(right);
  for (let i = 0; i < keep.length; i += 3) if (m.flat[i] < 0) { P.array[i] = keep[i]; P.array[i + 1] = keep[i + 1]; }
  for (const [o, p, q] of kids) { o.position.copy(p); o.quaternion.copy(q); }
  P.needsUpdate = true;
  m.parts.body.geometry.computeVertexNormals();
}

const LISTEN = {
  beibei(m, L) {
    lean(m.motion, 0.18, 9 * L.h, L.sd);
    m.parts.shell_lid.rotation.x -= 0.16 * L.h;                                    // 上殼多打開一點，像從殼裡偷看
    for (const e of m.ears) e.rotation.z -= L.sd * 0.16 * (L.h - L.lag) - (near(L, e.userData.sx) ? 0 : 0.12 * L.lag * L.sd);
    m.parts.pearl.position.x += L.sd * 0.015 * L.lag;
  },
  rabbit(m, L) {
    lean(m.bodyPivot, 0.06, 12 * L.h, L.sd);
    m.parts.moon.rotation.z -= 2 * RAD * L.sd * L.h;
    for (const e of m.ears) {
      const { sx } = e.userData;
      if (near(L, sx)) e.rotation.z += sx * 0.62 * L.lead;                         // 靠近的耳朵先豎起來
      else e.rotation.z -= sx * 0.2 * L.lag;                                       // 另一耳慢半拍垂下
    }
  },
  axolotl(m, L) {
    lean(m.motion, 0.1, 10 * L.h, L.sd, m.legs);
    for (const g of m.gills) {
      const { sx, i } = g.userData, k = near(L, sx) ? L.lead : L.lag;
      g.rotation.z += sx * (0.2 * k * (1 - i * 0.2) + 0.13 * k * Math.sin(L.ms / 95 - i));
    }
    m.parts.tail.rotation.y += L.sd * 0.22 * L.lag;
  },
  dragon(m, L) {
    lean(m.motion, 0.08, 7 * L.h, L.sd, [m.parts.foot_L, m.parts.foot_R]);          // 角在同一層，跟著頭一起歪
    m.tailSegs[0].rotation.y -= L.sd * 0.38 * L.lag;                                // 尾巴往反方向平衡
    for (const [i, s] of m.tailSegs.entries()) if (i) s.rotation.y -= L.sd * 0.1 * L.lag;
    for (const w of m.wings) w.rotation.z += w.userData.sx * (near(L, w.userData.sx) ? 0.12 : -0.1) * L.lag;
  },
  jelly(m, L) {
    lean(m.bell, 0, 5 * L.h, L.sd);
    m.bell.scale.x *= 1 - 0.045 * L.h; m.bell.position.x += L.sd * 0.012 * L.h;     // 一側略收
    for (const tn of m.tents) tn.rotation.z += L.sd * (0.2 * L.h - 0.3 * L.lag + (tn.userData.i - 2) * 0.02 * L.lag);
    m.parts.crystal_hanger.rotation.z += L.sd * (0.25 * L.h - 0.2 * L.lag);
  },
  sprout(m, L) {
    lean(m.motion, 0.14, 10 * L.h, L.sd, [m.parts.root_L, m.parts.root_R]);
    m.parts.stem.rotation.z += L.sd * (0.16 * L.lead * (1 - L.lag) - 0.18 * L.lag); // 頂芽先直立，最後才彎過去
    for (const l of m.leaves) { const { sx } = l.userData; l.rotation.z += sx * 0.42 * L.lead * (1 - L.lag) - L.sd * 0.2 * L.lag; }
  },
  moth(m, L) {
    lean(m.motion, 0.42, 8 * L.h, L.sd);
    for (const a of m.antennae) { const { sx } = a.userData; a.rotation.z += near(L, sx) ? sx * 0.3 * L.lead : -L.sd * 0.32 * L.lag; if (near(L, sx)) { a.scale.y = 1 + 0.18 * L.lead; a.children[1].scale.y = a.children[1].scale.x / a.scale.y; } }
    for (const w of m.wings) w.rotation.y += (0.1 * w.userData.sx - w.rotation.y) * 0.8 * L.lead;     // 翅膀暫停半拍
  },
  ray(m, L) {
    lean(m.lean, 0, 4 * L.h, L.sd);
    const wing = (up) => (k) => ease(k, 0, 0.62) * up;
    const a = 0.05 + 0.34 * L.h, b = 0.05 - 0.4 * L.h;                               // 靠近的鰭放低、另一側抬高
    flapBoth(m, wing(L.sd < 0 ? b : a), wing(L.sd > 0 ? b : a));
    m.tailSegs[1].rotation.z += L.sd * 0.2 * L.lag;
  },
  snail(m, L) {
    lean(m.neck, 0.02, 6 * L.h, L.sd);                                              // 殼和腳都留在原地
    for (const a of m.antennae) {
      const { sx } = a.userData;
      a.scale.y = near(L, sx) ? 1 + 0.42 * L.lead : 1 - 0.36 * L.lag;
      a.children[1].scale.y = a.children[1].scale.x / a.scale.y;                      // 拉長的是柄，圓球不變形
      a.rotation.z -= L.sd * 0.12 * L.lag;
    }
  },
};

// 眼神：整顆眼睛往那側移一點，反光也跟著轉過去
export function gaze(m, sd, k) {
  const F = m.faceParts;
  for (const e of F.eyes) {
    e.translateX(sd * F.eyeR * 0.42 * k); e.translateY(F.eyeR * 0.1 * k);
    if (m.id === 'ray') e.translateZ(F.eyeR * 0.3 * k);     // 臉的兩側是斜面，抬高一點才不會被臉擋住
    e.rotateY(sd * 0.3 * k);
  }
  if (m.id !== 'ray') F.closed.position.x = sd * F.eyeR * 0.42 * k;
}

// ---------- 招牌反應 ----------
// draw(m, k) 擺姿勢；track(k) 回傳整隻的 { x, y, rot, sq }：右、上為正，sq 是壓低的百分比
// face(k)：表情。n 格平均分配在 ms 之間
const smile = { smile: true, rosy: 1 };
const ACT = {
  beibei: {        // 縮進殼裡 → 停半拍、偷看 → 彈出來
    ms: 2100, n: 19, busy: [[0.03, 0.22], [0.48, 0.66]],
    draw(m, k) {
      const hide = ease(k, 0.04, 0.2) * (1 - ease(k, 0.5, 0.6)), peek = span(k, 0.34, 0.42, 0.46, 0.52), pop = arc(k, 0.56, 0.78);
      const s = 1 - 0.3 * hide + 0.05 * pop;
      m.motion.scale.setScalar(s);
      m.motion.position.y += -0.12 * hide + 0.05 * peek * hide;
      m.motion.position.z -= 0.12 * hide;
      m.parts.shell_lid.rotation.x += (0.66 - 0.2 * peek) * hide - 0.22 * pop;
      for (const e of m.ears) { e.rotation.x -= 0.4 * hide; e.rotation.z -= e.userData.sx * 0.3 * pop; }
      m.parts.pearl.material.emissive.set('#ffe9b0'); m.parts.pearl.material.emissiveIntensity = 0.6 * hide + 0.3 * pop;
    },
    track: (k) => ({ y: 20 * arc(k, 0.56, 0.72) + 6 * arc(k, 0.74, 0.86), sq: 3 * arc(k, 0.5, 0.57) + 4 * arc(k, 0.71, 0.77), x: 0, rot: 0 }),
    face: (k) => (k < 0.32 && k > 0.08 ? { open: false } : k > 0.56 && k < 0.95 ? smile : { rosy: 0.4 }),
  },
  rabbit: {        // 蹲下 → 連跳兩下 → 耳朵最後才停
    ms: 1900, n: 17,
    draw(m, k) {
      const up = arc(k, 0.16, 0.42) + 0.7 * arc(k, 0.46, 0.68), land = arc(k, 0.4, 0.5) + arc(k, 0.66, 0.78), late = Math.sin(ease(k, 0.66, 1) * Math.PI * 3) * (1 - ease(k, 0.7, 1));
      m.bodyPivot.position.y -= 0.035 * (arc(k, 0.02, 0.18) + land * 0.7);
      for (const e of m.ears) e.rotation.z += e.userData.sx * (0.6 * up - 0.18 * arc(k, 0.02, 0.18) - 0.3 * land + 0.2 * late);
      m.parts.moon.rotation.z += 0.05 * late;
    },
    track: (k) => ({ y: 46 * arc(k, 0.16, 0.42) + 26 * arc(k, 0.46, 0.68), sq: 5 * arc(k, 0.02, 0.18) + 5 * arc(k, 0.4, 0.48) + 3.5 * arc(k, 0.66, 0.74), x: 0, rot: 0 }),
    face: (k) => (k > 0.18 && k < 0.9 ? smile : { rosy: 0.5 }),
  },
  axolotl: {       // 鼓起臉頰 → 吐出一顆泡泡（泡泡由螢幕畫）→ 破掉、開心
    ms: 2400, n: 16,
    draw(m, k) {
      const puff = span(k, 0.03, 0.2, 0.26, 0.4), blow = span(k, 0.26, 0.34, 0.5, 0.6), glad = span(k, 0.72, 0.78, 0.92, 1);
      m.motion.scale.set(1 + 0.05 * puff - 0.015 * blow, 1 + 0.035 * puff - 0.015 * blow, 1 + 0.05 * puff);
      for (const g of m.gills) g.rotation.z += g.userData.sx * (0.34 * puff - 0.12 * blow + 0.24 * glad);
      m.parts.tail.rotation.y += 0.4 * glad * Math.sin(k * 60);
    },
    track: (k) => ({ y: 10 * arc(k, 0.72, 0.86), sq: 2.5 * arc(k, 0.24, 0.36), x: 0, rot: 0 }),
    face: (k) => (k > 0.74 && k < 0.95 ? smile : k > 0.26 && k < 0.5 ? { curious: true, rosy: 1 } : { rosy: k < 0.3 ? 1.2 : 0.6 }),
  },
  dragon: {        // 短促拍翅，角尖冒火花（火花由螢幕畫）
    ms: 1800, n: 21, busy: [[0.12, 0.78]],
    draw(m, k) {
      const down = arc(k, 0.02, 0.16), fly = span(k, 0.12, 0.2, 0.62, 0.8), flap = Math.sin((k - 0.12) * Math.PI * 2 * 5.5) * fly;
      for (const w of m.wings) { const { sx } = w.userData; w.rotation.z += sx * (0.5 * flap + 0.12 * fly - 0.3 * down); w.rotation.y += sx * 0.45 * down; }
      m.tailSegs.forEach((s, i) => { if (i) s.rotation.x += 0.12 * fly; });
      for (const h of [m.parts.horn_L, m.parts.horn_R]) { h.material.emissive.set('#ffb45e'); h.material.emissiveIntensity = 0.9 * span(k, 0.28, 0.4, 0.62, 0.85); }
    },
    track: (k) => ({ y: 24 * span(k, 0.14, 0.36, 0.52, 0.82), sq: 4 * arc(k, 0.02, 0.16) + 4 * arc(k, 0.8, 0.92), x: 0, rot: 0 }),
    face: (k) => (k > 0.4 && k < 0.94 ? smile : { rosy: 0.5 }),
  },
  jelly: {         // 傘面一收、往上游一小段，柔和落回
    ms: 2400, n: 17,
    draw(m, k) {
      const squeeze = arc(k, 0.02, 0.22), dart = span(k, 0.18, 0.3, 0.38, 0.6), open = span(k, 0.36, 0.52, 0.76, 1);
      m.bell.scale.x *= 1 + 0.05 * squeeze - 0.1 * dart + 0.05 * open; m.bell.scale.z *= 1 + 0.05 * squeeze - 0.1 * dart + 0.05 * open;
      m.bell.scale.y *= 1 - 0.07 * squeeze + 0.07 * dart;
      for (const tn of m.tents) { const side = tn.userData.i - 2; tn.rotation.z += side * (0.17 * open - 0.07 * dart + 0.05 * squeeze) + 0.08 * open * Math.sin(k * 16 - tn.userData.i); tn.rotation.x -= 0.2 * open; }
    },
    track: (k) => ({ y: 44 * ease(k, 0.17, 0.42) * (1 - ease(k, 0.48, 0.98)), sq: 0, x: 0, rot: 3 * Math.sin(ease(k, 0.45, 1) * Math.PI * 2) }),
    face: (k) => (k > 0.24 && k < 0.8 ? smile : { rosy: 0.5 }),
  },
  sprout: {        // 嫩芽舒展 → 開一朵小花 → 收起
    ms: 2300, n: 17, busy: [[0.02, 0.46], [0.78, 0.96]],
    draw(m, k) {
      const fold = arc(k, 0.02, 0.24), open = span(k, 0.2, 0.36, 0.76, 0.96), bloom = ease(k, 0.3, 0.46) * (1 + 0.15 * arc(k, 0.42, 0.56)) * (1 - ease(k, 0.8, 0.94));
      for (const l of m.leaves) { const { sx } = l.userData; l.rotation.z += sx * (0.62 * fold - 0.14 * open) + 0.06 * open * Math.sin(k * 22 + sx); }
      m.parts.stem.rotation.z *= 1 - open;
      m.extra.visible = bloom > 0.03;
      m.extra.scale.setScalar(Math.max(0.001, bloom));
      m.extra.rotation.z = 0.9 * bloom;
    },
    setup(m) {
      const g = new THREE.Group(), petal = mat('#ffc2dc'), heart = mat('#ffe08a');
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), petal), a = (i / 6) * Math.PI * 2;
        p.scale.set(0.095, 0.062, 0.03); p.position.set(Math.cos(a) * 0.105, Math.sin(a) * 0.105, 0); p.rotation.z = a;
        g.add(p);
      }
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.058, 1), heart); c.position.z = 0.03; g.add(c);
      g.position.set(0, 0.25, 0.09);
      m.parts.stem.add(g);
      return g;
    },
    track: (k) => ({ y: 12 * arc(k, 0.24, 0.42), sq: 4 * arc(k, 0.04, 0.22), x: 0, rot: 2.5 * Math.sin(k * 14) * span(k, 0.36, 0.46, 0.7, 0.86) }),
    face: (k) => (k > 0.28 && k < 0.92 ? smile : k > 0.05 && k < 0.2 ? { open: false } : { rosy: 0.5 }),
  },
  moth: {          // 收翅 → 展翅一次，抖落星粉（星粉由螢幕畫）
    ms: 2100, n: 18, busy: [[0.02, 0.36]],
    draw(m, k) {
      const fold = span(k, 0.02, 0.16, 0.2, 0.32), burst = ease(k, 0.2, 0.34) * (1 - ease(k, 0.7, 0.96)), shake = Math.sin(k * 80) * span(k, 0.4, 0.44, 0.56, 0.66);
      for (const w of m.wings) { const { sx, upper } = w.userData; w.rotation.y = w.rotation.y * (1 - burst) + sx * (0.95 * fold - 0.12 * burst + 0.12 * shake); w.rotation.z += sx * (upper ? 1 : -1) * 0.2 * burst; }
      for (const a of m.antennae) a.rotation.z -= a.userData.sx * (0.3 * burst - 0.2 * fold);
    },
    track: (k) => ({ y: 16 * span(k, 0.18, 0.36, 0.6, 0.95), sq: 3 * arc(k, 0.04, 0.22), x: 0, rot: 0 }),
    face: (k) => (k > 0.24 && k < 0.92 ? smile : k > 0.06 && k < 0.2 ? { open: false } : { rosy: 0.5 }),
  },
  ray: {           // 沿短弧線游出去再回來，臉一直朝前
    ms: 2600, n: 18,
    draw(m, k) {
      const go = span(k, 0.04, 0.16, 0.84, 1), wave = (q) => ease(q, 0, 0.62) * 0.5 * go * Math.sin(k * Math.PI * 7 - q * 1.2);
      m.flap((q) => wave(q) + ease(q, 0, 0.6) * 0.12 * (1 - go));
      m.wag(k * 16, 1, 0.12 + 0.1 * go);
    },
    track: (k) => { const u = ease(k, 0.04, 0.96) * Math.PI * 2; return { x: 34 * Math.sin(u), y: 20 * (1 - Math.cos(u)) / 2 + 6 * Math.sin(u * 2), rot: 11 * Math.cos(u) * span(k, 0.04, 0.14, 0.86, 0.96), sq: 0 }; },
    face: (k) => (k > 0.12 && k < 0.9 ? smile : { rosy: 0.5 }),
  },
  snail: {         // 縮回殼裡 → 觸角先伸出來 → 再露出臉
    ms: 2700, n: 21, busy: [[0.03, 0.18], [0.34, 0.5], [0.57, 0.78]],
    draw(m, k) {
      const hide = ease(k, 0.03, 0.16) * (1 - ease(k, 0.58, 0.76)), feel = ease(k, 0.03, 0.13) * (1 - ease(k, 0.34, 0.5)), out = arc(k, 0.7, 0.9);
      m.neck.scale.setScalar(1 - 0.4 * hide + 0.03 * out);
      m.neck.position.y -= 0.08 * hide; m.neck.position.z -= 0.24 * hide;
      m.neck.rotation.x += 0.12 * hide;
      m.antennae.forEach((a, i) => {
        a.scale.setScalar(Math.max(0.05, 1 - 0.95 * feel + 0.5 * hide * (1 - feel)));
        a.position.z += 0.16 * hide; a.rotation.x += 0.75 * hide;                    // 往前伸，才不會插進殼裡
        a.rotation.z += 0.3 * Math.sin(k * 40 + i * 2) * span(k, 0.42, 0.5, 0.58, 0.68);
      });
      m.parts.foot.scale.z *= 1 - 0.12 * hide;
    },
    track: (k) => ({ y: 7 * arc(k, 0.74, 0.9), sq: 3 * arc(k, 0.08, 0.2), x: 0, rot: 0 }),
    face: (k) => (k > 0.08 && k < 0.6 ? { open: false } : k > 0.74 && k < 0.96 ? smile : { rosy: 0.4 }),
  },
};

export const actOf = (m) => ACT[m.id];
// 格子分配在哪些時刻：動得快的段落（busy）拍密一點
export function actFrames(m) {
  const { n, ms, busy = [] } = ACT[m.id], N = 400, sum = [0];
  for (let i = 0; i < N; i++) sum.push(sum[i] + (busy.some(([a, b]) => (i + 0.5) / N > a && (i + 0.5) / N < b) ? 3 : 1));
  return Array.from({ length: n }, (_, i) => { const want = (sum[N] * i) / (n - 1); let k = 0; while (k < N && sum[k] < want) k++; return Math.round((k / N) * ms / 10) * 10; });
}
export const listen = (m, ms, sd) => { const L = listenAt(ms, sd); LISTEN[m.id](m, L); return L.eye; };

// 記住每個部位原本的樣子，每拍一格就先還原，拍完也還原
export function snapshot(m) {
  const nodes = new Set([m.motion, m.bell, m.neck, m.lean, m.bodyPivot, ...Object.values(m.parts), ...(m.fins || []), ...(m.antennae || []).map((a) => a.children[1])].filter(Boolean));
  const was = [...nodes].map((o) => [o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
  const glow = [...nodes].filter((o) => o.material?.emissive).map((o) => [o.material, o.material.emissive.clone(), o.material.emissiveIntensity]);
  return () => {
    for (const [o, p, q, s] of was) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); }
    for (const [x, c, i] of glow) { x.emissive.copy(c); x.emissiveIntensity = i; }
    if (m.faceParts) m.faceParts.closed.position.x = 0;
  };
}

// 特效的位置：嘴邊、頭上兩側（角色座標 → 世界座標）
export function anchors(m) {
  const F = m.faceParts, eyes = F.eyes.map((e) => e.getWorldPosition(new THREE.Vector3()));
  const mid = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  mid.y -= F.eyeR * 1.75;
  const top = m.id === 'dragon' ? ['horn_L', 'horn_R'].map((k) => m.parts[k].localToWorld(new THREE.Vector3(0, 0.13, 0))) : eyes.map((e) => e.clone().add(new THREE.Vector3(0, 0.2, 0)));
  return [mid, ...top];
}
