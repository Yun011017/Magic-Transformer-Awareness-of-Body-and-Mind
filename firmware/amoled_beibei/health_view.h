#pragma once
// ============================
// 健康紀錄的畫面（簡易版）：今天、本週、本月。詳細的在網頁「健康紀錄」
// 從角色旁邊往左右滑，或 BOOT 鍵設成「健康紀錄」：角色 → 今天 → 本週 → 本月 → 角色
// 在這幾頁：左右滑換頁，點一下到下一頁；30 秒沒碰、或要做深呼吸時自動回到角色
// 時鐘：從角色旁邊往右滑一次就到（本月的下一頁）。會一直開著，角色也在；要關心或做練習時才回到角色
// ============================
enum { HL_PET, HL_TODAY, HL_WEEK, HL_MONTH, HL_CLOCK, HL_PAGES };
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

// 時鐘：場景和角色照常，上面是時間，外圈走秒，下面是日期。還沒對時就不顯示時間
void drawClock(uint32_t now, RGB col) {
  float p = min(1.0f, (now - hlPageAt) / 220.0f);
  int cx = CX + (int)(hlDir * 150 * (1 - p) * (1 - p)), y = 40;
  uint32_t s = hl.sec % 86400;
  RGB ink = mix(col, WHITE_, 0.35f);
  if (hl.clock) {
    hlArc(CX, CX, 226, 6, 1, mix(PANEL, col, 0.18f));
    hlArc(CX, CX, 226, 6, (s % 60 + 1) / 60.0f, ink);
  }
  char h[4] = "--", m[4] = "--", b[48];
  if (hl.clock) { snprintf(h, sizeof(h), "%02d", (int)(s / 3600)); snprintf(m, sizeof(m), "%02d", (int)(s / 60 % 60)); }
  int w = textWidth(BB_FONT_X, h), W = w + 30 + textWidth(BB_FONT_X, m), x = cx - W / 2;
  shadeRoundRect(x - 26, y + 8, W + 52, 78, 34, PANEL, 20);
  drawText(BB_FONT_X, x, y, h, WHITE_);
  drawText(BB_FONT_X, x + w + 30, y, m, WHITE_);
  float beat = hl.clock ? 0.55f + 0.45f * cosf(t * PI) : 0.4f;
  for (int i = -1; i <= 1; i += 2) hlDot(x + w + 15, y + 47 + i * 12, 4.5f, mix(PANEL, ink, beat));

  if (hl.clock) {
    int yy, mo, d;
    hlDate(hl.sec / 86400, yy, mo, d);
    snprintf(b, sizeof(b), "%d/%d 週%s", mo, d, WEEKDAY[hlWeekday(hl.sec / 86400)]);
  } else strcpy(b, "打開手機網頁就會對時");
  char hr[8] = "";
  if (hl.clock && mode != CONNECTING && fingerOn(now) && sig.bpm > 0) snprintf(hr, sizeof(hr), "%d", (int)(sig.bpm + 0.5f));   // 手指放著時，順便看心跳
  int tw = textWidth(BB_FONT_S, b), hw = *hr ? 40 + textWidth(BB_FONT_S, hr) : 0;
  x = cx - (tw + hw) / 2;
  shadeRoundRect(x - 18, 392, tw + hw + 36, BB_FONT_S.h + 6, 19, PANEL, 20);
  x = drawText(BB_FONT_S, x, 395, b, hl.clock ? WHITE_ : STAR);
  if (*hr) { heart(x + 24, 408, 7, c565(mix(HEART, WHITE_, beatGlow * 0.5f))); drawText(BB_FONT_S, x + 40, 395, hr, WHITE_); }
  if (now - hlTouchAt < 4000) hlDots(34);      // 剛滑過來時提示還有別頁
}
