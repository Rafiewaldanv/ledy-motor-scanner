import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

// Lembar dari bawah di HP, dialog tengah di layar lebar. Fokus terkunci di dalam,
// Escape dan ketuk latar menutup.
export default function Modal({ open, title, onClose, children }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Aplikasi render ulang tiap data sensor masuk. onClose disimpan di ref supaya
  // efek di bawah tidak ikut berjalan ulang dan merebut fokus dari kolom isian.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    box?.focus();
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !box) return;
      const items = Array.from(
        box.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]'),
      ).filter((el) => !el.hasAttribute('disabled'));
      const first = items[0]; const last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === box)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className="sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[20px] bg-surface px-4 pt-2 text-ink sm:rounded-card"
        style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
        <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-3 bg-surface px-4 py-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup"
            className="-mr-3 flex h-12 w-12 items-center justify-center rounded-md text-sub hover:bg-elevated">
            <X size={22} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
