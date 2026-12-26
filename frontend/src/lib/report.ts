import type { SnapshotStats } from '../types';
import { paramLabel } from './labels';
import { METRIC_KEYS } from './engine';

const n = (v: number, d: number) => v.toFixed(d).replace('.', ',');

/** Ringkasan angka yang bisa dibaca pelanggan di laporan cetak. */
export function statsSummary(stats: SnapshotStats): string {
  return METRIC_KEYS.filter((m) => stats[m.key]).map((m) => {
    const { min, max, avg } = stats[m.key];
    const unit = m.unit === 'C' ? '°C' : m.unit === 'deg' ? '°' : m.unit;
    const spread = n(min, m.digits) !== n(max, m.digits) ? ` (${n(min, m.digits)} s/d ${n(max, m.digits)})` : '';
    return `${paramLabel(m.key)} ${n(avg, m.digits)} ${unit}${spread}`;
  }).join('; ');
}

/** Jurnal versi lama menyimpan statistik sebagai JSON mentah. Ubah saat ditampilkan. */
export function readableSummary(text: string): string {
  if (!text.startsWith('{')) return text;
  try { return statsSummary(JSON.parse(text) as SnapshotStats); } catch { return ''; }
}
