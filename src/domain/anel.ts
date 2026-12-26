// O anel do dia: um pedaço por área que pede registro hoje. Ele se completa conforme a pessoa registra.
// Só entra o que faz sentido no dia: sem treino planejado, o treino não cobra; sem tarefa escolhida, tarefas também não.
import type { ModuleId } from '../db/types';

export interface Pedaco { id: string; cor: string; cheio: number; nome: string }

/** Cores de cada área, pelos tokens da paleta: fundo claro, tinta escura e o tom forte do anel. */
export const AREA_COR: Record<ModuleId, { fundo: string; tinta: string; forte: string }> = {
  treino: { fundo: 'var(--blue)', tinta: 'var(--blue-ink)', forte: 'var(--blue-2)' },
  dieta: { fundo: 'var(--honey)', tinta: 'var(--honey-ink)', forte: 'var(--honey-2)' },
  pele: { fundo: 'var(--rose)', tinta: 'var(--rose-ink)', forte: 'var(--rose-2)' },
  mente: { fundo: 'var(--lilac)', tinta: 'var(--lilac-ink)', forte: 'color-mix(in srgb, var(--lilac-ink) 52%, var(--lilac))' },
  habitos: { fundo: 'var(--olive)', tinta: 'var(--olive-ink)', forte: 'var(--olive-2)' },
  tarefas: { fundo: 'var(--peach)', tinta: 'var(--peach-ink)', forte: 'var(--peach-2)' },
  pauta: { fundo: 'var(--blue-soft-2)', tinta: 'var(--blue-ink)', forte: 'var(--blue-ink)' },
  carreira: { fundo: 'color-mix(in srgb, var(--rose) 45%, var(--card))', tinta: 'var(--rose-ink)', forte: 'color-mix(in srgb, var(--rose-ink) 72%, var(--rose-2))' },
  leitura: { fundo: 'var(--honey-soft)', tinta: 'var(--honey-ink)', forte: 'var(--wine-2)' },
  ciclo: { fundo: 'var(--rose)', tinta: 'var(--rose-ink)', forte: 'var(--rose-ink)' }
};

export interface DadosDoDia {
  treino: { planejado: boolean; feito: boolean };
  comeu: boolean; agua: boolean;
  peleAm: boolean; pelePm: boolean;
  humor: boolean;
  habitos: { tem: boolean; marcou: boolean };
  tarefas: { escolhidas: number; feitas: number };
  pauta: { pronta: boolean; leu: boolean };
  leitura: { lendo: boolean; leu: boolean };
}

export function pedacosDoDia(on: Set<ModuleId>, d: DadosDoDia): Pedaco[] {
  const out: Pedaco[] = [];
  const por = (id: ModuleId, nome: string, cheio: number) => { if (on.has(id)) out.push({ id, nome, cor: AREA_COR[id].forte, cheio: Math.min(1, Math.max(0, cheio)) }); };
  if (d.treino.planejado || d.treino.feito) por('treino', 'Treino', d.treino.feito ? 1 : 0);
  por('dieta', 'Dieta', (d.comeu ? 0.5 : 0) + (d.agua ? 0.5 : 0));
  por('pele', 'Cuidados', (d.peleAm ? 0.5 : 0) + (d.pelePm ? 0.5 : 0));
  por('mente', 'Mente', d.humor ? 1 : 0);
  if (d.habitos.tem) por('habitos', 'Hábitos', d.habitos.marcou ? 1 : 0);
  if (d.tarefas.escolhidas) por('tarefas', 'Tarefas', d.tarefas.feitas / d.tarefas.escolhidas);
  if (d.pauta.pronta) por('pauta', 'Pauta', d.pauta.leu ? 1 : 0);
  if (d.leitura.lendo) por('leitura', 'Leitura', d.leitura.leu ? 1 : 0);
  return out;
}
export const completos = (p: Pedaco[]) => p.filter((x) => x.cheio >= 0.999).length;
