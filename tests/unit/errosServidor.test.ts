import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ler = (f: string) => readFileSync(`supabase/functions/ritual-${f}/index.ts`, 'utf8');
const bloco = (s: string) => s.slice(s.indexOf('/* erro:início'), s.indexOf('/* erro:fim */'));
const js = ts.transpileModule(bloco(ler('ai')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const g = new Function(`${js}; return { Aviso, paraTela };`)() as any;

describe('erros que chegam à tela', () => {
  it('o bloco é o mesmo em todas as funções', () => {
    for (const f of ['mind', 'plan', 'food', 'news', 'svc', 'gtasks', 'pagar']) expect(bloco(ler(f))).toBe(bloco(ler('ai')));
  });
  it('erro técnico vira texto genérico; recado nosso passa', () => {
    expect(g.paraTela(new Error('relation "public.records" does not exist'))).toBe('Não consegui agora. Tente de novo em instantes.');
    expect(g.paraTela(new g.Aviso('Tipo de arquivo não aceito.'))).toBe('Tipo de arquivo não aceito.');
  });
  it('mantém o motivo que ajuda a resolver, sem a mensagem crua', () => {
    expect(g.paraTela(new Error('Anthropic: invalid x-api-key'))).toContain('chave da IA não foi aceita');
    expect(g.paraTela('Gemini: [x 429] RESOURCE_EXHAUSTED')).toContain('limite de uso');
    expect(g.paraTela(new Error('intervals.icu respondeu 500: <html>'))).toBe('intervals.icu respondeu 500. Tente de novo em instantes.');
  });
});
