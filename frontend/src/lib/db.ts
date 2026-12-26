import Dexie, { type Table } from 'dexie';
import type { Diagnosis, JournalEntry, SensorFrame, SpecEntry, SpecRule } from '../types';
import type { BaselineSample, PendingAiItem } from './standards';
import { PROFILES } from '../data/profiles';

export interface LogEntry { id?: number; createdAt: string; motorModel: string; condition: string; summary: string; }
export interface SessionEntry { id?: number; createdAt: string; label: string; motorModel: string; frames: SensorFrame[]; }
export interface FreezeEntry { id?: number; createdAt: string; code: string; motorModel: string; frame: SensorFrame; }
export interface KvEntry { key: string; value: unknown; updatedAt: string; }
export interface SpecOverrideEntry { id?: number; profileId: string; rules: SpecRule[]; updatedAt: string; }
export interface AiHistoryEntry {
  id?: number; createdAt: string; motorModel: string; km: number; condition: string;
  summary: string; diagnosis: Diagnosis;
  // Ikut disimpan supaya hasil lama masuk jurnal dengan data motor yang benar.
  complaint?: string; dtc?: string; snapshotSummary?: string;
}

class LedyDb extends Dexie {
  journal!: Table<JournalEntry, number>;
  specs!: Table<SpecEntry, number>;
  logs!: Table<LogEntry, number>;
  sessions!: Table<SessionEntry, number>;
  freezeFrames!: Table<FreezeEntry, number>;
  baselines!: Table<BaselineSample, number>;
  pendingAi!: Table<PendingAiItem, number>;
  kv!: Table<KvEntry, string>;
  specOverrides!: Table<SpecOverrideEntry, number>;
  aiHistory!: Table<AiHistoryEntry, number>;
  constructor() {
    // Nama database IndexedDB sengaja dipertahankan dari nama lama supaya
    // jurnal, sesi, dan standar yang sudah tersimpan di perangkat mekanik
    // tidak hilang hanya karena aplikasi berganti nama jadi LEDY MOTOR.
    super('lady-motor-scanner');
    this.version(4).stores({
      journal: '++id, clientId, createdAt, motorModel, verified',
      specs: '++id, profileId, motorModel', logs: '++id, createdAt, motorModel',
      sessions: '++id, createdAt, motorModel', freezeFrames: '++id, createdAt, code, motorModel',
      baselines: '++id, profileId, condition, createdAt', pendingAi: '++id, createdAt',
      kv: 'key', specOverrides: '++id, profileId', aiHistory: '++id, createdAt',
    });
    this.version(3).stores({
      journal: '++id, clientId, createdAt, motorModel, verified',
      specs: '++id, profileId, motorModel', logs: '++id, createdAt, motorModel',
      sessions: '++id, createdAt, motorModel', freezeFrames: '++id, createdAt, code, motorModel',
      baselines: '++id, profileId, condition, createdAt', pendingAi: '++id, createdAt',
      kv: 'key', specOverrides: '++id, profileId',
    });
    this.version(2).stores({ journal: '++id, clientId, createdAt, motorModel, verified', specs: '++id, profileId, motorModel', logs: '++id, createdAt, motorModel', sessions: '++id, createdAt, motorModel', freezeFrames: '++id, createdAt, code, motorModel' });
    this.version(1).stores({
      journal: '++id, clientId, createdAt, motorModel, verified',
      specs: '++id, profileId, motorModel',
      logs: '++id, createdAt, motorModel',
      sessions: '++id, createdAt, motorModel',
      freezeFrames: '++id, createdAt, code, motorModel',
    });
  }
}

export const db = new LedyDb();

const SEED_JOURNAL: Omit<JournalEntry, 'id'>[] = [
  {
    clientId: 'seed-1', createdAt: '2026-12-10T09:15:00', customerName: 'Contoh bengkel', phone: '', plate: '',
    motorModel: 'Honda BeAT eSP K81', km: 48210, complaint: 'Brebet gas awal, MIL kadang nyala',
    dtc: 'P0122', snapshotSummary: 'TPS sweep ada 3 titik putus di bukaan 12 sampai 20 derajat, aki 14,1V, ECT 92 C.',
    aiSummary: 'Kemungkinan TPS aus pada jalur karbon awal.', actualCause: 'TPS aus, sinyal putus saat sweep.',
    actionTaken: 'Ganti TPS, reset ECM, sweep ulang mulus.', verified: true,
  },
  {
    clientId: 'seed-2', createdAt: '2026-12-14T13:40:00', customerName: 'Contoh bengkel', phone: '', plate: '',
    motorModel: 'Honda Vario 125 eSP K60', km: 61340, complaint: 'Susah starter pagi, starter berat',
    dtc: 'P0562', snapshotSummary: 'Aki kontak ON 11,8V, saat hidup 13,9V, RPM idle 1500.',
    aiSummary: 'Aki lemah, pengisian masih bekerja.', actualCause: 'Aki drop, sel lemah.',
    actionTaken: 'Ganti aki, cek pengisian 14,2V pada 5000 rpm.', verified: true,
  },
  {
    clientId: 'seed-3', createdAt: '2026-12-18T10:05:00', customerName: 'Contoh bengkel', phone: '', plate: '',
    motorModel: 'Honda BeAT eSP K81', km: 55980, complaint: 'Tenaga ngempos putaran atas',
    dtc: 'P0131', snapshotSummary: 'O2 idle panas 0,08V cenderung lean, injektor 3,1 ms, ECT 95 C.',
    aiSummary: 'Campuran lean, curiga tekanan fuel pump turun.', actualCause: 'Filter fuel pump kotor, tekanan hanya 180 kPa.',
    actionTaken: 'Bersihkan tangki, ganti filter pompa, tekanan kembali 294 kPa.', verified: true,
  },
];

export const isSample = (clientId: string) => clientId.startsWith('seed-');

/** ID acak. crypto.randomUUID tidak ada di halaman http lewat IP, padahal itu cara HP membuka aplikasi. */
export const newId = (): string => crypto.randomUUID?.()
  ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export async function getKv<T>(key: string): Promise<T | undefined> {
  return (await db.kv.get(key))?.value as T | undefined;
}
export const setKv = (key: string, value: unknown) =>
  db.kv.put({ key, value, updatedAt: new Date().toISOString() });

// Contoh hanya diisi sekali seumur hidup database, dalam satu transaksi, supaya
// tidak dobel dan tidak muncul lagi setelah dihapus mekanik.
export async function seedLocalDb(): Promise<void> {
  await db.transaction('rw', db.journal, db.specs, db.kv, async () => {
    if (!(await getKv('seeded'))) {
      if ((await db.journal.count()) === 0) await db.journal.bulkAdd(SEED_JOURNAL as JournalEntry[]);
      await setKv('seeded', true);
    }
    // Versi lama bisa menyimpan contoh dan spesifikasi dua kali.
    const seen = new Set<string>();
    await db.journal.filter((j) => {
      if (!isSample(j.clientId)) return false;
      const dup = seen.has(j.clientId); seen.add(j.clientId); return dup;
    }).delete();
    const profiles = new Set<string>();
    await db.specs.reverse().filter((s) => {
      const dup = profiles.has(s.profileId); profiles.add(s.profileId); return dup;
    }).delete();
  });
}

/** Simpan spesifikasi per profil, menggantikan yang lama, bukan menambah baris baru. */
export async function putSpecs(rows: SpecEntry[]): Promise<void> {
  await db.transaction('rw', db.specs, async () => {
    for (const { id: _id, ...row } of rows) {
      if (!row.profileId || typeof row.thresholds !== 'object') throw new Error('Isi spesifikasi tidak valid');
      await db.specs.where('profileId').equals(row.profileId).delete();
      await db.specs.add(row as SpecEntry);
    }
  });
}

const BACKUP_TABLES = ['journal', 'specs', 'logs', 'sessions', 'freezeFrames', 'baselines', 'specOverrides', 'aiHistory'] as const;

export async function backupData(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { app: 'ledy-motor', exportedAt: new Date().toISOString() };
  for (const name of BACKUP_TABLES) out[name] = await db.table(name).toArray();
  return out;
}

/** Gabungkan cadangan. Memulihkan berkas yang sama dua kali tidak menggandakan data. */
export async function restoreData(data: Record<string, unknown>): Promise<number> {
  const rowsOf = (name: string) => (Array.isArray(data[name]) ? data[name] as Record<string, unknown>[] : []);
  if (!BACKUP_TABLES.some((name) => Array.isArray(data[name]))) throw new Error('Bukan berkas cadangan LEDY MOTOR');
  let added = 0;
  await db.transaction('rw', BACKUP_TABLES.map((n) => db.table(n)), async () => {
    for (const name of BACKUP_TABLES) {
      const key = name === 'journal' ? 'clientId' : name === 'specs' || name === 'specOverrides' ? 'profileId' : 'createdAt';
      // Freeze frame beberapa kode bisa punya waktu yang sama persis.
      const idOf = (r: Record<string, unknown>) => `${String(r[key])}|${String(r.code ?? '')}`;
      const existing = new Map((await db.table(name).toArray()).map((r) => [idOf(r), r]));
      for (const { id: _id, ...row } of rowsOf(name)) {
        const old = existing.get(idOf(row));
        const stamp = (r: Record<string, unknown>) => String(r.updatedAt ?? r.createdAt ?? '');
        if (old && stamp(old) >= stamp(row)) continue;
        await db.table(name).put(old ? { ...row, id: old.id } : row);
        existing.set(idOf(row), row);
        added++;
      }
    }
  });
  return added;
}
