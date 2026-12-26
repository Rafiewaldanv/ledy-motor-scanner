#pragma once
#include <Arduino.h>

// Slot modular CAN Bus Euro 5 (soket 6 pin ISO 19689) via SN65HVD230.
// Aktifkan dengan -DLEDY_ENABLE_CAN=1 di platformio.ini setelah wiring
// CAN_H dan CAN_L terpasang. Protokol diagnostik Euro 5 belum diaktifkan
// pada versi ini dan wajib diverifikasi di unit asli sebelum dipakai vonis.
bool ledyCanBegin(uint8_t txPin, uint8_t rxPin);
bool ledyCanPoll(String &jsonOut);
