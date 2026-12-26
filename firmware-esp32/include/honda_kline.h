#pragma once
// Protokol diagnostik Honda PGM-FI K-Line, tanpa ketergantungan Arduino supaya
// bisa diuji di komputer (lihat test/host_test.cpp). Harus selaras dengan
// frontend/src/lib/kline.ts.
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

// ECU menjawab tabel yang tidak dimilikinya dengan frame kosong, jadi dicoba satu per satu:
// 0x17 skutik ECU Shindengen (BeAT K25/K81, Vario K60), 0x11 ECU umum, 0x10 ECU lama/kecil.
static const uint8_t LIVE_TABLES[] = {0x17, 0x11, 0x10};
static const uint8_t SENSOR_NOT_FITTED = 0xFF;

struct FaultList {
  uint8_t main[12];
  uint8_t sub[12];
  uint8_t count;
};

inline uint8_t klineChecksum(const uint8_t *b, size_t len) {
  uint8_t sum = 0;
  for (size_t i = 0; i < len; i++) sum += b[i];
  return (uint8_t)(0 - sum);
}

// Request 72 05 cmd arg cs.
inline void buildRequest(uint8_t cmd, uint8_t arg, uint8_t out[5]) {
  out[0] = 0x72; out[1] = 0x05; out[2] = cmd; out[3] = arg;
  out[4] = klineChecksum(out, 4);
}

// Cari frame ECU (awalan 02) yang utuh untuk cmd. Byte di depannya boleh gema
// perintah sendiri atau derau, karena K-Line hanya satu kabel.
inline const uint8_t *findReply(const uint8_t *buf, size_t n, uint8_t cmd, size_t *len) {
  for (size_t i = 0; i + 4 <= n; i++) {
    size_t l = buf[i + 1];
    if (buf[i] != 0x02 || buf[i + 2] != cmd || l < 4 || i + l > n) continue;
    if (klineChecksum(buf + i, l - 1) != buf[i + l - 1]) continue;
    *len = l;
    return buf + i;
  }
  return nullptr;
}

inline bool isLivePayload(uint8_t table, size_t len) {
  if (table == 0x17) return len >= 16;
  if (table == 0x10) return len >= 14;
  return len >= 17;
}

// Halaman kode: 02 0C 73|74 PP lanjut m1 s1 m2 s2 m3 s3 cs. Hasil true bila masih ada halaman.
inline bool addFaultPage(const uint8_t *reply, size_t len, FaultList *list) {
  if (len < 12) return false;
  for (size_t i = 5; i <= 9; i += 2) {
    if ((reply[i] || reply[i + 1]) && list->count < 12) {
      list->main[list->count] = reply[i];
      list->sub[list->count++] = reply[i + 1];
    }
  }
  return reply[4] != 0;
}

inline size_t appendFaults(char *out, size_t cap, size_t at, const char *name, const FaultList &f) {
  at += snprintf(out + at, cap - at, ",\"%s\":[", name);
  for (uint8_t i = 0; i < f.count && at + 12 < cap; i++)
    at += snprintf(out + at, cap - at, "%s\"%u-%u\"", i ? "," : "", f.main[i], f.sub[i]);
  return at + snprintf(out + at, cap - at, "]");
}

// JSON untuk aplikasi. Sensor yang tidak dikirim ECU tidak ditulis sama sekali.
// o2Raw = -1 bila ECU tidak punya tabel O2.
inline bool liveToJson(uint8_t table, const uint8_t *d, size_t len, int o2Raw, bool dtcRead,
                       const FaultList &active, const FaultList &stored, char *out, size_t cap) {
  if (!isLivePayload(table, len)) return false;
  const bool scooter = table == 0x17;
  const bool small = table == 0x10 && len < 17;
  const unsigned rpm = d[0] * 256u + d[1];
  float tps = d[3] / 1.6f;
  if (tps > 100) tps = 100;
  const uint8_t batt = d[scooter || small ? 10 : 12];
  size_t at = snprintf(out, cap, "{\"rpm\":%u,\"tpsVolt\":%.2f,\"tpsDeg\":%.1f,\"battery\":%.1f,\"idle\":%s",
                       rpm, d[2] * 5.0 / 256.0, tps * 0.9, batt / 10.0,
                       rpm > 300 && rpm < 2200 ? "true" : "false");
  uint8_t ect = d[5];
  if (scooter && ect == SENSOR_NOT_FITTED) ect = d[9];
  if (ect != SENSOR_NOT_FITTED) at += snprintf(out + at, cap - at, ",\"ect\":%d", ect - 40);
  if (d[7] != SENSOR_NOT_FITTED) at += snprintf(out + at, cap - at, ",\"iat\":%d", d[7] - 40);
  if (scooter) {
    at += snprintf(out + at, cap - at, ",\"ignitionDeg\":%.1f,\"speedKmh\":%u", d[13] / 2.0 - 64.0, d[15]);
  } else {
    const size_t inj = small ? 11 : 14;
    if (d[9] != SENSOR_NOT_FITTED) at += snprintf(out + at, cap - at, ",\"mapKpa\":%u", d[9]);
    at += snprintf(out + at, cap - at, ",\"injectorMs\":%.2f", (d[inj] * 256u + d[inj + 1]) * 0.004);
    if (!small) at += snprintf(out + at, cap - at, ",\"ignitionDeg\":%.1f,\"speedKmh\":%u", d[16] / 2.0 - 64.0, d[13]);
  }
  if (o2Raw >= 0) at += snprintf(out + at, cap - at, ",\"o2\":%.2f", o2Raw * 5.0 / 256.0);
  at = appendFaults(out, cap, at, "dtcActive", active);
  at = appendFaults(out, cap, at, "dtcHistory", stored);
  at += snprintf(out + at, cap - at, ",\"dtcRead\":%s}", dtcRead ? "true" : "false");
  return at < cap;
}
