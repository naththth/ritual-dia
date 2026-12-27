import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APPS_DE_PLANO, appDePlano, avisoDaLeitura, separarArquivos } from '../../src/domain/apps-plano';
import { cortesiaPara, definirCortesias, definirIA, definirPlano, porQueSemIA } from '../../src/domain/ai';

describe('trazer o plano do profissional', () => {
  it('lê até 10 arquivos e conta os que ficaram de fora', () => {
    const f = Array.from({ length: 13 }, (_, i) => i);
    expect(separarArquivos(f)).toEqual({ vao: f.slice(0, 10), sobraram: 3 });
    expect(separarArquivos([1]).sobraram).toBe(0);
    expect(avisoDaLeitura(10, 3, 'x')).toContain('Ficaram 3 de fora');
    expect(avisoDaLeitura(1, 0, 'Almoço: [ilegível]')).toContain('[ilegível]');
  });
  it('cada aplicativo tem orientação e um id só', () => {
    for (const l of Object.values(APPS_DE_PLANO)) { expect(new Set(l.map((a) => a.id)).size).toBe(l.length); expect(l.every((a) => a.dica.length > 20)).toBe(true); }
    expect(appDePlano('dieta', 'dietbox')?.dica).toContain('PDF');
  });
  it('a cortesia só vale sem IA no plano, na área aberta e com a IA ligada', () => {
    definirCortesias(['dieta']); definirPlano(false);
    expect(cortesiaPara('dieta')).toBe(false);
    definirPlano(true);
    expect(cortesiaPara('dieta')).toBe(true); expect(cortesiaPara('treino')).toBe(false);
    expect(porQueSemIA('treino')).toContain('já foi usada'); expect(porQueSemIA()).toContain('planos com IA');
    definirIA(false); expect(porQueSemIA('dieta')).toContain('desligada');
    definirIA(true); definirPlano(false); definirCortesias([]);
  });
});

describe('cortesia na função da IA', () => {
  const src = readFileSync('supabase/functions/ritual-ai/index.ts', 'utf8');
  const ini = src.indexOf('function areaDaCortesia'), corpo = src.slice(ini, src.indexOf('\n}\n', ini) + 2)
    .replace('task: unknown, context: any): { area: string; etapa: \'ler\' | \'montar\' } | null', 'task, context)').replace(' as Record<string, string>', '');
  const area = new Function(`${corpo}; return areaDaCortesia;`)() as (t: string, c: any) => any;
  it('deixa só ler, passar ou montar treino e dieta; em pele, só com o plano do profissional', () => {
    expect(area('plano_ler', { area: 'dieta' })).toEqual({ area: 'dieta', etapa: 'ler' });
    expect(area('plano_ler', { area: 'cuidados com a pele' })).toEqual({ area: 'pele', etapa: 'ler' });
    expect(area('plano_ler', { area: 'outra' })).toBeNull();
    expect(area('plan_chat', { dominio: 'training', plano_do_profissional: { texto: 'Segunda: remada' } })).toEqual({ area: 'treino', etapa: 'montar' });
    expect(area('plan_chat', { dominio: 'training' })).toEqual({ area: 'treino', etapa: 'montar' });
    expect(area('plan_chat', { dominio: 'skin' })).toBeNull();
    expect(area('food_coach', { plano_do_profissional: { texto: 'x' } })).toBeNull();
  });
  it('PDF vai como documento para o Claude, não como imagem', () => { expect(src).toContain("i.mime === 'application/pdf' ? 'document' : 'image'"); });
});
