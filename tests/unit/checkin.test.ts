import { describe, expect, it } from 'vitest';
import { addDays, isoWeekday } from '../../src/lib/dates';
import { ESCALAS, estadoParaIA, humorParaMente, legendaIA, leituraDe, marcasGerais, oscilaDe, perguntasDoDia } from '../../src/domain/checkin';
import type { ModuleId } from '../../src/db/types';

const D = '2027-01-18'; // segunda
const todas = new Set<ModuleId>(['treino', 'dieta', 'pele', 'mente', 'carreira', 'ciclo']);

describe('check-in geral', () => {
  it('é o padrão; a escala de oscilação só entra quando a pessoa liga', () => {
    expect(oscilaDe(undefined)).toBe(false);
    expect(oscilaDe({ mind: {} })).toBe(false);
    expect(oscilaDe({ mind: { oscila: true } })).toBe(true);
  });
  it('pergunta só das áreas ligadas, uma de manhã e no máximo duas à noite', () => {
    expect(perguntasDoDia(new Set<ModuleId>(['mente']), D, 'pm')).toEqual([]);
    expect(perguntasDoDia(new Set<ModuleId>(['dieta']), D, 'pm').map((q) => q.id)).toEqual(['comida']);
    expect(perguntasDoDia(todas, D, 'am')).toHaveLength(1);
    expect(perguntasDoDia(todas, D, 'pm')).toHaveLength(2);
  });
  it('gira para nenhuma área ficar de fora e não pergunta de trabalho no fim de semana', () => {
    for (const p of ['am', 'pm'] as const) {
      const vistas = new Set<string>();
      for (let i = 0; i < 14; i++) {
        const d = addDays(D, i), qs = perguntasDoDia(todas, d, p);
        expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
        qs.forEach((q) => vistas.add(q.area));
        if (isoWeekday(d) > 5) expect(qs.some((q) => q.area === 'carreira')).toBe(false);
      }
      expect(vistas.size).toBe(p === 'am' ? 3 : 4);
    }
  });
  it('marcas do dia seguem as áreas e não trazem termo clínico', () => {
    expect(marcasGerais(new Set<ModuleId>(['mente']))).not.toContain('Menstruação');
    expect(marcasGerais(todas)).toContain('Menstruação');
    expect(marcasGerais(todas)).not.toContain('Gasto impulsivo');
  });
  it('cada versão lê e manda à IA só a sua escala', () => {
    const d = { moodPm: 3, mentePm: 5, energy: 2, tags: [] } as any;
    expect(leituraDe(true).dia(d)).toBe(3);
    expect(leituraDe(false).dia(d)).toBe(5);
    expect(estadoParaIA(d, false)).not.toHaveProperty('humor_noite');
    expect(estadoParaIA(d, true)).not.toHaveProperty('mente_noite');
    expect(legendaIA(false)).toMatch(/não fale em fase/);
    expect([-3, -1, 0, 1, 2].map(humorParaMente)).toEqual([1, 2, 3, 4, 5]);
    expect(ESCALAS.every((e) => e.palavras.length === 5)).toBe(true);
  });
});
