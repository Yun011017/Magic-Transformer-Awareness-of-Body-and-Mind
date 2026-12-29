// 判讀規則的測試（計劃書第十節），電腦上直接跑：
//   g++ -std=c++17 -o /tmp/care_test tools/screen_sim/care_test.cpp && /tmp/care_test
#include <cstdio>
#include <functional>
#include "../../firmware/amoled_beibei/care_rules.h"

static int bad = 0;
#define OK(x) do { bool r_ = (x); if (!r_) bad++; printf("%s %s\n", r_ ? "ok  " : "FAIL", #x); } while (0)

struct Run {                       // 模擬一段時間，記下每次開口問是第幾秒
  CareJudge j;
  uint32_t t = 1000;
  float baseG = 1.0f;
  bool askB = true, askG = true;
  int asks = 0, at = -1, sec = 0;
  CareReason why = CARE_NONE;
  Run() { for (int i = 0; i < 10; i++, t += 1000) j.tick(t, 72, baseG, true, true, false, 0, 0, true, true); }   // 建立基準
  void go(int n, std::function<float(int)> bpm, std::function<float(int)> dv, bool ok = true) {
    for (int i = 0; i < n; i++, sec++, t += 1000) {
      CareReason r = j.tick(t, bpm(i), baseG + dv(i), ok, false, true, baseG, 0, askB, askG);
      if (r != CARE_NONE) { asks++; at = sec; why = r; j.markAsked(t); }
    }
  }
  void go(int n, float bpm, float dv, bool ok = true) { go(n, [=](int) { return bpm; }, [=](int) { return dv; }, ok); }
};

int main() {
  puts("— 皮膚電分界");
  OK(careGsrLevel(0.039f) == 0); OK(careGsrLevel(0.040f) == 1); OK(careGsrLevel(0.099f) == 1); OK(careGsrLevel(0.100f) == 2);
  OK(careGsrLevel(-0.039f) == 0); OK(careGsrLevel(-0.040f) == 1); OK(careGsrLevel(-0.100f) == 2);
  OK(careGsrLevel(1.140f - 1.100f) == 1);   // 浮點相減剛好在分界

  puts("— 持續時間");
  { Run r; r.go(6, 72, 0); r.go(11, 72, 0.15f); r.go(30, 72, 0); OK(r.asks == 0); }        // 11 秒就恢復
  { Run r; r.go(6, 72, 0); r.go(40, 72, 0.15f); OK(r.asks == 1 && r.why == CARE_GSR); OK(r.at >= 18 && r.at <= 21); }
  { Run r; r.go(6, 72, 0); r.go(40, 86, 0.05f); OK(r.asks == 1 && r.why == CARE_BOTH); }
  { Run r; r.go(6, 72, 0); r.go(3, 86, 0); r.go(40, 86, 0.05f); OK(r.asks == 1 && r.why == CARE_BOTH); }   // 皮膚電慢幾秒才跟上
  { Run r; r.go(6, 72, 0); r.go(40, 86, 0); OK(r.asks == 1 && r.why == CARE_BPM); }
  { Run r; r.go(6, 72, 0); r.go(60, 72, -0.12f); OK(r.asks == 1 && r.why == CARE_GSR); }    // 往下掉也算變化
  { Run r; r.go(6, 72, 0); r.go(60, 81, 0.09f); OK(r.asks == 0); }                          // 都還沒到
  { Run r; r.go(6, 72, 0); r.go(3, 95, 0); r.go(30, 72, 0); OK(r.asks == 0); }              // 短暫跳高

  puts("— 分界附近跳動、冷卻");
  { Run r; r.go(6, 72, 0); r.go(240, [](int i) { return 72.f; }, [](int i) { return i / 7 % 2 ? 0.11f : 0.09f; }); OK(r.asks == 0); }
  { Run r; r.go(6, 72, 0); r.go(20, 72, 0.15f); for (int k = 0; k < 4; k++) { r.go(20, 72, 0); r.go(20, 72, 0.15f); } OK(r.asks == 1); }   // 5 分鐘內不重複問
  { Run r; r.go(6, 72, 0); r.go(20, 72, 0.15f); r.go(300, 72, 0); r.go(20, 72, 0.15f); OK(r.asks == 2); }
  { Run r; r.go(6, 72, 0); r.go(900, 72, 0.15f); OK(r.asks == 1); }                         // 一直沒恢復：只問一次

  puts("— 訊號不能用");
  { Run r; r.go(6, 72, 0); r.go(10, 90, 0.15f); r.go(1, 0, 0, false); r.go(10, 90, 0.15f); OK(r.asks == 0); }   // 手指離開，時間重算
  { Run r; r.go(6, 72, 0); r.go(60, 0, 0.15f); OK(r.asks == 0 && !r.j.ready); }              // 量不到脈搏
  { Run r; r.go(60, [](int) { return 72.f; }, [](int i) { return i % 6 ? 0.15f : -0.4f; }); OK(r.asks == 0); }   // 手指一直移動
  { Run r; r.baseG = 0.9f; r.go(60, 90, 2.5f); OK(r.asks == 0); }                            // 超出範圍

  puts("— 設定");
  { Run r; r.askG = false; r.go(60, 72, 0.15f); OK(r.asks == 0); }
  { Run r; r.askB = false; r.go(60, 90, 0); OK(r.asks == 0); }
  { Run r; r.askB = r.askG = false; r.go(60, 90, 0.15f); OK(r.asks == 0); }
  printf(bad ? "%d 項沒過\n" : "全部通過\n", bad);
  return bad;
}
