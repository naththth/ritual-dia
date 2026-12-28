import { describe, expect, it } from 'vitest';
import { emailValido, sugestao } from '../../site/src/pedido';
import { COMPARA, PLANOS, anual, comConvite, reais } from '../../site/conteudo.mjs';
import { CATALOGO, anualComConvite, comDesconto, precoAnual } from '../../src/domain/planos';
import { PLANOS_COM_PREMIO } from '../../src/domain/jogo';
describe('pedido de convite no site', () => {
  it('confere o e-mail', () => {
    for (const e of ['a@b.com', 'nome.sobrenome+x@empresa.com.br']) expect(emailValido(e)).toBe(true);
    for (const e of ['', 'a', 'a@b', 'a b@c.com', 'a@b.c', 'a@b.com,c@d.com', 'x'.repeat(200) + '@b.com']) expect(emailValido(e)).toBe(false);
  });
  it('percebe o deslize no Gmail e não incomoda quem acertou', () => {
    expect(sugestao('alex@gmial.com')).toBe('alex@gmail.com'); expect(sugestao('alex@gmail.con')).toBe('alex@gmail.com');
    expect(sugestao('alex@gmail.com')).toBeUndefined(); expect(sugestao('alex@empresa.com.br')).toBeUndefined();
  });
  it('os planos do site são os do app: nomes, preços e quantidades', () => {
    expect(PLANOS.map((p) => p.nome)).toEqual(CATALOGO.map((c) => c.nome.toLowerCase()));
    PLANOS.slice(1).forEach((p, i) => { expect(reais(p.preco)).toBe(CATALOGO[i + 1].preco); expect(reais(anual(p.preco))).toBe(precoAnual(CATALOGO[i + 1].preco).ano); expect(p.id).toBe(CATALOGO[i + 1].id); expect(reais(comConvite(p.preco))).toBe(comDesconto(CATALOGO[i + 1].preco)); expect(reais(comConvite(p.preco, true))).toBe(anualComConvite(CATALOGO[i + 1].preco)); });
    const linha = (n: string) => COMPARA.find(([x]) => x.startsWith(n))![1], num = (t: unknown) => /\d+/.exec(String(t))?.[0];
    for (const [n, item] of [['Fotos', /fotos/], ['Mensagens', /mensagens/], ['Treinos', /treinos comentados/], ['Treino e dieta', /criações/]] as const) for (const i of [2, 3]) expect(num(linha(n)[i])).toBe(num(CATALOGO[i].tem.find((t) => item.test(t))));
    COMPARA.forEach(([, v]) => expect(v).toHaveLength(5));
    expect(linha('Prêmios')).toEqual(CATALOGO.map((c) => PLANOS_COM_PREMIO.includes(c.id)));
  });
});
