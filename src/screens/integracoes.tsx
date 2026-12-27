// Central de integrações: cada pessoa entra com a própria conta. O que está ligado aparece primeiro.
import { useSemIA } from '../ui/semia';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, CalendarDays, Dumbbell, FileUp, ListChecks, Utensils, Hourglass } from 'lucide-react';
import { PageHead } from './common';
import { Fold, useConfirm } from '../ui/ui';
import { useModulos, useSettings } from '../db/hooks';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta, upsert } from '../db/db';
import { connectGoogleTasks, signInWithGoogle, useSync } from '../sync/sync';
import { conectar, conexoesEmTeste, desconectar, limparAgenda, marcarConexao, puxarAgenda, puxarHevy } from '../sync/conexoes';
import { gtasksTesting, refreshGoogleTasks, trocarAppDeTarefas, useGTasks } from '../domain/gtasks';
import { lerDietaCsv } from '../domain/conexoes';
import { importFitFiles } from '../domain/fitImport';
import { mealId } from '../domain/actions';
import { mealLabel } from '../domain/workoutMeal';
import { toast } from '../state/store';
import type { Conexao, Meal } from '../db/types';
import { IntervalsSection } from './settings-extra';

const quando = (t?: number) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

/** Serviço que conecta com uma chave: passos, campo, conferência e o que fazer depois. */
function PorChave({ id, titulo, icone, resumo, oque, passos, campo, conexao, onConectar, onDesconectar, acao, mais }: {
  id: string; titulo: string; icone: ReactNode; resumo: string; oque: string; passos: ReactNode[]; campo: string; conexao?: Conexao;
  onConectar: (chave: string) => Promise<void>; onDesconectar: () => Promise<void>; acao?: { label: string; run: () => Promise<string> }; mais?: string;
}) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [outro, setOutro] = useState(false);
  const [volta, setVolta] = useState(0);
  const ultima = useLiveQuery(() => getMeta<number>(`conexao:${id}`), [id, volta]);
  const [confirmEl, ask] = useConfirm();
  const faz = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); setVolta((x) => x + 1); } };
  const form = (
    <>
      <ol className="small ig-passos">{passos.map((p, i) => <li key={i}>{p}</li>)}</ol>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={campo} aria-label={campo} data-cod autoComplete="off" autoCapitalize="none" spellCheck={false} data-testid={`ig-chave-${id}`} />
      <button className="btn btn-ink btn-sm" style={{ marginTop: 10 }} disabled={busy || v.trim().length < 10} onClick={() => faz(async () => { await onConectar(v.trim()); setV(''); setOutro(false); })} data-testid={`ig-conectar-${id}`}>{busy ? 'Conferindo…' : 'Conectar'}</button>
    </>
  );
  return (
    <Fold title={titulo} icon={icone} testId={`ig-${id}`} summary={conexao?.on ? `Conectado${conexao.nome ? `: ${conexao.nome}` : ''}` : resumo}>
      <p className="small" style={{ marginTop: 4 }}>{oque}</p>
      {conexao?.on ? <>
        <p className="small muted">Conectado{conexao.nome ? ` (${conexao.nome})` : ''}{ultima ? `. Última leitura: ${quando(ultima)}` : ''}.</p>
        <div className="row wrap" style={{ gap: 8 }}>
          {acao && <button className="btn btn-ink btn-sm" disabled={busy} onClick={() => faz(async () => toast(await acao.run(), undefined, 'default', { important: true }))}>{busy ? 'Atualizando…' : acao.label}</button>}
          {mais && <button className="btn btn-soft btn-sm" onClick={() => setOutro(!outro)}>{mais}</button>}
          <button className="btn btn-soft btn-sm" disabled={busy} onClick={async () => { if (await ask({ title: `Desconectar ${titulo}?`, text: 'A chave é apagada do servidor. O que já entrou no Rittu continua aqui.', ok: 'Desconectar' })) await faz(onDesconectar); }}>Desconectar</button>
        </div>
        {outro && <div style={{ marginTop: 12 }}>{form}</div>}
      </> : form}
      {confirmEl}
    </Fold>
  );
}

function Tarefas() {
  const s = useSettings();
  const { state, last } = useGTasks();
  const [busy, setBusy] = useState(false);
  const [confirmEl, ask] = useConfirm();
  useEffect(() => { if ((s?.tasksApp ?? 'google') !== 'ritual') refreshGoogleTasks(false); }, [s?.tasksApp]);
  if (!s) return null;
  const app = s.tasksApp ?? 'google';
  const googleOn = app === 'google' && (state === 'ok' || state === 'syncing' || state === 'error') && (state !== 'error' || !!last);
  const google = async () => { setBusy(true); try { await connectGoogleTasks(); } catch (e: any) { toast(e.message, undefined, 'error'); setBusy(false); } };
  return (
    <>
      <p className="small muted ig-nota">As tarefas vivem em um app por vez. Ao trocar, as pendentes passam para o novo e nada é apagado no anterior.</p>
      <Fold title="Google Tasks" icon={<ListChecks size={19} />} testId="ig-google" summary={googleOn ? 'Conectado' : 'Também aparece no Gmail e na Agenda'}>
        <p className="small" style={{ marginTop: 4 }}>O que você anota aqui aparece lá, e o contrário também. O app cria as listas Pessoal e a do seu trabalho.</p>
        {googleOn ? <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn btn-ink btn-sm" onClick={() => refreshGoogleTasks()}>Atualizar agora</button>
          <button className="btn btn-soft btn-sm" onClick={async () => { if (!(await ask({ title: 'Desconectar o Google Tasks?', text: 'As tarefas continuam nos dois lugares, mas param de conversar.', ok: 'Desconectar' }))) return; try { await desconectar('google_tasks'); await trocarAppDeTarefas('ritual'); } catch (e: any) { toast(e.message, undefined, 'error'); } }}>Desconectar</button>
        </div> : <button className="btn btn-ink btn-sm" disabled={busy} onClick={google} data-testid="ig-google-conectar">{busy ? 'Abrindo o Google…' : 'Conectar com minha conta Google'}</button>}
      </Fold>
      <PorChave id="todoist" titulo="Todoist" icone={<ListChecks size={19} />} resumo="Tarefas nos dois sentidos" conexao={app === 'todoist' ? s.conexoes?.todoist : undefined}
        oque="Criar, editar, concluir e mudar de dia valem nos dois lados. As concluídas antigas ficam só lá."
        passos={['No Todoist, abra Configurações, Integrações e depois Desenvolvedor.', 'Copie a chave de API.', 'Cole aqui. Ela fica guardada só no servidor.']} campo="Chave de API do Todoist"
        onConectar={async (k) => { const r = await conectar('todoist', k); await marcarConexao('todoist', { on: true, at: Date.now(), nome: r.nome }); await trocarAppDeTarefas('todoist'); }}
        onDesconectar={async () => { await desconectar('todoist'); await marcarConexao('todoist', undefined); await trocarAppDeTarefas('ritual'); }}
        acao={{ label: 'Atualizar agora', run: async () => { refreshGoogleTasks(); return 'Atualizando as tarefas'; } }} />
      {confirmEl}
    </>
  );
}

/** Histórico de outro app de dieta: uma refeição por linha do arquivo, sem tocar no que já foi registrado aqui. */
async function importarDieta(f: File) {
  const linhas = lerDietaCsv(await f.text());
  let n = 0, pulou = 0;
  for (const l of linhas) {
    const id = mealId(l.date, l.refeicao);
    const cur = (await db.records.get(id)) as Meal | undefined;
    if (cur && !cur.deleted && cur.items.length) { pulou++; continue; }
    // O arquivo traz o total da refeição: vira um item arquivado, que não polui a busca de alimentos.
    const foodId = `food:arquivo:${l.date}:${l.refeicao}`;
    await upsert('food', foodId, { name: `${mealLabel(l.refeicao)} importado`, type: 'Outros', portions: ['100 g'], n: l.n, source: 'manual', archived: true });
    await upsert('meal', id, { date: l.date, mealType: l.refeicao, items: [{ foodId, portion: '100 g', grams: 100 }] });
    n++;
  }
  return `${n} ${n === 1 ? 'refeição importada' : 'refeições importadas'}${pulou ? `; ${pulou} já tinham registro e ficaram como estavam` : ''}`;
}

/** Contas que dá para ligar, conforme as áreas da pessoa. Usada aqui e na entrada de quem chega agora. */
export function Conexoes() {
  const semIA = useSemIA();
  const s = useSettings();
  const on = useModulos();
  if (!s) return null;
  return (
    <>
      {on.has('treino') && <>
        <h2 className="set-group">Treino e relógio</h2>
        <IntervalsSection />
        <PorChave id="hevy" titulo="Hevy" icone={<Dumbbell size={19} />} resumo="Musculação com séries e cargas" conexao={s.conexoes?.hevy}
          oque="Traz os treinos de força com exercícios, séries e cargas. Se o relógio já mandou o mesmo treino, os dois viram um só. Exige a assinatura Hevy Pro."
          passos={['No computador, entre em hevy.com e abra Settings, Developer.', 'Gere a chave (API Key) e copie.', 'Cole aqui. Ela fica guardada só no servidor.']} campo="API Key do Hevy"
          onConectar={async (k) => { await conectar('hevy', k); await marcarConexao('hevy', { on: true, at: Date.now() }); const n = await puxarHevy(60); toast(`Hevy conectado. ${n} ${n === 1 ? 'treino entrou' : 'treinos entraram'}.`, undefined, 'default', { important: true }); }}
          onDesconectar={async () => { await desconectar('hevy'); await marcarConexao('hevy', undefined); }}
          acao={{ label: 'Atualizar agora', run: async () => { const n = await puxarHevy(60); return n ? `${n} ${n === 1 ? 'treino novo' : 'treinos novos'}` : 'Nenhum treino novo'; } }} />
      </>}
      {on.has('tarefas') && <><h2 className="set-group">Tarefas</h2><Tarefas /></>}
      <h2 className="set-group">Agenda</h2>
      <PorChave id="agenda" titulo="Google Agenda, Outlook e Apple" icone={<CalendarDays size={19} />} resumo="Seus compromissos no Hoje" conexao={s.conexoes?.agenda}
        oque={'Mostra os compromissos das próximas duas semanas no Hoje' + (semIA ? '.' : ', e as especialistas passam a considerar o seu dia.') + ' É só leitura. Funciona também com o calendário do TrainingPeaks.'}
        passos={[<><b>Google:</b> no computador, Agenda, engrenagem, Configurações, sua agenda, "Endereço secreto no formato iCal".</>, <><b>Outlook:</b> Configurações, Calendário, Calendários compartilhados, publicar e copiar o link ICS.</>, <><b>Apple:</b> no app Calendário, compartilhe como calendário público e copie o link.</>, 'Cole o endereço aqui. Quem tem esse endereço vê a agenda, então ele fica só no servidor.']} campo="Endereço iCal da agenda"
        onConectar={async (k) => { const r = await conectar('agenda', k); await marcarConexao('agenda', { on: true, at: Date.now(), nome: r.nome }); await puxarAgenda(); }}
        onDesconectar={async () => { await desconectar('agenda'); await marcarConexao('agenda', undefined); await limparAgenda(); }}
        acao={{ label: 'Atualizar agora', run: async () => { const n = await puxarAgenda(); return `${n} ${n === 1 ? 'compromisso' : 'compromissos'} nas próximas duas semanas`; } }} mais="Somar outra agenda" />
    </>
  );
}

export function IntegracoesScreen() {
  const semIA = useSemIA();
  const nav = useNavigate();
  const s = useSettings();
  const on = useModulos();
  const session = useSync((x) => x.session);
  const fit = useRef<HTMLInputElement>(null), csv = useRef<HTMLInputElement>(null);
  if (!s) return null;
  const logado = !!session || conexoesEmTeste() || gtasksTesting();
  return (
    <div className="screen no-nav" data-testid="integracoes-screen">
      <PageHead title="Integrações" withDate={false} />
      <p className="small muted" style={{ marginTop: 0 }}>Você conecta as suas próprias contas. As chaves ficam no servidor, só para a sua conta, e somem ao desconectar.</p>
      {!logado ? (
        <section className="block b-paper"><p style={{ marginTop: 0 }}>Entre com Google para conectar seus aplicativos. Importar arquivos funciona sem conta.</p>
          <button className="btn btn-ink btn-sm" onClick={() => signInWithGoogle().catch((e) => toast(e.message, undefined, 'error'))}>Entrar com Google</button></section>
      ) : <Conexoes />}

      {(on.has('treino') || on.has('dieta')) && <h2 className="set-group">Por arquivo</h2>}
      {on.has('treino') && <button className="lib-item" onClick={() => fit.current?.click()}><span className="lib-icon" style={{ background: 'var(--blue)' }}><FileUp size={20} /></span><span className="grow"><b>Treinos do relógio</b><br /><span className="small muted">Arquivos .fit ou .zip de qualquer marca</span></span></button>}
      {on.has('dieta') && <button className="lib-item" onClick={() => csv.current?.click()} data-testid="ig-csv"><span className="lib-icon" style={{ background: 'var(--honey)' }}><Utensils size={20} /></span><span className="grow"><b>Histórico de dieta</b><br /><span className="small muted">CSV do MyFitnessPal, Cronometer ou Lose It</span></span></button>}
      <input ref={fit} type="file" accept=".fit,.zip,application/octet-stream,application/zip" multiple hidden onChange={async (e) => { const fs = e.target.files ? Array.from(e.target.files) : []; e.target.value = ''; if (fs.length) { await importFitFiles(fs, s.ftp); nav('/treino'); } }} />
      <input ref={csv} type="file" accept=".csv,text/csv" hidden data-testid="ig-csv-input" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { toast(await importarDieta(f), undefined, 'default', { important: true }); } catch (x: any) { toast(x.message, undefined, 'error'); } }} />

      <h2 className="set-group">Ainda não dá para conectar</h2>
      <Fold title="Strava, Health Connect, Fitbit e Apple Saúde" icon={<Hourglass size={19} />} summary="Por que, e o que fazer no lugar" testId="ig-ainda">
        <p className="small" style={{ marginTop: 4 }}><b>Strava:</b> {semIA ? 'as regras deles limitam o que outros aplicativos podem fazer com os dados.' : 'as regras deles não permitem usar os dados com IA, e o Rittu depende dela.'} Conecte a origem do treino (Garmin, Zwift, Wahoo, Polar, Suunto, Coros) no intervals.icu.</p>
        <p className="small"><b>Health Connect e Apple Saúde:</b> só aplicativos instalados pela loja têm acesso. Entra em estudo com a versão para Android.</p>
        <p className="small" style={{ marginBottom: 0 }}><b>Fitbit e Google Saúde:</b> o Google exige uma revisão de segurança do aplicativo antes de liberar.</p>
      </Fold>
      <p className="tiny muted" style={{ marginTop: 14 }}><Activity size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />Uma conexão que falha tenta de novo sozinha e não atrapalha o resto do app.</p>
    </div>
  );
}
