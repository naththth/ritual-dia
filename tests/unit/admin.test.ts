import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { antesDeSair, areasPorGente, comparar, faixaDeIdade, motivos, ondeParou, porDia, receitaMensal, risco, saida, sinais, situacao, textoDoMarco } from '../../src/domain/admin';
import { areaDaRota, areaSemSaude } from '../../src/sync/uso';
import { AGORA, ass, HOJE, painel, pessoa, uso } from '../e2e/fixtures/painel';

describe('admin: contas', () => {
  const p = painel();
  it('situação de cada pessoa e receita por mês', () => {
    expect(p.pessoas.map(situacao)).toEqual([...Array(5).fill('pagante'), ...Array(5).fill('saiu'), 'atraso', 'teste', 'entrada']);
    expect(situacao(pessoa(1, { assinatura: ass({ cancela_no_fim: true }) }))).toBe('cancelando');
    expect(receitaMensal(p.pessoas)).toBe(5 * 7990); // atraso não conta como receita
    expect(receitaMensal([pessoa(1, { assinatura: ass({ ciclo: 'anual', centavos: 95880 }) })])).toBe(7990);
  });
  it('sinais de saída, explicados', () => {
    expect(sinais(p.pessoas[10], p)[0].texto).toBe('Pagamento recusado'); expect(risco(p.pessoas[10], p)).toBe('alto');
    expect(sinais(p.pessoas[11], p)[0].texto).toContain('Teste acaba em 2 dias');
    expect(sinais(pessoa(1, { visto: '2027-02-04T12:00:00Z' }), p)[0].texto).toBe('Sem abrir o app há 16 dias');
    expect(sinais(pessoa(1, { uso: uso(27, 10, ['treino']) }), p)[0].texto).toBe('Uso caiu de 10 para 0 dias em duas semanas');
    expect(sinais(pessoa(1, { uso: uso(27, 28, ['treino']) }), p)).toEqual([]);
    expect(sinais(p.pessoas[6], p)).toEqual([]); // quem já saiu não está em risco
  });
  it('quem saiu inclui quem viu o teste acabar e não assinou', () => {
    expect(saida(pessoa(1, { convite_ate: '2027-02-10T12:00:00Z' }), AGORA)).toBe('2027-02-10T12:00:00Z');
    expect(saida(pessoa(1), AGORA)).toBeUndefined(); expect(saida(p.pessoas[0], AGORA)).toBeUndefined();
  });
  it('compara grupos pela primeira semana e diz o tamanho de cada um', () => {
    const c = comparar(p.pessoas, p); expect([c.saiu, c.ficou]).toEqual([5, 5]);
    expect(c.linhas[0]).toMatchObject({ saiu: 2, ficou: 7 }); expect(c.linhas[1]).toMatchObject({ saiu: 1, ficou: 3 });
  });
  it('conta gente, não toques, e tira as telas de passagem', () => {
    expect(areasPorGente(p.pessoas, '2027-02-01', HOJE)).toEqual([['cuidado', 5], ['dieta', 5], ['tarefas', 5], ['treino', 5]]);
    expect(antesDeSair(p.pessoas, AGORA)).toEqual([['tarefas', 5]]);
    expect(motivos(p.pessoas)).toEqual([['Usei pouco', 4], ['O preço', 1]]); expect(ondeParou(p.pessoas)).toEqual([['Corpo e objetivo', 1]]);
    expect(porDia(p.pessoas, HOJE, 2).map(([, n]) => n)).toEqual([5, 5]);
    expect([faixaDeIdade(1990, HOJE), faixaDeIdade(null, HOJE), textoDoMarco({ marco: 'assinar', detalhe: 'ia', em: '' })]).toEqual(['35 a 44', 'Não informou', 'Foi para o pagamento: Ritmo']);
  });
});
describe('admin: privacidade', () => {
  it('cada rota vira uma área conhecida pelo banco, e as de saúde se juntam por pessoa', () => {
    const sql = readFileSync('supabase/sql/admin.sql', 'utf8'), lista = sql.match(/a = any \(array\[([^\]]+)\]/)![1];
    for (const r of [...readFileSync('src/App.tsx', 'utf8').matchAll(/path="(\/[^":*]*)/g)].map((m) => m[1].replace(/(.)\/$/, '$1'))) expect(lista, r).toContain(`'${areaSemSaude(areaDaRota(r))}'`);
    expect(['/ciclo', '/mente/checkin', '/peso', '/cuidados', '/ritual/am'].map((r) => areaSemSaude(areaDaRota(r)))).toEqual(Array(5).fill('cuidado')); expect(areaSemSaude('treino')).toBe('treino');
  });
  it('o painel não lê registro, conversa nem o que a IA sabe', () => {
    const sql = readFileSync('supabase/sql/admin.sql', 'utf8'), painelSql = sql.slice(sql.indexOf('function public.admin_painel'), sql.indexOf('function public.admin_modelo'));
    // De records, só o cadastro (settings).
    expect([...painelSql.matchAll(/from public\.records r where ([^)]*)/g)].map((m) => m[1].includes("kind = 'settings'"))).toEqual([true]);
    expect([...new Set([...painelSql.matchAll(/c\.data->>?'(\w+)'/g)].map((m) => m[1]))].sort()).toEqual(['onboarded', 'place', 'profile', 'semIA']);
    expect([...new Set([...painelSql.matchAll(/'profile'->>'(\w+)'/g)].map((m) => m[1]))].sort()).toEqual(['birthYear', 'sex']);
    expect(painelSql).not.toMatch(/iafato|chatstore|about|to_jsonb\(r\)/);
  });
  it('toda função aberta à conta confere quem administra', () => {
    const sql = readFileSync('supabase/sql/admin.sql', 'utf8');
    for (const f of ['admin_painel', 'admin_modelo', 'admin_email_estado', 'admin_novidade', 'admin_novidades']) { const c = sql.slice(sql.indexOf(`function public.${f}(`)); expect(c.slice(0, c.indexOf('raise exception')), f).toContain('if not ritual.dona()'); }
  });
});
