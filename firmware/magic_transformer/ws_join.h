#pragma once
// 把被拆開的 WebSocket 訊息接回一整筆。
// 手機送來的訊息超過一個 TCP 封包（最多 1436 位元組）就會分兩次收到，
// 每次只有一段：info->index 是這段的起點，info->len 是整筆的長度。
#include <stdint.h>
#include <stddef.h>
#include <string.h>

template <size_t MAX_LEN>
class WsJoin {
 public:
  // 收到一段；整筆到齊時回傳內容（長度 = total），還沒到齊、太長或順序不對時回傳 nullptr
  const char* add(uint32_t client, uint64_t index, uint64_t total, const uint8_t* data, size_t len) {
    if (total > MAX_LEN || index + len > total) { if (client == client_) got_ = 0; return nullptr; }
    if (index == 0) {
      if (len == total) return (const char*)data;   // 沒被拆開：直接用，不影響別人還沒收完的
      client_ = client;
      got_ = 0;
    } else if (client != client_ || index != got_ || !got_) return nullptr;
    memcpy(buf_ + got_, data, len);
    got_ += len;
    if (got_ < total) return nullptr;
    got_ = 0;
    return buf_;
  }

 private:
  char buf_[MAX_LEN];
  uint32_t client_ = 0;
  size_t got_ = 0;
};
