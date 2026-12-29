// Cidade: digita e escolhe da lista. Texto solto não é aceito.
import { Acao } from './acao';
import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { buscarNoMundo, carregarCidades, filtrarCidades, rotuloCidade, type Cidade } from '../domain/cidades';

export function CampoCidade({ id, value, onChange, onPendente }: { id: string; value?: Cidade; onChange: (c?: Cidade) => void; /** true enquanto há texto digitado sem cidade escolhida. */ onPendente?: (p: boolean) => void }) {
  const [txt, setTxt] = useState(rotuloCidade(value));
  const [todas, setTodas] = useState<Cidade[]>([]);
  const [fora, setFora] = useState<Cidade[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [msg, setMsg] = useState('');
  const [ativo, setAtivo] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const lista = useId();
  useEffect(() => { setTxt(rotuloCidade(value)); }, [value?.lat, value?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const pendente = !!txt.trim() && txt !== rotuloCidade(value);
  useEffect(() => { onPendente?.(pendente); return () => onPendente?.(false); }, [pendente]); // eslint-disable-line react-hooks/exhaustive-deps
  const abrir = () => { setAberto(true); setMsg(''); if (!todas.length) void carregarCidades().then(setTodas).catch(() => setMsg('Não consegui abrir a lista de cidades. Tente de novo.')); };
  const itens = fora ?? filtrarCidades(todas, txt);
  const mostra = aberto && txt.trim().length >= 2 && txt !== rotuloCidade(value) && (!!todas.length || !!fora);
  const escolher = (c: Cidade) => { onChange(c); setTxt(rotuloCidade(c)); setAberto(false); setFora(null); setMsg(''); };
  const limpar = () => { onChange(undefined); setTxt(''); setFora(null); setMsg(''); };
  // Saiu sem escolher: volta ao que valia e avisa, em vez de guardar um nome que não existe.
  const sair = () => {
    setAberto(false); setFora(null);
    const t = txt.trim();
    if (!t) { if (value) onChange(undefined); return; }
    if (t !== rotuloCidade(value)) { setTxt(rotuloCidade(value)); setMsg(`Escolha a cidade na lista. "${t}" não foi guardada.`); }
  };
  const mundo = async () => {
    try { const r = await buscarNoMundo(txt); setFora(r); setAtivo(0); setMsg(r.length ? '' : 'Não encontrei essa cidade. Confira o nome.'); }
    catch { setMsg('A busca fora do Brasil precisa de internet.'); }
  };
  return (
    <div className="cid" ref={caixa} onBlur={(e) => { if (!caixa.current?.contains(e.relatedTarget as Node)) sair(); }}>
      <div className="cid-campo">
        <input id={id} type="text" value={txt} placeholder="Digite e escolha na lista" autoComplete="off" autoCapitalize="words" enterKeyHint="done"
          role="combobox" aria-expanded={mostra} aria-controls={lista} aria-autocomplete="list" aria-activedescendant={mostra && itens[ativo] ? `${lista}-${ativo}` : undefined}
          onFocus={abrir} onChange={(e) => { setTxt(e.target.value); setFora(null); setAtivo(0); setMsg(''); setAberto(true); }}
          onKeyDown={(e) => {
            if (!mostra) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((i) => Math.min(i + 1, itens.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((i) => Math.max(i - 1, 0)); }
            else if (e.key === 'Enter' && itens[ativo]) { e.preventDefault(); escolher(itens[ativo]); }
            else if (e.key === 'Escape') setAberto(false);
          }} data-testid={id} />
        {value && <button type="button" className="icon-btn" aria-label="Limpar cidade" onClick={limpar}><X size={18} /></button>}
      </div>
      {mostra && (
        <div className="cid-lista" onMouseDown={(e) => e.preventDefault() /* tocar na lista não tira o foco do campo antes do clique */}>
          <ul id={lista} role="listbox" aria-label="Cidades">
            {itens.map((c, i) => <li key={`${c.lat},${c.lon}`} id={`${lista}-${i}`} role="option" aria-selected={i === ativo} tabIndex={-1} className={i === ativo ? 'on' : ''} onClick={() => escolher(c)}><MapPin size={16} aria-hidden /><span>{c.name}<small>{c.uf}</small></span></li>)}
          </ul>
          {!itens.length && <p className="small">Nenhuma cidade com esse nome{fora ? '' : ' no Brasil'}.</p>}
          {!fora && <Acao type="button" className="link small" onClick={() => mundo()}>Procurar fora do Brasil</Acao>}
        </div>
      )}
      {msg && <p className="field-hint" role="status">{msg}</p>}
    </div>
  );
}
