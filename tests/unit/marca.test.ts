import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { beforeEach, describe, expect, it } from 'vitest';
import { comparar, guardarNumeros, limpar, linkDoPost, noMarco, pendentes } from '../../src/domain/marca';
import { DO_RELOGIO, modalidadeDoRelogio } from '../../src/domain/esportes';
import { create, db, get } from '../../src/db/db';

const src = readFileSync('supabase/functions/ritual-svc/index.ts', 'utf8');
const trecho = (n: string) => ts.transpileModule(src.slice(src.indexOf(`/* ${n}:início`), src.indexOf(`/* ${n}:fim */`)), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const post = (id: string, x: object) => ({ id, kind: 'post', title: id, status: 'publicado', deleted: 0, dirty: 0, createdAt: 1, updatedAt: 1, ...x }) as any;
const HOJE = '2026-12-21';

describe('posts do LinkedIn', () => {
  beforeEach(() => db.records.clear());
  const casos = [
    post('hoje', { status: 'agendado', date: HOJE }), post('amanha', { status: 'agendado', date: '2026-12-22' }), post('atrasado', { status: 'agendado', date: '2026-12-18' }),
    post('d2', { date: '2026-12-19' }), post('d7', { date: '2026-12-14', medidas: [{ date: '2026-12-16', dias: 2, numeros: { impressoes: 10 } }], metrics: { impressoes: 10 } }),
    post('feito', { date: '2026-12-14', medidas: [{ date: HOJE, dias: 7, numeros: {} }] }), post('pulado', { date: '2026-12-19', semMedir: [2] }), post('de-fora', { date: '2026-12-14', metrics: { impressoes: 5 } }), post('ontem', { date: '2026-12-20' })
  ];
  it('pergunta só o que cabe hoje, o mais antigo primeiro', () => {
    expect(pendentes(casos, HOJE).map((p) => [p.post.id, p.marco])).toEqual([['atrasado', undefined], ['hoje', undefined], ['d7', 7], ['d2', 2]]);
  });
  it('o lembrete do servidor segue a mesma regra', () => {
    const f = new Function(`${trecho('posts')}; return lembretesDePosts;`)();
    expect(f(casos, HOJE).map((x: any) => x.key).sort()).toEqual(['post-d2-2', 'post-d7-7', 'post-hoje']);
  });
  it('guarda cada medição com a idade do post e fica com a mais recente', async () => {
    await create('post', { id: 'post:a', title: 'A', status: 'publicado', date: '2026-12-14' } as any);
    await guardarNumeros('post:a', { impressoes: 100, reacoes: 3 }, '2026-12-16');
    await guardarNumeros('post:a', { impressoes: 400 }, HOJE);
    await guardarNumeros('post:a', { impressoes: 420 }, HOJE);
    await guardarNumeros('post:a', { comentarios: 2 }, HOJE); // completar depois não apaga o que já estava
    const p = (await get<'post'>('post:a'))!;
    expect(p.metrics).toEqual({ impressoes: 420, reacoes: 3, comentarios: 2 });
    expect(p.medidas?.map((m) => [m.dias, m.numeros.impressoes])).toEqual([[2, 100], [7, 420]]);
    expect(noMarco(p, 2)?.impressoes).toBe(100);
    expect(noMarco(p, 7)).toEqual({ impressoes: 420, comentarios: 2 });
    expect(noMarco({ ...p, date: '2026-12-10' }, 7)).toBeUndefined(); // 11 dias não se compara com 7
  });
  it('compara só na mesma idade e com pelo menos três outros', () => {
    const m = (id: string, v: number) => post(id, { date: '2026-12-14', medidas: [{ date: HOJE, dias: 7, numeros: { impressoes: v } }] });
    expect(comparar(m('x', 500), [m('a', 100), m('b', 200)])).toBeUndefined();
    expect(comparar(m('x', 500), [m('x', 500), m('a', 100), m('b', 200), m('c', 300)])).toEqual({ marco: 7, dele: 500, media: 200 });
  });
  it('só aceita link do LinkedIn e número de verdade', () => {
    expect(linkDoPost('www.linkedin.com/posts/teste-123?utm_source=share')).toBe('https://www.linkedin.com/posts/teste-123');
    expect(linkDoPost('https://linkedin.com.golpe.example/x')).toBeUndefined();
    expect(linkDoPost('javascript:alert(1)')).toBeUndefined();
    expect(limpar({ impressoes: 1204.2, reacoes: 0, comentarios: null, compartilhamentos: -1, seguidores_obtidos: '7', outro: 3 })).toEqual({ impressoes: 1204, reacoes: 0 });
  });
});

describe('esporte que vem do relógio', () => {
  const s = new Function(`${trecho('esportes')}; return { DO_RELOGIO, modalidadeDoRelogio };`)();
  const mods = [{ id: 'mod:corrida', name: 'Corrida' }, { id: 'mod:tenis', name: 'Tênis' }, { id: 'm9', name: 'escalada' }, { id: 'mod:padel', name: 'Padel', archived: true }];
  it('usa só o que a pessoa tem na lista, igual no app e no servidor', () => {
    expect(s.DO_RELOGIO).toEqual(DO_RELOGIO);
    for (const f of [modalidadeDoRelogio, s.modalidadeDoRelogio]) {
      expect(['Tennis', 'rock_climbing', 'RockClimbing', 'Padel', 'TrailRun', 'WeightTraining', undefined].map((t) => f(t, mods))).toEqual(['mod:tenis', 'm9', 'm9', undefined, undefined, undefined, undefined]);
    }
  });
});
