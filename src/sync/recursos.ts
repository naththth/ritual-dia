// O que o banco já tem ligado (convites e link para o profissional). Quem responde é a função recursos() de supabase/sql/liberar.sql:
// sem ela, ou sem sessão, nada disso aparece no app.
import { create } from 'zustand';
import { supabase, useSync } from './sync';

/** dona: administra; convite: IA liberada; assinante: paga; gratis: o app sem IA. Sem resposta do banco, quem decide é o servidor. */
export type Plano = 'dona' | 'convite' | 'assinante' | 'gratis';
export interface Recursos { links: boolean; convites: boolean; plano?: Plano }
const NADA: Recursos = { links: false, convites: false, plano: undefined };
const PLANOS = ['dona', 'convite', 'assinante', 'gratis'];
const ler = (d: any): Recursos => ({ links: !!d?.links, convites: !!d?.convites, plano: PLANOS.includes(d?.plano) ? d.plano : undefined });
const CHAVE = 'ritual:recursos';
const teste = () => (typeof window !== 'undefined' ? (window as any).__RITUAL_TEST_RECURSOS as Recursos | undefined : undefined);
function guardado(uid?: string): Recursos {
  try { const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null'); return uid && g?.uid === uid ? ler(g) : NADA; } catch { return NADA; }
}
export const useRecursos = create<Recursos>(() => teste() ?? NADA);

let pedido = '';
async function carregar(uid?: string) {
  if (teste()) return;
  if (!uid || !supabase) { pedido = ''; useRecursos.setState(NADA); return; }
  if (pedido === uid) return;
  pedido = uid;
  useRecursos.setState(guardado(uid)); // abre sem rede com o que já se sabia
  const { data, error } = await supabase.rpc('recursos');
  if (pedido !== uid) return;
  if (error || !data) { pedido = ''; return; } // tenta de novo na próxima mudança da sessão
  const r = ler(data);
  useRecursos.setState(r);
  try { localStorage.setItem(CHAVE, JSON.stringify({ uid, ...r })); } catch { /* */ }
}
useSync.subscribe((s) => { setTimeout(() => void carregar(s.session?.user.id), 0); });
