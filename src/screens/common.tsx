import { cloneElement, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { marcarVolta } from '../ui/Roteador';
import { ArrowLeft, BookOpen, Brain, Briefcase, ChevronLeft, ChevronRight, Droplet, Dumbbell, House, ListChecks, Menu, Newspaper, Plus, Sparkles, Target, Utensils, Activity, ChartNoAxesColumn, Scale } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useModulos, useSettings } from '../db/hooks';
import { barraDe, moduloDaRota, moduloInfo } from '../domain/modulos';
import type { ModuleId } from '../db/types';
import { useApp } from '../state/store';
import { addDays, isoWeekday, longDate, shortLabel, todayKey, weekDays, WEEKDAY_LETTER, WEEKDAY_LONG, dayNum, type DateKey } from '../lib/dates';
import { factDots, useFacts } from '../domain/facts';
import { useSync } from '../sync/sync';
import { whenHistoryIdle } from '../ui/ui';
import { Wordmark } from '../ui/Brand';
import { AnelDoDia } from './anel-dia';

export function SyncDot() {
  const { state, session } = useSync();
  const map: Record<string, [string, string]> = {
    local: ['var(--ink-3)', 'Só neste aparelho'],
    offline: ['var(--honey-2)', 'Sem conexão: salvo no aparelho'],
    syncing: ['var(--blue-2)', 'Sincronizando'],
    synced: ['var(--ok)', 'Sincronizado'],
    pending: ['var(--honey-2)', 'Alterações a enviar'],
    error: ['var(--alert)', 'Erro ao sincronizar']
  };
  const now = session ? state : 'local';
  const [c, label] = map[now];
  const dot = <span className="sync-dot" style={{ background: c }} title={label} aria-label={label} role="img" />;
  // Com problema, o ponto sozinho não basta: diz o que houve.
  if (now !== 'offline' && now !== 'error') return dot;
  return <span className="sync-note">{dot}<span aria-hidden>{now === 'offline' ? 'Sem conexão' : 'Sem sincronizar'}</span></span>;
}

/** Abre o menu lateral (todas as áreas e telas). */
export function MenuButton() {
  return <button className="icon-btn menu-btn" aria-label="Abrir menu" onClick={() => useApp.getState().setMenu(true)} data-testid="nav-menu"><Menu size={24} /></button>;
}

const ICONE: Record<ModuleId, JSX.Element> = {
  treino: <Dumbbell size={22} />, dieta: <Utensils size={22} />, pele: <Sparkles size={22} />, mente: <Brain size={22} />, habitos: <Target size={22} />,
  tarefas: <ListChecks size={22} />, pauta: <Newspaper size={22} />, carreira: <Briefcase size={22} />, leitura: <BookOpen size={22} />, ciclo: <Droplet size={22} />
};
export const iconeModulo = (id: ModuleId, size = 22) => cloneElement(ICONE[id], { size });

/** Barra de baixo: uma faixa única, presa no rodapé e sempre visível. Até três atalhos (os módulos que a pessoa usa),
 *  Hoje no centro, sempre em destaque, e o + que abre Registrar. */
export function AddButton() {
  const loc = useLocation();
  const nav = useNavigate();
  const barra = barraDe(useSettings());
  const p = loc.pathname;
  const area = p === '/' ? 'hoje' : moduloDaRota(p) ?? '';
  const tab = (k: string, label: string, icon: JSX.Element, on: () => void) => (
    <button key={k} className={`bn-tab ${area === k ? 'on' : ''}`} aria-current={area === k ? 'page' : undefined} onClick={on} data-testid={`bn-${k}`}>
      {icon}<span>{label}</span>
    </button>
  );
  const abas = barra.map((id) => tab(id, moduloInfo(id).curto, ICONE[id], () => nav(moduloInfo(id).rota)));
  // Com três atalhos: dois, Hoje, um, +. Com menos, o Menu completa a conta para Hoje continuar no meio.
  if (abas.length !== 1 && abas.length !== 3) abas.push(tab('menu', 'Menu', <Menu size={22} />, () => useApp.getState().setMenu(true)));
  const meio = Math.ceil(abas.length / 2);
  return (
    <nav className="bottombar" aria-label="Navegação principal" style={{ gridTemplateColumns: `repeat(${abas.length + 2}, minmax(0, 1fr))` }}>
      {abas.slice(0, meio)}
      <button className={`bn-home ${area === 'hoje' ? 'on' : ''}`} aria-current={area === 'hoje' ? 'page' : undefined} aria-label="Hoje" onClick={() => nav('/')} data-testid="bn-hoje">
        <span className="bh-c"><House size={24} /></span><span>Hoje</span>
      </button>
      {abas.slice(meio)}
      <button className="bn-tab bn-add" aria-label="Registrar" onClick={() => useApp.getState().setReg(true)} data-testid="fab">
        <span className="ba-c"><Plus size={20} strokeWidth={2.6} /></span><span>Registrar</span>
      </button>
    </nav>
  );
}

export function TopBar({ right }: { right?: ReactNode }) {
  return (
    <div className="topbar">
      <span className="row" style={{ gap: 10 }}><MenuButton /><Wordmark /><SyncDot /></span>
      <span className="row" style={{ gap: 6 }}>
        {right}
      </span>
    </div>
  );
}

/** O único jeito de mudar de dia no app: a semana em pílulas, com setas de semana nas pontas.
 *  Cada tela pode pôr uma marca embaixo do número (feito, planejado, registros) e um rótulo acessível. */
export function DayStrip({ mark, aria, note }: { mark?: (d: DateKey, sel: boolean) => ReactNode; aria?: (d: DateKey) => string; note?: ReactNode }) {
  const { date, setDate } = useApp();
  const today = todayKey();
  const days = weekDays(date);
  return (
    <div className="daystrip">
      <div className="weekstrip ws2" role="group" aria-label="Semana">
        <button className="nav" aria-label="Semana anterior" onClick={() => setDate(addDays(date, -7))}><ChevronLeft size={18} /></button>
        {days.map((d) => (
          <button key={d} className={`wd ${d === date ? 'sel' : ''} ${d === today ? 'today' : ''}`} onClick={() => setDate(d)} aria-label={aria ? aria(d) : shortLabel(d)} aria-pressed={d === date}>
            <span className="n num">{dayNum(d)}</span>
            {WEEKDAY_LETTER[isoWeekday(d)]}
            <span className="dots">{mark?.(d, d === date)}</span>
          </button>
        ))}
        <button className="nav" aria-label="Próxima semana" onClick={() => setDate(addDays(date, 7))}><ChevronRight size={18} /></button>
      </div>
      {(date !== today || note) && (
        <div className="ds-foot">{note}{date !== today && <button className="today-pill" onClick={() => setDate(today)}>Voltar para hoje</button>}</div>
      )}
    </div>
  );
}

export function greeting(h = new Date().getHours()) { return h >= 4 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'; }

export function DateHeader() {
  const { date } = useApp();
  const settings = useSettings();
  const today = todayKey();
  const days = weekDays(date);
  const facts = useFacts(days[0], days[6]);
  const isToday = date === today;
  const who = settings?.callMe?.trim();
  const on = useModulos();
  return (
    <div className="dayhead dayhead2">
      <div className="dh-topo">
      <h1 data-testid="day-title">
        {isToday ? <span className="dh-greet" aria-hidden>{greeting()}{who ? <>,<br />{who}</> : null}</span>
          : <span className="dh-greet" aria-hidden><span className="num">{dayNum(date)}</span> <span className="dh-light">de {longDate(date).replace(/^\d+ de /, '').replace(/ de \d{4}$/, '')}</span></span>}
        <span className="sr-only">{WEEKDAY_LONG[isoWeekday(date)]}, {longDate(date)}</span>
      </h1>
      <AnelDoDia date={date} />
      </div>
      <div className="dh-sub">
        <span>{WEEKDAY_LONG[isoWeekday(date)][0].toUpperCase() + WEEKDAY_LONG[isoWeekday(date)].slice(1)}, {longDate(date).replace(/ de \d{4}$/, '')}</span>
      </div>
      <DayStrip mark={(d, sel) => factDots(facts?.[d], on).slice(0, 3).map((c, i) => <i key={i} style={{ background: sel ? 'var(--paper)' : c }} />)} />
    </div>
  );
}

/** Cabeçalho das páginas de detalhe: sempre mostra a data em que se está registrando. */
export function PageHead({ title, withDate = true, right, back }: { title: string; withDate?: boolean; right?: ReactNode; back?: () => void }) {
  const goBack = useBack();
  const { date } = useApp();
  // Barra fina e translúcida (voltar, dia, ações) e, abaixo, o título grande na linguagem do app.
  return (
    <>
      <div className="page-head ph2">
        <button className="icon-btn" aria-label="Voltar" onClick={() => (back ? back() : goBack())}><ArrowLeft size={22} /></button>
        <span className="grow" />
        {right}
      </div>
      {title && (
        <h1 className="page-big ph-title">{title}{withDate && <span className="sub" data-testid="page-date">{date === todayKey() ? `Hoje, ${shortLabel(date)}` : shortLabel(date)}</span>}</h1>
      )}
      {withDate && <DayStrip />}
    </>
  );
}

/** Volta uma tela; se não houver para onde voltar dentro do app, vai para o Dia. */
export function useBack() {
  const nav = useNavigate();
  return () => whenHistoryIdle(() => ((window.history.state?.idx ?? 0) > 0 ? nav(-1) : (marcarVolta(), nav('/', { replace: true }))));
}

/** Tudo o que é número mora em Indicadores: as telas de acompanhamento são abas da mesma área. */
const IND_TABS = [['/indicadores', 'Geral', Activity], ['/semana', 'Sua semana', Sparkles], ['/evolucao', 'Evolução', ChartNoAxesColumn], ['/peso', 'Peso', Scale], ['/ciclo', 'Ciclo', Droplet]] as const;
export function IndTabs() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const on = useModulos();
  return (
    <nav className="ind-tabs" aria-label="Indicadores" data-testid="ind-tabs">
      {IND_TABS.filter(([to]) => to !== '/ciclo' || on.has('ciclo')).map(([to, label, Icone]) => <button key={to} className={`ind-tab ${pathname === to ? 'on' : ''}`} aria-current={pathname === to ? 'page' : undefined} onClick={() => nav(to, { replace: true })} data-testid={`ind-tab-${to.slice(1)}`}><Icone size={19} aria-hidden /><span>{label}</span></button>)}
    </nav>
  );
}
