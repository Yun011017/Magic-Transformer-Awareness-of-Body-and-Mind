#pragma once
// ============================
// 播放同步的角色：依狀態挑表情動畫，再疊上呼吸、彈跳、漂浮、心跳脹縮
// （公式參考網頁 web/js/pets/core.js 的 Creature.update()）
// ============================
const RGB PANEL = {0x10, 0x0c, 0x20};   // 文字底下的半透明深色
#define PET_FOOT 358        // 角色腳底的位置
#define PET_FLOAT 16        // 浮空角色離地多高

struct PetAnim {
  uint8_t clip = CLIP_COUNT;     // 還沒開始
  uint8_t frame = 0, next = 0;   // 現在介於哪兩格之間
  float mixK = 0;                // 0 = 完全是 frame，1 = 完全是 next
  float turn = 0;                // 這兩格之間轉了多少（弧度）
  float phase = 0;           // 來回播放的相位
  float pop = 0;             // 換動作時壓扁一下
  float comfort = 0, joy = 0, curious = 0, coy = 0;
  uint32_t joyAt = 0;        // 開心場景開始的時間
  float shy = 0;             // 蜷縮後退的程度（0 在前面，1 退到最後面）
  uint32_t shyAt = 0;
  float swing = 0;           // 左右搖擺的相位
  uint32_t clipAt = 0;
  int16_t fade = -1;         // 換動作時，從這一格淡入新的動作
  float fadeK = 0;
  // 手指推動的位移（像素）、速度（像素／秒），和按壓、碰撞造成的形變
  float ox = 0, oy = 0, vx = 0, vy = 0, press = 0, pressV = 0, hit = 0, hitX = 1, hitY = 0;
  float leanTo = 0, lean = 0;
  // tilt：以腳底為支點傾斜的角度，正的往右
  // 這一格的位置（畫的時候算好，點擊判斷和特效也用）
  float sx = 1, sy = 1, tilt = 0, foot = PET_FOOT, cx = CX, ground = PET_FOOT;
};
PetAnim pa;

// 招牌動作、聆聽、撒嬌這類「演一次就結束」的動作
struct PetMove {
  uint8_t clip = CLIP_COUNT;  // CLIP_COUNT = 沒有
  uint8_t next = CLIP_COUNT;  // 演完接著演（改點另一側時）
  float ms = 0, rate = 1;     // 演到第幾毫秒、快慢
  float extra = 0;            // 停住聆聽還要多停多久
  bool longer = false;        // 已經延長過一次
  bool peek = false;          // 只轉眼睛、不歪頭
  bool blink = false;
};
PetMove mv;
uint32_t idleAt = 0, actAt = 0;     // 下一次自己做小動作的時間、上次招牌反應的時間
uint8_t idleLast = 0;
bool isListen(uint8_t c) { return c == CLIP_LISTEN_L || c == CLIP_LISTEN_R; }

int petTop() { return pa.foot - look.h * pa.sy; }
bool inPet(int16_t x, int16_t y) {   // 角色移動時，點擊範圍跟著走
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

// 動畫只有幾十格，直接一格一格播會頓。這裡把前後兩格混在一起，
// 轉身的動作再依臉的弧度把兩格都推到中間的角度，看起來就是連續的。
int32_t warpA[SCR + 1], warpB[SCR + 1];   // 每一欄要往旁邊推多少（16.16）
bool smoothPet = true;                    // 畫太慢時自動關掉混合，保住流暢度

void setWarp(const Sheet &sh) {
  float r = sh.reach * 1.35f;
  for (int i = 0; i <= sh.cw; i++) {
    float u = r > 1 ? (i - (int)sh.axis) / r : 1, k = u * u < 1 ? sqrtf(1 - u * u) * sh.reach * pa.turn : 0;
    warpA[i] = k * pa.mixK * 65536;
    warpB[i] = -k * (1 - pa.mixK) * 65536;
  }
}

// 取一點（雙線性），和底下的畫面混好
struct PetTap {
  const uint8_t *src;
  const Sheet *sh;
  uint8_t only;      // 四個點同色時是那個顏色的編號
  bool flat;
  inline uint32_t get(int32_t u, int32_t v, uint32_t under) {
    const int W = sh->cw, H = sh->ch, i = u >> 16, j = v >> 16;
    uint8_t p, q, r, s;
    if ((unsigned)i < (unsigned)(W - 1) && (unsigned)j < (unsigned)(H - 1)) {
      const uint8_t *o = src + j * W + i;
      p = o[0]; q = o[1]; r = o[W]; s = o[W + 1];
    } else {
      auto at = [&](int x, int y) -> uint8_t { return x < 0 || y < 0 || x >= W || y >= H ? PIX_NONE : src[y * W + x]; };
      p = at(i, j); q = at(i + 1, j); r = at(i, j + 1); s = at(i + 1, j + 1);
    }
    flat = p == q && p == r && p == s;
    only = p;
    const uint32_t *pal = sh->pal;
    if (flat) return p ? pal[p] : under;
    const uint8_t *w = BLEND4[((v >> 13) & 7) * 8 + ((u >> 13) & 7)];
    return (((p ? pal[p] : under) * w[0] + (q ? pal[q] : under) * w[1] + (r ? pal[r] : under) * w[2] + (s ? pal[s] : under) * w[3]) >> 5) & 0x07E0F81F;
  }
};

// 以腳底為支點縮放、旋轉後貼上（角色整個轉，不是把上半身推歪，所以不會變形）
void blitPet() {
  int fa = pa.frame, fb2 = pa.next;
  float mixF = pa.mixK;
  if (smoothPet && pa.fade >= 0) { fb2 = pa.mixK < 0.5f ? pa.frame : pa.next; fa = pa.fade; mixF = 1 - pa.fadeK; }   // 換動作：從舊的那一格淡入
  if (!smoothPet) { fa = pa.mixK < 0.5f ? pa.frame : pa.next; mixF = 0; }
  if (fa == fb2) mixF = 0;
  const uint32_t mixK = mixF * 32 + 0.5f;
  const Sheet &sa = sheetOf(fa), &sb = sheetOf(mixK ? fb2 : fa);
  PetTap A{petFrame(fa), &sa}, B{mixK ? petFrame(fb2) : nullptr, &sb};
  setWarp(sa);
  const bool same = &sa == &sb;             // 換到加長動作的那一瞬間，兩格的畫布不一樣大
  const int32_t *shift = smoothPet || pa.mixK < 0.5f ? warpA : warpB;   // 不混合時仍然把最近的一格推到正確角度
  // 只畫這兩格有東西的範圍（以角色腳底中央為原點，往右、往上為正）
  auto a = look.box[fa], b = look.box[mixK ? fb2 : fa];
  const float mid = sa.ox + sa.w / 2.0f, low = sa.ch - sa.oy;
  const float mb = sb.ox + sb.w / 2.0f - mid, lb = sb.ch - sb.oy - low;   // 第二格的畫布差多少
  const int32_t bu = mb * 65536, bv = lb * 65536;
  float L = (min<float>(a.x0, b.x0 - mb) - 9 - mid) * pa.sx, R = (max<float>(a.x1, b.x1 - mb) + 10 - mid) * pa.sx;
  float T = (low - min<float>(a.y0, b.y0 - lb) + 1) * pa.sy, D = (low - max<float>(a.y1, b.y1 - lb) - 2) * pa.sy;
  const float c = cosf(pa.tilt), n = sinf(pa.tilt);
  // 四個角轉過去之後的上下範圍
  float top = 1e9f, bottom = -1e9f;
  for (float X : {L, R}) for (float Y : {T, D}) { float y = pa.foot + X * n - Y * c; top = min(top, y); bottom = max(bottom, y); }
  const int y0 = max(0, (int)top - 1), y1 = min(SCR - 1, (int)bottom + 1);
  const int32_t du = c / pa.sx * 65536, dv = -n / pa.sy * 65536;
  for (int y = y0; y <= y1; y++) {
    float Y = pa.foot - y;
    int x0 = max(0, (int)ceilf(pa.cx + (Y * n + L) / c) - 1), x1 = min(SCR - 1, (int)floorf(pa.cx + (Y * n + R) / c) + 1);
    float X = x0 - pa.cx;
    int32_t u = (int32_t)(((X * c - Y * n) / pa.sx + mid - 0.5f) * 65536);
    int32_t v = (int32_t)((low - (X * n + Y * c) / pa.sy - 0.5f) * 65536);
    uint16_t *d = fb + y * SCR + x0;
    for (int x = x0; x <= x1; x++, d++, u += du, v += dv) {
      int i = constrain(u >> 16, 0, sa.cw);
      uint32_t under = spread565(*d);
      uint32_t p = A.get(u - shift[i], v, under);
      if (mixK) {
        uint32_t q = same ? B.get(u - warpB[i], v, under) : B.get(u + bu, v + bv, under);
        if (A.flat && B.flat && A.only == B.only && (same || !A.only)) {
          if (A.only) *d = pack565(p);
          continue;
        }
        p = ((p * (32 - mixK) + q * mixK) >> 5) & 0x07E0F81F;
      } else if (A.flat && !A.only) continue;
      *d = pack565(p);
    }
  }
}

void playMove(uint8_t c, uint32_t now, bool peek = false);
float showHumMs();
extern uint32_t humAt;
float coyMs();          // 動作演多久跟著叫聲的長度走（pet_sound.h）
uint32_t poutMs();

// ---------- 手勢：按壓、撫摸、拖曳、快滑 ----------
// 先看手指怎麼動再決定：來回小幅移動 = 撫摸，明顯往一個方向 = 拖曳，放手時很快 = 滑出去。
// 分不清楚時當作撫摸。一旦成立就不會再觸發「點一下」或「長按重新認識」。
enum { G_NONE, G_PRESS, G_PET, G_DRAG, G_FLING };
struct Gesture {
  uint8_t kind = G_NONE;
  float x0 = 0, y0 = 0, x = 0, y = 0;      // 按下的位置、現在的位置
  float baseX = 0, baseY = 0;              // 按下時角色的位移
  float turnX = 0, turnY = 0, dirX = 0, dirY = 0;
  int turns = 0;
  float path = 0, vx = 0, vy = 0;
  uint8_t bounces = 0;
  uint32_t since = 0, at = 0, hitAt = 0, heartAt = 0;
};
Gesture gest;
uint32_t poutUntil = 0, poutRest = 0;      // 抗議到什麼時候、多久之後才會再抗議
bool twice = false;                        // 連點兩下
bool petHeld() { return gest.kind != G_NONE; }
bool gestureClaims() { return gest.kind == G_PET || gest.kind == G_DRAG; }

void gestureDown(float x, float y, uint32_t now) {
  uint8_t was = gest.kind;
  gest = Gesture();
  gest.kind = G_PRESS;
  gest.x0 = gest.x = gest.turnX = x; gest.y0 = gest.y = gest.turnY = y;
  gest.baseX = pa.ox; gest.baseY = pa.oy;
  gest.since = gest.at = now;
  if (was == G_FLING) pa.vx = pa.vy = 0;    // 接住
}

void gestureMove(float x, float y, uint32_t now) {
  if (gest.kind != G_PRESS && !gestureClaims()) return;
  float dt = max(0.004f, (now - gest.at) / 1000.0f), dx = x - gest.x, dy = y - gest.y;
  if (now == gest.at) return;
  gest.at = now;
  gest.path += sqrtf(dx * dx + dy * dy);
  float k = 1 - expf(-dt * 22);
  gest.vx += (dx / dt - gest.vx) * k; gest.vy += (dy / dt - gest.vy) * k;
  gest.x = x; gest.y = y;
  // 往回移動超過 9 像素算一次來回
  float ax = x - gest.turnX, ay = y - gest.turnY;
  if (ax * ax + ay * ay > 81) {
    if (ax * gest.dirX + ay * gest.dirY < 0) gest.turns++;
    gest.dirX = ax; gest.dirY = ay; gest.turnX = x; gest.turnY = y;
  }
  float nx = x - gest.x0, ny = y - gest.y0, net = sqrtf(nx * nx + ny * ny);
  uint8_t was = gest.kind;
  if (gest.kind == G_PRESS) {
    if (gest.turns >= 1 && gest.path > 40) gest.kind = G_PET;
    else if (net > 52) gest.kind = G_DRAG;
  } else if (gest.kind == G_DRAG && gest.turns >= 2 && now - gest.since < 700) gest.kind = G_PET;   // 一開始動作大，其實是在摸
  else if (gest.kind == G_PET && net > 95) gest.kind = G_DRAG;             // 先往後拉再甩出去
  if (gest.kind != was) {
    gest.since = now;
    if (gest.kind == G_PET && petLines()) { tapMsg = petLines()->poke[random(0, 3)]; tapMsgUntil = now + 3000; }
  }
  // 摸的時候偶爾冒一顆愛心
  if (gest.kind == G_PET && now - gest.heartAt > (S.eco ? 2600u : 1100u)) {
    gest.heartAt = now;
    static int h = 0;
    hearts[h++ % 4] = { true, x, y - 26, random(-5, 6) / 10.0f, now };
  }
}

void gestureUp(uint32_t now) {
  if (gest.kind == G_DRAG) {
    float v = sqrtf(gest.vx * gest.vx + gest.vy * gest.vy);
    if (now - gest.at < 90 && v > 420) {
      float k = min(1.0f, 1300 / v) * 1.15f;
      pa.vx = gest.vx * k; pa.vy = gest.vy * k;
      gest.kind = G_FLING;
      gest.since = now;
      return;
    }
  } else if (gest.kind == G_PET) {
    playMove(CLIP_COY, now);                 // 摸完撒嬌一下
  }
  gest.kind = G_NONE;
}

// 角色的外形碰到圓框就推回來，回傳有沒有碰到；(nx, ny) 是往外的方向
bool hitFrame(float &nx, float &ny) {
  float over = 0, X = 0, Y = 0;
  float mx = CX + pa.ox, my = pa.ground - (look.floating ? PET_FLOAT : 0) + look.below - look.h / 2.0f + pa.oy;
  for (int i = 0; i < 32; i++) {
    float x = mx + look.hullX[i] * 2 - CX, y = my + look.hullY[i] * 2 - CX, d = sqrtf(x * x + y * y);
    // 站在原位時本來就貼著邊的配件，以原位為準，不然會一直被推
    float hx = x - pa.ox, hy = y - pa.oy, room = max(229.0f, sqrtf(hx * hx + hy * hy));
    if (d - room > over) { over = d - room; X = x / d; Y = y / d; }
  }
  if (over <= 0) return false;
  nx = X; ny = Y;
  pa.ox -= X * over; pa.oy -= Y * over;
  return true;
}

void movePet(uint32_t now, float dt) {
  pa.hit = max(0.0f, pa.hit - dt * 5);
  float nx, ny;
  if (gest.kind == G_DRAG) {
    // 比手指慢一點點跟上
    float k = 1 - expf(-dt * 13), px = pa.ox, py = pa.oy;
    pa.ox += (gest.baseX + gest.x - gest.x0 - pa.ox) * k;
    pa.oy += (gest.baseY + gest.y - gest.y0 - pa.oy) * k;
    hitFrame(nx, ny);
    pa.vx = (pa.ox - px) / max(dt, 0.004f); pa.vy = (pa.oy - py) / max(dt, 0.004f);
    return;
  }
  for (float left = dt; left > 0; left -= 0.008f) {
    float h = min(left, 0.008f);
    if (gest.kind == G_FLING) {
      float drag = expf(-h * 1.7f);
      pa.vx *= drag; pa.vy *= drag;
      pa.ox += pa.vx * h; pa.oy += pa.vy * h;
      if (hitFrame(nx, ny)) {
        float v = pa.vx * nx + pa.vy * ny;
        if (v > 0) {
          // 往外的速度反彈，沿著圓框的速度保留、慢慢減
          pa.vx = (pa.vx - v * nx) * 0.94f - v * nx * 0.55f;
          pa.vy = (pa.vy - v * ny) * 0.94f - v * ny * 0.55f;
          if (v > 140) { pa.hit = min(1.0f, v / 900); pa.hitX = nx; pa.hitY = ny; gest.hitAt = now; gest.bounces++; }
        }
      }
      if (gest.bounces >= 3 || now - gest.since > 1600 || pa.vx * pa.vx + pa.vy * pa.vy < 120 * 120) gest.kind = G_NONE;
    } else {
      // 彈簧拉回原位（一點點餘晃）
      pa.vx += (-pa.ox * 90 - pa.vx * 15) * h; pa.vy += (-pa.oy * 90 - pa.vy * 15) * h;
      pa.ox += pa.vx * h; pa.oy += pa.vy * h;
    }
  }
  if (gest.kind == G_NONE && fabsf(pa.ox) + fabsf(pa.oy) < 0.4f && fabsf(pa.vx) + fabsf(pa.vy) < 4) pa.ox = pa.oy = pa.vx = pa.vy = 0;
}

// 點一下角色之後：連點兩下多跳一次，一直戳就鼓臉抗議（之後 8 秒不會再抗議）
void countPokes(uint32_t now) {
  static uint32_t taps[5];
  static uint8_t n = 0;
  uint32_t last = taps[(n + 4) % 5];
  twice = last && now - last < 450;
  taps[n] = now;
  n = (n + 1) % 5;
  if (taps[n] && now - taps[n] < 3200 && now > poutRest) { poutUntil = now + poutMs(); poutRest = poutUntil + 8000; }
}

// ---------- 場景 → 表情動作 ----------
// 演一個動作（預覽頁和自主動作也從這裡進來）
void playMove(uint8_t c, uint32_t now, bool peek) {
  if (isListen(c) && isListen(mv.clip) && !peek && !mv.peek) {
    bool back = mv.ms >= 1150;
    if (c == mv.clip && !back) {                                   // 同一側再點：只多聽一下，不會越歪越多
      if (!mv.longer) { mv.longer = true; mv.extra = 900; }
      return;
    }
    // 另一側：先快一點回到正中間，再歪過去
    if (!back) mv.ms = mv.ms < 480 ? 1500 - 350 * constrain((mv.ms - 110) / 265, 0.0f, 1.0f) : 1150;
    mv.extra = 0; mv.rate = 2.2f; mv.next = c;
    return;
  }
  if (c >= CLIP_BASE && !extraReady) c = c == CLIP_SHOW ? CLIP_ACT : CLIP_COY;   // 沒有加長動作
  mv = PetMove();
  mv.clip = c;
  if (c == CLIP_COY && pa.coy < 0.1f) pa.swing = 0;            // 從正中間開始扭
  mv.peek = peek;
  mv.blink = random(0, 3) == 0;
  if (c == CLIP_ACT || c == CLIP_SHOW) actAt = now;
}
void stopMove() { mv = PetMove(); }

void tapBeside(int16_t x, uint32_t now) {
  if (scene.breathing || scene.linked || scene.happy || scene.comfort || sig.collecting || petHeld() || now < happyUntil) return;
  static bool right = false;
  right = abs(x - CX) < 36 ? !right : x > CX;      // 點在正中間附近：左右輪流
  playMove(right ? CLIP_LISTEN_R : CLIP_LISTEN_L, now);
}

// 換角色、關螢幕時：不留下上一隻的角度、位移和計時
void resetPet(uint32_t now) {
  pa = PetAnim();
  stopMove();
  idleAt = now + 12000;
}

// 醒著又沒人理的時候，自己做一點小動作。不算互動，不會讓螢幕延後變暗
void idleMoves(uint32_t now, const Scene &s) {
  bool busy = s.breathing || s.waiting || s.linked || s.happy || s.comfort || s.changing || s.care || sig.collecting || petHeld() || gig.on ||
              now < happyUntil || now - lastTouchAt < 6000 || now < tapMsgUntil || mv.clip != CLIP_COUNT || fabsf(pa.ox) + fabsf(pa.oy) > 1;
  if (busy) { idleAt = max(idleAt, now + (uint32_t)random(5000, 9000)); return; }
  if (now < idleAt || now - msgSince < 1500) return;               // 剛換台詞時先不動
  idleAt = now + (S.eco ? random(25000, 45000) : random(12000, 25000));
  uint8_t k;
  do k = random(0, 12); while (k / 2 == idleLast);                  // 0、1 張望 2、3 歪頭 4、5 撒嬌 6、7 招牌 8、9 表演 10、11 轉身，不連續重複
  idleLast = k / 2;
  uint8_t side = random(0, 2) ? CLIP_LISTEN_R : CLIP_LISTEN_L;
  if (k < 2) playMove(side, now, true);
  else if (k < 4) playMove(side, now);
  else playMove(k < 6 ? CLIP_COY : k < 8 ? CLIP_ACT : k < 10 ? CLIP_SHOW : CLIP_TURN, now);
}

// 這一刻該用哪個動作（場景的優先順序和 updateCare() 相同）
uint8_t pickClip(uint32_t now, const Scene &s) {
  if (s.breathing) return CLIP_CLOSED;                        // 閉眼跟著呼吸
  if (gig.on) return showHop() > 0.5f ? CLIP_HAPPY : CLIP_SMILE;   // 才藝表演
  if (now < poutUntil) return CLIP_POUT;                      // 一直戳：鼓著臉抗議
  if (gest.kind == G_PET && now - gest.since > 120) return CLIP_SMILE;
  if (gest.kind == G_DRAG) return gest.vx > 60 ? CLIP_LISTEN_R : gest.vx < -60 ? CLIP_LISTEN_L : (isListen(pa.clip) ? pa.clip : (uint8_t)CLIP_LISTEN_R);   // 眼睛跟著手指
  if (gest.kind == G_FLING) return now - gest.hitAt < 260 ? CLIP_CURIOUS : CLIP_SMILE;
  if (now < happyUntil && happyByTap) return CLIP_POKE;
  if (mv.clip != CLIP_COUNT) return mv.clip;
  if (s.waiting) return fmodf(t, 6) < 1.6f ? CLIP_DROWSY : CLIP_CLOSED;   // 打瞌睡
  if (s.linked) return CLIP_CURIOUS;
  if (s.happy || now < happyUntil) return now - pa.joyAt < 2000 ? CLIP_HAPPY : CLIP_COY;   // 先跳，再撒嬌
  if (s.comfort) return CLIP_COMFORT;
  if (s.changing) return CLIP_CURIOUS;
  return now >= blinkAt && now < blinkAt + 130 ? CLIP_CLOSED : CLIP_CALM;
}

float loopMs(uint8_t c) { return c == CLIP_COY ? coyMs() : 3400; }

// 推進「演一次」的動作，回傳播到第幾格（有小數）
float moveFrame(float dt) {
  const auto &cl = look.clip[mv.clip];
  float step = dt * 1000 * mv.rate, stop = mv.peek ? 118 : 700;    // 停住聆聽（或只看一眼）的時刻
  if (isListen(mv.clip) && mv.extra > 0 && mv.ms + step >= stop) { mv.extra -= step; mv.ms = stop; }
  else mv.ms += step;
  if (mv.peek && mv.ms > stop) { mv.ms = 1440; mv.peek = false; }   // 看完直接把眼睛轉回來
  if (mv.ms >= cl.ms) {
    uint8_t n = mv.next;
    stopMove();
    if (n != CLIP_COUNT) { mv.clip = n; mv.blink = false; }
    return n != CLIP_COUNT ? 0 : cl.n - 1;
  }
  float left = mv.ms;
  for (int i = 0; i < cl.n - 1; i++) {
    float m = look.ms[cl.first + i];
    if (left < m) return i + left / m;
    left -= m;
  }
  return cl.n - 1;
}

// 招牌反應裡整隻的位移：格子之間用平滑曲線連起來
void readTrack(int first, int n, float at, float out[4]) {
  int i = min((int)at, n - 1);
  float k = at - i;
  auto p = [&](int f, int j) { return (float)look.track[first + constrain(f, 0, n - 1)][j]; };
  for (int j = 0; j < 4; j++) {
    float a = p(i - 1, j), b = p(i, j), c = p(i + 1, j), d = p(i + 2, j);
    out[j] = b + 0.5f * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
  }
}

void updatePet(uint32_t now, float dt, const Scene &s) {
  if (!s.happy && now >= happyUntil) pa.joyAt = now;
  // 被點完開心跳一下，接著演招牌反應；20 秒內再點就改成撒嬌
  static uint32_t answered = 0;
  static uint8_t showNext = 0;
  if (happyByTap && happyUntil && now >= happyUntil && now - happyUntil < 400 && answered != happyStart && mv.clip == CLIP_COUNT && !s.breathing) {
    answered = happyStart;
    const bool fresh = !s.waiting && !s.comfort && (!actAt || now - actAt > 20000);
    if (now < poutUntil) {}
    else if (!fresh) playMove(CLIP_COY, now);
    else if (showNext++ % 3 < 2) playMove(showNext % 3 == 1 ? CLIP_ACT : CLIP_SHOW, now);   // 兩種招牌、哼一句歌輪流
    else if (humAt && now - humAt < 30000) playMove(CLIP_COY, now);     // 剛哼過
    else { actAt = now; humSing(now, true); }
  }
  // 場景有自己的主要動作時讓位
  if (mv.clip != CLIP_COUNT && (gig.on || s.breathing || s.linked || s.happy || (s.comfort && isListen(mv.clip)) || (now < happyUntil && happyByTap) || petHeld())) stopMove();
  if (turnSoon && now >= happyUntil && now > lookNoticeAt + 1300 && mv.clip == CLIP_COUNT) { turnSoon = false; playMove(CLIP_TURN, now); humSing(now, false); }   // 邊哼歌邊轉給主人看
  idleMoves(now, s);
  uint8_t c = pickClip(now, s);
  auto pose = [](uint8_t k) { return k == CLIP_CLOSED || k == CLIP_DROWSY || k == CLIP_SMILE || k == CLIP_POUT ? (uint8_t)CLIP_CALM : k; };
  if (pose(c) != pose(pa.clip)) {
    if (pa.clip != CLIP_COUNT) { pa.fade = pa.mixK < 0.5f ? pa.frame : pa.next; pa.fadeK = 1; }
    if (!isListen(c) && !isListen(pa.clip) && c != CLIP_ACT && c < CLIP_BASE) pa.pop = 1;
    pa.phase = 0;
    pa.clipAt = now;
  }
  pa.clip = c;
  pa.pop = max(0.0f, pa.pop - dt * 5);
  pa.fadeK -= dt * 12;
  if (pa.fadeK <= 0) pa.fade = -1;
  float k = 1 - expf(-dt * 3), quick = 1 - expf(-dt * 9);
  pa.comfort += ((c == CLIP_COMFORT) - pa.comfort) * k;
  pa.coy += ((c == CLIP_COY) - pa.coy) * k;
  pa.joy += (!gig.on * (c == CLIP_HAPPY || (s.linked && c == CLIP_CURIOUS)) - pa.joy) * (1 - expf(-dt * 8));

  // 動作快慢：心率越快、訊號變化越大就越快；等手指時慢慢的
  const auto &cl = look.clip[c];
  float pulse = s.live && sig.bpm > 0 ? constrain(sig.bpm / 72, 0.8f, 1.5f) : 1;
  float speed = s.waiting ? 0.6f : (0.85f + smoothI * 0.6f) * pulse;
  // 左右搖擺的相位：跳躍、撒嬌、鬧彆扭時，身體轉向和搖擺同步
  pa.swing = fmodf(pa.swing + dt * (c == CLIP_HAPPY || s.linked ? 4.2f : c == CLIP_COY ? 3.3f : c == CLIP_COMFORT ? 1.7f : 2.4f * speed), TWO_PI);
  if (gig.on) pa.swing = fmodf(showTurn(now), 1) * TWO_PI;         // 表演時跟著節拍
  float swing = sinf(pa.swing);
  float at;   // 播到第幾格（有小數）
  float tr[4] = {0, 0, 0, 0};
  bool acting = mv.clip == c && (isListen(c) || c == CLIP_ACT || c >= CLIP_BASE);
  if (acting && c == CLIP_TURN) {                                  // 轉身看造型：左右各看一次，頭尾放慢
    mv.ms += dt * 1000;
    if (humUntil) mv.extra = max((float)cl.ms, showHumMs());       // 哼完才轉完
    float k = min(1.0f, mv.ms / max((float)cl.ms, mv.extra));
    at = (1 + sinf(TWO_PI * k * k * (3 - 2 * k))) / 2 * (cl.n - 1);
    if (k >= 1) stopMove();
  } else if (acting) {
    at = moveFrame(dt);
    if (c == CLIP_ACT) readTrack(cl.first, cl.n, at, tr);
  } else if (isListen(c)) at = 2;                                   // 拖曳時：只有眼睛看過去
  else if (c == CLIP_POKE) at = (float)(now - happyStart) * cl.n / cl.ms;
  else if (cl.yaw > 0) at = (1 + swing) / 2 * (cl.n - 1);
  else {
    pa.phase = fmodf(pa.phase + TWO_PI * dt * 1000 / cl.ms * speed, TWO_PI);
    at = (1 - cosf(pa.phase)) / 2 * (cl.n - 1);
  }
  if (mv.clip == c && !acting && (mv.ms += dt * 1000) > loopMs(c)) stopMove();   // 撒嬌、湊近這類循環動作
  at = constrain(at, 0.0f, (float)(cl.n - 1));
  int i = min((int)at, max(0, cl.n - 2));
  pa.frame = cl.first + i;
  pa.next = min(pa.frame + 1, cl.first + cl.n - 1);
  pa.mixK = at - i;
  if (c == CLIP_SHOW) pa.mixK = constrain((pa.mixK - 0.5f) * 2.4f + 0.5f, 0.0f, 1.0f);   // 表演的動作大，混合的時間短一點才不會疊影
  if (look.cut[pa.frame]) pa.mixK = constrain((pa.mixK - 0.5f) * 5 + 0.5f, 0.0f, 1.0f);
  pa.turn = cl.n > 1 ? cl.yaw * 2 / (cl.n - 1) : 0;
  if (acting && mv.blink && isListen(c) && mv.ms > 780 && mv.ms < 1000) {   // 停著聽的時候慢慢眨一次
    pa.frame = pa.next = look.clip[c + 1].first;
    pa.mixK = 0;
  }

  // 平時面向正前方、位置不晃，像一直看著你；有情緒時才搖擺、跳躍、撒嬌或蜷縮後退
  bool guided = breathPhase(now) >= 0;
  float bp = max(0.0f, breathPhase(now));
  pa.curious += ((c == CLIP_CURIOUS && !s.linked && gest.kind != G_FLING) - pa.curious) * k;

  // 蜷縮後退：先嚇一跳快速退開、抖一下，再慢慢靠回來一點
  if (c == CLIP_COMFORT && !pa.shyAt) pa.shyAt = now;
  if (c != CLIP_COMFORT && c != CLIP_POKE) pa.shyAt = 0;
  float since = pa.shyAt ? (now - pa.shyAt) / 1000.0f : 0;
  float want = c == CLIP_COMFORT ? 0.6f + 0.4f * expf(-since / 6) : 0;
  pa.shy += (want - pa.shy) * (1 - expf(-dt * (want > pa.shy ? 9 : 2.5f)));
  float tremble = c == CLIP_COMFORT ? sinf(t * 38) * 3.2f * expf(-since * 1.6f) : 0;
  if (c == CLIP_POUT) tremble = sinf((poutUntil - now) * 0.022f) * 5 * constrain((float)(poutUntil - now) / 900 - 0.6f, 0.0f, 1.0f);   // 抗議：搖兩下頭

  float breath = guided ? bp * 0.13f - 0.05f : sinf(t * 1.6f * speed * (1 - pa.comfort * 0.45f)) * (0.018f + smoothI * 0.012f + pa.comfort * 0.022f);
  float size = 1 - pa.shy * 0.27f + pa.curious * 0.035f;          // 好奇時湊近一點
  float hop = fabsf(cosf(pa.swing));                              // 從一邊跳到另一邊
  // 寬高幾乎同步縮放，角色不會變胖；只有落地的瞬間壓低一點點
  float squash = pa.joy * (hop < 0.25f ? (0.25f - hop) * 0.1f : -0.015f) + pa.pop * 0.02f + tr[3] / 1000;
  // 按住時壓下去一點點，放開彈回來
  float push = gest.kind != G_NONE && gest.kind != G_FLING ? 1 : 0;
  for (float left = dt; left > 0; left -= 0.012f) { float h = min(left, 0.012f); pa.pressV += ((push - pa.press) * 420 - pa.pressV * 21) * h; pa.press += pa.pressV * h; }
  squash += pa.press * 0.035f;
  movePet(now, dt);
  float dance = 0, bow = 0, beatHop = 0;                          // 才藝表演：漸漸進入、唱完鞠躬
  if (gig.on) {
    float left = showLeft(now);
    dance = min(1.0f, (now - gig.at) / 500.0f) * constrain((left - (gig.hum ? 0 : 1.3f)) / 0.4f, 0.0f, 1.0f);
    bow = gig.hum ? 0 : sinf(PI * constrain((1.2f - left) / 1.1f, 0.0f, 1.0f));
    beatHop = dance * showHop() * fabsf(sinf(PI * showBeat(now)));
    squash += bow * 0.09f + dance * showHop() * max(0.0f, 0.2f - fabsf(sinf(PI * showBeat(now)))) * 0.15f;
  }
  float whole = min(size * (1 + (guided ? breath : breath * 0.4f) + beatGlow * 0.035f), 372.0f / look.w);
  // 碰到圓框：沿著碰撞的方向壓扁、另一個方向伸長；滑得快時沿移動方向拉長
  float fast = min(1.0f, sqrtf(pa.vx * pa.vx + pa.vy * pa.vy) / 1400) * (gest.kind == G_FLING ? 1 : 0);
  float along = pa.hitX * pa.hitX - pa.hitY * pa.hitY, dent = pa.hit * 0.16f - fast * 0.05f;
  pa.sx = whole * (1 + squash * 0.6f - dent * along);
  pa.sy = whole * (1 - squash + (guided ? 0 : breath * 0.4f) + dent * along * 0.7f);

  float lift = pa.joy * hop * 26 + tr[1] + beatHop * 24;
  bool poked = now < happyUntil && happyByTap;
  if (poked) {
    float e = now - happyStart;
    lift += fabsf(sinf(min(1.0f, e / 600) * TWO_PI)) * 18;
    if (twice && e > 600 && e < 900) lift += sinf((e - 600) / 300 * PI) * 10;   // 連點兩下：再多一個小跳
  }
  float bob = look.floating ? sinf(t * 1.1f * speed) * (6 + smoothI * 3) : 0;
  pa.ground = PET_FOOT + (s.numbers ? 0 : 14) - pa.shy * 24;      // 往後退：地面位置變高
  pa.foot = pa.ground - (look.floating ? PET_FLOAT : 0) + bob - lift + look.below * pa.sy + pa.oy;
  pa.ground += min(0.0f, pa.oy) * 0.35f;
  pa.cx = CX + swing * (pa.joy * 20 + pa.curious * 7 + pa.coy * 5 + dance * showSway() * 14) + tremble + tr[0] + pa.ox;
  // 往搖的那一邊歪；撒嬌時頭往反方向歪，像在扭
  pa.tilt = swing * (dance * showSway() * 0.1f + pa.joy * 0.09f + pa.curious * 0.06f - pa.coy * 0.085f + pa.comfort * 0.025f) + tr[2] / 4 * DEG_TO_RAD;
  // 撫摸：往手指那邊蹭；拖著走：身體落後一點
  pa.leanTo = gest.kind == G_PET ? constrain((gest.x - CX) / 130.0f, -1.0f, 1.0f) * 0.085f + (humUntil ? sinf(showTurn(now) * TWO_PI) * 0.05f : sinf(t * 5) * 0.02f)
            : gest.kind == G_DRAG || gest.kind == G_FLING ? constrain(-pa.vx / 1500, -0.13f, 0.13f) : 0;
  pa.lean += (pa.leanTo - pa.lean) * quick;
  pa.tilt += pa.lean;
  if (gest.kind == G_PET) pa.cx += pa.lean * 70;
}

// 角色圖上的位置（一半解析度）→ 螢幕上的位置
void petPoint(uint8_t u, uint8_t v, float &x, float &y) {
  const Sheet &sh = sheetOf(pa.frame);
  float lx = (u * 2 - sh.ox - sh.w / 2) * pa.sx, ly = (sh.ch - sh.oy - v * 2) * pa.sy;
  x = pa.cx + lx * cosf(pa.tilt) + ly * sinf(pa.tilt);
  y = pa.foot + lx * sinf(pa.tilt) - ly * cosf(pa.tilt);
}

void spark(float x, float y, float r, RGB c) {
  if (r < 1) return;
  uint16_t q = c565(c);
  gfx->fillTriangle(x - r * 0.45f, y, x + r * 0.45f, y, x, y - r, q);
  gfx->fillTriangle(x - r * 0.45f, y, x + r * 0.45f, y, x, y + r, q);
  gfx->fillTriangle(x, y - r * 0.45f, x, y + r * 0.45f, x - r, y, q);
  gfx->fillTriangle(x, y - r * 0.45f, x, y + r * 0.45f, x + r, y, q);
}

// 招牌反應的特效：一次只有一種
void drawActFx() {
  if (mv.clip == CLIP_SHOW && !S.eco) {                           // 網頁那套表演的高潮：身邊飄起小星星
    static const RGB C[3] = {STAR, {0xff, 0xc2, 0xe2}, {0xbf, 0xf3, 0xea}};
    float len = look.clip[CLIP_SHOW].ms;
    for (int i = 0; i < 14; i++) {
      float from = starFrom * len + i * 180, u = (mv.ms - from) / 1100;
      if (from > starTo * len || u < 0 || u > 1) continue;
      float side = i % 2 ? 1 : -1;
      spark(CX + side * look.w * (0.4f + (i * 37 % 10) * 0.03f), petTop() + look.h * (0.65f - (i * 53 % 10) * 0.05f) - u * 60, sinf(u * PI) * (6 + i % 3 * 2), C[i % 3]);
    }
  }
  if (mv.clip != CLIP_ACT) return;
  float k = mv.ms / look.clip[CLIP_ACT].ms, x, y;
  auto grow = [](float v, float a, float b) { v = constrain((v - a) / (b - a), 0.0f, 1.0f); return v * v * (3 - 2 * v); };
  if (look.pet == 2 && look.fx[0] != 255) {                       // 泡泡螈：吐出一顆泡泡，飄起來破掉
    petPoint(look.fx[0], look.fx[1], x, y);
    float g = grow(k, 0.28f, 0.52f), up = grow(k, 0.46f, 0.74f);
    x += up * 34 + sinf(k * 22) * 3; y += -up * 74 + g * 6;
    float r = 4 + g * 25;
    if (k > 0.28f && k < 0.74f) {
      softEllipse(x, y, r, r, RGB{0xd8, 0xf6, 0xff}, 9);
      ringLine(x, y, r + 1, (r + 1) * (1 + sinf(k * 40) * 0.03f), 2, RGB{0x6c, 0xc4, 0xec}, 22);
      ringLine(x, y, r - 1, (r - 1) * (1 + sinf(k * 40) * 0.03f), 2, WHITE_, 28);
      softEllipse(x - r * 0.38f, y - r * 0.42f, r * 0.26f + 2, r * 0.2f + 2, WHITE_, 30);
    } else if (k >= 0.74f && k < 0.82f) {
      float b = (k - 0.74f) / 0.08f;
      for (int i = 0; i < 8; i++) gfx->fillCircle(x + cosf(i * PI / 4) * (r + b * 14), y + sinf(i * PI / 4) * (r + b * 14), 3 * (1 - b) + 0.5f, c565(RGB{0xd8, 0xf6, 0xff}));
    }
    return;
  }
  if (S.eco) return;
  if (look.pet == 3) {                                            // 晶角龍：角尖閃出火花
    for (int side = 0; side < 2; side++) if (look.fx[2 + side * 2] != 255) {
      petPoint(look.fx[2 + side * 2], look.fx[3 + side * 2], x, y);
      for (int i = 0; i < 3; i++) {
        float u = constrain((k - 0.34f - i * 0.06f) / 0.32f, 0.0f, 1.0f), a = (side ? 1 : -1) * (0.25f + i * 0.38f);
        spark(x + sinf(a) * u * 46, y - cosf(a) * u * 40 + u * u * 16, sinf(u * PI) * (11 - i * 2), i == 1 ? RGB{0xff, 0xb4, 0x6a} : STAR);
      }
    }
  }
  if (look.pet == 6) {                                            // 夢織蛾：抖落星粉
    for (int i = 0; i < 12; i++) {
      float u = constrain((k - 0.3f - (i % 4) * 0.05f) / 0.5f, 0.0f, 1.0f), a = (i % 2 ? 1 : -1) * (0.35f + (i / 2) * 0.12f);
      spark(pa.cx + a * look.w * 0.62f + sinf(u * 6 + i) * 6, petTop() + look.h * (0.3f + (i * 37 % 10) * 0.03f) + u * 80, sinf(u * PI) * (3 + i % 3), i % 3 ? STAR : RGB{0xf6, 0xc6, 0xee});
    }
  }
}

// 才藝表演：每一拍從身邊飄起一個音符
void drawNotes(uint32_t now) {
  static const RGB C[4] = {{0xff, 0x8f, 0xc8}, {0xa8, 0x98, 0xff}, {0x5f, 0xe0, 0xd0}, {0xff, 0xc2, 0x5a}};
  const float beat = showBeat(now), end = beat + (showLeft(now) - 0.9f) * showPace();
  for (int i = 0; i < 4; i++) {
    int n = (int)beat - i;
    float k = (beat - n) / 3.6f;
    if (n < 0 || k > 1 || n > end) continue;
    float r = 8 * sinf(PI * min(1.0f, k * 1.15f + 0.12f));
    if (r < 1.5f) continue;
    int side = n % 2 ? 1 : -1, x = pa.cx + side * (min(look.active ? look.w / 2 : 120, 150) * (0.78f + (n * 37 % 10) * 0.03f)) + sinf(k * 5 + n) * 6;
    int y = 255 - (n * 53 % 40) - k * 80, h = r * 3.1f, w = max(2, (int)(r * 0.38f));
    for (int j = 0; j < 2; j++) {                  // 先畫深色底，淺色背景也看得到
      uint16_t c = c565(j ? C[n % 4] : PANEL);
      int e = j ? 0 : 2;
      gfx->fillEllipse(x, y, r + e, r * 0.75f + e, c);
      gfx->fillRect(x + r - w - e, y - h - e, w + e * 2, h + e, c);
      gfx->fillTriangle(x + r - w - e, y - h - e, x + r - w - e, y - h + r * 1.1f + e, x + r * 2.1f + e, y - h + r * 1.4f + e, c);
    }
  }
}

void drawPetFx(uint32_t now, const Scene &s, RGB col) {
  // 心跳：水晶亮一下
  if (beatGlow > 0.05f) {
    const uint8_t *g = look.gem[pa.frame];
    for (int i = 0; i < 4; i += 2) {
      if (g[i] == 255) continue;
      float x, y;
      petPoint(g[i], g[i + 1], x, y);
      int r = 14 + beatGlow * 16;
      softEllipse(x, y, r, r, mix(col, WHITE_, 0.6f), beatGlow * 24);
    }
  }
  drawActFx();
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
