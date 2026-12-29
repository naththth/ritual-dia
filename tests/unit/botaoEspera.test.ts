import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emVoo } from '../../src/lib/emVoo';

const telas = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? telas(join(d, x.name)) : x.name.endsWith('.tsx') ? [join(d, x.name)] : []));
/** Toques que se repetem de propósito, ou que a própria conversa já trava. */
const LIVRES = /toggle|flush|move\(|copiar|newChat|send\(|markDose|unmarkDose|careFeedback|vote\(|markRead|remove\(|navigator\.clipboard|dismissAlert|update<|setFavName|add\(d\.label|foto\.open/;

describe('botão que espera a resposta', () => {
  it('ação que demora usa Acao, e não button', () => {
    const soltos = telas('src').filter((f) => !f.endsWith('acao.tsx')).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/<button\b(?:(?!<button)[\s\S])*?onClick=\{((?:async\b|\(\) => (?:\{ )?void )[^\n]*)/g)]
        .filter((m) => !m[0].slice(0, -m[1].length).includes('</') && !LIVRES.test(m[1].slice(0, 160)))
        .map((m) => `${f}: ${m[1].slice(0, 90)}`));
    expect(soltos).toEqual([]);
  });
});

describe('pedidos iguais em andamento', () => {
  it('juntam-se num só, e o seguinte sai de novo', async () => {
    const um = emVoo(); let n = 0; let soltar = (_: number) => {};
    const fazer = () => { n++; return new Promise<number>((r) => { soltar = r; }); };
    const a = um('x', fazer), b = um('x', fazer);
    expect(n).toBe(1);
    soltar(7); expect(await Promise.all([a, b])).toEqual([7, 7]);
    const c = um('x', fazer); expect(n).toBe(2); soltar(8); expect(await c).toBe(8);
  });
  it('pedidos diferentes não esperam um pelo outro, e erro libera o próximo', async () => {
    const um = emVoo(); let n = 0;
    await Promise.all([um('a', async () => { n++; }), um('b', async () => { n++; })]);
    expect(n).toBe(2);
    await expect(um('a', async () => { throw new Error('caiu'); })).rejects.toThrow('caiu');
    expect(await um('a', async () => 'ok')).toBe('ok');
  });
});
