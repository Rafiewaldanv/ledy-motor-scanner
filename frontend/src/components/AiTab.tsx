import { useState } from 'react';
import { Mic } from 'lucide-react';
import { shouldQueueAi } from '../lib/standards';
import { dtcName } from '../data/dtc';
import { categoryLabel, conditionLabel, paramLabel, severityLabel, sourceStatusLabel } from '../lib/labels';
import { statsSummary } from '../lib/report';
import type { AppCtx, InspectionForm } from './ctx';
import CollapsibleSection from './CollapsibleSection';
import Modal from './Modal';
import PhotoField from './PhotoField';
import {
  btnGhost, btnPrimary, cardCls, checkRowCls, chipCls, fmtKm, fmtTime, h2Cls, inputCls, labelCls, Notice, PageTitle, range, Status,
} from './shared';

const COMPLAINTS = ['Brebet gas awal', 'Susah starter pagi', 'Idle tidak stabil', 'Boros bensin', 'Tenaga ngempos', 'Lampu MIL nyala'];
const EMPTY: InspectionForm = { actualCause: '', actionTaken: '', customerName: '', plate: '', photoDataUrl: '', verified: false };

export default function AiTab({ ctx }: { ctx: AppCtx }) {
  const [saveModal, setSaveModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [doneSteps, setDoneSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const result = ctx.aiResult;
  const d = result?.diagnosis;
  const canQueue = ctx.aiError !== '' && shouldQueueAi(ctx.aiError, ctx.online);
  const text = (key: 'actualCause' | 'actionTaken' | 'customerName' | 'plate', label: string, placeholder = '') => (
    <div>
      <label className={labelCls} htmlFor={`save-${key}`}>{label}</label>
      <input id={`save-${key}`} className={inputCls} value={form[key]} placeholder={placeholder} autoComplete="off"
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );
  const save = async () => {
    setBusy(true);
    try {
      await ctx.saveInspection(form);
      setSaveModal(false); setForm(EMPTY); setDoneSteps([]);
      ctx.setTab('scan');
    } catch { ctx.say('Gagal menyimpan. Penyimpanan perangkat mungkin penuh, coba tanpa foto.'); } finally { setBusy(false); }
  };

  return (
    <>
      <PageTitle title="Analisa">
        {ctx.motorName}, {fmtKm(ctx.km)}, {conditionLabel(ctx.condition).toLowerCase()}
      </PageTitle>

      {!ctx.recorded && !d && (
        <Notice tone="waspada" action={<button type="button" className={btnGhost} onClick={() => ctx.setTab('scan')}>Ke layar Periksa</button>}>
          Belum ada rekaman 5 detik. Analisa tetap bisa jalan memakai data yang sedang tampil, tetapi hasilnya kurang kuat.
        </Notice>
      )}

      {!d && (
        <section className={`${cardCls} p-4`}>
          <h2 className={h2Cls}>Keluhan pelanggan</h2>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Keluhan yang sering">
            {COMPLAINTS.map((c) => (
              <button key={c} type="button" aria-pressed={ctx.complaints.includes(c)} className={chipCls(ctx.complaints.includes(c))}
                onClick={() => ctx.setComplaints(ctx.complaints.includes(c) ? ctx.complaints.filter((x) => x !== c) : [...ctx.complaints, c])}>
                {c}
              </button>
            ))}
          </div>
          <div className="mt-4">
            <label className={labelCls} htmlFor="notes">Catatan gejala</label>
            <div className="relative">
              <textarea id="notes" className={`${inputCls} pr-14`} rows={3} value={ctx.notes} onChange={(e) => ctx.setNotes(e.target.value)}
                placeholder="Contoh: brebet hanya saat mesin panas" />
              <button type="button" onClick={ctx.dictate} aria-label="Dikte dengan suara"
                className="absolute right-1 top-1 flex h-12 w-12 items-center justify-center rounded-md text-brandText hover:bg-elevated">
                <Mic size={20} aria-hidden />
              </button>
            </div>
            <p className="mt-1 text-sm text-sub">Jangan tulis nama pelanggan di sini, karena catatan ini dikirim ke AI.</p>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button type="button" className={btnPrimary} onClick={() => void ctx.runDiagnosis()} disabled={ctx.aiLoading}>
              {ctx.aiLoading ? 'Sedang menganalisa...' : 'Minta analisa AI'}
            </button>
            <button type="button" className={btnGhost} onClick={() => setSaveModal(true)} disabled={ctx.aiLoading}>
              Simpan tanpa AI
            </button>
          </div>
          <p className="mt-2 text-sm text-sub" role="status">
            {ctx.aiLoading ? 'Biasanya setengah sampai dua menit. Boleh pindah layar, hasilnya masuk ke daftar di bawah.'
              : !ctx.backend ? 'Server bengkel belum terjangkau.'
                : !ctx.backend.ai_configured ? 'Kunci AI belum diisi di server. Bagian lain tetap bisa dipakai.'
                  : `AI siap (${ctx.backend.ai_model}).`}
          </p>
          {ctx.aiError && (
            <div className="mt-3 rounded-md bg-elevated p-3" role="alert">
              <Status tone="bahaya">Analisa gagal</Status>
              <p className="mt-1 text-[15px]">{ctx.aiError}</p>
              {canQueue && (
                <button type="button" className={`${btnGhost} mt-3`} onClick={() => void ctx.queueAi()}>Simpan ke antrean</button>
              )}
            </div>
          )}
        </section>
      )}

      {ctx.pendingCount > 0 && (
        <Notice tone="waspada" action={<button type="button" className={btnGhost} disabled={ctx.aiLoading} onClick={() => void ctx.processPendingAi()}>Proses antrean</button>}>
          {ctx.pendingCount} analisa menunggu server.
        </Notice>
      )}

      {result && d && (
        <section className={`${cardCls} p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Hasil analisa</h2>
            <Status tone={d.severity === 'critical' || d.severity === 'high' ? 'bahaya' : d.severity === 'medium' ? 'waspada' : 'pasti'}>
              Tingkat {severityLabel(d.severity).toLowerCase()}
            </Status>
          </div>
          <p className="text-sm text-sub">{result.motorModel}, {fmtTime(result.createdAt)}</p>
          <p className="mt-3 text-base">{d.summary}</p>
          <p className="mt-3 rounded-md bg-elevated p-3 text-[15px]">
            <strong className="font-semibold">Ini dugaan, bukan vonis.</strong> {d.manual_check_warning}
          </p>

          <h3 className="mt-5 font-semibold">Kemungkinan penyebab</h3>
          <ol className="mt-1 divide-y divide-line">
            {d.possible_causes.map((c) => (
              <li key={c.component} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium">{c.component}</p>
                  <Status tone={c.probability === 'tinggi' ? 'bahaya' : c.probability === 'sedang' ? 'waspada' : 'sub'}>Peluang {c.probability}</Status>
                </div>
                <p className="mt-0.5 text-[15px]">{c.reason}</p>
                <p className="mt-0.5 text-sm text-sub">{categoryLabel(c.category)}</p>
              </li>
            ))}
          </ol>

          <h3 className="mt-4 font-semibold">Urutan pengecekan</h3>
          <div className="mt-2 grid gap-2">
            {d.inspection_steps.map((s, i) => (
              <label key={s} className={checkRowCls}>
                <input type="checkbox" className="h-5 w-5 shrink-0" checked={doneSteps.includes(s)}
                  onChange={(e) => setDoneSteps(e.target.checked ? [...doneSteps, s] : doneSteps.filter((x) => x !== s))} />
                <span className={doneSteps.includes(s) ? 'text-sub line-through' : ''}>{i + 1}. {s}</span>
              </label>
            ))}
          </div>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button type="button" className={btnPrimary} onClick={() => setSaveModal(true)}>Simpan ke jurnal</button>
            <button type="button" className={btnGhost} onClick={() => ctx.showAiResult(null)}>Ubah keluhan</button>
          </div>

          <details className="mt-4 border-t border-line pt-2">
            <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-medium text-brandText">Dasar analisa ini</summary>
            <ul className="list-disc space-y-1 pl-5 text-[15px]">{d.confirmed_ecu_facts.map((f) => <li key={f}>{f}</li>)}</ul>
            <p className="mt-3 text-sm text-sub">
              {d.reference_used}
              {ctx.aiRefs && ` Manual lokal ${ctx.aiRefs.manual ? 'dipakai' : 'tidak ada'}, ${ctx.aiRefs.journal_cases} kasus jurnal serupa.`}
            </p>
            <ul className="mt-3 space-y-1 text-sm text-sub">
              {ctx.standardsUsed.map((r) => (
                <li key={`${r.parameter_key}-${r.operating_condition}`}>
                  {paramLabel(r.parameter_key)}: {range(r.normal_min, r.normal_max, r.unit)} ({sourceStatusLabel(r.source_status).toLowerCase()})
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      {!d && (
        <CollapsibleSection title="Data yang akan dikirim" subtitle="Tanpa nama, nomor HP, plat, dan foto">
          <p className="text-[15px]">{statsSummary(ctx.stats) || 'Belum ada data sensor.'}</p>
          <p className="mt-2 text-[15px]">
            Kode aktif: {ctx.dtcActive.map(dtcName).join(', ') || (ctx.dtcKnown ? 'tidak ada' : 'belum terbaca')}.
            Cek fisik selesai: {ctx.checklist.join('; ') || 'belum ada'}.
          </p>
          <p className="mt-2 text-sm text-sub">
            Analisa berjalan di Google Gemini. Pada paket gratis, Google boleh memakai isinya untuk mengembangkan produknya.
          </p>
        </CollapsibleSection>
      )}

      {ctx.aiHistory.length > 0 && (
        <CollapsibleSection title="Hasil AI terakhir" subtitle={`${ctx.aiHistory.length} tersimpan di perangkat ini`}>
          <ul className="divide-y divide-line">
            {ctx.aiHistory.map((h) => (
              <li key={h.id}>
                <button type="button" className="w-full py-3 text-left"
                  onClick={() => { ctx.showAiResult(h); setDoneSteps([]); window.scrollTo(0, 0); }}>
                  <span className="block font-medium">{h.motorModel}</span>
                  <span className="line-clamp-2 text-[15px] text-sub">{h.summary}</span>
                  <span className="block text-sm text-sub">{fmtTime(h.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      )}

      <Modal open={saveModal} title="Simpan ke jurnal" onClose={() => setSaveModal(false)}>
        <div className="mt-1 grid gap-4">
          {text('actualCause', 'Penyebab asli', 'Contoh: TPS aus')}
          {text('actionTaken', 'Tindakan', 'Contoh: ganti TPS, reset ECM')}
          <label className={checkRowCls}>
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={form.verified} disabled={!form.actualCause.trim()}
              onChange={(e) => setForm({ ...form, verified: e.target.checked })} />
            <span>Sudah dites jalan dan sembuh
              <span className="block text-sm text-sub">Hanya kasus sembuh yang dipakai AI sebagai rujukan</span></span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('customerName', 'Nama pelanggan (opsional)')}
            {text('plate', 'Plat nomor (opsional)')}
          </div>
          <PhotoField value={form.photoDataUrl} say={ctx.say} onChange={(v) => setForm((f) => ({ ...f, photoDataUrl: v }))} />
          <p className="text-sm text-sub">Nama, plat, dan foto hanya tersimpan di perangkat ini. Penyebab bisa dilengkapi nanti dari Jurnal.</p>
        </div>
        <button type="button" className={`${btnPrimary} mt-5 w-full`} disabled={busy} onClick={() => void save()}>
          {busy ? 'Menyimpan...' : 'Simpan'}
        </button>
      </Modal>
    </>
  );
}
