import type { AppCtx } from './ctx';
import { fmt, range } from './shared';

const MAX_RPM = 12000;
const RED_FROM = 10000;
const CX = 150; const CY = 130; const R = 112;
// Busur 240 derajat dari -120 sampai +120.
const point = (rpm: number, r: number) => {
  const a = ((-120 + (Math.min(rpm, MAX_RPM) / MAX_RPM) * 240) * Math.PI) / 180;
  return { x: CX + Math.sin(a) * r, y: CY - Math.cos(a) * r };
};
const arc = (from: number, to: number) => {
  const a = point(from, R); const b = point(to, R);
  const large = ((to - from) / MAX_RPM) * 240 > 180 ? 1 : 0;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} A ${R} ${R} 0 ${large} 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
};

// Panel instrumen: satu-satunya bagian berwarna pekat di layar, seperti kluster motor.
export default function Tachometer({ ctx }: { ctx: AppCtx }) {
  const d = ctx.display;
  const rpm = d?.rpm ?? 0;
  const stale = ctx.ignitionOff;
  const std = ctx.standardEvals.rpm;
  const limits = d?.idle && std?.rule ? range(std.rule.normal_min, std.rule.normal_max) : '';
  const state = !d ? 'Belum ada data' : stale ? 'Data terakhir'
    : rpm === 0 ? 'Mesin mati' : rpm <= 300 ? 'Starter' : !d.idle ? 'Digas'
      : !limits ? 'Idle' : std.status === 'NORMAL' || std.status === 'ESTIMASI' ? 'Idle normal'
        : std.status === 'DI_BAWAH_STANDAR' ? 'Idle terlalu rendah' : 'Idle terlalu tinggi';
  const bad = state.startsWith('Idle terlalu');

  return (
    <section className="rounded-card bg-navy p-4 text-white" aria-label="Putaran mesin">
      <div className={`relative mx-auto max-w-[300px] ${stale || !d ? 'opacity-60' : ''}`}>
        <svg viewBox="0 0 300 200" className="block w-full" role="img" aria-label={`${rpm} rpm, ${state}`}>
          <path d={arc(0, MAX_RPM)} fill="none" stroke="#475569" strokeWidth="12" />
          <path d={arc(RED_FROM, MAX_RPM)} fill="none" stroke="#EF4444" strokeWidth="12" />
          {rpm > 0 && <path d={arc(0, rpm)} fill="none" stroke="#F97316" strokeWidth="12" />}
          {[0, 2, 4, 6, 8, 10, 12].map((k) => {
            const p = point(k * 1000, 88);
            return (
              <text key={k} x={p.x} y={p.y + 5} textAnchor="middle" fontSize="14"
                fontFamily="JetBrains Mono, monospace" fill={k >= 10 ? '#FCA5A5' : '#CBD5E1'}>{k}</text>
            );
          })}
        </svg>
        <div className="absolute inset-x-0 top-[42%] text-center">
          <p className="num text-[44px] font-bold leading-none">{d ? rpm : '-'}</p>
          <p className="mt-1.5 text-sm text-slate-300">rpm</p>
        </div>
      </div>
      <p className={`-mt-2 text-center text-[15px] font-medium ${bad ? 'text-red-300' : 'text-slate-100'}`}>
        {state}{limits && !stale ? <span className="font-normal text-slate-300"> (standar {limits})</span> : null}
      </p>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="flex flex-col-reverse rounded-md bg-navySoft px-1 py-2">
          <span className="text-[13px] text-slate-200">Aki</span>
          <span className="num text-lg font-bold">{fmt(d?.battery, 1)}<span className="text-sm font-medium"> V</span></span>
        </div>
        <div className="flex flex-col-reverse rounded-md bg-navySoft px-1 py-2">
          <span className="text-[13px] text-slate-200">Suhu mesin</span>
          <span className="num text-lg font-bold">{fmt(d?.ect, 0)}<span className="text-sm font-medium"> °C</span></span>
        </div>
        <div className="rounded-md bg-navySoft">
          <button type="button" onClick={() => ctx.setTab('dtc')}
            className="flex h-full w-full flex-col-reverse items-center rounded-md px-1 py-2">
            <span className="text-[13px] text-slate-200 underline underline-offset-2">Kode aktif</span>
            <span className={`num text-lg font-bold ${ctx.dtcActive.length ? 'text-red-300' : ''}`}>
              {ctx.dtcKnown ? ctx.dtcActive.length : '?'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
