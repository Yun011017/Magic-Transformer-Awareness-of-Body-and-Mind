// ============================
// STEP 18：1.44 吋 TFT（ST7735S，128×128）測試
// 需要函式庫：Adafruit GFX Library、Adafruit ST7735 and ST7789 Library
// ============================
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7735.h>

// ---------- Pin Settings ----------
#define PPG_PIN   4
#define GSR_PIN   5
#define PULSE_PIN 6

#define TFT_CS    10
#define TFT_MOSI  11   // 模組標示 SDA
#define TFT_SCK   12   // 模組標示 SCL
#define TFT_DC    13   // 模組標示 DC
#define TFT_RST   3
#define TFT_LED   1    // 模組標示 BLK（背光）

Adafruit_ST7735 tft = Adafruit_ST7735(TFT_CS, TFT_DC, TFT_MOSI, TFT_SCK, TFT_RST);

// ---------- 心跳 ----------
#define MIN_INTERVAL 300
float bpm = 0;
float gsrFiltered = 0;
bool lastPulse = LOW;
unsigned long lastBeat = 0;

// ---------- 波形 ----------
#define WAVE_TOP 40
#define WAVE_H   80
int x = 0;
int lastY = WAVE_TOP + WAVE_H / 2;
float ppgMin = 4000, ppgMax = 0;
unsigned long lastDraw = 0, lastText = 0;

void setup() {
  Serial.begin(115200);
  pinMode(PULSE_PIN, INPUT);
  pinMode(TFT_LED, OUTPUT);
  digitalWrite(TFT_LED, HIGH);          // 開背光

  tft.initR(INITR_144GREENTAB);         // 1.44 吋 128×128；顏色或位移不對時改 INITR_BLACKTAB 試試
  tft.setRotation(0);
  tft.fillScreen(ST77XX_BLACK);
  tft.setTextColor(ST77XX_WHITE, ST77XX_BLACK);
  tft.setTextSize(1);
  tft.setCursor(4, 4);
  tft.print("Magic Transformer");

  gsrFiltered = analogReadMilliVolts(GSR_PIN);
}

void loop() {
  unsigned long now = millis();

  float ppg = analogReadMilliVolts(PPG_PIN);
  float gsr = analogReadMilliVolts(GSR_PIN);
  gsrFiltered = 0.95 * gsrFiltered + 0.05 * gsr;

  // 心跳偵測
  bool pulse = digitalRead(PULSE_PIN);
  if (pulse == HIGH && lastPulse == LOW) {
    unsigned long interval = now - lastBeat;
    if (lastBeat == 0 || interval >= MIN_INTERVAL) {
      if (lastBeat != 0) bpm = 60000.0 / interval;
      lastBeat = now;
    }
  }
  lastPulse = pulse;
  if (lastBeat != 0 && now - lastBeat > 3000) bpm = 0;

  // 自動調整波形上下範圍
  ppgMin = min(ppgMin + 0.5f, ppg);
  ppgMax = max(ppgMax - 0.5f, ppg);

  // 每 20 ms 畫一點 PPG 波形
  if (now - lastDraw >= 20) {
    lastDraw = now;
    float span = max(ppgMax - ppgMin, 20.0f);
    int y = WAVE_TOP + WAVE_H - 1 - (int)((ppg - ppgMin) / span * (WAVE_H - 1));
    y = constrain(y, WAVE_TOP, WAVE_TOP + WAVE_H - 1);
    tft.drawFastVLine(x, WAVE_TOP, WAVE_H, ST77XX_BLACK);
    if (x > 0) tft.drawLine(x - 1, lastY, x, y, pulse ? ST77XX_RED : ST77XX_GREEN);
    lastY = y;
    x = (x + 1) % 128;
  }

  // 每 500 ms 更新文字
  if (now - lastText >= 500) {
    lastText = now;
    tft.setCursor(4, 18);
    tft.printf("BPM %3d  GSR %4d mV ", (int)bpm, (int)gsrFiltered);
  }

  Serial.print("PPG:");    Serial.print(ppg);
  Serial.print(",GSR:");   Serial.print(gsrFiltered);
  Serial.print(",PULSE:"); Serial.print(pulse ? 1000 : 0);
  Serial.print(",BPM:");   Serial.println(bpm);

  delay(5);
}
