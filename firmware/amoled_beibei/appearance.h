#pragma once
// ============================
// 網頁同步過來的角色（背景＋去背動畫格）：接收、存檔、解壓縮
// 格式由 web/js/screen_appearance.js 產生，欄位要兩邊一致：
//   0  "PETA"、版本 1、角色編號、旗標（1 = 浮空角色）、保留
//   8  寬、高、格數、動作數、背景邊長（0 = 純色）、純色（各 uint16）
//   20 解壓後長度、壓縮長度（各 uint32）
//   28 轉身的中心軸 x、臉到軸的距離（像素，uint16）
//   32 每個動作 5 位元組：第一格、格數、播放一趟的毫秒（uint16）、左右各轉幾度（弧度 × 100）
//      每一格 5 位元組：參考格（255 = 沒有）、兩顆水晶的 x/2、y/2（255 = 沒有）
//      調色盤 256 × RGB565，再來是 zlib 資料（每格 寬×高，最後是背景）
// ============================
#include <LittleFS.h>
#include <esp_partition.h>
#include <miniz.h>

enum PetClip { CLIP_CALM, CLIP_CLOSED, CLIP_DROWSY, CLIP_CURIOUS, CLIP_HAPPY, CLIP_COMFORT, CLIP_POKE, CLIP_COY, CLIP_COUNT };

constexpr size_t PACK_MAX = 430 * 1024;       // 檔案上限（檔案區要同時放得下新舊兩份）
constexpr size_t PET_ARENA = 5800000;         // 解壓後的動畫格上限，開機就保留，避免 PSRAM 變零碎
constexpr int PET_FRAMES = 96;
constexpr uint8_t PIX_NONE = 0, PIX_SAME = 255;
const char *PET_FILE = "/pet.bin";

struct PetLook {
  bool active = false;
  uint8_t pet = 0;
  bool floating = false;
  int w = 0, h = 0, frames = 0;
  int below = 0;                // 站好時腳底離畫格下緣幾個像素
  struct { uint8_t first, n; uint16_t ms; float yaw; } clip[CLIP_COUNT];
  uint8_t gem[PET_FRAMES][4];
  uint32_t pal[256];            // RGB565 展開成 0b00000gggggg00000rrrrr000000bbbbb，混色用
  int axis = 0, reach = 0;      // 轉身的中心軸，和臉到軸的距離
  bool solidBg = true;
  uint16_t solid = 0;
  uint8_t *pix = nullptr;       // frames × w × h，每個位元組是調色盤編號
  uint16_t *bg = nullptr;       // 466 × 466
};
PetLook look;

uint8_t *packBuf = nullptr;     // 接收中的檔案
uint32_t packId = 0;
size_t packGot = 0, packTotal = 0;
uint32_t packAt = 0;            // 最後收到一塊的時間（同步中不關螢幕）
bool lookStorage = false;

inline uint32_t spread565(uint16_t c) { return ((uint32_t)c | ((uint32_t)c << 16)) & 0x07E0F81F; }
inline uint16_t pack565(uint32_t s) { return (uint16_t)(s | (s >> 16)); }
inline uint16_t rd16(const uint8_t *p) { return p[0] | (p[1] << 8); }
inline uint32_t rd32(const uint8_t *p) { return rd16(p) | ((uint32_t)rd16(p + 2) << 16); }

bool inflateTo(const uint8_t *in, size_t inLen, uint8_t *out, size_t outLen) {
  auto *z = (tinfl_decompressor *)malloc(sizeof(tinfl_decompressor));   // 約 11 KB，放不進堆疊
  if (!z) return false;
  tinfl_init(z);
  size_t n = inLen, m = outLen;
  tinfl_status st = tinfl_decompress(z, in, &n, out, out, &m, TINFL_FLAG_PARSE_ZLIB_HEADER | TINFL_FLAG_USING_NON_WRAPPING_OUTPUT_BUF);
  free(z);
  return st == TINFL_STATUS_DONE && m == outLen;
}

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

// 檢查並解開整份檔案。格式不對時不動原本的角色；開始解壓後才失敗的話，由呼叫端重新載入舊檔
bool openPack(const uint8_t *p, size_t len) {
  if (!look.pix || !look.bg || len < 32 || memcmp(p, "PETA\1", 5)) return false;
  int w = rd16(p + 8), h = rd16(p + 10), frames = rd16(p + 12), clips = rd16(p + 14), side = rd16(p + 16);
  uint32_t rawLen = rd32(p + 20), zLen = rd32(p + 24);
  size_t head = 32 + clips * 5 + frames * 5 + 512, size = (size_t)w * h;
  if (!w || !h || w > SCR || h > SCR || !frames || frames > PET_FRAMES || clips != CLIP_COUNT || side == 1 || side > SCR ||
      rawLen > PET_ARENA || rawLen != size * frames + (size_t)side * side * 2 || zLen > len || head + zLen != len) return false;
  const uint8_t *clip = p + 32, *info = clip + clips * 5, *pal = info + frames * 5;
  for (int i = 0; i < clips; i++) if (!clip[i * 5 + 1] || clip[i * 5] + clip[i * 5 + 1] > frames || !rd16(clip + i * 5 + 2)) return false;
  for (int f = 0; f < frames; f++) if (info[f * 5] != 255 && info[f * 5] >= f) return false;

  look.active = false;
  if (!inflateTo(pal + 512, zLen, look.pix, rawLen)) return false;
  // 每一格補上「和參考格一樣」的地方
  for (int f = 0; f < frames; f++) {
    if (info[f * 5] == 255) continue;
    uint8_t *d = look.pix + f * size;
    const uint8_t *r = look.pix + info[f * 5] * size;
    for (size_t i = 0; i < size; i++) if (d[i] == PIX_SAME) d[i] = r[i];
  }
  look.below = 0;
  for (const uint8_t *q = look.pix + clip[0] * size; look.below < h / 2; look.below++) {
    const uint8_t *row = q + (h - 1 - look.below) * w;
    int n = 0;
    for (int x = 0; x < w; x++) n += row[x] != PIX_NONE;
    if (n > w / 12) break;     // 垂下來的緞帶、水滴不算
  }
  look.pet = p[5];
  look.floating = p[6] & 1;
  look.w = w; look.h = h; look.frames = frames;
  for (int i = 0; i < clips; i++) look.clip[i] = { clip[i * 5], clip[i * 5 + 1], rd16(clip + i * 5 + 2), clip[i * 5 + 4] / 100.0f };
  look.axis = rd16(p + 28);
  look.reach = min<int>(rd16(p + 30), w);
  for (int f = 0; f < frames; f++) memcpy(look.gem[f], info + f * 5 + 1, 4);
  for (int i = 0; i < 256; i++) look.pal[i] = spread565(rd16(pal + i * 2));
  look.solidBg = side == 0;
  look.solid = rd16(p + 18);
  if (side) expandBackground(look.pix + size * frames, side);
  look.active = true;
  return true;
}

// 從檔案載入目前的角色；沒有檔案（或讀不到）就用內建貝貝
void loadPack() {
  look.active = false;
  packGot = 0;
  if (!lookStorage || !packBuf || !LittleFS.exists(PET_FILE)) return;
  File f = LittleFS.open(PET_FILE, "r");
  size_t n = f ? f.size() : 0;
  if (n && n <= PACK_MAX && f.read(packBuf, n) == n && openPack(packBuf, n)) Serial.printf("# look loaded (pet %d, %d frames)\n", look.pet, look.frames);
}

bool savePack() {
  if (!lookStorage) return false;
  File f = LittleFS.open("/incoming.bin", "w");
  if (!f) return false;
  size_t n = f.write(packBuf, packTotal);
  f.close();
  return n == packTotal && LittleFS.rename("/incoming.bin", PET_FILE);
}

void loadLook() {
  look.pix = (uint8_t *)ps_malloc(PET_ARENA);
  look.bg = (uint16_t *)ps_malloc(SCR * SCR * 2);
  packBuf = (uint8_t *)ps_malloc(PACK_MAX);
  if (!look.pix || !look.bg || !packBuf) Serial.println("# PSRAM 不足，無法顯示同步的角色");
  lookStorage = LittleFS.begin(false);
  if (!lookStorage) {
    // 只初始化完全空白的檔案區，有資料就保留
    auto partition = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_SPIFFS, "spiffs");
    if (!partition) return;
    uint8_t block[512];
    for (size_t at = 0; at < partition->size; at += sizeof(block)) {
      if (esp_partition_read(partition, at, block, sizeof(block)) != ESP_OK) return;
      for (auto byte : block) if (byte != 0xff) return;
    }
    lookStorage = LittleFS.begin(true);
  }
  if (!lookStorage) return;
  // 1.2 版以前的靜態圖不再使用，清掉才有空間放新格式
  for (const char *old : {"/look.rgb", "/incoming.rgb", "/incoming.bin"}) if (LittleFS.exists(old)) LittleFS.remove(old);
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

void onLookChanged();   // 換了角色之後的反應，在主程式

// 每收一塊就回 {"evt":"lookAck","id":N,"next":已收到的位元組數}；不能接收時 next = -1
void receiveLook(const char *msg) {
  const char *idKey = strstr(msg, "\"id\":");
  if (!idKey) return;
  uint32_t id = strtoul(idKey + 5, nullptr, 10);
  long next = -1;
  if (strstr(msg, "\"reset\":true")) {            // 恢復預設貝貝：重開機後也維持
    bool gone = !lookStorage || !LittleFS.exists(PET_FILE) || LittleFS.remove(PET_FILE);
    if (gone) {
      look.active = false;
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
        if (n > 0) {
          packGot += n;
          packAt = millis();
          next = packGot;
          if (packGot == packTotal) {
            // 先確認解得開再存檔；任何一步失敗就換回原本的角色
            packId = 0;
            if (openPack(packBuf, packTotal) && savePack()) onLookChanged();
            else { next = -1; loadPack(); }
          }
        }
      }
    }
  }
  char response[96];
  snprintf(response, sizeof(response), "{\"evt\":\"lookAck\",\"id\":%lu,\"next\":%ld}", (unsigned long)id, next);
  ws.sendTXT(response);     // Wi-Fi：經感測器板轉告網頁
  Serial.println(response); // USB：網頁從序列埠讀這一行
}
