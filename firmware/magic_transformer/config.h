// ===== 魔法變身器 韌體設定 =====
// 腳位依照「後續成品規劃與現階段展示方式」第三節（ESP32-S3 Super Mini）
#pragma once

// ---------- 感測輸入（STEP 10） ----------
#define PIN_PPG_ADC     4   // PPG_OUT 經 100k/100k 分壓 + 100 nF
#define PIN_GSR_ADC     5   // GSR_OUT 經 100k/100k 分壓 + 100 nF
#define PIN_PULSE       6   // LM393 PULSE_OUT（4.7 kΩ 上拉改接 3V3！）

// ---------- 回饋輸出（STEP 11～13，現階段先不接） ----------
#define PIN_MOTOR       7   // S9013 震動馬達驅動
#define PIN_SPEAKER     8   // PAM8403 音效（PWM）
#define PIN_WS2812      9   // WS2812B DATA（經 330 Ω）
// GPIO 10～14：GC9A01 圓形螢幕（之後再加）

// 要啟用哪些回饋元件：接好、測試過再改成 1
#define ENABLE_WS2812   0   // 需要安裝 Adafruit NeoPixel 函式庫
#define ENABLE_MOTOR    0
#define ENABLE_SPEAKER  0
#define WS2812_COUNT    1

// ---------- Wi-Fi ----------
// WIFI_MODE_AP：ESP32 自己開熱點，手機／電腦連上後開 http://192.168.4.1（不需要網路，Demo 最穩）
// WIFI_MODE_STA：連到現有 Wi-Fi（例如手機熱點），IP 會印在 Serial Monitor，也可用 http://magic.local
#define USE_STA_MODE    0
#define AP_SSID         "MagicTransformer"
#define AP_PASSWORD     "12345678"        // 至少 8 個字元
#define STA_SSID        "your-wifi"
#define STA_PASSWORD    "your-password"
#define MDNS_NAME       "magic"

// ---------- 取樣與傳輸 ----------
#define SAMPLE_INTERVAL_MS   20   // 50 Hz，與 STEP 10 測試程式相同
#define WS_INTERVAL_MS       40   // 25 Hz 傳到網頁
#define SERIAL_PLOTTER       1    // 1：輸出 Serial Plotter 格式（STEP 10-1）

// ---------- 訊號換算 ----------
// ADC 分壓比例 0.5 → 還原 GSR_OUT 電壓要乘 2（STEP 10 分析）
#define GSR_DIVIDER     2.0f

// ---------- 心跳偵測 ----------
#define BEAT_REFRACTORY_MS   300  // 兩次心跳最短間隔，避免重複觸發
#define BEAT_TIMEOUT_MS      3000 // 超過 3 秒沒心跳 → 手指離開
#define BPM_AVG_COUNT        5

// ---------- GSR 分級（相對於基準的變化比例） ----------
#define GSR_BASELINE_MS      10000
#define GSR_LEVEL1           0.30f  // ≥ 30% → 有變化
#define GSR_LEVEL2           1.50f  // ≥ 150% → 變化明顯
#define GSR_FLOOR_V          0.10f
