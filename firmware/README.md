# ESP32-S3 韌體

`magic_transformer/` 是 Arduino IDE 專案：讀取 PPG／GSR／心跳脈衝、計算 BPM 與 GSR 分級，並透過 Wi-Fi 提供網頁與 WebSocket 即時資料。

## 1. 安裝（只需做一次）

1. Arduino IDE 2.x → 開發板管理員 → 安裝 **esp32 by Espressif Systems**（3.x 版）
2. 程式庫管理員 → 安裝：
   - **ESP Async WebServer**（作者 ESP32Async）
   - **Async TCP**（作者 ESP32Async）
   - （之後要接 WS2812B 才需要）**Adafruit NeoPixel**
3. 安裝 LittleFS 上傳外掛：[arduino-littlefs-upload](https://github.com/earlephilhower/arduino-littlefs-upload)
   （下載 `.vsix` 放到 `~/.arduinoIDE/plugins/`，Windows 是 `C:\Users\<你>\.arduinoIDE\plugins\`，重開 IDE）

## 2. 開發板設定

| 選項 | 設定 |
| --- | --- |
| 開發板 | ESP32S3 Dev Module |
| USB CDC On Boot | Enabled |
| Flash Size | 4MB |
| Partition Scheme | Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS) |

## 3. 上傳

1. 開啟 `firmware/magic_transformer/magic_transformer.ino`，按「上傳」
2. 上傳網頁：`Ctrl + Shift + P` → **Upload LittleFS to Pico/ESP8266/ESP32**
   （上傳前要關掉 Serial Monitor / Plotter）
3. 開 Serial Monitor（115200），會看到 `# Wi-Fi TX power OK, now 8.5 dBm` 和 `# AP "MagicTransformer" ready, channel 1, open http://192.168.4.1`
   - 看到 `# AP "MagicTransformer" FAILED`：熱點沒有開成功
   - 看到 `ready` 但手機找不到或收訊太弱：調整 `config.h` 的 `WIFI_TX_POWER`（預設 8.5 dBm，這塊 Super Mini 實測可用）
   - 這幾行只在開機時印一次，被取樣資料洗掉時按板子的 RST 再看

## 4. 使用

- **STEP 10-1**：開 Serial Plotter，會看到 `PPG`、`GSR`、`PULSE`、`BPM` 四條線（和報告中的測試程式格式相同）
- **STEP 10-2**：手機／筆電連 Wi-Fi `MagicTransformer`（密碼 `12345678`），開 http://192.168.4.1
- **STEP 10-3**：在網頁上建立基準，用 Scopy 改 W1／W2，看寵物變化

想連到現有 Wi-Fi（例如手機熱點）：在 `config.h` 把 `USE_STA_MODE` 改成 `1` 並填入帳密，IP 會印在 Serial Monitor，也可以開 http://magic.local。連不上 15 秒後會自動改回熱點模式。

## 5. 修改網頁後

網頁原始檔在 repo 根目錄的 `web/`。改完後執行：

```bash
python tools/build_web_data.py
```

它會把 `web/` 複製到 `magic_transformer/data/` 並 gzip 壓縮，再重新上傳 LittleFS 即可。第一次使用要先裝 Pillow（`pip install pillow`），用來縮小背景圖。3D 列印平台和低多邊形試做頁不會放進 ESP32；放不下時腳本會直接報錯。

## 資料格式

WebSocket `/ws` 每 40 ms 送一筆：

```json
{"t":123456,"ppg":422.5,"gsr":0.9821,"pulse":1,"bpm":72.1,"beats":57,"level":0,"settle":0}
```

`settle`：剛通電時，指套電壓還要幾秒才穩定；0 = 已穩定。大於 0 時先不要建立基準。

| 欄位 | 意義 |
| --- | --- |
| `ppg` | PPG_ADC 電壓（mV） |
| `gsr` | GSR_OUT 電壓（V，已乘回 ADC 分壓的 2 倍） |
| `pulse` | LM393 輸出目前是 HIGH(1) / LOW(0) |
| `bpm` | 韌體算的心率（最近 12 秒大多數間隔符合的週期，容許漏拍；不穩時保留上一個數字，戴著指套最多 30 秒），0 表示還沒有可靠的數字或還沒判斷成戴好，網頁和圓形螢幕都直接顯示這個值 |
| `beats` | 心跳累計次數（中斷計數，網頁用它判斷每一次心跳） |
| `level` | GSR 相對基準的分級 0／1／2 |
| `worn` | 1 = 指套和手指都戴好（`wear_detect.h`） |
| `base` | 基準的狀態：0 沒有、1 戴好了等穩定、2 正在記錄、3 完成（`baseline_flow.h`） |
| `bv` | 基準電壓（V），還沒完成時是 0 |
| `bp` | 記錄基準的進度 0～100 |
| `hb` | 確定是心跳的累計次數（濾掉亂跳、補上漏拍），和馬達、燈環同一拍 |

戴好、基準、分級都由感測器板判斷一次，圓形螢幕和網頁照著顯示，不各自再算。戴好後等心率和電壓穩定（10 秒，最多 60 秒）就自動建立基準；重新戴上會重新建立。網頁或螢幕送 `{"cmd":"baseline"}`、Serial 送一行 `b` 可以馬上重新建立。Serial 每行 `WORN` 之後的欄位是同樣的內容，網頁用 USB 連感測器板時也會用。

另有 `GET /api/status` 回傳目前狀態（JSON）。`restarts` 是通電後當機重開的次數，`crashReason`、`crashStep`、`crashUptime`（秒）是最近一次當機的紀錄；用電池、看不到 Serial 時可以從這裡查。

`GET /api/log` 每 10 秒一筆，列出最近 20 分鐘的脈搏和計時狀況（斷電或重開會清掉），用來分辨漏拍是手指訊號、雜訊還是計時造成的，也記了 Wi-Fi 斷線、訊號強度和少送的筆數。欄位和判斷方式寫在 `signal_log.h` 開頭。

`GET /api/test?motor=0&ring=0` 可以暫時關掉震動馬達和燈環（`1` 打開，只寫一個也可以），用來比較它們會不會干擾脈搏訊號。`bright=10` 改燈環亮度（預設 10，最高 50），`steady=1` 讓燈環不跟著心跳閃。斷電後恢復原狀。

### 螢幕設定中繼（圓形 AMOLED 螢幕）

上面的資料格式沒有變。另外感測器板會轉送網頁「螢幕設定」給圓形螢幕（`firmware/amoled_beibei`）：

- 網頁送 `{"cmd":"settings","rev":N,...}` → 存進 LittleFS `/settings.json` → 螢幕在線就轉給它，回網頁 `{"evt":"settingsSaved","rev":N,"screenOnline":bool}`
- 螢幕連上時送 `{"cmd":"hello","device":"amoled","settingsRev":M}`，板子存的版本比較新才補送（螢幕可能已經用 USB 直接收到更新的設定）；螢幕套用後回 `{"cmd":"settingsAck","rev":N}`
- 螢幕上線、下線、套用設定時，板子廣播 `{"evt":"screen","online":bool,"settingsRev":N,"boardRev":N}`；網頁連上時送 `{"cmd":"getScreen"}` 問一次
- 熱點最多 4 台裝置（螢幕 1 台 + 手機／筆電）
- 沒有 Wi-Fi 時，網頁也能用 USB 線直接同步到螢幕（見 `amoled_beibei/README.md`）

注意：重新上傳 LittleFS（網頁）會清掉 `/settings.json`，之後在網頁按一次「同步到螢幕」即可（螢幕自己存的設定不受影響）。

沒有硬體時可以用 `python tools/mock_esp32.py --fake-screen` 測同步流程（`--fake-screen-after 20` 測螢幕晚上線）。

## 兩個版本（config.h 的 `FULL_FEEDBACK`）

同一份程式，改 `config.h` 的 `FULL_FEEDBACK` 一行就能切換，網頁（LittleFS）兩版共用：

| 版本 | `FULL_FEEDBACK` | 內容 | 供電 | 用途 |
| --- | --- | --- | --- | --- |
| 數據＋網頁版 | `0` | 只讀 PPG（GPIO4）、GSR（GPIO5）、脈衝（GPIO6），經 Wi-Fi 傳到網頁 | ESP32 USB，類比電路 ADALM2000 | 第一階段 Demo、只驗證訊號 |
| 實體＋網頁版 | `1`（預設） | 再加上燈環、喇叭、震動馬達回饋 | USB 或電池（升壓 5 V → 滑動開關） | STEP 15 第二階段 Demo |

實體＋網頁版的回饋流程：

1. **開機、手指還沒放好**：燈環亮彩色慢慢轉，馬達不震（不想亮就把 `config.h` 的 `IDLE_LEVEL` 設成 0）。斷電再開後，指套電路要約 1 分鐘才穩定，這段時間只看 PPG 手指：連續 8 個間隔都像心跳（約 10 秒）就進到 2，所以只放手指也會觸發。
2. **手指套好、放好**：GSR 指套套好（GSR_OUT 比沒戴時低約 0.014 V 以上），而且最近 10 秒的 PPG 脈衝大多符合同一個心跳週期（容許漏拍） → 震兩下，彩色燈變亮、快轉 2 秒。
3. **心跳回饋**：見下面。指套拿下來（GSR 快速回升），或太久沒有像心跳的脈衝（指套還戴著時 180 秒，否則 45 秒），就回到 1。漏拍時會照目前節奏補震、補閃燈，最多連續兩下（`BEAT_FILL_MAX`），補的不算進心跳次數和心率。

門檻都在 `config.h` 最後一段（`GSR_WORN_DROP` 等），Serial Monitor 的 `# wear …` 會印出目前判斷。
在 Serial Monitor 送出 `t`（行尾選 New Line）可以不戴手指直接試一次震兩下＋彩色燈，16 顆都要亮。

心跳回饋（依 GSR 相對基準的分級 0／1／2）：

- WS2812B（GPIO9，16 顆）：青綠 → 粉紅 → 紫，每次心跳慢慢變亮再變暗。亮度調暗到 10，避免用電池時干擾脈搏訊號
- 震動馬達（GPIO7，H9013）：每次心跳震 150 ms，PWM 40%／50%／60%（上限 60%，馬達平均約 3 V）
- 喇叭（GPIO8，PAM8403）：每次心跳發出短音 523／659／784 Hz

改電池供電前先拔掉 ADALM2000 V+ 和 USB，兩組電源不要並聯。
