// Treino de força que veio de um print, foto ou texto do treinador: da leitura da IA para os exercícios do app. Puro, coberto por testes.
import type { StrengthExercise } from '../db/types';
import { EXERCISE_CATALOG, guessGroup, newExerciseId, parseNoteLine } from './strength';

const num = (v: unknown) => { const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : undefined; };
/** Carga zero no print é campo ainda sem peso, não uma carga. */
const kg = (v: unknown) => { const n = num(v); return n != null && n > 0 && n <= 500 ? Math.round(n * 100) / 100 : undefined; };
const rep = (v: unknown) => { const n = num(v); return n != null && n >= 1 && n <= 300 ? Math.round(n) : undefined; };

export function lerExercicios(lista: unknown, doTreinador: boolean): StrengthExercise[] {
  return (Array.isArray(lista) ? lista : []).slice(0, 25).flatMap((x: any): StrengthExercise[] => {
    const name = String(x?.nome ?? '').trim().slice(0, 80);
    const porSerie = (Array.isArray(x?.reps_por_serie) ? x.reps_por_serie : []).map(rep);
    const setReps: number[] = porSerie.every((n: unknown) => n != null) ? porSerie : [];
    const cargas: (number | undefined)[] = (Array.isArray(x?.cargas_por_serie) ? x.cargas_por_serie : []).map(kg);
    const sets = Math.min(12, Math.round(num(x?.series) ?? setReps.length));
    const reps = setReps[0] ?? rep(x?.reps);
    if (!name || !(sets >= 1) || !reps) return [];
    const varia = setReps.length === sets && new Set(setReps).size > 1;
    // Carga por série só quando veio para todas; senão vale a carga única.
    const completas = cargas.length === sets && cargas.every((n) => n != null) ? (cargas as number[]) : undefined;
    const loadKg = completas ? Math.max(...completas) : kg(x?.carga_kg);
    const how = String(x?.como_fazer ?? '').trim().slice(0, 400);
    return [{
      id: newExerciseId(), name, group: EXERCISE_CATALOG[x?.grupo] ? x.grupo : guessGroup(name) ?? 'Core', sets, reps,
      ...(varia ? { setReps } : {}), ...(loadKg ? { loadKg } : {}), ...(completas && new Set(completas).size > 1 ? { setLoads: completas } : {}),
      ...(how ? { how } : {}), ...(doTreinador ? { coach: true } : {})
    }];
  });
}

/** O texto geral do treino, sem linha que o app leria como lista de exercícios (ela mandaria nos exercícios gravados). */
export const notaSemLista = (nota: unknown) => String(nota ?? '').split('\n').filter((l) => !parseNoteLine(l)).join('\n').trim() || undefined;
