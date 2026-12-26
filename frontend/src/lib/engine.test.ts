import { describe, expect, it } from 'vitest';
import { analyzeTpsSweep, batteryVerdict, evaluateFrame, ntcResistanceToCelsius, smoothFrame, snapshotStats, voltageDrop } from './engine';
import { KlineFrameBuffer, buildFrame, klineChecksum, verifyFrame } from './kline';
import { PROFILES } from '../data/profiles';
import type { SensorFrame } from '../types';

const base: SensorFrame = {
  ts: 0, rpm: 1550, tpsVolt: 0.5, tpsDeg: 1, ect: 92, mapKpa: 34,
  battery: 14.1, o2: 0.45, injectorMs: 2.4, idle: true, dtcActive: [], dtcHistory: [],
};

describe('checksum K-Line Honda', () => {
  it('menghitung checksum frame request tabel 11', () => {
    expect(klineChecksum([0x72, 0x05, 0x71, 0x11])).toBe(0x07);
    expect([...buildFrame([0x72, 0x05, 0x71, 0x11])]).toEqual([0x72, 0x05, 0x71, 0x11, 0x07]);
  });
  it('memverifikasi frame utuh dan menolak frame rusak', () => {
    expect(verifyFrame([0x72, 0x05, 0x71, 0x11, 0x07])).toBe(true);
    expect(verifyFrame([0x72, 0x05, 0x71, 0x11, 0x08])).toBe(false);
  });
});

describe('rule engine', () => {
  it('menandai aki lemah saat kontak ON mesin mati', () => {
    const evals = evaluateFrame({ ...base, rpm: 0, battery: 11.8 }, PROFILES[0], 'kontak_on_mesin_mati');
    expect(evals.find((e) => e.key === 'battery')?.level).toBe('bahaya');
  });
  it('menandai overcharge di atas 14,8V', () => {
    const evals = evaluateFrame({ ...base, battery: 15.4 }, PROFILES[0], 'idle_panas');
    expect(evals.find((e) => e.key === 'battery')?.level).toBe('bahaya');
  });
  it('kondisi normal tidak menghasilkan bahaya', () => {
    const evals = evaluateFrame(base, PROFILES[0], 'idle_panas');
    expect(evals.some((e) => e.level === 'bahaya')).toBe(false);
  });
  it('statistik snapshot menghitung min max avg delta', () => {
    const stats = snapshotStats([base, { ...base, rpm: 1650 }, { ...base, rpm: 1450 }]);
    expect(stats.rpm.min).toBe(1450);
    expect(stats.rpm.max).toBe(1650);
    expect(stats.rpm.delta).toBe(200);
  });
  it('sweep test mendeteksi drop-out TPS', () => {
    const frames = [0, 10, 20, 30].map((deg, i) => ({
      ...base, tpsDeg: deg, tpsVolt: [0.5, 0.95, 0.3, 1.85][i],
    }));
    expect(analyzeTpsSweep(frames).ok).toBe(false);
  });
  it('sweep tanpa gas dibuka tidak boleh dinyatakan mulus', () => {
    const diam = Array.from({ length: 20 }, () => base);
    expect(analyzeTpsSweep(diam)).toMatchObject({ ok: false, complete: false, dropouts: 0 });
    const penuh = Array.from({ length: 20 }, (_, i) => ({ ...base, tpsDeg: i * 4, tpsVolt: 0.5 + i * 0.18 }));
    expect(analyzeTpsSweep(penuh)).toMatchObject({ ok: true, complete: true });
  });
  it('sensor yang tidak dikirim ECU tidak dinilai dan tidak menjadi nol', () => {
    const f = { ...base, mapKpa: undefined, injectorMs: undefined, o2: undefined };
    const keys = evaluateFrame(f, PROFILES[0], 'idle_panas').map((e) => e.key);
    expect(keys).not.toContain('map');
    expect(keys).not.toContain('injector');
    expect(snapshotStats([f, f]).mapKpa).toBeUndefined();
    expect(smoothFrame([f, f]).o2).toBeUndefined();
  });
});

describe('pemulihan frame dan filter noise', () => {
  it('membuang frame bad checksum lalu resync ke frame valid', () => {
    const buf = new KlineFrameBuffer();
    const good = [...buildFrame([0x72, 0x05, 0x71, 0x11])];
    const frames = buf.push([0x00, 0x99, ...good.slice(0, 2)]);
    expect(frames).toHaveLength(0); // partial frame ditunggu
    const frames2 = buf.push(good.slice(2));
    expect(frames2).toHaveLength(1);
    expect(frames2[0]).toEqual(good);
  });
  it('smoothing meredam lonjakan RPM sesaat', () => {
    const frames = [base, { ...base, rpm: 1550 }, { ...base, rpm: 4200 }];
    expect(smoothFrame(frames).rpm).toBeLessThan(2600);
  });
  it('tes aki menilai cranking drop dan overcharge', () => {
    expect(batteryVerdict(9.2, 14.2).level).toBe('bahaya');
    expect(batteryVerdict(10.8, 15.3).level).toBe('bahaya');
    expect(batteryVerdict(10.9, 14.3).level).toBe('normal');
  });
  it('kalkulator NTC dan drop tegangan masuk akal', () => {
    expect(Math.abs(ntcResistanceToCelsius(2500) - 25)).toBeLessThan(0.5);
    expect(voltageDrop(10, 1.5, 1.5)).toBeCloseTo(0.35, 2);
  });
});
