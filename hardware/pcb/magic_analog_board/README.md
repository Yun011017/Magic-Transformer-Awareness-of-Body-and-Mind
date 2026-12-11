# 變身器類比訊號板（KiCad）

依 [`docs/report/接線核對.html`](../../../docs/report/接線核對.html) **STEP 19 最終接線**畫成的 PCB。電路與麵包板完全相同，只把 ESP32-S3 SuperMini、感測器、電源和回饋模組改成接頭。

![PCB 頂層](images/pcb_top.png)

| 檔案 | 用途 |
| --- | --- |
| `magic_analog_board.kicad_pro`／`.kicad_sch`／`.kicad_pcb` | KiCad 7 以上開啟、修改 |
| `magic_analog_board_schematic.pdf`、`images/` | 電路圖 PDF、PCB 預覽 |
| `fabrication/magic_analog_board_gerber.zip` | 直接上傳 JLCPCB 打樣（2 層、1.6 mm） |
| `fabrication/magic_analog_board_kicad_for_easyeda.zip` | EasyEDA 專業版首頁「匯入 → KiCad」用 |
| `tools/` | 產生電路圖、PCB 的腳本；接線資料在 `tools/design.py` |

## 規格

- 90 × 65 mm 雙層板，四角 M3 螺絲孔，雙面 GND 鋪銅。
- 全部插件零件；IC 用 DIP-8 座。
- 走線 0.4 mm、間距 0.25 mm，由 Freerouting 自動佈線，無未連線（DRC 只剩絲印重疊等外觀提示）。

## 接頭

| 接頭 | 腳位 |
| --- | --- |
| J1 電源 | 1 +5V_FB（升壓模組經開關）、2 GND |
| J2 PPG | 1 S（PPG_RAW）、2 ＋（3V3）、3 −（GND） |
| J3 GSR | 1 SIG、2 NC、3 VCC（+5V_A）、4 GND |
| J4 SuperMini 左排 | TX、RX、G1、G2、G3、**G4 PPG_ADC**、**G5 GSR_ADC**、**G6 PULSE_OUT**、G7 |
| J5 SuperMini 右排 | **5V**、**GND**、**3V3**、G13、G12、G11、G10、G9、G8 |
| J6 回饋 | 5V、3V3、GND、G7 馬達、G8 喇叭、G9 燈環 |

## 跟麵包板一致的注意事項

- **R12（H9013 基極 10 kΩ）標為不焊 (DNP)**：接線核對 STEP 10 已拔除，避免拖累 GPIO6。Q1、D1、R13 照樣留位置。
- U2 LM393 B 通道閒置：Pin 5、6 接地，Pin 7 不接。U3 LM358 B 通道：Pin 5 接地、Pin 6–7 相接。
- PPG 感測器電源接 SuperMini 3V3，旁邊 C11 100 nF + C12 10 µF。
- 下單前請量手上 SuperMini 兩排針距離，PCB 用 15.24 mm。

## 修改流程

1. 小改（移零件、改走線）：直接在 KiCad 改 `.kicad_pcb`。
2. 改接線：在 KiCad 改 `.kicad_sch` 後「從電路圖更新 PCB」（F8）；或改 `tools/design.py` 後執行 `tools/build.sh` 全部重建（會覆蓋手動走線）。
