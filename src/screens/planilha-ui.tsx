// Importar a planilha de análises do LinkedIn: lê, mostra o que casou e só grava depois do sim.
import { Acao } from '../ui/acao';
import { useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { shortLabel } from '../lib/dates';
import { casar, guardarPlanilha, lerPlanilha } from '../domain/planilha-linkedin';
import { toast } from '../state/store';
import type { Post } from '../db/types';

export function PlanilhaLinkedin({ posts }: { posts: Post[] }) {
  const ref = useRef<HTMLInputElement>(null);
  const [pares, setPares] = useState<ReturnType<typeof casar> | null>(null);
  const [novos, setNovos] = useState(false);
  const [busy, setBusy] = useState(false);
  const abrir = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { setPares(casar(await lerPlanilha(f), posts)); setNovos(false); } catch (e: any) { toast(e.message, undefined, 'error'); }
    finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  };
  const ligados = pares?.filter((p) => p.post) ?? [], soltos = pares?.filter((p) => !p.post) ?? [];
  const n = (v?: number) => v?.toLocaleString('pt-BR');
  const total = ligados.length + (novos ? soltos.length : 0);
  return (
    <section className="block b-paper lv" style={{ marginTop: 12 }} data-testid="planilha">
      <h2>Trazer números da planilha</h2>
      <p className="small muted" style={{ margin: '0 0 10px' }}>No computador, abra a análise dos seus posts no LinkedIn e toque em Exportar. Depois escolha o arquivo aqui.</p>
      <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => ref.current?.click()}><FileSpreadsheet size={16} />{busy ? 'Lendo…' : 'Escolher planilha'}</button>
      <input ref={ref} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => void abrir(e.target.files?.[0])} data-testid="planilha-arquivo" />
      {pares && <div data-testid="planilha-previa" style={{ marginTop: 14 }}>
        {ligados.length > 0 && <><b>{ligados.length === 1 ? '1 post encontrado no app' : `${ligados.length} posts encontrados no app`}</b>
          <ul>{ligados.map(({ linha: l, post }) => <li key={l.url}>{post!.title}: {[l.impressoes != null && `${n(l.impressoes)} impressões`, l.engajamentos != null && `${n(l.engajamentos)} interações`].filter(Boolean).join(', ')}</li>)}</ul></>}
        {soltos.length > 0 && <button type="button" className={`lv-item ${novos ? 'on2' : ''}`} role="checkbox" aria-checked={novos} onClick={() => setNovos(!novos)}><span className={`lv-box ${novos ? 'cheia' : ''}`} /><span className="grow">Criar também {soltos.length === 1 ? 'o post que não está' : `os ${soltos.length} posts que não estão`} no app{soltos.length <= 4 ? `: ${soltos.map((s) => (s.linha.date ? shortLabel(s.linha.date) : 'sem data')).join('; ')}` : ''}</span></button>}
        <div className="pq-a">
          <Acao className="btn btn-ink btn-sm" disabled={!total} onClick={async () => { const q = await guardarPlanilha(pares, novos); setPares(null); toast(q === 1 ? 'Números de 1 post guardados' : `Números de ${q} posts guardados`); }} data-testid="planilha-guardar">Guardar números{total ? ` (${total})` : ''}</Acao>
          <button className="btn btn-sm btn-line" onClick={() => setPares(null)}>Cancelar</button>
        </div>
      </div>}
    </section>
  );
}
