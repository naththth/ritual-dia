// "A semana mudou": mostra para onde vão os treinos que ficaram para trás e espera o sim.
import { Acao } from '../ui/acao';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useAll, useByRange, useSettings } from '../db/hooks';
import { getMeta, setMeta } from '../db/db';
import { addDays, isoWeekday, shortLabel, todayKey, weekStart, WEEKDAY_LONG } from '../lib/dates';
import { aplicarAjuste, proporAjuste } from '../domain/ajuste-semana';
import { toast } from '../state/store';

const dia = (d: string) => WEEKDAY_LONG[isoWeekday(d)].replace('-feira', '');

export function AjusteDaSemana() {
  const nav = useNavigate();
  const hoje = todayKey(), seg = weekStart(hoje), dom = addDays(seg, 6);
  const plans = useAll('plan'), tmpls = useAll('wtemplate');
  const extras = useByRange('extra', seg, dom), skips = useByRange('skip', seg, dom), workouts = useByRange('workout', seg, dom);
  const s = useSettings();
  const [volta, setVolta] = useState(0);
  const chave = `ajuste:${hoje}`;
  const visto = useLiveQuery(async () => (await getMeta<boolean>(chave)) ?? false, [chave, volta]);
  const p = useMemo(() => (plans && tmpls && extras && skips && workouts && s ? proporAjuste({ plans, tmpls, extras, skips, workouts, dias: s.profile?.training?.daysAvailable, minutos: s.profile?.training?.minutesPerSession }, hoje) : undefined), [plans, tmpls, extras, skips, workouts, s, hoje]);
  if (!p || visto !== false || !p.mudancas.length) return null;
  const fechar = async () => { await setMeta(chave, true); setVolta((x) => x + 1); };
  const aprovar = async () => {
    const desfazer = await aplicarAjuste(p);
    toast(p.mudancas.length === 1 ? 'Treino remanejado' : 'Treinos remanejados', async () => { await desfazer(); }, 'default', { important: true });
  };
  return (
    <section className="block b-blue pq" data-testid="ajuste-semana">
      <span className="pq-t">{p.mudancas.length === 1 ? 'Um treino ficou para trás' : `${p.mudancas.length} treinos ficaram para trás`}</span>
      <b className="pq-n">Dá para encaixar nesta semana</b>
      <ul className="aj">{p.mudancas.map((m) => <li key={m.ref + m.de}><b>{m.nome}</b><span className="small">{dia(m.de)} <ArrowRight size={14} aria-label="para" /> {m.para === hoje ? 'hoje' : dia(m.para)}, {shortLabel(m.para).split(', ')[1]}</span></li>)}</ul>
      {p.ficam.length > 0 && <span className="small">{p.ficam.map((x) => x.nome).join(', ')}: melhor deixar passar. Não cabe sem juntar treino pesado.</span>}
      <div className="pq-a">
        <Acao className="btn btn-ink btn-sm" onClick={() => aprovar()} data-testid="ajuste-sim"><Check size={17} />Encaixar</Acao>
        <Acao className="btn btn-sm btn-line" onClick={() => fechar()} data-testid="ajuste-nao">Hoje não</Acao>
        <button className="btn btn-sm btn-ghost" onClick={() => nav('/treino')} data-testid="ajuste-outro">Ver a semana</button>
      </div>
    </section>
  );
}
