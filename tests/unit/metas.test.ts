import { describe, expect, it } from 'vitest';
import { metasPelaFormula } from '../../src/domain/metas';
const base = { heightCm: 170, weightKg: 70, birthYear: 1990, sex: 'F' as const, activity: 'leve' as const };

describe('metas pela fórmula', () => {
  it('confere com a conta feita à mão', () => {
    // 700 + 1062,5 - 180 - 161 = 1421,5; x 1,3 = 1848
    const m = metasPelaFormula({ ...base, goal: 'manter' }, 0, 2026);
    expect(m.kcal).toBe(1850); expect(m.proteina_g).toBe(112);
    expect(Math.abs(m.proteina_g! * 4 + m.carbo_g! * 4 + m.gordura_g! * 9 - m.kcal!)).toBeLessThan(8);
  });
  it('diz o que falta em vez de supor', () => {
    expect(metasPelaFormula({}, 0, 2026)).toEqual({ kcal: null, falta: 'peso, altura, ano de nascimento, sexo biológico' });
    expect(metasPelaFormula({ ...base, weightKg: 7 }, 0, 2026).kcal).toBeNull();
  });
  it('déficit moderado, nunca abaixo do gasto em repouso', () => {
    const m = metasPelaFormula({ ...base, activity: 'sedentario', goal: 'perder_gordura' }, 0, 2026);
    expect(m.kcal!).toBeGreaterThanOrEqual(1420); expect(m.kcal!).toBeLessThan(1706);
  });
  it('sem déficit para menor de idade nem para quem está abaixo do peso', () => {
    const leve = { ...base, weightKg: 50, goal: 'perder_gordura' as const };
    expect(metasPelaFormula(leve, 0, 2026).kcal).toBe(metasPelaFormula({ ...leve, goal: 'manter' }, 0, 2026).kcal);
    const jovem = { ...base, birthYear: 2010, goal: 'perder_gordura' as const };
    expect(metasPelaFormula(jovem, 0, 2026).kcal).toBe(metasPelaFormula({ ...jovem, goal: 'manter' }, 0, 2026).kcal);
  });
  it('o treino registrado entra na conta', () => {
    expect(metasPelaFormula({ ...base, goal: 'manter' }, 300, 2026).kcal).toBe(2150);
  });
});
