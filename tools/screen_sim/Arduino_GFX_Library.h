#pragma once
#include "Arduino.h"
struct Arduino_DataBus{}; struct Arduino_ESP32QSPI:Arduino_DataBus{Arduino_ESP32QSPI(int,int,int,int,int,int){}};
struct Arduino_CO5300{template<class...A>Arduino_CO5300(A...){}void setBrightness(int b){simBright=b;}void displayOff(){simOff=true;}void displayOn(){simOff=false;}};
struct Arduino_Canvas{int W,H;uint16_t*f;template<class...A>Arduino_Canvas(int w,int h,A...):W(w),H(h){f=(uint16_t*)calloc(w*h,2);}bool begin(){return true;}uint16_t*getFramebuffer(){return f;}void flush(){}
 void px(int x,int y,uint16_t c){if(x>=0&&y>=0&&x<W&&y<H)f[y*W+x]=c;}
 void hl(int x0,int x1,int y,uint16_t c){if(y<0||y>=H)return;if(x0>x1)std::swap(x0,x1);x0=max(x0,0);x1=min(x1,W-1);for(int x=x0;x<=x1;x++)f[y*W+x]=c;}
 void fillScreen(uint16_t c){std::fill(f,f+W*H,c);} void fillRect(int x,int y,int w,int h,uint16_t c){for(int j=0;j<h;j++)hl(x,x+w-1,y+j,c);}
 void fillEllipse(int x,int y,int a,int b,uint16_t c){if(a<0||b<0)return;for(int j=-b;j<=b;j++){int w=(int)(a*sqrtf(1-(float)j*j/((b+.5f)*(b+.5f)))+.5f);hl(x-w,x+w,y+j,c);}}
 void fillCircle(int x,int y,int r,uint16_t c){fillEllipse(x,y,r,r,c);}
 void drawEllipse(int x,int y,int a,int b,uint16_t c){int n=(a+b)*4+16;for(int i=0;i<n;i++){float q=TWO_PI*i/n;px(x+lroundf(cosf(q)*a),y+lroundf(sinf(q)*b),c);}}
 void drawCircle(int x,int y,int r,uint16_t c){drawEllipse(x,y,r,r,c);}
 void drawLine(int x0,int y0,int x1,int y1,uint16_t c){int n=max(abs(x1-x0),abs(y1-y0));for(int i=0;i<=n;i++)px(x0+(x1-x0)*i/max(n,1),y0+(y1-y0)*i/max(n,1),c);}
 void fillTriangle(int x0,int y0,int x1,int y1,int x2,int y2,uint16_t c){int a=min(y0,min(y1,y2)),b=max(y0,max(y1,y2));int X[3]={x0,x1,x2},Y[3]={y0,y1,y2};for(int y=max(a,0);y<=min(b,H-1);y++){float lo=1e9,hi=-1e9;for(int i=0;i<3;i++){int j=(i+1)%3;if(y<min(Y[i],Y[j])||y>max(Y[i],Y[j]))continue;if(Y[i]==Y[j]){lo=min(lo,(float)min(X[i],X[j]));hi=max(hi,(float)max(X[i],X[j]));}else{float x=X[i]+(float)(X[j]-X[i])*(y-Y[i])/(Y[j]-Y[i]);lo=min(lo,x);hi=max(hi,x);}}if(hi>=lo)hl(lroundf(lo),lroundf(hi),y,c);}}
 void fillRoundRect(int x,int y,int w,int h,int r,uint16_t c){r=min(r,min(w,h)/2);for(int j=0;j<h;j++){int d=j<r?r-j:j>=h-r?j-(h-r)+1:0;int in=d?r-(int)sqrtf(max(0,r*r-d*d)):0;hl(x+in,x+w-1-in,y+j,c);}}
 void fillArc(int cx,int cy,int r1,int r2,float s,float e,uint16_t c){int R=max(r1,r2),r=min(r1,r2);for(int y=-R;y<=R;y++)for(int x=-R;x<=R;x++){int d=x*x+y*y;if(d>R*R+R||d<r*r-r)continue;float a=atan2f(y,x)*180/PI;while(a<s)a+=360;if(a<=e)px(cx+x,cy+y,c);}}
};
