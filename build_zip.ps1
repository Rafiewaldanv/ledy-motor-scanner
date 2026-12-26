# Jalankan dari folder induk proyek: .\ledy-motor\build_zip.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$zip = Join-Path $root "ledy-motor.zip"
if (Test-Path $zip) { Remove-Item $zip }
$staging = Join-Path $env:TEMP "ledy-motor-pack"
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
Copy-Item $PSScriptRoot (Join-Path $staging "ledy-motor") -Recurse
Remove-Item (Join-Path $staging "ledy-motor\.env") -ErrorAction SilentlyContinue
Remove-Item (Join-Path $staging "ledy-motor\frontend\node_modules") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $staging "ledy-motor\frontend\dist") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $staging "ledy-motor\backend\.venv") -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $staging "ledy-motor\firmware-esp32\.pio") -Recurse -Force -ErrorAction SilentlyContinue
Get-ChildItem (Join-Path $staging "ledy-motor") -Recurse -Directory -Force |
  Where-Object { $_.Name -in @("__pycache__", ".pytest_cache") } |
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
Get-ChildItem (Join-Path $staging "ledy-motor") -Filter "*.zip" -File |
  Remove-Item -Force -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $staging "ledy-motor") -DestinationPath $zip
Write-Host "Selesai: $zip"
