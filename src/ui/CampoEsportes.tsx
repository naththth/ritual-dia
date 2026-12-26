// O que pratica: toca nos mais comuns ou procura; cada escolha vira uma etiqueta que sai com um toque.
import { useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { POPULARES, mesmoEsporte, nomeLivre, procurarEsporte } from '../domain/esportes';

export function CampoEsportes({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('');
  const tem = (n: string) => values.some((v) => mesmoEsporte(v, n));
  const por = (n: string) => { if (n && !tem(n)) onChange([...values, n]); setQ(''); };
  const achados = procurarEsporte(q);
  const livre = nomeLivre(q);
  const novo = livre.length >= 3 && !tem(livre) && !achados.some((a) => mesmoEsporte(a, livre));
  const opcoes = (q.trim() ? achados : POPULARES).filter((n) => !tem(n));
  const primeiro = opcoes[0] ?? (novo ? livre : '');
  return (
    <div className="esp" data-testid="esportes">
      {values.length > 0 && (
        <ul className="esp-tags" aria-label="Esportes escolhidos">
          {values.map((v) => <li key={v}><button type="button" className="esp-tag" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Tirar ${v}`}>{v}<X size={16} aria-hidden /></button></li>)}
        </ul>
      )}
      <div className="esp-busca">
        <Search size={18} aria-hidden />
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar outro esporte" aria-label="Procurar esporte" autoComplete="off" enterKeyHint="done"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (q.trim() && primeiro) por(primeiro); } }} data-testid="esporte-busca" />
      </div>
      {(opcoes.length > 0 || novo) && (
        <div className="chips esp-ops" role="group" aria-label={q.trim() ? 'Resultados' : 'Mais comuns'}>
          {opcoes.map((n) => <button type="button" key={n} className="chip" onClick={() => por(n)}><Plus size={15} aria-hidden />{n}</button>)}
          {novo && <button type="button" className="chip esp-novo" onClick={() => por(livre)} data-testid="esporte-novo"><Plus size={15} aria-hidden />Adicionar {livre}</button>}
        </div>
      )}
      {!opcoes.length && !novo && q.trim() && tem(livre) && <p className="field-hint">{livre} já está na sua lista.</p>}
    </div>
  );
}
