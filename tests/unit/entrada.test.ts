import { describe, expect, it } from 'vitest';
import { erroDeEntrada } from '../../src/sync/sync';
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
