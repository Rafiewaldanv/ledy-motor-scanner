import { useState } from 'react';
import { ChevronDown, CircleHelp, Moon, MoreVertical, Smartphone, Volume2 } from 'lucide-react';
import type { AppCtx } from './ctx';
import Modal from './Modal';
import { BrandMark, btnGhost, fmtKm, toneBg, type Tone } from './shared';
import { conditionLabel } from '../lib/labels';

function Toggle({ icon: Icon, label, hint, on, onChange }: {
  icon: typeof Moon; label: string; hint: string; on: boolean; onChange: () => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onChange}
      className="flex min-h-14 w-full items-center gap-3 border-b border-line py-2 text-left">
      <Icon size={20} className="shrink-0 text-sub" aria-hidden />
      <span className="flex-1">
        <span className="block text-base">{label}</span>
        <span className="block text-sm text-sub">{hint}</span>
      </span>
      <span aria-hidden className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${on ? 'bg-action' : 'bg-control'}`}>
        <span className={`h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

export default function Header({ ctx }: { ctx: AppCtx }) {
  const [menu, setMenu] = useState(false);
  const link: { tone: Tone; label: string } = ctx.simulator
    ? { tone: 'waspada', label: 'Simulator' }
    : ctx.streaming ? { tone: 'pasti', label: 'Tersambung' }
      : ctx.ecuStatus === 'Initializing' ? { tone: 'waspada', label: 'Menunggu' }
        : { tone: 'bahaya', label: 'Terputus' };

  return (
    <>
    <header className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="mx-auto flex h-[60px] max-w-[1400px] items-center gap-2 pl-3 pr-1 lg:px-6">
        <BrandMark size={34} />
        <span className="hidden pr-4 font-semibold lg:inline">LEDY MOTOR</span>
        <button type="button" onClick={ctx.openSetup} aria-label={`Motor yang diperiksa: ${ctx.profile.brand} ${ctx.profile.model}. Ganti motor atau kondisi`}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 text-left hover:bg-elevated lg:max-w-md">
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold leading-tight">{ctx.profile.model}</span>
            <span className="block truncate text-[13px] text-sub">{conditionLabel(ctx.condition)}, {fmtKm(ctx.km)}</span>
          </span>
          <ChevronDown size={18} className="shrink-0 text-sub" aria-hidden />
        </button>
        <button type="button" onClick={() => ctx.setTab('alat')} aria-label={`Status alat: ${link.label}. Buka koneksi`}
          className="ml-auto flex min-h-12 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium hover:bg-elevated">
          <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${toneBg[link.tone]} ${ctx.streaming && !ctx.simulator ? 'live-dot' : ''}`} />
          {link.label}
        </button>
        <button type="button" onClick={() => setMenu(true)} aria-label="Pengaturan tampilan dan bantuan"
          className="flex h-12 w-11 shrink-0 items-center justify-center rounded-md text-sub hover:bg-elevated">
          <MoreVertical size={20} aria-hidden />
        </button>
      </div>
    </header>

      {(ctx.simulator || ctx.linkNote) && (
        <div className="border-b border-line bg-elevated">
          <div className="mx-auto flex min-h-12 max-w-[1400px] items-center gap-3 px-4 lg:px-6" role="status">
            <p className="min-w-0 flex-1 py-1.5 text-sm">
              {ctx.simulator ? 'Angka contoh, bukan motor asli' : ctx.linkNote}
            </p>
            {ctx.tab !== 'alat' && (
              <button type="button" onClick={() => ctx.setTab('alat')}
                className="min-h-12 shrink-0 text-sm font-medium text-brandText">
                {ctx.simulator ? 'Hubungkan alat' : 'Cek koneksi'}
              </button>
            )}
          </div>
        </div>
      )}

      <Modal open={menu} title="Pengaturan" onClose={() => setMenu(false)}>
        <Toggle icon={Moon} label="Tema gelap" hint="Lebih nyaman di ruang redup" on={ctx.dark} onChange={ctx.toggleTheme} />
        <Toggle icon={Volume2} label="Bunyi dan getar" hint="Tanda saat tahap tes berganti atau data janggal" on={!ctx.audioMuted} onChange={ctx.toggleAudio} />
        <Toggle icon={Smartphone} label="Jaga layar menyala" hint="Layar tidak mati selama pemeriksaan" on={ctx.wakeOn} onChange={ctx.toggleWakeLock} />
        <button type="button" className={`${btnGhost} mt-4 w-full`}
          onClick={() => { setMenu(false); ctx.setTab('alat'); }}>
          <CircleHelp size={18} aria-hidden />Bantuan dan panduan
        </button>
      </Modal>
    </>
  );
}
