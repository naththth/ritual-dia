// Os planos, como a pessoa vê. Nomes escolhidos por ela em 28/12/2026 (antes: Grátis, Completo, IA, IA Mais, Ilimitado); os ids não mudam. Quem decide e confere é o banco (supabase/sql/planos.sql); a cobrança, a função ritual-pagar.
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
/** 'preco' é o do plano mensal. O anual é cobrado de uma vez, com desconto até FIM_DO_ANUAL. */
export interface ItemDoCatalogo { id: 'gratis' | PlanoPago; nome: string; preco: string; tem: string[]; nota?: string }

const CORTESIA = 'Cortesia da IA, uma vez por área: traz o plano do seu profissional ou monta seu treino e sua dieta';
const DIVIDE = 'Outras respostas da IA, como as da Rittu da manhã e da noite, saem destas mesmas quantidades.';

export const CATALOGO: ItemDoCatalogo[] = [
  { id: 'gratis', nome: 'Começo', preco: 'R$ 0', tem: ['2 áreas à sua escolha', 'Hábitos e metas sempre incluídos', 'Troca de 1 área por mês', CORTESIA] },
  { id: 'completo', nome: 'Rotina', preco: 'R$ 49,90', tem: ['Todas as 9 áreas de registro', 'Liberdade para ligar e desligar áreas', 'Metas de calorias calculadas pelo seu perfil', CORTESIA, 'Sem outros recursos de IA'] },
  { id: 'ia', nome: 'Ritmo', preco: 'R$ 79,90', tem: ['Todas as 9 áreas de registro', 'Notícias selecionadas, todos os dias', 'Até 60 fotos de refeição analisadas por mês', 'Até 60 mensagens por mês à sua IA e às especialistas', 'Até 12 treinos comentados por mês', 'Até 10 criações ou ajustes de planos por mês'], nota: DIVIDE },
  { id: 'ia_mais', nome: 'Rito', preco: 'R$ 119,90', tem: ['Todas as 9 áreas de registro', 'Notícias todos os dias, com análise mais aprofundada', 'Até 120 fotos de refeição analisadas por mês', 'Até 150 mensagens por mês à sua IA e às especialistas', 'Até 30 treinos comentados por mês', 'Até 20 criações ou ajustes de planos por mês'], nota: DIVIDE },
  { id: 'ilimitado', nome: 'Rito Livre', preco: 'R$ 209,90', tem: ['Todas as 9 áreas de registro', 'Notícias todos os dias, com análise mais aprofundada', 'Fotos de refeição sem limite', 'Mensagens sem limite à sua IA e às especialistas', 'Treinos comentados sem limite', 'Criação e ajuste de planos sem limite'], nota: 'Para uso pessoal, com proteção contra uso automatizado.' }
];
/** Quem entrou por convite: 14 dias com tudo e, na primeira assinatura, mensal ou anual, desconto de 20%: nos 3 primeiros meses, no mensal, ou no primeiro ano inteiro, no anual (regras em planos.sql e ritual-pagar). */
export const DESCONTO = { porcento: 20, meses: 3 };
const centavos = (preco: string) => Number(preco.replace(/[^\d]/g, ''));
export const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}`;
export const comDesconto = (preco: string) => reais(Math.round(centavos(preco) * (100 - DESCONTO.porcento) / 100));
export type Ciclo = 'mensal' | 'anual';
/** 10% a menos no anual até 14/03/2027, inclusive, quando acabam os 14 dias do último lote de convites (decisão dela em 01/01/2027). Depois, o ano custa 12 mensalidades. Igual em ritual-pagar e site/conteudo.mjs. */
export const FIM_DO_ANUAL = Date.parse('2027-03-15T00:00:00-03:00');
export const descontoAnual = (agora = Date.now()) => (agora < FIM_DO_ANUAL ? 10 : 0);
/** O valor da cobrança que a tela mostra, sem o convite: vai junto no pedido, e a função recusa se não for mais esse. */
export const centavosDaCobranca = (preco: string, ciclo: 'mensal' | 'anual', agora = Date.now()) => centavos(ciclo === 'anual' ? precoAnual(preco, agora).ano : preco);
/** O ano inteiro, cobrado de uma vez, e quanto isso dá por mês. */
export const precoAnual = (preco: string, agora = Date.now()) => { const c = Math.round(centavos(preco) * 12 * (100 - descontoAnual(agora)) / 100); return { ano: reais(c), mes: reais(Math.round(c / 12)) }; };
/** O primeiro ano de quem veio por convite: 20% sobre o ano inteiro, somados ao desconto que o anual tiver. */
export const anualComConvite = (preco: string, agora = Date.now()) => reais(Math.round(centavos(precoAnual(preco, agora).ano) * (100 - DESCONTO.porcento) / 100));
/** Quanto o ano sai a menos do que 12 mensalidades. */
export const economiaAnual = (preco: string, agora = Date.now()) => reais(centavos(preco) * 12 - centavos(precoAnual(preco, agora).ano));
/** Dias que faltam do período completo, contando o de hoje; 0 = acabou. */
export const diasDoConvite = (ate?: string, agora = Date.now()) => (ate ? Math.max(0, Math.ceil((Date.parse(ate) - agora) / 86_400_000)) : 0);

/** Avisos calculados por regra citam as especialistas da IA. No plano sem IA, a mesma orientação sai sem elas. */
const SEM_ELAS: [RegExp, string][] = [
  [/a treinadora sugere trocar/g, 'vale trocar'], [/a treinadora pode deixar a sessão mais leve/g, 'deixe a sessão mais leve'], [/Peça à treinadora para trocar/g, 'Vale trocar'],
  [/a nutricionista segura o déficit hoje/g, 'hoje não é dia de déficit'], [/conversar com a nutricionista/g, 'conversar com um nutricionista'],
  [/^Falar com a treinadora$/, 'Ver o treino'], [/^Falar com a nutricionista$/, 'Ver a dieta']
];
export const semEspecialista = (t: string) => SEM_ELAS.reduce((x, [de, para]) => x.replace(de, para), t);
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

/** Como a pessoa vê o plano dela. Convite e dona não são planos à venda, mas ela precisa saber em qual está. */
export function nomeDoPlano(p?: Plano, conviteAte?: string): string {
  if (p === 'dona') return 'Administração';
  if (p === 'convite') return conviteAte ? 'Convite - completo' : 'Convite';
  return CATALOGO.find((c) => c.id === p)?.nome ?? '';
}
/** Frase curta do plano atual, para o Hoje e os Ajustes: no convite, quanto falta e o que vem depois. */
export function resumoDoPlano(p?: Plano, conviteAte?: string, agora = Date.now()): string {
  if (!p) return '';
  if (p === 'convite' && conviteAte) {
    const n = diasDoConvite(conviteAte, agora);
    return `${n <= 1 ? 'Último dia' : `Faltam ${n} dias`} com tudo liberado. Depois, o Começo (grátis).`;
  }
  if (p === 'dona') return 'Tudo liberado, sem cobrança.';
  if (p === 'gratis') return '2 áreas à sua escolha, mais hábitos e metas.';
  if (p === 'completo') return 'Todas as 9 áreas de registro.';
  return 'Todas as áreas, com IA.';
}
