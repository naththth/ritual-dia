// Menu lateral: todas as áreas e telas do app, agrupadas. A barra de baixo fica com as quatro mais usadas.
import { useSemIA } from '../ui/semia';
import { useRecursos } from '../sync/recursos';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Activity, ChartNoAxesColumn, Scale, ShieldCheck, BookOpen, Bot, Brain, Briefcase, CalendarDays, Droplet, Dumbbell, Flame, Gauge, Gift, ListChecks, Newspaper, Plus, Settings, Sparkles, Sun, Target, UserRound, Utensils, X, ChevronDown } from 'lucide-react';
import { useModulos, useRecord } from '../db/hooks';
import { moduloDaRota } from '../domain/modulos';
import { itensOf, pautaId, readCount } from '../domain/pauta';
import { todayKey } from '../lib/dates';
import { Wordmark } from '../ui/Brand';
import { Instalar } from '../ui/Instalar';
import { useApp } from '../state/store';
import { SyncDot } from './common';

type Item = { to: string; label: string; icon: JSX.Element; match?: string; filhos?: Item[] };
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
    { to: '/indicadores', label: 'Indicadores', icon: <Activity size={20} />, filhos: [
      { to: '/semana', label: 'Sua semana', icon: <Sparkles size={18} /> },
      { to: '/evolucao', label: 'Evolução', icon: <ChartNoAxesColumn size={18} /> },
      { to: '/peso', label: 'Peso', icon: <Scale size={18} /> },
      { to: '/ciclo', label: 'Ciclo', icon: <Droplet size={18} /> }
    ] },
    { to: '/calendario', label: 'Calendário', icon: <CalendarDays size={20} /> }
  ] },
  { title: 'Você', items: [
    { to: '/minha-constancia', label: 'Minha constância', icon: <Flame size={20} /> },
    { to: '/loja', label: 'Loja', icon: <Gift size={20} /> },
    { to: '/ia', label: 'Sua IA', icon: <Bot size={20} /> },
    { to: '/perfil', label: 'Perfil', icon: <UserRound size={20} /> }
  ] }
];

/** Telas que se abrem por dentro de Ajustes: o menu continua marcando Ajustes. */
const EM_AJUSTES = ['/ajustes', '/personalizar', '/integracoes', '/planos'];

/** Os itens do menu, iguais na gaveta do celular e na coluna do computador.
 *  `recolhe` (celular): Áreas fica sempre à vista; os outros grupos abrem um por vez. */
function Itens({ recolhe }: { recolhe?: boolean }) {
  const nav = useNavigate();
  const loc = useLocation();
  const base = useRecord<'careerbase'>('careerbase');
  const modulos = useModulos();
  const semIA = useSemIA();
  const administra = useRecursos((r) => r.convites);
  const visivel = (i: Item) => { const m = moduloDaRota(i.to); return i.to === '/ia' && semIA ? false : !m || modulos.has(m); };
  const pauta = useRecord<'pauta'>(pautaId(todayKey()));
  const novas = itensOf(pauta).length - readCount(pauta);
  const on = (i: Item): boolean => (i.filhos ? loc.pathname === i.to || i.filhos.some(on) : i.to === '/perfil' ? ['/perfil', '/informacoes'].includes(loc.pathname) : i.match ? loc.pathname.startsWith(i.match) : loc.pathname === i.to);
  // O grupo da tela em que ela está já vem aberto.
  const [aberto, setAberto] = useState(() => GROUPS.slice(1).find((g) => g.items.some(on))?.title);
  let k = 0;
  // Os atalhos de dentro vêm abertos quando ela já está numa dessas telas.
  const [filhos, setFilhos] = useState<boolean>();
  const item = (i: Item, marcado: boolean) => (
    <button key={i.to} className={`dr-item ${marcado ? 'on' : ''}`} style={{ animationDelay: `${(k++) * 18}ms` }} onClick={() => nav(i.to)} data-testid={`dr-${i.to.replace('/', '') || 'hoje'}`}>
      {i.icon}<span>{i.label}</span>{i.to === '/carreira' && base?.workName && <span className="dr-sub">{base.workName}</span>}{i.to === '/pauta' && novas > 0 && <span className="dr-sub">{novas === 1 ? '1 nova' : `${novas} novas`}</span>}
    </button>
  );
  return <>
        {GROUPS.map((g, n) => {
          const dobra = recolhe && n > 0;
          const mostra = !dobra || aberto === g.title;
          return (
            <div key={g.title} className="dr-group">
              {dobra
                ? <button type="button" className={`dr-k dr-dobra ${mostra ? 'aberto' : ''}`} aria-expanded={mostra} onClick={() => setAberto(mostra ? undefined : g.title)} data-testid={`dr-grupo-${n}`}>{g.title}<ChevronDown size={18} aria-hidden /></button>
                : <span className="dr-k">{g.title}</span>}
              {mostra && g.items.filter(visivel).map((i) => {
                if (!i.filhos) return item(i, on(i));
                const abre = filhos ?? on(i);
                return (
                  <div key={i.to}>
                    <div className="dr-linha">
                      {item(i, loc.pathname === i.to)}
                      <button type="button" className={`dr-mais ${abre ? 'aberto' : ''}`} aria-expanded={abre} aria-label={`Atalhos de ${i.label}`} onClick={() => setFilhos(!abre)} data-testid="dr-atalhos"><ChevronDown size={18} aria-hidden /></button>
                    </div>
                    {abre && <div className="dr-filhos">{i.filhos.filter(visivel).map((c) => item(c, on(c)))}</div>}
                  </div>
                );
              })}
            </div>
          );
        })}
        <div className="dr-group">
          <button className={`dr-item ${EM_AJUSTES.includes(loc.pathname) ? 'on' : ''}`} onClick={() => nav('/ajustes')} data-testid="dr-ajustes"><Settings size={20} /><span>Ajustes</span></button>
          {administra && <button className="dr-item" onClick={() => nav('/admin')} data-testid="dr-admin"><ShieldCheck size={20} /><span>Admin</span></button>}
        </div>
  </>;
}

/** Coluna fixa do computador: o menu inteiro à vista e o Registrar no alto. */
export function Lateral() {
  return (
    <nav className="lateral" aria-label="Navegação principal" data-testid="lateral">
      <div className="row lt-topo"><Wordmark className="dr-brand" /><SyncDot /></div>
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
          <Wordmark className="dr-brand" />
          <button className="icon-btn" aria-label="Fechar menu" onClick={onClose}><X size={22} /></button>
        </div>
        <Itens recolhe />
      </nav>
    </>
  );
}
