// 訊號來源：模擬、WebSocket（ESP32 Wi-Fi）、Web Serial（ESP32 USB）
// 每個來源都把資料整理成同一種格式後呼叫 onFrame(frame)：
//   { t: 毫秒, ppg: PPG_ADC 電壓 (mV), gsr: GSR_OUT 電壓 (V), pulse: 0 或 1 }
//
// 電壓換算依照 STEP 10 的 ADC 分壓電路：
//   GSR_ADC = 0.5 × GSR_OUT  →  GSR_OUT = 2 × GSR_ADC
//   PPG_ADC ≈ 0.43 × PPG_AMP（含 33 kΩ 低通電阻），網頁直接使用 ADC 端的 mV 畫波形

export const GSR_DIVIDER = 2.0;

class BaseSource {
  constructor(onFrame, onStatus) {
    this.onFrame = onFrame;
    this.onStatus = onStatus || (() => {});
  }
  start() {}
  stop() {}
}

// ---------- 模擬來源 ----------
// 模擬 ADALM2000 的 W1（PPG 正弦波）與 W2（GSR 直流電壓），
// 並套用和實體電路相同的特性：
//   PPG_ADC 平均約 430 mV、峰對峰約 420 mV（STEP 10 實測）
//   GSR 經 RC 低通 τ = 1 s（STEP 9：100 kΩ × 10 µF）
//   LM393 比較器門檻略高於波形中心（STEP 10 實測 duty 約 18%）
export class SimSource extends BaseSource {
  constructor(onFrame, onStatus) {
    super(onFrame, onStatus);
    this.freq = 1.2;          // W1 頻率 (Hz)
    this.w2 = 0.5;            // W2 電壓 (V)
    this.realistic = false;   // 擬真 PPG 波形
    this.finger = true;       // 是否放上手指
    this.gsrState = 0.5;
    this.phase = 0;
    this.timer = null;
  }

  start() {
    const dt = 20; // 50 Hz，和韌體取樣頻率相同
    let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      const s = (now - last) / 1000;
      last = now;
      this.phase = (this.phase + this.freq * s) % 1;

      // RC 低通：dV/dt = (Vin − Vout) / τ
      const tau = 1.0;
      this.gsrState += (this.w2 - this.gsrState) * (1 - Math.exp(-s / tau));

      let ppg, pulse;
      if (!this.finger) {
        ppg = 430 + (Math.random() - 0.5) * 6;
        pulse = 0;
      } else {
        const wave = this.realistic ? realisticPpg(this.phase) : Math.sin(2 * Math.PI * this.phase);
        ppg = 430 + 211 * wave + (Math.random() - 0.5) * 8;
        pulse = wave > 0.8 ? 1 : 0;
      }
      const gsr = this.gsrState + (Math.random() - 0.5) * 0.004;
      this.onFrame({ t: now, ppg, gsr, pulse });
    }, dt);
    this.onStatus('on', '模擬中');
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.onStatus('off', '未連線');
  }
}

// 擬真 PPG：收縮期主波 + 重搏切跡後的次波，輸出範圍約 −1 ~ 1
function realisticPpg(p) {
  const g = (x, mu, sigma) => Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma));
  const v = 1.0 * g(p, 0.18, 0.07) + 0.45 * g(p, 0.45, 0.09) - 0.08 * g(p, 0.33, 0.03);
  return v * 2.1 - 0.75;
}

// ---------- 共用：解析 ESP32 傳來的一行資料 ----------
// 支援兩種格式：
//   1. JSON：{"t":123,"ppg":420.5,"gsr":0.98,"pulse":1,"bpm":72.1,"beats":15}（ESP32 WebSocket）
//   2. Serial Plotter：PPG:420.5\tGSR:490\tPULSE:1000\tBPM:72.1（STEP 10 的格式，GSR 為 ADC mV）
export function parseLine(line) {
  line = line.trim();
  if (!line) return null;
  if (line.startsWith('{')) {
    try {
      const o = JSON.parse(line);
      if (typeof o.ppg !== 'number') return null;
      return {
        t: performance.now(),
        ppg: o.ppg,
        gsr: o.gsr,
        pulse: o.pulse ? 1 : 0,
        bpm: typeof o.bpm === 'number' ? o.bpm : undefined,
        beats: typeof o.beats === 'number' ? o.beats : undefined,
        settle: typeof o.settle === 'number' ? o.settle : 0,   // 剛開機，指套還要幾秒才穩定
        ...(o.worn === undefined ? {} : { board: { worn: !!o.worn, base: o.base, gsr: o.bv, level: o.level, hb: o.hb } }),   // 感測器板的判斷，舊韌體沒有
      };
    } catch { return null; }
  }
  const kv = {};
  for (const part of line.split(/[\t ,]+/)) {
    const [k, v] = part.split(':');
    if (k && v !== undefined && !isNaN(parseFloat(v))) kv[k.toUpperCase()] = parseFloat(v);
  }
  if (kv.PPG === undefined || kv.GSR === undefined) return null;
  return {
    t: performance.now(),
    ppg: kv.PPG,
    gsr: (kv.GSR / 1000) * GSR_DIVIDER,
    pulse: (kv.PULSE || 0) > 500 ? 1 : 0,
    bpm: kv.BPM,
    settle: kv.SETTLE || 0,
    ...(kv.WORN === undefined ? {} : { board: { worn: !!kv.WORN, base: kv.BASE, gsr: kv.BV, level: kv.LEVEL, hb: kv.HB } }),
  };
}

// ---------- WebSocket 來源 ----------
export class WsSource extends BaseSource {
  constructor(onFrame, onStatus, host) {
    super(onFrame, onStatus);
    this.host = host;
    this.ws = null;
    this.closedByUser = false;
    this.onEvent = null;   // 感測器板的狀態訊息 {"evt":...}（螢幕在線、設定已存…）
  }

  get connected() { return !!this.ws && this.ws.readyState === 1; }

  start() {
    this.closedByUser = false;
    this.connect();
  }

  connect() {
    const url = `ws://${this.host}/ws`;
    this.onStatus('off', `連線中 ${this.host}…`);
    try {
      this.ws = new WebSocket(url);
    } catch (e) {
      this.onStatus('err', '網址錯誤');
      return;
    }
    this.ws.onopen = () => {
      this.onStatus('on', `Wi-Fi 已連線`);
      this.send({ cmd: 'getScreen' });   // 問一下圓形螢幕在不在線
    };
    this.ws.onmessage = (ev) => {
      for (const line of String(ev.data).split('\n')) {
        if (line.startsWith('{"evt"')) {
          try { this.onEvent?.(JSON.parse(line)); } catch {}
          continue;
        }
        const f = parseLine(line);
        if (f) this.onFrame(f);
      }
    };
    this.ws.onerror = () => this.onStatus('err', '連線失敗');
    this.ws.onclose = () => {
      if (this.closedByUser) return;
      this.onStatus('err', '已斷線，3 秒後重試');
      this.onEvent?.({ evt: 'closed' });
      setTimeout(() => !this.closedByUser && this.connect(), 3000);
    };
  }

  send(obj) {
    if (!this.connected) return false;
    this.ws.send(JSON.stringify(obj));
    return true;
  }

  stop() {
    this.closedByUser = true;
    if (this.ws) this.ws.close();
    this.onStatus('off', '未連線');
  }
}

// ---------- Web Serial 來源（Chrome / Edge，需 https 或 localhost） ----------
export class SerialSource extends BaseSource {
  async start() {
    if (!('serial' in navigator)) {
      this.onStatus('err', '此瀏覽器不支援 Web Serial');
      alertOnce('Web Serial 只能在 Chrome 或 Edge 使用，且網頁需透過 https 或 localhost 開啟。');
      return;
    }
    try {
      this.port = await navigator.serial.requestPort();
      await this.port.open({ baudRate: 115200 });
    } catch (e) {
      this.onStatus('err', '未選擇序列埠');
      return;
    }
    this.onStatus('on', 'USB 已連線');
    this.reading = true;
    const decoder = new TextDecoderStream();
    this.port.readable.pipeTo(decoder.writable).catch(() => {});
    this.reader = decoder.readable.getReader();
    let buf = '';
    try {
      while (this.reading) {
        const { value, done } = await this.reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const f = parseLine(buf.slice(0, i));
          buf = buf.slice(i + 1);
          if (f) this.onFrame(f);
        }
      }
    } catch (e) {
      this.onStatus('err', 'USB 讀取中斷');
    }
  }

  // 感測器板的序列埠只認得單一字母的指令：b = 重新建立基準
  send(obj) {
    if (obj.cmd !== 'baseline' || !this.port?.writable) return false;
    const w = this.port.writable.getWriter();
    w.write(new TextEncoder().encode('\nb\n')).catch(() => {});
    w.releaseLock();
    return true;
  }

  async stop() {
    this.reading = false;
    try { await this.reader?.cancel(); } catch {}
    try { await this.port?.close(); } catch {}
    this.onStatus('off', '未連線');
  }
}

let alerted = false;
function alertOnce(msg) {
  if (alerted) return;
  alerted = true;
  console.warn(msg);
  const b = document.getElementById('petBubble');
  if (b) b.textContent = msg;
}
