// Os quatro planos, como a pessoa vê. Quem decide e confere é o banco (supabase/sql/planos.sql); a cobrança, a função ritual-pagar.
import type { ModuleId } from '../db/types';

export type PlanoPago = 'completo' | 'ia' | 'ia_mais';
/** dona: administra; convite: IA liberada; gratis: 2 áreas e hábitos, sem IA. Sem resposta do banco, quem decide é o servidor. */
export type Plano = 'dona' | 'convite' | 'gratis' | PlanoPago;
export const PLANOS_VALIDOS: Plano[] = ['dona', 'convite', 'gratis', 'completo', 'ia', 'ia_mais'];

export const MAX_AREAS = 2;
/** Fora da conta das 2 áreas: hábitos e metas vêm sempre; a Pauta é escrita pela IA e só existe nos planos com IA. */
export const SEMPRE: ModuleId = 'habitos';
export const SO_COM_IA: ModuleId = 'pauta';

/** Nos planos com IA, o mês em exemplos: quem não conhece IA não sabe medir "usos". Cada pedido é 1 uso; a conta das
 *  quantidades abaixo (mais o que o app faz sozinho) precisa caber no teto do plano, que está em ritual.teto_mes. */
export interface ItemDoCatalogo { id: 'gratis' | PlanoPago; nome: string; preco: string; tem: string[]; mes?: string[]; conta?: string }

export const CATALOGO: ItemDoCatalogo[] = [
  { id: 'gratis', nome: 'Grátis', preco: 'R$ 0', tem: ['2 áreas à sua escolha', 'Hábitos e metas sempre incluídos', 'Troca de 1 área por mês'] },
  { id: 'completo', nome: 'Completo', preco: 'R$ 19,90', tem: ['Todas as 9 áreas de registro', 'Ligue e desligue quando quiser', 'Sem IA'] },
  { id: 'ia', nome: 'IA', preco: 'R$ 49,90', tem: ['Tudo do Completo', 'Sua IA, as especialistas e a Pauta'],
    mes: ['Receber as notícias do dia, todos os dias', 'Fotografar 2 refeições por dia e ter a conta feita', 'Mandar 2 mensagens por dia à sua IA ou às especialistas', 'Ter 3 treinos por semana comentados', 'Montar e ajustar planos de treino, dieta e pele'],
    conta: 'São 200 usos por mês, e cada foto, mensagem ou leitura conta um. Os exemplos acima, juntos, gastam perto de 180.' },
  { id: 'ia_mais', nome: 'IA Mais', preco: 'R$ 79,90', tem: ['Tudo do plano IA, com o dobro de folga'],
    mes: ['Receber as notícias do dia, todos os dias', 'Fotografar até 4 refeições por dia', 'Mandar 5 mensagens por dia', 'Ter um treino comentado todo dia', 'Refazer os planos sempre que a rotina mudar'],
    conta: 'São 400 usos por mês. Os exemplos acima, juntos, gastam perto de 360.' }
];
export const semIANoPlano = (p?: Plano) => p === 'gratis' || p === 'completo';

/** O que o plano deixa ver, entre as áreas que a pessoa ligou. Só esconde: a escolha dela e os registros ficam como estão.
 *  No grátis sem escolha feita (acabou de entrar ou deixou de assinar), valem as 2 primeiras que ela já usava. */
export function areasDoPlano(ligadas: ModuleId[], plano: Plano | undefined, areas?: ModuleId[]): ModuleId[] {
  if (!semIANoPlano(plano)) return ligadas;
  const cabem = ligadas.filter((m) => m !== SO_COM_IA);
  if (plano === 'completo') return cabem;
  // Escolhida no grátis vale mesmo que estivesse desligada em Personalizar, que aqui dá lugar a esta escolha.
  const livres = areas?.length ? areas : cabem.filter((m) => m !== SEMPRE).slice(0, MAX_AREAS);
  return [...livres, SEMPRE];
}
