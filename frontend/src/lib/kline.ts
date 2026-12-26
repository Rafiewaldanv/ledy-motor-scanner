import type { SensorFrame } from '../types';

// Protokol Honda PGM-FI K-Line (Keihin), baud 10400 bps.
// Frame: [alamat?] [panjang] [data...] [checksum]
// Checksum = 0x100 - (jumlah semua byte sebelumnya & 0xFF), diambil byte rendahnya.

export function klineChecksum(bytes: number[]): number {
  const sum = bytes.reduce((a, b) => a + (b & 0xff), 0) & 0xff;
  return (0x100 - sum) & 0xff;
}

export function buildFrame(bytesWithoutChecksum: number[]): Uint8Array {
  return new Uint8Array([...bytesWithoutChecksum, klineChecksum(bytesWithoutChecksum)]);
}

export const HONDA_FRAMES = {
  wakeup: [0xfe, 0x04, 0x72, 0x8c],
  wakeupReply: [0x0e, 0x04, 0x72, 0x7c],
  init: [0x72, 0x05, 0x00, 0xf0, 0x99],
  initReply: [0x02, 0x04, 0x00, 0xfa],
  ecmIdRequest: buildFrame([0x72, 0x05, 0x71, 0x00]),
  tableRequest: (table: number) => buildFrame([0x72, 0x05, 0x71, table]),
  clearDtcRequest: buildFrame([0x72, 0x05, 0x60, 0x03]),
};

export const toHex = (bytes: Iterable<number>) =>
  [...bytes].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');

export function verifyFrame(bytes: number[]): boolean {
  if (bytes.length < 2) return false;
  return klineChecksum(bytes.slice(0, -1)) === bytes[bytes.length - 1];
}

// Tabel data mesin Honda. Tidak semua ECU memakai tabel yang sama, dan ECU
// menjawab tabel yang tidak dimilikinya dengan frame kosong (panjang 5):
//   0x17  skutik ECU Shindengen 30400-Kxx (BeAT K25/K81, Vario K59/K60, dst)
//   0x11  ECU Keihin/Shindengen lain (PCX, ADV, CBR, Winner/Supra GTR, dst)
//   0x10  ECU lama, 17 byte, atau ECU kecil 14 byte (Wave, Supra, dst)
// Posisi byte dirujuk ke github.com/brstic/honda-diag (MIT) dan rekaman ECU di
// github.com/AutotronicCommunity/Honda_Keihin_KLine_Protocol. Tetap cocokkan
// dengan multimeter atau scanner lain di motor pertama tiap model.
export const LIVE_TABLES = [0x17, 0x11, 0x10] as const;

const round = (v: number, d: number) => Number(v.toFixed(d));
const volt = (b: number) => round((b * 5) / 256, 2);
const word = (d: number[], i: number) => d[i] * 256 + d[i + 1];
const NOT_FITTED = 0xff; // ECU mengirim FF untuk sensor yang tidak terpasang

export function parseLiveTable(table: number, d: number[]): SensorFrame | null {
  const small = table === 0x10 && d.length >= 14 && d.length < 17;
  if (table === 0x17 ? d.length < 16 : !small && d.length < 17) return null;
  const rpm = word(d, 0);
  const pct = Math.min(100, d[3] / 1.6);
  const temp = (b: number) => (b === NOT_FITTED ? undefined : b - 40);
  const frame: SensorFrame = {
    ts: Date.now(), rpm, tpsVolt: volt(d[2]), tpsDeg: round(pct * 0.9, 1),
    ect: temp(d[5]), iat: temp(d[7]), battery: 0,
    idle: rpm > 300 && rpm < 2200, dtcActive: [], dtcHistory: [],
  };
  const ignition = (b: number) => round(b / 2 - 64, 1);
  if (table === 0x17) {
    // Tabel 0x17 tidak punya MAP, dan skala durasi injektornya belum diketahui,
    // jadi keduanya dibiarkan kosong, bukan diisi angka tebakan.
    frame.ect = frame.ect ?? temp(d[9]);
    frame.battery = round(d[10] / 10, 1);
    frame.ignitionDeg = ignition(d[13]);
    frame.speedKmh = d[15];
  } else {
    frame.mapKpa = d[9] === NOT_FITTED ? undefined : d[9];
    const at = small ? 10 : 12;
    frame.battery = round(d[at] / 10, 1);
    if (!small) frame.speedKmh = d[13];
    const inj = small ? 11 : 14;
    frame.injectorMs = round((word(d, inj) * 4) / 1000, 2);
    // ECU kecil tertentu menyimpan pengapian dengan offset lain, jadi tidak ditampilkan.
    if (!small) frame.ignitionDeg = ignition(d[16]);
  }
  return frame;
}

// Satu halaman kode kerusakan: 02 0C 73|74 PP lanjut m1 s1 m2 s2 m3 s3 cs.
// Hasil berbentuk nomor kedipan dan sub-kode, misalnya 8-1 (TPS tegangan rendah).
export function parseFaultPage(reply: number[]): { codes: string[]; more: boolean } {
  const codes: string[] = [];
  for (const i of [5, 7, 9]) {
    if (i + 1 < reply.length - 1 && (reply[i] || reply[i + 1])) codes.push(`${reply[i]}-${reply[i + 1]}`);
  }
  return { codes, more: Boolean(reply[4]) };
}

// Kirim satu request, tunggu balasan ECU yang cocok, atau null bila tidak dijawab.
export type Transact = (request: Uint8Array, timeoutMs?: number) => Promise<number[] | null>;

export async function findLiveTable(send: Transact): Promise<number | null> {
  for (const table of LIVE_TABLES) {
    const reply = await send(HONDA_FRAMES.tableRequest(table));
    if (reply && parseLiveTable(table, reply.slice(4, -1))) return table;
  }
  return null;
}

/** null berarti ECU tidak menjawab, berbeda dari daftar kosong yang berarti bersih. */
export async function readFaults(send: Transact, kind: 'current' | 'stored'): Promise<string[] | null> {
  const cmd = kind === 'current' ? 0x74 : 0x73;
  const out: string[] = [];
  for (let page = 1; page <= 15; page++) {
    const reply = await send(buildFrame([0x72, 0x05, cmd, page]));
    if (!reply || reply.length < 12) return null;
    const { codes, more } = parseFaultPage(reply);
    out.push(...codes);
    if (!more) return out;
  }
  return out;
}

export type ClearResult = 'acked' | 'rejected' | 'sent';
// ECU menjawab status 1 (mulai), lalu perintah diulang sekali untuk menyelesaikan.
export async function clearFaults(send: Transact): Promise<ClearResult> {
  const first = await send(HONDA_FRAMES.clearDtcRequest, 1000);
  if (!first) return 'sent';
  if (first[3] !== 1) return 'rejected';
  await new Promise((r) => setTimeout(r, 400));
  await send(HONDA_FRAMES.clearDtcRequest, 1000);
  return 'acked';
}

// Pesan JSON dari ESP32 lewat BLE Notify atau WebSocket. Field yang tidak ada
// tetap undefined supaya tidak tampil sebagai angka nol palsu.
export type DeviceMessage =
  | { type: 'frame'; frame: SensorFrame }
  | { type: 'status'; ecuReady: boolean }
  | { type: 'clear'; result: ClearResult };

export function parseDeviceMessage(text: string): DeviceMessage | null {
  let d: Record<string, unknown>;
  try { d = JSON.parse(text) as Record<string, unknown>; } catch { return null; }
  if (!d || typeof d !== 'object') return null;
  if (d.ack === 'clear_dtc') {
    const result = d.result as ClearResult;
    return { type: 'clear', result: ['acked', 'rejected'].includes(result) ? result : 'sent' };
  }
  if (d.status !== undefined) return { type: 'status', ecuReady: d.status !== 'no_ecu' };
  const num = (...keys: string[]) => {
    const raw = keys.map((k) => d[k]).find((v) => v !== undefined && v !== null);
    const v = raw === undefined ? NaN : Number(raw);
    return Number.isFinite(v) ? v : undefined;
  };
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const rpm = num('rpm'); const battery = num('battery', 'battery_v'); const tpsVolt = num('tpsVolt', 'tps_v');
  if (rpm === undefined || battery === undefined || tpsVolt === undefined) return null;
  const iacv = d.iacvStatus ?? d.iacv_status;
  return {
    type: 'frame',
    frame: {
      ts: Date.now(), rpm, battery, tpsVolt,
      tpsDeg: num('tpsDeg', 'tps_deg') ?? Math.max(0, Math.min(90, ((tpsVolt - 0.5) / 4) * 90)),
      ect: num('ect', 'ect_c'), iat: num('iat', 'iat_c'), mapKpa: num('mapKpa', 'map_kpa'),
      o2: num('o2', 'o2_v'), injectorMs: num('injectorMs', 'injector_ms'),
      ignitionDeg: num('ignitionDeg', 'ignition_advance_deg'),
      speedKmh: num('speedKmh', 'vehicle_speed_kmh'),
      iacvStatus: typeof iacv === 'string' ? iacv : undefined,
      idle: Boolean(d.idle ?? (rpm > 300 && rpm < 2200)),
      dtcActive: list(d.dtcActive), dtcHistory: list(d.dtcHistory), dtcRead: d.dtcRead === true,
    },
  };
}

// Buffer frame K-Line dengan pemulihan partial frame dan bad checksum.
// Byte yang tidak membentuk frame valid dibuang satu per satu sampai
// ketemu awal frame berikutnya, jadi satu frame rusak tidak mengunci aliran.
export class KlineFrameBuffer {
  private buffer: number[] = [];
  droppedBytes = 0;
  badFrames = 0;
  clear() { this.buffer = []; }
  push(chunk: Iterable<number>): number[][] {
    this.buffer.push(...chunk);
    const frames: number[][] = [];
    while (this.buffer.length >= 3) {
      const len = this.buffer[1];
      if (len < 3 || len > 64) {
        this.buffer.shift(); this.droppedBytes++;
        continue;
      }
      if (this.buffer.length < len) break; // partial frame, tunggu sisanya
      const candidate = this.buffer.slice(0, len);
      if (verifyFrame(candidate)) {
        frames.push(candidate);
        this.buffer.splice(0, len);
      } else {
        this.badFrames++;
        this.buffer.shift(); this.droppedBytes++;
      }
    }
    return frames;
  }
}

// Membuang pantulan byte perintah sendiri (echo K-Line satu kabel)
// sebelum validasi panjang frame dan checksum.
export function stripEcho(txFrame: number[], rxBuffer: number[]): number[] {
  if (!txFrame.length || rxBuffer.length < txFrame.length) return [...rxBuffer];
  for (let i = 0; i < txFrame.length; i++) {
    if (rxBuffer[i] !== txFrame[i]) return [...rxBuffer];
  }
  return rxBuffer.slice(txFrame.length);
}
