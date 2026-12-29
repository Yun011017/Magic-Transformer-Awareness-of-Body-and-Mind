#pragma once
// ============================
// 健康紀錄：每 10 分鐘一格，存在角色用的檔案區（/health.bin），關機也留著
// 網頁來要的時候整段給它（web/js/health_log.js、health_page.js），畫面在 health_view.h。
//
// 這塊板子沒有時鐘，時間由網頁對（{"cmd":"clock"}；感測器板也會記住，螢幕重開時再告訴它）。
// 對時之前先接著上一筆的時間往下算，標成「推估」；對時之後，這次開機記的會移到正確的時間。
//
// 網頁 → 螢幕：{"cmd":"clock","now":當地時間秒數,"wear":每天配戴目標分鐘,"breath":每天深呼吸目標}
//              {"cmd":"health","from":從哪一格開始}、{"cmd":"health","clear":true}
// 螢幕 → 網頁：{"evt":"health","n":總格數,"next":下一段從哪一格開始（0 = 沒有了）,"rec":[[…],…]}
// ============================
#include <LittleFS.h>

constexpr uint32_t HL_SLOT = 600;        // 一格幾秒
constexpr uint32_t HL_DAY = 144;         // 一天幾格
constexpr int HL_MAX = 4096;             // 每天戴 2 小時約可存 11 個月；滿了丟掉最舊的
constexpr int HL_DROP = 512;
constexpr int HL_CHUNK = 28;             // 一則訊息幾格（感測器板一則最多 2048 字）
constexpr uint32_t HL_OLD = 2600000;     // 比這早（2019 年）代表那時候還沒對過時
const char *HL_FILE = "/health.bin";

struct HlSlot {
  uint32_t t;                            // 當地時間從 1970 年起算的第幾個 10 分鐘
  uint8_t worn, lv[3];                   // 配戴、平穩、有變化、變化明顯：單位 10 秒，最多 60
  uint8_t lo, avg, hi, calm;             // 心率：最低、平均、最高、平穩時的平均；0 = 沒有
  uint8_t breath;                        // 做完幾次深呼吸
  uint8_t est;                           // 1 = 時間是推估的
  uint8_t pad[2];
};
static_assert(sizeof(HlSlot) == 16, "HlSlot");

// 一段時間加起來
struct HlSum {
  uint32_t worn = 0, lv[3] = {0, 0, 0}, sum = 0, n = 0;
  uint8_t lo = 0, hi = 0;
  uint16_t breath = 0;
  int avg() const { return n ? (sum + n / 2) / n : 0; }
  int minutes() const { return (worn + 3) / 6; }
  void add(const HlSlot &r) {
    worn += r.worn;
    for (int i = 0; i < 3; i++) lv[i] += r.lv[i];
    breath += r.breath;
    if (!r.avg) return;
    sum += r.avg * r.worn;
    n += r.worn;
    lo = lo ? min(lo, r.lo) : r.lo;
    hi = max(hi, r.hi);
  }
};

struct HealthLog {
  HlSlot *s = nullptr;
  int n = 0;
  uint32_t sec = 0;                      // 現在的當地時間（秒）；clock 為 false 時是推估的
  bool clock = false;
  uint16_t goalWear = 30;                // 每天目標：配戴幾分鐘、深呼吸幾次
  uint8_t goalBreath = 2;

  // ---------- 存檔 ----------
  void begin(bool storage) {
    if (!s) s = (HlSlot *)ps_malloc(HL_MAX * sizeof(HlSlot));
    n = 0;
    ok = s && storage;
    if (ok && LittleFS.exists(HL_FILE)) {
      File f = LittleFS.open(HL_FILE, "r");
      size_t want = min<size_t>(f ? f.size() : 0, HL_MAX * sizeof(HlSlot));
      if (want) n = f.read((uint8_t *)s, want) / sizeof(HlSlot);
      f.close();
      for (int i = 1; i < n; i++) if (s[i].t <= s[i - 1].t || s[i].worn > 60) { n = i; break; }   // 壞掉的部分不要
    }
    boot = n;
    from = -1;
    sec = n ? (s[n - 1].t + 1) * HL_SLOT : 0;
    clock = false;
    cur = Acc();
  }

  void save(int first) {
    from = -1;
    if (!ok) return;
    bool part = first > 0 && LittleFS.exists(HL_FILE);
    File f = LittleFS.open(HL_FILE, part ? "r+" : "w");
    if (!f) return;
    if (part && f.size() < first * sizeof(HlSlot)) {   // 檔案比預期短（之前沒寫完）：整份重寫
      f.close();
      f = LittleFS.open(HL_FILE, "w");
      part = false;
    }
    if (!part) first = 0;
    f.seek(first * sizeof(HlSlot));
    f.write((const uint8_t *)(s + first), (n - first) * sizeof(HlSlot));
    f.close();
  }

  void clear() {
    n = boot = 0;
    from = -1;
    cur = Acc();
    if (ok && LittleFS.exists(HL_FILE)) LittleFS.remove(HL_FILE);
  }

  // ---------- 時間 ----------
  void setClock(uint32_t local) {
    if (local < HL_OLD * HL_SLOT) return;
    if (!clock) {
      int32_t d = (int32_t)(local / HL_SLOT) - (int32_t)(sec / HL_SLOT);
      int first = boot;
      while (first > 0 && s[first - 1].t < HL_OLD) first--;      // 第一次對時之前記的，一起移過來
      for (int i = first; i < n; i++) {
        uint32_t t = s[i].t + d;
        s[i].t = i && (int32_t)t <= (int32_t)s[i - 1].t ? s[i - 1].t + 1 : t;
        if (i >= boot) s[i].est = 0;
      }
      if (n > first) { if (cur.on) cur.t = s[n - 1].t; save(first); }
      clock = true;
    }
    sec = local;
  }

  // ---------- 記錄 ----------
  // 每圈呼叫。lv：-1 = 還沒有基準；breathMark：每做完一次深呼吸就會變的數字；busy：正在收角色素材，先不存檔
  void tick(uint32_t now, bool worn, float bpm, int lv, uint32_t breathMark, bool busy) {
    if (!s) return;
    if (!at) { at = now; mark = breathMark; }
    while (now - at >= 1000) {
      at += 1000;
      sec++;
      if (worn) sample(bpm, lv);
    }
    if (breathMark != mark) {
      mark = breathMark;
      open();
      if (s[n - 1].breath < 255) s[n - 1].breath++;
      touch();
    }
    if (from >= 0 && !busy && now - savedAt > (worn ? 120000u : 5000u)) {
      savedAt = now;
      if (cur.on) flush();
      save(from);
    }
  }

  // 第 a 天到第 b 天（不含）加起來
  static HlSum range(const HlSlot *s, int n, uint32_t a, uint32_t b) {
    HlSum r;
    for (int i = n - 1; i >= 0 && s[i].t >= a * HL_DAY; i--) if (s[i].t < b * HL_DAY) r.add(s[i]);
    return r;
  }

  // 從第 first 格開始的一段，寫成網頁看的 JSON
  void chunk(uint32_t first, char *out, size_t size) {
    if (cur.on) flush();
    int i = 0;
    while (i < n && s[i].t < first) i++;
    int end = min(n, i + HL_CHUNK);
    size_t k = snprintf(out, size, "{\"evt\":\"health\",\"n\":%d,\"next\":%lu,\"rec\":[", n, end < n ? (unsigned long)s[end].t : 0ul);
    for (int j = i; j < end; j++) {
      const HlSlot &r = s[j];
      k += snprintf(out + k, size - k, "%s[%lu,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]", j > i ? "," : "", (unsigned long)r.t,
                    r.worn, r.lv[0], r.lv[1], r.lv[2], r.lo, r.avg, r.hi, r.calm, r.breath, r.est);
    }
    snprintf(out + k, size - k, "]}");
  }

 private:
  struct Acc { bool on = false; uint32_t t = 0, sec = 0, lv[3] = {0, 0, 0}, n = 0, calmN = 0; float sum = 0, calm = 0, lo = 0, hi = 0; };
  Acc cur;
  bool ok = false;
  int boot = 0, from = -1;               // 這次開機的第一格；從第幾格起還沒存檔（-1 = 都存了）
  uint32_t at = 0, savedAt = 0, mark = 0;

  void touch() { if (from < 0 || from > n - 1) from = n - 1; }

  // 現在這一格；沒有就開一格新的。時間被往回調時，繼續記在最後一格
  void open() {
    uint32_t t = sec / HL_SLOT;
    if (n && s[n - 1].t >= t) return;
    if (cur.on) { flush(); touch(); cur.on = false; }
    if (n >= HL_MAX) {
      memmove(s, s + HL_DROP, (n - HL_DROP) * sizeof(HlSlot));
      n -= HL_DROP;
      boot = max(0, boot - HL_DROP);
      save(0);
    }
    s[n] = HlSlot{};
    s[n].t = t;
    s[n].est = !clock;
    n++;
  }

  void sample(float bpm, int lv) {
    if (!cur.on || cur.t != sec / HL_SLOT) {
      open();
      resume();
    }
    cur.sec++;
    if (lv >= 0) cur.lv[min(lv, 2)]++;
    if (bpm >= 35 && bpm <= 220) {
      cur.sum += bpm; cur.n++;
      cur.lo = cur.lo > 0 ? min(cur.lo, bpm) : bpm;
      cur.hi = max(cur.hi, bpm);
      if (lv == 0) { cur.calm += bpm; cur.calmN++; }
    }
    if (cur.sec % 10 == 0) { flush(); touch(); }
  }

  // 接著最後一格繼續算（重開機、手指拿開又放回來）
  void resume() {
    const HlSlot &r = s[n - 1];
    cur = Acc();
    cur.on = true;
    cur.t = sec / HL_SLOT;
    cur.sec = r.worn * 10;
    for (int i = 0; i < 3; i++) cur.lv[i] = r.lv[i] * 10;
    cur.lo = r.lo; cur.hi = r.hi;
    if (r.avg) { cur.n = cur.sec; cur.sum = (float)r.avg * cur.n; }
    if (r.calm) { cur.calmN = cur.lv[0]; cur.calm = (float)r.calm * cur.calmN; }
  }

  void flush() {
    HlSlot &r = s[n - 1];
    r.worn = min<uint32_t>(60, (cur.sec + 5) / 10);
    for (int i = 0; i < 3; i++) r.lv[i] = min<uint32_t>(60, (cur.lv[i] + 5) / 10);
    r.lo = cur.lo + 0.5f; r.hi = cur.hi + 0.5f;
    r.avg = cur.n ? cur.sum / cur.n + 0.5f : 0;
    r.calm = cur.calmN ? cur.calm / cur.calmN + 0.5f : 0;
  }
};
HealthLog hl;

uint32_t hlNum(const char *j, const char *key, uint32_t def) {
  const char *p = strstr(j, key);
  return p ? strtoul(p + strlen(key), nullptr, 10) : def;
}
