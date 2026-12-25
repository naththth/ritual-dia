// Traduções dos serviços externos para o formato do Ritual. Puro, sem rede: testado em tests/unit/conexoes.test.ts.
import { addDays, toKey, type DateKey } from '../lib/dates';
import { norm } from './nutrition';
import type { AgendaEvento, Intensity, Nutr, StrengthExercise, Workout } from '../db/types';

/* ---------- Agenda ---------- */
/** Horários em ISO com fuso; dia inteiro vem como data pura, com o fim exclusivo (padrão do iCalendar). */
export interface EventoServidor { id: string; titulo: string; inicio: string; fim?: string; diaTodo?: boolean; local?: string; origem?: string }
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export function agendaPorDia(evs: EventoServidor[], de: DateKey, ate: DateKey): Record<DateKey, AgendaEvento[]> {
  const out: Record<DateKey, AgendaEvento[]> = {};
  const por = (d: DateKey, e: AgendaEvento) => { if (d >= de && d <= ate) (out[d] ??= []).push(e); };
  for (const e of evs) {
    const base = { id: e.id, titulo: e.titulo.trim() || 'Compromisso', local: e.local || undefined, origem: e.origem };
    if (e.diaTodo) {
      const fim = e.fim && e.fim > e.inicio ? addDays(e.fim.slice(0, 10), -1) : e.inicio.slice(0, 10);
      for (let d = e.inicio.slice(0, 10) < de ? de : e.inicio.slice(0, 10); d <= fim && d <= ate; d = addDays(d, 1)) por(d, { ...base, diaTodo: true });
      continue;
    }
    const i = new Date(e.inicio);
    if (Number.isNaN(i.getTime())) continue;
    const f = e.fim ? new Date(e.fim) : undefined;
    por(toKey(i), { ...base, inicio: hm(i), fim: f && !Number.isNaN(f.getTime()) ? hm(f) : undefined });
  }
  for (const l of Object.values(out)) l.sort((a, b) => Number(!!b.diaTodo) - Number(!!a.diaTodo) || (a.inicio ?? '').localeCompare(b.inicio ?? '') || a.titulo.localeCompare(b.titulo));
  return out;
}

/* ---------- Hevy ---------- */
export interface HevyWorkout {
  id: string; title?: string; description?: string; start_time: string; end_time?: string;
  exercises?: { title?: string; sets?: { type?: string; weight_kg?: number | null; reps?: number | null; rpe?: number | null }[] }[];
}
export function hevyParaTreino(h: HevyWorkout): Omit<Workout, 'id' | 'kind' | 'createdAt' | 'updatedAt'> | undefined {
  const i = new Date(h.start_time);
  if (!h.id || Number.isNaN(i.getTime())) return undefined;
  const f = h.end_time ? new Date(h.end_time) : undefined;
  const exercises: StrengthExercise[] = [];
  let rpe = 0;
  for (const [k, e] of (h.exercises ?? []).entries()) {
    // Aquecimento não conta como série de trabalho.
    const sets = (e.sets ?? []).filter((s) => s.type !== 'warmup' && (s.reps ?? 0) > 0);
    if (!e.title || !sets.length) continue;
    const reps = sets.map((s) => s.reps!);
    const kg = sets.map((s) => s.weight_kg ?? 0);
    for (const s of sets) rpe = Math.max(rpe, s.rpe ?? 0);
    exercises.push({
      id: `hevy-${h.id}-${k}`, group: 'Corpo todo', name: e.title, sets: sets.length, reps: reps[0],
      ...(new Set(reps).size > 1 ? { setReps: reps } : {}),
      ...(Math.max(...kg) > 0 ? { loadKg: Math.max(...kg) } : {}),
      ...(new Set(kg).size > 1 ? { setLoads: kg } : {})
    });
  }
  const min = f && !Number.isNaN(f.getTime()) ? Math.round((f.getTime() - i.getTime()) / 60000) : 0;
  const intensity: Intensity = rpe >= 9 ? 'intensa' : 'moderada';
  return { date: toKey(i), modalityId: 'mod:musculacao', name: h.title, startTime: i.toISOString(), duration: min > 0 && min < 600 ? min : undefined, intensity, rpe: rpe ? Math.round(rpe) : undefined, exercises: exercises.length ? exercises : undefined, note: h.description || undefined };
}

/* ---------- Dieta por arquivo (MyFitnessPal, Cronometer, Lose It e afins) ---------- */
export interface LinhaDieta { date: DateKey; refeicao: string; n: Nutr }
/** Divide uma linha de CSV respeitando aspas. */
function celulas(l: string, sep: string) {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  return [...out, cur].map((x) => x.trim());
}
/** O último separador é o decimal ("1.234,5" e "1,234.5"); vírgula sozinha com 3 casas é milhar. */
function numero(v?: string) {
  let t = (v ?? '').replace(/[^\d.,-]/g, '');
  const p = t.lastIndexOf('.'), c = t.lastIndexOf(',');
  if (p >= 0 && c >= 0) t = c > p ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}
function dataDe(v: string, diaPrimeiro: boolean): DateKey | undefined {
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return undefined;
  const [mes, dia] = diaPrimeiro ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? `${m[3]}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : undefined;
}
const REFEICAO: [RegExp, string][] = [[/breakfast|cafe|desjejum/, 'cafe'], [/lunch|almoco/, 'almoco'], [/dinner|jantar/, 'jantar'], [/snack|lanche|supper|ceia/, 'lanche']];
export function lerDietaCsv(txt: string): LinhaDieta[] {
  const linhas = txt.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) throw new Error('O arquivo está vazio.');
  const sep = (linhas[0].match(/;/g)?.length ?? 0) > (linhas[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const cab = celulas(linhas[0], sep).map(norm);
  const col = (...rs: RegExp[]) => { for (const r of rs) { const i = cab.findIndex((c) => r.test(c)); if (i >= 0) return i; } return -1; };
  const iData = col(/^(date|day|data|dia)$/), iMeal = col(/^(meal|group|type|refeicao)$/), iK = col(/^(calories|energy|kcal|calorias|energia)\b/);
  const iP = col(/^protei/), iC = col(/^(carb|net carbs)/), iG = col(/^(fat|gordura|total fat)( \(g\))?$/);
  if (iData < 0 || iK < 0) throw new Error('Não reconheci este arquivo. Ele precisa ter as colunas de data e calorias.');
  // Barras: arquivo em português ou com um dia acima de 12 na frente é dia/mês; senão, mês/dia (padrão dos apps em inglês).
  const corpo = linhas.slice(1).map((l) => celulas(l, sep));
  const diaPrimeiro = /^(data|dia)$/.test(cab[iData]) || corpo.some((c) => Number(c[iData]?.match(/^(\d{1,2})\//)?.[1] ?? 0) > 12);
  const soma = new Map<string, LinhaDieta>();
  for (const c of corpo) {
    const date = dataDe(c[iData] ?? '', diaPrimeiro);
    if (!date) continue;
    const nome = norm(iMeal >= 0 ? c[iMeal] ?? '' : '');
    if (nome === 'exercise') continue;
    const refeicao = REFEICAO.find(([r]) => r.test(nome))?.[1] ?? (iMeal >= 0 && nome ? 'lanche' : 'almoco');
    const cur = soma.get(`${date}|${refeicao}`) ?? { date, refeicao, n: { kcal: 0, p: 0, c: 0, f: 0 } };
    cur.n.kcal += numero(c[iK]); cur.n.p += iP >= 0 ? numero(c[iP]) : 0; cur.n.c += iC >= 0 ? numero(c[iC]) : 0; cur.n.f += iG >= 0 ? numero(c[iG]) : 0;
    soma.set(`${date}|${refeicao}`, cur);
  }
  const out = [...soma.values()].filter((x) => x.n.kcal > 0);
  if (!out.length) throw new Error('Não encontrei refeições com calorias neste arquivo.');
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
