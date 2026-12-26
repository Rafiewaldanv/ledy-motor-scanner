# LEDY MOTOR

Aplikasi scanner motor injeksi dan asisten diagnosa AI untuk bengkel pribadi.
100 persen self-hosted di komputer atau server bengkel sendiri memakai Docker Compose.
Tidak ada ketergantungan pada layanan, SDK, auth, hosting, atau database pihak mana pun
selain Google Gemini untuk fitur analisa AI opsional, dan itu pun lewat backend milik sendiri.

## Bisa untuk motor apa saja?

Daftar ini juga ditampilkan di aplikasi pada layar **Alat**, bagian Motor yang didukung, lengkap dengan pencarian nama motor.

| Status | Motor | Keterangan |
| --- | --- | --- |
| Profil siap pakai (3 profil) | Honda BeAT eSP K81 (2016-2019), Honda Vario 125 eSP K60 (2015-2018), Honda Revo FI 2017 (profil pembanding) | Profil, ambang normal, kamus DTC, dan simulator sudah disiapkan. Tinggal pilih model lalu scan. Revo FI 2017 dipakai juga sebagai pembanding standar antar motor karena idle resminya 1300-1500 rpm, berbeda dari BeAT dan Vario. |
| Protokol sama, verifikasi mapping | Honda BeAT FI/eSP, Scoopy FI/eSP, Vario 110/125/150 eSP, PCX 150 K97, ADV 150 awal, Supra X 125 FI, Blade 125 FI, Verza, MegaPro FI, CB150R, CBR150R, Sonic 150R, Supra GTR, CRF150L | Jalur Honda PGM-FI K-Line Keihin yang sama. Pilih profil terdekat, lalu cocokkan mapping byte dan ambang normal dengan service manual model tersebut sebelum vonis komponen. |
| Adapter disiapkan, belum aktif | Yamaha injeksi K-Line (Mio M3, Fino 125, NMAX dan Aerox generasi awal, MX King, Vixion, R15 awal) dan Euro 5 soket 6 pin CAN Bus ISO 19689 | Struktur ConnectionManager dan slot firmware ESP32 plus SN65HVD230 sudah modular, tetapi protokolnya belum diaktifkan dan belum terverifikasi di unit asli. |
| Belum didukung | Motor karburator, Suzuki injeksi, Kawasaki injeksi, motor listrik | Karburator tidak punya ECM. Merek lain memakai protokol dan soket diagnostik berbeda. |

Menambah model Honda baru: salin satu file JSON di `frontend/src/data/profiles/`, ubah nama model
dan ambang normalnya sesuai service manual, lalu daftarkan di `frontend/src/data/profiles.ts`.
Tidak perlu mengubah kode inti.

## Alur pakai

Layar Periksa selalu menunjukkan satu langkah berikutnya:

1. **Motor**: pilih model, kondisi mesin, dan odometer.
2. **Sambung**: Bluetooth, Wi-Fi alat, atau kabel USB.
3. **Rekam**: data mesin 5 detik. Kode kerusakan terbaca bersamaan.
4. **Analisa**: isi keluhan, lalu minta analisa AI atau simpan tanpa AI.
5. **Simpan**: catat penyebab asli. Tombol **Motor berikutnya** mengosongkan data motor sebelumnya.

Menu bawah di HP: Periksa, Kode, Analisa, Jurnal, Alat. Tema gelap, bunyi, dan
jaga layar ada di tombol titik tiga kanan atas.

Tes tambahan di layar Periksa: tes aki tiga tahap, tes sensor gas (TPS), grafik,
rekam panjang untuk test ride, patokan motor sehat, dan cek fisik.

Parameter yang tidak dikirim ECU ditulis di bawah daftar sensor, bukan ditampilkan
sebagai nol. Data simulator selalu diberi tanda `(simulator)` di jurnal dan riwayat.

## Standar per motor, multi-tahap, dan anti-halusinasi

Setiap profil motor punya `spec_rules` per parameter dan kondisi operasi dengan
`source_status`: RESMI_BPR, BASELINE_BENGKEL, ESTIMASI_AWAL, atau DRAFT_REVIEW.
Vonis tegas hanya dari dua status pertama. Estimasi ditampilkan amber dan tidak
pernah memvonis komponen rusak. Standar resmi selalu
didahulukan, lalu patokan bengkel, lalu perkiraan. Seed jujur: Vario 125 dan BeAT memakai angka BPR
yang tercatat, sisanya ESTIMASI_AWAL, plus profil pembanding Revo FI 2017 yang
idle resminya 1300-1500 rpm sehingga terlihat standar tiap motor memang berbeda.

Tes aki berjalan multi-tahap dengan auto-deteksi kondisi (diam, starter, idle,
pengisian) dan matriks vonis gabungan seperti WEAK_BATTERY_UNDER_LOAD dan
INCOMPLETE_TEST. Dua skenario Simulator mensimulasikan aki drop saat starter
(`aki_drop_starter`) dan pengisian mati (`aki_pengisian_mati`), dari total
7 skenario simulator. Payload AI menyertakan `physical_checklist_done`,
`multi_stage_results`, `active_standards`, `dlc_voltage_offset_v`, dan
`sanity_issues`. AI hanya boleh memakai angka dari `active_standards`,
wajib menyatakan standar ESTIMASI_AWAL sebagai perkiraan, dan dilarang
mengarang angka pabrikan untuk parameter yang standarnya belum tercatat.

Hardening lapangan: echo stripper K-Line, sanity check DATA_TIDAK_MASUK_AKAL,
auto-save sesi ke IndexedDB dengan status Kontak OFF, antrean analisa AI saat
backend mati, kalibrasi offset tegangan DLC, audio cue dan getar, cek cepat
10 detik, kartu bantuan koneksi, dan checklist pasca-reset ECM. Golden baseline
motor sehat direkam 10 detik menjadi standar BASELINE_BENGKEL, hanya dari motor
asli dan tidak bisa dari simulator. Import tabel BPR
dibantu AI dibatasi 20000 karakter per kiriman, disaring dari data pribadi
sebelum dikirim ke AI, dan hasilnya selalu masuk DRAFT_REVIEW. Baru aktif
setelah mekanik meninjau dan mengonfirmasi setiap baris.

## Prinsip inti: hitungan pasti lawan analisa AI

- **Pasti / Offline (aksen hijau):** konversi byte ke satuan fisik, kamus DTC/MIL lokal,
  rule engine ambang batas, TPS Sweep Test, dan statistik snapshot dihitung deterministik
  di perangkat. Tetap jalan 100 persen tanpa internet, data tersimpan di IndexedDB.
- **Analisa AI (aksen ungu):** penalaran awal dari snapshot, DTC, keluhan, spesifikasi manual
  lokal, dan jurnal kasus bengkel terdekat. API key hanya ada di backend. Nama pelanggan,
  nomor HP, alamat, dan plat nomor tidak pernah dikirim, dan backend menyaringnya lagi.
  Hasil AI selalu wajib dikonfirmasi pemeriksaan fisik.

## Cara menjalankan dengan Docker Compose

Syarat: Docker Desktop di Windows atau Docker Engine di Linux/WSL.

1. Ekstrak ZIP, buka terminal di folder proyek.
2. Salin `.env.example` menjadi `.env`, lalu ganti `POSTGRES_PASSWORD`.
3. Isi `GEMINI_API_KEY` di `.env` bila ingin fitur AI (lihat bagian berikutnya).
   Tanpa key pun scanner, DTC, jurnal, dan rule engine tetap jalan penuh.
4. Jalankan:

   ```bash
   docker compose up -d --build
   ```

5. Buka `http://localhost:8080` di browser.
6. Cek kesehatan backend di `http://localhost:8000/health`.

Tiga service yang berjalan: `frontend` (PWA di nginx, port 8080), `backend`
(FastAPI, port 8000), dan `db` (PostgreSQL 16 plus pgvector, port 5432),
lengkap dengan healthcheck dan volume persisten `ledy_db_data`. Port host
bisa diganti lewat `FRONTEND_PORT`, `BACKEND_PORT`, dan `POSTGRES_PORT`
di file `.env`.

Berhenti: `docker compose down`. Data database tetap tersimpan di volume
`ledy_db_data`.

Catatan kompatibilitas volume: nama volume database sekarang
`ledy_db_data`. Instalasi lama yang memakai nama volume sebelumnya
(`lady_db_data`) tidak otomatis pindah, dan data lama tetap berada di
volume lama itu. Bila
database lama berisi jurnal yang masih dibutuhkan, salin datanya secara
manual (misalnya `pg_dump` dari volume lama lalu restore ke volume baru)
sebelum menghapus volume lama.

## AI yang dipakai: Gemini Helium, gratis terbaik

Analisa AI memakai **Google Gemini Helium** (model ID `gemini-helium`) dengan
`AI_THINKING_LEVEL=high`, lewat SDK resmi `google-genai` di backend.
API key hanya disimpan dan dibaca di backend lewat file `.env` server,
tidak pernah masuk ke frontend PWA.
Per 24 Desember 2026 Helium adalah model gratis terkuat di free tier Google AI Studio,
penerus Gemini 4 Hydrogen, dan lebih kuat dari Gemini 3.8 Flash untuk penalaran diagnosa.
Gratisnya berlaku selama pemakaian berada di dalam batas rate limit free tier proyekmu
(request per menit dan per hari, terlihat di halaman rate limit AI Studio).
Google tidak menerbitkan angka kuota gratis Helium, jadi lihat angka project kamu
di halaman rate limit AI Studio. Satu Analisa AI atau satu impor buku panduan memakai
1 request. Pada paket gratis, Google boleh memakai isi permintaan untuk mengembangkan
produknya. Aplikasi menyaring nomor HP, email, dan plat, tetapi tidak bisa mengenali
nama orang di catatan bebas, jadi jangan menulis nama pelanggan di kolom keluhan.
Sebelum mengganti baris `AI_MODEL` di `.env`, cek nama model persisnya di AI Studio,
lalu jalankan ulang backend.
Nama model aktif selalu tampil di aplikasi pada layar Analisa dan layar Alat.

## Cara mendapatkan API key gratis Google AI Studio

1. Buka Google AI Studio, masuk dengan akun Google.
2. Buat API key baru dari menu API keys.
3. Tempel key ke baris `GEMINI_API_KEY=` di file `.env` di komputer bengkel.
4. Atur `AI_MODEL` bila ingin model lain yang tersedia di akunmu,
   dan `AI_THINKING_LEVEL` (`low`, `medium`, atau `high`).
5. Jalankan ulang: `docker compose up -d --build`.
6. Di aplikasi buka layar Alat, tekan **Tes** di bagian Server bengkel dan AI.

Error kuota 429 dan server sibuk 503 ditampilkan sebagai pesan ramah,
fitur scanner offline tidak ikut rusak.

## Cara menguji Mode Simulator

Mode Simulator aktif secara default saat aplikasi pertama dibuka, jadi seluruh UI,
grafik, rule engine, DTC, dan alur AI langsung bisa diuji tanpa motor.
Ada 7 skenario, dipilih dari nama motor di kepala layar:

1. `normal`: Normal idle panas.
2. `aki_lemah`: Aki lemah.
3. `tps_dropout`: TPS drop-out / brebet.
4. `o2_lean`: O2 lean / fuel pump lemah.
5. `mil_tps`: Error kode MIL 8-1 TPS (P0122).
6. `aki_drop_starter`: Aki normal diam tapi drop saat starter.
7. `aki_pengisian_mati`: Aki normal diam tapi pengisian mati.

Coba juga **Mulai tes gas** pada skenario `tps_dropout`,
tes aki multi-tahap pada `aki_drop_starter` dan `aki_pengisian_mati`,
lalu **Rekam 5 detik**.

## Membuka dari HP

HP dan komputer bengkel harus di Wi-Fi yang sama.

**Cara cepat, lewat http.** Buka `http://<IP-komputer>:8080` di Chrome HP. Semua fitur
jalan kecuali Bluetooth, dikte suara, jaga layar, dan pasang di layar utama, karena
Chrome hanya mengizinkan keempatnya di alamat HTTPS. Mode Wi-Fi alat justru harus lewat http.

**Cara lengkap, lewat https.**

1. Isi IP komputer bengkel di `.env`, misalnya `LEDY_HOST=192.168.1.10`. Atur IP itu
   supaya tetap (DHCP reservation) di router.
2. Jalankan:

   ```bash
   docker compose --profile https up -d --build
   docker compose --profile https cp https:/data/caddy/pki/authorities/local/root.crt ledy-root.crt
   ```

3. Kirim `ledy-root.crt` ke HP. Pasang lewat Setelan, Keamanan, Enkripsi dan kredensial,
   Instal sertifikat, Sertifikat CA. Cukup sekali per HP.
4. Buka `https://<IP-komputer>:8443`.

Simpan sertifikat itu hanya untuk HP bengkel, jangan disebarkan.

Alamat http dan https dianggap dua aplikasi berbeda oleh browser, jadi jurnalnya
terpisah. Pilih satu, atau pakai tombol **Sinkronkan** di layar Alat untuk menyamakan.

iPhone belum bisa memakai Bluetooth karena Safari tidak mendukungnya. USB Serial hanya
ada di Chrome atau Edge laptop.

## Keamanan jaringan

Database dan port 8000 hanya terbuka untuk komputer itu sendiri. Aplikasi di port 8080
belum memakai login, jadi siapa pun di Wi-Fi yang sama bisa membuka jurnal di server.
Pisahkan Wi-Fi tamu dari Wi-Fi bengkel, dan jangan buka port ini ke internet.

## Firmware ESP32 pendamping

Folder `firmware-esp32/` berisi proyek PlatformIO. ESP32 membaca K-Line Honda lewat
IC L9637D lalu memancarkan JSON sensor lewat BLE Notify (nama perangkat `LEDY MOTOR ESP32`)
dan Access Point Wi-Fi `LEDY-MOTOR` dengan WebSocket `ws://192.168.4.1:81/`.
Kata sandi AP bawaan adalah `ledymotor123`. Wajib ganti `LEDY_AP_PASSWORD`
di `src/main.cpp` sebelum dipakai di bengkel, karena kata sandi bawaan
diketahui siapa pun yang membaca kode sumber ini.

Skema pinout ringkas dan aman:

- Aki motor 12V masuk ke modul step-down MP1584, setel output ke 5V, baru masuk pin 5V/VIN ESP32.
  Jangan pernah menghubungkan 12V langsung ke ESP32.
- Jalur K-Line soket DLC masuk pin K-Line L9637D. L9637D bekerja di sisi 5V,
  jadi sinyal RX menuju ESP32 wajib lewat pembagi tegangan 5V ke 3.3V
  (contoh resistor 1k dan 2k) atau level shifter. TX dari ESP32 (GPIO17) ke L9637D,
  RX ke ESP32 di GPIO16.
- Ground aki, ground L9637D, dan ground ESP32 wajib menyatu.
- Slot CAN Bus Euro 5 memakai transceiver SN65HVD230 di GPIO21 (TX) dan GPIO22 (RX),
  diaktifkan dengan flag `LEDY_ENABLE_CAN=1`. Protokol Euro 5 belum aktif pada versi ini.
- Urutan inisialisasi Honda: TX low 70 ms, high 130 ms, baud 10400, wake-up
  `FE 04 72 8C`, init `72 05 00 F0 99`, lalu firmware mencari tabel data yang
  dimiliki ECU: `17` (BeAT, Vario), `11`, atau `10`.
- Kode aktif dibaca dengan perintah `74`, riwayat dengan `73`, tiap 5 detik.
- Hapus kode dikirim dari aplikasi, diteruskan sebagai `72 05 60 03 26`, dan hasilnya
  mengikuti balasan ECU.

Upload dengan PlatformIO: `pio run -t upload` dari folder `firmware-esp32/`.

Firmware lama tidak pernah membaca kode kerusakan dan memakai tabel yang kosong di BeAT
dan Vario, jadi ESP32 wajib di-upload ulang dengan firmware versi ini.

Posisi byte dirujuk ke proyek `brstic/honda-diag` dan diuji dengan rekaman ECU BeAT K25,
tetapi belum dicoba di motor Anda. Pada motor pertama tiap model, bandingkan aki, suhu,
dan RPM dengan multimeter atau scanner lain. Uji protokol tanpa ESP32:

```bash
cd firmware-esp32 && g++ -std=c++11 -Iinclude test/host_test.cpp -o /tmp/t && /tmp/t
```

## Struktur proyek

```text
ledy-motor/
  docker-compose.yml
  .env.example
  frontend/          React + Vite + TypeScript + Tailwind + PWA + Dexie (IndexedDB)
    src/data/profiles/   profil JSON per model motor
    src/lib/             rule engine, protokol K-Line, adapter koneksi, database lokal
  backend/           FastAPI + PostgreSQL 16 + pgvector + google-genai
    app/                 API, sanitasi privasi, model, pemanggil AI
    db/init.sql          ekstensi pgvector
    tests/               test sanitasi dan API
  firmware-esp32/    PlatformIO, BLE + WebSocket + K-Line L9637D + slot CAN
```

## Menjalankan tanpa Docker (pengembangan)

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Backend (butuh PostgreSQL 16 plus pgvector berjalan, atau sesuaikan `DATABASE_URL`):

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # Windows. Linux/WSL: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Pengujian

```bash
cd frontend && npm test
cd backend && pip install -r requirements-dev.txt && python -m pytest tests -q
```

Test mencakup pembacaan rekaman ECU BeAT K25 asli, hapus kode, cadangan dan sinkron, rule engine normal lawan di luar batas,
TPS sweep drop-out, sanitasi privasi yang memastikan nama, HP, dan plat nomor
tidak ikut terkirim ke AI, penerusan lima field diagnosa baru ke AI, batas
20000 karakter dan pemaksaan DRAFT_REVIEW pada import BPR dibantu AI, serta
seed tiga profil motor termasuk Revo FI 2017.

## Catatan jujur batas versi ini

- Tiga profil motor siap pakai: BeAT eSP K81, Vario 125 eSP K60, dan Revo FI 2017
  sebagai profil pembanding. Model Honda K-Line lain perlu verifikasi mapping
  byte dan ambang normal per model sebelum dipakai vonis komponen.
- Yamaha injeksi dan Euro 5 CAN Bus baru berupa struktur adapter dan slot firmware,
  belum aktif dan belum terverifikasi di unit asli.
- Motor karburator, Suzuki, Kawasaki, dan motor listrik belum didukung.
- Pencarian kasus serupa memakai embedding kata lokal deterministik di pgvector,
  bukan embedding semantik model bahasa. Cukup untuk mencocokkan keluhan dan kode DTC,
  dan tidak butuh API eksternal.
- Skala durasi injektor di tabel 17 (BeAT, Vario) belum diketahui dan tabel itu tidak
  berisi MAP, jadi keduanya tidak ditampilkan pada motor asli.
- Uji aktuator tidak tersedia karena jalur K-Line Honda tidak punya perintahnya.
- Sinkronisasi memakai versi dengan waktu ubah terbaru. Kasus yang dihapus di satu
  perangkat tidak ikut terhapus di server maupun perangkat lain.
- Nilai ambang awal mengikuti rentang umum bengkel. Cocokkan dengan service manual
  model dan tahun unit sebelum mengganti komponen.
