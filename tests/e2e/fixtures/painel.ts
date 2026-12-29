// Painel de admin inventado: nenhuma pessoa real.
import type { Painel, Pessoa } from '../../../src/domain/admin';
import { addDays } from '../../../src/lib/dates';

export const HOJE = '2027-02-20', AGORA = '2027-02-20T15:00:00Z';
const em = (n: number) => `${addDays(HOJE, -n)}T13:00:00Z`;
export function pessoa(i: number, x: Partial<Pessoa> = {}): Pessoa {
  return { id: `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`, email: `pessoa${i}@exemplo.com`, nome: `Pessoa ${i}`, criada: em(40), visto: em(0), plano: 'gratis', convite_ate: null, plano_ate: null, cliente: null, entrou: true, semIA: false, avisos: true, novidades: true, ia_mes: 12, ia_teto: 200, erros: 0, assinatura: null, assinaturas: 0, emails: [], sexo: i % 2 ? 'F' : 'M', nascimento: 1980 + i, uf: 'PR', uso: [], marcos: [], ...x };
}
export const ass = (x: Record<string, unknown> = {}) => ({ ref: 'sub_x', status: 'active', plano: 'ia' as const, ciclo: 'mensal' as const, centavos: 7990, criada_em: em(25), renova_em: `${addDays(HOJE, 5)}T13:00:00Z`, cancela_no_fim: false, cancelada_em: null, encerrada_em: null, fatura_centavos: 0, tentativas: 1, proxima_tentativa: null, teste: true, ...x });
/** Uso de `n` dias seguidos a partir de `de` dias atrás. */
export const uso = (de: number, n: number, areas: string[]): [string, string, number][] => Array.from({ length: n }, (_, k) => areas.map((a): [string, string, number] => [addDays(HOJE, -de + k), a, 2])).flat();
export function painel(x: Partial<Painel> = {}): Painel {
  const ps = [
    ...[1, 2, 3, 4, 5].map((i) => pessoa(i, { plano: 'ia', cliente: `cus_${i}`, assinaturas: 1, assinatura: ass({ ref: `sub_${i}` }), uso: uso(40, 41, ['hoje', 'treino', 'dieta', 'cuidado']) })),
    ...[6, 7, 8, 9, 10].map((i) => pessoa(i, { cliente: `cus_${i}`, assinaturas: 1, visto: em(12), assinatura: ass({ ref: `sub_${i}`, status: 'canceled', cancelada_em: em(12), encerrada_em: em(12) }), uso: [...uso(40, 2, ['hoje', 'treino']), ...uso(14, 2, ['tarefas'])], marcos: [{ marco: 'motivo', detalhe: i === 6 ? 'preco' : 'pouco_uso', em: em(12) }, { marco: 'cancelou', detalhe: '', em: em(12) }] })),
    pessoa(11, { nome: 'Pessoa de Nome Bastante Comprido da Silva', email: 'um.endereco.de.email.bem.comprido.mesmo@empresa-exemplo.com.br', plano: 'ia', cliente: 'cus_11', assinaturas: 1, assinatura: ass({ status: 'past_due', fatura_centavos: 7990, tentativas: 2, proxima_tentativa: em(-2) }) }),
    pessoa(12, { plano: 'convite', convite_ate: `${addDays(HOJE, 2)}T13:00:00Z`, criada: em(12) }),
    pessoa(13, { nome: null, entrou: false, visto: em(3), criada: em(3), marcos: [{ marco: 'entrada', detalhe: 'corpo', em: em(3) }], sexo: null, nascimento: null, uf: null })
  ];
  const texto = 'Olá, Pessoa 12!\n\nSeus 14 dias com tudo liberado terminam em 22/02/2027.\n\nNathalie\nRittu';
  return { agora: AGORA, hoje: HOJE, medicao: true, aberto: false, venda: false, pessoas: ps,
    erros: [{ origem: 'tela treino', texto: "Cannot read properties of undefined (reading 'umNomeDePropriedadeMuitoComprido')", vezes: 3, pessoas: 2, ultimo: em(1) }], saude: { ok: false, agendador: true, funcoes: true, backup: false, app: true },
    ia: [{ modelo: 'claude-haiku-5-5', n: 210, entrada: 1, saida: 1 }, { modelo: 'claude-sonnet-5-5', n: 34, entrada: 1, saida: 1 }], convites: 14, fila: 3, cupons: 1,
    modelos: [{ tipo: 'fim_teste', nome: 'Fim do teste chegando', quando: 'Três dias antes de o período completo acabar', assunto: 'Seu período completo vai até {data}', corpo: 'Olá, {nome}!\n\nSeus 14 dias terminam em {data}.', novidade: false, aprovado_em: null }, { tipo: 'pagamento_recusado', nome: 'Pagamento recusado', quando: 'Quando a Stripe não consegue cobrar o cartão', assunto: 'Não conseguimos renovar o seu plano', corpo: 'Olá, {nome}!\n\nO cartão foi recusado.', novidade: false, aprovado_em: em(5) }],
    emails: [{ id: 1, para: 'pessoa12@exemplo.com', tipo: 'fim_teste', estado: 'pendente', assunto: 'Seu período completo vai até 22/02/2027', corpo: texto, criado_em: em(0), mudou_em: em(0) }, { id: 2, para: 'um.endereco.de.email.bem.comprido.mesmo@empresa-exemplo.com.br', tipo: 'pagamento_recusado', estado: 'pendente', assunto: 'Não conseguimos renovar o seu plano', corpo: texto, criado_em: em(0), mudou_em: em(0) }, { id: 3, para: 'pessoa1@exemplo.com', tipo: 'pagamento_recusado', estado: 'enviado', assunto: 'Não conseguimos renovar o seu plano', corpo: null, criado_em: em(4), mudou_em: em(4) }], ...x };
}
