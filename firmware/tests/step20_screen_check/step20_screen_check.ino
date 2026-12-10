// ============================
// STEP 20 前置：1.43C 螢幕＋觸控診斷（不需要 PSRAM）
// 開發板：Waveshare ESP32-S3-Touch-AMOLED-1.43C
// 預期：
//   - 板上 LED（GPIO5）每秒閃一次 → 程式有在跑
//   - 螢幕：紅、綠、藍三個色塊＋白字「1.43C OK」，上方有「TOP」→ 螢幕正常，也能看出方向
//   - 手指按螢幕：按的地方畫黃色圓點，Serial Monitor 印出座標 → 觸控正常
// 開發板設定：ESP32S3 Dev Module、Flash 8MB、PSRAM OPI PSRAM、USB CDC On Boot Enabled、
//             Partition Scheme「Huge APP (3MB No OTA/1MB SPIFFS)」
// 需要：GFX Library for Arduino
// ============================
#include <Arduino_GFX_Library.h>
#include <Wire.h>

#define LCD_CS  15
#define LCD_SCK 14
#define LCD_D0  9
#define LCD_D1  10
#define LCD_D2  11
#define LCD_D3  12
#define LCD_RST 13
#define TP_SDA  47
#define TP_SCL  48
#define TP_RST  16
#define TOUCH_ADDR 0x15
#define LED_PIN 5

Arduino_DataBus *bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCK, LCD_D0, LCD_D1, LCD_D2, LCD_D3);
Arduino_CO5300 *gfx = new Arduino_CO5300(bus, LCD_RST, 0, 466, 466, 6, 0, 0, 0);

void text(const char *s, int16_t y, uint8_t size, uint16_t c) {
  gfx->setTextSize(size);
  gfx->setTextColor(c);
  gfx->setCursor(233 - strlen(s) * 6 * size / 2, y);
  gfx->print(s);
}

void drawTestScreen() {
  gfx->fillScreen(0x0000);
  gfx->fillCircle(233, 233, 230, 0x18E3);          // 深灰圓，看得出可視範圍邊緣
  gfx->fillRect(103, 150, 80, 80, 0xF800);         // 紅
  gfx->fillRect(193, 150, 80, 80, 0x07E0);         // 綠
  gfx->fillRect(283, 150, 80, 80, 0x001F);         // 藍
  text("TOP", 40, 4, 0xFFFF);
  text("1.43C OK", 270, 5, 0xFFFF);
  text("touch me", 340, 3, 0xFFE0);
}

bool readTouch(int16_t &x, int16_t &y) {
  Wire.beginTransmission(TOUCH_ADDR);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)TOUCH_ADDR, (uint8_t)5) != 5) return false;
  uint8_t n = Wire.read();
  uint8_t b[4];
  for (int i = 0; i < 4; i++) b[i] = Wire.read();
  if (n == 0 || (b[0] >> 6) == 1) return false;
  x = ((b[0] & 0x0F) << 8) | b[1];
  y = ((b[2] & 0x0F) << 8) | b[3];
  return true;
}

void setup() {
  Serial.begin(115200);
  uint32_t t0 = millis();
  while (!Serial && millis() - t0 < 3000) delay(10);
  Serial.println("# STEP 20 screen check (1.43C)");
  Serial.printf("# PSRAM found: %s, size %u bytes\n", psramFound() ? "yes" : "NO", (unsigned)ESP.getPsramSize());
  pinMode(LED_PIN, OUTPUT);

  bool ok = gfx->begin();
  Serial.printf("# display begin: %s\n", ok ? "OK" : "FAIL");
  gfx->setBrightness(220);
  drawTestScreen();

  pinMode(TP_RST, OUTPUT);
  digitalWrite(TP_RST, HIGH); delay(50);
  digitalWrite(TP_RST, LOW);  delay(50);
  digitalWrite(TP_RST, HIGH); delay(200);
  Wire.begin(TP_SDA, TP_SCL, 400000);
  Wire.beginTransmission(TOUCH_ADDR);
  Serial.printf("# touch CST820 at 0x15: %s\n", Wire.endTransmission() == 0 ? "found" : "NOT found");
}

void loop() {
  static uint32_t lastBlink = 0, lastPrint = 0;
  static int dots = 0;
  uint32_t now = millis();
  if (now - lastBlink >= 500) { lastBlink = now; digitalWrite(LED_PIN, !digitalRead(LED_PIN)); }

  int16_t x, y;
  if (readTouch(x, y)) {
    gfx->fillCircle(x, y, 10, 0xFFE0);
    if (now - lastPrint >= 100) { lastPrint = now; Serial.printf("touch x=%d y=%d\n", x, y); }
    if (++dots > 400) { dots = 0; drawTestScreen(); }   // 點太多就重畫
  }
  delay(15);
}
