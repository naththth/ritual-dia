// Regra de desenho (pedido dela, 27/12/2026): nenhum card, aviso ou citação leva faixa colorida na lateral.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const arquivos = (pasta: string): string[] => readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? arquivos(join(pasta, e.name)) : [join(pasta, e.name)]);

const LADO = '(?:left|right|inline-start|inline-end)';

/** Faixas em um bloco de declarações CSS. Até 2 px passa: é linha de recuo do menu e desenho de seta. */
function faixaEm(seletor: string, corpo: string): boolean {
  const grossa = (re: RegExp) => [...corpo.matchAll(re)].some((m) => parseFloat(m[1]) > 2);
  if (grossa(new RegExp(`border-${LADO}(?:-width)?\\s*:[^;]*?(\\d*\\.?\\d+)px`, 'g'))) return true;
  // Sombra interna só de um lado imita a mesma faixa.
  if (/box-shadow\s*:[^;]*inset\s+-?(?:[3-9]|\d{2,})px\s+0(?:px)?\s+0(?:px)?[\s;]/.test(corpo + ';')) return true;
  // Pseudo-elemento fino, colado na borda e de alto a baixo.
  if (/::?(?:before|after)/.test(seletor) && /position\s*:\s*absolute/.test(corpo)) {
    const w = corpo.match(/(?:^|[;\s])width\s*:\s*(\d*\.?\d+)px/);
    const naBorda = /(?:^|[;\s])(?:left|right)\s*:\s*0(?:px)?\s*(?:;|$)/.test(corpo) || /inset\s*:/.test(corpo);
    const alta = /inset\s*:/.test(corpo) || (/(?:^|[;\s])top\s*:/.test(corpo) && /(?:^|[;\s])bottom\s*:/.test(corpo)) || /height\s*:\s*100%/.test(corpo);
    if (w && +w[1] > 2 && +w[1] <= 10 && naBorda && alta) return true;
  }
  return false;
}
function faixasNoCss(css: string): string[] {
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...limpo.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => faixaEm(m[1], m[2])).map((m) => m[1].trim());
}
/** Estilo escrito direto na tela: borderLeft: '4px solid ...' ou borderLeftWidth: 4. */
const faixasNaTela = (ts: string) => [...ts.matchAll(/border(?:Left|Right|InlineStart|InlineEnd)(?:Width)?\s*:\s*['"`]?(\d*\.?\d+)/g)]
  .filter((m) => +m[1] > 2).map((m) => m[0]);

describe('sem faixa colorida na lateral', () => {
  it('nenhum estilo do app usa a faixa', () => {
    const todos = arquivos('src');
    const css = todos.filter((f) => f.endsWith('.css'));
    expect(css.length).toBeGreaterThan(0);
    const achados = [
      ...css.flatMap((f) => faixasNoCss(readFileSync(f, 'utf8')).map((s) => `${f}: ${s}`)),
      ...todos.filter((f) => /\.tsx?$/.test(f)).flatMap((f) => faixasNaTela(readFileSync(f, 'utf8')).map((s) => `${f}: ${s}`))
    ];
    expect(achados, 'Use fundo suave, ícone ou o ponto da categoria no lugar da faixa').toEqual([]);
  });
  it('reconhece a faixa nas formas em que ela já apareceu', () => {
    expect(faixasNoCss('.a { border-left: 4px solid var(--wine); }')).toEqual(['.a']);
    expect(faixasNoCss("@media (min-width: 1px) { .b::before { content: ''; position: absolute; left: 0; top: 10px; bottom: 10px; width: 5px; background: red; } }")).toHaveLength(1);
    expect(faixasNoCss('.c { box-shadow: inset 4px 0 0 var(--wine); }')).toEqual(['.c']);
    expect(faixasNaTela("style={{ borderLeft: '3px solid red' }}")).toHaveLength(1);
  });
  it('deixa passar linha de recuo e desenho de seta', () => {
    expect(faixasNoCss('.d { border-left: 2px solid var(--line); } .e::after { width: 7px; height: 7px; border-right: 2px solid currentColor; }')).toEqual([]);
  });
});
