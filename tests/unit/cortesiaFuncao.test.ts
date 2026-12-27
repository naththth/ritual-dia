// A função ritual-ai de verdade, com banco e provedor simulados: o que uma conta sem IA no plano consegue e não consegue.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let atende: (r: Request) => Promise<Response>;
const banco = { pode: false, semIA: false, sobra: true, rpc: [] as any[] };
const ia: any[] = [];
const admin = { rpc: async (n: string, a: any) => { banco.rpc.push([n, a]); return { data: n === 'pode_usar' ? banco.pode : n === 'cortesia_usar' ? banco.sobra : true, error: null }; },
  from: () => { const c: any = { select: () => c, eq: () => c, maybeSingle: async () => ({ data: { sem: banco.semIA } }), then: (f: any) => f({ data: [] }) }; return c; } };
beforeAll(async () => {
  const src = readFileSync('supabase/functions/ritual-ai/index.ts', 'utf8').replace(/^import .*$/gm, '');
  const code = ts.transpile(src, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext });
  new Function('Deno', 'createClient', 'encodeBase64', code.replace(/^export .*$/gm, ''))({ env: { get: (k: string) => (k === 'ANTHROPIC_API_KEY' ? 'teste' : undefined) }, serve: (h: any) => { atende = h; } }, () => admin, () => '');
  vi.stubGlobal('fetch', async (_u: string, o: any) => { ia.push(JSON.parse(o.body)); return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"texto":"ok","mensagem":"ok","situacao":"ok"}' }] })); });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
beforeEach(() => { Object.assign(banco, { pode: false, semIA: false, sobra: true, rpc: [] }); ia.length = 0; });
const token = `x.${btoa(JSON.stringify({ role: 'authenticated', sub: 'pessoa' }))}.x`;
const pedir = (body: any) => atende(new Request('https://x.invalid', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
const usou = () => banco.rpc.filter(([n]) => n === 'cortesia_usar').map(([, a]) => [a.p_area, a.p_etapa]);
const plano = { dominio: 'food', etapa: 'perguntas', plano_do_profissional: { texto: 'Almoço: arroz' } };

describe('ritual-ai com conta sem IA no plano', () => {
  it('lê o plano, conta a cortesia e manda o PDF como documento', async () => {
    const r = await pedir({ task: 'plano_ler', context: { area: 'dieta' }, images: [{ mime: 'application/pdf', data: 'AA' }, ...Array(12).fill({ mime: 'image/png', data: 'AA' })] });
    expect(r.status).toBe(200); expect(usou()).toEqual([['dieta', 'ler']]);
    const c = ia[0].messages[0].content; expect(c[0].type).toBe('document'); expect(c[1].type).toBe('image'); expect(c).toHaveLength(11);
  });
  it('passa o plano com a instrução de só transcrever', async () => {
    expect((await pedir({ task: 'plan_chat', context: plano })).status).toBe(200);
    expect(usou()).toEqual([['dieta', 'montar']]); expect(ia[0].system).toContain('só passa para o app');
  });
  it('monta treino e dieta para quem não tem plano, com o que a pessoa contou de si', async () => {
    for (const dominio of ['food', 'training']) expect((await pedir({ task: 'plan_chat', context: { dominio, etapa: 'montar' } })).status).toBe(200);
    expect(usou()).toEqual([['dieta', 'montar'], ['treino', 'montar']]);
    const s = ia.map((x) => String(x.system)).filter((x) => x.includes('só monta um plano')); expect(s.length).toBeGreaterThanOrEqual(2); expect(s[0]).not.toContain('só passa para o app');
  });
  it('recusa outras tarefas, montagem com arquivo e conversa longa, sem gastar', async () => {
    for (const b of [{ task: 'food_coach', context: { fala_dela: 'oi' } }, { task: 'plate_read', context: {} }, { task: 'plan_chat', context: { ...plano, dominio: 'skin', plano_do_profissional: undefined } },
      { task: 'plan_chat', context: plano, images: [{ mime: 'image/png', data: 'AA' }] }, { task: 'plan_chat', context: { ...plano, conversa: [{ quem: 'ela', texto: 'x'.repeat(7000) }] } }]) expect((await pedir(b)).status).toBe(403);
    expect(usou()).toEqual([]); expect(ia).toHaveLength(0);
  });
  it('cortesia esgotada e IA desligada barram antes do provedor', async () => {
    banco.sobra = false; expect((await pedir({ task: 'plano_ler', context: { area: 'treino' } })).status).toBe(429);
    banco.semIA = true; expect((await pedir({ task: 'plano_ler', context: { area: 'treino' } })).status).toBe(401);
    expect(ia).toHaveLength(0);
  });
  it('quem tem IA no plano segue pelo teto do plano, sem cortesia', async () => {
    banco.pode = true; expect((await pedir({ task: 'plan_chat', context: { dominio: 'food', etapa: 'perguntas' } })).status).toBe(200);
    expect(usou()).toEqual([]); expect(banco.rpc.some(([n]) => n === 'ai_allow_user')).toBe(true); expect(ia[0].system).not.toContain('só passa para o app');
  });
});
