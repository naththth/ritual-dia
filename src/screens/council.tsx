// Cartão do Hoje: o que as especialistas combinaram entre si a partir do dia dela, pronto para aprovar.
import { Acao } from '../ui/acao';
import { useSemIA } from '../ui/semia';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Brain, Dumbbell, Utensils } from 'lucide-react';
import { useModulos, useSettings } from '../db/hooks';
import { semEspecialista } from '../domain/planos';
import { todayKey, type DateKey } from '../lib/dates';
import { loadMind, dismissAlert } from '../domain/mindload';
import { buildCouncil, type CouncilItem, type Who } from '../domain/council';
import { toast } from '../state/store';
import { askSpecialist } from './askspec';

const WHO: Record<Who, { label: string; icon: JSX.Element; cls: string }> = {
  treinadora: { label: 'Treinadora', icon: <Dumbbell size={15} />, cls: 'w-train' },
  nutricionista: { label: 'Nutricionista', icon: <Utensils size={15} />, cls: 'w-food' },
  mente: { label: 'Mente', icon: <Brain size={15} />, cls: 'w-mind' }
};

/** O que as especialistas combinaram hoje, sem o que ela já dispensou. Só existe para o dia de hoje. */
export function useCouncil(date: DateKey) {
  const settings = useSettings();
  const on = useModulos();
  const items = useLiveQuery(async () => { const m = await loadMind(todayKey(), 42); return buildCouncil(m.days, m.alerts); }, []);
  if (!items || !settings) return undefined;
  if (date !== todayKey()) return [] as CouncilItem[];
  const dismissed = settings.mind?.dismissed ?? {};
  const area = { treinadora: 'treino', nutricionista: 'dieta', mente: 'mente' } as const;
  return items.filter((x) => !dismissed[x.id] && on.has(area[x.who]));
}

export function CouncilItemView({ x, k }: { x: CouncilItem; k: number }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const semIA = useSemIA();
  const approve = async () => {
    if (!x.approve) return;
    setBusy(true);
    try { const msg = await x.approve.run(); await dismissAlert(x.id); toast(msg || 'Feito'); }
    catch (e: any) { toast(`Não deu certo: ${e.message}`, undefined, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <div className="council-item" style={{ animationDelay: `${80 + k * 70}ms` }} data-testid={`council-${x.id.split(':')[1]}`}>
      <span className={`council-who ${WHO[x.who].cls}`}>{WHO[x.who].icon}{semIA ? { treinadora: 'Treino', nutricionista: 'Dieta', mente: 'Mente' }[x.who] : WHO[x.who].label}</span>
      <b className="council-t">{x.title}</b>
      <p className="council-p">{semIA ? semEspecialista(x.text) : x.text}</p>
      <div className="row wrap" style={{ gap: 8 }}>
        {x.approve && <Acao className="pill-act council-go" disabled={busy} onClick={() => approve()} data-testid="council-approve">{busy ? 'Aplicando…' : x.approve.label}</Acao>}
        {x.link && !(semIA && x.link.ask) && <button className="pill-act pa-ghost" onClick={() => { void dismissAlert(x.id); if (x.link!.ask) askSpecialist(nav, x.link!.ask.domain, x.link!.ask.text); else nav(x.link!.to); }}>{x.link.label}</button>}
        <Acao className="link small" onClick={() => dismissAlert(x.id)}>Agora não</Acao>
      </div>
    </div>
  );
}
