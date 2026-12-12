# 變身器類比訊號板（KiCad）

把麵包板 A、B、C 三塊（[`docs/report/接線核對.html`](../../../docs/report/接線核對.html) STEP 19 最終接線）做成一片圓形 PCB，內容包括：

- PPG 前級（1 V 參考、高通、放大、低通）、LM393 比較器、GSR 低通＋緩衝、兩路 ADC 分壓
- STEP 11、12 的震動馬達驅動、WS2812B 燈環資料電阻和電源電容
- ESP32-S3 SuperMini 插座、感測器、電源、馬達、燈環、AMOLED 供電接頭、測試點

## AMOLED 螢幕怎麼接

圓形 AMOLED 是整合板，只有一個 USB-C，沒有排針，所以 PCB 不拉螢幕的訊號線：

- **供電**：J6 是 5V／GND 的 JST-XH 2P 接頭，專門給 AMOLED 供電（位置見下面的尺寸圖，左下）。
- **資料**：螢幕和 SuperMini 之間走無線（BLE 或 Wi-Fi），不用接線。
- **要準備的線**：一條一端 JST-XH 2P 母頭、一端 USB-C 公頭的線。JST-XH 腳 1 接 USB-C 的 VBUS（5V），腳 2 接 GND。

![外殼用尺寸圖](images/dimensions.png)

## 1. 板子規格

| 項目 | 數值 |
| --- | --- |
| 外形 | **圓形，直徑 85 mm** |
| 板厚 | 1.6 mm（FR-4） |
| 層數 | **2 層**：正反面都有走線，空白處都鋪 GND 銅 |
| 銅厚 | 1 oz |
| 走線寬度 | 電源與地（+5V_FB、+5V_A、3V3、GND、MOTOR_LOW）1.0 mm；訊號 0.5 mm |
| 最小間距 | 0.25 mm |
| 過孔 | 一般 0.4 / 0.8 mm（鑽孔／外徑），電源 0.5 / 1.0 mm |
| 零件 | 全部插件（THT），IC 用 DIP-8 座 |
| DRC | **KiCad 10.0.8 重新鋪銅後 0 錯誤、0 未連線**（KiCad 7.0.11 也一樣），剩下的警告見第 11 節 |
| GND 縫合過孔 | 約 100 個 0.4 / 0.8 mm 過孔，把正反面 GND 鋪銅接在一起 |

## 2. 外殼設計用尺寸

座標原點是**板子圓心**，x 往右、y 往下，單位 mm。正面朝上、**SuperMini 的 USB-C 朝上方（−y）**的時候就是上圖的樣子。

### M3 螺絲孔

| 孔 | 座標 (x, y) | 說明 |
| --- | --- | --- |
| H1 | (−27.6, −27.6) | 左上 |
| H2 | (+27.6, −27.6) | 右上 |
| H3 | (−27.6, +27.6) | 左下 |
| H4 | (+27.6, +27.6) | 右下 |

- 孔徑 3.2 mm，不鍍銅（NPTH）
- 四個孔在 45°、135°、225°、315°，離圓心 39.0 mm，離板邊 3.5 mm
- 孔距：左右、上下都是 55.2 mm，對角線 78.0 mm
- 孔周圍 3 mm 內沒有其他網路的銅（只有 GND 鋪銅），M3 螺絲頭直徑 5.5 mm 可以直接鎖
- **貝殼外殼的螺絲柱位置還沒確認**。確認後改 `tools/gen_pcb.py` 的 `fixed`（孔位）和 `tools/design.py` 的 `BOARD_D`（直徑），再重建

### 零件高度（從板子正面算起，估計值）

| 零件 | 大約高度 | 位置 |
| --- | --- | --- |
| **C13 1000 µF**（Ø10 mm） | **13–21 mm**，看買到的規格（10×12.5 到 10×20） | 左下 (−29, +18) |
| SuperMini 插在母座上 | 約 13 mm（母座 8.5 mm＋模組＋USB-C） | 中間偏上 |
| 插上的杜邦頭（J2、J3、J7、J8） | 約 14 mm，再加線材彎折 | 左右兩側 |
| 插上的 JST-XH 頭（J1、J6） | 約 11 mm | J1 右上、J6 左下 |
| C10 100 µF（Ø6.3 mm） | 約 12 mm | 左上 |
| 1 µF、10 µF 電解電容（Ø5 mm） | 約 11 mm | 圖中紅框 |
| RV1 3296W 可變電阻 | 約 10 mm，頂端有調整螺絲 | 中間 (+3, −3) |
| DIP-8 座＋IC | 約 8 mm | U1、U2、U3 |
| 測試點、電阻、二極體 | 約 5 mm 以下 | |
| **背面**：剪腳後的焊點 | 約 2 mm | 全板 |

外殼內部高度要大於 C13 的高度。如果太高，C13 可以買 10×12.5 mm 的低高度款，或焊的時候把它彎倒平躺。

### 要留開口的地方

- **SuperMini USB-C**：在板子上緣中間 (0, 約 −35)，插頭朝上方（−y）。燒錄線要插得進去，外殼這裡要開口，或留可以拆開的蓋子
- **RV1**：調 VTH 門檻要用一字起子，外殼留孔或可拆
- 接頭的線都往板邊出去：J1 往上、J2／J3 往右、J7／J8 往左、J6 往下

## 3. 接頭

每個接頭旁邊的絲印都印了腳位名稱。「腳 1」座標是第 1 腳焊盤的中心。

| 接頭 | 型式 | 腳 1 座標 | 腳位 | 接到哪裡 |
| --- | --- | --- | --- | --- |
| J1 電源輸入 | JST-XH 2P 直立（有防呆） | (+14.5, −33.5) | 1 5V、2 GND | 升壓模組 OUT+（經滑動開關）、OUT− |
| J2 PPG | 排針 1×3 | (+36.5, −6.5) | 1 S、2 ＋（3V3）、3 −（GND） | PPG 感測器 |
| J3 GSR | 排針 1×4 | (+36.5, +5.5) | 1 SIG、2 NC、3 VCC（+5V_A）、4 GND | GSR 感測器 |
| J4 SuperMini 左排 | 母座 1×9 | (−7.6, −30.5) | TX、RX、G1、G2、G3、**G4 PPG_ADC**、**G5 GSR_ADC**、**G6 PULSE_OUT**、**G7 馬達** | ESP32-S3 SuperMini |
| J5 SuperMini 右排 | 母座 1×9 | (+7.6, −30.5) | **5V**、**GND**、**3V3**、G13、G12、G11、G10、**G9 燈環**、G8 | ESP32-S3 SuperMini |
| J6 AMOLED 供電 | JST-XH 2P 直立 | (−18.5, +31.7) | 1 5V、2 GND | 做一條 JST-XH 轉 USB-C 公頭的線，接圓形 AMOLED |
| J7 震動馬達 | 排針 1×2 | (−38.5, +9.5) | 1 M+（5V）、2 M−（MOTOR_LOW） | 1027 震動馬達 |
| J8 WS2812B 燈環 | 排針 1×3 | (−38.5, −2.5) | 1 DIN、2 5V、3 GND | 燈環 |

- J4、J5 兩排相距 15.24 mm，下單前用尺量一下手上的 SuperMini
- 粗體是有接線的腳位，其他腳位沒有拉線，以後要加功能可以從母座旁邊飛線
- JST-XH 線材的紅黑線不一定對應腳 1、腳 2。焊線前看清楚插頭上的 ▲ 記號，**腳 1 是 5V**

## 4. 測試點

TP1–TP6 排成一排在板子下方 (−1.5 到 +17.5, +26.5)，TP7、TP8（GND）在右邊 (+28.5, −1.7)、(+28.5, +4.7)。ADALM2000 示波器探棒的地夾 TP7 或 TP8。

| 測試點 | 網路 | 正常的樣子 |
| --- | --- | --- |
| TP1 | VREF | 約 1.0 V 直流（麵包板實測 969.6 mV） |
| TP2 | PPG_AMP | 以 1 V 為中心、放大 11 倍的脈搏波 |
| TP3 | PPG_OUT | TP2 經 33 kΩ／1 µF 低通後的波形 |
| TP4 | VTH | 比較器門檻，轉 RV1 調整（0–5 V） |
| TP5 | PULSE_OUT | 每次心跳一個脈衝，0 V ↔ 3.3 V |
| TP6 | GSR_OUT | GSR 緩衝輸出，手指放上去會變 |
| TP7、TP8 | GND | 地 |

## 5. 零件表（BOM）

| 數量 | 規格 | 編號 | 備註 |
| --- | --- | --- | --- |
| 7 | 電阻 10 kΩ 1/4 W | R1–R5、R8、R22 | R1–R4 串聯當 VREF 上臂，R5 下臂；R22 馬達基極下拉 |
| 6 | 電阻 100 kΩ | R7、R14–R18 | |
| 1 | 電阻 330 kΩ | R6 | |
| 1 | 電阻 33 kΩ | R9 | |
| 1 | 電阻 1 MΩ | R10 | 比較器遲滯 |
| 1 | 電阻 4.7 kΩ | R11 | PULSE_OUT 上拉到 3V3 |
| 1 | 電阻 10 Ω | R20 | 類比電源濾波 |
| 2 | 電阻 330 Ω | R21、R23 | 馬達基極、燈環資料線 |
| 6 | 陶瓷電容 100 nF（腳距 5 mm） | C1–C3、C8、C9、C11 | |
| 2 | 電解電容 1 µF（Ø5） | C5、C6 | |
| 3 | 電解電容 10 µF（Ø5） | C4、C7、C12 | |
| 1 | 電解電容 100 µF（Ø6.3） | C10 | |
| 1 | 電解電容 1000 µF 10 V 以上（Ø10、腳距 5 mm） | C13 | 最高的零件，見第 2 節 |
| 2 | LM358 | U1、U3 | |
| 1 | LM393 | U2 | |
| 3 | DIP-8 IC 座 | U1–U3 | |
| 1 | H9013（TO-92） | Q2 | 馬達低側開關 |
| 1 | 1N4007 | D2 | 馬達續流 |
| 1 | 可變電阻 10 kΩ，Bourns 3296W | RV1 | VTH 門檻 |
| 2 | JST-XH 2P 直立座（B2B-XH-A）＋插頭線 | J1、J6 | |
| 2 | 公排針 1×3 | J2、J8 | |
| 1 | 公排針 1×4 | J3 | |
| 1 | 公排針 1×2 | J7 | |
| 2 | 母排座 1×9 | J4、J5 | 給 SuperMini |
| 8 | 測試點（測試環或剪下的電阻腳彎成環） | TP1–TP8 | |
| 4 | M3 螺絲＋銅柱 | H1–H4 | 長度看外殼 |

## 6. 打樣（JLCPCB）

1. 上傳 `fabrication/magic_analog_board_gerber.zip`
2. 設定：
   - Layers **2**、PCB Thickness **1.6 mm**、Outer Copper Weight **1 oz**
   - 尺寸會自動讀成 85 × 85 mm（圓形板照外接正方形計算）
   - Surface Finish 選 HASL（便宜）或 LeadFree HASL
   - 顏色隨意；綠色最快最便宜
   - Remove Order Number 可以選 Specify a location 或加錢移除，不選的話會印在板子上某處
3. 不需要 SMT 貼片，全部自己焊

想在 EasyEDA 專業版打開，用 `fabrication/magic_analog_board_kicad_for_easyeda.zip`，在首頁選「匯入 → KiCad」。

## 7. 焊接順序和方向

由矮到高焊，板子平放時比較穩：

1. 電阻、1N4007、測試點
2. 陶瓷電容、DIP-8 座（缺口對齊絲印）
3. H9013、RV1、排針、母座、JST-XH 座
4. 電解電容，最後焊 C13

方向要注意的零件：
- **電解電容**：方形焊盤、絲印「＋」那腳接長腳（正極）
- **D2 1N4007**：有色環那端（K）對準方形焊盤和絲印的線
- **Q2 H9013**：平面朝絲印的平邊，腳位 E、B、C
- **IC**：缺口（第 1 腳）對準座子和絲印的缺口
- **SuperMini**：USB-C 朝板子上緣，5V／GND／3V3 那排插 J5

## 8. 上電前後檢查

**上電前（IC 和 SuperMini 都先不要插）**

1. 三用電表切導通檔，量 **5V 對 GND**（J1 兩腳）、**3V3 對 GND**（J5 腳 3 對腳 2），**都不能嗶**
2. 量 +5V_A 對 GND（J3 腳 3 對腳 4），也不能嗶
3. 看一遍電解電容、D2 有沒有焊反，焊點有沒有短路到旁邊

**第一次上電（只接 J1，IC 還沒插）**

4. J1 接 5V，量 J3 腳 3（+5V_A）約 5 V。如果電源供應器能限流，先設 100 mA
5. 量 J8 腳 2、J6 腳 1 也是 5 V

**插上 IC 和 SuperMini（記得先斷電）**

6. 斷電後插 U1、U2、U3 和 SuperMini，再上電
7. 量 J5 腳 3 是 3.3 V，TP1 還是約 1.0 V
8. 接 PPG 感測器，示波器看 TP2、TP3 有脈搏波；轉 RV1 讓 TP4 落在 TP3 波形中間，TP5 會一下一下跳
9. 接 GSR 感測器，TP6 會隨手指變化
10. 接馬達、燈環、AMOLED，用程式測試

## 9. 檔案

| 檔案 | 用途 |
| --- | --- |
| `magic_analog_board.kicad_pro`／`.kicad_sch`／`.kicad_pcb` | KiCad 7 以上開啟、修改 |
| `magic_analog_board_schematic.pdf` | 電路圖 PDF |
| `images/dimensions.png` | 外殼用尺寸圖（本頁最上面那張） |
| `images/pcb_top.png`、`images/pcb_bottom.png` | PCB 正面、背面預覽（背面是鏡像） |
| `fabrication/magic_analog_board_gerber.zip` | 上傳 JLCPCB 打樣 |
| `fabrication/magic_analog_board_kicad_for_easyeda.zip` | EasyEDA 專業版匯入 |
| `tools/` | 產生電路圖、PCB、尺寸圖的腳本；接線、線寬、板子直徑都在 `tools/design.py` |

## 10. 修改流程

1. 小改（移零件、改走線）：直接在 KiCad 改 `.kicad_pcb`。
2. 改接線：在 KiCad 改 `.kicad_sch` 後按「從電路圖更新 PCB」（F8）；或改 `tools/design.py` 後執行 `tools/build.sh` 全部重建（會蓋掉手動改的走線）。
3. 重建後執行 `tools/export.sh`，更新 Gerber、EasyEDA zip、PDF、預覽圖和尺寸圖。

重建需要：KiCad 7（`kicad`、`kicad-symbols`、`kicad-footprints`）、Java、`xvfb`、[Freerouting 1.9.0](https://github.com/freerouting/freerouting/releases/tag/v1.9.0)、`pip install kiutils cairosvg`。

## 11. DRC 警告怎麼看

在 KiCad 跑 DRC（勾「Refill all zones」）應該是 **0 個錯誤、0 個未連線**。剩下的警告可以忽略：

| 警告 | 原因 | 要不要處理 |
| --- | --- | --- |
| Silkscreen overlap（絲印重疊） | 電解電容的編號碰到旁邊零件的外框或斜線 | 不用，只影響印字好不好看 |
| Footprint does not match copy in library | 你電腦上的 KiCad 封裝庫版本跟產生這片板子的版本不同 | 不用，封裝已經存在板子檔裡 |
| 用新版 KiCad 開會提示「舊版格式，存檔時會轉換」 | 檔案是 KiCad 7 格式 | 不用，存檔後就是新格式 |

熱焊盤的處理：
- 全板打了 GND 縫合過孔，把正反面鋪銅的碎塊接回主銅面，避免 KiCad 10 判定「熱焊盤連到孤島」（spokes connected to isolated island）。
- KiCad 10 檢查後還有問題的 GND 焊盤（目前是 C6、C10、R5、R18 的 GND 腳）改成實心連接。這幾腳焊的時候要多加熱一下。
- `tools/drc_kicad10.sh` 會用 Docker 裡的 KiCad 10 重新鋪銅再跑 DRC；`tools/build.sh` 重建時會自動做上面兩件事。

如果你用的 KiCad 版本還是跳出 Thermal relief 錯誤，在那個焊盤按右鍵「Properties → Connection to zone → Solid」，再重新鋪銅（B）就好。
