import type { Condition, Level, MetricEval, MotorProfile, SensorFrame, SnapshotStats, Stat } from '../types';

const n = (v: number, d = 2) => v.toFixed(d).replace('.', ',');

export function evaluateFrame(f: SensorFrame, p: MotorProfile, condition: Condition): MetricEval[] {
  const t = p.thresholds;
  const out: MetricEval[] = [];
  const engineOn = condition !== 'kontak_on_mesin_mati' && f.rpm > 300;

  if (!engineOn) {
    if (f.battery < 12.2) out.push({ key: 'battery', label: 'Tegangan aki', level: 'bahaya', note: `Aki lemah atau drop. Terbaca ${n(f.battery)}V, normal kontak ON sekitar ${n(t.batteryOffMin, 1)} sampai ${n(t.batteryOffMax, 1)}V.` });
    else if (f.battery < t.batteryOffMin) out.push({ key: 'battery', label: 'Tegangan aki', level: 'waspada', note: `Aki mulai lemah. Terbaca ${n(f.battery)}V.` });
    else out.push({ key: 'battery', label: 'Tegangan aki', level: 'normal', note: `Aki sehat saat kontak ON (${n(f.battery)}V).` });
  } else if (f.battery > 14.8) {
    out.push({ key: 'battery', label: 'Tegangan aki', level: 'bahaya', note: `Overcharge. Terbaca ${n(f.battery)}V, indikasi kiprok atau regulator bermasalah.` });
  } else if (f.battery < t.batteryOnMin) {
    out.push({ key: 'battery', label: 'Tegangan aki', level: 'waspada', note: `Pengisian rendah saat mesin hidup (${n(f.battery)}V). Cek spul, kiprok, dan ground.` });
  } else {
    out.push({ key: 'battery', label: 'Tegangan aki', level: 'normal', note: `Pengisian normal (${n(f.battery)}V).` });
  }

  if (f.tpsDeg < 5 && (f.tpsVolt < t.tpsClosedVoltMin || f.tpsVolt > t.tpsClosedVoltMax)) {
    out.push({ key: 'tps', label: 'TPS', level: 'bahaya', note: `TPS tertutup terbaca ${n(f.tpsVolt)}V, di luar rentang ${n(t.tpsClosedVoltMin, 1)} sampai ${n(t.tpsClosedVoltMax, 1)}V.` });
  } else {
    out.push({ key: 'tps', label: 'TPS', level: 'normal', note: `TPS ${n(f.tpsVolt)}V pada bukaan ${Math.round(f.tpsDeg)} derajat.` });
  }

  if (f.ect === undefined) out.push({ key: 'ect', label: 'Suhu mesin', level: 'info', note: 'Suhu mesin tidak dikirim ECU.' });
  else if (f.ect >= t.ectDanger) out.push({ key: 'ect', label: 'Suhu mesin', level: 'bahaya', note: `Suhu ${Math.round(f.ect)} C melewati batas bahaya ${t.ectDanger} C. Matikan mesin dan cek pendinginan.` });
  else if (f.ect >= t.ectWarn) out.push({ key: 'ect', label: 'Suhu mesin', level: 'waspada', note: `Suhu ${Math.round(f.ect)} C mulai tinggi.` });
  else out.push({ key: 'ect', label: 'Suhu mesin', level: 'normal', note: `Suhu mesin ${Math.round(f.ect)} C.` });

  if (f.o2 !== undefined && condition === 'idle_panas' && engineOn) {
    // Sensor O2 narrowband memang berayun naik turun. Yang dicurigai adalah
    // nilai yang menempel di ujung bawah atau atas, bukan ayunan sesaat.
    if (f.o2 < Math.min(t.o2LeanMax, 0.12)) out.push({ key: 'o2', label: 'Sensor O2', level: 'waspada', note: `O2 menempel rendah ${n(f.o2)}V, cenderung lean. Cek tekanan fuel pump dan injektor.` });
    else if (f.o2 > Math.max(t.o2RichMin, 0.88)) out.push({ key: 'o2', label: 'Sensor O2', level: 'waspada', note: `O2 menempel tinggi ${n(f.o2)}V, cenderung rich.` });
    else out.push({ key: 'o2', label: 'Sensor O2', level: 'normal', note: `O2 berfluktuasi di rentang kerja (${n(f.o2)}V).` });
  } else {
    out.push({ key: 'o2', label: 'Sensor O2', level: 'info', note: 'Penilaian O2 paling valid saat idle panas.' });
  }

  if (engineOn && f.tpsDeg < 5 && f.mapKpa !== undefined) {
    const ok = f.mapKpa >= t.mapIdleMin && f.mapKpa <= t.mapIdleMax;
    out.push({ key: 'map', label: 'MAP', level: ok ? 'normal' : 'waspada', note: ok ? `MAP idle ${Math.round(f.mapKpa)} kPa.` : `MAP idle ${Math.round(f.mapKpa)} kPa di luar rentang ${t.mapIdleMin} sampai ${t.mapIdleMax} kPa. Cek kebocoran intake.` });
  }
  if (engineOn && f.tpsDeg < 5 && f.injectorMs !== undefined) {
    const injOk = f.injectorMs >= t.injectorIdleMin && f.injectorMs <= t.injectorIdleMax;
    out.push({ key: 'injector', label: 'Injektor', level: injOk ? 'normal' : 'waspada', note: injOk ? `Durasi injektor idle ${n(f.injectorMs, 1)} ms.` : `Durasi injektor idle ${n(f.injectorMs, 1)} ms di luar rentang ${n(t.injectorIdleMin, 1)} sampai ${n(t.injectorIdleMax, 1)} ms.` });
  }
  return out;
}

export const METRIC_KEYS: { key: keyof SensorFrame; label: string; unit: string; digits: number }[] = [
  { key: 'rpm', label: 'RPM', unit: 'rpm', digits: 0 },
  { key: 'tpsVolt', label: 'TPS volt', unit: 'V', digits: 2 },
  { key: 'tpsDeg', label: 'TPS derajat', unit: 'deg', digits: 0 },
  { key: 'ect', label: 'ECT/EOT', unit: 'C', digits: 0 },
  { key: 'mapKpa', label: 'MAP', unit: 'kPa', digits: 0 },
  { key: 'battery', label: 'Aki', unit: 'V', digits: 2 },
  { key: 'o2', label: 'O2', unit: 'V', digits: 2 },
  { key: 'injectorMs', label: 'Injektor', unit: 'ms', digits: 1 },
  { key: 'iat', label: 'IAT', unit: 'C', digits: 0 },
  { key: 'ignitionDeg', label: 'Pengapian', unit: 'deg', digits: 0 },
  { key: 'speedKmh', label: 'Kecepatan VS', unit: 'km/j', digits: 0 },
];

export function snapshotStats(frames: SensorFrame[]): SnapshotStats {
  const out: SnapshotStats = {};
  for (const m of METRIC_KEYS) {
    const vals = frames.map((f) => f[m.key]).filter((v): v is number => typeof v === 'number').filter((v) => Number.isFinite(v));
    if (!vals.length) continue;
    const min = Math.min(...vals); const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - avg) ** 2, 0) / vals.length) || 0;
    const outliers = sd === 0 ? 0 : vals.filter((v) => Math.abs(v - avg) > 2.5 * sd).length;
    const stat: Stat = { min, max, avg, delta: max - min, outliers };
    out[m.key] = stat;
  }
  return out;
}

export interface SweepResult { ok: boolean; complete: boolean; dropouts: number; maxJump: number; note: string; }

export function analyzeTpsSweep(frames: SensorFrame[]): SweepResult {
  let dropouts = 0; let maxJump = 0;
  for (let i = 1; i < frames.length; i++) {
    const dVolt = frames[i].tpsVolt - frames[i - 1].tpsVolt;
    const dDeg = frames[i].tpsDeg - frames[i - 1].tpsDeg;
    maxJump = Math.max(maxJump, Math.abs(dVolt));
    // Saat gas dibuka perlahan, tegangan TPS tidak boleh jatuh tajam.
    if (dDeg >= 0 && dVolt < -0.25) dropouts++;
    if (Math.abs(dVolt) > 0.6 && Math.abs(dDeg) < 3) dropouts++;
  }
  // Tanpa gas dibuka cukup jauh, sweep belum membuktikan apa pun.
  const degs = frames.map((f) => f.tpsDeg);
  const complete = frames.length >= 5 && Math.max(...degs) - Math.min(...degs) >= 45;
  const ok = complete && dropouts === 0;
  if (!complete && dropouts === 0) {
    return {
      ok, complete, dropouts, maxJump,
      note: 'Gas belum terbaca dibuka cukup jauh. Ulangi, putar gas perlahan dari tertutup sampai penuh lalu kembali.',
    };
  }
  return {
    ok, complete, dropouts, maxJump,
    note: ok
      ? 'Sweep mulus. Tidak ada dead spot atau lonjakan sinyal TPS yang terdeteksi.'
      : `Terdeteksi ${dropouts} titik putus atau lonjakan sinyal TPS. Indikasi jalur karbon TPS aus atau soket longgar. Ulangi sweep sambil menggoyang kabel.`,
  };
}

export const CHECKLIST_NON_ECU = [
  'Tekanan fuel pump dan filter bensin (fuel pressure gauge)',
  'Pola semprot dan kotoran mekanis injektor',
  'Kondisi busi dan koil, termasuk melemah saat panas',
  'Filter udara kotor',
  'Kebocoran intake manifold',
  'Celah klep dan kompresi mesin',
  'Kondisi CVT, kopling, dan penggerak',
  'Kabel massa dan soket oksidasi',
];

export function smoothFrame(frames: SensorFrame[]): SensorFrame {
  // Moving average anti noise EMI dari induksi koil dan busi.
  const last = frames[frames.length - 1];
  if (frames.length < 2) return last;
  const avg = (key: keyof SensorFrame) => {
    const vals = frames.map((f) => f[key]).filter((v): v is number => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
  };
  return {
    ...last,
    rpm: Math.round(avg('rpm') ?? last.rpm),
    tpsVolt: Number((avg('tpsVolt') ?? last.tpsVolt).toFixed(3)),
    battery: Number((avg('battery') ?? last.battery).toFixed(2)),
    o2: avg('o2') === undefined ? undefined : Number(avg('o2')!.toFixed(3)),
    mapKpa: avg('mapKpa') === undefined ? undefined : Number(avg('mapKpa')!.toFixed(1)),
  };
}

export interface BatteryVerdict { crankingMin: number; chargingMax: number; verdict: string; level: Level; }
export function batteryVerdict(minV: number, maxV: number): BatteryVerdict {
  if (maxV > 14.8) return { crankingMin: minV, chargingMax: maxV, level: 'bahaya', verdict: 'Overcharge. Tegangan pengisian melewati 14,8V, curiga kiprok atau regulator.' };
  if (minV < 9.6) return { crankingMin: minV, chargingMax: maxV, level: 'bahaya', verdict: 'Cranking drop terlalu dalam di bawah 9,6V. Aki lemah atau kabel starter dan massa bermasalah.' };
  if (minV < 10.5) return { crankingMin: minV, chargingMax: maxV, level: 'waspada', verdict: 'Cranking mulai berat. Aki mendekati lemah, jadwalkan ganti dan cek terminal.' };
  if (maxV > 0 && maxV < 13.5) return { crankingMin: minV, chargingMax: maxV, level: 'waspada', verdict: 'Pengisian rendah. Cek spul, kiprok, sekring, dan ground.' };
  return { crankingMin: minV, chargingMax: maxV, level: 'normal', verdict: 'Aki dan pengisian dalam rentang sehat.' };
}

// Kalkulator bengkel offline.
export function ntcResistanceToCelsius(ohm: number, beta = 3435, r25 = 2500): number {
  const invT = 1 / 298.15 + Math.log(ohm / r25) / beta;
  return 1 / invT - 273.15;
}
export function voltageDrop(currentA: number, lengthM: number, areaMm2: number): number {
  const rho = 0.0175; // ohm mm2 per meter untuk tembaga
  return currentA * rho * (2 * lengthM) / areaMm2;
}
export function o2ToAfrNote(volt: number): string {
  if (volt < 0.15) return 'Cenderung lean, AFR di atas sekitar 15,5';
  if (volt < 0.35) return 'Sedikit lean, AFR sekitar 14,7 sampai 15,5';
  if (volt <= 0.65) return 'Sekitar stoikiometri, AFR kurang lebih 14,7';
  if (volt <= 0.85) return 'Sedikit rich, AFR sekitar 13,5 sampai 14,7';
  return 'Cenderung rich, AFR di bawah sekitar 13,5';
}
