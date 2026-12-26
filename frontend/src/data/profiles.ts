import beat from './profiles/honda-beat-k81.json';
import vario from './profiles/honda-vario125-k60.json';
import revo from './profiles/honda-revo-fi-2017.json';
import type { MotorProfile } from '../types';

export const PROFILES: MotorProfile[] = [beat as MotorProfile, vario as MotorProfile, revo as MotorProfile];

export const CONDITIONS: { id: string; label: string }[] = [
  { id: 'kontak_on_mesin_mati', label: 'Kontak ON, mesin mati' },
  { id: 'idle_dingin', label: 'Idle dingin' },
  { id: 'idle_panas', label: 'Idle panas' },
  { id: 'digas', label: 'Saat digas' },
];
