import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { PROFILES } from '../data/profiles';
import { backupData, db, isSample, newId, putSpecs, restoreData, seedLocalDb } from './db';
import { nextStep, type FlowState } from './flow';
import { readableSummary } from './report';

const entry = (clientId: string, updatedAt = '2026-12-01T00:00:00.000Z') => ({
  clientId, createdAt: '2026-12-01T00:00:00.000Z', updatedAt, customerName: 'Budi', phone: '', plate: '', motorModel: 'BeAT',
  km: 1, complaint: 'brebet', dtc: '', snapshotSummary: '', aiSummary: '', actualCause: '', actionTaken: '', verified: false,
});

beforeEach(async () => { await db.delete(); await db.open(); });

describe('penyimpanan lokal', () => {
  it('contoh tidak dobel saat dipanggil bersamaan dan tidak kembali setelah dihapus', async () => {
    await Promise.all([seedLocalDb(), seedLocalDb(), seedLocalDb()]);
    expect(await db.journal.count()).toBe(3);
    await db.journal.clear();
    await seedLocalDb();
    expect(await db.journal.count()).toBe(0);
  });
  it('membersihkan contoh dobel dari versi lama tanpa menyentuh kasus asli', async () => {
    await db.journal.bulkAdd([entry('seed-1'), entry('seed-1'), entry('asli-1')]);
    await seedLocalDb();
    const ids = (await db.journal.toArray()).map((j) => j.clientId).sort();
    expect(ids).toEqual(['asli-1', 'seed-1']);
    expect(isSample('asli-1')).toBe(false);
  });
  it('memulihkan cadangan dua kali tidak menggandakan data', async () => {
    await db.journal.add(entry('a'));
    await db.baselines.add({ profileId: 'x', condition: 'idle_warm', createdAt: 't1', stats: {} });
    const backup = JSON.parse(JSON.stringify(await backupData()));
    await db.journal.clear(); await db.baselines.clear();
    expect(await restoreData(backup)).toBe(2);
    expect(await restoreData(backup)).toBe(0);
    expect(await db.journal.count()).toBe(1);
    expect(await db.baselines.count()).toBe(1);
  });
  it('cadangan lama tidak menimpa kasus yang lebih baru, berkas asing ditolak', async () => {
    await db.journal.add({ ...entry('a', '2026-12-09T00:00:00.000Z'), actualCause: 'Aki' });
    await restoreData({ journal: [entry('a')] });
    expect((await db.journal.toArray())[0].actualCause).toBe('Aki');
    await expect(restoreData({ foo: 1 })).rejects.toThrow();
  });
  it('spesifikasi impor menggantikan yang lama', async () => {
    const row = { profileId: 'p', motorModel: 'm', thresholds: PROFILES[0].thresholds, notes: '', updatedAt: '' };
    await putSpecs([row]); await putSpecs([{ ...row, notes: 'baru' }]);
    expect((await db.specs.toArray()).map((s) => s.notes)).toEqual(['baru']);
  });
  it('ID tetap bisa dibuat di halaman http tanpa crypto.randomUUID', () => {
    const real = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    expect(newId()).toMatch(/^[0-9a-f]{32}$/);
    Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true });
  });
});

describe('alur pemeriksaan', () => {
  const s: FlowState = { motorConfirmed: true, simulator: false, streaming: true, recorded: false, analysed: false, saved: false };
  it('menunjuk satu langkah berikutnya', () => {
    expect(nextStep({ ...s, motorConfirmed: false })).toBe('motor');
    expect(nextStep({ ...s, streaming: false })).toBe('sambung');
    expect(nextStep(s)).toBe('rekam');
    expect(nextStep({ ...s, recorded: true, streaming: false })).toBe('analisa');
    expect(nextStep({ ...s, recorded: true, analysed: true })).toBe('simpan');
    expect(nextStep({ ...s, saved: true })).toBe('selesai');
  });
});

describe('ringkasan laporan', () => {
  it('JSON mentah dari versi lama tidak sampai ke laporan pelanggan', () => {
    const text = readableSummary('{"rpm":{"min":1500,"max":1600,"avg":1550,"delta":100,"outliers":0}}');
    expect(text).toBe('Putaran mesin (RPM) 1550 rpm (1500 s/d 1600)');
    expect(readableSummary('{rusak')).toBe('');
  });
});
