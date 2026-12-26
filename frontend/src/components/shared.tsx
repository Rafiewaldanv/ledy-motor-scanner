import type { ReactNode } from 'react';

// Kelas bersama berbasis token tema, benar di gelap dan terang. Semua kontrol
// minimal 48px karena dipakai dengan tangan kotor atau bersarung.
export const cardCls = 'rounded-card border border-line bg-surface text-ink';
export const inputCls =
  'min-h-12 w-full rounded-md border border-control bg-surface px-3 py-2.5 text-base text-ink placeholder:text-sub';
export const labelCls = 'mb-1.5 block text-sm font-medium text-ink';
export const h2Cls = 'text-base font-semibold';
const btn = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-4 py-2.5 text-[15px] font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]';
export const btnPrimary = `${btn} bg-action text-white hover:bg-action-hover`;
export const btnGhost = `${btn} border border-control bg-surface text-ink hover:bg-elevated`;
export const btnQuiet = `${btn} text-brandText hover:bg-elevated`;
export const btnDanger = `${btn} bg-danger text-white hover:bg-danger-hover`;
export const checkRowCls =
  'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-line px-3 py-2.5 text-[15px]';
export const chipCls = (active: boolean) =>
  `min-h-12 rounded-md border px-3.5 text-[15px] font-medium transition-colors duration-150 ${
    active ? 'border-brandText bg-tint text-brandText' : 'border-control bg-surface text-ink hover:bg-elevated'}`;

export const fmt = (v: number | undefined, d = 2) => (v === undefined ? '-' : v.toFixed(d).replace('.', ','));
export const fmtKm = (km: number) => (km > 0 ? `${km.toLocaleString('id-ID')} km` : 'km belum diisi');
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
export const range = (min: number | null, max: number | null, unit = '') => {
  const f = (v: number) => String(v).replace('.', ',');
  const text = min !== null && max !== null ? (min === max ? f(min) : `${f(min)} s/d ${f(max)}`)
    : min !== null ? `minimal ${f(min)}` : max !== null ? `maksimal ${f(max)}` : '-';
  return `${text} ${unit}`.trim();
};

export type Tone = 'pasti' | 'waspada' | 'bahaya' | 'brand' | 'sub';
export const toneText: Record<Tone, string> = {
  pasti: 'text-pasti', waspada: 'text-waspada', bahaya: 'text-bahaya', brand: 'text-brandText', sub: 'text-sub',
};
export const toneBg: Record<Tone, string> = {
  pasti: 'bg-pasti', waspada: 'bg-waspada', bahaya: 'bg-bahaya', brand: 'bg-brandText', sub: 'bg-sub',
};

/** Status: titik berwarna plus kata, jadi tidak bergantung pada warna saja. */
export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${toneText[tone]}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${toneBg[tone]}`} aria-hidden />{children}
    </span>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="text-[22px] font-semibold leading-tight">{title}</h1>
      {children && <p className="mt-1 text-[15px] text-sub">{children}</p>}
    </div>
  );
}

export function Notice({ tone, children, action }: { tone: Tone; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`${cardCls} flex flex-wrap items-center gap-3 p-4`} role={tone === 'bahaya' ? 'alert' : undefined}>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${toneBg[tone]}`} aria-hidden />
      <div className="min-w-[200px] flex-1 text-[15px]">{children}</div>
      {action}
    </div>
  );
}

// Logo inline, sama dengan public/icon.svg.
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#F97316" />
      <path d="M42 18a8.7 8.7 0 0 0-11.5 10.6L17.3 41.8a4.5 4.5 0 1 0 6.4 6.4l13.2-13.2A8.7 8.7 0 0 0 47.5 23.5l-6.3 6.3-4.5-1.3-1.3-4.5 6.3-5.9z"
        fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
