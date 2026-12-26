import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { PROFILES } from './data/profiles';
import { dtcName } from './data/dtc';
import {
  analyzeTpsSweep, evaluateFrame, smoothFrame, snapshotStats, type SweepResult,
} from './lib/engine';
import {
  Simulator, connectBle, connectUsbSerial, connectWebSocket,
  type ConnectionHandle, type LinkEvents, type Scenario,
} from './lib/connections';
import {
  backupData, db, getKv, isSample, newId, putSpecs, restoreData, seedLocalDb, setKv, type AiHistoryEntry, type FreezeEntry, type LogEntry, type SessionEntry,
} from './lib/db';
import {
  checkBackend, diagnose, fetchJournal, searchCasesBackend, setBackendUrl, syncToBackend, type BackendHealth,
} from './lib/api';
import {
  activeStandards, aggregateBaseline, applyDlcOffset, batteryStageStatus,
  compositeBatteryVerdict, conditionToOperating, detectOperatingCondition,
  evaluateFrameStandards, sanityCheckFrame, sessionPhase,
  type BaselineSample, type BatteryMultiStage, type StageResult,
} from './lib/standards';
import { nextStep } from './lib/flow';
import { conditionLabel } from './lib/labels';
import { statsSummary } from './lib/report';
import { readMigratedKey, writeKey } from './lib/storage';
import { audioCue, setAudioMuted } from './lib/workshopAudio';
import type {
  Condition, Diagnosis, EcuStatus, JournalEntry, MotorProfile, SensorFrame,
  SourceMode, SpecEntry, SpecRule, Thresholds,
} from './types';
import Header from './components/Header';
import Onboarding from './components/Onboarding';
import Navigation from './components/Navigation';
import PrintReport from './components/PrintReport';
import ScanTab from './components/ScanTab';
import SetupSheet from './components/SetupSheet';
import Toast from './components/Toast';
import { TABS, type InspectionForm, type AppCtx, type ServerCase, type Tab } from './components/ctx';
import { fmt } from './components/shared';

// Tab selain Scan dimuat saat dibuka supaya aplikasi cepat tampil di HP.
const DtcTab = lazy(() => import('./components/DtcTab'));
const AiTab = lazy(() => import('./components/AiTab'));
const JournalTab = lazy(() => import('./components/JournalTab'));
const ToolsTab = lazy(() => import('./components/ToolsTab'));

// Isian pemeriksaan yang sedang berjalan, dipulihkan bila browser HP menutup halaman.
interface Inspection {
  profileId: string; condition: Condition; km: number; motorConfirmed: boolean;
  complaints: string[]; notes: string; checklist: string[];
}

const tabFromHash = (): Tab => {
  const h = window.location.hash.replace('#', '') as Tab;
  return TABS.includes(h) ? h : 'scan';
};

// App adalah orkestrator ramping: state dan logika bersama di sini,
// tampilan per layar di src/components/. Offline-first Dexie tidak berubah.
export default function App() {
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('ledy-theme') === 'dark'; } catch { return false; }
  });
  const [profileId, setProfileId] = useState(PROFILES[0].id);
  const [condition, setCondition] = useState<Condition>('idle_panas');
  const [km, setKm] = useState(0);
  const [scenario, setScenario] = useState<Scenario>('normal');
  const [source, setSource] = useState<SourceMode>('SIMULATOR');
  const [ecuStatus, setEcuStatus] = useState<EcuStatus>('Streaming');
  const [frame, setFrame] = useState<SensorFrame | null>(null);
  const [history, setHistory] = useState<SensorFrame[]>([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [backend, setBackend] = useState<BackendHealth | null>(null);
  const [toast, setToast] = useState('');
  const [chartKeys, setChartKeys] = useState<string[]>(['rpm', 'tpsVolt']);
  const [goldenOn, setGoldenOn] = useState(true);
  const [smoothing, setSmoothing] = useState(true);
  const [wakeOn, setWakeOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [snapshot, setSnapshot] = useState<SensorFrame[]>([]);
  const [sweepOn, setSweepOn] = useState(false);
  const [sweepResult, setSweepResult] = useState<SweepResult | null>(null);
  const [complaints, setComplaints] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [checklist, setChecklist] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  // Hasil AI yang sedang tampil, lengkap dengan data motornya.
  const [aiResult, setAiResult] = useState<AiHistoryEntry | null>(null);
  const diagnosis = aiResult?.diagnosis ?? null;
  const [aiRefs, setAiRefs] = useState<{ manual: boolean; journal_cases: number } | null>(null);
  const [aiHistory, setAiHistory] = useState<AiHistoryEntry[]>([]);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [specs, setSpecs] = useState<SpecEntry[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [sessions, setSessions] = useState<SessionEntry[]>([]);
  const [freezeFrames, setFreezeFrames] = useState<FreezeEntry[]>([]);
  const [journalSearch, setJournalSearch] = useState('');
  const [serverCases, setServerCases] = useState<ServerCase[] | null>(null);
  const [hexLog, setHexLog] = useState<string[]>([]);
  const [syncStatus, setSyncStatus] = useState('Belum sinkron pada sesi ini.');
  const [installEvent, setInstallEvent] = useState<Event | null>(null);
  const [specDraft, setSpecDraft] = useState<Thresholds | null>(null);
  const [sessionRecording, setSessionRecording] = useState(false);
  const [multiStage, setMultiStage] = useState<BatteryMultiStage>(() => compositeBatteryVerdict({}));
  const [detectedPhase, setDetectedPhase] = useState('unknown');
  const [sanityIssues, setSanityIssues] = useState<string[]>([]);
  const [dlcOffset, setDlcOffset] = useState(
    () => Number(readMigratedKey('ledy-dlc-offset', 'lady-dlc-offset') ?? 0) || 0,
  );
  const [audioMutedState, setAudioMutedState] = useState(false);
  const [ignitionOff, setIgnitionOff] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [baselines, setBaselines] = useState<BaselineSample[]>([]);
  const [overrideRules, setOverrideRules] = useState<SpecRule[]>([]);
  const [baselineConfirm, setBaselineConfirm] = useState(false);
  const [baselineRecording, setBaselineRecording] = useState(false);
  const [printCase, setPrintCase] = useState<JournalEntry | null>(null);
  const [toolsFocus, setToolsFocus] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const [motorConfirmed, setMotorConfirmed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [linkNote, setLinkNote] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [restored, setRestored] = useState(false);

  const simRef = useRef<Simulator | null>(null);
  const connectionRef = useRef<ConnectionHandle | null>(null);
  const recordRef = useRef<SensorFrame[]>([]);
  const recordingRef = useRef(false);
  const sweepRef = useRef<SensorFrame[]>([]);
  const sweepingRef = useRef(false);
  const sessionRef = useRef<SensorFrame[]>([]);
  const sessionRecRef = useRef(false);
  const freezeSavedRef = useRef('');
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const stagesRef = useRef<{ koeo?: StageResult; cranking?: StageResult; idle?: StageResult; charging_5000?: StageResult }>({});
  const prevFrameRef = useRef<SensorFrame | null>(null);
  const lastFrameAtRef = useRef(Date.now());
  const phaseRef = useRef('unknown');
  const historyRef = useRef<SensorFrame[]>([]);
  const baselineRef = useRef<SensorFrame[]>([]);
  const baselineRecRef = useRef(false);
  const lastEngineOffRef = useRef(0);
  const profileRef = useRef<MotorProfile | null>(null);
  const extraRulesRef = useRef<SpecRule[]>([]);
  const dlcOffsetRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const connectIdRef = useRef(0);
  const inspectionIdRef = useRef(0); // naik tiap kali pengukuran dikosongkan
  const sanityOkRef = useRef(true);
  const wakeOnRef = useRef(false);

  const baseProfile = PROFILES.find((p) => p.id === profileId) ?? PROFILES[0];
  const specForProfile = specs.find((s) => s.profileId === profileId);
  const profile: MotorProfile = useMemo(() => ({
    ...baseProfile, thresholds: specForProfile?.thresholds ?? baseProfile.thresholds,
  }), [baseProfile, specForProfile]);

  const display = frame && smoothing && history.length > 2 ? smoothFrame(history.slice(-5)) : frame;
  const evals = display ? evaluateFrame(display, profile, condition) : [];
  const evalByKey = Object.fromEntries(evals.map((e) => [e.key, e]));
  const stats = useMemo(
    () => snapshotStats(snapshot.length ? snapshot : history.slice(-13)), [snapshot, history],
  );
  const simulator = source === 'SIMULATOR';
  const streaming = ecuStatus === 'Streaming';
  // Firmware lama tidak pernah membaca kode, jadi daftar kosongnya bukan bukti bersih.
  const dtcKnown = simulator || Boolean(frame?.dtcRead);
  const dtcActive = frame?.dtcActive ?? [];
  const dtcHistory = frame?.dtcHistory ?? [];
  const sessionMinMax = useMemo(() => snapshotStats(history), [history]);
  const baselineRules = aggregateBaseline(baselines.filter((b) => b.profileId === profileId));
  const extraRules = [...overrideRules, ...baselineRules];
  const operating = conditionToOperating(condition);
  const standardEvals = display ? evaluateFrameStandards(display, profile, operating, extraRules) : {};
  const standardsUsed = activeStandards(profile, operating, extraRules);
  const allNormal = evals.length > 0 && evals.every((e) => e.level === 'normal' || e.level === 'info');
  // Data simulator selalu bertanda, supaya tidak tercampur dengan riwayat motor asli.
  const motorName = `${profile.brand} ${profile.model}${simulator ? ' (simulator)' : ''}`;
  const flow = nextStep({
    motorConfirmed, simulator, streaming, recorded: snapshot.length > 0, analysed: aiResult !== null, saved,
  });
  profileRef.current = profile;
  extraRulesRef.current = extraRules;
  dlcOffsetRef.current = dlcOffset;

  const say = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 4500);
  };
  const pushLog = (line: string) =>
    setHexLog((prev) => [...prev.slice(-119), `${new Date().toLocaleTimeString('id-ID')}  ${line}`]);

  const setTab = (t: Tab) => {
    setTabState(t);
    if (window.location.hash !== `#${t}`) window.location.hash = t;
    window.scrollTo(0, 0);
  };

  // Buang semua pengukuran. Wajib saat ganti motor atau ganti sumber data, supaya
  // angka motor sebelumnya tidak pernah terbaca sebagai angka motor sekarang.
  const resetMeasurements = () => {
    inspectionIdRef.current++;
    historyRef.current = []; recordRef.current = []; sweepRef.current = []; sessionRef.current = [];
    prevFrameRef.current = null; stagesRef.current = {}; phaseRef.current = 'unknown';
    freezeSavedRef.current = ''; lastEngineOffRef.current = 0; sanityOkRef.current = true;
    sweepingRef.current = false; sessionRecRef.current = false; baselineRecRef.current = false;
    if (simRef.current) simRef.current.sweep = false;
    setFrame(null); setHistory([]); setSnapshot([]); setSweepResult(null); setSweepOn(false);
    setSessionRecording(false); setMultiStage(compositeBatteryVerdict({})); setDetectedPhase('unknown');
    setSanityIssues([]); setIgnitionOff(false); setSaved(false); setAiResult(null); setAiRefs(null); setAiError('');
  };

  const changeProfile = (id: string) => {
    if (id === profileId) return;
    resetMeasurements();
    setProfileId(id);
  };

  const newInspection = () => {
    resetMeasurements();
    setChecklist([]); setComplaints([]); setNotes(''); setKm(0);
    setMotorConfirmed(false); setBaselineConfirm(false);
    setTab('scan'); setSetupOpen(true);
    window.scrollTo(0, 0);
  };

  const onFrame = (raw: SensorFrame) => {
    // Koreksi tegangan diterapkan sekali di sini, jadi semua layar, vonis, rekaman,
    // dan kiriman AI memakai angka yang sama.
    const f: SensorFrame = {
      ...raw, battery: applyDlcOffset(raw.battery, dlcOffsetRef.current), batteryRaw: raw.battery,
    };
    const sanity = sanityCheckFrame(f, prevFrameRef.current);
    setSanityIssues(sanity.issues);
    if (!sanity.ok && sanityOkRef.current) audioCue.warning();
    sanityOkRef.current = sanity.ok;
    prevFrameRef.current = f;
    lastFrameAtRef.current = Date.now();
    // Mesin baru saja mati setelah hidup: tegangan diam bisa semu lebih tinggi.
    const before = historyRef.current[historyRef.current.length - 1];
    if (before && before.rpm > 900 && f.rpm === 0) lastEngineOffRef.current = Date.now();
    setIgnitionOff(false);
    setFrame(f);
    setEcuStatus('Streaming');
    setLinkNote('');
    historyRef.current = [...historyRef.current.slice(-149), f];
    setHistory(historyRef.current);
    if (baselineRecRef.current) baselineRef.current.push(f);
    const detected = detectOperatingCondition(historyRef.current.slice(-12), {
      lastEngineOffAt: lastEngineOffRef.current || undefined,
    });
    if (detected.condition !== phaseRef.current) {
      if (phaseRef.current !== 'unknown'
        && (detected.condition === 'cranking' || detected.condition === 'charging_5000')) {
        audioCue.phaseChange();
      }
      phaseRef.current = detected.condition;
      setDetectedPhase(detected.condition);
    }
    const stageKey = detected.condition;
    if (stageKey === 'koeo' || stageKey === 'cranking' || stageKey === 'idle' || stageKey === 'charging_5000') {
      const corrected = f.battery;
      const prevStage = stagesRef.current[stageKey];
      const value = stageKey === 'cranking'
        ? Math.min(prevStage?.value_min ?? 99, detected.crankingMin ?? corrected) : corrected;
      const statusInfo = stageKey === 'idle'
        ? { status: 'NORMAL' as const, source_status: 'ESTIMASI_AWAL' }
        : batteryStageStatus(stageKey, value, profileRef.current ?? PROFILES[0], extraRulesRef.current);
      stagesRef.current = {
        ...stagesRef.current,
        [stageKey]: {
          value: corrected, value_min: stageKey === 'cranking' ? value : undefined,
          value_avg: corrected, min: Math.min(prevStage?.min ?? corrected, corrected),
          max: Math.max(prevStage?.max ?? corrected, corrected),
          status: statusInfo.status, source_status: statusInfo.source_status,
          captured_at: new Date().toISOString(), flags: detected.flags,
        },
      };
      setMultiStage(compositeBatteryVerdict(stagesRef.current));
    }
    if (recordingRef.current) recordRef.current.push(f);
    if (sweepingRef.current) sweepRef.current.push(f);
    if (sessionRecRef.current) sessionRef.current.push(f);
  };

  const loadLocal = async () => {
    await seedLocalDb();
    setJournal(await db.journal.orderBy('createdAt').reverse().toArray());
    setSpecs(await db.specs.toArray());
    setLogs(await db.logs.orderBy('createdAt').reverse().limit(20).toArray());
    setSessions(await db.sessions.orderBy('createdAt').reverse().toArray());
    setFreezeFrames(await db.freezeFrames.orderBy('createdAt').reverse().toArray());
    setBaselines(await db.baselines.orderBy('createdAt').reverse().toArray());
    setPendingCount(await db.pendingAi.count());
    setAiHistory(await db.aiHistory.orderBy('createdAt').reverse().limit(10).toArray());
    const override = await db.specOverrides.where('profileId').equals(profileId).first();
    setOverrideRules(override?.rules ?? []);
  };

  // Tema: kelas dark di html, tersimpan, theme-color meta ikut berubah.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('ledy-theme', dark ? 'dark' : 'light'); } catch { /* abaikan */ }
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#18202C' : '#FFFFFF');
  }, [dark]);

  useEffect(() => {
    const onHash = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const sim = new Simulator(onFrame, 'normal');
    simRef.current = sim;
    sim.start();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onInstall = (e: Event) => { e.preventDefault(); setInstallEvent(e); };
    // Browser melepas wake lock saat layar berpindah, jadi diminta ulang.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && wakeOnRef.current) void requestWakeLock();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstall);
    document.addEventListener('visibilitychange', onVisible);
    checkBackend().then(setBackend).catch(() => setBackend(null));
    void getKv<Inspection>('inspection').then((v) => {
      if (v && PROFILES.some((p) => p.id === v.profileId)) {
        setProfileId(v.profileId); setCondition(v.condition); setKm(v.km);
        setMotorConfirmed(v.motorConfirmed); setComplaints(v.complaints);
        setNotes(v.notes); setChecklist(v.checklist);
      }
    }).catch(() => undefined).finally(() => setRestored(true));
    return () => {
      sim.stop();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstall);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!restored) return;
    const value: Inspection = { profileId, condition, km, motorConfirmed, complaints, notes, checklist };
    void setKv('inspection', value).catch(() => undefined);
  }, [restored, profileId, condition, km, motorConfirmed, complaints, notes, checklist]);

  useEffect(() => {
    if (simRef.current) { simRef.current.scenario = scenario; simRef.current.cleared = false; }
    if (simulator) resetMeasurements();
  }, [scenario]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (simRef.current) simRef.current.idleRpm = baseProfile.golden.rpm ?? 1600;
  }, [baseProfile]);

  useEffect(() => { setSpecDraft(profile.thresholds); }, [profileId, specs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    loadLocal().catch(() => say('Penyimpanan perangkat tidak bisa dibuka. Jurnal tidak akan tersimpan, cek mode privat browser.'));
  }, [profileId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Alat asli berhenti mengirim data: tandai, jangan biarkan angka lama tampak hidup.
  useEffect(() => {
    if (simulator) return undefined;
    const timer = window.setInterval(() => {
      const had = Boolean(prevFrameRef.current);
      if (sessionPhase(lastFrameAtRef.current, Date.now(), had) === 'STREAMING') return;
      setEcuStatus((st) => (st === 'Streaming' ? 'Terputus' : st));
      if (had) setIgnitionOff(true);
      else if (Date.now() - lastFrameAtRef.current > 8000) {
        setLinkNote((n) => n || 'Alat tersambung tetapi belum ada data. Pastikan kontak ON dan soket DLC rapat.');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [simulator]);

  useEffect(() => {
    if (!frame || dtcActive.length === 0) return;
    const key = dtcActive.join(',');
    if (freezeSavedRef.current === key) return;
    freezeSavedRef.current = key;
    void (async () => {
      for (const code of dtcActive) {
        await db.freezeFrames.add({
          createdAt: new Date().toISOString(), code, motorModel: motorName, frame,
        });
      }
      await loadLocal();
      say(`Kode ${dtcActive.map(dtcName).join(', ')} terbaca. Data saat itu disimpan, lihat tab Kode.`);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dtcActive.join(',')]);

  const requestWakeLock = async () => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) throw new Error('Jaga layar menyala butuh browser terbaru dan alamat HTTPS.');
    wakeLockRef.current = await nav.wakeLock.request('screen');
  };
  const toggleWakeLock = async () => {
    try {
      if (wakeOn) { await wakeLockRef.current?.release(); wakeLockRef.current = null; } else await requestWakeLock();
      wakeOnRef.current = !wakeOn;
      setWakeOn(!wakeOn);
    } catch (err) { say(err instanceof Error ? err.message : 'Jaga layar gagal diaktifkan.'); }
  };

  const toggleAudio = () => {
    const next = !audioMutedState;
    setAudioMuted(next);
    setAudioMutedState(next);
    say(next ? 'Bunyi bip bengkel dimatikan.' : 'Bunyi bip bengkel dinyalakan.');
  };

  const closeConnection = async () => {
    connectIdRef.current++; // peristiwa dari koneksi lama diabaikan
    const old = connectionRef.current;
    connectionRef.current = null;
    try { await old?.disconnect(); } catch { /* alat sudah lepas */ }
  };
  const useSimulator = async () => {
    simRef.current?.stop();
    await closeConnection();
    resetMeasurements();
    setSource('SIMULATOR'); setEcuStatus('Streaming'); setLinkNote('');
    simRef.current = new Simulator(onFrame, scenario);
    simRef.current.idleRpm = baseProfile.golden.rpm ?? 1600;
    simRef.current.start();
    say('Simulator aktif. Angka yang tampil hanya contoh.');
  };
  const connectHardware = async (mode: SourceMode, wsUrl: string) => {
    if (connecting) return;
    setConnecting(true);
    await closeConnection();
    const id = connectIdRef.current;
    let active = false;
    // Simulator baru dimatikan setelah alat benar-benar tersambung. Kalau batal
    // memilih perangkat, aplikasi tetap di keadaan semula.
    const activate = () => {
      if (active) return;
      active = true;
      simRef.current?.stop();
      resetMeasurements();
      lastFrameAtRef.current = Date.now();
      setSource(mode); setEcuStatus('Initializing'); setLinkNote('Alat tersambung, menunggu ECU menjawab.');
    };
    const events: LinkEvents = {
      onLog: pushLog,
      onFrame: (f) => { if (id === connectIdRef.current) { activate(); onFrame(f); } },
      onLink: (state) => {
        if (id !== connectIdRef.current) return;
        activate();
        if (state === 'linked') return;
        setEcuStatus('Terputus');
        setLinkNote(state === 'no_ecu'
          ? 'Alat tersambung, tetapi ECU belum menjawab. Pastikan kontak ON dan soket DLC rapat.'
          : 'Sambungan ke alat putus. Dekatkan HP atau cek daya alat.');
      },
    };
    try {
      if (mode === 'BLE') connectionRef.current = await connectBle(events);
      else if (mode === 'WS') connectionRef.current = connectWebSocket(wsUrl, events);
      else connectionRef.current = await connectUsbSerial(events);
      activate();
      setTab('scan');
    } catch (err) {
      if (!simulator) { setEcuStatus('Terputus'); setLinkNote('Belum tersambung ke alat.'); }
      const name = err instanceof Error ? err.name : '';
      say(name === 'NotFoundError'
        ? 'Tidak ada alat yang dipilih.'
        : name === 'NetworkError' || name === 'InvalidStateError'
          ? 'Alat ditemukan tetapi gagal dibuka. Cabut pasang alat, tutup aplikasi lain yang memakainya, lalu ulangi.'
          : err instanceof Error ? err.message : 'Koneksi gagal.');
    } finally { setConnecting(false); }
  };

  const recordSnapshot = () => {
    if (!streaming) { say('Belum ada data dari motor. Hubungkan alat dan nyalakan kontak dulu.'); return; }
    recordRef.current = []; recordingRef.current = true;
    setRecording(true); setRecordProgress(0);
    const started = Date.now();
    const tick = window.setInterval(() => {
      setRecordProgress(Math.min(5, (Date.now() - started) / 1000));
    }, 100);
    window.setTimeout(() => {
      window.clearInterval(tick);
      recordingRef.current = false; setRecording(false); setRecordProgress(0);
      if (recordRef.current.length < 3) { say('Data terputus saat merekam. Cek sambungan lalu ulangi.'); return; }
      setSnapshot(recordRef.current);
      setSaved(false);
      setTab('ai');
      window.scrollTo(0, 0);
    }, 5000);
  };

  const toggleSweep = () => {
    if (!sweepOn) {
      sweepRef.current = []; sweepingRef.current = true;
      if (simRef.current) simRef.current.sweep = true;
      setSweepOn(true); setSweepResult(null);
    } else {
      sweepingRef.current = false;
      if (simRef.current) simRef.current.sweep = false;
      setSweepOn(false);
      setSweepResult(analyzeTpsSweep(sweepRef.current));
    }
  };

  const toggleSessionRecord = async (label: string) => {
    if (!sessionRecording) {
      sessionRef.current = []; sessionRecRef.current = true; setSessionRecording(true);
      say('Merekam sesi data. Cocok untuk test ride atau pemanasan 15 sampai 60 detik.');
    } else {
      sessionRecRef.current = false; setSessionRecording(false);
      const frames = sessionRef.current;
      if (frames.length < 3) { say('Sesi terlalu pendek, tidak disimpan.'); return; }
      const name = label.trim() || 'Sesi tanpa label';
      await db.sessions.add({
        createdAt: new Date().toISOString(), label: name, motorModel: motorName, frames,
      });
      await loadLocal();
      say(`Sesi "${name}" tersimpan, ${frames.length} sampel. Putar ulang di tab Jurnal.`);
    }
  };

  const saveLog = async () => {
    if (!display) return;
    const summary = `${statsSummary(snapshotStats([display]))}. Kode aktif: ${dtcActive.map(dtcName).join(', ') || (dtcKnown ? 'tidak ada' : 'belum terbaca')}.`;
    await db.logs.add({ createdAt: new Date().toISOString(), motorModel: motorName, condition, summary });
    await loadLocal();
    say('Log servis tersimpan di perangkat ini.');
  };

  const aiPayload = () => ({
    motor: { brand: profile.brand, model: profile.model, year: profile.year, km: km || null },
    data_source: simulator ? 'simulator' : 'motor',
    condition,
    condition_label: conditionLabel(condition),
    snapshot_stats: stats,
    rule_engine: evals,
    dtc_active: dtcActive.map(dtcName),
    dtc_history: dtcHistory.map(dtcName),
    dtc_read: dtcKnown,
    complaints,
    notes,
    physical_checklist_done: checklist,
    multi_stage_results: { battery_v: multiStage },
    active_standards: standardsUsed,
    dlc_voltage_offset_v: dlcOffset,
    sanity_issues: sanityIssues,
    manual_spec: {
      motor_model: `${profile.brand} ${profile.model}`,
      thresholds: profile.thresholds, notes: profile.notes,
    },
  });

  const complaintText = [complaints.join(', '), notes.trim()].filter(Boolean).join('. ');
  // Konteks motor dibekukan saat analisa diminta, dipakai lagi saat masuk jurnal.
  const aiContext = () => ({
    motorModel: motorName, km, condition, complaint: complaintText,
    dtc: dtcActive.map(dtcName).join(', '), snapshotSummary: statsSummary(stats),
  });
  type AiContext = ReturnType<typeof aiContext>;

  const rememberAiResult = async (result: Diagnosis, context: AiContext): Promise<AiHistoryEntry> => {
    const entry: AiHistoryEntry = {
      ...context, createdAt: new Date().toISOString(), summary: result.summary, diagnosis: result,
    };
    await db.aiHistory.add(entry);
    const all = await db.aiHistory.orderBy('createdAt').reverse().toArray();
    const excess = all.slice(10);
    if (excess.length) await db.aiHistory.bulkDelete(excess.map((e) => e.id!));
    setAiHistory(all.slice(0, 10));
    return entry;
  };

  const runDiagnosis = async () => {
    setAiLoading(true); setAiError(''); setAiResult(null);
    const context = aiContext();
    const ticket = inspectionIdRef.current;
    try {
      const res = await diagnose(aiPayload());
      const entry = await rememberAiResult(res.diagnosis, context);
      // Motor sudah diganti selagi menunggu: hasil cukup masuk riwayat.
      if (ticket !== inspectionIdRef.current) return;
      setAiResult(entry); setAiRefs(res.references); setSaved(false);
      checkBackend().then(setBackend).catch(() => undefined);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Analisa AI gagal. Scanner tetap bisa dipakai.');
    } finally { setAiLoading(false); }
  };

  const queueAi = async () => {
    await db.pendingAi.add({
      createdAt: new Date().toISOString(), payload: { body: aiPayload(), context: aiContext() }, note: complaintText,
    });
    setPendingCount(await db.pendingAi.count());
    setAiError('');
    say('Analisa masuk antrean. Tekan Proses antrean di tab AI saat server hidup lagi.');
  };

  const processPendingAi = async () => {
    const items = await db.pendingAi.orderBy('createdAt').toArray();
    if (!items.length) { say('Antrean AI kosong.'); return; }
    let done = 0;
    let reason = '';
    setAiLoading(true);
    for (const item of items) {
      try {
        const saved_ = item.payload as { body?: unknown; context?: AiContext };
        const res = await diagnose(saved_.body ?? item.payload);
        await rememberAiResult(res.diagnosis, saved_.context ?? aiContext());
        await db.pendingAi.delete(item.id!);
        done++;
      } catch (err) { reason = err instanceof Error ? err.message : ''; break; }
    }
    setAiLoading(false);
    setPendingCount(await db.pendingAi.count());
    say(done
      ? `${done} antrean selesai. Buka di daftar Hasil AI terakhir.`
      : `Antrean belum bisa diproses. ${reason}`);
  };

  const saveInspection = async (form: InspectionForm) => {
    const context = aiResult ?? aiContext();
    const now = new Date().toISOString();
    await db.journal.add({
      clientId: newId(), createdAt: now, updatedAt: now,
      customerName: form.customerName, phone: '', plate: form.plate,
      motorModel: context.motorModel, km: context.km,
      complaint: context.complaint || 'Pemeriksaan rutin', dtc: context.dtc ?? '',
      snapshotSummary: context.snapshotSummary ?? '', aiSummary: aiResult?.summary ?? '',
      actualCause: form.actualCause, actionTaken: form.actionTaken,
      verified: form.verified, checklist,
      photoDataUrl: form.photoDataUrl || undefined,
    });
    await loadLocal();
    setSaved(true);
    say('Pemeriksaan tersimpan di jurnal.');
  };

  const addJournal: AppCtx['addJournal'] = async (entry) => {
    const now = new Date().toISOString();
    await db.journal.add({ ...entry, clientId: newId(), createdAt: now, updatedAt: now });
    await loadLocal();
    say('Kasus tersimpan di jurnal.');
  };
  const updateJournal = async (entry: JournalEntry) => {
    if (entry.id) await db.journal.put({ ...entry, updatedAt: new Date().toISOString() });
    await loadLocal();
    say('Perubahan kasus tersimpan.');
  };
  const deleteJournal = async (id: number) => {
    const entry = await db.journal.get(id);
    await db.journal.delete(id);
    // Dicatat supaya sinkronisasi tidak mengunduhnya kembali dari server.
    if (entry) await setKv('deleted-journal', [...((await getKv<string[]>('deleted-journal')) ?? []), entry.clientId]);
    await loadLocal(); say('Kasus dihapus dari perangkat ini.');
  };
  const deleteSession = async (id: number) => {
    await db.sessions.delete(id); await loadLocal(); say('Sesi rekaman dihapus.');
  };
  const deleteFreeze = async (id: number) => {
    await db.freezeFrames.delete(id); await loadLocal(); say('Freeze frame dihapus.');
  };

  const saveSpec = async () => {
    if (!specDraft) return;
    await putSpecs([{
      profileId, motorModel: `${profile.brand} ${profile.model}`,
      thresholds: specDraft, notes: profile.notes, updatedAt: new Date().toISOString(),
    }]);
    await loadLocal();
    say('Spesifikasi manual tersimpan dan langsung dipakai penilaian sensor.');
  };

  const download = (name: string, content: string, type = 'application/json') => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000); // HP lambat perlu waktu membaca
  };
  const downloadJson = (name: string, data: unknown) => download(name, JSON.stringify(data, null, 2));
  const exportSessionCsv = (session: SessionEntry) => {
    const header = 'ts,rpm,tps_volt,tps_deg,ect_eot_c,iat_c,map_kpa,o2_volt,injector_ms,ignition_advance_deg,battery_v,vehicle_speed_kmh';
    const rows = session.frames.map((f) => [
      new Date(f.ts).toISOString(), f.rpm, f.tpsVolt, f.tpsDeg, f.ect ?? '', f.iat ?? '',
      f.mapKpa ?? '', f.o2 ?? '', f.injectorMs ?? '', f.ignitionDeg ?? '', f.battery, f.speedKmh ?? '',
    ].join(','));
    download(`${session.label.replace(/\s+/g, '-').toLowerCase()}.csv`, [header, ...rows].join('\n'), 'text/csv');
  };
  const exportBackup = async () => {
    downloadJson(`ledy-motor-cadangan-${new Date().toISOString().slice(0, 10)}.json`, await backupData());
    say('Cadangan diunduh. Berisi data pelanggan, simpan di tempat aman.');
  };
  const importBackup = async (file: File) => {
    try {
      const added = await restoreData(JSON.parse(await file.text()) as Record<string, unknown>);
      await loadLocal();
      say(added ? `${added} data dipulihkan.` : 'Semua isi cadangan sudah ada di perangkat ini.');
    } catch { say('Berkas cadangan tidak valid. Tidak ada data yang diubah.'); }
  };

  const syncNow = async () => {
    setSyncStatus('Menyinkronkan...');
    try {
      const local = (await db.journal.toArray()).filter((j) => !isSample(j.clientId));
      await syncToBackend({
        journal: local.map((j) => ({
          client_id: j.clientId, motor_model: j.motorModel, km: j.km, complaint: j.complaint,
          dtc: j.dtc, snapshot_summary: j.snapshotSummary, ai_summary: j.aiSummary,
          actual_cause: j.actualCause, action_taken: j.actionTaken, verified: j.verified,
          checklist: j.checklist ?? [], created_at: j.createdAt, updated_at: j.updatedAt ?? j.createdAt,
        })),
        specs: (await db.specs.toArray()).map((s) => ({
          profile_id: s.profileId, motor_model: s.motorModel, thresholds: s.thresholds, notes: s.notes,
        })),
      });
      // Tarik kasus dari perangkat lain. Nama, plat, dan foto lokal tetap dipertahankan.
      const deleted = new Set((await getKv<string[]>('deleted-journal')) ?? []);
      const mine = new Map(local.map((j) => [j.clientId, j]));
      let pulled = 0;
      for (const r of (await fetchJournal()).results) {
        const old = mine.get(r.client_id);
        if (isSample(r.client_id) || deleted.has(r.client_id)) continue;
        if (old && (old.updatedAt ?? old.createdAt) >= r.updated_at) continue;
        await db.journal.put({
          customerName: '', phone: '', plate: '', ...old,
          clientId: r.client_id, createdAt: r.created_at, updatedAt: r.updated_at,
          motorModel: r.motor_model, km: r.km, complaint: r.complaint, dtc: r.dtc,
          snapshotSummary: r.snapshot_summary, aiSummary: r.ai_summary, actualCause: r.actual_cause,
          actionTaken: r.action_taken, verified: r.verified, checklist: r.checklist,
        });
        pulled++;
      }
      await loadLocal();
      setSyncStatus(`Sinkron ${new Date().toLocaleTimeString('id-ID')}: ${local.length} kasus dikirim, ${pulled} kasus diterima. Data pelanggan dan foto tidak dikirim.`);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : 'Sinkron gagal. Server belum terjangkau.');
    }
  };

  const testBackend = async (url: string) => {
    setBackendUrl(url);
    try {
      const health = await checkBackend();
      setBackend(health);
      say(health.database !== 'ok'
        ? 'Server hidup tetapi databasenya belum siap. Tunggu sebentar lalu tes lagi.'
        : health.ai_configured
          ? `Server dan AI siap (${health.ai_model}).`
          : 'Server hidup, tetapi GEMINI_API_KEY belum diisi di berkas .env.');
    } catch {
      setBackend(null);
      say('Server tidak terjangkau. Pemeriksaan motor tetap bisa jalan.');
    }
  };

  const dictate = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void;
        onerror: () => void; start: () => void;
      };
      webkitSpeechRecognition?: unknown;
    };
    const Ctor = w.SpeechRecognition ?? (w.webkitSpeechRecognition as typeof w.SpeechRecognition);
    if (!Ctor) { say('Dikte tidak tersedia. Butuh Chrome dan alamat HTTPS.'); return; }
    const rec = new Ctor();
    rec.lang = 'id-ID';
    rec.onresult = (e) => setNotes((prev) => `${prev} ${e.results[0][0].transcript}`.trim());
    rec.onerror = () => say('Dikte gagal. Coba lagi atau ketik manual.');
    rec.start();
    say('Mendengarkan. Sebutkan keluhan motornya.');
  };

  const recordBaseline = () => {
    if (simulator || !streaming) { say('Patokan hanya boleh direkam dari motor asli yang sedang tersambung.'); return; }
    if (!baselineConfirm) { say('Centang konfirmasi motor sehat dulu sebelum merekam patokan.'); return; }
    baselineRef.current = []; baselineRecRef.current = true; setBaselineRecording(true);
    say('Merekam patokan motor sehat 10 detik. Jaga kondisi mesin tetap stabil.');
    window.setTimeout(async () => {
      baselineRecRef.current = false; setBaselineRecording(false);
      const frames = baselineRef.current;
      if (frames.length < 5) { say('Rekaman patokan terlalu pendek.'); return; }
      const frameStats = snapshotStats(frames);
      const sampleStats: BaselineSample['stats'] = {};
      Object.entries(frameStats).forEach(([k, v]) => {
        sampleStats[k] = { avg: v.avg, min: v.min, max: v.max };
      });
      await db.baselines.add({
        profileId, condition: operating, createdAt: new Date().toISOString(), stats: sampleStats,
      });
      await loadLocal();
      say('Sampel patokan motor sehat tersimpan dan menjadi standar baseline bengkel.');
    }, 10000);
  };

  const searchBackendCases = async () => {
    try {
      const res = await searchCasesBackend(journalSearch || complaints.join(' '));
      setServerCases(res.results);
      say(res.results.length
        ? `Server menemukan ${res.results.length} kasus mirip, tampil di daftar Jurnal.`
        : 'Server tidak menemukan kasus mirip.');
    } catch {
      setServerCases([]);
      say('Pencarian server gagal, hasil lokal tetap ditampilkan.');
    }
  };

  const resetDtc = async (): Promise<string> => {
    if (simulator) {
      if (simRef.current) simRef.current.cleared = true;
      return 'Kode contoh dibersihkan.';
    }
    if (!connectionRef.current) throw new Error('Alat belum tersambung, perintah tidak dikirim.');
    if ((frame?.rpm ?? 0) > 0) throw new Error('Mesin masih hidup. Matikan mesin, kontak tetap ON, lalu ulangi.');
    const result = await connectionRef.current.sendClearDtc();
    freezeSavedRef.current = '';
    if (result === 'rejected') throw new Error('ECU menolak perintah hapus. Matikan kontak 10 detik, nyalakan lagi, lalu ulangi.');
    if (result === 'sent') throw new Error('Perintah terkirim tetapi ECU tidak membalas. Anggap kode belum terhapus.');
    return 'ECU menerima perintah hapus. Daftar kode dibaca ulang dari ECU.';
  };

  const printWith = (entry: JournalEntry | null) => {
    setPrintCase(entry);
    window.setTimeout(() => window.print(), 50);
  };

  const ctx: AppCtx = {
    tab, setTab, dark, toggleTheme: () => setDark(!dark),
    wakeOn, toggleWakeLock: () => void toggleWakeLock(),
    audioMuted: audioMutedState, toggleAudio, say, loadLocal,
    profile, profileId, setProfileId: changeProfile, condition, setCondition, km, setKm,
    scenario, setScenario, source, simulator, streaming, connecting, linkNote, ecuStatus, online, backend,
    flow, motorConfirmed, confirmMotor: () => { setMotorConfirmed(true); setSetupOpen(false); },
    openSetup: () => setSetupOpen(true), newInspection, recorded: snapshot.length > 0, saved, motorName, dtcKnown,
    display, history, evals, evalByKey, standardEvals, standardsUsed, stats,
    sessionMinMax, dtcActive, dtcHistory, sanityIssues, ignitionOff,
    dismissIgnitionOff: () => {
      setIgnitionOff(false);
    },
    allNormal, operating, extraRules, overrideRules, baselineRules, baselines,
    chartKeys, setChartKeys, goldenOn, setGoldenOn, smoothing, setSmoothing,
    recording, recordProgress, recordSnapshot, sweepOn, toggleSweep, sweepResult,
    sessionRecording, toggleSessionRecord, saveLog,
    multiStage, detectedPhase,
    resetBatteryStages: () => {
      stagesRef.current = {}; setMultiStage(compositeBatteryVerdict({}));
      say('Progres tes aki direset.');
    },
    simulateBatteryCycle: () => {
      setScenario('aki_drop_starter');
    },
    baselineConfirm, setBaselineConfirm, baselineRecording, recordBaseline,
    checklist, setChecklist, complaints, setComplaints, notes, setNotes, dictate,
    aiLoading, aiError, diagnosis, aiResult, showAiResult: (e) => { setAiResult(e); setAiRefs(null); }, aiRefs, runDiagnosis, queueAi,
    aiHistory, saveInspection,
    journal, journalSearch, setJournalSearch, serverCases, searchBackendCases,
    sessions, logs, freezeFrames, addJournal, updateJournal, deleteJournal,
    deleteSession, deleteFreeze, printCase,
    printJournalCase: (entry) => printWith(entry),
    printLiveReport: () => printWith(null),
    downloadJson, exportSessionCsv,
    specs, specDraft, setSpecDraft, saveSpec,
    useSimulator, connectHardware, dlcOffset,
    setDlcOffsetValue: (v) => {
      setDlcOffset(v);
      writeKey('ledy-dlc-offset', 'lady-dlc-offset', String(v));
    },
    pendingCount, processPendingAi, syncStatus, syncNow,
    testBackend, exportBackup, importBackup, installEvent, hexLog, resetDtc,
    goToStandards: () => { setToolsFocus(`profil:${Date.now()}`); setTab('alat'); },
    toolsFocus,
    askAiAboutDtc: (code, title) => {
      const line = `Kode ${dtcName(code)}: ${title}.`;
      setNotes((prev) => (prev.includes(line) ? prev : `${prev} ${line}`.trim()));
      setTab('ai');
    },
    searchJournalFor: (text) => {
      setJournalSearch(text);
      setTab('jurnal');
    },
  };

  return (
    <>
    <div id="app-screen" className="min-h-screen bg-canvas text-ink">
      <Onboarding onConnect={() => setTab('alat')} />
      <Header ctx={ctx} />
      <div className="mx-auto flex max-w-[1400px]">
        <Navigation ctx={ctx} />
        <main className="min-w-0 flex-1 px-4 pb-28 pt-4 lg:px-6 lg:pb-10">
          <Suspense fallback={<p className="py-6 text-sub" role="status">Memuat...</p>}>
            <div className="mx-auto max-w-[1080px] space-y-4">
              {tab === 'scan' && <ScanTab ctx={ctx} />}
              {tab === 'dtc' && <DtcTab ctx={ctx} />}
              {tab === 'ai' && <AiTab ctx={ctx} />}
              {tab === 'jurnal' && <JournalTab ctx={ctx} />}
              {tab === 'alat' && <ToolsTab ctx={ctx} />}
            </div>
          </Suspense>
        </main>
      </div>
      <SetupSheet ctx={ctx} open={setupOpen} onClose={() => setSetupOpen(false)} />
      <Toast message={toast} onClose={() => {
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        setToast('');
      }} />
    </div>
    <PrintReport ctx={ctx} />
    </>
  );
}
