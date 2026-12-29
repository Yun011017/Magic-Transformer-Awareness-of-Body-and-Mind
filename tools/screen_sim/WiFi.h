#pragma once
#define WIFI_STA 1
#define WL_CONNECTED 3
extern bool simBoard;
struct WF{void mode(int){}void setAutoReconnect(bool){}void begin(const char*,const char*){}int status(){return simBoard?3:0;}void disconnect(bool){}void setSleep(bool){}};
extern WF WiFi;
