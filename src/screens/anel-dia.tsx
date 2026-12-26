// O anel no alto do Hoje: mostra de relance o que já foi registrado. Tocar abre o Registrar.
import { useLiveQuery } from 'dexie-react-hooks';
import { all, byDate, get } from '../db/db';
import { useModulos } from '../db/hooks';
import { useApp } from '../state/store';
import { completos, pedacosDoDia, type Pedaco } from '../domain/anel';
import { itensOf, pautaId, readCount } from '../domain/pauta';
import { planFor, plannedTraining } from '../domain/rules';
import { todayKey, type DateKey } from '../lib/dates';
import { Anel } from '../ui/Anel';

function usePedacos(date: DateKey): Pedaco[] | undefined {
  const on = useModulos();
  return useLiveQuery(async () => {
    const [plans, extras, skips, workouts, meals, water, skin, moods, treinos, habits, trackers, hlogs, tlogs, tasks, pauta, books, reads] = await Promise.all([
      all('plan'), byDate('extra', date), byDate('skip', date), byDate('workout', date), byDate('meal', date), byDate('water', date), byDate('skin', date), byDate('mood', date),
      all('wtemplate'), all('habit'), all('tracker'), byDate('hlog', date), byDate('tlog', date), all('task'), get<'pauta'>(pautaId(date)), all('book'), byDate('readlog', date)
    ]);
    const pulados = new Set(skips.filter((s) => s.domain === 'training').map((s) => s.ref));
    const doDia = tasks.filter((t) => t.plannedDate === date || t.completedDate === date);
    return pedacosDoDia(on, {
      treino: { planejado: plannedTraining(planFor(plans, 'training', date), date, extras).some((id) => !pulados.has(id) && treinos.some((t) => t.id === id)), feito: workouts.length > 0 },
      comeu: meals.some((m) => m.items.length > 0), agua: water.length > 0,
      // 'Pular' a rotina também resolve o período: o anel não insiste.
      peleAm: skin.some((s) => s.period === 'am'), pelePm: skin.some((s) => s.period === 'pm'),
      humor: moods.length > 0,
      habitos: { tem: habits.some((h) => !h.archived) || trackers.some((t) => !t.archived), marcou: hlogs.some((h) => h.done) || tlogs.length > 0 },
      tarefas: { escolhidas: doDia.length, feitas: doDia.filter((t) => t.status === 'concluida').length },
      pauta: { pronta: itensOf(pauta).length > 0, leu: readCount(pauta) > 0 },
      leitura: { lendo: books.some((b) => b.status === 'lendo'), leu: reads.length > 0 }
    });
  }, [date, on]);
}

export function AnelDoDia({ date }: { date: DateKey }) {
  const p = usePedacos(date);
  const setReg = useApp((s) => s.setReg);
  if (!p || p.length < 2 || date > todayKey()) return null;
  const n = completos(p), falta = p.filter((x) => x.cheio < 0.999).map((x) => x.nome);
  return (
    <button className="anel-dia" onClick={() => setReg(true)} data-testid="anel-dia" aria-label={falta.length ? `${n} de ${p.length} áreas registradas. Falta ${falta.join(', ')}. Abrir Registrar` : 'Todas as áreas do dia registradas. Abrir Registrar'}>
      <Anel pedacos={p} size={92}><b key={n} className="vira num">{n}<i>/{p.length}</i></b></Anel>
    </button>
  );
}
