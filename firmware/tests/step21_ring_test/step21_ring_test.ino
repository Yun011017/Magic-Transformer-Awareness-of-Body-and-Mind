// STEP 21：燈環診斷（不改電路，只換送資料的方式）
//
// 輪流用 5 種方式送資料，每種先震動 N 下表示編號，再整圈亮 紅 → 綠 → 藍 各 3 秒，全暗 2 秒。
// 正常：每個顏色都是 16 顆同色、同亮度。看哪幾號正常，就知道問題出在哪、正式韌體該用哪一種。
//
//   編號  Wi-Fi  RMT 記憶體  0 的高電位  說明
//   1     關     1 塊        400 ns      和 Adafruit NeoPixel 函式庫相同（正式韌體原本的方式）
//   2     關     4 塊        300 ns      新版 WS2812B 規格的 0 上限是 380 ns
//   3     關     4 塊        225 ns      再短一點
//   4     開     1 塊        400 ns      同 1，但開熱點，看是不是 Wi-Fi 中斷打亂資料
//   5     開     4 塊        300 ns      同 2，但開熱點
//
// 開發板設定和 magic_transformer 相同，不需要其他函式庫。
#include <Arduino.h>
#include <WiFi.h>

#define LED_PIN 9
#define LED_COUNT 16
#define LEVEL 25            // 亮度，和正式韌體的上限相同
#define MOTOR_PIN 7
#define MOTOR_PWM 153       // 60%，不可再調高
#define TICK_HZ 40000000    // 25 ns

struct Method {
  bool wifi;
  rmt_reserve_memsize_t mem;
  uint16_t t0h, t0l, t1h, t1l;   // ns
};
const Method METHODS[] = {
  {false, RMT_MEM_NUM_BLOCKS_1, 400, 800, 800, 400},
  {false, RMT_MEM_NUM_BLOCKS_4, 300, 950, 800, 450},
  {false, RMT_MEM_NUM_BLOCKS_4, 225, 1025, 700, 550},
  {true, RMT_MEM_NUM_BLOCKS_1, 400, 800, 800, 400},
  {true, RMT_MEM_NUM_BLOCKS_4, 300, 950, 800, 450},
};
const int METHOD_COUNT = sizeof(METHODS) / sizeof(METHODS[0]);

rmt_data_t symbols[LED_COUNT * 24];

// 整圈送同一個顏色
void sendColor(const Method& m, uint8_t r, uint8_t g, uint8_t b) {
  uint32_t grb = ((uint32_t)g << 16) | ((uint32_t)r << 8) | b;
  for (int i = 0; i < LED_COUNT * 24; i++) {
    bool one = grb & (1UL << (23 - i % 24));
    symbols[i].level0 = 1;
    symbols[i].duration0 = (one ? m.t1h : m.t0h) / 25;
    symbols[i].level1 = 0;
    symbols[i].duration1 = (one ? m.t1l : m.t0l) / 25;
  }
  rmtWrite(LED_PIN, symbols, LED_COUNT * 24, RMT_WAIT_FOR_EVER);
}

// 和正式韌體一樣每 20 ms 重送一次
void hold(const Method& m, uint8_t r, uint8_t g, uint8_t b, uint32_t ms) {
  uint32_t t0 = millis();
  while (millis() - t0 < ms) {
    sendColor(m, r, g, b);
    delay(20);
  }
}

void buzz(int n) {
  for (int i = 0; i < n; i++) {
    analogWrite(MOTOR_PIN, MOTOR_PWM);
    delay(200);
    analogWrite(MOTOR_PIN, 0);
    delay(300);
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("# ring test boot");
  pinMode(MOTOR_PIN, OUTPUT);
  analogWrite(MOTOR_PIN, 0);
}

void loop() {
  for (int i = 0; i < METHOD_COUNT; i++) {
    const Method& m = METHODS[i];
    if (m.wifi) WiFi.softAP("RingTest", "12345678", 1);
    else WiFi.mode(WIFI_OFF);
    if (m.wifi) WiFi.setTxPower(WIFI_POWER_8_5dBm);

    bool ok = rmtInit(LED_PIN, RMT_TX_MODE, m.mem, TICK_HZ);
    Serial.printf("# method %d wifi %d init %s\n", i + 1, m.wifi, ok ? "ok" : "FAILED");
    if (!ok) { delay(2000); continue; }
    hold(m, 0, 0, 0, 200);
    buzz(i + 1);
    delay(500);
    Serial.println("# red");
    hold(m, LEVEL, 0, 0, 3000);
    Serial.println("# green");
    hold(m, 0, LEVEL, 0, 3000);
    Serial.println("# blue");
    hold(m, 0, 0, LEVEL, 3000);
    hold(m, 0, 0, 0, 2000);
    rmtDeinit(LED_PIN);
  }
}
