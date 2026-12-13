// Semana de treino da periodização: o app calcula o esqueleto, a treinadora preenche, ela aprova.
import { all, byDateRange, create, get, remove, update, upsert } from '../db/db';
import type { Intensity, MacroCycle, ProposedSession, SlotKey, TrainingWeek, WeekSession, WeekSkeleton, Workout, WorkoutStep } from '../db/types';
import { addDays, todayKey, weekStart, type DateKey } from '../lib/dates';
import { askAI } from './ai';
import { trainingLoad } from './load';
import { metricsForAI } from './workoutMetrics';
import { wellnessForAI } from './wellness';
import {
  PHASE_LABEL, SLOT_LABEL, SLOT_SPORT, countdown, runZones, doneBySport, isConstancy, macroWeeks, nextLevel, plannedBySport, skeletonFor, weekIndex, yogaSessionsFor
} from './periodization';
import { trainingPlanFirstDay } from './rules';

export const MACRO_ID = 'macro:atual';
export const tweekId = (monday: DateKey) => `tweek:${monday}`;
const DAY = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const INT: Intensity[] = ['leve', 'moderada', 'intensa'];
const MOD: Record<string, string> = { run_main: 'mod:corrida', run_easy: 'mod:corrida', run_long: 'mod:corrida', bike: 'mod:ciclismo', bike_long: 'mod:ciclismo', yoga: 'mod:yoga', yoga_class: 'mod:yoga', strength: 'mod:musculacao', lpo: 'mod:lpo' };

export async function loadMacro(): Promise<MacroCycle | undefined> {
  const m = await get<'macro'>(MACRO_ID);
  return m?.active ? m : undefined;
}

/** VFC dos últimos 3 dias toda abaixo de 90% da média de 28 dias. */
export function hrvLow(ws: { date: DateKey; hrv?: number }[], today: DateKey): boolean {
  const base = ws.filter((w) => w.hrv && w.date < addDays(today, -2)).map((w) => w.hrv!);
  const last = ws.filter((w) => w.hrv && w.date >= addDays(today, -2)).map((w) => w.hrv!);
  if (base.length < 7 || last.length < 3) return false;
  const avg = base.reduce((a, b) => a + b, 0) / base.length;
  return last.every((v) => v < avg * 0.9);
}

/** Esqueleto da semana com o nível decidido pelo que aconteceu na semana anterior. */
export async function skeletonForWeek(m: MacroCycle, monday: DateKey): Promise<{ skeleton: WeekSkeleton; holds: string[] }> {
  const index = weekIndex(m, monday);
  const tmpls = await all('wtemplate');
  const fixed = (id: string) => tmpls.find((t) => t.id === id)?.duration;
  const prevMonday = addDays(monday, -7);
  const prev = await get<'tweek'>(tweekId(prevMonday));
  const prevUsable = prev && prev.status !== 'descartada' ? prev : undefined;
  const today = todayKey();
  const hist = await byDateRange('workout', addDays(today, -120), today);
  const load = trainingLoad(hist, addDays(today, -120), today).slice(-1)[0];
  const wel = await byDateRange('wellness', addDays(today, -30), today);
  const done = prevUsable ? doneBySport(await byDateRange('workout', prevMonday, addDays(prevMonday, 6))) : undefined;
  const { level, holds } = nextLevel(m, index, prevUsable ? { level: prevUsable.skeleton.level, skeleton: prevUsable.baseSkeleton ?? prevUsable.skeleton } : undefined, done, { tsb: load?.tsb, hrvLow: hrvLow(wel, today) });
  // Ioga: a rampa só sobe se o ioga da semana passada (o que ela aprovou, já com os ajustes) foi feito em pelo menos metade.
  let yogaCap: number | undefined;
  if (prevUsable) {
    const planned = Object.values(prevUsable.skeleton.days).flat().filter((x) => x.key === 'yoga').length;
    if (planned > 0) {
      const ws = await byDateRange('workout', prevMonday, addDays(prevMonday, 6));
      const doneYoga = ws.filter((w) => !w.deleted && w.modalityId === 'mod:yoga').length;
      if (doneYoga < planned / 2 && yogaSessionsFor(m, index) > planned) {
        yogaCap = planned;
        holds.push(`Ioga: fez ${doneYoga} de ${planned} na semana passada; segurei em ${planned} ${planned > 1 ? 'sessões' : 'sessão'} em vez de subir.`);
      }
    }
  }
  return { skeleton: skeletonFor(m, index, level, fixed, yogaCap), holds };
}

const pace = (w: Workout) => {
  const km = (w.metrics as any)?.distanceKm as number | undefined;
  if (!km || !w.duration) return undefined;
  const s = (w.duration * 60) / km;
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}/km`;
};

/** Primeiro dia da semana (1 a 7) que ainda pode receber treino; 8 quando a semana já acabou. Hoje conta como passado se ela já treinou. */
export function firstOpenDay(monday: DateKey, today: DateKey, todayWorkouts: { date: DateKey; deleted?: 0 | 1 }[] | undefined): number {
  const first = trainingPlanFirstDay(today, todayWorkouts);
  for (let d = 1; d <= 7; d++) if (addDays(monday, d - 1) >= first) return d;
  return 8;
}

/** Como a versão atual da semana está, dia a dia, para a treinadora partir dela num pedido novo. */
const currentVersion = (tw: TrainingWeek) => [1, 2, 3, 4, 5, 6, 7].map((d) => ({
  dia: d, nome_dia: DAY[d], sessoes: tw.sessions.filter((s) => s.day === d).map((s) => `${s.name} (${s.duration} min)`)
}));

export async function weekContext(m: MacroCycle, monday: DateKey, skeleton: WeekSkeleton, holds: string[], pedido?: string, history?: { pedidos: string[]; atual?: TrainingWeek }) {
  const today = todayKey();
  const [settings, tmpls, hist, wel] = await Promise.all([get<'settings'>('settings'), all('wtemplate'), byDateRange('workout', addDays(today, -42), today), byDateRange('wellness', addDays(today, -7), today)]);
  const all120 = await byDateRange('workout', addDays(today, -120), today);
  const load = trainingLoad(all120, addDays(today, -120), today).slice(-1)[0];
  const prevMonday = addDays(monday, -7);
  const prev = await get<'tweek'>(tweekId(prevMonday));
  const runs = hist.filter((w) => w.modalityId === 'mod:corrida');
  const rides = hist.filter((w) => w.modalityId === 'mod:ciclismo');
  const maxHr = Math.max(0, ...all120.filter((w) => w.modalityId === 'mod:corrida').map((w) => w.metrics?.maxHr ?? 0));
  const tname = (id?: string) => tmpls.find((t) => t.id === id)?.name;
  return {
    hoje: today,
    semana: {
      numero: skeleton.index, de: skeleton.total, inicio: monday, fim: addDays(monday, 6), fase: PHASE_LABEL[skeleton.phase],
      semana_leve: skeleton.deload, degrau_da_progressao: skeleton.level + 1, degraus: skeleton.levels
    },
    ...(isConstancy(m) ? {
      foco_do_ciclo: 'Constância. Ela é powerlifter e levantadora de LPO: powerlifting (segunda e sábado) e LPO (terça e quinta) são prescritos pelos treinadores dela (Power e LPO) e vêm como sessão fixa; não mexa neles nem sugira exercícios, séries ou cargas. Seu trabalho é o cardio (corrida no domingo, pedal leve opcional na quarta) e a recuperação em volta da força. O objetivo é manter a semana inteira, não evoluir em endurance. Sem ioga e sem testes.'
    } : {}),
    travas_da_progressao: holds,
    desafios: countdown(m, today).map((c) => ({ desafio: c.label, data: c.date, faltam_dias: c.days })),
    esqueleto: [1, 2, 3, 4, 5, 6, 7].map((d) => ({
      dia: d, nome_dia: DAY[d], data: addDays(monday, d - 1),
      sessoes: (skeleton.days[d] ?? []).map((s) => ({
        chave: s.key, tipo: SLOT_LABEL[s.key], minutos_alvo: s.minutes, intencao: s.intent,
        sessao_fixa: s.templateId ? tname(s.templateId) ?? SLOT_LABEL[s.key] : undefined, desafio: s.event?.label,
        teste: s.test === 'run_lthr' ? 'limiar de corrida' : s.test === 'ftp' ? 'FTP em rampa' : undefined
      }))
    })),
    ftp: settings?.ftp ?? null,
    ftp_medido_em: settings?.ftpAt,
    limiar_corrida_fc: settings?.runLthr ?? null,
    zonas_corrida_fc: settings?.runLthr ? runZones(settings.runLthr) : null,
    fc_max_vista_na_corrida: maxHr || null,
    corridas_6_semanas: runs.map((w) => ({ data: w.date, minutos: w.duration, km: (w.metrics as any)?.distanceKm, pace: pace(w), fc_media: w.metrics?.avgHr, fc_max: w.metrics?.maxHr, esforco: w.rpe, como_foi: w.feeling })),
    pedais_6_semanas: rides.map((w) => ({ data: w.date, minutos: w.duration, tss: w.metrics?.tss, np: w.metrics?.np, potencia_media: w.metrics?.avgPower, fc_media: w.metrics?.avgHr, esforco: w.rpe, esporte: metricsForAI(w)?.esporte })),
    outras_sessoes_6_semanas: hist.filter((w) => w.modalityId !== 'mod:corrida' && w.modalityId !== 'mod:ciclismo').map((w) => ({ data: w.date, modalidade: w.modalityId.replace('mod:', ''), minutos: w.duration, esforco: w.rpe })),
    carga: load ? { fitness: Math.round(load.ctl), fadiga: Math.round(load.atl), forma: Math.round(load.tsb) } : null,
    sono_e_recuperacao_7_dias: wel.map(wellnessForAI),
    semana_anterior: prev && prev.status !== 'descartada' ? {
      planejado_minutos: plannedBySport(prev.skeleton),
      feito_minutos: doneBySport(await byDateRange('workout', prevMonday, addDays(prevMonday, 6))),
      sessoes_propostas: prev.sessions.filter((s) => !s.templateId).map((s) => ({ dia: s.day, nome: s.name, minutos: s.duration }))
    } : null,
    pedido_dela: pedido || undefined,
    // Pedidos que ela já fez para esta semana: continuam valendo junto com o novo, salvo se o novo disser o contrário.
    pedidos_anteriores: pedido && history?.pedidos.length ? history.pedidos : undefined,
    versao_atual_da_semana: pedido && history?.atual && history.pedidos.length ? currentVersion(history.atual) : undefined,
    ...(await pastDays(monday, today))
  };
}

/** Semana já começada: o que já passou e o que ela fez de fato em cada dia, para a treinadora replanejar só o que falta. */
async function pastDays(monday: DateKey, today: DateKey) {
  const week = await byDateRange('workout', monday, addDays(monday, 6));
  const open = firstOpenDay(monday, today, week.filter((w) => w.date === today));
  if (open <= 1) return {};
  return {
    primeiro_dia_livre: open <= 7 ? { dia: open, nome_dia: DAY[open], data: addDays(monday, open - 1) } : null,
    dias_que_ja_passaram: Array.from({ length: Math.min(open, 8) - 1 }, (_, i) => i + 1).map((d) => ({
      dia: d, nome_dia: DAY[d],
      feito: week.filter((w) => !w.deleted && w.date === addDays(monday, d - 1)).map((w) => `${w.modalityId.replace('mod:', '')} ${w.duration ?? '?'} min`)
    }))
  };
}

const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined; };

/** Transforma a resposta da IA em sessões válidas. Sessão que faltar ou vier fora do alvo é corrigida pelo esqueleto. */
export function sessionsFrom(skeleton: WeekSkeleton, r: any, tmplName: (id: string) => string | undefined): ProposedSession[] {
  const list: any[] = Array.isArray(r?.sessoes) ? r.sessoes : [];
  const out: ProposedSession[] = [];
  for (let d = 1; d <= 7; d++) {
    const used = new Set<any>();
    for (const s of skeleton.days[d] ?? []) {
      if (s.commitment) {
        out.push({ day: d, key: s.key, name: s.commitment, modalityId: MOD[s.key], duration: s.minutes, intensity: 'intensa', note: s.intent });
        continue;
      }
      if (s.templateId && !s.event) {
        out.push({ day: d, key: s.key, templateId: s.templateId, name: tmplName(s.templateId) ?? SLOT_LABEL[s.key], modalityId: MOD[s.key], duration: s.minutes, intensity: 'moderada', ...(s.optional ? { optional: true } : {}) });
        continue;
      }
      const a = list.find((x) => !used.has(x) && Number(x?.dia) === d && String(x?.chave) === s.key)
        ?? (s.swappedFrom ? list.find((x) => !used.has(x) && Number(x?.dia) === d && String(x?.chave) === s.swappedFrom) : undefined);
      if (a) used.add(a);
      const target = s.minutes;
      const minutes = num(a?.minutos, target * 0.85, target * 1.15) ? Math.round(Number(a.minutos)) : target;
      const sport = SLOT_SPORT[s.key];
      let steps: WorkoutStep[] | undefined = Array.isArray(a?.blocos) ? a.blocos
        .map((b: any) => ({ label: String(b?.rotulo ?? '').trim() || 'Bloco', minutes: Number(b?.minutos), pct: Number(b?.pct), target: String(b?.alvo ?? '').trim() || undefined }))
        .filter((b: WorkoutStep) => b.minutes > 0 && b.minutes <= 240 && b.pct >= 30 && b.pct <= 200)
        .map((b: WorkoutStep) => ({ ...b, minutes: Math.round(b.minutes * 100) / 100, pct: Math.round(b.pct), ...(sport === 'ciclismo' ? { target: undefined } : {}) })) : undefined;
      if (!sport) steps = undefined;
      // Blocos de outra modalidade (sessão trocada preenchida com a chave antiga) não servem.
      if (a && s.swappedFrom && String(a?.chave) !== s.key) steps = undefined;
      // Pedal precisa de blocos para ir ao MyWhoosh: sem eles, Z2 simples com aquecimento e volta à calma.
      if (sport === 'ciclismo' && !steps?.length && minutes >= 20) steps = [{ label: 'Aquecimento', minutes: 8, pct: 55 }, { label: 'Z2', minutes: minutes - 13, pct: 68 }, { label: 'Volta à calma', minutes: 5, pct: 50 }];
      if (steps?.length) {
        // Os blocos precisam fechar o tempo da sessão: se não fecham, o último bloco absorve a diferença (ou tudo escala).
        const sum = steps.reduce((x, b) => x + b.minutes, 0);
        if (Math.abs(sum - minutes) > 1) {
          const k = minutes / sum;
          steps = steps.map((b) => ({ ...b, minutes: Math.max(0.25, Math.round(b.minutes * k * 4) / 4) }));
        }
        if (sport === 'ciclismo') steps = steps.map(({ target: _t, ...b }) => b);
      }
      const crossed = !!(a && s.swappedFrom && String(a?.chave) !== s.key);
      const SWAP_NAME: Partial<Record<SlotKey, string>> = { bike: 'MyWhoosh · Z2 leve', run_easy: 'Corrida · leve', yoga: 'Ioga · mobilidade' };
      const name = (crossed ? SWAP_NAME[s.key] : String(a?.nome ?? '').trim()) || (s.event ? `Desafio · ${s.event.label}` : s.swappedFrom ? SWAP_NAME[s.key] ?? SLOT_LABEL[s.key] : SLOT_LABEL[s.key]);
      out.push({
        day: d, key: s.key, name: s.event && !/desafio/i.test(name) ? `Desafio · ${name}` : name, modalityId: MOD[s.key], duration: minutes,
        intensity: INT.includes(a?.intensidade) ? a.intensidade : s.event ? 'intensa' : 'leve',
        steps: steps?.length ? steps : undefined,
        note: [(crossed ? '' : String(a?.roteiro ?? '').trim()) || s.intent].filter(Boolean).join('\n'),
        ...(s.optional ? { optional: true } : {})
      });
    }
  }
  return out;
}

const COMMIT_KEYS: SlotKey[] = ['lpo', 'strength', 'yoga', 'yoga_class'];
/** O que pode virar outra modalidade, e no que pode virar (corrida trocada entra como corrida leve). */
const SWAP_FROM: SlotKey[] = ['run_main', 'run_easy', 'run_long', 'bike', 'bike_long', 'yoga'];
const SWAP_TO: SlotKey[] = ['run_easy', 'bike', 'yoga'];
const MAX_LONGER = 1.15;
const isRun = (k: SlotKey) => SLOT_SPORT[k] === 'corrida';
const isEndurance = (k: SlotKey) => !!SLOT_SPORT[k];
const totals = (days: Record<string, WeekSession[]>) => {
  let run = 0, endurance = 0;
  for (const ss of Object.values(days)) for (const s of ss) { if (isRun(s.key)) run += s.minutes; if (isEndurance(s.key)) endurance += s.minutes; }
  return { run, endurance };
};

/**
 * Pedido dela que mexe na estrutura (dias, folgas, compromissos): a treinadora devolve como a semana fica,
 * sempre apontando para sessões do esqueleto original. Ela pode mudar de dia, encurtar, tirar, trocar a modalidade
 * (corrida, pedal e ioga entre si, com duração igual ou menor) e alongar até 15%, desde que a semana não passe
 * do planejado em corrida nem em corrida e pedal somados. A corrida longa não alonga e o desafio do ciclo não sai do dia.
 * O que passar dos limites volta ao original. Sem ajuste válido, devolve undefined.
 */
export function adjustSkeleton(base: WeekSkeleton, r: any, firstOpen = 1): WeekSkeleton | undefined {
  const plan: any[] | undefined = Array.isArray(r?.esqueleto_ajustado) ? r.esqueleto_ajustado : undefined;
  const commits: any[] = Array.isArray(r?.compromissos) ? r.compromissos : [];
  if (!plan && !commits.length) return undefined;
  const days: Record<string, WeekSession[]> = {};
  for (let d = 1; d <= 7; d++) days[d] = [];
  const used = new Set<WeekSession>();
  // Cada mudança guarda a sessão original, para poder ser desfeita se a semana passar do planejado.
  const changed: { s: WeekSession; orig: WeekSession; longer: boolean; swapped: boolean }[] = [];
  if (plan) {
    for (const day of plan) {
      const d = Number(day?.dia);
      // Dia que já passou não recebe treino: o que ficou para trás só entra num dia que ainda vem.
      if (!(d >= firstOpen && d <= 7) || !Array.isArray(day?.sessoes)) continue;
      for (const it of day.sessoes) {
        const from = Number(it?.de_dia);
        const orig = (base.days[from] ?? []).find((s) => s.key === String(it?.chave) && !used.has(s));
        if (!orig || orig.event) continue;
        used.add(orig);
        const to = String(it?.como ?? '') as SlotKey;
        const swap = !orig.templateId && to && to !== orig.key && SWAP_FROM.includes(orig.key) && SWAP_TO.includes(to);
        const key = swap ? to : orig.key;
        const m = Math.round(Number(it?.minutos));
        const cap = orig.templateId || swap || orig.key === 'run_long' ? orig.minutes : Math.floor(orig.minutes * MAX_LONGER);
        const minutes = orig.templateId ? orig.minutes : Number.isFinite(m) && m >= 5 ? Math.min(m, cap) : orig.minutes;
        const s: WeekSession = swap
          ? { key, minutes, intent: `No lugar de ${SLOT_LABEL[orig.key].toLowerCase()}.`, swappedFrom: orig.key }
          : { ...orig, minutes };
        days[d].push(s);
        if (swap || minutes > orig.minutes) changed.push({ s, orig, longer: minutes > orig.minutes, swapped: !!swap });
      }
    }
  } else {
    for (let d = 1; d <= 7; d++) for (const s of base.days[d] ?? []) if (!s.event) { used.add(s); days[d].push({ ...s }); }
  }
  // Desafio do ciclo fica onde está.
  for (let d = 1; d <= 7; d++) for (const s of base.days[d] ?? []) if (s.event) days[d].unshift({ ...s });
  // Redistribuir pode, somar não: primeiro desfaz os alongamentos, depois as trocas, até caber no planejado.
  const limit = totals(base.days);
  const over = () => { const t = totals(days); return t.run > limit.run || t.endurance > limit.endurance; };
  // Só desfaz troca que soma no que estourou: pedal ou ioga que virou corrida, ioga que virou corrida ou pedal.
  // Desfazer corrida que virou pedal aumentaria a corrida, então essa fica.
  const adds = (c: (typeof changed)[number]) => (isRun(c.s.key) && !isRun(c.orig.key)) || (isEndurance(c.s.key) && !isEndurance(c.orig.key));
  for (const pass of ['longer', 'swapped'] as const) {
    for (const c of changed) {
      if (!over()) break;
      if (!c[pass]) continue;
      if (pass === 'longer') { c.s.minutes = c.orig.minutes; continue; }
      if (!adds(c)) continue;
      Object.assign(c.s, { key: c.orig.key, intent: c.orig.intent, test: c.orig.test, swappedFrom: undefined });
    }
  }
  for (const c of commits) {
    const d = Number(c?.dia);
    const key = String(c?.chave) as SlotKey;
    const name = String(c?.nome ?? '').trim().slice(0, 60);
    const m = Math.round(Number(c?.minutos));
    if (!(d >= firstOpen && d <= 7) || !COMMIT_KEYS.includes(key) || !name) continue;
    days[d].push({ key, minutes: m >= 15 && m <= 600 ? m : 120, intent: String(c?.nota ?? '').trim() || name, commitment: name });
  }
  return { ...base, days };
}

// Semanas sendo montadas agora nesta página (as duas telas que mostram a semana consultam daqui).
const inFlight = new Map<DateKey, Promise<TrainingWeek>>();
export const isProposing = (monday: DateKey) => inFlight.has(monday);

/** Monta (ou refaz) a proposta da semana com a treinadora. Não mexe no plano: só guarda a proposta para ela aprovar. */
export function proposeWeek(monday: DateKey, pedido?: string): Promise<TrainingWeek> {
  const running = inFlight.get(monday);
  if (running) return running;
  const p = (async () => {
    // O pedido fica gravado na semana antes da chamada: se a resposta não voltar, o app retoma depois.
    const existing = pedido ? await get<'tweek'>(tweekId(monday)) : undefined;
    if (existing && pedido) await update<'tweek'>(existing.id, { pendingPedido: pedido, pendingAt: Date.now(), pendingError: undefined });
    try { return await buildWeek(monday, pedido); }
    catch (e: any) {
      if (existing && pedido) await update<'tweek'>(existing.id, { pendingError: String(e?.message ?? e) });
      throw e;
    }
  })().finally(() => inFlight.delete(monday));
  inFlight.set(monday, p);
  return p;
}

async function buildWeek(monday: DateKey, pedido?: string): Promise<TrainingWeek> {
  const m = await loadMacro();
  if (!m) throw new Error('Nenhum ciclo de treino ativo.');
  const idx = weekIndex(m, monday);
  if (idx < 1 || idx > macroWeeks(m)) throw new Error('Essa semana está fora do ciclo de treino.');
  const { skeleton, holds } = await skeletonForWeek(m, monday);
  // Pedido novo se soma aos que ela já fez nesta semana; refazer sem pedido começa do zero.
  const existing = await get<'tweek'>(tweekId(monday));
  const before = existing && !existing.deleted ? existing.pedidos ?? (existing.pedido ? [existing.pedido] : []) : [];
  const pedidos = pedido ? [...before.filter((x) => x !== pedido), pedido] : [];
  const ctx = await weekContext(m, monday, skeleton, holds, pedido, { pedidos: pedido ? before.filter((x) => x !== pedido) : [], atual: existing });
  const r = await askAI<any>('training_week', ctx);
  const tmpls = await all('wtemplate');
  const today = todayKey();
  const open = firstOpenDay(monday, today, await byDateRange('workout', today, today));
  // Só o pedido dela muda dias e sessões; sem pedido, vale o esqueleto da regra.
  const adjusted = pedido ? adjustSkeleton(skeleton, r, open) : undefined;
  const sessions = sessionsFrom(adjusted ?? skeleton, r, (id) => tmpls.find((t) => t.id === id)?.name);
  // Se já havia uma versão aprovada, ela continua valendo no plano até esta nova ser aprovada.
  return upsert('tweek', tweekId(monday), {
    date: monday, status: 'proposta', skeleton: adjusted ?? skeleton, baseSkeleton: adjusted ? skeleton : undefined, holds, sessions,
    mensagem: String(r?.mensagem ?? '').trim(), pedido: pedido || undefined, pedidos: pedidos.length ? pedidos : undefined, provider: typeof r?._provedor === 'string' ? r._provedor : undefined,
    approvedAt: undefined, pendingPedido: undefined, pendingAt: undefined, pendingError: undefined
  });
}

/** Aprova: cria as sessões da semana e põe no plano a partir da segunda (ou de hoje, se a semana já começou). */
export async function approveWeek(tw: TrainingWeek): Promise<TrainingWeek> {
  const today = todayKey();
  // Se ela já treinou hoje, a semana nova começa amanhã: hoje fica como estava, sem sessão nova somada ao treino feito.
  const first = trainingPlanFirstDay(today, await byDateRange('workout', today, today));
  const validFrom = tw.validFrom && tw.validFrom >= first ? tw.validFrom : (tw.date < first ? first : tw.date);

  const live = tw.planId ? await get<'plan'>(tw.planId) : undefined;
  // Refazendo uma semana já aprovada no meio dela: os dias que passaram (e hoje, se já treinou) estão fechados.
  // O que ficou planejado neles e não foi feito sai do plano (a treinadora já redistribuiu); o que foi feito continua registrado.
  const past = (d: number) => !!live && addDays(tw.date, d - 1) < first;
  const training: Record<number, string[]> = {};
  for (let d = 1; d <= 7; d++) training[d] = [];
  for (const s of tw.sessions) {
    if (past(s.day)) continue;
    // Sessão fixa (musculação, LPO, aula): usa o modelo de sempre, com o histórico de cargas e as fotos.
    const fixed = s.templateId ? await get<'wtemplate'>(s.templateId) : undefined;
    if (fixed) { training[s.day].push(fixed.id); continue; }
    const rec = await create('wtemplate', {
      name: s.name, modalityId: s.modalityId, duration: s.duration, intensity: s.intensity, note: s.note, time: s.time, weekOf: tw.date,
      // Só o pedal leva 'steps' (vai ao MyWhoosh); a corrida guarda os blocos à parte e fica no app.
      ...(s.modalityId === 'mod:ciclismo' ? { steps: s.steps } : { runSteps: s.steps })
    });
    training[s.day].push(rec.id);
  }
  // Sessões da versão anterior desta semana saem; as fixas continuam.
  const created = new Set(Object.values(training).flat());
  for (const t of await all('wtemplate')) if (t.weekOf === tw.date && !created.has(t.id)) await remove(t.id);
  let planId = tw.planId; let planCreated = tw.planCreated; let prevTraining = tw.prevTraining;
  if (live) await update<'plan'>(live.id, { training });
  else {
    const same = (await all('plan')).find((p) => p.domain === 'training' && p.validFrom === validFrom);
    if (same) { prevTraining = same.training; planId = same.id; planCreated = false; await update<'plan'>(same.id, { training }); }
    else { const p = await create('plan', { domain: 'training', validFrom, training } as any); planId = p.id; planCreated = true; prevTraining = undefined; }
  }
  const out = await update<'tweek'>(tw.id, { status: 'aprovada', planId, planCreated, prevTraining, validFrom: live ? tw.validFrom : validFrom, approvedAt: Date.now() });
  import('../sync/services').then((x) => x.pushTrainingSoon()).catch(() => {});
  return out!;
}

/** Desfaz o aprovo: o plano volta como estava e as sessões criadas para a semana saem. */
export async function undoWeek(tw: TrainingWeek, keepStatus = false) {
  if (tw.planId) {
    if (tw.planCreated) await remove(tw.planId);
    else await update<'plan'>(tw.planId, { training: tw.prevTraining ?? {} });
  }
  for (const t of await all('wtemplate')) if (t.weekOf === tw.date) await remove(t.id);
  if (!keepStatus) await update<'tweek'>(tw.id, { status: 'proposta', planId: undefined, planCreated: undefined, prevTraining: undefined, validFrom: undefined, approvedAt: undefined });
  import('../sync/services').then((x) => x.pushTrainingSoon()).catch(() => {});
}

/** Para a treinadora do chat: onde ela está no ciclo. */
export async function periodizationForAI(date: DateKey) {
  const m = await loadMacro();
  if (!m) return undefined;
  const idx = weekIndex(m, date);
  const tw = await get<'tweek'>(tweekId(weekStart(date)));
  return {
    ciclo: m.title, semana: idx, de: macroWeeks(m),
    fase: tw ? PHASE_LABEL[tw.skeleton.phase] : undefined, semana_leve: tw?.skeleton.deload,
    desafios: countdown(m, date).map((c) => ({ desafio: c.label, data: c.date, faltam_dias: c.days })),
    semana_atual: tw ? { status: tw.status, travas: tw.holds, alvos: Object.fromEntries(Object.entries(tw.skeleton.days).map(([d, ss]) => [DAY[Number(d)], ss.map((s) => `${SLOT_LABEL[s.key]} ${s.minutes} min`)])) } : 'ainda sem proposta'
  };
}

export const dayName = (d: number) => DAY[d];
