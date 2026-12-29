// Sua IA: nome, jeito de falar, o que ela sabe (tudo visível, corrigível e apagável) e o plano.
import { Acao, useOcupado } from '../ui/acao';
import { useState } from 'react';
import { Check, MessageCircle, Pencil, Trash2, X, CreditCard, ChevronRight } from 'lucide-react';
import { semIANoPlano } from '../domain/planos';
import { UsoDaIA } from './planos';
import { PageHead } from './common';
import { useAll, useModulos, useSettings } from '../db/hooks';
import { remove, update } from '../db/db';
import { AREAS_FATO, MAX_FATOS, NOME_PADRAO, TONS, aprender, esquecerTudo, guardarFato, masculina, mudarIA, nomeDaIA, tomDaIA } from '../domain/iapessoal';
import { aiAvailable } from '../domain/ai';
import { useAutoSave } from '../ui/autosave';
import { Chip, useConfirm } from '../ui/ui';
import { toast } from '../state/store';
import { useRecursos } from '../sync/recursos';
import type { IaFato, Settings } from '../db/types';

export function IaScreen() {
  const s = useSettings();
  if (!s) return null;
  return <Conteudo s={s} />;
}

function Conteudo({ s }: { s: Settings }) {
  const on = useModulos();
  const plano = useRecursos((r) => r.plano);
  const fatos = useAll('iafato') ?? [];
  const [nome, setNome] = useState(s.ia?.nome ?? '');
  const [novo, setNovo] = useState('');
  const [lendo, setLendo] = useOcupado('ia-aprender');
  const [confirmEl, ask] = useConfirm();
  useAutoSave(nome, (v) => mudarIA({ nome: v.trim().slice(0, 24) || undefined }), { ready: true, delay: 500 });
  const tom = tomDaIA(s), chamada = nomeDaIA(s);
  const m = masculina(s), ela = m ? 'ele' : 'ela', Ela = m ? 'Ele' : 'Ela';
  const grupos = AREAS_FATO.map((a) => ({ ...a, itens: fatos.filter((f) => f.area === a.id && (a.id === 'geral' || on.has(a.id as any))) })).filter((g) => g.itens.length);
  const anotar = async () => {
    if (fatos.length >= MAX_FATOS) { toast(`${Ela} guarda até ${MAX_FATOS} coisas. Apague alguma para abrir espaço.`, undefined, 'error'); return; }
    await guardarFato('geral', novo, 'contou'); setNovo('');
  };
  const ler = async () => {
    setLendo(true);
    try { const r = await aprender(true); if (r && !r.novos && !r.mudou) toast(`Nada novo por enquanto. ${Ela} precisa de mais dias de registro.`, undefined, 'default', { important: true }); }
    catch (e: any) { toast(e.message, undefined, 'error'); } finally { setLendo(false); }
  };
  return (
    <div className="screen no-nav" data-testid="ia-screen">
      <PageHead title="Sua IA" withDate={false} />
      <section className="ia-topo">
        <span className="ia-fala"><MessageCircle size={18} aria-hidden /><b>{chamada}</b></span>
        <p>{tom.exemplo}</p>
      </section>

      <label className="label" htmlFor="ia-nome">Nome</label>
      <input id="ia-nome" value={nome} maxLength={24} autoComplete="off" onChange={(e) => setNome(e.target.value)} placeholder={NOME_PADRAO} data-testid="ia-nome" />
      <span className="label">Feminino ou masculino</span>
      <div className="chips" role="group" aria-label="Feminino ou masculino"><Chip on={!m} onClick={() => void mudarIA({ genero: 'f' })} testId="ia-genero-f">A {chamada}</Chip><Chip on={m} onClick={() => void mudarIA({ genero: 'm' })} testId="ia-genero-m">O {chamada}</Chip></div>
      <span className="label">Jeito de falar</span>
      <div className="chips" role="group" aria-label="Jeito de falar">{TONS.map((t) => <Chip key={t.id} on={tom.id === t.id} onClick={() => void mudarIA({ tom: t.id })} testId={`ia-tom-${t.id}`}>{m ? t.nomeM : t.nome}</Chip>)}</div>
      <p className="field-hint">Vale também para a treinadora, a nutricionista e as outras especialistas.</p>

      <h2 className="set-group">O que {ela} sabe sobre você</h2>
      <p className="small muted">É daqui que {ela} parte para conversar e sugerir. Corrija ou apague o que quiser.</p>
      {!fatos.length && <p className="small" data-testid="ia-vazia">Ainda nada. Conte algo abaixo ou use o app por alguns dias, e {ela} começa a perceber seus padrões.</p>}
      {grupos.map((g) => (
        <section key={g.id} className="ia-grupo" aria-label={g.nome}>
          <h3>{g.nome}</h3>
          {g.itens.sort((a, b) => b.updatedAt - a.updatedAt).map((f) => <Fato key={f.id} f={f} />)}
        </section>
      ))}
      <form className="ia-novo" onSubmit={(e) => { e.preventDefault(); if (novo.trim().length > 3) void anotar(); }}>
        <label className="label" htmlFor="ia-novo">Contar algo para {ela}</label>
        <textarea id="ia-novo" rows={2} maxLength={240} value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Ex.: às sextas eu saio tarde do trabalho" data-testid="ia-novo" />
        <button type="submit" className="btn btn-soft btn-sm" disabled={novo.trim().length < 4} data-testid="ia-guardar">Guardar</button>
      </form>

      <span className="label">Aprender com os meus registros</span>
      <div className="chips"><Chip on={!s.ia?.naoAprende} onClick={() => void mudarIA({ naoAprende: false })} testId="ia-aprende">Ligado</Chip><Chip on={!!s.ia?.naoAprende} onClick={() => void mudarIA({ naoAprende: true })} testId="ia-nao-aprende">Desligado</Chip></div>
      <p className="field-hint">Ligado, a cada poucos dias {ela} lê o que você registrou e anota o que se repete. Não faz diagnóstico.</p>
      <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
        {!s.ia?.naoAprende && <Acao className="btn btn-soft btn-sm" disabled={lendo || !aiAvailable()} onClick={() => ler()} data-testid="ia-ler">{lendo ? 'Lendo seus registros…' : 'Ler agora'}</Acao>}
        {fatos.length > 0 && <Acao className="btn btn-danger btn-sm" data-testid="ia-esquecer" onClick={async () => { if (await ask({ title: `Apagar tudo o que ${ela} sabe?`, text: `Seus registros continuam. ${Ela} recomeça do zero.`, ok: 'Apagar', danger: true })) await esquecerTudo(); }}>Apagar tudo</Acao>}
      </div>

      {plano && <>
        <h2 className="set-group">Plano</h2>
        {semIANoPlano(plano) && <p className="small" data-testid="ia-sem-plano">A IA faz parte dos planos Ritmo, Rito e Rito Livre.</p>}
        <UsoDaIA />
        <a className="lib-item" href="#/planos" data-testid="ia-plano"><span className="lib-icon"><CreditCard size={20} /></span><span className="grow"><b>Ver planos</b><br /><span className="small muted">O que cada um inclui e como trocar</span></span><ChevronRight size={18} aria-hidden /></a>
      </>}
      {confirmEl}
    </div>
  );
}

function Fato({ f }: { f: IaFato }) {
  const [ed, setEd] = useState<string>();
  // Corrigido pela pessoa, passa a ser dela: a leitura automática não mexe mais.
  const salvar = async () => { const t = (ed ?? '').replace(/\s+/g, ' ').trim(); if (t.length > 3 && t !== f.texto) await update<'iafato'>(f.id, { texto: t.slice(0, 240), origem: 'contou', base: undefined, antes: [f.texto, ...(f.antes ?? [])].slice(0, 5) }); setEd(undefined); };
  if (ed !== undefined) return (
    <form className="ia-fato ed" onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <textarea rows={2} maxLength={240} value={ed} autoFocus aria-label="Corrigir" onChange={(e) => setEd(e.target.value)} data-testid="ia-fato-texto" />
      <button type="submit" className="icon-btn" aria-label="Guardar correção" data-testid="ia-fato-ok"><Check size={18} /></button>
      <button type="button" className="icon-btn" aria-label="Cancelar" onClick={() => setEd(undefined)}><X size={18} /></button>
    </form>
  );
  return (
    <div className="ia-fato" data-testid="ia-fato">
      <span className="grow">{f.texto}<span className="small muted">{f.origem === 'contou' ? 'Você contou' : `Percebido${f.base ? `: ${f.base}` : ' nos seus registros'}`}</span></span>
      <button className="icon-btn" aria-label={`Corrigir: ${f.texto}`} onClick={() => setEd(f.texto)}><Pencil size={17} /></button>
      <button className="icon-btn" aria-label={`Apagar: ${f.texto}`} onClick={() => void remove(f.id)}><Trash2 size={17} /></button>
    </div>
  );
}
