#pragma once
#define DEG_TO_RAD 0.017453292f
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <string>
#include <algorithm>
using std::min; using std::max;
#define PI 3.14159265358979f
#define TWO_PI 6.28318530717959f
#define HIGH 1
#define LOW 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define constrain(a,l,h) ((a)<(l)?(l):((a)>(h)?(h):(a)))
extern uint32_t simNow; extern bool simBtn; extern int simBright; extern bool simOff; extern std::string simOut;
inline uint32_t millis(){return simNow;} inline uint32_t micros(){return simNow*1000;} inline void delay(int){} inline void pinMode(int,int){} inline void digitalWrite(int,int){}
inline int digitalRead(int){return simBtn?LOW:HIGH;}
inline long random(long a,long b){return a+rand()%(b-a);} inline void randomSeed(uint32_t s){srand(s);} inline uint32_t esp_random(){return 7;}
inline void*ps_malloc(size_t n){return malloc(n);} inline bool setCpuFrequencyMhz(int){return true;}
struct String:std::string{using std::string::string;String(const std::string&s):std::string(s){}};
struct Ser{std::string in;size_t at=0;operator bool(){return true;}void setRxBufferSize(int){}void begin(int){}int available(){return in.size()-at;}int read(){char c=in[at++];if(at==in.size()){in.clear();at=0;}return (uint8_t)c;}
 void println(const char*s){simOut+=s;simOut+="\n";}template<class...A>void printf(const char*f,A...a){char b[400];snprintf(b,400,f,a...);simOut+=b;}};
extern Ser Serial;
