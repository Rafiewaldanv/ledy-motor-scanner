// Sumber tunggal label bahasa Indonesia untuk seluruh UI LEDY MOTOR.
// Kode teknis (snake_case, camelCase, enum huruf besar) tidak boleh tampil
// ke mekanik; semua tampilan lewat peta di file ini.

export const PARAM_LABELS: Record<string, string> = {
  // Kunci frame live data
  rpm: 'Putaran mesin (RPM)',
  tpsVolt: 'TPS bukaan gas',
  tpsDeg: 'Sudut bukaan gas',
  ect: 'Suhu mesin',
  iat: 'Suhu udara masuk',
  mapKpa: 'Tekanan intake (MAP)',
  o2: 'Sensor oksigen (O2)',
  injectorMs: 'Durasi injektor',
  ignitionDeg: 'Timing pengapian',
  battery: 'Tegangan aki',
  speedKmh: 'Kecepatan kendaraan',
  iacvStatus: 'Katup langsam (IACV)',
  // Kunci parameter standar (parameter_key)
  tps_volt: 'TPS bukaan gas',
  tps_deg: 'Sudut bukaan gas',
  ect_eot_c: 'Suhu mesin',
  iat_c: 'Suhu udara masuk',
  map_kpa: 'Tekanan intake (MAP)',
  o2_volt: 'Sensor oksigen (O2)',
  injector_ms: 'Durasi injektor',
  ignition_advance_deg: 'Timing pengapian',
  battery_v: 'Tegangan aki',
  vehicle_speed_kmh: 'Kecepatan kendaraan',
  fuel_pressure_kpa: 'Tekanan pompa bensin',
  fuel_flow_cm3_10s: 'Aliran pompa bensin 10 detik',
  injector_ohm: 'Tahanan injektor',
  tp_ref_volt: 'Tegangan acuan TPS',
  ect_ohm_40c: 'Tahanan sensor suhu di 40 °C',
  ect_ohm_100c: 'Tahanan sensor suhu di 100 °C',
  eot_ohm_20c: 'Tahanan sensor suhu oli di 20 °C',
  // Kunci ringkas rule engine
  tps: 'TPS bukaan gas',
  map: 'Tekanan intake (MAP)',
  o2Sensor: 'Sensor oksigen (O2)',
  injector: 'Durasi injektor',
};

export const CONDITION_LABELS: Record<string, string> = {
  kontak_on_mesin_mati: 'Kontak ON, mesin mati',
  idle_dingin: 'Idle dingin',
  idle_panas: 'Idle panas',
  digas: 'Saat digas',
  koeo: 'Kontak ON, mesin mati',
  cranking: 'Saat starter',
  idle_cold: 'Idle dingin',
  idle_warm: 'Idle panas',
  idle: 'Idle',
  wot: 'Gas penuh',
  charging_5000: 'Digas 4.000-5.000 rpm (pengisian)',
  static_component: 'Ukur komponen langsung',
  unknown: 'Belum terdeteksi',
};

export const SOURCE_STATUS_LABELS: Record<string, string> = {
  RESMI_BPR: 'Resmi buku panduan',
  BASELINE_BENGKEL: 'Patokan motor sehat bengkel',
  ESTIMASI_AWAL: 'Perkiraan, belum resmi',
  DRAFT_REVIEW: 'Draf, wajib ditinjau mekanik',
};

export interface VerdictLabel { title: string; advice: string; }

export const VERDICT_LABELS: Record<string, VerdictLabel> = {
  MENUNGGU_MESIN: {
    title: 'Menunggu mesin',
    advice: 'Nyalakan kontak dengan mesin mati dulu, lalu ikuti tiga langkah tes aki di bawah.',
  },
  ALL_STAGES_HEALTHY: {
    title: 'Aki dan pengisian normal',
    advice: 'Tiga tahap utama dalam rentang normal. Aki dan pengisian sehat pada tes ini.',
  },
  WEAK_BATTERY_UNDER_LOAD: {
    title: 'Aki lemah saat starter',
    advice: 'Cek kerak dan kekencangan terminal, kabel massa, lalu uji beban atau CCA aki sebelum ganti.',
  },
  CHARGING_FAULT_ONLY: {
    title: 'Pengisian bermasalah',
    advice: 'Cek kiprok, spul, soket pengisian, dan kabel massa.',
  },
  OVERCHARGE_RISK: {
    title: 'Risiko overcharge',
    advice: 'Kiprok atau regulator diduga rusak dan bisa merusak aki serta ECU. Periksa segera.',
  },
  DISCHARGED_OR_PARASITIC_DRAIN: {
    title: 'Aki kosong / arus bocor',
    advice: 'Cas aki di luar motor, tes ulang, lalu cek arus bocor saat kontak OFF.',
  },
  CHARGING_AND_BATTERY_FAULT: {
    title: 'Aki dan pengisian bermasalah',
    advice: 'Jangan pasang aki baru sebelum sistem pengisian diperbaiki, aki baru ikut rusak.',
  },
  INCOMPLETE_TEST: {
    title: 'Tes belum lengkap',
    advice: 'Selesaikan tiga tahap (diam, starter, pengisian) sebelum menyimpulkan aki sehat atau rusak.',
  },
};

export const THRESHOLD_LABELS: Record<string, string> = {
  batteryOffMin: 'Aki kontak ON, batas bawah (V)',
  batteryOffMax: 'Aki kontak ON, batas atas (V)',
  batteryOnMin: 'Pengisian mesin hidup, batas bawah (V)',
  batteryOnMax: 'Pengisian mesin hidup, batas atas (V)',
  tpsClosedVoltMin: 'TPS gas tertutup, batas bawah (V)',
  tpsClosedVoltMax: 'TPS gas tertutup, batas atas (V)',
  tpsOpenVoltMin: 'TPS gas penuh, minimal (V)',
  ectWarn: 'Suhu mesin mulai waspada (derajat C)',
  ectDanger: 'Suhu mesin batas bahaya (derajat C)',
  o2LeanMax: 'Sensor O2 batas lean (V)',
  o2RichMin: 'Sensor O2 batas rich (V)',
  mapIdleMin: 'Tekanan intake idle, batas bawah (kPa)',
  mapIdleMax: 'Tekanan intake idle, batas atas (kPa)',
  injectorIdleMin: 'Durasi injektor idle, batas bawah (ms)',
  injectorIdleMax: 'Durasi injektor idle, batas atas (ms)',
  fuelPressureKpa: 'Tekanan pompa bensin acuan',
};

export const STAGE_STATUS_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  RENDAH: 'Di bawah rentang',
  TINGGI: 'Di atas rentang',
  OUT_OF_SPEC: 'Di luar batas',
  BELUM: 'Belum diuji',
};

export const STANDARD_STATUS_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  DI_BAWAH_STANDAR: 'Di bawah batas resmi',
  DI_ATAS_STANDAR: 'Di atas batas resmi',
  OUT_OF_SPEC_CONFIRMED: 'Di luar batas resmi',
  ESTIMASI: 'Perkiraan',
  STANDAR_BELUM_DIISI: 'Belum ada standar',
};

export const FLAG_LABELS: Record<string, string> = {
  SURFACE_CHARGE_SUSPECTED: 'Aki baru selesai dipakai, tegangan diam bisa terbaca lebih tinggi dari aslinya',
  DLC_DROP_TOLERATED: 'Data sempat terputus saat starter, nilai terendah tetap dipakai',
};

export const SEVERITY_LABELS: Record<string, string> = {
  low: 'Ringan',
  medium: 'Sedang',
  high: 'Berat',
  critical: 'Kritis',
};

export const CATEGORY_LABELS: Record<string, string> = {
  sensor_elektrik: 'Sensor / elektrik',
  mekanis_non_sensor: 'Mekanis non-sensor',
};

export const MEASUREMENT_LABELS: Record<string, string> = {
  live_dlc: 'Terbaca dari DLC',
  manual_bpr: 'Ukur manual pakai alat',
};

export const LEVEL_LABELS: Record<string, string> = {
  normal: 'Normal',
  waspada: 'Waspada',
  bahaya: 'Di luar batas',
  info: 'Info',
};

const fallback = (key: string) => key.replace(/_/g, ' ');

export const paramLabel = (key: string) => PARAM_LABELS[key] ?? fallback(key);
export const conditionLabel = (key: string) => CONDITION_LABELS[key] ?? fallback(key);
export const sourceStatusLabel = (key: string) => SOURCE_STATUS_LABELS[key] ?? fallback(key);
export const thresholdLabel = (key: string) => THRESHOLD_LABELS[key] ?? fallback(key);
export const stageStatusLabel = (key: string) => STAGE_STATUS_LABELS[key] ?? fallback(key);
export const standardStatusLabel = (key: string) => STANDARD_STATUS_LABELS[key] ?? fallback(key);
export const flagLabel = (key: string) => FLAG_LABELS[key] ?? fallback(key);
export const severityLabel = (key: string) => SEVERITY_LABELS[key] ?? fallback(key);
export const categoryLabel = (key: string) => CATEGORY_LABELS[key] ?? fallback(key);
export const measurementLabel = (key: string) => MEASUREMENT_LABELS[key] ?? fallback(key);
export const verdictLabel = (code: string): VerdictLabel =>
  VERDICT_LABELS[code] ?? { title: 'Hasil tes aki', advice: 'Lihat rincian tiga tahap di bawah.' };
