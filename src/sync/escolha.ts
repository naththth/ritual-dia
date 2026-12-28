// Plano escolhido no site (página de contratação). O login no Google sai do app e volta, então a escolha espera no aparelho até a tela Planos abrir.
import type { Ciclo, PlanoPago } from '../domain/planos';

const CHAVE = 'rittu:assinar', VALE = 24 * 3600_000;
export interface Escolha { plano: PlanoPago; ciclo: Ciclo }
export function lerEscolha(busca: string): Escolha | undefined {
  const q = new URLSearchParams(busca), plano = q.get('plano') as PlanoPago;
  if (!['completo', 'ia', 'ia_mais', 'ilimitado'].includes(plano)) return undefined;
  return { plano, ciclo: q.get('ciclo') === 'anual' ? 'anual' : 'mensal' };
}
/** Ao abrir: guarda a escolha e a tira do endereço, para recarregar não repetir. */
export function guardarEscolha() {
  const e = lerEscolha(window.location.search);
  if (!e) return;
  try { localStorage.setItem(CHAVE, JSON.stringify({ ...e, em: Date.now() })); } catch { /* sem armazenamento: a pessoa escolhe de novo em Planos */ }
  const q = new URLSearchParams(window.location.search); q.delete('plano'); q.delete('ciclo');
  window.history.replaceState(window.history.state, '', window.location.pathname + (q.size ? `?${q}` : '') + window.location.hash);
}
/** Entrega a escolha uma vez só. */
export function pegarEscolha(): Escolha | undefined {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null'); localStorage.removeItem(CHAVE);
    return g && Date.now() - g.em < VALE ? lerEscolha(`?plano=${g.plano}&ciclo=${g.ciclo}`) : undefined;
  } catch { return undefined; }
}
