// ===== 建立基準的流程：整台裝置只有這一份 =====
// 戴好 → 等心率和指套電壓穩定 → 記錄 GSR_BASELINE_MS 的平均 → 完成
// 燈環、馬達、圓形螢幕、網頁都用這裡的結果，才不會各算各的
// 重新戴上（可能換了人）會重新建立；短暫斷線不影響，因為基準記在這裡
// 只有純計算、不碰硬體，方便在電腦上測試（firmware/tests/baseline_flow）
#pragma once
#include <math.h>
#include <stdint.h>
#include "config.h"

enum BaselineState { BASE_NONE, BASE_WAIT, BASE_COLLECT, BASE_DONE };   // 數字會傳給螢幕和網頁，不要改順序

class BaselineFlow {
 public:
  // 每次取樣呼叫；bpm 0 = 還沒有可靠的心率。回傳狀態有沒有改變
  bool update(uint32_t now, bool worn, bool cold, float bpm, float gsr) {
    BaselineState was = state_;
    if (worn && !worn_) { state_ = BASE_WAIT; begin(now, gsr); }
    if (!worn && worn_ && state_ != BASE_DONE) state_ = BASE_NONE;   // 還沒完成就拿下來：取消
    worn_ = worn;
    if (manual_ && !cold) { manual_ = false; collect(now); }         // 使用者自己按的：不用等穩定
    if (state_ == BASE_WAIT) {
      if (cold) begin(now, gsr);                                     // 指套電壓還在升，穩定後才開始算
      if (bpm <= 0 || fabsf(gsr - from_) > BASE_STEADY_V) { steadyAt_ = now; from_ = gsr; }
      if (now - steadyAt_ >= BASE_STEADY_MS || now - waitAt_ >= BASE_WAIT_MAX_MS) collect(now);
    }
    if (state_ == BASE_COLLECT) {
      sum_ += gsr;
      n_++;
      if (now - startAt_ >= GSR_BASELINE_MS) { value_ = sum_ / n_; state_ = BASE_DONE; }
    }
    return state_ != was;
  }

  void request() { manual_ = true; }   // 網頁、螢幕要求重新建立；暖機中就等穩定後再開始
  void restore(float value, bool worn) { worn_ = worn; if (value >= 0) { value_ = value; state_ = BASE_DONE; } }

  BaselineState state() const { return state_; }
  float value() const { return state_ == BASE_DONE ? value_ : -1; }   // V，-1 = 還沒有基準
  int progress(uint32_t now) const {
    if (state_ != BASE_COLLECT) return state_ == BASE_DONE ? 100 : 0;
    uint32_t p = (now - startAt_) * 100 / GSR_BASELINE_MS;
    return p < 100 ? p : 100;
  }

 private:
  void begin(uint32_t now, float gsr) { waitAt_ = steadyAt_ = now; from_ = gsr; }
  void collect(uint32_t now) { state_ = BASE_COLLECT; startAt_ = now; sum_ = 0; n_ = 0; }

  BaselineState state_ = BASE_NONE;
  bool worn_ = false;
  volatile bool manual_ = false;   // WebSocket 的工作會寫
  uint32_t waitAt_ = 0, steadyAt_ = 0, startAt_ = 0, n_ = 0;
  float from_ = 0, value_ = -1;
  double sum_ = 0;
};
