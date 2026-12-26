import { describe, expect, it } from 'vitest';
import { resolveMigratedValue } from './storage';
import { parseDlcOffsetInput } from './standards';

describe('migrasi kunci localStorage lady ke ledy', () => {
  it('nilai kunci baru menang, kunci lama jadi cadangan sekali baca', () => {
    expect(resolveMigratedValue('baru', 'lama')).toBe('baru');
    expect(resolveMigratedValue(null, 'lama')).toBe('lama');
    expect(resolveMigratedValue(null, null)).toBeNull();
  });
});

describe('parser koreksi tegangan DLC', () => {
  it('menerima angka negatif dan koma desimal', () => {
    expect(parseDlcOffsetInput('-0.5')).toBe(-0.5);
    expect(parseDlcOffsetInput('-0,5')).toBe(-0.5);
    expect(parseDlcOffsetInput('0.4')).toBe(0.4);
    expect(parseDlcOffsetInput(' 1,25 ')).toBe(1.25);
  });
  it('menolak draf belum lengkap', () => {
    expect(parseDlcOffsetInput('-')).toBeNull();
    expect(parseDlcOffsetInput('')).toBeNull();
    expect(parseDlcOffsetInput('abc')).toBeNull();
  });
  it('membatasi rentang aman -1,0 sampai +1,5 V', () => {
    expect(parseDlcOffsetInput('-3')).toBe(-1);
    expect(parseDlcOffsetInput('9')).toBe(1.5);
  });
});
