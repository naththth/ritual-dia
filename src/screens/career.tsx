import { Acao, useOcupado } from '../ui/acao';
import { DicaDaArea } from '../ui/Guia';
import { useSemIA } from '../ui/semia';
import { UndoSlot } from '../ui/ui';
import { deleteRecord } from '../domain/actions';
// Área Carreira: trabalho atual, marca pessoal, conquistas, oportunidades e desenvolvimento, com a especialista de carreira.
import { get as getRecord } from '../db/db';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Award, BellRing, BookOpen, Check, ChevronDown, ExternalLink, Newspaper, Plus, RefreshCw, Sparkles, Trash2, Zap, FileText } from 'lucide-react';
import { useAll, useRecord, useSettings } from '../db/hooks';
import { create, remove, update, upsert } from '../db/db';
import { addDays, shortLabel, todayKey, weekStart, type DateKey } from '../lib/dates';
import { CAREER_ID, DEV_TYPE, isWork, OPP_STAGE, OPP_TYPE, WORK_FALLBACK, loadPicks, pickId } from '../domain/career';
import { aiAvailable } from '../domain/ai';
import { gtasksTesting, NOME_APP, PERSONAL_CAT, refreshGoogleTasks, useGTasks } from '../domain/gtasks';
import { connectGoogleTasks, useSync } from '../sync/sync';
import { AreaPage } from './areas';
import { TaskRow, TaskSheet } from './tasks';
import { BrandPosts } from './brand';
import { MenuButton } from './common';
import { Chip } from '../ui/ui';
import { abrirCalendario } from '../lib/aparelho';
import { haptic, toast, useApp } from '../state/store';
import type { CareerBase, DevItem, Opp, PickLink, Task } from '../db/types';

const ask = (text: string) => useApp.getState().setAsk({ domain: 'career' as any, text });

/* ---------- Captura rápida (aba de trabalho e tela própria para o PC) ---------- */
export function QuickAdd({ categoryId, alt, autoFocus, onAdded }: { categoryId?: string; alt?: { id: string; label: string }[]; autoFocus?: boolean; onAdded?: (t: Task) => void }) {
  const today = todayKey();
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<DateKey | null>(today);
  const [time, setTime] = useState('');
  const [high, setHigh] = useState(false);
  const [cat, setCat] = useState(categoryId);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setCat(categoryId), [categoryId]);
  const add = async () => {
    if (!title.trim() || !cat) return;
    const t = await create('task', { title: title.trim(), categoryId: cat, priority: high ? 'alta' : 'media', status: 'pendente', tags: [], subtasks: [], history: [{ at: Date.now(), text: 'Criada' }], plannedDate: day, remindAt: day && time ? time : undefined } as any);
    haptic(); toast(time && day ? `Anotado. Lembro ${day === today ? 'hoje' : shortLabel(day)} às ${time}` : 'Anotado');
    setTitle(''); setTime(''); setHigh(false); ref.current?.focus();
    onAdded?.(t);
  };
  return (
    <div className="qa" data-testid="quick-add">
      <div className="qa-row">
        <input ref={ref} autoFocus={autoFocus} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} placeholder="O que precisa ser feito?" aria-label="Nova tarefa" data-testid="qa-title" />
        <Acao className="btn btn-ink qa-go" onClick={() => add()} aria-label="Adicionar" data-testid="qa-add"><Plus size={20} /></Acao>
      </div>
      <div className="chips qa-opts">
        {alt && alt.map((a) => <Chip key={a.id} on={cat === a.id} onClick={() => setCat(a.id)}>{a.label}</Chip>)}
        {alt && <span className="qa-sep" />}
        <Chip on={day === today} onClick={() => setDay(today)}>Hoje</Chip>
        <Chip on={day === addDays(today, 1)} onClick={() => setDay(addDays(today, 1))}>Amanhã</Chip>
        <label className={`chip ${day && day > addDays(today, 1) ? 'on' : ''}`} style={{ position: 'relative' }}>
          {day && day > addDays(today, 1) ? shortLabel(day) : 'Outro dia'}
          <input type="date" value={day ?? ''} onChange={(e) => setDay(e.target.value || null)} onClick={abrirCalendario} style={{ position: 'absolute', inset: 0, opacity: 0, minHeight: 0 }} aria-label="Escolher dia" />
        </label>
        <Chip on={!day} onClick={() => setDay(null)}>Sem dia</Chip>
        {day && <label className={`chip qa-time ${time ? 'on' : ''}`}><BellRing size={14} /><input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Lembrar às" data-testid="qa-time" /></label>}
        <Chip on={high} onClick={() => setHigh(!high)}><Zap size={14} /> Prioridade</Chip>
      </div>
    </div>
  );
}

/* ---------- Trabalho ---------- */
/* ---------- Google Tasks: onde as tarefas vivem (listas Pessoal e DBC); aqui só a situação da conexão ---------- */
export function GTasksStatus() {
  const session = useSync((s) => s.session);
  const saved = useSync((s) => s.gtasksSaved);
  const { state, last, error } = useGTasks();
  const [busy, setBusy] = useState(false);
  const app = useSettings()?.tasksApp ?? 'google';
  const nome = NOME_APP[app];
  const testing = gtasksTesting();
  const trabalho = useRecord<'careerbase'>(CAREER_ID)?.workName ?? WORK_FALLBACK;
  // Abrir a tela traz o que ela anotou no PC.
  useEffect(() => { refreshGoogleTasks(); }, [session]);
  useEffect(() => { if (saved === true) toast('Google Tasks conectado'); else if (saved === false) toast('Não consegui guardar a conexão com o Google Tasks. Tente de novo.', undefined, 'error'); }, [saved]);
  if (!session && !testing) return null;
  const connect = async () => { setBusy(true); try { await connectGoogleTasks(); } catch (e) { toast((e as Error).message, undefined, 'error'); setBusy(false); } };
  if (app === 'ritual') return null;
  if (state === 'not_connected' && app === 'todoist') return <p className="small muted gt-line" data-testid="gtasks-status">O Todoist foi desconectado. Conecte de novo em <a className="lk" href="#/integracoes">Integrações</a>.</p>;
  if (state === 'not_connected') return (
    <section className="block b-paper gt" data-testid="gtasks-connect-card">
      <p className="small muted" style={{ marginTop: 0 }}>Suas tarefas passam a viver no Google Tasks, nas listas Pessoal e {trabalho}, e dá para ver e anotar também pelo Gmail no PC. Você entra de novo com o Google uma vez para autorizar.</p>
      <Acao className="pill-act pa-ghost" disabled={busy} onClick={() => connect()} data-testid="gtasks-connect">{busy ? 'Abrindo o Google…' : 'Conectar Google Tasks'}</Acao>
      <a className="link small" href="#/integracoes" style={{ marginLeft: 12 }}>Uso outro app</a>
    </section>
  );
  if (state === 'not_configured') return <p className="small muted gt-line" data-testid="gtasks-status">A conexão com o Google Tasks está quase pronta: falta concluir a configuração no servidor.</p>;
  const hhmm = last ? new Date(last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <div className="gt-line" data-testid="gtasks-status">
      <span className={`small ${state === 'error' ? 'gt-err' : 'muted'}`}>
        {state === 'syncing' ? `Sincronizando com o ${nome}…` : state === 'error' ? error : last ? `No ${nome} - atualizado às ${hhmm}` : `No ${nome}`}
      </span>
      <Acao className="link small" disabled={state === 'syncing'} onClick={() => refreshGoogleTasks()} data-testid="gtasks-reload">Atualizar</Acao>
    </div>
  );
}

export function CareerWorkPage() {
  const semIA = useSemIA();
  const base = useRecord<'careerbase'>(CAREER_ID);
  const tasks = useAll('task');
  const cats = useAll('category');
  const wins = useAll('win');
  const [open, setOpen] = useState<Task | undefined>();
  const [sheet, setSheet] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const today = todayKey();
  const ws = weekStart(today);
  if (base === undefined || !tasks || !cats || !wins) return <AreaPage area="carreira" testId="area-carreira"><div /></AreaPage>;
  if (!base?.workCategoryId) return <AreaPage area="carreira" testId="area-carreira"><WorkSetup /></AreaPage>;
  const work = tasks.filter((t) => isWork(t, base));
  const pend = work.filter((t) => t.status === 'pendente');
  const now = pend.filter((t) => t.plannedDate && t.plannedDate <= today).sort((a, b) => (a.priority === 'alta' ? -1 : 0) - (b.priority === 'alta' ? -1 : 0));
  const next = pend.filter((t) => t.plannedDate && t.plannedDate > today).sort((a, b) => a.plannedDate!.localeCompare(b.plannedDate!));
  const loose = pend.filter((t) => !t.plannedDate);
  const doneWeek = work.filter((t) => t.status === 'concluida' && t.completedDate && t.completedDate >= ws).sort((a, b) => (b.completedDate ?? '').localeCompare(a.completedDate ?? ''));
  const openTask = (t: Task) => { setOpen(t); setSheet(true); };
  const Section = ({ title, list, plan }: { title: string; list: Task[]; plan?: boolean }) => list.length ? (
    <>
      <h2 className="section-title">{title} <span className="muted small num">{list.length}</span></h2>
      <div className="list">{list.map((t) => <TaskRow key={t.id} t={t} cats={cats} date={today} onOpen={() => openTask(t)} showPlan={plan} />)}</div>
    </>
  ) : null;
  return (
    <AreaPage area="carreira" testId="area-carreira">
      <DicaDaArea area="carreira" />
      <div className="cr-stats">
        <div className="cr-stat"><b className="num">{now.length}</b><span>para hoje</span></div>
        <div className="cr-stat"><b className="num">{doneWeek.length}</b><span>entregues na semana</span></div>
      </div>
      <QuickAdd categoryId={base.workCategoryId} />
      <GTasksStatus />
      <Section title="Hoje e atrasadas" list={now} />
      <Section title="Próximos dias" list={next} />
      <Section title="Sem dia" list={loose} plan />
      {!pend.length && <p className="muted" style={{ margin: '18px 2px' }}>Nada pendente no {base.workName ?? WORK_FALLBACK.toLowerCase()}. Anote acima.</p>}
      {doneWeek.length > 0 && <>
        <button className="link cr-more" onClick={() => setShowDone(!showDone)} data-testid="work-done-toggle"><ChevronDown size={15} style={{ transform: showDone ? 'rotate(180deg)' : undefined }} /> Entregues na semana ({doneWeek.length})</button>
        {showDone && <div className="list">{doneWeek.map((t) => (
          <div key={t.id} className="row-item done">
            <span className="grow"><div className="t">{t.title}</div><div className="s">{t.completedDate && shortLabel(t.completedDate)}</div></span>
          </div>
        ))}</div>}
      </>}
      {!semIA && <button className="pill-act pa-rose" style={{ marginTop: 18 }} onClick={() => ask('Me ajuda a priorizar o trabalho desta semana')}><Sparkles size={15} /> Priorizar a semana com a especialista</button>}
      <UndoSlot scope="task" />
      <TaskSheet open={sheet} onClose={() => setSheet(false)} task={open} defaults={{ categoryId: base.workCategoryId }} />
    </AreaPage>
  );
}

/** Nome do trabalho: vira o nome da aba e a categoria das tarefas de trabalho. */
export async function definirTrabalho(nome: string) {
  const n = nome.trim();
  if (!n) return;
  const id = 'cat:trabalho';
  await upsert('category', id, { name: `Trabalho ${n}`, labels: { alta: 'Urgente', media: 'Importante', baixa: 'Quando der' }, subcategories: ['Entregas', 'Reuniões', 'Equipe', 'Comercial'], order: 0 } as any);
  await upsert('careerbase', CAREER_ID, { workName: n, workCategoryId: id } as any);
}

function WorkSetup() {
  const [name, setName] = useState('');
  const go = () => definirTrabalho(name);
  return (
    <div className="block b-paper">
      <b>Onde você trabalha hoje?</b>
      <p className="small muted">Vira o nome da aba e a categoria das tarefas de trabalho.</p>
      <div className="row" style={{ gap: 8, marginTop: 8 }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da empresa" /><Acao className="btn btn-ink btn-sm" style={{ whiteSpace: 'nowrap', flexShrink: 0 }} onClick={() => go()}>Usar este nome</Acao></div>
    </div>
  );
}

/* ---------- Marca ---------- */
const BASE_FIELDS: { k: keyof CareerBase; label: string; hint: string; rows?: number }[] = [
  { k: 'posicionamento', label: 'Posicionamento', hint: 'Em uma ou duas frases: o que você faz de diferente e para quem.', rows: 3 },
  { k: 'publico', label: 'Para quem você fala', hint: 'Quem você quer que leia e lembre de você.', rows: 2 },
  { k: 'pilares', label: 'Pilares de conteúdo', hint: 'Os 3 ou 4 temas a que você volta sempre.', rows: 4 },
  { k: 'tom', label: 'Tom de voz', hint: 'Como você soa quando escreve.', rows: 3 },
  { k: 'evitar', label: 'O que evitar', hint: 'O que não é você.', rows: 2 },
  { k: 'bio', label: 'Bio curta', hint: 'A frase do topo do perfil.', rows: 2 },
  { k: 'objetivo', label: 'Onde quer chegar', hint: 'O próximo passo de carreira.', rows: 2 },
  { k: 'assinatura', label: 'Assinatura', hint: 'Como você assina.', rows: 1 }
];
export function CareerBrandPage() {
  const semIA = useSemIA();
  const base = useRecord<'careerbase'>(CAREER_ID);
  const [edit, setEdit] = useState(false);
  const filled = base ? BASE_FIELDS.filter((f) => String(base[f.k] ?? '').trim()).length : 0;
  const save = (k: keyof CareerBase, v: string) => upsert('careerbase', CAREER_ID, { [k]: v.trim() || undefined } as any);
  return (
    <AreaPage area="carreira" testId="area-carreira-marca">
      <section className="block b-paper cr-base" data-testid="brand-base">
        <div className="row between"><b>Base da marca</b><span className="small muted num">{filled} de {BASE_FIELDS.length}</span></div>
        {!edit && base?.posicionamento && <p className="cr-quote">{base.posicionamento}</p>}
        {!edit && base?.pilares && <div className="chips" style={{ marginTop: 6 }}>{base.pilares.split(/\n|;/).map((x) => x.replace(/^[-•]\s*/, '').trim()).filter(Boolean).map((x) => <span key={x} className="chip">{x}</span>)}</div>}
        {edit && BASE_FIELDS.map((f) => (
          <label key={f.k} className="cr-field">
            <span className="label">{f.label}</span>
            <span className="small muted">{f.hint}</span>
            <textarea rows={f.rows ?? 2} defaultValue={String(base?.[f.k] ?? '')} onBlur={(e) => void save(f.k, e.target.value)} data-testid={`base-${f.k}`} />
          </label>
        ))}
        <button className="link" style={{ marginTop: 8 }} onClick={() => setEdit(!edit)} data-testid="base-edit">{edit ? 'Pronto' : filled ? 'Editar a base' : 'Preencher a base'}</button>
        <p className="small muted" style={{ marginTop: 6 }}>{semIA ? 'Sua referência na hora de escrever. Cole aqui o que já definiu para a sua marca.' : 'A especialista usa esta base para escrever no seu tom. Cole aqui o que estiver no seu projeto de marca.'}</p>
      </section>
      <BrandPosts />
      {!semIA && <button className="pill-act pa-rose" style={{ marginTop: 18 }} onClick={() => ask('Transforma a próxima pauta em post no meu tom')}><Sparkles size={15} /> Escrever um post com a especialista</button>}
    </AreaPage>
  );
}

/* ---------- Conquistas ---------- */
export function CareerWinsPage() {
  const semIA = useSemIA();
  const wins = useAll('win');
  const [title, setTitle] = useState('');
  const [impact, setImpact] = useState('');
  const [where, setWhere] = useState<'trabalho' | 'fora'>('trabalho');
  const [openId, setOpenId] = useState<string>();
  if (!wins) return <AreaPage area="carreira" testId="area-carreira-conquistas"><div /></AreaPage>;
  const add = async () => { if (!title.trim()) return; await create('win', { title: title.trim(), impact: impact.trim() || undefined, date: todayKey(), where } as any); setTitle(''); setImpact(''); haptic(); toast('Conquista guardada'); };
  const list = [...wins].sort((a, b) => b.date.localeCompare(a.date));
  const byMonth = list.reduce<Record<string, typeof list>>((m, w) => { const k = w.date.slice(0, 7); (m[k] ??= []).push(w); return m; }, {});
  const monthName = (k: string) => new Date(`${k}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return (
    <AreaPage area="carreira" testId="area-carreira-conquistas">
      <section className="block b-paper">
        <b>O que você entregou?</b>
        <p className="small muted">Uma linha e, se tiver, o número. Vira matéria-prima para avaliação, entrevista e post.</p>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: estruturei o funil de prospecção da área" style={{ marginTop: 8 }} data-testid="win-title" />
        <input value={impact} onChange={(e) => setImpact(e.target.value)} placeholder="Impacto: +30% de reuniões qualificadas no trimestre" style={{ marginTop: 8 }} data-testid="win-impact" />
        <div className="row between" style={{ marginTop: 8 }}>
          <div className="chips"><Chip on={where === 'trabalho'} onClick={() => setWhere('trabalho')}>No trabalho</Chip><Chip on={where === 'fora'} onClick={() => setWhere('fora')}>Fora dele</Chip></div>
          <Acao className="btn btn-ink btn-sm" onClick={() => add()} disabled={!title.trim()} data-testid="win-add">Guardar</Acao>
        </div>
      </section>
      {Object.entries(byMonth).map(([k, ws]) => (
        <div key={k}>
          <h2 className="section-title" style={{ textTransform: 'capitalize' }}>{monthName(k)} <span className="muted small num">{ws.length}</span></h2>
          <div className="list">{ws.map((w) => (
            <div key={w.id} className="row-item cr-win" data-testid="win-row">
              <span className="cr-win-ic"><Award size={18} /></span>
              <button className="grow tap" onClick={() => setOpenId(openId === w.id ? undefined : w.id)}>
                <div className="t">{w.title}</div>
                <div className="s">{shortLabel(w.date)}{w.impact ? ` - ${w.impact}` : ''}</div>
              </button>
              {openId === w.id && <button className="icon-btn" aria-label="Apagar" onClick={() => void remove(w.id)}><Trash2 size={17} /></button>}
            </div>
          ))}</div>
          {openId && ws.some((w) => w.id === openId) && <ImpactEdit id={openId} value={ws.find((w) => w.id === openId)?.impact} />}
        </div>
      ))}
      {!list.length && <p className="muted" style={{ margin: '18px 2px' }}>Comece pelo que saiu esta semana. Uma linha por conquista.</p>}
      {!semIA && list.length > 0 && <button className="pill-act pa-rose" style={{ marginTop: 18 }} onClick={() => ask('Monta minha narrativa de conquistas dos últimos 6 meses, pronta para avaliação e entrevista')}><Sparkles size={15} /> Montar minha narrativa</button>}
    </AreaPage>
  );
}
function ImpactEdit({ id, value }: { id: string; value?: string }) {
  return <input key={id} defaultValue={value ?? ''} placeholder="Impacto (número, resultado)" onBlur={(e) => void update<'win'>(id, { impact: e.target.value.trim() || undefined })} style={{ marginTop: 6 }} />;
}

/* ---------- Oportunidades ---------- */
export function CareerOppsPage() {
  const semIA = useSemIA();
  const opps = useAll('opp');
  const [title, setTitle] = useState('');
  const [org, setOrg] = useState('');
  const [type, setType] = useState<Opp['type']>('vaga');
  const [openId, setOpenId] = useState<string>();
  const [closed, setClosed] = useState(false);
  if (!opps) return <AreaPage area="carreira" testId="area-carreira-oportunidades"><div /></AreaPage>;
  const add = async () => { if (!title.trim()) return; await create('opp', { title: title.trim(), org: org.trim() || undefined, type, stage: 'mapeada' } as any); setTitle(''); setOrg(''); haptic(); };
  const live = opps.filter((o) => o.stage !== 'encerrada').sort((a, b) => (a.nextDate ?? '9').localeCompare(b.nextDate ?? '9'));
  const done = opps.filter((o) => o.stage === 'encerrada');
  const today = todayKey();
  const Row = ({ o }: { o: Opp }) => (
    <div className="cr-opp" data-testid="opp-row">
      <button className="row between tap" style={{ width: '100%', textAlign: 'left', gap: 10 }} onClick={() => setOpenId(openId === o.id ? undefined : o.id)}>
        <span className="grow"><b>{o.title}</b>{o.org && <span className="muted"> - {o.org}</span>}<br />
          <span className="small muted">{OPP_TYPE[o.type]} - {OPP_STAGE[o.stage]}{o.next ? ` - ${o.next}` : ''}{o.nextDate ? ` até ${shortLabel(o.nextDate)}` : ''}</span></span>
        {o.nextDate && o.nextDate <= today && o.stage !== 'encerrada' && <span className="prio alta">Agora</span>}
      </button>
      {openId === o.id && <div className="cr-opp-edit">
        <div className="chips">{Object.entries(OPP_STAGE).map(([k, v]) => <Chip key={k} on={o.stage === k} onClick={() => void update<'opp'>(o.id, { stage: k as Opp['stage'] })}>{v}</Chip>)}</div>
        <input defaultValue={o.next ?? ''} placeholder="Próximo passo" onBlur={(e) => void update<'opp'>(o.id, { next: e.target.value.trim() || undefined })} />
        <input type="date" defaultValue={o.nextDate ?? ''} onChange={(e) => void update<'opp'>(o.id, { nextDate: e.target.value || undefined })} aria-label="Até quando" />
        <textarea rows={2} defaultValue={o.note ?? ''} placeholder="Notas: quem, o que falaram, salário, modelo" onBlur={(e) => void update<'opp'>(o.id, { note: e.target.value.trim() || undefined })} />
        <div className="row between">
          {semIA ? <span /> : <button className="pill-act pa-rose" onClick={() => ask(`Me prepara para a próxima etapa de: ${o.title}${o.org ? ` (${o.org})` : ''}`)}><Sparkles size={14} /> Preparar com a especialista</button>}
          <button className="icon-btn" aria-label="Apagar" onClick={() => void remove(o.id)}><Trash2 size={17} /></button>
        </div>
      </div>}
    </div>
  );
  return (
    <AreaPage area="carreira" testId="area-carreira-oportunidades">
      <section className="block b-paper">
        <div className="chips">{Object.entries(OPP_TYPE).map(([k, v]) => <Chip key={k} on={type === k} onClick={() => setType(k as Opp['type'])}>{v}</Chip>)}</div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={type === 'contato' ? 'Quem' : 'Cargo ou assunto'} style={{ marginTop: 8 }} data-testid="opp-title" />
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Empresa" style={{ flex: 1 }} />
          <Acao className="btn btn-ink btn-sm" onClick={() => add()} disabled={!title.trim()} data-testid="opp-add">Adicionar</Acao>
        </div>
      </section>
      <div className="list">{live.map((o) => <Row key={o.id} o={o} />)}</div>
      {!live.length && <p className="muted" style={{ margin: '18px 2px' }}>Processos, conversas e contatos de rede, cada um com o próximo passo e a data.</p>}
      {done.length > 0 && <>
        <button className="link cr-more" onClick={() => setClosed(!closed)}><ChevronDown size={15} /> Encerradas ({done.length})</button>
        {closed && <div className="list">{done.map((o) => <Row key={o.id} o={o} />)}</div>}
      </>}
    </AreaPage>
  );
}

/* ---------- Desenvolvimento ---------- */
const DEV_NEXT: Record<DevItem['status'], DevItem['status']> = { quero: 'fazendo', fazendo: 'feito', feito: 'quero' };
const DEV_STATUS: Record<DevItem['status'], string> = { quero: 'Quero', fazendo: 'Fazendo', feito: 'Feito' };
/* ---------- Curadoria da semana: notícia, artigo e livro ---------- */
function PickLinkCard({ kind, p }: { kind: 'noticia' | 'artigo'; p: PickLink }) {
  return (
    <a className="pick" href={p.url} target="_blank" rel="noopener noreferrer" data-testid={`pick-${kind}`}>
      <span className="pick-kicker">{kind === 'noticia' ? <><Newspaper size={14} /> Notícia</> : <><FileText size={14} /> Artigo</>}</span>
      <b className="pick-title">{p.titulo}</b>
      <span className="small muted">{[p.fonte, p.data && /^\d{4}-\d{2}-\d{2}$/.test(p.data) ? shortLabel(p.data) : p.data].filter(Boolean).join(' - ')}</span>
      {p.resumo && <span className="small">{p.resumo}</span>}
      {p.porque && <span className="small pick-why">{p.porque}</span>}
      <span className="pick-go">{p.verificado === false ? 'Buscar o texto' : 'Ler'} <ExternalLink size={14} /></span>
    </a>
  );
}

function DevPicks() {
  const semIA = useSemIA();
  const week = weekStart(todayKey());
  const pick = useRecord<'devpick'>(pickId(week));
  const books = useAll('book');
  const [busy, setBusy] = useOcupado(`curadoria:${week}`);
  const [err, setErr] = useState('');
  const tried = useRef(false);
  const run = async (force: boolean) => {
    setBusy(true); setErr('');
    try { await loadPicks(force); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  // Primeira visita da semana: a especialista já traz as sugestões, sem precisar pedir.
  useEffect(() => {
    if (pick !== null || tried.current || !aiAvailable()) return;
    // Espera a sincronização trazer as sugestões que já existem antes de pedir uma busca nova.
    const t = setTimeout(async () => { if (tried.current) return; const cur = await getRecord<'devpick'>(pickId(week)); if (!cur) { tried.current = true; void run(false); } }, 2500);
    return () => clearTimeout(t);
  }, [pick]);
  const history = (useAll('devpick') ?? []).filter((p) => !p.deleted && p.week < week).sort((a, b) => b.week.localeCompare(a.week)).slice(0, 6);
  if (pick === undefined || !books) return null;
  const has = pick && !pick.deleted && (pick.noticia || pick.artigo || pick.livro);
  if (semIA && !has) return null; // as sugestões da semana são da IA
  const lv = has ? pick!.livro : undefined;
  const inList = lv && books.some((b) => !b.deleted && (b.googleId && b.googleId === lv.googleId || b.title.toLowerCase() === lv.titulo.toLowerCase()));
  const want = async () => {
    if (!lv) return;
    await create('book', { title: lv.titulo, authors: lv.authors?.length ? lv.authors : lv.autor ? [lv.autor] : [], cover: lv.cover, pages: lv.pages, googleId: lv.googleId, isbn: lv.isbn, status: 'quero_ler', quotes: [] } as any);
    haptic(); toast('Foi para Quero ler, na Leitura');
  };
  return (
    <>
    <section className="block b-paper" data-testid="dev-picks">
      <div className="bh"><h2>Para esta semana</h2>{has && !semIA && <Acao className="link small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} disabled={busy} onClick={() => run(true)} data-testid="picks-again"><RefreshCw size={14} /> {busy ? 'Buscando…' : 'Outras'}</Acao>}</div>
      {!has && busy && <div className="picks-skel" aria-hidden><i /><i /><i /></div>}
      {!has && busy && <p className="small muted" style={{ marginTop: 0 }}>A especialista está buscando na web uma notícia, um artigo e um livro para você. Leva cerca de um minuto; pode sair da tela que as sugestões ficam guardadas.</p>}
      {!has && !busy && <>
        <p className="small muted" style={{ marginTop: 0 }}>Toda semana a especialista traz uma notícia, um artigo e um livro ligados aos seus pilares e ao seu momento.</p>
        {aiAvailable() ? <Acao className="pill-act pa-rose" onClick={() => run(false)} data-testid="picks-load"><Sparkles size={15} /> Buscar as sugestões</Acao> : <p className="small muted">Entre com Google para receber as sugestões.</p>}
      </>}
      {err && <p className="small" style={{ color: 'var(--alert)' }}>{err}</p>}
      {has && <div className="picks">
        {pick!.noticia && <PickLinkCard kind="noticia" p={pick!.noticia} />}
        {pick!.artigo && <PickLinkCard kind="artigo" p={pick!.artigo} />}
        {lv && <div className="pick pick-book" data-testid="pick-livro">
          <span className="pick-kicker"><BookOpen size={14} /> Livro</span>
          <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
            {lv.cover ? <img className="pick-cover" src={lv.cover} alt="" /> : <span className="pick-cover nocover">{lv.titulo.charAt(0)}</span>}
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <b className="pick-title">{lv.titulo}</b>
              <span className="small muted">{[lv.authors?.join(', ') || lv.autor, lv.ano].filter(Boolean).join(' - ')}</span>
            </span>
          </div>
          {lv.sinopse && <span className="small">{lv.sinopse}</span>}
          {lv.porque && <span className="small pick-why">{lv.porque}</span>}
          {inList ? <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Check size={14} /> Está na sua Leitura</span>
            : <Acao className="pill-act pa-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => want()} data-testid="pick-want"><Plus size={15} /> Quero ler</Acao>}
        </div>}
      </div>}
    </section>
    {history.length > 0 && (
      <section className="dev-hist" data-testid="dev-history">
        <h2 className="sec-h">Semanas anteriores</h2>
        {history.map((h) => (
          <div key={h.id} className="dh-week">
            <span className="dh-k">Semana de {shortLabel(h.week)}</span>
            {h.noticia && <a className="dh-row" href={h.noticia.url} target="_blank" rel="noopener noreferrer"><span className="dh-ic n"><Newspaper size={16} /></span><span className="grow"><b>{h.noticia.titulo}</b><span className="small muted">{h.noticia.fonte}</span></span><ExternalLink size={15} /></a>}
            {h.artigo && <a className="dh-row" href={h.artigo.url} target="_blank" rel="noopener noreferrer"><span className="dh-ic a"><FileText size={16} /></span><span className="grow"><b>{h.artigo.titulo}</b><span className="small muted">{h.artigo.fonte}</span></span><ExternalLink size={15} /></a>}
            {h.livro && <div className="dh-row"><span className="dh-ic l">{h.livro.cover ? <img src={h.livro.cover} alt="" /> : <BookOpen size={16} />}</span><span className="grow"><b>{h.livro.titulo}</b><span className="small muted">{h.livro.autor ?? h.livro.authors?.join(', ')}</span></span></div>}
          </div>
        ))}
      </section>
    )}
    </>
  );
}

export function CareerGrowPage() {
  const items = useAll('devitem');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<DevItem['type']>('meta');
  if (!items) return <AreaPage area="carreira" testId="area-carreira-crescer"><div /></AreaPage>;
  const add = async () => { if (!title.trim()) return; await create('devitem', { title: title.trim(), type, status: 'quero' } as any); setTitle(''); haptic(); };
  return (
    <AreaPage area="carreira" testId="area-carreira-crescer">
      <DevPicks />
      <section className="block b-paper" style={{ marginTop: 14 }}>
        <div className="chips">{Object.entries(DEV_TYPE).map(([k, v]) => <Chip key={k} on={type === k} onClick={() => setType(k as DevItem['type'])}>{v}</Chip>)}</div>
        <div className="row" style={{ gap: 8, marginTop: 8 }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} placeholder={type === 'meta' ? 'Ex.: liderar uma área de receita até 2027' : 'O quê'} style={{ flex: 1 }} data-testid="dev-title" />
          <Acao className="btn btn-ink btn-sm" onClick={() => add()} disabled={!title.trim()} data-testid="dev-add">Adicionar</Acao>
        </div>
      </section>
      <UndoSlot scope="devitem" />
      {(['fazendo', 'quero', 'feito'] as const).map((st) => {
        const list = items.filter((x) => x.status === st);
        return list.length ? (
          <div key={st}>
            <h2 className="section-title">{DEV_STATUS[st]} <span className="muted small num">{list.length}</span></h2>
            <div className="list">{list.map((x) => (
              <div key={x.id} className={`row-item ${st === 'feito' ? 'done' : ''}`} data-testid="dev-row">
                <span className="grow"><div className="t">{x.title}</div><div className="s">{DEV_TYPE[x.type]}</div></span>
                <Acao className="pill-act pa-blue" onClick={() => update<'devitem'>(x.id, { status: DEV_NEXT[x.status] })}>{st === 'quero' ? 'Comecei' : st === 'fazendo' ? <><Check size={14} /> Concluí</> : 'Reabrir'}</Acao>
                {st === 'feito' && <Acao className="icon-btn" aria-label="Apagar" onClick={() => deleteRecord(x.id, `${x.title} apagado`, 'devitem')}><Trash2 size={17} /></Acao>}
              </div>
            ))}</div>
          </div>
        ) : null;
      })}
      {!items.length && <p className="muted" style={{ margin: '18px 2px' }}>Metas do ano, cursos, leituras, eventos e competências que você quer construir.</p>}
    </AreaPage>
  );
}

/* ---------- Captura rápida: tela própria, pensada para o PC ---------- */
export function CaptureScreen() {
  const base = useRecord<'careerbase'>(CAREER_ID);
  const cats = useAll('category');
  const tasks = useAll('task');
  const settings = useSettings();
  const nav = useNavigate();
  const [recent, setRecent] = useState<string[]>([]);
  if (!cats || base === undefined || !settings) return <div className="screen no-nav" />;
  const work = base?.workCategoryId;
  const personal = cats.find((c) => c.id === PERSONAL_CAT && !c.archived)?.id ?? cats.find((c) => c.id !== work && !c.archived)?.id;
  const alt = [work && { id: work, label: base?.workName ?? WORK_FALLBACK }, personal && { id: personal, label: 'Pessoal' }].filter(Boolean) as { id: string; label: string }[];
  const shown = (tasks ?? []).filter((t) => recent.includes(t.id));
  return (
    <div className="screen no-nav capture" data-testid="capture-screen">
      <div className="cap-head"><MenuButton /><b>Captura rápida</b><button className="link small" style={{ marginLeft: 'auto' }} onClick={() => nav('/carreira')}>Abrir a Carreira</button></div>
      <QuickAdd categoryId={work ?? personal} alt={alt} autoFocus onAdded={(t) => setRecent((r) => [t.id, ...r].slice(0, 8))} />
      <p className="small muted" style={{ margin: '10px 2px' }}>Enter anota. Com horário, chega como notificação no celular no dia marcado.</p>
      {shown.length > 0 && <div className="list">{shown.map((t) => (
        <div key={t.id} className="row-item"><span className="grow"><div className="t">{t.title}</div><div className="s">{cats.find((c) => c.id === t.categoryId)?.name}{t.plannedDate ? ` - ${shortLabel(t.plannedDate)}` : ''}{t.remindAt ? ` às ${t.remindAt}` : ''}</div></span><Check size={18} /></div>
      ))}</div>}
    </div>
  );
}
