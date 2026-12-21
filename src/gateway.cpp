#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <LittleFS.h>
#include "radio_config.h"

// Local bench-test credentials: change before flashing for your device.
constexpr char AP_SSID[] = "ESP32-IoT-Lab";
constexpr char AP_PASSWORD[] = "esp32-lab-2026";
constexpr uint8_t AP_CHANNEL = 1;
constexpr uint8_t OUTPUT_PIN = 2;
constexpr uint32_t PING_INTERVAL_MS = 1500;

WebServer server(80);
RF24 radio(PIN_CE, PIN_CSN);

bool fsReady = false;
bool radioReady = false;
bool outputOn = false;
uint32_t sent = 0, acknowledged = 0, lastPingAt = 0;
int32_t lastAckMs = -1;
bool lastPingAck = false;

String boolJson(bool value) { return value ? "true" : "false"; }

void sendStatus() {
  const bool chipConnected = radioReady && radio.isChipConnected();
  String json;
  json.reserve(400);
  json = "{\"radio_ready\":" + boolJson(chipConnected);
  json += ",\"output_on\":" + boolJson(outputOn);
  json += ",\"uptime_s\":" + String(millis() / 1000UL);
  json += ",\"clients\":" + String(WiFi.softAPgetStationNum());
  json += ",\"ip\":\"" + WiFi.softAPIP().toString() + "\"";
  json += ",\"ssid\":\"" + String(AP_SSID) + "\"";
  json += ",\"channel\":" + String(RADIO_CHANNEL);
  json += ",\"sent\":" + String(sent);
  json += ",\"acknowledged\":" + String(acknowledged);
  json += ",\"failed\":" + String(sent - acknowledged);
  json += ",\"last_ping_ack\":" + (sent ? boolJson(lastPingAck) : String("null"));
  json += ",\"last_ack_ms\":" + (lastAckMs >= 0 ? String(lastAckMs) : String("null"));
  json += ",\"battery_percent\":null,\"battery_voltage\":null}";
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", json);
}

void respondError(int code, const char *message) {
  server.sendHeader("Cache-Control", "no-store");
  server.send(code, "application/json", String("{\"error\":\"") + message + "\"}");
}

// Require an explicit same-origin custom header for local control.
// No CORS headers are served, so a different-origin browser cannot send it.
bool allowControl() {
  if (server.header("X-ESP32-Control") != "1") {
    respondError(403, "Control header required");
    return false;
  }
  return true;
}

void serveAsset(const char *path, const char *mime) {
  if (!fsReady || !LittleFS.exists(path)) {
    server.send(503, "text/plain", "Upload LittleFS data using: pio run -e gateway -t uploadfs");
    return;
  }
  File file = LittleFS.open(path, "r");
  if (!file) {
    server.send(500, "text/plain", "Cannot open file");
    return;
  }
  server.streamFile(file, mime);
  file.close();
}

void handleOutput() {
  if (!allowControl()) return;
  if (!server.hasArg("state") || (server.arg("state") != "on" && server.arg("state") != "off")) {
    respondError(400, "Use state=on or state=off");
    return;
  }
  outputOn = server.arg("state") == "on";
  digitalWrite(OUTPUT_PIN, outputOn ? HIGH : LOW);
  sendStatus();
}

void handlePing() {
  if (!allowControl()) return;
  if (!radioReady || !radio.isChipConnected()) {
    respondError(503, "RF24 module unavailable");
    return;
  }
  if (sent && uint32_t(millis() - lastPingAt) < PING_INTERVAL_MS) {
    respondError(429, "Wait 1.5 seconds between tests");
    return;
  }
  lastPingAt = millis();
  PingPacket packet = {PING_MAGIC, ++sent};
  const uint32_t start = millis();
  lastPingAck = radio.write(&packet, sizeof(packet));
  if (lastPingAck) {
    ++acknowledged;
    lastAckMs = int32_t(millis() - start);
  } else {
    lastAckMs = -1;
  }
  Serial.printf("Ping #%lu: %s\n", (unsigned long)sent, lastPingAck ? "ACK" : "NO ACK");
  sendStatus();
}

void setup() {
  Serial.begin(115200);
  pinMode(OUTPUT_PIN, OUTPUT);
  digitalWrite(OUTPUT_PIN, LOW);

  fsReady = LittleFS.begin(false); // Do not erase files automatically if mounting fails
  if (!fsReady) Serial.println("LittleFS not mounted; upload filesystem image.");

  radioReady = initRadio(radio);
  if (radioReady) {
    radio.openWritingPipe(RADIO_ADDRESS);
    radio.stopListening();
  }
  Serial.printf("RF24: %s\n", radioReady ? "ready" : "not detected");

  WiFi.mode(WIFI_AP);
  if (!WiFi.softAP(AP_SSID, AP_PASSWORD, AP_CHANNEL)) {
    Serial.println("Could not initialize Wi-Fi AP");
    return;
  }
  Serial.print("Dashboard: http://");
  Serial.println(WiFi.softAPIP());

  const char *headerKeys[] = {"X-ESP32-Control"};
  server.collectHeaders(headerKeys, 1);
  server.on("/", HTTP_GET, []() { serveAsset("/index.html", "text/html; charset=utf-8"); });
  server.on("/style.css", HTTP_GET, []() { serveAsset("/style.css", "text/css; charset=utf-8"); });
  server.on("/script.js", HTTP_GET, []() { serveAsset("/script.js", "application/javascript; charset=utf-8"); });
  server.on("/api/status", HTTP_GET, sendStatus);
  server.on("/api/output", HTTP_POST, handleOutput);
  server.on("/api/ping", HTTP_POST, handlePing);
  server.onNotFound([]() { respondError(404, "Route not found"); });
  server.begin();
}

void loop() {
  server.handleClient();
  delay(2);
}
