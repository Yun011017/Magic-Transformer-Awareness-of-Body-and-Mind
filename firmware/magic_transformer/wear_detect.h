// ===== 「手指套好、放好」判斷 =====
// 兩個條件都成立才算戴好：
//   1. GSR 指套套好：GSR_OUT 比沒戴時低 GSR_WORN_DROP 以上（沒戴時非常平，只有約 0.01 V 的緩慢漂移）
//   2. PPG 手指放好：最近 10 秒的脈衝大多符合同一個心跳週期（容許漏拍）
// 而且觸發的當下脈衝不能是亂的（看最近 WEAR_STEADY_BEATS 個間隔）：拿下指套時手會壓到電極，
// GSR 也會先掉下去，但那時會有很多短脈衝
// 例外：剛通電時指套電路要約 1 分鐘才穩定，電壓一直往上升，看不出有沒有戴。
// 這段時間（cold）只看脈衝：連續 WEAR_COLD_BEATS 個間隔都像心跳就算戴好
// 用電池時，之後在第一次確實看到指套戴上或拿下以前，也沿用這個做法：第一分鐘就戴上的話，
// 電壓下降會被開機時的爬升蓋住，又不能用固定電壓判斷，會一直等不到
// 只有純計算、不碰硬體，方便在電腦上測試（firmware/tests/wear_detect）
#pragma once
#include <math.h>
#include <stdint.h>
#include "config.h"

// 回饋狀態：等手指放好（彩色燈、不震動）→ 歡迎（震兩下＋彩色）→ 心跳回饋
// 放在標頭檔，Arduino 自動產生的函式宣告才認得這個型別
enum FeedbackState { FB_IDLE, FB_WELCOME, FB_ACTIVE };

// 每 1 ms 餵一次 PULSE 腳位；持續為高 PULSE_STABLE_MS 才算一次心跳，回傳 true
// 高、低都要累積才會翻轉，所以短突波和門檻附近的抖動不會算進去
class PulseFilter {
 public:
  bool sample(bool level) {
    if (level) { if (count_ < PULSE_STABLE_MS) count_++; }
    else if (count_ > 0) count_--;
    if (!high_ && count_ == PULSE_STABLE_MS) { high_ = true; return true; }
    if (high_ && count_ == 0) high_ = false;
    return false;
  }

 private:
  uint8_t count_ = 0;
  bool high_ = false;
};

class WearDetector {
 public:
  // 每次取樣呼叫一次；gsr 是 GSR_OUT（V），ms 是距離上次取樣實際過了多久，主迴圈變慢時計時才不會跟著慢
  void onGsr(float gsr, uint32_t ms = SAMPLE_INTERVAL_MS) {
    const float dt = (ms < GSR_MAX_STEP_MS ? ms : GSR_MAX_STEP_MS) / 1000.0f;
    if (slow_ < 0) { slow_ = ref_ = fast_ = gsr; return; }
    if (fast_ < 0) fast_ = slow_;   // 重設後接續
    fast_ += (gsr - fast_) * (dt < GSR_FAST_TAU_S ? dt / GSR_FAST_TAU_S : 1);
    if (!warm()) {   // 剛開機先取平均，當作沒戴時的電壓
      warmup_ += dt;
      slow_ += (gsr - slow_) * dt / warmup_;
      ref_ = coldFrom_ = slow_;
      return;
    }
    slow_ += (gsr - slow_) * dt / GSR_WEAR_TAU_S;   // 平滑到只剩緩慢變化
    beatAge_ += dt;
    holdAge_ += dt;
    if (cold_) {
      coldAge_ += dt;
      if ((coldStep_ += dt) >= GSR_COLD_STEP_S) {   // 每隔幾秒看升了多少，不太升了就算穩定
        if (slow_ - coldFrom_ > GSR_COLD_FAST) powerUp_ = true;   // 升這麼快一定是剛通電
        // 確定是剛通電就至少等 GSR_COLD_MIN_S，不然中途戴上指套，電壓不升了，會太早當成穩定
        bool flat = slow_ - coldFrom_ < GSR_COLD_RISE && (!powerUp_ || coldAge_ >= GSR_COLD_MIN_S);
        if (flat || coldAge_ > GSR_COLD_MAX_S) {
          cold_ = false;
          if (coldOn_ && slow_ < GSR_SURE_WORN_V) { coldOn_ = false; base_ = offTypical(); }   // 確定指套也戴著
        }
        coldStep_ = 0;
        coldFrom_ = slow_;
      }
      if (coldOn_) { ref_ = slow_; return; }   // 還在升，先不判斷指套有沒有拿下來
    }
    if (!gsrOn_) {
      // 沒戴：ref_ 跟著最高值，並允許緩慢往下飄
      ref_ -= GSR_DRIFT_V_PER_S * dt;
      if (slow_ > ref_) ref_ = slow_;
      // 指套也可能降得很慢，追不上 ref_ 的飄移；脈衝規律時改跟剛開始有脈衝時的 ref_ 比
      // 時間越久，沒戴時的飄移也越大，所以要降得更多才算
      float need = GSR_HOLD_MARGIN + GSR_DRIFT_V_PER_S * holdAge_;
      if (need < GSR_WORN_DROP) need = GSR_WORN_DROP;
      bool slowDrop = steady_ && holdAge_ < GSR_HOLD_S && hold_ - slow_ >= need;
      // 開機或重設後還沒看過「沒戴」的電壓，又一直停在明顯偏低的地方：那時就已經戴著，看不到下降，不能一直等
      if (!cold_ && slow_ >= GSR_SURE_WORN_V) unsure_ = false;
      if (cold_ || !unsure_) lowAge_ = 0;
      else if (lowAge_ == 0) { lowAge_ = dt; lowFrom_ = slow_; }
      else if ((lowAge_ += dt) >= GSR_SURE_WORN_S && slow_ - lowFrom_ > GSR_COLD_RISE) lowAge_ = 0;
      bool low = lowAge_ >= GSR_SURE_WORN_S;
      if (low || slowDrop || ref_ - slow_ >= GSR_WORN_DROP) {
        gsrOn_ = true;
        if (!low) sawOff_ = true;
        lowAge_ = 0;
        base_ = slowDrop ? hold_ : low ? offTypical() : ref_;
        unsure_ = false;
        ref_ = slow_;
      }
    } else {
      // 戴著：ref_ 跟著最低值，並允許緩慢往上飄；快速回升代表指套拿下來了
      ref_ += GSR_WORN_DRIFT_V_PER_S * dt;
      if (slow_ < ref_) ref_ = slow_;
      // 拿下來有時回升很慢，所以回到戴上前的電壓附近也算
      if (slow_ - ref_ >= GSR_REMOVE_RISE || slow_ >= base_ - GSR_BACK_MARGIN) { gsrOn_ = coldOn_ = false; sawOff_ = true; ref_ = slow_; }
    }
  }

  // 每次偵測到心跳脈衝呼叫一次
  void onBeat(uint32_t t) {
    if (nBeats_ == MAX_BEATS) drop(1);
    beats_[nBeats_++] = t;
    if (beatAge_ > GSR_HOLD_GAP_S && warm()) { hold_ = ref_; holdAge_ = 0; }   // 停了一陣子才又有脈衝：可能正要戴
    beatAge_ = 0;
    if (nBeats_ < 2) return;
    uint32_t last = t - beats_[nBeats_ - 2];
    // 已經放好後，只要還有像心跳的間隔就算手指還在
    if (ppgOn_ && last >= WEAR_IBI_MIN_MS && last <= WEAR_IBI_MAX_MS) lastGood_ = t;
    if (looksLikeHeart(t)) {
      ppgOn_ = true;
      lastGood_ = t;
      if (noShortIbi(WEAR_STEADY_BEATS)) {
        if (!steady_ && holdAge_ >= GSR_HOLD_S && warm()) { hold_ = ref_; holdAge_ = 0; }   // 之前是一長段雜訊，從現在算起
        steadyAt_ = t;
        steady_ = true;
      }
      // 手指拿開時的亂脈衝，常剛好像「漏了幾拍的心跳」，所以觸發的當下不能漏太多拍
      if (steady_ && looksLikeHeart(t, WEAR_START_SINGLES)) { startAt_ = t; start_ = true; }
      if ((cold_ ? coldAge_ >= GSR_COLD_STEP_S : battery_ && !sawOff_) && !gsrOn_ && (regular(WEAR_COLD_BEATS, 1, 2) || regular(WEAR_COLD_BEATS_LONG, WEAR_COLD_MISSES, 3))) {
        gsrOn_ = coldOn_ = true;
        base_ = 100;   // 不知道沒戴時的電壓，之後只靠快速回升或脈衝消失判斷拿下來
        ref_ = slow_;
      }
    }
  }

  // 太久沒有像心跳的脈衝 → 手指離開；兩邊都好而且脈衝正規律 → 戴好
  void update(uint32_t now) {
    const int32_t limit = gsrOn_ && !coldOn_ ? WEAR_LOST_CUFF_MS : WEAR_LOST_MS;
    if (ppgOn_ && (int32_t)(now - lastGood_) > limit) {
      ppgOn_ = false;
      nBeats_ = 0;
      if (coldOn_) { gsrOn_ = coldOn_ = false; ref_ = slow_; }
    }
    if (steady_ && now - steadyAt_ > WEAR_STEADY_MS) steady_ = false;
    if (start_ && now - startAt_ > WEAR_STEADY_MS) start_ = false;
    if (!gsrOn_ || !ppgOn_) worn_ = false;
    // 再等一下才算戴好：拿下指套時，亂脈衝常比電壓回升早一點出現
    if (!(gsrOn_ && ppgOn_ && steady_ && start_) || rising() || !noShortIbi(WEAR_STEADY_BEATS)) okSince_ = now;
    else if (now - okSince_ >= WEAR_CONFIRM_MS) worn_ = true;
  }

  // 看門狗重開後接續使用，不然會把「已經戴著」的電壓當成沒戴
  void restore(bool worn, bool gsrOn, bool ppgOn, float slow, float ref, float base, float coldAge, uint32_t now) {
    worn_ = worn && gsrOn && ppgOn; gsrOn_ = gsrOn; ppgOn_ = ppgOn; slow_ = slow; ref_ = ref; base_ = base;
    lastGood_ = now;
    warmup_ = GSR_WARMUP_S;
    cold_ = powerUp_ = coldAge > 0;   // 第一分鐘內重設：電壓還在升，要接著等
    coldAge_ = coldAge > 0 ? coldAge : 0;
    coldFrom_ = slow;
    coldOn_ = gsrOn && base > 50;
  }

  bool gsrOn() const { return gsrOn_; }
  bool ppgOn() const { return ppgOn_; }
  bool worn() const { return worn_; }
  // 剛才那一下像不像心跳：手指離開時會亂跳、指套正在拿下時電壓會回升，都不要跟著震
  bool beatOk() const { return noShortIbi(WEAR_BEAT_IBIS) && !rising() && !(gsrOn_ && !coldOn_ && slow_ - ref_ > GSR_MUTE_RISE); }
  bool cold() const { return cold_; }
  // 指套電壓大概還要幾秒才穩定，給網頁倒數；0 = 已經穩定
  int settleSeconds() const {
    if (!cold_) return 0;
    int left = (int)ceilf((powerUp_ || coldAge_ < GSR_COLD_STEP_S ? GSR_COLD_MIN_S : 0) - coldAge_);
    return left > 1 ? left : 1;
  }
  // 用電池或行動電源時 5 V 比接電腦時高約 4%，GSR 電壓也跟著高，固定的電壓門檻不能用
  void setBattery(bool on) { battery_ = on; }
  void powerOn() { powerUp_ = true; }   // 確定是剛通電（不是重設），不用等電壓變化來判斷
  float coldAge() const { return !cold_ || !powerUp_ ? 0 : coldAge_ > 0 ? coldAge_ : 0.02f; }   // 0 = 不是剛通電
  float gsrSlow() const { return slow_; }
  float gsrRef() const { return ref_; }
  float gsrBase() const { return base_; }

 private:
  static const uint8_t MAX_BEATS = 40;   // WEAR_WINDOW_MS 內最多的脈衝數（間隔至少 300 ms）

  // 指套電壓正在快速回升：很可能正在拿下來。剛通電時本來就一直升，不能這樣看
  bool rising() const { return !cold_ && fast_ - slow_ > GSR_RISING; }

  float offTypical() const { return battery_ ? GSR_OFF_BATTERY_V : GSR_OFF_TYPICAL_V; }

  bool warm() const { return warmup_ >= GSR_WARMUP_S; }

  void drop(uint8_t k) {
    for (uint8_t i = k; i < nBeats_; i++) beats_[i - k] = beats_[i];
    nBeats_ -= k;
  }

  // 最近 WEAR_WINDOW_MS 的間隔裡，大多數是否符合同一個心跳週期。
  // 比較器偶爾會漏拍，所以間隔是週期的 2、3 倍也算符合。
  bool looksLikeHeart(uint32_t now, int minSingle = 2) {
    uint8_t old = 0;
    while (old < nBeats_ && now - beats_[old] > WEAR_WINDOW_MS) old++;
    if (old) drop(old);
    if (nBeats_ < WEAR_MATCHES + 1) return false;
    int n = nBeats_ - 1;
    for (int c = 0; c < n; c++) {
      float period = beats_[c + 1] - beats_[c];
      if (period < WEAR_IBI_MIN_MS || period > WEAR_IBI_MAX_MS) continue;
      int match = 0, single = 0;
      for (int i = 0; i < n; i++) {
        float ibi = beats_[i + 1] - beats_[i];
        for (int k = 1; k <= 3; k++) {
          float diff = ibi - k * period;
          if (diff < 0) diff = -diff;
          if (diff <= WEAR_TOLERANCE * period) { match++; if (k == 1) single++; break; }
        }
      }
      if (single >= minSingle && match >= WEAR_MATCHES && match >= WEAR_MATCH_RATIO * n) return true;
    }
    return false;
  }

  // 最近 beats 個間隔都不短於心跳週期下限；手在動時會有很多 0.2～0.5 秒的亂脈衝
  bool noShortIbi(uint8_t beats) const {
    if (nBeats_ < beats + 1) return false;
    for (int i = nBeats_ - beats; i < nBeats_; i++)
      if (beats_[i] - beats_[i - 1] < WEAR_IBI_MIN_MS) return false;
    return true;
  }

  // 最近 beats 個間隔是否都接近同一個心跳週期，最多 maxMissed 個間隔有漏拍（最長 maxRatio 倍）；比 looksLikeHeart 嚴格，單靠脈衝判斷時用
  bool regular(uint8_t beats, int maxMissed, int maxRatio) const {
    if (nBeats_ < beats + 1) return false;
    const uint32_t* b = beats_ + nBeats_ - beats - 1;
    for (int c = 0; c < beats; c++) {
      float period = b[c + 1] - b[c];
      if (period < WEAR_IBI_MIN_MS || period > WEAR_IBI_MAX_MS) continue;
      int single = 0, missed = 0;
      for (int i = 0; i < beats; i++) {
        float r = (b[i + 1] - b[i]) / period;   // 1 = 正常，2、3 = 漏一、兩拍
        if (fabsf(r - 1) < WEAR_TOLERANCE) single++;
        else if (fabsf(r - 2) < 2 * WEAR_TOLERANCE || (maxRatio > 2 && fabsf(r - 3) < 2 * WEAR_TOLERANCE)) missed++;
      }
      if (single + missed == beats && missed <= maxMissed) return true;
    }
    return false;
  }

  float fast_ = -1;   // 平滑時間較短的電壓，看得出正在回升
  float slow_ = -1, ref_ = -1, warmup_ = 0;
  float hold_ = -1;                      // 剛開始有脈衝時的 ref_
  float beatAge_ = 100, holdAge_ = 100;   // 距離上一個脈衝、記下 hold_ 多久了（秒）
  float base_ = 100;   // 戴上前的電壓
  bool unsure_ = true;   // 還沒看過沒戴時的電壓
  bool sawOff_ = false;  // 開機後確實看過指套戴上（電壓下降）或拿下
  bool battery_ = false; // 不是接電腦：5 V 可能比較高，不能用固定的電壓判斷
  float lowAge_ = 0, lowFrom_ = 0;   // 電壓停在明顯偏低的地方多久了（秒）、從多少開始
  float coldAge_ = 0, coldStep_ = 0, coldFrom_ = 0;
  bool cold_ = true, powerUp_ = false, coldOn_ = false;   // 剛通電、指套電壓還在升；這段時間只靠脈衝判斷戴好
  bool gsrOn_ = false, ppgOn_ = false, worn_ = false, steady_ = false;
  bool start_ = false;   // 脈衝夠規律，可以觸發
  uint32_t startAt_ = 0, okSince_ = 0;
  uint32_t lastGood_ = 0, steadyAt_ = 0;
  uint32_t beats_[MAX_BEATS] = {0};
  uint8_t nBeats_ = 0;
};
