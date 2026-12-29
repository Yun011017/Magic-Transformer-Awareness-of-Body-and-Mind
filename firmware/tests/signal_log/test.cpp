// 在電腦上測試每 10 秒一筆的紀錄，不需要板子：
//   g++ -std=c++17 -O2 -Wall -I firmware/magic_transformer firmware/tests/signal_log/test.cpp -o /tmp/sl && /tmp/sl
#include <string.h>
#include "signal_log.h"

int fails = 0;
void check(bool ok, const char* name) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); fails += !ok; }

int main() {
  static SignalLog log;
  uint32_t glitch = 0;
  NetCount net = NetCount();
  net.rssi = -60;
  // 25 分鐘：每 800 ms 一拍、高電位 200 ms；第 5 分鐘起沒有脈搏
  for (uint32_t t = 1; t <= 1500000; t++) {
    bool beat = t < 300000;
    log.sample(beat && t % 800 < 200);
    if (beat && t % 800 == 0) log.onBeat(t, 500);
    if (t == 305000) { glitch = 3; net.staOff++; net.staWhy = 4; }
    if (t % 40 == 0) net.sent++;
    if (t % 20 == 0) log.update(t, 20, glitch, 0, 0, beat ? 75 : 0, 3.3f, true, false, 1, net);
    if (t == 100100) {
      const LogRow& r = log.row(log.count() - 1);
      check(log.count() == 10 && r.t == 100, "10 秒一筆");
      check(r.samples == 10000 && r.beats >= 12 && r.beats <= 13 && r.edges == r.beats, "讀取次數和脈衝數正確");
      check(r.ibiMin == 800 && r.ibiMax == 800 && r.shorts == 0 && r.high >= 2400 && r.high <= 2600, "間隔和高電位時間正確");
      check(r.net.sent == 250 && r.net.staOff == 0 && r.net.rssi == -60, "傳送次數是這 10 秒的，不是累計");
    }
    if (t == 311000) {
      const LogRow& r = log.row(log.count() - 1);
      check(r.beats == 0 && r.ibiMin == 0 && r.os == 3 && r.samples == 10000, "沒有脈搏、計時跳動都記得到");
      check(r.net.staOff == 1 && r.net.staWhy == 4, "Wi-Fi 斷線記得到");
    }
  }
  bool order = true;
  for (uint32_t i = 1; i < log.count(); i++) order &= log.row(i).t == log.row(i - 1).t + 10;
  check(log.count() == LOG_ROWS && order && log.row(LOG_ROWS - 1).t >= 1490, "滿了之後留最近 20 分鐘，照時間排");
  char buf[256];
  int n = SignalLog::print(buf, sizeof(buf), log.row(0)), commas = 0, want = 0;
  for (const char* p = buf; *p; p++) commas += *p == ',';
  for (const char* p = SignalLog::header(); *p; p++) want += *p == ',';
  check(n < (int)sizeof(buf) && commas == want, "欄位數和標題相同");
  return fails;
}
