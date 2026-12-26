#include "can_bus.h"

#if LEDY_ENABLE_CAN
#include "driver/twai.h"

bool ledyCanBegin(uint8_t txPin, uint8_t rxPin) {
  twai_general_config_t general = TWAI_GENERAL_CONFIG_DEFAULT(
      (gpio_num_t)txPin, (gpio_num_t)rxPin, TWAI_MODE_NORMAL);
  twai_timing_config_t timing = TWAI_TIMING_CONFIG_500KBITS();
  twai_filter_config_t filter = TWAI_FILTER_CONFIG_ACCEPT_ALL();
  if (twai_driver_install(&general, &timing, &filter) != ESP_OK) return false;
  return twai_start() == ESP_OK;
}

bool ledyCanPoll(String &jsonOut) {
  twai_message_t message;
  if (twai_receive(&message, pdMS_TO_TICKS(10)) != ESP_OK) return false;
  // Frame CAN mentah diteruskan sebagai JSON debug. Pemetaan PID Euro 5
  // ditambahkan di sini setelah terverifikasi pada model target.
  jsonOut = "{\"can_id\":" + String(message.identifier) + ",\"len\":" +
            String(message.data_length_code) + "}";
  return true;
}
#else
bool ledyCanBegin(uint8_t, uint8_t) { return false; }
bool ledyCanPoll(String &) { return false; }
#endif
