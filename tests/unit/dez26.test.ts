import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { proporAjuste } from '../../src/domain/ajuste-semana';
import { casar, dataDe, lerLinhas } from '../../src/domain/planilha-linkedin';

const rec = (kind: string, x: object) => ({ kind, deleted: 0, dirty: 0, createdAt: 1, updatedAt: 1, ...x }) as any;
const T = (id: string, intensity: string, duration = 45, modalityId = 'mod:musculacao') => rec('wtemplate', { id, name: id, intensity, duration, modalityId });
// 21/12/2026 é segunda
const base = (training: Record<number, string[]>, extra: object = {}) => ({ plans: [rec('plan', { id: 'p', domain: 'training', validFrom: '2026-12-01', training })], tmpls: [T('A', 'moderada'), T('B', 'moderada'), T('forte', 'intensa', 60), T('leve', 'leve', 30, 'mod:yoga'), T('C', 'leve', 40, 'mod:corrida')], extras: [], skips: [], workouts: [], ...extra });

describe('ajuste da semana', () => {
  it('em dia, sem proposta; passou sem fazer, vai para um dia livre', () => {
    expect(proporAjuste(base({ 3: ['A'] }), '2026-12-23')).toBeUndefined();
    expect(proporAjuste(base({ 1: ['A'], 3: ['B'] }), '2026-12-23')!.mudancas).toEqual([{ ref: 'A', nome: 'A', de: '2026-12-21', para: '2026-12-24' }]);
  });
  it('treino feito, mesmo por outra modalidade no dia, não conta como perdido quando corresponde ao plano', () => {
    const w = rec('workout', { id: 'w', date: '2026-12-21', modalityId: 'mod:musculacao', duration: 45, intensity: 'moderada' });
    expect(proporAjuste(base({ 1: ['A'] }, { workouts: [w] }), '2026-12-23')).toBeUndefined();
  });
  it('não encosta treino forte em treino forte', () => {
    const p = proporAjuste(base({ 1: ['forte'], 4: ['X'] }, { tmpls: [T('forte', 'intensa', 60), T('X', 'intensa', 60)] }), '2026-12-22')!;
    expect(p.mudancas[0].para).toBe('2026-12-22'); // terça: quinta é forte, então quarta e sexta ficam de fora
    const q = proporAjuste(base({ 1: ['forte'], 4: ['X'] }, { tmpls: [T('forte', 'intensa', 60), T('X', 'intensa', 60)] }), '2026-12-23')!;
    expect(q.mudancas[0].para).toBe('2026-12-26');
  });
  it('respeita os dias disponíveis e recupera no máximo dois; o resto fica para trás', () => {
    const p = proporAjuste(base({ 1: ['A', 'leve'], 2: ['B', 'C'] }, { dias: [1, 2, 5, 6, 7] }), '2026-12-23')!;
    expect(p.mudancas).toHaveLength(2);
    expect(p.mudancas.map((m) => m.ref).sort()).toEqual(['A', 'B']);
    expect(p.mudancas.every((m) => ['2026-12-25', '2026-12-26', '2026-12-27'].includes(m.para))).toBe(true);
    expect(p.ficam.map((x) => x.ref).sort()).toEqual(['C', 'leve']);
  });
  it('já treinou hoje: começa amanhã; domingo sem espaço não força', () => {
    const w = rec('workout', { id: 'w', date: '2026-12-23', modalityId: 'mod:corrida', duration: 30, intensity: 'leve' });
    expect(proporAjuste(base({ 1: ['A'] }, { workouts: [w] }), '2026-12-23')!.mudancas[0].para).toBe('2026-12-24');
    expect(proporAjuste(base({ 1: ['A'] }, { dias: [1, 2] }), '2026-12-27')!.mudancas).toEqual([]);
  });
  it('já remanejado não volta a ser proposto', () => {
    const s = rec('skip', { id: 's', date: '2026-12-21', domain: 'training', ref: 'A', movedTo: '2026-12-24' }), e = rec('extra', { id: 'e', date: '2026-12-24', domain: 'training', ref: 'A' });
    expect(proporAjuste(base({ 1: ['A'] }, { skips: [s], extras: [e] }), '2026-12-23')).toBeUndefined();
  });
});

describe('planilha do LinkedIn', () => {
  const u = (n: string) => `https://www.linkedin.com/feed/update/urn:li:activity:${n}`;
  it('lê duas tabelas lado a lado, em inglês, com mês antes do dia', () => {
    const l = lerLinhas([[['Maximum of 50 posts available'], ['Post URL', 'Post publish date', 'Engagements', '', 'Post URL', 'Post publish date', 'Impressions'], [u('7000000000000000001'), '12/4/2026', '31', '', u('7000000000000000002'), '12/11/2026', '1,204'], [u('7000000000000000002'), '12/11/2026', '9', '', u('7000000000000000001'), '12/4/2026', '980']]]);
    expect(l).toEqual([{ url: u('7000000000000000001'), date: '2026-12-04', engajamentos: 31, impressoes: 980 }, { url: u('7000000000000000002'), date: '2026-12-11', impressoes: 1204, engajamentos: 9 }]);
  });
  it('em português, dia antes do mês; número do Excel e data inválida', () => {
    expect(lerLinhas([[['URL da publicação', 'Data de publicação', 'Impressões'], [u('7000000000000000003'), '04/12/2026', '1.204']]])[0]).toMatchObject({ date: '2026-12-04', impressoes: 1204 });
    expect(dataDe('46360', false)).toBe('2026-12-04');
    expect(dataDe('99/99/2026', false)).toBeUndefined();
    expect(lerLinhas([[['oi', 'tchau']]])).toEqual([]);
  });
  it('casa pelo código do post ou por ser o único do dia; na dúvida, não casa', () => {
    const p = (id: string, x: object) => rec('post', { id, title: id, status: 'publicado', ...x });
    const l = [{ url: u('7000000000000000001'), date: '2026-12-04', impressoes: 1 }, { url: u('7000000000000000002'), date: '2026-12-11', impressoes: 2 }, { url: u('7000000000000000003'), date: '2026-12-12', impressoes: 3 }];
    const r = casar(l, [p('a', { url: 'https://www.linkedin.com/posts/alguem-activity-7000000000000000001-abcd', date: '2026-12-05' }), p('b', { date: '2026-12-11' }), p('c1', { date: '2026-12-12' }), p('c2', { date: '2026-12-12' })]);
    expect(r.map((x) => x.post?.id)).toEqual(['a', 'b', undefined]);
  });
});

describe('link do profissional, no servidor', () => {
  const src = readFileSync('supabase/functions/ritual-link/index.ts', 'utf8');
  const js = ts.transpileModule(src.slice(src.indexOf('/* link:início'), src.indexOf('/* link:fim */')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = new Function(`${js}; return { resumoValido, chaveValida, limpo };`)() as any;
  it('guarda só texto simples, com teto', () => {
    expect(m.resumoValido({ titulo: 'R', periodo: 'x', secoes: [{ titulo: 'A', linhas: ['um\u0000', 2, '', 'dois'], outra: 'coisa' }, { titulo: 'vazia', linhas: [] }], extra: 1 })).toEqual({ titulo: 'R', periodo: 'x', secoes: [{ titulo: 'A', linhas: ['um', 'dois'] }] });
    expect(m.resumoValido({ secoes: [] })).toBeNull(); expect(m.resumoValido(null)).toBeNull();
    expect(m.resumoValido({ secoes: Array.from({ length: 50 }, () => ({ titulo: 'x'.repeat(500), linhas: Array(500).fill('y'.repeat(9999)) })) }).secoes).toHaveLength(12);
  });
  it('chave tem formato único', () => {
    expect(m.chaveValida('a'.repeat(43))).toBe(true);
    for (const k of ['', 'a'.repeat(42), "' or 1=1 --", null, { $ne: 1 }]) expect(m.chaveValida(k)).toBe(false);
  });
});
