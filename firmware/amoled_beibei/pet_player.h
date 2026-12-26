#pragma once
// ============================
// 播放同步的角色：依狀態挑表情動畫，再疊上呼吸、彈跳、漂浮、心跳脹縮
// （公式參考網頁 web/js/pets/core.js 的 Creature.update()）
// ============================
const RGB PANEL = {0x10, 0x0c, 0x20};   // 文字底下的半透明深色
#define PET_FOOT 358        // 角色腳底的位置
#define PET_FLOAT 16        // 浮空角色離地多高

struct PetAnim {
  uint8_t clip = CLIP_CALM;
  uint8_t frame = 0;
  float phase = 0;           // 來回播放的相位
  float pop = 0;             // 換動作時壓扁一下
  float comfort = 0, joy = 0, curious = 0;
  float shy = 0;             // 蜷縮後退的程度（0 在前面，1 退到最後面）
  uint32_t shyAt = 0;
  float swing = 0;           // 左右搖擺的相位
  uint32_t clipAt = 0;
  // 這一格的位置（畫的時候算好，點擊判斷和特效也用）
  float sx = 1, sy = 1, shear = 0, foot = PET_FOOT, cx = CX, ground = PET_FOOT;
};
PetAnim pa;

int petTop() { return pa.foot - look.h * pa.sy; }
bool inPet(int16_t x, int16_t y) {
  return abs(x - (int)pa.cx) < look.w * pa.sx / 2 + 6 && y > petTop() - 6 && y < pa.foot + 10;
}

// ---------- 半透明繪圖 ----------
inline void blendPx(int x, int y, uint32_t c, int a) {   // c：spread565，a：0～32
  if (x < 0 || y < 0 || x >= SCR || y >= SCR || a <= 0) return;
  uint16_t &p = fb[y * SCR + x];
  p = pack565(((spread565(p) * (32 - a) + c * a) >> 5) & 0x07E0F81F);
}

void shadeRoundRect(int x, int y, int w, int h, int r, RGB col, int a) {
  uint32_t c = spread565(c565(col));
  r = min(r, min(w, h) / 2);
  for (int j = 0; j < h; j++) {
    int d = j < r ? r - j : j >= h - r ? j - (h - r) + 1 : 0;
    int in = d ? r - (int)sqrtf(max(0, r * r - d * d)) : 0;
    for (int i = in; i < w - in; i++) blendPx(x + i, y + j, c, a);
  }
}

// 中間濃、邊緣淡的橢圓（影子、寶石光暈）
void softEllipse(int cx, int cy, int rx, int ry, RGB col, int a) {
  uint32_t c = spread565(c565(col));
  for (int j = -ry; j <= ry; j++) {
    float v = (float)j / ry;
    for (int i = -rx; i <= rx; i++) {
      float u = (float)i / rx, k = 1 - u * u - v * v;
      if (k > 0) blendPx(cx + i, cy + j, c, (int)(a * k + 0.5f));
    }
  }
}

void ringLine(int cx, int cy, float rx, float ry, int width, RGB col, int a) {
  uint32_t c = spread565(c565(col));
  int n = (int)(rx * 6.6f) + 8;
  for (int w = 0; w < width; w++) {
    int px = -1, py = -1;
    for (int i = 0; i < n; i++) {
      float q = TWO_PI * i / n;
      int x = cx + (int)lroundf(cosf(q) * (rx + w)), y = cy + (int)lroundf(sinf(q) * (ry + w * ry / rx));
      if (x == px && y == py) continue;
      blendPx(x, y, c, a);
      px = x; py = y;
    }
  }
}

// ---------- 貼上一格角色 ----------
uint8_t BLEND4[64][4];       // 雙線性權重，四個加起來是 32
void petInit() {
  for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    uint8_t *w = BLEND4[y * 8 + x];
    w[3] = (x * y + 1) / 2;
    w[1] = x * 4 - w[3];
    w[2] = y * 4 - w[3];
    w[0] = 32 - w[1] - w[2] - w[3];
  }
}

void blitPet() {
  const int W = look.w, H = look.h;
  const uint8_t *src = look.pix + (size_t)pa.frame * W * H;
  const uint32_t *pal = look.pal;
  float top = pa.foot - H * pa.sy;
  int y0 = max(0, (int)ceilf(top)), y1 = min(SCR - 1, (int)floorf(pa.foot));
  int32_t step = 65536 / pa.sx;
  static const uint8_t EMPTY[SCR + 1] = {0};
  static uint8_t a[SCR + 2], b[SCR + 2];         // 目前兩列（左右各補一格透明），放內部記憶體比較快
  a[0] = b[0] = a[W + 1] = b[W + 1] = 0;
  int loaded = -99;
  for (int y = y0; y <= y1; y++) {
    float v = (y - top) / pa.sy - 0.5f;
    int iy = (int)floorf(v), wy = (int)((v - iy) * 8);
    if (iy != loaded) {
      memcpy(a + 1, iy >= 0 && iy < H ? src + iy * W : EMPTY, W);
      memcpy(b + 1, iy + 1 >= 0 && iy + 1 < H ? src + (iy + 1) * W : EMPTY, W);
      loaded = iy;
    }
    float left = pa.cx - W * pa.sx / 2 + (y - pa.foot) * pa.shear;
    int x0 = max(0, (int)ceilf(left - 0.5f)), x1 = min(SCR - 1, (int)(left + W * pa.sx));
    int32_t u = (int32_t)(((x0 - left) / pa.sx + 0.5f) * 65536);   // +1 格補邊，-0.5 像素中心
    uint16_t *d = fb + y * SCR + x0;
    for (int x = x0; x <= x1; x++, d++, u += step) {
      int i = u >> 16;
      if (i < 0) continue;
      if (i > W) break;
      uint8_t p = a[i], q = a[i + 1], r = b[i], s = b[i + 1];
      if (p == q && p == r && p == s) {
        if (p) *d = pack565(pal[p]);
        continue;
      }
      const uint8_t *w = BLEND4[wy * 8 + ((u >> 13) & 7)];
      uint32_t under = spread565(*d);
      uint32_t m = (p ? pal[p] : under) * w[0] + (q ? pal[q] : under) * w[1] + (r ? pal[r] : under) * w[2] + (s ? pal[s] : under) * w[3];
      *d = pack565((m >> 5) & 0x07E0F81F);
    }
  }
}

// ---------- 場景 → 表情動作 ----------
// 這一刻該用哪個動作（場景的優先順序和 updateCare() 相同）
uint8_t pickClip(uint32_t now, const Scene &s) {
  if (s.breathing) return CLIP_CLOSED;                        // 閉眼跟著呼吸
  if (now < happyUntil && happyByTap) return CLIP_POKE;
  if (s.waiting) return fmodf(t, 6) < 1.6f ? CLIP_DROWSY : CLIP_CLOSED;   // 打瞌睡
  if (s.linked) return CLIP_CURIOUS;
  if (s.happy || now < happyUntil) return CLIP_HAPPY;
  if (s.comfort) return CLIP_COMFORT;
  if (s.changing) return CLIP_CURIOUS;
  return now >= blinkAt && now < blinkAt + 130 ? CLIP_CLOSED : CLIP_CALM;
}

void updatePet(uint32_t now, float dt, const Scene &s) {
  uint8_t c = pickClip(now, s);
  auto pose = [](uint8_t k) { return k == CLIP_CLOSED || k == CLIP_DROWSY ? (uint8_t)CLIP_CALM : k; };
  if (pose(c) != pose(pa.clip)) { pa.pop = 1; pa.phase = 0; pa.clipAt = now; }
  pa.clip = c;
  pa.pop = max(0.0f, pa.pop - dt * 5);
  float k = 1 - expf(-dt * 3);
  pa.comfort += ((c == CLIP_COMFORT) - pa.comfort) * k;
  pa.joy += ((c == CLIP_HAPPY || s.linked) - pa.joy) * (1 - expf(-dt * 8));

  // 動作快慢：心率越快、訊號變化越大就越快；等手指時慢慢的
  const auto &cl = look.clip[c];
  float pulse = s.live && sig.bpm > 0 ? constrain(sig.bpm / 72, 0.8f, 1.5f) : 1;
  float speed = s.waiting ? 0.6f : (0.85f + smoothI * 0.6f) * pulse;
  int i;
  if (c == CLIP_POKE) i = min(cl.n - 1, (int)((now - happyStart) * cl.n / cl.ms));
  else {
    pa.phase = fmodf(pa.phase + TWO_PI * dt * 1000 / cl.ms * (c == CLIP_HAPPY ? 1 : speed), TWO_PI);
    i = lroundf((1 - cosf(pa.phase)) / 2 * (cl.n - 1));
  }
  pa.frame = cl.first + i;

  // 平時面向正前方、位置不晃，像一直看著你；有情緒時才左右搖擺、跳躍或蜷縮後退
  bool guided = breathPhase(now) >= 0;
  float bp = max(0.0f, breathPhase(now));
  pa.curious += ((c == CLIP_CURIOUS && !s.linked) - pa.curious) * k;
  pa.swing = fmodf(pa.swing + dt * (pa.joy > 0.5f ? 4.2f : 2.4f * speed), TWO_PI);
  float swing = sinf(pa.swing);

  // 蜷縮後退：先嚇一跳快速退開、抖一下，再慢慢靠回來一點
  if (c == CLIP_COMFORT && !pa.shyAt) pa.shyAt = now;
  if (c != CLIP_COMFORT && c != CLIP_POKE) pa.shyAt = 0;
  float since = pa.shyAt ? (now - pa.shyAt) / 1000.0f : 0;
  float want = c == CLIP_COMFORT ? 0.6f + 0.4f * expf(-since / 6) : 0;
  pa.shy += (want - pa.shy) * (1 - expf(-dt * (want > pa.shy ? 9 : 2.5f)));
  float tremble = c == CLIP_COMFORT ? sinf(t * 38) * 3.2f * expf(-since * 1.6f) : 0;

  float breath = guided ? bp * 0.13f - 0.05f : sinf(t * 1.6f * speed * (1 - pa.comfort * 0.45f)) * (0.018f + smoothI * 0.012f + pa.comfort * 0.022f);
  float size = 1 - pa.shy * 0.27f + pa.curious * 0.035f;          // 好奇時湊近一點
  float hop = fabsf(cosf(pa.swing));                              // 從一邊跳到另一邊
  float squash = pa.joy * (hop < 0.3f ? (0.3f - hop) * 0.42f : -0.03f) + pa.pop * 0.06f + pa.shy * 0.05f;
  pa.sx = size * (1 + breath * (guided ? 1 : 0.8f) + squash + beatGlow * 0.045f);
  pa.sy = size * (1 + breath * (guided ? 1 : -0.6f) - squash + beatGlow * 0.03f);
  pa.sx = min(pa.sx, 372.0f / look.w);                            // 不要超出圓形螢幕

  float lift = pa.joy * hop * 26;
  bool poked = now < happyUntil && happyByTap;
  if (poked) lift += fabsf(sinf(min(1.0f, (now - happyStart) / 600.0f) * TWO_PI)) * 18;
  float bob = look.floating ? sinf(t * 1.1f * speed) * (6 + smoothI * 3) : 0;
  pa.ground = PET_FOOT + (s.numbers ? 0 : 14) - pa.shy * 24;      // 往後退：地面位置變高
  pa.foot = pa.ground - (look.floating ? PET_FLOAT : 0) + bob - lift + look.below * pa.sy;
  pa.cx = CX + swing * (pa.joy * 20 + pa.curious * 7) + tremble;
  pa.shear = -swing * (pa.joy * 0.11f + pa.curious * 0.075f);     // 身體往搖的那一邊傾
  if (now - lastTouchAt < 2000 && !poked) pa.shear -= lookX * 0.05f;   // 點旁邊：往那邊探頭
}

void drawPetFx(uint32_t now, const Scene &s, RGB col) {
  // 心跳：水晶亮一下
  if (beatGlow > 0.05f) {
    const uint8_t *g = look.gem[pa.frame];
    for (int i = 0; i < 4; i += 2) {
      if (g[i] == 255) continue;
      float y = pa.foot - (look.h - g[i + 1] * 2) * pa.sy;
      float x = pa.cx + (g[i] * 2 - look.w / 2) * pa.sx + (y - pa.foot) * pa.shear;
      int r = 14 + beatGlow * 16;
      softEllipse(x, y, r, r, mix(col, WHITE_, 0.6f), beatGlow * 24);
    }
  }
  if (S.eco) return;
  // 開心：身邊的小星星
  if (pa.joy > 0.3f) {
    for (int i = 0; i < 7; i++) {
      float q = i * 0.9f + 0.4f, k = fmodf(t * 0.8f + i * 0.37f, 1);
      int x = CX + cosf(q * 2.4f) * (look.w / 2 + 14), y = petTop() + 20 + i * 27 - k * 26;
      int r = (3 + i % 3) * sinf(k * PI) * pa.joy + 0.5f;
      uint16_t c = c565(mix(STAR, col, (i % 3) * 0.35f));
      gfx->fillTriangle(x - r, y, x + r, y, x, y - r * 2, c);
      gfx->fillTriangle(x - r, y, x + r, y, x, y + r * 2, c);
    }
  }
  // 安撫：頭上飄著一朵小雲
  if (pa.comfort > 0.4f) {
    int x = CX + min(look.w / 2, 118) + sinf(t * 0.7f) * 5, y = max(petTop() + 18, 162) + sinf(t * 1.1f) * 3;
    uint16_t c = c565(mix(RGB{0x9a, 0x94, 0xc0}, WHITE_, 0.35f)), d = c565(mix(RGB{0x9a, 0x94, 0xc0}, WHITE_, 0.15f));
    gfx->fillCircle(x - 15, y + 3, 10, d);
    gfx->fillCircle(x + 15, y + 3, 10, d);
    gfx->fillRoundRect(x - 22, y + 1, 45, 13, 6, d);
    gfx->fillCircle(x - 3, y - 3, 13, c);
    gfx->fillCircle(x + 11, y, 9, c);
  }
  // 打瞌睡：往上飄的 z
  if (s.waiting) {
    for (int i = 0; i < 2; i++) {
      float k = fmodf(t * 0.35f + i * 0.5f, 1);
      if (k > 0.85f) continue;
      int x = CX + min(look.w / 2 - 10, 90) + k * 26 + sinf(k * 6) * 4, y = petTop() + 26 - k * 34;
      drawText(BB_FONT_S, x + 1, y + 2, i ? "Z" : "z", PANEL);
      drawText(BB_FONT_S, x, y, i ? "Z" : "z", WHITE_);
    }
  }
}
