import { CONDITIONS, PROFILES } from '../data/profiles';
import { SCENARIOS, type Scenario } from '../lib/connections';
import { conditionLabel } from '../lib/labels';
import type { Condition } from '../types';
import type { AppCtx } from './ctx';
import Modal from './Modal';
import { btnPrimary, btnQuiet, chipCls, inputCls, labelCls } from './shared';

// Satu tempat untuk memilih motor, kondisi mesin, dan odometer. Dibuka dari
// nama motor di kepala layar atau dari langkah pertama pemeriksaan.
export default function SetupSheet({ ctx, open, onClose }: { ctx: AppCtx; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="Motor yang diperiksa" onClose={onClose}>
      <fieldset className="mt-1">
        <legend className={labelCls}>Model</legend>
        <div className="grid gap-2">
          {PROFILES.map((p) => (
            <label key={p.id} className={`flex cursor-pointer items-center gap-3 py-2 ${chipCls(p.id === ctx.profileId)}`}>
              <input type="radio" name="profile" className="h-5 w-5" checked={p.id === ctx.profileId}
                onChange={() => ctx.setProfileId(p.id)} />
              <span>
                <span className="block">{p.brand} {p.model}</span>
                <span className="block text-sm font-normal text-sub">{p.year}</span>
              </span>
            </label>
          ))}
        </div>
        {ctx.recorded && (
          <p className="mt-2 text-sm text-waspada">Mengganti motor mengosongkan rekaman dan hasil analisa yang belum disimpan.</p>
        )}
        <button type="button" className={`${btnQuiet} -ml-4`} onClick={() => { onClose(); ctx.setTab('alat'); }}>
          Motor lain? Lihat daftar dukungan
        </button>
      </fieldset>

      <fieldset className="mt-2">
        <legend className={labelCls}>Kondisi mesin saat diperiksa</legend>
        <div className="grid grid-cols-2 gap-2">
          {CONDITIONS.map((c) => (
            <button key={c.id} type="button" aria-pressed={ctx.condition === c.id} className={chipCls(ctx.condition === c.id)}
              onClick={() => ctx.setCondition(c.id as Condition)}>
              {conditionLabel(c.id)}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-4">
        <label className={labelCls} htmlFor="km">Odometer (km)</label>
        <input id="km" inputMode="numeric" autoComplete="off" className={`${inputCls} num`} value={ctx.km || ''}
          placeholder="Contoh: 48210"
          onChange={(e) => ctx.setKm(Number(e.target.value.replace(/\D/g, '').slice(0, 7)))} />
      </div>

      {ctx.simulator && (
        <div className="mt-4">
          <label className={labelCls} htmlFor="scenario">Kondisi contoh di simulator</label>
          <select id="scenario" className={inputCls} value={ctx.scenario}
            onChange={(e) => ctx.setScenario(e.target.value as Scenario)}>
            {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      )}

      <button type="button" className={`${btnPrimary} mt-5 w-full`} onClick={ctx.confirmMotor}>Pakai motor ini</button>
    </Modal>
  );
}
