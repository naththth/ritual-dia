// Regras puras (sem banco), cobertas por testes unitários.
import { isoWeekday, weekStart, addDays, monthStart, monthEnd, type DateKey } from '../lib/dates';
import type {
  Habit, HabitLog, Plan, PlanDomain, Product, SkinPeriod, Task, SuggestionLog, Workout, Priority
} from '../db/types';
import { applicationOrder } from './skinSteps';

/* ---------------- Planos ---------------- */

/** Versão do plano vigente na data: a de maior validFrom que seja <= data. */
export function planFor(plans: Plan[], domain: PlanDomain, date: DateKey): Plan | undefined {
  return plans
    .filter((p) => p.domain === domain && p.validFrom <= date)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : a.validFrom > b.validFrom ? -1 : b.updatedAt - a.updatedAt))[0];
}

/** Mudanças de um dia só (combinadas com a dermatologista ou a nutricionista): o que entra e o que sai. */
export interface DayMods { skips?: { date: DateKey; domain: string; ref: string; deleted?: 0 | 1 }[]; extras?: { date: DateKey; domain?: string; ref: string; deleted?: 0 | 1 }[] }

/** Produtos planejados para a data e período, ordenados pela sequência de aplicação. */
export function plannedSkin(
  plan: Plan | undefined, date: DateKey, period: SkinPeriod, products: Product[], recovery = false, mods?: DayMods
): string[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const pre = `${period}:`;
  const dayOut = new Set((mods?.skips ?? []).filter((s) => s.date === date && s.domain === 'skin' && !s.deleted && s.ref.startsWith(pre)).map((s) => s.ref.slice(pre.length)));
  const dayIn = (mods?.extras ?? []).filter((e) => e.date === date && e.domain === 'skin' && !e.deleted && e.ref.startsWith(pre)).map((e) => e.ref.slice(pre.length));
  if (!plan?.skin && !dayIn.length) return [];
  let ids: string[] = [];
  if (!plan?.skin) { /* só o combinado do dia */ }
  else if (period === 'corpo' || period === 'cabelo') {
    const pp = period === 'corpo' ? plan.skin.body : plan.skin.hair;
    if (!pp) return [];
    const wd = isoWeekday(date);
    const day = pp.days?.[wd] ?? { add: [], remove: [] };
    // Cabelo: a rotina-base só entra nos dias de lavar; nos outros, só o que foi marcado para o dia.
    const base = period === 'cabelo' && pp.washDays && !pp.washDays.includes(wd) ? [] : pp.base;
    ids = [...base.filter((id) => !day.remove.includes(id)), ...day.add.filter((id) => !base.includes(id))];
  } else {
    const pp = plan.skin[period];
    const day = pp.days?.[isoWeekday(date)] ?? { add: [], remove: [] };
    ids = [...pp.base.filter((id) => !day.remove.includes(id)), ...day.add.filter((id) => !pp.base.includes(id))];
    // Recuperação troca só a parte do rosto; corpo e cabelo seguem o plano do dia.
    if (recovery) ids = [...(plan.skin.recovery[period] ?? []), ...ids.filter((id) => (byId.get(id)?.area ?? 'rosto') !== 'rosto')];
  }
  // O combinado para o dia vale por cima do plano e da recuperação.
  if (dayOut.size || dayIn.length) ids = [...ids.filter((id) => !dayOut.has(id)), ...dayIn.filter((id) => !ids.includes(id) && !dayOut.has(id))];
  const usable = ids.filter((id) => {
    const p = byId.get(id);
    return p && p.status !== 'arquivado' && p.status !== 'de_outra';
  });
  // Ordem de aplicação: etapa, área, camada e posição na camada; empate mantém a ordem do plano.
  return applicationOrder(usable, byId);
}

/** Treinos do dia: os do plano semanal mais os avulsos combinados para aquela data (extras). */
export function plannedTraining(plan: Plan | undefined, date: DateKey, extras?: { date: DateKey; domain?: string; ref: string; deleted?: 0 | 1 }[]): string[] {
  const base = plan?.training?.[isoWeekday(date)] ?? [];
  const add = (extras ?? []).filter((e) => e.date === date && !e.deleted && (e.domain ?? 'training') === 'training').map((e) => e.ref);
  return add.length ? Array.from(new Set([...base, ...add])) : base;
}

/** O que vale de fato no dia: planejado menos o que ela tirou ("não hoje", trocado por outro ou mudado de dia).
 *  É a regra única para qualquer IA que olhe o dia ou os próximos dias: treino trocado não pode reaparecer na leitura. */
export function activeTraining(
  plan: Plan | undefined, date: DateKey,
  extras: { date: DateKey; domain?: string; ref: string; deleted?: 0 | 1 }[] | undefined,
  skips: { date: DateKey; domain: string; ref: string; deleted?: 0 | 1 }[] | undefined
): string[] {
  const out = new Set((skips ?? []).filter((x) => x.date === date && !x.deleted && x.domain === 'training').map((x) => x.ref));
  return plannedTraining(plan, date, extras).filter((id) => !out.has(id));
}

/** Situação de cada treino planejado do dia. "trocado" = saiu do dia porque outro treino entrou no lugar: não aparece riscado e não conta na semana.
 *  "pulado" só quando ela não fez nada no lugar. */
export type TrainingStatus = 'pendente' | 'feito' | 'pulado' | 'trocado';
export interface TrainingSlot { id: string; status: TrainingStatus; workoutId?: string; byTemplate?: string; byWorkout?: string; movedTo?: DateKey }

/** O que conta como troca: treino acrescentado só para aquele dia (combinado com a treinadora ou por ela) ou treino feito que não corresponde a nenhum planejado.
 *  Cada um cobre um planejado pulado do plano da semana, na ordem do dia. Planejado pulado sem nada no lugar continua "pulado". */
export function trainingDay(
  plan: Plan | undefined, date: DateKey,
  extras: { date: DateKey; domain?: string; ref: string; deleted?: 0 | 1 }[] | undefined,
  skips: { date: DateKey; domain: string; ref: string; deleted?: 0 | 1; movedTo?: DateKey }[] | undefined,
  workouts: { id: string; date: DateKey; templateId?: string; modalityId: string; deleted?: 0 | 1 }[] | undefined,
  tmpls: { id: string; modalityId: string; oneOff?: string }[]
): TrainingSlot[] {
  const skipped = new Set((skips ?? []).filter((x) => x.date === date && !x.deleted && x.domain === 'training').map((x) => x.ref));
  const base = (plan?.training?.[isoWeekday(date)] ?? []).filter((id) => tmpls.some((t) => t.id === id));
  // Avulso montado só para aquele dia e depois cancelado sai de vez: não vira "não realizado" nem conta na semana.
  const added = (extras ?? []).filter((e) => e.date === date && !e.deleted && (e.domain ?? 'training') === 'training').map((e) => e.ref)
    .filter((id, i, a) => a.indexOf(id) === i && !base.includes(id) && tmpls.some((t) => t.id === id))
    .filter((id) => !(skipped.has(id) && tmpls.find((t) => t.id === id)?.oneOff));
  const ids = [...base, ...added];
  const dayW = (workouts ?? []).filter((w) => w.date === date && !w.deleted);
  const used = new Set<string>();
  const slots: TrainingSlot[] = ids.map((id) => ({ id, status: 'pendente' }));
  // Feito: primeiro pelo treino ligado ao planejado, depois pela modalidade.
  for (const s of slots) { const w = dayW.find((x) => !used.has(x.id) && x.templateId === s.id); if (w) { used.add(w.id); s.status = 'feito'; s.workoutId = w.id; } }
  // Na modalidade, o que não foi pulado escolhe primeiro: o treino feito vai para o que estava valendo.
  for (const s of [...slots.filter((x) => !skipped.has(x.id)), ...slots.filter((x) => skipped.has(x.id))]) {
    if (s.status === 'feito') continue;
    const mod = tmpls.find((t) => t.id === s.id)?.modalityId;
    const w = dayW.find((x) => !used.has(x.id) && x.modalityId === mod);
    if (w) { used.add(w.id); s.status = 'feito'; s.workoutId = w.id; }
  }
  // Mudou de dia: sai deste sem contar como falta (conta no dia para onde foi).
  const moved = new Map((skips ?? []).filter((x) => x.date === date && !x.deleted && x.domain === 'training' && x.movedTo).map((x) => [x.ref, x.movedTo!]));
  for (const s of slots) if (s.status === 'pendente' && moved.has(s.id)) { s.status = 'trocado'; s.movedTo = moved.get(s.id); }
  for (const s of slots) if (s.status === 'pendente' && skipped.has(s.id)) s.status = 'pulado';
  // Quem entrou no lugar: acrescentados do dia e treinos feitos fora do plano.
  const subs: { tpl?: string; workout?: string }[] = [...added.map((tpl) => ({ tpl })), ...dayW.filter((w) => !used.has(w.id)).map((w) => ({ workout: w.id }))];
  for (const s of slots) {
    if (!subs.length) break;
    if (s.status !== 'pulado' || !base.includes(s.id)) continue;
    const by = subs.shift()!;
    s.status = 'trocado'; s.byTemplate = by.tpl; s.byWorkout = by.workout;
  }
  return slots;
}

/** Conta na semana? Trocado por outro planejado sai da conta (o novo já conta); trocado por um treino feito fora do plano conta uma vez, como cumprido. */
export const slotCounts = (s: TrainingSlot) => s.status !== 'trocado' || !!s.byWorkout;
export const slotDone = (s: TrainingSlot) => s.status === 'feito' || (s.status === 'trocado' && !!s.byWorkout);

/** Refeições planejadas do dia; a troca combinada com a nutricionista para aquela data vale no lugar do plano. */
export function plannedFood(plan: Plan | undefined, date: DateKey, extras?: DayMods['extras']): Record<string, string | null> {
  const base = plan?.food?.[isoWeekday(date)] ?? {};
  const day = (extras ?? []).filter((e) => e.date === date && e.domain === 'food' && !e.deleted);
  if (!day.length) return base;
  const out = { ...base };
  for (const e of day.sort((a: any, b: any) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0))) { const i = e.ref.indexOf(':'); if (i > 0) out[e.ref.slice(0, i)] = e.ref.slice(i + 1); }
  return out;
}

/** Primeiro dia em que um plano de treino novo pode valer: hoje, ou amanhã se ela já treinou hoje.
 *  Plano aprovado depois do treino do dia não acrescenta sessão nova a um dia que já foi cumprido. */
export function trainingPlanFirstDay(today: DateKey, workouts: { date: DateKey; deleted?: 0 | 1 }[] | undefined): DateKey {
  return (workouts ?? []).some((w) => w.date === today && !w.deleted) ? addDays(today, 1) : today;
}

/** Ao salvar um plano: se a versão vigente começou antes de hoje, cria nova versão a partir de hoje
 *  (o passado continua mostrando o plano antigo). Caso contrário, edita a versão de hoje. */
export function planSaveTarget(current: Plan | undefined, today: DateKey): { mode: 'update'; id: string } | { mode: 'create'; validFrom: DateKey } {
  if (current && current.validFrom >= today) return { mode: 'update', id: current.id };
  return { mode: 'create', validFrom: today };
}

/** Ativos marcados por ela que aparecem juntos no mesmo período (alerta de conferência, não regra). */
/** Ativos fortes que se encontram na mesma pele: só conta quando são da mesma área (retinol no rosto e ácido no corpo não se somam). */
export function activesTogether(ids: string[], products: Product[]): Product[] {
  const act = products.filter((p) => p.active && ids.includes(p.id));
  const byArea = new Map<string, Product[]>();
  for (const p of act) { const a = p.area ?? 'rosto'; byArea.set(a, [...(byArea.get(a) ?? []), p]); }
  return [...byArea.values()].filter((l) => l.length >= 2).flat();
}

/* ---------------- Hábitos ---------------- */

export interface HabitDayState {
  done: boolean;
  viaWorkout: boolean;
  manual: boolean;
}

export function habitDay(h: Habit, date: DateKey, logs: HabitLog[], workouts: Workout[]): HabitDayState {
  const manual = logs.some((l) => l.habitId === h.id && l.date === date && l.done);
  const viaWorkout = !!h.modalityId && workouts.some((w) => w.date === date && w.modalityId === h.modalityId);
  return { done: manual || viaWorkout, viaWorkout, manual };
}

/** Datas distintas em que o hábito foi cumprido no intervalo. Treino + marcação no mesmo dia contam uma vez. */
export function habitDoneDates(h: Habit, from: DateKey, to: DateKey, logs: HabitLog[], workouts: Workout[]): DateKey[] {
  const set = new Set<DateKey>();
  for (const l of logs) if (l.habitId === h.id && l.done && l.date >= from && l.date <= to) set.add(l.date);
  if (h.modalityId) for (const w of workouts) if (w.modalityId === h.modalityId && w.date >= from && w.date <= to) set.add(w.date);
  return [...set].sort();
}

export function habitPeriod(h: Habit, date: DateKey): { from: DateKey; to: DateKey } {
  if (h.freq === 'semanal') { const s = weekStart(date); return { from: s, to: addDays(s, 6) }; }
  if (h.freq === 'mensal') return { from: monthStart(date), to: monthEnd(date) };
  return { from: date, to: date };
}

export function habitProgress(h: Habit, date: DateKey, logs: HabitLog[], workouts: Workout[]) {
  const { from, to } = habitPeriod(h, date);
  const count = habitDoneDates(h, from, to, logs, workouts).length;
  return { count, target: h.target, from, to };
}

/* ---------------- Sugestão de tarefas ---------------- */

export interface SuggestContext {
  time?: 'curta' | 'media' | 'longa'; // 10–15, 30, 1h+
  money?: 'sem_gastar' | 'posso_comprar';
  place?: 'em_casa' | 'na_rua' | 'tela';
}

const PRIO_SCORE: Record<Priority, number> = { alta: 30, media: 20, baixa: 10 };

export function suggestTasks(tasks: Task[], logs: SuggestionLog[], date: DateKey, ctx: SuggestContext = {}, limit = 3): Task[] {
  const recentDismiss = (id: string) =>
    logs.filter((l) => l.taskId === id && l.action === 'dispensada' && l.date <= date && l.date >= addDays(date, -6)).length;
  const deferredToday = (id: string) => logs.some((l) => l.taskId === id && l.date === date && (l.action === 'adiada' || l.action === 'dispensada'));

  const scored = tasks
    .filter((t) => t.status === 'pendente' && t.plannedDate !== date && !deferredToday(t.id))
    .filter((t) => {
      if (ctx.money === 'sem_gastar' && (t.costEst ?? 0) > 0) return false;
      if (ctx.time === 'curta' && t.minutes && t.minutes > 20) return false;
      if (ctx.time === 'media' && t.minutes && t.minutes > 45) return false;
      if (ctx.place === 'em_casa' && t.mode && !['em_casa', 'celular', 'computador'].includes(t.mode)) return false;
      if (ctx.place === 'na_rua' && t.mode && !['na_rua', 'presencial', 'celular'].includes(t.mode)) return false;
      if (ctx.place === 'tela' && t.mode && !['celular', 'computador'].includes(t.mode)) return false;
      return true;
    })
    .map((t) => {
      let s = PRIO_SCORE[t.priority];
      if (t.nextStep) s += 4; // fica mais fácil começar
      if (ctx.time === 'curta' && t.minutes && t.minutes <= 15) s += 3;
      if (t.plannedDate && t.plannedDate < date) s += 2; // já escolhida antes e não feita
      s -= recentDismiss(t.id) * 8;
      return { t, s };
    })
    .sort((a, b) => b.s - a.s || a.t.createdAt - b.t.createdAt || a.t.title.localeCompare(b.t.title));
  return scored.slice(0, limit).map((x) => x.t);
}

/** Justificativa baseada só em dados reais da tarefa. */
export function suggestionReason(t: Task, priorityLabel: string): string {
  const parts = [`Prioridade ${priorityLabel.toLowerCase()}`];
  if (t.minutes) parts.push(`cerca de ${t.minutes} min`);
  if (t.costEst) parts.push(`custo estimado R$ ${t.costEst.toLocaleString('pt-BR')}`);
  let s = parts.join(', ');
  if (t.nextStep) s += `. Para começar: ${t.nextStep.charAt(0).toLowerCase() + t.nextStep.slice(1)}`;
  return s + (s.endsWith('.') ? '' : '.');
}

/* ---------------- Tarefas ---------------- */

export function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function matchesSearch(t: Task, q: string): boolean {
  const n = normalize(q.trim());
  if (!n) return true;
  const hay = normalize([t.title, t.description, t.subcategory, t.nextStep, ...(t.tags ?? []), t.owner].filter(Boolean).join(' '));
  return n.split(/\s+/).every((w) => hay.includes(w));
}

export function completeTask(t: Task, date: DateKey): Partial<Task> {
  return {
    status: 'concluida',
    completedDate: date,
    history: [...(t.history ?? []), { at: Date.now(), text: `Concluída em ${date}` }]
  };
}

export function reopenTask(t: Task): Partial<Task> {
  return {
    status: 'pendente',
    completedDate: null,
    history: [...(t.history ?? []), { at: Date.now(), text: 'Reaberta' }]
  };
}

export function moveTask(t: Task, to: DateKey | null): Partial<Task> {
  return {
    plannedDate: to,
    history: [...(t.history ?? []), { at: Date.now(), text: to ? `Escolhida para ${to}` : 'Retirada do dia' }]
  };
}

/** Tarefas que aparecem num dia: escolhidas para ele ou concluídas nele. */
export function tasksForDay(tasks: Task[], date: DateKey): Task[] {
  return tasks
    .filter((t) => t.status !== 'arquivada' && (t.plannedDate === date || t.completedDate === date))
    .sort((a, b) => Number(a.status === 'concluida') - Number(b.status === 'concluida') || PRIO_SCORE[b.priority] - PRIO_SCORE[a.priority]);
}

/* ---------------- Resumo do dia ---------------- */

export interface DayFacts {
  skinAm: boolean; skinPm: boolean; food: boolean; training: boolean; habits: boolean;
}
export function daySummary(f: DayFacts) {
  const items = [f.skinAm, f.skinPm, f.food, f.training, f.habits];
  return { done: items.filter(Boolean).length, total: items.length };
}
