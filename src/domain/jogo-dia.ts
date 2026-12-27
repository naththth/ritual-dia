// O retrato de um dia para o jogo: o que valia naquele dia e o que foi feito, lido dos registros do aparelho.
import { all, byDate, get } from '../db/db';
import type { ModuleId } from '../db/types';
import type { DateKey } from '../lib/dates';
import { totals } from './nutrition';
import { dosesFor } from './mind';
import { itensOf, pautaId, readCount } from './pauta';
import { planFor, plannedTraining } from './rules';
import { avaliarMetas, comprovados, respondeu, type Dia, type ItemId, type MetaDoJogo } from './jogo';
export type { MetaDoJogo };


export async function retratoDoDia(date: DateKey, on: Set<ModuleId>): Promise<Dia> {
  const [s, plans, extras, skips, workouts, meals, water, skin, moods, habits, trackers, hlogs, tlogs, tasks, pauta, books, reads, foods, fotos, ritos, intakes, tomadas] = await Promise.all([
    get<'settings'>('settings'), all('plan'), byDate('extra', date), byDate('skip', date), byDate('workout', date), byDate('meal', date), byDate('water', date), byDate('skin', date), byDate('mood', date),
    all('habit'), all('tracker'), byDate('hlog', date), byDate('tlog', date), all('task'), get<'pauta'>(pautaId(date)), all('book'), byDate('readlog', date), all('food'), byDate('comprovante', date), byDate('ritual', date), all('intake'), byDate('intakelog', date)
  ]);
  const alvo: ItemId[] = [], feitos: ItemId[] = [];
  const conta = (id: ItemId, feito: boolean) => { alvo.push(id); if (feito) feitos.push(id); };
  const leve = s?.diaLeve === date;
  if (on.has('treino')) {
    // Treino mudado de dia sai da conta; "hoje não" continua contando como não feito.
    const mudou = new Set(skips.filter((k) => k.domain === 'training' && k.movedTo).map((k) => k.ref));
    const planejado = plannedTraining(planFor(plans, 'training', date), date, extras).some((id) => !mudou.has(id));
    if (planejado || workouts.length) conta('treino', workouts.length > 0);
  }
  if (on.has('dieta') && !leve) {
    const comidas = meals.filter((m) => m.items.length > 0);
    conta('refeicoes', comidas.length >= 2);
    conta('agua', water.reduce((a, w) => a + w.ml, 0) >= (s?.waterGoalMl ?? 2500));
    const kcal = s?.targets?.kcal, p = s?.targets?.p;
    // Só premia estar na faixa: comer menos que a meta nunca vale mais. Meta muito baixa não entra no jogo.
    if (kcal && kcal >= 1200) {
      const n = totals(comidas.flatMap((m) => m.items), foods).n;
      conta('macros', n.kcal >= kcal * 0.9 && n.kcal <= kcal * 1.1 && (!p || n.p >= p * 0.9));
    }
  }
  if (on.has('pele') && !leve) {
    conta('pele_am', skin.some((k) => k.period === 'am' && !k.skipped));
    conta('pele_pm', skin.some((k) => k.period === 'pm' && !k.skipped));
  }
  if (on.has('mente')) {
    conta('mente', moods.some((m) => m.period === 'am') || ritos.some((r) => r.period === 'am' && respondeu(r)));
    conta('noite', moods.some((m) => m.period === 'pm') || ritos.some((r) => r.period === 'pm' && respondeu(r)));
    // Só entra na conta de quem tem remédio ou suplemento para aquele dia.
    const doses = dosesFor(intakes, tomadas, date);
    if (doses.length) conta('remedios', doses.every((d) => d.log?.status === 'tomei'));
  }
  if (on.has('habitos') && (habits.some((h) => !h.archived) || trackers.some((t) => !t.archived))) conta('habitos', hlogs.some((h) => h.done) || tlogs.length > 0);
  if (on.has('tarefas')) {
    const doDia = tasks.filter((t) => t.plannedDate === date || t.completedDate === date);
    if (doDia.length) conta('tarefas', doDia.every((t) => t.status === 'concluida'));
  }
  if (on.has('pauta') && itensOf(pauta).length) conta('pauta', readCount(pauta) > 0);
  if (on.has('leitura') && books.some((b) => b.status === 'lendo')) conta('leitura', reads.length > 0);
  const doDiaComFoto = fotos.filter((c) => c.item && c.image !== undefined).map((c) => c.item!);
  return { alvo, feitos, provas: comprovados(feitos, doDiaComFoto, workouts.some((w) => w.startTime || w.fileName)) };
}

export async function metasDoJogo(hoje: DateKey): Promise<MetaDoJogo[]> {
  const [settings, goal, gentry, book, wellness] = await Promise.all([get<'settings'>('settings'), all('goal'), all('gentry'), all('book'), all('wellness')]);
  return avaliarMetas({ settings, goal, gentry, book, wellness }, hoje);
}
