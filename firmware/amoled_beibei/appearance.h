#pragma once
#include <LittleFS.h>
#include <esp_partition.h>

// RGB565 poses, swapped only after all pixels have arrived.
constexpr size_t LOOK_SIDE=160, LOOK_FRAME=LOOK_SIDE*LOOK_SIDE, LOOK_TOTAL=3*LOOK_FRAME;
uint16_t *activeLook=nullptr, *incomingLook=nullptr;
uint32_t incomingId=0;
size_t receivedLook=0;
bool lookStorage=false;
void loadLook() {
  lookStorage=LittleFS.begin(false);
  if (!lookStorage) {
    // Initialize only an erased filesystem partition. Preserve existing data.
    auto partition=esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_SPIFFS, "spiffs");
    if(!partition) return;
    uint8_t block[512];
    for(size_t at=0;at<partition->size;at+=sizeof(block)){
      if(esp_partition_read(partition,at,block,sizeof(block))!=ESP_OK) return;
      for(auto byte:block) if(byte!=0xff) return;
    }
    lookStorage=LittleFS.begin(true);
  }
  if(!lookStorage || !LittleFS.exists("/look.rgb")) return;
  File f=LittleFS.open("/look.rgb","r");
  if(f && f.size()==LOOK_TOTAL*2){
    auto pixels=(uint16_t*)ps_malloc(LOOK_TOTAL*2);
    if(pixels && f.read((uint8_t*)pixels,LOOK_TOTAL*2)==LOOK_TOTAL*2) activeLook=pixels;
    else free(pixels);
  }
}
bool saveLook(){
  if(!lookStorage) return false;
  File f=LittleFS.open("/incoming.rgb","w");
  if(!f) return false;
  size_t bytes=f.write((uint8_t*)incomingLook,LOOK_TOTAL*2);
  f.close();
  return bytes==LOOK_TOTAL*2 && LittleFS.rename("/incoming.rgb","/look.rgb");
}
void receiveLook(const char *msg) {
  const char *idKey=strstr(msg,"\"id\":"), *offsetKey=strstr(msg,"\"offset\":"), *data=strstr(msg,"\"data\":\"");
  if (!idKey || !offsetKey || !data) return;
  uint32_t id=strtoul(idKey+5,nullptr,10);
  size_t offset=strtoul(offsetKey+9,nullptr,10);
  data+=8;
  size_t digits=strspn(data,"0123456789abcdef"), count=digits/4;
  if (!offset) {
    incomingId=id; receivedLook=0;
    if (!incomingLook) incomingLook=(uint16_t*)ps_malloc(LOOK_TOTAL*sizeof(uint16_t));
  }
  bool ok=incomingLook && incomingId==id && offset==receivedLook && count && digits%4==0 &&
          data[digits]=='"' && count<=LOOK_TOTAL-receivedLook;
  if(ok) {
    char hex[5]={};
    for(size_t i=0;i<count;i++){ memcpy(hex,data+i*4,4); incomingLook[receivedLook++]=strtoul(hex,nullptr,16); }
    if(receivedLook==LOOK_TOTAL) { ok=saveLook(); if(ok) std::swap(activeLook,incomingLook); incomingId=0; }
  }
  char response[96];
  snprintf(response,sizeof(response),"{\"evt\":\"lookAck\",\"id\":%lu,\"next\":%ld}",(unsigned long)id,ok?(long)receivedLook:-1L);
  ws.sendTXT(response);     // Wi-Fi：經感測器板轉告網頁
  Serial.println(response); // USB：網頁從序列埠讀這一行
}
