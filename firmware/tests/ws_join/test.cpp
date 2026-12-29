// 在電腦上測試「把被拆開的訊息接回來」，不需要板子：
//   g++ -std=c++17 -I firmware/magic_transformer firmware/tests/ws_join/test.cpp -o ws_test && ./ws_test
#include <cstdio>
#include <string>
#include "ws_join.h"

static int failed = 0;
void check(bool ok, const char* name) { printf("%s %s\n", ok ? "PASS" : "FAIL", name); if (!ok) failed++; }

const size_t MSS = 1436, HEAD = 8;   // 感測器板的 TCP 封包上限；WebSocket 標頭 4 + 遮罩 4
using Join = WsJoin<2048>;

// 照 TCP 封包拆開送進去，回傳接好的內容
std::string send(Join& j, uint32_t client, const std::string& m) {
  std::string out;
  for (size_t at = 0; at < m.size();) {
    size_t n = std::min(m.size() - at, at ? MSS : MSS - HEAD);
    const char* r = j.add(client, at, m.size(), (const uint8_t*)m.data() + at, n);
    if (r) out.assign(r, m.size());
    at += n;
  }
  return out;
}
// 和 web/js/screen_appearance.js 送的一塊相同
std::string look(size_t offset, size_t bytes) {
  return "{\"cmd\":\"look\",\"id\":4000000000,\"v\":2,\"total\":600000,\"offset\":" + std::to_string(offset) + ",\"b64\":\"" + std::string(bytes / 3 * 4, 'A') + "\"}";
}

int main() {
  Join j;
  check(look(0, 1020).size() + HEAD > MSS, "舊網頁的第一塊就超過一個封包（以前整筆被丟掉）");
  check(look(599000, 960).size() + HEAD <= MSS, "新網頁的每一塊都放得進一個封包");
  bool all = true;
  for (size_t at = 0; at < 600000; at += 1020) all = all && send(j, 1, look(at, 1020)) == look(at, 1020);
  check(all, "舊網頁連續送完 600 KB，每一塊都接得回來");
  check(send(j, 1, "{\"cmd\":\"getScreen\"}") == "{\"cmd\":\"getScreen\"}", "短訊息照舊");
  std::string m = look(1020, 1020);
  j.add(1, 0, m.size(), (const uint8_t*)m.data(), 1400);
  check(send(j, 2, "{\"evt\":\"lookAck\"}") == "{\"evt\":\"lookAck\"}", "收到一半時，別的裝置的短訊息不受影響");
  const char* r = j.add(1, 1400, m.size(), (const uint8_t*)m.data() + 1400, m.size() - 1400);
  check(r && std::string(r, m.size()) == m, "之後接著收完");
  j.add(1, 0, m.size(), (const uint8_t*)m.data(), 1400);
  check(!j.add(2, 1400, m.size(), (const uint8_t*)m.data() + 1400, m.size() - 1400), "不會接到別的裝置的後半段");
  check(send(j, 1, std::string(3000, 'x')).empty(), "太長的訊息不收");
  check(send(j, 1, m) == m, "之後仍可正常接收");
  printf(failed ? "%d 項失敗\n" : "全部通過\n", failed);
  return failed ? 1 : 0;
}
