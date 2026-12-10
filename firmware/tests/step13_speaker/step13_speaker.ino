// ============================
// Pin Settings
// ============================
#define PPG_PIN 4
#define GSR_PIN 5
#define PULSE_PIN 6
#define SPEAKER_PIN 8      // → 1 kΩ／100 nF → 33 kΩ／1 kΩ → 1 µF → PAM8403 L（第 3 焊點）

// ============================
// Sound Settings
// ============================
#define TEST_MODE 0        // 1：輪流播放 200／500／1000 Hz；0：PPG／GSR 連動
#define BEEP_TIME 150      // 每次心跳音效長度（ms）
#define MIN_INTERVAL 300   // 有效心跳最短間隔（ms），避免雜訊重複觸發

// ============================
// GSR Range (mV)
// ============================
#define GSR_LOW 450
#define GSR_HIGH 550
#define GSR_HYST 10

const int TONES[3] = {200, 500, 1000};   // GSR 低／中／高 對應的音高（Hz）

float gsrFiltered = 0;
float bpm = 0;
int gsrLevel = 0;
bool lastPulse = LOW;
unsigned long lastBeat = 0;

// GSR 分三級，加遲滯避免在門檻附近來回跳動
int updateLevel(float gsr) {
  if (gsrLevel == 0 && gsr > GSR_LOW + GSR_HYST) gsrLevel = 1;
  else if (gsrLevel == 1 && gsr > GSR_HIGH + GSR_HYST) gsrLevel = 2;
  else if (gsrLevel == 1 && gsr < GSR_LOW - GSR_HYST) gsrLevel = 0;
  else if (gsrLevel == 2 && gsr < GSR_HIGH - GSR_HYST) gsrLevel = 1;
  return gsrLevel;
}

void setup() {
  Serial.begin(115200);
  pinMode(PULSE_PIN, INPUT);
  pinMode(SPEAKER_PIN, OUTPUT);
  gsrFiltered = analogReadMilliVolts(GSR_PIN);
}

void loop() {
#if TEST_MODE
  // 測試模式：200 → 500 → 1000 Hz，各響 1 秒
  for (int i = 0; i < 3; i++) {
    Serial.print("TONE:"); Serial.println(TONES[i]);
    tone(SPEAKER_PIN, TONES[i], 1000);
    delay(1500);
  }
#else
  unsigned long now = millis();

  // 讀取 PPG 與 GSR，GSR 以 EMA 平滑
  float ppg = analogReadMilliVolts(PPG_PIN);
  float gsr = analogReadMilliVolts(GSR_PIN);
  gsrFiltered = 0.95 * gsrFiltered + 0.05 * gsr;
  int level = updateLevel(gsrFiltered);

  // 偵測 PULSE_OUT 上升緣 → 播放一次短音，音高由 GSR 決定
  bool pulse = digitalRead(PULSE_PIN);
  if (pulse == HIGH && lastPulse == LOW) {
    unsigned long interval = now - lastBeat;
    if (lastBeat == 0 || interval >= MIN_INTERVAL) {
      if (lastBeat != 0) bpm = 60000.0 / interval;
      lastBeat = now;
      tone(SPEAKER_PIN, TONES[level], BEEP_TIME);
    }
  }
  lastPulse = pulse;

  // 超過 3 秒沒有心跳，BPM 歸零
  if (lastBeat != 0 && now - lastBeat > 3000) bpm = 0;

  // Serial Plotter
  Serial.print("PPG:");    Serial.print(ppg);
  Serial.print(",GSR:");   Serial.print(gsrFiltered);
  Serial.print(",PULSE:"); Serial.print(pulse ? 1000 : 0);
  Serial.print(",BPM:");   Serial.print(bpm);
  Serial.print(",TONE:");  Serial.println(TONES[level]);

  delay(10);
#endif
}
