import { describe, expect, it } from 'vitest';
import { addDays, addMonths, fromKey, isoWeekday, monthGrid, toKey, todayKey, weekStart } from '../../src/lib/dates';
import {
  activesTogether, completeTask, habitDoneDates, habitProgress, matchesSearch, moveTask, planFor, plannedSkin,
  plannedTraining, activeTraining, planSaveTarget, trainingPlanFirstDay, suggestTasks, suggestionReason, tasksForDay, daySummary, trainingDay, slotCounts, slotDone
} from '../../src/domain/rules';
import type { Habit, HabitLog, Plan, Product, SuggestionLog, Task, Workout } from '../../src/db/types';

const base = { createdAt: 1, updatedAt: 1 };
const task = (p: Partial<Task>): Task => ({ ...base, id: p.id ?? 't', kind: 'task', title: 'x', categoryId: 'cat:compras', priority: 'media', status: 'pendente', tags: [], subtasks: [], history: [], ...p } as Task);

describe('datas locais', () => {
  it('não desloca o dia perto da meia-noite em Brasília', () => {
    const late = new Date(2026, 9, 19, 23, 59, 0); // 19/10 23:59 local
    expect(toKey(late)).toBe('2026-10-19');
    expect(todayKey(new Date(2026, 9, 20, 0, 1))).toBe('2026-10-20');
  });
  it('ida e volta de chave sem perder dia', () => {
    expect(toKey(fromKey('2026-02-28'))).toBe('2026-02-28');
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
  it('19/10/2026 é segunda; semana começa na segunda', () => {
    expect(isoWeekday('2026-10-19')).toBe(1);
    expect(isoWeekday('2026-10-25')).toBe(7);
    expect(weekStart('2026-10-25')).toBe('2026-10-19');
  });
  it('troca de mês preserva dia válido', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    const g = monthGrid('2026-10-16');
    expect(g[0]).toBe('2026-09-28');
    expect(g.length % 7).toBe(0);
  });
});

describe('planos por dia da semana', () => {
  const products: Product[] = [
    { ...base, id: 'fps', kind: 'product', brand: 'A', name: 'FPS', group: 'fps', area: 'rosto', period: 'am', status: 'em_uso' },
    { ...base, id: 'limp', kind: 'product', brand: 'A', name: 'Gel', group: 'limpeza', area: 'rosto', period: 'ambos', status: 'em_uso' },
    { ...base, id: 'ret', kind: 'product', brand: 'A', name: 'Retinol', group: 'tratamentos', area: 'rosto', period: 'pm', status: 'em_uso', active: true },
    { ...base, id: 'bha', kind: 'product', brand: 'A', name: 'BHA', group: 'tratamentos', area: 'rosto', period: 'pm', status: 'em_uso', active: true },
    { ...base, id: 'hid', kind: 'product', brand: 'A', name: 'Creme', group: 'hidratacao', area: 'rosto', period: 'ambos', status: 'em_uso' },
    { ...base, id: 'outra', kind: 'product', brand: 'A', name: 'De outra pessoa', group: 'hidratacao', area: 'rosto', period: 'ambos', status: 'de_outra' }
  ];
  const plan: Plan = {
    ...base, id: 'p1', kind: 'plan', domain: 'skin', validFrom: '2026-10-01',
    skin: {
      am: { base: ['fps', 'limp', 'hid'], days: {} },
      pm: { base: ['hid', 'limp', 'outra'], days: { 1: { add: ['ret'], remove: [] }, 2: { add: ['bha'], remove: [] }, 3: { add: [], remove: ['hid'] } } },
      recovery: { am: ['limp', 'hid'], pm: ['hid'] }
    }
  };
  it('segunda à noite inclui retinol, ordenado por etapa e sem produto de outra pessoa', () => {
    expect(plannedSkin(plan, '2026-10-19', 'pm', products)).toEqual(['limp', 'ret', 'hid']);
  });
  it('terça à noite tem BHA, não retinol', () => {
    expect(plannedSkin(plan, '2026-10-20', 'pm', products)).toEqual(['limp', 'bha', 'hid']);
  });
  it('remoção vale só no dia configurado', () => {
    expect(plannedSkin(plan, '2026-10-21', 'pm', products)).toEqual(['limp']);
    expect(plannedSkin(plan, '2026-10-22', 'pm', products)).toEqual(['limp', 'hid']);
  });
  it('modo recuperação troca só aquele período', () => {
    expect(plannedSkin(plan, '2026-10-19', 'pm', products, true)).toEqual(['hid']);
    expect(plannedSkin(plan, '2026-10-19', 'am', products)).toEqual(['limp', 'hid', 'fps']);
  });
  it('alerta de conferência só com dois ativos marcados por ela', () => {
    expect(activesTogether(['ret', 'hid'], products)).toEqual([]);
    expect(activesTogether(['ret', 'bha'], products).map((p) => p.id)).toEqual(['ret', 'bha']);
    const corpo = { ...products.find((p) => p.id === 'bha')!, id: 'bhac', area: 'corpo' as const };
    expect(activesTogether(['ret', 'bhac'], [...products, corpo])).toEqual([]);
  });
  it('versão vigente respeita a data: o passado mantém o plano antigo', () => {
    const v2: Plan = { ...plan, id: 'p2', validFrom: '2026-11-01', skin: { ...plan.skin!, pm: { base: ['hid'], days: {} } } };
    expect(planFor([plan, v2], 'skin', '2026-10-19')?.id).toBe('p1');
    expect(planFor([plan, v2], 'skin', '2026-11-02')?.id).toBe('p2');
    expect(planFor([plan, v2], 'skin', '2026-09-30')).toBeUndefined();
  });
  it('salvar plano antigo cria nova versão a partir de hoje', () => {
    expect(planSaveTarget(plan, '2026-10-16')).toEqual({ mode: 'create', validFrom: '2026-10-16' });
    expect(planSaveTarget({ ...plan, validFrom: '2026-10-16' }, '2026-10-16')).toEqual({ mode: 'update', id: 'p1' });
    expect(planSaveTarget(undefined, '2026-10-16')).toEqual({ mode: 'create', validFrom: '2026-10-16' });
  });
  it('plano de treino aprovado depois do treino do dia começa amanhã', () => {
    expect(trainingPlanFirstDay('2026-10-21', [])).toBe('2026-10-21');
    expect(trainingPlanFirstDay('2026-10-21', [{ date: '2026-10-20' }, { date: '2026-10-21', deleted: 1 }])).toBe('2026-10-21');
    expect(trainingPlanFirstDay('2026-10-21', [{ date: '2026-10-21' }])).toBe('2026-10-22');
    // Com plano que começou hoje, a versão nova nasce amanhã e hoje continua no plano de hoje.
    expect(planSaveTarget({ ...plan, validFrom: '2026-10-21' }, '2026-10-22')).toEqual({ mode: 'create', validFrom: '2026-10-22' });
  });
  it('treino de segunda, quarta e sexta', () => {
    const tp: Plan = { ...base, id: 'tp', kind: 'plan', domain: 'training', validFrom: '2026-10-01', training: { 1: ['musc'], 3: ['musc'], 5: ['musc'] } };
    expect(plannedTraining(tp, '2026-10-19')).toEqual(['musc']);
    expect(plannedTraining(tp, '2026-10-20')).toEqual([]);
    // avulso combinado com a treinadora entra só naquele dia
    expect(plannedTraining(tp, '2026-10-20', [{ date: '2026-10-20', ref: 'pedal-x' }, { date: '2026-10-21', ref: 'outro' }])).toEqual(['pedal-x']);
    expect(plannedTraining(tp, '2026-10-19', [{ date: '2026-10-19', ref: 'musc' }, { date: '2026-10-19', ref: 'gone', deleted: 1 }])).toEqual(['musc']);
    expect(plannedTraining(tp, '2026-10-23')).toEqual(['musc']);
  });
});

describe('hábitos sem duplicação', () => {
  const musc: Habit = { ...base, id: 'h', kind: 'habit', title: 'Musculação', freq: 'semanal', target: 3, modalityId: 'mod:musculacao', priority: 'alta', order: 1 };
  const w = (date: string): Workout => ({ ...base, id: 'w' + date, kind: 'workout', date, modalityId: 'mod:musculacao', duration: 45 });
  const l = (date: string): HabitLog => ({ ...base, id: 'l' + date, kind: 'hlog', habitId: 'h', date, done: true });
  it('treino + marcação no mesmo dia contam uma vez', () => {
    const p = habitProgress(musc, '2026-10-19', [l('2026-10-19')], [w('2026-10-19')]);
    expect(p.count).toBe(1);
  });
  it('dois treinos no mesmo dia contam uma vez', () => {
    expect(habitDoneDates(musc, '2026-10-19', '2026-10-25', [], [w('2026-10-19'), { ...w('2026-10-19'), id: 'x' }])).toEqual(['2026-10-19']);
  });
  it('conta a semana de segunda a domingo, qualquer dia', () => {
    const p = habitProgress(musc, '2026-10-22', [l('2026-10-20')], [w('2026-10-19'), w('2026-10-25'), w('2026-10-26')]);
    expect(p.count).toBe(3);
    expect(p.target).toBe(3);
  });
});

describe('tarefas', () => {
  it('prioridade não vira data: tarefa sem dia não aparece no dia', () => {
    const t = task({ id: 'a', priority: 'alta' });
    expect(tasksForDay([t], '2026-10-19')).toEqual([]);
  });
  it('escolher dia, concluir e manter histórico', () => {
    let t = task({ id: 'a' });
    t = { ...t, ...moveTask(t, '2026-10-19') };
    expect(tasksForDay([t], '2026-10-19').map((x) => x.id)).toEqual(['a']);
    t = { ...t, ...completeTask(t, '2026-10-19') };
    expect(t.completedDate).toBe('2026-10-19');
    expect(t.history.length).toBe(2);
    expect(tasksForDay([t], '2026-10-19')[0].status).toBe('concluida');
    expect(tasksForDay([t], '2026-10-20')).toEqual([]);
  });
  it('busca ignora acento e encontra por etiqueta', () => {
    const t = task({ title: 'Comprar conjunto novo de treino', tags: ['roupa'] });
    expect(matchesSearch(t, 'roupa')).toBe(true);
    expect(matchesSearch(t, 'TREINO conjunto')).toBe(true);
    expect(matchesSearch(task({ title: 'Ir à farmácia' }), 'a farmacia')).toBe(true);
    expect(matchesSearch(t, 'sapato')).toBe(false);
  });
});

describe('sugestão de tarefas', () => {
  const ts = [
    task({ id: 'b', title: 'Baixa', priority: 'baixa' }),
    task({ id: 'a', title: 'Alta', priority: 'alta' }),
    task({ id: 'm', title: 'Média', priority: 'media' }),
    task({ id: 'c', title: 'Concluída', priority: 'alta', status: 'concluida' })
  ];
  it('ordena por prioridade e ignora concluídas', () => {
    expect(suggestTasks(ts, [], '2026-10-19').map((t) => t.id)).toEqual(['a', 'm', 'b']);
  });
  it('"agora não" tira a tarefa só daquele dia', () => {
    const logs: SuggestionLog[] = [{ ...base, id: 's', kind: 'suggestion', taskId: 'a', date: '2026-10-19', action: 'adiada' }];
    expect(suggestTasks(ts, logs, '2026-10-19')[0].id).toBe('m');
    expect(suggestTasks(ts, logs, '2026-10-20')[0].id).toBe('a');
  });
  it('não sugere o que já está no dia e respeita "sem gastar"', () => {
    const t2 = [...ts, task({ id: 'caro', priority: 'alta', costEst: 500 })];
    expect(suggestTasks(t2, [], '2026-10-19', { money: 'sem_gastar' }).map((t) => t.id)).not.toContain('caro');
    const planned = [task({ id: 'a', priority: 'alta', plannedDate: '2026-10-19' })];
    expect(suggestTasks(planned, [], '2026-10-19')).toEqual([]);
  });
  it('justificativa só com dados reais', () => {
    expect(suggestionReason(task({ priority: 'alta' }), 'Alta')).toBe('Prioridade alta.');
    expect(suggestionReason(task({ priority: 'alta', nextStep: 'Pedir orçamento' }), 'Alta')).toBe('Prioridade alta. Para começar: pedir orçamento.');
  });
});

describe('resumo do dia', () => {
  it('conta apenas áreas registradas', () => {
    expect(daySummary({ skinAm: true, skinPm: false, food: true, training: false, habits: false })).toEqual({ done: 2, total: 5 });
  });
});

describe('treino trocado não é treino pulado', () => {
  // Sábado 2026-11-07 (isoWeekday 6): musculação e pedal no plano.
  const plan = { ...base, id: 'p', kind: 'plan', domain: 'training', validFrom: '2026-01-01', training: { 6: ['musc', 'pedal'] } } as unknown as Plan;
  const tmpls = [{ id: 'musc', modalityId: 'mod:musculacao' }, { id: 'pedal', modalityId: 'mod:ciclismo' }, { id: 'lpo', modalityId: 'mod:lpo' }];
  const d = '2026-11-07';
  const skip = (ref: string) => ({ date: d, domain: 'training', ref });
  const st = (r: ReturnType<typeof trainingDay>) => Object.fromEntries(r.map((x) => [x.id, x.status]));

  it('aula de LPO no lugar da musculação: musculação trocada, fora da conta', () => {
    const r = trainingDay(plan, d, [{ date: d, domain: 'training', ref: 'lpo' }], [skip('musc')], [], tmpls);
    expect(st(r)).toEqual({ musc: 'trocado', pedal: 'pendente', lpo: 'pendente' });
    expect(r.find((x) => x.id === 'musc')!.byTemplate).toBe('lpo');
    expect(r.filter(slotCounts).map((x) => x.id)).toEqual(['pedal', 'lpo']);
  });

  it('pedal que mudou de dia: sai do sábado sem contar como falta e conta uma vez só, no domingo', () => {
    const sun = '2026-11-08';
    const skips = [{ date: d, domain: 'training', ref: 'pedal', movedTo: sun }];
    const extras = [{ date: sun, domain: 'training', ref: 'pedal' }];
    const sat = trainingDay(plan, d, extras, skips, [], tmpls);
    expect(st(sat)).toEqual({ musc: 'pendente', pedal: 'trocado' });
    expect(sat.find((x) => x.id === 'pedal')!.movedTo).toBe(sun);
    expect(sat.filter(slotCounts).map((x) => x.id)).toEqual(['musc']);
    // feito no sábado mesmo assim (antes de mudar de ideia): o treino feito vale
    const w = [{ id: 'w1', date: d, modalityId: 'mod:ciclismo' }];
    expect(st(trainingDay(plan, d, extras, skips, w, tmpls)).pedal).toBe('feito');
    const dom = trainingDay(plan, sun, extras, [], [], tmpls);
    expect(dom.map((x) => x.id)).toEqual(['pedal']);
    expect(dom.filter(slotCounts)).toHaveLength(1);
  });

  it('pulou sem nada no lugar: continua riscado', () => {
    expect(st(trainingDay(plan, d, [], [skip('musc')], [], tmpls))).toEqual({ musc: 'pulado', pedal: 'pendente' });
  });

  it('fez outro treino fora do plano: o pulado vira troca; o mesmo treino não cobre dois', () => {
    const w = [{ id: 'w1', date: d, modalityId: 'mod:corrida' }];
    const r = trainingDay(plan, d, [], [skip('musc'), skip('pedal')], w, tmpls);
    expect(st(r)).toEqual({ musc: 'trocado', pedal: 'pulado' });
    expect(r[0].byWorkout).toBe('w1');
    // na semana: a troca conta uma vez, cumprida; o pedal pulado conta e não foi feito
    expect(r.filter(slotCounts)).toHaveLength(2);
    expect(r.filter(slotDone)).toHaveLength(1);
  });

  it('o treino feito vai para o planejado que valia, não para o pulado', () => {
    const w = [{ id: 'w1', date: d, modalityId: 'mod:lpo' }];
    const r = trainingDay(plan, d, [{ date: d, domain: 'training', ref: 'lpo' }], [skip('musc')], w, tmpls);
    expect(st(r)).toEqual({ musc: 'trocado', pedal: 'pendente', lpo: 'feito' });
  });

  it('a troca pulada depois: some o original e fica riscada só a troca', () => {
    const r = trainingDay(plan, d, [{ date: d, domain: 'training', ref: 'lpo' }], [skip('musc'), skip('lpo')], [], tmpls);
    expect(st(r)).toEqual({ musc: 'trocado', pedal: 'pendente', lpo: 'pulado' });
  });
});

describe('avulso cancelado sai de vez', () => {
  const plan = { ...base, id: 'p', kind: 'plan', domain: 'training', validFrom: '2026-01-01', training: { 6: ['musc'] } } as unknown as Plan;
  const tmpls = [{ id: 'musc', modalityId: 'mod:musculacao' }, { id: 'tiros', modalityId: 'mod:ciclismo', oneOff: '2026-11-07' }, { id: 'pedal', modalityId: 'mod:ciclismo' }];
  const d = '2026-11-07';
  const ex = (ref: string) => ({ date: d, domain: 'training', ref });
  const sk = (ref: string) => ({ date: d, domain: 'training', ref });

  it('treino montado só para o dia e depois cancelado não aparece nem conta na semana', () => {
    const r = trainingDay(plan, d, [ex('tiros')], [sk('tiros')], [], tmpls);
    expect(r.map((x) => x.id)).toEqual(['musc']);
    expect(r.filter(slotCounts)).toHaveLength(1);
  });

  it('treino do plano trazido de outro dia e cancelado continua como não realizado', () => {
    const r = trainingDay(plan, d, [ex('pedal')], [sk('pedal')], [], tmpls);
    expect(r.find((x) => x.id === 'pedal')!.status).toBe('pulado');
  });
});

import { sameSession, existingSession, clashes } from '../../src/domain/trainingOps';
describe('não duplicar treino que já existe', () => {
  const musc = { id: 'musc-b', name: 'Musculação B · Corpo todo', modalityId: 'mod:musculacao' };
  const copia = { id: 'copia', name: 'Musculação B · Corpo todo', modalityId: 'mod:musculacao', oneOff: '2026-11-20', archived: true };
  const tiros = { id: 'tiros', name: 'Tiros', modalityId: 'mod:ciclismo', steps: [{ label: 'a', minutes: 5, pct: 60 }] };
  it('pedido da mesma musculação reaproveita o modelo do plano, não a cópia', () => {
    expect(existingSession({ name: 'musculação b · corpo  todo', modalityId: 'mod:musculacao' }, ['musc-b'], [copia, musc])?.id).toBe('musc-b');
  });
  it('pedal com blocos diferentes é outra sessão', () => {
    expect(sameSession({ ...tiros, steps: [{ label: 'a', minutes: 6, pct: 60 }] }, tiros)).toBe(false);
    expect(sameSession({ ...tiros }, tiros)).toBe(true);
  });
  it('musculação e LPO no mesmo dia se chocam; pedal e LPO não', () => {
    expect(clashes({ id: 'a', modalityId: 'mod:lpo' }, { id: 'b', modalityId: 'mod:musculacao' })).toBe(true);
    expect(clashes({ id: 'a', modalityId: 'mod:lpo' }, { id: 'b', modalityId: 'mod:ciclismo' })).toBe(false);
  });
});

describe('treino que vale no dia (regra das leituras da IA)', () => {
  const tp = { ...base, id: 'p', kind: 'plan', domain: 'training', validFrom: '2026-01-01', training: { 6: ['musc', 'pedal'] } } as unknown as Plan;
  const sab = '2026-10-24';
  it('treino trocado ou pulado sai; avulso que entrou fica', () => {
    const extras = [{ date: sab, domain: 'training', ref: 'lpo' }];
    const skips = [{ date: sab, domain: 'training', ref: 'musc' }];
    expect(activeTraining(tp, sab, extras, skips)).toEqual(['pedal', 'lpo']);
  });
  it('pulo de outro dia, de outra área ou desfeito não tira nada', () => {
    const skips = [
      { date: '2026-10-23', domain: 'training', ref: 'musc' },
      { date: sab, domain: 'food', ref: 'musc' },
      { date: sab, domain: 'training', ref: 'pedal', deleted: 1 as const }
    ];
    expect(activeTraining(tp, sab, [], skips)).toEqual(['musc', 'pedal']);
  });
});
