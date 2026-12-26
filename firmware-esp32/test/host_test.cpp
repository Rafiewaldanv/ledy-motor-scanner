// Uji protokol di komputer, tanpa ESP32:
//   g++ -std=c++11 -Iinclude test/host_test.cpp -o /tmp/t && /tmp/t
// Frame di bawah adalah rekaman ECU Honda K25 (BeAT FI) dari
// github.com/AutotronicCommunity/Honda_Keihin_KLine_Protocol.
#include <assert.h>
#include "honda_kline.h"

int main() {
  uint8_t req[5];
  buildRequest(0x71, 0x17, req);
  assert(req[4] == 0x01);

  // Gema perintah sendiri di depan balasan harus dilewati.
  const uint8_t live[] = {0x72, 0x05, 0x71, 0x17, 0x01, 0x02, 0x18, 0x71, 0x17, 0x00, 0x00, 0x04, 0x00, 0xff, 0x0a,
                          0xff, 0xff, 0xff, 0xff, 0x7c, 0x00, 0x00, 0x80, 0xa6, 0x00, 0x00, 0x00, 0x00, 0xb3};
  size_t len;
  const uint8_t *r = findReply(live, sizeof(live), 0x71, &len);
  assert(r == live + 5 && len == 24);
  assert(findReply(live, 5, 0x71, &len) == nullptr);              // hanya gema = ECU tidak menjawab
  assert(findReply(live, sizeof(live) - 1, 0x71, &len) == nullptr);  // belum utuh

  const uint8_t empty[] = {0x02, 0x05, 0x71, 0x11, 0x77};
  r = findReply(empty, sizeof(empty), 0x71, &len);
  assert(r && !isLivePayload(0x11, len - 5));  // tabel 11 tidak ada di BeAT

  const uint8_t page[] = {0x02, 0x0c, 0x74, 0x01, 0x00, 0x07, 0x02, 0x0c, 0x01, 0x00, 0x00, 0x67};
  FaultList active = {}, stored = {};
  assert(findReply(page, sizeof(page), 0x74, &len));
  assert(!addFaultPage(page, len, &active) && active.count == 2);

  char json[512];
  assert(liveToJson(0x17, live + 9, 19, -1, true, active, stored, json, sizeof(json)));
  assert(strstr(json, "\"battery\":12.4"));
  assert(strstr(json, "\"dtcActive\":[\"7-2\",\"12-1\"]"));
  assert(!strstr(json, "mapKpa") && !strstr(json, "\"o2\""));
  puts(json);
  puts("OK");
}
