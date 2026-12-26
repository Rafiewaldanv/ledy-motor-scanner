export interface DtcInfo {
  code: string;
  mil: string;
  obd: string;
  title: string;
  meaning: string;
  symptom: string;
  check: string;
  models?: string;
}

const blink = (n: number) => {
  const long = Math.floor(n / 10); const short = n % 10;
  if (long === 0) return `${short} kedipan pendek`;
  return `${long} panjang + ${short} pendek`;
};

// Kamus lokal Honda PGM-FI. Kode utama adalah nomor kedipan MIL resmi,
// kolom obd adalah padanan P0xxx untuk motor Euro 5 / CAN Bus.
// Struktur yang sama menampung kode OBD2 murni tanpa ubah skema database.
export const DTC_DICTIONARY: DtcInfo[] = [
  { code: '1', mil: blink(1), obd: 'P0107/P0108', title: 'MAP sensor', meaning: 'Sinyal tekanan manifold di luar rentang, rendah atau tinggi.', symptom: 'Idle kasar, brebet, boros.', check: 'Cek soket MAP, kabel 5V, ground, dan kebocoran intake.' },
  { code: '7', mil: blink(7), obd: 'P0117/P0118', title: 'EOT/ECT sensor suhu mesin', meaning: 'Sensor suhu oli atau air radiator putus, korslet, atau soket longgar.', symptom: 'Susah starter dingin, idle berubah, kipas cepat menyala.', check: 'Ukur resistansi sensor suhu, cek kontinuitas kabel ke ECM.' },
  { code: '8', mil: blink(8), obd: 'P0122/P0123', title: 'TP/TPS sensor bukaan gas', meaning: 'Sinyal TPS di bawah atau di atas batas, sering karena jalur karbon aus.', symptom: 'Brebet gas awal, nyendat, MIL nyala.', check: 'TPS sweep test, ukur 5V, ground, sinyal 0,4 sampai 4,5V.' },
  { code: '9', mil: blink(9), obd: 'P0112/P0113', title: 'IAT sensor suhu udara masuk', meaning: 'Sensor suhu udara intake di luar rentang.', symptom: 'Akselerasi kurang enak, campuran tidak tepat.', check: 'Ukur resistansi IAT dan cek soket di boks filter.' },
  { code: '11', mil: blink(11), obd: 'P0500', title: 'VS sensor kecepatan', meaning: 'Sinyal kecepatan kendaraan tidak masuk ke ECM.', symptom: 'Speedometer atau idle stop terganggu, mesin umumnya normal.', check: 'Cek sensor kecepatan, ring pulser, dan kabelnya.' },
  { code: '12', mil: blink(12), obd: 'P0201', title: 'Injektor', meaning: 'Rangkaian injektor tidak bekerja sesuai perintah ECM.', symptom: 'Mesin tidak hidup, fuel pump dan koil ikut mati.', check: 'Ukur resistansi injektor, tegangan soket, dan sekring.' },
  { code: '21', mil: blink(21), obd: 'P0131/P0132', title: 'Sensor O2', meaning: 'Sinyal oksigen menempel rendah (lean) atau tinggi (rich).', symptom: 'Ngempos, boros, busi hitam atau putih.', check: 'Ukur sinyal O2 idle panas, cek tekanan fuel pump dan kebocoran knalpot.' },
  { code: '29', mil: blink(29), obd: 'P0505', title: 'IACV katup udara langsam', meaning: 'Rangkaian idle air control valve bermasalah.', symptom: 'Idle naik turun atau mati saat lepas gas.', check: 'Bersihkan IACV dan jalur udaranya, cek soket dan resistansi kumparan.' },
  { code: '33', mil: blink(33), obd: 'P0601', title: 'ECM', meaning: 'Kerusakan internal atau memori ECM.', symptom: 'Mesin tidak hidup atau perilaku acak.', check: 'Pastikan suplai dan ground ECM sehat dulu sebelum vonis ECM.' },
  { code: '52', mil: blink(52), obd: 'P0335', title: 'CKP sensor kruk as', meaning: 'Sinyal putaran kruk as hilang atau lemah.', symptom: 'Tidak ada api, mesin tidak hidup.', check: 'Cek soket CKP, celah sensor, dan kabel spul.' },
  { code: '54', mil: blink(54), obd: 'P1693', title: 'BAS sensor kemiringan', meaning: 'Motor terdeteksi miring atau sensor bank angle bermasalah.', symptom: 'Mesin mati setelah jatuh, tidak mau hidup.', check: 'Tegakkan motor, siklus kontak, cek posisi dan soket sensor.' },
  { code: '67', mil: blink(67), obd: '-', title: 'Front wheel speed sensor', meaning: 'Sensor kecepatan roda depan bermasalah.', symptom: 'ABS atau HSTC terganggu.', check: 'Cek sensor roda depan, ring ABS, dan celahnya.', models: 'Khusus model seperti PCX 160' },
  { code: '86', mil: blink(86), obd: '-', title: 'Speedometer / komunikasi meter', meaning: 'Komunikasi panel meter dengan ECM terganggu.', symptom: 'Panel meter error atau data tidak tampil.', check: 'Cek soket panel, kabel komunikasi, dan suplai tegangan.', models: 'Khusus model seperti PCX 160' },
  { code: '91', mil: blink(91), obd: '-', title: 'Coil ignition primary circuit', meaning: 'Rangkaian primer koil pengapian bermasalah.', symptom: 'Pincang, brebet beban berat, mati saat panas.', check: 'Ukur resistansi primer koil, cek kabel busi dan ground.', models: 'Khusus model seperti PCX 150/160 dan ADV 150' },
  // Slot OBD2 murni untuk Euro 5 / CAN Bus, skema sama.
  { code: 'P0107', mil: blink(1), obd: 'P0107', title: 'MAP tegangan rendah', meaning: 'Padanan OBD2 dari kode MIL 1.', symptom: 'Lihat kode MIL 1.', check: 'Lihat kode MIL 1.' },
  { code: 'P0112', mil: blink(9), obd: 'P0112', title: 'IAT tegangan rendah', meaning: 'Padanan OBD2 dari kode MIL 9.', symptom: 'Lihat kode MIL 9.', check: 'Lihat kode MIL 9.' },
  { code: 'P0122', mil: blink(8), obd: 'P0122', title: 'TPS tegangan rendah', meaning: 'Padanan OBD2 dari kode MIL 8.', symptom: 'Lihat kode MIL 8.', check: 'Lihat kode MIL 8.' },
  { code: 'P0131', mil: blink(21), obd: 'P0131', title: 'O2 tegangan rendah', meaning: 'Padanan OBD2 dari kode MIL 21.', symptom: 'Lihat kode MIL 21.', check: 'Lihat kode MIL 21.' },
  { code: 'P0201', mil: blink(12), obd: 'P0201', title: 'Rangkaian injektor', meaning: 'Padanan OBD2 dari kode MIL 12.', symptom: 'Lihat kode MIL 12.', check: 'Lihat kode MIL 12.' },
  { code: 'P0335', mil: blink(52), obd: 'P0335', title: 'CKP tidak terbaca', meaning: 'Padanan OBD2 dari kode MIL 52.', symptom: 'Lihat kode MIL 52.', check: 'Lihat kode MIL 52.' },
  { code: 'P0500', mil: blink(11), obd: 'P0500', title: 'Sensor kecepatan', meaning: 'Padanan OBD2 dari kode MIL 11.', symptom: 'Lihat kode MIL 11.', check: 'Lihat kode MIL 11.' },
  { code: 'P0562', mil: '-', obd: 'P0562', title: 'Tegangan sistem rendah', meaning: 'Suplai listrik ECM di bawah batas.', symptom: 'Starter berat, MIL nyala, ECM reset sendiri.', check: 'Ukur aki, kiprok, sekring utama, dan massa.' },
  { code: 'P0563', mil: '-', obd: 'P0563', title: 'Tegangan sistem tinggi', meaning: 'Pengisian berlebih.', symptom: 'Lampu sering putus, aki panas.', check: 'Ukur tegangan idle dan 5000 rpm, cek kiprok.' },
];

// Kode dari ECU berbentuk nomor kedipan dan sub-kode, misalnya 8-1. Sub-kode 1
// umumnya tegangan rendah dan 2 tegangan tinggi, sejalan dengan urutan kolom obd.
const splitSub = (code: string) => /^(\d+)-(\d+)$/.exec(code);

export const dtcInfo = (code: string): DtcInfo => {
  const sub = splitSub(code);
  if (sub) {
    const base = DTC_DICTIONARY.find((d) => d.code === sub[1]);
    const pair = base?.obd.split('/') ?? [];
    if (base) return { ...base, obd: pair[Number(sub[2]) - 1] ?? base.obd };
  }
  const direct = DTC_DICTIONARY.find((d) => d.code === code);
  const milEntry = direct && code.startsWith('P')
    ? DTC_DICTIONARY.find((d) => !d.code.startsWith('P') && d.obd.split('/').includes(code))
    : undefined;
  if (milEntry) return { ...milEntry, obd: code };
  return direct ?? DTC_DICTIONARY.find((d) => d.obd.split('/').includes(code)) ?? {
    code: sub?.[1] ?? code, mil: sub ? blink(Number(sub[1])) : '-', obd: code.startsWith('P') ? code : '-',
    title: 'Kode belum ada di kamus',
    meaning: 'Kode terbaca dari ECU tetapi belum terdaftar di kamus aplikasi.',
    symptom: '-', check: 'Catat kodenya, lalu cocokkan dengan buku panduan model ini.',
  };
};

/** Tulisan kode untuk mekanik: "MIL 8-1 (P0122)" atau "P0562". */
export const dtcName = (code: string): string => {
  if (code.startsWith('P')) return code;
  const { obd } = dtcInfo(code);
  return obd !== '-' ? `MIL ${code} (${obd})` : `MIL ${code}`;
};
