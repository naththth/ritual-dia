// Rastreadores livres: no Hoje, um toque registra; em Metas e hábitos, criar, ver as últimas 4 semanas e ajustar.
import { Acao } from '../ui/acao';
import { useSemIA } from '../ui/semia';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Minus, Plus, X } from 'lucide-react';
import { useAll, useByDate, useByRange, useSettings } from '../db/hooks';
import { useApp } from '../state/store';
import { addDays, shortLabel, todayKey, type DateKey } from '../lib/dates';
import { update } from '../db/db';
import { IDEIAS, TIPOS, criarIdeia, criarRastreador, gravarRastro, naMeta, resumoRastro, somarRastro, valorTexto } from '../domain/rastreadores';
import { PageHead } from './common';
import type { Tracker, TrackerTipo } from '../db/types';
import { NumberInput, Sheet, Switch } from '../ui/ui';

const ativos = (ts?: Tracker[]) => (ts ?? []).filter((t) => !t.archived).sort((a, b) => a.order - b.order);

/** O controle do dia: muda conforme o tipo, sempre gravando na hora. */
function Controle({ t, v, date }: { t: Tracker; v?: number; date: DateKey }) {
  if (t.tipo === 'sim') return <button className={`rk-sim ${v ? 'on' : ''}`} aria-pressed={!!v} aria-label={`${t.nome}: ${v ? 'desmarcar' : 'marcar'}`} onClick={() => gravarRastro(t, date, v ? undefined : 1)} data-testid={`rk-sim-${t.nome}`}><Check size={18} strokeWidth={3} /></button>;
  if (t.tipo === 'escala') return (
    <div className="rk-escala" role="radiogroup" aria-label={`${t.nome}, de 0 a 10`}>
      {Array.from({ length: 11 }, (_, i) => <Acao key={i} role="radio" aria-checked={v === i} className={v === i ? 'on' : ''} onClick={() => gravarRastro(t, date, v === i ? undefined : i)}>{i}</Acao>)}
    </div>
  );
  if (t.tipo === 'soma') { const p = t.passo || 1; return (
    <span className="rk-soma"><button aria-label={`Tirar ${p} de ${t.nome}`} disabled={!v} onClick={() => somarRastro(t, date, -p)}><Minus size={16} /></button>
      <button className="mais" aria-label={`Somar ${p} em ${t.nome}`} onClick={() => somarRastro(t, date, p)} data-testid={`rk-mais-${t.nome}`}><Plus size={16} />{p > 1 ? p : ''}</button></span>
  ); }
  return <NumberInput value={v} optional min={0} onChange={(n) => gravarRastro(t, date, n)} label={t.nome} style={{ width: 92 }} />;
}

function Linha({ t, v, date }: { t: Tracker; v?: number; date: DateKey }) {
  const ok = naMeta(t, v);
  return (
    <div className={`rk-row ${t.tipo === 'escala' ? 'alta' : ''}`} data-testid={`rk-${t.nome}`}>
      <span className="grow rk-t"><b>{t.nome}</b><span className="small">{valorTexto(t, v)}{t.meta != null && t.tipo !== 'sim' ? ` - meta: ${t.teto ? 'até ' : ''}${valorTexto(t, t.meta)}` : ''}{ok && t.tipo !== 'sim' ? ' - na meta' : ''}</span></span>
      <Controle t={t} v={v} date={date} />
    </div>
  );
}

/** Ideias prontas: um toque cria. */
function Ideias({ ordem }: { ordem: number }) {
  return <div className="chips" data-testid="rk-ideias">{IDEIAS.map((i, k) => <Acao key={i.nome} className="chip" onClick={() => criarIdeia(i, ordem + k)}><Plus size={14} aria-hidden /> {i.nome}</Acao>)}</div>;
}
function Sugestao() {
  const nav = useNavigate();
  return (
    <section className="block b-paper rk" aria-label="Rastreadores" data-testid="rastreadores-sugestao">
      <div className="bh"><h2>O que quer rastrear?</h2><Acao className="icon-btn" aria-label="Dispensar a sugestão de rastreadores" onClick={() => update<'settings'>('settings', { rastreadoresVistos: true })}><X size={20} /></Acao></div>
      <p className="small" style={{ marginTop: 0 }}>Toque para começar. O registro do dia aparece aqui no Hoje.</p>
      <Ideias ordem={1} />
      <button className="link small" style={{ marginTop: 10 }} onClick={() => nav('/rastreadores')}>Criar o meu</button>
    </section>
  );
}

export function RastreadoresScreen() {
  return (
    <div className="screen no-nav" data-testid="rastreadores-screen">
      <PageHead title="Rastreadores" withDate={false} />
      <Rastreadores />
    </div>
  );
}

export function RastreadoresHoje({ date }: { date: DateKey }) {
  const ts = ativos(useAll('tracker'));
  const logs = useByDate('tlog', date);
  const settings = useSettings();
  if (!logs || !settings) return null;
  // Quem ainda não tem nenhum vê a sugestão uma vez; quem acabou de entrar já escolheu na entrada.
  if (!ts.length) return date === todayKey() && !settings.setup && !settings.rastreadoresVistos ? <Sugestao /> : null;
  return (
    <section className="block b-paper rk" aria-label="Rastreadores" data-testid="rastreadores-hoje">
      <div className="bh"><h2>Rastreadores</h2></div>
      {ts.map((t) => <Linha key={t.id} t={t} v={logs.find((l) => l.trackerId === t.id)?.valor} date={date} />)}
    </section>
  );
}

export function Rastreadores() {
  const semIA = useSemIA();
  const date = useApp((s) => s.date);
  const todos = useAll('tracker');
  const ts = ativos(todos);
  const hoje = todayKey();
  const de = addDays(hoje, -27);
  const logs = useByRange('tlog', de < date ? de : date, hoje > date ? hoje : date);
  const [edit, setEdit] = useState<Partial<Tracker> | null>(null);
  if (!todos || !logs) return null;
  const dias = Array.from({ length: 28 }, (_, i) => addDays(de, i));
  return (
    <div data-testid="rastreadores">
      {!ts.length && <p className="small muted" style={{ margin: '4px 0 10px' }}>Acompanhe qualquer coisa por dia: um sintoma, um consumo, um tempo.{semIA ? '' : ' As especialistas também leem e cruzam com sono, treino e humor.'}</p>}
      {!ts.length && <div style={{ marginBottom: 12 }}><Ideias ordem={todos.length + 1} /></div>}
      {ts.map((t) => {
        const meus = logs.filter((l) => l.trackerId === t.id);
        const max = Math.max(t.tipo === 'escala' ? 10 : 1, t.meta ?? 0, ...meus.map((l) => l.valor));
        return (
          <section key={t.id} className="block b-paper rk">
            {date !== hoje && <span className="tiny muted">{shortLabel(date)}</span>}
            <Linha t={t} v={meus.find((l) => l.date === date)?.valor} date={date} />
            <div className="rk-bars" role="img" aria-label={`Últimas 4 semanas de ${t.nome}`}>
              {dias.map((d) => { const l = meus.find((x) => x.date === d); return <i key={d} className={l ? (naMeta(t, l.valor) === false ? 'fora' : 'on') : ''} style={{ height: l ? `${Math.max(10, (l.valor / max) * 100)}%` : undefined }} />; })}
            </div>
            <div className="row between" style={{ gap: 8 }}><span className="small muted">{resumoRastro(t, logs, de, hoje).texto}</span><button className="link small" onClick={() => setEdit(t)}>Ajustar</button></div>
          </section>
        );
      })}
      <button className="btn btn-soft btn-block" onClick={() => setEdit({ tipo: 'sim' })} data-testid="rk-novo"><Plus size={18} />Novo rastreador</button>
      {edit && <Editor t={edit} ordem={todos.length} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Editor({ t, ordem, onClose }: { t: Partial<Tracker>; ordem: number; onClose: () => void }) {
  const [d, setD] = useState<Partial<Tracker>>(t);
  const novo = !t.id;
  const set = (p: Partial<Tracker>) => { const n = { ...d, ...p }; setD(n); if (!novo && n.nome?.trim()) void update<'tracker'>(t.id!, { ...p }); };
  const num = d.tipo === 'soma' || d.tipo === 'numero';
  return (
    <Sheet open onClose={onClose} title={novo ? 'Novo rastreador' : 'Ajustar rastreador'} testId="rk-editor"
      footer={novo ? <Acao className="btn btn-ink" disabled={!d.nome?.trim()} data-testid="rk-criar" onClick={async () => { await criarRastreador({ nome: d.nome!.trim(), tipo: d.tipo ?? 'sim', unidade: num ? d.unidade?.trim() || undefined : undefined, meta: num || d.tipo === 'escala' ? d.meta : undefined, teto: d.teto, passo: d.tipo === 'soma' ? d.passo : undefined }, ordem); onClose(); }}>Criar rastreador</Acao> : <button className="btn btn-ink" onClick={onClose}>Pronto</button>}>
      {novo && <><span className="label" style={{ marginTop: 0 }}>Ideias</span><div className="chips">{IDEIAS.map((i) => <button key={i.nome} className={`chip ${d.nome === i.nome ? 'on' : ''}`} onClick={() => setD({ ...i })}>{i.nome}</button>)}</div></>}
      <label className="label" htmlFor="rk-nome">Nome</label>
      <input id="rk-nome" value={d.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} placeholder="O que você quer acompanhar" data-testid="rk-nome" />
      {novo && <><span className="label">Como registrar</span>
        <div className="pf-opts" role="radiogroup" aria-label="Como registrar" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>{TIPOS.map((x) => <button key={x.id} role="radio" aria-checked={d.tipo === x.id} className={d.tipo === x.id ? 'on' : ''} onClick={() => set({ tipo: x.id as TrackerTipo })}><b>{x.nome}</b><small>{x.sub}</small></button>)}</div></>}
      {num && <><label className="label" htmlFor="rk-un">Unidade <span className="muted small">(opcional)</span></label><input id="rk-un" value={d.unidade ?? ''} onChange={(e) => set({ unidade: e.target.value })} placeholder="min, h, porções…" /></>}
      {d.tipo === 'soma' && <><span className="label">Cada toque soma</span><NumberInput value={d.passo ?? 1} min={0} onChange={(n) => set({ passo: n || 1 })} label="Cada toque soma" /></>}
      {d.tipo !== 'sim' && <><span className="label">Meta por dia <span className="muted small">(opcional)</span></span><NumberInput value={d.meta} optional min={0} onChange={(n) => set({ meta: n })} label="Meta por dia" />
        {d.meta != null && <Switch on={!!d.teto} onChange={(v) => set({ teto: v })} label="A meta é o máximo" hint="Ligue para algo que você quer reduzir" />}</>}
      {!novo && <Acao className="btn btn-danger btn-sm" style={{ marginTop: 18 }} onClick={async () => { await update<'tracker'>(t.id!, { archived: true }); onClose(); }}>Arquivar (guarda o histórico)</Acao>}
    </Sheet>
  );
}
