// 編舞：舞步（依拍子給一個姿勢）＋把姿勢套到每隻角色自己的身體上（耳朵、翅膀、觸手、葉子…）。
// 姿勢：x 左右、hop 離地、yaw 轉身、roll 側傾、pitch 前後傾、sq 壓扁（負的是拉長）、L／R 左右手抬多高（-0.4–1）、w 尾巴和身體的擺動、joy 笑眼
const PI = Math.PI, sin = Math.sin;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (x) => { const c = clamp(x); return c * c * (3 - 2 * c); };
const frac = (x) => x - Math.floor(x);
const hit = (b, at, len = 0.5) => { const u = (b - at) / len; return u <= 0 || u >= 1 ? 0 : sin(PI * Math.sqrt(u)); }; // 很快到頂、慢慢收
const down = (b) => (1 - Math.min(1, frac(b) * 3.2)) ** 2;               // 每拍踩下去那一下
const side = (b) => { const u = frac(b / 4) * 4, s = (x) => smooth(x * 2.2); return u < 2 ? -1 + 2 * s(u) : 1 - 2 * s(u - 2); }; // 兩拍一邊，中間停住
const P = (o) => ({ x: 0, hop: 0, yaw: 0, roll: 0, pitch: 0, sq: 0, L: 0, R: 0, w: 0, joy: 0, ...o });

// b：這個舞步開始後第幾拍；n：排在第幾個（做波浪、輪流用）
export const MOVES = {
  groove: (b) => P({ hop: Math.abs(sin(PI * b)) * 0.05, sq: down(b) * 0.07, roll: sin(PI * b) * 0.06, w: sin(PI * b), L: 0.15 + sin(PI * b) * 0.2, R: 0.15 - sin(PI * b) * 0.2 }),
  step: (b) => { const s = side(b); return P({ x: s * 0.2, hop: Math.abs(sin(PI * b)) * 0.09, sq: down(b) * 0.08, roll: -s * 0.12, yaw: s * 0.25, L: s < 0 ? 0.85 * -s : 0, R: s > 0 ? 0.85 * s : 0, w: s }); },
  // 噗通、噗通：像心跳一樣脹兩下，再左右搖
  heart: (b) => { const u = frac(b / 8) * 8, thump = [0, 0.5, 2, 2.5].reduce((s, a, i) => s + hit(u, a, 0.48) * (i % 2 ? 1 : 0.7), 0), s = u < 4 ? 0 : sin(PI * (u - 4)); return P({ hop: thump * 0.16 + (u >= 4 ? Math.abs(sin(PI * u)) * 0.1 : 0), sq: -thump * 0.1 + (u >= 4 ? down(u) * 0.08 : 0), L: u < 4 ? thump * 0.9 : 0.6 + s * 0.4, R: u < 4 ? thump * 0.9 : 0.6 - s * 0.4, roll: s * 0.16, w: u < 4 ? sin(PI * u) * 0.4 : s, joy: thump > 0.4 || u >= 4, thump }); },
  // 搖呀搖呀：整隻左右大搖，最後轉一圈
  sway: (b) => { const u = frac(b / 8) * 8, s = sin((PI / 1) * (u / 2)), turn = smooth((u - 5) / 2.2); return P({ x: s * 0.16, roll: -s * 0.24 * (1 - turn * (1 - smooth((u - 7) / 1))), hop: Math.abs(sin(PI * b)) * 0.07 + sin(PI * turn) * 0.16, yaw: turn * PI * 2, sq: down(b) * 0.06, L: 0.45 + s * 0.45, R: 0.45 - s * 0.45, w: s, joy: u > 5 }); },
  // 一起跳：每拍都離地，左右踢
  jump: (b) => { const u = frac(b), s = Math.floor(b) % 2 ? 1 : -1; return P({ hop: 4 * u * (1 - u) * 0.3, sq: hit(b % 1, 0, 0.22) * 0.12 - 4 * u * (1 - u) * 0.05, roll: s * sin(PI * u) * 0.2, L: 0.95 - 0.5 * down(b), R: 0.95 - 0.5 * down(b), w: s * sin(PI * u), joy: 1 }); },
  // 吸氣（兩拍長高、張開）、吐氣（兩拍放鬆），再一個接一個跳起來做波浪
  breath: (b, n) => { const u = frac(b / 8) * 8; if (u < 4) { const k = u < 2 ? smooth(u / 1.8) : 1 - smooth((u - 2) / 1.8); return P({ sq: -0.13 * k + 0.05 * (1 - k), hop: k * 0.07, pitch: -k * 0.1, L: k, R: k, w: 0 }); } const j = hit(u, 4 + n * 0.22, 1.3), z = hit(u, 6 + (n % 3) * 0.1, 1.6); return P({ hop: j * 0.4 + z * 0.3, sq: -j * 0.05, L: 0.3 + 0.7 * Math.max(j, z), R: 0.3 + 0.7 * Math.max(j, z), yaw: smooth((u - 6) / 1.5) * PI * 2, w: sin(PI * u), joy: 1 }); },
  twist: (b) => { const s = sin(PI * b); return P({ yaw: s * 0.6, hop: Math.abs(sin(PI * b)) * 0.06, sq: 0.03 + down(b) * 0.07, L: s > 0 ? 0.8 * s : 0.1, R: s < 0 ? -0.8 * s : 0.1, w: -s, roll: s * 0.05 }); },
  spin: (b) => { const u = frac(b / 4) * 4, k = smooth((u - 1.6) / 1.9); return P({ yaw: k * PI * 2, hop: sin(PI * clamp((u - 1.6) / 1.9)) * 0.28 + (u < 1.6 ? Math.abs(sin(PI * u)) * 0.06 : 0), sq: hit(u, 1, 0.7) * 0.1, L: 0.2 + 0.7 * sin(PI * clamp((u - 1.4) / 2.2)), R: 0.2 + 0.7 * sin(PI * clamp((u - 1.4) / 2.2)), w: sin(PI * u), joy: u > 2 }); },
  // 獨唱：站到前面，唱到口頭禪時跳三下
  solo: (b) => { const u = frac(b / 8) * 8, s = sin(PI * u / 2), call = hit(u, 4, 0.48) + hit(u, 4.5, 0.48) + hit(u, 5, 0.9), turn = smooth((u - 6.1) / 1.5); return u < 4 ? P({ x: s * 0.18, roll: -s * 0.13, hop: Math.abs(sin(PI * u)) * 0.1, sq: down(u) * 0.08, L: 0.5 + s * 0.5, R: 0.5 - s * 0.5, yaw: s * 0.3, w: s }) : P({ hop: call * 0.2 + sin(PI * turn) * 0.2, sq: -call * 0.05, L: 0.2 + call * 0.8, R: 0.2 + call * 0.8, yaw: turn * PI * 2, w: sin(PI * 2 * u) * 0.7, joy: 1 }); },
  // 幫別人打拍子：第 2、4 拍舉手
  cheer: (b, n) => { const c = hit(b % 2, 1, 0.7), s = sin(PI * (b / 2) + n); return P({ hop: c * 0.12, sq: down(b) * 0.05, L: 0.1 + c * 0.7, R: 0.1 + c * 0.7, roll: s * 0.07, w: s, joy: c > 0.5 }); },
  pose: (b, n) => { const k = smooth(b / 0.4), out = hit(b, 0, 1) * 0.4; return P({ hop: out + Math.abs(sin(PI * b)) * 0.03 * smooth(b - 1), L: n % 2 ? k : k * 0.6, R: n % 2 ? k * 0.6 : k, roll: (n % 2 ? 1 : -1) * 0.12 * k, sq: -0.04 * k, w: sin(PI * b / 2) * 0.4, joy: 1 }); },
  bow: (b) => { const k = smooth(b / 0.6) * (1 - smooth((b - 2) / 0.8)); return P({ pitch: k * 0.42, L: 0.2, R: 0.2, sq: k * 0.03, joy: 1 }); },
};
const CHORUS = ['heart', 'sway', 'jump', 'breath'];

/** 第 beat 拍時，這隻角色在跳哪個舞步、從第幾拍開始 */
export function moveAt(song, beat, id) {
  const s = song.sections.find((x) => beat >= x.from && beat < x.to);
  if (!s) return beat < 0 ? { move: 'groove', from: 0, s: song.sections[0] } : { move: beat < song.beats + 1 ? 'pose' : 'bow', from: beat < song.beats + 1 ? song.beats - 7.5 : song.beats + 1, s: song.sections.at(-1) };
  const b = beat - s.from, line = Math.floor(b / 8);
  if (s.type === 'intro') return { move: b < s.to - s.from - 4 ? 'groove' : 'spin', from: s.from, s };
  if (s.type === 'verse') return s.singers[line] === id ? { move: 'solo', from: s.from, s, solo: true } : { move: ['step', 'cheer', 'twist', 'cheer', 'step'][line], from: s.from, s };
  if (s.type === 'chorus') return { move: CHORUS[line], from: s.from + line * 8, s };
  if (s.type === 'break') {
    const len = (s.to - s.from) / s.trios.length, turn = Math.min(s.trios.length - 1, Math.floor(b / len));
    return s.trios[turn].includes(id) ? { move: 'act', from: s.from + turn * len, len, s, solo: true } : { move: 'cheer', from: s.from, s };
  }
  return b < 0.5 ? { move: 'heart', from: s.from, s } : { move: 'pose', from: s.from + 0.5, s };
}
const lerp = (a, b, k) => { const o = {}; for (const i in a) if (typeof a[i] !== 'boolean') o[i] = a[i] + ((b[i] ?? 0) - a[i]) * k; o.joy = b.joy; o.thump = b.thump; return o; };
const near = (p) => ({ ...p, yaw: p.yaw - Math.round(p.yaw / (2 * PI)) * 2 * PI }); // 轉了整圈就當作沒轉，換舞步時不會倒轉回來
/** 這一刻的姿勢；換舞步時花半拍平順接過去。act：正在演自己的招牌表演（0–1），沒有是 -1 */
export function poseAt(song, beat, id, n) {
  const now = moveAt(song, beat, id), get = (m, b) => (m.move === 'act' ? P({ joy: 1 }) : MOVES[m.move](b - m.from, n));
  const since = beat - now.from, was = since < 0.5 && beat > 0.6 ? moveAt(song, beat - since - 0.01, id) : null;
  let p = get(now, beat);
  if (was && was.move !== now.move) p = lerp(near(get(was, beat)), near(p), smooth(since / 0.5));
  return { ...p, move: now.move, solo: !!now.solo, act: now.move === 'act' ? clamp((beat - now.from) / now.len, 0, 0.999) : -1 };
}

// ---------- 每隻角色怎麼「舉手」 ----------
// 在 pet.update() 之後呼叫：動作加在平常的擺動上，下一次 update() 會重新擺好
const each = (list, fn) => { for (const o of list) fn(o, o.userData.sx, o.userData.sx < 0); };
const keep = (o) => (o.userData.home ||= o.position.clone());
export const LIMBS = {
  beibei(m, p) { each(m.ears, (e, sx, l) => { e.rotation.z -= sx * 0.55 * (l ? p.L : p.R) - p.w * 0.12; }); m.parts.shell_lid.rotation.x -= Math.max(0, (p.L + p.R) / 2 - 0.3) * 0.35; m.parts.pearl.position.y = 0.1 + p.hop * 0.9; },
  rabbit(m, p) { each(m.ears, (e, sx, l) => { e.rotation.z += sx * 0.75 * (l ? p.L : p.R) + p.w * 0.15; }); for (const [n, k] of [['paw_L', p.L], ['paw_R', p.R]]) { const o = m.parts[n], h = keep(o); o.position.set(h.x * (1 + 0.55 * k), h.y + 0.2 * k, h.z); } m.parts.moon.rotation.z += p.w * 0.16; },
  axolotl(m, p) { each(m.gills, (g, sx, l) => { g.rotation.z += sx * 0.6 * (l ? p.L : p.R); }); m.parts.tail.rotation.y += p.w * 0.6; [p.L, p.R].forEach((k, i) => { const o = m.legs[i], h = keep(o); o.position.set(h.x * (1 + 0.35 * k), h.y + 0.17 * k, h.z + 0.05 * k); }); },
  dragon(m, p) { each(m.wings, (w, sx, l) => { const k = l ? p.L : p.R; w.rotation.z += sx * 0.75 * k; w.rotation.y -= sx * 0.2 * k; }); m.tailSegs[0].rotation.y += p.w * 0.5; for (const [n, k] of [['foot_L', p.L], ['foot_R', p.R]]) { const o = m.parts[n], h = keep(o); o.position.y = h.y + Math.max(0, p.w * (n === 'foot_L' ? 1 : -1)) * 0.07 * (1 - k); } },
  jelly(m, p) { for (const t of m.tents) { const s = t.userData.i - 2; t.rotation.z += s * 0.26 * (s < 0 ? p.L : p.R) + p.w * 0.2; t.rotation.x += Math.max(p.L, p.R) * (t.userData.i % 2 ? 0.3 : -0.25); } m.parts.crystal_hanger.rotation.z -= p.w * 0.5; },
  sprout(m, p) { each(m.leaves, (e, sx, l) => { e.rotation.z += sx * 0.65 * (l ? p.L : p.R) + p.w * 0.12; }); m.parts.stem.rotation.z -= p.w * 0.16; },
  moth(m, p) { for (const w of m.wings) { const { sx, upper } = w.userData, k = sx < 0 ? p.L : p.R; w.rotation.z += sx * (upper ? 0.42 : -0.15) * k; w.rotation.y -= sx * 0.3 * k * Math.abs(p.w); } each(m.antennae, (a, sx) => { a.rotation.z += p.w * 0.25 - sx * 0.2 * p.hop; }); },
  ray(m, p) { const up = (p.L + p.R) / 2; if (up > 0.02 || p.hop > 0.02) m.flap((k) => smooth(k * 1.6) * (up * 0.75 - 0.15 - p.hop * 0.8 * sin(k * 2))); m.lean.rotation.z += p.w * 0.14; m.lean.rotation.x += p.hop * 0.3; },
  snail(m, p) { each(m.antennae, (a, sx, l) => { a.rotation.z -= sx * 0.7 * (l ? p.L : p.R) * 0.7; a.rotation.x += p.w * 0.2; }); m.neck.rotation.z -= p.w * 0.22; m.neck.position.y += Math.max(p.L, p.R) * 0.07; m.parts.shell.rotation.z += p.w * 0.12; },
};
