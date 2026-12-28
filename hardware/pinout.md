# 接線與腳位表

## ESP32-S3 Super Mini

| ESP32-S3 | 接到 | 現階段 | 說明 |
| --- | --- | --- | --- |
| GND | 類比電路 GND | ✅ 要接 | ESP32 用 USB 供電、類比電路用 ADALM2000 供電，兩者**只共地** |
| GPIO 4 | PPG_ADC | ✅ 要接 | PPG_OUT → 100 kΩ → PPG_ADC → 100 kΩ → GND，PPG_ADC 對地 100 nF |
| GPIO 5 | GSR_ADC | ✅ 要接 | GSR_OUT → 100 kΩ → GSR_ADC → 100 kΩ → GND，GSR_ADC 對地 100 nF |
| GPIO 6 | LM393 PULSE_OUT | ✅ 要接 | **4.7 kΩ 上拉改接 3V3**，並先移除 STEP 8 的 H9013 LED 支路 |
| GPIO 7 | H9013 震動馬達 | 實體＋網頁版 | Base 經 330 Ω，Base–GND 10 kΩ，馬達並聯 1N4007；馬達接 5 V，PWM 上限 60%（平均約 3 V） |
| GPIO 8 | PAM8403 音效 | 實體＋網頁版 | PWM → 1 kΩ／100 nF 低通 → 33 kΩ／1 kΩ 衰減 → 1 µF → L-IN |
| GPIO 9 | WS2812B DIN | 實體＋網頁版 | 經 330 Ω；5 V 電源旁加 1000 µF；16 顆燈環 |
| GPIO 10～13、1、3 | 螢幕（STEP 18 先接 1.44 吋 ST7735S 測試，之後換 GC9A01） | 🧪 測試中 | SPI：CS 10、SDA 11、SCL 12、DC 13、RES 3、BLK 1 |

> 接上 GPIO 6 前，先用示波器確認 PULSE_OUT 最高電壓不超過 3.3 V（STEP 10 實測峰對峰 3.422 V，需確認最大值）。

## 類比電路節點（麵包板）

| 節點 | 位置／腳位 | 說明 |
| --- | --- | --- |
| W1 / PPG_RAW | 左側第 40 排 | ADALM2000 W1，模擬 PPG（1.2 Hz、100 mVpp、offset 1.5 V） |
| PPG_HPF | 左側第 42 排 | 330 kΩ + 1 µF 高通，fc ≈ 0.482 Hz，偏壓到 VREF |
| VREF | LM358 Pin 7 | 約 1 V（實測 0.970 V） |
| PPG_AMP | LM358 Pin 1 | 非反相放大 ×11（Rf 100 kΩ / Rg 10 kΩ 接 VREF） |
| PPG_OUT | 左側第 51 排 | 33 kΩ + 1 µF 低通，fc ≈ 4.82 Hz |
| VTH | LM393 Pin 2 | 10 kΩ 可變電阻，約 1 V（加入 ADC 分壓後理論建議約 0.86 V；PCB 第一塊板實測約 0.82 V 較好，每塊板要自己微調） |
| PULSE_OUT | LM393 Pin 1 | 開集極，4.7 kΩ 上拉 |
| W2 / GSR_RAW | — | ADALM2000 W2，Constant 模式 0.5～2 V |
| GSR_FILTER | — | 100 kΩ + 10 µF 低通，fc ≈ 0.159 Hz、τ = 1 s |
| GSR_OUT | 第二顆 LM358 Pin 1 | 電壓追隨器 |

## 電源

- 類比電路：5 V 單電源（ADALM2000 V+），每顆 IC 的 Pin 8–Pin 4 加 100 nF 去耦。
- ESP32-S3：USB 供電。
- 之後電池化：503040 鋰電池 3.7 V 600 mAh → 充電升壓模組 5 V → 滑動開關。
  升壓模組的 5 V **不要**和 ADALM2000 V+ 直接相連；ESP32 改電池供電前先拔 USB。
  1027 震動馬達額定 3 V：沒有 3 V 穩壓器，馬達接 5 V，以 PWM 工作週期上限 60% 限制平均電壓。
