import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import ts from 'typescript';
import { CATALOGO, DESCONTO, FIM_DO_ANUAL, anualComConvite, nomeDoPlano, resumoDoPlano, precoAnual, comDesconto, diasDoConvite, areasDoPlano } from '../../src/domain/planos';
import { TODOS, alternar, definirLimite, modulosDe } from '../../src/domain/modulos';

const fonte = fs.readFileSync('supabase/functions/ritual-pagar/index.ts', 'utf8');
const bloco = fonte.slice(fonte.indexOf('/* pagar:início'), fonte.indexOf('/* pagar:fim */'));
const g = new Function(`${ts.transpileModule(bloco, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return { PRECOS, precoDoCiclo, CUPOM, avisoValido, lerAssinatura, formulario };`)() as any;
const U = '00000000-0000-0000-0000-000000000003', AGORA = Date.parse('2027-01-10T12:00:00Z'), S = AGORA / 1000;

const ANTES = Date.parse('2027-01-20T12:00:00-03:00');
describe('áreas por plano', () => {
  afterEach(() => definirLimite());
  it('com IA, convite, dona ou plano desconhecido: tudo o que a pessoa ligou', () => {
    for (const p of [undefined, 'dona', 'convite', 'ia', 'ia_mais', 'ilimitado'] as const) expect(areasDoPlano(TODOS, p)).toEqual(TODOS);
  });
  it('completo tira só a Pauta; grátis deixa as escolhidas e hábitos', () => {
    expect(areasDoPlano(TODOS, 'completo')).toEqual(TODOS.filter((m) => m !== 'pauta'));
    expect(areasDoPlano(TODOS, 'gratis', ['mente', 'pele'])).toEqual(['mente', 'pele', 'habitos']);
    expect(areasDoPlano(['pauta', 'dieta', 'leitura', 'ciclo'], 'gratis')).toEqual(['dieta', 'leitura', 'habitos']); // ainda sem escolha
    expect(areasDoPlano(['dieta'], 'gratis', ['ciclo'])).toEqual(['ciclo', 'habitos']); // escolhida vale mesmo desligada
  });
  it('ligar uma área no app não grava o corte do plano por cima da escolha dela', () => {
    definirLimite('completo');
    expect(modulosDe({ modules: TODOS }).has('pauta')).toBe(false);
    expect(alternar({ modules: TODOS }, 'ciclo').modules).toEqual(TODOS.filter((m) => m !== 'ciclo'));
  });
});

const news = fs.readFileSync('supabase/functions/ritual-news/index.ts', 'utf8');
const planoSrc = news.slice(news.indexOf('/* plano:início'), news.indexOf('/* plano:fim */'));
const n = new Function(`${ts.transpileModule(planoSrc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return { redator, recusaRefazer };`)() as any;

describe('Pauta por plano', () => {
  it('Sonnet escreve no IA Mais e no Ilimitado; nos demais, Haiku', () => {
    for (const p of ['ia_mais', 'ilimitado']) expect(n.redator(p)).toBe('claude-sonnet-5-5');
    for (const p of ['ia', 'dona', 'convite']) expect(n.redator(p)).toBe('claude-haiku-5-5');
  });
  it('plano pago não refaz a de hoje', () => {
    expect(n.recusaRefazer('ilimitado', true)).toContain('não é refeita');
    expect(n.recusaRefazer('ia', false)).toBeUndefined();
    expect(n.recusaRefazer('dona', true)).toBeUndefined();
  });
});

describe('convite', () => {
  it('conta os dias que faltam e o preço com desconto', () => {
    const agora = Date.parse('2027-01-20T12:00:00-03:00');
    expect(diasDoConvite('2027-01-22T10:00:00-03:00', agora)).toBe(2); expect(diasDoConvite('2027-01-20T13:00:00-03:00', agora)).toBe(1);
    expect(diasDoConvite('2027-01-20T11:00:00-03:00', agora)).toBe(0); expect(diasDoConvite(undefined, agora)).toBe(0);
    expect(CATALOGO.slice(1).map((c) => comDesconto(c.preco))).toEqual(['R$ 39,92', 'R$ 63,92', 'R$ 95,92', 'R$ 167,92']);
    expect(g.CUPOM).toMatchObject(DESCONTO);
  });
});
describe('pagamento', () => {
  it('o preço da tela é o cobrado', () => {
    for (const c of CATALOGO.filter((x) => x.id !== 'gratis')) for (const dia of [ANTES, FIM_DO_ANUAL - 1, FIM_DO_ANUAL]) expect(precoAnual(c.preco, dia).ano.replace(/\D/g, '')).toBe(String(g.precoDoCiclo(c.id, 'anual', dia).centavos));
    expect(precoAnual('R$ 119,90', ANTES)).toEqual({ ano: 'R$ 1.294,92', mes: 'R$ 107,91' }); expect(precoAnual('R$ 119,90', FIM_DO_ANUAL)).toEqual({ ano: 'R$ 1.438,80', mes: 'R$ 119,90' });
    expect(anualComConvite('R$ 79,90', ANTES)).toBe('R$ 690,34'); expect(anualComConvite('R$ 79,90', FIM_DO_ANUAL)).toBe('R$ 767,04');
    expect(new Date(FIM_DO_ANUAL).toISOString()).toBe('2027-02-10T03:00:00.000Z'); // meia-noite de Brasília depois da terça de Carnaval
    expect(g.lerAssinatura({ id: 's', customer: 'c', status: 'active', metadata: { user_id: U }, items: { data: [{ price: { lookup_key: 'ritual_ia_mais_anual_143880' }, current_period_end: S + 9 }] } }, AGORA)).toMatchObject({ plano: 'ia_mais' });
    expect(g.lerAssinatura({ id: 's', customer: 'c', status: 'active', metadata: { user_id: U }, items: { data: [{ price: { lookup_key: 'ritual_ia_mais_anual_129492' }, current_period_end: S + 9 }] } }, AGORA)).toMatchObject({ plano: 'ia_mais' });
    for (const c of CATALOGO.filter((x) => x.id !== 'gratis')) expect(c.preco).toBe(`R$ ${(g.PRECOS[c.id].centavos / 100).toFixed(2).replace('.', ',')}`);
  });
  it('só aceita aviso assinado e recente', async () => {
    const t = Math.floor(S), corpo = '{"a":1}', sig = crypto.createHmac('sha256', 'whsec_x').update(`${t}.${corpo}`).digest('hex');
    expect(await g.avisoValido(corpo, `t=${t},v1=${'0'.repeat(64)},v1=${sig}`, 'whsec_x', AGORA)).toBe(true);
    expect(await g.avisoValido('{"a":2}', `t=${t},v1=${sig}`, 'whsec_x', AGORA)).toBe(false);
    expect(await g.avisoValido(corpo, `t=${t},v1=${sig}`, 'outro', AGORA)).toBe(false);
    expect(await g.avisoValido(corpo, `t=${t},v1=${sig}`, 'whsec_x', AGORA + 400_000)).toBe(false);
    expect(await g.avisoValido(corpo, `t=${t},v1=${sig}`, '', AGORA)).toBe(false);
    expect(await g.avisoValido(corpo, '', 'whsec_x', AGORA)).toBe(false);
  });
  const sub = (x: any = {}) => ({ id: 'sub_1', customer: 'cus_1', status: 'active', metadata: { user_id: U }, items: { data: [{ price: { lookup_key: 'ritual_ia_7990' }, current_period_start: S - 100, current_period_end: S + 1000 }] }, ...x });
  const dias = (r: any) => Math.round((Date.parse(r.ate) - AGORA) / 1000);
  it('lê plano e validade em cada situação', () => {
    expect(g.lerAssinatura(sub(), AGORA)).toMatchObject({ user: U, plano: 'ia', ref: 'sub_1', cliente: 'cus_1' });
    expect(dias(g.lerAssinatura(sub(), AGORA))).toBe(1000 + 3 * 86400);
    expect(dias(g.lerAssinatura(sub({ cancel_at_period_end: true }), AGORA))).toBe(1000);
    expect(dias(g.lerAssinatura(sub({ status: 'past_due' }), AGORA))).toBe(3 * 86400 - 100);
    for (const status of ['canceled', 'unpaid', 'incomplete_expired', 'paused']) expect(dias(g.lerAssinatura(sub({ status }), AGORA))).toBe(0);
    expect(g.lerAssinatura(sub({ status: 'incomplete' }), AGORA)).toBeNull();
    expect(g.lerAssinatura(sub({ metadata: {} }), AGORA)).toBeNull();
    expect(g.lerAssinatura(sub({ items: { data: [{ price: { lookup_key: 'outro' } }] } }), AGORA)).toBeNull();
  });
  it('monta campos aninhados como a Stripe lê', () => {
    expect(g.formulario({ a: { b: [{ c: 1 }] }, d: undefined, e: true })).toEqual([['a[b][0][c]', '1'], ['e', 'true']]);
  });
});

describe('plano à vista', () => {
  it('diz em qual plano a pessoa está, inclusive no convite', () => {
    const agora = Date.parse('2027-01-10T12:00:00Z');
    expect(nomeDoPlano('completo')).toBe('Rotina');
    expect(nomeDoPlano('gratis')).toBe('Começo');
    expect(nomeDoPlano('convite', '2027-01-20T12:00:00Z')).toBe('Convite - completo');
    expect(resumoDoPlano('convite', '2027-01-20T12:00:00Z', agora)).toBe('Faltam 10 dias com tudo liberado. Depois, o Começo (grátis).');
    expect(resumoDoPlano('convite', '2027-01-10T20:00:00Z', agora)).toContain('Último dia');
    expect(resumoDoPlano(undefined)).toBe('');
  });
});
