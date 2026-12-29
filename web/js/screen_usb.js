// 用 USB 線直接同步到圓形螢幕（Web Serial，Chrome／Edge）
// 不用 Wi-Fi，也能從公開網址（https）或 localhost 使用。
// 螢幕收到 {"cmd":"settings",...}\n 後套用，回一行 {"cmd":"settingsAck","rev":N}

export const usbSupported = () => typeof navigator !== 'undefined' && 'serial' in navigator;

export class ScreenUsbLink {
  constructor() {
    this.port = null;
    this.reader = null;
    this.waiters = [];   // {test, resolve}
    this.onLine = null;
    this.onClose = null;
    this.info = null;    // 螢幕回報的 hello（fw、settingsRev…）；確認是圓形螢幕之後才有
    this.opening = null; // 正在選序列埠或等螢幕回應
  }

  // 序列埠開著，而且已經確認對方是圓形螢幕
  get connected() { return !!this.port?.writable && !!this.info; }

  // 跳出序列埠選擇視窗（必須在按鈕點擊時呼叫），打開後確認對方是圓形螢幕
  open() {
    if (this.connected) return Promise.resolve();
    this.opening ||= this.openPort().finally(() => { this.opening = null; });
    return this.opening;
  }

  async openPort() {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    this.port = port;
    navigator.serial.addEventListener('disconnect', (e) => { if (e.target === port) this.close(); });
    this.readLoop();
    // 打開序列埠時板子可能會重開機，所以多問幾次
    const hello = this.wait((o) => o.cmd === 'hello' && o.device === 'amoled', 6000);
    const ask = setInterval(() => this.write({ cmd: 'getScreen' }).catch(() => {}), 500);
    this.write({ cmd: 'getScreen' }).catch(() => {});
    try {
      this.info = await hello;
    } catch {
      await this.close();
      throw new Error('not-screen');
    } finally {
      clearInterval(ask);
    }
  }

  async readLoop() {
    const decoder = new TextDecoderStream();
    this.port.readable.pipeTo(decoder.writable).catch(() => {});
    this.reader = decoder.readable.getReader();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith('{')) continue;
          let o;
          try { o = JSON.parse(line); } catch { continue; }
          this.onLine?.(o);
          this.waiters = this.waiters.filter((w) => (w.test(o) ? (w.resolve(o), false) : true));
        }
      }
    } catch {}
    this.close();
  }

  // 一次只送一筆（排隊），避免兩筆訊息交錯
  write(obj) {
    const job = (this.queue || Promise.resolve()).then(() => this.writeNow(obj));
    this.queue = job.catch(() => {});
    return job;
  }

  async writeNow(obj) {
    if (!this.port?.writable) throw new Error('closed');
    // 前面也換行：上一筆如果掉了結尾，才不會和這一筆黏在一起
    const data = new TextEncoder().encode('\n' + JSON.stringify(obj) + '\n');
    const w = this.port.writable.getWriter();
    try {
      // 分段送，避免螢幕在畫圖時收不及
      for (let i = 0; i < data.length; i += 512) {
        await w.write(data.slice(i, i + 512));
        // 分頁在背景時，瀏覽器會把計時器拖慢到一秒一次，就不停頓了（一筆小於螢幕的 2048 位元組緩衝區）
        if (!document.hidden) await new Promise((r) => setTimeout(r, 1));
      }
    } finally {
      w.releaseLock();
    }
  }

  wait(test, ms) {
    return new Promise((resolve, reject) => {
      const w = { test, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error('timeout'));
      }, ms);
    });
  }

  // 送出設定並等螢幕回覆；成功回傳 true
  async sendSettings(msg, ms = 4000) {
    const ack = this.wait((o) => o.cmd === 'settingsAck' && o.rev === msg.rev, ms);
    await this.write(msg);
    await ack;
    return true;
  }

  async close() {
    const port = this.port;
    if (!port) return;
    this.port = null;
    this.info = null;
    try { await this.reader?.cancel(); } catch {}
    try { await port.close(); } catch {}
    this.onClose?.();
  }
}
