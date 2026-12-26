// Os quatro planos, como a pessoa vê. Quem decide e confere é o banco (supabase/sql/planos.sql); a cobrança, a função ritual-pagar.
import type { ModuleId } from '../db/types';

export type PlanoPago = 'completo' | 'ia' | 'ia_mais' | 'ilimitado';
/** dona: administra; convite: IA liberada; gratis: 2 áreas e hábitos, sem IA. Sem resposta do banco, quem decide é o servidor. */
export type Plano = 'dona' | 'convite' | 'gratis' | PlanoPago;
export const PLANOS_VALIDOS: Plano[] = ['dona', 'convite', 'gratis', 'completo', 'ia', 'ia_mais', 'ilimitado'];

export const MAX_AREAS = 2;
/** Fora da conta das 2 áreas: hábitos e metas vêm sempre; a Pauta é escrita pela IA e só existe nos planos com IA. */
export const SEMPRE: ModuleId = 'habitos';
export const SO_COM_IA: ModuleId = 'pauta';

/** Cada card diz o máximo que o plano inclui no mês, sem falar em "usos": quem não conhece IA não sabe medir.
 *  Por trás, cada pedido à IA conta 1 e o teto está em ritual.teto_mes; as quantidades de cada card (mais o que o app
 *  faz sozinho) precisam caber nele. */
export interface ItemDoCatalogo { id: 'gratis' | PlanoPago; nome: string; preco: string; tem: string[]; nota?: string }

const DIVIDE = 'Outras respostas da IA, como as dos rituais, saem destas mesmas quantidades.';

export const CATALOGO: ItemDoCatalogo[] = [
  { id: 'gratis', nome: 'Grátis', preco: 'R$ 0', tem: ['2 áreas à sua escolha', 'Hábitos e metas sempre incluídos', 'Troca de 1 área por mês'] },
  { id: 'completo', nome: 'Completo', preco: 'R$ 39,90', tem: ['Todas as 9 áreas de registro', 'Liberdade para ligar e desligar áreas', 'Sem recursos de IA'] },
  { id: 'ia', nome: 'IA', preco: 'R$ 69,90', tem: ['Todas as 9 áreas de registro', 'Notícias selecionadas uma vez por semana, na segunda', 'Até 60 fotos de refeição analisadas por mês', 'Até 60 mensagens por mês à sua IA e às especialistas', 'Até 12 treinos comentados por mês', 'Até 10 criações ou ajustes de planos por mês'], nota: DIVIDE },
  { id: 'ia_mais', nome: 'IA Mais', preco: 'R$ 109,90', tem: ['Todas as 9 áreas de registro', 'Notícias selecionadas três vezes por semana: segunda, quarta e sexta', 'Até 120 fotos de refeição analisadas por mês', 'Até 150 mensagens por mês à sua IA e às especialistas', 'Até 30 treinos comentados por mês', 'Até 20 criações ou ajustes de planos por mês'], nota: DIVIDE },
  { id: 'ilimitado', nome: 'Ilimitado', preco: 'R$ 199,90', tem: ['Todas as 9 áreas de registro', 'Notícias selecionadas, todos os dias', 'Fotos de refeição sem limite', 'Mensagens sem limite à sua IA e às especialistas', 'Treinos comentados sem limite', 'Criação e ajuste de planos sem limite'], nota: 'Para uso pessoal, com proteção contra uso automatizado.' }
];
/** Em que dias a Pauta sai em cada plano pago com IA, em palavras. Quem aplica o limite é a função ritual-news. */
export const PAUTA_NO_PLANO: Partial<Record<Plano, string>> = { ia: 'às segundas', ia_mais: 'às segundas, quartas e sextas' };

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
