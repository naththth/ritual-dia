import { describe, expect, it } from 'vitest';
import { DICAS, lugarDoBalao, mostraDica, paradasPara } from '../../src/domain/guia';
import { TODOS } from '../../src/domain/modulos';

describe('tour e dicas do primeiro uso', () => {
  it('só fala do que a pessoa tem: sem IA no plano ou sem pendência, a parada sai', () => {
    const ids = (semIA: boolean, pendentes: number) => paradasPara({ semIA, pendentes }).map((p) => p.id);
    expect(ids(false, 2)).toEqual(['semana', 'ia', 'numeros', 'registrar', 'menu', 'configurar']);
    expect(ids(true, 0)).toEqual(['semana', 'numeros', 'registrar', 'menu']);
  });
  it('toda área tem dica curta, e ela sai com o primeiro registro ou ao fechar', () => {
    for (const m of TODOS) expect(DICAS[m].texto.length).toBeLessThan(140);
    expect(mostraDica(undefined, 'dieta', 0)).toBe(false); // quem já usava o app
    expect(mostraDica({ tour: 'visto' }, 'dieta', 0)).toBe(true);
    expect(mostraDica({ tour: 'visto' }, 'dieta', 1)).toBe(false);
    expect(mostraDica({ dicas: ['dieta'] }, 'dieta', 0)).toBe(false);
  });
  it('o balão nunca sai da tela', () => {
    const tela = { w: 320, h: 568 }, balao = { w: 288, h: 190 };
    for (const alvo of [{ top: 10, bottom: 50, left: 200, width: 110 }, { top: 500, bottom: 560, left: 250, width: 60 }, { top: 60, bottom: 540, left: 10, width: 300 }]) {
      const p = lugarDoBalao(alvo, balao, tela);
      expect(p.left).toBeGreaterThanOrEqual(16); expect(p.left + balao.w).toBeLessThanOrEqual(tela.w - 16);
      expect(p.top).toBeGreaterThanOrEqual(16); expect(p.top + balao.h).toBeLessThanOrEqual(tela.h - 16);
    }
  });
});
