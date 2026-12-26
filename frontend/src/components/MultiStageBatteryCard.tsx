import { DLC_THIN_ZONE_NOTE, inDlcThinZone, type StageResult } from '../lib/standards';
import { conditionLabel, flagLabel, sourceStatusLabel, stageStatusLabel, verdictLabel } from '../lib/labels';
import type { AppCtx } from './ctx';
import { btnGhost, fmt, Status, toneText, type Tone } from './shared';

const STEPS: { key: 'koeo' | 'cranking' | 'charging_5000'; title: string; instruction: string }[] = [
  { key: 'koeo', title: 'Diam', instruction: 'Kontak ON, mesin mati, tunggu 3 detik.' },
  { key: 'cranking', title: 'Starter', instruction: 'Tekan starter seperti biasa.' },
  { key: 'charging_5000', title: 'Pengisian', instruction: 'Tahan gas 4.000 sampai 5.000 rpm selama 3 detik.' },
];
const toneOf = (s?: StageResult): Tone => (!s || s.status === 'BELUM' ? 'sub'
  : s.status === 'NORMAL' ? 'pasti' : s.status === 'TINGGI' ? 'bahaya' : 'waspada');

// Aplikasi mengenali tahapnya sendiri dari RPM, mekanik cukup mengikuti urutan.
export default function MultiStageBatteryCard({ ctx }: { ctx: AppCtx }) {
  const ms = ctx.multiStage;
  const waiting = ms.stages_completed === 0;
  const verdict = verdictLabel(waiting ? 'MENUNGGU_MESIN' : ms.composite_verdict_code);
  const tone: Tone = waiting || ms.composite_verdict_code === 'INCOMPLETE_TEST' ? 'sub'
    : ms.composite_verdict_code === 'ALL_STAGES_HEALTHY' ? 'pasti' : 'bahaya';
  const koeo = ms.koeo?.value;

  return (
    <div>
      <p className="text-[15px] text-sub">
        Ikuti tiga langkah ini, hasilnya terisi sendiri. Terdeteksi sekarang: {conditionLabel(ctx.detectedPhase).toLowerCase()}.
      </p>
      <ol className="mt-3 divide-y divide-line border-y border-line">
        {STEPS.map(({ key, title, instruction }, i) => {
          const stage = ms[key];
          const value = key === 'cranking' ? stage?.value_min : stage?.value;
          return (
            <li key={key} className="flex gap-3 py-3">
              <span className="num flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-elevated text-sm font-bold" aria-hidden>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium">{title}</p>
                <p className="text-sm text-sub">{instruction}</p>
                {stage && (
                  <p className="mt-1">
                    <Status tone={toneOf(stage)}>{stageStatusLabel(stage.status)}</Status>
                    <span className="text-[13px] text-sub"> ({sourceStatusLabel(stage.source_status ?? 'ESTIMASI_AWAL').toLowerCase()})</span>
                  </p>
                )}
                {stage?.flags.map((f) => <p key={f} className="mt-1 text-sm text-waspada">{flagLabel(f)}</p>)}
              </div>
              <p className="num shrink-0 text-[22px] font-bold">{value === undefined ? '-' : `${fmt(value, 1)} V`}</p>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 rounded-md bg-elevated p-3" role="status">
        <p className={`text-[15px] font-semibold ${tone === 'sub' ? '' : toneText[tone]}`}>{verdict.title}</p>
        <p className="mt-0.5 text-sm">{verdict.advice}</p>
      </div>
      {koeo !== undefined && inDlcThinZone(koeo) && <p className="mt-3 text-sm text-waspada">{DLC_THIN_ZONE_NOTE}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnGhost} onClick={ctx.resetBatteryStages}>Ulangi tes</button>
        {ctx.simulator && (
          <button type="button" className={btnGhost} onClick={ctx.simulateBatteryCycle}>Coba dengan data contoh</button>
        )}
      </div>
    </div>
  );
}
