import { describe, expect, it } from 'vitest';
import { PROFILES } from '../data/profiles';
import { stripEcho } from './kline';
import {
  aggregateBaseline, applyDlcOffset, batteryStageStatus, evaluateFrameStandards, compositeBatteryVerdict, detectOperatingCondition,
  evaluateStandard, findRule, sanityCheckFrame, sessionPhase, shouldQueueAi,
  type StageResult,
} from './standards';
import type { SensorFrame } from '../types';

const frame = (over: Partial<SensorFrame>): SensorFrame => ({
  ts: 0, rpm: 1650, tpsVolt: 0.5, tpsDeg: 1, ect: 90, mapKpa: 34, battery: 14.1,
  o2: 0.45, injectorMs: 2.4, idle: true, dtcActive: [], dtcHistory: [], ...over,
});
const stage = (status: StageResult['status']): StageResult => ({ status, flags: [] });

describe('standar per motor dan source_status', () => {
  it('rpm 1450 normal di Revo FI tetapi di bawah standar di Vario 125', () => {
    const revo = PROFILES.find((p) => p.id === 'honda-revo-fi-2017')!;
    const vario = PROFILES.find((p) => p.id === 'honda-vario125-k60')!;
    expect(evaluateStandard(1450, findRule(revo.specRules, 'rpm', 'idle_warm')).status).toBe('NORMAL');
    expect(evaluateStandard(1450, findRule(vario.specRules, 'rpm', 'idle_warm')).status).toBe('DI_BAWAH_STANDAR');
  });
  it('ESTIMASI_AWAL tidak pernah menghasilkan vonis merah terkonfirmasi', () => {
    const vario = PROFILES.find((p) => p.id === 'honda-vario125-k60')!;
    const rule = findRule(vario.specRules, 'injector_ms', 'idle_warm')!;
    expect(rule.source_status).toBe('ESTIMASI_AWAL');
    const ev = evaluateStandard(9.9, rule);
    expect(ev.status).toBe('ESTIMASI');
    expect(ev.status).not.toBe('OUT_OF_SPEC_CONFIRMED');
    expect(ev.confirmed).toBe(false);
  });
  it('agregasi baseline bengkel dari 2 sampel motor sehat', () => {
    const rules = aggregateBaseline([
      { profileId: 'x', condition: 'idle_warm', createdAt: 'a', stats: { rpm: { avg: 1650, min: 1600, max: 1700 } } },
      { profileId: 'x', condition: 'idle_warm', createdAt: 'b', stats: { rpm: { avg: 1700, min: 1650, max: 1750 } } },
    ]);
    const rpm = rules.find((r) => r.parameter_key === 'rpm')!;
    expect(rpm.source_status).toBe('BASELINE_BENGKEL');
    expect(rpm.sample_count).toBe(2);
    expect(rpm.normal_min!).toBeLessThan(1675);
    expect(rpm.normal_max!).toBeGreaterThan(1675);
  });
});

describe('standar yang saling bersaing', () => {
  const vario = PROFILES.find((p) => p.id === 'honda-vario125-k60')!;
  it('aki 12,6 V diam di Vario masih layak, di bawah 12,4 V baru rendah', () => {
    expect(batteryStageStatus('koeo', 12.6, vario).status).toBe('NORMAL');
    expect(batteryStageStatus('koeo', 12.2, vario).status).toBe('RENDAH');
  });
  it('angka resmi menang atas patokan bengkel', () => {
    const baseline = aggregateBaseline([{ profileId: 'x', condition: 'idle_warm', createdAt: 'a', stats: { rpm: { avg: 2500, min: 2450, max: 2550 } } }]);
    expect(evaluateFrameStandards(frame({ rpm: 1700 }), vario, 'idle_warm', baseline).rpm.status).toBe('NORMAL');
  });
  it('patokan dari kondisi berbeda tidak dicampur dan tidak punya rentang nol', () => {
    const rules = aggregateBaseline([
      { profileId: 'x', condition: 'koeo', createdAt: 'a', stats: { rpm: { avg: 0, min: 0, max: 0 }, tpsDeg: { avg: 0, min: 0, max: 0 }, iat: { avg: 30, min: 30, max: 30 } } },
      { profileId: 'x', condition: 'idle_warm', createdAt: 'b', stats: { rpm: { avg: 1700, min: 1650, max: 1750 } } },
    ]);
    expect(rules.filter((r) => r.parameter_key === 'rpm').map((r) => r.operating_condition)).toEqual(['koeo', 'idle_warm']);
    const tps = rules.find((r) => r.parameter_key === 'tps_deg')!;
    expect(tps.normal_max! - tps.normal_min!).toBeGreaterThan(1);
    expect(rules.some((r) => r.parameter_key === 'iat_c')).toBe(false);
  });
});

describe('matriks vonis aki multi-tahap', () => {
  it('INCOMPLETE_TEST bila tahap kurang dari 3', () => {
    expect(compositeBatteryVerdict({ koeo: stage('NORMAL') }).composite_verdict_code).toBe('INCOMPLETE_TEST');
    expect(compositeBatteryVerdict({ koeo: stage('NORMAL'), cranking: stage('NORMAL') }).stages_completed).toBe(2);
  });
  it('enam kombinasi matriks utama', () => {
    const v = (k: StageResult['status'], c: StageResult['status'], ch: StageResult['status']) =>
      compositeBatteryVerdict({ koeo: stage(k), cranking: stage(c), charging_5000: stage(ch) }).composite_verdict_code;
    expect(v('NORMAL', 'RENDAH', 'NORMAL')).toBe('WEAK_BATTERY_UNDER_LOAD');
    expect(v('NORMAL', 'NORMAL', 'RENDAH')).toBe('CHARGING_FAULT_ONLY');
    expect(v('NORMAL', 'NORMAL', 'TINGGI')).toBe('OVERCHARGE_RISK');
    expect(v('RENDAH', 'NORMAL', 'NORMAL')).toBe('DISCHARGED_OR_PARASITIC_DRAIN');
    expect(v('RENDAH', 'RENDAH', 'RENDAH')).toBe('CHARGING_AND_BATTERY_FAULT');
    expect(v('NORMAL', 'NORMAL', 'NORMAL')).toBe('ALL_STAGES_HEALTHY');
    // Dulu lolos sebagai sehat padahal dua tahap gagal.
    expect(v('NORMAL', 'RENDAH', 'RENDAH')).toBe('CHARGING_AND_BATTERY_FAULT');
  });
  it('deteksi transisi cranking dengan debounce dan toleransi putus DLC', () => {
    const frames = [
      frame({ ts: 0, rpm: 0, battery: 12.6 }),
      frame({ ts: 400, rpm: 0, battery: 12.6 }),
      frame({ ts: 800, rpm: 420, battery: 8.9 }),
      frame({ ts: 1200, rpm: 500, battery: 9.4 }),
    ];
    const detected = detectOperatingCondition(frames, { frameGapMs: 900 });
    expect(detected.condition).toBe('cranking');
    expect(detected.crankingMin).toBeCloseTo(8.9);
    expect(detected.flags).toContain('DLC_DROP_TOLERATED');
  });
  it('deteksi koeo, idle, dan charging', () => {
    const koeo = [0, 1000, 2000, 3000].map((ts) => frame({ ts, rpm: 0, battery: 12.6 }));
    expect(detectOperatingCondition(koeo).condition).toBe('koeo');
    const idle = [0, 1000, 2000, 3000].map((ts) => frame({ ts, rpm: 1650, tpsDeg: 1 }));
    expect(detectOperatingCondition(idle).condition).toBe('idle');
    const charge = [0, 700, 1400, 2100].map((ts) => frame({ ts, rpm: 4100, tpsDeg: 28 }));
    expect(detectOperatingCondition(charge).condition).toBe('charging_5000');
  });
});

describe('hardening bengkel', () => {
  it('stripEcho membuang pantulan TX tanpa memotong balasan ECU', () => {
    const tx = [0x72, 0x05, 0x71, 0x11, 0x07];
    const reply = [0x02, 0x18, 0x71, 0x11, 0x00];
    expect(stripEcho(tx, [...tx, ...reply])).toEqual(reply);
    expect(stripEcho(tx, reply)).toEqual(reply);
  });
  it('sanity check menangkap suhu 215 C dan RPM 25000', () => {
    expect(sanityCheckFrame(frame({ ect: 215 })).ok).toBe(false);
    expect(sanityCheckFrame(frame({ rpm: 25000 })).ok).toBe(false);
    expect(sanityCheckFrame(frame({})).ok).toBe(true);
  });
  it('auto-save resume: fase ignition off lalu streaming lagi', () => {
    expect(sessionPhase(1000, 9000, true)).toBe('IGNITION_OFF');
    expect(sessionPhase(9000, 9500, true)).toBe('STREAMING');
    expect(sessionPhase(0, 9000, false)).toBe('DISCONNECTED');
  });
  it('antrean AI saat endpoint gagal atau offline', () => {
    expect(shouldQueueAi('429 kuota habis', true)).toBe(true);
    expect(shouldQueueAi('503 server sibuk', true)).toBe(true);
    expect(shouldQueueAi('apa pun', false)).toBe(true);
    expect(shouldQueueAi('input tidak valid', true)).toBe(false);
  });
  it('offset DLC transparan dan dibatasi rentang aman', () => {
    expect(applyDlcOffset(12.1, 0.4)).toBe(12.5);
    expect(applyDlcOffset(12.1, 9)).toBe(13.6);
    expect(applyDlcOffset(12.1, -9)).toBe(11.1);
  });
});
