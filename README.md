# Magic Transformer: Awareness of Body and Mind
# 魔法變身器＿身體與心靈的覺察

> 結合類比電路與生理感測的魔法互動裝置（原提案名稱：身體共鳴）
> 115-1 類比電子學實務 期末專題（第一組）

以魔法少女變身器為靈感的貝殼造型互動裝置。使用者把手指放上感測區，裝置透過 **PPG 脈搏** 與 **GSR 皮膚電活動** 感測，經 **類比電路** 濾波、放大與比較後，由 ESP32-S3 轉換成寶石燈光、螢幕動畫、音效與震動，讓人直覺感受自己的身體變化，提升身體覺察（Body Awareness），呼應 SDG 3「健康與福祉」。

裝置呈現的是「生理訊號變化程度」，不用來判定情緒或診斷疾病。

## 系統架構

```txt
PPG 感測器 → RC 濾波／LM358 放大 → ESP32-S3 ADC → 脈搏與動畫回饋
                          └→ LM393 比較器 → 一般 LED 脈搏閃爍（不經 MCU）

GSR 感測器 → RC 低通／LM358 緩衝 → ESP32-S3 ADC → 寶石顏色、亮度、音效與震動
```

兩條燈光路徑：
1. **一般 LED**：由 LM393 比較器直接驅動，展示純類比的脈搏偵測。
2. **WS2812B RGB 寶石燈**：由 ESP32-S3 依 PPG 節奏與 GSR 相對基準的變化控制。

## 主要元件

| 類別 | 元件 |
| --- | --- |
| 感測 | PulseSensor Amped（PPG）、Grove GSR Sensor |
| 類比電路 | RC 濾波、LM358 運算放大器、LM393 比較器、NPN 電晶體（9013／2N3904） |
| 控制 | ESP32-S3 Super Mini |
| 顯示 | 1.28" GC9A01 圓形 IPS 螢幕（240×240, SPI） |
| 燈光 | WS2812B RGB LED 燈環／單顆 |
| 音效 | PAM8403 功放 + 8Ω 0.5W 喇叭 |
| 觸覺 | 1027 扁平震動馬達 + 1N5819 保護二極體 |
| 電源 | 3.7V 鋰電池、充電／5V 升壓模組、滑動開關 |

## 互動流程

1. **Baseline｜建立基準**：放上手指，記錄靜止狀態下的 PPG 與 GSR 作為個人基準。
2. **Perception｜即時感知**：「共鳴連結成功！」寶石隨脈搏閃爍，GSR 偏離基準時改變顏色與亮度。
3. **Exploration｜情境探索**：不同情境下觀察訊號變化，搭配角色動畫與音效。
4. **Reflection｜結果回顧**：螢幕顯示本次脈搏節奏與 GSR 變化摘要。

## 目前進度

- [x] LTspice：PPG 測試訊號（`SINE(1 0.1 1.2)`，1.2 Hz ≈ 72 BPM）
- [x] LTspice：RC 低通（10 kΩ / 1 µF，fc ≈ 15.9 Hz，1.2 Hz 延遲約 10 ms）
- [x] LTspice：非反相放大（Rf = Rg = 10 kΩ，以 1 V 為參考，增益 2）
- [ ] LTspice／實體：LM393 比較器 + LED 脈搏閃爍
- [ ] 改以電腦產生 PPG／GSR 模擬訊號輸入麵包板
- [ ] ESP32-S3：ADC 讀取、BPM 計算、GSR 基準與低／中／高分級
- [ ] WS2812B 寶石燈連動
- [ ] 螢幕、音效、震動整合
- [ ] 3D 列印貝殼外殼

## 時程

| 日期 | 目標 |
| --- | --- |
| 12/04–12/07 | 硬體：濾波／放大／比較器電路；軟體：模擬波形、ADC 讀取與分級；整合彩排 |
| **12/08** | **期中報告**：Baseline + Perception、LTspice 與實測波形對照 |
| 12/09–12/13 | 加入螢幕、喇叭、震動 |
| 12/14–12/20 | Exploration／Reflection 流程、外殼建模與組裝 |
| 12/21–期末 | 使用者測試、成果影片與期末報告 |

## 建議目錄結構

```txt
firmware/      ESP32-S3 程式（ADC、訊號分析、回饋控制）
simulation/    LTspice .asc 檔與模擬結果
signals/       電腦產生的 PPG／GSR 測試波形
hardware/      接線圖、腳位表、BOM
enclosure/     3D 外殼模型
docs/          實驗紀錄、報告與圖片
```

## 參考資料

- [PulseSensor 官方文件](https://pulsesensor.com/pages/start)
- [Seeed Studio：Grove GSR Sensor](https://wiki.seeedstudio.com/Grove-GSR_Sensor/)
- [TI LM358](https://www.ti.com/product/LM358)・[TI LM393](https://www.ti.com/product/LM393)
- [Espressif：ESP32-S3 ADC](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/adc/index.html)

## 成員

- 林芸萱：生理感測、訊號濾波與放大
- 馮妍禎：互動回饋、比較器與驅動電路、外觀設計
