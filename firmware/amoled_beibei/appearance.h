#pragma once
// ============================
// 網頁同步過來的角色（背景＋去背動畫格）：接收、存檔、解壓縮
// 格式由 web/js/screen_appearance.js 產生，欄位要兩邊一致：
//   0  "PETA"、版本 2、角色編號、旗標（1 = 浮空角色）、保留
//   8  寬、高、格數、動作數、背景邊長（0 = 純色）、純色（各 uint16）
//   20 解壓後長度、壓縮長度（各 uint32）
//   28 轉身的中心軸 x、臉到軸的距離（像素，uint16）
//   32 畫布寬、高、角色站好時的框離畫布左緣、下緣幾個像素（各 uint16；動作大時畫布比角色大）
//   40 特效位置：嘴邊、頭上左、頭上右的 x/2、y/2（255 = 沒有），保留 2
//   48 每個動作 5 位元組：第一格、格數、播放一趟的毫秒（uint16）、左右各轉幾度（弧度 × 100）
//      每一格 10 位元組：參考格（255 = 沒有）、兩顆水晶的 x/2、y/2（255 = 沒有）、停留時間（10 毫秒，最高位元 = 下一格換表情）、
//      整隻的右移、上移（像素）、旋轉（度 × 4）、壓低（千分比），都是 int8
//      調色盤 256 × RGB565，再來是 zlib 資料（每格 畫布寬×高，最後是背景）
// 加長動作另外一份（"PETB"，傳完角色再傳，格式相同、沒有背景）：網頁上的招牌表演、轉身看造型。
//      它的 46、47 位元組是表演中冒星星的起點、終點（百分比）。沒有這一份時，改演原本的招牌動作和撒嬌。
// 動畫格有一百多格，全部攤開放不進 PSRAM，所以解壓後用「連續同色」的方式存著，要畫的時候才攤開。
// ============================
#include <LittleFS.h>
#include <miniz.h>

enum PetClip {
  CLIP_CALM, CLIP_CLOSED, CLIP_DROWSY, CLIP_SMILE, CLIP_POUT, CLIP_CURIOUS, CLIP_HAPPY, CLIP_COMFORT, CLIP_POKE, CLIP_COY,
  CLIP_LISTEN_L, CLIP_BLINK_L, CLIP_LISTEN_R, CLIP_BLINK_R, CLIP_ACT,
  CLIP_BASE,                                    // 以上在 PETA，以下在 PETB
  CLIP_SHOW = CLIP_BASE, CLIP_TURN, CLIP_COUNT
};

constexpr size_t PACK_MAX = 870 * 1024;       // 檔案上限（檔案區 4 MB，同時放得下新舊兩份）
size_t PET_ARENA = 5200000;                   // 動畫格（連續同色壓縮後）的上限，開機就保留，避免 PSRAM 變零碎；網頁打包時也照這個數字算
constexpr size_t CANVAS_MAX = 170000;         // 一格最多幾個像素
constexpr int PET_FRAMES = 160, PET_CACHE = 3; // 同時攤開幾格
constexpr int EXTRA_FRAMES = 64, ALL_FRAMES = PET_FRAMES + EXTRA_FRAMES;   // 加長動作的格子接在 PET_FRAMES 之後
constexpr uint8_t PIX_NONE = 0, PIX_SAME = 255;
const char *PET_FILE = "/pet.bin", *EXTRA_FILE = "/show.bin";

// 一份素材的畫布和顏色
struct Sheet {
  int w = 0, h = 0;
  int cw = 0, ch = 0, ox = 0, oy = 0;
  uint32_t pal[256];            // RGB565 展開成 0b00000gggggg00000rrrrr000000bbbbb，混色用
  int axis = 0, reach = 0;      // 轉身的中心軸，和臉到軸的距離
};

struct PetLook : Sheet {
  bool active = false;
  uint8_t pet = 0;
  bool floating = false;
  int frames = 0;
  int below = 0;                // 站好時腳底離畫格下緣幾個像素
  struct { uint8_t first, n; uint16_t ms; float yaw; } clip[CLIP_COUNT];
  uint8_t gem[ALL_FRAMES][4];
  uint16_t ms[ALL_FRAMES];      // 這一格停留多久
  bool cut[ALL_FRAMES];         // 到下一格要換表情：快速切換
  int8_t track[ALL_FRAMES][4];  // 整隻的右移、上移、旋轉、壓低
  uint32_t at[ALL_FRAMES];      // 這一格在 pix 裡的位置
  struct { int16_t x0, y0, x1, y1; } box[ALL_FRAMES];   // 這一格實際有東西的範圍
  uint8_t fx[6];
  int8_t hullX[32], hullY[32];  // 站好時的外形（離身體中心的距離 ÷ 2），碰撞用
  bool solidBg = true;
  uint16_t solid = 0;
  uint8_t *pix = nullptr;       // 壓縮後的動畫格
  uint8_t *open = nullptr;      // 攤開的幾格，每個位元組是調色盤編號
  int16_t held[PET_CACHE];      // 各放著哪一格
  uint32_t heldAt[PET_CACHE];
  uint16_t *bg = nullptr;       // 466 × 466
};
PetLook look;
Sheet extra;
bool extraReady = false;
float starFrom = 2, starTo = 2;  // 表演中冒星星的進度
size_t arenaBase = 0;            // 原本的動作用掉多少，加長動作接在後面
const Sheet &sheetOf(int f) { return f >= PET_FRAMES ? extra : (const Sheet &)look; }

uint8_t *packBuf = nullptr;     // 接收中的檔案
uint32_t packId = 0;
size_t packGot = 0, packTotal = 0;
uint32_t packAt = 0;            // 最後收到一塊的時間（同步中不關螢幕）
bool lookStorage = false;
enum { PACK_IDLE, PACK_OPEN, PACK_SAVE } packStage = PACK_IDLE;   // 收完之後：解壓、分段存檔（finishPack）

inline uint32_t spread565(uint16_t c) { return ((uint32_t)c | ((uint32_t)c << 16)) & 0x07E0F81F; }
inline uint16_t pack565(uint32_t s) { return (uint16_t)(s | (s >> 16)); }
inline uint16_t rd16(const uint8_t *p) { return p[0] | (p[1] << 8); }
inline uint32_t rd32(const uint8_t *p) { return rd16(p) | ((uint32_t)rd16(p + 2) << 16); }

// 小張背景平滑放大成 466 × 466
void expandBackground(const uint8_t *src, int side) {
  uint16_t *small = (uint16_t *)ps_malloc(side * side * 2);
  if (!small) { look.solidBg = true; look.solid = 0; return; }
  const uint8_t *hi = src, *lo = src + side * side;
  for (int y = 0, i = 0; y < side; y++) {
    uint16_t last = 0;
    for (int x = 0; x < side; x++, i++) small[i] = last = last ^ ((hi[i] << 8) | lo[i]);
  }
  for (int y = 0; y < SCR; y++) {
    int fy = y * (side - 1) * 8 / (SCR - 1), y0 = fy >> 3, wy = fy & 7, y1 = min(y0 + 1, side - 1);
    for (int x = 0; x < SCR; x++) {
      int fx = x * (side - 1) * 8 / (SCR - 1), x0 = fx >> 3, wx = (fx & 7) / 2, x1 = min(x0 + 1, side - 1);
      uint32_t a = spread565(small[y0 * side + x0]) * (4 - wx) + spread565(small[y0 * side + x1]) * wx;
      uint32_t b = spread565(small[y1 * side + x0]) * (4 - wx) + spread565(small[y1 * side + x1]) * wx;
      a = (a >> 2) & 0x07E0F81F; b = (b >> 2) & 0x07E0F81F;
      look.bg[y * SCR + x] = pack565(((a * (8 - wy) + b * wy) >> 3) & 0x07E0F81F);
    }
  }
  free(small);
}

// ---------- 連續同色壓縮 ----------
// 0～127：後面那個顏色重複 n + 1 次；128～255：後面 n - 127 個像素照抄
size_t squeeze(const uint8_t *s, size_t n, uint8_t *d, size_t room) {
  size_t o = 0;
  for (size_t i = 0; i < n;) {
    size_t run = 1;
    while (run < 128 && i + run < n && s[i + run] == s[i]) run++;
    if (run >= 3) {
      if (o + 2 > room) return 0;
      d[o++] = run - 1; d[o++] = s[i]; i += run;
      continue;
    }
    size_t lit = 0;
    while (lit < 128 && i + lit < n && !(i + lit + 2 < n && s[i + lit] == s[i + lit + 1] && s[i + lit] == s[i + lit + 2])) lit++;
    if (o + lit + 1 > room) return 0;
    d[o++] = 127 + lit;
    memcpy(d + o, s + i, lit);
    o += lit; i += lit;
  }
  return o;
}

void unsqueeze(const uint8_t *s, uint8_t *d, size_t n) {
  for (uint8_t *end = d + n; d < end;) {
    int k = *s++;
    if (k < 128) { memset(d, *s++, k + 1); d += k + 1; }
    else { memcpy(d, s, k - 127); d += k - 127; s += k - 127; }
  }
}

// 取一格攤開的圖；同時最多留 PET_CACHE 格，換掉最久沒用的
const uint8_t *petFrame(int f) {
  static uint32_t tick = 0;
  size_t size = (size_t)sheetOf(f).cw * sheetOf(f).ch;
  int slot = 0;
  for (int i = 0; i < PET_CACHE; i++) {
    if (look.held[i] == f) { look.heldAt[i] = ++tick; return look.open + i * CANVAS_MAX; }
    if (look.heldAt[i] < look.heldAt[slot]) slot = i;
  }
  uint8_t *d = look.open + slot * CANVAS_MAX;
  unsqueeze(look.pix + look.at[f], d, size);
  look.held[slot] = f;
  look.heldAt[slot] = ++tick;
  return d;
}

// 收好一格（cur 裡的 PIX_SAME 換成參考格的顏色），記下範圍
bool storeFrame(int f, int ref, uint8_t *cur, uint8_t *old, size_t &used) {
  const Sheet &sh = sheetOf(f);
  size_t size = (size_t)sh.cw * sh.ch;
  if (ref != 255) {
    unsqueeze(look.pix + look.at[ref + (f >= PET_FRAMES ? PET_FRAMES : 0)], old, size);
    for (size_t i = 0; i < size; i++) if (cur[i] == PIX_SAME) cur[i] = old[i];
  }
  int x0 = sh.cw, x1 = -1, y0 = sh.ch, y1 = -1;
  for (int y = 0; y < sh.ch; y++) {
    const uint8_t *row = cur + y * sh.cw;
    int a = 0, b = sh.cw - 1;
    while (a <= b && !row[a]) a++;
    if (a > b) continue;
    while (!row[b]) b--;
    x0 = min(x0, a); x1 = max(x1, b); y0 = min(y0, y); y1 = y;
  }
  look.box[f] = { (int16_t)x0, (int16_t)y0, (int16_t)x1, (int16_t)y1 };
  look.at[f] = used;
  size_t n = squeeze(cur, size, look.pix + used, PET_ARENA - used);
  used += n;
  return n > 0;
}

// 解壓一份要好幾秒，中間每隔一下就收一次感測器資料；太久不收，感測器板會以為螢幕不見了而斷線
void pollSensor();
void breathe() {
  static uint32_t at = 0;
  if (packStage != PACK_OPEN || millis() - at < 100) return;   // 開機載入時還沒連線，不用收
  pollSensor();
  at = millis();
}

void dropExtra() { extraReady = false; look.clip[CLIP_SHOW].n = look.clip[CLIP_TURN].n = 0; }
bool isExtra(const uint8_t *p) { return p[3] == 'B'; }

// 檢查並解開整份檔案（PETA 或 PETB）。格式不對時不動原本的角色；開始解壓後才失敗的話，由呼叫端重新載入舊檔
bool openPack(const uint8_t *p, size_t len) {
  const int HEAD = 48, FRAME = 10;
  if (!look.pix || !look.bg || !look.open || len < HEAD || memcmp(p, "PET", 3) || p[4] != 2 || (p[3] != 'A' && !isExtra(p))) return false;
  const bool more = isExtra(p);
  const int room = more ? EXTRA_FRAMES : PET_FRAMES, wantClips = more ? CLIP_COUNT - CLIP_BASE : CLIP_BASE, f0 = more ? PET_FRAMES : 0, c0 = more ? CLIP_BASE : 0;
  if (more && (!look.active || p[5] != look.pet)) return false;
  int w = rd16(p + 8), h = rd16(p + 10), frames = rd16(p + 12), clips = rd16(p + 14), side = rd16(p + 16);
  int cw = rd16(p + 32), ch = rd16(p + 34), ox = rd16(p + 36), oy = rd16(p + 38);
  uint32_t rawLen = rd32(p + 20), zLen = rd32(p + 24);
  size_t head = HEAD + clips * 5 + frames * FRAME + 512, size = (size_t)cw * ch, bgLen = (size_t)side * side * 2;
  if (!w || !h || cw > SCR || ch > SCR || w + ox > cw || h + oy > ch || size > CANVAS_MAX || !frames || frames > room || clips != wantClips || (more && side) ||
      side == 1 || side > 233 || rawLen != size * frames + bgLen || zLen > len || head + zLen != len) return false;
  const uint8_t *clip = p + HEAD, *info = clip + clips * 5, *pal = info + frames * FRAME;
  for (int i = 0; i < clips; i++) if (!clip[i * 5 + 1] || clip[i * 5] + clip[i * 5 + 1] > frames || !rd16(clip + i * 5 + 2)) return false;
  for (int f = 0; f < frames; f++) if (info[f * FRAME] != 255 && info[f * FRAME] >= f) return false;

  dropExtra();
  if (!more) look.active = false;
  Sheet &sheet = more ? extra : (Sheet &)look;
  sheet.cw = cw; sheet.ch = ch;
  for (int i = 0; i < PET_CACHE; i++) { look.held[i] = -1; look.heldAt[i] = 0; }
  // 一邊解壓一邊一格一格收起來，不必先攤開整份
  auto *z = (tinfl_decompressor *)malloc(sizeof(tinfl_decompressor));   // 約 11 KB，放不進堆疊
  uint8_t *dict = (uint8_t *)ps_malloc(TINFL_LZ_DICT_SIZE), *small = side ? (uint8_t *)ps_malloc(bgLen) : nullptr;
  bool ok = z && dict && (!side || small);
  if (ok) {
    uint8_t *cur = look.open, *old = look.open + CANVAS_MAX;
    size_t in = 0, ofs = 0, used = more ? arenaBase : 0, fill = 0;
    int f = 0;
    tinfl_init(z);
    for (;;) {
      size_t n = zLen - in, m = TINFL_LZ_DICT_SIZE - ofs;
      tinfl_status st = tinfl_decompress(z, pal + 512 + in, &n, dict, dict + ofs, &m, TINFL_FLAG_PARSE_ZLIB_HEADER);
      in += n;
      for (const uint8_t *q = dict + ofs; m;) {
        size_t want = f < frames ? size : bgLen, k = min(m, want - fill);
        if (!k) { ok = false; break; }
        memcpy((f < frames ? cur : small) + fill, q, k);
        fill += k; q += k; m -= k; ofs = (ofs + k) & (TINFL_LZ_DICT_SIZE - 1);
        if (f < frames && fill == size) {
          ok = storeFrame(f0 + f, info[f * FRAME], cur, old, used);
          f++; fill = 0;
          breathe();
          if (!ok) break;
        }
      }
      if (!ok || st <= TINFL_STATUS_DONE) { ok = ok && st == TINFL_STATUS_DONE && f == frames && fill == bgLen; break; }
    }
    if (ok) Serial.printf("# %s frames %u KB\n", more ? "show" : "pet", (unsigned)(used / 1024));
    if (ok && !more) arenaBase = used;
  }
  free(z); free(dict);
  if (!ok) { free(small); return false; }

  sheet.w = w; sheet.h = h; sheet.ox = ox; sheet.oy = oy;
  sheet.axis = rd16(p + 28);
  sheet.reach = min<int>(rd16(p + 30), w);
  for (int i = 0; i < 256; i++) sheet.pal[i] = spread565(rd16(pal + i * 2));
  for (int i = 0; i < clips; i++) look.clip[c0 + i] = { (uint8_t)(f0 + clip[i * 5]), clip[i * 5 + 1], rd16(clip + i * 5 + 2), clip[i * 5 + 4] / 100.0f };
  for (int f = 0; f < frames; f++) {
    const uint8_t *q = info + f * FRAME;
    memcpy(look.gem[f0 + f], q + 1, 4);
    look.ms[f0 + f] = (q[5] & 127) * 10;
    look.cut[f0 + f] = q[5] >> 7;
    memcpy(look.track[f0 + f], q + 6, 4);
  }
  if (more) {
    starFrom = p[46] / 100.0f; starTo = p[47] / 100.0f;
    return extraReady = true;
  }
  look.frames = frames;
  look.below = 0;
  const uint8_t *calm = petFrame(clip[0]);
  for (; look.below < h / 2; look.below++) {
    const uint8_t *row = calm + (ch - 1 - oy - look.below) * cw + ox;
    int n = 0;
    for (int x = 0; x < w; x++) n += row[x] != PIX_NONE;
    if (n > w / 12) break;     // 垂下來的緞帶、水滴不算
  }
  // 外形：32 個方向各取最遠的一點
  float far[32];
  for (int i = 0; i < 32; i++) { far[i] = -1e9f; look.hullX[i] = look.hullY[i] = 0; }
  for (int y = 0; y < h; y += 2) {
    const uint8_t *row = calm + (ch - oy - h + y) * cw + ox;
    int a = 0, b = w - 1;
    while (a < w && !row[a]) a++;
    if (a == w) continue;
    while (!row[b]) b--;
    for (int x : {a, b}) for (int i = 0; i < 32; i++) {
      float X = x - w / 2, Y = y - h / 2, d = X * cosf(i * PI / 16) + Y * sinf(i * PI / 16);
      if (d > far[i]) { far[i] = d; look.hullX[i] = X / 2; look.hullY[i] = Y / 2; }
    }
  }
  look.pet = p[5];
  look.floating = p[6] & 1;
  memcpy(look.fx, p + 40, 6);
  look.solidBg = side == 0;
  look.solid = rd16(p + 18);
  if (side) expandBackground(small, side);
  free(small);
  look.active = true;
  return true;
}

// 從檔案載入目前的角色；沒有檔案（或讀不到）就用內建貝貝
void loadPack() {
  look.active = false;
  dropExtra();
  packGot = 0;
  if (!lookStorage || !packBuf) return;
  auto open = [](const char *name) {
    if (!LittleFS.exists(name)) return false;
    File f = LittleFS.open(name, "r");
    size_t n = f ? f.size() : 0;
    return n && n <= PACK_MAX && f.read(packBuf, n) == n && openPack(packBuf, n);
  };
  if (!open(PET_FILE)) return;
  open(EXTRA_FILE);
  Serial.printf("# look loaded (pet %d, %d frames)\n", look.pet, look.frames);
}

// 分段存檔：beginSave() 之後一直呼叫 saveSome()，寫完或失敗時 packStage 回到 PACK_IDLE，回傳成功與否
#define SAVE_STEP (32 * 1024)   // 一次寫多少，約 0.15 秒
File packFile;
size_t packSaved = 0;
uint32_t packDoneId = 0;        // 最後收完的那一份，和它的結果（網頁沒收到回覆時會再問一次）
long packDoneNext = 0;

bool beginSave() {
  if (!lookStorage) return false;
  packFile = LittleFS.open("/incoming.bin", "w");
  packSaved = 0;
  if (!packFile) return false;
  packStage = PACK_SAVE;
  return true;
}

bool saveSome() {
  size_t want = min<size_t>(SAVE_STEP, packTotal - packSaved);
  bool ok = packFile.write(packBuf + packSaved, want) == want;
  packSaved += want;
  if (ok && packSaved < packTotal) return true;
  packFile.close();
  packStage = PACK_IDLE;
  if (!ok) return false;
  if (isExtra(packBuf)) return LittleFS.rename("/incoming.bin", EXTRA_FILE);
  if (LittleFS.exists(EXTRA_FILE)) LittleFS.remove(EXTRA_FILE);      // 那是上一套造型的
  return LittleFS.rename("/incoming.bin", PET_FILE);
}

void onLookChanged();   // 換了角色之後的反應，在主程式
void onShowReady();
void resetPet(uint32_t now);

// "show":1 告訴網頁這塊螢幕收得下加長動作
void sendLookAck(uint32_t id, long next) {
  char response[96];
  snprintf(response, sizeof(response), "{\"evt\":\"lookAck\",\"id\":%lu,\"next\":%ld,\"show\":1}", (unsigned long)id, next);
  ws.sendTXT(response);     // Wi-Fi：經感測器板轉告網頁
  Serial.println(response); // USB：網頁從序列埠讀這一行
}

// 收完之後分幾輪做完（loop 每輪呼叫一次），中間照常收感測器資料。
// 解壓加存檔一口氣做要 5 秒多，感測器板 5 秒等不到回應就會斷線。
// 先確認解得開再存檔。失敗時換回原本的角色；加長動作失敗時，角色照常使用
void finishPack() {
  if (packStage == PACK_IDLE) return;
  const bool more = packTotal > 4 && isExtra(packBuf);
  bool ok;
  packAt = millis();
  if (packStage == PACK_OPEN) {
    ok = openPack(packBuf, packTotal);
    if (ok && !more) onLookChanged();             // 新角色馬上登場，存檔在後面慢慢做
    ok = ok && beginSave();
  } else ok = saveSome();
  packAt = millis();
  if (ok && packStage == PACK_SAVE) return;
  packStage = PACK_IDLE;
  if (!ok && !more) { loadPack(); resetPet(millis()); }
  else if (!ok) dropExtra();
  else if (more) onShowReady();
  packDoneNext = ok ? (long)packTotal : -1;
  sendLookAck(packDoneId, packDoneNext);
}

void loadLook() {
  look.pix = (uint8_t *)ps_malloc(PET_ARENA);
  if (!look.pix) look.pix = (uint8_t *)ps_malloc(PET_ARENA = 4600000);   // 不夠大時，至少原本的動作放得下
  look.bg = (uint16_t *)ps_malloc(SCR * SCR * 2);
  look.open = (uint8_t *)ps_malloc(CANVAS_MAX * PET_CACHE);
  packBuf = (uint8_t *)ps_malloc(PACK_MAX);
  if (!look.pix || !look.bg || !look.open || !packBuf) Serial.println("# PSRAM 不足，無法顯示同步的角色");
  // 角色檔放在專用的分區（partitions.csv 的 pets，4 MB），第一次使用時才格式化，不影響原本的檔案區
  lookStorage = LittleFS.begin(true, "/littlefs", 5, "pets");
  if (!lookStorage) { Serial.println("# 找不到 pets 分區：請用這個資料夾裡的 partitions.csv 重新上傳"); return; }
  if (LittleFS.exists("/incoming.bin")) LittleFS.remove("/incoming.bin");
  loadPack();
}

// base64 解碼到 out，回傳位元組數；格式錯誤回傳 -1
int decode64(const char *s, uint8_t *out, size_t room) {
  uint32_t v = 0;
  int bits = 0;
  size_t n = 0;
  for (; *s && *s != '"' && *s != '='; s++) {
    char c = *s;
    int d = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' ? 62 : c == '/' ? 63 : -1;
    if (d < 0) return -1;
    v = (v << 6) | d;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (n >= room) return -1;
      out[n++] = v >> bits;
    }
  }
  return *s ? (int)n : -1;
}

// 每收一塊就回 {"evt":"lookAck","id":N,"next":已收到的位元組數}；不能接收時 next = -1
void receiveLook(const char *msg) {
  const char *idKey = strstr(msg, "\"id\":");
  if (!idKey) return;
  uint32_t id = strtoul(idKey + 5, nullptr, 10);
  long next = -1;
  if (packStage != PACK_IDLE) return;             // 上一份還在存：先不回，存完會回覆；別的訊息網頁會再送一次
  if (packDoneId && id == packDoneId) {           // 存完的回覆剛好遇到斷線：再回一次
    next = packDoneNext;
  } else if (strstr(msg, "\"reset\":true")) {            // 恢復預設貝貝：重開機後也維持
    bool gone = !lookStorage || !LittleFS.exists(PET_FILE) || LittleFS.remove(PET_FILE);
    if (gone) {
      look.active = false;
      dropExtra();
      if (LittleFS.exists(EXTRA_FILE)) LittleFS.remove(EXTRA_FILE);
      packId = 0;
      next = 0;
      onLookChanged();
    }
  } else {
    const char *offKey = strstr(msg, "\"offset\":"), *totalKey = strstr(msg, "\"total\":"), *data = strstr(msg, "\"b64\":\"");
    if (offKey && totalKey && data && packBuf) {
      size_t offset = strtoul(offKey + 9, nullptr, 10);
      if (!offset) { packId = id; packGot = 0; packTotal = strtoul(totalKey + 8, nullptr, 10); }
      if (packId == id && offset == packGot && packTotal && packTotal <= PACK_MAX) {
        int n = decode64(data + 7, packBuf + packGot, packTotal - packGot);
        const char *lenKey = strstr(msg, "\"n\":");   // 這一塊該有幾個位元組；途中掉了字就不收，網頁會重送同一塊
        if (n > 0 && (!lenKey || strtoul(lenKey + 4, nullptr, 10) == (unsigned long)n)) {
          packGot += n;
          packAt = millis();
          next = packGot;
          if (packGot == packTotal) {             // 收完了：finishPack() 做完再回覆
            packId = 0;
            packDoneId = id;
            packStage = PACK_OPEN;
            return;
          }
        }
      }
    }
  }
  sendLookAck(id, next);
}
