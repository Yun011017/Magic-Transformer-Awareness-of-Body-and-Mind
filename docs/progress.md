# 進度與時程

專案總覽見 [主 README](../README.md)。

## 各步驟進度

完整實驗報告見 [生理訊號類比處理與回饋電路之設計、實作與驗證](report/生理訊號類比處理與回饋電路之設計、實作與驗證.md)。

- [x] LTspice：PPG 測試訊號、RC 低通、非反相放大模擬
- [x] STEP 1～3：5 V 電源、1 V 參考電壓（實測 0.970 V）、LM358 緩衝
- [x] STEP 4：PPG 高通 330 kΩ / 1 µF，fc ≈ 0.482 Hz（實測增益 0.915）
- [x] STEP 5：非反相放大 ×11（整體實測 11.43 倍），發現示波器負載效應
- [x] STEP 6：PPG 低通 33 kΩ / 1 µF，fc ≈ 4.82 Hz（1.2 Hz 保留 91%、20 Hz 剩 24%）
- [x] STEP 7：LM393 比較器，VTH 1.036 V，輸出 1.2 Hz 方波
- [x] STEP 8：H9013 LED 驅動，LED 隨模擬心跳閃爍（純類比路徑）
- [x] STEP 9：GSR 低通 100 kΩ / 10 µF（τ = 1 s）+ 電壓追隨器
- [x] STEP 10：ADC 分壓電路、LM393 上拉改 3.3 V，ESP32-S3 移到 C 板
- [x] STEP 11～13：WS2812B 燈環、震動馬達（5 V、PWM ≤ 60%）、PAM8403 喇叭
- [x] STEP 14：電池＋升壓模組供電（目前全部電路都由電池供電）
- [x] STEP 15：實體＋網頁整合展示（`config.h` 的 `FULL_FEEDBACK`）
- [x] STEP 16：實體 PPG 感測器，S 直接接 PPG_RAW 不分壓（PPG_RAW 約 60.9 mVpp）
- [x] STEP 17：實體 Grove GSR 感測器；GSR 分級改為與基準的電壓差（0.04 V 有變化、0.10 V 變化明顯）
- [x] STEP 18：1.44" TFT 測試，主程式加入螢幕顯示（`config.h` 的 `ENABLE_TFT`）；目前這顆螢幕 GND 焊盤脫落
- [ ] STEP 19（尚未接線）：電源 RC 濾波（10 Ω＋100 µF）、PPG 感測器改接 3.3 V、LM393 加 1 MΩ 遲滯，穩定心跳偵測
- [x] STEP 20：圓形 AMOLED 螢幕整合（Waveshare 1.43C，`firmware/amoled_beibei`），經 Wi-Fi 接收感測器資料，負責顯示與聲音，拆除 STEP 13 的 PAM8403 與喇叭、STEP 8 的 LED 小燈支路、STEP 18 的 TFT
- [x] 網頁 Demo：3D 虛擬寵物、即時波形、Baseline／Perception／Exploration／Reflection 四階段
- [x] ESP32 韌體：ADC 讀取、中斷計算 BPM、GSR 基準分級、Wi-Fi + WebSocket、LittleFS 網頁（已實機燒錄）
- [x] 3D 列印貝殼外殼（已印出，檔案與組裝說明見 [hardware/enclosure](../hardware/enclosure/README.md)）

每一步的接線（加什麼、拆什麼、插哪個孔）見 [docs/report/接線核對.html](report/接線核對.html)，各步驟測試程式在 [firmware/tests/](../firmware/tests/)。

## 時程

| 日期 | 目標 |
| --- | --- |
| 12/04–12/07 | 硬體：濾波／放大／比較器電路；軟體：模擬波形、ADC 讀取與分級；整合彩排 |
| **12/08** | **階段 Demo**：類比電路驗證 + Web Demo（[Demo 流程](midterm-demo.md)） |
| 12/09–12/13 | Wi-Fi 實機驗證；加入燈光、喇叭、震動；電池供電測試 |
| 12/14–12/20 | 感測器與螢幕到貨後替換訊號來源；外殼建模與組裝 |
| 12/21–期末 | 使用者測試、成果影片與期末報告 |
