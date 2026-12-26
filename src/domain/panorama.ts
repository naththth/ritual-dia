// Panorama do app: o que todas as especialistas enxergam, além dos dados da própria área.
// Elas trabalham como um time no mesmo app: nenhuma deve dizer que "não tem acesso" a outra área.
import { mealLabel } from './workoutMeal';
import { all, byDateRange, get, getMeta } from '../db/db';
import { activeTraining, planFor, plannedTraining, plannedFood } from './rules';
import { totals } from './nutrition';
import { addDays, isoWeekday, todayKey, type DateKey } from '../lib/dates';
import { nextDue, scheduleLabel } from './mind';
import type { Intake, IntakeLog } from '../db/types';

export type PanoramaWho = 'treinadora' | 'nutricionista' | 'dermatologista' | 'mente' | 'carreira' | 'pessoal';

export const PANORAMA_RULES = 'Vocês são um time dentro do mesmo app e você enxerga o app inteiro: o que está em panorama_do_app vale como dado seu. Nunca diga que não tem acesso a outra área nem que é "só o módulo" da sua. Antes de pedir um dado a ela, procure no panorama e no resto do contexto; se não estiver lá, diga que não está registrado no app (e onde ela registra), sem pedir para ela abrir outra aba e conferir. Use o que as outras áreas mostram quando mudar sua resposta, citando o dado. Não refaça o plano de outra especialista: comente o efeito na sua área e, se precisar mudar algo lá, diga com quem falar. Remédios e aplicações: informe agenda, próxima data e o que foi registrado; nunca sugira iniciar, parar, mudar dose, adiantar, atrasar ou compensar dose.';

const hm = (t: number) => new Date(t).toTimeString().slice(0, 5);
const DIA = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

/** Remédios, vitaminas, suplementos e aplicações: agenda, próxima data, o que já foi registrado. Usa o apelido quando ela definiu um. */
export function intakesForAI(intakes: Intake[], logs: IntakeLog[], today: DateKey) {
  return intakes.filter((i) => i.active && !i.deleted).sort((a, b) => a.order - b.order).map((i) => {
    const mine = logs.filter((l) => l.itemId === i.id && !l.deleted).sort((a, b) => (b.date + b.slot).localeCompare(a.date + a.slot));
    const last = mine.find((l) => l.status === 'tomei');
    const next = nextDue(i, today);
    const todayLogs = mine.filter((l) => l.date === today);
    return {
      nome: i.alias?.trim() || i.name,
      tipo: i.type,
      dose: i.alias ? undefined : i.dose || undefined,
      agenda: scheduleLabel(i),
      dias_da_semana: i.freq === 'semanal' && i.days?.length ? i.days.map((d) => DIA[d]) : undefined,
      proxima_data: i.freq && i.freq !== 'diaria' && next ? `${next} (${DIA[isoWeekday(next)]})` : undefined,
      tem_hoje: next === today,
      registrado_hoje: todayLogs.length ? todayLogs.map((l) => `${l.slot}: ${l.status}${l.takenAt ? ` às ${l.takenAt}` : ''}`) : undefined,
      ultima_tomada_registrada: last ? `${last.date} (${DIA[isoWeekday(last.date)]})${last.takenAt ? ` às ${last.takenAt}` : ''}` : undefined,
      regra: i.rule || undefined
    };
  });
}

/** Treinos (planejados, tirados do dia, feitos) e refeições de hoje e dos próximos 2 dias, como estão no app agora. */
export async function todayDetail(today: DateKey) {
  const to = addDays(today, 2);
  const [plans, tmpls, mods, extras, skips, workouts, meals, foods, mtmpls, settings, water] = await Promise.all([
    all('plan'), all('wtemplate'), all('modality'), byDateRange('extra', today, to), byDateRange('skip', today, to),
    byDateRange('workout', today, today), byDateRange('meal', today, today), all('food'), all('mtemplate'), get<'settings'>('settings'), byDateRange('water', today, today)
  ]);
  const mod = (id?: string) => mods.find((m) => m.id === id)?.name;
  const days = [];
  for (let d = today; d <= to; d = addDays(d, 1)) {
    // Só o que vale no dia; o que ela tirou (pulado, trocado ou mudado de dia) vai à parte, para não ser lido como treino do dia.
    const plannedIds = plannedTraining(planFor(plans, 'training', d), d, extras);
    const ids = activeTraining(planFor(plans, 'training', d), d, extras, skips);
    const fora = plannedIds.filter((id) => !ids.includes(id)).map((id) => tmpls.find((t) => t.id === id)?.name).filter(Boolean);
    const treinos = ids.map((id) => tmpls.find((t) => t.id === id)).filter(Boolean).map((t) => ({
      nome: t!.name, modalidade: mod(t!.modalityId), minutos: t!.duration, intensidade: t!.intensity, horario: t!.time,
      combinado_com_a_treinadora: extras.some((x) => x.date === d && (x.domain ?? 'training') === 'training' && x.ref === t!.id) || undefined
    }));
    const pf = plannedFood(planFor(plans, 'food', d), d, extras);
    days.push({
      data: d, treinos, treinos_tirados_do_dia: fora.length ? fora : undefined,
      refeicoes_planejadas: Object.entries(pf).filter(([, v]) => v).map(([k, v]) => ({ refeicao: settings?.mealTypes?.find((m) => m.id === k)?.label ?? k, modelo: mtmpls.find((x) => x.id === v)?.name, pulada: skips.some((x) => x.domain === 'food' && x.date === d && x.ref === k) || undefined }))
    });
  }
  const fname = (id: string) => foods.find((f) => f.id === id)?.name ?? '?';
  const eaten = meals.filter((m) => m.items.length);
  const tot = totals(eaten.flatMap((m) => m.items), foods).n;
  return {
    dias: days,
    treinos_feitos_hoje: workouts.map((w) => ({ modalidade: mod(w.modalityId), minutos: w.duration, horario: w.startTime ? hm(new Date(w.startTime).getTime()) : undefined, esforco: w.rpe, como_foi: w.feeling })),
    comeu_hoje: eaten.map((m) => ({ refeicao: mealLabel(m.mealType, settings?.mealTypes), registrada_as: hm(m.createdAt), itens: m.items.map((i) => `${fname(i.foodId)} ${i.portion}`), kcal: Math.round(totals(m.items, foods).n.kcal), proteina_g: Math.round(totals(m.items, foods).n.p) })),
    total_hoje: { kcal: Math.round(tot.kcal), proteina_g: Math.round(tot.p) },
    meta_do_dia: settings?.targets ? { kcal: settings.targets.kcal, proteina_g: settings.targets.p } : undefined,
    agua_hoje_ml: water.reduce((a, w) => a + (w.ml ?? 0), 0) || undefined
  };
}

const CHATS: { who: PanoramaWho; open: string; sess: string; label: string }[] = [
  { who: 'treinadora', open: 'coach-chat', sess: 'coach-sessions', label: 'treinadora' },
  { who: 'nutricionista', open: 'food-chat', sess: 'food-sessions', label: 'nutricionista' },
  { who: 'dermatologista', open: 'skin-chat', sess: 'skin-sessions', label: 'dermatologista' },
  { who: 'mente', open: 'mind-chat', sess: 'mind-sessions', label: 'especialista da Mente' },
  { who: 'carreira', open: 'career-chat', sess: 'career-sessions', label: 'mentora de Carreira' },
  { who: 'pessoal', open: 'pessoal-chat', sess: 'pessoal-sessions', label: 'IA pessoal' }
];

/** O que ela conversou e mudou com as outras especialistas (conversa aberta e as 3 últimas encerradas). */
export async function otherSpecialists(except?: PanoramaWho) {
  const pick = async (c: (typeof CHATS)[number]) => {
    const msgs = ((await getMeta<any[]>(c.open)) ?? []).slice(-6);
    const past = ((await getMeta<any[]>(c.sess)) ?? []).slice(0, 3);
    if (!msgs.length && !past.length) return undefined;
    return {
      especialista: c.label,
      conversa_aberta: msgs.length ? msgs.map((m) => ({ quem: m.from === 'me' ? 'ela' : c.label, texto: String(m.text ?? '').slice(0, 400), mudou_no_app: m.undone ? undefined : m.done })) : undefined,
      anteriores: past.length ? past.map((s) => ({ data: new Date(s.start).toISOString().slice(0, 10), assunto: s.title, mudou_no_app: (s.done ?? []).slice(0, 6) })) : undefined
    };
  };
  // A conversa com a IA pessoal passa por humor, sono e saúde: das especialistas, só a da Mente a recebe.
  return (await Promise.all(CHATS.filter((c) => c.who !== except && (c.who !== 'pessoal' || except === 'mente')).map(pick))).filter(Boolean);
}

/** Cuidados registrados nos últimos 2 dias: períodos feitos, como estava a pele, sinais. */
async function careRecent(today: DateKey) {
  const [logs, products] = await Promise.all([byDateRange('skin', addDays(today, -1), today), all('product')]);
  if (!logs.length) return undefined;
  const pname = (id: string) => { const p = products.find((x) => x.id === id); return p ? `${p.brand ? `${p.brand} ` : ''}${p.name}` : undefined; };
  return logs.sort((a, b) => (a.date + a.period).localeCompare(b.date + b.period)).map((l) => ({
    data: l.date, periodo: l.period === 'am' ? 'manhã' : l.period === 'pm' ? 'noite' : l.period,
    pulado: l.skipped || undefined, recuperacao: l.recovery || undefined, condicao: l.condition,
    sinais: Object.keys(l.signals ?? {}).length ? l.signals : undefined,
    produtos: l.productIds.map(pname).filter(Boolean)
  }));
}

/** Tarefas pendentes com data nos próximos 7 dias ou atrasadas, e as de alta prioridade. */
async function tasksSoon(today: DateKey) {
  const tasks = (await all('task')).filter((t) => t.status === 'pendente');
  const lim = addDays(today, 7);
  const when = (t: (typeof tasks)[number]) => t.appointmentDate ?? t.plannedDate ?? undefined;
  const pick = tasks.filter((t) => { const w = when(t); return (w && w <= lim) || t.priority === 'alta'; })
    .sort((a, b) => (when(a) ?? '9999').localeCompare(when(b) ?? '9999')).slice(0, 15);
  return pick.length ? pick.map((t) => ({ titulo: t.title, para: when(t), compromisso: t.appointmentDate ? true : undefined, prioridade: t.priority })) : undefined;
}

/** Monta o panorama para uma especialista, sem repetir o que a própria área já manda em detalhe. */
export async function panoramaForAI(who: PanoramaWho, today: DateKey = todayKey()) {
  const from = addDays(today, -45);
  const [intakes, logs] = await Promise.all([all('intake'), byDateRange('intakelog', from, today)]);
  const out: Record<string, unknown> = { como_usar: PANORAMA_RULES };
  const st = await get<'settings'>('settings');
  const meds = intakesForAI(intakes, logs, today);
  const { modulosDe } = await import('./modulos');
  const on = modulosDe(st);
  if (meds.length && on.has('mente')) out.remedios_vitaminas_e_aplicacoes = meds;
  // Treino e alimentação de hoje e dos próximos dias: a treinadora, a nutricionista e a Mente já recebem isso em detalhe.
  if ((who === 'dermatologista' || who === 'carreira') && (on.has('treino') || on.has('dieta'))) out.treino_e_alimentacao = await todayDetail(today);
  if (who !== 'dermatologista' && on.has('pele')) { const c = await careRecent(today); if (c) out.cuidados_registrados = c; }
  if (who !== 'carreira' && on.has('tarefas')) { const t = await tasksSoon(today); if (t) out.tarefas_proximas = t; }
  const { rastrosParaIA } = await import('./rastreadores');
  const rastros = !on.has('habitos') ? undefined : await rastrosParaIA(await all('tracker'), today);
  if (rastros) out.rastreadores_dela = rastros;
  const agenda = (await byDateRange('agenda', today, addDays(today, 2))).filter((d) => d.eventos.length);
  if (agenda.length) out.agenda_externa = agenda.map((d) => ({ data: d.date, compromissos: d.eventos.map((e) => ({ titulo: e.titulo, inicio: e.inicio, fim: e.fim, dia_todo: e.diaTodo })) }));
  if (st?.diaLeve === today) out.dia_leve = 'Ela pediu um dia leve hoje: só o essencial. Não cobre meta nem proponha tarefa extra.';
  // A Mente já recebe as conversas da treinadora, da nutricionista e da dermatologista pelo próprio contexto.
  const others = await otherSpecialists(who);
  if (others.length) out.conversas_com_as_outras_especialistas = others;
  return out;
}
