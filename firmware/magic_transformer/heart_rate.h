// ===== 心率顯示值 =====
// 比較器會漏拍、也會被雜訊多觸發，直接用相鄰脈衝換算會跳出 40、170 這種怪數字。
// 這裡看最近 HR_WINDOW_MS 的脈衝，找出大多數間隔都符合的心跳週期（漏拍 = 週期的 2、3 倍），
// 找得到才更新，找不到就先保留上一個數字一段時間，之後才歸零（畫面顯示 --）。
// 只有純計算、不碰硬體，方便在電腦上測試（firmware/tests/wear_detect）
#pragma once
#include <math.h>
#include <stdint.h>
#include "config.h"

class HeartRate {
 public:
  // 每次偵測到心跳脈衝呼叫一次
  void onBeat(uint32_t t) {
    if (n_ == MAX_BEATS) drop(1);
    beats_[n_++] = t;
    uint8_t old = 0;
    while (t - beats_[old] > HR_WINDOW_MS) old++;
    if (old) drop(old);
    float est = estimate();
    if (est > 0) accept(est, t);
  }

  // holdMs：訊號不穩時，上一個數字最多保留多久
  void update(uint32_t now, uint32_t holdMs) {
    uint32_t age = now - goodAt_;
    if ((int32_t)age < 0) age = 0;
    shown_ = bpm_ > 0 && age <= holdMs;
    // 不顯示之後還記得一陣子，訊號回來時第一個數字差很多就要再確認
    if (bpm_ > 0 && age > HR_FORGET_MS) { bpm_ = 0; pendingN_ = 0; }
  }

  // 看門狗重開後接續使用
  void restore(float bpm, uint32_t now) { bpm_ = bpm; goodAt_ = now; }

  float bpm() const { return shown_ ? bpm_ : 0; }   // 0 = 還沒有可靠的數字
  // 震動用：畫面上的數字會保留一陣子，但手指可能已經拿開，所以只看最近真的量到的
  float steadyBpm(uint32_t now) const { return bpm_ > 0 && (int32_t)(now - goodAt_) <= BEAT_FRESH_MS ? bpm_ : 0; }

 private:
  static const uint8_t MAX_BEATS = 45;   // HR_WINDOW_MS 內最多的脈衝數（間隔至少 300 ms）

  void drop(uint8_t k) {
    for (uint8_t i = k; i < n_; i++) beats_[i - k] = beats_[i];
    n_ -= k;
  }

  // 找最多間隔符合的週期，回傳 BPM；不夠可靠回傳 0
  float estimate() const {
    int n = n_ - 1, bestMatch = 0, shorts = 0;
    float bestErr = 0, best = 0;
    for (int i = 0; i < n; i++) shorts += beats_[i + 1] - beats_[i] < HR_IBI_MIN_MS;
    if (shorts > HR_SHORT_RATIO * n) return 0;
    for (int c = 0; c < n; c++) {
      float p = beats_[c + 1] - beats_[c];
      if (p < HR_IBI_MIN_MS || p > HR_IBI_MAX_MS) continue;
      int match = 0, single = 0, count = 0;
      float sum = 0, err = 0;
      for (int i = 0; i < n; i++) {
        float ibi = beats_[i + 1] - beats_[i];
        for (int k = 1; k <= 3; k++) {
          float d = fabsf(ibi - k * p);
          if (d <= HR_TOLERANCE * p) {
            match++; count += k; sum += ibi; err += d;
            if (k == 1) single++;
            break;
          }
        }
      }
      if (single < 2 || match < HR_MATCHES || match < HR_MATCH_RATIO * n) continue;
      if (match > bestMatch || (match == bestMatch && err < bestErr)) { bestMatch = match; bestErr = err; best = 60000.0f * count / sum; }
    }
    return best;
  }

  // 和目前數字接近就平滑更新；差很多要連續 HR_JUMP_CONFIRM 次都這樣才換
  void accept(float est, uint32_t t) {
    // 漏拍太多時，剩下的間隔會剛好像一半或三分之一的心率；真的心率不會突然掉這麼多，
    // 所以不採用也不延長上一個數字，太久沒有可靠的數字就會重新量
    for (int k = 2; k <= 3; k++)
      if (bpm_ > 0 && fabsf(est * k - bpm_) <= HR_JUMP_RATIO * bpm_) { pendingN_ = 0; return; }
    if (bpm_ > 0 && fabsf(est - bpm_) <= HR_JUMP_RATIO * bpm_) {
      bpm_ += (est - bpm_) * 0.3f;
    } else {
      pendingN_ = (pendingN_ && fabsf(est - pending_) <= HR_JUMP_RATIO * pending_) ? pendingN_ + 1 : 1;
      pending_ = est;
      if (pendingN_ < (bpm_ > 0 ? HR_JUMP_CONFIRM : HR_FIRST_CONFIRM)) return;
      bpm_ = est;
    }
    pendingN_ = 0;
    goodAt_ = t;
  }

  uint32_t beats_[MAX_BEATS] = {0};
  uint8_t n_ = 0, pendingN_ = 0;
  float bpm_ = 0, pending_ = 0;
  bool shown_ = false;
  uint32_t goodAt_ = 0;
};

// ===== 跟著心跳震、漏拍補震 =====
// 手指拿開時會有亂脈衝，所以最近量得到可靠的心率才跟著震（HeartRate::steadyBpm）。
// 比較器偶爾把兩拍黏成一拍，震動會少一下。心率穩定時照目前的節奏補上，最多連續補 BEAT_FILL_MAX 下；
// 補的只給震動、燈光用，不算進心率和脈衝數
class BeatFill {
 public:
  // 真的脈衝；ok = 不是亂跳，bpm 是目前可靠的心率（0 = 沒有）。回傳要不要震：剛補過就不重複震
  bool onBeat(uint32_t t, bool ok, float bpm) {
    if (bpm <= 0) ok = false;
    bool dup = filled_ && (int32_t)(t - filledAt_) < (int32_t)(BEAT_FILL_MERGE * period_);
    filled_ = false;
    active_ = ok;
    ref_ = t;
    left_ = BEAT_FILL_MAX;
    return ok && !dup;
  }

  // 每次取樣呼叫；bpm 同上（0 = 沒有）。回傳 true = 現在補一下
  bool update(uint32_t now, float bpm) {
    if (!active_ || bpm <= 0) return false;
    period_ = 60000.0f / bpm;
    if (!left_ || (int32_t)(now - ref_) < (int32_t)(BEAT_FILL_LATE * period_)) return false;
    ref_ += (uint32_t)period_;
    left_--;
    filled_ = true;
    filledAt_ = now;
    return true;
  }

 private:
  bool active_ = false, filled_ = false;
  uint8_t left_ = 0;
  float period_ = 800;
  uint32_t ref_ = 0, filledAt_ = 0;
};
