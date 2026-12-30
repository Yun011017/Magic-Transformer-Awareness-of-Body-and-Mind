# Magic Transformer: Awareness of Body and Mind
# 魔法變身器＿身體與心靈的覺察

> 結合類比電路與生理感測的魔法互動裝置
> 115-1 類比電子學實務 期末專題（第一組）

以魔法少女變身器為靈感的貝殼造型互動裝置。使用者把手指放上感測區，裝置透過 **PPG 脈搏** 與 **GSR 皮膚電活動** 感測，經 **類比電路** 濾波、放大與比較後，由 ESP32-S3 轉換成寶石燈光、螢幕動畫、音效與震動，讓人直覺感受自己的身體變化，提升身體覺察（Body Awareness），呼應 SDG 3「健康與福祉」。

裝置呈現的是「生理訊號變化程度」，不用來判定情緒或診斷疾病。

| 蓋上 | 打開 |
| --- | --- |
| ![外殼蓋上的模型圖](hardware/enclosure/images/01_assembled.png) | ![外殼打開的模型圖](hardware/enclosure/images/08_open.png) |

（上圖為 3D 模型）

## 線上試玩

不用安裝，沒有硬體時會用模擬訊號：

- [魔法變身器主頁](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/)：3D 夥伴、即時波形與四階段體驗，上方可以切換「夥伴／健康紀錄／螢幕設定」
- [健康紀錄](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/#health)：每天、每週、每月的心率、訊號狀態、配戴時間和深呼吸（沒有紀錄時可以看[示範資料](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/#health-demo)）
- [角色試做頁](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/pets.html)：九款角色，可以換裝、換背景（[詳細說明](docs/pets.md)）
- [唱跳展示](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/demo.html)：九款角色在夜晚的舞台上唱原創歌〈噗通噗通〉、跟著節拍跳舞，也能選一隻獨唱，適合展示時全螢幕循環播放（[詳細說明](docs/demo.md)）
- [圓形螢幕動作預覽](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/screen.html)：不用接螢幕，就能看九款角色在圓形螢幕上的動作、觸碰反應和各種場景
- [3D 列印輸出平台](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/print.html)：把搭配好的角色匯出成 3MF、STL、STEP（[使用教學](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/print-guide.html)・[詳細說明](docs/print.md)）

## 實體裝置：3D 列印外殼

外殼已經印出來了。造型是貝殼粉餅盒，直徑約 11 cm，殼面有貝殼紋路，上蓋用鉸鏈翻開：

- **上蓋內側**：圓形觸控螢幕，外圈是燈環，打開後像鏡子一樣朝向自己。
- **底殼上方**：PPG 手指感測窗，旁邊是 GSR 指套收納格。
- **底殼裡面**：電路板、電池、升壓模組與震動馬達，線都藏在殼內。

外殼共六個列印件：

| 列印件 | 用途 |
| --- | --- |
| 上蓋、底殼 | 貝殼外形，中間以鉸鏈相接 |
| 螢幕面板、擴散罩、壓環 | 固定螢幕與燈環，讓燈光變柔和 |
| 感測平台 | 放 PPG 感測器與 GSR 指套，蓋住電路板 |

<img src="hardware/enclosure/images/02_exploded.png" alt="外殼爆炸圖" width="360">

列印檔、列印設定與組裝順序見 [外殼說明](hardware/enclosure/README.md)。

## 使用規則

**戴上裝置**

1. 打開電源就可以戴，不用等。
2. 一隻手的手指套上 GSR 指套並綁緊，兩個電極平貼指腹。手指太乾可以擦到微濕，但不要讓水碰到裝置。
3. 另一隻手用指腹正中間輕放在 PPG 感測窗上，蓋滿就好，不要壓。手冷的話先搓熱。
4. 手靠在桌上不要動，**震兩下就代表讀到了**，通常十幾秒。之後燈光和震動會跟著心跳。

剛開機的第一分鐘只看手指的心跳，之後指套和手指都要戴好才會震，指套綁太鬆會等比較久。用電池時，在看到指套戴上或拿下之前，會一直只看手指的心跳。

**約 20 秒還沒震**

多半是手指的位置或力道，不用重開機，指套也不用拿下來：

1. 手指拿開約 3 秒，搓熱。
2. 指腹重新蓋住感測窗正中間，輕輕放著，不要壓。
3. 手靠在桌上，約 15 秒不要動。

給別人體驗時，可以先說：「手指輕放，不要壓，等它震兩下。」

剛戴上的前 1 分鐘，心跳可能時有時無，手指放好不要一直調整，通常會自己變穩。先等 1 分鐘，心率穩了再建立基準、做情境。

**看數字**

- 手機或電腦連上 Wi-Fi `MagicTransformer`（密碼 `12345678`），打開 http://192.168.4.1。
- 按「開始建立基準」，保持放鬆 10 秒。剛開機時指套要暖機約 75 秒，按鈕會倒數，時間到才能按；心率不受影響。
- 剛戴上時 GSR 會慢慢下降，等曲線變平（約 2 分鐘）再建立基準會比較準；太早建立的話，可以按「重新建立基準」。
- 心率顯示 `--`，代表目前沒有可靠的讀值，調整手指位置再等一下。
- 偶爾漏一兩拍時，震動和燈光會照目前的節奏補上。補的是推算的，不是量到的心跳。
- 「訊號波形」裡的心跳節奏圖，每個波代表一次心跳，偶爾漏掉的一兩拍會照節奏補上。波的形狀是示意，不是量到的脈搏波形。
- 想留紀錄，要在關閉或重新整理頁面前按「下載本次紀錄（CSV）」。

**注意**

- 換人使用時，前一個人先把指套和手指都拿開，再換下一個人戴。
- 用電池時突然一直漏拍，可以開 http://192.168.4.1/api/status 看 `restarts`：不是 0 代表板子當機重開過；是 0 就先調整手指。
- 手指拿開後，偶爾會多震幾下才停，屬於正常情況。
- 插著 USB 時，電池開關要保持關閉，兩種電源不要同時供電。

## 圓形螢幕的頁面

![圓形螢幕的所有頁面](docs/images/screen_pages.png)

（由螢幕程式在電腦上產生的畫面，健康紀錄是示範資料）

從角色旁邊的空白處左右滑就能換頁，六頁繞一圈：

```txt
角色 → 今天 → 本週 → 本月 → 設定 → 時鐘 → 回到角色
往左滑是下一頁，往右滑是上一頁，所以從角色往右滑一次就是時鐘
```

| 頁面 | 內容 | 點一下 |
| --- | --- | --- |
| 角色 | 角色動畫和對話、心率、GSR、目前狀態。摸牠、拖牠都有反應；長按 1.5 秒重新建立基準 | 點角色會回應你；點最下面有小愛心的狀態，打開「陪我」 |
| 今天 | 平均心率、訊號狀態的比例、配戴時間和深呼吸目標 | 下一頁 |
| 本週 | 每天的心率範圍和平均、配戴時間 | 下一頁 |
| 本月 | 每天的配戴月曆、達標天數 | 下一頁 |
| 設定 | 選時鐘的樣式，調亮度、音量，開關聲音和省電，關機也記得 | 改那一項 |
| 時鐘 | 時間、日期和星期，三種樣式：七段電子字、點陣 LED 字、羅馬數字指針鐘 | 到設定頁換樣式 |

另外有兩個不用滑、會蓋在角色頁上的畫面：

- **主動關心**：心跳或 GSR 和你的基準不同，持續 12 秒時，角色會問「我陪你一下，好嗎？」。按「現在不用」後，至少 10 分鐘不會再問。這只代表訊號有變化，不是在判斷情緒。
- **陪我**：選現在的感覺（14 種），角色會提議一個小練習，例如呼吸、放鬆肩膀、感受腳底。也可以從網頁的「情境探索」開始，螢幕會一起帶。

今天、本週、本月和設定頁 30 秒沒碰會回到角色；時鐘會一直開著。時間由手機網頁對，還沒對時就不會顯示時間。

更多操作見 [圓形螢幕說明](firmware/amoled_beibei/README.md)。

## 系統架構

```txt
PPG 感測器 → 濾波／放大 ─┬→ ESP32-S3 ADC（波形）
                         └→ LM393 比較器 → ESP32-S3（心跳脈衝）
GSR 感測器 → 低通／緩衝 ───→ ESP32-S3 ADC（相對基準的變化）

ESP32-S3 ─┬→ 燈環、震動馬達
          └→ Wi-Fi ─┬→ 圓形螢幕板（角色動畫與聲音）
                    └→ 手機／電腦網頁（3D 夥伴、波形、回顧）
```

| 類別 | 主要元件 |
| --- | --- |
| 感測 | PulseSensor（PPG）、Grove GSR |
| 類比電路 | LM358 運算放大器、LM393 比較器、RC 濾波，整合在自製圓形電路板 |
| 控制 | ESP32-S3 Super Mini |
| 回饋 | 1.43 吋圓形觸控 AMOLED（含音訊）、WS2812B 燈環、震動馬達 |
| 電源 | 3.7 V 鋰電池、5 V 充電升壓模組 |

## 互動流程

1. **建立基準**：放上手指，記錄靜止時的 PPG 與 GSR。
2. **即時感知**：燈光隨脈搏閃爍，GSR 偏離基準時改變顏色。
3. **情境探索**：依即時感測和你自己基準的差給建議（也可以自己選感受，以你選的為準），網頁和圓形螢幕一起帶放鬆練習。判斷規則見 [docs/web.md](docs/web.md#情境探索的建議)。
4. **結果回顧**：顯示這次的脈搏節奏與 GSR 變化摘要。

## 快速開始

**只看網頁**（不需要硬體）：

```bash
cd web
python -m http.server 8000
# 打開 http://localhost:8000
```

**搭配裝置**：操作方式見上面的 [使用規則](#使用規則)，燒錄方式見 [韌體說明](firmware/README.md)。

## 目前進度

- [x] 類比電路：濾波、放大、比較器與 GSR 緩衝
- [x] 實體 PPG、GSR 感測器與電池供電
- [x] 燈環、震動與圓形螢幕
- [x] 網頁與 ESP32 即時連線
- [x] 3D 列印外殼

各步驟的狀態與時程見 [進度與時程](docs/progress.md)。

## 更多文件

| 位置 | 內容 |
| --- | --- |
| [hardware/enclosure](hardware/enclosure/README.md) | 外殼列印檔、列印設定、走線與組裝 |
| [hardware/pcb](hardware/pcb/magic_analog_board/README.md) | 圓形類比訊號板 |
| [firmware](firmware/README.md) | ESP32-S3 與[圓形螢幕](firmware/amoled_beibei/README.md)韌體 |
| [docs/web.md](docs/web.md) | 網頁怎麼放進 ESP32、主頁的 3D 夥伴 |
| [docs/pets.md](docs/pets.md) | 角色試做頁：角色、配件、背景與 API |
| [docs/print.md](docs/print.md) | 3D 列印輸出平台：功能與程式對照 |
| [實驗報告](docs/report/生理訊號類比處理與回饋電路之設計、實作與驗證.md) | 完整電路設計、量測與驗證 |

## 參考資料

- [PulseSensor 官方文件](https://pulsesensor.com/pages/start)
- [Seeed Studio：Grove GSR Sensor](https://wiki.seeedstudio.com/Grove-GSR_Sensor/)
- [TI LM358](https://www.ti.com/product/LM358)・[TI LM393](https://www.ti.com/product/LM393)
- [Espressif：ESP32-S3 ADC](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/adc/index.html)
- [ESP32Async／ESPAsyncWebServer](https://github.com/ESP32Async/ESPAsyncWebServer)
- [three.js](https://threejs.org/)・[arduino-littlefs-upload](https://github.com/earlephilhower/arduino-littlefs-upload)
