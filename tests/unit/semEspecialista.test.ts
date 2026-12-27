import fs from 'node:fs';
import { expect, it } from 'vitest';
import { semEspecialista } from '../../src/domain/planos';

it('avisos por regra não citam as especialistas no plano sem IA', () => {
  const frases = ['council', 'mind'].flatMap((f) => fs.readFileSync(`src/domain/${f}.ts`, 'utf8').split('\n').filter((l) => /^\s+text: /.test(l)).map((l) => l.split(/, action: |, link: /)[0]));
  expect(frases.filter((l) => /treinadora|a nutricionista/.test(l)).length).toBeGreaterThan(3);
  expect(frases.map(semEspecialista).filter((l) => /treinadora|\ba nutricionista/.test(l))).toEqual([]);
});
