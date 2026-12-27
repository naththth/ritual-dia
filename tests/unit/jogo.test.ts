import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { apurar, comprarProtetor, comprovados, comprovarMeta, moedasDoDia, novoEstado, avaliarMetas, emRitmoComprovado, saldo, sequencias, somar, usarDiaLivre, type Dia, type Estado } from '../../src/domain/jogo';

const cheio: Dia = { alvo: ['treino', 'agua', 'mente'], feitos: ['treino', 'agua', 'mente'], provas: ['treino', 'agua', 'mente'] };
const fraco: Dia = { alvo: ['treino', 'agua', 'mente'], feitos: ['agua'], provas: ['agua'] };
const semProva: Dia = { ...cheio, provas: [] };
/** Joga n dias seguidos a partir de uma data. */
const jogar = (e: Estado, de: string, n: number, d = cheio) => {
  for (let i = 0; i < n; i++) { const k = somar(de, i); e = apurar(e, { [k]: d }, k); }
  return e;
};

describe('jogo da constância', () => {
  it('a função do servidor usa a mesma regra do app', () => {
    expect(readFileSync('supabase/functions/ritual-jogo/jogo.ts', 'utf8')).toBe(readFileSync('src/domain/jogo.ts', 'utf8'));
  });
  it('soma o dia, com bônus quando fecha tudo', () => {
    expect(moedasDoDia(cheio)).toBe(20 + 10 + 10 + 25);
    expect(moedasDoDia(fraco)).toBe(10);
  });
  it('só marcar mantém a sequência, mas não rende moeda nem troféu', () => {
    const e = jogar(novoEstado(), '2027-01-01', 30, semProva);
    expect(sequencias(e, '2027-01-30').atual).toBe(30);
    expect(saldo(e, '2027-01-30')).toBe(0);
    expect(e.trofeus).toEqual({});
  });
  it('comprova com foto, pelo relógio ou pelo próprio app', () => {
    expect(comprovados(['treino', 'agua', 'mente', 'macros'], [], false)).toEqual(['mente']);
    expect(comprovados(['treino', 'agua', 'macros'], ['refeicoes'], true)).toEqual(['treino', 'macros']);
  });
  it('não deixa preencher o passado nem aceita item inventado', () => {
    let e = apurar(novoEstado(), {}, '2027-01-10');
    e = apurar(e, { '2027-01-01': cheio, '2027-01-09': cheio, '2027-01-11': cheio }, '2027-01-10');
    expect(Object.keys(e.dias)).toEqual([]); // 09 é anterior ao começo do jogo
    e = apurar(e, { '2027-01-10': { alvo: ['agua'], feitos: ['agua', 'xpto' as never, 'treino'], provas: ['treino', 'agua'] } }, '2027-01-10');
    expect(e.dias['2027-01-10']).toEqual({ alvo: ['agua'], feitos: ['agua'], provas: ['agua'] });
  });
  it('hoje em aberto não quebra a sequência; dia perdido quebra', () => {
    const e = jogar(novoEstado(), '2027-01-01', 3);
    expect(sequencias(e, '2027-01-04').atual).toBe(3);
    expect(sequencias(e, '2027-01-06').atual).toBe(0);
    expect(sequencias(e, '2027-01-06').maior).toBe(3);
  });
  it('protetor segura um dia perdido e é gasto uma vez', () => {
    let e = comprarProtetor(jogar(novoEstado(), '2027-01-01', 8), '2027-01-08');
    expect(e.protetores).toBe(1);
    e = apurar(e, {}, '2027-01-11'); // o dia 09 fechou vazio
    expect(e.protetores).toBe(0);
    expect(e.protegidos).toEqual(['2027-01-09']);
    e = apurar(e, {}, '2027-01-11');
    expect(e.protegidos).toEqual(['2027-01-09']);
    expect(sequencias(e, '2027-01-11').atual).toBe(8);
  });
  it('protetor comprado depois não conserta sequência já perdida', () => {
    let e = jogar(novoEstado(), '2027-01-01', 8);
    e = apurar(e, {}, '2027-01-15');
    e = comprarProtetor(e, '2027-01-15');
    e = apurar(e, {}, '2027-01-16');
    expect(e.protetores).toBe(1);
    expect(sequencias(e, '2027-01-16').atual).toBe(0);
  });
  it('troféu raro só com 30 dias de verdade, e dá um dia de IA', () => {
    const antes = jogar(novoEstado(), '2027-01-01', 29);
    expect(antes.diasLivres).toBe(0);
    expect(() => usarDiaLivre(antes, '2027-01-29')).toThrow();
    const e = jogar(antes, '2027-01-30', 1);
    expect(e.trofeus.mes).toBe('2027-01-30');
    expect(e.diasLivres).toBe(2); // mês seguido e trinta completos
    const usado = usarDiaLivre(e, '2027-01-30');
    expect(usado.diasLivres).toBe(1);
    expect(() => usarDiaLivre(usado, '2027-01-30')).toThrow(/já está valendo/);
  });
  it('meta só vale 30 dias depois de registrada e uma vez', () => {
    let e = apurar(novoEstado(), {}, '2027-01-01', ['goal:1']);
    expect(() => comprovarMeta(e, 'goal:1', '2027-01-20')).toThrow(/30 dias/);
    expect(() => comprovarMeta(e, 'goal:2', '2027-03-01')).toThrow();
    e = comprovarMeta(e, 'goal:1', '2027-01-31');
    expect(saldo(e, '2027-01-31')).toBe(300);
    expect(() => comprovarMeta(e, 'goal:1', '2027-02-01')).toThrow(/já foi/);
  });
});

describe('o que o servidor também confere', () => {
  const um: Dia = { alvo: ['mente'], feitos: ['mente'], provas: ['mente'] };

  it('dia com um item só não sustenta sequência comprovada', () => {
    expect(emRitmoComprovado(um)).toBe(false);
  });

  it('mente e Pauta só valem se o registro existir', () => {
    expect(comprovados(['mente', 'pauta'], [], false, [])).toEqual([]);
    expect(comprovados(['mente', 'pauta'], [], false, ['mente'])).toEqual(['mente']);
  });

  it('voltar o fuso não reabre um dia já fechado', () => {
    const e = apurar(novoEstado(), {}, '2030-03-10');
    const depois = apurar(e, { '2030-03-08': um }, '2030-03-09');
    expect(depois.visto).toBe('2030-03-10');
    expect(depois.dias['2030-03-08']).toBeUndefined();
  });

  it('meta de peso: precisa de altura, faixa saudável e pesagem', () => {
    const base = { goal: [], gentry: [], book: [], wellness: [{ date: '2030-03-01', weight: 60 }] };
    const perfil = (targetKg: number) => ({ profile: { heightCm: 165, weightKg: 70, weightGoal: { targetKg, startKg: 70 } } });
    expect(avaliarMetas({ ...base, settings: perfil(62) }, '2030-03-02')[0]).toMatchObject({ id: 'peso:62', batida: true });
    expect(avaliarMetas({ ...base, settings: perfil(40) }, '2030-03-02')[0].fora).toBeTruthy();
  });

  it('meta em kg sem ponto de partida é tratada como meta de corpo', () => {
    const metas = avaliarMetas({ goal: [{ id: 'g', title: 'Chegar a 40', unit: 'kg', targetValue: 40 }], gentry: [], book: [], wellness: [] }, '2030-03-02');
    expect(metas[0].fora).toBeTruthy();
  });
});
