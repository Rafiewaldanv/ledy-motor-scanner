import { useEffect, useState } from 'react';
import { Bluetooth, Download, Gauge, Trash2, Upload, Usb, Wifi } from 'lucide-react';
import { COMPATIBILITY } from '../data/compatibility';
import { extractSpecRules, getBackendUrl } from '../lib/api';
import { db, putSpecs } from '../lib/db';
import { ntcResistanceToCelsius, o2ToAfrNote, voltageDrop } from '../lib/engine';
import { PARAM_OF_FRAME, parseDlcOffsetInput } from '../lib/standards';
import {
  conditionLabel, measurementLabel, paramLabel, sourceStatusLabel, thresholdLabel,
} from '../lib/labels';
import type { OperatingCondition, SpecEntry, SpecRule, Thresholds } from '../types';
import type { AppCtx } from './ctx';
import CollapsibleSection from './CollapsibleSection';
import {
  btnGhost, btnPrimary, cardCls, chipCls, fmt, h2Cls, inputCls, labelCls, PageTitle, range, Status, toneBg,
} from './shared';

// Berkas impor bisa berisi apa saja, jadi bentuknya dicek sebelum dipakai.
const isRule = (r: SpecRule) => typeof r?.parameter_key === 'string' && typeof r.operating_condition === 'string'
  && (typeof r.normal_min === 'number' || typeof r.normal_max === 'number');
const GUIDES = [
  { title: 'Brebet atau idle kasar', steps: ['Ukur tekanan pompa bensin dengan fuel pressure gauge.', 'Bersihkan throttle body dan saluran IACV.', 'Jalankan tes sensor gas, lalu cek soket TPS dan injektor.'] },
  { title: 'Setelah ganti atau setel TPS', steps: ['Jalankan tes sensor gas sampai hasilnya mulus.', 'Hapus kode kerusakan.', 'Panaskan mesin, lalu baca ulang kodenya.'] },
  { title: 'Aki drop saat starter', steps: ['Jalankan tes aki tiga tahap.', 'Ukur langsung di terminal aki dengan multimeter sebelum mengganti aki.', 'Cek kerak terminal dan kabel massa.'] },
  { title: 'Kecepatan tidak terbaca', steps: ['Cek soket dan kabel sinyal sensor kecepatan.', 'Cek jarak sensor ke roda gigi pembacanya.'] },
];
const CONDITION_CHOICES: OperatingCondition[] = ['koeo', 'cranking', 'idle_cold', 'idle_warm', 'charging_5000', 'wot', 'static_component'];
const numOrNull = (v: string) => (v === '' ? null : Number(v));

export default function ToolsTab({ ctx }: { ctx: AppCtx }) {
  const [wsUrl, setWsUrl] = useState('ws://192.168.4.1:81/');
  const [backendUrl, setBackendUrlState] = useState(getBackendUrl());
  const [dlcDraft, setDlcDraft] = useState<string | null>(null);
  const [compatSearch, setCompatSearch] = useState('');
  const [importText, setImportText] = useState('');
  const [draftRules, setDraftRules] = useState<SpecRule[]>([]);
  const [importing, setImporting] = useState(false);
  const [calcOhm, setCalcOhm] = useState(2500);
  const [calcAmp, setCalcAmp] = useState(10);
  const [calcLen, setCalcLen] = useState(1.5);
  const [calcArea, setCalcArea] = useState(1.5);
  const [calcO2, setCalcO2] = useState(0.45);

  useEffect(() => {
    if (ctx.toolsFocus.startsWith('profil')) {
      document.getElementById('profil-standar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [ctx.toolsFocus]);

  const commitDlcDraft = () => {
    if (dlcDraft === null) return;
    const parsed = parseDlcOffsetInput(dlcDraft);
    if (parsed === null) {
      ctx.say('Koreksi tegangan tidak terbaca. Contoh isian yang benar: -0,5');
    } else {
      ctx.setDlcOffsetValue(parsed);
      ctx.say(`Koreksi tegangan DLC disimpan: ${fmt(parsed)} V.`);
    }
    setDlcDraft(null);
  };

  const parseSpecTextLocal = (text: string): SpecRule[] => {
    const rules: SpecRule[] = [];
    for (const line of text.split('\n')) {
      const m = line.match(/([a-z_0-9]+)\s+([0-9]+(?:[.,][0-9]+)?)\s*[-–]\s*([0-9]+(?:[.,][0-9]+)?)\s*([a-zA-Z0-9/]+)?/);
      if (!m) continue;
      rules.push({
        parameter_key: m[1],
        measurement_type: Object.values(PARAM_OF_FRAME).includes(m[1]) ? 'live_dlc' : 'manual_bpr', operating_condition: ctx.operating,
        normal_min: Number(m[2].replace(',', '.')), normal_max: Number(m[3].replace(',', '.')),
        unit: m[4] ?? '', source_status: 'DRAFT_REVIEW',
        source_note: 'Hasil parse lokal, wajib ditinjau mekanik.',
      });
    }
    return rules;
  };

  const importSpecs = async () => {
    if (!importText.trim()) { ctx.say('Tempel teks tabel spesifikasi buku panduan dulu.'); return; }
    setImporting(true);
    try {
      const res = await extractSpecRules(importText);
      const rules = (res.rules as unknown as SpecRule[])
        .map((r) => ({ ...r, source_status: 'DRAFT_REVIEW' as const }));
      setDraftRules(rules.length ? rules : parseSpecTextLocal(importText));
      ctx.say('Hasil ekstraksi masuk sebagai draf. Tinjau dan edit sebelum diterapkan.');
    } catch (err) {
      const rules = parseSpecTextLocal(importText);
      setDraftRules(rules);
      ctx.say(rules.length
        ? 'AI tidak terpakai, teks dibaca langsung. Periksa hasilnya.'
        : `Tidak ada baris yang terbaca. Contoh format: rpm 1600-1800 rpm. ${err instanceof Error ? err.message : ''}`);
    } finally { setImporting(false); }
  };

  const saveOverrides = async (rules: SpecRule[]) => {
    const existing = await db.specOverrides.where('profileId').equals(ctx.profileId).first();
    await db.specOverrides.put({
      ...(existing?.id ? { id: existing.id } : {}),
      profileId: ctx.profileId, rules, updatedAt: new Date().toISOString(),
    });
    await ctx.loadLocal();
  };
  const confirmDraftRules = async () => {
    const bad = draftRules.find((r) => !isRule(r) || (r.normal_min !== null && r.normal_max !== null && r.normal_min > r.normal_max));
    if (bad) { ctx.say(`Batas ${paramLabel(bad.parameter_key)} kosong atau terbalik. Perbaiki dulu.`); return; }
    const idOf = (r: SpecRule) => `${r.parameter_key}|${r.operating_condition}`;
    const fresh = new Set(draftRules.map(idOf));
    await saveOverrides([
      ...draftRules.map((r) => ({ ...r, source_status: 'RESMI_BPR' as const })),
      ...ctx.overrideRules.filter((r) => !fresh.has(idOf(r))),
    ]);
    setDraftRules([]);
    ctx.say('Standar disimpan dan langsung dipakai untuk model ini.');
  };


  const modes = [
    { id: 'BLE', icon: Bluetooth, title: 'Bluetooth', hint: 'HP Android atau laptop, butuh alamat HTTPS' },
    { id: 'WS', icon: Wifi, title: 'Wi-Fi alat', hint: 'HP masuk ke Wi-Fi LEDY-MOTOR, lewat alamat http' },
    { id: 'USB', icon: Usb, title: 'Kabel USB', hint: 'Chrome atau Edge di laptop, langsung ke K-Line' },
  ] as const;

  return (
    <>
      <PageTitle title="Alat dan pengaturan" />

      <section className={`${cardCls} p-4`} aria-label="Koneksi">
        <h2 className={h2Cls}>Hubungkan ke motor</h2>
        <p className="mt-1" role="status">
          <Status tone={ctx.simulator ? 'waspada' : ctx.streaming ? 'pasti' : 'bahaya'}>
            {ctx.connecting ? 'Menyambungkan...' : ctx.simulator ? 'Memakai simulator' : ctx.streaming ? 'Tersambung, data masuk' : 'Belum ada data'}
          </Status>
          {ctx.linkNote && <span className="mt-1 block text-[15px]">{ctx.linkNote}</span>}
        </p>
        <div className="mt-3 grid gap-2">
          {modes.map((m) => (
            <button key={m.id} type="button" disabled={ctx.connecting} onClick={() => void ctx.connectHardware(m.id, wsUrl.trim())}
              className={`flex w-full items-center gap-3 py-3 text-left ${chipCls(ctx.source === m.id)}`}>
              <m.icon size={22} className="shrink-0" aria-hidden />
              <span className="flex-1">
                <span className="block">{ctx.source === m.id ? `Sambung ulang ${m.title}` : m.title}</span>
                <span className="block text-sm font-normal text-sub">{m.hint}</span>
              </span>
            </button>
          ))}
          {!ctx.simulator && (
            <button type="button" className={btnGhost} onClick={() => void ctx.useSimulator()}>
              <Gauge size={18} aria-hidden />Putuskan dan kembali ke simulator
            </button>
          )}
        </div>

        <details className="mt-3">
          <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-medium text-brandText">Tidak mau tersambung?</summary>
          <ol className="list-decimal space-y-1.5 pl-5 text-[15px]">
            <li>Putar kontak ke ON. Aki minimal 12 V.</li>
            <li>Rapatkan soket DLC. Ukur pin +12 V dan massa dengan multimeter.</li>
            <li>Bluetooth: nyalakan Bluetooth dan lokasi HP, buka aplikasi lewat alamat https.</li>
            <li>Wi-Fi: sambungkan HP ke Wi-Fi LEDY-MOTOR dulu. Internet HP akan terputus, jadi analisa AI dilakukan setelah kembali ke Wi-Fi bengkel.</li>
            <li>USB: pakai kabel data, dan tutup aplikasi lain yang memakai port itu.</li>
          </ol>
        </details>
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-medium text-brandText">Pengaturan lanjutan</summary>
          <div className="grid gap-4 pt-1 md:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="ws-url">Alamat Wi-Fi alat</label>
              <input id="ws-url" inputMode="url" className={`${inputCls} num`} value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} htmlFor="dlc-offset">Koreksi tegangan (V)</label>
              <input id="dlc-offset" className={`${inputCls} num`} value={dlcDraft ?? String(ctx.dlcOffset).replace('.', ',')}
                onChange={(e) => setDlcDraft(e.target.value)} onBlur={commitDlcDraft}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <p className="mt-1 text-sm text-sub">
                Selisih multimeter di terminal aki dengan angka di aplikasi, dari -1,0 sampai 1,5.
                {ctx.display ? ` Sekarang terbaca ${fmt(ctx.display.batteryRaw)} V, setelah koreksi ${fmt(ctx.display.battery)} V.` : ''}
              </p>
            </div>
          </div>
        </details>
      </section>

      <section className={`${cardCls} p-4`}>
        <h2 className={h2Cls}>Server bengkel dan AI</h2>
        <p className="mt-1">
          <Status tone={!ctx.backend || ctx.backend.database !== 'ok' ? 'bahaya' : ctx.backend.ai_configured ? 'pasti' : 'waspada'}>
            {!ctx.backend ? 'Server belum terjangkau' : ctx.backend.database !== 'ok' ? 'Database server belum siap'
              : ctx.backend.ai_configured ? `Siap, model ${ctx.backend.ai_model}` : 'Server hidup, kunci AI belum diisi'}
          </Status>
        </p>
        <label className={`${labelCls} mt-3`} htmlFor="backend-url">Alamat server</label>
        <div className="flex gap-2">
          <input id="backend-url" inputMode="url" className={`${inputCls} num min-w-0`} value={backendUrl}
            onChange={(e) => setBackendUrlState(e.target.value)} placeholder="Sama dengan aplikasi" />
          <button type="button" className={btnGhost} onClick={() => void ctx.testBackend(backendUrl.trim())}>Tes</button>
        </div>
        <p className="mt-1 text-sm text-sub">Biarkan kosong kalau aplikasi dibuka dari komputer bengkel.</p>
      </section>

      <section className={`${cardCls} p-4`}>
        <h2 className={h2Cls}>Data bengkel</h2>
        <p className="mt-1 text-[15px] text-sub">
          Jurnal tersimpan di perangkat ini. Sinkronkan supaya HP dan laptop punya kasus yang sama, dan unduh cadangan secara rutin.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <button type="button" className={btnPrimary} onClick={() => void ctx.syncNow()}>Sinkronkan</button>
          <button type="button" className={btnGhost} onClick={() => void ctx.exportBackup()}><Download size={18} aria-hidden />Unduh cadangan</button>
          <label className={`${btnGhost} cursor-pointer`}>
            <Upload size={18} aria-hidden />Pulihkan
            <input type="file" accept="application/json,.json" className="sr-only"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void ctx.importBackup(f); }} />
          </label>
        </div>
        <p className="mt-2 text-sm text-sub" role="status">{ctx.syncStatus}</p>
        {ctx.installEvent && (
          <button type="button" className={`${btnGhost} mt-3 w-full sm:w-auto`}
            onClick={() => (ctx.installEvent as Event & { prompt?: () => void }).prompt?.()}>
            Pasang di layar utama HP
          </button>
        )}
      </section>

      <div id="profil-standar">
        <CollapsibleSection key={ctx.toolsFocus} title={`Batas normal ${ctx.profile.model}`} subtitle="Angka resmi, patokan bengkel, dan impor buku panduan"
          defaultOpen={ctx.toolsFocus.startsWith('profil')}>
          <p className="text-[15px] text-sub">
            Vonis di luar batas hanya keluar dari angka resmi atau patokan motor sehat. Angka perkiraan hanya memberi tanda perlu dicek.
          </p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {[...ctx.overrideRules, ...ctx.baselineRules, ...ctx.profile.specRules].map((r, i) => (
              <li key={i} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium">{paramLabel(r.parameter_key)}</p>
                  <p className="text-sm text-sub">{conditionLabel(r.operating_condition)}, {measurementLabel(r.measurement_type).toLowerCase()}</p>
                  <Status tone={r.source_status === 'RESMI_BPR' ? 'pasti' : r.source_status === 'BASELINE_BENGKEL' ? 'brand' : 'waspada'}>
                    {sourceStatusLabel(r.source_status)}{r.sample_count ? ` (${r.sample_count} rekaman)` : ''}
                  </Status>
                </div>
                <p className="num shrink-0 text-right text-[15px] font-bold">{range(r.normal_min, r.normal_max, r.unit)}</p>
                {i < ctx.overrideRules.length && (
                  <button type="button" aria-label={`Hapus standar ${paramLabel(r.parameter_key)}`}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-bahaya hover:bg-elevated"
                    onClick={() => void saveOverrides(ctx.overrideRules.filter((_, j) => j !== i)).then(() => ctx.say('Standar dihapus.'))}>
                    <Trash2 size={18} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-4">
            <label className={labelCls} htmlFor="import-specs">
              Tambah standar dari buku panduan
            </label>
            <textarea id="import-specs" className={inputCls} rows={4} value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'Tempel teks tabel buku panduan, contoh:\nrpm 1600-1800 rpm\nfuel_pressure_kpa 294-294 kPa'} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={importing} onClick={() => void importSpecs()}>
                {importing ? 'Membaca teks...' : 'Baca jadi draf'}
              </button>
              <button type="button" className={btnGhost}
                onClick={() => ctx.downloadJson(`standar-${ctx.profileId}.json`, [...ctx.overrideRules, ...ctx.profile.specRules])}>
                <Download size={16} aria-hidden />Unduh standar
              </button>
              <label className={`${btnGhost} cursor-pointer`}>
                <Upload size={16} aria-hidden />Impor berkas standar
                <input type="file" accept="application/json" className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void file.text().then((text) => {
                      const rules = JSON.parse(text) as SpecRule[];
                      if (!Array.isArray(rules) || !rules.length || !rules.every(isRule)) throw new Error('isi berkas');
                      setDraftRules(rules.map((r) => ({ ...r, source_status: 'DRAFT_REVIEW' as const })));
                      ctx.say('Profil standar masuk sebagai draf, tinjau sebelum diterapkan.');
                    }).catch(() => ctx.say('Berkas standar tidak valid.'));
                  }} />
              </label>
            </div>
          </div>

          {draftRules.length > 0 && (
            <div className="mt-4 rounded-md border border-waspada p-3">
              <h3 className="font-semibold">Periksa draf ini</h3>
              <p className="text-sm text-sub">Cocokkan tiap angka dengan buku. Setelah disimpan, angka ini dianggap resmi.</p>
              <ul className="mt-3 space-y-4">
                {draftRules.map((r, i) => {
                  const edit = (patch: Partial<SpecRule>) => setDraftRules(draftRules.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                  return (
                    <li key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 border-t border-line pt-3">
                      <p className="col-span-2 self-center font-medium">{paramLabel(r.parameter_key)}{r.unit ? ` (${r.unit})` : ''}</p>
                      <button type="button" aria-label={`Buang ${paramLabel(r.parameter_key)}`} className="flex h-12 w-12 items-center justify-center text-bahaya"
                        onClick={() => setDraftRules(draftRules.filter((_, j) => j !== i))}><Trash2 size={18} aria-hidden /></button>
                      <input aria-label={`Batas bawah ${paramLabel(r.parameter_key)}`} type="number" step="any" placeholder="Minimal" className={`${inputCls} num`}
                        value={r.normal_min ?? ''} onChange={(e) => edit({ normal_min: numOrNull(e.target.value) })} />
                      <input aria-label={`Batas atas ${paramLabel(r.parameter_key)}`} type="number" step="any" placeholder="Maksimal" className={`${inputCls} num col-span-2`}
                        value={r.normal_max ?? ''} onChange={(e) => edit({ normal_max: numOrNull(e.target.value) })} />
                      <select aria-label={`Kondisi ${paramLabel(r.parameter_key)}`} className={`${inputCls} col-span-3`} value={r.operating_condition}
                        onChange={(e) => edit({ operating_condition: e.target.value as OperatingCondition })}>
                        {CONDITION_CHOICES.map((c) => <option key={c} value={c}>{conditionLabel(c)}</option>)}
                      </select>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 flex gap-2">
                <button type="button" className={btnGhost} onClick={() => setDraftRules([])}>Buang draf</button>
                <button type="button" className={`${btnPrimary} flex-1`} onClick={() => void confirmDraftRules()}>Sudah cocok, simpan</button>
              </div>
            </div>
          )}

          {ctx.baselines.filter((b) => b.profileId === ctx.profileId).length > 0 && (
            <div className="mt-4">
              <h3 className="font-semibold">Rekaman patokan motor sehat</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {ctx.baselines.filter((b) => b.profileId === ctx.profileId).map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center gap-2">
                    <span className="num flex-1">
                      {new Date(b.createdAt).toLocaleDateString('id-ID')}, {conditionLabel(b.condition).toLowerCase()},
                      RPM {fmt(b.stats.rpm?.avg ?? 0, 0)}
                    </span>
                    <button type="button" className={`${btnGhost} text-bahaya`}
                      onClick={async () => {
                        if (b.id) await db.baselines.delete(b.id);
                        await ctx.loadLocal();
                        ctx.say('Sampel patokan dihapus.');
                      }}>
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-5 border-t border-line pt-4">
            <h3 className="font-semibold">Batas cadangan</h3>
            <p className="mt-1 text-[15px] text-sub">
              Dipakai untuk sensor yang belum punya standar di daftar atas. {ctx.profile.notes}
            </p>
            {ctx.specDraft && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {(Object.keys(ctx.specDraft) as (keyof Thresholds)[])
                  .filter((k) => k !== 'fuelPressureKpa').map((key) => (
                    <div key={key}>
                      <label className={labelCls} htmlFor={`spec-${key}`} title={key}>
                        {thresholdLabel(key)}
                      </label>
                      <input id={`spec-${key}`} type="number" step="any" className={`${inputCls} num`}
                        value={Number(ctx.specDraft![key])}
                        onChange={(e) => ctx.setSpecDraft({ ...ctx.specDraft!, [key]: Number(e.target.value) })} />
                    </div>
                  ))}
                <div className="sm:col-span-2">
                  <label className={labelCls} htmlFor="spec-fuel" title="fuelPressureKpa">
                    {thresholdLabel('fuelPressureKpa')}
                  </label>
                  <input id="spec-fuel" className={inputCls} value={ctx.specDraft.fuelPressureKpa}
                    onChange={(e) => ctx.setSpecDraft({ ...ctx.specDraft!, fuelPressureKpa: e.target.value })} />
                </div>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} onClick={() => void ctx.saveSpec()}>
                Simpan batas
              </button>
              <button type="button" className={btnGhost}
                onClick={() => ctx.downloadJson('ledy-motor-spesifikasi.json', ctx.specs)}>
                <Download size={16} aria-hidden />Unduh
              </button>
              <label className={`${btnGhost} cursor-pointer`}>
                <Upload size={16} aria-hidden />Impor
                <input type="file" accept="application/json" className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void file.text().then(async (text) => {
                      const data = JSON.parse(text) as SpecEntry[];
                      await putSpecs(data);
                      await ctx.loadLocal();
                      ctx.say('Spesifikasi hasil impor tersimpan.');
                    }).catch(() => ctx.say('Berkas spesifikasi tidak valid.'));
                  }} />
              </label>
            </div>
          </div>
        </CollapsibleSection>
      </div>

      <CollapsibleSection title="Motor yang didukung" subtitle="Cek sebelum menerima motor untuk discan">
        <div className="max-w-xl">
          <label className={labelCls} htmlFor="compat-search">Cari nama motor</label>
          <input id="compat-search" className={inputCls} value={compatSearch}
            onChange={(e) => setCompatSearch(e.target.value)}
            placeholder="Contoh: Vario, Scoopy, NMAX, GSX" />
        </div>
        <div className="mt-3 space-y-3">
          {COMPATIBILITY.map((g) => {
            const motors = g.motors.filter((m) => m.toLowerCase().includes(compatSearch.toLowerCase()));
            if (!motors.length) return null;
            const tone = g.level === 'profil_siap' ? 'pasti'
              : g.level === 'protokol_sama' ? 'waspada' : 'sub';
            return (
              <article key={g.level} className="border-t border-line pt-3">
                <h3 className="flex items-center gap-2 font-semibold">
                  <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${toneBg[tone]}`} />{g.title}
                </h3>
                <p className="mt-1 text-[15px] text-sub">{g.description}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]">
                  {motors.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </article>
            );
          })}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Kalkulator" subtitle="Sensor suhu, drop tegangan kabel, campuran dari O2">
        <div className="grid gap-4 md:grid-cols-3 md:gap-6">
          <div>
            <label className={labelCls} htmlFor="calc-ohm">Tahanan sensor suhu (ohm)</label>
            <input id="calc-ohm" type="number" className={`${inputCls} num`} value={calcOhm}
              onChange={(e) => setCalcOhm(Number(e.target.value))} />
            <p className="num mt-2 text-[15px]">
              Perkiraan suhu: <strong>{fmt(ntcResistanceToCelsius(Math.max(1, calcOhm)), 1)} °C</strong>
            </p>
            <p className="text-sm text-sub">Acuan 2500 ohm pada 25 °C. Cocokkan dengan tabel buku panduan.</p>
          </div>
          <div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className={labelCls} htmlFor="calc-amp">Arus (A)</label>
                <input id="calc-amp" type="number" className={`${inputCls} num`} value={calcAmp}
                  onChange={(e) => setCalcAmp(Number(e.target.value))} />
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-len">Panjang (m)</label>
                <input id="calc-len" type="number" step="0.1" className={`${inputCls} num`} value={calcLen}
                  onChange={(e) => setCalcLen(Number(e.target.value))} />
              </div>
              <div>
                <label className={labelCls} htmlFor="calc-area">mm²</label>
                <input id="calc-area" type="number" step="0.1" className={`${inputCls} num`} value={calcArea}
                  onChange={(e) => setCalcArea(Number(e.target.value))} />
              </div>
            </div>
            <p className="num mt-2 text-[15px]">
              Drop tegangan kabel massa: <strong>{fmt(voltageDrop(calcAmp, calcLen, Math.max(0.1, calcArea)), 3)} V</strong>
            </p>
            <p className="text-sm text-sub">Di atas sekitar 0,2 V pada beban starter, periksa terminal dan kabel massa.</p>
          </div>
          <div>
            <label className={labelCls} htmlFor="calc-o2">Tegangan sensor O2 (V)</label>
            <input id="calc-o2" type="number" step="0.01" className={`${inputCls} num`} value={calcO2}
              onChange={(e) => setCalcO2(Number(e.target.value))} />
            <p className="mt-2 text-[15px]">{o2ToAfrNote(calcO2)}</p>
            <p className="text-sm text-sub">Perkiraan kasar sensor sempit, bukan pengganti alat ukur AFR lebar.</p>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Panduan perbaikan" subtitle="Keluhan yang paling sering">
        <div className="divide-y divide-line">
          {GUIDES.map((g) => (
            <article key={g.title} className="py-4 first:pt-0 last:pb-0">
              <h3 className="font-semibold">{g.title}</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-[15px]">{g.steps.map((x) => <li key={x}>{x}</li>)}</ol>
            </article>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Data mentah K-Line" subtitle="Untuk mencari masalah sambungan">
        <div className="num h-64 overflow-auto rounded-md bg-elevated p-3 text-[13px] leading-relaxed" tabIndex={0} role="log" aria-label="Data mentah" aria-live="off">
          {ctx.hexLog.length ? ctx.hexLog.map((line, i) => <p key={i} className="break-all">{line}</p>)
            : <p className="text-sub">Kosong sampai alat tersambung.</p>}
        </div>
      </CollapsibleSection>
    </>
  );
}
