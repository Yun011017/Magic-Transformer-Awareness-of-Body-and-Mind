#include <Arduino.h>

const int PPG_PIN = 4;
const int GSR_PIN = 5;
const int PULSE_PIN = 6;

void setup() {
  Serial.begin(115200);

  pinMode(PULSE_PIN, INPUT);

  analogReadResolution(12);
  analogSetPinAttenuation(PPG_PIN, ADC_11db);
  analogSetPinAttenuation(GSR_PIN, ADC_11db);
}

void loop() {
  float ppg = analogReadMilliVolts(PPG_PIN);
  float gsr = analogReadMilliVolts(GSR_PIN);
  int pulse = digitalRead(PULSE_PIN);

  Serial.print("PPG:");
  Serial.print(ppg);

  Serial.print("\tGSR:");
  Serial.print(gsr);

  Serial.print("\tPULSE:");
  Serial.println(pulse * 1000);

  delay(20);
}
