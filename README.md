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

ESP32-S3 ──Wi-Fi／WebSocket──→ 網頁延伸互動（3D 虛擬寵物、即時波形、基準與回顧）
```

最終成品分成兩部分：**手持式實體裝置**（貝殼外殼、圓形螢幕、燈光、聲音、震動、電池）與 **網頁延伸互動**（3D 虛擬寵物）。網頁不是材料沒到的替代品，而是成品的一部分；現階段先完成數位端，感測器到貨後只要換掉訊號來源。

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

## 快速開始：網頁 Demo

不需要任何硬體就能打開網頁（預設使用模擬訊號，W1／W2 設定對應 ADALM2000）：

```bash
cd web
python -m http.server 8000
# 打開 http://localhost:8000
```

網頁可以接三種訊號來源：

| 來源 | 怎麼用 | 適合 |
| --- | --- | --- |
| 模擬訊號 | 預設，右側面板調 W1 頻率與 W2 電壓 | 沒有硬體、保底 Demo |
| ESP32 Wi-Fi（WebSocket） | 連上 ESP32 熱點 `MagicTransformer`，開 http://192.168.4.1 | 正式展示、手機也能看 |
| ESP32 USB（Web Serial） | 用 localhost 開網頁，選 COM port | Wi-Fi 出問題時的備案 |

### 網頁放在哪裡？可以放 3D 模型嗎？

- **網頁存在 ESP32 的快閃記憶體（LittleFS）裡**，ESP32 自己開 Wi-Fi 熱點並當網頁伺服器，不需要網路。原始碼放在 `web/`，用 `tools/build_web_data.py` 壓縮後放進 `firmware/magic_transformer/data/` 上傳。整個網頁（含 three.js）壓縮後約 230 KB，4 MB 的 ESP32-S3 放得下。
- 也可以在電腦上開 `web/`，再透過 WebSocket 或 USB 連到 ESP32；兩種方式用的是同一份網頁。
- **3D 模型**：用 [three.js](https://threejs.org/)。內建一隻用程式產生的「貝殼小精靈」，會隨心跳彈跳、寶石閃光，GSR 變化越大貝殼開得越大、顏色與星光越明顯。想換成自己的模型，把 Blender 匯出的 `pet.glb`（建議 < 1 MB）放進 `web/models/` 即可，詳見 [web/models/README.md](web/models/README.md)。

## 目前進度

詳細數據見 [docs/experiment-log.md](docs/experiment-log.md)。

- [x] LTspice：PPG 測試訊號、RC 低通、非反相放大模擬
- [x] STEP 1～3：5 V 電源、1 V 參考電壓（實測 0.970 V）、LM358 緩衝
- [x] STEP 4：PPG 高通 330 kΩ / 1 µF，fc ≈ 0.482 Hz（實測增益 0.915）
- [x] STEP 5：非反相放大 ×11（整體實測 11.43 倍），發現示波器負載效應
- [x] STEP 6：PPG 低通 33 kΩ / 1 µF，fc ≈ 4.82 Hz（1.2 Hz 保留 91%、20 Hz 剩 24%）
- [x] STEP 7：LM393 比較器，VTH 1.036 V，輸出 1.2 Hz 方波
- [x] STEP 8：H9013 LED 驅動，LED 隨模擬心跳閃爍（純類比路徑）
- [x] STEP 9：GSR 低通 100 kΩ / 10 µF（τ = 1 s）+ 電壓追隨器
- [x] STEP 10：ADC 分壓電路、LM393 上拉改 3.3 V（待補 Serial Plotter 結果）
- [x] 網頁 Demo：3D 虛擬寵物、即時波形、Baseline／Perception／Exploration／Reflection 四階段
- [x] ESP32 韌體：ADC 讀取、中斷計算 BPM、GSR 基準分級、Wi-Fi + WebSocket、LittleFS 網頁（尚未實機燒錄）
- [ ] STEP 10-1～10-3：Serial Plotter → WebSocket → 網頁寵物連動（實機驗證）
- [ ] STEP 14：電池供電（可提前、獨立測試）
- [ ] STEP 11～13：WS2812B、震動馬達、PAM8403（韌體已預留，預設關閉）
- [ ] 實際感測器、GC9A01 圓形螢幕（等待到貨）
- [ ] 3D 列印貝殼外殼

## 時程

| 日期 | 目標 |
| --- | --- |
| 12/04–12/07 | 硬體：濾波／放大／比較器電路；軟體：模擬波形、ADC 讀取與分級；整合彩排 |
| **12/08** | **期中報告**：類比電路驗證 + Web Demo（[Demo 流程](docs/midterm-demo.md)） |
| 12/09–12/13 | Wi-Fi 實機驗證；加入燈光、喇叭、震動；電池供電測試 |
| 12/14–12/20 | 感測器與螢幕到貨後替換訊號來源；外殼建模與組裝 |
| 12/21–期末 | 使用者測試、成果影片與期末報告 |

## 目錄結構

```txt
web/                      網頁延伸互動（three.js 3D 寵物、波形、四階段流程）
  js/                     main / sources（模擬、WebSocket、Web Serial）/ signal / charts / pet3d
  models/                 放自訂的 pet.glb
  vendor/                 three.js r170（MIT）
firmware/
  magic_transformer/      ESP32-S3 Arduino 程式（config.h 設定腳位與 Wi-Fi）
    data/                 上傳到 LittleFS 的網頁（由 tools/build_web_data.py 產生）
tools/
  build_web_data.py       web/ → data/（含 gzip 壓縮）
  mock_esp32.py           在電腦上假裝成 ESP32，測試 WebSocket 模式
signals/
  generate_signals.py     產生擬真 PPG／GSR 階梯波形 CSV（Scopy Buffer 模式）
hardware/                 腳位表、BOM
docs/                     實驗紀錄摘要、期中 Demo 流程
simulation/               （待補）LTspice .asc 檔與模擬結果
enclosure/                （待補）3D 外殼模型
```

## 參考資料

- [PulseSensor 官方文件](https://pulsesensor.com/pages/start)
- [Seeed Studio：Grove GSR Sensor](https://wiki.seeedstudio.com/Grove-GSR_Sensor/)
- [TI LM358](https://www.ti.com/product/LM358)・[TI LM393](https://www.ti.com/product/LM393)
- [Espressif：ESP32-S3 ADC](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/adc/index.html)
- [ESP32Async／ESPAsyncWebServer](https://github.com/ESP32Async/ESPAsyncWebServer)
- [three.js](https://threejs.org/)・[arduino-littlefs-upload](https://github.com/earlephilhower/arduino-littlefs-upload)
