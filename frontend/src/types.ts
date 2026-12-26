export type Condition = 'kontak_on_mesin_mati' | 'idle_dingin' | 'idle_panas' | 'digas';
export type SourceMode = 'SIMULATOR' | 'BLE' | 'WS' | 'USB';
export type EcuStatus = 'Terputus' | 'Initializing' | 'Streaming';
export type Level = 'normal' | 'waspada' | 'bahaya' | 'info';

export interface SensorFrame {
  ts: number;
  rpm: number;
  tpsVolt: number;
  tpsDeg: number;
  battery: number;
  batteryRaw?: number; // sebelum koreksi tegangan DLC
  // Kosong bila ECU motor ini tidak mengirimnya.
  ect?: number;
  mapKpa?: number;
  o2?: number;
  injectorMs?: number;
  iat?: number;
  ignitionDeg?: number;
  speedKmh?: number;
  iacvStatus?: string;
  idle: boolean;
  dtcActive: string[];
  dtcHistory: string[];
  dtcRead?: boolean; // true bila kode benar-benar sudah diminta ke ECU
}

export interface Thresholds {
  batteryOffMin: number; batteryOffMax: number;
  batteryOnMin: number; batteryOnMax: number;
  tpsClosedVoltMin: number; tpsClosedVoltMax: number;
  tpsOpenVoltMin: number;
  ectWarn: number; ectDanger: number;
  o2LeanMax: number; o2RichMin: number;
  mapIdleMin: number; mapIdleMax: number;
  injectorIdleMin: number; injectorIdleMax: number;
  fuelPressureKpa: string;
}

export interface MotorProfile {
  id: string;
  brand: string;
  model: string;
  year: string;
  protocol: string;
  engineCode?: string;
  thresholds: Thresholds;
  notes: string;
  supportedParams: string[];
  golden: Record<string, number>;
  specRules: SpecRule[];
}

export interface MetricEval { key: string; label: string; level: Level; note: string; }
export interface Stat { min: number; max: number; avg: number; delta: number; outliers: number; }
export type SnapshotStats = Record<string, Stat>;

export interface JournalEntry {
  id?: number;
  clientId: string;
  createdAt: string;
  updatedAt?: string;
  customerName: string;
  phone: string;
  plate: string;
  motorModel: string;
  km: number;
  complaint: string;
  dtc: string;
  snapshotSummary: string;
  aiSummary: string;
  actualCause: string;
  actionTaken: string;
  verified: boolean;
  checklist?: string[];
  photoDataUrl?: string;
}

export interface SpecEntry {
  id?: number;
  profileId: string;
  motorModel: string;
  thresholds: Thresholds;
  notes: string;
  updatedAt: string;
}

export interface Diagnosis {
  severity: 'low' | 'medium' | 'high' | 'critical';
  summary: string;
  confirmed_ecu_facts: string[];
  possible_causes: { component: string; category: 'sensor_elektrik' | 'mekanis_non_sensor'; probability: 'tinggi' | 'sedang' | 'rendah'; reason: string }[];
  inspection_steps: string[];
  manual_check_warning: string;
  reference_used: string;
}

export type SourceStatus = 'RESMI_BPR' | 'BASELINE_BENGKEL' | 'ESTIMASI_AWAL' | 'DRAFT_REVIEW';
export type OperatingCondition = 'koeo' | 'cranking' | 'idle_cold' | 'idle_warm' | 'idle' | 'wot' | 'charging_5000' | 'static_component';

export interface SpecRule {
  parameter_key: string;
  measurement_type: 'live_dlc' | 'manual_bpr';
  operating_condition: OperatingCondition;
  normal_min: number | null;
  normal_max: number | null;
  warn_low?: number | null;
  warn_high?: number | null;
  unit: string;
  source_status: SourceStatus;
  source_note: string;
  sample_count?: number;
}
