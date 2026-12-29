#pragma once
// ============================
// 健康紀錄的畫面（簡易版）：今天、本週、本月。詳細的在網頁「健康紀錄」
// 從角色旁邊往左右滑，或 BOOT 鍵設成「健康紀錄」：角色 → 今天 → 本週 → 本月 → 角色
// 在這幾頁：左右滑換頁，點一下到下一頁；30 秒沒碰、或要做深呼吸時自動回到角色
// 時鐘：從角色旁邊往右滑一次就到，再滑一次是設定（選時鐘的字、亮度、聲音）。時鐘會一直開著，角色也在；要關心或做練習時才回到角色
// ============================
enum { HL_PET, HL_TODAY, HL_WEEK, HL_MONTH, HL_SETUP, HL_CLOCK, HL_PAGES };
#define HL_BACK_MS 30000

const RGB HL_WEAR = {0xf0, 0xb4, 0x3c};     // 配戴
const RGB HL_BREATH = {0x5a, 0xa9, 0xf5};   // 深呼吸
const RGB HL_HEART = {0xff, 0x7d, 0x63};    // 心率
const RGB HL_TRACK = {0x26, 0x26, 0x32};
const char *WEEKDAY[7] = {"一", "二", "三", "四", "五", "六", "日"};

uint8_t hlPage = HL_PET;
uint32_t hlPageAt = 0;      // 換到這一頁的時間（滑進來的動畫）
uint32_t hlTouchAt = 0;     // 最後一次碰
int8_t hlDir = 1;
bool hlDemo = false;        // 用示範資料（模擬數值開著，或網頁預覽要求）

void hlTurn(int dir, uint32_t now) {
  hlPage = (hlPage + dir + HL_PAGES) % HL_PAGES;
  hlDir = dir;
  hlPageAt = hlTouchAt = now;
  Serial.printf("# health page %d\n", hlPage);
}

// ---------- 示範資料：固定的 40 天，最後一天是「今天」 ----------
HlSlot *hlFake = nullptr;
int hlFakeN = 0;
uint32_t hlFakeDay = 0;
void hlMakeFake(uint32_t today) {
  if (hlFake && hlFakeDay == today) return;
  if (!hlFake) hlFake = (HlSlot *)ps_malloc(400 * sizeof(HlSlot));
  if (!hlFake) return;
  hlFakeDay = today;
  hlFakeN = 0;
  uint32_t seed = 7;
  auto rnd = [&](int m) { seed = seed * 1103515245u + 12345u; return (int)((seed >> 16) % m); };
  for (int d = 39; d >= 0; d--) {
    if (d > 2 && rnd(100) < 14) continue;
    int base = 70 + rnd(6), hours[3] = {8, 13, 21};
    for (int k = 0; k < 3; k++) {
      if (k != 1 && rnd(100) < 38) continue;
      int len = 2 + rnd(2), hot = k == 1 ? 26 : k == 2 ? 8 : 16;
      for (int i = 0; i < len && hlFakeN < 400; i++) {
        HlSlot r = {};
        r.t = (today - d) * HL_DAY + hours[k] * 6 + i;
        r.worn = i == len - 1 ? 25 + rnd(25) : 60;
        r.lv[2] = r.worn * max(0, hot - 8 + rnd(16)) / 200;
        r.lv[1] = r.worn * (hot + rnd(10)) / 160;
        r.lv[0] = r.worn - r.lv[1] - r.lv[2];
        r.avg = base + hot / 4 + rnd(5);
        r.lo = r.avg - 6 - rnd(5);
        r.hi = r.avg + 8 + rnd(16);
        r.calm = r.avg - 3;
        r.breath = i == 0 && rnd(100) < 60;
        hlFake[hlFakeN++] = r;
      }
    }
  }
}

// ---------- 日期（從 1970 年起算的第幾天） ----------
void hlDate(uint32_t day, int &y, int &m, int &d) {
  int z = day + 719468, era = z / 146097, doe = z - era * 146097;
  int yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365, doy = doe - (365 * yoe + yoe / 4 - yoe / 100), mp = (5 * doy + 2) / 153;
  d = doy - (153 * mp + 2) / 5 + 1;
  m = mp < 10 ? mp + 3 : mp - 9;
  y = yoe + era * 400 + (m <= 2);
}
int hlWeekday(uint32_t day) { return (day + 3) % 7; }   // 0 = 週一

// ---------- 畫圖 ----------
// 邊緣柔和的圓弧：從正上方順時針，k 是幾圈（0～1）
void hlArc(int cx, int cy, float r, float w, float k, RGB col) {
  uint32_t c = spread565(c565(col));
  float in = r - w / 2, out = r + w / 2, end = min(1.0f, k) * TWO_PI, ex = cx + sinf(end) * r, ey = cy - cosf(end) * r;
  int R = (int)out + 2;
  for (int y = -R; y <= R; y++) {
    float far2 = (out + 1) * (out + 1) - y * y, near2 = (in - 1) * (in - 1) - y * y;
    if (far2 <= 0) continue;
    int x1 = (int)sqrtf(far2), x0 = near2 > 0 ? (int)sqrtf(near2) : 0;
    for (int side = -1; side <= 1; side += 2) for (int i = x0; i <= x1; i++) {
      if (side < 0 && i == 0) continue;
      int x = i * side;
      float d = sqrtf((float)(x * x + y * y)), a = min(out - d, d - in) + 0.5f;
      if (a <= 0) continue;
      float q = atan2f((float)x, (float)-y);
      if (q < 0) q += TWO_PI;
      if (q > end) {                                      // 兩端是圓頭
        float d1 = hypotf(cx + x - ex, cy + y - ey), d0 = hypotf((float)x, y + r);
        a = k > 0 ? w / 2 - min(d0, d1) + 0.5f : 0;
        if (a <= 0) continue;
      }
      blendPx(cx + x, cy + y, c, (int)(min(1.0f, a) * 32));
    }
  }
}
void hlDot(int cx, int cy, float r, RGB col) {
  uint32_t c = spread565(c565(col));
  for (int y = -r - 1; y <= r + 1; y++) for (int x = -r - 1; x <= r + 1; x++) {
    float a = r + 0.5f - sqrtf((float)(x * x + y * y));
    if (a > 0) blendPx(cx + x, cy + y, c, (int)(min(1.0f, a) * 32));
  }
}
void hlBar(int x, int y, int w, int h, int r, RGB col) { if (w > 0 && h > 0) shadeRoundRect(x, y, w, h, min(r, min(w, h) / 2), col, 32); }

// 「1 小時 5 分」
void hlMinutes(char *out, size_t n, int m) {
  if (m < 60) snprintf(out, n, "%d 分", m);
  else if (m % 60) snprintf(out, n, "%d 小時 %d 分", m / 60, m % 60);
  else snprintf(out, n, "%d 小時", m / 60);
}

// 一行字，前面可以有一個色點
void hlLine(int cx, int y, const char *s, RGB col, const RGB *dot = nullptr) {
  int w = textWidth(BB_FONT_S, s) + (dot ? 20 : 0), x = cx - w / 2;
  if (dot) { hlDot(x + 6, y + 17, 5, *dot); x += 20; }
  drawText(BB_FONT_S, x, y, s, col);
}

void hlToday(int cx, const HlSum &s) {
  char b[48];
  hlArc(cx, CX, 219, 15, 1, HL_TRACK);
  hlArc(cx, CX, 219, 15, s.worn / (hl.goalWear * 6.0f), HL_WEAR);
  hlArc(cx, CX, 198, 15, 1, HL_TRACK);
  hlArc(cx, CX, 198, 15, s.breath / (float)hl.goalBreath, HL_BREATH);

  // 平均心率
  if (s.avg()) snprintf(b, sizeof(b), "%d", s.avg()); else strcpy(b, "--");
  int w = textWidth(BB_FONT_X, b), bw = textWidth(BB_FONT_S, "BPM"), x = cx - (w + bw + 34) / 2;
  heart(x + 11, 168, 9, c565(HL_HEART));
  drawText(BB_FONT_X, x + 28, 120, b, WHITE_);
  drawText(BB_FONT_S, x + 34 + w, 164, "BPM", TEXT_DIM);
  if (s.hi) snprintf(b, sizeof(b), "平均心率 · %d–%d", s.lo, s.hi); else strcpy(b, "平均心率");
  hlLine(cx, 204, b, TEXT_DIM);

  // 平穩／有變化／變化明顯
  uint32_t all = s.lv[0] + s.lv[1] + s.lv[2];
  if (all) {
    const RGB cols[3] = {C_CALM, C_MID, C_HIGH};
    int W = 230, at = cx - W / 2;
    for (int i = 0; i < 3; i++) {
      int bw = i == 2 ? cx + W / 2 - at : (int)(W * s.lv[i] / all);
      if (s.lv[i]) hlBar(at, 250, bw - (i < 2 && at + bw < cx + W / 2 ? 3 : 0), 12, 5, cols[i]);
      at += bw;
    }
    snprintf(b, sizeof(b), "平穩 %d%%", (int)(s.lv[0] * 100 / all));
    hlLine(cx, 268, b, TEXT_DIM);
  }
  // 目標
  char m[24];
  hlMinutes(m, sizeof(m), s.minutes());
  snprintf(b, sizeof(b), "配戴 %s%s", m, s.minutes() >= hl.goalWear ? "，達標" : "");
  hlLine(cx, 314, b, WHITE_, &HL_WEAR);
  snprintf(b, sizeof(b), "深呼吸 %d／%d 次", s.breath, hl.goalBreath);
  hlLine(cx, 348, b, WHITE_, &HL_BREATH);
}

void hlWeek(int cx, const HlSlot *rec, int n, uint32_t today) {
  uint32_t start = today - hlWeekday(today);
  HlSum all = HealthLog::range(rec, n, start, start + 7);
  char b[48], m[24];
  // 每天一條：最低到最高，圓點是平均
  int lo = 200, hi = 0;
  HlSum d[7];
  for (int i = 0; i < 7; i++) {
    d[i] = HealthLog::range(rec, n, start + i, start + i + 1);
    if (d[i].hi) { lo = min(lo, (int)d[i].lo); hi = max(hi, (int)d[i].hi); }
  }
  lo = min(lo, 55); hi = max(hi, 105);
  const int top = 148, bottom = 288, step = 45;
  for (int i = 0; i < 7; i++) {
    int x = cx + (i - 3) * step;
    auto Y = [&](int v) { return bottom - (v - lo) * (bottom - top) / (hi - lo); };
    if (d[i].hi) {
      hlBar(x - 7, Y(d[i].hi), 14, max(14, Y(d[i].lo) - Y(d[i].hi)), 7, mix(BLACK_, HL_HEART, 0.6f));
      hlDot(x, Y(d[i].avg()), 5, WHITE_);
    } else hlDot(x, bottom - 4, 3, GREY);
    bool now = start + i == today;
    drawText(BB_FONT_S, x - 12, 296, WEEKDAY[i], now ? WHITE_ : TEXT_DIM);
    if (d[i].minutes() >= hl.goalWear) hlDot(x, 336, 4, HL_WEAR);
  }
  if (all.avg()) snprintf(b, sizeof(b), "平均心率 %d BPM", all.avg()); else strcpy(b, "這週還沒有紀錄");
  hlLine(cx, 104, b, WHITE_);
  hlMinutes(m, sizeof(m), all.minutes());
  snprintf(b, sizeof(b), "配戴 %s", m);
  hlLine(cx, 354, b, TEXT_DIM, &HL_WEAR);
}

void hlMonth(int cx, const HlSlot *rec, int n, uint32_t today) {
  int y, m, d;
  hlDate(today, y, m, d);
  uint32_t start = today - d + 1;
  int days = 28;
  for (int q = 28; q < 31; q++) { int y2, m2, d2; hlDate(start + q, y2, m2, d2); if (m2 != m) break; days++; }
  int off = hlWeekday(start), rows = (off + days + 6) / 7, met = 0;
  int gap = rows > 5 ? 37 : 42, y0 = 162 - (rows > 5 ? 6 : 0);
  // 越亮戴得越久，達標的那天是實心
  for (int i = 0; i < days; i++) {
    HlSum s = HealthLog::range(rec, n, start + i, start + i + 1);
    int x = cx + ((off + i) % 7 - 3) * 44, yy = y0 + (off + i) / 7 * gap;
    float k = min(1.0f, s.worn / (hl.goalWear * 6.0f));
    if (k >= 1) met++;
    hlDot(x, yy, 14, s.worn ? mix(HL_TRACK, HL_WEAR, k >= 1 ? 1 : 0.2f + k * 0.45f) : HL_TRACK);
    if (start + i == today) hlArc(x, yy, 18, 2, 1, WHITE_);
  }
  HlSum all = HealthLog::range(rec, n, start, start + days);
  char b[48];
  if (all.avg()) snprintf(b, sizeof(b), "平均心率 %d BPM", all.avg()); else strcpy(b, "這個月還沒有紀錄");
  hlLine(cx, 104, b, WHITE_);
  snprintf(b, sizeof(b), "配戴達標 %d 天", met);
  hlLine(cx, 370, b, TEXT_DIM, &HL_WEAR);
}

// 第幾頁
void hlDots(int y) { for (int i = 1; i < HL_PAGES; i++) hlDot(CX + (i * 2 - HL_PAGES) * 8, y, i == hlPage ? 4 : 3, i == hlPage ? WHITE_ : mix(BLACK_, GREY, 0.6f)); }

void drawHealth(uint32_t now) {
  gfx->fillScreen(0);
  uint32_t today = hl.sec / 86400;
  const HlSlot *rec = hl.s;
  int n = hl.n;
  if (hlDemo) {
    if (today < HL_OLD / HL_DAY) today = 20800;       // 還沒對時：示範資料用固定的一天
    hlMakeFake(today);
    rec = hlFake; n = hlFakeN;
  }
  float p = min(1.0f, (now - hlPageAt) / 220.0f);
  int cx = CX + (int)(hlDir * 150 * (1 - p) * (1 - p));

  // 標題
  int y, m, d;
  hlDate(today, y, m, d);
  char b[48];
  bool dated = hlDemo || hl.clock;
  if (hlPage == HL_TODAY) { if (dated) snprintf(b, sizeof(b), "今天 %d/%d 週%s", m, d, WEEKDAY[hlWeekday(today)]); else strcpy(b, "今天"); }
  else if (hlPage == HL_WEEK) strcpy(b, "本週");
  else if (dated) snprintf(b, sizeof(b), "%d 月", m);
  else strcpy(b, "本月");
  hlLine(cx, 70, b, hlPage == HL_TODAY ? TEXT_DIM : mix(HL_HEART, WHITE_, 0.5f));

  if (hlPage == HL_TODAY) hlToday(cx, HealthLog::range(rec, n, today, today + 1));
  else if (hlPage == HL_WEEK) hlWeek(cx, rec, n, today);
  else hlMonth(cx, rec, n, today);

  if (hlDemo) hlLine(cx, hlPage == HL_TODAY ? 384 : 404, "示範資料", STAR);
  else if (!hl.clock) hlLine(cx, hlPage == HL_TODAY ? 384 : 404, "開網頁對時", STAR);

  hlDots(58);
}

// ---------- 時鐘：電子鐘的樣子，三種字，在設定頁選 ----------
// 0 = 七段數字，1 = 點陣燈，2 = 羅馬數字的指針鐘。沒亮的筆畫留一點淡淡的底，像真的電子鐘
uint8_t clockFace = 0;
void setClockFace(int f) {
  if (f == clockFace) return;
  clockFace = f;
  const char v[2] = {(char)('0' + f), 0};
  prefs.putString("face", v);          // 關機也記得；網頁的「套用設定」不會蓋掉
}

// 點陣字 5×7，每列一個數字
const char LED_KEYS[] = "0123456789-MONTUEWDHFRISA";
const uint8_t LED_ROWS[][7] = {
  {14,17,17,17,17,17,14}, {4,12,4,4,4,4,14}, {14,17,1,2,4,8,31}, {14,17,1,6,1,17,14}, {2,6,10,18,31,2,2},
  {31,16,30,1,1,17,14}, {6,8,16,30,17,17,14}, {31,1,2,4,8,8,8}, {14,17,17,14,17,17,14}, {14,17,17,15,1,2,12}, {0,0,0,31,0,0,0},
  {17,27,21,21,17,17,17}, {14,17,17,17,17,17,14}, {17,25,21,19,17,17,17}, {31,4,4,4,4,4,4}, {17,17,17,17,17,17,14}, {31,16,16,30,16,16,31},
  {17,17,17,21,21,27,17}, {30,17,17,17,17,17,30}, {17,17,17,31,17,17,17}, {31,16,16,30,16,16,16}, {30,17,17,30,20,18,17}, {14,4,4,4,4,4,14},
  {15,16,16,14,1,1,30}, {14,17,17,31,17,17,17}};
void ledDots(int x, int y, int pitch, char ch, RGB on, RGB off, bool ghost) {
  const char *k = strchr(LED_KEYS, ch);
  if (!k || !ch) return;
  int s = pitch - max(1, pitch / 7);
  for (int r = 0; r < 7; r++) for (int i = 0; i < 5; i++) {
    bool lit = LED_ROWS[k - LED_KEYS][r] >> (4 - i) & 1;
    if (lit || ghost) gfx->fillRect(x + i * pitch, y + r * pitch, s, s, c565(lit ? on : off));
  }
}
// 一段筆畫：兩頭尖的長條，微微往右斜
void ledBar(float cx, float cy, float half, float w, bool tall, float mid, RGB col) {
  uint32_t c = spread565(c565(col));
  float hx = tall ? w / 2 : half, hy = tall ? half : w / 2;
  for (int y = (int)(cy - hy) - 1; y <= cy + hy + 1; y++) {
    float lean = (mid - y) * 0.08f;
    for (int x = (int)(cx - hx + lean) - 1; x <= cx + hx + lean + 1; x++) {
      float u = fabsf(x - lean - cx), v = fabsf(y - cy);
      if (tall) std::swap(u, v);
      float a = min(w / 2 - v, (half - u - v) * 0.7f) + 0.5f;
      if (a > 0) blendPx(x, y, c, (int)(min(1.0f, a) * 32));
    }
  }
}
void ledSeg(float x, float y, float w, float h, float k, char ch, RGB on, RGB off, bool ghost) {
  static const uint8_t SEG[] = {0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f};   // 0～9，從低位起：上、右上、右下、下、左下、左上、中
  uint8_t m = ch == '-' ? 0x40 : ch >= '0' && ch <= '9' ? SEG[ch - '0'] : 0;
  float l = x + k / 2, r = x + w - k / 2, t0 = y + k / 2, b = y + h - k / 2, c = y + h / 2, hh = (r - l) / 2 - 1, vh = (c - t0) / 2 - 1;
  for (int pass = 0; pass < 2; pass++) for (int i = 0; i < 7; i++) {
    bool lit = m >> i & 1;
    if (lit != (pass == 1) || (!lit && !ghost)) continue;                 // 先畫沒亮的，再畫亮的
    RGB q = lit ? on : off;
    if (i == 0 || i == 3 || i == 6) ledBar((l + r) / 2, i == 0 ? t0 : i == 3 ? b : c, hh, k, false, c, q);
    else ledBar(i == 1 || i == 2 ? r : l, i == 1 || i == 5 ? (t0 + c) / 2 : (b + c) / 2, vh, k, true, c, q);
  }
}
// ---------- 羅馬數字的指針鐘 ----------
const RGB GOLD = {0xe9, 0xc2, 0x62}, BRONZE = {0x7a, 0x54, 0x3a}, DIAL = {0x22, 0x19, 0x38};
// 圓頭的粗線，w1 是另一頭的粗細
void inkLine(float x0, float y0, float x1, float y1, float w, float w1, RGB col) {
  uint32_t c = spread565(c565(col));
  float dx = x1 - x0, dy = y1 - y0, L = max(0.01f, dx * dx + dy * dy), m = max(w, w1) / 2 + 1;
  for (int y = (int)(min(y0, y1) - m); y <= max(y0, y1) + m; y++) for (int x = (int)(min(x0, x1) - m); x <= max(x0, x1) + m; x++) {
    float k = constrain(((x - x0) * dx + (y - y0) * dy) / L, 0.0f, 1.0f), ex = x - x0 - dx * k, ey = y - y0 - dy * k;
    float r = (w + (w1 - w) * k) / 2 + 0.5f;
    if (ex * ex + ey * ey >= r * r) continue;
    blendPx(x, y, c, (int)(min(1.0f, r - sqrtf(ex * ex + ey * ey)) * 32));
  }
}
// 羅馬數字：以 (cx, cy) 為中心，頂端朝向角度 a，h 是字高
void roman(float cx, float cy, float a, float h, const char *s, RGB col) {
  float k = h / 40, sn = sinf(a), cs = cosf(a), u = 0;
  for (const char *q = s; *q; q++) u -= (*q == 'I' ? 15 : 31) * k / 2;
  auto ln = [&](float u0, float v0, float u1, float v1, float w) {   // u 往右、v 往上
    inkLine(cx + u0 * cs + v0 * sn, cy + u0 * sn - v0 * cs, cx + u1 * cs + v1 * sn, cy + u1 * sn - v1 * cs, w * k, w * k, col);
  };
  float v = h / 2 - 2 * k;
  for (; *s; s++) {
    float w = (*s == 'I' ? 15 : 31) * k, m = u + w / 2, d = 9.5f * k, e = 4.5f * k;
    if (*s == 'I') { ln(m, -v, m, v, 6); ln(m - e, v, m + e, v, 3); ln(m - e, -v, m + e, -v, 3); }
    else {
      ln(m - d, v, *s == 'X' ? m + d : m, -v, 6.5f);
      ln(m + d, v, *s == 'X' ? m - d : m, -v, 3.5f);
      ln(m - d - e, v, m - d + e, v, 3); ln(m + d - e, v, m + d + e, v, 3);
      if (*s == 'X') { ln(m - d - e, -v, m - d + e, -v, 3); ln(m + d - e, -v, m + d + e, -v, 3); }
    }
    u += w;
  }
}
void gear(int cx, int cy, float r, int teeth, float turn, RGB col) {
  uint32_t c = spread565(c565(col));
  for (int y = -r - 5; y <= r + 5; y++) for (int x = -r - 5; x <= r + 5; x++) {
    float d = sqrtf((float)(x * x + y * y));
    if (d > r + 5) continue;
    float q = atan2f((float)y, (float)x) - turn, edge = r + constrain(sinf(q * teeth) * 3, -1.0f, 1.0f) * 3.5f;
    float a = min(edge - d, d - r * 0.68f);                                  // 外圈和齒
    a = max(a, min(r * 0.3f - d, d - r * 0.12f));                            // 軸
    if (d < r * 0.75f && d > r * 0.2f) a = max(a, r * 0.075f - fabsf(sinf(q * 2)) * d * 0.5f);   // 四根輻條
    if (a > -0.5f) blendPx(cx + x, cy + y, c, (int)(min(1.0f, a + 0.5f) * 32));
  }
}
// 錶盤不會動：畫一次存起來，離開這一頁就還回記憶體
uint16_t *dialPic = nullptr;
void dialFree() { if (dialPic) { free(dialPic); dialPic = nullptr; } }
void drawDial() {
  if (dialPic) { memcpy(fb, dialPic, SCR * SCR * 2); return; }
  static const char *HOURS[12] = {"XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"};
  gfx->fillScreen(0);
  hlArc(CX, CX, 199, 62, 1, DIAL);
  hlArc(CX, CX, 230, 4, 1, GOLD);
  hlArc(CX, CX, 167, 3, 1, mix(DIAL, GOLD, 0.7f));
  for (int i = 0; i < 12; i++) { float a = i * TWO_PI / 12; roman(CX + sinf(a) * 199, CX - cosf(a) * 199, a, 42, HOURS[i], GOLD); }
  dialPic = (uint16_t *)ps_malloc(SCR * SCR * 2);                             // 記憶體不夠就每次重畫，只是慢一點
  if (dialPic) memcpy(dialPic, fb, SCR * SCR * 2);
}
// 縮小的角色站在 (x, floor)，高度最多 h
void clockPet(int x, int floor, float h, RGB col) {
  if (!look.active) return;
  auto keep = pa;
  float k = min(0.62f, h / look.h);
  pa.sx *= k; pa.sy *= k;
  pa.foot = floor - (pa.ground - pa.foot) * k;
  pa.cx = x + (pa.cx - CX) * k;
  softEllipse(pa.cx, floor, look.w * 0.42f * pa.sx, 7, col, 7);
  blitPet();
  pa = keep;
}
void drawRomanClock(uint32_t now, RGB col) {
  drawDial();
  float turn = t * 0.25f;
  gear(CX, 176, 33, 14, turn * 40 / 33, mix(BLACK_, BRONZE, 0.75f));
  gear(CX - 60, 224, 40, 17, -turn, mix(BLACK_, BRONZE, 0.6f));
  gear(CX + 56, 228, 34, 14, -turn * 40 / 34, mix(BLACK_, BRONZE, 0.6f));
  clockPet(CX, 384, 104, col);
  if (now - hlTouchAt < 4000) hlDots(80);
  if (!hl.clock) { hlLine(CX, 98, "開網頁對時", STAR); return; }                // 沒對時就不畫指針
  uint32_t s = hl.sec % 86400;
  char b[24];
  int y, m, d;
  hlDate(hl.sec / 86400, y, m, d);
  snprintf(b, sizeof(b), "%d/%d 週%s", m, d, WEEKDAY[hlWeekday(hl.sec / 86400)]);
  hlLine(CX, 98, b, WHITE_);
  auto hand = [&](float turns, float len, float tail, float w, float w1, RGB c) {
    float a = turns * TWO_PI, sn = sinf(a), cs = cosf(a);
    inkLine(CX - sn * tail, CX + cs * tail, CX + sn * len, CX - cs * len, w, w1, c);
  };
  for (int pass = 0; pass < 2; pass++) {                                      // 先描一圈深色，疊在角色上也看得清楚
    float o = pass ? 0 : 5;
    hand(s / 43200.0f, 92, 18, 13 + o, 6 + o, pass ? WHITE_ : BLACK_);
    hand(s % 3600 / 3600.0f, 146, 22, 9 + o, 4 + o, pass ? WHITE_ : BLACK_);
  }
  hand(s % 60 / 60.0f, 152, 30, 3, 2, col);
  hlDot(CX, CX, 10, GOLD);
  hlDot(CX, CX, 4, BLACK_);
}
// 一排小數字，以 cx 置中；空白只佔位置
void ledSmall(int cx, int y, const char *s, RGB col) {
  int step = clockFace ? 20 : 19, n = strlen(s), x = cx - (n * step - 4) / 2;
  for (; *s; s++, x += step) {
    if (clockFace) ledDots(x, y, 3, *s, col, BLACK_, false);
    else ledSeg(x, y - 2, 14, 26, 3.6f, *s, col, BLACK_, false);
  }
}

void drawClock(uint32_t now, RGB col) {
  if (clockFace == 2) return drawRomanClock(now, col);
  gfx->fillScreen(0);
  float p = min(1.0f, (now - hlPageAt) / 220.0f);
  int dx = (int)(hlDir * 150 * (1 - p) * (1 - p)), cx = CX + dx;
  uint32_t s = hl.sec % 86400;
  RGB off = mix(BLACK_, col, 0.09f);
  char b[24], hm[5] = "----";
  int wd = -1;
  if (hl.clock) {
    int y, m, d;
    hlDate(hl.sec / 86400, y, m, d);
    wd = hlWeekday(hl.sec / 86400);
    snprintf(b, sizeof(b), "%04d %02d %02d", y, m, d);
    ledSmall(cx, 56, b, WHITE_);
    snprintf(hm, sizeof(hm), "%02d%02d", (int)(s / 3600), (int)(s / 60 % 60));
  }
  // 時間
  RGB dot = mix(off, WHITE_, hl.clock ? 0.55f + 0.45f * cosf(t * PI) : 0.25f);
  if (clockFace) {
    const int P = 14, x = cx - 25 * P / 2, y = 102, at[4] = {0, 6, 14, 20};
    for (int i = 0; i < 4; i++) ledDots(x + at[i] * P, y, P, hm[i], col, off, true);
    for (int r : {2, 4}) gfx->fillRect(x + 12 * P, y + r * P, P - 2, P - 2, c565(dot));
  } else {
    const int W = 72, H = 108, x = cx - 172, y = 98, at[4] = {0, 84, 188, 272};
    for (int i = 0; i < 4; i++) ledSeg(x + at[i], y, W, H, 14, hm[i], col, off, true);
    hlDot(cx + 2, y + 36, 6, dot);
    hlDot(cx - 1, y + 74, 6, dot);
  }
  // 星期
  static const char *DAYS[7] = {"MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"};
  for (int i = 0; i < 7; i++) {
    RGB q = i == wd ? col : mix(BLACK_, WHITE_, 0.4f);
    for (int k = 0; k < 3; k++) ledDots(cx + (i - 3) * 61 - 26 + k * 18, 232, 3, DAYS[i][k], q, BLACK_, false);
  }

  // 下面：小小的角色陪著，左邊心跳，右邊秒數
  clockPet(cx, hl.clock ? 408 : 390, 130, col);
  if (now - hlTouchAt < 4000) hlDots(34);      // 剛滑過來時提示還有別頁
  if (!hl.clock) { hlLine(cx, 398, "打開手機網頁就會對時", STAR); return; }
  bool live = mode != CONNECTING && fingerOn(now) && sig.bpm > 0;
  if (live) {
    snprintf(b, sizeof(b), "%d", (int)(sig.bpm + 0.5f));
    heart(cx - 128, 306, 9, c565(mix(HEART, WHITE_, beatGlow * 0.5f)));
    ledSmall(cx - 128, 328, b, WHITE_);
  }
  snprintf(b, sizeof(b), "%02d", (int)(s % 60));
  ledSmall(cx + 128, live ? 328 : 318, b, col);
}

// ---------- 設定：直接在螢幕上選，馬上生效，關機也記得 ----------
#define SET_TILE_Y 124
#define SET_ROW_Y 252
void runButton(uint8_t what, uint32_t now);
void drawSetup(uint32_t now, RGB col) {
  gfx->fillScreen(0);
  float p = min(1.0f, (now - hlPageAt) / 220.0f);
  int cx = CX + (int)(hlDir * 150 * (1 - p) * (1 - p));
  hlDots(34);
  hlLine(cx, 48, "設定", WHITE_);
  hlLine(cx, 84, "時鐘", TEXT_DIM);
  uint8_t keep = clockFace;
  for (int i = 0; i < 3; i++) {                // 三種字直接畫給你看，選到的有亮框
    int x = cx - 171 + i * 117;
    bool on = i == keep;
    hlBar(x - 3, SET_TILE_Y - 3, 114, 96, 25, on ? col : HL_TRACK);
    hlBar(x, SET_TILE_Y, 108, 90, 22, on ? mix(BLACK_, col, 0.16f) : RGB{0x12, 0x12, 0x1a});
    RGB q = on ? col : TEXT_DIM;
    if (i == 2) roman(x + 54, SET_TILE_Y + 45, 0, 46, "XII", q);
    else for (int k = 0; k < 2; k++) {
      if (i == 0) ledSeg(x + 17 + k * 40, SET_TILE_Y + 19, 33, 52, 7, "12"[k], q, BLACK_, false);
      else ledDots(x + 15 + k * 42, SET_TILE_Y + 21, 7, "12"[k], q, BLACK_, false);
    }
  }
  char b[4][24];
  snprintf(b[0], 24, "亮度 %d%%", S.bright);
  if (S.sound) snprintf(b[1], 24, "音量 %d%%", S.vol); else strcpy(b[1], "音量 --");
  strcpy(b[2], S.sound ? "聲音 開" : "聲音 關");
  strcpy(b[3], S.eco ? "省電 開" : "省電 關");
  const bool on[4] = {false, false, S.sound, S.eco};
  for (int i = 0; i < 4; i++) {
    int x = cx + (i % 2 ? 6 : -168), y = SET_ROW_Y + i / 2 * 70;
    hlBar(x, y, 162, 58, 29, on[i] ? mix(BLACK_, col, 0.38f) : HL_TRACK);
    drawText(BB_FONT_S, x + 81 - textWidth(BB_FONT_S, b[i]) / 2, y + 12, b[i], WHITE_);
  }
}
void setupTap(int x, int y, uint32_t now) {
  if (y >= SET_TILE_Y - 6 && y < SET_TILE_Y + 100) {
    int i = (x - (CX - 171 - 4)) / 117;
    if (x >= CX - 175 && i < 3) setClockFace(i);
  } else if (y >= SET_ROW_Y - 6 && y < SET_ROW_Y + 134 && abs(x - CX) < 172) {
    static const uint8_t WHAT[4] = {BTN_BRIGHT, BTN_VOL, BTN_SOUND, BTN_ECO};
    int i = (y >= SET_ROW_Y + 64) * 2 + (x > CX);
    if (i == 1 && !S.sound) i = 2;             // 關著聲音時按音量：先打開聲音
    runButton(WHAT[i], now);
    tapMsg = nullptr;                          // 畫面上已經看得到結果，不用再說一次
  }
}
