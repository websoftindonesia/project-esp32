#include <Arduino.h>
#include "radio_config.h"

// Optional second ESP32 + RF24 node. A hardware ACK is sent by the radio.
RF24 radio(PIN_CE, PIN_CSN);
bool ready = false;

void setup() {
  Serial.begin(115200);
  ready = initRadio(radio);
  if (!ready) {
    Serial.println("RF24 not detected. Power off and check supply / SPI.");
    return;
  }
  radio.openReadingPipe(1, RADIO_ADDRESS);
  radio.startListening();
  Serial.println("Receiver ready, waiting for test packets.");
}

void loop() {
  if (ready && radio.available()) {
    PingPacket packet{};
    radio.read(&packet, sizeof(packet));
    if (packet.magic == PING_MAGIC) {
      Serial.printf("Received ping #%lu\n", (unsigned long)packet.sequence);
    }
  }
  delay(2);
}
