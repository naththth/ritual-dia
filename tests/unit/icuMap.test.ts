import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { cycleInfo, cycleStats } from '../../src/domain/cycle';
import { addDays } from '../../src/lib/dates';

// Conversões entre o Ritual e o intervals.icu moram na função ritual-svc (arquivo único no servidor).
// O teste lê o trecho marcado, transpila e testa exatamente o código que vai ao servidor.
const src = readFileSync('supabase/functions/ritual-svc/index.ts', 'utf8');
const body = src.slice(src.indexOf('/* icuMap:início'), src.indexOf('/* icuMap:fim */'));
const js = ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = new Function(`${js}; return { moodToIcu, wellnessExtras, activityExtras, bestPower, activityComment, activityFor, dayWeight, fuelComment, cycleEstimate };`)() as Record<string, (...a: any[]) => any>;

describe('Ritual e intervals.icu', () => {
  it('fase do ciclo estimada é a mesma conta do app, sem inventar menstruação', () => {
    const run = (first: string) => [0, 1, 2, 3, 4].map((n) => addDays(first, n));
    const bleed = [...run('2026-01-05'), ...run('2026-02-02'), ...run('2026-03-02')];
    const days = bleed.map((date) => ({ id: `cycle:${date}`, date, flow: 'medio', symptoms: [] }));
    const stats = cycleStats(days as any);
    const icu: Record<string, string> = { folicular: 'FOLLICULAR', ovulatoria: 'OVULATING', lutea: 'LUTEAL' };
    for (let n = 0; n < 31; n++) {
      const d = addDays('2026-03-02', n);
      const info = cycleInfo(d, stats)!;
      expect(mod.cycleEstimate(d, bleed)).toBe(info.late ? undefined : icu[info.phase!]);
    }
    expect(mod.cycleEstimate('2026-03-15', bleed)).toBe('OVULATING');
    expect(mod.cycleEstimate('2026-03-15', bleed, { hormonalContraception: true })).toBeUndefined();
    expect(mod.cycleEstimate('2026-03-15', [])).toBeUndefined();
  });
  it('check-in vira fadiga e humor baixo; ansiedade não vira estresse (1 = melhor, 4 = pior)', () => {
    const moods = [
      { date: '2026-12-16', period: 'pm', energy: 0, anxiety: 4, mood: -2 },
      { date: '2026-12-16', period: 'am', energy: 4, anxiety: 0, mood: 3 },
      { date: '2026-12-15', period: 'pm', energy: 2, anxiety: 2, mood: -1 },
      { date: '2026-12-12', period: 'am', mood: -3 },
      { date: '2026-12-14', period: 'am', wake: 'cansada', tags: [] }
    ];
    expect(mod.moodToIcu('2026-12-16', moods)).toEqual({ fatigue: 1 });
    expect(mod.moodToIcu('2026-12-15', moods)).toEqual({ fatigue: 3, mood: 3 });
    expect(mod.moodToIcu('2026-12-12', moods)).toEqual({ mood: 4 });
    expect(mod.moodToIcu('2026-12-14', moods)).toEqual({ fatigue: 3 });
    expect(mod.moodToIcu('2026-12-13', moods)).toEqual({});
  });
  it('versão geral: a mente vai de ótima (1) a difícil (4), sem mexer no humor de quem acompanha oscilação', () => {
    const v = (mente: number, x = {}) => mod.moodToIcu('2026-12-17', [{ date: '2026-12-17', period: 'am', mente, ...x }]);
    expect([5, 4, 3, 2, 1].map((n) => v(n).mood)).toEqual([1, 2, 3, 4, 4]);
    expect(v(5, { mood: 3 })).toEqual({});
  });
  it('respostas de corpo vão como estão, e a fadiga respondida vale sobre a energia', () => {
    const m = [{ date: '2026-12-17', period: 'am', sleepQuality: 2, soreness: 3, fatigue: 2, stress: 1, motivation: 4, injury: 1, energy: 0 }];
    expect(mod.moodToIcu('2026-12-17', m)).toEqual({ sleepQuality: 2, soreness: 3, fatigue: 2, stress: 1, motivation: 4, injury: 1 });
  });
  it('dia sem pesagem repete o último peso, sem passar por cima de pesagem', () => {
    expect(mod.dayWeight(undefined, {}, 86)).toEqual({ kg: 86, carried: true });
    expect(mod.dayWeight(undefined, { weight: 87 }, 86, [87])).toEqual({ kg: 86, carried: true });
    expect(mod.dayWeight(undefined, { weight: 85.4 }, 86)).toEqual({});
    expect(mod.dayWeight({ weight: 85, weightManual: true }, { weight: 86 }, 86)).toEqual({ kg: 85 });
    expect(mod.dayWeight({ weight: 85 }, { weight: 86 }, 86)).toEqual({});
    expect(mod.dayWeight(undefined, {}, undefined)).toEqual({});
  });
  it('comida do treino vira mensagem própria, com o carboidrato', () => {
    expect(mod.fuelComment({ fuel: ' banana ', carbsIn: 27 })).toBe('Ritual, no treino: banana (27 g de carboidrato)');
    expect(mod.fuelComment({ carbsIn: 30 })).toBeUndefined();
  });
  it('wellness traz só os campos que vieram', () => {
    expect(mod.wellnessExtras({ spO2: 96, avgSleepingHR: 51.5, vo2max: null, menstrualPhasePredicted: 'LUTEAL', rampRate: 3.2 }))
      .toEqual({ spO2: 96, sleepingHR: 51.5, cyclePhasePredicted: 'LUTEAL', rampRate: 3.2 });
  });
  it('treino: zonas em minutos, desacoplamento, eficiência e FTP estimado', () => {
    const x = mod.activityExtras({ icu_zone_times: [{ id: 'Z1', secs: 600 }, { id: 'Z2', secs: 1830 }, { id: 'SS', secs: 300 }], icu_hr_zone_times: [120, 1500, 0], decoupling: 3.456, icu_efficiency_factor: 1.2345, icu_rolling_ftp: 201.4, carbs_used: 85 });
    expect(x).toEqual({ zones: { Z1: 10, Z2: 31 }, hrZones: { Z1: 2, Z2: 25, Z3: 0 }, decoupling: 3.5, ef: 1.23, eftp: 201, carbsUsed: 85 });
    expect(mod.activityExtras({})).toEqual({});
  });
  it('aula que recebeu os dados do relógio acha a atividade pelo horário', () => {
    const acts = [{ id: 'i1', start_date: '2026-12-15T22:00:00Z' }];
    expect(mod.activityFor('workout:icu:i1', {}, acts)).toBe(acts[0]);
    expect(mod.activityFor('workout:abc', { startTime: '2026-12-15T22:02:00Z' }, acts)).toBe(acts[0]);
    expect(mod.activityFor('workout:abc', { startTime: '2026-12-15T20:00:00Z' }, acts)).toBeUndefined();
    expect(mod.activityFor('workout:abc', {}, acts)).toBeUndefined();
  });
  it('melhores potências pelos tempos-chave', () => {
    expect(mod.bestPower({ secs: [1, 5, 60, 300, 1200], values: [600, 550.4, 320, 240, 205.6] })).toEqual({ '5s': 550, '1min': 320, '5min': 240, '20min': 206 });
  });
  it('comentário do treino leva a marca do Ritual e junta sensação e nota', () => {
    expect(mod.activityComment({ feeling: 'Pernas pesadas', note: ' agachamento travou ' })).toBe('Ritual: Pernas pesadas - agachamento travou');
    expect(mod.activityComment({ feeling: '  ' })).toBeUndefined();
  });
});
