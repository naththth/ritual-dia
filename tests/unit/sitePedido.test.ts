import { describe, expect, it } from 'vitest';
import { emailValido, sugestao } from '../../site/src/pedido';
import { PLANOS } from '../../site/conteudo.mjs';
import { CATALOGO } from '../../src/domain/planos';
describe('pedido de convite no site', () => {
  it('confere o e-mail', () => {
    for (const e of ['a@b.com', 'nome.sobrenome+x@empresa.com.br']) expect(emailValido(e)).toBe(true);
    for (const e of ['', 'a', 'a@b', 'a b@c.com', 'a@b.c', 'a@b.com,c@d.com', 'x'.repeat(200) + '@b.com']) expect(emailValido(e)).toBe(false);
  });
  it('percebe o deslize no Gmail e não incomoda quem acertou', () => {
    expect(sugestao('alex@gmial.com')).toBe('alex@gmail.com'); expect(sugestao('alex@gmail.con')).toBe('alex@gmail.com');
    expect(sugestao('alex@gmail.com')).toBeUndefined(); expect(sugestao('alex@empresa.com.br')).toBeUndefined();
  });
  it('os planos do site são os do app, na mesma ordem e sem valores', () => {
    expect(PLANOS.map((p: any) => p.nome)).toEqual(CATALOGO.map((c) => c.nome.toLowerCase()));
    expect(JSON.stringify(PLANOS)).not.toContain('R$');
    const numeros = (t: string[]) => (t.join(' ').match(/\d{2,}/g) ?? []).sort();
    PLANOS.forEach((p: any, i: number) => { if (i > 1) expect(numeros(p.itens)).toEqual(numeros(CATALOGO[i].tem)); });
  });
});
