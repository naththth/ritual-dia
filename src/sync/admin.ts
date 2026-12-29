// Chamadas da tela de admin. Quem confere se é a conta que administra é o servidor, em toda chamada (admin.sql e ritual-admin).
import type { Painel } from '../domain/admin';
import { supabase } from './sync';

const fake = () => (window as any).__RITUAL_TEST_ADMIN as undefined | ((fn: string, args?: any) => any);
async function rpc(fn: 'admin_painel' | 'admin_modelo' | 'admin_email_estado' | 'admin_novidade' | 'admin_novidades', args?: Record<string, unknown>): Promise<any> {
  const f = fake();
  if (f) { const r = await f(fn, args); if (r?.error) throw new Error(r.error); return r; }
  if (!supabase || !navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.code === 'P0001' ? error.message : 'Não consegui agora. Tente de novo.');
  return data;
}
async function funcao(body: Record<string, unknown>): Promise<any> {
  const f = fake();
  if (f) { const r = await f(String(body.action), body); if (r?.error) throw new Error(r.error); return r; }
  if (!supabase || !navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.functions.invoke('ritual-admin', { body });
  if (error) { const b = await (error as any).context?.json?.().catch(() => null); throw new Error(b?.error ?? 'Não consegui agora. Tente de novo.'); }
  return data;
}
export interface Ligacoes { correio: boolean; ligada: boolean; teste?: boolean; falhou?: boolean }
export const lerPainel = (): Promise<Painel> => rpc('admin_painel');
export const relerStripe = (): Promise<Ligacoes> => funcao({ action: 'stripe' });
export const guardarModelo = (tipo: string, assunto: string, corpo: string, aprovar: boolean) => rpc('admin_modelo', { p_tipo: tipo, p_assunto: assunto, p_corpo: corpo, p_aprovar: aprovar });
export const mudarEmail = (id: number, estado: 'dispensado' | 'pendente') => rpc('admin_email_estado', { p_id: id, p_estado: estado });
export const enviarEmails = (ids: number[]): Promise<{ enviados: number; falhas: string[] }> => funcao({ action: 'enviar', ids });
export const testarEmail = (tipo: string) => funcao({ action: 'teste', tipo });
export const criarNovidade = (): Promise<number> => rpc('admin_novidade');
export const receberNovidades = (user: string, recebe: boolean) => rpc('admin_novidades', { p_user: user, p_recebe: recebe });
