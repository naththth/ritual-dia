// Resumo das informações (dentro do Perfil e no fim da entrada): mostra o que o app já sabe, o que falta e onde cada coisa se muda.
import { useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Briefcase, Check, ChevronRight, Droplet, Dumbbell, Link2, MapPin, Moon, Newspaper, Ruler, Sparkles, Target, Utensils } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAll, useModulos, useRecord, useSettings } from '../db/hooks';
import { cycleStats } from '../domain/cycle';
import { areasPendentes, corpoCompleto, type PassoId } from '../domain/jornada';
import { rotuloCidade } from '../domain/cidades';
import { sleepPlan } from '../domain/sleep';
import { DIAS, GOALS } from '../ui/campos';
import { shortLabel } from '../lib/dates';

interface Info { id: string; icone: ReactNode; titulo: string; onde: string; to: string; valor?: string; opcional?: boolean }

/** Cada informação da pessoa, com o valor atual (vazio = falta) e o caminho no menu. Só das áreas ligadas. */
export function useInformacoes(): Info[] | undefined {
  const s = useSettings();
  const on = useModulos();
  const news = useRecord<'newsprefs'>('newsprefs'), base = useRecord<'careerbase'>('careerbase');
  const ciclo = useAll('cycle'), habitos = useAll('habit'), rastros = useAll('tracker');
  if (!s || news === undefined || base === undefined || !ciclo || !habitos || !rastros) return undefined;
  const p = s.profile ?? {};
  const junto = (...x: (string | number | false | undefined | null)[]) => x.filter(Boolean).join(' - ') || undefined;
  const out: Info[] = [{ id: 'cidade', icone: <MapPin size={20} />, titulo: 'Sua cidade', onde: 'Perfil, em Sobre você', to: '/perfil?s=sobre', valor: rotuloCidade(s.place) || undefined }];
  if (on.has('treino') || on.has('dieta')) out.push({ id: 'corpo', icone: <Ruler size={20} />, titulo: 'Corpo e objetivo', onde: 'Perfil, em Corpo e Objetivo', to: '/perfil?s=corpo-base', valor: corpoCompleto(p) ? junto(`${p.heightCm} cm`, `${String(p.weightKg).replace('.', ',')} kg`, GOALS.find((g) => g[0] === p.goal)?.[1]) : undefined });
  if (on.has('treino')) out.push({ id: 'treino', icone: <Dumbbell size={20} />, titulo: 'Esportes e dias de treino', onde: 'Perfil, em Treino', to: '/perfil?s=treino', valor: junto(p.training?.daysAvailable?.map((d) => DIAS[d]).join(', '), p.training?.minutesPerSession && `${p.training.minutesPerSession} min`, p.training?.sports?.join(', ')) });
  if (on.has('dieta')) out.push({ id: 'dieta', icone: <Utensils size={20} />, titulo: 'Restrições e refeições', onde: 'Perfil, em Dieta', to: '/perfil?s=alimentacao', valor: junto(p.diet?.restrictions.join(', '), p.diet?.mealsPerDay && `${p.diet.mealsPerDay} refeições`) });
  if (on.has('pele')) out.push({ id: 'pele', icone: <Sparkles size={20} />, titulo: 'Pele', onde: 'Perfil, em Pele do rosto', to: '/perfil?s=pele', valor: junto(p.skin?.type, p.skin?.concerns.slice(0, 2).join(', ')) });
  if (on.has('ciclo')) { const u = cycleStats(ciclo, p).lastStart; out.push({ id: 'ciclo', icone: <Droplet size={20} />, titulo: 'Ciclo menstrual', onde: 'Menu, em Organizar, Indicadores, Ciclo', to: '/ciclo', valor: u && `Última menstruação em ${shortLabel(u)}` }); }
  if (on.has('mente') || on.has('treino')) { const sp = sleepPlan(s.reminders); out.push({ id: 'sono', icone: <Moon size={20} />, titulo: 'Horário de sono', onde: 'Ajustes, em Sono', to: '/ajustes?s=sono', valor: sp && `Acordar às ${sp.wake}` }); }
  if (on.has('habitos')) { const n = habitos.filter((h) => !h.archived).length + rastros.filter((t) => !t.archived).length; out.push({ id: 'habitos', icone: <Target size={20} />, titulo: 'O que você rastreia', onde: 'Menu, em Organizar, Rastreadores', to: '/rastreadores', valor: n ? `${n} ${n === 1 ? 'item' : 'itens'}` : undefined }); }
  if (on.has('carreira')) out.push({ id: 'trabalho', icone: <Briefcase size={20} />, titulo: 'Seu trabalho', onde: 'Menu, em Carreira', to: '/carreira', valor: base?.workName });
  if (on.has('leitura')) out.push({ id: 'leitura', icone: <BookOpen size={20} />, titulo: 'Meta de leitura', onde: 'Menu, em Leitura', to: '/leitura', valor: s.readingGoal ? `${s.readingGoal} livros por ano` : undefined });
  if (on.has('pauta')) { const n = news?.lentes?.filter((l) => l.nivel !== 'nao').length ?? 0; out.push({ id: 'pauta', icone: <Newspaper size={20} />, titulo: 'Temas da Pauta', onde: 'Pauta, no ícone do alto à direita', to: '/pauta/ajustes', valor: news ? `${n} ${n === 1 ? 'tema' : 'temas'}, pronta às ${news.hora}` : undefined }); }
  const c = s.conexoes ?? {};
  out.push({ id: 'conexoes', icone: <Link2 size={20} />, titulo: 'Aplicativos conectados', onde: 'Ajustes, em Integrações', to: '/integracoes', valor: [s.intervals?.connected && 'Relógio', c.hevy?.on && 'Hevy', c.agenda?.on && 'Agenda', c.todoist?.on && 'Todoist'].filter(Boolean).join(', ') || undefined, opcional: true });
  return out;
}

/** Telas de área deixadas para depois na entrada e ainda sem resposta. Vazio enquanto carrega. */
export function useAreasPendentes(): PassoId[] {
  const s = useSettings(), on = useModulos(), info = useInformacoes();
  return s && info ? areasPendentes(s.setup?.pendentes, [...on], info.filter((i) => i.valor).map((i) => i.id)) : [];
}

/** `ir`: cada linha abre o lugar de mudar. Sem ele, só ensina o caminho (fim da entrada). */
export function ListaInformacoes({ ir }: { ir?: boolean }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const lista = useInformacoes();
  if (!lista) return null;
  return (
    <div data-testid="informacoes">
      {lista.map((i) => {
        const dentro = <>
          <span className="lib-icon">{i.icone}</span>
          <span className="grow inf"><b>{i.titulo}</b><span className={`small ${i.valor || i.opcional ? '' : 'inf-falta'}`}>{i.valor ?? (i.opcional ? 'Nenhum por enquanto' : 'Falta preencher')}</span><span className="small muted">{i.onde}</span></span>
          {i.valor ? <Check size={18} strokeWidth={2.8} className="inf-ok" aria-label="Preenchido" /> : ir ? <ChevronRight size={18} /> : null}
        </>;
        return ir ? <button key={i.id} className="lib-item" onClick={() => nav(i.to, { replace: pathname === '/perfil' && i.to.startsWith('/perfil') })} data-testid={`inf-${i.id}`}>{dentro}</button> : <div key={i.id} className="lib-item" data-testid={`inf-${i.id}`}>{dentro}</div>;
      })}
    </div>
  );
}
