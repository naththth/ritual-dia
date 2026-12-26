import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ESPORTES, POPULARES, garantirModalidades, nomeLivre, procurarEsporte } from '../../src/domain/esportes';
import { ensureDefaults } from '../../src/domain/defaults';
import { all, db, update } from '../../src/db/db';

describe('esportes', () => {
  beforeEach(async () => { await db.records.clear(); await ensureDefaults(); });
  it('acha sem acento, pelo começo e pelo apelido', () => {
    expect(procurarEsporte('jud')[0]).toBe('Judô');
    expect(procurarEsporte('bike')).toContain('Ciclismo');
    expect(procurarEsporte('ioga')[0]).toBe('Yoga');
    expect(procurarEsporte('tênis')[0]).toBe('Tênis');
    expect(procurarEsporte('xyzw')).toEqual([]);
    expect(nomeLivre('  bocha  ')).toBe('Bocha');
  });
  it('lista sem repetido e com os mais comuns', () => {
    expect(new Set(ESPORTES.map((e) => e.nome)).size).toBe(ESPORTES.length);
    expect(POPULARES).toHaveLength(12);
  });
  it('vira modalidade uma vez só, sem duplicar as que já existem', async () => {
    const antes = (await all('modality')).length;
    await update<'modality'>('mod:lpo', { archived: true });
    await garantirModalidades(['Musculação', 'LPO', 'Jiu-jitsu', 'Bocha']);
    await garantirModalidades(['Jiu-jitsu', 'Bocha']);
    const m = await all('modality');
    expect(m).toHaveLength(antes + 2);
    expect(m.find((x) => x.id === 'mod:lpo')?.archived).toBe(false);
    expect(m.find((x) => x.id === 'mod:jiu-jitsu')).toMatchObject({ name: 'Jiu-jitsu', extra: null });
  });
});
