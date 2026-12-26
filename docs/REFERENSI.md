# Referensi desain dan fitur LEDY MOTOR

Riset dilakukan 24 Desember 2026. Pola yang diambil adalah pola alat diagnostik
yang benar-benar dipakai mekanik, bukan pola dashboard startup.

## Sumber yang dibaca

1. Honda Diag, aplikasi diagnostik Honda Android open source.
   https://github.com/brstic/honda-diag/
   Pola yang diambil: live data sebagai tile angka dengan min/max dan sparkline,
   fault code dengan pola kedipan MIL dan freeze frame, guided test yang dinilai
   hasilnya (sweep TPS, aki/starter/pengisian, O2), record ke CSV, demo mode
   tanpa motor, dan model picker yang jelas.
2. Motorcycle-Diag-Tool, dashboard diagnostik motor ELM327.
   https://github.com/phccoder/Motorcycle-Diag-Tool
   Pola yang diambil: gauge utama untuk RPM, kecepatan, suhu, dan beban mesin,
   panel data sekunder untuk IAT, MAP, dan tegangan aki, serta simulator bawaan.
3. SmartFI-Diag-Universal, scanner ESP32 untuk Honda PGM-FI dan Yamaha.
   https://github.com/josapratama/SmartFI-Diag-Universal
   Pola yang diambil: tingkatan kompatibilitas yang jujur per merek dan protokol,
   filter EMA anti noise, kalibrasi TPS, dan unduh log CSV dari dashboard web.
4. Torque Pro dan OBD2 Scanner PRO, aplikasi OBD2 arus utama.
   https://apps.apple.com/ci/app/torque-pro-obd2-car-scanner/id6504351894?l=en-GB
   Pola yang diambil: dashboard instrumen dengan tachometer besar, grafik
   multi-parameter, ambang peringatan, logging dan playback, freeze frame.
5. Tabel kode MIL Honda Indonesia 1 sampai 91 kedipan.
   https://cv.cm/en/manuals/honda-motor-mil-codes-id/
   Dipakai untuk memeriksa seed kamus MIL: 1 MAP, 7 EOT/ECT, 8 TP, 9 IAT,
   11 VS, 12 injektor, 21 O2, 29 IACV, 33 ECM, 52 CKP, 54 BAS.
6. Tabel DTC Honda PGM-FI dengan padanan kode OBD.
   https://bikestudio.io/ecu/kode-error-honda?lang=en
   Dipakai untuk padanan MIL ke P0xxx, misalnya 8-1 sama dengan P0122 dan
   21-1 sama dengan P0131, serta pola kedipan panjang untuk puluhan.

7. Protokol K-Line Honda Keihin, termasuk rekaman ECU BeAT K25.
   https://github.com/AutotronicCommunity/Honda_Keihin_KLine_Protocol
   Dipakai untuk tes otomatis: tabel 11 kosong di BeAT, data ada di tabel 17.
8. Peta data ECU Winner 150, sebagai pembanding kedua tabel 11.
   https://github.com/phduc775-png/Honda-Winner-150-2016---K-Line-ECU-Telemetry-Protocol

Posisi byte tabel 11, 17, dan 10 serta perintah 73, 74, dan 60 mengikuti nomor 1 (lisensi MIT).

## Keputusan desain

- Satu langkah, satu tombol utama. Kartu langkah di atas menentukan tombol berikutnya.
- Oranye merek hanya untuk aksi utama dan pilihan aktif. Permukaan kerja netral supaya
  hijau, kuning, dan merah tetap bermakna di bawah matahari.
- Status selalu titik warna plus kata, tidak pernah warna saja.
- Tombol minimal 48 px, teks isi 15-16 px, huruf Poppins dan angka JetBrains Mono.
- Satu sensor satu grafik. Dua skala dalam satu bidang membuat hubungan palsu.
- Pola kedipan MIL digambar sama seperti di speedometer.
- Kode yang belum terbaca ditulis belum terbaca, tidak pernah ditulis nol.
