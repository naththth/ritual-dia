import { describe, expect, it } from 'vitest';
import { erroClaro } from '../../src/lib/erros';

describe('erros em português', () => {
  it('troca mensagem técnica pelo que fazer e mantém as nossas', () => {
    expect(erroClaro('TypeError: Failed to fetch')).toContain('Confira a internet');
    expect(erroClaro('Edge Function returned a non-2xx status code')).toContain('Tente de novo');
    expect(erroClaro('Informe o peso em kg.')).toBe('Informe o peso em kg.');
    expect(erroClaro('12403500_ACTIVITY.fit: não consegui ler o arquivo.')).toContain('não consegui ler');
    expect(erroClaro('Request failed with status code 401')).toContain('entrada expirou');
  });
});
