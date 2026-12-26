// ===== 「手指套好、放好」判斷 =====
// 兩個條件都成立才算戴好：
//   1. GSR 指套套好：GSR_OUT 比「沒戴時」低 GSR_WORN_DROP 以上（皮膚導電會把電壓拉低）
//   2. PPG 手指放好：連續 WEAR_BEATS 個心跳間隔都合理而且規律（雜訊觸發的脈衝不規律，不算）
// 只有純計算、不碰硬體，方便在電腦上測試（firmware/tests/wear_detect）
#pragma once
#include <stdint.h>
#include "config.h"

// 回饋狀態：等手指放好（彩色燈、不震動）→ 歡迎（震兩下＋彩色）→ 心跳回饋
// 放在標頭檔，Arduino 自動產生的函式宣告才認得這個型別
enum FeedbackState { FB_IDLE, FB_WELCOME, FB_ACTIVE };

class WearDetector {
 public:
  // 每次取樣呼叫一次；gsr 是平滑後的 GSR_OUT（V）
  void onGsr(float gsr) {
    if (gsr > openV_) openV_ = gsr;   // 沒戴時電壓最高，開機後自動記住
    float ref = GSR_OPEN_V > 0 ? GSR_OPEN_V : openV_;
    float drop = ref - gsr;
    // 遲滯：戴上要降超過門檻，拿下要回到門檻的一半以內，避免在邊界反覆跳
    if (gsrOn_) gsrOn_ = drop > GSR_WORN_DROP * 0.5f;
    else gsrOn_ = drop >= GSR_WORN_DROP;
  }

  // 每次偵測到心跳脈衝呼叫一次
  void onBeat(uint32_t t) {
    uint32_t dt = t - lastBeat_;
    bool first = !hasBeat_;
    hasBeat_ = true;
    lastBeat_ = t;
    if (first || dt < WEAR_IBI_MIN_MS || dt > WEAR_IBI_MAX_MS) { n_ = 0; return; }
    // 間隔要和前面幾個差不多，否則從這一個重新數
    uint32_t lo = dt, hi = dt;
    for (uint8_t i = 0; i < n_; i++) {
      if (ibi_[i] < lo) lo = ibi_[i];
      if (ibi_[i] > hi) hi = ibi_[i];
    }
    if (hi > lo * WEAR_IBI_RATIO) n_ = 0;
    if (n_ == WEAR_BEATS) {
      for (uint8_t i = 1; i < n_; i++) ibi_[i - 1] = ibi_[i];
      n_--;
    }
    ibi_[n_++] = dt;
    if (n_ == WEAR_BEATS) ppgOn_ = true;
    if (n_ >= 2) lastGood_ = t;   // 已經放好後，漏掉一兩拍不會馬上當成手指離開
  }

  // 太久沒有規律心跳 → 手指離開
  void update(uint32_t now) {
    if (ppgOn_ && (int32_t)(now - lastGood_) > WEAR_LOST_MS) { ppgOn_ = false; n_ = 0; }
  }

  bool gsrOn() const { return gsrOn_; }
  bool ppgOn() const { return ppgOn_; }
  bool worn() const { return gsrOn_ && ppgOn_; }
  float openV() const { return GSR_OPEN_V > 0 ? GSR_OPEN_V : openV_; }

 private:
  float openV_ = -1;
  bool gsrOn_ = false, ppgOn_ = false, hasBeat_ = false;
  uint32_t lastBeat_ = 0, lastGood_ = 0;
  uint32_t ibi_[WEAR_BEATS] = {0};
  uint8_t n_ = 0;
};
