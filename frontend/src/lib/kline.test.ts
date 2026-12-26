import { describe, expect, it } from 'vitest';
import { dtcInfo, dtcName } from '../data/dtc';
import {
  KlineFrameBuffer, clearFaults, findLiveTable, parseDeviceMessage, parseLiveTable, readFaults, verifyFrame, type Transact,
} from './kline';

// Rekaman ECU BeAT FI K25 dari github.com/AutotronicCommunity/Honda_Keihin_KLine_Protocol,
// aki 12,4 V, sensor suhu dan injektor dilepas.
const bytes = (s: string) => s.split(' ').map((b) => parseInt(b, 16));
const K25: Record<string, string> = {
  '72 05 71 17 01': '02 18 71 17 00 00 04 00 ff 0a ff ff ff ff 7c 00 00 80 a6 00 00 00 00 b3',
  '72 05 71 11 07': '02 05 71 11 77',
  '72 05 74 01 14': '02 0c 74 01 00 07 02 0c 01 00 00 67',
  '72 05 73 01 15': '02 0c 73 01 00 07 02 08 01 0c 01 5f',
};
const hex = (b: Iterable<number>) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');
const k25: Transact = async (req) => (K25[hex(req)] ? bytes(K25[hex(req)]) : null);

describe('ECU BeAT K25 (rekaman asli)', () => {
  it('semua rekaman lolos checksum', () => {
    for (const [req, res] of Object.entries(K25)) {
      expect(verifyFrame(bytes(req))).toBe(true);
      expect(verifyFrame(bytes(res))).toBe(true);
    }
  });
  it('memakai tabel 17 karena tabel 11 kosong di ECU ini', async () => {
    expect(await findLiveTable(k25)).toBe(0x17);
    expect(parseLiveTable(0x11, bytes(K25['72 05 71 11 07']).slice(4, -1))).toBeNull();
  });
  it('membaca angka, dan sensor yang tidak ada tetap kosong', () => {
    const f = parseLiveTable(0x17, bytes(K25['72 05 71 17 01']).slice(4, -1))!;
    expect(f).toMatchObject({ rpm: 0, battery: 12.4, ignitionDeg: 0, speedKmh: 0 });
    expect(f.mapKpa).toBeUndefined();
    expect(f.iat).toBeUndefined();
  });
  it('membaca kode aktif dan riwayat', async () => {
    expect(await readFaults(k25, 'current')).toEqual(['7-2', '12-1']);
    expect(await readFaults(k25, 'stored')).toEqual(['7-2', '8-1', '12-1']);
  });
  it('ECU diam berarti tidak terbaca, bukan bebas kode', async () => {
    expect(await readFaults(async () => null, 'current')).toBeNull();
  });
});

describe('tabel 11', () => {
  it('membaca contoh balasan ECU Keihin', () => {
    const f = parseLiveTable(0x11, bytes('06 a4 1a 00 30 84 50 4a 60 22 ff ff 8d 00 02 58 98 80 53 09'))!;
    expect(f).toMatchObject({ rpm: 1700, ect: 92, iat: 34, mapKpa: 34, battery: 14.1, injectorMs: 2.4, ignitionDeg: 12, idle: true });
  });
});

describe('hapus kode', () => {
  it('hanya dianggap diterima bila ECU membalas status 1', async () => {
    expect(await clearFaults(async () => bytes('02 05 60 01 98'))).toBe('acked');
    expect(await clearFaults(async () => bytes('02 05 60 02 97'))).toBe('rejected');
    expect(await clearFaults(async () => null)).toBe('sent');
  });
  it('gema perintah sendiri tidak berawalan ECU', () => {
    const frames = new KlineFrameBuffer().push(bytes('72 05 60 03 26 02 05 60 01 98'));
    expect(frames.filter((f) => f[0] === 0x02)).toHaveLength(1);
  });
});

describe('pesan ESP32', () => {
  it('keluaran firmware (test/host_test.cpp) terbaca utuh', () => {
    const msg = parseDeviceMessage('{"rpm":0,"tpsVolt":0.08,"tpsDeg":0.0,"battery":12.4,"idle":false,"ect":-30,"ignitionDeg":0.0,"speedKmh":0,"dtcActive":["7-2","12-1"],"dtcHistory":[],"dtcRead":true}');
    expect(msg).toMatchObject({ type: 'frame', frame: { battery: 12.4, dtcActive: ['7-2', '12-1'], dtcRead: true } });
    expect(msg?.type === 'frame' && msg.frame.mapKpa).toBeUndefined();
  });
  it('membedakan status, balasan hapus, dan pesan rusak', () => {
    expect(parseDeviceMessage('{"status":"no_ecu"}')).toEqual({ type: 'status', ecuReady: false });
    expect(parseDeviceMessage('{"ack":"clear_dtc","result":"rejected"}')).toEqual({ type: 'clear', result: 'rejected' });
    expect(parseDeviceMessage('{"rpm":15')).toBeNull();
    expect(parseDeviceMessage('{"can_id":1,"len":8}')).toBeNull();
  });
  it('firmware lama yang tidak membaca kode tidak dianggap bersih', () => {
    const msg = parseDeviceMessage('{"rpm":1500,"tpsVolt":0.5,"battery":14,"dtcActive":[]}');
    expect(msg?.type === 'frame' && msg.frame.dtcRead).toBe(false);
  });
});

describe('nama kode', () => {
  it('sub-kode menentukan kode P', () => {
    expect(dtcName('8-1')).toBe('MIL 8-1 (P0122)');
    expect(dtcName('8-2')).toBe('MIL 8-2 (P0123)');
    expect(dtcInfo('8-1').title).toContain('TP');
    expect(dtcName('99-1')).toBe('MIL 99-1');
  });
});
