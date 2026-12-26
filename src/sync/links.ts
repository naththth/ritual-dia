// Links para o profissional: o servidor guarda um resumo congelado; o endereço completo só existe na hora de criar.
import { supabase, useSync } from './sync';
import { get, getMeta, setMeta, update } from '../db/db';
import { useRecursos } from './recursos';
import { comAcomp } from '../domain/modulos';
import type { Resumo } from '../domain/resumo';
import type { AreaAcomp } from '../db/types';

export interface LinkPro { id: string; area: AreaAcomp; para: string; criado_em: string; expira_em: string; cancelado: boolean; visto_em?: string | null; visitas: number; devolucao?: string | null; devolvido_por?: string | null; devolvido_em?: string | null; usado_em?: string | null }
const fake = () => (typeof window !== 'undefined' ? (window as any).__RITUAL_TEST_LINKS : undefined) as undefined | ((corpo: any) => any);
/** Só aparece quando o banco responde que já tem a tabela (supabase/sql/liberar.sql). */
export const useLinkLigado = () => useRecursos((r) => r.links) || !!fake();
export const linksDisponiveis = () => !!fake() || (useRecursos.getState().links && !!supabase && !!useSync.getState().session);

async function chamar<T>(corpo: Record<string, unknown>): Promise<T> {
  const f = fake();
  if (f) { const r = await f(corpo); if (r?.error) throw new Error(r.error); return r; }
  if (!supabase || !useSync.getState().session) throw new Error('Entre com Google para criar um link.');
  if (!navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.functions.invoke('ritual-link', { body: corpo });
  if (error) { const b = await (error as any).context?.json?.().catch(() => null); throw new Error(b?.error ?? 'Não consegui agora. Tente de novo.'); }
  return data as T;
}
export async function criarLink(area: AreaAcomp, resumo: Resumo, para: string, dias: 7 | 30) {
  const r = await chamar<{ chave: string }>({ acao: 'criar', area, resumo, para, dias });
  await setMeta('links:tem', true);
  return new URL(`profissional.html#${r.chave}`, location.href.split('#')[0]).href;
}
export const listarLinks = async () => (await chamar<{ links: LinkPro[] }>({ acao: 'listar' })).links;
export const cancelarLink = (id: string) => chamar({ acao: 'cancelar', id });

/** Plano devolvido vira o plano do profissional daquela área, no mesmo lugar de quem cola o texto. */
export async function usarDevolucao(l: LinkPro) {
  const s = await get<'settings'>('settings');
  if (!s || !l.devolucao) return;
  await update<'settings'>('settings', comAcomp(s, l.area, { modo: 'pro', plano: l.devolucao, at: Date.now() }));
  await chamar({ acao: 'usado', id: l.id });
}
/** Para o Hoje: só consulta quem já criou algum link, e no máximo a cada 20 minutos. */
let ultima: { em: number; l?: LinkPro } | undefined;
export async function devolucaoNova(forcar = false): Promise<LinkPro | undefined> {
  if (!linksDisponiveis() || !(await getMeta<boolean>('links:tem'))) return undefined;
  if (!forcar && ultima && Date.now() - ultima.em < 20 * 60_000) return ultima.l;
  const l = (await listarLinks()).find((x) => x.devolvido_em && !x.usado_em && !x.cancelado);
  ultima = { em: Date.now(), l };
  return l;
}
export const esquecerDevolucao = () => { ultima = undefined; };
