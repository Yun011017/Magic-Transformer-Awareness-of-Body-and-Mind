// =====================================================================
//  魔法變身器 Magic Transformer — ESP32-S3 主程式
//  115-1 類比電子學實務 第一組
//
//  功能：
//    1. 讀取 PPG_ADC（GPIO4）、GSR_ADC（GPIO5）與 LM393 數位脈衝（GPIO6）
//    2. 由比較器脈衝計算 BPM（濾掉雜訊、容許漏拍）；建立 GSR 個人基準並分級（平穩／有變化／變化明顯）
//    3. Wi-Fi + WebSocket（/ws）每 40 ms 傳送一筆 JSON 給網頁
//    4. 從 LittleFS 提供網頁（data/ 資料夾，含 three.js 與 3D 寵物）
//    5. 轉存並轉發網頁的「螢幕設定」給圓形螢幕（firmware/amoled_beibei）
//    6. Serial 輸出 Serial Plotter 格式（STEP 10-1 驗證用，網頁 USB 模式也能讀）
//    7. WS2812B／震動馬達／喇叭回饋（config.h 的 FULL_FEEDBACK：0 數據＋網頁版、1 實體＋網頁版）
//       手指沒放好時只亮彩色、不震動；GSR 指套和 PPG 手指都放好才震兩下，之後才是心跳回饋
//       Serial 輸入 t 可以直接試一次震兩下＋彩色燈（檢查燈環、馬達接線）
//
//  需要的函式庫（Arduino IDE → 程式庫管理員）：
//    - ESP Async WebServer（作者 ESP32Async）
//    - Async TCP（作者 ESP32Async）
//    - Adafruit NeoPixel（只有 ENABLE_WS2812 = 1 時需要）
//  開發板：ESP32S3 Dev Module（Arduino-ESP32 3.x）
//    Partition Scheme：Default 4MB with spiffs（LittleFS 會使用這個分割區）
//    USB CDC On Boot：Enabled（Super Mini 用 USB 看 Serial 需要開）
// =====================================================================

#include <Arduino.h>
#include <WiFi.h>
#include <esp_wifi.h>
#include <ESPmDNS.h>
#include <LittleFS.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>
#include "config.h"
#include "baseline_flow.h"
#include "crash_guard.h"
#include "heart_rate.h"
#include "signal_log.h"
#include "tick_guard.h"
#include "wear_detect.h"
#include "ws_join.h"

#if ENABLE_WS2812
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel pixels(WS2812_COUNT, PIN_WS2812, NEO_GRB + NEO_KHZ800);
#endif

AsyncWebServer server(80);
AsyncWebSocket ws("/ws");

// ---------- 心跳偵測（每 1 ms 讀一次腳位） ----------
// 不用 GPIO 中斷：比較器在門檻附近抖動時，每秒可能觸發非常多次中斷，把 CPU 佔滿，
// 造成看門狗重開。固定頻率讀取再濾掉短突波，訊號再亂負擔也一樣。
portMUX_TYPE beatMux = portMUX_INITIALIZER_UNLOCKED;
volatile uint32_t beatAt = 0;     // 最新一次的時間
volatile uint32_t beatCount = 0;
SignalLog signalLog;              // 每 10 秒一筆，查漏拍原因用（/api/log）
volatile uint32_t wsOnN = 0, wsOffN = 0, staOnN = 0, staOffN = 0, staWhy = 0;   // 連線、斷線次數
NetCount net = NetCount();

void pulseTask(void*) {
  PulseFilter filter;
  TickType_t wake = xTaskGetTickCount();
  for (;;) {
    vTaskDelayUntil(&wake, 1);   // Arduino-ESP32 的 tick 是 1 ms
    saved.pulseMs = millis();
    bool level = digitalRead(PIN_PULSE);
    signalLog.sample(level);
    if (!filter.sample(level)) continue;
    uint32_t now = millis();
    if (now - beatAt < BEAT_REFRACTORY_MS) continue;
    portENTER_CRITICAL(&beatMux);
    beatAt = now;
    beatCount++;
    portEXIT_CRITICAL(&beatMux);
  }
}

// ---------- 狀態 ----------
float ppgMv = 0, gsrV = 0, gsrSmooth = -1;
int pulseLevel = 0;
float bpm = 0;            // 顯示用的心率，0 = 還沒有可靠的數字
HeartRate heartRate;
BeatFill beatFill;
uint32_t feltAt = 0;   // 最近一次算是心跳的時間（含補上的漏拍），燈環跟著它閃
uint32_t lastBeatSeen = 0;

BaselineFlow baseline;       // 個人基準，螢幕和網頁也用這一份
uint32_t feltBeats = 0;      // 確定是心跳的次數（濾掉亂跳、補上漏拍），螢幕、網頁和馬達同一拍

uint32_t lastSample = 0, lastSend = 0, lastClean = 0;
uint32_t motorOffAt = 0;

FeedbackState fbState = FB_IDLE;
uint32_t fbSince = 0;
WearDetector wear;

// ---------- 小工具 ----------
int gsrLevel() {
  if (baseline.value() < 0) return 0;
  float d = fabs(gsrSmooth - baseline.value());   // 與基準的電壓差（V）
  if (d >= GSR_LEVEL2) return 2;
  if (d >= GSR_LEVEL1) return 1;
  return 0;
}

// ---------- 回饋（STEP 11～13） ----------
void feedbackBeat() {
  feltBeats++;
  feltAt = millis();
  if (fbState != FB_ACTIVE) return;   // 還沒放好手指、或正在播歡迎效果時不反應
#if ENABLE_MOTOR
  // 強度依 GSR 分級：40%／50%／60%，上限 60%（馬達平均約 3 V）
  static const int pwm[3] = {MOTOR_PWM_MIN, (MOTOR_PWM_MIN + MOTOR_PWM_MAX) / 2, MOTOR_PWM_MAX};
  analogWrite(PIN_MOTOR, saved.testMotorOff ? 0 : pwm[gsrLevel()]);
  motorOffAt = millis() + MOTOR_BUZZ_MS;   // 非阻塞，時間到在 feedbackUpdate() 關掉
#endif
#if ENABLE_SPEAKER
  static const int tones[3] = {523, 659, 784};   // C5 / E5 / G5，依 GSR 分級
  tone(PIN_SPEAKER, tones[gsrLevel()], 60);
#endif
}

void setFeedbackState(FeedbackState st) {
  static const char* names[3] = {"idle", "welcome", "active"};
  fbState = st;
  fbSince = millis();
  motorOffAt = 0;
#if ENABLE_MOTOR
  analogWrite(PIN_MOTOR, 0);
#endif
  Serial.printf("# feedback %s\n", names[st]);
}

// 依「手指有沒有放好」切換狀態
void feedbackStateUpdate() {
  static bool lastGsr = false, lastPpg = false;
  if (wear.gsrOn() != lastGsr || wear.ppgOn() != lastPpg) {
    lastGsr = wear.gsrOn();
    lastPpg = wear.ppgOn();
    Serial.printf("# wear GSR %s (%.3f V, ref %.3f V), PPG %s\n",
                  lastGsr ? "on" : "off", wear.gsrSlow(), wear.gsrRef(), lastPpg ? "on" : "off");
  }
  static bool lastCold = true;
  if (wear.cold() != lastCold) {
    lastCold = wear.cold();
    Serial.printf("# GSR settled (%.3f V)\n", wear.gsrSlow());   // 之後兩邊都戴好才會觸發
  }
  if (fbState == FB_IDLE && wear.worn()) setFeedbackState(FB_WELCOME);
  else if (fbState == FB_WELCOME && millis() - fbSince >= WELCOME_MS)
    setFeedbackState(wear.worn() ? FB_ACTIVE : FB_IDLE);
  else if (fbState == FB_ACTIVE && !wear.worn()) setFeedbackState(FB_IDLE);
}

#if ENABLE_WS2812
// 整圈彩虹，turnMs 轉一圈；level 0～255，0 = 全暗
void showRainbow(uint32_t el, uint32_t turnMs, uint8_t level) {
  uint16_t shift = 65536ULL * el / turnMs;
  for (int i = 0; i < WS2812_COUNT; i++) {
    uint16_t hue = 65536UL * i / WS2812_COUNT + shift;
    pixels.setPixelColor(i, pixels.ColorHSV(hue, 255, level));
  }
}
#endif

// 測試開關存在 saved，當機重開後會照舊
// 燈環測試：亮度（0～255，-1 = 用 WS2812_BRIGHT）、不跟著心跳閃。重開就恢復
volatile int testBright = -1;
volatile bool testSteady = false;

void applyTests() {
  if (saved.testCpuMhz) setCpuFrequencyMhz(saved.testCpuMhz);
  if (saved.testWifiOff) esp_wifi_stop();
  if (saved.testMotorOff || saved.testRingOff || saved.testWifiOff || saved.testCpuMhz) printTests();
}

void printTests() {
  Serial.printf("# test: motor %s, ring %s, wifi %s, cpu %u MHz\n", saved.testMotorOff ? "off" : "on",
                saved.testRingOff ? "off" : "on", saved.testWifiOff ? "off" : "on", (unsigned)getCpuFrequencyMhz());
}

void toggleTest(char c) {
  if (c == 'm') saved.testMotorOff = !saved.testMotorOff;
  else if (c == 'l') saved.testRingOff = !saved.testRingOff;
  else if (c == 'w') {
    saved.testWifiOff = !saved.testWifiOff;
    if (saved.testWifiOff) esp_wifi_stop(); else esp_wifi_start();
  } else if (c == 'c') {
    uint32_t mhz = getCpuFrequencyMhz();
    saved.testCpuMhz = mhz == 160 ? 240 : mhz == 240 ? 80 : 160;
    setCpuFrequencyMhz(saved.testCpuMhz);
  } else return;
  printTests();
}

// Serial Monitor 送出單獨一行 b：重新建立基準（網頁用 USB 時也送這個）；t：試播一次歡迎效果；j、k：故意讓 tick 計數器多 2^41、倒退 5 秒；h：millis() 的計數器多 2^41；
// m、l、w：關掉／打開回饋馬達、燈環、Wi-Fi，c：切換 CPU 頻率，用來比較干擾和穩定度（網頁用 USB 送來的 JSON 不會誤觸）
void pollSerialTest() {
  static char first = 0;
  static uint8_t len = 0;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      if (len == 1 && first == 'b') baseline.request();
      if (len == 1 && first == 't' && fbState == FB_IDLE) setFeedbackState(FB_WELCOME);
      if (len == 1 && first == 'j') tickGuardTest(SYSTIMER_COUNTER_OS_TICK, 1LL << 41);
      if (len == 1 && first == 'k') tickGuardTest(SYSTIMER_COUNTER_OS_TICK, -16000LL * 5000);
      if (len == 1 && first == 'h') tickGuardTest(TIMER_COUNTER, 1LL << 41);
      if (len == 1) toggleTest(first);
      len = 0;
    } else {
      if (len == 0) first = c;
      if (len < 2) len++;
    }
  }
}

void feedbackUpdate() {
  feedbackStateUpdate();
  uint32_t now = millis();
  uint32_t el = now - fbSince;
#if ENABLE_MOTOR
  if (fbState == FB_WELCOME) {
    // 震兩下：開、停、開，之後關
    bool on = el < WELCOME_BUZZ_MS ||
              (el >= WELCOME_BUZZ_MS + WELCOME_GAP_MS && el < 2 * WELCOME_BUZZ_MS + WELCOME_GAP_MS);
    analogWrite(PIN_MOTOR, on ? MOTOR_PWM_MAX : 0);
  } else if (motorOffAt && now > motorOffAt) {
    analogWrite(PIN_MOTOR, 0);
    motorOffAt = 0;
  }
#endif
#if ENABLE_WS2812
  static uint32_t lastLed = 0;
  if (now - lastLed < LED_INTERVAL_MS) return;
  lastLed = now;
  markStep(STEP_LED);
  pixels.setBrightness(testBright < 0 ? WS2812_BRIGHT : testBright);
  if (saved.testRingOff) {
    pixels.clear();
  } else if (fbState == FB_IDLE) {
    // 等手指放好：彩虹慢慢轉，比較暗
    showRainbow(now % IDLE_TURN_MS, IDLE_TURN_MS, IDLE_LEVEL);
  } else if (fbState == FB_WELCOME) {
    // 整圈彩虹快轉一圈，最後 400 ms 漸暗
    uint32_t left = el < WELCOME_MS ? WELCOME_MS - el : 0;
    showRainbow(el, WELCOME_MS, left < 400 ? 255 * left / 400 : 255);
  } else {
    // 顏色依 GSR 分級：青綠 → 粉紅 → 紫；亮度在心跳後衰減
    static const uint8_t colors[3][3] = {{40, 220, 200}, {255, 110, 190}, {170, 110, 255}};
    uint32_t since = now - feltAt;   // 和馬達同一拍
    // 心跳後慢慢亮、慢慢暗；還沒暗完就來下一拍時，從目前的亮度接著變亮
    static float glow = 0;
    float target = testSteady ? 0.5f : since < GLOW_RISE_MS ? 1.0f : 0.0f;
    float step = (float)LED_INTERVAL_MS / (target > glow ? GLOW_RISE_MS : GLOW_FALL_MS);
    glow = target > glow ? min(target, glow + step) : max(target, glow - step);
    float k = GLOW_BASE + (1.0f - GLOW_BASE) * glow;
    const uint8_t* c = colors[gsrLevel()];
    for (int i = 0; i < WS2812_COUNT; i++) pixels.setPixelColor(i, pixels.Color(c[0] * k, c[1] * k, c[2] * k));
  }
  // 顏色沒變就不重送；每秒還是送一次，萬一有一顆收錯會改回來
  static uint8_t sent[WS2812_COUNT * 3];
  static uint32_t sentAt = 0;
  if (memcmp(sent, pixels.getPixels(), sizeof(sent)) == 0 && now - sentAt < 1000) return;
  memcpy(sent, pixels.getPixels(), sizeof(sent));
  sentAt = now;
  pixels.show();
#endif
}

// ---------- 螢幕設定同步（網頁 → 感測器板 → 圓形螢幕）----------
// 網頁送 {"cmd":"settings","rev":N,...}：存進 LittleFS /settings.json，再轉給螢幕
// 螢幕連上時送 {"cmd":"hello","device":"amoled","settingsRev":N}：板子存的比較新就推給它
// 螢幕套用後送 {"cmd":"settingsAck","rev":N}：轉告網頁
// 網頁送 {"cmd":"getScreen"}：回報螢幕狀態
// 網頁送 {"cmd":"clock"}、{"cmd":"health"}：對時、要健康紀錄，轉給螢幕（螢幕的 health_log.h）
#define SETTINGS_FILE "/settings.json"
#define SETTINGS_MAX_LEN 2048
String settingsJson;          // 最新的設定（原封不動轉發）
uint32_t settingsRev = 0;     // 最新設定的版本（網頁產生的時間戳）
uint32_t screenClientId = 0;  // 螢幕的 WebSocket 連線 id，0 = 不在線
uint32_t screenRev = 0;       // 螢幕目前套用的設定版本
volatile uint32_t lookAt = 0;  // 最近一次轉送角色素材的時間

uint32_t jsonUInt(const String& s, const char* key) {
  int i = s.indexOf(key);
  return i < 0 ? 0 : (uint32_t)strtoul(s.c_str() + i + strlen(key), nullptr, 10);
}

void loadSettings() {
  File f = LittleFS.open(SETTINGS_FILE, "r");
  if (!f) return;
  settingsJson = f.readString();
  f.close();
  settingsRev = jsonUInt(settingsJson, "\"rev\":");
  Serial.printf("# settings loaded, rev %u\n", settingsRev);
}

void saveSettings(const String& json) {
  File f = LittleFS.open(SETTINGS_FILE, "w");
  if (!f) { Serial.println("# settings save failed"); return; }
  f.print(json);
  f.close();
}

// 網頁最後一次對時的訊息；轉給螢幕時換成現在的時間
String clockMsg;
uint32_t clockAt = 0;
String clockNow() {
  int a = clockMsg.indexOf("\"now\":") + 6, b = a;
  while (b < (int)clockMsg.length() && isDigit(clockMsg[b])) b++;
  return clockMsg.substring(0, a) + String(jsonUInt(clockMsg, "\"now\":") + (millis() - clockAt) / 1000) + clockMsg.substring(b);
}

String screenStatusJson() {
  char buf[120];
  snprintf(buf, sizeof(buf), "{\"evt\":\"screen\",\"online\":%s,\"settingsRev\":%u,\"boardRev\":%u}",
           screenClientId ? "true" : "false", screenRev, settingsRev);
  return String(buf);
}

// ---------- WebSocket ----------
WsJoin<SETTINGS_MAX_LEN> wsJoin;   // 角色素材一塊約 1440 字，常會分兩個封包到

void onWsEvent(AsyncWebSocket* server, AsyncWebSocketClient* client, AwsEventType type,
               void* arg, uint8_t* data, size_t len) {
  if (type == WS_EVT_CONNECT) {
    Serial.printf("# ws client %u connected\n", client->id());
    wsOnN = wsOnN + 1;
    client->setCloseClientOnQueueFull(false);   // 收得慢的裝置只略過自己的幾筆，不影響別的裝置，也不斷線
  } else if (type == WS_EVT_DISCONNECT) {
    Serial.printf("# ws client %u disconnected\n", client->id());
    wsOffN = wsOffN + 1;
    if (client->id() == screenClientId) {
      screenClientId = 0;
      ws.textAll(screenStatusJson());
    }
  } else if (type == WS_EVT_DATA) {
    AwsFrameInfo* info = (AwsFrameInfo*)arg;
    const char* whole = info->final && info->opcode == WS_TEXT ? wsJoin.add(client->id(), info->index, info->len, data, len) : nullptr;
    if (whole) {
      String msg(whole, (size_t)info->len);
      if (msg.startsWith("{\"cmd\":\"look\",")) {
        lookAt = millis();
        if (screenClientId) ws.text(screenClientId, msg);   // 穿搭素材分塊轉給螢幕
        else client->text(screenStatusJson());
      } else if (client->id() == screenClientId && (msg.startsWith("{\"evt\":\"lookAck\",") || msg.startsWith("{\"evt\":\"health\","))) {
        ws.textAll(msg);
      } else if (msg.startsWith("{\"cmd\":\"clock\",") || msg.startsWith("{\"cmd\":\"health\",")) {
        // 健康紀錄存在螢幕：網頁對時、要紀錄都轉給它。時間自己也記著，螢幕重開時再告訴它
        if (msg[8] == 'c') { clockMsg = msg; clockAt = millis(); }
        if (screenClientId) ws.text(screenClientId, msg);
      } else if (msg.indexOf("\"cmd\":\"baseline\"") >= 0) {
        baseline.request();                                 // 網頁或螢幕送來 {"cmd":"baseline"}
      } else if (msg.indexOf("\"cmd\":\"settings\"") >= 0) {
        settingsJson = msg;
        settingsRev = jsonUInt(msg, "\"rev\":");
        saveSettings(msg);
        Serial.printf("# settings rev %u saved, screen %s\n", settingsRev, screenClientId ? "online" : "offline");
        if (screenClientId) ws.text(screenClientId, settingsJson);
        char buf[96];
        snprintf(buf, sizeof(buf), "{\"evt\":\"settingsSaved\",\"rev\":%u,\"screenOnline\":%s}",
                 settingsRev, screenClientId ? "true" : "false");
        client->text(buf);
      } else if (msg.indexOf("\"cmd\":\"hello\"") >= 0 && msg.indexOf("amoled") >= 0) {
        screenClientId = client->id();
        screenRev = jsonUInt(msg, "\"settingsRev\":");
        Serial.printf("# screen online (client %u, settings rev %u)\n", screenClientId, screenRev);
        // 只補送比螢幕手上更新的設定（螢幕可能已經用 USB 直接收到更新的版本）
        if (settingsJson.length() && settingsRev > screenRev) client->text(settingsJson);
        if (clockMsg.length()) client->text(clockNow());
        ws.textAll(screenStatusJson());
      } else if (msg.indexOf("\"cmd\":\"settingsAck\"") >= 0) {
        screenRev = jsonUInt(msg, "\"rev\":");
        Serial.printf("# screen applied settings rev %u\n", screenRev);
        ws.textAll(screenStatusJson());
      } else if (msg.indexOf("\"cmd\":\"getScreen\"") >= 0) {
        client->text(screenStatusJson());
      }
    }
  }
}

// 要在 Wi-Fi 啟動之後才能設定，否則 setTxPower() 會失敗
void applyTxPower() {
  // 熱點剛啟動時偶爾會設定失敗，停在最大的 19.5 dBm（耗電較大），所以失敗就重試，最多約 1 秒
  bool ok = false;
  for (int i = 0; i < 10 && !ok; i++) {
    if (i) delay(100);
    ok = WiFi.setTxPower(WIFI_TX_POWER) && WiFi.getTxPower() == WIFI_TX_POWER;
  }
  // wifi_power_t 的單位是 0.25 dBm
  Serial.printf("# Wi-Fi TX power %s, now %.1f dBm\n", ok ? "OK" : "FAILED", WiFi.getTxPower() / 4.0f);
}

void setupWifi() {
#if USE_STA_MODE
  WiFi.mode(WIFI_STA);
  applyTxPower();
  WiFi.begin(STA_SSID, STA_PASSWORD);
  Serial.printf("# connecting to %s", STA_SSID);
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) { delay(300); Serial.print("."); }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("# open http://%s  (或 http://%s.local)\n", WiFi.localIP().toString().c_str(), MDNS_NAME);
    MDNS.begin(MDNS_NAME);
    return;
  }
  Serial.println("# STA failed, fallback to AP");
#endif
  WiFi.onEvent([](arduino_event_id_t, arduino_event_info_t) { staOnN = staOnN + 1; }, ARDUINO_EVENT_WIFI_AP_STACONNECTED);
  WiFi.onEvent([](arduino_event_id_t, arduino_event_info_t info) {
    staOffN = staOffN + 1;
    staWhy = info.wifi_ap_stadisconnected.reason;
  }, ARDUINO_EVENT_WIFI_AP_STADISCONNECTED);
  WiFi.mode(WIFI_AP);
  bool apOk = WiFi.softAP(AP_SSID, AP_PASSWORD, AP_CHANNEL);
  applyTxPower();
  if (apOk) {
    Serial.printf("# AP \"%s\" ready, channel %d, open http://%s\n", AP_SSID, WiFi.channel(), WiFi.softAPIP().toString().c_str());
  } else {
    Serial.printf("# AP \"%s\" FAILED (softAP returned false)\n", AP_SSID);
  }
}

void setupServer() {
  if (!LittleFS.begin(true)) {
    Serial.println("# LittleFS mount failed — 請先上傳 data/ 資料夾");
  }
  loadSettings();
  ws.onEvent(onWsEvent);
  server.addHandler(&ws);
  // 有 .gz 檔時會自動送壓縮版（three.js 壓縮後約 170 KB）
  server.serveStatic("/", LittleFS, "/").setDefaultFile("index.html").setCacheControl("max-age=600");
  server.on("/api/status", HTTP_GET, [](AsyncWebServerRequest* req) {
    // restarts：通電後當機重開的次數。用電池時看不到 Serial，可以從這裡查
    char buf[288];
    snprintf(buf, sizeof(buf),
             "{\"bpm\":%.1f,\"gsr\":%.3f,\"baseline\":%.3f,\"level\":%d,\"clients\":%u,"
             "\"uptime\":%lu,\"restarts\":%u,\"resetReason\":%d,\"crashReason\":%u,\"crashStep\":%u,\"crashUptime\":%u,\"tickGlitches\":%u}",
             bpm, gsrSmooth, baseline.value(), gsrLevel(), (unsigned)ws.count(), (unsigned long)(millis() / 1000),
             (unsigned)saved.restarts, (int)esp_reset_reason(), (unsigned)saved.crashReason, (unsigned)saved.crashStep,
             (unsigned)(saved.crashUptimeMs / 1000), (unsigned)(tg.osJumps + tg.timerJumps + tg.stalls));
    req->send(200, "application/json", buf);
  });
  // 每 10 秒一筆的脈搏和計時紀錄，欄位說明在 signal_log.h
  server.on("/api/log", HTTP_GET, [](AsyncWebServerRequest* req) {
    AsyncResponseStream* res = req->beginResponseStream("text/plain");
    res->print(SignalLog::header());
    char buf[256];
    for (uint32_t i = 0, n = signalLog.count(); i < n; i++) {
      SignalLog::print(buf, sizeof(buf), signalLog.row(i));
      res->print(buf);
    }
    req->send(res);
  });
  // 測試用：/api/test?motor=0&ring=0 關掉馬達、燈環，1 打開；當機重開後保留，斷電才恢復
  // bright=10 改燈環亮度，steady=1 不跟著心跳閃，重開就恢復
  server.on("/api/test", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (req->hasParam("motor")) saved.testMotorOff = req->getParam("motor")->value() == "0";
    if (req->hasParam("ring")) saved.testRingOff = req->getParam("ring")->value() == "0";
    if (req->hasParam("bright")) testBright = constrain(req->getParam("bright")->value().toInt(), 0, 50);
    if (req->hasParam("steady")) testSteady = req->getParam("steady")->value() == "1";
    char buf[96];
    snprintf(buf, sizeof(buf), "{\"motor\":%d,\"ring\":%d,\"bright\":%d,\"steady\":%d}", !saved.testMotorOff, !saved.testRingOff,
             testBright < 0 ? WS2812_BRIGHT : testBright, testSteady);
    req->send(200, "application/json", buf);
  });
  server.onNotFound([](AsyncWebServerRequest* req) { req->send(404, "text/plain", "Not found"); });
  server.begin();
}

// 連線狀況，給 signalLog 用；訊號強度每 5 秒查一次就好
const NetCount& netNow(uint32_t now) {
  net.wsOn = wsOnN; net.wsOff = wsOffN;
  net.staOn = staOnN; net.staOff = staOffN; net.staWhy = staWhy;
  static uint32_t at = 0;
  if (now - at >= 5000) {
    at = now;
    wifi_sta_list_t list;
    net.stations = 0;
    net.rssi = 0;
    if (esp_wifi_ap_get_sta_list(&list) == ESP_OK) {
      net.stations = list.num;
      for (int i = 0; i < list.num; i++) if (list.sta[i].rssi < net.rssi) net.rssi = list.sta[i].rssi;
    }
    net.heapKb = ESP.getFreeHeap() / 1024;
  }
  return net;
}

// ---------- setup / loop ----------
void setup() {
  // USB 接著電腦、但沒有程式在讀時，預設每行最久會卡住約 2 秒，偵測跟著停；改成送不出去就丟掉
  Serial.setTxBufferSize(1024);
  Serial.begin(115200);
  Serial.setTxTimeoutMs(0);
  delay(300);
  Serial.println("# Magic Transformer boot");
  setCpuFrequencyMhz(CPU_MHZ);
  if (crashGuardBegin() && saved.gsrSlow > 0) {
    // 當機重開：接著用原本的狀態，手指不用拿下來重戴，也不會再震一次歡迎
    uint32_t now = millis();
    wear.restore(saved.active, saved.gsrOn, saved.ppgOn, saved.gsrSlow, saved.gsrRef, saved.gsrBase, saved.coldAge, now);
    if (saved.bpm > 0) heartRate.restore(saved.bpm, now);
    if (saved.active && wear.worn()) fbState = FB_ACTIVE;
    baseline.restore(saved.baseline, wear.worn());
    Serial.printf("# state restored: GSR %s, PPG %s, bpm %.0f\n", saved.gsrOn ? "on" : "off", saved.ppgOn ? "on" : "off", saved.bpm);
  }

  // 剛通電要等指套電壓穩定；馬上記下來，幾秒內又重設時才知道要接著等
  if (esp_reset_reason() == ESP_RST_POWERON) wear.powerOn();
  saved.coldAge = wear.coldAge();

  tickGuardBegin();

  analogReadResolution(12);
  analogSetPinAttenuation(PIN_PPG_ADC, ADC_11db);
  analogSetPinAttenuation(PIN_GSR_ADC, ADC_11db);
  pinMode(PIN_PULSE, INPUT);
  xTaskCreatePinnedToCore(pulseTask, "pulse", 3072, nullptr, 3, nullptr, 1);

#if ENABLE_MOTOR
  pinMode(PIN_MOTOR, OUTPUT);
  analogWrite(PIN_MOTOR, 0);
#endif
#if ENABLE_WS2812
  pixels.begin();
  pixels.setBrightness(WS2812_BRIGHT);
  pixels.clear();
  pixels.show();
#endif

  setupWifi();
  setupServer();
  applyTests();
}

void loop() {
  uint32_t now = millis();
  // 計數器跳掉的瞬間 millis() 會是錯的，等 tick_guard 修好（約 1 ms）再繼續
  static uint32_t lastNow = 0;
  bool jumped = lastNow && now - lastNow > 5000;
  lastNow = now;
  if (jumped) { delay(3); return; }

  // --- 50 Hz 取樣 ---
  if (now - lastSample >= SAMPLE_INTERVAL_MS) {
    uint32_t elapsed = now - lastSample;
    lastSample = now;
    markStep(STEP_ADC);
    ppgMv = analogReadMilliVolts(PIN_PPG_ADC);
    float gsrAdcMv = analogReadMilliVolts(PIN_GSR_ADC);
    gsrV = gsrAdcMv / 1000.0f * GSR_DIVIDER;               // 還原 GSR_OUT 電壓
    gsrSmooth = gsrSmooth < 0 ? gsrV : gsrSmooth * 0.9f + gsrV * 0.1f;
    pulseLevel = digitalRead(PIN_PULSE);
    markStep(STEP_DETECT);
    // 接著電腦才算 USB；電池、行動電源、充電器都算電池。偶爾會瞬間讀錯，所以要連續 3 秒
    static uint32_t pluggedAt = 0;
    if (Serial.isPlugged()) pluggedAt = now;
    wear.setBattery(now - pluggedAt > 3000);
    wear.onGsr(gsrV, elapsed);
    wear.update(now);

    // 新的心跳 → 更新 BPM
    portENTER_CRITICAL(&beatMux);
    uint32_t b0 = beatAt;
    portEXIT_CRITICAL(&beatMux);
    if (b0 != lastBeatSeen) {
      lastBeatSeen = b0;
      signalLog.onBeat(b0, HR_IBI_MIN_MS);
      wear.onBeat(b0);
      heartRate.onBeat(b0);
      if (beatFill.onBeat(b0, wear.beatOk(), wear.worn() ? heartRate.steadyBpm(now) : 0)) feedbackBeat();
    }
    heartRate.update(now, wear.gsrOn() ? HR_HOLD_WORN_MS : HR_HOLD_MS);
    bpm = wear.worn() ? heartRate.bpm() : 0;   // 還沒戴好時的脈衝多半是雜訊，不顯示
    if (beatFill.update(now, wear.worn() ? heartRate.steadyBpm(now) : 0)) feedbackBeat();   // 漏拍：照目前的節奏補震

    signalLog.update(now, elapsed, tg.osJumps, tg.timerJumps, tg.stalls, bpm, gsrSmooth, wear.worn(), now - pluggedAt <= 3000, ws.count(), netNow(now));

    // 基準
    if (baseline.update(now, wear.worn(), wear.cold(), bpm, gsrSmooth)) {
      static const char* names[4] = {"none", "waiting for steady signal", "start", "done"};
      Serial.printf("# baseline %s (GSR %.3f V)\n", names[baseline.state()], gsrSmooth);
    }

    // 存起來，當機重開後接著用
    saved.uptimeMs = now;
    saved.gsrOn = wear.gsrOn();
    saved.ppgOn = wear.ppgOn();
    saved.active = fbState == FB_ACTIVE;
    saved.gsrSlow = wear.gsrSlow();
    saved.gsrRef = wear.gsrRef();
    saved.gsrBase = wear.gsrBase();
    saved.coldAge = wear.coldAge();
    saved.bpm = bpm;
    saved.baseline = baseline.value();

#if SERIAL_PLOTTER
    markStep(STEP_SERIAL);
    // 與 STEP 10 測試程式相同的格式，可直接用 Serial Plotter 看
    // 緩衝區快滿就跳過這行，留位置給 # 開頭的訊息
    // 但每秒還是試一次：寫入會順便叫醒 USB 傳送，不然緩衝區滿了之後可能一直不動
    static uint32_t lastPlot = 0;
    if (Serial.availableForWrite() > 256 || now - lastPlot >= 1000) {
      lastPlot = now;
      // 後半段（WORN 之後）是給網頁 USB 模式的判斷結果，和 WebSocket 的欄位相同
      Serial.printf("PPG:%.1f\tGSR:%.1f\tPULSE:%d\tBPM:%.1f\tWORN:%d\tBASE:%d\tBV:%.3f\tHB:%lu\tLEVEL:%d\tSETTLE:%d\n",
                    ppgMv, gsrAdcMv, pulseLevel * 1000, bpm, wear.worn(), baseline.state(), max(0.0f, baseline.value()),
                    (unsigned long)feltBeats, gsrLevel(), wear.settleSeconds());
    }
#endif
  }

  // --- 25 Hz 傳給網頁 ---
  // 正在同步角色時少送一點，把頻寬讓給素材
  if (now - lastSend >= (lookAt && millis() - lookAt < 500 ? WS_INTERVAL_MS * 5 : WS_INTERVAL_MS)) {
    lastSend = now;
    markStep(STEP_WS);
    if (ws.count() > 0) {   // 不等所有裝置都收完：有一個收得慢時，螢幕才不會跟著停
      char buf[256];
      snprintf(buf, sizeof(buf),
               "{\"t\":%lu,\"ppg\":%.1f,\"gsr\":%.4f,\"pulse\":%d,\"bpm\":%.1f,\"beats\":%lu,\"level\":%d,\"settle\":%d,"
               "\"worn\":%d,\"base\":%d,\"bv\":%.3f,\"bp\":%d,\"hb\":%lu}",
               (unsigned long)now, ppgMv, gsrV, pulseLevel, bpm, (unsigned long)beatCount, gsrLevel(), wear.settleSeconds(),
               wear.worn(), baseline.state(), max(0.0f, baseline.value()), baseline.progress(now), (unsigned long)feltBeats);
      if (screenClientId && !ws.availableForWrite(screenClientId)) net.scrFull++;
      if (ws.textAll(buf) != AsyncWebSocket::ENQUEUED) net.drop++;
      net.sent++;
    }
  }

  if (now - lastClean >= 1000) {
    lastClean = now;
    markStep(STEP_CLEAN);
    ws.cleanupClients();
  }

  pollSerialTest();
  tickGuardReport();

  markStep(STEP_MOTOR);
  feedbackUpdate();
  markStep(STEP_IDLE);
}
