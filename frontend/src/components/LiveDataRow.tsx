import { fmt, Status, toneBg, type Tone } from './shared';

export interface RowScale {
  domainMin: number;
  domainMax: number;
  normalMin: number | null;
  normalMax: number | null;
}

interface Props {
  title: string;
  value: string;
  unit: string;
  raw?: number;
  scale: RowScale | null;
  statusLabel: string;
  statusTone: Tone;
  detail?: string;
  minMax?: { min: number; max: number } | null;
}

export default function LiveDataRow(p: Props) {
  const pct = (v: number) => (p.scale
    ? Math.max(0, Math.min(100, ((v - p.scale.domainMin) / (p.scale.domainMax - p.scale.domainMin)) * 100)) : 0);
  const hasZone = p.scale && (p.scale.normalMin !== null || p.scale.normalMax !== null);
  const from = p.scale?.normalMin != null ? pct(p.scale.normalMin) : 0;
  const to = p.scale?.normalMax != null ? pct(p.scale.normalMax) : 100;

  return (
    <li className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px]">{p.title}</p>
          {p.statusLabel && <Status tone={p.statusTone}>{p.statusLabel}</Status>}
        </div>
        <p className="num shrink-0 text-right text-[22px] font-bold leading-tight">
          {p.value}<span className="ml-1 text-sm font-medium text-sub">{p.unit}</span>
        </p>
      </div>
      {p.scale && p.raw !== undefined && hasZone && (
        <div className="relative mt-2 h-2 rounded-full bg-elevated" aria-hidden>
          <div className="absolute inset-y-0 rounded-full bg-pasti opacity-35" style={{ left: `${from}%`, width: `${Math.max(1, to - from)}%` }} />
          <div className={`absolute -top-1 h-4 w-1 rounded-full ${toneBg[p.statusTone]}`} style={{ left: `calc(${pct(p.raw)}% - 2px)` }} />
        </div>
      )}
      {p.detail && (
        <p className="mt-2 text-sm text-sub">
          {p.detail}{p.minMax ? `. Semenit terakhir ${fmt(p.minMax.min, 1)} s/d ${fmt(p.minMax.max, 1)}` : ''}
        </p>
      )}
    </li>
  );
}
