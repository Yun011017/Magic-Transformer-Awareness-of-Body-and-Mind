# Magic Transformer: Awareness of Body and Mind
# 魔法變身器＿身體與心靈的覺察

> 結合類比電路與生理感測的魔法互動裝置
> 115-1 類比電子學實務 期末專題（第一組）

以魔法少女變身器為靈感的貝殼造型互動裝置。使用者把手指放上感測區，裝置透過 **PPG 脈搏** 與 **GSR 皮膚電活動** 感測，經 **類比電路** 濾波、放大與比較後，由 ESP32-S3 轉換成寶石燈光、螢幕動畫、音效與震動，讓人直覺感受自己的身體變化，提升身體覺察（Body Awareness），呼應 SDG 3「健康與福祉」。

裝置呈現的是「生理訊號變化程度」，不用來判定情緒或診斷疾病。

## 線上試玩

不用安裝，打開網址就能用（沒有硬體時會用模擬訊號）：

- **魔法變身器主頁**：https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/
- **角色、配件與背景展示（pets.html）**：https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/pets.html
- **3D 列印輸出平台（print.html）**，專門支援 3D 列印模型檔案（3MF、STL、STEP）：https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/print.html
- **列印平台使用教學（print-guide.html）**，用圖示說明操作步驟和每個按鈕：https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/print-guide.html

網站由 GitHub Actions 自動發布（`.github/workflows/pages.yml`），`web/` 合併到 main 後約一兩分鐘就會更新。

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
| 顯示 | STEP 18 曾以 1.44" ST7735S TFT（128×128, SPI）測試，STEP 20 拆除；最終：Waveshare ESP32-S3-Touch-AMOLED-1.43C 圓形觸控螢幕板（466×466，顯示＋聲音，STEP 20） |
| 燈光 | WS2812B RGB LED 燈環／單顆 |
| 音效 | 由 AMOLED 螢幕板內建音訊負責（STEP 20）；STEP 13 的 PAM8403 功放 + 喇叭已拆除 |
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

- **網頁存在 ESP32 的快閃記憶體（LittleFS）裡**，ESP32 自己開 Wi-Fi 熱點並當網頁伺服器，不需要網路。原始碼放在 `web/`，用 `tools/build_web_data.py` 壓縮後放進 `firmware/magic_transformer/data/` 上傳。ESP32 上只放主頁和角色頁，大張背景圖會自動縮小，合計約 1.1 MB，放得進 1.4 MB 的分割區；3D 列印平台只在 GitHub Pages 上使用。
- 也可以在電腦上開 `web/`，再透過 WebSocket 或 USB 連到 ESP32；兩種方式用的是同一份網頁。
- **3D 夥伴角色**：用 [three.js](https://threejs.org/) 程式建模的九款低多邊形魔法生物：貝貝（最早的貝殼小精靈）、月眠兔、泡泡螈、晶角龍、星鈴水母、芽芽靈、夢織蛾、浮光魟、晶殼蝸（`web/js/pets/`）。舞台左上角「選擇夥伴」可以切換。
  - 每一次心跳：水晶亮一下、身體微微脹一下。訊號強度越大，動作幅度與速度越大。
  - GSR 變化程度決定狀態：**平穩／有變化**是平靜（呼吸、漂浮、眨眼），**變化明顯**是安撫（鬧彆扭臉、縮起來、慢而深的呼吸、頭上一朵小雲）。
  - 點角色、完成基準或情境、「想開心的事」與「聽音樂」情境時是開心（^^ 眼、彈跳、冒小星星）。
  - 舞台右上角可以換場景：午後暖光小屋、薄荷晨光森林、夢幻星夜、魔法星空，以及八款角色專屬背景（貝貝推薦魔法星空；`web/js/backgrounds.js`，圖片在 `web/bg/`）。
  - 舞台左上角「配件」：和 `pets.html` 同一個面板（套裝區＋單品背包），搭配也存在同一份 localStorage，兩頁會同步。

### 角色試做頁（`web/pets.html`）

```bash
cd web
python3 -m http.server 8000
# 打開 http://localhost:8000/pets.html
```

依參考圖用 three.js 程式建模的九隻低多邊形角色：貝貝、月眠兔、泡泡螈、晶角龍、星鈴水母、芽芽靈、夢織蛾、浮光魟、晶殼蝸。展示頁可以切換角色、切換三種狀態（平靜／開心／安撫）、換背景與穿戴配件（見下方）、點角色看一次性回應、正面／微側／自由旋轉／縮放／重設鏡頭、展示模式（隱藏面板，Esc 回來）、模擬心率與激發程度、匯出 GLB 與 PNG。

| 檔案 | 內容 |
| --- | --- |
| `web/js/pets/core.js` | 共用材質（平面著色粉彩、亮面眼睛、平面腮紅、水晶）、幾何工具、五官 `buildFace`、角色基底 `Creature`（呼吸、漂浮、眨眼、狀態平滑過渡、心跳水晶亮度、激發程度） |
| `web/js/pets/species/*.js` | 每隻角色一個檔案：建模 `build()` 與各部位動作 `animate(P)` |
| `web/js/pets/data.js` | 角色資料表：編號、名稱、模型類別、預設場景、是否浮空、對白 |
| `web/js/pets/stage.js` | `PetStage` 舞台：相機自動取景（不裁到耳朵、翅膀、尾巴）、浮空光環與接觸陰影、點擊、縮圖、GLB 匯出、對外 API |
| `web/js/pets/demo.js` | 展示頁介面 |
| `web/js/pets/outfit_ui.js`、`web/outfit.css` | 配件面板（套裝區＋單品背包、分類、清空、收合、換下提示），首頁和展示頁共用 |
| `web/js/pets/accessories.js` | 單品資料 `ITEMS`（48 款：穩定 id、名稱、主要分類、主題標籤、佔用位置 `zones`、`build(a)` 模型）、套裝資料 `SETS`（16 套：id、名稱、推薦角色、單品 id）、分類 `CATEGORIES`，以及配件共用的造型工具 |
| `web/js/pets/fit.js` | 每隻角色的適配資料：頭頂／額頭／脖子／腰／背／側邊／下方／頭頂上方的高度，角、觸角、翅膀、腳、尾巴、螺殼等部位的掛法；沒有該部位時改用替代掛法 |
| `web/js/pets/scenes.js` | 3D 程式背景的初版（展示頁目前用 `web/bg/` 的背景圖） |

### 圓形螢幕滑動試玩（`web/tilt.html`）

圓形螢幕互動的原型：傾斜螢幕時，簡化版貝貝往低處滑，碰到圓框會被微微壓扁再彈回來，不會跑出螢幕。手機用水平儀（要 https 網址並允許動作感測），電腦用拖曳或方向鍵。

| 檔案 | 內容 |
| --- | --- |
| `web/js/tilt/softpet.js` | 軟身體的物理（466×466 座標，純數學，之後可改寫成韌體） |
| `web/js/tilt/draw.js` | 角色、表情與背景 |
| `web/js/tilt/sensor.js` | 手機水平儀、設為水平 |
| `web/js/tilt/app.js`、`web/tilt.css` | 頁面操作與樣式 |

螢幕板 1.43C 沒有內建加速度計，實機要另外接一顆（例如接在螢幕板的 I2C）。

### 3D 列印輸出平台（`web/print.html`）

專門支援 3D 列印模型檔案的平台，和角色展示頁分開。選好角色、配件和表情（平靜、開心、安撫）後，自動整理成可以列印的實心模型：以一體成型為主，大件又突出的配件分開印並加上接榫；單位是 mm，可調整成品高度與底座，匯出 3MF（含顏色）、STL，或給 CAD 軟體編輯的 STEP（.stp）。所有計算都在瀏覽器裡完成，不會上傳任何資料。

| 檔案 | 內容 |
| --- | --- |
| `web/js/print/app.js`、`viewer.js`、`labels.js`、`web/print.css` | 介面、3D 預覽與零件名稱 |
| `web/print-guide.html`、`web/guide.css`、`web/guide/`、`web/js/print/guide.js` | 使用教學的內容、樣式、圖示，以及平台上的「使用教學」視窗（內容讀 `print-guide.html`，只要改那一份） |
| `web/js/print/source.js` | 從 `PetStage` 取出角色與配件的網格 |
| `web/js/print/shape.js` | 列印前的造型調整：貝貝收進殼內、浮光魟的實心身體 |
| `web/js/print/engine.js`、`geom.js`、`worker.js` | 加厚、修鈍尖端、補連接、合併與分件（在 Web Worker 執行，布林運算用 `web/vendor/manifold/`） |
| `web/js/print/export.js` | 輸出 3MF、STL |
| `web/js/print/step.js` | 輸出 STEP（.stp）：化簡、合併同平面的三角形、寫成有名字和顏色的封閉實體 |

**背景與配件（`pets.html`）**

- 右上角「背景」：柔和淡紫（預設）、原有四款，加上八款角色專屬背景（月光雲海、淺海泡泡池、水晶山谷、幽藍星光水域、晨光森林、暮色花園、漂浮星河、露水苔蘚庭園）。目前角色的推薦背景會標「★推薦」，但不會自動切換；手動選的背景換角色、換配件都會保留。
- 左上角「配件」按鈕打開配件面板，分兩頁：
  - **套裝**：16 套卡片（縮圖、名稱、件數、推薦角色、完整穿戴狀態）。點一下就把目前角色身上的配件整套換成這一套（不會跟其他套裝疊穿）；任何角色都能穿任何一套，目前角色推薦的排在前面。
  - **單品**：背包格子，分類有全部、頭飾、臉部飾品、衣服、頸部／腰部、背部／側掛、道具、尾部／下方。每件只屬於一個主要分類。點一下穿上，再點一下拿下。
  - 下方顯示目前搭配（某一套完整穿戴，或「自訂搭配」）與「清空配件」；「收合」或點舞台空白處就關起來。
- 混搭規則：每件單品有自己佔用的位置（頭頂、額頭、頭側、頭頂上方、泡泡頭罩、脖子、胸前、腰、背、左側、右側、尾巴、腳、翅膀／耳朵夾、角／觸角…）。只有位置重疊的才會互相替換，被換下時上方會跳出小提示。套用套裝則是整套替換；想混搭不同系列，可以在套用後到單品區自己加減。
- 換角色會保留目前的搭配，依新角色的身形重新調整位置；新角色身上剛好衝突的那件會暫時不顯示，換回來又會出現。
- 沒有角、尾巴、翅膀、殼的角色會改用替代掛法：角套與線軸改戴在細頭箍上的成對小柱、尾部配件改掛在身體後下方的小支架、雨靴改成掛在身體下方、遮棚與星盤改架在頭頂後方、月牙維修夾改成側邊小支架。
- 搭配、角色與背景都存在瀏覽器 localStorage，重新整理會還原；已經移除的舊配件 id 會自動略過。

**單品縮圖：情境式物品圖示（剪影穿戴預覽）**

單品區的每張卡片都用「情境式物品圖示」（contextual item icon，也叫剪影穿戴預覽／ghost silhouette）：配件畫在目前角色的淡色剪影上，一眼就看得出它戴在哪個部位。

![情境式物品圖示的組成](docs/design/icon_anatomy.png)

- 卡片由四層疊起來：① 淡紫色卡片底 → ② 幽靈剪影（目前角色、半透明單色，只用來指出部位）→ ③ 配件本體（全彩，是視覺焦點）→ ④ 名稱與穿戴狀態（穿上時出現 ✓、外框變紫色）。
- 設計原則：剪影只負責「定位」，所以顏色淡、不畫五官細節；配件負責「辨識」，所以保持全彩。兩者對比清楚，剪影不會搶走配件的焦點。
- 做法（`PetStage.renderItemThumbs`，`web/js/pets/stage.js`）：離屏建立目前角色並把配件掛上去，角色放在另一個圖層；先用 `overrideMaterial`（`#cbbfe8`、不透明度 0.5 的單色材質）只畫角色那一層當剪影，不清除畫面再正常畫配件那一層，最後輸出成 PNG 縮圖。相機從斜上方拍，項鍊、腰帶這類一圈的配件才看得出是環。換角色時縮圖會依新角色重畫。

| 推薦角色 | 專屬背景 | 第一批套裝 | 第二批套裝（職人主題） |
| --- | --- | --- | --- |
| 貝貝 | 魔法星空 | — | — |
| 月眠兔 | 月光雲海 | 星夜好眠：小睡帽、星星項鍊、星紋短披風 | 月亮維修員：星星工作燈、工具圍兜、月牙維修夾 |
| 泡泡螈 | 淺海泡泡池 | 泡泡潛水：透明泡泡頭罩、貝殼項鍊、珊瑚頭飾 | 泡泡汽水師：螺旋吸管夾、汽水氣泡罐、尾部泡泡輪 |
| 晶角龍 | 水晶山谷 | 小小冒險家：小皇冠、冒險短披風、斜背小包 | 焦糖爆米花師：爆米花角套、點心托盤圍裙、尾部攪糖匙 |
| 星鈴水母 | 幽藍星光水域 | 星光小禮帽：星形髮夾、珍珠環、透明小圓帽 | 深海廣播員：訊號天線、收音調頻環、觸手麥克風 |
| 芽芽靈 | 晨光森林 | 晨露花園：小花頭飾、橡實斜背包、露珠項鍊 | 雨滴收集員：透明集雨傘、雙側露水瓶、小雨靴 |
| 夢織蛾 | 暮色花園 | 暮色月光：月牙髮飾、小圍巾、星塵腰環 | 夢境裁縫師：觸角線軸套、裁縫工具腰帶、翅膀量尺夾 |
| 浮光魟 | 漂浮星河 | 星河漫遊：波浪額飾、星形背飾、尾部小緞帶 | 星圖測繪員：背部星盤、折疊星圖、尾部指南針 |
| 晶殼蝸 | 露水苔蘚庭園 | 苔蘚郵差：葉子小帽、殼側星形吊飾、小郵差包 | 移動點心屋：螺殼遮棚、可頌展示櫃、迷你烤箱門 |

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
- [ ] STEP 19（尚未接線）：電源 RC 濾波（10 Ω＋100 µF）、PPG 感測器改接 3.3 V、LM393 加 1 MΩ 遲滯，穩定心跳偵測
- [x] STEP 20：圓形 AMOLED 螢幕整合（Waveshare 1.43C，`firmware/amoled_beibei`），經 Wi-Fi 接收感測器資料，負責顯示與聲音，拆除 STEP 13 的 PAM8403 與喇叭、STEP 8 的 LED 小燈支路、STEP 18 的 TFT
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
  js/pets/                九款魔法生物：core 共用架構、species 各角色、data 資料表、stage 舞台、demo 試做頁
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
  pcb/                    圓形類比訊號板（KiCad）
  enclosure/              3D 列印外殼：上蓋＋底殼（CadQuery，STL／STEP）
docs/                     實驗紀錄摘要、階段 Demo 流程、報告與接線核對網頁（docs/report/）
simulation/               （待補）LTspice .asc 檔與模擬結果
```

## 參考資料

- [PulseSensor 官方文件](https://pulsesensor.com/pages/start)
- [Seeed Studio：Grove GSR Sensor](https://wiki.seeedstudio.com/Grove-GSR_Sensor/)
- [TI LM358](https://www.ti.com/product/LM358)・[TI LM393](https://www.ti.com/product/LM393)
- [Espressif：ESP32-S3 ADC](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/adc/index.html)
- [ESP32Async／ESPAsyncWebServer](https://github.com/ESP32Async/ESPAsyncWebServer)
- [three.js](https://threejs.org/)・[arduino-littlefs-upload](https://github.com/earlephilhower/arduino-littlefs-upload)
