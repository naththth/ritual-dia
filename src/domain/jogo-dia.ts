// O retrato de um dia para o jogo: o que valia naquele dia e o que foi feito, lido dos registros do aparelho.
import { all, byDate, get } from '../db/db';
import type { ModuleId } from '../db/types';
import type { DateKey } from '../lib/dates';
import { totals } from './nutrition';
import { itensOf, pautaId, readCount } from './pauta';
import { planFor, plannedTraining } from './rules';
import { comprovados, type Dia, type ItemId } from './jogo';
import { weighIns } from './weight';


export async function retratoDoDia(date: DateKey, on: Set<ModuleId>): Promise<Dia> {
  const [s, plans, extras, skips, workouts, meals, water, skin, moods, habits, trackers, hlogs, tlogs, tasks, pauta, books, reads, foods, fotos] = await Promise.all([
    get<'settings'>('settings'), all('plan'), byDate('extra', date), byDate('skip', date), byDate('workout', date), byDate('meal', date), byDate('water', date), byDate('skin', date), byDate('mood', date),
    all('habit'), all('tracker'), byDate('hlog', date), byDate('tlog', date), all('task'), get<'pauta'>(pautaId(date)), all('book'), byDate('readlog', date), all('food'), byDate('comprovante', date)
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
  if (on.has('mente')) conta('mente', moods.length > 0);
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

/** Meta que pode valer prêmio. 'fora' diz por que não entra no jogo. */
export interface MetaDoJogo { id: string; titulo: string; batida: boolean; prova: string; fora?: string }
const CORPO = /peso|emagre|gordura|medida|cintura/i;

export async function metasDoJogo(hoje: DateKey): Promise<MetaDoJogo[]> {
  const [s, goals, entries, books, wellness] = await Promise.all([get<'settings'>('settings'), all('goal'), all('gentry'), all('book'), all('wellness')]);
  const altura = s?.profile?.heightCm;
  const saudavelKg = (kg: number) => !!altura && kg / (altura / 100) ** 2 >= 18.5;
  const semFaixa = altura ? 'Fica fora do jogo: só vale meta de peso em kg, dentro de uma faixa saudável.' : 'Informe sua altura no Perfil para essa meta poder valer.';
  const out: MetaDoJogo[] = goals.filter((g) => g.status !== 'arquivada').map((g) => {
    const alvo = g.targetValue, kg = /^kg$/i.test(g.unit ?? '');
    const corpo = CORPO.test(g.title) || (kg && alvo != null && g.startValue != null && alvo < g.startValue);
    // Meta de corpo só conta se o alvo estiver em quilos e numa faixa saudável para a altura dela.
    const saudavel = kg && !!alvo && saudavelKg(alvo);
    // Último valor anotado; na meta que desce, chegar é ficar igual ou abaixo.
    const atual = entries.filter((x) => x.goalId === g.id).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.value;
    const chegou = atual != null && alvo != null && (g.startValue != null && alvo < g.startValue ? atual <= alvo : atual >= alvo);
    return {
      id: g.id, titulo: g.title,
      batida: g.status === 'concluida' || (g.type !== 'marcos' && chegou),
      prova: corpo ? 'Foto do visor da balança ou de um exame' : 'Foto ou documento que mostre o resultado',
      ...(corpo && !saudavel ? { fora: semFaixa } : {})
    };
  });
  // Objetivo de peso do Perfil, conferido pela última pesagem.
  const w = s?.profile?.weightGoal, ultima = weighIns(wellness).at(-1);
  if (w?.targetKg) {
    const inicio = w.startKg ?? s?.profile?.weightKg, sobe = inicio != null && w.targetKg > inicio;
    out.push({ id: `peso:${w.targetKg}`, titulo: `Chegar a ${String(w.targetKg).replace('.', ',')} kg`, prova: 'Foto do visor da balança ou de um exame',
      batida: !!ultima && (sobe ? ultima.kg >= w.targetKg : ultima.kg <= w.targetKg), ...(saudavelKg(w.targetKg) ? {} : { fora: semFaixa }) });
  }
  const ano = hoje.slice(0, 4), meta = s?.readingGoal ?? 0;
  if (meta >= 3) out.push({ id: `leitura:${ano}`, titulo: `Ler ${meta} livros em ${ano}`, batida: books.filter((b) => b.status === 'lido' && b.finishedAt?.startsWith(ano)).length >= meta, prova: 'Foto dos livros lidos' });
  return out;
}
