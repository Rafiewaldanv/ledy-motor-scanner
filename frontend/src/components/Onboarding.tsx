import { useState } from 'react';
import Modal from './Modal';
import { btnGhost, btnPrimary } from './shared';

const KEY = 'ledy-onboarding-done';
const STEPS = [
  ['Pilih motor', 'Batas normal mengikuti model yang dipilih.'],
  ['Sambungkan alat', 'ESP32 lewat Bluetooth atau Wi-Fi, atau kabel USB di laptop.'],
  ['Rekam 5 detik', 'Kode kerusakan dan data sensor terbaca bersamaan.'],
  ['Analisa', 'AI memberi urutan pengecekan. Tanpa internet, bagian ini bisa dilewati.'],
  ['Cek fisik dan simpan', 'Catat penyebab aslinya supaya kasus serupa cepat ditemukan.'],
];

// Hanya tampil pertama kali.
export default function Onboarding({ onConnect }: { onConnect: () => void }) {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(KEY) !== '1'; } catch { return false; }
  });
  const done = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* penyimpanan tidak tersedia */ }
    setOpen(false);
  };
  return (
    <Modal open={open} title="Cara pakai LEDY MOTOR" onClose={done}>
      <ol className="mt-1 space-y-3">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden className="num flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tint text-[15px] font-bold text-brandText">{i + 1}</span>
            <span>
              <span className="block font-medium">{title}</span>
              <span className="block text-[15px] text-sub">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-6 grid gap-2">
        <button type="button" className={btnPrimary} onClick={done}>Coba dulu dengan data contoh</button>
        <button type="button" className={btnGhost} onClick={() => { done(); onConnect(); }}>Hubungkan alat sekarang</button>
      </div>
    </Modal>
  );
}
