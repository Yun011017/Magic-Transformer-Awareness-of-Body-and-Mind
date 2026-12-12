# 變身器類比訊號板（KiCad）

依 [`docs/report/接線核對.html`](../../../docs/report/接線核對.html) **STEP 19 最終接線**畫成的 PCB，並把 STEP 11、12 的馬達、燈環驅動電路放上板子。喇叭（STEP 13）已取消：圓形 AMOLED 螢幕模組自帶聲音。原本的類比 LED 脈搏燈（R12、Q1、D1、R13）在 STEP 20 拿掉了。ESP32-S3 SuperMini、感測器、電源、馬達、燈環都用接頭；圓形 AMOLED 是整合板（只有 USB-C），板上只留一個 5V 供電接頭給它，資料走無線。

![PCB 頂層](images/pcb_top.png)

| 檔案 | 用途 |
| --- | --- |
| `magic_analog_board.kicad_pro`／`.kicad_sch`／`.kicad_pcb` | KiCad 7 以上開啟、修改 |
| `magic_analog_board_schematic.pdf`、`images/` | 電路圖 PDF、PCB 預覽 |
| `fabrication/magic_analog_board_gerber.zip` | 直接上傳 JLCPCB 打樣（2 層、1.6 mm） |
| `fabrication/magic_analog_board_kicad_for_easyeda.zip` | EasyEDA 專業版首頁「匯入 → KiCad」用 |
| `tools/` | 產生電路圖、PCB 的腳本；接線、線寬、板子直徑都在 `tools/design.py` |

## 規格

- **直徑 85 mm 圓形**雙層板，四個 M3 孔在 45°／135°／225°／315°（孔中心離板邊 3.5 mm），孔周圍 3 mm 內只有 GND 鋪銅（KiCad 裡有禁止走線區）。**外殼尺寸、螺絲柱位置還沒確認**，確認後改 `tools/gen_pcb.py` 的 `fixed` 和 `design.py` 的 `BOARD_D`。
- 全部插件零件；IC 用 DIP-8 座。
- 走線：電源與地（+5V_FB、+5V_A、3V3、GND、馬達 MOTOR_LOW）1.0 mm（`Power` 網路類別），訊號 0.5 mm，間距 0.25 mm，Freerouting 自動佈線。
- DRC：0 錯誤、0 未連線，只剩絲印碰到板邊／重疊的警告。熱焊盤被擋到只剩 1 根連接的 GND 焊盤自動改成實心連接。
- SuperMini 置中、USB-C 朝上緣，插頭路徑和模組正下方不放零件。
- 測試點 TP1–TP8：VREF、PPG_AMP、PPG_OUT、VTH、PULSE_OUT、GSR_OUT、GND × 2，絲印印網路名稱。

## 接頭

絲印上每個接頭旁邊都印了腳位名稱。

| 接頭 | 腳位 |
| --- | --- |
| J1 電源（JST-XH 2P，有防呆） | 1 +5V_FB（升壓模組經開關）、2 GND |
| J2 PPG | 1 S（PPG_RAW）、2 ＋（3V3）、3 −（GND） |
| J3 GSR | 1 SIG、2 NC、3 VCC（+5V_A）、4 GND |
| J4 SuperMini 左排 | TX、RX、G1、G2、G3、**G4 PPG_ADC**、**G5 GSR_ADC**、**G6 PULSE_OUT**、**G7 馬達** |
| J5 SuperMini 右排 | **5V**、**GND**、**3V3**、G13、G12、G11、G10、**G9 燈環**、G8 |
| J6 AMOLED 供電（JST-XH 2P） | 1 5V（+5V_FB）、2 GND：接一條 USB-C 供電線到圓形 AMOLED 整合板 |
| J7 震動馬達 | M+（+5V_FB）、M−（MOTOR_LOW） |
| J8 WS2812B 燈環 | DIN、5V（+5V_FB）、GND |

沒用到的 SuperMini 腳位不拉線；之後要加東西，直接從 J4／J5 旁邊飛線。

## 回饋電路（STEP 11、12）

- 馬達：G7 → R21 330 Ω → Q2 H9013 基極（R22 10 kΩ 下拉），集極接 J7 M−，D2 1N4007 反向並聯（色環 K 接 5V）。
- 燈環：G9 → R23 330 Ω → J8 DIN；C13 1000 µF 跨 +5V_FB／GND。

## 跟麵包板一致的注意事項

- **類比 LED 脈搏燈已移除（STEP 20）**：R12、Q1（H9013）、D1、R13 不在板上。PULSE_OUT 只接 R11 4.7 kΩ 上拉到 3V3、R10 遲滯和 GPIO6。
- U2 LM393 B 通道閒置：Pin 5、6 接地，Pin 7 不接。U3 LM358 B 通道：Pin 5 接地、Pin 6–7 相接。
- PPG 感測器電源接 SuperMini 3V3，旁邊 C11 100 nF + C12 10 µF。
- 下單前請量手上 SuperMini 兩排針距離，PCB 用 15.24 mm。
- 打樣回來先用三用電表量 5V 對 GND、3V3 對 GND，不能導通。

## 修改流程

1. 小改（移零件、改走線）：直接在 KiCad 改 `.kicad_pcb`。
2. 改接線：在 KiCad 改 `.kicad_sch` 後「從電路圖更新 PCB」（F8）；或改 `tools/design.py` 後執行 `tools/build.sh` 全部重建（會覆蓋手動走線）。
3. 重建後執行 `tools/export.sh` 更新 Gerber、EasyEDA zip、PDF 和預覽圖。

重建需要：KiCad 7（`kicad`、`kicad-symbols`、`kicad-footprints`）、Java、`xvfb`、[Freerouting 1.9.0](https://github.com/freerouting/freerouting/releases/tag/v1.9.0)、`pip install kiutils cairosvg`。
