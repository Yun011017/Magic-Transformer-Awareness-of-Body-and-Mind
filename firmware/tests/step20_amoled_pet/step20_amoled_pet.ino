// ============================
// STEP 20：圓形 AMOLED 電子寵物測試（假心跳資料）
// 開發板：Waveshare ESP32-S3-Touch-AMOLED-1.43C（466×466，CO5300 QSPI 螢幕 + CST820 觸控）
//   注意：和沒有 C 的 1.43 腳位不同，這支程式只適用 1.43C
//
// 功能：
//   - 畫一隻 2D「小精靈」寵物，會呼吸、眨眼、眼睛四處看
//   - 假心跳：每一次心跳，額頭寶石閃光、身體彈一下、放出一圈光環
//   - 假 GSR 分級 0／1／2（Calm／Change／Strong）：自動輪流切換，改變顏色、呼吸速度、表情
//   - 點寵物身體：跳起來、瞇眼笑、冒愛心
//   - 點寵物以外的地方：寵物轉頭看你點的位置
//   - 按 BOOT 鍵：切換分級模式（AUTO → 固定 0 → 固定 1 → 固定 2 → AUTO）
//   - 板上 LED（GPIO5）跟著心跳閃，可用來確認程式有在跑
//
// 需要的函式庫（程式庫管理員搜尋安裝）：
//   - GFX Library for Arduino（作者 Moon On Our Nation，1.6 以上）
//
// 開發板設定（工具選單）：
//   開發板 ESP32S3 Dev Module、Flash Size「8MB (64Mb)」、PSRAM「OPI PSRAM」（一定要開，畫面緩衝放在 PSRAM）、
//   USB CDC On Boot Enabled、Partition Scheme「Huge APP (3MB No OTA/1MB SPIFFS)」
// ============================
#include <Arduino_GFX_Library.h>
#include <Wire.h>

// ---------- 畫面方向 ----------
// 1：USB 朝下時畫面為正；0：USB 朝上時為正（螢幕和觸控會一起轉 180 度）
#define FLIP_180 1

// ---------- 觸控方向（點的位置和反應對不上時再調整）----------
#define TOUCH_SWAP_XY  0
#define TOUCH_MIRROR_X 0
#define TOUCH_MIRROR_Y 0

// ---------- 板上固定腳位（1.43C 官方 bsp_config.h，不要改）----------
#define LCD_CS   15
#define LCD_SCK  14
#define LCD_D0   9
#define LCD_D1   10
#define LCD_D2   11
#define LCD_D3   12
#define LCD_RST  13
#define TP_SDA   47
#define TP_SCL   48
#define TP_RST   16
#define TOUCH_ADDR 0x15   // CST820
#define BOOT_BTN 0
#define LED_PIN  5

#define SCR  466
#define CX   (SCR / 2)
#define PET_Y 262       // 寵物身體中心 y
#define PET_R 96        // 寵物身體半徑

Arduino_DataBus *bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCK, LCD_D0, LCD_D1, LCD_D2, LCD_D3);
// CO5300 記憶體是 480 寬，466 的可視範圍從第 6 欄開始
Arduino_CO5300 *panel = new Arduino_CO5300(bus, LCD_RST, 0, SCR, SCR, 6, 0, 0, 0);
// 整個畫面先畫在記憶體（PSRAM），畫完一次送出，畫面才不會閃
Arduino_Canvas *gfx = new Arduino_Canvas(SCR, SCR, panel, 0, 0, FLIP_180 ? 2 : 0);

// ============================
// 顏色（和網頁、燈環同一組：青綠 → 粉紅 → 紫）
// ============================
struct RGB { uint8_t r, g, b; };
const RGB C_CALM  = {0x6f, 0xe3, 0xd4};
const RGB C_MID   = {0xff, 0x8f, 0xc8};
const RGB C_HIGH  = {0xb5, 0x8b, 0xff};
const RGB BG_CALM = {0x14, 0x1a, 0x33};
const RGB BG_HIGH = {0x2b, 0x16, 0x40};
const RGB WHITE_  = {0xff, 0xff, 0xff};
const RGB INK     = {0x2a, 0x1a, 0x3a};   // 眼睛、嘴巴的深色
const RGB PINK    = {0xff, 0x6f, 0xa8};
const RGB GREY    = {0x80, 0x86, 0xa0};

RGB mix(RGB a, RGB b, float t) {
  t = constrain(t, 0.0f, 1.0f);
  return { (uint8_t)(a.r + (b.r - a.r) * t), (uint8_t)(a.g + (b.g - a.g) * t), (uint8_t)(a.b + (b.b - a.b) * t) };
}
uint16_t c565(RGB c) { return ((c.r & 0xF8) << 8) | ((c.g & 0xFC) << 3) | (c.b >> 3); }
RGB levelColor(float i) {           // i：0（平穩）～ 1（變化大）
  return i < 0.5f ? mix(C_CALM, C_MID, i * 2) : mix(C_MID, C_HIGH, (i - 0.5f) * 2);
}

// ============================
// 假資料：心跳與 GSR 分級
// ============================
struct Step { int level; uint32_t ms; };
const Step SCRIPT[] = { {0, 12000}, {1, 10000}, {2, 8000}, {1, 6000} };
const int SCRIPT_N = sizeof(SCRIPT) / sizeof(SCRIPT[0]);
const float LEVEL_BPM[3] = {68, 82, 98};
const char *LEVEL_NAME[3] = {"Calm", "Change", "Strong"};

int mode = -1;                // -1 = AUTO，0/1/2 = 固定分級
int scriptIdx = 0;
uint32_t scriptStart = 0;
int level = 0;
float bpm = 72;
uint32_t nextBeatAt = 0;
uint32_t beats = 0;

// ============================
// 動畫狀態
// ============================
float smoothI = 0;            // 平滑後的分級（0～1），用來漸變顏色
float beatGlow = 0;           // 心跳閃光，1 → 0 衰減
float breathPhase = 0;
float lookX = 0, lookY = 0, lookTX = 0, lookTY = 0;
uint32_t nextLookAt = 0;
uint32_t blinkAt = 2000;
uint32_t happyStart = 0, happyUntil = 0;
uint32_t lastTouchAt = 0;
int16_t touchX = CX, touchY = CX;
uint32_t taps = 0;

struct Ripple { bool on; uint32_t t0; };
Ripple ripples[4];
struct Heart { bool on; float x, y, vx; uint32_t t0; };
Heart hearts[6];
struct Spark { bool on; int16_t x, y; uint32_t t0; };
Spark spark;

// ============================
// 觸控 CST820（I2C 0x15）
// ============================
void touchInit() {
  pinMode(TP_RST, OUTPUT);       // 重置觸控晶片
  digitalWrite(TP_RST, HIGH); delay(50);
  digitalWrite(TP_RST, LOW);  delay(50);
  digitalWrite(TP_RST, HIGH); delay(200);
  Wire.begin(TP_SDA, TP_SCL, 400000);
}

bool readTouch(int16_t &x, int16_t &y) {
  Wire.beginTransmission(TOUCH_ADDR);
  Wire.write(0x02);           // 0x02：觸控點數，0x03～0x06：第一點 X、Y（0x03 高 2 位是事件）
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)TOUCH_ADDR, (uint8_t)5) != 5) return false;
  uint8_t n = Wire.read();
  uint8_t b[4];
  for (int i = 0; i < 4; i++) b[i] = Wire.read();
  if (n == 0 || (b[0] >> 6) == 1) return false;   // 沒有手指，或是「放開」事件
  int16_t tx = ((b[0] & 0x0F) << 8) | b[1];
  int16_t ty = ((b[2] & 0x0F) << 8) | b[3];
#if TOUCH_SWAP_XY
  int16_t t = tx; tx = ty; ty = t;
#endif
#if TOUCH_MIRROR_X
  tx = SCR - 1 - tx;
#endif
#if TOUCH_MIRROR_Y
  ty = SCR - 1 - ty;
#endif
#if FLIP_180
  tx = SCR - 1 - tx; ty = SCR - 1 - ty;
#endif
  x = constrain(tx, 0, SCR - 1);
  y = constrain(ty, 0, SCR - 1);
  return true;
}

// ============================
// 事件
// ============================
void onBeat(uint32_t now) {
  beats++;
  beatGlow = 1.0f;
  digitalWrite(LED_PIN, HIGH);
  for (auto &r : ripples) {
    if (!r.on) { r.on = true; r.t0 = now; break; }
  }
  // 和 STEP 10 相同的 Serial Plotter 格式
  Serial.printf("BPM:%.1f,LEVEL:%d,BEATS:%lu\n", bpm, level, (unsigned long)beats);
}

void updateFakeHeart(uint32_t now) {
  if (mode < 0) {
    if (now - scriptStart >= SCRIPT[scriptIdx].ms) {
      scriptIdx = (scriptIdx + 1) % SCRIPT_N;
      scriptStart = now;
    }
    level = SCRIPT[scriptIdx].level;
  } else {
    level = mode;
  }
  if (now >= nextBeatAt) {
    float target = LEVEL_BPM[level] + random(-40, 41) / 10.0f;   // ±4 BPM 抖動
    bpm += (target - bpm) * 0.25f;                                // 心率慢慢靠近目標
    onBeat(now);
    float jitter = 1.0f + random(-30, 31) / 1000.0f;              // 心跳間隔 ±3%
    nextBeatAt = now + (uint32_t)(60000.0f / bpm * jitter);
  }
}

bool inPet(int16_t x, int16_t y) {
  int dx = x - CX, dy = y - PET_Y;
  return dx * dx + dy * dy < (PET_R + 25) * (PET_R + 25);
}

void onTap(int16_t x, int16_t y, uint32_t now) {
  taps++;
  lastTouchAt = now;
  touchX = x; touchY = y;
  if (inPet(x, y)) {
    happyStart = now;
    happyUntil = now + 1400;
    for (auto &h : hearts) h.on = false;
    for (int i = 0; i < 3; i++) {
      hearts[i] = { true, (float)(CX - 60 + i * 60 + random(-10, 11)), (float)(PET_Y - PET_R - 10),
                    random(-6, 7) / 10.0f, now + i * 120 };
    }
    Serial.printf("# tap pet (%d,%d) taps=%lu\n", x, y, (unsigned long)taps);
  } else {
    spark = { true, x, y, now };
    Serial.printf("# tap outside (%d,%d)\n", x, y);
  }
}

// ============================
// 繪圖小工具
// ============================
void ring(int16_t x, int16_t y, int16_t r, int16_t w, uint16_t c) {
  for (int i = 0; i < w; i++) gfx->drawCircle(x, y, r + i, c);
}

void heart(int16_t x, int16_t y, int16_t s, uint16_t c) {
  gfx->fillCircle(x - s / 2, y, s / 2 + 1, c);
  gfx->fillCircle(x + s / 2, y, s / 2 + 1, c);
  gfx->fillTriangle(x - s - 1, y + 2, x + s + 1, y + 2, x, y + s + s / 2, c);
}

void textCenter(const char *s, int16_t y, uint8_t size, uint16_t c) {
  gfx->setTextSize(size);
  gfx->setTextColor(c);
  int16_t w = strlen(s) * 6 * size;
  gfx->setCursor(CX - w / 2, y);
  gfx->print(s);
}

// ============================
// 畫一整格
// ============================
void drawFrame(uint32_t now, float dt) {
  RGB col = levelColor(smoothI);
  RGB bg = mix(BG_CALM, BG_HIGH, smoothI);
  gfx->fillScreen(c565(bg));

  // --- 心跳光環 ---
  for (auto &r : ripples) {
    if (!r.on) continue;
    float p = (now - r.t0) / 1300.0f;
    if (p >= 1) { r.on = false; continue; }
    int16_t rad = PET_R + 8 + (int16_t)(p * 140);
    ring(CX, PET_Y, rad, 3, c565(mix(bg, col, (1 - p) * 0.7f)));
  }

  // --- 動作：呼吸、心跳彈跳、開心跳躍 ---
  float breathPeriod = (smoothI < 0.33f) ? 4.0f : (smoothI < 0.66f ? 2.6f : 1.7f);
  breathPhase += dt / breathPeriod * TWO_PI;
  if (breathPhase > TWO_PI) breathPhase -= TWO_PI;
  float s = 1.0f + 0.025f * sinf(breathPhase) + 0.07f * beatGlow * beatGlow;

  bool happy = now < happyUntil;
  float jumpY = 0, squash = 0;
  if (happy) {
    float p = (now - happyStart) / 600.0f;     // 前 0.6 秒跳兩下
    if (p < 1) {
      jumpY = -fabsf(sinf(p * TWO_PI)) * 24;
      squash = (fabsf(sinf(p * TWO_PI)) < 0.25f) ? 0.08f : -0.04f;
    }
  }
  int16_t cy = PET_Y + (int16_t)jumpY;
  int16_t rx = PET_R * s * (1 + squash), ry = PET_R * s * (1 - squash);

  // 影子
  float lift = -jumpY / 24.0f;
  gfx->fillEllipse(CX, PET_Y + PET_R + 16, (int16_t)(PET_R * 0.75f * (1 - 0.3f * lift)), 10, c565(mix(bg, RGB{0, 0, 0}, 0.4f)));

  RGB body = mix(col, WHITE_, beatGlow * 0.22f);
  RGB dark = mix(col, RGB{0, 0, 0}, 0.35f);

  // 腳
  gfx->fillEllipse(CX - PET_R * 0.45f, cy + ry - 6, 24, 13, c565(dark));
  gfx->fillEllipse(CX + PET_R * 0.45f, cy + ry - 6, 24, 13, c565(dark));

  // 觸角 + 額頭寶石（心跳時發亮）
  float sway = 8 * sinf(breathPhase * 0.5f) + lookX * 6;
  int16_t ax = CX + (int16_t)sway, ay = cy - ry - 34;
  for (int i = -2; i <= 2; i++) gfx->drawLine(CX + i, cy - ry + 6, ax + i, ay, c565(dark));
  RGB gem = mix(col, WHITE_, 0.3f + beatGlow * 0.6f);
  if (beatGlow > 0.05f) gfx->fillCircle(ax, ay, 12 + (int16_t)(beatGlow * 16), c565(mix(bg, col, 0.25f + beatGlow * 0.35f)));
  gfx->fillCircle(ax, ay, 12, c565(gem));
  gfx->fillCircle(ax - 4, ay - 4, 4, c565(WHITE_));

  // 身體
  gfx->fillEllipse(CX, cy, rx, ry, c565(body));
  gfx->fillEllipse(CX - rx * 0.32f, cy - ry * 0.42f, rx * 0.26f, ry * 0.15f, c565(mix(body, WHITE_, 0.5f)));

  // 臉頰
  RGB cheek = mix(body, PINK, happy ? 0.8f : 0.45f);
  gfx->fillEllipse(CX - 62 * s, cy + 22 * s, 15, 9, c565(cheek));
  gfx->fillEllipse(CX + 62 * s, cy + 22 * s, 15, 9, c565(cheek));

  // 眼睛
  uint16_t ink = c565(INK);
  bool blinking = (now >= blinkAt && now < blinkAt + 130);
  for (int side = -1; side <= 1; side += 2) {
    int16_t ex = CX + side * 36 * s, ey = cy - 8 * s;
    if (happy) {                                   // ^ ^ 笑眼
      gfx->fillArc(ex, ey + 8, 17, 11, 200, 340, ink);
    } else if (blinking) {
      gfx->fillRoundRect(ex - 15, ey - 2, 30, 5, 2, ink);
    } else {
      int16_t eh = (level == 2) ? 17 : 21;         // 緊張時眼睛瞪小一點
      gfx->fillEllipse(ex, ey, 17, eh, c565(WHITE_));
      int16_t px = ex + (int16_t)(lookX * 6), py = ey + (int16_t)(lookY * 8);
      gfx->fillCircle(px, py, 10, ink);
      gfx->fillCircle(px - 4, py - 5, 4, c565(WHITE_));
    }
  }

  // 嘴巴
  int16_t my = cy + 22 * s;
  if (happy) {
    gfx->fillArc(CX, my, 18, 0, 0, 180, ink);    // 張嘴大笑
    gfx->fillEllipse(CX, my + 11, 8, 5, c565(PINK));
  } else if (level == 2) {
    gfx->fillEllipse(CX, my + 6, 7, 9, ink);      // 「o」驚訝
  } else if (level == 1) {
    gfx->fillRoundRect(CX - 11, my + 4, 22, 5, 2, ink);
  } else {
    gfx->fillArc(CX, my, 14, 10, 20, 160, ink);   // 微笑
  }

  // 愛心
  for (auto &h : hearts) {
    if (!h.on || now < h.t0) continue;
    float p = (now - h.t0) / 1200.0f;
    if (p >= 1) { h.on = false; continue; }
    int16_t hx = h.x + h.vx * p * 60, hy = h.y - p * 90;
    heart(hx, hy, 11 + (int16_t)(p * 4), c565(mix(PINK, bg, p * p)));
  }

  // 點在外面的小星光
  if (spark.on) {
    float p = (now - spark.t0) / 500.0f;
    if (p >= 1) spark.on = false;
    else {
      uint16_t c = c565(mix(WHITE_, bg, p));
      int16_t L = 10 + p * 14;
      gfx->drawLine(spark.x - L, spark.y, spark.x + L, spark.y, c);
      gfx->drawLine(spark.x, spark.y - L, spark.x, spark.y + L, c);
      ring(spark.x, spark.y, 4 + p * 18, 2, c);
    }
  }

  // --- 文字 ---
  char buf[24];
  snprintf(buf, sizeof(buf), "%c %d", 3, (int)(bpm + 0.5f));      // 字元 3 是愛心
  textCenter(buf, 40, 4, c565(mix(WHITE_, col, 0.4f + beatGlow * 0.4f)));
  textCenter("BPM", 76, 2, c565(GREY));
  textCenter(LEVEL_NAME[level], 392, 3, c565(col));
  snprintf(buf, sizeof(buf), mode < 0 ? "FAKE DATA  AUTO" : "FAKE DATA  LEVEL %d", mode);
  textCenter(buf, 426, 1, c565(GREY));

  gfx->flush();
}

// ============================
void setup() {
  Serial.begin(115200);
  uint32_t t0 = millis();
  while (!Serial && millis() - t0 < 3000) delay(10);   // 等 Serial Monitor 連上，才看得到開機訊息
  Serial.println("# STEP 20 boot");
  Serial.printf("# PSRAM found: %s, size %u bytes\n", psramFound() ? "yes" : "NO", (unsigned)ESP.getPsramSize());
  Serial.println("# board: ESP32-S3-Touch-AMOLED-1.43C");

  pinMode(BOOT_BTN, INPUT_PULLUP);
  randomSeed(esp_random());

  pinMode(LED_PIN, OUTPUT);

  if (!gfx->begin()) {
    Serial.println("# 螢幕初始化失敗：確認 PSRAM 設成 OPI PSRAM");
    while (true) delay(1000);
  }
  Serial.println("# display begin OK");
  panel->setBrightness(200);     // 0～255，AMOLED 太亮會耗電
  gfx->fillScreen(0);
  gfx->flush();

  touchInit();
  scriptStart = millis();
  nextBeatAt = millis() + 500;
  Serial.println("# STEP 20 AMOLED pet ready. Tap the pet! BOOT = change level mode");
}

void loop() {
  static uint32_t last = millis();
  static bool wasTouching = false;
  static bool lastBtn = HIGH;
  static uint32_t btnAt = 0, frames = 0, fpsAt = 0;

  uint32_t now = millis();
  float dt = (now - last) / 1000.0f;
  last = now;

  // 觸控（只在按下那一刻算一次點擊）
  int16_t tx, ty;
  bool touching = readTouch(tx, ty);
  if (touching && !wasTouching) onTap(tx, ty, now);
  if (touching) { touchX = tx; touchY = ty; lastTouchAt = now; }
  wasTouching = touching;

  // BOOT 鍵切換模式
  bool btn = digitalRead(BOOT_BTN);
  if (btn == LOW && lastBtn == HIGH && now - btnAt > 250) {
    btnAt = now;
    mode = (mode >= 2) ? -1 : mode + 1;
    scriptIdx = 0; scriptStart = now;
    Serial.printf("# mode = %s\n", mode < 0 ? "AUTO" : LEVEL_NAME[mode]);
  }
  lastBtn = btn;

  updateFakeHeart(now);

  // 平滑與衰減
  smoothI += (level / 2.0f - smoothI) * min(1.0f, dt * 2.5f);
  beatGlow *= expf(-dt / 0.18f);
  if (beatGlow < 0.3f) digitalWrite(LED_PIN, LOW);

  // 眼睛看哪裡：2 秒內有點螢幕就看點的位置，不然隨機張望
  if (now - lastTouchAt < 2000) {
    float dx = touchX - CX, dy = touchY - (PET_Y - 8);
    float d = max(1.0f, sqrtf(dx * dx + dy * dy));
    lookTX = dx / d; lookTY = dy / d;
  } else if (now >= nextLookAt) {
    lookTX = random(-60, 61) / 100.0f;
    lookTY = random(-40, 41) / 100.0f;
    nextLookAt = now + random(1500, 4000);
  }
  lookX += (lookTX - lookX) * min(1.0f, dt * 8);
  lookY += (lookTY - lookY) * min(1.0f, dt * 8);

  // 眨眼（緊張時眨得比較頻繁）
  if (now > blinkAt + 130) blinkAt = now + (level == 2 ? random(900, 2000) : random(2500, 5000));

  drawFrame(now, dt);

  frames++;
  if (now - fpsAt >= 5000) {
    Serial.printf("# fps %.1f\n", frames * 1000.0f / (now - fpsAt));
    frames = 0; fpsAt = now;
  }
}
