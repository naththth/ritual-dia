import { describe, expect, it } from 'vitest';
import { POLITICA, faltaAceite } from '../../src/domain/jornada';

describe('quando pedir o aceite', () => {
  it('conta antiga sem aceite pede; uso só no aparelho não', () => {
    expect(faltaAceite(undefined, true)).toBe(true);
    expect(faltaAceite(undefined, false)).toBe(false);
  });
  it('política nova ou autorização retirada pedem de novo', () => {
    expect(faltaAceite({ v: '2026-12-26' }, true)).toBe(true);
    expect(faltaAceite({ v: POLITICA, revogado: 1 }, false)).toBe(true);
    expect(faltaAceite({ v: POLITICA }, true)).toBe(false);
  });
});
