import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ler = (f: string) => readFileSync(`supabase/functions/ritual-${f}/index.ts`, 'utf8');
const bloco = (s: string) => s.slice(s.indexOf('/* guarda:início'), s.indexOf('/* guarda:fim */'));
const js = ts.transpileModule(bloco(ler('ai')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const g = new Function(`${js}; return { LIMITES, falaParaTriagem, pedidoDeTriagem, lerTriagem, recusa, respostaDaGuarda, lerConversa };`)() as any;

describe('limites da IA', () => {
  it('é o mesmo nas três funções e vai em toda instrução', () => {
    expect(bloco(ler('mind'))).toBe(bloco(ler('ai')));
    expect(ler('plan')).toContain(g.LIMITES);
    for (const f of ['ai', 'mind', 'plan']) expect(ler(f)).toMatch(/const system = \[BASE, LIMITES,/);
  });
  it('toda conversa livre passa pela triagem; botão e leitura automática, não', () => {
    for (const t of ['training_coach', 'food_coach', 'skin_coach', 'mind_coach', 'career_coach']) expect(g.falaParaTriagem(t, { fala_dela: 'oi', conversa: [] })).toMatchObject({ fala: 'oi' });
    expect(g.falaParaTriagem('plan_chat', { dominio: 'food', etapa: 'ajustar', conversa: [{ quem: 'ela', texto: 'troca o jantar' }] })).toMatchObject({ area: 'food', fala: 'troca o jantar' });
    expect(g.falaParaTriagem('plan_chat', { dominio: 'food', etapa: 'montar', conversa: [{ quem: 'ela', texto: 'me dá uma receita de bolo' }] })).toMatchObject({ area: 'food' });
    expect(g.falaParaTriagem('plan_chat', { dominio: 'food', etapa: 'perguntas', conversa: [] })).toBeNull();
    expect(g.falaParaTriagem('day_brief', { fala_dela: 'x' })).toBeNull();
    expect(g.falaParaTriagem('food_coach', { fala_dela: '  ' })).toBeNull(); // só foto
  });
  it('barrado responde com texto do app, sem ações', () => {
    const r = g.recusa('food', g.lerTriagem({ situacao: 'receita' }));
    expect(r).toContain('Receita com modo de preparo eu não faço');
    expect(g.respostaDaGuarda(r)).toMatchObject({ mensagem: r, acoes: [], alteracoes: null });
    expect(g.recusa('training', g.lerTriagem({ situacao: 'outra_area', area: 'food' }))).toContain('nutricionista, em Dieta');
    expect(g.recusa('skin', g.lerTriagem({ situacao: 'remedio' }))).toContain('são com o seu médico');
    expect(g.recusa('career', g.lerTriagem({ situacao: 'crise' }))).toContain('188');
    expect(g.recusa('mind', g.lerTriagem({ situacao: 'crise' }))).toBeNull(); // a especialista acolhe
  });
  it('a IA pessoal cuida de todas as áreas, mas não vira assistente geral', () => {
    expect(g.falaParaTriagem('ia_pessoal', { fala_dela: 'como dormi?', conversa: [] })).toMatchObject({ area: 'geral' });
    expect(g.recusa('geral', g.lerTriagem({ situacao: 'outra_area', area: 'food' }))).toBeNull();
    expect(g.recusa('geral', g.lerTriagem({ situacao: 'fora' }))).toContain('foge do que eu faço');
    expect(g.recusa('geral', g.lerTriagem({ situacao: 'remedio' }))).toContain('são com o seu médico');
    expect(g.recusa('geral', g.lerTriagem({ situacao: 'crise' }))).toContain('188');
    expect(g.lerTriagem({ situacao: 'outra_area', area: 'geral' }).situacao).toBe('fora');
    expect(g.pedidoDeTriagem({ area: 'food', fala: 'x', antes: [] }, false).system).not.toContain('geral');
  });
  it('conversa em texto puro vira mensagem sem ação; fora da conversa é erro', () => {
    const ler = (t: string) => { if (!t.includes('{')) throw new Error('sem JSON'); return JSON.parse(t); };
    expect(g.lerConversa('Treine leve hoje.', ler, true)).toMatchObject({ mensagem: 'Treine leve hoje.', acoes: [] });
    expect(g.lerConversa('{"mensagem":"oi"}', ler, true)).toEqual({ mensagem: 'oi' });
    expect(() => g.lerConversa('texto', ler, false)).toThrow('sem JSON');
  });
  it('resposta estranha da triagem não trava a conversa', () => {
    for (const x of [null, {}, { situacao: 'qualquer' }]) expect(g.recusa('food', g.lerTriagem(x))).toBeNull();
    expect(g.lerTriagem({ situacao: 'outra_area', area: 'nada' }).situacao).toBe('fora');
  });
});

describe('duas IAs', () => {
  const f = (t: string) => t.slice(t.indexOf('/* fila:início'), t.indexOf('/* fila:fim */'));
  const primeira = new Function(`${ts.transpileModule(f(ler('ai')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return primeiraQueResponder;`)() as any;
  const em = (ms: number, v: string) => () => new Promise((r) => setTimeout(() => r(v), ms));
  const erra = (m: string) => async () => { throw new Error(m); };
  it('mesmo bloco nas duas funções', () => { expect(f(ler('mind'))).toBe(f(ler('ai'))); });
  it('rápida: a segunda nem é chamada; lenta: vale quem chega antes; erro: passa na hora', async () => {
    let chamou = false;
    expect(await primeira([em(5, 'a'), async () => { chamou = true; return 'b'; }], 60)).toEqual({ r: 'a', i: 0 });
    expect(chamou).toBe(false);
    expect(await primeira([em(400, 'a'), em(5, 'b')], 20)).toEqual({ r: 'b', i: 1 });
    expect(await primeira([em(60, 'a'), erra('x')], 20)).toEqual({ r: 'a', i: 0 }); // a segunda caiu, a primeira ainda responde
    expect(await primeira([erra('x'), em(5, 'b')], 10_000)).toEqual({ r: 'b', i: 1 });
    await expect(primeira([erra('principal'), erra('outra')], 10)).rejects.toThrow('principal');
  });
});

describe('leitura da resposta', () => {
  const f = (t: string) => t.slice(t.indexOf('/* json:início'), t.indexOf('/* json:fim */'));
  const ex = new Function(`${ts.transpileModule(f(ler('ai')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return extractJson;`)() as any;
  it('mesmo bloco nas três funções', () => { for (const n of ['mind', 'plan']) expect(f(ler(n))).toBe(f(ler('ai'))); });
  it('ignora o que vem antes e depois, sem se perder em chaves dentro de texto', () => {
    expect(ex('Claro: {"a":"x } {","b":{"c":[1]}}\n{"a":"de novo"}')).toEqual({ a: 'x } {', b: { c: [1] } });
    expect(ex('```json\n{"a":"aspas \\" }"}\n``` Nota: {ok}')).toEqual({ a: 'aspas " }' });
    expect(() => ex('nada')).toThrow('sem JSON');
    expect(() => ex('{"a":')).toThrow('sem JSON');
  });
});
