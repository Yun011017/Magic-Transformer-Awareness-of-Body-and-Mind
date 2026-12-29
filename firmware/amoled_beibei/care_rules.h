// 什麼時候該開口關心：只看「和本次基準差多少、持續多久」，不判斷是哪一種情緒。
// 這個檔案不碰硬體，電腦上可以直接用錄好的資料重播測試（tools/screen_sim/care_test.cpp）。
//
// 數值都是待實測調整的工程初值，不是醫療門檻。GSR 分界和持續 12 秒沿用 config.h 的設定。
#pragma once
#include <math.h>
#include <stdint.h>
#include <algorithm>

#define CARE_HOLD_MS 12000        // 變化持續多久才問
#define CARE_CALM_MS 10000        // 回到接近基準多久，才算這次變化結束
#define CARE_GAP_MS 300000        // 兩次主動詢問至少隔多久
#define CARE_DBPM 10              // 心率比基準快幾下算「加快」
#define CARE_GSR_MIN 0.02f        // 皮膚電低於或高於這個電壓，當作沒接好或超出範圍
#define CARE_GSR_MAX 3.20f
#define CARE_GSR_JUMP 0.30f       // 一秒內跳這麼多（V），當作手指移動

enum CareReason : uint8_t { CARE_NONE, CARE_BOTH, CARE_GSR, CARE_BPM };

// 皮膚電變化分級：0 接近基準、1 有變化、2 變化明顯。先換成毫伏整數再比，剛好在分界上時才不會被小數誤差影響
inline int careGsrLevel(float dv) {
  int mv = abs((int)lroundf(dv * 1000));
  return mv >= 100 ? 2 : mv >= 40 ? 1 : 0;
}

template <int N> float careMedian(const float *v, int n) {
  float a[N];
  n = std::min(n, N);
  std::copy(v, v + n, a);
  std::sort(a, a + n);
  return n ? (n % 2 ? a[n / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : 0;
}

struct CareJudge {
  float baseBpm = 0;              // 建立基準那 10 秒的心率中位數，0 = 還沒有
  float dBpm = 0, dGsr = 0;       // 最近 5 秒中位數和基準的差（保留正負號）
  float nowBpm = 0, nowGsr = 0;
  bool ready = false;             // 差值可以用（訊號正常、有基準、湊滿 5 秒）

  // 每次迴圈都可以呼叫，裡面一秒算一次。ok：手指放好、心跳和資料都正常
  // bpmHigh：另外設定的「心率超過多少」；askBpm、askGsr：設定裡有沒有打開這類關心
  CareReason tick(uint32_t now, float bpm, float gsr, bool ok, bool collecting, bool hasBase, float baseGsr, float bpmHigh, bool askBpm, bool askGsr) {
    if (now - tickAt < 1000) return CARE_NONE;
    tickAt = now;
    bool jump = lastGsr >= 0 && fabsf(gsr - lastGsr) > CARE_GSR_JUMP;
    lastGsr = gsr;
    if (!ok || bpm <= 0 || gsr < CARE_GSR_MIN || gsr > CARE_GSR_MAX || jump) { clear(); return CARE_NONE; }
    if (!hasBase) {               // 新的基準：從頭算
      if (baseBpm) forget();
      if (collecting && baseN < 10) base[baseN++] = bpm;
      return CARE_NONE;
    }
    if (!baseBpm) {               // 沒趕上建立基準（例如剛連回來）：用接下來 10 秒補
      if (baseN < 10) base[baseN++] = bpm;
      if (baseN < 5) return CARE_NONE;
      baseBpm = careMedian<10>(base, baseN);
    }
    if (n == 5) { std::copy(bpmW + 1, bpmW + 5, bpmW); std::copy(gsrW + 1, gsrW + 5, gsrW); n = 4; }
    bpmW[n] = bpm; gsrW[n++] = gsr;
    if (n < 5) return CARE_NONE;
    nowBpm = careMedian<5>(bpmW, 5); nowGsr = careMedian<5>(gsrW, 5);
    dBpm = nowBpm - baseBpm; dGsr = nowGsr - baseGsr;
    ready = true;

    int lv = careGsrLevel(dGsr);
    bool fast = lroundf(dBpm * 10) >= CARE_DBPM * 10 || (bpmHigh > 0 && nowBpm > bpmHigh);
    hold(bothAt, now, fast && lv >= 1);
    hold(gsrAt, now, lv == 2);
    hold(bpmAt, now, fast);
    hold(calmAt, now, !fast && lv == 0);
    if (asked && lasted(calmAt, now, CARE_CALM_MS)) asked = false;   // 這次變化過去了
    if (asked || (askedOnce && now - askedAt < CARE_GAP_MS)) return CARE_NONE;
    if ((askBpm || askGsr) && lasted(bothAt, now, CARE_HOLD_MS)) return CARE_BOTH;
    if ((askBpm || askGsr) && bothAt) return CARE_NONE;   // 兩個都在變，只是起點差幾秒：等滿時間再一起問
    if (askGsr && lasted(gsrAt, now, CARE_HOLD_MS)) return CARE_GSR;
    if (askBpm && lasted(bpmAt, now, CARE_HOLD_MS)) return CARE_BPM;
    return CARE_NONE;
  }
  // 真的問出口了：同一次變化不再問
  void markAsked(uint32_t now) { asked = askedOnce = true; askedAt = now; }
  // 訊號不穩、正在練習：已經累積的時間都不算
  void clear() { n = 0; ready = false; bothAt = gsrAt = bpmAt = calmAt = 0; }
  // 換了基準。問過的時間留著，不會因為重建基準就馬上再問一次
  void forget() { clear(); baseBpm = 0; baseN = 0; asked = false; }

private:
  float bpmW[5], gsrW[5], base[10], lastGsr = -1;
  int n = 0, baseN = 0;
  uint32_t tickAt = 0, bothAt = 0, gsrAt = 0, bpmAt = 0, calmAt = 0, askedAt = 0;
  bool asked = false, askedOnce = false;
  static void hold(uint32_t &at, uint32_t now, bool on) { if (!on) at = 0; else if (!at) at = now; }
  static bool lasted(uint32_t at, uint32_t now, uint32_t ms) { return at && now - at >= ms; }
};
