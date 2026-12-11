# Magic Transformer: Awareness of Body and Mind
# 魔法變身器＿身體與心靈的覺察

> 結合類比電路與生理感測的魔法互動裝置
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
| 類比電路 | RC 濾波、LM358 運算放大器、LM393 比較器、NPN 電晶體（H9013） |
| 控制 | ESP32-S3 Super Mini |
| 顯示 | 現階段：1.44" ST7735S TFT（128×128, SPI，STEP 18 測試）；最終：Waveshare ESP32-S3-Touch-AMOLED-1.43C 圓形觸控螢幕板（466×466，顯示＋聲音，STEP 20） |
| 燈光 | WS2812B RGB LED 燈環／單顆 |
| 音效 | 現階段：PAM8403 功放 + 8Ω 0.5W 喇叭（之後改由 AMOLED 螢幕板負責） |
| 觸覺 | 1027 扁平震動馬達 + 1N4007 保護二極體（5 V、PWM ≤ 60%） |
| 電源 | 3.7V 鋰電池、充電／5V 升壓模組、滑動開關；類比 5 V 經 10 Ω＋100 µF RC 濾波 |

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
- **3D 夥伴角色**：用 [three.js](https://threejs.org/) 程式建模的八款低多邊形魔法生物：月眠兔、泡泡螈、晶角龍、星鈴水母、芽芽靈、夢織蛾、浮光魟、晶殼蝸（`web/js/pets/`）。舞台左上角「選擇夥伴」可以切換。
  - 每一次心跳：水晶亮一下、身體微微脹一下。訊號強度越大，動作幅度與速度越大。
  - GSR 變化程度決定狀態：**平穩／有變化**是平靜（呼吸、漂浮、眨眼），**變化明顯**是安撫（鬧彆扭臉、縮起來、慢而深的呼吸、頭上一朵小雲）。
  - 點角色、完成基準或情境、「想開心的事」與「聽音樂」情境時是開心（^^ 眼、彈跳、冒小星星）。
  - 舞台右上角可以換場景：午後暖光小屋、薄荷晨光森林、夢幻星夜、魔法星空，以及八款角色專屬背景（`web/js/backgrounds.js`，圖片在 `web/bg/`）。
  - 配件目前在 `pets.html` 試做，確定後再放進首頁。

### 角色試做頁（`web/pets.html`）

```bash
cd web
python3 -m http.server 8000
# 打開 http://localhost:8000/pets.html
```

依參考圖用 three.js 程式建模的八隻低多邊形角色：月眠兔、泡泡螈、晶角龍、星鈴水母、芽芽靈、夢織蛾、浮光魟、晶殼蝸。展示頁可以切換角色、切換三種狀態（平靜／開心／安撫）、換背景與穿戴配件（見下方）、點角色看一次性回應、正面／微側／自由旋轉／縮放／重設鏡頭、展示模式（隱藏面板，Esc 回來）、模擬心率與激發程度、匯出 GLB 與 PNG。

| 檔案 | 內容 |
| --- | --- |
| `web/js/pets/core.js` | 共用材質（平面著色粉彩、亮面眼睛、平面腮紅、水晶）、幾何工具、五官 `buildFace`、角色基底 `Creature`（呼吸、漂浮、眨眼、狀態平滑過渡、心跳水晶亮度、激發程度） |
| `web/js/pets/species/*.js` | 每隻角色一個檔案：建模 `build()` 與各部位動作 `animate(P)` |
| `web/js/pets/data.js` | 角色資料表：編號、名稱、模型類別、預設場景、是否浮空、對白 |
| `web/js/pets/stage.js` | `PetStage` 舞台：相機自動取景（不裁到耳朵、翅膀、尾巴）、浮空光環與接觸陰影、點擊、縮圖、GLB 匯出、對外 API |
| `web/js/pets/demo.js` | 展示頁介面 |
| `web/js/pets/accessories.js` | 24 款角色專屬配件（每隻 3 款，依參考圖），以及配件共用的造型工具 |
| `web/js/pets/classic.js` | 原有的 9 款通用配件（青蛙帽、小熊帽、棒球帽、皇冠、花草花冠、耳機、墨鏡、愛心眼鏡、蝴蝶結），每隻角色都能戴 |
| `web/js/pets/scenes.js` | 3D 程式背景的初版（展示頁目前用 `web/bg/` 的背景圖） |

**背景與配件（`pets.html`）**

- 右上角「背景」：柔和淡紫（預設）、原有四款，加上八款角色專屬背景（月光雲海、淺海泡泡池、水晶山谷、幽藍星光水域、晨光森林、暮色花園、漂浮星河、露水苔蘚庭園）。目前角色的專屬背景會標「★推薦」，但不會自動切換；手動選的背景換角色、換配件都會保留。
- 左上角「選擇夥伴」旁的配飾轉盤：轉到哪一格、停下來就戴上那一款；再點一下中間那一格可以拿下。清單依目前角色顯示：「移除全部配件」、「專屬套裝」、角色自己的 3 款專屬配件、原有 9 款配件。
- 同一個位置（頭、臉、頭側、脖子、背、側邊、腰、尾巴、殼…）只能戴一件，不同位置可以一起戴。套用專屬套裝只會換掉同位置的配件。
- 每隻角色各自記住自己的配件（存在瀏覽器 localStorage），換角色不會沿用到別隻。

| 角色 | 專屬背景 | 專屬套裝 |
| --- | --- | --- |
| 月眠兔 | 月光雲海 | 小睡帽、星星項鍊、星紋短披風 |
| 泡泡螈 | 淺海泡泡池 | 透明泡泡頭罩、貝殼項鍊、珊瑚頭飾 |
| 晶角龍 | 水晶山谷 | 小皇冠、冒險短披風、斜背小包 |
| 星鈴水母 | 幽藍星光水域 | 星形髮夾、珍珠環、透明小圓帽 |
| 芽芽靈 | 晨光森林 | 小花頭飾、橡實斜背包、露珠項鍊 |
| 夢織蛾 | 暮色花園 | 月牙髮飾、小圍巾、星塵腰環 |
| 浮光魟 | 漂浮星河 | 波浪額飾、星形背飾、尾部小緞帶 |
| 晶殼蝸 | 露水苔蘚庭園 | 葉子小帽、殼側星形吊飾、小郵差包 |

**命名規則**：每隻角色的根節點是 `<id>_root`（例如 `dragon_root`），底下的 `motion` 群組負責共用的呼吸與漂浮。活動部位用英文小寫加左右：`ear_L`、`wing_R`、`gill_L1`、`tentacle_3`、`tail_2`、`fin_L`、`antenna_R`。水晶叫 `crystal`、`tail_crystal`。配件掛載點叫 `mount_<位置>`，例如 `mount_body`（臉所在那層的原點，貼身配件用）、`mount_tail`、`mount_shell`；穿戴後的配件節點叫 `acc_<配件 id>`。所有角色都面向 +Z，腳底在 y = 0，身高約 1 單位。

**對外 API**（`window.petAPI`，之後接感測器時呼叫）：

| 函式 | 作用 |
| --- | --- |
| `setPetState('calm' \| 'happy' \| 'comfort')` | 切換狀態，動作會平滑過渡 |
| `setHeartRate(bpm)` | 依心率自動觸發心跳（0 = 停止） |
| `triggerHeartbeat()` | 心跳一下：水晶亮一下、身體微微脹一下 |
| `setArousalLevel(0~1)` | 激發程度，平滑調整動作幅度與速度 |

狀態只是示範用的動作切換，不代表判斷使用者的情緒。

**GLB 匯出**：按「匯出目前角色 GLB」會下載目前角色的模型、材質、部位名稱與掛載點，只有當下的姿勢，**動畫沒有烘焙進檔案**。

## 目前進度

完整實驗報告見 [生理訊號類比處理與回饋電路之設計、實作與驗證](docs/report/生理訊號類比處理與回饋電路之設計、實作與驗證.md)。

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
- [x] STEP 19：電源 RC 濾波（10 Ω＋100 µF）、PPG 感測器改接 3.3 V、LM393 加 1 MΩ 遲滯，穩定心跳偵測
- [x] STEP 20：圓形 AMOLED 螢幕整合（Waveshare 1.43C，`firmware/amoled_beibei`），經 Wi-Fi 接收感測器資料，負責顯示與聲音
- [x] 網頁 Demo：3D 虛擬寵物、即時波形、Baseline／Perception／Exploration／Reflection 四階段
- [x] ESP32 韌體：ADC 讀取、中斷計算 BPM、GSR 基準分級、Wi-Fi + WebSocket、LittleFS 網頁（已實機燒錄）
- [ ] 3D 列印貝殼外殼

每一步的接線（加什麼、拆什麼、插哪個孔）見 [docs/report/接線核對.html](docs/report/接線核對.html)，各步驟測試程式在 [firmware/tests/](firmware/tests/)。

## 時程

| 日期 | 目標 |
| --- | --- |
| 12/04–12/07 | 硬體：濾波／放大／比較器電路；軟體：模擬波形、ADC 讀取與分級；整合彩排 |
| **12/08** | **階段 Demo**：類比電路驗證 + Web Demo（[Demo 流程](docs/midterm-demo.md)） |
| 12/09–12/13 | Wi-Fi 實機驗證；加入燈光、喇叭、震動；電池供電測試 |
| 12/14–12/20 | 感測器與螢幕到貨後替換訊號來源；外殼建模與組裝 |
| 12/21–期末 | 使用者測試、成果影片與期末報告 |

## 目錄結構

```txt
web/                      網頁延伸互動（three.js 3D 寵物、波形、四階段流程）
  js/                     main / sources（模擬、WebSocket、Web Serial）/ signal / charts / pet3d（首頁舞台，接上訊號）/ backgrounds
  js/pets/                八款魔法生物：core 共用架構、species 各角色、data 資料表、stage 舞台、demo 試做頁
  bg/                     舞台背景圖
  vendor/                 three.js r170（MIT）
firmware/
  magic_transformer/      ESP32-S3 Arduino 程式（config.h 設定腳位與 Wi-Fi）
    data/                 上傳到 LittleFS 的網頁（由 tools/build_web_data.py 產生）
  tests/                  各 STEP 的測試程式（STEP 10～13、18）
tools/
  build_web_data.py       web/ → data/（含 gzip 壓縮）
  mock_esp32.py           在電腦上假裝成 ESP32，測試 WebSocket 模式
signals/
  generate_signals.py     產生擬真 PPG／GSR 階梯波形 CSV（Scopy Buffer 模式）
hardware/                 腳位表、BOM
docs/                     實驗紀錄摘要、階段 Demo 流程、報告與接線核對網頁（docs/report/）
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
