// Resumo para levar ao profissional: o que foi registrado no período, sem opinião da IA. Dia sem registro é dito, não vira zero.
import { all, byDateRange, get } from '../db/db';
import { addDays, shortLabel, todayKey, type DateKey } from '../lib/dates';
import { fmt, totals } from './nutrition';
import { topLoad } from './strength';
import { effectiveSleep } from './wellness';
import { SKIN_CONDITIONS, SKIN_SIGNALS } from './defaults';
import type { AreaAcomp } from '../db/types';

export interface Secao { titulo: string; linhas: string[] }
export interface Resumo { titulo: string; periodo: string; secoes: Secao[] }
const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const media = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => x != null && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined; };

export async function montarResumo(area: AreaAcomp, dias: number, hoje: DateKey = todayKey()): Promise<Resumo> {
  const de = addDays(hoje, -(dias - 1));
  const s = await get<'settings'>('settings');
  const secoes: Secao[] = [];
  const add = (titulo: string, linhas: (string | false | undefined)[]) => { const l = linhas.filter((x): x is string => !!x); if (l.length) secoes.push({ titulo, linhas: l }); };
  const well = await byDateRange('wellness', de, hoje);
  const sono = media(well.map((w) => effectiveSleep(w)?.h));
  const pesos = well.filter((w) => w.weight).sort((a, b) => a.date.localeCompare(b.date));
  const geral = [sono != null && `Sono médio: ${n1(sono)} h por noite`, pesos.length > 0 && `Peso: ${n1(pesos[0].weight!)} kg em ${shortLabel(pesos[0].date)}${pesos.length > 1 ? `, ${n1(pesos[pesos.length - 1].weight!)} kg em ${shortLabel(pesos[pesos.length - 1].date)}` : ''}`];
  if (area === 'treino') {
    const [ws, mods] = await Promise.all([byDateRange('workout', de, hoje), all('modality')]);
    const nome = (id: string) => mods.find((m) => m.id === id)?.name ?? 'Treino';
    const min = ws.reduce((a, w) => a + (w.duration ?? 0), 0);
    const porTipo = new Map<string, number>(); for (const w of ws) porTipo.set(nome(w.modalityId), (porTipo.get(nome(w.modalityId)) ?? 0) + 1);
    const rpe = media(ws.map((w) => w.rpe));
    add('No período', [`${ws.length} ${ws.length === 1 ? 'treino' : 'treinos'}${min ? `, ${Math.floor(min / 60)} h ${min % 60} min` : ''}`, [...porTipo].map(([k, v]) => `${k}: ${v}`).join(', '), rpe != null && `Esforço médio: ${n1(rpe)} de 10`, ...geral]);
    const cargas = new Map<string, { ini: number; fim: number }>();
    for (const w of [...ws].sort((a, b) => a.date.localeCompare(b.date))) for (const e of w.exercises ?? []) { const c = topLoad(e); if (c) { const cur = cargas.get(e.name); cargas.set(e.name, { ini: cur?.ini ?? c, fim: c }); } }
    add('Cargas (primeira e última do período)', [...cargas].slice(0, 20).map(([k, c]) => `${k}: ${n1(c.ini)} kg${c.fim !== c.ini ? `, depois ${n1(c.fim)} kg` : ''}`));
    add('Treino a treino', [...ws].sort((a, b) => a.date.localeCompare(b.date)).map((w) => [`${shortLabel(w.date)}: ${nome(w.modalityId)}`, w.duration && `${w.duration} min`, (w.metrics?.distanceKm ?? w.distanceKm) && `${n1((w.metrics?.distanceKm ?? w.distanceKm)!)} km`, w.metrics?.avgHr && `FC média ${w.metrics.avgHr}`, w.rpe && `esforço ${w.rpe}`, w.feeling].filter(Boolean).join(', ')));
    return { titulo: 'Resumo de treino', periodo: `${shortLabel(de)} a ${shortLabel(hoje)}`, secoes };
  }
  if (area === 'dieta') {
    const [meals, foods, water] = await Promise.all([byDateRange('meal', de, hoje), all('food'), byDateRange('water', de, hoje)]);
    const porDia = new Map<DateKey, ReturnType<typeof totals>['n']>();
    for (const d of new Set(meals.filter((m) => m.items.length).map((m) => m.date))) porDia.set(d, totals(meals.filter((m) => m.date === d).flatMap((m) => m.items), foods).n);
    const v = [...porDia.values()];
    const agua = new Map<DateKey, number>(); for (const w of water) agua.set(w.date, (agua.get(w.date) ?? 0) + w.ml);
    const m = (k: 'kcal' | 'p' | 'c' | 'f') => media(v.map((x) => x[k]));
    add('No período', [`${porDia.size} de ${dias} dias com refeição registrada`, v.length > 0 && `Média nos dias registrados: ${fmt(m('kcal')!)} kcal, proteína ${fmt(m('p')!)} g, carboidrato ${fmt(m('c')!)} g, gordura ${fmt(m('f')!)} g`, s?.targets?.kcal ? `Meta atual: ${fmt(s.targets.kcal)} kcal${s.targets.p ? `, proteína ${fmt(s.targets.p)} g` : ''}` : undefined, agua.size > 0 && `Água: média de ${n1(media([...agua.values()])! / 1000)} L em ${agua.size} ${agua.size === 1 ? 'dia' : 'dias'}`, ...geral]);
    const fn = (id: string) => foods.find((f) => f.id === id)?.name;
    const uso = new Map<string, number>(); for (const x of meals) for (const i of x.items) { const n = fn(i.foodId); if (n) uso.set(n, (uso.get(n) ?? 0) + 1); }
    add('O que mais apareceu', [[...uso].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, q]) => `${n} (${q})`).join(', ')]);
    add('Dia a dia', [...porDia].sort((a, b) => a[0].localeCompare(b[0])).map(([d, x]) => `${shortLabel(d)}: ${fmt(x.kcal)} kcal, proteína ${fmt(x.p)} g`));
    return { titulo: 'Resumo da dieta', periodo: `${shortLabel(de)} a ${shortLabel(hoje)}`, secoes };
  }
  const [logs, products] = await Promise.all([byDateRange('skin', de, hoje), all('product')]);
  const feitos = logs.filter((l) => !l.skipped);
  const pn = (id: string) => { const p = products.find((x) => x.id === id); return p ? [p.brand, p.name].filter(Boolean).join(' ') : undefined; };
  const uso = new Map<string, number>(); for (const l of feitos) for (const id of l.productIds ?? []) { const n = pn(id); if (n) uso.set(n, (uso.get(n) ?? 0) + 1); }
  const sinais = new Map<string, number>(); for (const l of logs) for (const k of Object.keys(l.signals ?? {})) { const n = SKIN_SIGNALS.find((x) => x.id === k)?.label; if (n) sinais.set(n, (sinais.get(n) ?? 0) + 1); }
  const cond = new Map<string, number>(); for (const l of logs) { const n = SKIN_CONDITIONS.find((x) => x.id === l.condition)?.label; if (n) cond.set(n, (cond.get(n) ?? 0) + 1); }
  add('No período', [`Manhãs registradas: ${feitos.filter((l) => l.period === 'am').length} de ${dias}`, `Noites registradas: ${feitos.filter((l) => l.period === 'pm').length} de ${dias}`, cond.size > 0 && `Como a pele estava: ${[...cond].map(([k, n]) => `${k.toLowerCase()} (${n})`).join(', ')}`, sinais.size > 0 && `Sinais marcados: ${[...sinais].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k.toLowerCase()} (${n})`).join(', ')}`]);
  add('Produtos usados (vezes)', [...uso].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`));
  return { titulo: 'Resumo dos cuidados', periodo: `${shortLabel(de)} a ${shortLabel(hoje)}`, secoes };
}
export const resumoTexto = (r: Resumo) => [`${r.titulo}, ${r.periodo}`, ...r.secoes.map((s) => `\n${s.titulo}\n${s.linhas.map((l) => `- ${l}`).join('\n')}`), '\nRegistrado no app Ritual.'].join('\n');
