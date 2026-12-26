import { useMemo, useState } from 'react';
import { Search, Stethoscope } from 'lucide-react';
import { DTC_DICTIONARY, dtcInfo, dtcName, type DtcInfo } from '../data/dtc';
import { paramLabel } from '../lib/labels';
import type { SensorFrame } from '../types';
import type { AppCtx } from './ctx';
import CollapsibleSection from './CollapsibleSection';
import Modal from './Modal';
import {
  btnDanger, btnGhost, btnPrimary, cardCls, checkRowCls, fmt, fmtTime, h2Cls, inputCls, labelCls, Notice, PageTitle, range, Status,
} from './shared';

// Pola kedipan lampu MIL: panjang untuk puluhan, pendek untuk satuan. Sama
// dengan yang dilihat mekanik di speedometer, jadi bisa langsung dicocokkan.
function BlinkPattern({ code }: { code: string }) {
  const n = Number(code);
  if (!Number.isInteger(n) || n <= 0) return null;
  const long = Math.floor(n / 10); const short = n % 10;
  return (
    <span className="flex flex-wrap items-center gap-1.5" role="img" aria-label={`Lampu MIL ${long} kedip panjang, ${short} kedip pendek`}>
      {Array.from({ length: long }, (_, i) => <span key={`l${i}`} className="h-2.5 w-8 rounded-full bg-brand" />)}
      {Array.from({ length: short }, (_, i) => <span key={`s${i}`} className="h-2.5 w-2.5 rounded-full bg-brand" />)}
    </span>
  );
}

const Facts = ({ info }: { info: DtcInfo }) => (
  <div className="space-y-1.5 text-[15px]">
    <p>{info.meaning}</p>
    {info.symptom !== '-' && <p><span className="text-sub">Gejala:</span> {info.symptom}</p>}
    <p><span className="text-sub">Cek dulu:</span> {info.check}</p>
  </div>
);

const FREEZE: { key: keyof SensorFrame; unit: string; digits: number }[] = [
  { key: 'rpm', unit: '', digits: 0 }, { key: 'battery', unit: 'V', digits: 1 }, { key: 'tpsVolt', unit: 'V', digits: 2 },
  { key: 'ect', unit: '°C', digits: 0 }, { key: 'iat', unit: '°C', digits: 0 }, { key: 'mapKpa', unit: 'kPa', digits: 0 },
  { key: 'o2', unit: 'V', digits: 2 }, { key: 'injectorMs', unit: 'ms', digits: 1 },
];
const RESET_CHECKS = ['Penyebabnya sudah diperbaiki', 'Kontak ON, mesin mati', 'Soket dan kabel sudah terpasang rapat'];
const AFTER_CHECKS = ['Mesin dipanaskan sampai suhu kerja', 'Putaran idle stabil', 'Kode dibaca ulang dan tidak muncul lagi'];

export default function DtcTab({ ctx }: { ctx: AppCtx }) {
  const [query, setQuery] = useState('');
  const [openFreeze, setOpenFreeze] = useState<number | null>(null);
  const [modal, setModal] = useState<'' | 'reset' | 'after'>('');
  const [checks, setChecks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [resetError, setResetError] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DTC_DICTIONARY.filter((d) => !q
      || `${d.code} ${d.obd} ${d.title} ${d.meaning} ${d.symptom} ${d.check}`.toLowerCase().includes(q)
      || q.split('-')[0] === d.code);
  }, [query]);
  const manualRules = ctx.profile.specRules.filter((r) => r.measurement_type === 'manual_bpr');
  const total = ctx.dtcActive.length + ctx.dtcHistory.length;
  const stored = ctx.dtcHistory.filter((c) => !ctx.dtcActive.includes(c));

  const openModal = (m: 'reset' | 'after') => { setChecks([]); setResetError(''); setModal(m); };
  const doReset = async () => {
    setBusy(true); setResetError('');
    try {
      ctx.say(await ctx.resetDtc());
      openModal('after');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Perintah hapus gagal terkirim.');
    } finally { setBusy(false); }
  };
  const checkRows = (items: string[]) => (
    <div className="mt-3 space-y-2">
      {items.map((text) => (
        <label key={text} className={checkRowCls}>
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={checks.includes(text)}
            onChange={(e) => setChecks(e.target.checked ? [...checks, text] : checks.filter((c) => c !== text))} />
          {text}
        </label>
      ))}
    </div>
  );

  const codeCard = (code: string, active: boolean) => {
    const info = dtcInfo(code);
    return (
      <article key={code} className={`${cardCls} p-4`}>
        <div className="flex items-start justify-between gap-3">
          <p className="num text-[22px] font-bold leading-tight">{dtcName(code)}</p>
          <Status tone={active ? 'bahaya' : 'waspada'}>{active ? 'Aktif' : 'Riwayat'}</Status>
        </div>
        <div className="mt-2"><BlinkPattern code={info.code} /></div>
        <h2 className="mt-3 text-[17px] font-semibold">{info.title}</h2>
        <div className="mt-1"><Facts info={info} /></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" className={btnPrimary} onClick={() => ctx.askAiAboutDtc(code, info.title)}>
            <Stethoscope size={18} aria-hidden />Analisa kode ini
          </button>
          <button type="button" className={btnGhost} onClick={() => ctx.searchJournalFor(info.obd.split('/')[0])}>
            <Search size={18} aria-hidden />Kasus serupa
          </button>
        </div>
      </article>
    );
  };

  return (
    <>
      <PageTitle title="Kode kerusakan">
        {!ctx.dtcKnown ? 'Kode belum terbaca dari ECU'
          : total ? `${ctx.dtcActive.length} aktif, ${stored.length} hanya di riwayat` : 'Tidak ada kode aktif maupun riwayat'}
      </PageTitle>

      {!ctx.dtcKnown && (
        <Notice tone="waspada" action={<button type="button" className={btnGhost} onClick={() => ctx.setTab('alat')}>Cek koneksi</button>}>
          {ctx.streaming
            ? 'Data sensor masuk, tetapi alat belum mengirim kode. Perbarui firmware ESP32 kalau pesan ini tidak hilang dalam 10 detik.'
            : 'Belum tersambung ke ECU. Jangan anggap motor bebas kode sebelum terbaca.'}
        </Notice>
      )}
      {ctx.dtcKnown && total === 0 && (
        <Notice tone="pasti">
          <strong className="font-semibold">ECU tidak mencatat kode.</strong> Kalau keluhan tetap terasa, penyebabnya sering mekanis. Lanjutkan ke cek fisik di layar Periksa.
        </Notice>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {ctx.dtcActive.map((c) => codeCard(c, true))}
        {stored.map((c) => codeCard(c, false))}
      </div>

      {(total > 0 || !ctx.dtcKnown) && (
        <section className={`${cardCls} p-4`}>
          <h2 className={h2Cls}>Hapus kode</h2>
          <p className="mt-1 text-[15px] text-sub">
            {ctx.simulator ? 'Di simulator, tombol ini hanya membersihkan kode contoh.'
              : 'Perintah dikirim ke ECU, termasuk mengatur ulang nilai belajarnya. Catat kodenya dulu, karena riwayat ikut terhapus.'}
          </p>
          <button type="button" className={`${btnDanger} mt-3 w-full sm:w-auto`} onClick={() => openModal('reset')}
            disabled={!ctx.simulator && !ctx.streaming}>
            Hapus kode kerusakan
          </button>
        </section>
      )}

      <CollapsibleSection title="Kamus kode" subtitle="Cari dari jumlah kedipan, kode P, atau gejala">
        <label className={labelCls} htmlFor="dtc-search">Kode atau gejala</label>
        <input id="dtc-search" type="search" className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Contoh: 8, P0122, brebet" />
        <ul className="mt-3 divide-y divide-line">
          {results.map((d) => (
            <li key={d.code}>
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2">
                  <span className="num w-16 shrink-0 font-bold">{d.code}</span>
                  <span className="min-w-0 flex-1 text-[15px]">{d.title}</span>
                  {d.code !== d.obd && <span className="num shrink-0 text-[13px] text-sub">{d.obd}</span>}
                </summary>
                <div className="space-y-2 pb-4"><BlinkPattern code={d.code} /><Facts info={d} /></div>
              </details>
            </li>
          ))}
        </ul>
        {results.length === 0 && <p className="mt-3 text-[15px] text-sub">Tidak ada yang cocok. Coba angka kedipan saja, atau satu kata gejala.</p>}
      </CollapsibleSection>

      <CollapsibleSection title="Data saat kode muncul" subtitle={`${ctx.freezeFrames.length} tersimpan otomatis (freeze frame)`}>
        {ctx.freezeFrames.length === 0 && (
          <p className="text-[15px] text-sub">Belum ada. Angka sensor disimpan sendiri begitu ada kode aktif terbaca.</p>
        )}
        <ul className="divide-y divide-line">
          {ctx.freezeFrames.map((ff) => {
            const open = openFreeze === ff.id;
            return (
              <li key={ff.id} className="py-3 first:pt-0">
                <p className="num font-bold">{dtcName(ff.code)}</p>
                <p className="text-sm text-sub">{ff.motorModel}, {fmtTime(ff.createdAt)}</p>
                {open && (
                  <table className="mt-2 w-full text-left text-[15px]">
                    <thead><tr className="text-sm text-sub">
                      <th className="py-1 font-medium">Sensor</th><th className="py-1 text-right font-medium">Saat itu</th><th className="py-1 text-right font-medium">Sekarang</th>
                    </tr></thead>
                    <tbody>
                      {FREEZE.filter((f) => ff.frame[f.key] !== undefined).map((f) => (
                        <tr key={f.key} className="border-t border-line">
                          <td className="py-2 pr-2">{paramLabel(f.key)}</td>
                          <td className="num py-2 text-right">{fmt(ff.frame[f.key] as number, f.digits)} {f.unit}</td>
                          <td className="num py-2 pl-2 text-right">{fmt(ctx.display?.[f.key] as number | undefined, f.digits)} {f.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="mt-2 flex gap-2">
                  <button type="button" className={btnGhost} aria-expanded={open} onClick={() => setOpenFreeze(open ? null : ff.id ?? null)}>
                    {open ? 'Tutup' : 'Bandingkan'}
                  </button>
                  <button type="button" className="min-h-12 px-3 text-[15px] font-medium text-bahaya" onClick={() => { if (ff.id) void ctx.deleteFreeze(ff.id); }}>
                    Hapus
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Uji komponen manual" subtitle="Injektor, pompa bensin, dan sensor diukur dengan alat">
        <p className="text-[15px]">
          Jalur diagnostik K-Line Honda tidak punya perintah untuk menyalakan injektor, koil, atau pompa dari scanner.
          Ukur langsung, lalu bandingkan dengan angka {ctx.profile.model}:
        </p>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {manualRules.map((r) => (
            <li key={r.parameter_key} className="flex items-baseline justify-between gap-3 py-2.5 text-[15px]">
              <span>{paramLabel(r.parameter_key)}</span>
              <span className="num shrink-0 text-right font-bold">{range(r.normal_min, r.normal_max, r.unit)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-sub">Angka dari profil motor di aplikasi. Cocokkan dengan buku panduan sesuai tahun unit.</p>
      </CollapsibleSection>

      <Modal open={modal === 'reset'} title="Hapus kode kerusakan" onClose={() => setModal('')}>
        <p className="text-[15px] text-sub">Kode akan muncul lagi kalau penyebabnya belum beres.</p>
        {checkRows(RESET_CHECKS)}
        {resetError && <p className="mt-3 text-[15px] text-bahaya" role="alert">{resetError}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" className={btnGhost} onClick={() => setModal('')}>Batal</button>
          <button type="button" className={`${btnDanger} flex-1`} disabled={checks.length < RESET_CHECKS.length || busy} onClick={() => void doReset()}>
            {busy ? 'Mengirim ke ECU...' : 'Hapus kode'}
          </button>
        </div>
      </Modal>
      <Modal open={modal === 'after'} title="Pastikan benar-benar hilang" onClose={() => setModal('')}>
        <p className="text-[15px] text-sub">Lakukan ini sebelum motor diserahkan.</p>
        {checkRows(AFTER_CHECKS)}
        <button type="button" className={`${btnPrimary} mt-4 w-full`} onClick={() => setModal('')}>
          {checks.length < AFTER_CHECKS.length ? 'Tutup, lanjutkan nanti' : 'Selesai'}
        </button>
      </Modal>
    </>
  );
}
