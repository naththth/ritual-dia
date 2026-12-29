import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lerExercicios, notaSemLista } from '../../src/domain/treino-print';
import { fatias } from '../../src/lib/image';
import { all, db, upsert, useTestDB } from '../../src/db/db';
import { approveProposal, undoCoach, type CoachProposal } from '../../src/domain/coach';
import { planFor } from '../../src/domain/rules';

describe('treino lido de um print', () => {
  it('copia séries, repetições e carga; 0 kg é carga não definida', () => {
    const [a, b] = lerExercicios([
      { nome: 'Levantamento romeno com halteres', grupo: 'Pernas', series: 3, reps: 8, carga_kg: 10, como_fazer: 'RPE 7, descanso de 120 s.' },
      { nome: 'Face pull', grupo: 'x', series: '3', reps: '12', carga_kg: 0 }
    ], true);
    expect(a).toMatchObject({ sets: 3, reps: 8, loadKg: 10, coach: true, how: 'RPE 7, descanso de 120 s.' });
    expect(b).toMatchObject({ group: 'Ombros', sets: 3, reps: 12 });
    expect(b.loadKg).toBeUndefined();
  });
  it('repetições e cargas por série; linha sem repetições fica de fora', () => {
    const r = lerExercicios([
      { nome: 'Agachamento', grupo: 'Pernas', series: 3, reps: null, reps_por_serie: [8, 5, 3], cargas_por_serie: [40, 50, 60] },
      { nome: 'Ilegível', series: 3 }, null
    ], false);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ reps: 8, setReps: [8, 5, 3], loadKg: 60, setLoads: [40, 50, 60] });
    expect(r[0].coach).toBeUndefined();
  });
  it('a nota não leva lista que mandaria nos exercícios', () => {
    expect(notaSemLista('Suba as cargas aos poucos.\n1. Agachamento livre 3x8')).toBe('Suba as cargas aos poucos.');
  });
});

describe('print comprido', () => {
  it('foto comum vai inteira; rolagem vira pedaços que cobrem tudo, com sobra', () => {
    expect(fatias(1080, 2340)).toEqual([[0, 2340]]);
    const f = fatias(1080, 7500, 10);
    expect(f.length).toBeGreaterThan(3);
    expect(f[0][0]).toBe(0);
    expect(f.at(-1)![0] + f.at(-1)![1]).toBe(7500);
    for (let i = 1; i < f.length; i++) expect(f[i - 1][0] + f[i - 1][1]).toBeGreaterThan(f[i][0]);
  });
});

describe('treino de força toda semana', () => {
  beforeEach(() => { useTestDB(`forca-${Math.random()}`); vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T12:00:00') }); });
  const p: CoachProposal = { date: '2026-11-16', name: 'Treino novo', modalityId: 'mod:musculacao', minutes: 50, intensity: 'moderada', replaces: [], scope: 'semana', exercises: lerExercicios([{ nome: 'Face pull', series: 3, reps: 12 }], true) };
  it('troca a força daquele dia no plano e no ciclo, sem mexer no que passou, e desfaz', async () => {
    await upsert('wtemplate', 'wtemplate:velho', { name: 'Velho', modalityId: 'mod:musculacao', duration: 40, intensity: 'moderada' } as any);
    await upsert('wtemplate', 'wtemplate:pedal', { name: 'Pedal', modalityId: 'mod:ciclismo', duration: 40, intensity: 'leve' } as any);
    await upsert('plan', 'plan:1', { domain: 'training', validFrom: '2026-11-02', training: { 1: ['wtemplate:velho', 'wtemplate:pedal'], 3: ['wtemplate:velho'] } } as any);
    await upsert('macro', 'macro:atual', { title: 'x', start: '2026-11-02', events: [], active: true, runLong: [30, 40], bikeLong: [30, 40], frame: { 1: [{ key: 'strength', templateId: 'wtemplate:velho' }, { key: 'bike' }] } } as any);
    const r = await approveProposal(p);
    const plans = await all('plan');
    const novo = (await all('wtemplate')).find((t) => t.name === 'Treino novo')!;
    expect(novo.oneOff).toBeUndefined();
    expect(planFor(plans, 'training', '2026-11-09')!.training![1]).toEqual(['wtemplate:velho', 'wtemplate:pedal']);
    expect(planFor(plans, 'training', '2026-11-16')!.training![1]).toEqual(['wtemplate:pedal', novo.id]);
    expect(planFor(plans, 'training', '2026-11-18')!.training![3]).toEqual(['wtemplate:velho']);
    expect((await all('macro'))[0].frame['1']).toEqual([{ key: 'strength', templateId: novo.id }, { key: 'bike' }]);
    expect(r.done.at(-1)).toBe('Treino novo vale toda segunda, a partir de 16/11.');
    await undoCoach({ from: 'ai', text: '', at: 1, undo: r.undo });
    expect(planFor(await all('plan'), 'training', '2026-11-16')!.training![1]).toEqual(['wtemplate:velho', 'wtemplate:pedal']);
    expect((await all('wtemplate')).some((t) => t.name === 'Treino novo')).toBe(false);
    expect((await all('macro'))[0].frame['1'][0].templateId).toBe('wtemplate:velho');
    expect(db).toBeTruthy();
  });
});
