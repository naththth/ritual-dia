// A função ritual-admin inteira, com Stripe, Zoho e banco de mentira.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';
import { carta } from '../../supabase/functions/ritual-admin/carta';

const U = '00000000-0000-0000-0000-000000000003';
let fn: (r: Request) => Promise<Response>, env: Record<string, string> = {}, rpcs: [string, any][], cartas: any[], falha: any, dona: boolean, subs: any[], liberado: boolean;
beforeAll(() => {
  const src = fs.readFileSync('supabase/functions/ritual-admin/index.ts', 'utf8').replace(/^import .*$/gm, '');
  const createClient = () => ({
    auth: { getUser: async (t: string) => ({ data: { user: t ? { id: 'x', email: 'dona@exemplo.com' } : null } }) },
    rpc: async (n: string, a: any) => { rpcs.push([n, a]); return { error: null, data: n === 'e_a_primeira_conta' ? dona : n === 'email_reservar' ? (liberado ? { para: `p${a.p_id}@exemplo.com`, tipo: 'convite', assunto: 'A', corpo: 'C' } : null) : n === 'email_exemplo' ? { assunto: 'A', corpo: 'C' } : null }; },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: 'c' } }) }) }) })
  });
  const nodemailer = { createTransport: (o: any) => ({ sendMail: async (m: any) => { if (falha) throw falha; cartas.push({ ...m, porta: o.port }); }, close: () => undefined }) };
  new Function('createClient', 'nodemailer', 'carta', 'Deno', ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText)(createClient, nodemailer, carta, { env: { get: (k: string) => env[k] }, serve: (f: any) => { fn = f; } });
});
beforeEach(() => {
  env = { STRIPE_SECRET_KEY: 'sk_test_x', ZOHO_SENHA: 's' }; rpcs = []; cartas = []; falha = undefined; dona = true; liberado = true; subs = [];
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ data: subs, has_more: false })));
});
const pedir = async (b: any, h: Record<string, string> = { authorization: 'Bearer t' }) => { const r = await fn(new Request('https://x', { method: 'POST', headers: h, body: JSON.stringify(b) })); return { st: r.status, ...(await r.json()) }; };

describe('ritual-admin', () => {
  it('só quem administra entra; o agendador só relê a Stripe', async () => {
    expect((await pedir({ action: 'stripe' }, {})).st).toBe(401);
    dona = false; expect((await pedir({ action: 'enviar', ids: [1] })).st).toBe(403); expect(cartas).toEqual([]);
    expect((await pedir({ action: 'enviar', ids: [1] }, { 'x-cron-secret': 'c' })).st).toBe(403); expect((await pedir({ action: 'stripe' }, { 'x-cron-secret': 'errado' })).st).toBe(403);
    expect((await pedir({ action: 'stripe' }, { 'x-cron-secret': 'c' })).st).toBe(200); expect(rpcs.at(-1)![0]).toBe('admin_montar');
    vi.stubGlobal('fetch', async () => { throw new Error('fora do ar'); }); rpcs = [];
    expect(await pedir({ action: 'stripe' }, { 'x-cron-secret': 'c' })).toMatchObject({ st: 200, falhou: true }); expect(rpcs.at(-1)![0]).toBe('admin_montar');
  });
  it('guarda o retrato da Stripe sem nada do cartão e ignora o que não é do Rittu', async () => {
    const base = { id: 'sub_1', status: 'past_due', created: 1800000000, metadata: { user_id: U }, default_payment_method: { card: { last4: '4242' } }, latest_invoice: { id: 'in_1', status: 'open', amount_remaining: 7990, attempt_count: 2 }, items: { data: [{ current_period_end: 1800100000, price: { unit_amount: 7990, recurring: { interval: 'month' }, lookup_key: 'ritual_ia_mais_7990', metadata: {} } }] } };
    subs = [base, { ...base, id: 'sub_2', metadata: {} }, { ...base, id: 'sub_3', status: 'incomplete' }];
    expect(await pedir({ action: 'stripe' })).toMatchObject({ teste: true, lidas: 1, correio: true });
    const [, a] = rpcs.find(([n]) => n === 'admin_espelhar')!; expect(a.p_lista).toHaveLength(1); expect(a.p_lista[0]).toMatchObject({ ref: 'sub_1', plano: 'ia_mais', fatura: 'in_1', tentativas: 2 }); expect(JSON.stringify(a)).not.toContain('4242');
  });
  it('envia só o que o banco liberou, uma vez cada, pela porta que o Supabase deixa', async () => {
    expect(await pedir({ action: 'enviar', ids: [1, 1, 2, 'x'] })).toMatchObject({ enviados: 2, falhas: [] });
    expect(cartas.map((c) => c.to)).toEqual(['p1@exemplo.com', 'p2@exemplo.com']); expect(cartas[0].porta).toBe(465); expect(cartas[0].html).toContain('CEO do Rittu'); expect(cartas[0].html).toContain('entrada.jpg'); expect(cartas[0].text).not.toContain('<');
    expect(rpcs.filter(([n]) => n === 'email_resultado').map(([, a]) => a.p_erro)).toEqual([null, null]);
    cartas = []; liberado = false; expect((await pedir({ action: 'enviar', ids: [3] })).enviados).toBe(0); expect(cartas).toEqual([]);
  });
  it('falha fica anotada em português; sem senha, nada é reservado', async () => {
    falha = Object.assign(new Error('535 segredo'), { code: 'EAUTH' });
    expect((await pedir({ action: 'enviar', ids: [1] })).falhas).toEqual(['O Zoho não aceitou a senha de aplicativo.']);
    expect(rpcs.find(([n]) => n === 'email_resultado')![1].p_erro).toContain('não aceitou');
    env.ZOHO_SENHA = ''; rpcs = []; expect((await pedir({ action: 'enviar', ids: [1] })).st).toBe(503); expect(rpcs.some(([n]) => n === 'email_reservar')).toBe(false);
  });
});
describe('a carta', () => {
  const corpo = 'Olá, Ana!\n\nAbra https://app.rittuapp.com.br e entre.\n\nNathalie\nRittu';
  it('veste o texto aprovado sem mudar as palavras e troca a assinatura pela desenhada', () => {
    const { html, texto } = carta('convite', 'Seu convite', corpo);
    for (const t of ['Olá, Ana!', 'Nathalie Ribeiro', 'CEO do Rittu', 'email/entrada.jpg', 'Entrar no Rittu', 'alt="Rittu"', '<h1']) expect(html, t).toContain(t);
    expect(html).toContain('<a href="https://app.rittuapp.com.br"'); expect(html.match(/Nathalie/g)).toHaveLength(1);
    expect(texto).toContain('Abra https://app.rittuapp.com.br e entre.'); expect(texto).toMatch(/CEO do Rittu$/);
  });
  it('nome de pessoa nunca vira marca, link nem script', () => {
    const { html } = carta('boas_vindas', 'Oi <b>', 'Olá, <img src=x onerror=alert(1)>!\n\nhttps://golpe.exemplo.com\n\nTexto');
    expect(html).not.toContain('<img src=x'); expect(html).not.toContain('<b>'); expect(html).not.toContain('href="https://golpe'); expect(html).not.toMatch(/<script/i);
  });
  it('todo tipo do banco tem capa que existe, e tipo novo não quebra', () => {
    const tipos = [...fs.readFileSync('supabase/sql/admin.sql', 'utf8').matchAll(/^\('(\w+)', '[^']+', '[^']+', \d+/gm)].map((m) => m[1]); expect(tipos).toHaveLength(9);
    for (const t of [...tipos, 'inventado', undefined]) { const h = carta(t, 'A', corpo).html; for (const [, f] of h.matchAll(/rittuapp\.com\.br\/(email\/[\w.]+)/g)) expect(fs.existsSync(`public/${f}`), `${t} ${f}`).toBe(true); expect(h.length).toBeLessThan(100_000); }
  });
});
