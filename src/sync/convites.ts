// Convites: só quem administra. As regras ficam no banco (supabase/sql/convites.sql); aqui é só a chamada.
import { supabase } from './sync';

export interface Convite { email: string; criado_em: string; entrou: boolean }
const fake = () => (window as any).__RITUAL_TEST_CONVITES as undefined | ((fn: string, args?: any) => any);

async function rpc(fn: 'convites_listar' | 'convidar' | 'desconvidar' | 'pedidos_listar' | 'pedido_apagar', args?: { p_email: string }): Promise<any> {
  const f = fake();
  if (f) { const r = await f(fn, args); if (r?.error) throw new Error(r.error); return r; }
  if (!supabase || !navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.rpc(fn, args);
  // P0001 é a mensagem escrita por nós no banco; o resto é erro técnico.
  if (error) throw new Error(error.code === 'P0001' ? error.message : 'Não consegui agora. Tente de novo.');
  return data;
}
export const listarConvites = async (): Promise<Convite[]> => (await rpc('convites_listar')) ?? [];
export const convidar = (email: string) => rpc('convidar', { p_email: email });
export const desconvidar = (email: string) => rpc('desconvidar', { p_email: email });
/** Pedidos feitos no site (supabase/sql/pedidos.sql), do mais antigo ao mais novo: é a ordem da fila. */
export interface Pedido { email: string; areas: string[]; indicado_por?: string | null; pedido_em: string; convidado: boolean }
export const listarPedidos = async (): Promise<Pedido[]> => (await rpc('pedidos_listar')) ?? [];
export const apagarPedido = (email: string) => rpc('pedido_apagar', { p_email: email });
export const textoDoConvite = (email: string) =>
  `Te convidei para usar a Rittu. Abra ${location.href.split('#')[0].split('?')[0]} e toque em entrar com Google usando o e-mail ${email}. Dá para instalar pelo próprio navegador. Você tem 14 dias com tudo liberado e depois segue grátis, com 2 áreas à sua escolha.`;
