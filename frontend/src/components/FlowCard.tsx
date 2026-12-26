import { Check } from 'lucide-react';
import { FLOW_STEPS, type FlowStep } from '../lib/flow';
import { conditionLabel } from '../lib/labels';
import type { AppCtx } from './ctx';
import { btnGhost, btnPrimary, cardCls } from './shared';

// Kartu paling atas di layar Periksa: di langkah mana, dan apa tombol berikutnya.
export default function FlowCard({ ctx }: { ctx: AppCtx }) {
  const at = ctx.flow === 'selesai' ? FLOW_STEPS.length : FLOW_STEPS.findIndex((s) => s.id === ctx.flow);
  const left = Math.max(1, Math.ceil(5 - ctx.recordProgress));
  const content: Record<FlowStep, { title: string; body: string; action: string; run: () => void }> = {
    motor: {
      title: 'Motor apa yang masuk?', body: 'Batas normal tiap model berbeda, jadi pilih dulu motornya.',
      action: 'Pilih motor', run: ctx.openSetup,
    },
    sambung: {
      title: 'Hubungkan alat ke motor', body: 'Colok alat ke soket DLC, lalu putar kontak ke ON.',
      action: 'Buka koneksi', run: () => ctx.setTab('alat'),
    },
    rekam: {
      title: ctx.recording ? `Merekam, ${left} detik lagi` : 'Rekam data mesin',
      body: ctx.recording ? 'Tahan kondisi mesin, jangan ubah gas.'
        : `Kondisi: ${conditionLabel(ctx.condition)}. Tahan seperti saat gejalanya muncul.`,
      action: 'Rekam 5 detik', run: ctx.recordSnapshot,
    },
    analisa: {
      title: 'Data sudah terekam', body: 'Isi keluhan pelanggan, lalu minta analisa atau langsung simpan.',
      action: 'Lanjut ke analisa', run: () => ctx.setTab('ai'),
    },
    simpan: {
      title: 'Hasil analisa siap', body: 'Cek fisik dulu, lalu catat penyebab aslinya.',
      action: 'Buka hasil', run: () => ctx.setTab('ai'),
    },
    selesai: {
      title: 'Pemeriksaan tersimpan', body: 'Mulai baru supaya data motor ini tidak tercampur.',
      action: 'Motor berikutnya', run: ctx.newInspection,
    },
  };
  const c = content[ctx.flow];

  return (
    <section className={`${cardCls} p-4`} aria-label="Langkah pemeriksaan">
      <ol className="flex">
        {FLOW_STEPS.map((s, i) => (
          <li key={s.id} aria-current={i === at ? 'step' : undefined} className="relative flex-1 text-center">
            {i > 0 && (
              <span aria-hidden className={`absolute left-[calc(-50%+18px)] right-[calc(50%+18px)] top-[13px] h-0.5 ${i <= at ? 'bg-action' : 'bg-line'}`} />
            )}
            <span aria-hidden className={`num relative mx-auto flex h-7 w-7 items-center justify-center rounded-full border-2 text-[13px] font-bold ${
              i < at ? 'border-action bg-action text-white'
                : i === at ? 'border-action bg-surface text-brandText' : 'border-line bg-surface text-sub'}`}>
              {i < at ? <Check size={15} strokeWidth={3} /> : i + 1}
            </span>
            <span className={`mt-1 block text-[13px] ${i === at ? 'font-semibold text-ink' : 'text-sub'}`}>{s.label}</span>
            {i < at && <span className="sr-only">, selesai</span>}
          </li>
        ))}
      </ol>
      <div className="mt-4">
        <h1 className="text-lg font-semibold" aria-live="polite">{c.title}</h1>
        <p className="text-[15px] text-sub">{c.body}</p>
      </div>
      {ctx.recording ? (
        <div className="mt-4 flex h-12 items-center" role="progressbar" aria-label="Kemajuan perekaman"
          aria-valuemin={0} aria-valuemax={5} aria-valuenow={Math.round(ctx.recordProgress)}>
          <div className="h-3 w-full overflow-hidden rounded-full bg-elevated">
            <div className="h-full origin-left rounded-full bg-action" style={{ transform: `scaleX(${ctx.recordProgress / 5})` }} />
          </div>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <button type="button" className={`${btnPrimary} flex-1`} onClick={c.run}>{c.action}</button>
          {(ctx.flow === 'analisa' || ctx.flow === 'simpan') && (
            <button type="button" className={btnGhost} onClick={ctx.recordSnapshot}>Rekam ulang</button>
          )}
        </div>
      )}
    </section>
  );
}
