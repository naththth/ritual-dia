// A IA de cada pessoa: conhece o app inteiro, guarda o que aprende (visível e apagável) e conversa pelo Hoje.
// O que ela sabe fica em registros 'iafato', na conta da pessoa, e vai também para as especialistas.
import { all, byDateRange, create, get, getKind, remove, update, db } from '../db/db';
import type { IaFato, IaPessoal, IaTom, ModuleId, Settings } from '../db/types';
import { WEEKDAY_LONG, addDays, isoWeekday, todayKey } from '../lib/dates';
import { MODULOS, modulosDe, TODOS } from './modulos';

export const NOME_PADRAO = 'Rittu';
export const TONS: { id: IaTom; nome: string; nomeM: string; exemplo: string; regra: string }[] = [
  { id: 'direta', nome: 'Direta', nomeM: 'Direto', exemplo: 'Hoje pede treino leve. Você dormiu 5 horas.', regra: 'Direta: vá ao ponto na primeira frase, sem rodeio nem elogio.' },
  { id: 'acolhedora', nome: 'Acolhedora', nomeM: 'Acolhedor', exemplo: 'A noite foi curta, tudo bem ir com calma. Que tal um treino leve?', regra: 'Acolhedora: reconheça como a pessoa está antes de sugerir, sem dramatizar.' },
  { id: 'animada', nome: 'Animada', nomeM: 'Animado', exemplo: 'Dormiu pouco, mas dá jogo! Bora de treino leve hoje.', regra: 'Animada: energia e leveza, sem frase de efeito, sem emoji e sem cobrar.' },
  { id: 'tecnica', nome: 'Técnica', nomeM: 'Técnico', exemplo: 'Sono de 5 h reduz a recuperação. Prefira zona 2 por 30 min.', regra: 'Técnica: traga o número e o porquê, com o termo certo explicado em poucas palavras.' }
];
export const nomeDaIA = (s?: Pick<Settings, 'ia'> | null) => s?.ia?.nome?.trim() || NOME_PADRAO;
export const masculina = (s?: Pick<Settings, 'ia'> | null) => s?.ia?.genero === 'm';
export const tomDaIA = (s?: Pick<Settings, 'ia'> | null) => TONS.find((t) => t.id === s?.ia?.tom) ?? TONS[0];

export const MAX_FATOS = 80;
export const AREAS_FATO: { id: IaFato['area']; nome: string }[] = [{ id: 'geral', nome: 'Você' }, ...MODULOS.map((m) => ({ id: m.id, nome: m.nome }))];
const areaValida = (a: unknown): IaFato['area'] => (TODOS.includes(a as ModuleId) ? (a as ModuleId) : 'geral');
const limpo = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const chave = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim();

export async function mudarIA(p: Partial<IaPessoal>) {
  const s = await get<'settings'>('settings');
  await update<'settings'>('settings', { ia: { ...(s?.ia ?? {}), ...p } });
}
export async function guardarFato(area: unknown, texto: unknown, origem: IaFato['origem'], base?: unknown): Promise<IaFato | undefined> {
  const t = limpo(texto, 240);
  if (t.length < 4) return undefined;
  const a = areaValida(area);
  if (a !== 'geral' && !modulosDe(await get<'settings'>('settings')).has(a)) return undefined; // área desligada não ganha anotação
  const fatos = await all('iafato');
  if (fatos.length >= MAX_FATOS || fatos.some((f) => chave(f.texto) === chave(t))) return undefined;
  return create('iafato', { area: a, texto: t, origem, base: limpo(base, 160) || undefined });
}
export async function esquecerTudo() { for (const f of await all('iafato')) await remove(f.id); }

/** Os fatos das áreas ligadas: os mesmos que a pessoa vê na tela. */
export async function fatosVisiveis(s: Settings | undefined) { const on = modulosDe(s); return (await all('iafato')).filter((f) => f.area === 'geral' || on.has(f.area)); }
/** Textos que a pessoa apagou ou corrigiu: não voltam. */
async function recusados() {
  const rs = (await db.records.where('kind').equals('iafato').toArray()) as unknown as IaFato[];
  return rs.sort((a, b) => b.updatedAt - a.updatedAt).flatMap((r) => [...(r.deleted ? [r.texto] : []), ...(r.antes ?? [])]);
}

/** Vai em todo pedido à IA. O que é da Mente só chega à própria pessoa (IA pessoal) e à especialista da Mente. */
export async function sabeSobre(s: Settings | undefined, comMente: boolean) {
  const fatos = (await fatosVisiveis(s)).filter((f) => comMente || f.area !== 'mente');
  return fatos.length ? fatos.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_FATOS).map((f) => ({ area: f.area, sabe: f.texto, como: f.origem === 'contou' ? 'a pessoa contou' : 'percebido nos registros' })) : undefined;
}

/** O retrato de 28 dias que a IA lê para aprender e para conversar. Só áreas ligadas. */
export async function retrato(dias = 28) {
  const hoje = todayKey(), de = addDays(hoje, -(dias - 1));
  const s = await get<'settings'>('settings'), on = modulosDe(s);
  const { montarResumo } = await import('./resumo');
  const out: Record<string, unknown> = {};
  for (const a of ['treino', 'dieta', 'pele'] as const) if (on.has(a)) { const r = await montarResumo(a, dias); if (r.secoes.length) out[a] = r.secoes; }
  if (on.has('habitos')) {
    const [habits, logs] = await Promise.all([all('habit'), byDateRange('hlog', de, hoje)]);
    const h = habits.filter((x) => !x.archived).map((x) => ({ habito: x.title, dias_feitos: new Set(logs.filter((l) => l.habitId === x.id).map((l) => l.date)).size, de_dias: dias }));
    if (h.length) out.habitos = h;
  }
  if (on.has('tarefas')) {
    const t = await all('task');
    if (t.length) out.tarefas = { pendentes: t.filter((x) => x.status === 'pendente').length, concluidas: t.filter((x) => x.status === 'concluida').length, ultimas: t.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25).map((x) => x.title) };
  }
  if (on.has('leitura')) { const b = (await all('book')).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10).map((x) => x.title); if (b.length) out.leitura = b; }
  return out;
}

/** Quantos dias tiveram algum registro desde a última leitura: sem vida nova, não há o que aprender (nem o que gastar). */
async function diasComRegistro(desde: number) {
  const de = addDays(todayKey(), -28);
  const kinds = ['workout', 'meal', 'skin', 'mood', 'hlog', 'wellness'] as const;
  const dias = new Set<string>();
  for (const k of kinds) for (const r of await byDateRange(k, de, todayKey())) if (r.updatedAt > desde) dias.add((r as any).date);
  return dias.size;
}

export const INTERVALO_MS = 3 * 864e5;
export const MIN_DIAS = 3;
export const MIN_VEZES = 4;
let aprendendo = false;
/** Lê os registros de tempos em tempos e atualiza o que sabe. Nunca mexe no que a pessoa contou. */
export async function aprender(forcar = false): Promise<{ novos: number; mudou: number } | undefined> {
  const { aiAvailable, askAI } = await import('./ai');
  const s = await get<'settings'>('settings');
  if (aprendendo || !s || s.ia?.naoAprende || !aiAvailable()) return undefined;
  const ultima = s.ia?.aprendeuEm ?? 0;
  if (!forcar && (Date.now() - ultima < INTERVALO_MS || (await diasComRegistro(ultima)) < MIN_DIAS)) return undefined;
  aprendendo = true;
  try {
    const fatos = await fatosVisiveis(s);
    const r = await askAI<any>('ia_aprender', { hoje: todayKey(), dia_da_semana: WEEKDAY_LONG[isoWeekday(todayKey())], ja_sabe: fatos.map((f) => ({ id: f.id, area: f.area, texto: f.texto, origem: f.origem })), nao_guardar_de_novo: (await recusados()).slice(0, 40), ultimos_28_dias: await retrato(), areas: ['geral', ...modulosDe(s)] });
    let novos = 0, mudou = 0;
    for (const x of (Array.isArray(r?.atualizar) ? r.atualizar : []).slice(0, 10)) {
      const f = await getKind('iafato', x?.id), t = limpo(x?.texto, 240);
      if (!f || f.origem !== 'percebeu' || t.length < 4 || t === f.texto) continue;
      await update<'iafato'>(f.id, { texto: t, base: limpo(x.base, 160) || f.base }); mudou++;
    }
    for (const id of (Array.isArray(r?.remover) ? r.remover : []).slice(0, 10)) { const f = await getKind('iafato', id); if (f?.origem === 'percebeu') { await remove(f.id); mudou++; } }
    // Relido agora: a pessoa pode ter apagado algo enquanto a IA respondia.
    const barrados = new Set((await recusados()).map(chave));
    for (const x of (Array.isArray(r?.novos) ? r.novos : []).slice(0, 8)) {
      const a = areaValida(x?.area);
      if (!(Number(x?.vezes) >= MIN_VEZES)) continue; // duas ou três vezes ainda não é padrão
      if (barrados.has(chave(limpo(x?.texto, 240)))) continue;
      if (await guardarFato(a, x.texto, 'percebeu', x.base)) novos++;
    }
    await mudarIA({ aprendeuEm: Date.now() });
    return { novos, mudou };
  } finally { aprendendo = false; }
}
