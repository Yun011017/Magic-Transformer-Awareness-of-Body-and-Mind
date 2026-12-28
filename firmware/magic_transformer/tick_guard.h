// ===== 防止系統計時跳掉而卡住、重開 =====
// 晶片裡的 SYSTIMER 有兩個計數器，每 1 ms 走 16000：
//   計數器 0：esp_timer、millis()、Wi-Fi 的計時
//   計數器 1：FreeRTOS 每 1 ms 的 tick（兩個核心各有一個週期鬧鐘）
// 實機 2026-12-28 錄到計數器 1 突然多了剛好 2^41（或 2^41 + 2^33），像是高位元自己翻轉，原因不明。
// 原廠的 tick 中斷遇到這種情況會補跑上億次 tick，兩個核心都出不來，直到看門狗重開。
//
// 這裡換成自己的 tick 中斷函式。兩個計數器平常差距固定，可以互相對照：
//   計數器 1 跳掉 → 用計數器 0 算回來，再重設兩個核心的鬧鐘
//   計數器 0 跳掉 → 用計數器 1 算回來
//   某個核心的 tick 停了 → 另一個核心幫它重設鬧鐘
//   兩個核心的 tick 都停了（計數器 1 倒退，鬧鐘要等很久才響）→ 用 TIMG 硬體計時器每 10 ms 檢查，
//   它不屬於 SYSTIMER，不會一起停。要在 300 ms 內救回來，不然中斷看門狗會重開
// 主迴圈把發生過的事印成「# tick glitch」。寫法對照 ESP-IDF v5.5 的 components/freertos/port_systick.c
#pragma once
#include <Arduino.h>
#include <esp_cpu.h>
#include <esp_ipc.h>
#include <esp_private/systimer.h>
#include <hal/systimer_hal.h>
#include <hal/systimer_ll.h>
#include <soc/interrupt_core0_reg.h>
#include <soc/interrupt_core1_reg.h>

extern "C" BaseType_t xPortSysTickHandler(void);

#define TICK_COUNTS 16000           // 1 ms 的計數
#define TICK_MAX_CATCHUP 1000       // 差超過這麼多 tick 就當作計數器跳掉；正常最多晚幾十 ms
#define TICK_STALL 50               // 另一個核心落後這麼多 tick 就幫它重設鬧鐘
#define TIMER_COUNTER 0             // esp_timer 用的計數器
#define TIMER_ALARM 2               // esp_timer 用的鬧鐘

struct TickGuard {
  portMUX_TYPE mux;
  systimer_hal_context_t hal;       // 只用到 dev
  volatile uint32_t handled[2];     // 各核心處理到第幾個 tick
  int64_t offset;                   // 計數器 0 減計數器 1
  volatile bool ready[2];
  volatile uint32_t osJumps, timerJumps, stalls;
  volatile uint64_t lastBad, lastGood;   // 最近一次跳掉時的錯誤值和算回來的值
};
static DRAM_ATTR TickGuard tg = {portMUX_INITIALIZER_UNLOCKED};

static inline __attribute__((always_inline)) uint64_t tgRead(uint32_t counter) {
  // 和 systimer_hal_get_counter_value() 相同，但計數器沒回應時不會一直等（實機曾卡在這裡）
  systimer_dev_t* dev = tg.hal.dev;
  systimer_ll_counter_snapshot(dev, counter);
  for (int i = 0; !systimer_ll_is_counter_value_valid(dev, counter); i++) {
    if (i > 200) return ~0ULL;   // 會被當成跳掉
  }
  uint32_t lo, hi, again = systimer_ll_get_counter_value_low(dev, counter);
  int tries = 0;
  do {
    lo = again;
    hi = systimer_ll_get_counter_value_high(dev, counter);
    again = systimer_ll_get_counter_value_low(dev, counter);
  } while (again != lo && ++tries < 10);
  return (uint64_t)hi << 32 | lo;
}

static inline __attribute__((always_inline)) void tgWrite(uint32_t counter, uint64_t v) {
  systimer_ll_set_counter_value(tg.hal.dev, counter, v);
  systimer_ll_apply_counter_value(tg.hal.dev, counter);
  // 寫入要一點時間才生效，等到讀回來是對的
  for (int i = 0; i < 20; i++) {
    int64_t d = (int64_t)(tgRead(counter) - v);
    if (d >= 0 && d < TICK_COUNTS) break;
  }
}

// 重設一個核心的週期鬧鐘。週期模式要先清掉再設，新的起點才會生效（TRM 的設定步驟）
// 兩個核心的開關在同一個暫存器，呼叫前要先拿到 tg.mux
static inline __attribute__((always_inline)) void tgRearm(uint32_t cpu) {
  uint32_t alarm = SYSTIMER_ALARM_OS_TICK_CORE0 + cpu;
  systimer_dev_t* dev = tg.hal.dev;
  systimer_ll_enable_alarm(dev, alarm, false);
  systimer_ll_connect_alarm_counter(dev, alarm, SYSTIMER_COUNTER_OS_TICK);
  systimer_ll_enable_alarm_oneshot(dev, alarm);
  systimer_ll_set_alarm_period(dev, alarm, TICK_COUNTS);
  systimer_ll_apply_alarm_value(dev, alarm);
  systimer_ll_enable_alarm_period(dev, alarm);
  systimer_ll_enable_alarm(dev, alarm, true);
  systimer_ll_enable_alarm_int(dev, alarm, true);
}

static inline __attribute__((always_inline)) uint32_t tgDiff(uint64_t counter1, uint32_t cpu) {
  return (uint32_t)(counter1 / TICK_COUNTS) - tg.handled[cpu];
}

// 計數器 1 不合理就修好，回傳有沒有修。呼叫前要先拿到 tg.mux
static bool IRAM_ATTR tgFixOs() {
  // 以走得比較前面的核心為準
  uint32_t last = (int32_t)(tg.handled[0] - tg.handled[1]) > 0 ? tg.handled[0] : tg.handled[1];
  uint64_t base = (uint64_t)last * TICK_COUNTS;
  const uint64_t limit = (uint64_t)TICK_MAX_CATCHUP * TICK_COUNTS;
  uint64_t c1 = tgRead(SYSTIMER_COUNTER_OS_TICK);
  if (c1 - base <= limit) return false;   // 倒退時相減會變成很大的數，也會往下走
  uint64_t good = tgRead(TIMER_COUNTER) - tg.offset;
  if (good - base > limit) good = base + TICK_COUNTS;   // 兩個都壞了，接著上一個 tick
  tgWrite(SYSTIMER_COUNTER_OS_TICK, good);
  tgRearm(0);
  tgRearm(1);
  tg.lastBad = c1;
  tg.lastGood = good;
  tg.osJumps = tg.osJumps + 1;
  return true;
}

// 每 10 ms 由 TIMG 計時器呼叫，不靠 tick
static void IRAM_ATTR tgRescueIsr() {
  static DRAM_ATTR uint32_t seen[2] = {0, 0};
  static DRAM_ATTR uint8_t still[2] = {0, 0};
  bool stopped = false;
  for (int i = 0; i < 2; i++) {
    if (tg.handled[i] == seen[i]) { if (still[i] < 255) still[i]++; } else still[i] = 0;
    seen[i] = tg.handled[i];
    if (tg.ready[i] && still[i] >= 2) stopped = true;
  }
  if (!stopped) return;
  portENTER_CRITICAL_ISR(&tg.mux);
  if (!tgFixOs()) {
    // 計數器正常，只是鬧鐘停了
    for (int i = 0; i < 2; i++) if (tg.ready[i] && still[i] >= 2) tgRearm(i);
    tg.stalls = tg.stalls + 1;
  }
  portEXIT_CRITICAL_ISR(&tg.mux);
  still[0] = still[1] = 0;
}

// 檢查並修好兩個計數器，回傳這個核心還沒處理的 tick 數
static uint32_t IRAM_ATTR tgCheck(uint32_t cpu) {
  uint64_t c1 = tgRead(SYSTIMER_COUNTER_OS_TICK);
  if (c1 - (uint64_t)tg.handled[cpu] * TICK_COUNTS > (uint64_t)TICK_MAX_CATCHUP * TICK_COUNTS) {
    portENTER_CRITICAL_ISR(&tg.mux);
    tgFixOs();                               // 另一個核心可能已經修好，裡面會重讀
    c1 = tgRead(SYSTIMER_COUNTER_OS_TICK);
    portEXIT_CRITICAL_ISR(&tg.mux);
  }
  uint32_t diff = tgDiff(c1, cpu);
  if (diff > TICK_MAX_CATCHUP) diff = 0;

  int64_t d = (int64_t)(tgRead(TIMER_COUNTER) - c1) - tg.offset;
  if (d > 2 * TICK_COUNTS || d < -2 * TICK_COUNTS) {
    portENTER_CRITICAL_ISR(&tg.mux);
    c1 = tgRead(SYSTIMER_COUNTER_OS_TICK);
    uint64_t c0 = tgRead(TIMER_COUNTER);
    d = (int64_t)(c0 - c1) - tg.offset;
    if (tgDiff(c1, cpu) > TICK_MAX_CATCHUP) {
      // 計數器 1 剛好又跳掉，下一個 tick 再處理
    } else if (d > (int64_t)TICK_MAX_CATCHUP * TICK_COUNTS || d < -(int64_t)TICK_MAX_CATCHUP * TICK_COUNTS) {
      tg.lastBad = c0;
      tg.lastGood = c1 + tg.offset;
      tgWrite(TIMER_COUNTER, c1 + tg.offset);
      systimer_ll_apply_alarm_value(tg.hal.dev, TIMER_ALARM);   // 已經過期的鬧鐘會馬上響
      tg.timerJumps = tg.timerJumps + 1;
    } else if (d > 2 * TICK_COUNTS || d < -2 * TICK_COUNTS) {
      tg.offset += d;   // 差距不到 1 秒，影響不大，改用新的差距
    }
    portEXIT_CRITICAL_ISR(&tg.mux);
  }

  // 另一個核心的 tick 停了
  uint32_t other = cpu ^ 1;
  if (tg.ready[other]) {
    int32_t behind = (int32_t)(tg.handled[cpu] + diff - tg.handled[other]);
    if (behind > TICK_STALL && behind % TICK_STALL == 0) {
      portENTER_CRITICAL_ISR(&tg.mux);
      tgRearm(other);
      tg.stalls = tg.stalls + 1;
      portEXIT_CRITICAL_ISR(&tg.mux);
    }
  }
  return diff;
}

static void IRAM_ATTR tickGuardIsr(void*) {
  uint32_t cpu = xPortGetCoreID();
  uint32_t alarm = SYSTIMER_ALARM_OS_TICK_CORE0 + cpu;
  do {
    tg.hal.dev->int_clr.val = 1 << alarm;
    uint32_t diff = tgCheck(cpu);
    tg.handled[cpu] = tg.handled[cpu] + diff;
    while (diff--) xPortSysTickHandler();
  } while (systimer_ll_is_alarm_int_fired(tg.hal.dev, alarm));
}

// 換掉目前這個核心的 tick 中斷函式
static void tickGuardInstall(void*) {
  uint32_t cpu = xPortGetCoreID();
  int intr = REG_READ(cpu ? INTERRUPT_CORE1_SYSTIMER_TARGET1_INT_MAP_REG : INTERRUPT_CORE0_SYSTIMER_TARGET0_INT_MAP_REG) & 0x1F;
  // 不是預期的設定就不動它
  if (!esp_cpu_intr_has_handler(intr) ||
      systimer_ll_get_alarm_period(tg.hal.dev, SYSTIMER_ALARM_OS_TICK_CORE0 + cpu) != TICK_COUNTS) return;
  portDISABLE_INTERRUPTS();
  tg.handled[cpu] = tgRead(SYSTIMER_COUNTER_OS_TICK) / TICK_COUNTS;
  // 剛好有一個還沒處理的 tick，就留給新的函式補
  if (systimer_ll_is_alarm_int_fired(tg.hal.dev, SYSTIMER_ALARM_OS_TICK_CORE0 + cpu)) tg.handled[cpu]--;
  esp_cpu_intr_set_handler(intr, tickGuardIsr, nullptr);
  portENABLE_INTERRUPTS();
  tg.ready[cpu] = true;
}

inline void tickGuardBegin() {
  tg.hal.dev = &SYSTIMER;
  tg.offset = (int64_t)(tgRead(TIMER_COUNTER) - tgRead(SYSTIMER_COUNTER_OS_TICK));
  esp_ipc_call_blocking(0, tickGuardInstall, nullptr);
  esp_ipc_call_blocking(1, tickGuardInstall, nullptr);
  hw_timer_t* rescue = timerBegin(1000000);
  if (rescue) {
    timerAttachInterrupt(rescue, tgRescueIsr);
    timerAlarm(rescue, 10000, true, 0);
  }
  Serial.printf("# tick guard: core0 %s, core1 %s, rescue %s\n", tg.ready[0] ? "on" : "off", tg.ready[1] ? "on" : "off", rescue ? "on" : "off");
}

// 主迴圈呼叫，有新的紀錄就印出來
inline void tickGuardReport() {
  static uint32_t seen = 0, printedAt = 0;
  uint32_t n = tg.osJumps + tg.timerJumps + tg.stalls;
  if (n == seen || millis() - printedAt < 100) return;   // 連續跳掉時不要洗版
  seen = n;
  printedAt = millis();
  portENTER_CRITICAL(&tg.mux);
  uint64_t bad = tg.lastBad, good = tg.lastGood;
  portEXIT_CRITICAL(&tg.mux);
  Serial.printf("# tick glitch: os %u, timer %u, stalls %u, got %llx, expected %llx\n", (unsigned)tg.osJumps,
                (unsigned)tg.timerJumps, (unsigned)tg.stalls, (unsigned long long)bad, (unsigned long long)good);
}

// 測試用：故意讓計數器跳掉，看會不會停住
inline void tickGuardTest(uint32_t counter, int64_t counts) {
  portENTER_CRITICAL(&tg.mux);
  systimer_ll_set_counter_value(tg.hal.dev, counter, tgRead(counter) + counts);
  systimer_ll_apply_counter_value(tg.hal.dev, counter);
  portEXIT_CRITICAL(&tg.mux);
}
