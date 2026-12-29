import { describe, expect, it } from 'vitest';
import { modulosDe, modulosPara, temCiclo } from '../../src/domain/modulos';
import { RESPOSTAS_INICIAIS, juntarPerfil } from '../../src/domain/jornada';

describe('ciclo menstrual só para mulheres', () => {
  it('vale o sexo do perfil; sem ele, o tratamento no feminino ou o ciclo já acompanhado', () => {
    expect(temCiclo({ profile: { sex: 'F' } })).toBe(true);
    expect(temCiclo({ profile: { sex: 'M', cycle: { tracks: true } }, tratamento: 'f' })).toBe(false);
    expect(temCiclo({ tratamento: 'f' })).toBe(true);
    expect(temCiclo({ profile: { cycle: { tracks: true } } })).toBe(true);
    for (const s of [undefined, {}, { tratamento: 'm' as const }, { tratamento: 'n' as const }]) expect(temCiclo(s)).toBe(false);
  });
  it('sai da oferta e do app, mesmo que a área estivesse ligada', () => {
    const homem = { profile: { sex: 'M' as const }, modules: ['treino' as const, 'ciclo' as const] };
    expect(modulosPara(homem).map((m) => m.id)).not.toContain('ciclo');
    expect([...modulosDe(homem)]).toEqual(['treino']);
    expect(modulosDe({ ...homem, profile: { sex: 'F' } }).has('ciclo')).toBe(true);
  });
  it('o sexo respondido na entrada fica no perfil mesmo sem treino e dieta', () => {
    expect(juntarPerfil(undefined, { ...RESPOSTAS_INICIAIS, mods: ['mente'], perfil: { sex: 'F' } }).sex).toBe('F');
  });
});
