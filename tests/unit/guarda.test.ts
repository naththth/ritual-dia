import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ler = (f: string) => readFileSync(`supabase/functions/ritual-${f}/index.ts`, 'utf8');
const bloco = (s: string) => s.slice(s.indexOf('/* guarda:início'), s.indexOf('/* guarda:fim */'));
const js = ts.transpileModule(bloco(ler('ai')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const g = new Function(`${js}; return { LIMITES, falaParaTriagem, pedidoDeTriagem, lerTriagem, recusa, respostaDaGuarda };`)() as any;

describe('limites da IA', () => {
  it('é o mesmo nas três funções e vai em toda instrução', () => {
    expect(bloco(ler('mind'))).toBe(bloco(ler('ai')));
    expect(ler('plan')).toContain(g.LIMITES);
    for (const f of ['ai', 'mind', 'plan']) expect(ler(f)).toMatch(/const system = \[BASE, LIMITES,/);
  });
  it('toda conversa livre passa pela triagem; botão e leitura automática, não', () => {
    for (const t of ['training_coach', 'food_coach', 'skin_coach', 'mind_coach', 'career_coach']) expect(g.falaParaTriagem(t, { fala_dela: 'oi', conversa: [] })).toMatchObject({ fala: 'oi' });
    expect(g.falaParaTriagem('plan_chat', { dominio: 'food', etapa: 'ajustar', conversa: [{ quem: 'ela', texto: 'troca o jantar' }] })).toMatchObject({ area: 'food', fala: 'troca o jantar' });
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
  it('resposta estranha da triagem não trava a conversa', () => {
    for (const x of [null, {}, { situacao: 'qualquer' }]) expect(g.recusa('food', g.lerTriagem(x))).toBeNull();
    expect(g.lerTriagem({ situacao: 'outra_area', area: 'nada' }).situacao).toBe('fora');
  });
});
