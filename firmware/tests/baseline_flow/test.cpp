// 在電腦上測試建立基準的流程，不需要板子：
//   g++ -std=c++17 -I firmware/magic_transformer firmware/tests/baseline_flow/test.cpp -o base_test && ./base_test
#include <cstdio>
#include "baseline_flow.h"

static int failed = 0;
void check(bool ok, const char* name) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); if (!ok) failed++; }

struct Sim {
  BaselineFlow b;
  uint32_t t = 0;
  bool worn = false, cold = false;
  float bpm = 0, gsr = 3.25f, slope = 0;
  uint32_t collectAt = 0;
  void run(float sec) {
    for (uint32_t end = t + sec * 1000; t < end; t += 20) {
      gsr += slope * 0.02f;
      if (b.update(t, worn, cold, bpm, gsr) && b.state() == BASE_COLLECT) collectAt = t;
    }
  }
};

int main() {
  { Sim s; s.run(60); check(s.b.state() == BASE_NONE && s.b.value() < 0, "沒戴：不會自己建立基準"); }
  { Sim s; s.run(5); s.worn = true; s.gsr = 3.15f; s.bpm = 70; s.run(9); check(s.b.state() == BASE_WAIT, "剛戴好：先等穩定");
    s.run(2); check(s.b.state() == BASE_COLLECT, "穩定 10 秒後開始"); s.run(5); check(s.b.progress(s.t) > 40 && s.b.progress(s.t) < 70, "有進度");
    s.run(6); check(s.b.state() == BASE_DONE && fabsf(s.b.value() - 3.15f) < 0.001f, "記到戴著時的電壓，不是沒戴的 3.25 V"); }
  { Sim s; s.worn = true; s.bpm = 70; s.gsr = 3.2f; s.slope = -0.004f; s.run(20); check(s.b.state() == BASE_WAIT, "電壓還在漂移：繼續等");
    s.slope = 0; s.run(11); check(s.b.state() == BASE_COLLECT, "不漂了才開始"); }
  { Sim s; s.worn = true; s.run(59); check(s.b.state() == BASE_WAIT, "一直量不到心率：先等"); s.run(2); check(s.b.state() == BASE_COLLECT, "最多等 60 秒"); }
  { Sim s; s.worn = s.cold = true; s.bpm = 70; s.run(75); check(s.b.state() == BASE_WAIT, "暖機中不開始"); s.b.request(); s.run(5); check(s.b.state() == BASE_WAIT, "暖機中按了也先等");
    s.cold = false; s.run(1); check(s.b.state() == BASE_COLLECT, "暖機完接著開始"); }
  { Sim s; s.worn = true; s.bpm = 70; s.run(15); s.worn = false; s.run(1); check(s.b.state() == BASE_NONE, "記錄到一半拿下：取消"); }
  { Sim s; s.worn = true; s.bpm = 70; s.gsr = 3.15f; s.run(22); s.worn = false; s.run(5); check(s.b.state() == BASE_DONE, "完成後拿下：先留著");
    s.worn = true; s.gsr = 3.05f; s.run(1); check(s.b.state() == BASE_WAIT && s.b.value() < 0, "重新戴上：重新建立"); s.run(22); check(fabsf(s.b.value() - 3.05f) < 0.001f, "換成新的基準"); }
  { Sim s; s.worn = true; s.bpm = 70; s.gsr = 3.15f; s.run(22); s.gsr = 3.05f; s.b.request(); s.run(1); check(s.b.state() == BASE_COLLECT, "自己按：馬上開始"); s.run(10); check(fabsf(s.b.value() - 3.05f) < 0.001f, "按了之後換新的值"); }
  { Sim s; s.b.restore(3.1f, true); s.worn = true; s.bpm = 70; s.run(5); check(s.b.state() == BASE_DONE && fabsf(s.b.value() - 3.1f) < 0.001f, "當機重開：接著用原本的基準"); }
  return failed ? 1 : 0;
}
