export type SupportLevel = 'profil_siap' | 'protokol_sama' | 'adapter_rencana' | 'belum';

export interface CompatGroup {
  level: SupportLevel;
  title: string;
  badge: string;
  description: string;
  motors: string[];
}

// Daftar ini ditampilkan apa adanya di aplikasi supaya mekanik tidak salah ekspektasi.
// Profil siap berarti ambang rule engine sudah disiapkan. Protokol sama berarti jalur
// K-Line Honda yang sama, tetapi mapping byte dan ambang wajib diverifikasi per model.
export const COMPATIBILITY: CompatGroup[] = [
  {
    level: 'profil_siap',
    title: 'Profil siap pakai',
    badge: 'SIAP',
    description: 'Profil motor, ambang normal, kamus DTC, dan simulator sudah disiapkan. Tinggal pilih modelnya lalu scan.',
    motors: [
      'Honda BeAT eSP K81 (2016-2019)',
      'Honda Vario 125 eSP K60 (2015-2018)',
      'Honda Revo FI 2017 (profil pembanding standar, idle 1300-1500 rpm)',
    ],
  },
  {
    level: 'protokol_sama',
    title: 'Honda PGM-FI K-Line, protokol sama',
    badge: 'VERIFIKASI MAPPING',
    description: 'Jalur Honda K-Line Keihin yang sama. Pilih profil terdekat, lalu cocokkan mapping byte dan ambang normal dengan service manual model tersebut sebelum vonis komponen. Tambahkan profil JSON baru di folder data/profiles untuk model yang sering masuk bengkel.',
    motors: [
      'Honda BeAT FI dan BeAT eSP seri K25/K81',
      'Honda Scoopy FI dan Scoopy eSP',
      'Honda Vario 110 eSP, Vario 125 eSP, Vario 150 eSP',
      'Honda PCX 150 lokal generasi K97',
      'Honda ADV 150 generasi awal',
      'Honda Supra X 125 FI, Revo FI, Blade 125 FI',
      'Honda Verza 150, MegaPro FI',
      'Honda CB150R StreetFire, CBR150R, Sonic 150R, Supra GTR 150',
      'Honda CRF150L',
    ],
  },
  {
    level: 'adapter_rencana',
    title: 'Adapter sudah disiapkan strukturnya',
    badge: 'BELUM AKTIF',
    description: 'Struktur ConnectionManager dan slot firmware sudah modular, tetapi protokolnya belum diaktifkan dan belum terverifikasi di unit asli. Jangan dipakai untuk vonis sampai adapter selesai diuji.',
    motors: [
      'Yamaha injeksi K-Line: Mio M3, Mio Z, Fino 125, Soul GT 125, NMAX generasi awal, Aerox generasi awal, MX King, Vixion, R15 generasi awal',
      'Euro 5 soket 6 pin CAN Bus ISO 19689: Honda dan Yamaha generasi Euro 5, lewat ESP32 plus transceiver SN65HVD230',
    ],
  },
  {
    level: 'belum',
    title: 'Belum didukung',
    badge: 'BELUM',
    description: 'Motor karburator tidak punya ECM untuk discan. Merek di bawah memakai protokol dan soket diagnostik berbeda, jadi belum bisa dibaca aplikasi ini.',
    motors: [
      'Semua motor karburator (tidak ada ECM)',
      'Suzuki injeksi (GSX-R150, Satria F150 FI, Address, Nex II)',
      'Kawasaki injeksi (Ninja 250 FI, KLX 230, W175 injeksi)',
      'Motor listrik dan sepeda listrik',
    ],
  },
];
