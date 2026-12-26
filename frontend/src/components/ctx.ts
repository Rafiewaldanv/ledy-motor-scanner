import type { Dispatch, SetStateAction } from 'react';
import type {
  Condition, Diagnosis, EcuStatus, JournalEntry, MetricEval, MotorProfile,
  OperatingCondition, SensorFrame, SnapshotStats, SourceMode, SpecEntry, SpecRule, Thresholds,
} from '../types';
import type { Scenario } from '../lib/connections';
import type { SweepResult } from '../lib/engine';
import type { AiHistoryEntry, FreezeEntry, LogEntry, SessionEntry } from '../lib/db';
import type { FlowStep } from '../lib/flow';
import type { BackendHealth } from '../lib/api';
import type { BaselineSample, BatteryMultiStage, StandardEval } from '../lib/standards';

export type Tab = 'scan' | 'dtc' | 'ai' | 'jurnal' | 'alat';
export const TABS: Tab[] = ['scan', 'dtc', 'ai', 'jurnal', 'alat'];

export interface ServerCase {
  motor_model: string; complaint: string; actual_cause: string; verified: boolean;
}

export interface InspectionForm {
  actualCause: string; actionTaken: string; customerName: string; plate: string; photoDataUrl: string; verified: boolean;
}

// State bersama tetap di App (orkestrator) dan diteruskan lewat satu objek
// konteks ke komponen tab. Perilaku offline-first Dexie tidak berubah.
export interface AppCtx {
  tab: Tab;
  setTab: (t: Tab) => void;
  dark: boolean;
  toggleTheme: () => void;
  wakeOn: boolean;
  toggleWakeLock: () => void;
  audioMuted: boolean;
  toggleAudio: () => void;
  say: (msg: string) => void;
  loadLocal: () => Promise<void>;

  profile: MotorProfile;
  profileId: string;
  setProfileId: (id: string) => void;
  condition: Condition;
  setCondition: Dispatch<SetStateAction<Condition>>;
  km: number;
  setKm: Dispatch<SetStateAction<number>>;
  scenario: Scenario;
  setScenario: Dispatch<SetStateAction<Scenario>>;
  source: SourceMode;
  simulator: boolean;
  streaming: boolean;
  connecting: boolean;
  linkNote: string; // penjelasan saat alat tersambung tetapi ECU belum, atau putus
  flow: FlowStep;
  motorConfirmed: boolean;
  confirmMotor: () => void;
  openSetup: () => void;
  newInspection: () => void;
  recorded: boolean;
  saved: boolean;
  motorName: string;
  dtcKnown: boolean; // false: kode belum pernah berhasil dibaca dari ECU
  ecuStatus: EcuStatus;
  online: boolean;
  backend: BackendHealth | null;

  display: SensorFrame | null;
  history: SensorFrame[];
  evals: MetricEval[];
  evalByKey: Record<string, MetricEval>;
  standardEvals: Record<string, StandardEval>;
  standardsUsed: SpecRule[];
  stats: SnapshotStats;
  sessionMinMax: SnapshotStats;
  dtcActive: string[];
  dtcHistory: string[];
  sanityIssues: string[];
  ignitionOff: boolean;
  dismissIgnitionOff: () => void;
  allNormal: boolean;
  operating: OperatingCondition;
  extraRules: SpecRule[];
  overrideRules: SpecRule[];
  baselineRules: SpecRule[];
  baselines: BaselineSample[];

  chartKeys: string[];
  setChartKeys: Dispatch<SetStateAction<string[]>>;
  goldenOn: boolean;
  setGoldenOn: Dispatch<SetStateAction<boolean>>;
  smoothing: boolean;
  setSmoothing: Dispatch<SetStateAction<boolean>>;
  recording: boolean;
  recordProgress: number; // 0 sampai 5 detik
  recordSnapshot: () => void;
  sweepOn: boolean;
  toggleSweep: () => void;
  sweepResult: SweepResult | null;
  sessionRecording: boolean;
  toggleSessionRecord: (label: string) => Promise<void>;
  saveLog: () => Promise<void>;

  multiStage: BatteryMultiStage;
  detectedPhase: string;
  resetBatteryStages: () => void;
  simulateBatteryCycle: () => void;
  baselineConfirm: boolean;
  setBaselineConfirm: Dispatch<SetStateAction<boolean>>;
  baselineRecording: boolean;
  recordBaseline: () => void;

  checklist: string[];
  setChecklist: Dispatch<SetStateAction<string[]>>;
  complaints: string[];
  setComplaints: Dispatch<SetStateAction<string[]>>;
  notes: string;
  setNotes: Dispatch<SetStateAction<string>>;
  dictate: () => void;
  aiLoading: boolean;
  aiError: string;
  diagnosis: Diagnosis | null;
  aiResult: AiHistoryEntry | null;
  showAiResult: (entry: AiHistoryEntry | null) => void;
  aiRefs: { manual: boolean; journal_cases: number } | null;
  runDiagnosis: () => Promise<void>;
  queueAi: () => Promise<void>;
  aiHistory: AiHistoryEntry[];
  saveInspection: (form: InspectionForm) => Promise<void>;

  journal: JournalEntry[];
  journalSearch: string;
  setJournalSearch: Dispatch<SetStateAction<string>>;
  serverCases: ServerCase[] | null;
  searchBackendCases: () => Promise<void>;
  sessions: SessionEntry[];
  logs: LogEntry[];
  freezeFrames: FreezeEntry[];
  addJournal: (entry: Omit<JournalEntry, 'id' | 'clientId' | 'createdAt'>) => Promise<void>;
  updateJournal: (entry: JournalEntry) => Promise<void>;
  deleteJournal: (id: number) => Promise<void>;
  deleteSession: (id: number) => Promise<void>;
  deleteFreeze: (id: number) => Promise<void>;
  printCase: JournalEntry | null;
  printJournalCase: (entry: JournalEntry) => void;
  printLiveReport: () => void;
  downloadJson: (name: string, data: unknown) => void;
  exportSessionCsv: (session: SessionEntry) => void;

  specs: SpecEntry[];
  specDraft: Thresholds | null;
  setSpecDraft: Dispatch<SetStateAction<Thresholds | null>>;
  saveSpec: () => Promise<void>;

  useSimulator: () => Promise<void>;
  connectHardware: (mode: SourceMode, wsUrl: string) => Promise<void>;
  dlcOffset: number;
  setDlcOffsetValue: (v: number) => void;
  pendingCount: number;
  processPendingAi: () => Promise<void>;
  syncStatus: string;
  syncNow: () => Promise<void>;
  testBackend: (url: string) => Promise<void>;
  exportBackup: () => Promise<void>;
  importBackup: (file: File) => Promise<void>;
  installEvent: Event | null;
  hexLog: string[];
  resetDtc: () => Promise<string>;
  goToStandards: () => void;
  toolsFocus: string;
  askAiAboutDtc: (code: string, title: string) => void;
  searchJournalFor: (text: string) => void;
}
