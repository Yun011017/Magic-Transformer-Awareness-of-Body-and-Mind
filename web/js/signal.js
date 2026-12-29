// 訊號分析：心跳偵測、BPM、個人基準（Baseline）與 GSR 變化分級
// 所有判斷都是「相對於個人基準的變化程度」，不判定情緒。

export const CONFIG = {
  refractoryMs: 300,        // 兩次心跳最短間隔（約 200 BPM 上限）
  noBeatTimeoutMs: 3000,    // 超過這段時間沒有心跳，就視為手指離開
  boardHoldMs: 30000,       // 用板子的心率時，漏拍最多容許多久（和韌體 HR_HOLD_WORN_MS 相同）
  bpmWindow: 5,             // 以最近 5 個間隔的中位數計算 BPM
  baselineMs: 10000,        // 建立基準的時間
  // GSR 與基準的電壓差分級（V）：實際感測器緊張時約變動 0.1 V
  gsrLevels: [0.04, 0.10],
};

export const LEVEL_TEXT = ['平穩', '有變化', '變化明顯'];

export class SignalState {
  constructor() {
    this.ppg = [];          // [{t, v, pulse, beat}]，最近 6 秒
    this.gsr = [];          // [{t, v}]，最近 60 秒
    this.history = [];      // 每秒一筆：{t, bpm, gsr, level, scenario}
    this.beats = [];        // 心跳時間戳
    this.lastPulse = 0;
    this.lastBeatAt = 0;
    this.bpm = null;
    this.gsrNow = null;
    this.settle = 0;        // 剛開機時，指套電壓還要幾秒才穩定（0 = 已穩定）
    this.baseline = null;   // {bpm, gsr}
    this.collecting = null; // 建立基準中：{start, bpm:[], gsr:[]}
    this.board = null;      // 感測器板的判斷 {worn, base, gsr, level, hb}；有的話就照它的，不自己算
    this.boardDone = false; // 板子剛完成基準，等畫面處理
    this.scenario = null;
    this.listeners = { beat: [] };
    this.lastHistoryAt = 0;
    this.startedAt = performance.now();
  }

  on(evt, fn) { this.listeners[evt].push(fn); }

  push(f) {
    const t = f.t;
    // --- 心跳偵測：使用 LM393 比較器的數位脈衝（上升緣） ---
    // ESP32 以中斷計數心跳並傳 beats；有 beats 就用計數變化判斷，不會因為傳輸頻率漏掉短脈衝
    let isBeat;
    const hb = f.board?.hb;
    if (hb !== undefined) {
      isBeat = this.board?.hb !== undefined && hb !== this.board.hb;   // 和馬達、燈環同一拍
    } else if (f.beats !== undefined) {
      isBeat = this.lastBeats !== undefined && f.beats !== this.lastBeats;
      this.lastBeats = f.beats;
    } else {
      isBeat = f.pulse && !this.lastPulse && t - this.lastBeatAt > CONFIG.refractoryMs;
    }
    if (isBeat) {
      if (this.lastBeatAt) this.beats.push(t - this.lastBeatAt);
      if (this.beats.length > CONFIG.bpmWindow) this.beats.shift();
      this.lastBeatAt = t;
      if (f.bpm === undefined && this.beats.length >= 2) {
        const sorted = [...this.beats].sort((a, b) => a - b);
        this.bpm = 60000 / sorted[Math.floor(sorted.length / 2)];
      }
      this.listeners.beat.forEach((fn) => fn(this));
    }
    this.lastPulse = f.pulse;
    if (this.lastBeatAt && t - this.lastBeatAt > CONFIG.noBeatTimeoutMs) {
      if (f.bpm === undefined) this.bpm = null;
      this.beats = [];
    }
    // 感測器板有傳心率就直接用（板子已濾掉雜訊和漏拍），手機和圓形螢幕才會是同一個數字；0 = 還沒有可靠的數字
    this.boardBpm = f.bpm !== undefined;
    if (this.boardBpm) this.bpm = f.bpm > 0 ? f.bpm : null;

    this.settle = f.settle || 0;

    // --- 緩衝區 ---
    this.ppg.push({ t, v: f.ppg, pulse: f.pulse, beat: isBeat });
    while (this.ppg.length && t - this.ppg[0].t > 6000) this.ppg.shift();
    this.gsrNow = this.gsrNow === null ? f.gsr : this.gsrNow * 0.9 + f.gsr * 0.1;
    this.gsr.push({ t, v: this.gsrNow });
    while (this.gsr.length && t - this.gsr[0].t > 60000) this.gsr.shift();

    // --- 建立基準 ---
    this.readBoard(f.board);
    if (this.collecting) {
      if (this.bpm) this.collecting.bpm.push(this.bpm);
      this.collecting.gsr.push(this.gsrNow);
    }

    // --- 每秒記錄一筆歷程 ---
    if (t - this.lastHistoryAt >= 1000) {
      this.lastHistoryAt = t;
      this.history.push({
        t: (t - this.startedAt) / 1000,
        bpm: this.bpm,
        gsr: this.gsrNow,
        level: this.level(),
        scenario: this.scenario,
      });
    }
  }

  // base：0 沒有、1 等穩定、2 正在記錄、3 完成
  readBoard(b) {
    const was = this.board;
    this.board = b || null;
    if (!b) return;
    if (b.base === 2 && was?.base !== 2) this.startBaseline();
    if (b.base === 3 && this.collecting) this.boardDone = true;
    else if (b.base === 3 && !this.boardDone && this.baseline?.gsr !== b.gsr) this.baseline = { bpm: this.bpm, gsr: b.gsr };   // 打開網頁前就建立好了
    if (b.base < 2) { this.collecting = null; this.boardDone = false; }
    if (b.base < 3) this.baseline = null;
  }

  startBaseline() {
    this.collecting = { start: performance.now(), bpm: [], gsr: [] };
  }

  baselineProgress() {
    if (!this.collecting) return this.baseline ? 1 : 0;
    return Math.min(1, (performance.now() - this.collecting.start) / CONFIG.baselineMs);
  }

  // 回傳 true 表示基準剛建立完成
  updateBaseline() {
    if (!this.collecting || (this.board ? !this.boardDone : this.baselineProgress() < 1)) return false;
    const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    this.baseline = { bpm: mean(this.collecting.bpm), gsr: this.board ? this.board.gsr : mean(this.collecting.gsr) };
    this.boardDone = false;
    this.collecting = null;
    return true;
  }

  fingerOn() {
    if (this.board) return this.board.worn;
    if (!this.lastBeatAt) return false;
    // 板子還有可靠的心率，就算漏幾拍也當作手指還在
    const timeout = this.boardBpm && this.bpm ? CONFIG.boardHoldMs : CONFIG.noBeatTimeoutMs;
    return performance.now() - this.lastBeatAt < timeout;
  }

  gsrDelta() {
    if (!this.baseline || this.gsrNow === null) return null;
    return this.gsrNow - this.baseline.gsr;   // 與基準的電壓差（V）
  }

  // 0：平穩、1：有變化、2：變化明顯
  level() {
    const d = this.gsrDelta();
    if (d === null) return 0;
    if (this.board) return this.board.level;
    const a = Math.abs(d);
    if (a >= CONFIG.gsrLevels[1]) return 2;
    if (a >= CONFIG.gsrLevels[0]) return 1;
    return 0;
  }

  // 0 ~ 1 的連續強度，給 3D 動畫使用
  intensity() {
    const d = this.gsrDelta();
    if (d === null) return 0;
    return Math.max(0, Math.min(1, Math.abs(d) / (CONFIG.gsrLevels[1] * 1.3)));
  }
}
