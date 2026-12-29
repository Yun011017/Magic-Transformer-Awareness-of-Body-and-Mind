// 把螢幕韌體包成網頁能呼叫的函式：build.sh 會產生 ino.cpp（.ino 補上函式宣告後的樣子）
#include "Arduino.h"
#include <map>
uint32_t simNow=100;bool simBtn=false,simOff=false,simBoard=false,simTouch=false;int simBright=0,simTX=0,simTY=0;std::string simOut;static bool simSkip=false;
#include "ino.cpp"
Ser Serial;TW Wire;WF WiFi;std::map<std::string,std::string> simFs;LFS LittleFS;
static uint32_t rgba[SCR*SCR];
extern "C"{
void sim_skip(int v){simSkip=v;}
void sim_stretch(){nextStretchAt=simNow;}
void sim_fresh(){careClose(simNow);judge=CareJudge();care.restUntil=0;}   // 換場景：離開陪伴流程，也忘掉上次問過
void sim_boot(){setup();}
void sim_step(int ms){simNow+=ms;loop();}
uint32_t*sim_rgba(){for(int i=0;i<SCR*SCR;i++){uint16_t c=fb[i];int r=c>>11,g=(c>>5)&63,b=c&31;rgba[i]=0xff000000u|(b*255/31<<16)|(g*255/63<<8)|(r*255/31);}return rgba;}
void sim_touch(int x,int y,int d){simTX=x;simTY=y;simTouch=d;}
void sim_btn(int d){simBtn=d;}
void sim_board(int on){if(on==simBoard)return;simBoard=on;ws.h(on?WStype_CONNECTED:WStype_DISCONNECTED,(uint8_t*)"",0);}
// 資料在下一次 ws.loop() 才送到，而且時間往前走 1 ms，和真的板子一樣（收資料的時間會比 loop 一開始讀的晚）
void sim_frame(float gsr,float bpm,int beats){char b[160];snprintf(b,160,"{\"t\":1,\"ppg\":500,\"gsr\":%.3f,\"pulse\":0,\"bpm\":%.1f,\"beats\":%d,\"level\":0}",gsr,bpm,beats);ws.in=b;}
void sim_data(const char*s){ws.in=s;}   // 感測器板送來的整筆 JSON
void sim_serial(const char*s){Serial.in+=s;Serial.in+="\n";}
int sim_load(const uint8_t*p,int n){memcpy(packBuf,p,n);packTotal=n;packStage=PACK_OPEN;while(packStage!=PACK_IDLE)finishPack();return packDoneNext>0;}
int sim_bright(){return simOff?0:simBright;}
int sim_clip(){return look.active?pa.clip:-1;}
const char*sim_out(){static std::string o;o=simOut;simOut.clear();return o.c_str();}
const char*sim_msg(){return msg;}
void sim_move(int c){if(c==100){showStart(simNow);return;}showStop(simNow,false);if(c==101){humSing(simNow,true);return;}if(c<0)stopMove();else{tapMsgUntil=0;playMove(c,simNow);}}
int sim_page(int p){if(p>=0){hlPage=p;hlPageAt=hlTouchAt=simNow;}return hlPage;}
int sim_state(){return look.active?(gest.kind*100+pa.clip):-1;}
int sim_petx(){return pa.cx;}int sim_pety(){return pa.foot;}
}
