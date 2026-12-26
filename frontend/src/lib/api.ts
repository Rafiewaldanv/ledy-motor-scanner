import type { Diagnosis } from '../types';
import { readMigratedKey, writeKey } from './storage';

export const getBackendUrl = () => readMigratedKey('ledy-backend-url', 'lady-backend-url') ?? '';
export const setBackendUrl = (url: string) =>
  writeKey('ledy-backend-url', 'lady-backend-url', url.replace(/\/$/, ''));

const TIMEOUT_HEALTH_MS = 8000;
// Model berpikir (thinking high) bisa lebih dari semenit. Nginx membatasi 150 detik.
const TIMEOUT_AI_MS = 140000;

async function request<T>(path: string, init: RequestInit | undefined, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${getBackendUrl()}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        `Server tidak menjawab dalam ${Math.round(timeoutMs / 1000)} detik. ` +
        'Periksa backend menyala dan alamatnya benar, atau simpan ke antrean offline dulu.',
      );
    }
    throw new Error(
      'Server tidak terjangkau. Scanner offline tetap bisa dipakai, ' +
      'analisa AI bisa disimpan ke antrean dan diproses saat server hidup lagi.',
    );
  } finally {
    window.clearTimeout(timer);
  }
  const body = await res.json().catch(() => null);
  // Halaman HTML dengan status 200 berarti alamatnya bukan backend.
  if (res.ok && body === null) throw new Error('Alamat itu tidak menjawab sebagai server LEDY MOTOR. Periksa lagi alamatnya.');
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    if (res.status === 429) throw new Error('Kuota AI sedang habis atau server sibuk (429). Coba lagi nanti atau simpan ke antrean.');
    if (typeof detail === 'string') throw new Error(detail);
    throw new Error(`Server menjawab dengan kode ${res.status}. Coba lagi, bila berulang periksa log backend.`);
  }
  return body as T;
}

export interface BackendHealth { status: string; database: string; ai_configured: boolean; ai_model: string; }
export const checkBackend = () => request<BackendHealth>('/health', undefined, TIMEOUT_HEALTH_MS);
export const diagnose = (payload: unknown) =>
  request<{ diagnosis: Diagnosis; references: { manual: boolean; journal_cases: number } }>('/api/v1/diagnose', {
    method: 'POST', body: JSON.stringify(payload),
  }, TIMEOUT_AI_MS);
export interface ServerJournal {
  client_id: string; motor_model: string; km: number; complaint: string; dtc: string;
  snapshot_summary: string; ai_summary: string; actual_cause: string; action_taken: string;
  verified: boolean; checklist: string[]; created_at: string; updated_at: string;
}
export const fetchJournal = () =>
  request<{ results: ServerJournal[] }>('/api/v1/journal', undefined, TIMEOUT_HEALTH_MS);
export const syncToBackend = (payload: unknown) =>
  request<{ journal_upserted: number; specs_upserted: number }>('/api/v1/sync', {
    method: 'POST', body: JSON.stringify(payload),
  }, TIMEOUT_AI_MS);
export const searchCasesBackend = (q: string) =>
  request<{ results: { motor_model: string; complaint: string; actual_cause: string; verified: boolean }[] }>(
    `/api/v1/journal/search?q=${encodeURIComponent(q)}`, undefined, TIMEOUT_HEALTH_MS,
  );

export async function extractSpecRules(text: string): Promise<{ rules: Record<string, unknown>[] }> {
  return request('/api/v1/specs/extract', { method: 'POST', body: JSON.stringify({ text }) }, TIMEOUT_AI_MS);
}
