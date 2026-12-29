#pragma once
#include "Arduino.h"
enum WStype_t{WStype_CONNECTED,WStype_DISCONNECTED,WStype_TEXT};
extern uint32_t simNow;
struct WebSocketsClient{std::string in,out;void(*h)(WStype_t,uint8_t*,size_t)=nullptr;void loop(){if(in.empty())return;std::string s;s.swap(in);simNow++;h(WStype_TEXT,(uint8_t*)s.data(),s.size());}void sendTXT(const char*s){simOut+=std::string("# send: ")+s+"\n";}void begin(const char*,int,const char*){}void onEvent(void(*f)(WStype_t,uint8_t*,size_t)){h=f;}void setReconnectInterval(int){}void disconnect(){}};
