import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { totals } from '../../src/domain/nutrition';
import type { Food, MealItem } from '../../src/db/types';

// A soma de alimentação, água e café que vai ao intervals.icu mora na função ritual-svc (arquivo único no servidor).
// O teste lê o trecho marcado, transpila e confere que a conta bate com a do app.
const src = readFileSync('supabase/functions/ritual-svc/index.ts', 'utf8');
const body = src.slice(src.indexOf('/* nutriWellness:início'), src.indexOf('/* nutriWellness:fim */'));
const js = ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = new Function(`${js}; return { nutriWellness, nutriDiff, NW_CAFFEINE_FIELD, enviarCafeina };`)() as {
  enviarCafeina: (call: (path: string, init?: any) => Promise<any>, date: string, mg: number) => Promise<void>;
  nutriWellness: (date: string, recs: any[]) => Record<string, number>;
  nutriDiff: (want: Record<string, number>, have: any) => Record<string, number>;
  NW_CAFFEINE_FIELD: string;
};

const arroz = { id: 'food:a', kind: 'food', name: 'Arroz', type: 'Carboidrato', portions: [], n: { kcal: 128, p: 2.5, c: 28.1, f: 0.2 }, measures: [{ label: '1 colher', grams: 25 }] } as unknown as Food;
const ovo = { id: 'food:o', kind: 'food', name: 'Ovo', type: 'Proteína', portions: [], n: { kcal: 146, p: 13.3, c: 0.6, f: 9.5 }, measures: [{ label: '1 un', grams: 50 }] } as unknown as Food;
const semDados = { id: 'food:x', kind: 'food', name: 'Sem tabela', type: 'Outros', portions: [] } as unknown as Food;
const items1: MealItem[] = [{ foodId: 'food:a', portion: '4 colheres' }, { foodId: 'food:o', portion: '2 un' }];
const items2: MealItem[] = [{ foodId: 'food:a', portion: '150 g', grams: 150 }, { foodId: 'food:x', portion: 'M' }];
const recs = [
  arroz, ovo, semDados,
  { id: 'meal:1', kind: 'meal', date: '2026-12-16', mealType: 'Almoço', items: items1 },
  { id: 'meal:2', kind: 'meal', date: '2026-12-16', mealType: 'Jantar', items: items2 },
  { id: 'meal:3', kind: 'meal', date: '2026-12-15', mealType: 'Almoço', items: items1 },
  { id: 'water:1', kind: 'water', date: '2026-12-16', ml: 500 },
  { id: 'water:2', kind: 'water', date: '2026-12-16', ml: 750 },
  { id: 'caf:1', kind: 'caffeine', date: '2026-12-16', time: '07:30', label: 'Espresso', mg: 80 },
  { id: 'caf:2', kind: 'caffeine', date: '2026-12-16', time: '14:00', label: 'Coado', mg: 110 }
];

const r1 = (x: number) => Math.round(x * 10) / 10;

describe('alimentação, água e café no intervals.icu', () => {
  it('soma o dia igual ao app, em kcal, gramas, litros e mg', () => {
    const app = totals([...items1, ...items2], [arroz, ovo, semDados]).n;
    const w = mod.nutriWellness('2026-12-16', recs);
    expect(w.kcalConsumed).toBe(Math.round(app.kcal));
    expect(w.protein).toBe(r1(app.p));
    expect(w.carbohydrates).toBe(r1(app.c));
    expect(w.fatTotal).toBe(r1(app.f));
    expect(w.hydrationVolume).toBe(1.25);
    expect(w[mod.NW_CAFFEINE_FIELD]).toBe(190);
  });
  it('dia sem registro não manda nada, para não apagar o que já existe', () => {
    expect(mod.nutriWellness('2026-12-10', recs)).toEqual({});
    expect(Object.keys(mod.nutriWellness('2026-12-15', recs)).sort()).toEqual(['carbohydrates', 'fatTotal', 'kcalConsumed', 'protein']);
  });
  it('refeição sem nenhum item calculável não manda zero', () => {
    const soSemDados = [semDados, { id: 'meal:9', kind: 'meal', date: '2026-12-11', mealType: 'Lanche', items: [{ foodId: 'food:x', portion: 'M' }] }];
    expect(mod.nutriWellness('2026-12-11', soSemDados)).toEqual({});
  });
  it('só reenvia o que mudou', () => {
    const want = { kcalConsumed: 1850, protein: 120, hydrationVolume: 2.25 };
    expect(mod.nutriDiff(want, { kcalConsumed: 1850, protein: 110 })).toEqual({ protein: 120, hydrationVolume: 2.25 });
    expect(mod.nutriDiff(want, { ...want })).toEqual({});
  });
});

describe('campo de cafeína no intervals.icu', () => {
  /** Conta de mentira: recusa a cafeína enquanto o campo não existe, como o intervals.icu faz. */
  const conta = (itens: any[], aceitaCriar = true) => {
    const chamadas: string[] = [];
    const dias: Record<string, number> = {};
    const call = async (path: string, init: any = {}) => {
      chamadas.push(`${init.method ?? 'GET'} ${path}`);
      if (path === 'custom-item' && init.method === 'POST') {
        if (!aceitaCriar) throw new Error('intervals.icu respondeu 500: erro');
        itens.push(JSON.parse(init.body));
        return {};
      }
      if (path === 'custom-item') return itens;
      if (!itens.some((i) => i.type === 'INPUT_FIELD' && i.content.code === 'Caffeine')) throw new Error('intervals.icu respondeu 422: {"status":422,"error":"Unrecognized wellness field [Caffeine] for athlete i1"}');
      dias[path] = JSON.parse(init.body).Caffeine;
      return {};
    };
    return { call, chamadas, dias, itens };
  };

  it('conta nova: cria o campo privado uma vez só e envia os dias', async () => {
    const c = conta([]);
    await mod.enviarCafeina(c.call, '2026-12-16', 190);
    await mod.enviarCafeina(c.call, '2026-12-17', 80);
    expect(c.dias).toEqual({ 'wellness/2026-12-16': 190, 'wellness/2026-12-17': 80 });
    expect(c.itens).toHaveLength(1);
    expect(c.itens[0]).toMatchObject({ visibility: 'PRIVATE', content: { code: 'Caffeine', type: 'numeric', units: 'mg' } });
  });
  it('conta que já tem o campo: só envia', async () => {
    const c = conta([{ type: 'INPUT_FIELD', content: { code: 'Caffeine' } }]);
    await mod.enviarCafeina(c.call, '2026-12-16', 190);
    expect(c.chamadas).toEqual(['PUT wellness/2026-12-16']);
  });
  it('campo de atividade com o mesmo código não conta como o do dia', async () => {
    const c = conta([{ type: 'ACTIVITY_FIELD', content: { code: 'Caffeine' } }]);
    await mod.enviarCafeina(c.call, '2026-12-16', 190);
    expect(c.dias['wellness/2026-12-16']).toBe(190);
  });
  it('outro erro não cria nada, e falha ao criar volta como erro', async () => {
    const chamadas: string[] = [];
    await expect(mod.enviarCafeina(async (p) => { chamadas.push(p); throw new Error('intervals.icu respondeu 500: fora do ar'); }, '2026-12-16', 1)).rejects.toThrow(/^intervals.icu respondeu 500/); // passageira: os outros dias seguem
    expect(chamadas).toHaveLength(1);
    await expect(mod.enviarCafeina(conta([], false).call, '2026-12-16', 1)).rejects.toThrow('campo de cafeína indisponível');
    const outro: string[] = [];
    await expect(mod.enviarCafeina(async (p) => { outro.push(p); throw new Error('intervals.icu respondeu 422: {"error":"Invalid value"}'); }, '2026-12-16', 1)).rejects.toThrow('Invalid value');
    expect(outro).toHaveLength(1);
  });
});
