// "Conte em uma frase": a pessoa fala ou escreve o que fez e o app propõe os registros. Nada entra sem ela conferir.
import { all, byDateRange, create, get, upsert } from '../db/db';
import { addDays, todayKey, type DateKey } from '../lib/dates';
import { addWater, mealId, saveWorkout, toggleHabit } from './actions';
import { askAI } from './ai';
import { modulosDe } from './modulos';
import { gravarRastro, somarRastro } from './rastreadores';
import { addCaffeine } from './mindload';
import { habitDay } from './rules';
import { PERSONAL_CAT } from './gtasks';
import type { Food, Habit, MealItem, ModuleId, Nutr, Tracker } from '../db/types';

export type Registro =
  | { tipo: 'refeicao'; data: DateKey; refeicao: string; rotulo: string; itens: { foodId?: string; nome: string; gramas: number; por100?: Nutr; tipoAlimento?: string }[] }
  | { tipo: 'agua'; data: DateKey; ml: number }
  | { tipo: 'treino'; data: DateKey; modalityId: string; nome: string; minutos?: number; esforco?: number; km?: number; nota?: string }
  | { tipo: 'tarefa'; titulo: string; data?: DateKey; hora?: string }
  | { tipo: 'habito'; data: DateKey; habito: Habit }
  | { tipo: 'rastreador'; data: DateKey; tracker: Tracker; valor: number }
  | { tipo: 'cafe'; data: DateKey; rotulo: string; mg: number; hora?: string }
  | { tipo: 'peso'; data: DateKey; kg: number };

const MODULO: Record<Registro['tipo'], ModuleId | undefined> = { refeicao: 'dieta', agua: 'dieta', treino: 'treino', tarefa: 'tarefas', habito: 'habitos', rastreador: 'habitos', cafe: 'mente', peso: undefined };
const num = (v: unknown, min: number, max: number) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n >= min && n <= max ? n : undefined; };
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const diaValido = (v: unknown): v is DateKey => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
const horaValida = (v: unknown): string | undefined => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);

/** `dia` é o dia aberto na tela: vale quando a frase não diz outro. Sem ele, ou se ainda não chegou, vale hoje. */
export interface Base { hoje: DateKey; dia?: DateKey; foods: Food[]; mealTypes: { id: string; label: string }[]; modalities: { id: string; name: string }[]; habits: Habit[]; trackers: Tracker[]; on: Set<ModuleId> }
/** Só passa o que o app entende: id que existe, número plausível, dia recente e módulo ligado. O resto volta como não entendido. */
export function lerRegistros(r: any, b: Base): Registro[] {
  const out: Registro[] = [];
  const padrao = b.dia && b.dia <= b.hoje ? b.dia : b.hoje;
  const dia = (v: unknown): DateKey => (diaValido(v) && v <= b.hoje && v >= addDays(b.hoje, -7) ? v : padrao);
  for (const x of Array.isArray(r?.registros) ? r.registros.slice(0, 12) : []) {
    const data = dia(x?.data);
    if (x?.tipo === 'agua') { const ml = num(x.ml, 1, 5000); if (ml) out.push({ tipo: 'agua', data, ml: Math.round(ml) }); }
    else if (x?.tipo === 'refeicao') {
      const mt = b.mealTypes.find((m) => m.id === x.refeicao) ?? b.mealTypes[0];
      const itens = (Array.isArray(x.itens) ? x.itens : []).map((i: any) => {
        const f = b.foods.find((y) => y.id === i?.alimento_id);
        const gramas = num(i?.gramas, 1, 3000);
        const nome = f?.name ?? texto(i?.nome, 80);
        const p = i?.por_100g;
        const n = p && num(p.kcal, 0, 950) != null ? { kcal: Number(p.kcal), p: num(p.p, 0, 100) ?? 0, c: num(p.c, 0, 100) ?? 0, f: num(p.g, 0, 100) ?? 0 } as Nutr : undefined;
        return nome && gramas ? { foodId: f?.id, nome, gramas: Math.round(gramas), por100: f ? undefined : n, tipoAlimento: f ? undefined : texto(i?.tipo, 40) || 'Outros' } : undefined;
      }).filter(Boolean) as any[];
      if (mt && itens.length) out.push({ tipo: 'refeicao', data, refeicao: mt.id, rotulo: mt.label, itens });
    } else if (x?.tipo === 'treino') {
      const m = b.modalities.find((y) => y.id === x.modalidade_id);
      if (m) out.push({ tipo: 'treino', data, modalityId: m.id, nome: m.name, minutos: num(x.minutos, 1, 1000), esforco: num(x.esforco, 1, 10), km: num(x.km, 0.1, 500), nota: texto(x.nota, 400) || undefined });
    } else if (x?.tipo === 'tarefa') {
      const titulo = texto(x.titulo, 160);
      const d = diaValido(x.data) && x.data >= b.hoje && x.data <= addDays(b.hoje, 730) ? x.data : undefined;
      if (titulo) out.push({ tipo: 'tarefa', titulo, data: d, hora: d ? horaValida(x.hora) : undefined });
    } else if (x?.tipo === 'habito') { const h = b.habits.find((y) => y.id === x.habito_id); if (h) out.push({ tipo: 'habito', data, habito: h }); }
    else if (x?.tipo === 'rastreador') { const t = b.trackers.find((y) => y.id === x.rastreador_id); const valor = num(x.valor, 0, 100000); if (t && valor != null) out.push({ tipo: 'rastreador', data, tracker: t, valor }); }
    else if (x?.tipo === 'cafe') { const mg = num(x.mg, 1, 600); if (mg) out.push({ tipo: 'cafe', data, rotulo: texto(x.nome, 60) || 'Café', mg: Math.round(mg), hora: horaValida(x.hora) }); }
    else if (x?.tipo === 'peso') { const kg = num(x.kg, 25, 350); if (kg) out.push({ tipo: 'peso', data, kg: Math.round(kg * 10) / 10 }); }
  }
  return out.filter((x) => !MODULO[x.tipo] || b.on.has(MODULO[x.tipo]!));
}

/** O que a IA precisa conhecer do app para registrar, e a base que confere a resposta dela. */
export async function contextoDeRegistro() {
  const [settings, foods, modalities, habits, trackers] = await Promise.all([get<'settings'>('settings'), all('food'), all('modality'), all('habit'), all('tracker')]);
  const b: Base = { hoje: todayKey(), foods: foods.filter((f) => !f.archived), mealTypes: settings?.mealTypes ?? [], modalities: modalities.filter((m) => !m.archived), habits: habits.filter((h) => !h.archived), trackers: trackers.filter((t) => !t.archived), on: modulosDe(settings) };
  const ctx = {
    refeicoes: b.mealTypes.map((m) => ({ id: m.id, nome: m.label, horario: settings?.mealTimes?.[m.id] })),
    alimentos: b.on.has('dieta') ? b.foods.map((f) => ({ id: f.id, nome: f.name, medidas: f.measures })) : [],
    modalidades: b.on.has('treino') ? b.modalities.map((m) => ({ id: m.id, nome: m.name })) : [],
    habitos: b.on.has('habitos') ? b.habits.map((h) => ({ id: h.id, nome: h.title })) : [],
    rastreadores: b.on.has('habitos') ? b.trackers.map((t) => ({ id: t.id, nome: t.nome, tipo: t.tipo, unidade: t.unidade })) : [],
    aceita: ['peso', ...Object.entries(MODULO).filter(([, m]) => m && b.on.has(m)).map(([k]) => k)]
  };
  return { base: b, ctx };
}

export async function entender(fala: string, dia?: DateKey): Promise<{ registros: Registro[]; duvida?: string }> {
  const { base: b, ctx } = await contextoDeRegistro();
  const r = await askAI<any>('captura', { fala: fala.slice(0, 1500), hoje: b.hoje, hora_agora: new Date().toTimeString().slice(0, 5), ...ctx });
  return { registros: lerRegistros(r, { ...b, dia }), duvida: texto(r?.duvida, 300) || undefined };
}

export async function gravar(rs: Registro[]) {
  for (const r of rs) {
    if (r.tipo === 'agua') await addWater(r.data, r.ml);
    else if (r.tipo === 'refeicao') {
      const items: MealItem[] = [];
      for (const i of r.itens) {
        const foodId = i.foodId ?? (await create('food', { name: i.nome, type: i.tipoAlimento ?? 'Outros', portions: ['P', 'M', 'G'], n: i.por100, source: 'manual' })).id;
        items.push({ foodId, portion: `${i.gramas} g`, grams: i.gramas });
      }
      // Soma ao que já está na refeição; contar de novo não apaga o que ela registrou antes.
      const cur = await get<'meal'>(mealId(r.data, r.refeicao));
      await upsert('meal', mealId(r.data, r.refeicao), { date: r.data, mealType: r.refeicao, items: [...(cur?.items ?? []), ...items] });
    } else if (r.tipo === 'treino') await saveWorkout({ date: r.data, modalityId: r.modalityId, duration: r.minutos, rpe: r.esforco, distanceKm: r.km, feeling: r.nota });
    else if (r.tipo === 'tarefa') await create('task', { title: r.titulo, categoryId: PERSONAL_CAT, priority: 'media', status: 'pendente', tags: [], subtasks: [], history: [], plannedDate: r.data ?? null, remindAt: r.hora } as any);
    else if (r.tipo === 'habito') {
      const st = habitDay(r.habito, r.data, await byDateRange('hlog', r.data, r.data), await byDateRange('workout', r.data, r.data));
      if (!st.done) await toggleHabit(r.habito, r.data, false);
    } else if (r.tipo === 'rastreador') await (r.tracker.tipo === 'soma' ? somarRastro : gravarRastro)(r.tracker, r.data, r.valor);
    else if (r.tipo === 'cafe') await addCaffeine(r.data, r.rotulo, r.mg, r.hora);
    else if (r.tipo === 'peso') await upsert('wellness', `wellness:${r.data}`, { date: r.data, weight: r.kg, weightManual: true });
  }
}
