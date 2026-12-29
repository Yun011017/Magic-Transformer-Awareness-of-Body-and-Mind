#pragma once
#include "Arduino.h"
#include <map>
extern std::map<std::string,std::string> simFs;
struct File{std::string*s=nullptr;size_t at=0;operator bool(){return s;}size_t size(){return s->size();}bool seek(size_t p){at=p;return true;}size_t read(uint8_t*p,size_t n){n=min(n,s->size()-at);memcpy(p,s->data()+at,n);at+=n;return n;}size_t write(const uint8_t*p,size_t n){if(s->size()<at+n)s->resize(at+n);memcpy(&(*s)[at],p,n);at+=n;return n;}void close(){}};
struct LFS{bool begin(bool,const char*a=0,int b=0,const char*c=0){return true;}bool exists(const char*p){return simFs.count(p);}bool remove(const char*p){return simFs.erase(p);}bool rename(const char*a,const char*b){simFs[b]=simFs[a];simFs.erase(a);return true;}File open(const char*p,const char*m){File f;f.s=&simFs[p];if(*m=='w')f.s->clear();return f;}};
extern LFS LittleFS;
