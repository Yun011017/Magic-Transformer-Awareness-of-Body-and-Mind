// 在電腦上測試「手指套好、放好」的判斷，不需要板子：
//   g++ -std=c++17 -I firmware/magic_transformer firmware/tests/wear_detect/test.cpp -o wear_test && ./wear_test
#include <cstdio>
#include <cstdlib>
#include <functional>
#include "wear_detect.h"

static int failed = 0;
void check(bool ok, const char* name) {
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok) failed++;
}

struct Sim {
  WearDetector w;
  uint32_t t = 0, nextBeat = 0;
  int starts = 0;      // 進入「戴好」的次數
  bool was = false;
  // gap()：下一個脈衝的間隔（ms），0 = 沒有脈衝
  void run(uint32_t ms, float gsr, std::function<uint32_t()> gap) {
    uint32_t end = t + ms;
    nextBeat = t + 300;
    for (; t < end; t += 20) {
      w.onGsr(gsr + (rand() % 21 - 10) / 1000.0f);   // ±10 mV 雜訊
      if (t >= nextBeat) {
        uint32_t g = gap();
        if (g) { w.onBeat(t); nextBeat = t + g; } else nextBeat = end;
      }
      w.update(t);
      if (w.worn() && !was) starts++;
      was = w.worn();
    }
  }
};

int main() {
  const float OPEN = 3.3f, WORN = 2.8f;
  auto none = [] { return 0u; };
  auto heart = [] { return 800u + rand() % 121 - 60; };      // 約 75 BPM
  auto slow = [] { return 1200u + rand() % 121 - 60; };      // 約 50 BPM
  auto hum = [] { return 300u + rand() % 18; };              // 60 Hz 干擾，被 300 ms 不應期切開
  auto noise = [] { return 300u + rand() % 2000; };          // 不規律雜訊

  { Sim s; s.run(60000, OPEN, none); check(s.starts == 0, "開機沒人戴：不觸發"); }
  { Sim s; s.run(60000, OPEN, hum); s.run(60000, WORN, hum); check(s.starts == 0, "PPG 空接的規律干擾：不觸發"); }
  { Sim s; s.run(5000, OPEN, none); s.run(20000, WORN, none); check(s.starts == 0, "只套 GSR 指套：不觸發"); }
  { Sim s; s.run(5000, OPEN, none); s.run(20000, OPEN, heart); check(s.starts == 0, "只放 PPG 手指：不觸發"); }
  { Sim s; s.run(5000, OPEN, none); s.run(8000, WORN, heart); check(s.w.worn(), "兩個都好：8 秒內觸發");
    s.run(120000, WORN, heart); check(s.starts == 1, "持續戴著：只歡迎一次");
    s.run(2000, WORN, none); s.run(10000, WORN, heart); check(s.starts == 1, "漏兩秒脈衝：不重新歡迎");
    s.run(8000, OPEN, none); check(!s.w.worn(), "手指拿開：回到關燈");
    s.run(10000, WORN, heart); check(s.starts == 2, "重新戴上：再歡迎一次"); }
  { Sim s; s.run(5000, OPEN, none); s.run(60000, WORN, slow); check(s.starts == 1, "心跳慢（50 BPM）：只歡迎一次"); }
  { int n = 0; for (int i = 0; i < 100; i++) { Sim s; s.run(5000, OPEN, noise); s.run(60000, OPEN, noise); n += s.starts; }
    check(n == 0, "沒戴指套、PPG 亂跳 100 次：不觸發"); }
  { int n = 0; for (int i = 0; i < 200; i++) { Sim s; s.run(5000, OPEN, none); s.run(60000, WORN, noise); n += s.starts > 0; }
    printf("INFO 指套已套、PPG 只有不規律雜訊 60 秒：200 次中誤觸發 %d 次\n", n); }
  return failed ? 1 : 0;
}
