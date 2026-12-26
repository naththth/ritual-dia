// Rastreadores livres: dor de cabeça, tela, cigarros, leitura em minutos… um valor por dia, com meta opcional.
import { byDateRange, remove, upsert, get, create, update } from '../db/db';
import { addDays, type DateKey } from '../lib/dates';
import type { Tracker, TrackerLog, TrackerTipo } from '../db/types';

export const TIPOS: { id: TrackerTipo; nome: string; sub: string }[] = [
  { id: 'sim', nome: 'Sim ou não', sub: 'aconteceu hoje?' },
  { id: 'soma', nome: 'Contador', sub: 'soma ao longo do dia' },
  { id: 'escala', nome: 'Escala', sub: 'de 0 a 10' },
  { id: 'numero', nome: 'Número', sub: 'um valor por dia' }
];
export const IDEIAS: Pick<Tracker, 'nome' | 'tipo' | 'unidade' | 'meta' | 'teto' | 'passo'>[] = [
  { nome: 'Dor de cabeça', tipo: 'escala' },
  { nome: 'Tempo de tela', tipo: 'numero', unidade: 'h', meta: 3, teto: true },
  { nome: 'Cigarros', tipo: 'soma', meta: 0, teto: true, passo: 1 },
  { nome: 'Meditação', tipo: 'soma', unidade: 'min', meta: 10, passo: 5 },
  { nome: 'Estudo', tipo: 'soma', unidade: 'min', meta: 60, passo: 15 },
  { nome: 'Frutas e verduras', tipo: 'soma', unidade: 'porções', meta: 5, passo: 1 },
  { nome: 'Sem álcool', tipo: 'sim' },
  { nome: 'Desconforto digestivo', tipo: 'escala' }
];

export const tlogId = (trackerId: string, date: DateKey) => `tlog:${trackerId}:${date}`;
export async function gravarRastro(t: Tracker, date: DateKey, valor: number | undefined) {
  const id = tlogId(t.id, date);
  if (valor == null || Number.isNaN(valor)) { await remove(id); return; }
  const v = t.tipo === 'escala' ? Math.min(10, Math.max(0, Math.round(valor))) : t.tipo === 'sim' ? (valor ? 1 : 0) : Math.max(0, valor);
  if (t.tipo === 'sim' && !v) { await remove(id); return; }
  await upsert('tlog', id, { trackerId: t.id, date, valor: v });
}
export async function somarRastro(t: Tracker, date: DateKey, n: number) {
  const cur = (await get<'tlog'>(tlogId(t.id, date)))?.valor ?? 0;
  await gravarRastro(t, date, Math.round((cur + n) * 100) / 100);
}
export const criarRastreador = (d: Omit<Tracker, 'id' | 'kind' | 'createdAt' | 'updatedAt' | 'order'>, order: number) => create('tracker', { ...d, order });

/** Sugestão da entrada: id fixo por nome, para uma nova tentativa não duplicar. */
export async function criarIdeia(d: (typeof IDEIAS)[number], order: number) {
  const id = `tracker:ideia:${d.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '-')}`;
  // Arquivado antes: volta do jeito que a pessoa tinha ajustado.
  if (await get<'tracker'>(id)) await update<'tracker'>(id, { archived: false });
  else await upsert('tracker', id, { ...d, order });
}

/** O dia cumpriu o que a pessoa definiu? undefined quando não há meta. */
export function naMeta(t: Tracker, valor: number | undefined): boolean | undefined {
  if (t.tipo === 'sim') return valor === 1;
  if (t.meta == null || valor == null) return undefined;
  return t.teto ? valor <= t.meta : valor >= t.meta;
}
const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const valorTexto = (t: Tracker, v: number | undefined) => v == null ? 'Sem registro' : t.tipo === 'sim' ? 'Sim' : t.tipo === 'escala' ? `${v} de 10` : `${n1(v)}${t.unidade ? ` ${t.unidade}` : ''}`;

/** Resumo de um período. Dia sem registro fica fora da média: ausência não é zero. */
export function resumoRastro(t: Tracker, logs: Pick<TrackerLog, 'trackerId' | 'date' | 'valor'>[], from: DateKey, to: DateKey) {
  const mine = logs.filter((l) => l.trackerId === t.id && l.date >= from && l.date <= to);
  const media = mine.length ? mine.reduce((a, l) => a + l.valor, 0) / mine.length : undefined;
  const ok = mine.filter((l) => naMeta(t, l.valor)).length;
  const texto = !mine.length ? 'Nada registrado ainda' : t.tipo === 'sim' ? `${mine.length} ${mine.length === 1 ? 'dia' : 'dias'} em 4 semanas`
    : `Média ${n1(media!)}${t.unidade ? ` ${t.unidade}` : ''} em ${mine.length} ${mine.length === 1 ? 'dia' : 'dias'}${t.meta != null ? `, ${ok} na meta` : ''}`;
  return { dias: mine.length, media, ok, texto };
}
export async function rastrosParaIA(trackers: Tracker[], today: DateKey) {
  const ativos = trackers.filter((t) => !t.archived);
  if (!ativos.length) return undefined;
  const logs = await byDateRange('tlog', addDays(today, -13), today);
  return ativos.map((t) => ({ nome: t.nome, tipo: t.tipo, unidade: t.unidade, meta: t.meta, meta_e_teto: t.teto || undefined, ultimos_14_dias: logs.filter((l) => l.trackerId === t.id).map((l) => ({ data: l.date, valor: l.valor })) }));
}
