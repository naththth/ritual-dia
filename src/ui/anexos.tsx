// Fotos e prints nas conversas com as IAs: escolher, conferir, tirar e preparar para o envio.
import { useState } from 'react';
import { Camera, X } from 'lucide-react';
import { shrinkImage } from '../lib/image';
import { toast } from '../state/store';
import { usePhotoPicker } from './PhotoPicker';

export const MAX_ANEXOS = 4;
export interface Anexo { file: File; thumb: string }

const miniatura = async (file: File): Promise<Anexo> => { const s = await shrinkImage(file, 240); return { file, thumb: `data:${s.mime};base64,${s.data}` }; };

export function useAnexos(testId: string, disabled = false) {
  const [pics, setPics] = useState<Anexo[]>([]);
  const add = async (fs: ArrayLike<File>) => {
    const files = Array.from(fs);
    const r = await Promise.allSettled(files.slice(0, MAX_ANEXOS).map(miniatura));
    const ok = r.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
    if (ok.length < r.length) toast('Não consegui abrir uma das imagens. Envie em JPG ou PNG.', undefined, 'error');
    if (pics.length + files.length > MAX_ANEXOS) toast(`São até ${MAX_ANEXOS} imagens por mensagem.`);
    setPics((x) => [...x, ...ok].slice(0, MAX_ANEXOS));
  };
  const picker = usePhotoPicker({ multiple: true, testId, onFiles: (fs) => void add(Array.from(fs)) });
  return {
    pics, add,
    clear: () => setPics([]),
    strip: pics.length ? (
      <div className="composer-pics" data-testid="spec-pics">
        {pics.map((p, k) => (
          <span key={k} className="cp-pic"><img src={p.thumb} alt="" /><button aria-label="Tirar foto" onClick={() => setPics((x) => x.filter((_, j) => j !== k))}><X size={14} /></button></span>
        ))}
      </div>
    ) : null,
    button: <button className="composer-icon" aria-label="Mandar foto ou print" onClick={picker.open} disabled={disabled || pics.length >= MAX_ANEXOS} data-testid="spec-photo"><Camera size={20} /></button>,
    el: picker.el
  };
}
