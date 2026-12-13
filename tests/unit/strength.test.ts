import { describe, it, expect } from 'vitest';
import { exercisesFromNote, reconcileWithNote, noteWithExercises, defaultExercises, variationOptions, suggestLoad, plannedLoad, programFor, withPlanned, lpoFromText, lpoProgram, parseNoteLine } from '../../src/domain/strength';
import type { Workout, StrengthExercise } from '../../src/db/types';

const ex = (p: Partial<StrengthExercise> = {}): StrengthExercise => ({ id: 'a', group: 'Pernas', name: 'Agachamento livre', sets: 3, reps: 10, loadKg: 40, ...p });
const wo = (date: string, e: StrengthExercise[], extra: Partial<Workout> = {}): Workout => ({ id: `w${date}`, kind: 'workout', date, modalityId: 'mod:musculacao', exercises: e, ...extra } as Workout);

describe('musculação', () => {
  it('monta a sessão a partir dos grupos', () => {
    expect(defaultExercises(['Pernas']).map((e) => e.group)).toEqual(['Pernas', 'Pernas']);
    expect(new Set(defaultExercises(['Corpo todo']).map((e) => e.group)).size).toBe(5);
    expect(defaultExercises([])).toEqual([]);
  });
  it('sempre dá 3 opções, com o atual primeiro, e gira ao pedir outras', () => {
    const a = variationOptions({ group: 'Peito', name: 'Flexão de braço', round: 0 });
    const b = variationOptions({ group: 'Peito', name: 'Flexão de braço', round: 1 });
    expect(a).toHaveLength(3); expect(a[0]).toBe('Flexão de braço');
    expect(b.slice(1)).not.toEqual(a.slice(1));
  });
  it('não oferece um exercício que já está na sessão', () => {
    const o = variationOptions({ group: 'Pernas', name: 'Agachamento livre' }, ['Leg press 45°']);
    expect(o).toHaveLength(3); expect(o).not.toContain('Leg press 45°');
  });
  it('sem histórico não inventa carga', () => {
    expect(suggestLoad('Agachamento livre', [])).toBeUndefined();
  });
  it('sobe 5% quando cumpriu, mantém se o esforço foi alto, baixa se faltou repetição', () => {
    const planned = { name: 'Agachamento livre', sets: 3, reps: 10, loadKg: 40 };
    expect(suggestLoad('Agachamento livre', [wo('2026-10-10', [ex({ planned })])])?.loadKg).toBe(42);
    expect(suggestLoad('Agachamento livre', [wo('2026-10-10', [ex({ planned })], { rpe: 9 })])?.loadKg).toBe(40);
    expect(suggestLoad('Agachamento livre', [wo('2026-10-10', [ex({ reps: 7, planned })])])?.loadKg).toBe(38);
  });
  it('FC média bem acima dos outros treinos segura a carga', () => {
    const done = [wo('2026-10-03', [ex()], { metrics: { source: 'fit', avgHr: 100 } }), wo('2026-10-10', [ex()], { metrics: { source: 'fit', avgHr: 130 } })];
    expect(suggestLoad('Agachamento livre', done)?.loadKg).toBe(40);
  });
  it('a carga fixada à mão depois do último treino vale; antes dele, vale a sugestão', () => {
    const done = [wo('2026-10-10', [ex()])];
    expect(plannedLoad(ex({ loadKg: 50, loadAt: '2026-10-12' }), done, '2026-10-17').loadKg).toBe(50);
    expect(plannedLoad(ex({ loadKg: 50, loadAt: '2026-10-05' }), done, '2026-10-17').loadKg).toBe(42);
  });
  it('programFor usa os exercícios do modelo ou a sessão sugerida; withPlanned guarda o programado', () => {
    const p = programFor({ muscles: ['Costas'] }, [], '2026-10-17');
    expect(p.exercises).toHaveLength(2);
    expect(withPlanned([ex()])[0].planned).toEqual({ name: 'Agachamento livre', sets: 3, reps: 10, loadKg: 40 });
  });
});

describe('roteiro escrito no treino', () => {
  const note = 'Bi-sets.\n\n1. Agachamento goblet ou livre 3x6-10\n2. Barra fixa assistida ou puxada neutra 3x6-10\n3. Flexão de braço ou supino reto 3x8-12\n4. Mesa flexora 3x10-12\n5. Elevação lateral 2x12-15\n6. Dead bug 3x8 por lado';
  it('vira os exercícios do dia, com o topo da faixa', () => {
    const e = exercisesFromNote(note);
    expect(e.map((x) => x.name)).toEqual(['Agachamento goblet', 'Barra fixa assistida', 'Flexão de braço', 'Mesa flexora', 'Elevação lateral', 'Dead bug']);
    expect(e.map((x) => x.group)).toEqual(['Pernas', 'Costas', 'Peito', 'Pernas', 'Ombros', 'Core']);
    expect(e[0]).toMatchObject({ sets: 3, reps: 10 });
    expect(e[4]).toMatchObject({ sets: 2, reps: 15 });
  });
  it('sem roteiro, cai na sessão montada pelos grupos', () => {
    expect(exercisesFromNote('só texto')).toEqual([]);
    expect(defaultExercises(['Pernas'], 'só texto')).toHaveLength(2);
    expect(defaultExercises(['Pernas'], note)).toHaveLength(6);
  });
});

describe('editar o treino reescreve o roteiro', () => {
  const note = 'Bi-sets, 60 a 90 s.\n\n1. Agachamento goblet ou livre 3x6-10\n2. Mesa flexora 3x10-12\n3. Dead bug 3x8 por lado\nFinal: alongar.';
  it('o roteiro manda sobre exercícios gravados que não batem, mantendo a carga dos que continuam', () => {
    const old = [{ id: 'a', group: 'Pernas', name: 'Mesa flexora', sets: 3, reps: 12, loadKg: 25 }, { id: 'b', group: 'Pernas', name: 'Leg press 45°', sets: 3, reps: 10 }];
    const r = reconcileWithNote(note, old)!;
    expect(r.map((e) => e.name)).toEqual(['Agachamento goblet', 'Mesa flexora', 'Dead bug']);
    expect(r[1]).toMatchObject({ id: 'a', loadKg: 25 });
    expect(reconcileWithNote(note, r)).toBeUndefined();
    expect(reconcileWithNote('só texto', old)).toBeUndefined();
  });
  it('linhas que não mudaram ficam como estavam; trocas e novos entram renumerados', () => {
    const exs = exercisesFromNote(note);
    const edited = [exs[0], { ...exs[1], name: 'Cadeira flexora', reps: 12 }, { id: 'n', group: 'Ombros', name: 'Elevação lateral', sets: 2, reps: 15 }];
    const out = noteWithExercises(note, edited);
    expect(out).toBe('Bi-sets, 60 a 90 s.\n\n1. Agachamento goblet ou livre 3x6-10\n2. Cadeira flexora 3x12\n3. Elevação lateral 2x15\nFinal: alongar.');
    expect(noteWithExercises(note, [exs[2], exs[0]])).toContain('1. Dead bug 3x8 por lado\n2. Agachamento goblet ou livre 3x6-10');
    expect(noteWithExercises(undefined, [exs[1]])).toBe('1. Mesa flexora 3x12');
  });
});

describe('carga por série', () => {
  it('lança 60 → 70 → 80 digitando só nas séries que mudam', async () => {
    const { withSetLoad, loadText, exerciseVolume, topLoad } = await import('../../src/domain/strength');
    let e = ex({ loadKg: undefined });
    e = { ...e, ...withSetLoad(e, 0, 60) };
    expect(loadText(e)).toBe('60 kg');
    e = { ...e, ...withSetLoad(e, 1, 70) };
    e = { ...e, ...withSetLoad(e, 2, 80) };
    expect(e.setLoads).toEqual([60, 70, 80]);
    expect(topLoad(e)).toBe(80);
    expect(e.loadKg).toBe(80);
    expect(loadText(e)).toBe('60 → 70 → 80 kg');
    expect(exerciseVolume(e)).toBe(2100);
  });
  it('progride pela série mais pesada e mantém a rampa', () => {
    const planned = { name: 'Agachamento livre', sets: 3, reps: 10, loadKg: 80 };
    const s = suggestLoad('Agachamento livre', [wo('2026-10-10', [ex({ loadKg: 80, setLoads: [60, 70, 80], planned })])]);
    expect(s?.loadKg).toBe(84);
    expect(s?.setLoads).toEqual([63, 73.5, 84]);
  });
});

describe('séries regressivas', () => {
  it('liga, propaga repetições, calcula volume e escreve a linha', async () => {
    const { withRegressive, withSetReps, exerciseVolume, exerciseLine, resizeSets, repsPerSet } = await import('../../src/domain/strength');
    let e = ex({ sets: 3, reps: 12, loadKg: undefined, setLoads: [20, 25, 30] });
    e = { ...e, ...withRegressive(e, true) };
    expect(e.setReps).toEqual([12, 12, 12]);
    e = { ...e, ...withSetReps(e, 1, 10) };
    expect(e.setReps).toEqual([12, 10, 10]);
    e = { ...e, ...withSetReps(e, 2, 8) };
    expect(exerciseVolume(e)).toBe(20 * 12 + 25 * 10 + 30 * 8);
    expect(exerciseLine(e)).toBe('3×12/10/8, 20 → 25 → 30 kg');
    expect(repsPerSet({ ...e, ...resizeSets(e, 4) })).toEqual([12, 10, 8, 8]);
    e = { ...e, ...withRegressive(e, false) };
    expect(e.setReps).toBeUndefined();
    expect(e.reps).toBe(12);
  });
  it('lê e escreve "3x12/10/8" no roteiro', () => {
    const [p] = exercisesFromNote('1. Agachamento livre 3x12/10/8');
    expect(p.setReps).toEqual([12, 10, 8]);
    expect(p.reps).toBe(12);
    const note = noteWithExercises('1. Agachamento livre 3x12', [{ ...p, setReps: [12, 10, 8] }]);
    expect(note).toBe('1. Agachamento livre 3x12/10/8');
  });
  it('não baixa a carga quando cumpriu a regressiva programada', () => {
    const planned = { name: 'Agachamento livre', sets: 3, reps: 12, setReps: [12, 10, 8] };
    const s = suggestLoad('Agachamento livre', [wo('2026-10-10', [ex({ reps: 12, setReps: [12, 10, 8], loadKg: 40, planned })])]);
    expect(s?.why).toMatch(/subiu/);
  });
});

describe('LPO', () => {
  it('lê os levantamentos e cargas do comentário', () => {
    const r = lpoFromText('Top demais, fiz arremesso com 41kgs e puxada com 51kgs ao final');
    expect(r.map((e) => [e.name, e.loadKg, e.group, e.sets, e.reps])).toEqual([
      ['Arremesso', 41, 'LPO', 5, 2],
      ['Puxada de arremesso', 51, 'LPO', 5, 2]
    ]);
    expect(lpoFromText('puxada de arranco 35,5 kg')[0]).toMatchObject({ name: 'Puxada de arranco', loadKg: 35.5 });
    expect(lpoFromText('aula boa, cansada')).toEqual([]);
  });
  it('sem comentário, parte da última aula com carga sugerida', () => {
    const prev = { id: 'a', kind: 'workout', date: '2026-10-29', modalityId: 'mod:lpo', rpe: 7, exercises: [{ id: 'x', group: 'LPO', name: 'Arremesso', sets: 5, reps: 2, loadKg: 40 }] } as any;
    const r = lpoProgram({ id: 'b', date: '2026-11-03', modalityId: 'mod:lpo' }, [prev]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: 'Arremesso', sets: 5, reps: 2, loadKg: 42 });
  });
  it('roteiro com levantamento olímpico cai no grupo LPO', () => {
    expect(parseNoteLine('1. Puxada de arremesso 5x3')?.group).toBe('LPO');
  });
});


describe('prescrição do treinador', () => {
  it('carga do treinador vale exatamente o programado, sem subir nem descer pelo histórico', () => {
    const planned = { name: 'Supino competitivo', sets: 3, reps: 5, loadKg: 25 };
    const prescribed = ex({ name: 'Supino competitivo', group: 'Peito', sets: 3, reps: 5, loadKg: 25, coach: true });
    // o último treino cumpriu tudo com esforço leve: pela regra do app, subiria 5%
    const done = [wo('2026-12-01', [ex({ name: 'Supino competitivo', group: 'Peito', sets: 3, reps: 5, loadKg: 25, planned })])];
    expect(suggestLoad('Supino competitivo', done)?.loadKg).toBe(26.5);
    expect(plannedLoad(prescribed, done, '2026-12-14')).toEqual({ loadKg: 25, setLoads: undefined });
    expect(programFor({ exercises: [prescribed] }, done, '2026-12-14').why).toEqual({});
  });
  it('sem a marca do treinador, a sugestão do app segue valendo', () => {
    const planned = { name: 'Agachamento livre', sets: 3, reps: 10, loadKg: 40 };
    expect(plannedLoad(ex(), [wo('2026-10-10', [ex({ planned })])], '2026-10-17').loadKg).toBe(42);
  });
});
