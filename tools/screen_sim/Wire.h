#pragma once
#include "Arduino.h"
extern int simTX,simTY; extern bool simTouch;
struct TW{int i=0;uint8_t b[5];void begin(int,int,int){}void beginTransmission(int){}void write(int){}int endTransmission(bool){return 0;}int requestFrom(uint8_t,uint8_t){i=0;b[0]=simTouch;b[1]=simTX>>8;b[2]=simTX;b[3]=simTY>>8;b[4]=simTY;return 5;}uint8_t read(){return b[i++];}};
extern TW Wire;
