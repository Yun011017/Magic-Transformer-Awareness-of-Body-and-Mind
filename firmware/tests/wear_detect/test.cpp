// 在電腦上測試「手指套好、放好」的判斷，不需要板子：
//   g++ -std=c++17 -I firmware/magic_transformer firmware/tests/wear_detect/test.cpp -o wear_test && ./wear_test
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <vector>
#include "heart_rate.h"
#include "trace.h"
#include "wear_detect.h"

static int failed = 0;
void check(bool ok, const char* name) {
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok) failed++;
}
float noiseV() { return (rand() % 41 - 20) / 1000.0f; }   // ±20 mV 雜訊

struct Sim {
  WearDetector w;
  HeartRate hr;
  uint32_t t = 0;
  float v = 3.30f;
  int starts = 0;      // 進入「戴好」的次數
  uint32_t firstAt = 0;
  BeatFill fill;
  std::vector<uint32_t> felt;            // 加上補震之後，實際會震的時間
  std::vector<uint32_t> beats, buzzes;   // 重播時：所有脈衝、會跟著震的脈衝
  bool was = false, quiet = false;   // quiet：重播時不印
  float loBpm = 0, hiBpm = 0;
  int wornN = 0, shownN = 0;
  void step(float gsr) {
    w.onGsr(gsr + noiseV());
    w.update(t);
    if (w.worn() && !was) { if (!starts) firstAt = t; starts++; }
    was = w.worn();
    t += SAMPLE_INTERVAL_MS;
  }
  // GSR 以每秒 slope（V）變化；gap() 是下一個脈衝的間隔（ms），0 = 沒有脈衝
  void run(uint32_t ms, float slope, std::function<uint32_t()> gap) {
    uint32_t end = t + ms, next = t + 300;
    while (t < end) {
      if (t >= next) {
        uint32_t g = gap();
        if (g) { w.onBeat(t); next = t + g; } else next = end;
      }
      v += slope * SAMPLE_INTERVAL_MS / 1000.0f;
      step(v);
    }
  }
};

// 重播實機讀值，經過和韌體相同的 PulseFilter 與不應期
template <int nE, int nG>
void replayTrace(Sim& s, const Edge (&edges)[nE], const GsrPoint (&gsr)[nG]) {
  PulseFilter f;
  uint32_t lastBeat = 0;
  int e = 0, g = 0;
  for (uint32_t ms = 20000; ms < 298000; ms++) {
    while (e < nE && ms >= edges[e].t + edges[e].width) e++;
    bool high = e < nE && ms >= edges[e].t;
    if (f.sample(high) && ms - lastBeat >= BEAT_REFRACTORY_MS) { lastBeat = ms; s.w.onBeat(ms); s.hr.onBeat(ms); s.beats.push_back(ms); if (s.w.beatOk()) s.buzzes.push_back(ms); if (s.fill.onBeat(ms, s.w.beatOk(), s.w.worn() ? s.hr.steadyBpm(ms) : 0) && s.w.worn()) s.felt.push_back(ms); }
    if (ms % SAMPLE_INTERVAL_MS) continue;
    while (g < nG - 2 && ms / 1000.0f >= gsr[g + 1].t) g++;
    float k = (ms / 1000.0f - gsr[g].t) / (gsr[g + 1].t - gsr[g].t);
    if (k > 1) k = 1;
    s.t = ms;
    bool before = s.was;
    s.step((gsr[g].mv + k * (gsr[g + 1].mv - gsr[g].mv)) / 1000.0f * GSR_DIVIDER);
    s.hr.update(ms, s.w.gsrOn() ? HR_HOLD_WORN_MS : HR_HOLD_MS);
    float b = s.hr.bpm();
    if (s.fill.update(ms, s.w.worn() ? s.hr.steadyBpm(ms) : 0)) s.felt.push_back(ms);
    if (b > 0 && (b < s.loBpm || !s.loBpm)) s.loBpm = b;
    if (b > s.hiBpm) s.hiBpm = b;
    if (ms > 95000 && ms < 200000) { s.wornN++; s.shownN += b > 0; }
    if (ms % 10000 == 0 && !s.quiet) printf("INFO 實機讀值 %u 秒：心率 %.0f\n", ms / 1000, b);
    if (before != s.was && !s.quiet) printf("INFO 實機讀值 %.1f 秒：%s\n", ms / 1000.0f, s.was ? "戴好" : "離開");
  }
}

int main() {
  auto none = [] { return 0u; };
  auto heart = [] { return 800u + rand() % 121 - 60; };      // 約 75 BPM
  auto missing = [] { return (880u + rand() % 121 - 60) * (rand() % 10 < 4 ? 2 : 1); };   // 四成漏拍
  auto hum = [] { return 300u + rand() % 18; };              // 規律干擾，被 300 ms 不應期切開
  auto noise = [] { return 300u + rand() % 2000; };          // 不規律雜訊
  const float DRIFT = -0.00017f, WEAR = -0.005f;             // 沒戴的漂移、戴上後下降（V/s，實測）

  { Sim s; s.run(300000, DRIFT, none); check(s.starts == 0, "開機沒人戴：不觸發"); }
  { int n = 0; for (int i = 0; i < 100; i++) { Sim s; s.run(300000, DRIFT, noise); n += s.starts; }
    check(n == 0, "沒戴、PPG 亂跳 5 分鐘 ×100：不觸發"); }
  { Sim s; s.run(300000, DRIFT, heart); check(s.starts == 0, "只放 PPG 手指：不觸發"); }
  { int n = 0; for (int i = 0; i < 100; i++) { Sim s; s.run(60000, DRIFT, noise); for (int k = 0; k < 6; k++) { s.run(30000 + rand() % 40000, DRIFT, heart); s.run(8000, DRIFT, none); } n += s.starts; }
    check(n == 0, "PPG 手指一直放上又拿開、沒套指套 ×100：不觸發"); }
  { Sim s; s.run(5000, 0, none); s.run(60000, WEAR, none); check(s.starts == 0, "只套 GSR 指套：不觸發"); }
  { Sim s; s.run(5000, 0, none); s.run(60000, WEAR, hum); check(s.starts == 0, "套了指套、PPG 是規律干擾：不觸發"); }
  { Sim s; s.run(5000, 0, none); s.run(12000, WEAR, heart); check(s.w.worn(), "兩個都好：12 秒內觸發");
    s.run(120000, 0, heart); check(s.starts == 1, "持續戴著：只歡迎一次");
    s.run(8000, 0, none); s.run(10000, 0, heart); check(s.starts == 1, "漏 8 秒脈衝：不重新歡迎");
    s.run(15000, 0.008f, none); check(!s.w.worn(), "指套拿下、手指離開：15 秒內回到等待");
    s.run(15000, WEAR, heart); check(s.starts == 2, "重新戴上：再歡迎一次"); }
  { int slow = 0; for (int i = 0; i < 100; i++) { Sim s; s.run(5000, 0, none); s.run(20000, WEAR, missing); slow += !s.starts; }
    printf("INFO 四成漏拍：100 次中有 %d 次超過 20 秒才觸發\n", slow); check(slow <= 10, "四成漏拍也能觸發"); }
  { Sim s; s.run(30000, WEAR, heart); check(s.starts == 1, "開機時已經戴著：也能觸發"); }
  { int ok = 0; for (int i = 0; i < 100; i++) { Sim s; s.run(1500, 0, none); s.run(5000, -0.006f, heart); s.run(5000, 0, heart); ok += s.starts == 1; }
    printf("INFO 開機 1.5 秒後就戴：100 次有 %d 次在 10 秒內觸發\n", ok); check(ok >= 95, "開機 1.5 秒後就戴：也能觸發"); }
  { Sim s; replayTrace(s, TRACE_EDGES, TRACE_GSR); check(s.starts && s.firstAt > 70000 && s.firstAt < 100000, "實機讀值：70 秒開始戴，100 秒前觸發");
    check(s.loBpm > 58 && s.hiBpm < 76, "實機讀值：心率沒有怪數字");
    printf("INFO 實機讀值：顯示的心率 %.0f～%.0f，戴著時有數字的時間 %.0f%%\n", s.loBpm, s.hiBpm, 100.0f * s.shownN / s.wornN); }
  { Sim s; replayTrace(s, TRACE2_EDGES, TRACE2_GSR);
    printf("INFO 第二份實機讀值：顯示的心率 %.0f～%.0f\n", s.loBpm, s.hiBpm);
    check(s.starts, "第二份實機讀值：會觸發");
    check(s.hiBpm > 0 && s.loBpm > 58 && s.hiBpm < 95, "第二份實機讀值：剛戴上時不會顯示 132"); }
  { Sim s; replayTrace(s, TRACE3_EDGES, TRACE3_GSR);
    printf("INFO 第三份實機讀值：觸發 %d 次，第一次 %.1f 秒，心率 %.0f～%.0f\n", s.starts, s.firstAt / 1000.0f, s.loBpm, s.hiBpm);
    check(s.starts == 1 && s.firstAt < 95000, "第三份實機讀值：只觸發一次，之後的雜訊不會再觸發"); }
  { Sim s; replayTrace(s, TRACE4_EDGES, TRACE4_GSR);
    check(!s.w.gsrOn(), "碰到感測器後放開：GSR 會回到沒戴"); }
  { Sim s; replayTrace(s, TRACE5_EDGES, TRACE5_GSR);
    printf("INFO 第五份實機讀值：觸發 %d 次，第一次 %.1f 秒，心率 %.0f～%.0f\n", s.starts, s.firstAt / 1000.0f, s.loBpm, s.hiBpm);
    check(s.starts == 1 && s.firstAt > 225000 && s.firstAt < 260000, "第五份實機讀值：指套變化小也會觸發"); }
  { Sim s; replayTrace(s, TRACE6_EDGES, TRACE6_GSR);
    printf("INFO 第六份實機讀值：觸發 %d 次，第一次 %.1f 秒\n", s.starts, s.firstAt / 1000.0f);
    check(s.starts == 0, "第六份實機讀值：拿下指套時不會觸發");
    auto count = [](const std::vector<uint32_t>& v, uint32_t a, uint32_t b) { int n = 0; for (uint32_t t : v) n += t >= a && t < b; return n; };
    int wornAll = count(s.beats, 22000, 94000), wornBuzz = count(s.buzzes, 22000, 94000);
    int offAll = count(s.beats, 94000, 166000), offBuzz = count(s.buzzes, 94000, 166000);
    printf("INFO 第六份實機讀值：戴著時 %d 下震 %d 下，拿下後 %d 下震 %d 下\n", wornAll, wornBuzz, offAll, offBuzz);
    check(wornBuzz >= wornAll - 2 && offBuzz * 3 < offAll, "第六份實機讀值：心跳都會震，拿下後的亂跳大多不震"); }
  { Sim s; replayTrace(s, TRACE7_EDGES, TRACE7_GSR);
    printf("INFO 第七份實機讀值：觸發 %d 次，第一次 %.1f 秒\n", s.starts, s.firstAt / 1000.0f);
    check(s.starts == 1 && s.firstAt > 160000 && s.firstAt < 205000, "第七份實機讀值：指套慢慢下降也會觸發"); }
  { Sim s; replayTrace(s, TRACE8_EDGES, TRACE8_GSR); int n = 0; for (uint32_t t : s.buzzes) n += t > 34100;
    printf("INFO 第八份實機讀值：拿下時會多震 %d 下\n", n); check(n <= 1, "第八份實機讀值：拿下時不會一直震"); }
  // 剛通電：指套電壓從 0.54 V 升上來，時間常數 13 秒（2026-12-28 23:22 實測）；u 是穩定後的電壓
  auto cold = [](Sim& s, uint32_t ms, float u, std::function<uint32_t()> gap) {
    uint32_t end = s.t + ms, next = s.t + 300;
    if (!s.t) s.v = 0.54f;
    while (s.t < end) {
      if (s.t >= next) { uint32_t g = gap(); if (g) { s.w.onBeat(s.t); next = s.t + g; } else next = end; }
      s.v += (u - s.v) * SAMPLE_INTERVAL_MS / 13000.0f;
      s.step(s.v);
    }
  };
  { int ok = 0, off = 0; uint32_t slowest = 0;
    for (int i = 0; i < 100; i++) { Sim s; cold(s, 3000, 3.245f, none); cold(s, 30000, 3.20f, heart); ok += s.starts == 1; if (s.firstAt > slowest) slowest = s.firstAt;
      cold(s, 90000, 3.20f, heart); ok += s.starts == 1 && s.w.worn(); cold(s, 60000, 3.245f, none); off += !s.w.worn(); }
    printf("INFO 剛通電 3 秒後戴 ×100：最慢 %.1f 秒觸發，之後持續戴著或拿下正確 %d、%d\n", slowest / 1000.0f, ok, off);
    check(ok == 200 && off == 100 && slowest < 20000, "剛通電就戴：會觸發，只歡迎一次，拿下後回到等待"); }
  { Sim s; cold(s, 30000, 3.20f, heart); check(s.starts == 1, "通電時已經戴著：會觸發"); }
  { int n = 0; for (int i = 0; i < 1000; i++) { Sim s; cold(s, 75000, 3.245f, noise); n += s.starts > 0; }
    printf("INFO 剛通電、PPG 亂跳 75 秒 ×1000：觸發 %d 次\n", n); check(n <= 2, "剛通電、PPG 亂跳：幾乎不觸發"); }
  { int n = 0; for (int i = 0; i < 100; i++) { Sim s; cold(s, 100000, 3.245f, none); cold(s, 120000, 3.245f, heart); n += s.starts; }
    check(n == 0, "穩定之後只放手指：不觸發"); }
  // 用電池：5 V 高約 4%，沒戴 3.36 V、戴著 3.30 V
  { int ok = 0, usb = 0, off = 0; uint32_t slowest = 0;
    for (int i = 0; i < 100; i++) { Sim s; s.w.setBattery(true); cold(s, 100000, 3.30f, noise); int early = s.starts; cold(s, 40000, 3.30f, heart);
      ok += s.starts == 1; if (!early && s.firstAt > slowest) slowest = s.firstAt; cold(s, 120000, 3.30f, heart); ok += s.starts == 1 && s.w.worn();
      cold(s, 60000, 3.36f, none); off += !s.w.worn();
      Sim u; cold(u, 100000, 3.30f, noise); cold(u, 40000, 3.30f, heart); usb += u.starts > 0; }
    printf("INFO 電池、第一分鐘脈搏很亂 ×100：觸發並持續 %d、拿下正確 %d，最慢 %.1f 秒（沒設定電池時觸發 %d 次）\n", ok, off, slowest / 1000.0f, usb);
    check(ok >= 196 && off == 100, "電池、第一分鐘就戴著但脈搏很亂：之後還是會觸發"); }
  { int n = 0; for (int i = 0; i < 300; i++) { Sim s; s.w.setBattery(true); cold(s, 300000, 3.36f, noise); n += s.starts > 0; }
    printf("INFO 電池、沒戴、PPG 亂跳 5 分鐘 ×300：觸發 %d 次\n", n); check(n <= 3, "電池、沒戴、PPG 亂跳：幾乎不觸發"); }
  { int n = 0; for (int i = 0; i < 100; i++) { Sim s; s.w.setBattery(true); cold(s, 100000, 3.36f, none); cold(s, 40000, 3.30f, heart); cold(s, 60000, 3.36f, none);
      int a = s.starts; cold(s, 60000, 3.36f, heart); n += a == 1 && s.starts == 1; }
    check(n == 100, "電池、戴過又拿下：之後只放手指不觸發"); }
  { int ok[3] = {0}; int at[3] = {20000, 45000, 58000};   // 通電後過一陣子才戴
    for (int k = 0; k < 3; k++) for (int i = 0; i < 50; i++) { Sim s; cold(s, at[k], 3.245f, none); cold(s, 20000, 3.20f, heart); ok[k] += s.starts == 1; }
    printf("INFO 通電 20、45、58 秒後戴 ×50：20 秒內觸發 %d、%d、%d 次\n", ok[0], ok[1], ok[2]);
    check(ok[0] >= 48 && ok[1] >= 48 && ok[2] >= 45, "通電後 20～58 秒才戴：也會觸發"); }
  { Sim s; replayTrace(s, TRACE10_EDGES, TRACE10_GSR);
    printf("INFO 第十份實機讀值：觸發 %d 次，第一次 %.1f 秒，心率 %.0f～%.0f\n", s.starts, s.firstAt / 1000.0f, s.loBpm, s.hiBpm);
    int real = 0, shortGap = 0; for (uint32_t t : s.buzzes) real += t > s.firstAt && t < 160000;
    int felt = 0; for (size_t i = 0; i < s.felt.size(); i++) { felt += s.felt[i] < 160000; if (i && s.felt[i] - s.felt[i - 1] < 300) shortGap++; }
    printf("INFO 第十份實機讀值：真的脈衝震 %d 下，加上補震 %d 下，太近的 %d 次\n", real, felt, shortGap);
    check(felt > real && shortGap == 0, "第十份實機讀值：漏拍會補震，不會連震");
    check(s.starts == 1 && s.firstAt < 40000 && s.loBpm > 65 && s.hiBpm < 90, "第十份實機讀值：開機後沒看到指套下降也會觸發"); }
  { int ok = 0; for (int i = 0; i < 100; i++) { Sim s; uint32_t next = 300; float v = 0.54f;   // 主迴圈很慢，每 200 ms 才取樣一次
      while (s.t < 40000) { if (s.t >= next) { s.w.onBeat(next); next += heart(); }
        v += (3.20f - v) * 200 / 13000.0f; s.w.onGsr(v + noiseV(), 200); s.w.update(s.t); s.t += 200; }
      ok += s.w.worn(); }
    check(ok >= 98, "主迴圈變慢 10 倍：40 秒內還是會觸發"); }
  { Sim s; s.w.restore(false, true, false, 3.110f, 3.110f, 3.248f, 0, 20000); replayTrace(s, TRACE11_EDGES, TRACE11_GSR);
    printf("INFO 第十一份實機讀值：觸發 %d 次\n", s.starts); check(s.starts == 0, "第十一份實機讀值：手指拿開時不會誤觸發"); }
  { Sim s; s.was = true; s.w.restore(true, true, true, 3.153f, 3.153f, 3.243f, 0, 20000); s.hr.restore(75, 20000);
    replayTrace(s, TRACE12_EDGES, TRACE12_GSR);
    int before = 0, after = 0, old = 0; for (uint32_t t : s.felt) (t < 60000 ? before : after) += t < 60000 || t > 89000;
    for (uint32_t t : s.buzzes) old += t > 89000;
    printf("INFO 第十二份實機讀值：戴著 40 秒震 %d 下，拿開後震 %d 下（只擋短脈衝的話 %d 下），重新觸發 %d 次\n", before, after, old, s.starts);
    check(before > 30 && after == 0 && s.starts == 0, "第十二份實機讀值：手指拿開後不會亂震"); }
  { int n = 0;   // 脈衝時間是每 20 ms 讀一次得到的，前後各差一點都要擋得住
    static Edge e[sizeof(TRACE13_EDGES) / sizeof(Edge)];
    for (int i = 0; i < 100; i++) {
      for (size_t k = 0; k < sizeof(e) / sizeof(Edge); k++) { e[k] = TRACE13_EDGES[k]; e[k].t += rand() % 41 - 20; }
      Sim s; s.quiet = true; s.w.restore(false, true, false, 3.131f, 3.131f, 3.243f, 0, 20000); replayTrace(s, e, TRACE13_GSR); n += s.starts; }
    printf("INFO 第十三份實機讀值 ×100：觸發 %d 次\n", n); check(n == 0, "第十三份實機讀值：拿下指套時不會誤觸發"); }
  { BeatFill f; int real = 0, felt = 0, tooClose = 0; uint32_t last = 0, next = 1000;   // 78 BPM，兩成漏拍，60 秒
    for (uint32_t t = 0; t < 61000; t += 20) { bool b = false;
      if (t >= next) { next += 770 + rand() % 101 - 50; if (rand() % 5) { b = f.onBeat(t, true, 78); real++; } }
      if (f.update(t, 78)) b = true;
      if (b) { felt++; if (last && t - last < 400) tooClose++; last = t; } }
    printf("INFO 兩成漏拍：60 秒約 78 下，量到 %d 下，震 %d 下\n", real, felt);
    check(felt >= 75 && felt <= 81 && !tooClose, "漏拍補震：次數接近真的心跳，不會連震");
    int extra = 0; BeatFill g; g.onBeat(0, true, 78); g.onBeat(770, true, 78); for (uint32_t t = 20; t < 20000; t += 20) extra += g.update(t, 78);
    check(extra == BEAT_FILL_MAX, "脈衝消失：最多補兩下就停");
    g.onBeat(30000, false, 78); extra = 0; for (uint32_t t = 30020; t < 40000; t += 20) extra += g.update(t, 78);
    check(extra == 0, "手在動、亂跳：不補震"); }
  { Sim s; s.w.powerOn(); cold(s, 2500, 3.245f, none); float age = s.w.coldAge();   // 通電 2.5 秒就當機
    Sim r; r.t = s.t; r.v = s.v; r.w.restore(false, false, false, s.w.gsrSlow(), s.w.gsrRef(), s.w.gsrBase(), age, r.t);
    int left = r.w.settleSeconds(); cold(r, 60000, 3.245f, none); bool still = r.w.cold(); cold(r, 20000, 3.245f, none);
    check(age > 0 && left > 70 && still && !r.w.cold(), "通電後幾秒內就重設：還是會等滿暖機時間"); }
  // 脈衝常黏在一起，第一分鐘湊不到連續規律的間隔；之後不用拿下來也要能觸發
  auto sticky = [] { static int k = 0; k++; return (k % 4 == 0 ? 3u : 1u) * (780u + rand() % 81 - 40) + (k % 7 == 0 ? 400u : 0u); };
  { int ok = 0; uint32_t slowest = 0; for (int i = 0; i < 100; i++) { Sim s; cold(s, 120000, 3.20f, sticky); ok += s.starts == 1; if (s.firstAt > slowest) slowest = s.firstAt; }
    printf("INFO 通電時就戴著、脈衝不規律 ×100：觸發 %d 次，最慢 %.0f 秒\n", ok, slowest / 1000.0f); check(ok >= 98, "第一分鐘沒觸發：穩定後不用拿下來也會觸發"); }
  { int ok = 0, off = 0; for (int i = 0; i < 100; i++) { Sim s; s.v = 3.20f; s.w.restore(false, false, false, 2.888f, 2.888f, 100, 0, 0);
      s.run(30000, 0, heart); ok += s.starts == 1; s.run(2000, 0.0225f, none); s.run(10000, 0, none); off += !s.w.gsrOn(); }
    printf("INFO 戴著時重設 ×100：觸發 %d 次，拿下後回到沒戴 %d 次\n", ok, off); check(ok >= 98 && off >= 98, "戴著時重設、電壓紀錄不對：也會觸發"); }
  { Sim s; cold(s, 20000, 3.245f, none); float v = s.v; float age = s.w.coldAge(); Sim r; r.t = s.t; r.v = v;
    r.w.restore(false, false, false, s.w.gsrSlow(), s.w.gsrRef(), s.w.gsrBase(), age, r.t); cold(r, 20000, 3.20f, heart);
    check(age > 15 && r.starts == 1 && r.w.settleSeconds() > 20, "通電後第一分鐘內重設：接著等，也會觸發"); }
  // 心率：f 產生間隔，跑 60 秒，回傳前 20 秒之後的最大誤差與顯示比例
  auto rate = [](float truth, std::function<uint32_t()> gap, float& worst, float& shown) {
    HeartRate h; worst = 0; int n = 0, on = 0;
    uint32_t next = 300;
    for (uint32_t t = 0; t < 60000; t += 20) {
      if (t >= next) { h.onBeat(t); next = t + gap(); }
      h.update(t, HR_HOLD_WORN_MS);
      if (t < 20000) continue;
      n++;
      if (h.bpm() > 0) { on++; float e = fabsf(h.bpm() - truth); if (e > worst) worst = e; }
    }
    shown = 100.0f * on / n;
  };
  float worst, shown;
  rate(75, heart, worst, shown); printf("INFO 75 BPM：誤差最多 %.1f，顯示 %.0f%%\n", worst, shown); check(worst < 4 && shown == 100, "穩定心跳：數字正確");
  { float w = 0, s = 100; for (int i = 0; i < 100; i++) { rate(68.2f, missing, worst, shown); if (worst > w) w = worst; if (shown < s) s = shown; }
    printf("INFO 68 BPM 四成漏拍 ×100：誤差最多 %.1f，最少顯示 %.0f%%\n", w, s); check(w < 8, "漏拍：不會變成一半或亂跳"); }
  { HeartRate h; float lo = 999, last = 0; uint32_t next = 300; int n = 0;   // 20～45 秒每兩拍漏一拍，之後恢復
    for (uint32_t t = 0; t < 80000; t += 20) {
      if (t >= next) { n++; if (t < 20000 || t > 45000 || n % 2) h.onBeat(t); next += 667 + rand() % 41 - 20; }
      h.update(t, HR_HOLD_WORN_MS);
      last = h.bpm();
      if (last > 0 && last < lo) lo = last;
    }
    printf("INFO 90 BPM 中間每兩拍漏一拍：最低顯示 %.0f，最後 %.0f\n", lo, last); check(lo > 80 && fabsf(last - 90) < 5, "每兩拍漏一拍：不會掉到一半的心率"); }
  { auto extra = [] { static bool half = false; if (half) { half = false; return 500u; } if (rand() % 8 == 0) { half = true; return 380u; } return 850u + rand() % 61; };
    float w = 0; for (int i = 0; i < 100; i++) { rate(68.2f, extra, worst, shown); if (worst > w) w = worst; }
    printf("INFO 68 BPM 偶爾多觸發 ×100：誤差最多 %.1f\n", w); check(w < 8, "偶爾多觸發：數字不亂跳"); }
  rate(0, hum, worst, shown); check(shown == 0, "規律干擾：不顯示心率");
  { auto moving = [] { return 300u + rand() % 220; };   // 剛戴上、手在動：間隔多在 300～520 ms
    float s = 0; for (int i = 0; i < 100; i++) { rate(0, moving, worst, shown); s += shown; }
    printf("INFO 手在動 ×100：平均 %.1f%% 的時間會有數字\n", s / 100); check(s / 100 < 1, "手在動：不會誤顯示 132"); }
  { WearDetector w; w.restore(true, true, true, 2.97f, 2.95f, 3.21f, 0, 0); for (uint32_t t = 0; t < 10000; t += 20) { w.onGsr(2.97f); if (t % 800 == 0) w.onBeat(t); w.update(t); }
    check(w.worn(), "戴著時當機重開：狀態接續"); }
  { float s = 0; for (int i = 0; i < 100; i++) { rate(0, noise, worst, shown); s += shown; } printf("INFO 完全是雜訊 ×100：平均 %.0f%% 的時間會有數字\n", s / 100); }
  { PulseFilter f; int n = 0; for (int i = 0; i < 100000; i++) n += f.sample(rand() % 2);
    printf("INFO 抖動輸入 100 秒：算成 %d 個脈衝\n", n); }
  { PulseFilter f; int n = 0; for (int i = 0; i < 80000; i++) n += f.sample(i % 800 < 100); check(n == 100, "100 ms 的心跳脈衝：每拍剛好算一次"); }
  return failed ? 1 : 0;
}
