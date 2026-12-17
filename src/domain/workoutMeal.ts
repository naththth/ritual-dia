// O que ela come durante o treino é uma refeição de verdade (entra na Dieta) e alimenta o "CHO In" do intervals.icu.
import type { Food, MealItem } from '../db/types';
import { byDateRange, update } from '../db/db';
import { displayFood, portionText, totals } from './nutrition';
import type { DateKey } from '../lib/dates';

// Uma refeição por modalidade no dia: o identificador continua valendo se o treino do relógio se juntar ao marcado à mão.
const PREFIX = 'treino~';
export const WORKOUT_MEAL_LABEL = 'No treino';
export const workoutMealType = (modalityId: string) => PREFIX + modalityId;
export const isWorkoutMeal = (mealType: string) => mealType.startsWith(PREFIX);
export const mealLabel = (id: string, types?: { id: string; label: string }[]) => (isWorkoutMeal(id) ? WORKOUT_MEAL_LABEL : types?.find((m) => m.id === id)?.label ?? id);

/** Resumo e carboidrato do que está no prato, para guardar no treino. */
export function workoutFuel(items: MealItem[], foods: Food[]): { fuel?: string; carbsIn?: number } {
  if (!items.length) return { fuel: undefined, carbsIn: undefined };
  const fuel = items.map((i) => { const f = foods.find((x) => x.id === i.foodId); return `${displayFood(f).name} ${portionText(f, i)}`; }).join(', ');
  const carbs = Math.round(totals(items, foods).n.c);
  return { fuel, carbsIn: carbs > 0 ? carbs : undefined };
}

export async function linkWorkoutFuel(date: DateKey, mealType: string, items: MealItem[], foods: Food[]) {
  const modalityId = mealType.slice(PREFIX.length);
  const w = (await byDateRange('workout', date, date)).find((x) => x.modalityId === modalityId);
  if (w) await update<'workout'>(w.id, workoutFuel(items, foods));
}
