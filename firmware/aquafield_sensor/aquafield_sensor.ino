/*
  AquaField — ESP32 tuproq namligi sensori
  ----------------------------------------
  Qurilmalar:
    - ESP32 DevKit v1
    - Sig'imli tuproq namligi sensori v1.2 (analog chiqish -> GPIO34)
    - DS18B20 harorat datchigi (ixtiyoriy, ma'lumot -> GPIO4, 4.7 kOm pull-up)
  Kutubxonalar (Arduino IDE -> Library Manager):
    - OneWire, DallasTemperature (faqat DS18B20 ishlatilsa)
  Har 15 daqiqada o'lchab, AquaField serveriga JSON yuboradi.
*/
#include <WiFi.h>
#include <HTTPClient.h>
#define USE_DS18B20 1
#if USE_DS18B20
#include <OneWire.h>
#include <DallasTemperature.h>
#endif

// ---------- SOZLAMALAR ----------
const char* WIFI_SSID   = "WIFI_NOMI";
const char* WIFI_PASS   = "WIFI_PAROLI";
const char* SERVER_URL  = "http://192.168.1.100:8000/api/sensor"; // kompyuteringiz IP manzili
const char* SENSOR_TOKEN = "aquafield-demo-token";                // .env dagi SENSOR_TOKEN
const char* DEVICE_ID   = "esp32-dala1";
const int   FIELD_ID    = 1;                                       // ilovadagi dala raqami
const uint32_t SLEEP_MIN = 15;

// Kalibrovka: sensorni quruq havoda va suvga botirib o'qing, qiymatlarni shu yerga yozing
const int RAW_DRY = 3200;   // quruq (havoda)
const int RAW_WET = 1350;   // to'liq ho'l (suvda)
const float THETA_MAX = 45.0; // to'yingan tuproqning hajmiy namligi, %

const int PIN_SOIL = 34;
const int PIN_TEMP = 4;
// --------------------------------

#if USE_DS18B20
OneWire oneWire(PIN_TEMP);
DallasTemperature tempSensor(&oneWire);
#endif

int readSoilRaw() {
  long sum = 0;
  for (int i = 0; i < 20; i++) { sum += analogRead(PIN_SOIL); delay(20); }
  return sum / 20;
}

float rawToTheta(int raw) {
  float t = (float)(RAW_DRY - raw) / (float)(RAW_DRY - RAW_WET);
  if (t < 0) t = 0; if (t > 1) t = 1;
  return t * THETA_MAX;   // hajmiy namlik, %
}

bool connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(500);
  return WiFi.status() == WL_CONNECTED;
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
#if USE_DS18B20
  tempSensor.begin();
#endif
  int raw = readSoilRaw();
  float theta = rawToTheta(raw);
  float temp = NAN;
#if USE_DS18B20
  tempSensor.requestTemperatures();
  temp = tempSensor.getTempCByIndex(0);
  if (temp == DEVICE_DISCONNECTED_C) temp = NAN;
#endif
  Serial.printf("raw=%d theta=%.1f%% temp=%.1fC\n", raw, theta, temp);

  if (connectWiFi()) {
    HTTPClient http;
    http.begin(SERVER_URL);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Token", SENSOR_TOKEN);
    String body = String("{\"device_id\":\"") + DEVICE_ID + "\",\"field_id\":" + FIELD_ID +
                  ",\"moisture\":" + String(theta, 1) +
                  (isnan(temp) ? String("") : String(",\"temp\":") + String(temp, 1)) + "}";
    int code = http.POST(body);
    Serial.printf("POST %d\n", code);
    http.end();
  } else {
    Serial.println("Wi-Fi ulanmadi");
  }
  esp_sleep_enable_timer_wakeup((uint64_t)SLEEP_MIN * 60ULL * 1000000ULL);
  esp_deep_sleep_start();   // batareyani tejash: uyquga ketadi, keyin qayta setup()
}

void loop() {}
