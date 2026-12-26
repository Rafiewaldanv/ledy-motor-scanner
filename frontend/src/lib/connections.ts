import type { SensorFrame } from '../types';
import {
  HONDA_FRAMES, KlineFrameBuffer, clearFaults, findLiveTable, parseDeviceMessage, parseLiveTable,
  readFaults, toHex, type ClearResult,
} from './kline';

export type Scenario = 'normal' | 'aki_lemah' | 'tps_dropout' | 'o2_lean' | 'mil_tps' | 'aki_drop_starter' | 'aki_pengisian_mati';
export const SCENARIOS: { id: Scenario; label: string }[] = [
  { id: 'normal', label: 'Normal idle panas' },
  { id: 'aki_lemah', label: 'Aki lemah' },
  { id: 'tps_dropout', label: 'TPS drop-out / brebet' },
  { id: 'o2_lean', label: 'O2 lean / fuel pump lemah' },
  { id: 'mil_tps', label: 'Kode MIL 8-1, TPS (P0122)' },
  { id: 'aki_drop_starter', label: 'Aki normal diam tapi drop saat starter' },
  { id: 'aki_pengisian_mati', label: 'Aki normal diam tapi pengisian mati' },
];

const jitter = (base: number, amp: number) => base + (Math.random() - 0.5) * 2 * amp;

export class Simulator {
  private timer: number | null = null;
  private tick = 0;
  sweep = false;
  cleared = false; // kode contoh sudah dihapus pengguna
  idleRpm = 1600; // disamakan dengan patokan idle motor terpilih
  constructor(private onFrame: (f: SensorFrame) => void, public scenario: Scenario = 'normal') {}
  start() {
    this.stop();
    this.timer = window.setInterval(() => this.onFrame(this.next()), 400);
    this.onFrame(this.next());
  }
  stop() { if (this.timer) window.clearInterval(this.timer); this.timer = null; }
  private batteryPhaseFrame(t: number): SensorFrame {
    // Siklus 14 detik: diam, starter, idle, pengisian sekitar 4000 rpm.
    const phase = t % 14;
    const dropStarter = this.scenario === 'aki_drop_starter';
    let rpm = 0; let battery = 12.6; let tpsDeg = 0;
    if (phase < 3) { rpm = 0; battery = jitter(12.6, 0.05); }
    else if (phase < 4.6) { rpm = 420; battery = jitter(dropStarter ? 8.9 : 10.8, 0.15); }
    else if (phase < 9) { rpm = jitter(this.idleRpm, 40); battery = jitter(dropStarter ? 13.9 : 12.45, 0.08); }
    else { rpm = jitter(4100, 120); battery = jitter(dropStarter ? 14.3 : 12.3, 0.08); tpsDeg = 28; }
    return {
      ts: Date.now(), rpm: Math.round(rpm), tpsVolt: Number((0.5 + (tpsDeg / 90) * 4).toFixed(2)),
      tpsDeg, ect: 88, mapKpa: rpm === 0 ? 101 : 34, battery: Number(battery.toFixed(2)),
      o2: 0.45, injectorMs: rpm === 0 ? 0 : 2.4, iat: 34,
      ignitionDeg: rpm === 0 ? 0 : 14, speedKmh: 0,
      iacvStatus: rpm > 0 && rpm < 2200 ? 'Aktif' : 'Menunggu',
      idle: rpm > 900 && rpm < 2200 && tpsDeg <= 2, dtcActive: [], dtcHistory: [],
    };
  }

  private next(): SensorFrame {
    this.tick++;
    if (this.scenario === 'aki_drop_starter' || this.scenario === 'aki_pengisian_mati') {
      return this.batteryPhaseFrame(this.tick * 0.4);
    }
    const t = this.tick;
    let rpm = jitter(this.idleRpm, 45); let tpsVolt = jitter(0.5, 0.015); let tpsDeg = jitter(1, 0.6);
    let ect = jitter(92, 1.2); let mapKpa = jitter(34, 1.5); let battery = jitter(14.15, 0.08);
    let o2 = 0.45 + Math.sin(t / 2.2) * 0.32; let injectorMs = jitter(2.4, 0.12);
    let dtcActive: string[] = [];
    // Skenario normal tidak boleh punya riwayat DTC palsu. Riwayat hanya
    // muncul pada skenario error atau aki, sesuai kode aktifnya.
    let dtcHistory: string[] = [];
    if (this.sweep) {
      const phase = (t % 50) / 50;
      tpsDeg = phase * 90;
      tpsVolt = 0.5 + phase * 4.0;
      rpm = this.idleRpm + phase * 4200;
      mapKpa = 34 + phase * 55;
      injectorMs = 2.4 + phase * 3.4;
      if (this.scenario === 'tps_dropout' && phase > 0.14 && phase < 0.24 && t % 3 === 0) tpsVolt = 0.32;
    }
    switch (this.scenario) {
      case 'aki_lemah': battery = jitter(11.85, 0.1); rpm = jitter(this.idleRpm - 60, 60); break;
      case 'tps_dropout':
        if (!this.sweep) { tpsDeg = jitter(14, 3); tpsVolt = t % 7 === 0 ? 0.31 : jitter(1.15, 0.08); rpm = jitter(2400, 420); }
        break;
      case 'o2_lean': o2 = jitter(0.09, 0.03); injectorMs = jitter(3.15, 0.15); dtcActive = ['21-1']; dtcHistory = ['21-1']; break;
      case 'mil_tps': tpsVolt = jitter(0.18, 0.03); tpsDeg = 0; rpm = jitter(1750, 160); dtcActive = ['8-1']; dtcHistory = ['8-1']; break;
      default: break;
    }
    if (this.cleared) { dtcActive = []; dtcHistory = []; }
    return {
      ts: Date.now(), rpm: Math.round(rpm), tpsVolt: Number(tpsVolt.toFixed(3)),
      tpsDeg: Number(Math.max(0, tpsDeg).toFixed(1)), ect: Number(ect.toFixed(1)),
      mapKpa: Number(mapKpa.toFixed(1)), battery: Number(battery.toFixed(2)),
      o2: Number(Math.max(0.02, o2).toFixed(3)), injectorMs: Number(injectorMs.toFixed(2)),
      iat: Number(jitter(34, 0.8).toFixed(1)),
      ignitionDeg: Number((10 + Math.min(24, rpm / 320)).toFixed(1)),
      speedKmh: this.sweep ? Math.round((tpsDeg / 90) * 62) : 0,
      iacvStatus: rpm < 2200 ? 'Aktif' : 'Menunggu',
      idle: rpm < 2200 && tpsDeg < 5, dtcActive, dtcHistory,
    };
  }
}

// Keadaan jalur, terpisah dari ada tidaknya data: alat bisa tersambung
// sementara ECU belum menjawab (kontak OFF, soket longgar).
export type LinkState = 'linked' | 'no_ecu' | 'lost';
export interface LinkEvents {
  onFrame: (f: SensorFrame) => void;
  onLog: (s: string) => void;
  onLink: (state: LinkState) => void;
}
export interface ConnectionHandle {
  disconnect: () => void | Promise<void>;
  // 'acked' ECU menerima, 'rejected' ECU menolak, 'sent' tidak ada balasan.
  sendClearDtc: () => Promise<ClearResult>;
}

// Adapter BLE menuju ESP32. Service dan characteristic harus sama dengan firmware.
export const BLE_SERVICE = '12345678-1234-1234-1234-1234567890ab';
export const BLE_CHARACTERISTIC = '12345678-1234-1234-1234-1234567890ac';

// Penerima pesan JSON yang sama untuk BLE dan WebSocket.
function deviceChannel({ onFrame, onLog, onLink }: LinkEvents) {
  let waiter: ((r: ClearResult) => void) | null = null;
  return {
    receive(text: string) {
      onLog(`RX ${text.slice(0, 200)}`);
      const msg = parseDeviceMessage(text);
      if (!msg) onLog('Pesan tidak dikenali atau terpotong, dilewati.');
      else if (msg.type === 'frame') onFrame(msg.frame);
      else if (msg.type === 'status') onLink(msg.ecuReady ? 'linked' : 'no_ecu');
      else waiter?.(msg.result);
    },
    // Firmware menjawab {"ack":"clear_dtc"} setelah ECU selesai diproses.
    async clear(write: (json: string) => void | Promise<void>): Promise<ClearResult> {
      const answer = new Promise<ClearResult>((resolve) => {
        const timer = setTimeout(() => { waiter = null; resolve('sent'); }, 6000);
        waiter = (r) => { clearTimeout(timer); waiter = null; resolve(r); };
      });
      onLog('TX perintah hapus DTC ke ESP32.');
      await write(JSON.stringify({ cmd: 'clear_dtc' }));
      return answer;
    },
  };
}

export async function connectBle(events: LinkEvents): Promise<ConnectionHandle> {
  const nav = navigator as Navigator & { bluetooth?: any };
  if (!window.isSecureContext) {
    throw new Error('Bluetooth butuh alamat HTTPS. Buka aplikasi lewat https, bukan http, lalu coba lagi. Caranya ada di README bagian HTTPS.');
  }
  if (!nav.bluetooth) throw new Error('Browser ini tidak mendukung Bluetooth web. Pakai Chrome di Android atau laptop. iPhone belum bisa.');
  const device = await nav.bluetooth.requestDevice({ filters: [{ namePrefix: 'LEDY' }], optionalServices: [BLE_SERVICE] });
  const channel = deviceChannel(events);
  const onValue = (ev: Event) => channel.receive(new TextDecoder().decode((ev.target as any).value as DataView));
  let closed = false;
  let ch: any = null;
  const open = async () => {
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(BLE_SERVICE);
    ch = await service.getCharacteristic(BLE_CHARACTERISTIC);
    ch.addEventListener('characteristicvaluechanged', onValue);
    await ch.startNotifications();
    events.onLog(`BLE terhubung ke ${device.name ?? 'ESP32'}`);
    events.onLink('linked');
  };
  const onDrop = async () => {
    ch?.removeEventListener('characteristicvaluechanged', onValue);
    ch = null;
    if (closed) return;
    events.onLink('lost');
    for (let attempt = 1; !closed && !ch; attempt++) {
      const delay = Math.min(15000, 1000 * 2 ** (attempt - 1));
      events.onLog(`BLE putus. Mencoba lagi dalam ${delay / 1000} detik (percobaan ${attempt}).`);
      await sleep(delay);
      if (closed) return;
      try { await open(); } catch { /* dicoba lagi pada putaran berikutnya */ }
    }
  };
  await open();
  device.addEventListener('gattserverdisconnected', onDrop);
  return {
    disconnect: () => { closed = true; device.gatt?.disconnect(); },
    sendClearDtc: () => {
      if (!ch) throw new Error('Bluetooth sedang terputus, perintah hapus kode tidak terkirim.');
      return channel.clear((json) => ch.writeValue(new TextEncoder().encode(json)));
    },
  };
}

export function connectWebSocket(url: string, events: LinkEvents): ConnectionHandle {
  if (!/^wss?:\/\/.+/.test(url)) throw new Error('Alamat Wi-Fi alat harus diawali ws://, contoh ws://192.168.4.1:81/');
  if (window.location.protocol === 'https:' && url.startsWith('ws://')) {
    throw new Error('Halaman HTTPS tidak boleh membuka ws://. Untuk mode Wi-Fi, buka aplikasi lewat alamat http, atau pakai Bluetooth.');
  }
  const channel = deviceChannel(events);
  let closed = false;
  let attempt = 0;
  let ws: WebSocket | null = null;
  let timer: number | null = null;
  const connect = () => {
    ws = new WebSocket(url);
    ws.onopen = () => { attempt = 0; events.onLog(`WebSocket terhubung ke ${url}`); events.onLink('linked'); };
    ws.onmessage = (ev) => channel.receive(String(ev.data));
    ws.onclose = () => {
      if (closed) return;
      attempt++;
      events.onLink('lost');
      const delay = Math.min(15000, 500 * 2 ** attempt);
      events.onLog(`WebSocket putus. Mencoba lagi dalam ${delay / 1000} detik (percobaan ${attempt}).`);
      timer = window.setTimeout(connect, delay);
    };
  };
  connect();
  return {
    disconnect: () => { closed = true; if (timer) window.clearTimeout(timer); ws?.close(); },
    sendClearDtc: async () => {
      if (ws?.readyState !== WebSocket.OPEN) throw new Error('Wi-Fi alat belum tersambung, perintah hapus kode tidak terkirim.');
      return channel.clear((json) => ws!.send(json));
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Adapter USB Serial untuk laptop Chrome atau Edge.
// Urutan Honda: TX low 70 ms, high 130 ms, wake-up, init, cari tabel data yang
// dimiliki ECU, lalu baca terus. Jeda di bawah 2 detik supaya ECU tidak tidur.
export async function connectUsbSerial(events: LinkEvents): Promise<ConnectionHandle> {
  const { onFrame, onLog, onLink } = events;
  const nav = navigator as Navigator & { serial?: any };
  if (!nav.serial) {
    throw new Error('USB Serial hanya ada di Chrome atau Edge laptop. Di HP Android pakai Bluetooth atau Wi-Fi ESP32.');
  }
  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 10400, dataBits: 8, stopBits: 1, parity: 'none' });
  const writer = port.writable.getWriter();
  const reader = port.readable.getReader();
  let stopped = false;
  const buffer = new KlineFrameBuffer();
  type Waiter = { cmd: number; resolve: (frame: number[]) => void };
  let waiter = null as Waiter | null;

  const readLoop = (async () => {
    while (!stopped) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      onLog(`RX ${toHex(value)}`);
      for (const frame of buffer.push(value)) {
        // K-Line satu kabel: perintah sendiri ikut terbaca (awalan 72/FE).
        // Hanya awalan 02 dan 0E yang berasal dari ECU.
        const w = waiter;
        if ((frame[0] === 0x02 || frame[0] === 0x0e) && w && frame[2] === w.cmd) w.resolve(frame);
      }
    }
  })().catch(() => undefined).then(() => { if (!stopped) { stopped = true; onLink('lost'); } });

  // Satu perintah pada satu waktu, supaya hapus DTC tidak bertabrakan dengan polling.
  let queue: Promise<unknown> = Promise.resolve();
  const send = (request: Uint8Array | number[], timeoutMs = 300): Promise<number[] | null> => {
    const run = async () => {
      if (stopped) return null;
      buffer.clear();
      const answer = new Promise<number[] | null>((resolve) => {
        const timer = setTimeout(() => { waiter = null; resolve(null); }, timeoutMs);
        waiter = { cmd: request[2], resolve: (f) => { clearTimeout(timer); waiter = null; resolve(f); } };
      });
      onLog(`TX ${toHex(request)}`);
      await writer.write(new Uint8Array(request));
      return answer;
    };
    const next = queue.then(run, run);
    queue = next.catch(() => null);
    return next;
  };

  const wake = async () => {
    await port.setSignals({ break: true });
    await sleep(70);
    await port.setSignals({ break: false });
    await sleep(130);
    await send(HONDA_FRAMES.wakeup);
    return (await send(HONDA_FRAMES.init)) !== null;
  };

  let rereadFaults = false;
  const pollLoop = (async () => {
    let table: number | null = null;
    let misses = 0;
    let faultsAt = 0;
    let faults: Pick<SensorFrame, 'dtcActive' | 'dtcHistory' | 'dtcRead'> = { dtcActive: [], dtcHistory: [], dtcRead: false };
    while (!stopped) {
      if (table === null) {
        table = (await wake()) ? await findLiveTable(send) : null;
        if (table === null) { onLink('no_ecu'); await sleep(1000); continue; }
        onLog(`ECU menjawab, data mesin di tabel ${table.toString(16)}.`);
        onLink('linked');
        faultsAt = 0;
      }
      if (rereadFaults || Date.now() - faultsAt > 5000) {
        rereadFaults = false;
        const current = await readFaults(send, 'current');
        const stored = await readFaults(send, 'stored');
        if (current && stored) faults = { dtcActive: current, dtcHistory: stored, dtcRead: true };
        faultsAt = Date.now();
      }
      const reply = await send(HONDA_FRAMES.tableRequest(table));
      const frame = reply && parseLiveTable(table, reply.slice(4, -1));
      if (frame) {
        misses = 0;
        const o2 = await send(HONDA_FRAMES.tableRequest(0x20));
        if (o2 && o2.length >= 8) frame.o2 = Number(((o2[4] * 5) / 256).toFixed(2));
        onFrame({ ...frame, ...faults });
      } else if (++misses >= 3) table = null;
      await sleep(200);
    }
  })().catch((err) => { onLog(`Jalur USB berhenti: ${String(err)}`); if (!stopped) onLink('lost'); });

  return {
    sendClearDtc: async () => {
      const result = await clearFaults(send);
      rereadFaults = true;
      return result;
    },
    disconnect: async () => {
      stopped = true;
      try { await reader.cancel(); } catch { /* port sudah lepas */ }
      await Promise.all([readLoop, pollLoop]);
      try { writer.releaseLock(); reader.releaseLock(); await port.close(); } catch { /* port sudah lepas */ }
    },
  };
}
