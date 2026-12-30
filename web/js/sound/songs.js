// 才藝表演：每隻角色用自己的聲音唱一小段古典名曲（旋律都已是公有領域，伴奏和收尾是另外編的）。
// 網頁和圓形螢幕用同一套做法：每隻只準備幾個「單音」，照譜變調、剪長短、疊起來，所以螢幕不必存整首歌。
//
// tune：音名＋八度＋「:拍數」（沒寫是 1 拍），r 是休息；chords：和弦＋「:拍數」（沒寫是 2 拍），伴奏每拍撥一個音。
// bpm：每分鐘幾拍；rush：[第幾拍, 新的 bpm]，從那一拍起突然變快
// hum：平常互動時哼的一小段，從頭唱到第幾拍（剛好一句）
// calm：建立基準的十秒唱的一段，[唱到第幾拍, 每分鐘幾拍]；大多放慢，九秒左右唱完
// key：整首升降幾個半音，移到牠唱得舒服的音高；dance：跳舞的樣子（sway 左右搖、hop 跳、twist 轉身、every 幾拍一次來回）
import { render, RATE } from './synth.js';

const bell = [[1, 1, 0.2], [2, 0.35, 0.12], [4.1, 0.08, 0.05]], wood = [[1, 1, 0.09], [2, 0.25, 0.05], [3.9, 0.1, 0.02]], soft = [[1, 1, 0.26], [2, 0.15, 0.14]];

export const SONGS = {
  beibei: { title: '小星星', by: '法國民謠，莫札特寫過變奏曲', bpm: 112, hum: 8, calm: [16, 106], key: 5, pluck: bell, say: '啵啵，我會唱小星星！',
    tune: 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2', chords: 'C C F C F C G C',
    voice: { v: [[0, 'm'], [0.12, 'u'], [0.6, 'o'], [1, 'u']], tilt: 0.85, vib: [6.5, 0.25], breath: 0.06, shift: 1.15 }, dance: { sway: 1, hop: 0.6, twist: 0.2, every: 2 } },
  rabbit: { title: '搖籃曲', by: '布拉姆斯', bpm: 104, hum: 6, calm: [12, 80], key: 5, pluck: soft, say: '噓…聽完就可以睡囉',
    tune: 'E4:.5 E4:.5 G4:1.5 E4:.5 E4 G4 r E4:.5 G4:.5 C5 B4:1.5 A4:.5 A4 G4 D4:.5 E4:.5 F4 D4 D4:.5 E4:.5 F4 r D4:.5 F4:.5 B4:.5 A4:.5 G4 B4 C5:2.5',
    chords: 'r:1 C:3 C:3 C:3 G:3 G:3 G:3 G:3 C:3', voice: { v: [[0, 'n'], [0.14, 'e'], [0.7, 'i'], [1, 'm']], tilt: 0.9, vib: [5.5, 0.3], breath: 0.12, shift: 1.12 }, dance: { sway: 1.2, hop: 0, twist: 0.25, every: 3 } },
  axolotl: { title: 'G 大調小步舞曲', by: '佩措爾德（以前以為是巴哈寫的）', bpm: 132, hum: 6, calm: [18, 118], key: -2, pluck: wood, say: '咕嚕嚕，請你跟我跳舞',
    tune: 'D5 G4:.5 A4:.5 B4:.5 C5:.5 D5 G4 G4 E5 C5:.5 D5:.5 E5:.5 F#5:.5 G5 G4 G4 C5 D5:.5 C5:.5 B4:.5 A4:.5 B4 C5:.5 B4:.5 A4:.5 G4:.5 A4 B4:.5 A4:.5 G4:.5 F#4:.5 G4:3',
    chords: 'G:3 G:3 C:3 G:3 Am:3 G:3 D:3 G:3', voice: { v: [[0, 'u'], [0.4, 'o'], [1, 'u']], tilt: 0.75, vib: [7, 0.2], purr: [23, 0.25], shift: 1.1 }, dance: { sway: 0.8, hop: 0.7, twist: 0.45, every: 3 } },
  dragon: { title: '山魔王的宮殿', by: '葛利格《皮爾金》', bpm: 120, hum: 8, calm: [16, 106], rush: [16, 184], key: 3, pluck: wood, say: '嘎嗚！本龍登場！',
    tune: 'B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4 F4:.5 C#4:.5 F4 E4:.5 C4:.5 E4 B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4:.5 B4:.5 A4:.5 F#4:.5 D4:.5 F#4:.5 A4:2 B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4 F4:.5 C#4:.5 F4 E4:.5 C4:.5 E4 B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4:.5 B4:.5 F#4:.5 D4:.5 F#4:.5 A#4:.5 B4:2',
    chords: 'Bm:4 C#:2 C:2 Bm:4 D:4 Bm:4 C#:2 C:2 Bm:4 F#:2 Bm:2', voice: { v: [[0, 'o'], [0.15, 'a'], [0.7, 'o'], [1, 'u']], tilt: 0.6, vib: [6, 0.2], rough: 0.12, breath: 0.05 }, dance: { sway: 0.7, hop: 1, twist: 0.3, every: 2 } },
  jelly: { title: '糖梅仙子之舞', by: '柴可夫斯基《胡桃鉗》', bpm: 88, hum: 7, calm: [15, 99], key: 3, pluck: bell, say: '叮鈴，海裡的小鈴鐺',
    tune: 'G5:.25 E5:.25 G5:.5 F#5:.5 D#5:.5 E5:.5 D5:.25 D5:.25 D5:.5 C#5:.25 C#5:.25 C#5:.5 C5:.25 C5:.25 C5:.5 B4:.25 E5:.25 C5:.25 E5:.25 B4:.5 G5:.25 E5:.25 G5:.5 F#5:.5 D#5:.5 E5:.5 D5:.25 D5:.25 D5:.5 C#5:.25 C#5:.25 C#5:.5 C5:.25 C5:.25 C5:.5 B4:.25 D#5:.25 F#5:.25 D#5:.25 E5:1.5',
    chords: 'Em:2.5 G:1 A:1 Am:1 Em:1.5 Em:2.5 G:1 A:1 Am:1 B:1 Em:1.5', voice: { v: [[0, 'u'], [0.4, 'y'], [1, 'u']], tilt: 1.4, vib: [7, 0.2], bell: 0.35 }, dance: { sway: 0.7, hop: 0.35, twist: 0.6, every: 2 } },
  sprout: { title: '四季・春', by: '韋瓦第', bpm: 112, hum: 8, calm: [16, 106], key: 2, pluck: wood, say: '啾啾，春天來了！',
    tune: 'C5:.5 E5:.5 E5:.5 E5:.5 D5:.25 C5:.25 G5:1.5 G5:.25 F5:.25 E5:.5 E5:.5 E5:.5 D5:.25 C5:.25 G5:1.5 G5:.25 F5:.25 E5:.5 F5:.25 G5:.25 F5:.5 E5:.5 D5 r:.5 C5:.5 E5:.5 E5:.5 E5:.5 D5:.25 C5:.25 G5:1.5 G5:.25 F5:.25 E5:.5 F5:.25 G5:.25 F5:.5 D5:.5 C5:1.5',
    chords: 'r:.5 C C C C C G C C C:1 G:1 C:1.5', voice: { v: [[0, 'y'], [0.3, 'i'], [1, 'u']], tilt: 0.95, vib: [9, 0.2], shift: 1.2, chirp: 1.5 }, dance: { sway: 0.9, hop: 0.9, twist: 0.2, every: 2 } },
  moth: { title: '給愛麗絲', by: '貝多芬', bpm: 126, hum: 5, calm: [19, 125], key: 2, pluck: soft, say: '小、小聲唱給你聽…',
    tune: 'E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4 r:.5 C4:.5 E4:.5 A4:.5 B4 r:.5 E4:.5 G#4:.5 B4:.5 C5 r:.5 E4:.5 E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4 r:.5 C4:.5 E4:.5 A4:.5 B4 r:.5 E4:.5 C5:.5 B4:.5 A4:3',
    chords: 'r:4 Am:3 E:3 Am:3 r:3 Am:3 E:3 Am:3', voice: { v: [[0, 'y'], [0.3, 'i'], [1, 'm']], tilt: 1.05, vib: [6.5, 0.3], breath: 0.2, shift: 1.15 }, dance: { sway: 1.1, hop: 0, twist: 0.4, every: 3 } },
  ray: { title: '藍色多瑙河', by: '小約翰・史特勞斯', bpm: 168, hum: 12, calm: [24, 158], key: -2, pluck: soft, say: '嗚～這是大海的歌',
    tune: 'D4 D4 F#4 A4 A4:2 A5 A5:2 F#5 F#5:2 D4 D4 F#4 A4 A4:2 A5 A5:2 G5 G5:2 E4 E4 G4 B4 B4:4 G#4 A4 F#5:4 D5 F#4 F#4:2 E4 B4:2 A4 D4:3',
    chords: 'r:1 D:3 D:3 D:3 D:3 D:3 D:3 A:3 A:3 Em:3 Em:3 A:3 D:3 D:3 A:3 A:3 D:3', voice: { v: [[0, 'm'], [0.12, 'u'], [0.5, 'o'], [1, 'u']], tilt: 0.7, vib: [5, 0.25] }, dance: { sway: 1.2, hop: 0.15, twist: 0.35, every: 3 } },
  snail: { title: '康康舞曲', by: '奧芬巴哈《天堂與地獄》', bpm: 92, hum: 6, calm: [12.5, 84], rush: [16, 192], key: 4, pluck: wood, say: '嗯～慢慢來…衝呀！',
    tune: 'C4:2 D4:.5 F4:.5 E4:.5 D4:.5 G4 G4 G4:.5 A4:.5 E4:.5 F4:.5 D4 D4 D4:.5 F4:.5 E4:.5 D4:.5 C4:.5 C5:.5 B4:.5 A4:.5 G4:.5 F4:.5 E4:.5 D4:.5 C4:2 D4:.5 F4:.5 E4:.5 D4:.5 G4 G4 G4:.5 A4:.5 E4:.5 F4:.5 D4 D4 D4:.5 F4:.5 E4:.5 D4:.5 C4:.5 G4:.5 D4:.5 E4:.5 C4:2',
    chords: 'C G C C G G C G C G C C G G C C', voice: { v: [[0, 'm'], [0.14, 'e'], [0.8, 'n'], [1, 'm']], tilt: 0.7, vib: [5, 0.25], breath: 0.05, shift: 1.1 }, dance: { sway: 1, hop: 0.2, twist: 0.15, every: 2 } },
};

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const semi = (s) => STEP[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);
const parse = (text, beats) => text.split(' ').map((w) => { const [n, d] = w.split(':'); return [n, d ? +d : beats]; });
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const REACH = 2.5;            // 一個單音最多升降幾個半音，再多聲音就不像牠了
const RELEASE = 0.07;         // 每個音結尾淡出幾秒

/** 第 b 拍在第幾秒；反過來，第 t 秒是第幾拍（跳舞對拍用） */
export const beatTime = (s, b) => { const [at, bpm] = s.rush || [Infinity, 1]; return b < at ? b * 60 / s.bpm : at * 60 / s.bpm + (b - at) * 60 / bpm; };
export const beatAt = (s, t) => { const [at, bpm] = s.rush || [Infinity, 1], t0 = at * 60 / s.bpm; return t < t0 ? t * s.bpm / 60 : at + (t - t0) * bpm / 60; };

/**
 * 把譜變成「什麼時候、用哪個單音、多快、多久、多大聲」。
 * @returns {{ clips: { layers: object[], midi: number }[], notes: { t: number, clip: number, rate: number, d: number, g: number, sung: boolean }[], seconds: number, beats: number, bpm: number }}
 */
const scores = {};
export function scoreOf(id) {
  if (scores[id]) return scores[id];
  const s = SONGS[id], sec = (b) => beatTime(s, b), raw = [], clips = [], notes = [];
  let at = 0;
  for (const [n, d] of parse(s.tune, 1)) { if (n !== 'r') raw.push({ t: sec(at), d: sec(at + d) - sec(at), m: semi(n) + 12 * (+n.at(-1) + 1) + s.key }); at += d; }
  const beats = at;
  // 單音：由低到高，每個負責上下 REACH 個半音；長度取用到它的最長一個音
  const pitches = [...new Set(raw.map((n) => n.m))].sort((a, b) => a - b), group = [];
  for (const m of pitches) { const g = group.at(-1); if (g && m - g[0] <= REACH * 2) g.push(m); else group.push([m]); }
  for (const g of group) {
    const midi = Math.round((g[0] + g.at(-1)) / 2), mine = raw.filter((n) => g.includes(n.m));
    const d = Math.max(...mine.map((n) => (n.d + RELEASE) * 2 ** ((n.m - midi) / 12))) + 0.02, f = hz(midi), v = s.voice;
    const { bell: ring, chirp = 0.7, ...sing } = v, u = Math.min(0.5, 0.07 / d);
    const layers = [{ type: 'voice', t: 0, d, f0: [[0, f * 2 ** (-chirp / 12)], [u, f], [1, f]], amp: [[0, 0.8], [u, 1], [1, 0.7]], a: 0.022, r: 0.05, ...sing }];
    if (ring) layers.push({ type: 'modal', t: 0, g: ring, m: bell.map(([k, g2, dec]) => [f * k, g2, dec]) });
    for (const n of mine) notes.push({ t: n.t, clip: clips.length, rate: 2 ** ((n.m - midi) / 12), d: n.d * 0.96, g: 1, sung: true });
    clips.push({ layers, midi });
  }
  // 伴奏：每拍撥一個和弦音，根音在正拍；音高放在小喇叭出得來的範圍
  const base = 64, pluck = clips.length;
  clips.push({ layers: [{ type: 'modal', t: 0, m: s.pluck.map(([k, g, dec]) => [hz(base) * k, g, dec]) }], midi: base });
  at = 0;
  for (const [n, d] of parse(s.chords, 2)) {
    if (n !== 'r') {
      const minor = n.endsWith('m'), root = semi(n) + s.key, tones = [0, 7, minor ? 3 : 4];
      for (let i = 0; i < d; i++) {
        let m = root + tones[i % 3];
        while (m < 57) m += 12;
        while (m > 68) m -= 12;
        notes.push({ t: sec(at + i), clip: pluck, rate: 2 ** ((m - base) / 12), d: 1.2, g: i ? 0.3 : 0.45, sung: false });
      }
    }
    at += d;
  }
  notes.sort((a, b) => a.t - b.t || a.clip - b.clip);
  return (scores[id] = { clips, notes, beats, bpm: s.bpm, seconds: sec(beats) });
}

/** 建立基準時唱的一段：同樣的音，照 calm 的速度重排 */
export function calmOf(id) {
  const full = scoreOf(id), [beats, bpm] = SONGS[id].calm, k = SONGS[id].bpm / bpm, end = beatTime(SONGS[id], beats);
  return { ...full, notes: full.notes.filter((n) => n.t < end - 0.01).map((n) => ({ ...n, t: n.t * k, d: n.d * k })), beats, bpm, seconds: end * k, beatAt: (t) => t * bpm / 60 };
}
/** 互動時哼的一小段：整首的第一句 */
export function humOf(id) {
  const full = scoreOf(id), seconds = beatTime(SONGS[id], SONGS[id].hum);
  return { ...full, notes: full.notes.filter((n) => n.t < seconds - 0.01), beats: SONGS[id].hum, seconds };
}

/** 照譜疊成整首。clips 是各個單音的 PCM，rate 是取樣率；螢幕端 pet_sound.h 的 SongPlayer 做的是同一件事 */
export function mixSong(score, clips, rate) {
  const out = new Float32Array(Math.ceil((score.seconds + 1.2) * rate));
  for (const n of score.notes) {
    const x = clips[n.clip], i0 = Math.round(n.t * rate), hold = n.d * rate, fade = RELEASE * rate;
    for (let i = 0; i0 + i < out.length; i++) {
      const p = i * n.rate, j = Math.floor(p), k = i > hold ? 1 - (i - hold) / fade : 1;
      if (j + 1 >= x.length || k <= 0) break;
      out[i0 + i] += (x[j] + (x[j + 1] - x[j]) * (p - j)) * n.g * k;
    }
  }
  return out;
}
export const SONG_GAIN = 0.85, SONG_RELEASE = RELEASE;
/** 網頁用：整首（part 是 hum 或 calm 時只有那一段）的 PCM（取樣率 RATE） */
export function songPcm(id, part) {
  const s = { hum: humOf, calm: calmOf }[part]?.(id) || scoreOf(id);
  return mixSong(s, s.clips.map((c) => render(c.layers)), RATE);
}
