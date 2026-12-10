#include <Adafruit_NeoPixel.h>

// ============================
// Pin Settings
// ============================
#define PPG_PIN 4
#define GSR_PIN 5
#define PULSE_PIN 6
#define LED_PIN 9

// ============================
// LED Settings
// ============================
#define LED_COUNT 16
#define MAX_BRIGHTNESS 25
#define MIN_BRIGHTNESS 3
#define FADE_TIME 400

// ============================
// GSR Thresholds (mV)
// ============================
#define GSR_LOW 450
#define GSR_HIGH 550
#define GSR_HYST 10

Adafruit_NeoPixel pixels(
  LED_COUNT,
  LED_PIN,
  NEO_GRB + NEO_KHZ800
);

// ============================
// Variables
// ============================
float gsrFiltered = 0;
float bpm = 0;

bool lastPulse = LOW;
bool beatActive = false;

unsigned long lastBeat = 0;
unsigned long beatStart = 0;
unsigned long lastLEDUpdate = 0;
unsigned long lastSample = 0;

int ppg = 0;
int gsr = 0;

int r = 0;
int g = 0;
int b = 0;

int colorState = 2;
int brightness = MIN_BRIGHTNESS;

// ============================
// GSR Color Control
// ============================
void updateGSRColor() {

  // 遲滯判斷，避免門檻附近頻繁變色
  if (colorState == 1) {
    if (gsrFiltered > GSR_HIGH + GSR_HYST)
      colorState = 3;
    else if (gsrFiltered > GSR_LOW + GSR_HYST)
      colorState = 2;
  }
  else if (colorState == 2) {
    if (gsrFiltered < GSR_LOW - GSR_HYST)
      colorState = 1;
    else if (gsrFiltered > GSR_HIGH + GSR_HYST)
      colorState = 3;
  }
  else {
    if (gsrFiltered < GSR_LOW - GSR_HYST)
      colorState = 1;
    else if (gsrFiltered < GSR_HIGH - GSR_HYST)
      colorState = 2;
  }

  if (colorState == 1) {

    // 低 GSR：青綠色
    r = 40;
    g = 220;
    b = 200;

  }
  else if (colorState == 2) {

    // 中 GSR：粉紅色
    r = 255;
    g = 110;
    b = 190;

  }
  else {

    // 高 GSR：紫色
    r = 170;
    g = 110;
    b = 255;
  }
}

// ============================
// LED Output
// ============================
void updateLED() {

  int red = r * brightness / 255;
  int green = g * brightness / 255;
  int blue = b * brightness / 255;

  for (int i = 0; i < LED_COUNT; i++) {

    pixels.setPixelColor(
      i,
      pixels.Color(red, green, blue)
    );
  }

  pixels.show();
}

// ============================
// Setup
// ============================
void setup() {

  Serial.begin(115200);

  pinMode(PPG_PIN, INPUT);
  pinMode(GSR_PIN, INPUT);
  pinMode(PULSE_PIN, INPUT);

  analogReadResolution(12);

  analogSetPinAttenuation(PPG_PIN, ADC_11db);
  analogSetPinAttenuation(GSR_PIN, ADC_11db);

  pixels.begin();
  pixels.clear();
  pixels.show();

  gsrFiltered = analogReadMilliVolts(GSR_PIN);

  if (gsrFiltered < GSR_LOW)
    colorState = 1;
  else if (gsrFiltered > GSR_HIGH)
    colorState = 3;
  else
    colorState = 2;

  lastPulse = digitalRead(PULSE_PIN);
}

// ============================
// Main Loop
// ============================
void loop() {

  unsigned long now = millis();

  // 1. Read PULSE_OUT
  bool pulse = digitalRead(PULSE_PIN);

  // 2. Detect heartbeat rising edge
  if (pulse == HIGH && lastPulse == LOW) {

    unsigned long interval = now - lastBeat;

    // 排除間隔過短的雜訊
    if (lastBeat == 0 || interval >= 300) {

      if (lastBeat != 0) {
        bpm = 60000.0 / interval;
      }

      lastBeat = now;
      beatStart = now;
      beatActive = true;
    }
  }

  lastPulse = pulse;

  // 3. Heartbeat brightness envelope
  unsigned long elapsed = now - beatStart;

  if (beatActive && elapsed < FADE_TIME) {

    float decay =
      1.0 - (float)elapsed / FADE_TIME;

    brightness = MIN_BRIGHTNESS +
      (MAX_BRIGHTNESS - MIN_BRIGHTNESS)
      * decay;

  }
  else {

    brightness = MIN_BRIGHTNESS;
    beatActive = false;
  }

  // 4. No heartbeat timeout
  if (lastBeat != 0 &&
      now - lastBeat > 3000) {

    bpm = 0;
    lastBeat = 0;
    beatActive = false;
    brightness = MIN_BRIGHTNESS;
  }

  // 5. Sample PPG and GSR every 20ms
  if (now - lastSample >= 20) {

    lastSample = now;

    ppg = analogReadMilliVolts(PPG_PIN);
    gsr = analogReadMilliVolts(GSR_PIN);

    // GSR smoothing
    gsrFiltered =
      0.9 * gsrFiltered +
      0.1 * gsr;

    // Update RGB color
    updateGSRColor();

    // Serial Plotter
    Serial.print("PPG:");
    Serial.print(ppg);

    Serial.print("\tGSR:");
    Serial.print(gsrFiltered, 1);

    Serial.print("\tPULSE:");
    Serial.print(pulse ? 1000 : 0);

    Serial.print("\tBPM:");
    Serial.print(bpm, 1);

    Serial.print("\tLED:");
    Serial.print(brightness * 10);

    Serial.print("\tCOLOR:");
    Serial.println(colorState * 100);
  }

  // 6. Update WS2812B every 10ms
  if (now - lastLEDUpdate >= 10) {

    lastLEDUpdate = now;

    updateLED();
  }
}
