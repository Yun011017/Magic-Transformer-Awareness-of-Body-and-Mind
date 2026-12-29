// ===== 魔法變身器 韌體設定 =====
// 腳位依照「後續成品規劃與現階段展示方式」第三節（ESP32-S3 Super Mini）
#pragma once

// ---------- 感測輸入（STEP 10） ----------
#define PIN_PPG_ADC 4  // PPG_OUT 經 100k/100k 分壓 + 100 nF
#define PIN_GSR_ADC 5  // GSR_OUT 經 100k/100k 分壓 + 100 nF
#define PIN_PULSE 6    // LM393 PULSE_OUT（4.7 kΩ 上拉改接 3V3！）

// ---------- 回饋輸出（STEP 11～13） ----------
#define PIN_MOTOR 7    // H9013 震動馬達驅動（經 330 Ω，Base–GND 10 kΩ，馬達並聯 1N4007）
#define PIN_SPEAKER 8  // PAM8403 音效（PWM → 1 kΩ/100 nF → 33 kΩ/1 kΩ → 1 µF）
#define PIN_WS2812 9   // WS2812B DATA（經 330 Ω）

// STEP 20：已拆除 1.44 吋 TFT，螢幕改用 AMOLED 板（GPIO 1、3、10–13 空出）

// ===== 版本切換（改這一行就好） =====
// 0：數據＋網頁版 —— 只讀 PPG／GSR／脈衝，經 Wi-Fi 傳到網頁（USB 供電，第一階段 Demo）
// 1：實體＋網頁版 —— 再加上燈環、喇叭、震動馬達回饋，可用電池供電（STEP 15 第二階段 Demo）
#define FULL_FEEDBACK 1

#if FULL_FEEDBACK
#define ENABLE_WS2812 1  // 需要安裝 Adafruit NeoPixel 函式庫
#define ENABLE_MOTOR 1
#define ENABLE_SPEAKER 0  // STEP 20：聲音改由 AMOLED 螢幕板負責，PAM8403 已拆除
#else
#define ENABLE_WS2812 0
#define ENABLE_MOTOR 0
#define ENABLE_SPEAKER 0
#endif
#define WS2812_COUNT 16   // 圓形燈環 16 顆
// 0～255。原本和 STEP 11 相同是 25，但用電池時燈環會干擾脈搏訊號（心率停住 20 多秒），所以調暗
#define WS2812_BRIGHT 10
#define GLOW_BASE 0.35f     // 兩次心跳之間的亮度（1 = 最亮）
#define GLOW_RISE_MS 200    // 心跳時慢慢變亮、變暗的時間，不要突然閃，電流才不會跳動
#define GLOW_FALL_MS 500

// 震動馬達：沒有 3 V 穩壓器，馬達正端接 5 V，以 PWM 限制平均電壓（STEP 12）
#define MOTOR_PWM_MIN 102  // 40%，約 2 V
#define MOTOR_PWM_MAX 153  // 60%，約 3 V，不可再調高
#define MOTOR_BUZZ_MS 150  // 每次心跳震動時間

// ---------- 卡住時的處理（crash_guard.h） ----------
#define WDT_TIMEOUT_MS 2000    // 看門狗時間（預設 5 秒）；真的卡死時約 4 秒重開，原本約 14 秒
#define CPU_MHZ 160            // 預設 240；降低尖峰耗電，減少供電不穩的機會

// ---------- Wi-Fi ----------
// WIFI_MODE_AP：ESP32 自己開熱點，手機／電腦連上後開 http://192.168.4.1（不需要網路，Demo 最穩）
// WIFI_MODE_STA：連到現有 Wi-Fi（例如手機熱點），IP 會印在 Serial Monitor，也可用 http://magic.local
#define USE_STA_MODE 0
#define AP_SSID "MagicTransformer"
#define AP_PASSWORD "12345678"  // 至少 8 個字元
#define AP_CHANNEL 1            // 熱點頻道
#define STA_SSID "your-wifi"
#define STA_PASSWORD "your-password"
#define MDNS_NAME "magic"
// 發射功率（AP 和 STA 都會套用）。這塊 Super Mini 用 8.5 dBm 實測可以開熱點、也連得上手機熱點。
// 距離不夠再往上調：WIFI_POWER_11dBm、WIFI_POWER_15dBm、WIFI_POWER_19_5dBm（函式庫的最大值）
#define WIFI_TX_POWER WIFI_POWER_8_5dBm

// ---------- 取樣與傳輸 ----------
#define SAMPLE_INTERVAL_MS 20  // 50 Hz，與 STEP 10 測試程式相同
#define WS_INTERVAL_MS 40      // 25 Hz 傳到網頁
#define SERIAL_PLOTTER 1       // 1：輸出 Serial Plotter 格式（STEP 10-1）

// ---------- 訊號換算 ----------
// ADC 分壓比例 0.5 → 還原 GSR_OUT 電壓要乘 2（STEP 10 分析）
#define GSR_DIVIDER 2.0f

// ---------- 心跳偵測 ----------
#define BEAT_REFRACTORY_MS 300  // 兩次心跳最短間隔，避免重複觸發
#define PULSE_STABLE_MS 20      // 脈衝要維持這麼久才算心跳，濾掉突波；調到 40～60 重播實機讀值沒有比較好

// ---------- 心率顯示值（heart_rate.h） ----------
#define HR_WINDOW_MS 12000     // 看最近多久的脈衝
#define HR_IBI_MIN_MS 500      // 心跳週期下限（120 BPM）
#define HR_IBI_MAX_MS 1400     // 心跳週期上限（約 43 BPM）
#define HR_MATCHES 4           // 至少幾個間隔符合同一個週期
#define HR_MATCH_RATIO 0.7f    // 而且要占全部間隔的比例
#define HR_TOLERANCE 0.15f     // 間隔和週期的容許誤差
#define HR_SHORT_RATIO 0.3f    // 比週期下限還短的間隔超過這個比例 = 手在動或雜訊，不採用
#define HR_FIRST_CONFIRM 3     // 第一個數字要連續幾次都差不多才顯示
#define HR_JUMP_RATIO 0.15f    // 和目前數字差超過這個比例，要連續確認才換
#define HR_JUMP_CONFIRM 4
#define HR_HOLD_WORN_MS 30000  // 戴著 GSR 指套、訊號不穩時，上一個可靠的數字最多保留多久
#define HR_HOLD_MS 8000        // 沒戴指套時最多保留多久
#define BEAT_FRESH_MS 8000     // 這麼久以內量到過可靠的心率，才跟著震
#define BEAT_FILL_MAX 2        // 漏拍時最多連續補震幾下，0 = 不補
#define BEAT_FILL_LATE 1.2f    // 超過心跳週期這麼多倍還沒有脈衝，就當作漏拍
#define BEAT_FILL_MERGE 0.4f   // 補完這麼多個週期內又來真的脈衝，算同一拍，不再震
#define HR_FORGET_MS 60000     // 超過這麼久就當成新的量測

// ---------- GSR 分級（GSR_OUT 與基準的電壓差，單位 V） ----------
// 實際 Grove GSR 感測器緊張時只變動約 0.1 V，所以改用絕對電壓差分級
#define GSR_BASELINE_MS 10000
// 戴好後先等穩定再自動建立基準（baseline_flow.h）
#define BASE_STEADY_MS 10000   // 心率可靠、指套電壓沒有漂移，要連續這麼久
#define BASE_STEADY_V 0.015f   // 這段時間電壓變動超過這麼多（V）就重新等
#define BASE_WAIT_MAX_MS 60000 // 一直不穩定的話，最多等這麼久就開始
#define GSR_LEVEL1 0.04f  // |ΔV| ≥ 0.04 V → 有變化
#define GSR_LEVEL2 0.10f  // |ΔV| ≥ 0.10 V → 變化明顯

// ---------- 手指套好、放好的判斷（wear_detect.h） ----------
// 開機後只亮彩色燈、不震動；GSR 指套套好、PPG 手指也放好，才震兩下，再開始心跳回饋
// 數值依 2026-12-27 在實機錄的讀值調整（firmware/tests/wear_detect 有同一段讀值的測試）
#define GSR_WEAR_TAU_S 2.0f           // 判斷用的平滑時間（秒）
#define GSR_MAX_STEP_MS 500           // 兩次取樣之間最多算過了這麼久
#define GSR_WARMUP_S 1.0f             // 開機後先取平均這麼多秒，這段時間還不能戴
#define GSR_WORN_DROP 0.014f          // 比沒戴時低這麼多（V）就算戴好（實測 0.012～0.020 都不會誤觸發）；沒戴就觸發就調大
#define GSR_DRIFT_V_PER_S 0.0002f     // 沒戴時允許的緩慢下降（實測開機後約 0.01 V／分鐘）
#define GSR_HOLD_S 120.0f             // 脈衝規律時，和這麼多秒以內剛開始有脈衝時的電壓比
#define GSR_HOLD_MARGIN 0.005f        // 這樣比的時候，扣掉飄移後還要低這麼多（V）；太小的話，只放手指也會觸發
#define GSR_HOLD_GAP_S 5.0f           // 停了這麼多秒以上才又有脈衝，算是重新開始
#define GSR_BACK_MARGIN 0.006f        // 回到離「戴上前的電壓」這麼近（V）就算拿下來
#define GSR_REMOVE_RISE 0.040f        // 戴著時快速回升這麼多（V）就算拿下來
#define GSR_FAST_TAU_S 0.3f           // 看有沒有正在回升用的平滑時間（秒）
#define GSR_RISING 0.005f             // 短時間平均比長時間平均高這麼多（V）＝正在回升，不觸發也不震
#define GSR_MUTE_RISE 0.015f          // 回升這麼多（V）就先不跟著震，可能正在拿下來
#define GSR_WORN_DRIFT_V_PER_S 0.001f // 戴著時允許的緩慢回升
#define WEAR_WINDOW_MS 10000   // 看最近多久的脈衝
#define WEAR_MATCHES 4         // 至少幾個間隔符合同一個心跳週期
#define WEAR_MATCH_RATIO 0.7f  // 而且要占全部間隔的比例
#define WEAR_TOLERANCE 0.15f   // 間隔和週期的容許誤差
#define WEAR_IBI_MIN_MS 500    // 心跳週期下限（120 BPM）
#define WEAR_IBI_MAX_MS 1300   // 心跳週期上限（約 46 BPM）
#define WEAR_STEADY_BEATS 3    // 觸發的當下，最近這麼多個間隔都不能短於心跳週期下限
#define WEAR_START_SINGLES 3   // 觸發的當下，至少這麼多個間隔剛好是一個心跳週期（沒漏拍）
#define WEAR_CONFIRM_MS 800    // 條件都成立後再等這麼久，電壓沒有回升才觸發
#define WEAR_STEADY_MS 2500    // 最後一次規律的脈衝要在這麼久以內
#define WEAR_BEAT_IBIS 3       // 戴著時，最近這麼多個間隔都不短才跟著震動、閃燈
#define WEAR_COLD_BEATS 8      // 剛通電、指套電壓還沒穩定時，連續這麼多個間隔都像心跳就算戴好
#define WEAR_COLD_BEATS_LONG 10 // 漏拍比較多時，改看這麼多個間隔
#define WEAR_COLD_MISSES 3     // 其中最多幾個有漏拍
#define GSR_SURE_WORN_V 3.225f // 穩定後一直低於這個電壓（V），開機後還沒看過沒戴的電壓時就當作戴著（實測沒戴 3.243～3.256、戴著 3.10～3.23）
#define GSR_OFF_TYPICAL_V 3.243f // 不知道沒戴時的電壓時，用這個判斷拿下來
#define GSR_OFF_BATTERY_V 3.37f  // 同上，用電池時（5 V 約高 4%，實測沒戴 3.34～3.39）
#define GSR_SURE_WORN_S 5.0f   // 要連續低這麼多秒，而且沒有在往上升
#define GSR_COLD_STEP_S 5.0f   // 每隔這麼多秒看指套電壓升了多少
#define GSR_COLD_RISE 0.008f   // 升不到這麼多（V）就算穩定（實測通電後約 1 分鐘）
#define GSR_COLD_FAST 0.05f    // 升超過這麼多（V）就確定是剛通電
#define GSR_COLD_MIN_S 75.0f   // 確定是剛通電時至少等這麼久，網頁也用這個倒數
#define GSR_COLD_MAX_S 90.0f   // 最多這麼久就回到平常的判斷
#define WEAR_LOST_CUFF_MS 180000   // 指套還在時放寬到這麼久：實測手指沒動，脈衝也會變弱、變亂
#define WEAR_LOST_MS 45000     // 超過這段時間沒有像心跳的脈衝 → 手指離開，回到彩色燈、停震動，等下一次戴好

// 手指還沒放好時的彩色燈
#define IDLE_LEVEL 140         // 亮度 0～255（再乘上 WS2812_BRIGHT），0 = 不亮
#define IDLE_TURN_MS 8000      // 彩虹轉一圈的時間

// 戴好時的歡迎效果
#define WELCOME_BUZZ_MS 200    // 每一下震動的時間
#define WELCOME_GAP_MS 200     // 兩下之間的間隔
#define WELCOME_MS 2000        // 彩色燈時間，結束後進入原本的心跳回饋
#define LED_INTERVAL_MS 20     // 燈環更新間隔
