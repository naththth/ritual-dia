// Menu lateral: todas as áreas e telas do app, agrupadas. A barra de baixo fica com as quatro mais usadas.
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Activity, BookOpen, Bot, Brain, Briefcase, CalendarDays, ClipboardList, Droplet, Dumbbell, Gauge, ListChecks, Link2, Newspaper, Palette, Plus, Settings, Sparkles, Sun, Target, UserRound, Utensils, X, CreditCard } from 'lucide-react';
import { useRecursos } from '../sync/recursos';
import { useModulos, useRecord } from '../db/hooks';
import { moduloDaRota } from '../domain/modulos';
import { itensOf, pautaId, readCount } from '../domain/pauta';
import { todayKey } from '../lib/dates';
import { Wordmark } from '../ui/Brand';
import { Instalar } from '../ui/Instalar';
import { useApp } from '../state/store';
import { SyncDot } from './common';

type Item = { to: string; label: string; icon: JSX.Element; match?: string };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'Áreas', items: [
    { to: '/', label: 'Hoje', icon: <Sun size={20} /> },
    { to: '/treino', label: 'Treino', icon: <Dumbbell size={20} />, match: '/treino' },
    { to: '/alimentacao', label: 'Dieta', icon: <Utensils size={20} />, match: '/alimentacao' },
    { to: '/cuidados', label: 'Cuidados', icon: <Sparkles size={20} />, match: '/cuidados' },
    { to: '/mente', label: 'Mente', icon: <Brain size={20} />, match: '/mente' },
    { to: '/carreira', label: 'Carreira', icon: <Briefcase size={20} />, match: '/carreira' },
    { to: '/pauta', label: 'Pauta', icon: <Newspaper size={20} />, match: '/pauta' },
    { to: '/leitura', label: 'Leitura', icon: <BookOpen size={20} />, match: '/leitura' }
  ] },
  { title: 'Organizar', items: [
    { to: '/listas', label: 'Tarefas', icon: <ListChecks size={20} /> },
    { to: '/habitos', label: 'Metas e hábitos', icon: <Target size={20} /> },
    { to: '/rastreadores', label: 'Rastreadores', icon: <Gauge size={20} /> },
    { to: '/ciclo', label: 'Ciclo menstrual', icon: <Droplet size={20} /> },
    { to: '/calendario', label: 'Calendário', icon: <CalendarDays size={20} /> }
  ] },
  { title: 'Você', items: [
    { to: '/ia', label: 'Sua IA', icon: <Bot size={20} /> },
    { to: '/indicadores', label: 'Indicadores', icon: <Activity size={20} />, match: '/indicadores' },
    { to: '/informacoes', label: 'Suas informações', icon: <ClipboardList size={20} /> },
    { to: '/perfil', label: 'Perfil e objetivos', icon: <UserRound size={20} /> },
    { to: '/personalizar', label: 'Personalizar', icon: <Palette size={20} /> },
    { to: '/integracoes', label: 'Integrações', icon: <Link2 size={20} /> },
    { to: '/planos', label: 'Planos', icon: <CreditCard size={20} /> }
  ] }
];

/** Os itens do menu, iguais na gaveta do celular e na coluna do computador. */
function Itens() {
  const nav = useNavigate();
  const loc = useLocation();
  const base = useRecord<'careerbase'>('careerbase');
  const modulos = useModulos();
  const comPlano = useRecursos((r) => !!r.plano);
  const visivel = (i: Item) => { if (i.to === '/planos') return comPlano; const m = moduloDaRota(i.to); return !m || modulos.has(m); };
  const pauta = useRecord<'pauta'>(pautaId(todayKey()));
  const novas = itensOf(pauta).length - readCount(pauta);
  const on = (i: Item) => (i.to === '/indicadores' ? ['/indicadores', '/semana', '/evolucao', '/peso'].includes(loc.pathname) : i.match ? loc.pathname.startsWith(i.match) : loc.pathname === i.to);
  let k = 0;
  return <>
        {GROUPS.map((g) => (
          <div key={g.title} className="dr-group">
            <span className="dr-k">{g.title}</span>
            {g.items.filter(visivel).map((i) => (
              <button key={i.to} className={`dr-item ${on(i) ? 'on' : ''}`} style={{ animationDelay: `${(k++) * 18}ms` }} onClick={() => nav(i.to)} data-testid={`dr-${i.to.replace('/', '') || 'hoje'}`}>
                {i.icon}<span>{i.label}</span>{i.to === '/carreira' && base?.workName && <span className="dr-sub">{base.workName}</span>}{i.to === '/pauta' && novas > 0 && <span className="dr-sub">{novas === 1 ? '1 nova' : `${novas} novas`}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="dr-group">
          <button className={`dr-item ${loc.pathname === '/ajustes' ? 'on' : ''}`} onClick={() => nav('/ajustes')} data-testid="dr-ajustes"><Settings size={20} /><span>Ajustes</span></button>
        </div>
  </>;
}

/** Coluna fixa do computador: o menu inteiro à vista e o Registrar no alto. */
export function Lateral() {
  return (
    <nav className="lateral" aria-label="Navegação principal" data-testid="lateral">
      <div className="row lt-topo"><Wordmark size={30} className="dr-brand" /><SyncDot /></div>
      <button className="btn btn-wine btn-block lt-reg" onClick={() => useApp.getState().setReg(true)} data-testid="lt-registrar"><Plus size={19} />Registrar</button>
      <Itens />
      <Instalar compacto />
    </nav>
  );
}

export function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const loc = useLocation();
  useEffect(() => { onClose(); }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim dr-scrim" onClick={onClose} />
      <nav className="drawer" aria-label="Menu" data-testid="drawer">
        <div className="dr-head">
          <Wordmark size={30} className="dr-brand" />
          <button className="icon-btn" aria-label="Fechar menu" onClick={onClose}><X size={22} /></button>
        </div>
        <Itens />
      </nav>
    </>
  );
}
