// Quando a semana foge do previsto: o que ficou para trás é remanejado para os dias que sobram, sem empilhar treino pesado.
// Regra simples e previsível, sem IA: vale para qualquer plano (do app, do treinador ou montado pela pessoa). Nada muda sem aprovação.
import type { Plan, PlanExtra as Extra, Skip, Workout, WorkoutTemplate } from '../db/types';
import { restore, upsert } from '../db/db';
import { snapshot } from './actions';
import { addDays, isoWeekday, weekStart, type DateKey } from '../lib/dates';
import { planFor, trainingDay, trainingPlanFirstDay } from './rules';

export interface Mudanca { ref: string; nome: string; de: DateKey; para: DateKey }
export interface Proposta { mudancas: Mudanca[]; ficam: { ref: string; nome: string; de: DateKey }[] }
interface Dados { plans: Plan[]; extras: Extra[]; skips: Skip[]; workouts: Workout[]; tmpls: WorkoutTemplate[]; dias?: number[]; minutos?: number }

const PESO = { intensa: 3, moderada: 2, leve: 1 } as const;
const peso = (t?: WorkoutTemplate) => PESO[(t?.intensity ?? 'moderada') as keyof typeof PESO] ?? 2;

export function proporAjuste(d: Dados, hoje: DateKey): Proposta | undefined {
  const seg = weekStart(hoje), tpl = (id: string) => d.tmpls.find((t) => t.id === id);
  const slots = (dia: DateKey) => trainingDay(planFor(d.plans, 'training', dia), dia, d.extras, d.skips, d.workouts, d.tmpls);
  const semana = Array.from({ length: 7 }, (_, i) => addDays(seg, i));
  const perdidos = semana.filter((x) => x < hoje).flatMap((dia) => slots(dia).filter((s) => s.status === 'pendente').map((s) => ({ de: dia, t: tpl(s.id)! })).filter((x) => x.t));
  if (!perdidos.length) return undefined;
  const inicio = trainingPlanFirstDay(hoje, d.workouts);
  // Carga de cada dia: o que já foi feito ou ainda vale. As mudanças aceitas entram na conta das próximas.
  const carga = new Map<DateKey, { ids: string[]; min: number; pesos: number[]; n: number }>(semana.map((dia) => {
    const feitos = d.workouts.filter((w) => w.date === dia && !w.deleted);
    const valem = slots(dia).filter((s) => s.status === 'pendente' && dia >= hoje).map((s) => tpl(s.id)).filter((t): t is WorkoutTemplate => !!t);
    return [dia, { ids: slots(dia).map((s) => s.id), min: [...feitos, ...valem].reduce((a, x) => a + (x.duration ?? 0), 0), pesos: [...feitos.map((w) => PESO[(w.intensity ?? 'moderada') as keyof typeof PESO] ?? 2), ...valem.map(peso)], n: feitos.length + valem.length }] as const;
  }));
  const teto = Math.max(75, Math.round((d.minutos ?? 60) * 1.5));
  const mudancas: Mudanca[] = [], ficam: Proposta['ficam'] = [];
  // O que pesa mais no plano escolhe primeiro. No máximo dois: recuperar a semana inteira de uma vez é receita para lesão.
  for (const { de, t } of [...perdidos].sort((a, b) => peso(b.t) - peso(a.t) || (b.t.duration ?? 0) - (a.t.duration ?? 0) || a.de.localeCompare(b.de))) {
    const p = peso(t);
    const cabe = semana.filter((dia) => {
      const c = carga.get(dia)!;
      if (dia < inicio || c.ids.includes(t.id) || (d.dias?.length && !d.dias.includes(isoWeekday(dia)))) return false;
      if (c.n >= 2 || c.min + (t.duration ?? 45) > (c.n ? teto : Infinity)) return false;
      if (p === 3 && [dia, addDays(dia, -1), addDays(dia, 1)].some((x) => carga.get(x)?.pesos.includes(3))) return false;
      return !(c.n && p + Math.max(...c.pesos) > 4);
    }).sort((a, b) => carga.get(a)!.n - carga.get(b)!.n || a.localeCompare(b));
    if (mudancas.length < 2 && cabe.length) {
      const c = carga.get(cabe[0])!;
      c.ids.push(t.id); c.pesos.push(p); c.min += t.duration ?? 45; c.n++;
      mudancas.push({ ref: t.id, nome: t.name, de, para: cabe[0] });
    } else ficam.push({ ref: t.id, nome: t.name, de });
  }
  return { mudancas: mudancas.sort((a, b) => a.para.localeCompare(b.para)), ficam };
}

/** Aplica do mesmo jeito que uma mudança de dia combinada com a treinadora: sai de um dia e entra no outro. Devolve o desfazer. */
export async function aplicarAjuste(p: Proposta) {
  const linhas = p.mudancas.flatMap((m) => [`skip:${m.de}:training:${m.ref}`, `extra:${m.para}:training:${m.ref}`]);
  const antes = await Promise.all(linhas.map((id) => snapshot(id)));
  for (const m of p.mudancas) {
    await upsert('skip', `skip:${m.de}:training:${m.ref}`, { date: m.de, domain: 'training', ref: m.ref, movedTo: m.para });
    await upsert('extra', `extra:${m.para}:training:${m.ref}`, { date: m.para, domain: 'training', ref: m.ref });
  }
  const avisar = () => import('../sync/services').then((x) => x.pushTrainingSoon()).catch(() => undefined);
  void avisar();
  return async () => { for (let i = 0; i < linhas.length; i++) await restore(antes[i], linhas[i]); void avisar(); };
}
