#pragma once

#include <Arduino.h>
#include <SPI.h>
#include <RF24.h>

// ESP32 DevKit V1 (classic ESP32). IRQ is not needed for polling.
constexpr uint8_t PIN_CE = 26;
constexpr uint8_t PIN_CSN = 27;
constexpr uint8_t PIN_SCK = 18;
constexpr uint8_t PIN_MISO = 19;
constexpr uint8_t PIN_MOSI = 23;
constexpr uint8_t RADIO_CHANNEL = 76; // 2476 MHz
constexpr uint8_t RADIO_ADDRESS[6] = "ESP32";
constexpr uint32_t PING_MAGIC = 0x45535032UL;

struct PingPacket {
  uint32_t magic;
  uint32_t sequence;
};
static_assert(sizeof(PingPacket) == 8, "Unexpected packet size");

inline bool initRadio(RF24 &radio) {
  SPI.begin(PIN_SCK, PIN_MISO, PIN_MOSI, PIN_CSN);
  if (!radio.begin()) return false;
  radio.setPALevel(RF24_PA_LOW);  // Short-distance bench testing
  radio.setChannel(RADIO_CHANNEL);
  if (!radio.setDataRate(RF24_250KBPS)) return false;
  radio.setAutoAck(true);
  radio.setRetries(5, 5);
  radio.setCRCLength(RF24_CRC_16);
  radio.disableDynamicPayloads();
  radio.setPayloadSize(sizeof(PingPacket));
  return radio.isChipConnected();
}
