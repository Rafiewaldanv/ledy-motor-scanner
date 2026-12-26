import { CHECKLIST_NON_ECU } from '../lib/engine';
import type { AppCtx } from './ctx';
import CollapsibleSection from './CollapsibleSection';
import { checkRowCls } from './shared';

export default function ChecklistPanel({ ctx }: { ctx: AppCtx }) {
  const { checklist, setChecklist } = ctx;
  return (
    <CollapsibleSection title="Cek fisik"
      subtitle={`${checklist.length} dari ${CHECKLIST_NON_ECU.length} selesai, bagian yang tidak terlihat scanner`}>
      <div className="grid gap-2 md:grid-cols-2">
        {CHECKLIST_NON_ECU.map((item) => (
          <label key={item} className={checkRowCls}>
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={checklist.includes(item)}
              onChange={(e) => setChecklist(e.target.checked ? [...checklist, item] : checklist.filter((c) => c !== item))} />
            {item}
          </label>
        ))}
      </div>
      <p className="mt-3 text-sm text-sub">Yang dicentang ikut tersimpan ke jurnal dan diberitahukan ke AI.</p>
    </CollapsibleSection>
  );
}
