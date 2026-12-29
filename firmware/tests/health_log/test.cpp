// 在電腦上測試健康紀錄的存檔、對時和累計，不需要板子：
//   g++ -std=c++17 -I tools/screen_sim -I firmware/amoled_beibei firmware/tests/health_log/test.cpp -o health_test && ./health_test
#include "Arduino.h"
#include <map>
uint32_t simNow = 100; bool simBtn = false, simOff = false; int simBright = 0; std::string simOut;
std::map<std::string, std::string> simFs;
#include "health_log.h"
LFS LittleFS;
Ser Serial;

static int failed = 0;
void check(bool ok, const char *name) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); if (!ok) failed++; }

const uint32_t DAY = 20816, NOON = DAY * 86400 + 12 * 3600;   // 2026/12/29 12:00（當地時間）
uint32_t now = 1000, done = 0;
void run(HealthLog &h, int sec, bool worn, float bpm = 70, int lv = 0) { for (int i = 0; i < sec * 8; i++) { now += 125; h.tick(now, worn, bpm, lv, done, false); } }
void boot(HealthLog &h) { h = HealthLog(); h.begin(true); }

int main() {
  HealthLog h;
  { boot(h); h.setClock(NOON); run(h, 300, true); run(h, 60, true, 90, 2); run(h, 10, false);
    check(h.n == 1 && h.s[0].t == NOON / 600, "同一個 10 分鐘記在同一格");
    check(h.s[0].worn == 36 && h.s[0].lv[0] == 30 && h.s[0].lv[2] == 6, "配戴和變化程度的時間");
    check(h.s[0].lo == 70 && h.s[0].hi == 90 && h.s[0].avg == 73 && h.s[0].calm == 70, "心率最低、平均、最高、平穩時");
    check(!h.s[0].est && simFs[HL_FILE].size() == 16, "拿開手指就存檔"); }
  { boot(h); check(h.n == 1 && h.s[0].worn == 36, "重開機後讀得回來"); h.setClock(NOON + 400); run(h, 60, true, 70, 0); run(h, 10, false);
    check(h.n == 1 && h.s[0].worn == 42 && h.s[0].lo == 70 && h.s[0].hi == 90, "同一格接著算，不會重來"); }
  { boot(h); run(h, 700, true, 80, 1); check(h.n == 3 && h.s[1].est && h.s[1].t == NOON / 600 + 1, "還沒對時：接在上一筆後面，標成推估");
    h.setClock(NOON + 86400); run(h, 10, false);
    check(!h.s[1].est && h.s[1].t / HL_DAY == DAY + 1 && h.s[0].t / HL_DAY == DAY, "對時之後移到正確的日期，舊的不動");
    HealthLog k; k.begin(true); check(k.n == 3 && k.s[2].t == h.s[2].t && !k.s[2].est, "移動後的結果也存好了"); }
  { h.setClock(NOON + 86400 - 3600); int n = h.n; run(h, 30, true); check(h.n == n, "時間往回調：不會產生順序顛倒的格子"); }
  { h.clear(); check(h.n == 0 && !simFs.count(HL_FILE), "清除"); }
  { boot(h); run(h, 30, true); check(h.n == 1 && h.s[0].est, "從來沒對過時也先記著"); boot(h); run(h, 30, true); h.setClock(NOON); check(h.n == 2 && h.s[0].t / HL_DAY >= DAY - 1 && h.s[1].t == NOON / 600, "第一次對時，之前記的一起移過來"); }
  { h.clear(); boot(h); h.setClock(NOON); run(h, 1, false); done = 5; run(h, 1, false); check(h.n == 1 && h.s[0].breath == 1 && h.s[0].worn == 0, "做完深呼吸記一次"); done = 9; run(h, 20, false); check(h.s[0].breath == 2, "再做一次"); run(h, 20, false); check(h.s[0].breath == 2, "沒做就不加"); }
  { h.setClock(NOON + 595); run(h, 3, true); done = 12; h.setClock(NOON + 601); run(h, 1, false); run(h, 15, true, 99); char b[2000]; h.chunk(0, b, sizeof(b)); check(h.s[0].hi != 99 && h.s[1].hi == 99 && h.s[1].breath == 1, "換格的時候不會寫到別格"); }
  { h.clear(); boot(h); h.setClock(NOON); for (int d = 0; d < 70; d++) { h.setClock(NOON + d * 600); run(h, 20, true, 60 + d % 40); }
    char b[2000]; uint32_t from = 0; int got = 0, msgs = 0; size_t longest = 0;
    do { h.chunk(from, b, sizeof(b)); longest = max(longest, strlen(b)); msgs++; for (const char *p = strstr(b, "rec"); (p = strchr(p + 1, '[')); ) if (p[1] != '[') got++; from = hlNum(b, "\"next\":", 0); } while (from && msgs < 10);
    check(got == h.n && msgs == 3, "分段給網頁，一格不漏"); check(longest < 1900 && b[strlen(b) - 1] == '}', "一則訊息放得進感測器板的 2048 字"); }
  { h.clear(); boot(h); h.setClock(NOON); for (int d = 0; d < HL_MAX + 40; d++) { h.setClock(NOON + d * 600); run(h, 12, true); }
    check(h.n == HL_MAX + 40 - HL_DROP && h.s[h.n - 1].t == NOON / 600 + HL_MAX + 39, "滿了丟掉最舊的，新的都在"); run(h, 10, false);
    HealthLog k; k.begin(true); check(k.n == h.n && k.s[0].t == h.s[0].t, "檔案也一致"); }
  { HlSlot bad = h.s[5]; bad.t = 3; simFs[HL_FILE].replace(10 * 16, 16, std::string((char *)&bad, 16)); boot(h); check(h.n == 10, "檔案壞掉時，壞掉以前的還在"); }
  { HlSum s; HlSlot r = {}; s.add(r); check(s.avg() == 0 && s.hi == 0, "沒有心率不影響平均"); }
  printf(failed ? "%d 項失敗\n" : "全部通過\n", failed);
  return failed;
}
