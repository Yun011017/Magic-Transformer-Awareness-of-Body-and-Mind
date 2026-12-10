# STEP 20：圓形 AMOLED 電子寵物測試

開發板：**Waveshare ESP32-S3-Touch-AMOLED-1.43C**（1.43 吋圓形 AMOLED，466×466，觸控、喇叭、麥克風）。
注意：和沒有 C 的 1.43 是不同板子，腳位不同，這裡的程式只適用 1.43C。
這支程式只用假資料，不需要接任何感測器，插上 USB 就能測。

![模擬畫面](preview.png)

由左到右：平穩、心跳瞬間、點寵物、點旁邊、緊張（電腦模擬畫面，實機顏色會更鮮豔）。

## 這塊板子怎麼操作

| 部位 | 說明 |
| --- | --- |
| USB-C | 供電、燒錄、Serial Monitor 都走這條線 |
| PWR 鍵 | 接上 USB 會自動開機；用電池時短按開機、長按關機 |
| BOOT 鍵 | 燒錄卡住時：按住 BOOT，再按 PWR（或重插 USB），放開 BOOT，再按上傳。這支程式裡也拿來切換模式 |
| LED | GPIO5，可自己控制；這支程式讓它跟著心跳閃 |
| 電池座 | 3.7 V 鋰電池（MX1.25 接頭，板子會自己充電），注意正負極 |
| 喇叭座 | MX1.25 接頭，板上有音訊晶片 ES8311 和功放 |
| 板上已內建 | 螢幕 CO5300（QSPI：CS 15、SCK 14、D0–D3 9–12、RST 13）、觸控 CST820（I2C 47/48、RST 16、INT 17）、雙麥克風、音訊（GPIO 38–42、46、18）、電池偵測（GPIO 4、7） |
| 外接 | 只拉出一組 I2C（47/48）、一組 UART、USB 的焊盤，沒有可直接接類比感測器的 ADC 腳 |

AMOLED 每個像素自己發光，黑色的地方完全不耗電，所以背景盡量用深色；
不要長時間顯示同一張很亮的靜止畫面，以免烙印。

## 1. 安裝（只需做一次）

1. Arduino IDE 2.x → 開發板管理員 → **esp32 by Espressif Systems** 3.x（官方範例用 3.3.0）
2. 程式庫管理員 → 搜尋安裝 **GFX Library for Arduino**（作者 Moon On Our Nation）

## 2. 開發板設定（工具選單）

| 選項 | 設定 |
| --- | --- |
| 開發板 | ESP32S3 Dev Module |
| USB CDC On Boot | Enabled |
| Flash Size | **8MB (64Mb)**（設成 16MB 會開機後不斷重開，螢幕全黑） |
| Partition Scheme | Huge APP (3MB No OTA/1MB SPIFFS) |
| PSRAM | **OPI PSRAM**（一定要開，畫面緩衝放在這裡） |

## 3. 上傳與測試

1. 開啟 `step20_amoled_pet.ino` → 上傳
2. 開 Serial Monitor（115200）會看到 `# STEP 20 AMOLED pet ready`，每次心跳印一行 `BPM:..,LEVEL:..`，每 5 秒印一次 fps
3. 測試項目：

| 動作 | 預期反應 |
| --- | --- |
| 什麼都不做 | 寵物呼吸、眨眼、四處張望；每次假心跳時寶石閃光、身體彈一下、放出光環 |
| 等約 12 秒 | 自動切換 Calm（青綠）→ Change（粉紅）→ Strong（紫）→ Change，心率跟著變 |
| 點寵物身體 | 跳兩下、瞇眼大笑、冒出三顆愛心 |
| 點旁邊 | 出現小星光，寵物眼睛看向你點的地方 |
| 按 BOOT 鍵 | 模式 AUTO → 固定 0 → 固定 1 → 固定 2 → AUTO（畫面最下面的小字會顯示） |

## 4. 出問題時

| 現象 | 處理 |
| --- | --- |
| 全黑，Serial 一直印 `Detected size(8192k) smaller than ... (16384k)` | Flash Size 設錯，改成 8MB |
| 全黑，Serial 印「螢幕初始化失敗」 | PSRAM 沒設成 OPI PSRAM |
| 還是全黑 | 先上傳 `../step20_screen_check`，看螢幕、觸控、LED 哪一個有反應 |
| 畫面上下顛倒 | 把程式開頭 `FLIP_180` 改成 `1` |
| 畫面上下偏移一條 | 回報給 Claude，要調整面板位移參數 |
| 點的位置和反應對不上 | 調整 `TOUCH_SWAP_XY`、`TOUCH_MIRROR_X`、`TOUCH_MIRROR_Y` |
| 上傳失敗、找不到序列埠 | 按住 BOOT → 按 PWR 或重插 USB → 放開 BOOT，再上傳 |
| 畫面太亮太耗電 | `setup()` 裡 `panel->setBrightness(200)` 改小（0～255） |

## 之後要接上的部分

- 把假資料換成真的 PPG／GSR／心跳脈衝。1.43C 沒有拉出 ADC 腳，做法二選一：原本的 ESP32-S3 繼續讀感測器，再用 UART 或 Wi-Fi 把數值傳給這塊板子；或在 I2C 焊盤接一顆 ADC 模組（例如 ADS1115）
- 和主程式 `magic_transformer` 合併，Wi-Fi 網頁照常使用
