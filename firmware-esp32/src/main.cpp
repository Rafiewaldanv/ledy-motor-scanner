// LEDY MOTOR firmware pendamping ESP32.
// Jalur: soket DLC motor -> K-Line -> IC L9637D -> pembagi tegangan 5V ke 3.3V -> ESP32.
// Data sensor dipancarkan sebagai JSON ringkas lewat BLE Notify dan Wi-Fi WebSocket.
// Lihat README.md proyek untuk skema pinout dan peringatan keselamatan 12V.

#include <Arduino.h>
#include <NimBLEDevice.h>
#include <WebSocketsServer.h>
#include <WiFi.h>

#include "can_bus.h"
#include "honda_kline.h"

// WAJIB GANTI sebelum dipakai di bengkel, minimal 8 karakter. Kata sandi bawaan
// diketahui siapa pun yang membaca kode sumber ini.
#ifndef LEDY_AP_PASSWORD
#define LEDY_AP_PASSWORD "ledymotor123"
#endif

static const uint8_t KLINE_RX_PIN = 16;
static const uint8_t KLINE_TX_PIN = 17;
static const uint8_t CAN_TX_PIN = 21;
static const uint8_t CAN_RX_PIN = 22;

static const char *BLE_SERVICE_UUID = "12345678-1234-1234-1234-1234567890ab";
static const char *BLE_CHAR_UUID = "12345678-1234-1234-1234-1234567890ac";

static NimBLECharacteristic *bleCharacteristic = nullptr;
static WebSocketsServer webSocket(81);
static uint8_t liveTable = 0;  // 0 = ECU belum menjawab
static uint8_t misses = 0;
static bool dtcRead = false;
static FaultList activeFaults = {};
static FaultList storedFaults = {};
static uint32_t lastPollMs = 0;
static uint32_t lastFaultMs = 0;
static volatile bool clearRequested = false;  // diisi callback BLE/WebSocket, dikerjakan di loop()

static uint8_t rx[96];

static void broadcast(const char *json) {
  if (bleCharacteristic) {
    bleCharacteristic->setValue((const uint8_t *)json, strlen(json));
    bleCharacteristic->notify();
  }
  webSocket.broadcastTXT(json);
}

// Kirim satu request lalu tunggu balasan ECU yang utuh. nullptr bila tidak dijawab.
static const uint8_t *transact(uint8_t cmd, uint8_t arg, size_t *len, uint32_t timeoutMs = 300) {
  while (Serial2.available()) Serial2.read();
  uint8_t request[5];
  buildRequest(cmd, arg, request);
  Serial2.write(request, sizeof(request));
  Serial2.flush();
  size_t count = 0;
  const uint32_t start = millis();
  while (millis() - start < timeoutMs && count < sizeof(rx)) {
    if (!Serial2.available()) { delay(1); continue; }
    rx[count++] = (uint8_t)Serial2.read();
    const uint8_t *reply = findReply(rx, count, cmd, len);
    if (reply) return reply;
  }
  return nullptr;
}

static bool hondaInit() {
  // Wake-up: TX low 70 ms, high 130 ms, lalu baud 10400 bps.
  Serial2.end();
  pinMode(KLINE_TX_PIN, OUTPUT);
  digitalWrite(KLINE_TX_PIN, LOW);
  delay(70);
  digitalWrite(KLINE_TX_PIN, HIGH);
  delay(130);
  Serial2.begin(10400, SERIAL_8N1, KLINE_RX_PIN, KLINE_TX_PIN);

  const uint8_t wakeup[] = {0xFE, 0x04, 0x72, 0x8C};
  Serial2.write(wakeup, sizeof(wakeup));
  Serial2.flush();
  delay(100);  // balasan 0E 04 72 7C tidak wajib, buffer dibuang oleh transact

  size_t len;
  if (!transact(0x00, 0xF0, &len)) return false;  // ekspektasi 02 04 00 FA
  for (uint8_t table : LIVE_TABLES) {
    const uint8_t *reply = transact(0x71, table, &len);
    if (reply && len >= 5 && isLivePayload(table, len - 5)) {
      liveTable = table;
      misses = 0;
      lastFaultMs = 0;
      Serial.printf("ECU menjawab, data mesin di tabel %02X.\n", table);
      return true;
    }
  }
  return false;
}

static bool readFaults(uint8_t cmd, FaultList *out) {
  FaultList list = {};
  for (uint8_t page = 1; page <= 15; page++) {
    size_t len;
    const uint8_t *reply = transact(cmd, page, &len);
    if (!reply || len < 12) return false;
    if (!addFaultPage(reply, len, &list)) break;
  }
  *out = list;
  return true;
}

static void clearFaults() {
  // ECU menjawab status 1 (mulai), lalu perintah diulang sekali untuk menyelesaikan.
  const char *result = "sent";
  size_t len;
  const uint8_t *reply = transact(0x60, 0x03, &len, 1000);
  if (reply) {
    result = reply[3] == 1 ? "acked" : "rejected";
    if (reply[3] == 1) {
      delay(400);
      transact(0x60, 0x03, &len, 1000);
    }
  }
  char json[64];
  snprintf(json, sizeof(json), "{\"ack\":\"clear_dtc\",\"result\":\"%s\"}", result);
  broadcast(json);
  lastFaultMs = 0;  // baca ulang kode segera, aplikasi menampilkan keadaan ECU sebenarnya
}

static void onCommand(const char *text, size_t len) {
  if (String(text, len).indexOf("clear_dtc") >= 0) clearRequested = true;
}

class CommandCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic *ch) override {
    std::string value = ch->getValue();
    onCommand(value.data(), value.size());
  }
};

void setup() {
  Serial.begin(115200);

  NimBLEDevice::init("LEDY MOTOR ESP32");
  NimBLEDevice::setMTU(517);  // satu JSON harus muat dalam satu notify
  NimBLEServer *server = NimBLEDevice::createServer();
  server->advertiseOnDisconnect(true);
  NimBLEService *service = server->createService(BLE_SERVICE_UUID);
  bleCharacteristic = service->createCharacteristic(
      BLE_CHAR_UUID, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::NOTIFY);
  bleCharacteristic->setCallbacks(new CommandCallbacks());
  service->start();
  NimBLEAdvertising *advertising = NimBLEDevice::getAdvertising();
  advertising->addServiceUUID(BLE_SERVICE_UUID);
  advertising->start();

  WiFi.mode(WIFI_AP);
  WiFi.softAP("LEDY-MOTOR", LEDY_AP_PASSWORD);
  webSocket.begin();
  webSocket.onEvent([](uint8_t, WStype_t type, uint8_t *payload, size_t length) {
    if (type == WStype_TEXT) onCommand((const char *)payload, length);
  });
  Serial.print("AP LEDY-MOTOR, WebSocket ws://");
  Serial.print(WiFi.softAPIP());
  Serial.println(":81/");

  ledyCanBegin(CAN_TX_PIN, CAN_RX_PIN);
}

void loop() {
  webSocket.loop();

  String canJson;
  if (ledyCanPoll(canJson)) broadcast(canJson.c_str());

  // Polling dijaga di bawah 2 detik supaya ECU tidak tidur.
  if (millis() - lastPollMs < 300) return;
  lastPollMs = millis();

  if (!liveTable && !hondaInit()) {
    if (clearRequested) {
      clearRequested = false;
      broadcast("{\"ack\":\"clear_dtc\",\"result\":\"sent\"}");
    }
    broadcast("{\"status\":\"no_ecu\"}");
    return;
  }
  if (clearRequested) {
    clearRequested = false;
    clearFaults();
  }
  if (lastFaultMs == 0 || millis() - lastFaultMs > 5000) {
    FaultList active, stored;
    if (readFaults(0x74, &active) && readFaults(0x73, &stored)) {
      activeFaults = active;
      storedFaults = stored;
      dtcRead = true;
    }
    lastFaultMs = millis();
  }

  size_t len;
  const uint8_t *reply = transact(0x71, liveTable, &len);
  if (!reply) {
    if (++misses >= 3) {  // kontak OFF atau soket lepas
      liveTable = 0;
      dtcRead = false;
      activeFaults = {};
      storedFaults = {};
    }
    return;
  }
  misses = 0;
  uint8_t live[40];
  const size_t liveLen = min(len - 5, sizeof(live));
  memcpy(live, reply + 4, liveLen);  // rx dipakai lagi oleh pembacaan O2
  const uint8_t *o2 = transact(0x71, 0x20, &len);
  char json[512];
  if (liveToJson(liveTable, live, liveLen, o2 && len >= 8 ? o2[4] : -1, dtcRead,
                 activeFaults, storedFaults, json, sizeof(json))) {
    broadcast(json);
  }
}
