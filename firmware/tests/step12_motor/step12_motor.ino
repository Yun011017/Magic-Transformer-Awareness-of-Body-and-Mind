// ============================
// Pin Settings
// ============================
#define PPG_PIN 4
#define GSR_PIN 5
#define PULSE_PIN 6
#define MOTOR_PIN 7

// ============================
// Motor Settings
// ============================
#define PWM_MIN 102        // 40%，約 2 V，最弱震動
#define PWM_MAX 153        // 60%，約 3 V，不可再調高
#define BUZZ_TIME 150      // 每次心跳震動時間（ms）
#define MIN_INTERVAL 300   // 有效心跳最短間隔（ms），避免雜訊重複觸發

// ============================
// GSR Range (mV)
// ============================
#define GSR_LOW 450
#define GSR_HIGH 550

float gsrFiltered = 0;
float bpm = 0;
bool lastPulse = LOW;
unsigned long lastBeat = 0;
unsigned long buzzStart = 0;
bool buzzing = false;
int motorPWM = 0;

int gsrToPWM(float gsr) {
  // GSR 由低到高，對應震動強度 40%～60%
  float x = (gsr - GSR_LOW) / (GSR_HIGH - GSR_LOW);
  if (x < 0) x = 0;
  if (x > 1) x = 1;
  return PWM_MIN + (int)(x * (PWM_MAX - PWM_MIN));
}

void setup() {
  Serial.begin(115200);
  pinMode(PULSE_PIN, INPUT);
  pinMode(MOTOR_PIN, OUTPUT);
  analogWrite(MOTOR_PIN, 0);
  gsrFiltered = analogReadMilliVolts(GSR_PIN);
}

void loop() {
  unsigned long now = millis();

  // 讀取 PPG 與 GSR，GSR 以 EMA 平滑
  float ppg = analogReadMilliVolts(PPG_PIN);
  float gsr = analogReadMilliVolts(GSR_PIN);
  gsrFiltered = 0.95 * gsrFiltered + 0.05 * gsr;

  // 偵測 PULSE_OUT 上升緣 → 觸發一次震動
  bool pulse = digitalRead(PULSE_PIN);
  if (pulse == HIGH && lastPulse == LOW) {
    unsigned long interval = now - lastBeat;
    if (lastBeat == 0 || interval >= MIN_INTERVAL) {
      if (lastBeat != 0) bpm = 60000.0 / interval;
      lastBeat = now;
      buzzStart = now;
      buzzing = true;
    }
  }
  lastPulse = pulse;

  // 超過 3 秒沒有心跳，BPM 歸零
  if (lastBeat != 0 && now - lastBeat > 3000) bpm = 0;

  // 震動輸出：強度由 GSR 決定，持續 BUZZ_TIME
  if (buzzing && now - buzzStart < BUZZ_TIME) {
    motorPWM = gsrToPWM(gsrFiltered);
  } else {
    buzzing = false;
    motorPWM = 0;
  }
  analogWrite(MOTOR_PIN, motorPWM);

  // Serial Plotter
  Serial.print("PPG:");   Serial.print(ppg);
  Serial.print(",GSR:");  Serial.print(gsrFiltered);
  Serial.print(",PULSE:"); Serial.print(pulse ? 1000 : 0);
  Serial.print(",BPM:");  Serial.print(bpm);
  Serial.print(",MOTOR:"); Serial.println(motorPWM);

  delay(10);
}
