import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import ts from 'typescript';
import { CATALOGO, areasDoPlano } from '../../src/domain/planos';
import { TODOS, alternar, definirLimite, modulosDe } from '../../src/domain/modulos';

const fonte = fs.readFileSync('supabase/functions/ritual-pagar/index.ts', 'utf8');
const bloco = fonte.slice(fonte.indexOf('/* pagar:início'), fonte.indexOf('/* pagar:fim */'));
const g = new Function(`${ts.transpileModule(bloco, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return { PRECOS, avisoValido, lerAssinatura, formulario };`)() as any;
const U = '00000000-0000-0000-0000-000000000003', AGORA = Date.parse('2027-01-10T12:00:00Z'), S = AGORA / 1000;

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
const cotaSrc = news.slice(news.indexOf('/* cota:início'), news.indexOf('/* cota:fim */'));
const n = new Function(`${ts.transpileModule(cotaSrc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return { foraDaCota };`)() as any;

describe('Pauta por plano', () => {
  it('dona e convite não têm cota', () => {
    for (const p of ['dona', 'convite']) expect(n.foraDaCota(p, 7, 6, true, true)).toBeUndefined();
  });
  it('IA na segunda, IA Mais três vezes e Ilimitado todo dia', () => {
    expect(n.foraDaCota('ia', 1, 0, false, true)).toBeUndefined();
    expect(n.foraDaCota('ia', 2, 0, false, true)).toContain('não é dia');
    expect(n.foraDaCota('ia', 4, 0, false, false)).toBeUndefined(); // quem assinou no meio da semana pode pedir a sua
    expect(n.foraDaCota('ia', 4, 1, false, false)).toContain('próxima sai na segunda');
    expect(n.foraDaCota('ia_mais', 3, 1, false, true)).toBeUndefined();
    expect(n.foraDaCota('ia_mais', 5, 3, false, false)).toContain('já saíram');
    expect(n.foraDaCota('ilimitado', 7, 6, false, true)).toBeUndefined();
  });
  it('plano pago não refaz a de hoje', () => {
    expect(n.foraDaCota('ilimitado', 2, 2, true, false)).toContain('não é refeita');
  });
});

describe('pagamento', () => {
  it('o preço da tela é o cobrado', () => {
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
  const sub = (x: any = {}) => ({ id: 'sub_1', customer: 'cus_1', status: 'active', metadata: { user_id: U }, items: { data: [{ price: { lookup_key: 'ritual_ia_6990' }, current_period_start: S - 100, current_period_end: S + 1000 }] }, ...x });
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
