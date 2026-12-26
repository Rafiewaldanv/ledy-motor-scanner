import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cardCls, h2Cls } from './shared';

interface Props {
  title: string;
  subtitle?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

export default function CollapsibleSection({ title, subtitle, defaultOpen = false, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={cardCls}>
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="flex min-h-14 w-full items-center gap-3 rounded-card px-4 py-3 text-left">
          <span className="min-w-0 flex-1">
            <span className={`block ${h2Cls}`}>{title}</span>
            {subtitle && <span className="block text-sm font-normal text-sub">{subtitle}</span>}
          </span>
          <ChevronDown size={20} aria-hidden
            className={`shrink-0 text-sub transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
      </h2>
      {open && <div className="border-t border-line p-4">{children}</div>}
    </section>
  );
}
