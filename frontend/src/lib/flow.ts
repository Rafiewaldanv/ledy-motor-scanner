// Alur satu pemeriksaan, dari pilih motor sampai tersimpan. Satu sumber untuk
// menentukan langkah berikutnya, supaya mekanik tidak perlu menebak tombolnya.
export type FlowStep = 'motor' | 'sambung' | 'rekam' | 'analisa' | 'simpan' | 'selesai';

export interface FlowState {
  motorConfirmed: boolean;
  simulator: boolean;
  streaming: boolean;
  recorded: boolean;
  analysed: boolean;
  saved: boolean;
}

export const FLOW_STEPS: { id: FlowStep; label: string }[] = [
  { id: 'motor', label: 'Motor' },
  { id: 'sambung', label: 'Sambung' },
  { id: 'rekam', label: 'Rekam' },
  { id: 'analisa', label: 'Analisa' },
  { id: 'simpan', label: 'Simpan' },
];

export function nextStep(s: FlowState): FlowStep {
  if (s.saved) return 'selesai';
  if (!s.motorConfirmed) return 'motor';
  if (s.analysed) return 'simpan';
  if (s.recorded) return 'analisa';
  if (!s.simulator && !s.streaming) return 'sambung';
  return 'rekam';
}
