import { describe, expect, it } from 'vitest';
import { diaDoRitual } from '../../src/domain/ritual';

describe('de que dia é o ritual', () => {
  const as = (h: number) => new Date(2026, 11, 29, h, 20);
  it('usa o dia escolhido na tela', () => expect(diaDoRitual('pm', '2026-12-28', as(9))).toBe('2026-12-28'));
  it('sem dia, hoje; de madrugada, a noite é a do dia que acabou', () => {
    expect(diaDoRitual('pm', null, as(21))).toBe('2026-12-29');
    expect(diaDoRitual('pm', null, as(0))).toBe('2026-12-28');
    expect(diaDoRitual('am', null, as(0))).toBe('2026-12-29');
  });
  it('dia que não chegou ou inválido vira hoje', () => {
    expect(diaDoRitual('am', '2026-12-30', as(9))).toBe('2026-12-29');
    expect(diaDoRitual('am', 'x', as(9))).toBe('2026-12-29');
  });
});
