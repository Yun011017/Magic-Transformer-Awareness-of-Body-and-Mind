#pragma once
// ============================
// 聲音：角色叫聲、動作音、系統音效（板上 ES8311 + 功放，喇叭接 MX1.25 喇叭座）
//
// 聲音檔是 pet_sound_data.h，和網頁用同一份定義（web/js/sound/）產生。
// 同時最多一個主聲（叫聲、系統音效）加一個輔助聲（動作音、心跳），新的會讓舊的淡出。
// 播放在另一個核心的工作裡進行，畫面、觸控、Wi-Fi 都不用等。
// 靜音和省電模式一律不出聲；沒人理時角色自己動的小動作也不出聲。
//
// 每次發聲會在 Serial 印一行「# sound: 名字」，沒接喇叭也能核對時機（網頁預覽也靠這一行放聲音）。
// ============================
#include "pet_sound_data.h"

static_assert(sizeof(SOUND_CLIPS) / sizeof(SOUND_CLIPS[0]) == SYS_FIRST + SS_COUNT, "pet_sound_data.h 和這裡的順序不一致");

uint32_t sysAt = 0;           // 上次播系統音效的時間
bool soundReady = false;     // 找到音訊晶片了
bool soundOk() { return soundReady; }

#ifdef ARDUINO_ARCH_ESP32
#include <driver/i2s_std.h>

struct SoundCmd { int16_t clip; uint8_t ch; uint16_t gain; };   // ch 0 主聲、1 輔助聲、2 才藝表演（clip 是第幾隻角色）；clip -1 = 淡出（ch 0 全部、ch 2 只停歌）；gain 256 = 原音量
QueueHandle_t soundQueue = nullptr;
i2s_chan_handle_t soundTx = nullptr;

// IMA ADPCM 解碼
const int16_t IMA_STEP[89] = {7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767};
const int8_t IMA_INDEX[8] = {-1, -1, -1, -1, 2, 4, 6, 8};
struct SoundVoice {
  const uint32_t *src = nullptr;
  uint32_t i = 0, n = 0;
  int32_t pred = 0, idx = 0, gain = 0, fade = 0;   // fade：4096 = 全開，被換掉時每個取樣往下降
  uint8_t ch = 0;
  bool leaving = false;
  int32_t next() {
    uint8_t c = (src[i >> 3] >> ((i & 7) * 4)) & 15;
    int32_t s = IMA_STEP[idx], v = s >> 3;
    if (c & 4) v += s;
    if (c & 2) v += s >> 1;
    if (c & 1) v += s >> 2;
    pred = constrain(c & 8 ? pred - v : pred + v, -32768, 32767);
    idx = constrain(idx + IMA_INDEX[c & 7], 0, 88);
    if (leaving && (fade -= 20) <= 0) { src = nullptr; return 0; }   // 約 13 ms 淡出，避免喀一聲
    if (++i >= n) src = nullptr;
    return (pred * gain >> 8) * fade >> 12;
  }
};

// 才藝表演的一個音：把單音變調播放，時間到了淡出
struct SongVoice {
  SoundVoice src;
  uint32_t pos = 0, step = 0, hold = 0, fade = 0;   // pos 是兩個取樣之間的位置（4096 = 一格）
  int32_t a = 0, b = 0, gain = 0;
  bool on = false;
  void start(const SongNote &n, uint32_t slow) {
    const SongClip &c = SONG_CLIPS[n.clip];
    *this = SongVoice();
    src.src = SOUND_DATA + c.at; src.n = c.n; src.gain = 256; src.fade = 4096;
    step = n.rate; gain = n.gain; on = true;
    hold = (n.len * slow >> 12) * (SOUND_RATE / 1000);
    fade = SONG_RELEASE_MS * (SOUND_RATE / 1000);
    a = src.next(); b = src.next();
  }
  void leave() { hold = 0; }
  int32_t next() {
    int32_t s = a + ((b - a) * (int32_t)pos >> 12);
    if (hold) hold--;
    else if (--fade == 0) { on = false; return 0; }
    for (pos += step; pos >= 4096; pos -= 4096) {
      if (!src.src) { on = false; break; }
      a = b; b = src.next();
    }
    s = s * gain >> 8;
    return hold ? s : s * (int32_t)fade / (SONG_RELEASE_MS * (SOUND_RATE / 1000));
  }
};

void soundTask(void *) {
  static SoundVoice v[4];                       // 兩個在播、兩個在淡出
  static SongVoice sv[10];
  const PetSong *song = nullptr;
  uint32_t songEnd = 0;                         // 唱到第幾個音為止
  uint32_t songAt = 0, songNote = 0;            // 唱到第幾個取樣、第幾個音
  uint32_t slow = 4096;                         // 放慢幾倍（4096 = 原速）
  int32_t songGain = 0;
  static int16_t out[256 * 2];
  bool on = false;
  uint32_t quiet = 0;
  for (;;) {
    SoundCmd c;
    while (xQueueReceive(soundQueue, &c, on ? 0 : portMAX_DELAY)) {
      if (c.ch == 2 || c.clip < 0) {
        for (auto &x : sv) if (x.on) x.leave();
        song = nullptr;
        if (c.ch == 2 && c.clip >= 0) { song = &PET_SONGS[c.clip % HUM]; songEnd = c.clip >= CALM ? song->calmN : c.clip >= HUM ? song->humN : song->n; slow = c.clip >= CALM ? 4096u * song->bpm / song->calmBpm : 4096; songAt = songNote = 0; songGain = c.gain; }
      }
      if (c.ch != 2) for (auto &x : v) if (x.src && (c.clip < 0 || x.ch == c.ch)) x.leaving = true;
      if (c.clip >= 0 && c.ch != 2) {
        SoundVoice *to = nullptr;
        for (auto &x : v) if (!x.src) { to = &x; break; }
        if (!to) for (auto &x : v) if (x.leaving) { to = &x; break; }
        if (to) {
          *to = SoundVoice();
          to->src = SOUND_DATA + SOUND_CLIPS[c.clip].at;
          to->n = SOUND_CLIPS[c.clip].n;
          to->gain = c.gain; to->ch = c.ch; to->fade = 4096;
        }
      }
      if (!on && c.clip >= 0) {                 // 先送一小段無聲再開功放，開頭才不會啵一聲
        on = true;
        i2s_channel_enable(soundTx);
        memset(out, 0, sizeof(out));
        size_t w;
        i2s_channel_write(soundTx, out, sizeof(out), &w, portMAX_DELAY);
        digitalWrite(PA_EN, HIGH);
        i2s_channel_write(soundTx, out, sizeof(out), &w, portMAX_DELAY);
      }
      quiet = 0;
    }
    if (!on) continue;
    bool any = false;
    for (int i = 0; i < 256; i++) {
      int32_t s = 0;
      for (auto &x : v) if (x.src) { s += x.next(); any = true; }
      if (song) {
        any = true;
        while (songNote < songEnd) {
          const SongNote &n = SONG_NOTES[song->first + songNote];
          if ((n.ms * slow >> 12) * (SOUND_RATE / 1000u) > songAt) break;
          SongVoice *to = nullptr;
          for (auto &x : sv) if (!x.on) { to = &x; break; }
          if (!to) { to = sv; for (auto &x : sv) if (x.hold < to->hold) to = &x; }   // 都在響：換掉最快要結束的
          to->start(n, slow);
          songNote++;
        }
        songAt++;
        if (songNote >= songEnd) song = nullptr;
      }
      int32_t sing = 0;
      for (auto &x : sv) if (x.on) { sing += x.next(); any = true; }
      s += sing * songGain >> 8;
      out[i * 2] = out[i * 2 + 1] = constrain(s, -32000, 32000);
    }
    size_t w;
    i2s_channel_write(soundTx, out, sizeof(out), &w, portMAX_DELAY);
    quiet = any ? 0 : quiet + 1;
    if (quiet > 90) {                           // 安靜約 1.5 秒：關掉功放，省電也不會有底噪
      digitalWrite(PA_EN, LOW);
      i2s_channel_disable(soundTx);
      on = false;
    }
  }
}

bool codecWrite(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(CODEC_ADDR);
  Wire.write(reg); Wire.write(val);
  return Wire.endTransmission() == 0;
}
int codecRead(uint8_t reg) {
  Wire.beginTransmission(CODEC_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom((uint8_t)CODEC_ADDR, (uint8_t)1) != 1) return -1;
  return Wire.read();
}

// 要在 touchInit()（開 I2C）之後呼叫
void soundInit() {
  pinMode(PA_EN, OUTPUT); digitalWrite(PA_EN, LOW);
  pinMode(CODEC_EN, OUTPUT); digitalWrite(CODEC_EN, HIGH);
  delay(20);
  int id = codecRead(0xFD) << 8 | codecRead(0xFE);
  if (id != 0x8311) { Serial.printf("# sound: codec not found (%x)\n", id); return; }

  i2s_chan_config_t cc = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  cc.dma_desc_num = 4; cc.dma_frame_num = 256;
  cc.auto_clear = true;                         // 來不及補資料時放無聲，不會重複同一段
  i2s_std_config_t sc = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(SOUND_RATE),   // MCLK = 256 倍取樣率
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO),
    .gpio_cfg = { .mclk = (gpio_num_t)I2S_MCLK, .bclk = (gpio_num_t)I2S_BCLK, .ws = (gpio_num_t)I2S_WS, .dout = (gpio_num_t)I2S_DOUT, .din = I2S_GPIO_UNUSED, .invert_flags = {} },
  };
  if (i2s_new_channel(&cc, &soundTx, nullptr) != ESP_OK || i2s_channel_init_std_mode(soundTx, &sc) != ESP_OK) { Serial.println("# sound: I2S failed"); return; }

  // ES8311：從 MCLK 取時脈、I2S 16-bit、只開放音（數值和 Espressif 的 es8311 驅動相同，MCLK 4.096 MHz／16 kHz）
  codecWrite(0x00, 0x1F); delay(20);
  static const uint8_t REG[][2] = {
    {0x00, 0x00}, {0x00, 0x80}, {0x01, 0x3F},
    {0x02, 0x00}, {0x03, 0x10}, {0x04, 0x20}, {0x05, 0x00}, {0x06, 0x03}, {0x07, 0x00}, {0x08, 0xFF},
    {0x09, 0x0C}, {0x0A, 0x0C},
    {0x0D, 0x01}, {0x0E, 0x02}, {0x12, 0x00}, {0x13, 0x10}, {0x1C, 0x6A}, {0x37, 0x08},
    {0x32, CODEC_VOLUME},
  };
  bool ok = true;
  for (auto &r : REG) ok &= codecWrite(r[0], r[1]);
  soundQueue = xQueueCreate(8, sizeof(SoundCmd));
  if (!ok || !soundQueue || xTaskCreatePinnedToCore(soundTask, "sound", 4096, nullptr, 5, nullptr, 0) != pdPASS) { Serial.println("# sound: init failed"); return; }
  soundReady = true;
  Serial.println("# sound: ES8311 ready");
}
void soundSend(int clip, uint8_t ch, uint16_t gain) { if (soundReady) { SoundCmd c = {(int16_t)clip, ch, gain}; xQueueSend(soundQueue, &c, 0); } }
#else
void soundInit() { soundReady = true; }
void soundSend(int, uint8_t, uint16_t) {}
#endif

// ---------- 要不要出聲、多大聲 ----------
void playClip(int clip, bool aux) {
  if (!S.sound || S.eco || !S.vol) return;
  float v = S.vol / 100.0f;
  soundSend(clip, aux, (uint16_t)(v * sqrtf(v) * SOUND_CLIPS[clip].gain * SOUND_BOOST));
  Serial.printf("# sound: %s\n", SOUND_CLIPS[clip].name);
}
void soundStop() { soundSend(-1, 0, 0); }
bool canSing() { return S.sound && S.sndPet && !S.eco && S.vol; }
void playSys(int s, bool aux) {
  if (!S.sndSys) return;
  if (!aux) sysAt = millis();
  playClip(SYS_FIRST + s, aux);
}

int soundPet() { return look.active && look.pet < PET_COUNT ? look.pet : 0; }   // 內建貝貝和穿搭版貝貝同一個聲音
uint32_t callAt = 0, humAt = 0;
void humStop() {
  if (!humUntil) return;
  humUntil = 0;
  soundSend(-1, 2, 0);
  Serial.println("# sound: stop");
}
// 叫聲至少隔 0.8 秒；系統音效剛響、深呼吸引導中都不插嘴
void petCall(PetSnd c, uint32_t now) {
  if (humUntil) { if (c != PS_PROTEST) return; humStop(); }     // 哼歌時不插嘴，抗議例外
  if (!S.sndPet || breathing || gig.on || (sysAt && now - sysAt < 1200) || (callAt && now - callAt < 800 && c != PS_PROTEST)) return;
  callAt = now;
  playClip(PET_SOUNDS[soundPet()].first + c, false);
}
void petEffect(int clip) { if (S.sndPet && !breathing && !gig.on && !humUntil) playClip(clip, true); }

// ---------- 才藝表演：唱自己的歌、跟著節拍跳舞 ----------
const PetSong &song() { return PET_SONGS[gig.pet]; }
void showStart(uint32_t now) {
  if (breathing || careActive() || sig.collecting) { tapMsg = "先放鬆，等一下再表演"; tapMsgUntil = now + 2500; return; }
  humStop();
  gig.on = true;
  gig.hum = gig.calm = false;
  gig.at = now;
  gig.pet = soundPet();
  gig.note = canSing() ? song().say : "聲音關著，先跳舞給你看";
  tapMsg = nullptr;
  happyUntil = poutUntil = 0;
  stopMove();
  if (!canSing()) return;
  float v = S.vol / 100.0f;
  soundSend(gig.pet, 2, (uint16_t)(v * sqrtf(v) * 256 * SOUND_BOOST));
  Serial.printf("# sound: %s\n", song().name);
}
void showStop(uint32_t now, bool done) {        // done：演完了，叫一聲謝幕
  if (!gig.on) return;
  gig.on = gig.calm = false;
  idleAt = now + 12000;
  if (gig.hum && done) return;                  // 只哼一句：不用謝幕
  humUntil = 0;
  if (done) { callAt = 0; petCall(PS_HAPPY, now); return; }
  soundSend(-1, 2, 0);
  Serial.println("# sound: stop");
}
// 互動時哼一句自己的歌。dance：跟著節拍小小跳一下；不跳舞時角色照樣做原本的動作（被摸、轉身）
bool humBlocked() { return breathing || careRunning() || careQuiet() || (sig.collecting && !gig.calm); }
void humSing(uint32_t now, bool dance) {
  if (gig.on || humBlocked() || !(dance || canSing())) return;
  gig.at = humAt = now;
  gig.pet = soundPet();
  gig.hum = true;
  gig.calm = false;
  if (dance) { gig.on = true; tapMsg = nullptr; happyUntil = poutUntil = 0; stopMove(); }
  if (!canSing()) return;
  humUntil = now + song().humMs;
  float v = S.vol / 100.0f;
  soundSend(gig.pet + HUM, 2, (uint16_t)(v * sqrtf(v) * 205 * SOUND_BOOST));
  Serial.printf("# sound: %.*s.hum\n", (int)(strchr(song().name, '.') - song().name), song().name);
}
// 建立基準的十秒：輕輕唱、小幅搖擺，讓人放鬆。聲音關著或省電時只搖擺
void calmSing(uint32_t now) {
  gig.on = gig.hum = gig.calm = true;
  gig.at = humAt = now;
  gig.pet = soundPet();
  tapMsg = nullptr;
  happyUntil = poutUntil = 0;
  stopMove();
  if (!canSing()) return;
  humUntil = now + song().calmMs;
  float v = S.vol / 100.0f;
  soundSend(gig.pet + CALM, 2, (uint16_t)(v * sqrtf(v) * 166 * SOUND_BOOST));
  Serial.printf("# sound: %.*s.calm\n", (int)(strchr(song().name, '.') - song().name), song().name);
}
// 開始記錄後半秒（等音效響完）唱起來；拿下手指、重來、記錄完就停
void calmWatch(uint32_t now) {
  static bool was = false;
  static uint32_t at = 0;
  if (sig.collecting != was) {
    was = sig.collecting;
    if (gig.on) showStop(now, gig.calm && now - gig.at >= song().calmMs);
    at = was && !(sig.board && sig.progress > 20) ? now + 500 : 0;   // 螢幕中途才連上就不唱了
  }
  if (!at || now < at) return;
  at = 0;
  if (!breathing && !careActive() && !careQuiet()) { humStop(); calmSing(now); }
}
float showHumMs() { return song().humMs; }
uint32_t gigMs() { return gig.calm ? song().calmMs + 1500u : gig.hum ? song().humMs + 300u : song().ms + 700u; }

void updateShow(uint32_t now) {
  calmWatch(now);
  if (humUntil && now >= humUntil) humUntil = 0;
  if (humUntil && (humBlocked() || !canSing())) humStop();
  if (!gig.on) return;
  wake(now);
  if (breathing || careActive() || (sig.collecting && !gig.calm)) showStop(now, false);
  else if (now - gig.at >= gigMs()) showStop(now, true);
}
const char *showLine(uint32_t now) { return !gig.hum && now - gig.at < 2600 ? gig.note : song().title; }
// 現在是第幾拍
float showBeat(uint32_t now) {
  const PetSong &s = song();
  if (gig.calm) return (now - gig.at) * s.calmBpm / 60000.0f;
  float b = (now - gig.at) * s.bpm / 60000.0f;
  return b < s.rushAt ? b : s.rushAt + (b - s.rushAt) * s.rush / s.bpm;
}
float showLeft(uint32_t now) { return ((int32_t)(gig.at + gigMs() - now)) / 1000.0f; }
float showPace() { return (gig.calm ? song().calmBpm : song().rush) / 60.0f; }   // 結尾時每秒幾拍
float showSway() { return song().sway * (gig.calm ? 0.8f : 1) / 100.0f; }
float showHop() { return song().hop * (gig.calm ? 0.35f : 1) / 100.0f; }
float showTurn(uint32_t now) { return showBeat(now) / song().every; }   // 左右搖了幾個來回

void soundBeat() {
  if (!S.sndHeart || breathing || careQuiet() || sig.collecting || gig.on) return;
  playSys(SS_HEART + level(), true);
}
void soundLook() { if (soundReady) playSys(SS_DONE); }        // 開機時載入角色不算，那時還沒準備好
void soundLink(bool on) {                                     // 訊號不穩一直斷線重連時，10 秒內不重複
  static uint32_t at = 0;
  uint32_t now = millis();
  if (at && now - at < 10000) return;
  at = now;
  playSys(on ? SS_LINK : SS_UNLINK);
}
void soundSettings(const Settings &was) {
  if (gig.on && !canSing()) showStop(millis(), false);
  if (!was.sound && !S.sound) return;
  if (S.eco && !was.eco) {                                    // 進入省電：收一聲，之後安靜
    if (was.sound && was.sndSys) { S.eco = false; playSys(SS_ECO); S.eco = true; }
  } else if (!S.sound || S.eco) soundStop();
  else playSys(SS_SET);
}

// 台詞換了才會進來，所以每件事只響一次
void soundForLine(const char *m) {
  if (careQuiet()) return;   // 安靜陪伴時不出聲
  static const struct { const char *text; uint8_t s; } LINES[] = {
    {"共鳴連結成功", SS_FINGER}, {"正在認識你", SS_BEGIN}, {"記住你的平靜", SS_BASE}, {"想聊聊", SS_INVITE}, {"我陪你一下", SS_INVITE}, {"慢慢吸氣", SS_IN},
    {"慢慢吐氣", SS_OUT6}, {"現在跟剛才比", SS_CALM}, {"起來伸展", SS_STRETCH},
  };
  for (auto &l : LINES) if (strstr(m, l.text)) {
    static uint32_t at[SS_COUNT] = {};
    uint32_t now = millis();
    int s = l.s;
    // 手指接觸不穩、訊號在門檻上下跳時，同一個提示 10 秒內不重複（呼吸除外）
    if (s == SS_OUT6 && BREATH_PATTERNS[S.breath][2] == 4000) s = SS_OUT4;
    else if (s != SS_IN && s != SS_OUT6 && at[s] && now - at[s] < 10000) return;
    at[s] = now;
    playSys(s);
    return;
  }
}

// ---------- 角色動作 → 聲音 ----------
uint32_t soundMs(int clip) { return SOUND_CLIPS[clip].n * 1000ULL / SOUND_RATE; }
uint32_t callMs(PetSnd c) { return soundMs(PET_SOUNDS[soundPet()].first + c); }
// 撒嬌：左右扭一個來回約 1.9 秒，扭滿剛好蓋過叫聲的次數，停在正中間
float coyMs() { return ceilf(callMs(PS_CUDDLE) / 1904.0f) * 1904; }
// 抗議：叫完再鼓著臉一下
uint32_t poutMs() { return max<uint32_t>(1200, callMs(PS_PROTEST) + 500); }

// 看動畫現在演到哪裡，不看是誰觸發的。內建貝貝沒有這些動作，只有被點到會叫（onTap）
void updatePetSound(uint32_t now) {
  static uint8_t was = CLIP_COUNT, hands = 0;
  static uint32_t clipAt = 0, hitAt = 0, moodAt = 0;
  static bool tapped = false, wonder = false;
  static uint8_t lands = 0;
  static float shown = -1;
  static bool loud = false;
  const uint8_t c = pa.clip;
  const bool changed = c != was, touched = lastTouchAt && now - lastTouchAt < 8000;   // 沒人理的時候自己動，保持安靜
  if (changed) clipAt = now;
  const PetSounds &p = PET_SOUNDS[soundPet()];

  if (gest.kind == G_PET && now - gest.since > 120 && hands != G_PET) { hands = G_PET; tapped = true; petCall(PS_PETTED, now); }
  // 摸久一點：叫聲結束後，邊被摸邊哼一句；半分鐘內不重複
  static uint32_t hummed = 0;
  if (gest.kind == G_PET && now - gest.since > 2600 && hummed != gest.since) { hummed = gest.since; if (!humAt || now - humAt > 30000) humSing(now, false); }
  if (gest.kind != G_PET) hands = gest.kind;
  if (gest.hitAt && gest.hitAt != hitAt) {        // 碰到圓框：慢慢貼邊不會有 hitAt
    if (gest.hitAt - hitAt > 250) petEffect(p.first + PS_STEP);
    hitAt = gest.hitAt;
  }
  if (changed && c == CLIP_POUT) petCall(PS_PROTEST, now);
  if (changed && !petHeld()) {
    wonder = c == CLIP_CURIOUS && !scene.linked;
    if (c == CLIP_COY && mv.clip == CLIP_COY && touched && !tapped && !scene.happy) petCall(PS_CUDDLE, now);   // 摸完、點完接著撒嬌時已經叫過了
    if (c == CLIP_COMFORT && (!moodAt || now - moodAt > 30000)) { moodAt = now; petCall(PS_COMFORT, now); }
    if (c < CLIP_SMILE) tapped = false;
  }
  // 好奇可能只是縮起來前的過渡，停一下才出聲
  if (wonder && c == CLIP_CURIOUS && now - clipAt >= 400) {
    wonder = false;
    if (touched || !moodAt || now - moodAt > 30000) { moodAt = now; petCall(PS_CURIOUS, now); }
  }
  if (c == CLIP_POKE) {                            // 被點之後跳兩下，落地在 300、600 ms
    tapped = true;
    if (now - happyStart < 250) lands = 0;
    while (lands < 2 && now - happyStart >= (lands + 1) * 300u) { petEffect(p.first + PS_STEP); lands++; }
  }
  if (mv.clip == CLIP_ACT || mv.clip == CLIP_SHOW) {   // 招牌動作、招牌表演：演到那一格才發聲
    static uint8_t which = CLIP_COUNT;
    const bool web = mv.clip == CLIP_SHOW;
    float k = mv.ms / look.clip[mv.clip].ms;
    if (k < shown || which != mv.clip) shown = -1;
    if (shown < 0) loud = touched;                     // 一開始有人在看，就整段都有聲音
    which = mv.clip;
    const float *at = web ? p.webAt : p.at;
    if (loud) for (int i = 0; i < (web ? p.webCues : p.cues); i++) if (at[i] <= k && at[i] > shown) petEffect((web ? p.web : p.act) + i);
    shown = k;
  } else shown = -1;
  if (changed && c == CLIP_TURN && touched && !humUntil) petCall(PS_CURIOUS, now);
  was = c;
}
