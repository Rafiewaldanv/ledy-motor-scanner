import { useState } from 'react';
import { Download, Pencil, Printer, Trash2 } from 'lucide-react';
import type { JournalEntry, SensorFrame } from '../types';
import type { SessionEntry } from '../lib/db';
import type { AppCtx } from './ctx';
import CollapsibleSection from './CollapsibleSection';
import Modal from './Modal';
import PhotoField from './PhotoField';
import SensorChart from './SensorChart';
import { isSample } from '../lib/db';
import { readableSummary } from '../lib/report';
import {
  btnDanger, btnGhost, btnPrimary, cardCls, checkRowCls, chipCls, fmt, fmtKm, fmtTime, inputCls, labelCls, PageTitle, Status,
} from './shared';

type Filter = 'semua' | 'terverifikasi' | 'belum';

const DELTA_PARAMS: { key: keyof SensorFrame; label: string; unit: string; digits: number }[] = [
  { key: 'rpm', label: 'RPM', unit: 'rpm', digits: 0 },
  { key: 'tpsVolt', label: 'TPS', unit: 'V', digits: 2 },
  { key: 'ect', label: 'Suhu mesin', unit: '°C', digits: 0 },
  { key: 'mapKpa', label: 'MAP', unit: 'kPa', digits: 0 },
  { key: 'o2', label: 'Sensor O2', unit: 'V', digits: 2 },
  { key: 'injectorMs', label: 'Injektor', unit: 'ms', digits: 1 },
  { key: 'battery', label: 'Aki', unit: 'V', digits: 2 },
];
const avgOf = (s: SessionEntry, key: keyof SensorFrame): number | undefined => {
  const vals = s.frames.map((f) => f[key]).filter((v): v is number => typeof v === 'number');
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
};

export default function JournalTab({ ctx }: { ctx: AppCtx }) {
  const [formError, setFormError] = useState('');
  const [deleteSessionOpen, setDeleteSessionOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>('semua');
  const [editEntry, setEditEntry] = useState<JournalEntry | null>(null);
  const [deleteEntry, setDeleteEntry] = useState<JournalEntry | null>(null);
  const [playbackId, setPlaybackId] = useState<number | ''>('');
  const [compareId, setCompareId] = useState<number | ''>('');
  const [scrub, setScrub] = useState(0);
  const [shown, setShown] = useState(20);
  const [form, setForm] = useState({
    customerName: '', phone: '', plate: '', motorModel: '', km: '', dtc: '',
    complaint: '', actualCause: '', actionTaken: '', photoDataUrl: '', verified: false,
  });

  const filtered = ctx.journal.filter((j) => {
    if (filter === 'terverifikasi' && !j.verified) return false;
    if (filter === 'belum' && j.verified) return false;
    return `${j.motorModel} ${j.complaint} ${j.actualCause} ${j.dtc}`
      .toLowerCase().includes(ctx.journalSearch.toLowerCase());
  });

  const submitManual = async () => {
    if (!form.complaint.trim()) {
      setFormError('Isi keluhannya dulu.');
      document.getElementById('nj-complaint')?.focus();
      return;
    }
    setFormError('');
    await ctx.addJournal({
      customerName: form.customerName, phone: form.phone, plate: form.plate,
      motorModel: form.motorModel.trim() || `${ctx.profile.brand} ${ctx.profile.model}`,
      km: Number(form.km) || 0,
      complaint: form.complaint, dtc: form.dtc.trim(),
      snapshotSummary: '', aiSummary: '',
      actualCause: form.actualCause, actionTaken: form.actionTaken,
      verified: form.verified, checklist: [],
      photoDataUrl: form.photoDataUrl || undefined,
    });
    setForm({
      customerName: '', phone: '', plate: '', motorModel: '', km: '', dtc: '',
      complaint: '', actualCause: '', actionTaken: '', photoDataUrl: '', verified: false,
    });
  };

  const playback = ctx.sessions.find((s) => s.id === playbackId) ?? ctx.sessions[0];
  const compare = ctx.sessions.find((s) => s.id === compareId);
  const idx = playback ? Math.min(scrub, playback.frames.length - 1) : 0;
  const at = playback?.frames[idx];

  return (
    <>
      <PageTitle title="Jurnal bengkel">Kasus yang pernah ditangani, tersimpan di perangkat ini</PageTitle>
      <section className={`${cardCls} p-4`}>
        <label className={labelCls} htmlFor="journal-search">Cari kasus</label>
        <input id="journal-search" type="search" className={inputCls} value={ctx.journalSearch}
          onChange={(e) => ctx.setJournalSearch(e.target.value)} placeholder="Contoh: brebet, TPS, P0122" />
        <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Saring kasus">
          {([['semua', 'Semua'], ['terverifikasi', 'Sembuh'], ['belum', 'Proses']] as [Filter, string][]).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} className={chipCls(filter === id)} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
        {ctx.backend && ctx.journalSearch.trim() && (
          <button type="button" className={`${btnGhost} mt-3 w-full`} onClick={() => void ctx.searchBackendCases()}>
            Cari juga di server bengkel
          </button>
        )}

        {ctx.serverCases !== null && (
          <div className="mt-4 rounded-md bg-elevated p-3">
            <h2 className="font-semibold">Kasus mirip di server ({ctx.serverCases.length})</h2>
            {ctx.serverCases.length === 0 && <p className="mt-1 text-[15px] text-sub">Tidak ada yang mirip.</p>}
            <ul className="divide-y divide-line">
              {ctx.serverCases.map((c, i) => (
                <li key={i} className="py-3 text-[15px]">
                  <p className="font-medium">{c.motor_model}</p>
                  <p><span className="text-sub">Keluhan:</span> {c.complaint}</p>
                  <p><span className="text-sub">Penyebab:</span> {c.actual_cause || 'belum dicatat'}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {filtered.length === 0 && (
        <p className="py-4 text-[15px] text-sub">
          {ctx.journal.length === 0 ? 'Belum ada kasus. Simpan dari layar Analisa, atau catat manual di bawah.' : 'Tidak ada kasus yang cocok. Coba kata lain.'}
        </p>
      )}
      <ul className="grid gap-3 lg:grid-cols-2 lg:items-start">
        {filtered.slice(0, shown).map((j) => (
          <li key={j.clientId} className={`${cardCls} p-4`}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-semibold">{j.motorModel}</h2>
              {isSample(j.clientId) ? <Status tone="sub">Contoh</Status>
                : j.verified ? <Status tone="pasti">Sembuh</Status> : <Status tone="waspada">Proses</Status>}
            </div>
            <p className="text-sm text-sub">
              {[fmtTime(j.createdAt), fmtKm(j.km), j.plate, isSample(j.clientId) ? '' : j.customerName].filter(Boolean).join(', ')}
            </p>
            <dl className="mt-2 space-y-1.5 text-[15px]">
              <div><dt className="inline text-sub">Keluhan: </dt><dd className="inline">{j.complaint}</dd></div>
              {j.dtc && <div><dt className="inline text-sub">Kode: </dt><dd className="num inline">{j.dtc}</dd></div>}
              <div><dt className="inline text-sub">Penyebab: </dt><dd className="inline">{j.actualCause || 'belum dicatat'}</dd></div>
              {j.actionTaken && <div><dt className="inline text-sub">Tindakan: </dt><dd className="inline">{j.actionTaken}</dd></div>}
            </dl>
            {(j.aiSummary || readableSummary(j.snapshotSummary) || j.photoDataUrl || j.checklist?.length) && (
              <details className="mt-1">
                <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium text-brandText">Rincian</summary>
                <div className="space-y-2 text-[15px]">
                  {j.aiSummary && <p><span className="text-sub">Analisa AI:</span> {j.aiSummary}</p>}
                  {readableSummary(j.snapshotSummary) && <p><span className="text-sub">Data:</span> {readableSummary(j.snapshotSummary)}</p>}
                  {Boolean(j.checklist?.length) && <p><span className="text-sub">Cek fisik:</span> {j.checklist!.join('; ')}</p>}
                  {j.photoDataUrl && <img src={j.photoDataUrl} alt="Foto kondisi komponen" className="max-h-60 rounded-md border border-line" />}
                </div>
              </details>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" className={`${btnGhost} flex-1`} onClick={() => setEditEntry({ ...j })}>
                <Pencil size={17} aria-hidden />{j.actualCause ? 'Edit' : 'Lengkapi'}
              </button>
              <button type="button" className={btnGhost} aria-label="Cetak laporan" onClick={() => ctx.printJournalCase(j)}>
                <Printer size={18} aria-hidden />
              </button>
              <button type="button" className={`${btnGhost} text-bahaya`} aria-label="Hapus kasus" onClick={() => setDeleteEntry(j)}>
                <Trash2 size={18} aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {filtered.length > shown && (
        <button type="button" className={`${btnGhost} w-full`} onClick={() => setShown(shown + 20)}>
          Tampilkan lagi ({filtered.length - shown})
        </button>
      )}

      <CollapsibleSection title="Rekaman panjang" subtitle={`${ctx.sessions.length} rekaman, bisa dibandingkan sebelum dan sesudah servis`}>
        {ctx.sessions.length === 0 && (
          <p className="text-sm text-sub">
            Belum ada. Rekam dari layar Periksa bagian Rekam panjang, sekali sebelum servis dan sekali sesudahnya.
          </p>
        )}
        {playback && (
          <div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className={labelCls} htmlFor="playback">Rekaman</label>
                <select id="playback" className={inputCls} value={playback.id}
                  onChange={(e) => { setPlaybackId(Number(e.target.value)); setScrub(0); }}>
                  {ctx.sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}, {s.motorModel}, {fmtTime(s.createdAt)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="compare">Bandingkan dengan</label>
                <select id="compare" className={inputCls} value={compareId}
                  onChange={(e) => setCompareId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Tidak dibandingkan</option>
                  {ctx.sessions.filter((s) => s.id !== playback.id).map((s) => (
                    <option key={s.id} value={s.id}>{s.label}, {fmtTime(s.createdAt)}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4 space-y-4">
              <SensorChart frames={playback.frames} param="rpm" label="Putaran mesin" unit="rpm" digits={0} marker={idx} />
              <SensorChart frames={playback.frames} param="tpsVolt" label="TPS bukaan gas" unit="V" digits={2} marker={idx} />
            </div>
            <label className={labelCls} htmlFor="scrub">
              Geser waktu (titik {idx + 1} dari {playback.frames.length})
            </label>
            <input id="scrub" type="range" className="h-12 w-full" min={0}
              max={playback.frames.length - 1} value={idx}
              onChange={(e) => setScrub(Number(e.target.value))} />
            {at && (
              <p className="num mt-1 text-sm">
                RPM {at.rpm}, TPS {fmt(at.tpsVolt)} V, suhu {fmt(at.ect, 0)} °C, aki {fmt(at.battery)} V
                {at.mapKpa !== undefined && `, MAP ${fmt(at.mapKpa, 0)} kPa`}{at.o2 !== undefined && `, O2 ${fmt(at.o2)} V`}
              </p>
            )}
            {compare && (
              <table className="mt-3 w-full text-left text-[15px]">
                <thead>
                  <tr className="text-sm text-sub">
                    <th className="py-1 pr-2 font-medium">Rata-rata</th>
                    <th className="py-1 pr-2 text-right font-medium">{playback.label}</th>
                    <th className="py-1 text-right font-medium">{compare.label}</th>
                  </tr>
                </thead>
                <tbody>
                  {DELTA_PARAMS.map(({ key, label, unit, digits }) => {
                    const a = avgOf(playback, key); const b = avgOf(compare, key);
                    if (a === undefined || b === undefined) return null;
                    const delta = b - a;
                    return (
                      <tr key={key} className="border-t border-line align-top">
                        <td className="py-2 pr-2">{label}</td>
                        <td className="num py-2 pr-2 text-right">{fmt(a, digits)} {unit}</td>
                        <td className="num py-2 text-right">{fmt(b, digits)} {unit}
                          <span className="block text-sm text-sub">{delta >= 0 ? '+' : ''}{fmt(delta, digits)}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btnGhost} onClick={() => ctx.exportSessionCsv(playback)}>
                <Download size={16} aria-hidden />Unduh CSV
              </button>
              <button type="button" className={`${btnGhost} text-bahaya`}
                onClick={() => setDeleteSessionOpen(true)}>
                <Trash2 size={16} aria-hidden />Hapus
              </button>
            </div>
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection title="Catat kasus manual" subtitle="Untuk motor yang tidak discan">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:col-span-3">
            <label className={labelCls} htmlFor="nj-complaint">Keluhan (wajib)</label>
            <input id="nj-complaint" className={inputCls} value={form.complaint} aria-invalid={formError !== ''} aria-describedby="nj-error"
              onChange={(e) => { setForm({ ...form, complaint: e.target.value }); setFormError(''); }} />
            <p id="nj-error" className="mt-1 text-sm text-bahaya" role="alert">{formError}</p>
          </div>
          <div>
            <label className={labelCls} htmlFor="nj-motor">Model motor</label>
            <input id="nj-motor" className={inputCls} value={form.motorModel}
              onChange={(e) => setForm({ ...form, motorModel: e.target.value })}
              placeholder={`${ctx.profile.brand} ${ctx.profile.model}`} />
          </div>
          <div>
            <label className={labelCls} htmlFor="nj-km">Odometer (km)</label>
            <input id="nj-km" inputMode="numeric" className={`${inputCls} num`} value={form.km}
              onChange={(e) => setForm({ ...form, km: e.target.value.replace(/\D/g, '') })}
              placeholder="Contoh: 48210" />
          </div>
          <div>
            <label className={labelCls} htmlFor="nj-dtc">Kode kerusakan (DTC)</label>
            <input id="nj-dtc" className={`${inputCls} num`} value={form.dtc}
              onChange={(e) => setForm({ ...form, dtc: e.target.value })}
              placeholder="Contoh: P0122" />
          </div>
          {([['customerName', 'Nama pelanggan (opsional)'], ['phone', 'Nomor HP (opsional)'], ['plate', 'Plat nomor (opsional)']] as const)
            .map(([key, text]) => (
              <div key={key}>
                <label className={labelCls} htmlFor={`nj-${key}`}>{text}</label>
                <input id={`nj-${key}`} className={inputCls} value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
              </div>
            ))}
          <div>
            <label className={labelCls} htmlFor="nj-cause">Penyebab asli</label>
            <input id="nj-cause" className={inputCls} value={form.actualCause}
              onChange={(e) => setForm({ ...form, actualCause: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls} htmlFor="nj-action">Tindakan perbaikan</label>
            <input id="nj-action" className={inputCls} value={form.actionTaken}
              onChange={(e) => setForm({ ...form, actionTaken: e.target.value })} />
          </div>
        </div>
        <label className={`${checkRowCls} mt-4`}>
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={form.verified} disabled={!form.actualCause.trim()}
            onChange={(e) => setForm({ ...form, verified: e.target.checked })} />
          Sudah dites jalan dan sembuh
        </label>
        <div className="mt-4"><PhotoField value={form.photoDataUrl} say={ctx.say} onChange={(v) => setForm((f) => ({ ...f, photoDataUrl: v }))} /></div>
        <button type="button" className={`${btnPrimary} mt-4 w-full sm:w-auto`} onClick={() => void submitManual()}>Simpan kasus</button>
      </CollapsibleSection>

      {ctx.logs.length > 0 && (
        <CollapsibleSection title="Catatan angka cepat" subtitle="Dari tombol Catat angka saat ini">
          <ul className="space-y-3 text-sm">
            {ctx.logs.slice(0, 10).map((l) => (
              <li key={l.id}>
                <span className="block font-medium">{l.motorModel}, {fmtTime(l.createdAt)}</span>{l.summary}
              </li>
            ))}
          </ul>
        </CollapsibleSection>
      )}

      <button type="button" className={`${btnGhost} w-full sm:w-auto`} onClick={ctx.printLiveReport}>
        <Printer size={18} aria-hidden />Cetak laporan motor yang sedang diperiksa
      </button>

      <Modal open={editEntry !== null} title="Edit kasus" onClose={() => setEditEntry(null)}>
        {editEntry && (
          <div className="mt-1 grid gap-4">
            <div>
              <label className={labelCls} htmlFor="edit-motor">Model motor</label>
              <input id="edit-motor" className={inputCls} value={editEntry.motorModel}
                onChange={(e) => setEditEntry({ ...editEntry, motorModel: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls} htmlFor="edit-km">Odometer (km)</label>
                <input id="edit-km" inputMode="numeric" className={`${inputCls} num`} value={editEntry.km || ''}
                  onChange={(e) => setEditEntry({ ...editEntry, km: Number(e.target.value.replace(/\D/g, '')) })} />
              </div>
              <div>
                <label className={labelCls} htmlFor="edit-dtc">Kode kerusakan (DTC)</label>
                <input id="edit-dtc" className={`${inputCls} num`} value={editEntry.dtc}
                  onChange={(e) => setEditEntry({ ...editEntry, dtc: e.target.value })} />
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-complaint">Keluhan</label>
              <input id="edit-complaint" className={inputCls} value={editEntry.complaint}
                onChange={(e) => setEditEntry({ ...editEntry, complaint: e.target.value })} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-cause">Penyebab asli</label>
              <input id="edit-cause" className={inputCls} value={editEntry.actualCause}
                onChange={(e) => setEditEntry({ ...editEntry, actualCause: e.target.value })} />
            </div>
            <div>
              <label className={labelCls} htmlFor="edit-action">Tindakan perbaikan</label>
              <input id="edit-action" className={inputCls} value={editEntry.actionTaken}
                onChange={(e) => setEditEntry({ ...editEntry, actionTaken: e.target.value })} />
            </div>
            <label className={checkRowCls}>
              <input type="checkbox" className="h-5 w-5" checked={editEntry.verified}
                onChange={(e) => setEditEntry({ ...editEntry, verified: e.target.checked })} />
              Sudah dites jalan dan sembuh
            </label>
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" className={btnGhost} onClick={() => setEditEntry(null)}>Batal</button>
          <button type="button" className={`${btnPrimary} flex-1`}
            onClick={() => { if (editEntry) void ctx.updateJournal(editEntry).then(() => setEditEntry(null)); }}>
            Simpan perubahan
          </button>
        </div>
      </Modal>

      <Modal open={deleteEntry !== null} title="Hapus kasus" onClose={() => setDeleteEntry(null)}>
        <p className="text-[15px] text-sub">
          Kasus {deleteEntry?.motorModel} dengan keluhan "{deleteEntry?.complaint}" akan dihapus
          dari perangkat ini dan tidak bisa dikembalikan.
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={btnGhost} onClick={() => setDeleteEntry(null)}>Batal</button>
          <button type="button" className={`${btnDanger} flex-1`}
            onClick={() => {
              if (deleteEntry?.id) void ctx.deleteJournal(deleteEntry.id);
              setDeleteEntry(null);
            }}>
            Hapus kasus
          </button>
        </div>
      </Modal>

      <Modal open={deleteSessionOpen} title="Hapus rekaman" onClose={() => setDeleteSessionOpen(false)}>
        <p className="text-[15px] text-sub">Rekaman "{playback?.label}" dihapus dari perangkat ini dan tidak bisa dikembalikan.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={btnGhost} onClick={() => setDeleteSessionOpen(false)}>Batal</button>
          <button type="button" className={`${btnDanger} flex-1`}
            onClick={() => { if (playback?.id) void ctx.deleteSession(playback.id); setDeleteSessionOpen(false); }}>
            Hapus rekaman
          </button>
        </div>
      </Modal>
    </>
  );
}
