import { Camera } from 'lucide-react';
import { shrinkPhoto } from '../lib/photo';
import { btnGhost } from './shared';

interface Props { value: string; onChange: (dataUrl: string) => void; say: (msg: string) => void; }

export default function PhotoField({ value, onChange, say }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className={`${btnGhost} cursor-pointer`}>
        <Camera size={18} aria-hidden />{value ? 'Ganti foto' : 'Tambah foto'}
        <input type="file" accept="image/*" className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) shrinkPhoto(file).then(onChange).catch(() => say('Foto tidak bisa dibaca. Pakai format JPG atau PNG.'));
          }} />
      </label>
      {value && (
        <>
          <img src={value} alt="Pratinjau foto" className="h-14 w-14 rounded-md border border-line object-cover" />
          <button type="button" className="min-h-12 px-2 text-sm font-medium text-bahaya" onClick={() => onChange('')}>Hapus foto</button>
        </>
      )}
    </div>
  );
}
