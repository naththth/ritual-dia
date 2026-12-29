import { describe, expect, it } from 'vitest';
import { RESPOSTAS_INICIAIS, areasPendentes, corpoCompleto, juntarPerfil, lentesDe, passosDe, quandoDoRascunho, respondida } from '../../src/domain/jornada';
import { nuvemVence } from '../../src/sync/sync';
import { readFileSync } from 'node:fs';
import { filtrarCidades } from '../../src/domain/cidades';
import { areasDoPasso } from '../../src/domain/jornada';

describe('cidade', () => {
  const todas = (JSON.parse(readFileSync('public/data/cidades.json', 'utf8')).cidades as [string, string, number, number][]).map(([name, uf, lat, lon]) => ({ name, uf, lat, lon }));
  it('acha sem acento, pelo começo e com o estado; nome inventado não acha', () => {
    expect(filtrarCidades(todas, 'sao paulo')[0]).toMatchObject({ name: 'São Paulo', uf: 'SP' });
    expect(filtrarCidades(todas, 'curit')[0]).toMatchObject({ name: 'Curitiba', uf: 'PR' });
    expect(filtrarCidades(todas, 'bom jesus pi')[0]).toMatchObject({ uf: 'PI' });
    expect(filtrarCidades(todas, 'coolritiba')).toEqual([]);
    expect(filtrarCidades(todas, 'x')).toEqual([]);
  });
});
it('cada tela diz a que áreas escolhidas ela serve', () => {
  expect(areasDoPasso('corpo', ['dieta', 'pauta'])).toEqual(['dieta']);
  expect(areasDoPasso('sono', ['mente', 'treino'])).toEqual(['treino', 'mente']);
  expect(areasDoPasso('cores', ['treino'])).toEqual([]);
});

describe('entrada de uma pessoa nova', () => {
  it('pergunta só o que as áreas escolhidas precisam', () => {
    expect(passosDe(['tarefas'], false)).toEqual(['voce', 'modulos', 'cores', 'pronto']);
    expect(passosDe(['dieta', 'pauta'], true)).toEqual(['voce', 'modulos', 'quando']);
    expect(passosDe(['dieta', 'pauta'], true, 'agora')).toEqual(['voce', 'modulos', 'quando', 'corpo', 'dieta', 'pauta', 'cores', 'conexoes', 'pronto']);
    expect(passosDe(['ciclo'], false, 'agora')).toContain('ciclo');
    expect(passosDe(['pele'], false, 'agora')).not.toContain('corpo');
  });
  it('área deixada para depois some ao ser preenchida ou desligada', () => {
    const adiadas = ['corpo', 'treino', 'dieta', 'sono'];
    expect(areasPendentes(adiadas, ['treino', 'dieta'], [])).toEqual(adiadas);
    expect(areasPendentes(adiadas, ['dieta'], ['corpo'])).toEqual(['dieta']);
    expect(areasPendentes(undefined, ['treino'], [])).toEqual([]);
  });
  it('grava no perfil só as telas pedidas', () => {
    const r = { ...RESPOSTAS_INICIAIS, mods: ['treino' as const], perfil: { weightKg: 60, training: { minutesPerSession: 45 } } };
    expect(juntarPerfil(undefined, r, ['corpo'])).toEqual({ weightKg: 60 });
    expect(juntarPerfil(undefined, r, ['treino'])).toEqual({ training: { minutesPerSession: 45 } });
    expect(respondida('treino', r)).toBe(true); expect(respondida('sono', r)).toBe(false);
  });
  it('rascunho antigo, no meio das áreas, continua de onde parou', () => {
    expect(quandoDoRascunho(RESPOSTAS_INICIAIS, 'treino')).toBe('agora');
    expect(quandoDoRascunho(RESPOSTAS_INICIAIS, 'modulos')).toBeUndefined();
  });
  it('temas viram lentes, com os escritos à mão', () => {
    expect(lentesDe(['ciencia'], 'vinhos, , agro').map((l) => l.nome)).toEqual(['Ciência', 'vinhos', 'agro']);
    expect(lentesDe([], '  ')).toEqual([]);
  });
  it('não apaga perfil que já existia nem grava área que ela desmarcou', () => {
    const p = juntarPerfil({ heightCm: 170, skin: { concerns: ['Acne'] } }, { ...RESPOSTAS_INICIAIS, mods: ['treino'], perfil: { weightKg: 60, heightCm: undefined, training: { minutesPerSession: 45 }, skin: { type: 'Seca', concerns: [] } } });
    expect(p).toEqual({ heightCm: 170, weightKg: 60, skin: { concerns: ['Acne'] }, training: { minutesPerSession: 45 } });
    expect(corpoCompleto(p)).toBe(false);
  });
  it('entrar numa conta que já existe não passa por cima dela', () => {
    const aqui = { dirty: 1, updatedAt: 200 } as const, la = { deleted: 0, updatedAt: 100 } as const;
    for (const kind of ['settings', 'newsprefs', 'careerbase', 'category', 'cycle'] as const) {
      expect(nuvemVence(aqui as any, { ...la, kind } as any, true)).toBe(true);
      expect(nuvemVence(aqui as any, { ...la, kind } as any, false)).toBe(false);
    }
    expect(nuvemVence(aqui as any, { ...la, kind: 'meal' } as any, true)).toBe(false); // registro do dia: vale o mais novo
  });
});
