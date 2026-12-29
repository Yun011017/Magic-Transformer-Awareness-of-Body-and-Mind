// ===== 每 10 秒記一筆脈搏和計時的狀況 =====
// 漏拍時分辨原因用，手機開 http://192.168.4.1/api/log 就能看，斷電或重開會清掉：
//   samples 明顯少於 10000 → 讀脈衝的工作被拖住（計時或程式問題）
//   samples 正常、beats 很少 → 比較器沒有輸出脈衝（手指位置、壓力或訊號太小）
//   edges 比 beats 多很多、shorts 多 → 訊號有雜訊（手在動、供電或燈環干擾）
// 手機或螢幕收不到資料時：
//   sent 約 250 → 主迴圈有照常送；drop 是有裝置的佇列滿了、少送的次數，scrFull 是其中圓形螢幕滿的次數
//   staOff > 0 → Wi-Fi 本身斷線，staWhy 是原因代碼；只有 wsOff > 0 → Wi-Fi 還在，連線被關掉
//   rssi 是訊號最弱的裝置（dBm），低於 -75 就偏弱；和 timer 同時發生 → 可能是計時跳動造成的
//   beats 正常、ibiMin 和 ibiMax 接近，bpm 卻是 0 → 心率算法的問題
// 只有純計算、不碰硬體，方便在電腦上測試（firmware/tests/signal_log）
#pragma once
#include <stdint.h>
#include <stdio.h>

#define LOG_ROW_MS 10000
#define LOG_ROWS 120        // 最近 20 分鐘

// 開機後的累計次數，除了最後四個是當下的值
struct NetCount {
  uint32_t sent, drop, scrFull, wsOn, wsOff, staOn, staOff;
  uint8_t staWhy, stations;
  int8_t rssi;
  uint32_t heapKb;
};

struct LogRow {
  uint32_t t;                              // 開機後幾秒
  uint16_t samples, high, edges, beats;    // 讀了幾次腳位、其中幾次是高電位、原始上升緣、算成脈衝的次數
  uint16_t shorts, ibiMin, ibiMax;         // 間隔短於心跳下限的次數、最短和最長間隔（ms，0 = 沒有）
  uint16_t loopGap;                        // 主迴圈兩次取樣最久隔多久（ms）
  uint16_t os, timer, stall;               // 這段時間計時跳動的次數：FreeRTOS、millis、中斷停住
  float bpm, gsr;
  uint8_t worn, usb, clients;
  NetCount net;                            // 次數是這段時間的
};

class SignalLog {
 public:
  // 讀脈衝的工作每次呼叫（只有它會寫這三個數字）
  void sample(bool level) {
    samples_ = samples_ + 1;
    if (level) high_ = high_ + 1;
    if (level && !last_) edges_ = edges_ + 1;
    last_ = level;
  }

  // 以下由主迴圈呼叫
  void onBeat(uint32_t t, uint32_t minIbi) {
    cur_.beats++;
    uint32_t ibi = t - beatT_;
    if (hasBeat_ && ibi < 60000) {
      if (ibi < minIbi) cur_.shorts++;
      if (!cur_.ibiMin || ibi < cur_.ibiMin) cur_.ibiMin = ibi;
      if (ibi > cur_.ibiMax) cur_.ibiMax = ibi;
    }
    beatT_ = t;
    hasBeat_ = true;
  }

  // os、timer、stall 是開機後的累計次數。時間到了就存一筆
  void update(uint32_t now, uint32_t elapsed, uint32_t os, uint32_t timer, uint32_t stall,
              float bpm, float gsr, bool worn, bool usb, uint8_t clients, const NetCount& net) {
    if (elapsed > cur_.loopGap) cur_.loopGap = elapsed < 65535 ? elapsed : 65535;
    if (!started_) { started_ = true; since_ = now; mark(os, timer, stall, net); return; }
    if ((int32_t)(now - since_) < LOG_ROW_MS) return;
    since_ = now;
    uint32_t s = samples_, h = high_, e = edges_;
    cur_.t = now / 1000;
    cur_.samples = s - samples0_; cur_.high = h - high0_; cur_.edges = e - edges0_;
    cur_.os = os - os0_; cur_.timer = timer - timer0_; cur_.stall = stall - stall0_;
    cur_.bpm = bpm; cur_.gsr = gsr;
    cur_.worn = worn; cur_.usb = usb; cur_.clients = clients;
    cur_.net = net;
    cur_.net.sent -= net0_.sent; cur_.net.drop -= net0_.drop; cur_.net.scrFull -= net0_.scrFull;
    cur_.net.wsOn -= net0_.wsOn; cur_.net.wsOff -= net0_.wsOff;
    cur_.net.staOn -= net0_.staOn; cur_.net.staOff -= net0_.staOff;
    rows_[total_ % LOG_ROWS] = cur_;
    total_ = total_ + 1;
    mark(os, timer, stall, net);
    cur_ = LogRow();
  }

  uint32_t count() const { return total_ < LOG_ROWS ? total_ : LOG_ROWS; }
  const LogRow& row(uint32_t i) const { return rows_[(total_ - count() + i) % LOG_ROWS]; }   // 0 = 最舊

  static const char* header() {
    return "t,bpm,gsr,worn,beats,ibiMin,ibiMax,shorts,edges,high,samples,loopGap,os,timer,stall,usb,clients,sent,drop,scrFull,wsOn,wsOff,staOn,staOff,staWhy,stations,rssi,heapKb\n";
  }
  static int print(char* buf, size_t n, const LogRow& r) {
    return snprintf(buf, n, "%lu,%.1f,%.3f,%u,%u,%u,%u,%u,%u,%u,%u,%u,%u,%u,%u,%u,%u,%lu,%lu,%lu,%lu,%lu,%lu,%lu,%u,%u,%d,%lu\n", (unsigned long)r.t, r.bpm, r.gsr, r.worn,
                    r.beats, r.ibiMin, r.ibiMax, r.shorts, r.edges, r.high, r.samples, r.loopGap, r.os, r.timer, r.stall, r.usb, r.clients,
                    (unsigned long)r.net.sent, (unsigned long)r.net.drop, (unsigned long)r.net.scrFull, (unsigned long)r.net.wsOn,
                    (unsigned long)r.net.wsOff, (unsigned long)r.net.staOn, (unsigned long)r.net.staOff, r.net.staWhy, r.net.stations,
                    r.net.rssi, (unsigned long)r.net.heapKb);
  }

 private:
  void mark(uint32_t os, uint32_t timer, uint32_t stall, const NetCount& net) {
    net0_ = net;
    samples0_ = samples_; high0_ = high_; edges0_ = edges_;
    os0_ = os; timer0_ = timer; stall0_ = stall;
  }

  volatile uint32_t samples_ = 0, high_ = 0, edges_ = 0;
  bool last_ = false;
  uint32_t samples0_ = 0, high0_ = 0, edges0_ = 0, os0_ = 0, timer0_ = 0, stall0_ = 0;
  NetCount net0_ = NetCount();
  uint32_t since_ = 0, beatT_ = 0;
  bool started_ = false, hasBeat_ = false;
  LogRow cur_ = LogRow();
  LogRow rows_[LOG_ROWS];
  volatile uint32_t total_ = 0;
};
