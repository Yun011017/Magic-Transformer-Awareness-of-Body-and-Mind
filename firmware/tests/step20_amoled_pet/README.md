# STEP 20：圓形 AMOLED 電子寵物測試

開發板：**Waveshare ESP32-S3-Touch-AMOLED-1.43**（1.43 吋圓形 AMOLED，466×466，觸控）。
這支程式只用假資料，不需要接任何感測器，插上 USB 就能測。

![模擬畫面](preview.png)

由左到右：平穩、心跳瞬間、點寵物、點旁邊、緊張（電腦模擬畫面，實機顏色會更鮮豔）。

## 這塊板子怎麼操作

| 部位 | 說明 |
| --- | --- |
| USB-C | 供電、燒錄、Serial Monitor 都走這條線 |
| BOOT 鍵 | 燒錄卡住時：按住 BOOT，按一下 RESET，放開 BOOT，再按上傳。這支程式裡也拿來切換模式 |
| RESET 鍵 | 重新啟動 |
| 電池座 | 3.7 V 鋰電池（板子會自己充電），接電池時要注意正負極 |
| 板上已內建 | 螢幕（QSPI，GPIO 9–14、21）、觸控 FT3168（I2C，GPIO 47/48）、陀螺儀 QMI8658、時鐘 PCF85063、TF 卡槽 |
| 外接可用腳位 | GPIO 0–7、16–18、38–41（和 TF 卡共用）、45–46；GPIO4 已接電池電壓偵測 |

AMOLED 每個像素自己發光，黑色的地方完全不耗電，所以背景盡量用深色；
不要長時間顯示同一張很亮的靜止畫面，以免烙印。

## 1. 安裝（只需做一次）

1. Arduino IDE 2.x → 開發板管理員 → **esp32 by Espressif Systems** 3.x（官方範例用 3.3.x）
2. 程式庫管理員 → 搜尋安裝 **GFX Library for Arduino**（作者 Moon On Our Nation）

## 2. 開發板設定（工具選單）

| 選項 | 設定 |
| --- | --- |
| 開發板 | ESP32S3 Dev Module |
| USB CDC On Boot | Enabled |
| Flash Size | 16MB (128Mb) |
| Partition Scheme | 16M Flash (3MB APP/9.9MB FATFS) |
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
| 全黑，Serial 印「螢幕初始化失敗」 | PSRAM 沒設成 OPI PSRAM |
| 全黑或畫面左右偏一條、邊緣有雜訊 | 板子用的是另一種面板，把程式開頭 `PANEL_IS_SH8601` 改成 `1` |
| 點的位置和反應對不上（例如點右邊寵物看左邊） | 調整 `TOUCH_SWAP_XY`、`TOUCH_MIRROR_X`、`TOUCH_MIRROR_Y` |
| 上傳失敗、找不到序列埠 | 按住 BOOT → 按 RESET → 放開 BOOT，再上傳；上傳完按 RESET |
| 畫面太亮太耗電 | `setup()` 裡 `panel->setBrightness(200)` 改小（0～255） |

## 之後要接上的部分

- 把假資料換成真的 PPG／GSR／心跳脈衝（要改腳位：PPG 不能用 GPIO4）
- 和主程式 `magic_transformer` 合併，Wi-Fi 網頁照常使用
