// O que o banco já tem ligado (convites e link para o profissional), o plano e o uso da IA. Quem responde é a função recursos()
// (supabase/sql/planos.sql): sem ela, ou sem sessão, nada disso aparece no app.
import { create } from 'zustand';
import type { AreaAcomp, ModuleId } from '../db/types';
import { PLANOS_VALIDOS, type Ciclo, type Plano, type PlanoPago } from '../domain/planos';
import { supabase, useSync } from './sync';

export type { Plano };
export interface Recursos {
  links: boolean; convites: boolean; plano?: Plano;
  /** Usos de IA por mês; ausente = sem teto. */ teto?: number; usos?: number;
  /** Dia de IA livre valendo hoje (troféu raro). */ livre?: boolean;
  /** Sem IA no plano: áreas em que ainda dá para ler e passar o plano do profissional. */ cortesia?: AreaAcomp[];
  /** Só no grátis: as áreas escolhidas e se a troca do mês já foi usada. */ areas?: ModuleId[]; trocou?: boolean;
  /** A venda está aberta; a assinatura está em dia; já houve assinatura (mostra recibos e cartão, mesmo em atraso). */ venda?: boolean; paga?: boolean; gerencia?: boolean;
  /** Entrou por convite: até quando o período completo vale e se ainda há desconto na primeira assinatura. */ conviteAte?: string; desconto?: boolean;
}
const NADA: Recursos = { links: false, convites: false, plano: undefined, teto: undefined, usos: undefined, areas: undefined, trocou: undefined, venda: undefined, paga: undefined, gerencia: undefined, livre: undefined, cortesia: undefined, conviteAte: undefined, desconto: undefined };
const ler = (d: any): Recursos => ({
  links: !!d?.links, convites: !!d?.convites, plano: PLANOS_VALIDOS.includes(d?.plano) ? d.plano : undefined,
  teto: typeof d?.teto === 'number' ? d.teto : undefined, usos: Number(d?.usos) || 0, areas: Array.isArray(d?.areas) ? d.areas : undefined,
  trocou: !!d?.trocou, livre: !!d?.livre, cortesia: Array.isArray(d?.cortesia) ? d.cortesia : undefined, venda: !!d?.venda, paga: !!d?.paga, gerencia: !!d?.gerencia,
  conviteAte: typeof (d?.convite_ate ?? d?.conviteAte) === 'string' ? d.convite_ate ?? d.conviteAte : undefined, desconto: !!d?.desconto
});
const CHAVE = 'ritual:recursos';
const teste = () => (typeof window !== 'undefined' ? (window as any).__RITUAL_TEST_RECURSOS as Recursos | undefined : undefined);
function guardado(uid?: string): Recursos {
  try { const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null'); return uid && g?.uid === uid ? ler(g) : NADA; } catch { return NADA; }
}
export const useRecursos = create<Recursos>(() => ({ ...NADA, ...teste() }));

let pedido = '';
async function carregar(uid?: string) {
  if (teste()) return;
  if (!uid || !supabase) { pedido = ''; useRecursos.setState(NADA); return; }
  if (pedido === uid) return;
  pedido = uid;
  useRecursos.setState(guardado(uid)); // abre sem rede com o que já se sabia
  await perguntar(uid);
}
async function perguntar(uid: string) {
  if (!supabase) return;
  const { data, error } = await supabase.rpc('recursos');
  if (pedido !== uid) return;
  if (error || !data) { pedido = ''; return; } // tenta de novo na próxima mudança da sessão
  const r = ler(data);
  useRecursos.setState(r);
  try { localStorage.setItem(CHAVE, JSON.stringify({ uid, ...r })); } catch { /* */ }
}
useSync.subscribe((s) => { setTimeout(() => void carregar(s.session?.user.id), 0); });

/** Lê de novo: ao abrir Planos, ao voltar do pagamento e depois de escolher áreas. */
export async function atualizarRecursos() {
  const uid = useSync.getState().session?.user.id;
  if (teste() || !uid) return;
  pedido = uid;
  await perguntar(uid);
}

const erroDe = (e: any) => new Error(e?.code === 'P0001' ? e.message : 'Não consegui agora. Tente de novo.');
export async function escolherAreas(areas: ModuleId[]) {
  if (teste()) {
    const antes = useRecursos.getState(), sai = (antes.areas ?? []).some((a) => !areas.includes(a));
    if (sai && antes.trocou) throw new Error('Você já trocou uma área neste mês. A próxima troca abre no dia 1º.');
    useRecursos.setState({ areas, trocou: antes.trocou || sai }); return;
  }
  if (!supabase || !navigator.onLine) throw new Error('Sem conexão agora.');
  const { error } = await supabase.rpc('escolher_areas', { p_areas: areas });
  if (error) throw erroDe(error);
  useRecursos.setState({ areas });
  await atualizarRecursos();
}

/** O plano do profissional já está no app: a cortesia desta área se encerra. Sem rede, o limite de tentativas do servidor continua valendo. */
export async function fecharCortesia(area: AreaAcomp) {
  useRecursos.setState((r) => ({ cortesia: r.cortesia?.filter((a) => a !== area) }));
  if (teste() || !supabase) return;
  const { error } = await supabase.rpc('cortesia_fechar', { p_area: area });
  if (error) console.error(error);
}

/** Endereço da página da Stripe, para assinar ou para trocar, cancelar e ver recibos. */
export async function paginaDePagamento(action: 'assinar' | 'gerenciar', plano?: PlanoPago, ciclo: Ciclo = 'mensal', centavos?: number): Promise<string> {
  const f = (window as any).__RITUAL_TEST_PAGAR as undefined | ((a: string, p?: string, c?: string) => string);
  if (f) return f(action, plano, ciclo);
  if (!supabase || !navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.functions.invoke('ritual-pagar', { body: { action, plano, ciclo, centavos } });
  if (error) { const b = await (error as any).context?.json?.().catch(() => null); throw new Error(b?.error ?? 'Não consegui abrir o pagamento. Tente de novo.'); }
  if (!/^https:\/\/[a-z]+\.stripe\.com\//.test(String(data?.url))) throw new Error('Não consegui abrir o pagamento. Tente de novo.');
  return data.url;
}

/** Cancela a assinatura. Nos 7 dias volta o valor (em centavos); depois, o plano vale até `ate`. */
export async function cancelarAssinatura(): Promise<{ reembolso: number; pendente?: number; ate?: string }> {
  const f = (window as any).__RITUAL_TEST_CANCELAR as undefined | (() => { reembolso: number; pendente?: number; ate?: string });
  if (f) return f();
  if (!supabase || !navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.functions.invoke('ritual-pagar', { body: { action: 'cancelar' } });
  if (error) { const b = await (error as any).context?.json?.().catch(() => null); throw new Error(b?.error ?? 'Não consegui cancelar agora. Tente de novo.'); }
  if (!data?.ok) throw new Error('Não consegui cancelar agora. Tente de novo.');
  await atualizarRecursos();
  return { reembolso: Number(data.reembolso) || 0, pendente: Number(data.pendente) || 0, ate: data.ate };
}
