import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { SensorFrame } from '../types';
import { fmt } from './shared';

interface Props {
  frames: SensorFrame[];
  param: keyof SensorFrame;
  label: string;
  unit: string;
  digits: number;
  golden?: number;
  marker?: number; // indeks sampel yang sedang dilihat
}

// Satu parameter satu grafik. Skala RPM dan volt tidak ditumpuk di satu bidang,
// karena dua sumbu membuat hubungan palsu dan sulit dibaca di HP.
export default function SensorChart({ frames, param, label, unit, digits, golden, marker }: Props) {
  const last = frames[marker ?? frames.length - 1]?.[param];
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between text-[15px]">
        <span>{label}</span>
        <span className="num font-bold">{typeof last === 'number' ? `${fmt(last, digits)} ${unit}` : '-'}</span>
      </figcaption>
      <div className="mt-1 h-[120px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={frames.map((f, i) => ({ i, v: f[param] }))} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="i" type="number" domain={[0, 'dataMax']} hide />
            <YAxis width={48} tickCount={4} domain={['auto', 'auto']} axisLine={false} tickLine={false}
              tick={{ fontSize: 12, fill: 'var(--text-sub)' }} tickFormatter={(v: number) => fmt(v, digits > 1 ? 1 : digits)} />
            <Tooltip labelFormatter={() => ''} formatter={(v: number) => [`${fmt(v, digits)} ${unit}`, label]}
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} />
            {golden !== undefined && (
              <ReferenceLine y={golden} stroke="var(--pasti)" strokeDasharray="6 4" ifOverflow="extendDomain" />
            )}
            {marker !== undefined && <ReferenceLine x={marker} stroke="var(--text)" />}
            <Line type="monotone" dataKey="v" dot={false} strokeWidth={2} stroke="var(--brand-text)" isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {golden !== undefined && <p className="text-[13px] text-pasti">Garis putus: patokan sehat {fmt(golden, digits)} {unit}</p>}
    </figure>
  );
}
