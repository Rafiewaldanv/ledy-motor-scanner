#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rm -f ledy-motor.zip
zip -r ledy-motor.zip ledy-motor \
  -x "ledy-motor/.env" \
  -x "ledy-motor/frontend/node_modules/*" \
  -x "ledy-motor/frontend/dist/*" \
  -x "ledy-motor/backend/.venv/*" \
  -x "*/__pycache__/*" \
  -x "*/.pytest_cache/*" \
  -x "ledy-motor/*.zip" \
  -x "ledy-motor/firmware-esp32/.pio/*"
echo "Selesai: ledy-motor.zip"
