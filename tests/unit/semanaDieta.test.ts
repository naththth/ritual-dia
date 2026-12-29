import { describe, expect, it } from 'vitest';
import { completarSemana, juntarAjuste } from '../../src/domain/semana-dieta';

const refeicoes = [{ key: 'a' }, { key: 'b' }];
const A = { almoco: 'a' }, B = { almoco: 'b' };
const seis = { 1: A, 2: B, 3: A, 4: B, 5: A, 6: B };

describe('semana da dieta', () => {
  it('domingo que a IA pulou é preenchido, mantendo a alternância', () => {
    for (const week of [seis, { ...seis, 7: {} }, { ...seis, 7: { almoco: null } }, { ...seis, 7: { almoco: 'sumiu' } }]) {
      const { plano, copias } = completarSemana({ refeicoes, week } as any);
      expect(plano.week!['7']).toEqual(A);
      expect(copias).toEqual({ 7: 5 });
    }
  });
  it('fim de semana inteiro e segunda também', () => {
    expect(completarSemana({ refeicoes, week: { 1: A, 2: B, 3: A, 4: B, 5: A } } as any).copias).toEqual({ 6: 4, 7: 5 });
    expect(completarSemana({ refeicoes, week: { 2: B, 3: A, 4: B, 5: A, 6: B, 7: A } } as any).copias).toEqual({ 1: 6 });
  });
  it('dia livre a pedido continua livre, e semana sem nada não inventa', () => {
    expect(completarSemana({ refeicoes, week: seis, dias_livres: [7] } as any).copias).toEqual({});
    expect(completarSemana({ refeicoes, week: {} }).copias).toEqual({});
  });
  it('ajuste de um dia não apaga os outros nem as refeições que eles usam', () => {
    const r = juntarAjuste({ refeicoes, week: { ...seis, 7: A } } as any, { refeicoes: [{ key: 'c' }], week: { 7: { almoco: 'c' } } });
    expect(r.week).toEqual({ ...seis, 7: { almoco: 'c' } });
    expect(r.refeicoes!.map((m) => m.key).sort()).toEqual(['a', 'b', 'c']);
  });
  it('esvaziar um dia no ajuste vale, e preencher depois também', () => {
    const cheia = { refeicoes, week: { ...seis, 7: A } } as any;
    for (const alt of [{ week: { 7: {} } }, { dias_livres: [7] }]) {
      const r = juntarAjuste(cheia, alt);
      expect(completarSemana(r).plano.week!['7']).toEqual({});
      const volta = juntarAjuste(r, { week: { 7: B } });
      expect(volta.dias_livres).toEqual([]);
      expect(volta.week!['7']).toEqual(B);
    }
  });
});
