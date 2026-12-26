import { ClipboardList, Gauge, Stethoscope, TriangleAlert, Wrench } from 'lucide-react';
import type { AppCtx, Tab } from './ctx';

const NAV: { id: Tab; label: string; icon: typeof Gauge }[] = [
  { id: 'scan', label: 'Periksa', icon: Gauge },
  { id: 'dtc', label: 'Kode', icon: TriangleAlert },
  { id: 'ai', label: 'Analisa', icon: Stethoscope },
  { id: 'jurnal', label: 'Jurnal', icon: ClipboardList },
  { id: 'alat', label: 'Alat', icon: Wrench },
];

export default function Navigation({ ctx }: { ctx: AppCtx }) {
  const count = (id: Tab) => (id === 'dtc' ? ctx.dtcActive.length : id === 'ai' ? ctx.pendingCount : 0);
  const aria = (id: Tab, label: string) => {
    const n = count(id);
    return n ? `${label}, ${n} ${id === 'dtc' ? 'kode aktif' : 'antrean'}` : undefined;
  };
  const badge = (id: Tab) => (count(id) > 0 ? (
    <span aria-hidden className={`num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white ${id === 'dtc' ? 'bg-danger' : 'bg-action'}`}>
      {count(id)}
    </span>
  ) : null);

  return (
    <>
      <nav className="sticky top-[60px] hidden h-[calc(100dvh-60px)] w-52 shrink-0 border-r border-line bg-surface p-3 lg:block"
        aria-label="Menu utama">
        {NAV.map((item) => (
          <button key={item.id} type="button" onClick={() => ctx.setTab(item.id)}
            aria-current={ctx.tab === item.id ? 'page' : undefined} aria-label={aria(item.id, item.label)}
            className={`mb-1 flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-[15px] font-medium transition-colors ${
              ctx.tab === item.id ? 'bg-tint text-brandText' : 'text-sub hover:bg-elevated hover:text-ink'}`}>
            <item.icon size={20} aria-hidden />
            <span className="flex-1">{item.label}</span>
            {badge(item.id)}
          </button>
        ))}
      </nav>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Menu utama">
        {NAV.map((item) => (
          <button key={item.id} type="button" onClick={() => ctx.setTab(item.id)}
            aria-current={ctx.tab === item.id ? 'page' : undefined} aria-label={aria(item.id, item.label)}
            className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${
              ctx.tab === item.id ? 'text-brandText' : 'text-sub'}`}>
            <span className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors ${ctx.tab === item.id ? 'bg-tint' : ''}`}>
              <item.icon size={22} aria-hidden />
              <span className="absolute -top-1 right-0.5">{badge(item.id)}</span>
            </span>
            {item.label}
          </button>
        ))}
      </nav>
    </>
  );
}
