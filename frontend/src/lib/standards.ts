import type { MotorProfile, OperatingCondition, SensorFrame, SpecRule } from '../types';
import { paramLabel } from './labels';

// Pemetaan kunci frame ke parameter_key spec_rules.
export const PARAM_OF_FRAME: Record<string, string> = {
  rpm: 'rpm', tpsVolt: 'tps_volt', tpsDeg: 'tps_deg', ect: 'ect_eot_c', iat: 'iat_c',
  mapKpa: 'map_kpa', o2: 'o2_volt', injectorMs: 'injector_ms',
  ignitionDeg: 'ignition_advance_deg', battery: 'battery_v', speedKmh: 'vehicle_speed_kmh',
};

export type StandardStatus =
  | 'NORMAL' | 'DI_BAWAH_STANDAR' | 'DI_ATAS_STANDAR'
  | 'OUT_OF_SPEC_CONFIRMED' | 'ESTIMASI' | 'STANDAR_BELUM_DIISI';

export interface StandardEval {
  parameter_key: string;
  value: number;
  rule: SpecRule | null;
  status: StandardStatus;
  label: string;
  confirmed: boolean; // true hanya untuk RESMI_BPR atau BASELINE_BENGKEL
}

export function conditionToOperating(condition: string): OperatingCondition {
  if (condition === 'kontak_on_mesin_mati') return 'koeo';
  if (condition === 'idle_dingin') return 'idle_cold';
  if (condition === 'digas') return 'charging_5000';
  return 'idle_warm';
}

// Standar resmi buku panduan selalu didahulukan, lalu baseline bengkel, baru perkiraan.
const RANK: Record<string, number> = { RESMI_BPR: 0, BASELINE_BENGKEL: 1, ESTIMASI_AWAL: 2, DRAFT_REVIEW: 3 };
export const rankRules = (rules: SpecRule[]) =>
  [...rules].sort((a, b) => RANK[a.source_status] - RANK[b.source_status]);

// Batas vonis: di antara normal dan warn (misalnya aki 12,4-13,0 V pada BPR Vario)
// masih layak pakai, jadi yang dipakai untuk vonis adalah batas warn bila ada.
export const isBelow = (value: number, r: SpecRule) =>
  r.normal_min !== null && value < Math.min(r.normal_min, r.warn_low ?? r.normal_min);
export const isAbove = (value: number, r: SpecRule) =>
  r.normal_max !== null && value > Math.max(r.normal_max, r.warn_high ?? r.normal_max);

export function findRule(rules: SpecRule[], parameterKey: string, oc: OperatingCondition): SpecRule | null {
  return rules.find((r) => r.parameter_key === parameterKey && r.operating_condition === oc)
    ?? rules.find((r) => r.parameter_key === parameterKey && r.operating_condition === 'idle_warm' && oc === 'idle')
    ?? null;
}

// Vonis tegas hanya dari RESMI_BPR atau BASELINE_BENGKEL.
// ESTIMASI_AWAL dan DRAFT_REVIEW tidak pernah menghasilkan vonis merah.
export function evaluateStandard(value: number, rule: SpecRule | null): StandardEval {
  const parameter_key = rule?.parameter_key ?? '';
  if (!rule || (rule.normal_min === null && rule.normal_max === null)) {
    return { parameter_key, value, rule, status: 'STANDAR_BELUM_DIISI', label: 'Belum ada standar', confirmed: false };
  }
  const confirmed = rule.source_status === 'RESMI_BPR' || rule.source_status === 'BASELINE_BENGKEL';
  const below = isBelow(value, rule);
  const above = isAbove(value, rule);
  if (!confirmed) {
    return {
      parameter_key, value, rule, status: 'ESTIMASI', confirmed: false,
      label: below || above ? 'Luar estimasi' : 'Dalam estimasi',
    };
  }
  if (below) return { parameter_key, value, rule, status: 'DI_BAWAH_STANDAR', label: 'DI BAWAH STANDAR', confirmed: true };
  if (above) return { parameter_key, value, rule, status: 'DI_ATAS_STANDAR', label: 'DI ATAS STANDAR', confirmed: true };
  return { parameter_key, value, rule, status: 'NORMAL', label: 'NORMAL', confirmed: true };
}

export function evaluateFrameStandards(
  frame: SensorFrame, profile: MotorProfile, oc: OperatingCondition, extraRules: SpecRule[] = [],
): Record<string, StandardEval> {
  const rules = rankRules([...extraRules, ...profile.specRules]);
  const out: Record<string, StandardEval> = {};
  for (const [frameKey, paramKey] of Object.entries(PARAM_OF_FRAME)) {
    const value = frame[frameKey as keyof SensorFrame];
    if (typeof value !== 'number') continue;
    out[frameKey] = evaluateStandard(value, findRule(rules, paramKey, oc));
  }
  return out;
}

export function activeStandards(profile: MotorProfile, oc: OperatingCondition, extraRules: SpecRule[] = []): SpecRule[] {
  const merged = rankRules([...extraRules, ...profile.specRules]);
  const seen = new Set<string>();
  return merged.filter((r) => {
    if (r.operating_condition !== oc && r.measurement_type !== 'manual_bpr') return false;
    const key = `${r.parameter_key}|${r.operating_condition}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Agregasi baseline bengkel dari sampel motor sehat.
export interface BaselineSample {
  id?: number;
  profileId: string;
  condition: OperatingCondition;
  createdAt: string;
  stats: Record<string, { avg: number; min: number; max: number }>;
}

// Toleransi minimal, supaya nilai dekat nol (sudut gas tertutup) tidak punya rentang 0.
const MIN_MARGIN: Record<string, number> = { tpsVolt: 0.05, tpsDeg: 3, ect: 10, battery: 0.3, o2: 0.3, ignitionDeg: 2 };
// Tergantung cuaca atau laju motor, bukan ciri motor sehat.
const NOT_A_BASELINE = new Set(['iat', 'speedKmh']);

export function aggregateBaseline(all: BaselineSample[], marginPct = 0.08): SpecRule[] {
  const conditions = [...new Set(all.map((s) => s.condition))];
  return conditions.flatMap((c) => aggregateOne(all.filter((s) => s.condition === c), marginPct));
}

function aggregateOne(samples: BaselineSample[], marginPct: number): SpecRule[] {
  const keys = new Set<string>();
  samples.forEach((s) => Object.keys(s.stats).forEach((k) => keys.add(k)));
  const rules: SpecRule[] = [];
  for (const key of keys) {
    if (NOT_A_BASELINE.has(key)) continue;
    const avgs = samples.map((s) => s.stats[key]?.avg).filter((v): v is number => typeof v === 'number');
    if (!avgs.length) continue;
    const mean = avgs.reduce((a, b) => a + b, 0) / avgs.length;
    const lo = Math.min(...samples.map((s) => s.stats[key]?.min ?? mean));
    const hi = Math.max(...samples.map((s) => s.stats[key]?.max ?? mean));
    const margin = Math.max(Math.abs(mean) * marginPct, (hi - lo) / 2, MIN_MARGIN[key] ?? 0);
    rules.push({
      parameter_key: PARAM_OF_FRAME[key] ?? key,
      measurement_type: 'live_dlc',
      operating_condition: samples[0].condition,
      normal_min: Number((mean - margin).toFixed(3)),
      normal_max: Number((mean + margin).toFixed(3)),
      unit: '',
      source_status: 'BASELINE_BENGKEL',
      source_note: `Baseline bengkel dari ${samples.length} motor sehat, rata-rata ${mean.toFixed(2)}.`,
      sample_count: samples.length,
    });
  }
  return rules;
}

// Sanity check sebelum rule engine dan sebelum payload AI.
export interface SanityResult { ok: boolean; issues: string[]; }
export function sanityCheckFrame(f: SensorFrame, prev?: SensorFrame | null): SanityResult {
  const issues: string[] = [];
  const range = (name: string, v: number | undefined, lo: number, hi: number) => {
    if (v !== undefined && (v < lo || v > hi)) issues.push(`${paramLabel(name)} terbaca ${v}, di luar batas wajar ${lo} sampai ${hi}`);
  };
  range('rpm', f.rpm, 0, 16000);
  range('ect_eot_c', f.ect, -10, 150);
  range('battery_v', f.battery, 5, 20);
  range('tps_volt', f.tpsVolt, 0, 5.5);
  range('o2_volt', f.o2, 0, 1.5);
  range('map_kpa', f.mapKpa, 0, 120);
  range('iat_c', f.iat, -20, 100);
  if (prev) {
    if (f.ect !== undefined && prev.ect !== undefined && Math.abs(f.ect - prev.ect) > 25) issues.push('lonjakan suhu mesin tidak mungkin dalam 1 frame');
    if (Math.abs(f.battery - prev.battery) > 4) issues.push('lonjakan tegangan aki tidak mungkin dalam 1 frame');
  }
  return { ok: issues.length === 0, issues };
}

// Koreksi tegangan terbaca di DLC.
export function applyDlcOffset(rawV: number, offsetV: number): number {
  const clamped = Math.max(-1.0, Math.min(1.5, offsetV));
  return Number((rawV + clamped).toFixed(2));
}
// Parser draf input koreksi DLC: menerima "-0.5" dan "-0,5", menolak draf
// belum lengkap seperti "-", dan membatasi rentang aman -1,0 sampai +1,5 V.
export function parseDlcOffsetInput(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.max(-1.0, Math.min(1.5, value));
}
export const DLC_THIN_ZONE_NOTE =
  'Pembacaan DLC dapat lebih rendah 0,2-0,8 V akibat beban kabel bodi/lampu AHO. Ukur langsung di terminal aki dengan multimeter sebelum mengganti aki.';
export const inDlcThinZone = (koeoV: number) => koeoV >= 11.8 && koeoV <= 12.3;

// Auto-deteksi kondisi operasi dengan debounce dari jendela stream.
export interface DetectedCondition {
  condition: OperatingCondition | 'unknown';
  flags: string[];
  crankingMin?: number;
}
export function detectOperatingCondition(
  windowFrames: SensorFrame[],
  opts: { lastEngineOffAt?: number; now?: number; frameGapMs?: number } = {},
): DetectedCondition {
  const flags: string[] = [];
  if (windowFrames.length < 2) return { condition: 'unknown', flags };
  const now = opts.now ?? windowFrames[windowFrames.length - 1].ts;
  const spanSec = (windowFrames[windowFrames.length - 1].ts - windowFrames[0].ts) / 1000;
  const rpms = windowFrames.map((f) => f.rpm);
  const last = windowFrames[windowFrames.length - 1];

  // Cranking: rpm bergerak dari 0 ke rentang starter, atau aki drop lebih dari 1,0 V cepat.
  const startedFromZero = rpms.some((r, i) => r === 0 && rpms.slice(i + 1).some((x) => x > 60 && x < 900));
  const battDrop = Math.max(...windowFrames.map((f) => f.battery)) - Math.min(...windowFrames.map((f) => f.battery));
  const crankingMin = Math.min(...windowFrames.map((f) => f.battery));
  if ((startedFromZero || (battDrop > 1.0 && last.rpm < 900)) && last.rpm > 60 && last.rpm <= 900) {
    if ((opts.frameGapMs ?? 0) > 0 && (opts.frameGapMs ?? 0) < 2000) flags.push('DLC_DROP_TOLERATED');
    return { condition: 'cranking', flags, crankingMin };
  }
  // Debounce memakai rentetan frame terakhir yang konsisten, supaya
  // transisi fase sebelumnya tidak menghalangi deteksi fase baru.
  const trailing = (pred: (f: SensorFrame) => boolean) => {
    const run: SensorFrame[] = [];
    for (let i = windowFrames.length - 1; i >= 0; i--) {
      if (!pred(windowFrames[i])) break;
      run.unshift(windowFrames[i]);
    }
    return run;
  };
  const runSpan = (run: SensorFrame[]) => run.length > 1 ? (run[run.length - 1].ts - run[0].ts) / 1000 : 0;
  const koeoRun = trailing((f) => f.rpm === 0);
  if (runSpan(koeoRun) >= 1.6) {
    if (opts.lastEngineOffAt && now - opts.lastEngineOffAt < 10 * 60 * 1000) flags.push('SURFACE_CHARGE_SUSPECTED');
    return { condition: 'koeo', flags };
  }
  const chargeRun = trailing((f) => f.rpm >= 3000 && f.rpm <= 5500);
  if (runSpan(chargeRun) >= 1.5) return { condition: 'charging_5000', flags };
  const idleRun = trailing((f) => f.rpm >= 900 && f.rpm <= 2200 && f.tpsDeg <= 2);
  if (runSpan(idleRun) >= 2.5) return { condition: 'idle', flags };
  return { condition: 'unknown', flags };
}

// Multi-stage aki dan matriks vonis gabungan.
export type StageStatus = 'NORMAL' | 'RENDAH' | 'TINGGI' | 'OUT_OF_SPEC' | 'BELUM';
export interface StageResult {
  value?: number; value_min?: number; value_avg?: number;
  min?: number; max?: number; status: StageStatus;
  captured_at?: string; flags: string[]; source_status?: string;
}
export interface BatteryMultiStage {
  koeo?: StageResult; cranking?: StageResult; idle?: StageResult; charging_5000?: StageResult;
  stages_completed: number; stages_required: number; composite_verdict_code: string;
  composite_label: string;
}

export function batteryStageStatus(
  stage: 'koeo' | 'cranking' | 'charging_5000', value: number, profile: MotorProfile, extraRules: SpecRule[] = [],
): { status: StageStatus; source_status: string } {
  const rule = findRule(rankRules([...extraRules, ...profile.specRules]), 'battery_v', stage);
  const ev = evaluateStandard(value, rule);
  const source = rule?.source_status ?? 'ESTIMASI_AWAL';
  if (ev.status === 'NORMAL' || ev.status === 'ESTIMASI') {
    // Estimasi tetap dipakai untuk matriks, tetapi ditandai sumbernya.
    if (rule && isBelow(value, rule)) return { status: 'RENDAH', source_status: source };
    if (rule && isAbove(value, rule)) return { status: 'TINGGI', source_status: source };
    return { status: 'NORMAL', source_status: source };
  }
  if (ev.status === 'DI_BAWAH_STANDAR') return { status: 'RENDAH', source_status: source };
  if (ev.status === 'DI_ATAS_STANDAR') return { status: 'TINGGI', source_status: source };
  return { status: 'BELUM', source_status: source };
}

export function compositeBatteryVerdict(stages: Omit<BatteryMultiStage, 'stages_completed' | 'stages_required' | 'composite_verdict_code' | 'composite_label'>): BatteryMultiStage {
  const required: ('koeo' | 'cranking' | 'charging_5000')[] = ['koeo', 'cranking', 'charging_5000'];
  const done = required.filter((k) => stages[k] && stages[k]!.status !== 'BELUM').length;
  const base = { ...stages, stages_completed: done, stages_required: 3 };
  const koeo = stages.koeo?.status; const crank = stages.cranking?.status; const charge = stages.charging_5000?.status;
  if (charge === 'TINGGI') return { ...base, composite_verdict_code: 'OVERCHARGE_RISK', composite_label: 'Overcharge. Kiprok atau regulator diduga rusak, berisiko merusak aki dan ECU. Periksa segera.' };
  if (done < 3) return { ...base, composite_verdict_code: 'INCOMPLETE_TEST', composite_label: `Tes belum lengkap, ${done}/3 tahap. Belum boleh disimpulkan aki sehat.` };
  if (koeo === 'NORMAL' && crank === 'RENDAH' && charge === 'NORMAL') return { ...base, composite_verdict_code: 'WEAK_BATTERY_UNDER_LOAD', composite_label: 'Aki lemah saat beban starter. Cek kerak dan kekencangan terminal, kabel massa, lalu uji beban atau CCA aki.' };
  if (koeo !== 'RENDAH' && crank !== 'RENDAH' && charge === 'RENDAH') return { ...base, composite_verdict_code: 'CHARGING_FAULT_ONLY', composite_label: 'Pengisian bermasalah. Cek kiprok, spul, soket pengisian, dan massa.' };
  if (koeo === 'RENDAH' && charge === 'NORMAL') return { ...base, composite_verdict_code: 'DISCHARGED_OR_PARASITIC_DRAIN', composite_label: 'Aki kosong atau ada arus bocor. Cas aki di luar, tes ulang, cek arus bocor saat kontak OFF.' };
  if (charge === 'RENDAH') return { ...base, composite_verdict_code: 'CHARGING_AND_BATTERY_FAULT', composite_label: 'Pengisian dan aki sama-sama rendah. Jangan ganti aki baru sebelum sistem pengisian diperbaiki.' };
  if (crank === 'RENDAH') return { ...base, composite_verdict_code: 'WEAK_BATTERY_UNDER_LOAD', composite_label: 'Aki lemah saat beban starter. Cek terminal, kabel massa, lalu uji beban aki.' };
  return { ...base, composite_verdict_code: 'ALL_STAGES_HEALTHY', composite_label: 'Tiga tahap utama dalam rentang normal. Aki dan pengisian sehat pada tes ini.' };
}

// Antrean AI dan auto-save sesi, logika murni agar bisa diuji.
export interface PendingAiItem { id?: number; createdAt: string; payload: unknown; note: string; }
export function shouldQueueAi(errorMessage: string, online: boolean): boolean {
  return !online || /429|503|kuota|rate limit|sibuk|tidak terjangkau|tidak menjawab|belum diisi|fetch/i.test(errorMessage);
}
export type SessionPhase = 'STREAMING' | 'IGNITION_OFF' | 'DISCONNECTED';
export function sessionPhase(lastFrameAt: number, now: number, hadSession: boolean): SessionPhase {
  if (hadSession && now - lastFrameAt < 3000) return 'STREAMING';
  if (hadSession) return 'IGNITION_OFF';
  return 'DISCONNECTED';
}
