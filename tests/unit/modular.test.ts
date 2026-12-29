import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { TODOS, acompDe, alternar, barraDe, comAcomp, habitosNoHoje, moduloDaRota, modulosDe, planoDoProfissional } from '../../src/domain/modulos';
import { PALETAS } from '../../src/domain/paletas';
import { lerRegistros, type Base } from '../../src/domain/captura';
import { listaDeCompras, quantidade } from '../../src/domain/compras';
import { naMeta, resumoRastro } from '../../src/domain/rastreadores';

describe('módulos', () => {
  it('sem escolha, tudo ligado e a barra de sempre', () => {
    expect(modulosDe({ tratamento: 'f' } as any).size).toBe(TODOS.length);
    expect(modulosDe({} as any).size).toBe(TODOS.length - 1); // o ciclo, só para mulheres
    expect(barraDe({} as any)).toEqual(['treino', 'dieta', 'pele']);
  });
  it('só dieta e notícias', () => {
    const s = { modules: ['pauta', 'dieta'] } as any;
    expect(barraDe(s)).toEqual(['dieta', 'pauta']);
    expect(modulosDe(s).has('treino')).toBe(false);
  });
  it('desligar tira da barra e religar devolve a área', () => {
    const a = alternar({ bar: ['treino', 'mente'] } as any, 'treino');
    expect(a.modules).not.toContain('treino');
    expect(a.bar).toEqual(['mente']);
    expect(alternar(a as any, 'treino').modules).toEqual(TODOS);
  });
  it('rota conhece o dono, sem confundir prefixos', () => {
    expect(moduloDaRota('/alimentacao/plano')).toBe('dieta');
    expect(moduloDaRota('/ritual/am')).toBe('mente');
    expect(moduloDaRota('/peso')).toBeUndefined();
    expect(moduloDaRota('/listas')).toBe('tarefas');
  });
  it('quem só rastreia vê hábitos no Hoje', () => {
    expect(habitosNoHoje(new Set(['habitos', 'pauta']))).toBe(true);
    expect(habitosNoHoje(new Set(TODOS))).toBe(false);
  });
});

describe('quem define o plano', () => {
  it('aproveita o que o perfil já dizia', () => {
    expect(acompDe({ profile: { diet: { restrictions: [], followsNutritionist: true } } } as any, 'dieta')).toEqual({ modo: 'pro' });
    expect(acompDe({ profile: {} } as any, 'treino')).toBeUndefined();
  });
  it('trocar para IA tira o profissional do perfil também', () => {
    const s = comAcomp({ profile: { health: { professionals: ['Nutricionista', 'Dermatologista'], meds: [] } } } as any, 'dieta', { modo: 'ia' });
    expect(s.profile?.health?.professionals).toEqual(['Dermatologista']);
    expect(s.profile?.diet?.followsNutritionist).toBe(false);
  });
  it('o plano só vai para a IA quando é de um profissional', () => {
    expect(planoDoProfissional({ acomp: { treino: { modo: 'pro', plano: 'Seg: agachamento 4x6' } } } as any, 'training')?.texto).toContain('4x6');
    expect(planoDoProfissional({ acomp: { treino: { modo: 'ia', plano: 'antigo' } } } as any, 'training')).toBeUndefined();
  });
});

describe('escolhas enviadas à IA', () => {
  const bloco = (f: string) => { const s = readFileSync(`supabase/functions/ritual-${f}/index.ts`, 'utf8'); return s.slice(s.indexOf('/* escolhas:início'), s.indexOf('/* escolhas:fim */')); };
  it('é o mesmo bloco nas três funções e cobre todos os módulos', () => {
    expect(bloco('mind')).toBe(bloco('ai'));
    expect(bloco('plan')).toBe(bloco('ai'));
    const js = ts.transpileModule(bloco('ai'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const m = new Function(`${js}; return { escolhas, MODULO_NOME };`)() as any;
    expect(Object.keys(m.MODULO_NOME).sort()).toEqual([...TODOS].sort());
    expect(m.escolhas({})).toBe('');
    const t = m.escolhas({ modules: ['dieta'], acomp: { dieta: { modo: 'pro' } } });
    expect(t).toContain('Treino');
    expect(t).toContain('Dieta: ela tem nutricionista');
  });
});

describe('paletas', () => {
  const css = readFileSync('src/styles/app.css', 'utf8') + readFileSync('src/styles/paletas.css', 'utf8');
  const vars = (id: string) => { const sel = id === 'terra' ? ':root {' : `:root[data-paleta='${id}'] {`; const i = css.indexOf(sel); return Object.fromEntries([...css.slice(i, css.indexOf('}', i)).matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]])); };
  const L = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const C = (a: string, b: string) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  it.each(PALETAS.map((p) => p.id))('%s: completa e legível', (id) => {
    const v = vars(id);
    expect(Object.keys(v).sort()).toEqual(Object.keys(vars('terra')).sort().filter((k) => k in v || !(['alert', 'ok'].includes(k) || k.startsWith('mac-'))));
    for (const [f, b] of [['ink', 'paper'], ['ink-2', 'paper'], ['ink-2', 'card'], ['wine-ink', 'wine'], ['rose-ink', 'rose'], ['honey-ink', 'honey'], ['blue-ink', 'blue'], ['olive-ink', 'olive'], ['lilac-ink', 'lilac'], ['plum-ink', 'plum'], ['nav-ink', 'ink']]) expect(C(v[f], v[b]), `${f} em ${b}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('tema escuro', () => {
  const css = readFileSync('src/styles/escuro.css', 'utf8');
  const L = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const C = (a: string, b: string) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  it.each(PALETAS.map((p) => p.id))('%s: legível', (id) => {
    const i = css.indexOf(`:root${id === 'terra' ? '' : `[data-paleta='${id}']`}[data-tema='escuro'] {`);
    expect(i).toBeGreaterThanOrEqual(0);
    const v = Object.fromEntries([...css.slice(i, css.indexOf('}', i)).matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
    for (const [f, b] of [['ink', 'paper'], ['ink', 'card'], ['ink-2', 'paper'], ['ink-2', 'card'], ['ink-2', 'paper-2'], ['wine', 'paper'], ['wine', 'card'], ['wine-ink', 'wine'], ['paper', 'ink'], ['rose-ink', 'rose'], ['honey-ink', 'honey'], ['blue-ink', 'blue'], ['blue-soft', 'blue-ink'], ['olive-ink', 'olive'], ['lilac-ink', 'lilac'], ['peach-ink', 'peach'], ['plum-ink', 'plum'], ['alert', 'paper']]) expect(C(v[f], v[b]), `${f} em ${b}`).toBeGreaterThanOrEqual(4.5);
  });
});

it('cada paleta escura tem as próprias cores', () => {
  const css = readFileSync('src/styles/escuro.css', 'utf8');
  const wine = PALETAS.map((p) => css.match(new RegExp(`:root${p.id === 'terra' ? '' : `\\[data-paleta='${p.id}'\\]`}\\[data-tema='escuro'\\] \\{[^}]*--wine: (#\\w+)`))?.[1]);
  expect(new Set(wine).size).toBe(PALETAS.length);
});

describe('registrar numa frase', () => {
  const b: Base = { hoje: '2026-12-25', foods: [{ id: 'f1', name: 'Arroz' } as any], mealTypes: [{ id: 'almoco', label: 'Almoço' }], modalities: [{ id: 'mod:corrida', name: 'Corrida' }], habits: [], trackers: [{ id: 't1', nome: 'Dor', tipo: 'escala' } as any], on: new Set(TODOS) };
  it('aceita só o que existe e é plausível', () => {
    const r = lerRegistros({ registros: [
      { tipo: 'agua', ml: 500 }, { tipo: 'agua', ml: -2 }, { tipo: 'agua', ml: null }, { tipo: 'treino', modalidade_id: 'inventada', minutos: 30 }, { tipo: 'treino', modalidade_id: 'mod:corrida', minutos: 32, km: 5 },
      { tipo: 'refeicao', refeicao: 'almoco', itens: [{ alimento_id: 'f1', gramas: 120 }, { alimento_id: null, nome: 'Farofa', gramas: 30, por_100g: { kcal: 400, p: 5, c: 60, g: 15 } }, { alimento_id: 'nao-existe', gramas: 10 }] },
      { tipo: 'rastreador', rastreador_id: 't1', valor: 0 }, { tipo: 'apagar_tudo' }, { tipo: 'peso', kg: 9000 }
    ] }, b);
    expect(r.map((x) => x.tipo)).toEqual(['agua', 'treino', 'refeicao', 'rastreador']);
    expect((r[2] as any).itens.map((i: any) => i.nome)).toEqual(['Arroz', 'Farofa']);
  });
  it('sem dia na frase, vale o dia aberto na tela; dia dito na frase e dia que não chegou respeitam o calendário', () => {
    const agua = (dia?: string, data?: string) => (lerRegistros({ registros: [{ tipo: 'agua', ml: 200, data }] }, { ...b, dia })[0] as any).data;
    expect(agua('2026-12-24')).toBe('2026-12-24');
    expect(agua('2026-12-24', '2026-12-23')).toBe('2026-12-23');
    expect(agua('2026-12-26')).toBe('2026-12-25');
    expect(agua()).toBe('2026-12-25');
  });
  it('data fora da última semana cai em hoje e módulo desligado não registra', () => {
    expect((lerRegistros({ registros: [{ tipo: 'agua', ml: 200, data: '2020-01-01' }] }, b)[0] as any).data).toBe('2026-12-25');
    expect(lerRegistros({ registros: [{ tipo: 'agua', ml: 200 }] }, { ...b, on: new Set(['treino']) })).toEqual([]);
    expect(lerRegistros(null, b)).toEqual([]);
    const t = (data: string, hora: string) => lerRegistros({ registros: [{ tipo: 'tarefa', titulo: 'X', data, hora }] }, b)[0] as any;
    expect(t('2027-99-99', '10:00')).toMatchObject({ data: undefined, hora: undefined });
    expect(t('2027-02-30', '10:00').data).toBeUndefined();
    expect(t('2026-12-28', '99:99')).toMatchObject({ data: '2026-12-28', hora: undefined });
  });
});

describe('compras e rastreadores', () => {
  it('soma a semana, respeita a refeição pulada e não inventa peso', () => {
    const plano = { id: 'p', kind: 'plan', domain: 'food', validFrom: '2026-12-01', food: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, { almoco: 'm1' }])) } as any;
    const m1 = { id: 'm1', items: [{ foodId: 'f1', portion: '150 g' }, { foodId: 'f2', portion: 'M' }] } as any;
    const foods = [{ id: 'f1', name: 'Frango', type: 'Proteínas' }, { id: 'f2', name: 'Salada', type: 'Verduras' }] as any;
    const l = listaDeCompras('2026-12-21', [plano], [m1], foods, [], [{ domain: 'food', date: '2026-12-22', ref: 'almoco' } as any]);
    expect(l.map(quantidade)).toEqual(['900 g', '6 vezes']);
  });
  it('dia sem registro não vira zero e o teto conta ao contrário', () => {
    const t = { id: 't', nome: 'Tela', tipo: 'numero', unidade: 'h', meta: 3, teto: true } as any;
    const r = resumoRastro(t, [{ trackerId: 't', date: '2026-12-20', valor: 2 }, { trackerId: 't', date: '2026-12-21', valor: 5 }], '2026-12-01', '2026-12-25');
    expect(r).toMatchObject({ dias: 2, media: 3.5, ok: 1 });
    expect(naMeta(t, undefined)).toBeUndefined();
  });
});
