import { describe, expect, it } from 'vitest';
import type { MacroCycle, Workout } from '../../src/db/types';
import { explainWeek, isDeload, levelsOf, macroWeeks, nextLevel, phaseOf, plannedBySport, skeletonFor, weekToPropose, doneBySport, yogaSessionsFor, yogaNextStepWeek, countdown, weekConsistency } from '../../src/domain/periodization';
import { hrvLow, sessionsFrom } from '../../src/domain/trainingWeek';

// Ciclo fictício: 19 semanas, pedal 50 km no sábado e corrida 10 km no domingo da última semana.
const macro: MacroCycle = {
  id: 'macro:atual', kind: 'macro', createdAt: 1, updatedAt: 1, title: 'Teste', active: true,
  start: '2030-01-07',
  events: [
    { date: '2030-05-18', sport: 'ciclismo', label: '50 km de pedal', distanceKm: 50 },
    { date: '2030-05-19', sport: 'corrida', label: '10 km de corrida', distanceKm: 10 }
  ],
  frame: {
    1: [{ key: 'strength', templateId: 'wtemplate:a' }, { key: 'yoga' }],
    2: [{ key: 'lpo', templateId: 'wtemplate:lpo' }],
    3: [{ key: 'run_main', minutes: 55 }],
    4: [{ key: 'strength', templateId: 'wtemplate:b' }, { key: 'run_easy', minutes: 25 }],
    5: [{ key: 'bike', minutes: 60 }],
    6: [{ key: 'yoga_class', templateId: 'wtemplate:yoga' }, { key: 'bike_long' }],
    7: [{ key: 'run_long' }, { key: 'yoga' }]
  },
  deloads: ['2030-02-04', '2030-03-04', '2030-03-25', '2030-04-22'],
  runLong: [35, 85],
  bikeLong: [45, 120]
};
const fixed = (id: string) => ({ 'wtemplate:a': 35, 'wtemplate:b': 35, 'wtemplate:lpo': 60, 'wtemplate:yoga': 60 } as Record<string, number>)[id];

describe('periodização', () => {
  it('conta as semanas até a semana dos desafios e divide as fases', () => {
    expect(macroWeeks(macro)).toBe(19);
    expect(phaseOf(macro, 1)).toBe('base');
    expect(phaseOf(macro, 7)).toBe('base');
    expect(phaseOf(macro, 8)).toBe('construcao');
    expect(phaseOf(macro, 13)).toBe('construcao');
    expect(phaseOf(macro, 14)).toBe('especifico');
    expect(phaseOf(macro, 17)).toBe('especifico');
    expect(phaseOf(macro, 18)).toBe('polimento');
    expect(phaseOf(macro, 19)).toBe('polimento');
  });
  it('semanas leves nas datas marcadas e nunca no polimento', () => {
    expect([5, 9, 12, 16].every((i) => isDeload(macro, i))).toBe(true);
    expect(isDeload(macro, 4)).toBe(false);
    expect(isDeload(macro, 19)).toBe(false);
    expect(levelsOf(macro)).toBe(13);
  });
  it('longos vão do começo ao pico; semana leve corta; fixas ficam como estão', () => {
    const w1 = skeletonFor(macro, 1, 0, fixed);
    const peak = skeletonFor(macro, 17, 12, fixed);
    expect(w1.days[7][0].minutes).toBe(35);
    expect(peak.days[7][0].minutes).toBe(85);
    expect(peak.days[6][1].minutes).toBe(120);
    expect(w1.days[1][0]).toMatchObject({ key: 'strength', minutes: 35, templateId: 'wtemplate:a' });
    expect(w1.days[2][0].minutes).toBe(60);
    const dl = skeletonFor(macro, 5, 3, fixed);
    expect(dl.deload).toBe(true);
    expect(dl.days[7][0].minutes).toBeLessThan(skeletonFor(macro, 6, 3, fixed).days[7][0].minutes);
    expect(dl.days[3][0].intent).toMatch(/leve/i);
  });
  it('respeita o teto de minutos do dia útil', () => {
    const peak = skeletonFor(macro, 17, 12, fixed);
    expect(peak.days[3][0].minutes).toBeLessThanOrEqual(55);
    expect(peak.days[4][1].minutes).toBeLessThanOrEqual(25);
    expect(peak.days[5][0].minutes).toBeLessThanOrEqual(60);
  });
  it('semana 2 tem o teste de limiar na corrida principal', () => {
    expect(skeletonFor(macro, 2, 1, fixed).days[3][0].intent).toMatch(/Teste de 30 min/);
  });
  it('semana dos desafios: pedal no sábado, corrida no domingo, véspera leve', () => {
    const last = skeletonFor(macro, 19, 12, fixed);
    expect(last.days[6][1].event?.label).toBe('50 km de pedal');
    expect(last.days[7][0].event?.label).toBe('10 km de corrida');
    // sexta é véspera do pedal: o pedal de sexta fica curto
    expect(last.days[5][0].minutes).toBeLessThanOrEqual(25);
  });
  it('sobe um degrau quando a semana foi cumprida', () => {
    const prev = skeletonFor(macro, 2, 1, fixed);
    const p = plannedBySport(prev);
    expect(nextLevel(macro, 3, { level: 1, skeleton: prev }, p, {})).toEqual({ level: 2, holds: [] });
  });
  it('segura com pouco treino, fadiga alta ou VFC baixa; volta um degrau se quase nada aconteceu', () => {
    const prev = skeletonFor(macro, 3, 2, fixed);
    const p = plannedBySport(prev);
    const half = { corrida: p.corrida * 0.5, ciclismo: p.ciclismo * 0.5 };
    expect(nextLevel(macro, 4, { level: 2, skeleton: prev }, half, {}).level).toBe(2);
    expect(nextLevel(macro, 4, { level: 2, skeleton: prev }, { corrida: 0, ciclismo: 10 }, {}).level).toBe(1);
    const tired = nextLevel(macro, 4, { level: 2, skeleton: prev }, p, { tsb: -30 });
    expect(tired.level).toBe(2);
    expect(tired.holds[0]).toMatch(/Fadiga/);
    expect(nextLevel(macro, 4, { level: 2, skeleton: prev }, p, { hrvLow: true }).level).toBe(2);
  });
  it('semana leve não sobe, e a seguinte volta a subir', () => {
    const w4 = skeletonFor(macro, 4, 3, fixed);
    expect(nextLevel(macro, 5, { level: 3, skeleton: w4 }, plannedBySport(w4), {}).level).toBe(3);
    const w5 = skeletonFor(macro, 5, 3, fixed);
    expect(nextLevel(macro, 6, { level: 3, skeleton: w5 }, { corrida: 0, ciclismo: 0 }, {}).level).toBe(4);
  });
  it('quando propor: domingo à tarde a próxima; começo da semana a atual; antes do ciclo, 3 dias antes', () => {
    expect(weekToPropose(macro, '2030-01-05', 10)).toBe('2030-01-07');
    expect(weekToPropose(macro, '2030-01-02', 10)).toBe(null);
    expect(weekToPropose(macro, '2030-01-13', 18)).toBe('2030-01-14');
    expect(weekToPropose(macro, '2030-01-13', 9)).toBe(null);
    expect(weekToPropose(macro, '2030-01-15', 9)).toBe('2030-01-14');
    expect(weekToPropose(macro, '2030-01-18', 9)).toBe(null);
    expect(weekToPropose(macro, '2030-05-26', 9)).toBe(null);
  });
  it('soma o feito por esporte', () => {
    const w = (m: string, d: number) => ({ id: m + d, kind: 'workout', createdAt: 1, updatedAt: 1, date: '2030-01-08', modalityId: m, duration: d } as unknown as Workout);
    expect(doneBySport([w('mod:corrida', 30), w('mod:ciclismo', 45), w('mod:musculacao', 40)])).toEqual({ corrida: 30, ciclismo: 45 });
  });
});

describe('proposta da treinadora', () => {
  const sk = skeletonFor(macro, 3, 2, fixed);
  it('fixas usam o modelo de sempre; sessão que faltou vem do esqueleto; minutos fora do alvo voltam ao alvo', () => {
    const r = { sessoes: [{ dia: 3, chave: 'run_main', nome: 'Corrida contínua Z2', minutos: 200, intensidade: 'leve', blocos: [{ rotulo: 'Leve', minutos: 20, pct: 60, alvo: 'FC 130-140' }] }] };
    const s = sessionsFrom(sk, r, (id) => ({ 'wtemplate:a': 'Musculação A' } as Record<string, string>)[id]);
    const mon = s.filter((x) => x.day === 1);
    expect(mon[0]).toMatchObject({ templateId: 'wtemplate:a', name: 'Musculação A' });
    expect(mon[1]).toMatchObject({ key: 'yoga', name: 'Ioga', duration: 20 });
    const wed = s.find((x) => x.day === 3)!;
    expect(wed.name).toBe('Corrida contínua Z2');
    expect(wed.duration).toBe(sk.days[3][0].minutes);
    // blocos escalados para fechar o tempo e com o alvo da corrida
    expect(Math.round(wed.steps!.reduce((a, b) => a + b.minutes, 0))).toBe(wed.duration);
    expect(wed.steps![0].target).toBe('FC 130-140');
  });
  it('pedal não leva alvo de texto nos blocos (vira watts pelo FTP)', () => {
    const r = { sessoes: [{ dia: 5, chave: 'bike', nome: 'Sweet spot', minutos: sk.days[5][0].minutes, blocos: [{ rotulo: 'Aquecimento', minutos: 10, pct: 55, alvo: 'x' }, { rotulo: 'SS', minutos: sk.days[5][0].minutes - 10, pct: 90 }] }] };
    const fri = sessionsFrom(sk, r, () => undefined).find((x) => x.day === 5)!;
    expect(fri.steps!.every((b) => b.target === undefined)).toBe(true);
  });
  it('VFC baixa só com 3 dias seguidos abaixo de 90% da média', () => {
    const ws = Array.from({ length: 20 }, (_, i) => ({ date: `2030-01-${String(i + 1).padStart(2, '0')}`, hrv: 60 }));
    expect(hrvLow(ws, '2030-01-20')).toBe(false);
    ws[17].hrv = 50; ws[18].hrv = 50; ws[19].hrv = 50;
    expect(hrvLow(ws, '2030-01-20')).toBe(true);
    ws[18].hrv = 58;
    expect(hrvLow(ws, '2030-01-20')).toBe(false);
  });
});

describe('teste de limiar', () => {
  it('cabe aquecimento, 30 min de teste e volta à calma', () => {
    expect(skeletonFor(macro, 2, 1, fixed).days[3][0].minutes).toBe(45);
  });
});

describe('explicação da semana', () => {
  it('fase, degrau, longos com o quanto mudaram e a próxima semana leve', () => {
    const prev = skeletonFor(macro, 2, 1, fixed);
    const lines: string[] = explainWeek(macro, skeletonFor(macro, 3, 2, fixed), prev);
    expect(lines[0]).toMatch(/^Base/);
    expect(lines.join(' ')).toMatch(/Degrau 3 de 13/);
    expect(lines.join(' ')).toMatch(/Corrida longa: \d+ min \(era \d+\)/);
    expect(lines.join(' ')).toMatch(/Próxima semana leve: 04\/02/);
    expect(explainWeek(macro, skeletonFor(macro, 5, 3, fixed)).join(' ')).toMatch(/Semana leve/);
  });
});

describe('dia de desafio', () => {
  it('não tem musculação nem LPO', () => {
    const m2 = { ...macro, frame: { ...macro.frame, 6: [{ key: 'strength' as const, templateId: 'wtemplate:b' }, { key: 'bike_long' as const }] } };
    const last = skeletonFor(m2, 19, 12, fixed);
    expect(last.days[6].map((x) => x.key)).toEqual(['bike_long']);
    expect(last.days[6][0].event?.label).toBe('50 km de pedal');
    // véspera (sexta) também sem musculação
    const m3 = { ...m2, frame: { ...m2.frame, 5: [{ key: 'strength' as const, templateId: 'wtemplate:a' }, { key: 'run_easy' as const, minutes: 25 }] } };
    expect(skeletonFor(m3, 19, 12, fixed).days[5].map((x) => x.key)).toEqual(['run_easy']);
    // fora da semana do desafio, a musculação de sábado continua
    expect(skeletonFor(m2, 10, 8, fixed).days[6].map((x) => x.key)).toEqual(['strength', 'bike_long']);
  });
});

describe('testes do ciclo', () => {
  it('limiar de corrida na semana 2 e FTP no começo da Construção e do Específico', async () => {
    const { ftpTestWeek, runZones } = await import('../../src/domain/periodization');
    expect(skeletonFor(macro, 2, 1, fixed).days[3][0].test).toBe('run_lthr');
    expect([8, 14].every((i) => ftpTestWeek(macro, i))).toBe(true);
    expect([7, 9, 13, 15, 18].some((i) => ftpTestWeek(macro, i))).toBe(false);
    const w8 = skeletonFor(macro, 8, 6, fixed);
    expect(w8.days[5][0]).toMatchObject({ key: 'bike', test: 'ftp' });
    expect(w8.days[5][0].intent).toMatch(/rampa/);
    expect(skeletonFor(macro, 10, 7, fixed).days[5][0].test).toBeUndefined();
    expect(runZones(170)).toMatchObject({ Z1: 'até 144 bpm', Z2: '145 a 152 bpm', Z3: '153 a 161 bpm', Z4: '162 a 169 bpm', Z5: '170 bpm ou mais' });
  });
});

// Quadro com ioga três vezes por semana (segunda, quarta e domingo), como a meta dela.
const macro3: MacroCycle = {
  ...macro,
  frame: {
    1: [{ key: 'bike', minutes: 40 }, { key: 'yoga' }],
    2: [{ key: 'lpo', templateId: 'wtemplate:lpo' }],
    3: [{ key: 'run_main', minutes: 55 }, { key: 'yoga' }],
    4: [{ key: 'lpo', templateId: 'wtemplate:lpo' }],
    5: [{ key: 'strength', templateId: 'wtemplate:a' }, { key: 'run_easy', minutes: 25 }],
    6: [{ key: 'strength', templateId: 'wtemplate:b' }, { key: 'bike_long' }],
    7: [{ key: 'run_long' }, { key: 'yoga' }]
  }
};
const yogaDays = (sk: ReturnType<typeof skeletonFor>) => Object.entries(sk.days).filter(([, ss]) => ss.some((x) => x.key === 'yoga')).map(([d]) => Number(d));

describe('rampa do ioga', () => {
  it('entra 1 sessão nas semanas 1 e 2, 2 nas 3 e 4 e o quadro todo da 5 em diante', () => {
    expect([1, 2, 3, 4, 5, 6, 19].map((i) => yogaSessionsFor(macro3, i))).toEqual([1, 1, 2, 2, 3, 3, 3]);
    expect([1, 2, 3, 4, 5].map((i) => yogaDays(skeletonFor(macro3, i, 0, fixed)).length)).toEqual([1, 1, 2, 2, 3]);
  });
  it('a primeira sessão cai no dia da corrida longa; a segunda, no dia da corrida principal', () => {
    expect(yogaDays(skeletonFor(macro3, 1, 0, fixed))).toEqual([7]);
    expect(yogaDays(skeletonFor(macro3, 3, 0, fixed))).toEqual([3, 7]);
    expect(yogaDays(skeletonFor(macro3, 5, 0, fixed))).toEqual([1, 3, 7]);
  });
  it('ioga de entrada é mais curto e a IA recebe a etapa na intenção', () => {
    const w1 = skeletonFor(macro3, 1, 0, fixed).days[7].find((x) => x.key === 'yoga')!;
    expect(w1.minutes).toBe(15);
    expect(w1.intent).toMatch(/entrada/);
    const w3 = skeletonFor(macro3, 3, 0, fixed).days[3].find((x) => x.key === 'yoga')!;
    expect(w3.minutes).toBe(20);
    expect(w3.intent).toMatch(/segunda etapa/);
    expect(skeletonFor(macro3, 6, 0, fixed).days[1].find((x) => x.key === 'yoga')!.intent).toBe('');
  });
  it('o freio segura a rampa e nunca passa do quadro', () => {
    expect(yogaSessionsFor(macro3, 5, 1)).toBe(1);
    expect(yogaDays(skeletonFor(macro3, 5, 0, fixed, 2)).length).toBe(2);
    expect(yogaSessionsFor(macro, 19)).toBe(2);
  });
  it('o card explica em que etapa está e quando entra a próxima', () => {
    expect(yogaNextStepWeek(macro3, 1)).toBe(3);
    expect(yogaNextStepWeek(macro3, 3)).toBe(5);
    expect(yogaNextStepWeek(macro3, 5)).toBeUndefined();
    expect(explainWeek(macro3, skeletonFor(macro3, 2, 0, fixed)).join(' ')).toMatch(/Ioga: 1 de 3 sessões por semana; a próxima entra na semana 3/);
    expect(explainWeek(macro3, skeletonFor(macro3, 5, 0, fixed)).join(' ')).not.toMatch(/Ioga:/);
  });
});


// Ciclo de constância (fictício): força e LPO fixas, pedal leve opcional na quarta, corrida no domingo e uma competição de LPO num domingo.
const consist: MacroCycle = {
  id: 'macro:atual', kind: 'macro', createdAt: 1, updatedAt: 1, title: 'Constância', active: true, focus: 'constancia', weeks: 20,
  start: '2030-01-07',
  events: [{ date: '2030-02-10', sport: 'lpo', label: 'competição de LPO', distanceKm: 0 }],
  frame: {
    1: [{ key: 'strength', templateId: 'wtemplate:pl1' }],
    2: [{ key: 'lpo', templateId: 'wtemplate:lpo' }],
    3: [{ key: 'bike', minutes: 40, optional: true }],
    4: [{ key: 'lpo', templateId: 'wtemplate:lpo' }],
    6: [{ key: 'strength', templateId: 'wtemplate:pl6' }],
    7: [{ key: 'run_main', minutes: 45 }]
  },
  runLong: [35, 85],
  bikeLong: [45, 120]
};
describe('ciclo de constância', () => {
  it('tem a duração marcada, uma fase só e nenhum polimento', () => {
    expect(macroWeeks(consist)).toBe(20);
    expect(Array.from({ length: 20 }, (_, i) => phaseOf(consist, i + 1)).every((p) => p === 'constancia')).toBe(true);
  });
  it('não marca teste de limiar na semana 2 e usa a intenção de constância na corrida', () => {
    const sk = skeletonFor(consist, 2, 1);
    const run = sk.days[7][0];
    expect(run.test).toBeUndefined();
    expect(run.intent).toMatch(/5 a 6\/10/);
    expect(run.minutes).toBeLessThanOrEqual(45);
  });
  it('força e LPO ficam como estão; pedal de quarta é opcional e não entra na conta do endurance planejado', () => {
    const sk = skeletonFor(consist, 1, 0);
    expect(sk.days[1][0]).toMatchObject({ key: 'strength', templateId: 'wtemplate:pl1' });
    expect(sk.days[6][0]).toMatchObject({ key: 'strength', templateId: 'wtemplate:pl6' });
    expect(sk.days[3][0]).toMatchObject({ key: 'bike', optional: true });
    expect(plannedBySport(sk).ciclismo).toBe(0);
    expect(plannedBySport(sk).corrida).toBeGreaterThan(0);
  });
  it('pular o pedal de bônus não segura a progressão da corrida', () => {
    const sk = skeletonFor(consist, 1, 0);
    const r = nextLevel(consist, 2, { level: 0, skeleton: sk }, { corrida: plannedBySport(sk).corrida, ciclismo: 0 }, {});
    expect(r.holds).toEqual([]);
    expect(r.level).toBe(1);
  });
  it('competição de LPO: no dia só entra a prova, e a véspera não é mexida pelo app', () => {
    // 2030-02-10 é domingo da semana 5 (começa em 2030-02-04)
    const sk = skeletonFor(consist, 5, 3);
    expect(sk.days[7]).toHaveLength(1);
    expect(sk.days[7][0]).toMatchObject({ key: 'lpo', minutes: 120, commitment: 'Competição de LPO' });
    // sábado de véspera continua com a força do treinador, no tamanho de sempre
    expect(sk.days[6][0]).toMatchObject({ key: 'strength', templateId: 'wtemplate:pl6' });
    const s = sessionsFrom(sk, {}, () => undefined);
    expect(s.find((x) => x.day === 7)).toMatchObject({ name: 'Competição de LPO', modalityId: 'mod:lpo' });
  });
  it('contagem regressiva mostra a competição', () => {
    expect(countdown(consist, '2030-01-27')).toEqual([{ label: 'competição de LPO', days: 14, date: '2030-02-10' }]);
  });
  it('a sessão opcional vai marcada na proposta', () => {
    const s = sessionsFrom(skeletonFor(consist, 1, 0), {}, () => undefined);
    expect(s.find((x) => x.day === 3)?.optional).toBe(true);
    expect(s.find((x) => x.day === 1)?.optional).toBeUndefined();
  });
});

describe('constância da semana', () => {
  const w = (date: string, modalityId: string, extra: Partial<Workout> = {}) => ({ id: date + modalityId, kind: 'workout', createdAt: 1, updatedAt: 1, date, modalityId, ...extra } as unknown as Workout);
  const sessions = sessionsFrom(skeletonFor(consist, 1, 0), {}, () => undefined);
  it('conta o que foi feito, separa o bônus e não cobra o que ainda não chegou', () => {
    // semana de 2030-01-07; hoje é quinta
    const done = [w('2030-01-07', 'mod:musculacao'), w('2030-01-08', 'mod:lpo'), w('2030-01-09', 'mod:ciclismo')];
    // quinta (hoje) ainda não foi cobrada: só segunda e terça, que foram feitas
    expect(weekConsistency(sessions, '2030-01-07', '2030-01-10', done)).toEqual({ done: 2, total: 5, due: 2, bonus: 1 });
  });
  it('sessão de bônus nunca vira falta e treino apagado não conta', () => {
    const done = [w('2030-01-07', 'mod:musculacao', { deleted: 1 })];
    expect(weekConsistency(sessions, '2030-01-07', '2030-01-14', done)).toEqual({ done: 0, total: 5, due: 5, bonus: 0 });
  });
  it('cardio vale como cardio: corrida no lugar do pedal ou o contrário', () => {
    const done = [w('2030-01-13', 'mod:ciclismo')];
    expect(weekConsistency(sessions, '2030-01-07', '2030-01-13', done).done).toBe(1);
  });
});
