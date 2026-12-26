import { Suspense, lazy, useState } from 'react';
import { METRIC_KEYS } from '../lib/engine';
import { isAbove, isBelow } from '../lib/standards';
import { conditionLabel, paramLabel, sourceStatusLabel } from '../lib/labels';
import type { AppCtx } from './ctx';
import ChecklistPanel from './ChecklistPanel';
import CollapsibleSection from './CollapsibleSection';
import FlowCard from './FlowCard';
import LiveDataRow, { type RowScale } from './LiveDataRow';
import MultiStageBatteryCard from './MultiStageBatteryCard';
import Tachometer from './Tachometer';
import {
  btnGhost, btnPrimary, btnQuiet, cardCls, checkRowCls, chipCls, fmt, h2Cls, inputCls, labelCls, Notice, range, Status, type Tone,
} from './shared';

const SensorChart = lazy(() => import('./SensorChart'));

// Rentang bilah skala, bukan zona normal. Zona normal dari standar aktif.
const DOMAIN: Record<string, [number, number]> = {
  tpsVolt: [0, 5], ect: [0, 130], iat: [-10, 80], mapKpa: [0, 110], o2: [0, 1],
  injectorMs: [0, 8], ignitionDeg: [-10, 45], battery: [8, 16], speedKmh: [0, 140],
};

interface RowStatus { label: string; tone: Tone; detail?: string; scale: RowScale | null; }

function useRowStatus(ctx: AppCtx) {
  const t = ctx.profile.thresholds;
  const thresholdZone = (key: string): [number | null, number | null] | null => {
    switch (key) {
      case 'battery': return ctx.condition === 'kontak_on_mesin_mati'
        ? [t.batteryOffMin, t.batteryOffMax] : [t.batteryOnMin, t.batteryOnMax];
      case 'tpsVolt': return [t.tpsClosedVoltMin, t.tpsOpenVoltMin];
      case 'ect': return [null, t.ectWarn];
      case 'mapKpa': return [t.mapIdleMin, t.mapIdleMax];
      case 'o2': return [t.o2LeanMax, t.o2RichMin];
      case 'injectorMs': return [t.injectorIdleMin, t.injectorIdleMax];
      default: return null;
    }
  };
  return (key: string, unit: string, evalKey?: string): RowStatus => {
    const domain = DOMAIN[key];
    const scaleOf = (min: number | null, max: number | null): RowScale | null => (domain
      ? { domainMin: domain[0], domainMax: domain[1], normalMin: min, normalMax: max } : null);
    const std = ctx.standardEvals[key];
    const rule = std?.rule;
    if (rule && (rule.normal_min !== null || rule.normal_max !== null)) {
      const side = isBelow(std.value, rule) ? 'Di bawah' : isAbove(std.value, rule) ? 'Di atas' : '';
      const detail = `${sourceStatusLabel(rule.source_status)}: ${range(rule.normal_min, rule.normal_max, unit)}`;
      const scale = scaleOf(rule.normal_min, rule.normal_max);
      if (std.confirmed) return { label: side ? `${side} batas` : 'Normal', tone: side ? 'bahaya' : 'pasti', detail, scale };
      return { label: side ? `${side} perkiraan` : 'Wajar', tone: side ? 'waspada' : 'pasti', detail, scale };
    }
    const zone = thresholdZone(key);
    const detail = zone ? `Spesifikasi manual: ${range(zone[0], zone[1], unit)}` : 'Belum ada standar untuk model ini';
    const scale = zone ? scaleOf(zone[0], zone[1]) : null;
    const ev = evalKey ? ctx.evalByKey[evalKey] : undefined;
    if (!ev || ev.level === 'info') return { label: '', tone: 'sub', detail, scale };
    if (ev.level === 'normal') return { label: 'Wajar', tone: 'pasti', detail, scale };
    return { label: ev.level === 'bahaya' ? 'Di luar batas' : 'Perlu dicek', tone: ev.level, detail, scale };
  };
}

export default function ScanTab({ ctx }: { ctx: AppCtx }) {
  const [sessionLabel, setSessionLabel] = useState('Sebelum servis');
  const [showDetail, setShowDetail] = useState(false);
  const rowStatus = useRowStatus(ctx);
  const d = ctx.display;

  const rows = d ? [
    { key: 'battery', value: fmt(d.battery), unit: 'V', raw: d.battery, evalKey: 'battery' },
    { key: 'tpsVolt', value: fmt(d.tpsVolt), unit: 'V', raw: d.tpsVolt, evalKey: 'tps', extra: `Bukaan ${fmt(d.tpsDeg, 0)}°` },
    { key: 'ect', value: fmt(d.ect, 0), unit: '°C', raw: d.ect, evalKey: 'ect' },
    { key: 'iat', value: fmt(d.iat, 0), unit: '°C', raw: d.iat },
    { key: 'mapKpa', value: fmt(d.mapKpa, 0), unit: 'kPa', raw: d.mapKpa, evalKey: 'map' },
    { key: 'o2', value: fmt(d.o2), unit: 'V', raw: d.o2, evalKey: 'o2' },
    { key: 'injectorMs', value: fmt(d.injectorMs, 1), unit: 'ms', raw: d.injectorMs, evalKey: 'injector' },
    { key: 'ignitionDeg', value: fmt(d.ignitionDeg, 0), unit: '°', raw: d.ignitionDeg },
    { key: 'speedKmh', value: fmt(d.speedKmh, 0), unit: 'km/j', raw: d.speedKmh },
  ] : [];
  const sent = rows.filter((r) => r.raw !== undefined && (!ctx.simulator || ctx.profile.supportedParams.includes(r.key)));
  const missing = rows.filter((r) => !sent.includes(r)).map((r) => paramLabel(r.key));
  const findings = ctx.evals.filter((e) => e.level === 'waspada' || e.level === 'bahaya');
  const chartable = METRIC_KEYS.filter((m) => d?.[m.key] !== undefined);
  const sweep = ctx.sweepResult;

  return (
    <>
      {ctx.ignitionOff && (
        <Notice tone="waspada" action={<button type="button" className={btnGhost} onClick={ctx.dismissIgnitionOff}>Tutup</button>}>
          <strong className="font-semibold">Data berhenti masuk.</strong> Angka di bawah adalah data terakhir. Kalau kontak dinyalakan lagi, data lanjut sendiri.
        </Notice>
      )}
      {ctx.sanityIssues.length > 0 && (
        <Notice tone="bahaya" action={<button type="button" className={btnGhost} onClick={() => ctx.setTab('alat')}>Lihat data mentah</button>}>
          <strong className="font-semibold">Data sensor janggal.</strong> {ctx.sanityIssues.join('; ')}. Periksa soket DLC dan kabel massa sebelum percaya angkanya.
        </Notice>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-4">
          <FlowCard ctx={ctx} />
          <Tachometer ctx={ctx} />
        </div>
        <section className={cardCls} aria-label="Data sensor">
          <div className="flex items-center justify-between gap-3 border-b border-line py-1 pl-4 pr-2">
            <h2 className={h2Cls}>Data sensor</h2>
            <button type="button" aria-pressed={showDetail} onClick={() => setShowDetail(!showDetail)}
              className="min-h-12 px-2 text-sm font-medium text-brandText">
              {showDetail ? 'Sembunyikan batas' : 'Tampilkan batas'}
            </button>
          </div>
          {findings.length > 0 && (
            <ul className="space-y-2 border-b border-line bg-elevated px-4 py-3 text-[15px]">
              {findings.map((e) => (
                <li key={e.key}><Status tone={e.level === 'bahaya' ? 'bahaya' : 'waspada'}>{paramLabel(e.key)}</Status><br />{e.note}</li>
              ))}
            </ul>
          )}
          <ul>
            {sent.map((r) => {
              const st = rowStatus(r.key, r.unit, r.evalKey);
              const detail = [r.extra, showDetail ? st.detail : '',
                showDetail && r.key === 'battery' && ctx.dlcOffset !== 0 ? `sebelum koreksi ${fmt(d?.batteryRaw)} V` : '']
                .filter(Boolean).join('. ');
              return (
                <LiveDataRow key={r.key} title={paramLabel(r.key)} value={r.value} unit={r.unit} raw={r.raw}
                  scale={st.scale} statusLabel={st.label} statusTone={st.tone} detail={detail}
                  minMax={showDetail ? ctx.sessionMinMax[r.key] : null} />
              );
            })}
          </ul>
          {missing.length > 0 && (
            <p className="border-t border-line px-4 py-3 text-sm text-sub">Tidak dikirim ECU motor ini: {missing.join(", ")}.</p>
          )}
          {showDetail && (
            <button type="button" className={`${btnQuiet} w-full border-t border-line`} onClick={ctx.goToStandards}>Atur batas normal motor ini</button>
          )}
          {!d && <p className="px-4 py-6 text-[15px] text-sub" role="status">Belum ada data. Hubungkan alat dan putar kontak ke ON.</p>}
        </section>
      </div>

      <h2 className="pt-2 text-lg font-semibold">Tes tambahan</h2>
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <CollapsibleSection title="Tes aki dan pengisian" subtitle={`${ctx.multiStage.stages_completed} dari 3 tahap selesai`}>
          <MultiStageBatteryCard ctx={ctx} />
        </CollapsibleSection>

        <CollapsibleSection title="Tes sensor gas (TPS)" subtitle="Mencari titik mati penyebab brebet">
          <ol className="list-decimal space-y-1 pl-5 text-[15px]">
            <li>Kontak ON, mesin mati.</li>
            <li>Tekan mulai, lalu putar gas perlahan sampai penuh dan kembali, sekitar 10 detik.</li>
            <li>Tekan selesai untuk melihat hasil.</li>
          </ol>
          <button type="button" className={`${ctx.sweepOn ? btnPrimary : btnGhost} mt-3 w-full`} onClick={ctx.toggleSweep} disabled={!ctx.streaming}>
            {ctx.sweepOn ? `Selesai, nilai hasilnya (${fmt(d?.tpsDeg, 0)}°)` : 'Mulai tes gas'}
          </button>
          {sweep && (
            <div className="mt-3 rounded-md bg-elevated p-3" role="status">
              <Status tone={sweep.ok ? 'pasti' : sweep.complete ? 'bahaya' : 'waspada'}>
                {sweep.ok ? 'Mulus' : sweep.dropouts ? 'Ada titik putus' : 'Belum lengkap'}
              </Status>
              <p className="mt-1 text-sm">{sweep.note}</p>
            </div>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Grafik" subtitle="Satu grafik per sensor, semenit terakhir">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sensor yang ditampilkan">
            {chartable.map((m) => {
              const on = ctx.chartKeys.includes(m.key);
              return (
                <button key={m.key} type="button" aria-pressed={on} className={chipCls(on)}
                  onClick={() => ctx.setChartKeys(on ? ctx.chartKeys.filter((k) => k !== m.key) : [...ctx.chartKeys, m.key].slice(-3))}>
                  {m.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-sm text-sub">Paling banyak tiga sekaligus.</p>
          <div className="mt-4 space-y-5">
            <Suspense fallback={<p className="text-sm text-sub">Memuat grafik...</p>}>
              {chartable.filter((m) => ctx.chartKeys.includes(m.key)).map((m) => (
                <SensorChart key={m.key} frames={ctx.history} param={m.key} label={paramLabel(m.key)}
                  unit={m.unit === 'C' ? '°C' : m.unit === 'deg' ? '°' : m.unit} digits={m.digits}
                  golden={ctx.goldenOn ? ctx.profile.golden[m.key] : undefined} />
              ))}
            </Suspense>
          </div>
          <div className="mt-4 grid gap-2">
            <label className={checkRowCls}>
              <input type="checkbox" className="h-5 w-5" checked={ctx.goldenOn} onChange={(e) => ctx.setGoldenOn(e.target.checked)} />
              Tampilkan patokan idle sehat
            </label>
            <label className={checkRowCls}>
              <input type="checkbox" className="h-5 w-5" checked={ctx.smoothing} onChange={(e) => ctx.setSmoothing(e.target.checked)} />
              Haluskan angka dari gangguan koil
            </label>
          </div>
        </CollapsibleSection>

        <CollapsibleSection title="Rekam panjang" subtitle="Untuk test ride atau banding sebelum dan sesudah servis">
          <label className={labelCls} htmlFor="session-label">Nama rekaman</label>
          <input id="session-label" className={inputCls} value={sessionLabel} onChange={(e) => setSessionLabel(e.target.value)} />
          <button type="button" className={`${ctx.sessionRecording ? btnPrimary : btnGhost} mt-3 w-full`}
            disabled={!ctx.streaming && !ctx.sessionRecording} onClick={() => void ctx.toggleSessionRecord(sessionLabel)}>
            {ctx.sessionRecording ? 'Berhenti dan simpan' : 'Mulai merekam'}
          </button>
          <button type="button" className={`${btnGhost} mt-2 w-full`} disabled={!d} onClick={() => void ctx.saveLog()}>
            Catat angka saat ini saja
          </button>
        </CollapsibleSection>

        <CollapsibleSection title="Patokan motor sehat" subtitle={`${ctx.baselines.filter((b) => b.profileId === ctx.profileId).length} rekaman untuk model ini`}>
          <p className="text-[15px] text-sub">
            Rekam motor yang pasti sehat. Rentangnya dipakai sebagai pembanding untuk sensor yang belum punya angka resmi.
            Kondisi yang direkam: {conditionLabel(ctx.condition).toLowerCase()}.
          </p>
          <label className={`${checkRowCls} mt-3`}>
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={ctx.baselineConfirm} onChange={(e) => ctx.setBaselineConfirm(e.target.checked)} />
            Motor ini sehat, tanpa keluhan dan tanpa kode aktif
          </label>
          <button type="button" className={`${btnGhost} mt-3 w-full`} onClick={ctx.recordBaseline}
            disabled={ctx.baselineRecording || ctx.dtcActive.length > 0 || ctx.simulator || !ctx.streaming}>
            {ctx.baselineRecording ? 'Merekam 10 detik...' : 'Rekam patokan'}
          </button>
          {(ctx.simulator || ctx.dtcActive.length > 0) && (
            <p className="mt-2 text-sm text-waspada">
              {ctx.simulator ? 'Tidak bisa dari simulator, harus dari motor asli.' : 'Motor ini punya kode aktif, jadi tidak boleh dijadikan patokan.'}
            </p>
          )}
        </CollapsibleSection>

        <ChecklistPanel ctx={ctx} />
      </div>
    </>
  );
}
