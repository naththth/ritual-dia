import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { apurar, comprarProtetor, comprovados, comprovarMeta, moedasDoDia, novoEstado, avaliarMetas, emRitmoComprovado, saldo, sequencias, somar, usarDiaLivre, metricas, podeTrocar, trocar, PRODUTOS, RITOS_COM_SELOS, respondeu, type Dia, type Estado, areaLigada } from '../../src/domain/jogo';

const cheio: Dia = { alvo: ['treino', 'agua', 'mente'], feitos: ['treino', 'agua', 'mente'], provas: ['treino', 'agua', 'mente'] };
const fraco: Dia = { alvo: ['treino', 'agua', 'mente'], feitos: ['agua'], provas: ['agua'] };
const semProva: Dia = { ...cheio, provas: [] };
/** Joga n dias seguidos a partir de uma data. */
const jogar = (e: Estado, de: string, n: number, d = cheio) => {
  for (let i = 0; i < n; i++) { const k = somar(de, i); e = apurar(e, { [k]: d }, k, [], true); }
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
    e = apurar(e, {}, '2027-01-11', [], true); // o dia 09 fechou vazio
    expect(e.protetores).toBe(0);
    expect(e.protegidos).toEqual(['2027-01-09']);
    e = apurar(e, {}, '2027-01-11', [], true);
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
  it('selo de ouro só com muitos dias, e dá um dia de IA', () => {
    const antes = jogar(novoEstado(), '2027-01-01', 99);
    expect(antes.trofeus.constancia2).toBe('2027-01-30');
    expect(antes.diasLivres).toBe(0);
    expect(() => usarDiaLivre(antes, '2027-04-09')).toThrow();
    const e = jogar(antes, '2027-04-10', 1);
    expect(e.trofeus.constancia3).toBe('2027-04-10');
    expect(e.diasLivres).toBe(1);
    const usado = usarDiaLivre(e, '2027-04-10');
    expect(usado.diasLivres).toBe(0);
    expect(() => usarDiaLivre(usado, '2027-04-10')).toThrow(/já está valendo/);
  });
  it('no grátis não há ritos nem selos que valem prêmio', () => {
    let e = novoEstado();
    for (let i = 0; i < 12; i++) { const k = somar('2027-01-01', i); e = apurar(e, { [k]: cheio }, k); }
    expect(saldo(e, '2027-01-12')).toBe(0);
    expect(e.trofeus).toEqual({});
    expect(metricas(e, '2027-01-12', false).treino).toBe(12);
    expect(metricas(e, '2027-01-12').treino).toBe(0);
  });
  it('troca pede selos, o de prata da área e muito rito; ou muito mais rito', () => {
    const vale = PRODUTOS.find((p) => p.id === 'treino')!;
    const curto = jogar(novoEstado(), '2027-01-01', 30);
    expect(podeTrocar(curto, vale, '2027-01-30').caminho).toBeUndefined();
    expect(() => trocar(curto, 'treino', '2027-01-30')).toThrow();
    const cinco = ['treino', 'agua', 'mente', 'refeicoes', 'leitura'] as Dia['alvo'];
    const ano = jogar(novoEstado(), '2027-01-01', 200, { alvo: cinco, feitos: cinco, provas: cinco });
    const hoje = somar('2027-01-01', 199);
    expect(podeTrocar(ano, vale, hoje).caminho).toBe('selos');
    const t = trocar(ano, 'treino', hoje);
    expect(saldo(t.estado, hoje)).toBe(saldo(ano, hoje) - RITOS_COM_SELOS);
  });
  it('são até duas trocas por ano', () => {
    const e = { ...jogar(novoEstado(), '2027-01-01', 200) };
    e.compras = [{ item: 'vale:treino', custo: 0, em: '2027-07-01' }, { item: 'vale:mesa', custo: 0, em: '2027-07-02' }];
    expect(podeTrocar(e, PRODUTOS[0], '2027-07-19').falta).toMatch(/2 trocas/);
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

describe('planos e regras', () => {
  const tres: Dia = { alvo: ['treino', 'agua', 'mente'], feitos: ['treino', 'agua', 'mente'], provas: ['treino', 'agua', 'mente'] };
  it('quem já jogava com plano não perde os dias acumulados', () => {
    const antigo = { ...novoEstado(), inicio: '2027-01-01', dias: { '2027-01-01': tres } };
    expect(saldo(apurar(antigo, {}, '2027-01-05', [], true), '2027-01-05')).toBe(65);
    expect(saldo(apurar(antigo, {}, '2027-01-05'), '2027-01-05')).toBe(0);
  });
  it('passar as telas da Rittu sem responder não vale como check-in', () => {
    expect(respondeu({})).toBe(false);
    expect(respondeu({ a: '  ' })).toBe(false);
    expect(respondeu({ trained: 'sim' })).toBe(true);
  });
});

describe('área desligada', () => {
  it('não troca o produto, mesmo com ritos de sobra; sem a lista, tudo está ligado', () => {
    const dias = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [somar('2025-01-01', i), { alvo: ['agua'], feitos: ['agua'], provas: ['agua'], pago: true }]));
    const e = { ...novoEstado(), inicio: '2025-01-01', dias, pagas: Object.fromEntries(Array.from({ length: 110 }, (_, i) => [`m${i}`, '2026-01-01'])) } as Estado;
    const camiseta = PRODUTOS.find((p) => p.id === 'treino')!;
    expect(podeTrocar(e, camiseta, '2026-12-27').caminho).toBe('ritos');
    expect(podeTrocar(e, camiseta, '2026-12-27', ['dieta']).falta).toMatch(/desligada/);
    expect(() => trocar(e, 'treino', '2026-12-27', ['dieta'])).toThrow(/desligada/);
    expect(areaLigada('constancia', [])).toBe(true);
    expect(areaLigada('leitura', ['pauta'])).toBe(true);
  });
});
