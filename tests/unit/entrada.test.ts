import { describe, expect, it } from 'vitest';
import { erroDeEntrada, pediuEntrada } from '../../src/sync/sync';
import { lerVolta, loginDireto } from '../../src/sync/google';
import { lerEscolha } from '../../src/sync/escolha';
describe('volta do login recusada', () => {
  it('explica o convite, no endereço ou depois do #', () => {
    expect(erroDeEntrada('?error=server_error&error_description=Database+error+saving+new+user', '')).toContain('não foi convidado');
    expect(erroDeEntrada('', '#error=access_denied&error_description=Signups+not+allowed+for+this+instance')).toContain('não foi convidado');
  });
  it('outro erro tem texto geral, e entrada normal não diz nada', () => {
    expect(erroDeEntrada('?error=access_denied', '')).toContain('Tente de novo');
    expect(erroDeEntrada('?code=abc', '#/treino')).toBeUndefined();
    expect(erroDeEntrada('', '')).toBeUndefined();
  });
});

describe('botão Entrar do site', () => {
  it('só o endereço do site abre o login sozinho', () => {
    expect(pediuEntrada('?entrar=google')).toBe(true);
    for (const b of ['', '?app=1', '?entrar=1', '?code=abc']) expect(pediuEntrada(b)).toBe(false);
  });
});

describe('plano escolhido no site', () => {
  it('só aceita plano pago conhecido; ciclo estranho vira mensal', () => {
    expect(lerEscolha('?entrar=google&plano=ia_mais&ciclo=anual')).toEqual({ plano: 'ia_mais', ciclo: 'anual' });
    expect(lerEscolha('?plano=ia&ciclo=x')).toEqual({ plano: 'ia', ciclo: 'mensal' });
    for (const b of ['', '?plano=gratis', '?plano=dona', '?ciclo=anual']) expect(lerEscolha(b)).toBeUndefined();
  });
});

describe('volta direta do Google', () => {
  const g = JSON.stringify({ nonce: 'n1', state: 's1', em: 1000 });
  it('aceita só a volta do pedido feito aqui, há pouco', () => {
    expect(lerVolta('#id_token=abc&state=s1', g, 2000)).toEqual({ token: 'abc', nonce: 'n1' });
    expect(lerVolta('#id_token=abc&state=outro', g, 2000)).toEqual({ erro: 'vencido' });
    expect(lerVolta('#id_token=abc&state=s1', g, 1000 + 16 * 60_000)).toEqual({ erro: 'vencido' });
    for (const ruim of [null, 'x{', '{}']) expect(lerVolta('#id_token=abc&state=s1', ruim, 2000)).toEqual({ erro: 'vencido' });
    expect(lerVolta('#error=access_denied&state=s1', g, 2000)).toEqual({ erro: 'access_denied' });
  });
  it('não confunde com as rotas do app nem com a volta do Supabase', () => {
    for (const h of ['', '#/', '#/planos?ver=ia', '#error=access_denied&error_description=x', '#access_token=a&state=s1']) expect(lerVolta(h, g, 2000)).toBeUndefined();
    expect(loginDireto('https://app.rittuapp.com.br')).toBe(true); expect(loginDireto('http://localhost:4174')).toBe(false);
  });
});
