// O que sai do app: resumo para o profissional e lista de compras da semana.
import { Acao } from '../ui/acao';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, Printer, Share2 } from 'lucide-react';
import { PageHead } from './common';
import { Empty, Seg } from '../ui/ui';
import { useAll, useByRange } from '../db/hooks';
import { getMeta, setMeta } from '../db/db';
import { addDays, todayKey, weekStart } from '../lib/dates';
import { ACOMP } from '../domain/modulos';
import { montarResumo, resumoTexto } from '../domain/resumo';
import { comprasTexto, listaDeCompras, quantidade } from '../domain/compras';
import { LinkProfissional } from './link-pro';
import { useLinkLigado } from '../sync/links';
import { toast } from '../state/store';
import type { AreaAcomp } from '../db/types';

async function levar(title: string, text: string) {
  if (navigator.share) { try { await navigator.share({ title, text }); return; } catch (e: any) { if (e?.name === 'AbortError') return; } }
  await copiar(text);
}
async function copiar(text: string) {
  try { await navigator.clipboard.writeText(text); toast('Texto copiado', undefined, 'default', { important: true }); }
  catch { toast('Não consegui copiar. Segure o texto para selecionar.', undefined, 'error'); }
}

export function ResumoScreen() {
  const { area = 'treino' } = useParams();
  const a = (area in ACOMP ? area : 'treino') as AreaAcomp;
  const [dias, setDias] = useState<'14' | '28' | '56'>('28');
  const comLink = useLinkLigado();
  const r = useLiveQuery(() => montarResumo(a, Number(dias)), [a, dias]);
  return (
    <div className="screen no-nav" data-testid="resumo-screen">
      <PageHead title={r?.titulo ?? 'Resumo'} withDate={false} />
      <p className="small muted" style={{ marginTop: 0 }}>Só o que você registrou, para levar a quem te acompanha. Nada é enviado sozinho.</p>
      <Seg value={dias} onChange={setDias} options={[{ id: '14', label: '2 semanas' }, { id: '28', label: '4 semanas' }, { id: '56', label: '8 semanas' }]} label="Período" />
      {r && <>
        <div className="row wrap no-print" style={{ gap: 8, margin: '14px 0' }}>
          <Acao className="btn btn-ink btn-sm" onClick={() => levar(r.titulo, resumoTexto(r))} data-testid="resumo-levar"><Share2 size={16} />Compartilhar</Acao>
          <button className="btn btn-soft btn-sm" onClick={() => copiar(resumoTexto(r))}><Copy size={16} />Copiar</button>
          <button className="btn btn-soft btn-sm" onClick={() => window.print()}><Printer size={16} />Imprimir</button>
        </div>
        <p className="small"><b>{r.periodo}</b></p>
        {comLink && <LinkProfissional area={a} resumo={r} />}
        {r.secoes.map((s) => <section key={s.titulo} className="block b-paper lv"><h2>{s.titulo}</h2><ul>{s.linhas.map((l, i) => <li key={i}>{l}</li>)}</ul></section>)}
      </>}
    </div>
  );
}

export function ComprasScreen() {
  const nav = useNavigate();
  const [qual, setQual] = useState<'esta' | 'proxima'>('esta');
  const from = qual === 'esta' ? todayKey() : addDays(weekStart(todayKey()), 7);
  const plans = useAll('plan'), tmpls = useAll('mtemplate'), foods = useAll('food');
  const extras = useByRange('extra', from, addDays(from, 6)), skips = useByRange('skip', from, addDays(from, 6));
  const chave = `compras:${from}`;
  const [volta, setVolta] = useState(0);
  const pegos = useLiveQuery(async () => (await getMeta<string[]>(chave)) ?? [], [chave, volta]);
  const lista = useMemo(() => (plans && tmpls && foods && extras && skips ? listaDeCompras(from, plans, tmpls, foods, extras, skips) : undefined), [plans, tmpls, foods, extras, skips, from]);
  if (!lista || !pegos) return <div className="screen no-nav"><PageHead title="Lista de compras" withDate={false} /></div>;
  const marcar = async (id: string) => { await setMeta(chave, pegos.includes(id) ? pegos.filter((x) => x !== id) : [...pegos, id]); setVolta((x) => x + 1); };
  return (
    <div className="screen no-nav" data-testid="compras-screen">
      <PageHead title="Lista de compras" withDate={false} />
      <Seg value={qual} onChange={setQual} options={[{ id: 'esta', label: 'Próximos 7 dias' }, { id: 'proxima', label: 'Semana que vem' }]} label="Semana" />
      {!lista.length ? <Empty text="A lista sai do seu plano alimentar, e ainda não há refeições planejadas para esses dias." action={<button className="btn btn-ink" onClick={() => nav('/alimentacao/plano')}>Abrir o plano</button>} /> : <>
        <div className="row wrap" style={{ gap: 8, margin: '14px 0' }}>
          <Acao className="btn btn-ink btn-sm" onClick={() => levar('Compras da semana', comprasTexto(lista.filter((i) => !pegos.includes(i.foodId))))}><Share2 size={16} />Compartilhar</Acao>
          <span className="small muted" style={{ alignSelf: 'center' }}>{pegos.filter((p) => lista.some((i) => i.foodId === p)).length} de {lista.length} no carrinho</span>
        </div>
        {[...new Set(lista.map((i) => i.tipo))].map((t) => (
          <section key={t} className="block b-paper lv"><h2>{t}</h2>
            {lista.filter((i) => i.tipo === t).map((i) => { const on = pegos.includes(i.foodId); return (
              <button key={i.foodId} className={`lv-item ${on ? 'on' : ''}`} role="checkbox" aria-checked={on} onClick={() => marcar(i.foodId)}><span className="lv-box" /><span className="grow">{i.nome}</span><span className="num small">{quantidade(i)}</span></button>
            ); })}
          </section>
        ))}
        <p className="tiny muted">As quantidades são o peso do que vai ao prato. Cru e com casca costumam pesar diferente.</p>
      </>}
    </div>
  );
}
