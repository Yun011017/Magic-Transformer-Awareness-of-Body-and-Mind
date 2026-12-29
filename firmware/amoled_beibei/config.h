#pragma once
// ============================
// 圓形 AMOLED 貝貝：設定
// 開發板：Waveshare ESP32-S3-Touch-AMOLED-1.43C
// ============================

// ---------- 感測器板（原本的 magic_transformer 韌體）----------
// 螢幕板會連到感測器板開的 Wi-Fi 熱點，接收和網頁一樣的 WebSocket 資料
// 感測器板若改用 USE_STA_MODE 連手機熱點，這裡改成同一個熱點，SENSOR_HOST 改成 Serial Monitor 印出的 IP
#define SENSOR_SSID "MagicTransformer"
#define SENSOR_PASS "12345678"
#define SENSOR_HOST "192.168.4.1"
#define SENSOR_PORT 80
#define SENSOR_PATH "/ws"

#define SENSOR_LOST_MS 10000      // 超過這段時間沒收到資料才算斷線，之前先保留畫面

// ---------- 訊號分析（只給模擬數值和舊版感測器板用；新版由感測器板判斷）----------
#define NO_BEAT_TIMEOUT_MS 3000   // 超過這段時間沒心跳 = 手指離開
#define BOARD_HOLD_MS 30000       // 感測器板還有心率時，漏拍最多容許多久（和 HR_HOLD_WORN_MS 相同）
#define BASELINE_MS 10000         // 建立基準的時間
#define BASELINE_AUTO_MS 3000     // 手指放上幾秒後自動開始建立基準
#define GSR_LEVEL1 0.04f          // 和基準差多少 V 算「有變化」
#define GSR_LEVEL2 0.10f          // 和基準差多少 V 算「變化明顯」

// ※ 標「預設」的項目可以在網頁「螢幕設定」修改並同步，同步後以網頁設定為準；
//   這裡的值只在還沒同步過（或設定缺欄位）時使用

// ---------- 關心訊息的時間 ----------
#define CARE_TENSE_MS 12000       // 「變化明顯」持續多久，邀請一起深呼吸
#define CARE_BPM_HIGH 100         // 預設：心率超過多少算偏快
#define CARE_BPM_HIGH_MS 15000    // 偏快持續多久提醒休息
#define CARE_STRETCH_MS 600000    // 預設：每陪伴多久提醒起來伸展（10 分鐘）
#define CARE_ROTATE_MS 15000      // 平常的台詞多久換一句

// ---------- 畫面 ----------
#define FLIP_180 1        // 預設方向，1：USB 朝下時畫面為正；0：USB 朝上時為正
#define BRIGHTNESS 200    // 預設亮度 0～255
#define ECO_DIM_MS 30000   // 省電模式：閒置多久變暗
#define ECO_OFF_MS 120000  // 省電模式：閒置多久關螢幕

// 觸控方向（點的位置和反應對不上時再調整）
#define TOUCH_SWAP_XY  0
#define TOUCH_MIRROR_X 0
#define TOUCH_MIRROR_Y 0

// ---------- 板上固定腳位（1.43C 官方 bsp_config.h，不要改）----------
#define LCD_CS   15
#define LCD_SCK  14
#define LCD_D0   9
#define LCD_D1   10
#define LCD_D2   11
#define LCD_D3   12
#define LCD_RST  13
#define TP_SDA   47
#define TP_SCL   48
#define TP_RST   16
#define TOUCH_ADDR 0x15   // CST820
#define BOOT_BTN 0
#define BTN_HOLD_MS 1000     // 按住多久算長按
#define BTN_DOUBLE_MS 350    // 放開後多久內再按算按兩下
#define LED_PIN  5

// ---------- 聲音（ES8311 音訊晶片 + 功放，喇叭接板上的 MX1.25 喇叭座）----------
#define CODEC_EN   18     // 音訊晶片電源
#define PA_EN      46     // 功放開關
#define I2S_MCLK   38
#define I2S_BCLK   39
#define I2S_WS     40
#define I2S_DOUT   41     // 到 ES8311 的 DSDIN
#define CODEC_ADDR 0x18   // 和觸控共用 I2C
#define CODEC_VOLUME 0xBF // 晶片音量，0xBF = 0 dB；整體太小聲時可以加到 0xCB（+6 dB）
#define SOUND_BOOST 1.4f  // 音量 100% 時再放大幾倍；破音就調小
