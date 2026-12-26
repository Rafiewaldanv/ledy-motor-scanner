import { X } from 'lucide-react';

interface Props { message: string; onClose: () => void; }

// Wadah live region selalu ada, supaya pembaca layar mengumumkan isi barunya.
export default function Toast({ message, onClose }: Props) {
  return (
    <div role="status" aria-live="polite"
      className="pointer-events-none fixed inset-x-4 z-50 flex justify-center lg:bottom-6"
      style={{ bottom: 'calc(76px + env(safe-area-inset-bottom))' }}>
      {message && (
        <div className="sheet pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-md bg-navy py-1 pl-4 pr-1 text-[15px] text-white shadow-lg dark:border dark:border-line">
          <p className="flex-1 py-2">{message}</p>
          <button type="button" onClick={onClose} aria-label="Tutup pesan"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-slate-200">
            <X size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
