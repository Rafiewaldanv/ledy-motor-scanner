import { describe, expect, it } from 'vitest';
import {
  CONDITION_LABELS, PARAM_LABELS, SOURCE_STATUS_LABELS, THRESHOLD_LABELS, VERDICT_LABELS,
  conditionLabel, paramLabel, sourceStatusLabel, thresholdLabel, verdictLabel,
} from './labels';

const looksRaw = (text: string) => /_/.test(text) || /^[A-Z0-9 ]+$/.test(text);

describe('labels bahasa Indonesia', () => {
  it('semua nilai peta label bebas snake_case dan enum huruf besar', () => {
    for (const map of [PARAM_LABELS, CONDITION_LABELS, SOURCE_STATUS_LABELS, THRESHOLD_LABELS]) {
      for (const value of Object.values(map)) expect(looksRaw(value)).toBe(false);
    }
    for (const v of Object.values(VERDICT_LABELS)) {
      expect(looksRaw(v.title)).toBe(false);
      expect(looksRaw(v.advice)).toBe(false);
    }
  });

  it('kode teknis yang dikenal diterjemahkan', () => {
    expect(paramLabel('fuel_pressure_kpa')).toBe('Tekanan pompa bensin');
    expect(paramLabel('battery_v')).toBe('Tegangan aki');
    expect(conditionLabel('idle_warm')).toBe('Idle panas');
    expect(conditionLabel('koeo')).toBe('Kontak ON, mesin mati');
    expect(sourceStatusLabel('ESTIMASI_AWAL')).toContain('Perkiraan');
    expect(sourceStatusLabel('RESMI_BPR')).toContain('Resmi');
    expect(thresholdLabel('batteryOffMin')).toContain('Aki kontak ON');
    expect(verdictLabel('ALL_STAGES_HEALTHY').title).toBe('Aki dan pengisian normal');
    expect(verdictLabel('WEAK_BATTERY_UNDER_LOAD').title).toBe('Aki lemah saat starter');
    expect(verdictLabel('CHARGING_FAULT_ONLY').title).toBe('Pengisian bermasalah');
    expect(verdictLabel('OVERCHARGE_RISK').title).toBe('Risiko overcharge');
    expect(verdictLabel('DISCHARGED_OR_PARASITIC_DRAIN').title).toBe('Aki kosong / arus bocor');
    expect(verdictLabel('CHARGING_AND_BATTERY_FAULT').title).toBe('Aki dan pengisian bermasalah');
    expect(verdictLabel('INCOMPLETE_TEST').title).toBe('Tes belum lengkap');
    expect(verdictLabel('MENUNGGU_MESIN').title).toBe('Menunggu mesin');
  });

  it('kunci tak dikenal tidak bocor apa adanya', () => {
    expect(paramLabel('sesuatu_baru')).not.toContain('_');
    expect(verdictLabel('KODE_ASING').title).not.toContain('_');
  });
});
