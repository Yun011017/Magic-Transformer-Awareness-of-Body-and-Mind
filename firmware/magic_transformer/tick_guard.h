// ===== 防止系統計時跳掉而整個卡住 =====
// 五次停住，看門狗記下的位置大多在系統每 1 ms 的計時中斷裡（SysTickIsrHandler 往下）。
// 原廠的做法是「少算幾毫秒就補跑幾次」。如果計時器的數值突然跳掉，會變成補跑幾十億次，
// 兩個核心都出不來，直到看門狗重開。推測就是這樣停住的，還沒有直接證據。
// 這裡換成自己的中斷函式：差太多就先重讀一次，還是不對就對齊目前的數值，不補跑，並留下紀錄。
// 紀錄由主迴圈印成「# tick glitch」。寫法對照 ESP-IDF v5.5 的 components/freertos/port_systick.c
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

#define TICK_MAX_CATCHUP 1000   // 最多補跑幾個 tick（ms）；正常最多晚幾十 ms

struct TickGuard {
  uint32_t handled[2];            // 各核心處理到第幾個 tick
  volatile uint32_t misreads;     // 重讀一次就正常的次數
  volatile uint32_t jumps;        // 真的跳掉的次數
  volatile int32_t lastDiff;      // 最近一次差多少 tick
  volatile bool ready[2];
};
static DRAM_ATTR TickGuard tickGuard;

static inline __attribute__((always_inline)) uint32_t tickNow(systimer_hal_context_t* hal, uint32_t alarm) {
  return systimer_hal_get_counter_value(hal, SYSTIMER_COUNTER_OS_TICK) / systimer_ll_get_alarm_period(hal->dev, alarm);
}

static void IRAM_ATTR tickGuardIsr(void* arg) {
  systimer_hal_context_t* hal = (systimer_hal_context_t*)arg;
  uint32_t cpu = xPortGetCoreID();
  uint32_t alarm = SYSTIMER_ALARM_OS_TICK_CORE0 + cpu;
  do {
    systimer_ll_clear_alarm_int(hal->dev, alarm);
    uint32_t diff = tickNow(hal, alarm) - tickGuard.handled[cpu];
    if (diff > TICK_MAX_CATCHUP) {
      tickGuard.lastDiff = (int32_t)diff;
      uint32_t now = tickNow(hal, alarm);
      diff = now - tickGuard.handled[cpu];
      if (diff <= TICK_MAX_CATCHUP) {
        tickGuard.misreads = tickGuard.misreads + 1;
      } else {
        tickGuard.jumps = tickGuard.jumps + 1;
        tickGuard.handled[cpu] = now - 1;
        diff = 1;
        // 鬧鐘從目前的數值重新開始，不然往回跳之後會很久都不響
        uint32_t period = systimer_ll_get_alarm_period(hal->dev, alarm);
        systimer_ll_enable_alarm(hal->dev, alarm, false);
        systimer_ll_set_alarm_period(hal->dev, alarm, period);
        systimer_ll_apply_alarm_value(hal->dev, alarm);
        systimer_ll_enable_alarm(hal->dev, alarm, true);
      }
    }
    tickGuard.handled[cpu] += diff;
    while (diff--) xPortSysTickHandler();
  } while (systimer_ll_is_alarm_int_fired(hal->dev, alarm));
}

// 換掉目前這個核心的計時中斷函式
static void tickGuardInstall(void*) {
  uint32_t cpu = xPortGetCoreID();
  int intr = REG_READ(cpu ? INTERRUPT_CORE1_SYSTIMER_TARGET1_INT_MAP_REG : INTERRUPT_CORE0_SYSTIMER_TARGET0_INT_MAP_REG) & 0x1F;
  if (!esp_cpu_intr_has_handler(intr)) return;
  systimer_hal_context_t* hal = (systimer_hal_context_t*)esp_cpu_intr_get_handler_arg(intr);
  if (!hal || hal->dev != &SYSTIMER) return;   // 不是預期的中斷就不動它
  portDISABLE_INTERRUPTS();
  tickGuard.handled[cpu] = tickNow(hal, SYSTIMER_ALARM_OS_TICK_CORE0 + cpu);
  // 剛好有一個還沒處理的 tick，就留給新的函式補
  if (systimer_ll_is_alarm_int_fired(hal->dev, SYSTIMER_ALARM_OS_TICK_CORE0 + cpu)) tickGuard.handled[cpu]--;
  esp_cpu_intr_set_handler(intr, tickGuardIsr, hal);
  portENABLE_INTERRUPTS();
  tickGuard.ready[cpu] = true;
}

inline void tickGuardBegin() {
  esp_ipc_call_blocking(0, tickGuardInstall, nullptr);
  esp_ipc_call_blocking(1, tickGuardInstall, nullptr);
  Serial.printf("# tick guard: core0 %s, core1 %s\n", tickGuard.ready[0] ? "on" : "off", tickGuard.ready[1] ? "on" : "off");
}

// 主迴圈呼叫，有新的紀錄就印出來
inline void tickGuardReport() {
  static uint32_t seen = 0;
  uint32_t n = tickGuard.misreads + tickGuard.jumps;
  if (n == seen) return;
  seen = n;
  Serial.printf("# tick glitch: jumps %u, misreads %u, last diff %d ms\n", (unsigned)tickGuard.jumps, (unsigned)tickGuard.misreads, (int)tickGuard.lastDiff);
}

// 測試用：故意讓計時器跳掉（ms，可為負），看會不會停住
inline void tickGuardTest(int32_t ms) {
  systimer_hal_context_t hal = {};
  hal.dev = &SYSTIMER;
  uint64_t v = systimer_hal_get_counter_value(&hal, SYSTIMER_COUNTER_OS_TICK) + (int64_t)ms * 16000;
  systimer_ll_set_counter_value(hal.dev, SYSTIMER_COUNTER_OS_TICK, v);
  systimer_ll_apply_counter_value(hal.dev, SYSTIMER_COUNTER_OS_TICK);
}
