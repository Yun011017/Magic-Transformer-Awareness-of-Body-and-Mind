// ============================
// 圓形 AMOLED 貝貝（Magic Transformer 螢幕版）
// 開發板：Waveshare ESP32-S3-Touch-AMOLED-1.43C（466×466）
//
// 貝貝是網頁版「貝殼裡的小精靈」的 2D 版本（外型參考 web/js/pet3d.js）：
//   - 每一次心跳：額頭寶石閃光、身體彈一下、腳下放出光環
//   - GSR 相對基準的變化（0～1）：貝殼打開程度、顏色、星光數量、眼睛大小、背景
//   - 依照訊號狀態說出關心的話，變化明顯時邀請一起深呼吸
//
// 在網頁搭配好的角色同步過來後（appearance.h），會改播那隻角色的動畫和台詞（pet_player.h、pet_lines.h），
// 表情、動作依同樣的訊號狀態變化。網頁按「恢復預設貝貝」就換回內建的貝貝。
//
// 訊號來源：用 Wi-Fi 連到感測器板（firmware/magic_transformer）開的熱點，
//           接收和網頁相同的 WebSocket 資料；連不上時角色照樣待機、可以摸，但不顯示數值
// 螢幕設定：在網頁「螢幕設定」調整（角色、配色、背景、關心訊息、呼吸節奏、亮度、方向、暱稱），
//           按「同步到螢幕」後經感測器板轉給這塊板子，存在 NVS，重開機也會保留
//
// 操作：
//   - 點貝貝：互動反應
//   - 點「陪我」：選現在的感覺，角色帶你做一個小練習（care.h）；訊號變化持續一段時間，角色也會自己來問
//   - 長按貝貝 1.5 秒：重新建立基準
//   - 點旁邊：貝貝看向你點的位置；同步的角色會往那一側歪頭聽你說
//   - 同步的角色還可以撫摸（來回摸）、拖著走、快滑後放開（會碰到圓框彈回來）
//   - 聲音：角色叫聲、動作音、系統音效從板上的喇叭播放（pet_sound.h），省電模式不出聲
//   - 從角色旁邊往左右滑：健康紀錄（今天、本週、本月，health_view.h）
//   - BOOT 鍵：短按、按兩下、長按的功能在網頁「螢幕設定」選（預設：聲音開關、深呼吸、重新建立基準）
//     「重新建立基準」在沒連感測器時改成切換模擬數值（自動 → 平穩 → 有變化 → 變化明顯 → 關）
//
// 需要的函式庫：GFX Library for Arduino（Moon On Our Nation）、WebSockets（Markus Sattler）
// 開發板設定：ESP32S3 Dev Module、Flash 8MB、PSRAM OPI PSRAM、USB CDC On Boot Enabled、
//             Partition Scheme「Huge APP (3MB No OTA/1MB SPIFFS)」
// 改了台詞之後要重新產生字型：python3 tools/make_amoled_font.py
// （同步角色的台詞來自網頁：先執行 python3 tools/make_pet_lines.py）
// ============================
#include <Arduino_GFX_Library.h>
#include <Wire.h>
#include <WiFi.h>
#include <WebSocketsClient.h>
#include <Preferences.h>
#include <algorithm>
#include <string>
#include "config.h"
#include "beibei_font.h"
#include "pet_lines.h"
#include "care_rules.h"

#define FW_VERSION "2.9"

#define SCR 466
#define CX  (SCR / 2)

Arduino_DataBus *bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCK, LCD_D0, LCD_D1, LCD_D2, LCD_D3);
Arduino_CO5300 *panel = new Arduino_CO5300(bus, LCD_RST, 0, SCR, SCR, 6, 0, 0, 0);
Arduino_Canvas *gfx = new Arduino_Canvas(SCR, SCR, panel, 0, 0, 0);
uint16_t *fb = nullptr;
WebSocketsClient ws;
#include "appearance.h"
#include "health_log.h"

// 這一刻的狀態（readScene() 判斷），放前面是因為 Arduino 會把函式宣告自動提到最上面
struct Scene {
  bool live;        // 有訊號而且手指放著
  bool numbers;     // 顯示 BPM／GSR
  bool breathing;   // 深呼吸引導中
  bool waiting;     // 感測器在線，等手指放上
  bool linked;      // 剛偵測到手指（共鳴連結成功）
  bool happy;       // 基準完成、恢復平穩、深呼吸完成、伸展
  bool comfort;     // 變化明顯、心率偏快、邀請深呼吸
  bool changing;    // 有變化
  bool care;        // 陪伴流程中（care.h）
};

// ============================
// 顏色
// ============================
struct RGB { uint8_t r, g, b; };
// 配色（和網頁 web/js/screen_settings.js 的 PALETTES 相同）：平穩、有變化、變化明顯
const RGB PALETTES[][3] = {
  {{0x6f, 0xe3, 0xd4}, {0xff, 0x8f, 0xc8}, {0xb5, 0x8b, 0xff}},   // classic 經典
  {{0x6f, 0xd3, 0xff}, {0x4f, 0x8b, 0xff}, {0x7a, 0x5c, 0xff}},   // ocean 海洋
  {{0xff, 0xd3, 0x6f}, {0xff, 0x9f, 0x6f}, {0xff, 0x6f, 0x8f}},   // sunset 夕陽
  {{0xe8, 0xe8, 0xf0}, {0xb8, 0xb8, 0xd0}, {0x90, 0x90, 0xb8}},   // mono 單色
};
const char *PALETTE_KEYS[] = {"classic", "ocean", "sunset", "mono"};
// 背景：平穩、變化明顯時的底色與地面
const RGB BACKGROUNDS[][3] = {
  {{0x14, 0x1a, 0x33}, {0x2b, 0x16, 0x40}, {0x25, 0x1d, 0x47}},   // stars 星空
  {{0x08, 0x22, 0x36}, {0x16, 0x1d, 0x4a}, {0x12, 0x30, 0x40}},   // ocean 海底
  {{0x1a, 0x16, 0x38}, {0x30, 0x14, 0x3a}, {0x22, 0x1a, 0x40}},   // gradient 漸層
  {{0x00, 0x00, 0x00}, {0x00, 0x00, 0x00}, {0x00, 0x00, 0x00}},   // black 純黑省電
};
const char *BG_KEYS[] = {"stars", "ocean", "gradient", "black"};
enum { BG_STARS, BG_OCEAN, BG_GRADIENT, BG_BLACK };
const char *CHARACTER_KEYS[] = {"beibei"};   // 之後加角色：在這裡和 drawCharacter() 各加一項
enum { CH_BEIBEI };
const char *BREATH_KEYS[] = {"426", "4444"};
// BOOT 鍵可以選的功能（和網頁 web/js/screen_settings.js 的 BUTTONS 相同）
const char *BTN_KEYS[] = {"none", "sound", "vol", "bright", "breath", "base", "eco", "health", "show"};
enum { BTN_NONE, BTN_SOUND, BTN_VOL, BTN_BRIGHT, BTN_BREATH, BTN_BASE, BTN_ECO, BTN_HEALTH, BTN_SHOW, BTN_COUNT };
// 呼吸節奏（毫秒）：吸氣、停住、吐氣、停住
const uint16_t BREATH_PATTERNS[][4] = { {4000, 2000, 6000, 0}, {4000, 4000, 4000, 4000} };

RGB C_CALM, C_MID, C_HIGH, BG_CALM, BG_HIGH, FLOOR;
const RGB WHITE_  = {0xff, 0xff, 0xff};
const RGB BLACK_  = {0x00, 0x00, 0x00};
const RGB BODY_EDGE = {0x9c, 0x8a, 0xc4};
const RGB BODY_MID  = {0xe6, 0xdc, 0xf4};
const RGB SHELL     = {0x8a, 0x62, 0xb0};
const RGB SHELL_DK  = {0x3b, 0x2b, 0x4d};
const RGB EYE       = {0x14, 0x0e, 0x28};
const RGB EYE_IN    = {0x2e, 0x24, 0x5e};
const RGB BLUSH     = {0xff, 0x9f, 0xcf};
const RGB STAR      = {0xff, 0xe9, 0xa8};
const RGB INK       = {0x2a, 0x1d, 0x4a};
const RGB BUBBLE    = {0xee, 0xee, 0xf4};
const RGB GREY      = {0x8a, 0x8e, 0xaa};
const RGB HEART     = {0xff, 0x6f, 0xa8};

RGB mix(RGB a, RGB b, float t) {
  t = constrain(t, 0.0f, 1.0f);
  return { (uint8_t)(a.r + (b.r - a.r) * t), (uint8_t)(a.g + (b.g - a.g) * t), (uint8_t)(a.b + (b.b - a.b) * t) };
}
uint16_t c565(RGB c) { return ((c.r & 0xF8) << 8) | ((c.g & 0xFC) << 3) | (c.b >> 3); }
RGB levelColor(float i) {
  return i < 0.5f ? mix(C_CALM, C_MID, i * 2) : mix(C_MID, C_HIGH, (i - 0.5f) * 2);
}

// ============================
// 螢幕設定（網頁同步過來，存在 NVS；config.h 是預設值）
// ============================
struct Settings {
  uint32_t rev = 0;
  uint8_t character = CH_BEIBEI;
  uint8_t palette = 0;
  uint8_t bg = BG_STARS;
  bool careBreath = true, careBpm = true, careStretch = true, careIdle = true;
  uint16_t stretchMin = CARE_STRETCH_MS / 60000;
  uint16_t bpmHigh = CARE_BPM_HIGH;
  uint8_t breath = 0;
  uint8_t rounds = 3;
  uint8_t bright = BRIGHTNESS * 100 / 255;   // %
  bool flip = FLIP_180;
  bool dim = true;
  bool eco = false;                          // 省電模式：暫時覆蓋背景、亮度、待機時間，並且不出聲
  bool sound = true;                         // 聲音總開關
  uint8_t vol = 60;                          // 音量 %
  bool sndPet = true, sndSys = true, sndHeart = false;   // 角色聲音、提示與引導、心跳聲
  uint8_t btnTap = BTN_SOUND, btnDbl = BTN_BREATH, btnHold = BTN_BASE;   // BOOT 鍵：短按、按兩下、長按
  char nick[40] = "";
};
Settings S;

// 聲音（pet_sound.h）
// 每隻角色的聲音，順序和 tools/make_screen_sounds.mjs 的 CALLS 相同
enum PetSnd { PS_GREET, PS_CURIOUS, PS_HAPPY, PS_PROTEST, PS_PETTED, PS_CUDDLE, PS_COMFORT, PS_STEP };
// 系統音效，順序和 tools/make_screen_sounds.mjs 的 SYS 相同
enum SysSnd { SS_LINK, SS_UNLINK, SS_DONE, SS_SET, SS_FINGER, SS_BEGIN, SS_BASE, SS_HEART, SS_HEART1, SS_HEART2, SS_INVITE,
              SS_IN, SS_OUT6, SS_OUT4, SS_CALM, SS_CARE, SS_STRETCH, SS_BOOT, SS_ECO, SS_COUNT };
void playSys(int s, bool aux = false);
void petCall(PetSnd c, uint32_t now);
extern uint32_t poutUntil;
void soundForLine(const char *m);
void soundBeat();
void soundLook();
void soundLink(bool on);
void soundSettings(const Settings &was);
bool soundOk();

Preferences prefs;

float jsonNum(const char *s, const char *key, float def) {
  const char *p = strstr(s, key);
  return p ? atof(p + strlen(key)) : def;
}

// 讀 true/false（也接受 1/0）
bool jsonBool(const char *s, const char *key, bool def) {
  const char *p = strstr(s, key);
  if (!p) return def;
  p += strlen(key);
  while (*p == ' ') p++;
  if (*p == 't' || *p == '1') return true;
  if (*p == 'f' || *p == '0') return false;
  return def;
}

// 讀 "key":"值"（只處理 \" 和 \\ 跳脫）
bool jsonStr(const char *s, const char *key, char *out, size_t n) {
  const char *p = strstr(s, key);
  if (!p) return false;
  p += strlen(key);
  size_t i = 0;
  while (*p && *p != '"' && i + 1 < n) {
    if (*p == '\\' && p[1]) p++;
    out[i++] = *p++;
  }
  out[i] = 0;
  return true;
}

int keyIndex(const char *v, const char *const *keys, int n, int def) {
  for (int i = 0; i < n; i++) if (!strcmp(v, keys[i])) return i;
  return def;
}

uint8_t bgNow = BG_STARS;   // 實際顯示的背景（省電模式一律純黑）
void applyLook() {
  C_CALM = PALETTES[S.palette][0]; C_MID = PALETTES[S.palette][1]; C_HIGH = PALETTES[S.palette][2];
  bgNow = S.eco ? BG_BLACK : S.bg;
  BG_CALM = BACKGROUNDS[bgNow][0]; BG_HIGH = BACKGROUNDS[bgNow][1]; FLOOR = BACKGROUNDS[bgNow][2];
}

bool nickSupported(const char *n);

// 解析設定；欄位缺少就用預設值，數值超出範圍就夾到合理範圍
Settings parseSettings(const char *j);
Settings parseSettings(const char *j) {
  Settings x;
  char v[48];
  const char *r = strstr(j, "\"rev\":");
  x.rev = r ? strtoul(r + 6, nullptr, 10) : 0;
  if (jsonStr(j, "\"character\":\"", v, sizeof(v))) x.character = keyIndex(v, CHARACTER_KEYS, 1, CH_BEIBEI);
  if (jsonStr(j, "\"palette\":\"", v, sizeof(v))) x.palette = keyIndex(v, PALETTE_KEYS, 4, 0);
  if (jsonStr(j, "\"bg\":\"", v, sizeof(v))) x.bg = keyIndex(v, BG_KEYS, 4, BG_STARS);
  if (jsonStr(j, "\"breath\":\"", v, sizeof(v))) x.breath = keyIndex(v, BREATH_KEYS, 2, 0);
  x.careBreath = jsonBool(j, "\"careBreath\":", x.careBreath);
  x.careBpm = jsonBool(j, "\"careBpm\":", x.careBpm);
  x.careStretch = jsonBool(j, "\"careStretch\":", x.careStretch);
  x.careIdle = jsonBool(j, "\"careIdle\":", x.careIdle);
  x.stretchMin = constrain((int)jsonNum(j, "\"stretchMin\":", x.stretchMin), 1, 120);
  x.bpmHigh = constrain((int)jsonNum(j, "\"bpmHigh\":", x.bpmHigh), 60, 180);
  x.rounds = constrain((int)jsonNum(j, "\"rounds\":", x.rounds), 1, 10);
  x.bright = constrain((int)jsonNum(j, "\"bright\":", x.bright), 5, 100);
  x.flip = jsonBool(j, "\"flip\":", x.flip);
  x.dim = jsonBool(j, "\"dim\":", x.dim);
  x.eco = jsonBool(j, "\"eco\":", x.eco);
  x.sound = jsonBool(j, "\"sound\":", x.sound);
  x.vol = constrain((int)jsonNum(j, "\"vol\":", x.vol), 0, 100);
  x.sndPet = jsonBool(j, "\"sndPet\":", x.sndPet);
  x.sndSys = jsonBool(j, "\"sndSys\":", x.sndSys);
  x.sndHeart = jsonBool(j, "\"sndHeart\":", x.sndHeart);
  if (jsonStr(j, "\"btnTap\":\"", v, sizeof(v))) x.btnTap = keyIndex(v, BTN_KEYS, BTN_COUNT, x.btnTap);
  if (jsonStr(j, "\"btnDbl\":\"", v, sizeof(v))) x.btnDbl = keyIndex(v, BTN_KEYS, BTN_COUNT, x.btnDbl);
  if (jsonStr(j, "\"btnHold\":\"", v, sizeof(v))) x.btnHold = keyIndex(v, BTN_KEYS, BTN_COUNT, x.btnHold);
  if (jsonStr(j, "\"nick\":\"", x.nick, sizeof(x.nick)) && !nickSupported(x.nick)) {
    Serial.printf("# nick \"%s\" has glyphs not in font, using default\n", x.nick);
    x.nick[0] = 0;
  }
  return x;
}

// ============================
// 中文字（beibei_font.h，4-bit 灰階，直接混色進畫面緩衝）
// ============================
uint32_t utf8Next(const char *&p) {
  uint8_t c = *p++;
  if (c < 0x80) return c;
  int n = (c >= 0xF0) ? 3 : (c >= 0xE0) ? 2 : 1;
  uint32_t cp = c & (0x3F >> n);
  while (n-- && (*p & 0xC0) == 0x80) cp = (cp << 6) | (*p++ & 0x3F);
  return cp;
}

const BbGlyph *findGlyph(const BbFont &f, uint32_t cp) {
  int lo = 0, hi = f.n - 1;
  while (lo <= hi) {
    int m = (lo + hi) / 2;
    if (f.glyphs[m].cp == cp) return &f.glyphs[m];
    if (f.glyphs[m].cp < cp) lo = m + 1; else hi = m - 1;
  }
  return nullptr;
}

int textWidth(const BbFont &f, const char *s, const char *end = nullptr) {
  int w = 0;
  while (*s && (!end || s < end)) {
    const BbGlyph *g = findGlyph(f, utf8Next(s));
    w += g ? g->adv : f.h / 2;
  }
  return w;
}

inline uint16_t blend565(uint16_t bg, uint16_t fg, uint8_t a) {   // a：0～15
  if (a >= 15) return fg;
  int r = (bg >> 11) + (((int)(fg >> 11) - (int)(bg >> 11)) * a) / 15;
  int g = ((bg >> 5) & 63) + (((int)((fg >> 5) & 63) - (int)((bg >> 5) & 63)) * a) / 15;
  int b = (bg & 31) + (((int)(fg & 31) - (int)(bg & 31)) * a) / 15;
  return (uint16_t)((r << 11) | (g << 5) | b);
}

int drawText(const BbFont &f, int x, int y, const char *s, RGB col, const char *end = nullptr) {
  uint16_t c = c565(col);
  while (*s && (!end || s < end)) {
    const BbGlyph *g = findGlyph(f, utf8Next(s));
    if (!g) { x += f.h / 2; continue; }
    const uint8_t *d = f.data + g->off;
    for (int yy = 0; yy < f.h; yy++) {
      int py = y + yy;
      if (py < 0 || py >= SCR) continue;
      for (int xx = 0; xx < g->adv; xx++) {
        int idx = yy * g->adv + xx;
        uint8_t a = (idx & 1) ? (d[idx >> 1] & 0x0F) : (d[idx >> 1] >> 4);
        int px = x + xx;
        if (a && px >= 0 && px < SCR) fb[py * SCR + px] = blend565(fb[py * SCR + px], c, a);
      }
    }
    x += g->adv;
  }
  return x;
}

void drawTextCenter(const BbFont &f, int y, const char *s, RGB col) {
  drawText(f, CX - textWidth(f, s) / 2, y, s, col);
}

// 暱稱的每個字都要在字型裡（缺字就改用預設稱呼），最多 8 個字
bool nickSupported(const char *n) {
  int count = 0;
  while (*n) {
    if (!findGlyph(BB_FONT_S, utf8Next(n))) return false;
    if (++count > 8) return false;
  }
  return true;
}

// 依寬度斷行（最多 3 行），回傳行數
int wrapText(const BbFont &f, const char *s, int maxW, const char *starts[3], const char *ends[3]) {
  int lines = 0;
  while (*s && lines < 3) {
    const char *p = s, *lastFit = s, *before = s;   // before：最後一個字的前面
    int w = 0;
    while (*p) {
      const char *q = p;
      const BbGlyph *g = findGlyph(f, utf8Next(q));
      int cw = g ? g->adv : f.h / 2;
      if (w + cw > maxW && p != s) break;
      w += cw;
      before = p;
      p = q;
      lastFit = p;
    }
    // 標點不放在下一行的開頭：把前一個字一起帶下去
    for (const char *c : {"？", "，", "。", "！", "…", "、"})
      if (*p && before != s && !strncmp(p, c, 3)) lastFit = before;
    starts[lines] = s;
    ends[lines] = lastFit;
    lines++;
    s = lastFit;
  }
  return lines;
}

// ============================
// 訊號狀態。戴好、基準、分級由感測器板判斷（board），螢幕只照著顯示；
// 模擬數值和舊版感測器板沒有這些欄位，才用這裡自己的判斷
// ============================
struct Signal {
  float bpm = 0;
  float gsr = -1;            // 平滑後的 GSR（V），-1 = 還沒有資料
  long lastBeats = -1;
  uint32_t lastBeatAt = 0;
  bool hasBaseline = false;
  float baseGsr = 0;
  bool collecting = false;
  uint32_t collectStart = 0;
  double sum = 0;
  uint32_t n = 0;
  uint32_t fingerSince = 0;
  bool board = false;        // 感測器板有送判斷結果
  bool worn = false;         // 指套和手指都戴好
  uint8_t base = 0;          // 0 沒有基準、1 等穩定、2 正在記錄、3 完成
  uint8_t level = 0;
  int progress = 0;          // 記錄基準的進度 %
  int settle = 0;            // 剛通電，指套電壓還要幾秒才穩定（感測器板送來，0 = 已穩定）
};
Signal sig;

enum Mode { CONNECTING, LIVE, DEMO };
Mode mode = CONNECTING;
uint32_t lastFrameAt = 0;
bool wsConnected = false;
uint32_t rxCount = 0;      // 收到幾筆 Wi-Fi 訊息

const char *LEVEL_TEXT[3] = {"平穩", "有變化", "變化明顯"};

// 感測器板還有可靠的心率（bpm > 0）時，漏幾拍也當作手指還在，數字才不會一直閃成 --
bool fingerOn(uint32_t now) {
  if (sig.board) return sig.worn;
  return sig.lastBeatAt && now - sig.lastBeatAt < (sig.bpm > 0 ? BOARD_HOLD_MS : NO_BEAT_TIMEOUT_MS);
}
float gsrDelta() { return (sig.hasBaseline && sig.gsr >= 0) ? sig.gsr - sig.baseGsr : 0; }
int level() {
  if (!sig.hasBaseline) return 0;
  if (sig.board) return sig.level;
  float a = fabsf(gsrDelta());
  return a >= GSR_LEVEL2 ? 2 : (a >= GSR_LEVEL1 ? 1 : 0);
}
float intensity() {
  if (!sig.hasBaseline) return 0;
  return constrain(fabsf(gsrDelta()) / (GSR_LEVEL2 * 1.3f), 0.0f, 1.0f);
}

// ============================
// 動畫與互動狀態
// ============================
float smoothI = 0, beatGlow = 0, openK = 0.3f, t = 0;
float lookX = 0, lookY = 0, lookTX = 0, lookTY = 0;
uint32_t nextLookAt = 0, blinkAt = 2500, happyStart = 0, happyUntil = 0, lastTouchAt = 0;
bool happyByTap = false;
int16_t touchX = CX, touchY = CX;

struct Ring { bool on; uint32_t t0; RGB c; };
Ring rings[5];
struct Heart { bool on; float x, y, vx; uint32_t t0; };
Heart hearts[4];
struct Star { float x, y, sp, ph; };
Star stars[60];

// 關心訊息
char msg[160] = "";
uint32_t msgSince = 0;
const char *tapMsg = nullptr;
uint32_t tapMsgUntil = 0;
uint32_t baselineDoneAt = 0, recoveredUntil = 0;
uint32_t nextStretchAt = CARE_STRETCH_MS, stretchUntil = 0;
char stretchMsg[80];
bool wasTense = false;
int rotateIdx = 0;
uint32_t rotateAt = 0;

// 才藝表演（函式在 pet_sound.h）
struct Gig { bool on = false, hum = false, calm = false; uint32_t at = 0; uint8_t pet = 0; const char *note = ""; };
Gig gig;
constexpr int HUM = 32, CALM = 64;   // 唱歌的指令加上這個：只哼第一句、建立基準時唱的一段
uint32_t humUntil = 0;           // 互動時哼一句：哼到什麼時候
void humSing(uint32_t now, bool dance);
void showStart(uint32_t now);
void showStop(uint32_t now, bool done);
void updateShow(uint32_t now);
const char *showLine(uint32_t now);
float showBeat(uint32_t now);
float showLeft(uint32_t now);
float showPace();
float showSway();
float showHop();
float showTurn(uint32_t now);

// 深呼吸引導：節奏和輪數來自設定（預設吸 4、停 2、吐 6 秒 × 3 輪）
bool breathing = false;
uint32_t breathStart = 0, breathDoneUntil = 0;
uint32_t breathCycle() {
  const uint16_t *b = BREATH_PATTERNS[S.breath];
  return b[0] + b[1] + b[2] + b[3];
}

bool turnSoon = false;           // 換好造型後要轉身給主人看
// 陪伴流程（care.h）
bool careActive();
bool careRunning();
bool careEntryHit(int16_t x, int16_t y);
bool careQuiet();
bool careTap(int16_t x, int16_t y, uint32_t now);
void careTick(uint32_t now);
void careLost(uint32_t now);
void careBreath(uint32_t now);
const char *careText(uint32_t now);

void sendBaselineCmd() {
  if (mode == LIVE) ws.sendTXT("{\"cmd\":\"baseline\"}");   // 讓感測器板的燈環、馬達也用新基準
}

void startBaseline(uint32_t now) {
  if (sig.settle > 0) return;   // 電壓還在升，現在建立的基準不準；穩定後會自動建立
  if (sig.board) { sendBaselineCmd(); return; }   // 由感測器板記錄，進度會跟著資料送回來
  sig.collecting = true;
  sig.collectStart = now;
  sig.sum = 0;
  sig.n = 0;
  sendBaselineCmd();
  Serial.println("# baseline start");
}

void onBeat(uint32_t now) {
  soundBeat();
  beatGlow = 1;
  digitalWrite(LED_PIN, HIGH);
  for (auto &r : rings) {
    if (!r.on) { r = { true, now, levelColor(smoothI) }; break; }
  }
}

// 每收到一筆資料（真的或假的）
void onFrame(float ppg, float gsr, int pulse, float bpm, long beats, uint32_t now) {
  (void)ppg; (void)pulse;
  if (sig.lastBeats >= 0 && beats != sig.lastBeats) {
    if (!sig.board && !fingerOn(now)) sig.fingerSince = now;
    sig.lastBeatAt = now;
    onBeat(now);
  }
  sig.lastBeats = beats;
  sig.bpm = bpm;
  sig.gsr = sig.gsr < 0 ? gsr : sig.gsr * 0.9f + gsr * 0.1f;
  if (sig.collecting && !sig.board) {
    sig.sum += sig.gsr;
    sig.n++;
    if (now - sig.collectStart >= BASELINE_MS) {
      sig.collecting = false;
      sig.hasBaseline = sig.n > 0;
      sig.baseGsr = sig.sum / max<uint32_t>(1, sig.n);
      baselineDoneAt = now;
      Serial.printf("# baseline GSR = %.3f V\n", sig.baseGsr);
    }
  }
  lastFrameAt = now;
}

// 感測器板的判斷結果：戴好了沒、基準、分級
void onBoard(const char *j, uint32_t now) {
  bool worn = (int)jsonNum(j, "\"worn\":", 0) == 1;
  uint8_t base = constrain((int)jsonNum(j, "\"base\":", 0), 0, 3);
  if (worn && !sig.worn) {
    sig.fingerSince = now;
    if (base == 3 && !sig.board) sig.fingerSince = now - 60000;   // 剛連回來，早就戴好了：不用再說一次連結成功
  }
  if (base == 3 && sig.board && sig.base == 2) baselineDoneAt = now;
  if (base != 3) baselineDoneAt = 0;
  sig.board = true;
  sig.worn = worn;
  sig.base = base;
  sig.level = constrain((int)jsonNum(j, "\"level\":", 0), 0, 2);
  sig.progress = constrain((int)jsonNum(j, "\"bp\":", 0), 0, 100);
  sig.collecting = base == 2;
  sig.hasBaseline = base == 3;
  sig.baseGsr = jsonNum(j, "\"bv\":", 0);
}

// 資料格式：{"t":..,"ppg":..,"gsr":..,"pulse":..,"bpm":..,"beats":..,"level":..,"settle":..,"worn":..,"base":..,"bv":..,"bp":..,"hb":..}

uint32_t settingsNoticeAt = 0, lookNoticeAt = 0;

// 跳一下；byTap：因為被摸（同步角色有專用的動作）
void cheer(uint32_t now, bool byTap) {
  happyStart = now;
  happyUntil = now + 1300;
  happyByTap = byTap;
}

void wake(uint32_t now);
void resetPet(uint32_t now);

void onLookChanged() {
  uint32_t now = millis();
  lookNoticeAt = now;
  showStop(now, false);
  tapMsg = nullptr;
  resetPet(now);
  wake(now);
  cheer(now, false);
  soundLook();
}
// 加長動作也收到了：等歡呼完，轉一圈給主人看新造型
void onShowReady() { turnSoon = true; wake(millis()); }

void makeHello(char *out, size_t n) {
  snprintf(out, n, "{\"cmd\":\"hello\",\"device\":\"amoled\",\"fw\":\"" FW_VERSION "\",\"settingsRev\":%u,\"eco\":%d,\"snd\":%d}", S.rev, S.eco, soundOk());
}

void onSettingsMessage(const char *json, uint32_t now) {
  // 不完整的訊息（沒有 rev 或沒有結尾）就不理，保留原本的設定
  if (!strstr(json, "\"rev\":") || !strchr(json, '}')) { Serial.println("# bad settings ignored"); return; }
  Settings x = parseSettings(json), was = S;
  S = x;
  applyLook();
  soundSettings(was);
  prefs.putString("json", json);
  char ack[64];
  snprintf(ack, sizeof(ack), "{\"cmd\":\"settingsAck\",\"rev\":%u}", S.rev);
  ws.sendTXT(ack);       // 經感測器板轉告網頁（沒連上就不會送出）
  Serial.println(ack);   // 用 USB 直接同步時，網頁從序列埠讀這一行
  settingsNoticeAt = now;
  wake(now);
  cheer(now, false);
  Serial.printf("# settings rev %u applied (palette %d, bg %d, breath %d, nick \"%s\")\n",
                S.rev, S.palette, S.bg, S.breath, S.nick);
}

// 網頁對時、要健康紀錄（health_log.h）。從哪條線來就從哪條線回
extern bool hlDemo;
bool careFromWeb(const char *json, uint32_t now);   // care.h
bool onHealthMessage(const char *json, bool usb) {
  if (strstr(json, "\"cmd\":\"clock\"")) {
    hl.goalWear = constrain(hlNum(json, "\"wear\":", hl.goalWear), 5u, 600u);
    hl.goalBreath = constrain(hlNum(json, "\"breath\":", hl.goalBreath), 1u, 20u);
    char goal[16];
    snprintf(goal, sizeof(goal), "%d,%d", hl.goalWear, hl.goalBreath);
    if (prefs.getString("goal", "") != goal) prefs.putString("goal", goal);
    hl.setClock(hlNum(json, "\"now\":", 0));
    hlDemo = strstr(json, "\"demo\":true") != nullptr;
    return true;
  }
  if (!strstr(json, "\"cmd\":\"health\"")) return false;
  if (careFromWeb(json, millis())) return true;
  static char out[2000];
  if (strstr(json, "\"clear\":true")) hl.clear();
  hl.chunk(hlNum(json, "\"from\":", 0), out, sizeof(out));
  if (usb) Serial.println(out); else ws.sendTXT(out);
  return true;
}

// 用 USB 線直接同步：網頁（Chrome／Edge 的 Web Serial）送一行 {"cmd":"settings",...}\n
void pollSerialSettings(uint32_t now) {
  static char line[2048];   // 一塊素材約 1450 字
  static size_t n = 0;
  static bool overflow = false;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      line[n] = 0;
      if (!overflow && strstr(line, "\"cmd\":\"settings\"")) onSettingsMessage(line, now);
      else if (!overflow && onHealthMessage(line, true)) {}
      else if (!overflow && strstr(line, "\"cmd\":\"look\"")) receiveLook(line);
      else if (!overflow && strstr(line, "\"cmd\":\"getScreen\"")) {
        char hello[128];
        makeHello(hello, sizeof(hello));
        Serial.println(hello);
      }
      n = 0;
      overflow = false;
    } else if (n < sizeof(line) - 1) {
      line[n++] = c;
    } else {
      overflow = true;   // 太長的行直接丟掉
    }
  }
}

// 換了訊號來源（或斷線）：舊讀值、舊提示都不留
void clearSignal() {
  sig = Signal();
  baselineDoneAt = recoveredUntil = 0;
  wasTense = false;
  for (auto &r : rings) r.on = false;
}

void onWsEvent(WStype_t type, uint8_t *payload, size_t len) {
  uint32_t now = millis();
  if (type == WStype_CONNECTED) {
    wsConnected = true;
    char hello[128];
    makeHello(hello, sizeof(hello));
    ws.sendTXT(hello);
    Serial.println("# sensor connected");
  } else if (type == WStype_DISCONNECTED) {
    wsConnected = false;                      // 短暫斷線先保留畫面，超過 SENSOR_LOST_MS 才算斷線（loop）
    Serial.println("# sensor disconnected");
  } else if (type == WStype_TEXT) {
    rxCount++;
    static char buf[2048];
    size_t n = min(len, sizeof(buf) - 1);
    memcpy(buf, payload, n);
    buf[n] = 0;
    if (strstr(buf, "\"cmd\":\"settings\"")) { onSettingsMessage(buf, now); return; }
    if (strstr(buf, "\"cmd\":\"look\"")) { receiveLook(buf); return; }
    if (onHealthMessage(buf, false)) return;
    if (!strstr(buf, "\"beats\":")) return;
    if (mode != LIVE) {                       // 從示範或連線中切到真實資料：重新開始
      clearSignal();
      mode = LIVE;
      soundLink(true);
      Serial.println("# sensor live");
    }
    bool board = strstr(buf, "\"worn\":");   // 舊版感測器板沒有這些欄位
    if (board) onBoard(buf, now);
    sig.settle = (int)jsonNum(buf, "\"settle\":", 0);   // 舊韌體沒有這一欄，當作已穩定
    onFrame(jsonNum(buf, "\"ppg\":", 0), jsonNum(buf, "\"gsr\":", 0), (int)jsonNum(buf, "\"pulse\":", 0),
            jsonNum(buf, "\"bpm\":", 0), (long)jsonNum(buf, board ? "\"hb\":" : "\"beats\":", 0), now);
  }
}

// 把已經送到的訊息一次收完。ws.loop() 一次只收一筆，感測器板每秒送 25 筆，畫面每秒只畫約 8 次；
// 一次只收一筆的話會越積越多，心跳慢好幾秒，角色素材也會等不到或被丟掉
void pollSensor() {
  uint32_t t0 = millis();
  int waited = 0;
  while (millis() - t0 < 60) {               // 最多 60 ms，畫面才不會停住
    uint32_t n = rxCount;
    ws.loop();
    if (rxCount != n) continue;              // 還有就繼續收
    // 正在同步角色：網頁收到回覆才送下一塊，稍等一下就能在同一輪多收幾塊
    if (!wsConnected || !packId || millis() - packAt > 500 || ++waited > 40) break;
    delay(1);
  }
}

// 顧著和感測器板的連線
void linkWatch() {
  static uint32_t seen = 0, at = 0;
  static bool fast = false;
  uint32_t now = millis();
  // 感測器板一直都有資料；連著卻很久沒收到，代表那條連線其實已經斷了（例如板子重開），重新連
  if (!wsConnected || rxCount != seen) { seen = rxCount; at = now; }
  else if (now - at > SENSOR_LOST_MS) { at = now; Serial.println("# link silent, reconnecting"); ws.disconnect(); }
  // 同步角色時 Wi-Fi 不打瞌睡：每一塊都要等回覆，平常省電的收法會多等很久
  bool want = wsConnected && packAt && now - packAt < 3000;
  if (want != fast) { fast = want; WiFi.setSleep(!want); }
}

// ============================
// 模擬數值（沒接感測器時用 BOOT 鍵才會開始，畫面標示「模擬」）
// ============================
struct FakeStep { int level; uint32_t ms; };
const FakeStep FAKE_SCRIPT[] = { {0, 20000}, {1, 12000}, {2, 25000}, {1, 8000}, {0, 20000} };
const int FAKE_N = sizeof(FAKE_SCRIPT) / sizeof(FAKE_SCRIPT[0]);
const float FAKE_BPM[3] = {68, 84, 104};
const float FAKE_DGSR[3] = {0.0f, 0.06f, 0.15f};
int fakeForce = -1, fakeIdx = 0;
uint32_t fakeStepAt = 0, fakeNextBeat = 0, fakeLastFrame = 0;
long fakeBeats = 0;
float fakeBpm = 70, fakeGsr = 1.0f;

void fakeTick(uint32_t now) {
  if (now - fakeLastFrame < 40) return;
  fakeLastFrame = now;
  if (now - fakeStepAt >= FAKE_SCRIPT[fakeIdx].ms) { fakeIdx = (fakeIdx + 1) % FAKE_N; fakeStepAt = now; }
  int lv = fakeForce >= 0 ? fakeForce : FAKE_SCRIPT[fakeIdx].level;
  if (!sig.hasBaseline) lv = 0;                         // 建立基準時保持平穩
  if (now >= fakeNextBeat) {
    fakeBeats++;
    fakeBpm += (FAKE_BPM[lv] + random(-30, 31) / 10.0f - fakeBpm) * 0.25f;
    fakeNextBeat = now + (uint32_t)(60000.0f / fakeBpm * (1 + random(-30, 31) / 1000.0f));
  }
  fakeGsr += (1.0f + FAKE_DGSR[lv] - fakeGsr) * 0.01f;
  onFrame(500, fakeGsr + random(-3, 4) / 1000.0f, 0, fakeBpm, fakeBeats, now);
}

// ============================
// 觸控 CST820
// ============================
void touchInit() {
  pinMode(TP_RST, OUTPUT);
  digitalWrite(TP_RST, HIGH); delay(50);
  digitalWrite(TP_RST, LOW);  delay(50);
  digitalWrite(TP_RST, HIGH); delay(200);
  Wire.begin(TP_SDA, TP_SCL, 400000);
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
  int16_t tx = ((b[0] & 0x0F) << 8) | b[1];
  int16_t ty = ((b[2] & 0x0F) << 8) | b[3];
#if TOUCH_SWAP_XY
  int16_t tt = tx; tx = ty; ty = tt;
#endif
#if TOUCH_MIRROR_X
  tx = SCR - 1 - tx;
#endif
#if TOUCH_MIRROR_Y
  ty = SCR - 1 - ty;
#endif
  if (S.flip) { tx = SCR - 1 - tx; ty = SCR - 1 - ty; }
  x = constrain(tx, 0, SCR - 1);
  y = constrain(ty, 0, SCR - 1);
  return true;
}

// ============================
// 版面
// ============================
#define BODY_Y  250     // 貝貝身體中心
#define BODY_R  86
#define HINGE_Y 305     // 貝殼鉸鏈
#define BOWL_Y  332     // 下殼

bool inPet(int16_t x, int16_t y);
bool inBeibei(int16_t x, int16_t y) {
  if (look.active) return inPet(x, y);
  int dx = x - CX, dy = y - BODY_Y;
  return dx * dx + dy * dy < (BODY_R + 30) * (BODY_R + 30);
}

const char *TAP_LINES[] = {"嘿嘿，好癢～", "謝謝你摸摸我！", "我一直都在這裡陪你喔"};

// 同步角色的台詞；內建貝貝回傳 nullptr，用這個檔案裡的 LINES_*
const PetLines *petLines() { return look.active && look.pet < PET_COUNT ? &PET_LINES[look.pet] : nullptr; }

int petTop();
void tapBeside(int16_t x, uint32_t now);
void countPokes(uint32_t now);
void onTap(int16_t x, int16_t y, uint32_t now) {
  if (careTap(x, y, now)) return;
  lastTouchAt = now;
  touchX = x; touchY = y;
  if (!inBeibei(x, y)) {
    if (look.active) tapBeside(x, now);     // 點旁邊：往那一側歪頭聽你說
    return;
  }
  if (look.active) countPokes(now);
  static uint32_t tapAt = 0;
  if (now >= poutUntil) petCall(!tapAt || now - tapAt > 60000 ? PS_GREET : PS_HAPPY, now);   // 隔一陣子才來摸：先打招呼
  tapAt = now;
  cheer(now, true);
  const PetLines *L = petLines();
  tapMsg = L ? L->poke[random(0, 3)] : TAP_LINES[random(0, 3)];
  tapMsgUntil = now + 3000;
  float top = L ? petTop() + 16 : BODY_Y - BODY_R - 10;
  for (int i = 0; i < 3; i++)
    hearts[i] = { true, (float)(CX - 55 + i * 55), top, random(-6, 7) / 10.0f, now + i * 120 };
}

// ============================
// 關心訊息
// ============================
const char *LINES_0[] = {"你的訊號很平穩，我也跟著放鬆了～", "今天辛苦了，記得喝口水喔", "有你陪著，我覺得好安心"};
const char *LINES_1[] = {"我感覺到你的訊號在變化！", "還好嗎？慢慢來，我在這裡"};
const char *LINES_2[] = {"哇！訊號變化好明顯，貝殼都打開了！", "沒關係，先停下來感受一下身體"};

// 剛開機、感測器還在暖機時說的話：專心歡迎，不提暖機。每 7 秒換一句，中斷過就從第一句開始
const char *LINES_WELCOME[] = {"嗨～你來啦！我好開心", "今天辛苦了，坐一下吧", "慢慢來，我會陪著你"};
const char *welcomeLine(uint32_t now) {
  static uint32_t from = 0, seen = 0;
  if (!seen || now - seen > 5000) from = now;
  seen = now;
  return LINES_WELCOME[(now - from) / 7000 % 3];
}

// withNick：有設定暱稱時在句首加上「暱稱，」
void say(const char *m, uint32_t now, bool withNick = false) {
  char b[sizeof(msg)];
  if (withNick && S.nick[0]) snprintf(b, sizeof(b), "%s，%s", S.nick, m);
  else snprintf(b, sizeof(b), "%s", m);
  if (strcmp(b, msg)) { strcpy(msg, b); msgSince = now; Serial.printf("# say: %s\n", msg); soundForLine(msg); }
}

void updateCare(uint32_t now) {
  int lv = level();
  bool on = fingerOn(now);

  if (!sig.hasBaseline) wasTense = false;   // 重新建立基準後從頭算
  // 追蹤持續時間
  if (on && sig.hasBaseline && lv == 2) wasTense = true;
  if (wasTense && lv == 0 && sig.hasBaseline && on) { wasTense = false; recoveredUntil = now + 8000; }
  if (now >= nextStretchAt) {
    nextStretchAt = now + S.stretchMin * 60000UL;
    if (S.careStretch) stretchUntil = now + 8000;
  }

  // 手指放上幾秒後自動建立基準
  if (!sig.board && on && !sig.hasBaseline && !sig.collecting && now - sig.fingerSince >= BASELINE_AUTO_MS) startBaseline(now);

  careTick(now);
  if (breathing) {
    const uint16_t *b = BREATH_PATTERNS[S.breath];
    uint32_t c = (now - breathStart) % breathCycle();
    return say(c < b[0] ? "慢慢吸氣…" : c < b[0] + b[1] ? "停住…" : c < b[0] + b[1] + b[2] ? "慢慢吐氣…" : "停住…", now);
  }
  static uint32_t seenNotice = 0;
  if (settingsNoticeAt != seenNotice) {   // 新設定：伸展提醒從現在重新計時
    seenNotice = settingsNoticeAt;
    nextStretchAt = now + S.stretchMin * 60000UL;
    stretchUntil = 0;
  }
  if (const char *m = careText(now)) { stretchUntil = 0; return say(m, now); }   // 練習中不插話
  const PetLines *L = petLines();
  if (gig.on && (!gig.calm || now - gig.at > 3500)) return say(showLine(now), now);
  if (lookNoticeAt && now - lookNoticeAt < 3000) return say(L ? L->happy[0] : "我回來囉！", now);
  if (now - settingsNoticeAt < 3000 && settingsNoticeAt) return say("收到新的設定囉！", now);
  if (now < tapMsgUntil && tapMsg) return say(tapMsg, now);
  if (now < stretchUntil) {               // 時間到就提醒，沒放手指、沒接感測器也一樣
    snprintf(stretchMsg, sizeof(stretchMsg), "已經陪你 %d 分鐘了，起來伸展一下吧", S.stretchMin);
    return say(stretchMsg, now);
  }
  static const uint32_t bootAt = now;
  if (mode == CONNECTING) return say(now - bootAt < 14000 ? welcomeLine(now) : "", now);   // 沒接感測器：開機先打招呼，之後不說和訊號有關的話，只顯示小圖示
  bool linking = on && sig.board && now - sig.fingerSince < 3000;
  if (sig.settle > 0 && !linking) return say(welcomeLine(now), now);
  if (!on) return say(L ? L->sleep[0] : "把手指輕輕放上感測區，讓我感受你～", now, true);
  if (sig.collecting) return say("正在認識你…保持放鬆", now);
  if (!sig.hasBaseline) return say(sig.board && !linking ? "先放鬆一下，等心跳穩定" : "共鳴連結成功！", now);
  if (now - baselineDoneAt < 4000) return say("記住你的平靜狀態了！", now);
  if (now < recoveredUntil) return L && recoveredUntil - now < 3500 ? say(L->happy[rotateIdx % 3], now) : say("你慢慢放鬆下來了，做得很好！", now, true);
  if (!S.careIdle) return say("", now);   // 關掉平常台詞：不顯示對話框

  if (now >= rotateAt) { rotateIdx++; rotateAt = now + CARE_ROTATE_MS; }
  if (L) return say((lv == 0 ? L->calm : lv == 1 ? L->alert : L->comfort)[rotateIdx % 3], now);
  if (lv == 0) say(LINES_0[rotateIdx % 3], now, rotateIdx % 3 == 1);
  else if (lv == 1) say(LINES_1[rotateIdx % 2], now);
  else say(LINES_2[rotateIdx % 2], now);
}

// 吸氣時圈圈變大（0～1）
float breathPhase(uint32_t now) {
  if (!breathing) return -1;
  const uint16_t *b = BREATH_PATTERNS[S.breath];
  uint32_t c = (now - breathStart) % breathCycle();
  if (c < b[0]) return 0.5f - 0.5f * cosf(PI * c / b[0]);
  if (c < b[0] + b[1]) return 1;
  if (c < b[0] + b[1] + b[2]) return 0.5f + 0.5f * cosf(PI * (c - b[0] - b[1]) / b[2]);
  return 0;
}

// ============================
// 場景：這一刻的狀態，角色的表情動作和數值顯示都看這裡
// ============================
Scene scene;

Scene readScene(uint32_t now) {
  Scene s = {};
  int lv = level();
  s.live = mode != CONNECTING && fingerOn(now);
  s.numbers = s.live;
  s.breathing = breathing;
  s.waiting = mode != CONNECTING && !s.live && sig.settle == 0;   // 暖機時在說歡迎的話，眼睛要睜開，不打瞌睡
  s.linked = s.live && !sig.collecting && (sig.board ? now - sig.fingerSince < 3000 : !sig.hasBaseline || now - sig.fingerSince < 1500);
  s.care = careActive();
  if (s.care) {                            // 流程中只聽流程的：不打瞌睡、不縮起來、不因訊號換場景
    s.numbers = s.waiting = false;
    return s;
  }
  s.happy = (s.live && ((baselineDoneAt && now - baselineDoneAt < 4000) || now < recoveredUntil)) || now < stretchUntil;
  s.comfort = s.live && lv == 2;
  s.changing = s.live && lv == 1;
  return s;
}

// ============================
// 繪圖
// ============================
void ring(int16_t x, int16_t y, int16_t r, int16_t w, uint16_t c) {
  for (int i = 0; i < w; i++) gfx->drawCircle(x, y, r + i, c);
}

void heart(int16_t x, int16_t y, int16_t s, uint16_t c) {
  gfx->fillCircle(x - s / 2, y, s / 2 + 1, c);
  gfx->fillCircle(x + s / 2, y, s / 2 + 1, c);
  gfx->fillTriangle(x - s - 1, y + 2, x + s + 1, y + 2, x, y + s + s / 2, c);
}

// 上殼：以鉸鏈為中心的扇形，openK 越大開得越高；11 條稜線明暗交錯
void drawShellLid(RGB col, RGB bg) {
  const int SEG = 22;
  float R = 178;
  RGB light = mix(mix(SHELL, col, 0.22f), WHITE_, 0.12f);
  RGB dark = mix(light, bg, 0.35f);
  for (int layer = 0; layer < 2; layer++) {
    float rr = layer ? R * 0.55f : R;
    for (int i = 0; i < SEG; i++) {
      float a0 = PI + PI * i / SEG, a1 = PI + PI * (i + 1) / SEG;
      float u0 = (i / (float)SEG - 0.5f) * PI, u1 = ((i + 1) / (float)SEG - 0.5f) * PI;
      float r0 = rr * (0.9f + 0.1f * cosf(u0 * 2)), r1 = rr * (0.9f + 0.1f * cosf(u1 * 2));
      RGB c = (i % 2) ? light : mix(light, dark, 0.55f);
      if (layer) c = mix(c, bg, 0.3f);
      gfx->fillTriangle(CX, HINGE_Y,
                        CX + cosf(a0) * r0, HINGE_Y + sinf(a0) * r0 * openK,
                        CX + cosf(a1) * r1, HINGE_Y + sinf(a1) * r1 * openK, c565(c));
    }
  }
}

// 下殼：碗狀加上扇貝邊
void drawShellBowl(RGB col) {
  RGB c = mix(SHELL_DK, col, 0.10f);
  RGB rim = mix(mix(SHELL, col, 0.2f), WHITE_, 0.15f);
  gfx->fillEllipse(CX, BOWL_Y + 8, 150, 30, c565(c));
  for (int i = -4; i <= 4; i++) {
    int x = CX + i * 34;
    int y = BOWL_Y - 6 + abs(i) * abs(i);
    gfx->fillCircle(x, y, 19, c565(c));
    gfx->fillArc(x, y, 19, 16, 205, 335, c565(mix(c, rim, 0.6f)));
  }
}

void drawBeibei(uint32_t now, RGB col) {
  bool happy = now < happyUntil;
  float bp = breathPhase(now);
  float hop = 0;
  if (happy) {
    float p = (now - happyStart) / 600.0f;
    if (p < 1) hop = -fabsf(sinf(p * TWO_PI)) * 20;
  }
  if (gig.on && showLeft(now) > (gig.hum ? 0 : 1)) { happy = true; hop = -fabsf(sinf(PI * showBeat(now))) * (gig.calm ? 5 : 14); }   // 才藝表演
  float bob = sinf(t * max(sig.bpm, 50.0f) / 60.0f * PI) * 3 * (fingerOn(now) ? 1 : 0.4f);
  float sq = 1 + beatGlow * 0.1f + (bp >= 0 ? bp * 0.08f : 0);
  int cy = BODY_Y + (int)(bob - beatGlow * 7 + hop);
  float R = BODY_R;
  int rx = R * sq, ry = R * 0.92f * (bp >= 0 ? sq : (2 - sq));

  RGB edge = mix(BODY_EDGE, col, 0.18f + beatGlow * 0.2f);
  RGB midc = mix(BODY_MID, col, 0.08f + beatGlow * 0.15f);

  // 耳朵（圓錐）
  for (int s = -1; s <= 1; s += 2) {
    int bx0 = CX + s * R * 0.62f, by0 = cy - R * 0.45f;
    int bx1 = CX + s * R * 0.16f, by1 = cy - R * 0.80f;
    int tx = CX + s * R * 0.56f, ty = cy - R * 1.36f;
    gfx->fillTriangle(bx0, by0, bx1, by1, tx, ty, c565(mix(edge, midc, 0.5f)));
    gfx->fillTriangle((bx0 + bx1) / 2, (by0 + by1) / 2, bx1, by1, tx, ty, c565(mix(midc, WHITE_, 0.5f)));
  }

  // 身體：同心橢圓做出球體的光影
  const int STEPS = 14;
  for (int i = 0; i < STEPS; i++) {
    float k = i / (float)(STEPS - 1);
    float e = k * k * (3 - 2 * k);
    RGB c = k < 0.5f ? mix(edge, midc, k * 2) : mix(midc, WHITE_, (k - 0.5f) * 2);
    int ex = CX - R * 0.16f * e, ey = cy - R * 0.28f * e;
    gfx->fillEllipse(ex, ey, rx * (1 - 0.72f * k), ry * (1 - 0.74f * k), c565(c));
  }

  // 臉頰
  RGB cheek = mix(mix(edge, midc, 0.6f), BLUSH, 0.6f);
  gfx->fillEllipse(CX - R * 0.64f, cy + R * 0.28f, R * 0.17f, R * 0.14f, c565(cheek));
  gfx->fillEllipse(CX + R * 0.64f, cy + R * 0.28f, R * 0.17f, R * 0.14f, c565(cheek));

  // 眼睛：變化越大眼睛越大
  float er = R * 0.22f * (1 + smoothI * 0.3f);
  bool blinking = now >= blinkAt && now < blinkAt + 130;
  for (int s = -1; s <= 1; s += 2) {
    int ex = CX + s * R * 0.36f + lookX * 5, ey = cy + R * 0.02f + lookY * 5;
    if (happy) {
      gfx->fillArc(ex, ey + er * 0.4f, er, er * 0.62f, 200, 340, c565(EYE));
    } else if (blinking) {
      gfx->fillEllipse(ex, ey, er, 3, c565(EYE));
    } else {
      gfx->fillEllipse(ex, ey, er, er * 1.05f, c565(EYE));
      gfx->fillEllipse(ex, ey - er * 0.12f, er * 0.78f, er * 0.75f, c565(mix(EYE, EYE_IN, 0.7f)));
      gfx->fillEllipse(ex, ey + er * 0.35f, er * 0.7f, er * 0.4f, c565(EYE));
      gfx->fillCircle(ex + er * 0.38f, ey - er * 0.36f, er * 0.28f, c565(WHITE_));
      gfx->fillCircle(ex - er * 0.12f, ey - er * 0.5f, max(2, (int)(er * 0.1f)), c565(WHITE_));
    }
  }

  // 額頭寶石：心跳時發亮，轉動速度隨變化程度增加
  int gx = CX, gy = cy - R * 0.6f;
  int gw = R * 0.17f, gh = R * 0.27f;
  RGB gem = mix(col, WHITE_, 0.15f + beatGlow * 0.5f);
  if (beatGlow > 0.05f) gfx->fillCircle(gx, gy, gh + beatGlow * 16, c565(mix(midc, col, 0.3f + beatGlow * 0.4f)));
  float off = sinf(t * (0.6f + smoothI * 2)) * gw * 0.7f;
  int mx = gx + off;
  gfx->fillTriangle(gx, gy - gh, gx - gw, gy, mx, gy, c565(mix(gem, BLACK_, 0.2f)));
  gfx->fillTriangle(gx, gy - gh, mx, gy, gx + gw, gy, c565(mix(gem, WHITE_, 0.55f)));
  gfx->fillTriangle(gx, gy + gh * 0.85f, gx - gw, gy, mx, gy, c565(mix(gem, BLACK_, 0.4f)));
  gfx->fillTriangle(gx, gy + gh * 0.85f, mx, gy, gx + gw, gy, c565(gem));
}

#include "pet_player.h"
#include "pet_sound.h"

const RGB TEXT_DIM = {0xc4, 0xc6, 0xdc};
#include "care.h"

// BOOT 鍵的「深呼吸」：直接開始；引導中再按一次就停
void careBreath(uint32_t now) {
  if (breathing) careClose(now);
  else { careOpen(CF_REPLY, now); care.feel = 9; care.pick = 0; careStart(CP_BREATH, now); }   // 9：想慢下來
}

void drawBubble(uint32_t now) {
  if (!*msg) return;
  const char *st[3], *en[3];
  int lines = wrapText(BB_FONT_S, msg, 290, st, en);
  int lh = BB_FONT_S.h + 2;
  int w = 0;
  for (int i = 0; i < lines; i++) w = max(w, textWidth(BB_FONT_S, st[i], en[i]));
  int bw = w + 32, bh = lines * lh + 14;
  int bx = CX - bw / 2, by = lines >= 3 ? 46 : lines == 2 ? 52 : 66;
  float pop = min(1.0f, (now - msgSince) / 150.0f);     // 換句話時淡入
  shadeRoundRect(bx, by, bw, bh, 20, PANEL, 22 * pop);
  RGB ink = mix(PANEL, WHITE_, 0.3f + 0.7f * pop);
  for (int i = 0; i < lines; i++) {
    int lw = textWidth(BB_FONT_S, st[i], en[i]);
    drawText(BB_FONT_S, CX - lw / 2, by + 7 + i * lh, st[i], ink, en[i]);
  }
}

// 沒接感測器：訊號圖示加一條斜線
void drawOfflineIcon(uint32_t now) {
  int x = CX, y = 424;
  shadeRoundRect(x - 21, y - 22, 42, 38, 19, PANEL, 18);
  uint16_t c = c565(TEXT_DIM);
  gfx->fillCircle(x, y + 6, 3, c);
  gfx->fillArc(x, y + 6, 11, 9, 225, 315, c);
  gfx->fillArc(x, y + 6, 18, 16, 225, 315, c);
  for (int i = 0; i < 3; i++) gfx->drawLine(x - 12 + i, y - 12, x + 11 + i, y + 9, c565(HEART));
}

void drawHud(uint32_t now, const Scene &s, RGB col) {
  if (mode == CONNECTING) return drawOfflineIcon(now);
  int y = 364;
  // 數值：手指放著才顯示，沒有數字時不留空位
  if (s.numbers) {
    char bpm[16] = "", gsr[16] = "";
    if (sig.bpm > 0) snprintf(bpm, sizeof(bpm), "%d", (int)(sig.bpm + 0.5f));
    if (sig.gsr >= 0) snprintf(gsr, sizeof(gsr), "%.2f", sig.gsr);
    int small = y + BB_FONT_L.h - BB_FONT_S.h - 4;
    int w1 = *bpm ? 30 + textWidth(BB_FONT_L, bpm) + 4 + textWidth(BB_FONT_S, "BPM") : 0;
    int w2 = *gsr ? textWidth(BB_FONT_S, "GSR") + 5 + textWidth(BB_FONT_L, gsr) + 4 + textWidth(BB_FONT_S, "V") : 0;
    int gap = w1 && w2 ? 24 : 0, x = CX - (w1 + gap + w2) / 2;
    if (w1 + w2) shadeRoundRect(x - 16, y - 1, w1 + gap + w2 + 32, BB_FONT_L.h + 2, 22, PANEL, 18);
    if (w1) {
      heart(x + 11, y + BB_FONT_L.h / 2 - 4, 8, c565(mix(HEART, WHITE_, beatGlow * 0.5f)));
      x = drawText(BB_FONT_L, x + 30, y, bpm, WHITE_);
      x = drawText(BB_FONT_S, x + 4, small, "BPM", TEXT_DIM) + gap;
    }
    if (w2) {
      x = drawText(BB_FONT_S, x, small, "GSR", TEXT_DIM) + 5;
      x = drawText(BB_FONT_L, x, y, gsr, WHITE_);
      drawText(BB_FONT_S, x + 4, small, "V", TEXT_DIM);
    }
  }
  // 狀態
  const char *st = !s.live ? "搜尋心跳中…" : sig.collecting ? "建立基準中" : !sig.hasBaseline ? (sig.board ? "等待穩定" : "已連結") : LEVEL_TEXT[level()];
  if (sig.settle > 0) return;              // 感測器還在暖機：不顯示狀態，專心歡迎（倒數在手機網頁上看）
  int sw = textWidth(BB_FONT_S, st) + 24, dw = mode == DEMO ? textWidth(BB_FONT_S, "模擬") + 12 : 0;
  int sx = CX - (sw + dw) / 2;
  shadeRoundRect(sx - 14, 411, sw + dw + 28, BB_FONT_S.h + 4, 16, PANEL, 18);
  heart(sx + 7, 426, 6, c565(mix(PANEL, HEART, 0.75f)));   // 小愛心：點這裡可以自己打開「陪我」
  drawText(BB_FONT_S, sx + 24, 413, st, s.live && sig.hasBaseline ? mix(col, WHITE_, 0.25f) : TEXT_DIM);
  if (dw) drawText(BB_FONT_S, sx + sw + 12, 413, "模擬", STAR);
  // 建立基準進度
  if (sig.collecting) {
    float p = sig.board ? sig.progress / 100.0f : min(1.0f, (now - sig.collectStart) / (float)BASELINE_MS);
    if (p > 0.01f) gfx->fillArc(CX, CX, 232, 226, 270, 270 + 359.9f * p, c565(col));
  }
}

// 背景：星空、海底、漸層、純黑省電
void drawBackground(RGB bg, RGB col) {
  if (bgNow == BG_GRADIENT) {
    RGB top = mix(bg, col, 0.28f), bottom = mix(bg, BLACK_, 0.5f);
    const int BANDS = 30;
    for (int i = 0; i < BANDS; i++) {
      int y0 = SCR * i / BANDS, y1 = SCR * (i + 1) / BANDS;
      gfx->fillRect(0, y0, SCR, y1 - y0, c565(mix(top, bottom, i / (float)(BANDS - 1))));
    }
  } else {
    gfx->fillScreen(c565(bg));
  }
  if (bgNow == BG_BLACK) return;   // 純黑：不畫地面和星光，最省電
  if (bgNow == BG_OCEAN) {
    // 從水面灑下的光
    for (int i = 0; i < 3; i++) {
      int x = 120 + i * 120 + (int)(sinf(t * 0.3f + i) * 25);
      gfx->fillTriangle(x - 18, 0, x + 18, 0, x + 60, 330, c565(mix(bg, WHITE_, 0.05f)));
    }
  }
  gfx->fillEllipse(CX, BOWL_Y + 20, 236, 70, c565(mix(FLOOR, bg, 0.3f)));

  // 星光（海底是泡泡）：數量與速度隨變化程度增加
  int nStars = 12 + (int)(smoothI * 48);
  RGB sc = mix(col, bgNow == BG_OCEAN ? WHITE_ : STAR, 0.5f);
  for (int i = 0; i < nStars; i++) {
    Star &st = stars[i];
    float tw = 0.5f + 0.5f * sinf(t * 3 + st.ph);
    int sz = 2 + (i % 3);
    if (bgNow == BG_OCEAN) gfx->drawCircle(st.x, st.y, sz + 1, c565(mix(bg, sc, 0.3f + smoothI * 0.4f)));
    else gfx->fillRect(st.x, st.y, sz, sz, c565(mix(bg, sc, (0.25f + smoothI * 0.6f) * tw)));
  }
}

// 角色：之後加新角色時，在 CHARACTER_KEYS 加名字、在這裡加一個 case
void drawBeibei(uint32_t now, RGB col);
void drawCharacter(uint32_t now, RGB col) {
  switch (S.character) {
    case CH_BEIBEI:
    default: drawBeibei(now, col); break;
  }
}

// 網頁同步過來的角色：背景 → 影子和光圈 → 角色 → 特效
float petCostMs = 0;   // 畫角色花的時間，印在序列埠
void drawSyncedPet(uint32_t now, RGB col) {
  bool plain = look.solidBg || S.eco;
  if (plain) gfx->fillScreen(S.eco ? 0 : look.solid);
  else memcpy(fb, look.bg, SCR * SCR * 2);

  // 深呼吸引導圈：吸氣變大、吐氣變小
  float bp = breathPhase(now);
  if (bp >= 0) {
    float r = 172 + bp * 46;
    ringLine(CX, CX, r, r, 5, mix(col, WHITE_, 0.3f), 22);
    ringLine(CX, CX, r + 9, r + 9, 2, col, 11);
  }
  // 影子留在地上，角色跳起來時變淡
  int ground = pa.ground;
  if (!plain) softEllipse(pa.cx, ground - 4, look.w * 0.42f * pa.sx, 15 * pa.sx, BLACK_, look.floating ? 9 : 17 - (int)min(8.0f, max(0.0f, ground + look.below - pa.foot) * 0.5f));
  // 心跳光環
  for (auto &r : rings) {
    if (!r.on) continue;
    float k = (now - r.t0) / 1200.0f;
    if (k >= 1) { r.on = false; continue; }
    float rx = 84 * (1 + k * 1.3f);
    ringLine(pa.cx, ground - 6, rx, rx * 0.24f, 3, mix(r.c, WHITE_, 0.25f), 28 * (1 - k));
  }
  // 畫角色的時間太久就不混合前後格（實機較慢時的保險）
  static float cost = 0;
  uint32_t t0 = micros();
  blitPet();
  cost += ((micros() - t0) / 1000.0f - cost) * 0.1f;
  if (cost > 38) { smoothPet = false; petCostMs = cost; cost = 0; }
  else if (smoothPet) petCostMs = cost;
  drawPetFx(now, scene, col);
}

#include "health_view.h"

void drawFrame(uint32_t now) {
  if (hlPage != HL_CLOCK || clockFace != 2) dialFree();
  if (hlPage) {
    if (hlPage == HL_CLOCK) drawClock(now, levelColor(smoothI));
    else if (hlPage == HL_SETUP) drawSetup(now, levelColor(smoothI));
    else drawHealth(now);
    if (S.flip) std::reverse(fb, fb + SCR * SCR);
    gfx->flush();
    return;
  }
  RGB col = levelColor(smoothI);
  RGB bg = mix(BG_CALM, BG_HIGH, smoothI);
  if (look.active) drawSyncedPet(now, col);
  else {
    drawBackground(bg, col);
    // 深呼吸引導圈
    float bp = breathPhase(now);
    if (bp >= 0) {
      int r = 112 + bp * 70;
      ring(CX, BODY_Y, r, 4, c565(mix(bg, col, 0.7f)));
      ring(CX, BODY_Y, r + 10, 2, c565(mix(bg, col, 0.3f)));
    }
    drawShellLid(col, bg);
    // 心跳光環（腳下的水平光圈）
    for (auto &r : rings) {
      if (!r.on) continue;
      float k = (now - r.t0) / 1200.0f;
      if (k >= 1) { r.on = false; continue; }
      int rx = 90 * (1 + k * 1.5f);
      uint16_t c = c565(mix(bg, r.c, 0.85f * (1 - k)));
      gfx->drawEllipse(CX, BOWL_Y - 4, rx, rx * 0.28f, c);
      gfx->drawEllipse(CX, BOWL_Y - 4, rx + 1, rx * 0.28f + 1, c);
    }
    drawCharacter(now, col);
    if (S.character == CH_BEIBEI) drawShellBowl(col);
  }
  if ((gig.on || humUntil) && !S.eco) drawNotes(now);

  for (auto &h : hearts) {
    if (!h.on || now < h.t0) continue;
    float p = (now - h.t0) / 1200.0f;
    if (p >= 1) { h.on = false; continue; }
    heart(h.x + h.vx * p * 60, h.y - p * 80, look.active ? 11 * (1 - p * p) + 2 : 10 + p * 4, c565(look.active ? HEART : mix(HEART, bg, p * p)));
  }

  if (care.stage == CF_FEEL) shadeRoundRect(0, 0, SCR, SCR, CX, PANEL, 24);   // 選單：後面的角色變暗
  if (care.stage != CF_ASK) drawBubble(now);
  if (careActive()) drawCare(now, col); else drawHud(now, scene, col);

  if (S.flip) std::reverse(fb, fb + SCR * SCR);   // 整張畫面轉 180 度
  gfx->flush();
}

// ============================
// 省電模式
// 省電時只暫時蓋過設定：背景純黑、亮度上限 30%、約 12 FPS、降低 CPU 時脈、
// 閒置 30 秒變暗、120 秒關螢幕，找不到感測器板時每 30 秒才開一次 Wi-Fi
// ============================
uint32_t awakeAt = 0;        // 最後一次互動（觸碰、同步、手指放著都算）
bool screenOff = false, wifiOn = false;
uint32_t wifiAt = 0;

void wake(uint32_t now) { awakeAt = now; }

void wifiStart() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(!S.eco);
  WiFi.begin(SENSOR_SSID, SENSOR_PASS);
  wifiOn = true;
  wifiAt = millis();
}

void setEco(bool on) {
  setCpuFrequencyMhz(on ? 160 : 240);
  WiFi.setAutoReconnect(!on);
  ws.setReconnectInterval(3000);
}

void ecoWifi(uint32_t now) {
  static bool was = false;
  if (S.eco != was) {
    was = S.eco;
    setEco(S.eco);
    if (!S.eco && !wifiOn) wifiStart();
    wifiAt = now;
  }
  if (!S.eco || wsConnected) { wifiAt = now; return; }
  if (wifiOn && now - wifiAt > 8000) {            // 找了 8 秒還沒連上：關掉無線電休息
    WiFi.disconnect(true);
    wifiOn = false;
    wifiAt = now;
  } else if (!wifiOn && now - wifiAt > 22000) wifiStart();
}

void updateScreenPower(uint32_t now) {
  static int lastBright = -1;
  if (fingerOn(now) || breathing || careRunning() || (packAt && now - packAt < 5000)) wake(now);
  uint32_t idle = now - awakeAt;
  int bright = S.eco ? min<int>(S.bright, 30) : S.bright;
  bool off = S.eco && idle > ECO_OFF_MS;
  if (S.eco ? idle > ECO_DIM_MS : S.dim && idle > 60000) bright = max(1, bright / 4);
  else if (careQuiet()) bright = max(1, bright / 2);
  if (off != screenOff) {
    screenOff = off;
    if (off) resetPet(now);
    if (off) panel->displayOff(); else panel->displayOn();
    lastBright = -1;
    Serial.println(off ? "# screen off" : "# screen on");
  }
  if (!off && bright != lastBright) { panel->setBrightness(bright * 255 / 100); lastBright = bright; }
}

// ============================
void setup() {
  Serial.setRxBufferSize(2048);   // 一次收得下整筆 USB 設定
  Serial.begin(115200);
  uint32_t t0 = millis();
  while (!Serial && millis() - t0 < 2000) delay(10);
  Serial.println("# Beibei AMOLED (1.43C)");
  pinMode(BOOT_BTN, INPUT_PULLUP);
  pinMode(LED_PIN, OUTPUT);
  randomSeed(esp_random());

  if (!gfx->begin()) {
    Serial.println("# 螢幕初始化失敗：確認 PSRAM 設成 OPI PSRAM");
    while (true) delay(1000);
  }
  fb = gfx->getFramebuffer();
  petInit();
  loadLook();
  prefs.begin("beibei", false);
  String saved = prefs.getString("json", "");
  if (saved.length()) {
    S = parseSettings(saved.c_str());
    Serial.printf("# settings rev %u loaded from NVS\n", S.rev);
  }
  hl.begin(lookStorage);
  int gw = 0, gb = 0;
  clockFace = constrain(atoi(prefs.getString("face", "0").c_str()), 0, 2);
  if (sscanf(prefs.getString("goal", "").c_str(), "%d,%d", &gw, &gb) == 2) { hl.goalWear = gw; hl.goalBreath = gb; }
  Serial.printf("# health log %d slots\n", hl.n);
  applyLook();
  nextStretchAt = S.stretchMin * 60000UL;
  touchInit();
  soundInit();
  playSys(SS_BOOT);

  for (auto &s : stars) {
    float a = random(0, 628) / 100.0f, r = random(60, 225);
    s = { CX + cosf(a) * r, (float)random(20, 340), random(20, 100) / 100.0f, random(0, 628) / 100.0f };
  }

  setEco(S.eco);
  wifiStart();
  ws.begin(SENSOR_HOST, SENSOR_PORT, SENSOR_PATH);
  ws.onEvent(onWsEvent);
  Serial.printf("# connecting to Wi-Fi \"%s\" -> ws://%s%s\n", SENSOR_SSID, SENSOR_HOST, SENSOR_PATH);
}

// ============================
// BOOT 鍵：短按、按兩下、長按各做一件事
// ============================
// 在螢幕上改的設定也要存起來，重開機才會記得；之後網頁按「套用設定」會以網頁的為準
void saveSetting(const char *key, const char *val) {
  std::string j = prefs.getString("json", "").c_str();
  if (j.empty()) j = "{\"rev\":0}";
  std::string k = std::string("\"") + key + "\":";
  size_t a = j.find(k);
  if (a == std::string::npos) j.insert(j.rfind('}'), "," + k + val);
  else { a += k.size(); j.replace(a, j.find_first_of(",}", a) - a, val); }
  prefs.putString("json", j.c_str());
}

void runButton(uint8_t what, uint32_t now) {
  static char note[32];
  Settings was = S;
  char v[8];
  note[0] = 0;
  if (what == BTN_SOUND) {
    S.sound = !S.sound;
    saveSetting("sound", S.sound ? "true" : "false");
    strcpy(note, S.sound ? "聲音打開了" : "聲音關掉了");
  } else if (what == BTN_VOL) {               // 20 → 40 → … → 100 → 20
    S.vol = S.vol >= 100 ? 20 : (S.vol / 20 + 1) * 20;
    snprintf(v, sizeof(v), "%d", S.vol);
    saveSetting("vol", v);
    snprintf(note, sizeof(note), "音量 %d%%", S.vol);
  } else if (what == BTN_BRIGHT) {            // 25 → 50 → 75 → 100 → 25
    S.bright = S.bright >= 100 ? 25 : (S.bright / 25 + 1) * 25;
    snprintf(v, sizeof(v), "%d", S.bright);
    saveSetting("bright", v);
    snprintf(note, sizeof(note), "亮度 %d%%", S.bright);
  } else if (what == BTN_ECO) {
    S.eco = !S.eco;
    saveSetting("eco", S.eco ? "true" : "false");
    applyLook();
    strcpy(note, S.eco ? "省電模式開了" : "省電模式關了");
  } else if (what == BTN_BREATH) {
    careBreath(now);
  } else if (what == BTN_SHOW) {
    if (gig.on) showStop(now, false);
    else { hlPage = HL_PET; showStart(now); }
    return;
  } else if (what == BTN_HEALTH) {
    hlTurn(1, now);
  } else if (what == BTN_BASE) {
    if (mode == CONNECTING) {                 // 沒連感測器：改成開始模擬
      mode = DEMO;
      clearSignal();
      fakeForce = -1;
      fakeIdx = 0;
      fakeStepAt = now;
      Serial.println("# simulation on");
    } else if (mode == DEMO) {
      if (fakeForce >= 2) { mode = CONNECTING; clearSignal(); Serial.println("# simulation off"); }
      else Serial.printf("# simulation level = %d\n", ++fakeForce);
    } else if (fingerOn(now) && sig.settle == 0) {
      startBaseline(now);
      strcpy(note, "重新認識你…保持放鬆");
    }
  }
  if (S.sound != was.sound || S.vol != was.vol || S.eco != was.eco) soundSettings(was);
  if (note[0]) { tapMsg = note; tapMsgUntil = now + 2500; Serial.printf("# button: %s\n", note); }
}

void pollButton(uint32_t now) {
  static bool last = HIGH, held = false;
  static uint32_t downAt = 0, waitAt = 0;     // waitAt：放開了一次，在等會不會按第二下
  bool b = digitalRead(BOOT_BTN);
  if (b != last && now - downAt < 30) return; // 按鍵彈跳
  if (b == LOW && last == HIGH) {
    downAt = now;
    held = screenOff;                         // 關著的時候，第一下只喚醒
    wake(now);
  } else if (b == LOW && !held && now - downAt >= BTN_HOLD_MS) {
    held = true;
    waitAt = 0;
    runButton(S.btnHold, now);
  } else if (b == HIGH && last == LOW && !held) {
    if (waitAt) { waitAt = 0; runButton(S.btnDbl, now); }
    else if (S.btnDbl == BTN_NONE) runButton(S.btnTap, now);
    else waitAt = now;
  }
  last = b;
  if (waitAt && b == HIGH && now - waitAt >= BTN_DOUBLE_MS) { waitAt = 0; runButton(S.btnTap, now); }
}

void loop() {
  static uint32_t last = millis(), pressAt = 0, frames = 0, fpsAt = 0;
  static bool wasTouching = false, longDone = false, canSwipe = false;
  static bool demoWas = false;
  static int16_t downX = 0, downY = 0;
  uint32_t now = millis();
  float dt = min(0.1f, (now - last) / 1000.0f);
  last = now;
  t += dt;

  ecoWifi(now);
  if (wifiOn && (wsConnected || WiFi.status() == WL_CONNECTED)) pollSensor();
  pollSerialSettings(now);
  finishPack();
  linkWatch();
  now = millis();   // 上面收資料時會用當下的時間記錄，要重新讀；不然 now 比收到的時間早，相減會變成很大的數，誤判成斷線

  // 訊號來源狀態
  if (mode == LIVE && now - lastFrameAt > SENSOR_LOST_MS) { careLost(now); mode = CONNECTING; clearSignal(); soundLink(false); Serial.println("# sensor lost"); }
  if (mode == DEMO) fakeTick(now);

  // 觸控：短按 = 點一下，長按 1.5 秒 = 重新建立基準
  int16_t tx, ty;
  bool touching = readTouch(tx, ty);
  if (touching) {
    if (!wasTouching) {
      pressAt = now;
      longDone = screenOff;                                       // 關著的時候，第一下只喚醒
      canSwipe = !longDone && !careActive() && (hlPage || !inBeibei(tx, ty));   // 從角色旁邊開始滑才算換頁，在角色身上是撫摸
      downX = tx; downY = ty;
      if (gig.on) { showStop(now, false); longDone = true; canSwipe = false; }   // 表演中碰一下：停下來
      if (!hlPage && look.active && !longDone && !careActive() && inBeibei(tx, ty)) gestureDown(tx, ty, now);
    } else gestureMove(tx, ty, now);
    wake(now);
    if (hlPage) hlTouchAt = now;
    if (canSwipe && abs(tx - downX) > 70 && abs(tx - downX) > abs(ty - downY) * 3 / 2) {   // 左右滑：換頁，一次滑一頁
      canSwipe = false;
      longDone = true;
      hlTurn(tx < downX ? 1 : -1, now);
    }
    touchX = tx; touchY = ty; lastTouchAt = now;
    if (!hlPage && !longDone && !careActive() && !gestureClaims() && now - pressAt > 1500 && inBeibei(tx, ty) && mode != CONNECTING && fingerOn(now)) {
      longDone = true;
      startBaseline(now);
      if (sig.collecting || (sig.board && sig.settle == 0)) { tapMsg = "重新認識你…保持放鬆"; tapMsgUntil = now + 2500; }
    }
  } else if (wasTouching) {
    bool claimed = gestureClaims();                               // 撫摸、拖曳過就不算點擊
    gestureUp(now);
    if (!claimed && !longDone && now - pressAt < 600) {
      if (hlPage == HL_CLOCK) hlTurn(-1, now);                    // 時鐘上點一下：去設定選字
      else if (hlPage == HL_SETUP) setupTap(touchX, touchY, now);
      else if (hlPage) hlTurn(1, now); else onTap(touchX, touchY, now);
    }
  }
  wasTouching = touching;

  pollButton(now);

  if (hlPage) showStop(now, false);
  updateShow(now);
  updateCare(now);
  hl.tick(now, mode == LIVE && fingerOn(now), sig.bpm, sig.hasBaseline ? level() : -1, breathDoneUntil, packAt && now - packAt < 5000);
  if (mode == DEMO) hlDemo = true;
  else if (demoWas) hlDemo = false;
  demoWas = mode == DEMO;
  if (hlPage && (careActive() || breathing || (hlPage != HL_CLOCK && now - hlTouchAt > HL_BACK_MS))) hlPage = HL_PET;

  // 動畫數值
  smoothI += (intensity() - smoothI) * (1 - expf(-dt * 2));
  beatGlow = max(0.0f, beatGlow - dt * 3);
  if (beatGlow < 0.4f) digitalWrite(LED_PIN, LOW);
  float open = fingerOn(now) ? 0.45f + smoothI * 0.5f : 0.3f;
  float targetK = 0.35f + open * 0.7f;
  openK += (targetK - openK) * (1 - expf(-dt * 3));
  for (int i = 0; i < 60; i++) {
    Star &s = stars[i];
    s.y -= dt * s.sp * (6 + smoothI * 40);
    if (s.y < 15) s.y = 345;
  }
  if (now - lastTouchAt < 2000) {
    float dx = touchX - CX, dy = touchY - BODY_Y;
    float d = max(1.0f, sqrtf(dx * dx + dy * dy));
    lookTX = dx / d; lookTY = dy / d;
  } else if (now >= nextLookAt) {
    lookTX = random(-60, 61) / 100.0f;
    lookTY = random(-40, 41) / 100.0f;
    nextLookAt = now + random(1500, 4000);
  }
  lookX += (lookTX - lookX) * min(1.0f, dt * 8);
  lookY += (lookTY - lookY) * min(1.0f, dt * 8);
  if (now > blinkAt + 130) blinkAt = now + random(2500, 5000);

  updateScreenPower(now);
  if (screenOff) { delay(40); return; }                  // 螢幕關著：不畫圖，只等觸碰、手指或同步
  static uint32_t drawnAt = 0;
  if (S.eco && now - drawnAt < 80) { delay(5); return; } // 約 12 FPS
  float drawDt = min(0.1f, (now - drawnAt) / 1000.0f);
  drawnAt = now;
  scene = readScene(now);
  if (look.active) { updatePet(now, drawDt, scene); updatePetSound(now); }
  drawFrame(now);

  frames++;
  if (now - fpsAt >= 10000) {
    static uint32_t rxAt = 0;
    Serial.printf("# fps %.1f, rx %.1f/s, pet %.1f ms%s, mode %d, bpm %.1f, gsr %.3f, level %d\n",
                  frames * 1000.0f / (now - fpsAt), (rxCount - rxAt) * 1000.0f / (now - fpsAt), petCostMs, smoothPet ? "" : " (no blend)", mode, sig.bpm, sig.gsr, level());
    frames = 0; fpsAt = now; rxAt = rxCount;
  }
}
