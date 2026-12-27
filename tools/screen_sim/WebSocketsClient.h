#pragma once
#include "Arduino.h"
enum WStype_t{WStype_CONNECTED,WStype_DISCONNECTED,WStype_TEXT};
struct WebSocketsClient{void(*h)(WStype_t,uint8_t*,size_t)=nullptr;void loop(){}void sendTXT(const char*){}void begin(const char*,int,const char*){}void onEvent(void(*f)(WStype_t,uint8_t*,size_t)){h=f;}void setReconnectInterval(int){}};
