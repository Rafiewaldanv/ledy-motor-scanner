import type { AppCtx } from './ctx';
import { dtcName } from '../data/dtc';
import { conditionLabel } from '../lib/labels';
import { readableSummary, statsSummary } from '../lib/report';
import { fmtKm, fmtTime } from './shared';

// Laporan cetak: kasus jurnal terpilih bila ada, selain itu snapshot live.
// Hanya tampil saat mencetak (kelas print-report di index.css).
export default function PrintReport({ ctx }: { ctx: AppCtx }) {
  const j = ctx.printCase;
  return (
    <div className="print-report">
      <h1>Laporan servis LEDY MOTOR</h1>
      {j ? (
        <>
          <p>
            {[fmtTime(j.createdAt), j.motorModel, fmtKm(j.km), j.plate && `plat ${j.plate}`, j.customerName].filter(Boolean).join(', ')}
          </p>
          <h2>Keluhan</h2>
          <p>{j.complaint}</p>
          {j.dtc && <p>Kode kerusakan: {j.dtc}</p>}
          {readableSummary(j.snapshotSummary) && (
            <>
              <h2>Ringkasan data saat diperiksa</h2>
              <p>{readableSummary(j.snapshotSummary)}</p>
            </>
          )}
          {j.aiSummary && (
            <>
              <h2>Ringkas diagnosa awal</h2>
              <p>{j.aiSummary}</p>
            </>
          )}
          {j.actualCause && (
            <>
              <h2>Penyebab asli</h2>
              <p>{j.actualCause}</p>
            </>
          )}
          {j.actionTaken && (
            <>
              <h2>Tindakan perbaikan</h2>
              <p>{j.actionTaken}</p>
            </>
          )}
          <h2>Pengecekan fisik yang sudah dilakukan</h2>
          <ul>
            {j.checklist && j.checklist.length
              ? j.checklist.map((c) => <li key={c}>{c}</li>)
              : <li>Belum ada checklist yang dicentang.</li>}
          </ul>
          <p style={{ marginTop: 12 }}>
            Status: {j.verified ? 'sudah dites dan sembuh' : 'belum dikonfirmasi sembuh'}.
          </p>
        </>
      ) : (
        <>
          <p>
            {[fmtTime(new Date().toISOString()), ctx.motorName, fmtKm(ctx.km), conditionLabel(ctx.condition)].join(', ')}
          </p>
          <h2>Kondisi saat diperiksa</h2>
          <p>
            {statsSummary(ctx.stats) || 'Tidak ada data sensor.'}
          </p>
          <p>
            Kode aktif: {ctx.dtcActive.map(dtcName).join(', ') || (ctx.dtcKnown ? 'tidak ada' : 'belum terbaca')}.
            Riwayat: {ctx.dtcHistory.map(dtcName).join(', ') || (ctx.dtcKnown ? 'tidak ada' : 'belum terbaca')}.
          </p>
          <h2>Keluhan dan temuan</h2>
          <p>{[ctx.complaints.join(', '), ctx.notes].filter(Boolean).join('. ') || 'Tidak dicatat.'}</p>
          {ctx.diagnosis && <p>Ringkas diagnosa awal: {ctx.diagnosis.summary}</p>}
          <h2>Pengecekan fisik yang sudah dilakukan</h2>
          <ul>
            {ctx.checklist.length
              ? ctx.checklist.map((c) => <li key={c}>{c}</li>)
              : <li>Belum ada checklist yang dicentang.</li>}
          </ul>
        </>
      )}
      <p style={{ marginTop: 16 }}>
        Hasil scanner dan AI adalah diagnosa awal. Keputusan perbaikan mengikuti pemeriksaan fisik mekanik.
      </p>
    </div>
  );
}
