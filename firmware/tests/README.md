# 各 STEP 測試程式

每個資料夾是一支獨立的 Arduino 程式，內容與報告《生理訊號類比處理與回饋電路之設計、實作與驗證》各 STEP 的程式相同。開發板選 ESP32S3 Dev Module，USB CDC On Boot 設為 Enabled。

| 資料夾 | STEP | 內容 | 需要的函式庫 |
| --- | --- | --- | --- |
| `step10_esp32_read` | 10 | 讀取 PPG_ADC、GSR_ADC、PULSE_OUT，輸出到 Serial Plotter | — |
| `wear_detect` | — | 在電腦上測試「手指套好、放好」的判斷，不需要板子（指令在 `test.cpp` 開頭） | — |
| `signal_log` | — | 在電腦上測試每 10 秒一筆的脈搏和計時紀錄，不需要板子（指令在 `test.cpp` 開頭） | — |
| `ws_join` | — | 在電腦上測試「把被拆開的 Wi-Fi 訊息接回來」，不需要板子（指令在 `test.cpp` 開頭） | — |
| `health_log` | — | 在電腦上測試健康紀錄的存檔、對時和累計，不需要板子（指令在 `test.cpp` 開頭） | — |
| `step11_ws2812b` | 11 | 燈環隨心跳亮起、GSR 決定顏色 | Adafruit NeoPixel |
| `step12_motor` | 12 | 每次心跳震動 150 ms，GSR 決定 PWM 40%～60% | — |
| `step13_speaker` | 13 | 每次心跳發短音，GSR 決定音高 200／500／1000 Hz；`TEST_MODE` 1 可單獨測喇叭 | — |
| `step18_tft` | 18 | 1.44 吋 TFT（ST7735S）顯示 PPG 波形、BPM、GSR | Adafruit GFX、Adafruit ST7735 and ST7789 |
| `step20_amoled_pet` | 20 | Waveshare 1.43C 圓形 AMOLED（466×466）2D 電子寵物：點擊互動、假心跳資料。開發板設定不同，見該資料夾 README | GFX Library for Arduino |
| `step20_screen_check` | 20 | 1.43C 螢幕、觸控、LED 診斷 | GFX Library for Arduino |
| `step21_ring_test` | 21 | 燈環診斷：用 5 種方式送資料，找出亂色是時序、Wi-Fi 還是線路造成的 | — |

STEP 15 的整合韌體（實體＋網頁版）在 `../magic_transformer/`。STEP 1～9、14、16、17 只有接線與量測，沒有程式。
