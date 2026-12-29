// Conversa com a treinadora na aba Treino: ela conta o que aconteceu, a IA traduz em ações e o app aplica.
import { mealLabel } from './workoutMeal';
import { db, all, byDateRange, get, getKind, remove, restore, update, upsert, uid, getMeta, setMeta } from '../db/db';
import { metricsForAI, shortLine } from './workoutMetrics';
import { rollbackAction } from './specchat';
import { addDays, isoWeekday, todayKey, type DateKey } from '../lib/dates';
import { activeTraining, planFor, plannedFood, plannedTraining } from './rules';
import { portionText, totals } from './nutrition';
import { wellnessForAI } from './wellness';
import { askAI } from './ai';
import { exerciseVolume, repsPerSet, topLoad } from './strength';
import { clashes, existingSession, STRENGTH_MODS } from './trainingOps';
import { lerExercicios, notaSemLista } from './treino-print';
import type { AnyRecord, Intensity, StrengthExercise, TrainingRule, Workout, WorkoutStep } from '../db/types';

/** Treino que a treinadora montou para um dia e espera o aprovo dela antes de entrar no app e no MyWhoosh. */
export interface CoachProposal {
  date: DateKey;
  name: string;
  modalityId: string;
  minutes: number;
  intensity: Intensity;
  time?: string;
  steps?: WorkoutStep[];
  /** Força: os exercícios, um a um. */
  exercises?: StrengthExercise[];
  /** 'dia' (padrão) vale só na data; 'semana' entra no plano, no mesmo dia de toda semana, a partir da data. */
  scope?: 'dia' | 'semana';
  note?: string;
  /** Treinos daquele dia que saem para este entrar (do plano semanal ou avulsos de antes). */
  replaces: string[];
  status?: 'aprovado' | 'descartado';
  /** Resultado do envio ao intervals.icu depois do aprovo. */
  sent?: 'enviado' | 'sem_conexao' | 'falhou';
}

export interface CoachMsg {
  from: 'ai' | 'me';
  text: string;
  /** Miniaturas das fotos e prints que ela mandou, só para mostrar na conversa. */
  images?: string[];
  /** O que foi feito no app, em frases curtas. */
  done?: string[];
  /** O que ela pediu e não deu para fazer. */
  failed?: string[];
  suggestion?: string;
  /** Registros como estavam antes, para desfazer. */
  undo?: { id: string; before?: AnyRecord }[];
  undone?: boolean;
  proposal?: CoachProposal;
  at: number;
}

const KEY = 'coach-chat';
const SESS = 'coach-sessions';
const DAY = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
/** Sem mensagem há mais que isto, a conversa vira sessão encerrada e a próxima abertura começa do zero. */
export const COACH_STALE_MS = 6 * 3600_000;

/** Conversa encerrada: só o assunto e o que mudou no app vão para as próximas conversas. */
export interface CoachSession { id: string; start: number; end: number; title: string; done: string[]; msgs: CoachMsg[] }

export async function loadCoachChat(): Promise<CoachMsg[]> {
  return (await getMeta<CoachMsg[]>(KEY)) ?? [];
}
export async function saveCoachChat(list: CoachMsg[]) {
  await setMeta(KEY, list.slice(-40));
}
export async function loadCoachSessions(): Promise<CoachSession[]> {
  return (await getMeta<CoachSession[]>(SESS)) ?? [];
}

/** Resume a conversa em assunto (a primeira fala dela) e no que de fato mudou no app (sem o que foi desfeito). */
export function summarizeSession(msgs: CoachMsg[]): CoachSession {
  const first = msgs.find((m) => m.from === 'me')?.text.trim() || (msgs.some((m) => m.images?.length) ? 'Foto' : '');
  const done = msgs.flatMap((m) => (m.undone ? [] : m.done ?? []));
  const start = msgs[0]?.at ?? Date.now();
  return {
    id: `cs${start.toString(36)}`, start, end: msgs[msgs.length - 1]?.at ?? start,
    title: first.length > 70 ? `${first.slice(0, 68).trimEnd()}…` : first,
    done: Array.from(new Set(done)).slice(0, 12),
    // Guardada para consulta; sem as cópias de registros do desfazer, que só valem na conversa aberta, e sem as fotos, que pesam.
    msgs: msgs.map(({ undo, images, ...m }) => (images?.length ? { ...m, text: m.text || '(foto)' } : m))
  };
}

/** Encerra a conversa atual: vai para as anteriores (se ela chegou a falar algo) e a atual fica vazia. */
export async function archiveCoachChat(msgs: CoachMsg[]) {
  if (msgs.some((m) => m.from === 'me')) {
    const list = await loadCoachSessions();
    await setMeta(SESS, [summarizeSession(msgs), ...list].slice(0, 30));
  }
  await setMeta(KEY, []);
}

/** Ao abrir: continua a conversa do momento ou, se parada há horas, encerra e começa outra. */
export async function openCoachChat(now = Date.now()): Promise<CoachMsg[]> {
  const msgs = await loadCoachChat();
  const last = msgs[msgs.length - 1]?.at ?? 0;
  if (msgs.length && now - last > COACH_STALE_MS) { await archiveCoachChat(msgs); return []; }
  return msgs;
}

const hhmm = (iso?: string) => { if (!iso) return undefined; const d = new Date(iso); return Number.isNaN(d.getTime()) ? undefined : d.toTimeString().slice(0, 5); };

/** Proposta como a treinadora lê na conversa: sem isto, "muda para quarta" não teria de onde partir. */
const propostaParaIA = (p: CoachProposal) => ({
  situacao: p.status ?? 'esperando o aprovo dela', data: p.date, nome: p.name, modalidade_id: p.modalityId, minutos: p.minutes, intensidade: p.intensity, horario: p.time, nota: p.note,
  repete: p.exercises ? p.scope ?? 'dia' : undefined, do_treinador: p.exercises?.some((e) => e.coach) || undefined,
  blocos: p.steps?.map((s) => ({ rotulo: s.label, minutos: s.minutes, pct: s.pct, alvo: s.target })),
  exercicios: p.exercises?.map((e) => ({ nome: e.name, grupo: e.group, series: e.sets, reps: e.reps, reps_por_serie: e.setReps, carga_kg: e.loadKg, cargas_por_serie: e.setLoads, como_fazer: e.how }))
});

async function context(text: string, history: CoachMsg[], fotos?: number) {
  const today = todayKey();
  const [mods, plans, tmpls, settings] = await Promise.all([all('modality'), all('plan'), all('wtemplate'), get<'settings'>('settings')]);
  const workouts = (await byDateRange('workout', addDays(today, -21), today)).sort((a, b) => (a.startTime ?? a.date).localeCompare(b.startTime ?? b.date));
  const skips = (await byDateRange('skip', addDays(today, -7), addDays(today, 7))).filter((s) => s.domain === 'training');
  const extras = await byDateRange('extra', addDays(today, -7), addDays(today, 7));
  const tp = planFor(plans, 'training', today);
  const tname = (id?: string) => tmpls.find((t) => t.id === id)?.name;
  const sessions = (await loadCoachSessions()).slice(0, 3);
  const food = await foodContext(today, plans, settings);
  const wellness = (await byDateRange('wellness', addDays(today, -3), today)).sort((a, b) => a.date.localeCompare(b.date)).map(wellnessForAI);
  return {
    hoje: today,
    dia_semana_hoje: isoWeekday(today),
    fala_dela: text, fotos_nesta_mensagem: fotos || undefined,
    // Só a conversa aberta vai inteira; das anteriores, o assunto e o que mudou.
    conversas_anteriores: sessions.map((c) => ({ data: new Date(c.start).toISOString().slice(0, 10), assunto: c.title, mudou_no_app: c.done.slice(0, 6) })),
    conversa: history.slice(-12).map((m) => ({ quem: m.from === 'me' ? 'ela' : 'treinadora', texto: m.text, feito: m.done, com_foto: m.images?.length ? true : undefined, proposta: m.proposal ? propostaParaIA(m.proposal) : undefined })),
    modalidades: mods.filter((m) => !m.archived).map((m) => ({ id: m.id, nome: m.name })),
    treinos_recentes: workouts.map((w) => ({
      id: w.id, data: w.date, dia_semana: isoWeekday(w.date), horario: hhmm(w.startTime), nome: w.name ?? tname(w.templateId),
      modalidade_id: w.modalityId, origem: w.metrics?.source ?? 'registro manual', esporte_do_relogio: w.metrics?.sport,
      minutos: w.duration, intensidade: w.intensity, esforco: w.rpe, como_foi: w.feeling, reclassificado_de: w.reclassifiedFrom,
      // Musculação: o que ela lançou no card do treino (carga da série mais pesada, carga de cada série e o programado).
      exercicios: w.exercises?.length ? w.exercises.map((e) => ({
        nome: e.name, series: e.sets, reps: e.reps, reps_por_serie: e.setReps?.length ? repsPerSet(e) : undefined, carga_kg: topLoad(e), cargas_por_serie: e.setLoads?.length ? e.setLoads : undefined,
        volume_kg: exerciseVolume(e), programado: e.planned ? { nome: e.planned.name, series: e.planned.sets, reps: e.planned.reps, reps_por_serie: e.planned.setReps, carga_kg: topLoad(e.planned) } : undefined
      })) : undefined,
      metricas: w.metrics ? { esporte: metricsForAI(w)?.esporte, tss: w.metrics.tss, np: w.metrics.np, potencia_media: w.metrics.avgPower, fc_media: w.metrics.avgHr, kcal: w.metrics.kcal, distancia_e_ritmo: shortLine(w).join(', ') || undefined } : undefined
    })),
    plano_da_semana: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ dia: d, nome_dia: DAY[d], treinos: (tp?.training?.[d] ?? []).map((id) => tmpls.find((t) => t.id === id)).filter(Boolean).map((t) => ({ template_id: t!.id, nome: t!.name, modalidade_id: t!.modalityId, horario: t!.time, minutos: t!.duration })) })),
    planejado_hoje: activeTraining(tp, today, extras, skips).map((id) => ({ template_id: id, nome: tname(id) })),
    ftp: settings?.ftp ?? null,
    // Ciclo periodizado: semana, fase, desafios e alvos da semana (o que dá para mudar com refazer_semana).
    periodizacao: await (await import('./trainingWeek')).periodizationForAI(today),
    intervals_conectado: !!settings?.intervals?.connected,
    // Hoje e os próximos 6 dias como estão de fato: plano semanal + avulsos combinados, menos o que ela pulou.
    proximos_dias: Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => ({
      data: d, dia_semana: isoWeekday(d),
      treinos: plannedTraining(planFor(plans, 'training', d), d, extras).map((id) => tmpls.find((t) => t.id === id)).filter(Boolean).map((t) => ({
        template_id: t!.id, nome: t!.name, modalidade_id: t!.modalityId, minutos: t!.duration, intensidade: t!.intensity, horario: t!.time,
        avulso: !!t!.oneOff, pulado: skips.some((s) => s.date === d && s.ref === t!.id),
        blocos: (t!.steps ?? t!.runSteps)?.map((st) => ({ rotulo: st.label, minutos: st.minutes, pct: st.pct, alvo: st.target }))
      }))
    })),
    pulados: skips.map((s) => ({ data: s.date, template_id: s.ref, nome: tname(s.ref) })),
    regras_de_classificacao: (settings?.trainingRules ?? []).map((r) => ({ id: r.id, descricao: r.text, de_modalidade_id: r.fromModalityId, para_modalidade_id: r.toModalityId, dias_semana: r.weekdays, de: r.from, ate: r.to })),
    preferencias_de_treino: settings?.aiPrefs?.training ?? '',
    // Visão do resto do dia dela, em resumo: o que comeu (hoje e ontem), metas e recuperação.
    alimentacao: food,
    sono_e_recuperacao: wellness
  };
}

/** Refeições de hoje e de ontem com horário, itens e macros, mais as metas do dia: o suficiente para falar de pré e pós-treino. */
async function foodContext(today: DateKey, plans: Awaited<ReturnType<typeof all<'plan'>>>, settings?: Awaited<ReturnType<typeof get<'settings'>>>) {
  const [meals, foods, mtmpls, water, extras] = await Promise.all([byDateRange('meal', addDays(today, -1), today), all('food'), all('mtemplate'), byDateRange('water', today, today), byDateRange('extra', today, today)]);
  const label = (id: string) => mealLabel(id, settings?.mealTypes);
  const r1 = (n?: number) => (n == null ? undefined : Math.round(n));
  const macros = (n: { kcal: number; p: number; c: number; f: number }) => ({ kcal: r1(n.kcal), proteina_g: r1(n.p), carbo_g: r1(n.c), gordura_g: r1(n.f) });
  const planItems = Object.values(plannedFood(planFor(plans, 'food', today), today, extras)).flatMap((id) => mtmpls.find((t) => t.id === id)?.items ?? []);
  const planTot = planItems.length ? totals(planItems, foods).n : undefined;
  const t = settings?.targets;
  const eatenToday = totals(meals.filter((m) => m.date === today).flatMap((m) => m.items), foods);
  return {
    refeicoes: meals.filter((m) => m.items?.length).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt).map((m) => {
      const tot = totals(m.items, foods);
      return {
        data: m.date, refeicao: label(m.mealType), horario_planejado: settings?.mealTimes?.[m.mealType], registrada_as: hhmm(new Date(m.createdAt).toISOString()),
        itens: m.items.map((i) => { const f = foods.find((x) => x.id === i.foodId); return `${f?.name ?? '?'} (${portionText(f, i)})`; }),
        ...macros(tot.n), itens_sem_tabela: tot.missing || undefined, como_foi: m.feeling || undefined
      };
    }),
    total_hoje: macros(eatenToday.n),
    meta_do_dia: { kcal: r1(t?.kcal ?? planTot?.kcal), proteina_g: r1(t?.p ?? planTot?.p), carbo_g: r1(t?.c ?? planTot?.c), gordura_g: r1(t?.f ?? planTot?.f), origem: t?.kcal ? 'metas dela' : planTot ? 'plano alimentar' : undefined },
    agua_hoje_ml: water.reduce((a, w) => a + (w.ml ?? 0), 0) || undefined,
    restricoes: settings?.foodPrefs?.length ? settings.foodPrefs : undefined,
    preferencias_alimentacao: settings?.aiPrefs?.food || undefined
  };
}

const HM = /^\d{2}:\d{2}$/;
const INT = ['leve', 'moderada', 'intensa'];

/** Manda a fala para a treinadora e aplica no app o que ela decidiu. */
export async function askCoach(text: string, history: CoachMsg[], images?: { mime: string; data: string }[]): Promise<CoachMsg & { more?: CoachProposal[] }> {
  const ctx = await context(text, history, images?.length);
  const r = await askAI<any>('training_coach', ctx, images);
  const mods = await all('modality');
  const modName = (id?: string) => mods.find((m) => m.id === id)?.name ?? id ?? '';
  const done: string[] = [];
  const failed: string[] = [];
  const undo: { id: string; before?: AnyRecord }[] = [];
  const snap = async (id: string) => { if (!undo.some((u) => u.id === id)) undo.push({ id, before: await db.records.get(id) }); };
  const validMod = (id?: string) => !!id && mods.some((m) => m.id === id);
  const label = (w: Workout) => `${modName(w.modalityId)} de ${DAY[isoWeekday(w.date)]} ${w.date.slice(8, 10)}/${w.date.slice(5, 7)}`;
  let rulesChanged = false;
  let ftpChanged = false;
  // Um print pode trazer mais de um treino: cada um vira uma proposta, aprovada à parte.
  const proposals: CoachProposal[] = [];
  let planMoved = false;
  const ddmm = (d: DateKey) => `${DAY[isoWeekday(d)]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const isDate = (d: unknown): d is DateKey => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  /** O que vale de fato no dia: plano da semana + avulsos, com os registros mais recentes. */
  const plannedOn = async (d: DateKey) => plannedTraining(planFor(await all('plan'), 'training', d), d, await byDateRange('extra', d, d));
  /** O que está valendo no dia: planejado menos o que ficou como "não hoje" ou mudou de dia. */
  const activeOn = async (d: DateKey) => {
    const sk = (await byDateRange('skip', d, d)).filter((x) => x.domain === 'training');
    return (await plannedOn(d)).filter((id) => !sk.some((x) => x.ref === id));
  };
  /** Tira um planejado do dia como "não hoje" (ou, se ele mudou de dia, marcando para onde foi). Avulso do dia sai em vez de ganhar pulo. */
  const takeOut = async (date: DateKey, ref: string, movedTo?: DateKey) => {
    const extraId = `extra:${date}:training:${ref}`;
    if (await get(extraId)) {
      await snap(extraId); await remove(extraId);
      // Já tinha vindo de outro dia: o pulo da origem passa a apontar para o dia novo; se só saiu, a origem fica como não feito.
      for (const sk of await all('skip')) if (sk.domain === 'training' && sk.ref === ref && sk.movedTo === date) { await snap(sk.id); await update<'skip'>(sk.id, { movedTo }); }
      return;
    }
    const id = `skip:${date}:training:${ref}`;
    await snap(id);
    await upsert('skip', id, movedTo ? { date, domain: 'training', ref, movedTo } : { date, domain: 'training', ref });
  };
  /** Põe de volta no dia um treino que já existe: tira o "não hoje" (desfazendo a mudança de dia, se houver) ou acrescenta o avulso. Nunca cria cópia. */
  const bringBack = async (date: DateKey, ref: string) => {
    const skipId = `skip:${date}:training:${ref}`;
    const sk = await get<'skip'>(skipId);
    if (sk) {
      if (sk.movedTo) { const away = `extra:${sk.movedTo}:training:${ref}`; if (await get(away)) { await snap(away); await remove(away); } }
      await snap(skipId); await remove(skipId);
    }
    if (!(await plannedOn(date)).includes(ref)) {
      const extraId = `extra:${date}:training:${ref}`;
      await snap(extraId);
      await upsert('extra', extraId, { date, domain: 'training', ref, by: 'treinadora' });
    }
  };
  /** Musculação e LPO não convivem no mesmo dia: o que já estava lá sai ("trocado", sem contar como falta). */
  const dropClashes = async (date: DateKey, ref: string) => {
    const tmpls = await all('wtemplate');
    const t = tmpls.find((x) => x.id === ref);
    if (!t) return;
    for (const id of await activeOn(date)) {
      const o = tmpls.find((x) => x.id === id);
      if (o && clashes(t, o)) { await takeOut(date, o.id); done.push(`${o.name} saiu de ${ddmm(date)}: não convive com ${t.name} no mesmo dia.`); }
    }
  };

  for (const a of Array.isArray(r?.acoes) ? r.acoes : []) {
    const mark = undo.length;
    try {
      if (a?.tipo === 'corrigir_treino') {
        const w = await getKind('workout', a.treino_id);
        if (!w) { failed.push('Não achei o treino citado.'); continue; }
        const patch: Partial<Workout> = {};
        const changed: string[] = [];
        if (validMod(a.modalidade_id) && a.modalidade_id !== w.modalityId) {
          patch.modalityId = a.modalidade_id;
          patch.reclassifiedFrom = w.reclassifiedFrom ?? w.modalityId;
          patch.reclassifiedBy = 'conversa';
          patch.classChecked = true;
          // Liga ao planejado do dia dessa modalidade, para o dia contar como feito.
          const plans = await all('plan');
          const tmpls = await all('wtemplate');
          const t = plannedTraining(planFor(plans, 'training', w.date), w.date).map((id) => tmpls.find((x) => x.id === id)).find((x) => x?.modalityId === a.modalidade_id);
          patch.templateId = t?.id; patch.fromPlan = !!t;
          changed.push(`agora é ${modName(a.modalidade_id).toLowerCase()}`);
        }
        if (typeof a.minutos === 'number' && a.minutos > 0 && a.minutos !== w.duration) { patch.duration = Math.round(a.minutos); changed.push(`${patch.duration} min`); }
        if (INT.includes(a.intensidade) && a.intensidade !== w.intensity) { patch.intensity = a.intensidade; changed.push(`intensidade ${a.intensidade}`); }
        if (typeof a.esforco === 'number' && a.esforco >= 1 && a.esforco <= 10) { patch.rpe = Math.round(a.esforco); changed.push(`esforço ${patch.rpe}`); }
        if (a.nota && String(a.nota).trim()) { patch.feeling = [w.feeling, String(a.nota).trim()].filter(Boolean).join('\n'); changed.push('anotação no treino'); }
        if (!changed.length) continue;
        patch.locked = Array.from(new Set([...(w.locked ?? []), ...Object.keys(patch).filter((k) => ['modalityId', 'duration', 'intensity', 'templateId', 'fromPlan'].includes(k))]));
        await snap(w.id);
        await update<'workout'>(w.id, patch);
        done.push(`${label(w)}: ${changed.join(', ')}.`);
      } else if (a?.tipo === 'excluir_treino') {
        const w = await getKind('workout', a.treino_id);
        if (!w) {
          // Veio o ID de um planejado: tirar do dia é "não hoje", nunca apagar o modelo do plano da semana.
          const tpl = await getKind('wtemplate', a.treino_id);
          const date = isDate(a.data) ? a.data : todayKey();
          if (tpl && (await plannedOn(date)).includes(tpl.id)) { await takeOut(date, tpl.id); done.push(`${tpl.name} saiu de ${ddmm(date)}.`); }
          else failed.push('Não achei o treino citado.');
          continue;
        }
        await snap(w.id);
        await remove(w.id);
        done.push(`Excluí ${label(w).replace(/^./, (c) => c.toLowerCase())}${a.motivo ? ` (${String(a.motivo).replace(/\.$/, '')})` : ''}.`);
      } else if (a?.tipo === 'criar_regra' || a?.tipo === 'remover_regra' || a?.tipo === 'guardar_preferencia') {
        await snap('settings');
        const s = await get<'settings'>('settings');
        if (!s) continue;
        if (a.tipo === 'criar_regra') {
          if (!validMod(a.de_modalidade_id) || !validMod(a.para_modalidade_id) || a.de_modalidade_id === a.para_modalidade_id) { failed.push('Não consegui montar a regra com as modalidades do app.'); continue; }
          const rule: TrainingRule = {
            id: uid('rule'), text: String(a.descricao ?? `${modName(a.de_modalidade_id)} é ${modName(a.para_modalidade_id)}`).trim(),
            fromModalityId: a.de_modalidade_id, toModalityId: a.para_modalidade_id,
            weekdays: Array.isArray(a.dias_semana) ? a.dias_semana.map(Number).filter((d: number) => d >= 1 && d <= 7) : undefined,
            from: HM.test(a.de ?? '') ? a.de : undefined, to: HM.test(a.ate ?? '') ? a.ate : undefined, createdAt: Date.now()
          };
          if (!rule.weekdays?.length) delete rule.weekdays;
          await update<'settings'>('settings', { trainingRules: [...(s.trainingRules ?? []), rule] });
          done.push(`Regra nova: ${rule.text}.`);
          rulesChanged = true;
        } else if (a.tipo === 'remover_regra') {
          const rule = (s.trainingRules ?? []).find((x) => x.id === a.regra_id);
          if (!rule) continue;
          await update<'settings'>('settings', { trainingRules: (s.trainingRules ?? []).filter((x) => x.id !== rule.id) });
          done.push(`Regra removida: ${rule.text}.`);
        } else {
          const t = String(a.texto ?? '').trim();
          if (!t) continue;
          const cur = s.aiPrefs?.training?.trim();
          await update<'settings'>('settings', { aiPrefs: { ...(s.aiPrefs ?? {}), training: cur ? `${cur}\n${t}` : t } });
          done.push(`Guardei para os próximos planos: ${t.replace(/\.$/, '')}.`);
        }
      } else if (a?.tipo === 'propor_treino') {
        // Print sem dia (ou com dia que já passou) começa em hoje: ela escolhe o dia no próprio card.
        const comExercicios = Array.isArray(a.exercicios) && a.exercicios.length > 0;
        const date = (comExercicios && !(isDate(a.data) && a.data >= todayKey()) ? todayKey() : String(a.data ?? '')) as DateKey;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayKey()) { failed.push('A proposta veio sem uma data válida.'); continue; }
        const modalityId = validMod(a.modalidade_id) ? a.modalidade_id : comExercicios ? 'mod:musculacao' : 'mod:ciclismo';
        const steps: WorkoutStep[] = (Array.isArray(a.blocos) ? a.blocos : [])
          .map((b: any) => ({ label: String(b?.rotulo ?? '').trim() || 'Bloco', minutes: Number(b?.minutos), pct: Number(b?.pct), target: String(b?.alvo ?? '').trim() || undefined }))
          .filter((b: WorkoutStep) => b.minutes > 0 && b.minutes <= 240 && b.pct >= 30 && b.pct <= 200)
          // Alvo escrito (FC, esforço, esteira) só na corrida; no pedal o alvo é o % do FTP.
          .map((b: WorkoutStep) => { const { target, ...rest } = b; return { ...rest, minutes: Math.round(b.minutes * 100) / 100, pct: Math.round(b.pct), ...(modalityId === 'mod:corrida' && target ? { target } : {}) }; });
        if (modalityId === 'mod:ciclismo' && !steps.length) { failed.push('A proposta de pedal veio sem blocos.'); continue; }
        const forca = STRENGTH_MODS.includes(modalityId);
        const exercises = forca ? lerExercicios(a.exercicios, a.do_treinador === true) : [];
        const lidos = forca && Array.isArray(a.exercicios) ? a.exercicios.length : 0;
        if (lidos > exercises.length) failed.push(`${lidos - exercises.length === 1 ? 'Um exercício ficou' : `${lidos - exercises.length} exercícios ficaram`} de fora por falta de séries ou repetições legíveis. Confira antes de aprovar.`);
        if (lidos && !exercises.length) continue;
        const minutes = steps.length ? Math.round(steps.reduce((t, b) => t + b.minutes, 0)) : Math.round(Number(a.minutos) || 0) || (exercises.length ? Math.max(20, Math.round((exercises.reduce((t, e) => t + e.sets, 0) * 2.5) / 5) * 5) : 0);
        if (!minutes) { failed.push('A proposta veio sem duração.'); continue; }
        const tmpls = await all('wtemplate');
        // Pediu uma sessão que já existe no plano (ex.: "puxa a musculação de volta"): reativa a original em vez de criar cópia.
        const dayBase = planFor(await all('plan'), 'training', date)?.training?.[isoWeekday(date)] ?? [];
        // Treino que chegou com exercícios é uma versão nova, mesmo com o nome de um que já existe.
        const same = exercises.length ? undefined : existingSession({ name: String(a.nome ?? ''), modalityId, steps: steps.length ? steps : undefined }, dayBase, tmpls);
        if (same) {
          const day = await plannedOn(date);
          for (const id of (Array.isArray(a.substitui_template_ids) ? a.substitui_template_ids : []).map(String)) if (id !== same.id && day.includes(id)) {
            await takeOut(date, id); done.push(`${tmpls.find((t) => t.id === id)?.name ?? 'Treino'} saiu de ${ddmm(date)}.`);
          }
          if ((await activeOn(date)).includes(same.id)) { done.push(`${same.name} já está em ${ddmm(date)}.`); continue; }
          await bringBack(date, same.id);
          // Cópia avulsa da mesma sessão no dia sai: fica uma só.
          for (const id of await activeOn(date)) { const o = tmpls.find((t) => t.id === id); if (o && o.id !== same.id && o.oneOff && o.modalityId === same.modalityId && o.name.trim().toLowerCase() === same.name.trim().toLowerCase()) await takeOut(date, o.id); }
          await dropClashes(date, same.id);
          done.push(`${same.name} voltou para ${ddmm(date)}.`);
          planMoved = true;
          continue;
        }
        proposals.push({
          date, modalityId, minutes, steps: steps.length && !exercises.length ? steps : undefined,
          ...(exercises.length ? { exercises, scope: a.repete === 'semana' ? 'semana' as const : 'dia' as const } : {}),
          name: String(a.nome ?? '').trim() || `${modName(modalityId)} ${minutes} min`,
          intensity: INT.includes(a.intensidade) ? a.intensidade : 'moderada',
          time: HM.test(a.horario ?? '') ? a.horario : undefined,
          note: exercises.length ? notaSemLista(a.nota) : String(a.nota ?? '').trim() || undefined,
          // Só sai o que está naquele dia; treino de outro dia não é substituído por aqui (para isso há mover_treino).
          replaces: await (async () => { const day = await plannedOn(date); return (Array.isArray(a.substitui_template_ids) ? a.substitui_template_ids : []).map(String).filter((id: string) => tmpls.some((t) => t.id === id) && day.includes(id)); })()
        });
      } else if (a?.tipo === 'refazer_semana') {
        const tw = await import('./trainingWeek');
        if (!(await tw.loadMacro())) { failed.push('Ainda não há um ciclo de treino para refazer a semana.'); continue; }
        const { weekStart } = await import('../lib/dates');
        const monday = a.semana === 'proxima' ? addDays(weekStart(todayKey()), 7) : weekStart(todayKey());
        await snap(tw.tweekId(monday));
        await tw.proposeWeek(monday, String(a.pedido ?? '').trim() || undefined);
        done.push(`Refiz a semana de ${ddmm(monday)} a ${ddmm(addDays(monday, 6))}: ela está no alto do Treino para você aprovar.`);
      } else if (a?.tipo === 'atualizar_ftp') {
        // FTP novo dito por ela (ex.: o que ela configurou no MyWhoosh): vale para watts das propostas e vai ao intervals.icu.
        const v = Math.round(Number(a.ftp));
        const s = await get<'settings'>('settings');
        if (!s || !(v >= 60 && v <= 500)) { failed.push('O FTP veio sem um valor válido em watts.'); continue; }
        if (s.ftp === v) continue;
        await snap('settings');
        await update<'settings'>('settings', { ftp: v });
        done.push(`FTP agora é ${v} W (era ${s.ftp ?? 'vazio'}).`);
        ftpChanged = true;
      } else if (a?.tipo === 'pular_planejado') {
        const date = a.data;
        const tpl = await getKind('wtemplate', a.template_id);
        if (!isDate(date) || !tpl) { failed.push('Não achei o treino planejado citado.'); continue; }
        await takeOut(date, tpl.id);
        done.push(`${tpl.name} de ${ddmm(date)} ficou como "não hoje".`);
      } else if (a?.tipo === 'mover_treino') {
        // O mesmo treino planejado muda de dia: sai da origem sem contar como falta e entra no destino, uma vez só na semana.
        const de = a.de, para = a.para;
        const tpl = await getKind('wtemplate', a.template_id);
        if (!isDate(de) || !isDate(para) || de === para || para < todayKey()) { failed.push('A mudança de dia veio sem datas válidas.'); continue; }
        if (!tpl) { failed.push('Não achei o treino planejado citado.'); continue; }
        if (!(await plannedOn(de)).includes(tpl.id)) { failed.push(`${tpl.name} não está planejado em ${ddmm(de)}.`); continue; }
        if ((await activeOn(para)).includes(tpl.id)) { failed.push(`${tpl.name} já está em ${ddmm(para)}.`); continue; }
        await takeOut(de, tpl.id, para);
        // No destino: se ele já era do plano daquele dia (e estava como "não hoje"), só volta; senão entra como avulso.
        const old = `skip:${para}:training:${tpl.id}`;
        if (await get(old)) { await snap(old); await remove(old); }
        if (!(await plannedOn(para)).includes(tpl.id)) {
          const extraId = `extra:${para}:training:${tpl.id}`;
          await snap(extraId);
          await upsert('extra', extraId, { date: para, domain: 'training', ref: tpl.id, by: 'treinadora' });
        }
        await dropClashes(para, tpl.id);
        done.push(`${tpl.name} foi de ${ddmm(de)} para ${ddmm(para)}.`);
        planMoved = true;
      } else if (a?.tipo === 'reativar_planejado') {
        // Volta um treino que já existe (estava como "não hoje", foi para outro dia ou é do plano de outro dia), sem criar cópia.
        const date = a.data;
        const tpl = await getKind('wtemplate', a.template_id);
        if (!isDate(date) || date < todayKey()) { failed.push('A volta do treino veio sem uma data válida.'); continue; }
        if (!tpl) { failed.push('Não achei o treino planejado citado.'); continue; }
        if ((await activeOn(date)).includes(tpl.id)) { done.push(`${tpl.name} já está em ${ddmm(date)}.`); continue; }
        await bringBack(date, tpl.id);
        await dropClashes(date, tpl.id);
        done.push(`${tpl.name} voltou para ${ddmm(date)}.`);
        planMoved = true;
      }
    } catch (e) { failed.push(await rollbackAction(undo, mark, e)); }
  }

  // Regra nova vale também para o que já está registrado.
  if (rulesChanged) {
    const before = new Map((await byDateRange('workout', addDays(todayKey(), -90), todayKey())).map((w) => [w.id, w]));
    const { reconcileClasses } = await import('./classes');
    const n = await reconcileClasses(90);
    if (n) {
      for (const [id, w] of before) if (!undo.some((u) => u.id === id)) {
        const now = await db.records.get(id);
        if (now && (now.updatedAt !== w.updatedAt)) undo.push({ id, before: w as AnyRecord });
      }
      done.push(`Apliquei a ${n} ${n === 1 ? 'treino já registrado' : 'treinos já registrados'}.`);
    }
  }

  // Leva o FTP novo (ou o treino que mudou de dia) ao intervals.icu já, sem esperar a sincronização da hora cheia.
  if (ftpChanged || planMoved) {
    try {
      const st = await get<'settings'>('settings');
      if (st?.intervals?.connected) {
        const { syncNow } = await import('../sync/sync');
        const { syncIntervalsNow } = await import('../sync/services');
        await syncNow(); await syncIntervalsNow(3);
        done.push(ftpChanged ? 'Mandei o FTP novo ao intervals.icu.' : 'Atualizei o intervals.icu.');
      }
    } catch { failed.push('Não consegui atualizar o intervals agora; vai na próxima sincronização.'); }
  }

  const [proposal, ...more] = proposals;
  return {
    from: 'ai', at: Date.now(),
    // Se nada do que ela pediu deu certo, a resposta não pode dizer que deu: o app fala por si.
    text: failed.length && !done.length && !proposal ? 'Não consegui fazer essa mudança no app. Veja o motivo abaixo e me conte de novo, se quiser.'
      : String(r?.mensagem ?? '').trim() || (done.length || proposal ? 'Feito.' : 'Não entendi o que mudar. Pode contar de outro jeito?'),
    proposal,
    ...(more.length ? { more } : {}),
    done: done.length ? done : undefined,
    failed: failed.length ? failed : undefined,
    suggestion: String(r?.sugestao_plano ?? '').trim() || undefined,
    undo: undo.length ? undo : undefined
  };
}

/** Volta os registros ao estado de antes da resposta. */
export async function undoCoach(m: CoachMsg) {
  for (const u of [...(m.undo ?? [])].reverse()) await restore(u.before, u.id);
}

/** Aprovado por ela: o treino entra no dia (no lugar do que ela indicou) e vai para o intervals.icu,
 *  que leva o pedal ao MyWhoosh e a corrida ao relógio (Garmin), com alvo de FC em cada bloco. */
export async function approveProposal(p: CoachProposal): Promise<{ undo: { id: string; before?: AnyRecord }[]; done: string[]; sent: CoachProposal['sent'] }> {
  const undo: { id: string; before?: AnyRecord }[] = [];
  const snap = async (id: string) => { if (!undo.some((u) => u.id === id)) undo.push({ id, before: await db.records.get(id) }); };
  const done: string[] = [];
  const day = `${DAY[isoWeekday(p.date)]} ${p.date.slice(8, 10)}/${p.date.slice(5, 7)}`;
  if (p.exercises?.length && p.scope === 'semana') return approveWeekly(p);
  // Uma versão nova de uma proposta já aprovada no mesmo dia substitui a anterior, mesmo que a IA esqueça de dizer; e musculação e LPO não ficam juntas.
  const tmplsNow = await all('wtemplate');
  const dayExtras = (await byDateRange('extra', p.date, p.date)).filter((e) => (e.domain ?? 'training') === 'training');
  const daySkips = (await byDateRange('skip', p.date, p.date)).filter((x) => x.domain === 'training');
  const active = plannedTraining(planFor(await all('plan'), 'training', p.date), p.date, dayExtras).filter((id) => !daySkips.some((x) => x.ref === id));
  for (const id of active) {
    const o = tmplsNow.find((t) => t.id === id);
    if (!o || p.replaces.includes(id)) continue;
    const sameOneOff = !!o.oneOff && o.modalityId === p.modalityId && o.name.trim().toLowerCase() === p.name.trim().toLowerCase();
    if (sameOneOff || clashes({ id: 'novo', modalityId: p.modalityId }, o)) p = { ...p, replaces: [...p.replaces, id] };
  }
  for (const ref of p.replaces) {
    const t = await get<'wtemplate'>(ref);
    const extraId = `extra:${p.date}:training:${ref}`;
    if (await get(extraId)) { await snap(extraId); await remove(extraId); }
    else { const id = `skip:${p.date}:training:${ref}`; await snap(id); await upsert('skip', id, { date: p.date, domain: 'training', ref }); }
    if (t) done.push(`${t.name} saiu de ${day}.`);
  }
  const tplId = uid('wtemplate');
  undo.push({ id: tplId });
  await upsert('wtemplate', tplId, { name: p.name, modalityId: p.modalityId, duration: p.minutes, intensity: p.intensity, time: p.time, note: p.note, oneOff: p.date, archived: true,
    ...(p.exercises?.length ? { exercises: p.exercises, muscles: gruposDe(p.exercises) } : {}),
    // Corrida guarda os blocos em 'runSteps' (alvo por FC), como a semana periodizada; pedal em 'steps' (% do FTP).
    ...(p.modalityId === 'mod:corrida' ? { runSteps: p.steps } : { steps: p.steps }) });
  const extraId = `extra:${p.date}:training:${tplId}`;
  undo.push({ id: extraId });
  await upsert('extra', extraId, { date: p.date, domain: 'training', ref: tplId, by: 'treinadora' });
  done.push(`${p.name} entrou em ${day}.`);

  if (p.exercises?.length) import('../sync/services').then((x) => x.pushTrainingSoon()).catch(() => {});
  let sent: CoachProposal['sent'] = 'sem_conexao';
  const settings = await get<'settings'>('settings');
  const goes = !!p.steps?.length && (p.modalityId === 'mod:ciclismo' || p.modalityId === 'mod:corrida');
  if (goes && settings?.intervals?.connected) {
    try {
      const { syncNow } = await import('../sync/sync');
      const { syncIntervalsNow } = await import('../sync/services');
      await syncNow();
      await syncIntervalsNow(3);
      sent = 'enviado';
      done.push(p.modalityId === 'mod:corrida' ? 'Enviei ao intervals.icu: a corrida vai para o relógio na próxima sincronização do Garmin.' : 'Enviei ao intervals.icu: o treino aparece no MyWhoosh em instantes.');
    } catch { sent = 'falhou'; }
  }
  return { undo, done, sent };
}

const gruposDe = (exs: StrengthExercise[]) => Array.from(new Set(exs.map((e) => e.group)));
const DIA_LONGO = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
/** "toda segunda", "todo sábado". */
export const todaSemana = (d: DateKey) => { const n = isoWeekday(d); return `${n >= 6 ? 'todo' : 'toda'} ${DIA_LONGO[n]}`; };

/** Treino de força que passa a valer toda semana: entra no plano no lugar da sessão de força daquele dia, e no ciclo,
 *  para as próximas semanas já nascerem com ele. O treino que sai continua no catálogo, com o histórico. */
async function approveWeekly(p: CoachProposal): Promise<{ undo: { id: string; before?: AnyRecord }[]; done: string[]; sent: CoachProposal['sent'] }> {
  const undo: { id: string; before?: AnyRecord }[] = [];
  const snap = async (id: string) => { if (!undo.some((u) => u.id === id)) undo.push({ id, before: await db.records.get(id) }); };
  const wd = isoWeekday(p.date);
  const tmpls = await all('wtemplate');
  const novo = { id: 'novo', modalityId: p.modalityId };
  const sai = (id: string) => { const t = tmpls.find((x) => x.id === id); return !!t && (p.replaces.includes(id) || clashes(novo, t)); };
  const saiu = new Set<string>();

  const tplId = uid('wtemplate');
  undo.push({ id: tplId });
  await upsert('wtemplate', tplId, { name: p.name, modalityId: p.modalityId, duration: p.minutes, intensity: p.intensity, time: p.time, note: p.note, exercises: p.exercises, muscles: gruposDe(p.exercises!) });
  const troca = (ids: string[] = []) => { ids.filter(sai).forEach((id) => saiu.add(id)); return [...ids.filter((id) => !sai(id)), tplId]; };

  const plans = (await all('plan')).filter((x) => x.domain === 'training');
  const atual = planFor(plans, 'training', p.date);
  const futuros = plans.filter((x) => x.validFrom > p.date);
  // O mesmo dia da semana já passou neste plano: começa uma versão nova, e o que passou fica como era.
  if (!atual || addDays(p.date, -7) >= atual.validFrom) {
    const id = uid('plan');
    undo.push({ id });
    await upsert('plan', id, { domain: 'training', validFrom: p.date, training: { ...(atual?.training ?? {}), [wd]: troca(atual?.training?.[wd]) } });
  } else futuros.push(atual);
  for (const x of futuros) { await snap(x.id); await update<'plan'>(x.id, { training: { ...(x.training ?? {}), [wd]: troca(x.training?.[wd]) } }); }

  // Avulso de força combinado para aquela data também dá lugar.
  for (const e of await byDateRange('extra', p.date, p.date)) if ((e.domain ?? 'training') === 'training' && sai(e.ref)) { await snap(e.id); await remove(e.id); saiu.add(e.ref); }

  const { MACRO_ID } = await import('./trainingWeek');
  const macro = await get<'macro'>(MACRO_ID);
  if (macro?.active) {
    await snap(macro.id);
    const dia = macro.frame[String(wd)] ?? [];
    await update<'macro'>(macro.id, { frame: { ...macro.frame, [String(wd)]: [{ key: p.modalityId === 'mod:lpo' ? 'lpo' : 'strength', templateId: tplId }, ...dia.filter((s) => s.key !== 'strength' && s.key !== 'lpo')] } });
    // Semana proposta e ainda não aprovada traria o treino antigo de volta: troca nela também.
    for (const tw of await all('tweek')) if (tw.status === 'proposta' && addDays(tw.date, wd - 1) >= p.date) {
      const chave = p.modalityId === 'mod:lpo' ? 'lpo' as const : 'strength' as const;
      const fora = tw.sessions.filter((s) => s.day === wd && (s.key === 'strength' || s.key === 'lpo'));
      if (!fora.length) continue;
      await snap(tw.id);
      const nova = { day: wd, key: chave, templateId: tplId, name: p.name, modalityId: p.modalityId, duration: p.minutes, intensity: p.intensity, time: p.time };
      await update<'tweek'>(tw.id, { sessions: tw.sessions.flatMap((s) => (s === fora[0] ? [nova] : fora.includes(s) ? [] : [s])) });
    }
  }
  const ddmm = `${p.date.slice(8, 10)}/${p.date.slice(5, 7)}`;
  const done = [...saiu].map((id) => `${tmpls.find((t) => t.id === id)?.name ?? 'Treino'} deu lugar ao novo.`);
  done.push(`${p.name} vale ${todaSemana(p.date)}, a partir de ${ddmm}.`);
  import('../sync/services').then((x) => x.pushTrainingSoon()).catch(() => {});
  return { undo, done, sent: 'sem_conexao' };
}
