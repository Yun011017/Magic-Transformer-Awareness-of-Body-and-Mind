// ===== 卡住、重開時的處理 =====
// 這塊板子偶爾會整個停住，再被看門狗重開，原因還沒確定。這裡做三件事：
//   1. 縮短看門狗時間，停住時早點重開
//   2. 把戴著的狀態放在 RTC 記憶體（重開不會清掉，斷電才會），重開後接著用
//   3. 記下停住前主迴圈跑到哪一步，重開後印在 Serial，方便查原因
#pragma once
#include <Arduino.h>
#include <esp_system.h>
#include <esp_task_wdt.h>
#include "config.h"

// 主迴圈目前在哪一步（印出來的 step 就是這個數字）
enum LoopStep : uint32_t { STEP_BOOT, STEP_ADC, STEP_DETECT, STEP_SERIAL, STEP_WS, STEP_CLEAN, STEP_MOTOR, STEP_LED, STEP_IDLE };

struct SavedState {
  uint32_t magic;
  uint32_t step, uptimeMs, pulseMs;   // 停住前的步驟、主迴圈和讀脈衝工作最後活著的時間
  uint32_t gsrOn, ppgOn, active;
  float gsrSlow, gsrRef, gsrBase, bpm, baseline, coldAge;
  uint32_t testMotorOff, testRingOff, testWifiOff, testCpuMhz;   // Serial 測試開關，重開後保留，斷電才清掉
  uint32_t restarts;                  // 通電後自己重開的次數
  uint32_t crashReason, crashStep, crashUptimeMs, crashPulseMs;   // 最近一次停住的紀錄，每次開機都會印
};
#define SAVED_MAGIC 0x4D475436

RTC_NOINIT_ATTR SavedState saved;

inline void markStep(LoopStep s) { saved.step = s; }

// 開機時呼叫。回傳 true 表示是當機後的重開，而且 saved 裡的資料可以接著用
inline bool crashGuardBegin() {
  esp_reset_reason_t why = esp_reset_reason();
  bool crashed = why == ESP_RST_PANIC || why == ESP_RST_INT_WDT || why == ESP_RST_TASK_WDT ||
                 why == ESP_RST_WDT || why == ESP_RST_BROWNOUT || why == ESP_RST_UNKNOWN;
  bool valid = saved.magic == SAVED_MAGIC && isfinite(saved.gsrSlow) && isfinite(saved.gsrRef) && isfinite(saved.gsrBase) &&
               isfinite(saved.bpm) && isfinite(saved.baseline) && isfinite(saved.coldAge);
  if (!valid || why == ESP_RST_POWERON) {
    memset(&saved, 0, sizeof(saved));
    saved.gsrSlow = saved.gsrRef = saved.baseline = -1;
    saved.magic = SAVED_MAGIC;
  }
  if (crashed && valid) {
    saved.restarts++;
    saved.crashReason = why;
    saved.crashStep = saved.step;
    saved.crashUptimeMs = saved.uptimeMs;
    saved.crashPulseMs = saved.pulseMs;
  }
  // 當機重開後，電腦重新接上序列埠可能馬上又重開一次板子，這時原因是 USB，也要接續
  bool resume = valid && (crashed || why == ESP_RST_USB);
  Serial.printf("# before reset: step %u, loop %u ms, pulse %u ms\n", saved.step, saved.uptimeMs, saved.pulseMs);
  Serial.printf("# reset reason %d, restarts %u; last crash: reason %u, step %u, loop %u ms, pulse %u ms\n",
                (int)why, saved.restarts, saved.crashReason, saved.crashStep, saved.crashUptimeMs, saved.crashPulseMs);
  saved.step = STEP_BOOT;
  saved.uptimeMs = saved.pulseMs = 0;

  esp_task_wdt_config_t cfg = {};
  cfg.timeout_ms = WDT_TIMEOUT_MS;
  cfg.idle_core_mask = 1;             // 和預設相同，只看核心 0
  cfg.trigger_panic = true;
  esp_task_wdt_reconfigure(&cfg);
  return resume;
}
