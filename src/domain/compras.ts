// Lista de compras da semana, tirada do plano alimentar: soma o que cada refeição pede, já com as trocas do dia.
import { plannedFood, planFor } from './rules';
import { gramsFor, shortFoodName } from './nutrition';
import { addDays, type DateKey } from '../lib/dates';
import type { Food, MealTemplate, Plan, PlanExtra, Skip } from '../db/types';

export interface ItemCompra { foodId: string; nome: string; tipo: string; gramas?: number; vezes: number }
export function listaDeCompras(from: DateKey, plans: Plan[], tmpls: MealTemplate[], foods: Food[], extras: PlanExtra[], skips: Skip[]): ItemCompra[] {
  const out = new Map<string, ItemCompra & { semPeso?: boolean }>();
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    for (const [mt, id] of Object.entries(plannedFood(planFor(plans, 'food', d), d, extras))) {
      if (!id || skips.some((s) => s.domain === 'food' && s.date === d && s.ref === mt)) continue;
      for (const it of tmpls.find((t) => t.id === id)?.items ?? []) {
        const f = foods.find((x) => x.id === it.foodId);
        if (!f) continue;
        const g = gramsFor(f, it.portion, it.grams);
        const cur = out.get(f.id) ?? { foodId: f.id, nome: shortFoodName(f.name), tipo: f.type || 'Outros', gramas: 0, vezes: 0 };
        cur.vezes++;
        if (g == null) cur.semPeso = true; else cur.gramas = (cur.gramas ?? 0) + g;
        out.set(f.id, cur);
      }
    }
  }
  // Se alguma vez veio sem peso, a soma ficaria menor que o real: mostra só quantas vezes aparece.
  return [...out.values()].map(({ semPeso, ...x }) => ({ ...x, gramas: semPeso || !x.gramas ? undefined : Math.round(x.gramas) })).sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome));
}
export const quantidade = (i: ItemCompra) => i.gramas == null ? `${i.vezes} ${i.vezes === 1 ? 'vez' : 'vezes'}` : i.gramas >= 1000 ? `${(i.gramas / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg` : `${i.gramas} g`;
export function comprasTexto(l: ItemCompra[]) {
  const tipos = [...new Set(l.map((i) => i.tipo))];
  return ['Compras da semana', ...tipos.map((t) => `\n${t}\n${l.filter((i) => i.tipo === t).map((i) => `- ${i.nome}: ${quantidade(i)}`).join('\n')}`)].join('\n');
}
