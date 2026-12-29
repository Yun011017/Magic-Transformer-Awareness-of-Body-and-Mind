// 第 3 步「情境探索」：看即時感測和基準差多少、持續多久 → 給建議 → 網頁和圓形螢幕一起帶練習。
// - 只說「可能」，不判定情緒；自己選的感受優先於數值，選了什麼只在這次使用，不儲存、不傳出去
// - 門檻和螢幕的 firmware/amoled_beibei/care_rules.h 相同；練習的步驟、秒數和 care.h 相同
// - 沒有基準、沒放手指、沒接螢幕，都還是能自己選練習

const HOLD_MS = 12000;      // 變化持續多久才算
const CALM_MS = 10000;      // 接近基準多久才算平穩
const GAP_MS = 300000;      // 兩次主動跳出建議至少隔多久
const DBPM = 10;            // 心率比基準快幾下算加快
const LINK_MS = 2500;       // 螢幕多久沒回應就由網頁自己帶
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** 即時感測和基準的差 → kind：both 心率和膚電都變、gsr 膚電變化明顯、bpm 心率加快、some 膚電有變化、calm 平穩、null 還看不出來 */
export class StateJudge {
  constructor() { this.at = {}; this.last = 0; this.forget(); }
  clear() { this.bpmW = []; this.gsrW = []; this.at = {}; this.kind = this.dBpm = this.dGsr = this.bpm = null; }
  forget() { this.clear(); this.base = null; this.baseBpm = null; this.baseN = []; this.prev = null; }
  hold(name, now, on) { if (!on) this.at[name] = 0; else this.at[name] ||= now; }
  held(name, now, ms = HOLD_MS) { return !!this.at[name] && now - this.at[name] >= ms; }

  // 每一幀都可以呼叫，裡面一秒算一次。心率空白（null）時只看膚電，不當成緊張
  tick(now, { ok, bpm, gsr, baseline }) {
    if (now - this.last < 1000) return;
    this.last = now;
    const jump = this.prev !== null && Math.abs(gsr - this.prev) > 0.3;   // 一秒內跳這麼多：手指移動
    this.prev = gsr;
    if (!baseline) { this.forget(); return; }
    if (this.base !== baseline.gsr) { this.forget(); this.base = baseline.gsr; this.baseBpm = baseline.bpm || null; }
    if (!ok || gsr === null || gsr < 0.02 || gsr > 3.2 || jump) { this.clear(); return; }
    if (bpm && !this.baseBpm) {               // 基準沒記到心率：用接下來 10 秒補
      this.baseN.push(bpm);
      if (this.baseN.length >= 10) this.baseBpm = median(this.baseN);
    }
    this.bpmW = bpm ? [...this.bpmW, bpm].slice(-5) : [];
    this.gsrW = [...this.gsrW, gsr].slice(-5);
    if (this.gsrW.length < 5) return;
    this.bpm = this.bpmW.length === 5 ? median(this.bpmW) : null;
    this.dBpm = this.bpm && this.baseBpm ? this.bpm - this.baseBpm : null;
    this.dGsr = median(this.gsrW) - baseline.gsr;
    const mv = Math.round(Math.abs(this.dGsr) * 1000), lv = mv >= 100 ? 2 : mv >= 40 ? 1 : 0;
    const fast = this.dBpm !== null && Math.round(this.dBpm * 10) >= DBPM * 10;
    this.hold('both', now, fast && lv > 0);
    this.hold('gsr', now, lv === 2);
    this.hold('bpm', now, fast);
    this.hold('some', now, lv > 0);
    this.hold('calm', now, !fast && !lv);
    if (this.held('both', now)) this.kind = 'both';
    else if (this.at.both) return;            // 兩個都在變，只是起點差幾秒：等滿時間
    else if (this.held('gsr', now)) this.kind = 'gsr';
    else if (this.held('bpm', now)) this.kind = 'bpm';
    else if (this.held('some', now)) this.kind = 'some';
    else if (this.held('calm', now, CALM_MS)) this.kind = 'calm';
  }
}

// ---------- 練習與情境 ----------
// steps：[文字, 秒, 圓圈變大 1／變小 -1]，秒數 0 等使用者按下一步。screen：螢幕上的同一個練習，兩邊一起倒數；
// 沒有 screen 的練習步驟只在網頁顯示，螢幕安靜陪著（quiet）；game 是觀察訊號用的情境，不動螢幕
const PLANS = {
  breath: { name: '一起呼吸', icon: '🌬️', rounds: 3, screen: 'breath' },      // 節奏照螢幕設定
  shoulder: { name: '放鬆肩膀', icon: '🙆', rounds: 3, screen: 'shoulder', steps: [['肩膀輕輕往上抬', 5, 1], ['慢慢放下來，鬆開', 10, -1]] },
  feet: { name: '感受腳底', icon: '🦶', screen: 'feet', steps: [['兩隻腳踩在地面上', 8], ['感覺腳底的重量', 8], ['找找周圍的三種顏色', 12]] },
  hug: { name: '抱一下', icon: '🤗', screen: 'hug', steps: [['抱抱你，慢慢靠著我', 12, 1]] },
  joy: { name: '一起慶祝', icon: '🎉', screen: 'joy', steps: [['太好了！我也好開心', 7, 1]] },
  rest: { name: '先休息', icon: '☕', screen: 'rest', steps: [['先坐著休息一下，等一下再量', 180]] },
  hands: { name: '放鬆雙手', icon: '✊', rounds: 3, steps: [['雙手輕輕握拳（手指可以先拿下來）', 5, 1], ['慢慢鬆開，讓手休息', 10, -1]] },
  stretch: { name: '坐著伸展', icon: '🙌', steps: [['雙手往上伸，慢慢拉長', 8, 1], ['往左邊彎一點點', 8], ['往右邊彎一點點', 8], ['放下來，動動肩膀', 6, -1]] },
  senses: { name: '五感練習', icon: '👀', steps: [['找找看，看得到哪 5 樣東西？', 0], ['摸摸看，4 樣東西是什麼感覺？', 0], ['聽聽看，有哪 3 種聲音？', 0], ['聞聞看，有哪 2 種味道？', 0], ['嘴巴裡，現在是什麼味道？', 0]] },
  walk: { name: '走一小圈', icon: '🚶', steps: [['可以先放下我，慢慢走一小圈', 0]] },
  water: { name: '喝口水', icon: '🥤', steps: [['慢慢喝幾口水', 0]] },
  talk: { name: '找人聊聊', icon: '💬', steps: [['想一個信任的人，傳一句話給對方也可以', 0]] },
  quiet: { name: '安靜陪伴', icon: '🌙', steps: [['我在這裡，安靜陪你', 0]] },
  happy: { name: '想開心的事', icon: '🌈', game: true, steps: [['閉上眼睛，想一件最近讓你開心的事', 10], ['那時候你在哪裡？身邊有誰？', 10], ['感受一下現在身體的感覺', 10]] },
  music: { name: '聽音樂', icon: '🎵', game: true, steps: [['播放一段你喜歡的音樂', 10], ['跟著節奏感受身體', 10], ['注意寶石顏色的變化', 10]] },
  math: { name: '心算挑戰', icon: '🧮', game: true, steps: [['從 100 開始，每次減 7：100、93…', 10], ['繼續往下算，不要停！', 10], ['快到了，加油！', 10]] },
};
export const planName = (k) => PLANS[k].name;

const ADVICE = {
  both: { title: '可能比較緊張，也可能剛活動過', say: '先停一下，一起呼吸好嗎？', pick: ['breath', 'shoulder', 'rest'] },
  gsr: { title: '可能有點緊繃，也可能是手指動到', say: '手指輕放，一起鬆鬆肩膀好嗎？', pick: ['shoulder', 'breath'] },
  bpm: { title: '心跳比剛才快，可能剛活動過，或有點急', say: '一起慢慢呼吸好嗎？', pick: ['breath', 'rest'] },
  some: { title: '有一點變化', say: '感覺一下腳踩著地面', pick: ['feet', 'breath'] },
  calm: { title: '看起來平穩', say: '想做點什麼，看看身體怎麼變化？', pick: ['happy', 'music', 'math'] },
};
const ASK = ['both', 'gsr', 'bpm'];           // 會主動跳出來的
// 自己選感受：和螢幕「陪我」（care.h 的 CARE_FEELS）相同
const FEELS = {
  緊張: ['一起鬆鬆肩膀，好嗎？', 'shoulder', 'breath', 'hands'],
  擔心: ['一起找找周圍的東西，好嗎？', 'senses', 'breath', 'feet'],
  害怕: ['感覺腳踩著地面，我在這裡', 'feet', 'senses', 'talk'],
  生氣: ['先停一下，晚點再回應', 'quiet', 'hands', 'walk'],
  難過: ['想抱一下，還是我陪你坐著？', 'hug', 'quiet', 'talk'],
  沒力氣: ['選一件小事就好', 'stretch', 'water', 'quiet'],
  好累: ['先休息一下吧', 'rest', 'water', 'quiet'],
  剛活動過: ['先休息，等一下再量', 'rest', 'water', 'quiet'],
  想慢下來: ['好，我們慢慢來', 'breath', 'shoulder', 'senses'],
  想動一動: ['好啊，一起動一動', 'stretch', 'walk', 'hands'],
  想有人陪: ['我在這裡', 'quiet', 'hug', 'talk'],
  興奮: ['想享受這一刻，還是慢下來？', 'joy', 'breath', 'quiet'],
  都還好: ['那就好，想做點什麼嗎？', 'joy', 'breath', 'stretch'],
  說不上來: ['沒關係，不用說清楚', 'quiet', 'breath', 'senses'],
};

const $ = (id) => document.getElementById(id);
const signed = (x, n) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(n)}`;

/**
 * @param {object} o { state 訊號, sound, breathMs() 呼吸四段毫秒, screen: { on(), send(m) }, phase(), go(phase), started(), done({ key, name, linked, result }) }
 */
export function mountExplore(o) {
  const { state, sound } = o, judge = new StateJudge();
  let run = null, shown = '', feel = '', asked = false, askedAt = -Infinity, poked = false, nudged = '';

  const button = (key, main) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn${main ? ' primary' : ''}`;
    b.dataset.scenario = key;
    b.textContent = `${PLANS[key].icon} ${PLANS[key].name}`;
    b.addEventListener('click', () => start(key));
    return b;
  };
  $('scenarios').append(...Object.keys(PLANS).filter((k) => PLANS[k].game).map((k) => button(k)));
  for (const name of Object.keys(FEELS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = name;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { feel = feel === name ? '' : name; render(); });
    $('feels').append(b);
  }

  // ---------- 建議 ----------
  // 為什麼這樣建議：只列數字
  function why() {
    const a = [];
    if (judge.dBpm !== null) a.push(`心率比基準 ${signed(judge.dBpm, 0)} 下`);
    else a.push('心率還沒讀到，先只看膚電');
    if (judge.dGsr !== null) a.push(`膚電差 ${signed(judge.dGsr, 2)} V`);
    return a.join('，');
  }
  function status() {
    if (!state.fingerOn()) return ['off', '手指還沒放上，先不判斷', '可以自己選感受，或直接選一個練習。'];
    if (state.settle > 0) return ['warm', '指套暖機中，先不判斷', '可以自己選感受，或直接選一個練習。'];
    if (!state.baseline) return ['base', '還沒建立基準，先不判斷', '建立基準後會自動給建議；現在也可以自己選。'];
    if (!judge.kind) return ['wait', '正在看你的變化…', '變化要持續約 12 秒才算，先放鬆就好。'];
    return [judge.kind, ADVICE[judge.kind].title, ADVICE[judge.kind].say];
  }
  function render() {
    const [key, title, text] = feel ? [`feel ${feel}`, `你選了「${feel}」`, FEELS[feel][0]] : status();
    $('adviceFrom').textContent = feel ? '依你選的感受' : '依即時感測';
    $('adviceWhy').textContent = !feel && ADVICE[key] ? why() : '';
    if (key === shown) return;                 // 建議沒變就不重畫按鈕，才不會按到一半消失
    shown = key;
    $('adviceTitle').textContent = title;
    $('adviceText').textContent = text;
    const picks = feel ? FEELS[feel].slice(1) : ADVICE[key]?.pick || ['breath', 'shoulder', 'feet'];
    $('advicePicks').replaceChildren(...picks.map((k, i) => button(k, i === 0 && (!!feel || !!ADVICE[key]))));
    document.querySelectorAll('#feels .chip').forEach((b) => { const on = b.textContent === feel; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
  }

  // ---------- 主動跳出 ----------
  function nudge(kind) {
    if (kind === nudged) return;
    nudged = kind;
    $('nudge').classList.toggle('hidden', !kind);
    if (!kind) return;
    const a = ADVICE[kind];
    $('nudgeTitle').textContent = a ? a.title : '你點了我好多下';
    $('nudgeText').textContent = a ? a.say : '現在感覺如何？選一個感受，我陪你做點什麼。';
    const more = document.createElement('button'), no = document.createElement('button');
    more.type = no.type = 'button';
    more.className = `btn${a ? '' : ' primary'}`; no.className = 'btn';
    more.textContent = a ? '看其他建議' : '選感受'; no.textContent = '先不用';
    more.addEventListener('click', () => { nudge(''); open(!a); });
    no.addEventListener('click', () => nudge(''));
    $('nudgePicks').replaceChildren(...(a ? [button(a.pick[0], true)] : []), more, no);
    $('nudge').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function open(feels) {
    o.go('exploration');
    if (feels) $('feelBox').open = true;
    $(feels ? 'feelBox' : 'advice').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function watch(now) {
    if (judge.kind === 'calm') asked = false;  // 這次變化過去了
    if (nudged && nudged !== 'poke' && !ASK.includes(judge.kind)) nudge('');
    if (run || (poked && now - poked > 60000)) poked = false;
    if (nudged === 'poke' && !poked) nudge('');
    if (run || asked || now - askedAt < GAP_MS || !ASK.includes(judge.kind)) return;
    asked = true; askedAt = now;
    if (!sound.screenPlays()) sound.sys('invite');   // 螢幕自己也會問，由它出聲
    if (o.phase() !== 'exploration') nudge(judge.kind);
  }

  // ---------- 進行 ----------
  function segments(key) {
    const p = PLANS[key];
    const one = key === 'breath'
      ? o.breathMs().map((ms, i) => ({ text: ['慢慢吸氣', '停住', '慢慢吐氣', '停住'][i], ms, move: [1, 0, -1, 0][i], tone: ['in', '', 'out', ''][i] })).filter((s) => s.ms)
      : p.steps.map(([text, sec, move = 0]) => ({ text, ms: sec * 1000, move }));
    return Array.from({ length: p.rounds || 1 }, () => one).flat();
  }
  const tell = (m) => o.screen.send({ cmd: 'health', ...m });   // cmd 要是第一欄，感測器板才會轉給螢幕

  function start(key) {
    const p = PLANS[key], now = performance.now(), old = run;
    if (old?.key === 'breath') sound.stop();
    run = { key, p, seg: segments(key), i: -1, at: now, held: null, bpm: [], gsr: [], before: { bpm: judge.bpm, d: judge.dGsr }, link: '', sent: 0, follow: !!p.screen, orb: 0.6 };
    run.total = run.seg.reduce((a, s) => a + s.ms, 0);
    if (p.game) { if (old?.link) tell({ care: 'stop' }); }
    else if (o.screen.on()) {
      run.what = p.screen || 'quiet';
      if (tell({ care: run.what, ...(p.rounds && p.screen === 'breath' ? { rounds: p.rounds } : {}) })) { run.link = 'wait'; run.sent = now; }
    }
    state.scenario = key;
    nudge('');
    o.go('exploration');
    $('runBox').classList.remove('hidden');
    $('exploreHome').classList.add('hidden');
    $('scenarioInfo').textContent = '';
    $('runName').textContent = `${p.icon} ${p.name}`;
    o.started();
    enter(0, now);
    paint(now);
    $('runBox').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function enter(i, at) {
    run.i = i; run.at = at;
    const s = run.seg[i];
    if (s.tone && !(run.link && sound.screenPlays())) sound.play(`sys.${s.tone}${s.ms}`);
    $('runNext').classList.toggle('hidden', !!s.ms);
    $('runNext').textContent = i === run.seg.length - 1 ? '完成' : '下一步';
    $('runPause').classList.toggle('hidden', !s.ms || run.key === 'rest');
  }
  function pause(on) {
    if (!run || on === (run.held !== null)) return;
    const now = performance.now();
    if (on) { run.held = now - run.at; if (run.key === 'breath') sound.stop(); } else { run.at = now - run.held; run.held = null; }
    paint(now);
  }
  function finish(done, note = '') {
    const r = run, mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    run = null;
    state.scenario = null;
    if (r.key === 'breath') sound.stop();
    $('runBox').classList.add('hidden');
    $('exploreHome').classList.remove('hidden');
    if (!done) { $('scenarioInfo').textContent = note || `「${r.p.name}」先停在這裡，沒關係。`; o.done({}); return; }
    feel = '';
    const a = r.before, change = [];
    if (a.bpm && judge.bpm) change.push(`心率 ${a.bpm.toFixed(0)} → ${judge.bpm.toFixed(0)} BPM`);
    if (a.d !== null && judge.dGsr !== null) change.push(`膚電離基準 ${Math.abs(a.d).toFixed(2)} → ${Math.abs(judge.dGsr).toFixed(2)} V`);
    $('scenarioInfo').textContent = `「${r.p.name}」完成！${change.length ? `${change.join('，')}。舒不舒服，你的感覺最準。` : ''}`;
    o.done({ key: r.key, name: r.p.name, linked: r.link === 'on',
      result: { bpm: mean(r.bpm), gsrMean: mean(r.gsr), gsrPeak: r.gsr.length ? r.gsr.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0) : null } });
  }
  // 沒有跟螢幕一起倒數的練習，做完要請螢幕收起來；一起倒數的，螢幕會自己做完並問感覺
  function end(done) {
    if (run.link && (!done || !run.follow)) tell({ care: 'stop' });
    finish(done);
  }
  function next(at) { if (run.i + 1 < run.seg.length) enter(run.i + 1, at); else end(true); }

  $('runStop').addEventListener('click', () => end(false));
  $('runNext').addEventListener('click', () => next(performance.now()));
  $('runPause').addEventListener('click', () => {
    const on = run.held === null;
    pause(on);
    if (run.link && run.follow) tell({ care: on ? 'pause' : 'resume' });
  });

  /** 螢幕回報做到哪了：{ evt: 'health', care, what } */
  function onScreen(e) {
    if (!run?.link) return;
    if (e.care === 'no') { run.link = ''; run.note = '螢幕正在忙，這次由網頁帶'; return; }
    if (e.what !== run.what) return;
    if (e.care === 'run') {
      if (run.link === 'wait') { run.link = 'on'; if (run.follow && run.i === 0 && run.held === null) run.at = performance.now(); }   // 從螢幕開始的那一刻一起倒數
      else if (run.follow) pause(false);
    } else if (run.link !== 'on') return;       // 上一個練習留下的回報
    else if (e.care === 'pause') { if (run.follow) pause(true); }
    else if (!run.follow) { run.link = ''; run.note = '螢幕先收起來了，網頁繼續陪你'; }
    else if (e.care === 'done') finish(true);
    else if (e.care === 'off') finish(false, `圓形螢幕上已經收起來了，「${run.p.name}」先停在這裡，沒關係。`);
  }

  function paint(now) {
    const s = run.seg[run.i], t = run.held ?? now - run.at, left = Math.max(1, Math.ceil((s.ms - t) / 1000));
    const past = run.seg.slice(0, run.i).reduce((a, x) => a + x.ms, 0);
    const k = run.total ? (past + Math.min(t, s.ms)) / run.total : run.i / run.seg.length;
    if (s.move) run.orb = s.move > 0 ? 0.6 + 0.4 * Math.min(1, t / s.ms) : 1 - 0.4 * Math.min(1, t / s.ms);
    $('runOrb').style.transform = `scale(${run.orb.toFixed(3)})`;
    $('runCount').textContent = run.held !== null ? '暫停' : s.ms ? left : run.p.icon;
    $('scenarioPrompt').textContent = s.text;
    $('scenarioBar').style.width = `${k * 100}%`;
    $('runPause').textContent = run.held !== null ? '繼續' : '暫停';
    $('runLink').textContent = run.link === 'on' ? (run.follow ? '圓形螢幕也在一起做' : '圓形螢幕安靜陪著你') : run.link ? '正在請圓形螢幕一起做…' : run.note || (run.p.game ? '' : '這次由網頁帶；圓形螢幕連上後會一起做');
  }

  // 一直戳牠：不猜心情，只問一句
  o.onPout(() => { if (!run && !nudged && o.phase() !== 'baseline') { poked = performance.now(); nudge('poke'); } });
  render();

  return {
    judge, onScreen,
    get key() { return run?.key || null; },
    get calm() { return !!run && !run.p.game; },
    get text() { return run ? (run.held !== null ? '先停在這裡，不急' : run.seg[run.i].text) : ''; },
    tick(now) {
      judge.tick(now, { ok: state.fingerOn() && !(state.settle > 0), bpm: state.bpm, gsr: state.gsrNow, baseline: state.baseline });
      watch(now);
      if (!run) { render(); return; }
      if (state.fingerOn()) {
        if (state.bpm) run.bpm.push(state.bpm);
        const d = state.gsrDelta();
        if (d !== null) run.gsr.push(d);
      }
      if (run.link === 'wait' && now - run.sent > LINK_MS) { run.link = ''; run.note = '螢幕沒有回應（程式要 2.4 版以上），這次由網頁帶'; }
      while (run && run.held === null && run.seg[run.i].ms && now - run.at >= run.seg[run.i].ms) next(run.at + run.seg[run.i].ms);   // 分頁在背景時會一次補上
      if (run) paint(now);
    },
  };
}
