// ============================
// STEP 20 前置：AMOLED 螢幕診斷（不需要 PSRAM、不需要觸控）
// 輪流用兩種面板驅動點亮螢幕，看哪一種會亮：
//   紅底 + 「CO5300」 → 寵物程式維持 PANEL_IS_SH8601 0
//   藍底 + 「SH8601」 → 寵物程式改成 PANEL_IS_SH8601 1
// 需要：GFX Library for Arduino
// ============================
#include <Arduino_GFX_Library.h>

#define LCD_CS  9
#define LCD_SCK 10
#define LCD_D0  11
#define LCD_D1  12
#define LCD_D2  13
#define LCD_D3  14
#define LCD_RST 21
#define LCD_EN  42

Arduino_DataBus *bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCK, LCD_D0, LCD_D1, LCD_D2, LCD_D3);
Arduino_CO5300 *co = new Arduino_CO5300(bus, LCD_RST, 0, 466, 466, 6, 0, 0, 0);
Arduino_SH8601 *sh = new Arduino_SH8601(bus, LCD_RST, 0, 466, 466, 0, 0, 0, 0);
bool busReady = false;

void show(Arduino_GFX *g, const char *name, uint16_t bg) {
  bool ok = g->begin(busReady ? GFX_SKIP_DATABUS_BEGIN : GFX_NOT_DEFINED);
  busReady = busReady || ok;
  Serial.printf("# %s begin: %s\n", name, ok ? "OK" : "FAIL");
  g->fillScreen(bg);
  g->fillCircle(233, 233, 150, 0xFFFF);
  g->setTextColor(0x0000);
  g->setTextSize(6);
  g->setCursor(233 - 6 * 6 * 6 / 2, 210);
  g->print(name);
  delay(4000);
}

void setup() {
  Serial.begin(115200);
  uint32_t t0 = millis();
  while (!Serial && millis() - t0 < 3000) delay(10);
  Serial.println("# STEP 20 screen check");
  Serial.printf("# PSRAM found: %s, size %u bytes\n", psramFound() ? "yes" : "NO", (unsigned)ESP.getPsramSize());
  pinMode(LCD_EN, OUTPUT);
  digitalWrite(LCD_EN, HIGH);
  delay(50);
}

void loop() {
  show(co, "CO5300", 0xF800);   // 紅
  show(sh, "SH8601", 0x001F);   // 藍
}
