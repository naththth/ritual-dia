// A função de pagamento inteira, com a Stripe e o banco de mentira.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import ts from 'typescript';

const U = '00000000-0000-0000-0000-000000000003';
let fn: (r: Request) => Promise<Response>, env: Record<string, string> = {}, conta: any, segredos: Record<string, string>, pedidos: string[], rpcs: [string, any][], stripe: (metodo: string, caminho: string, corpo?: string) => any;
beforeAll(() => {
  const src = fs.readFileSync('supabase/functions/ritual-pagar/index.ts', 'utf8').replace(/^import .*$/gm, '');
  const createClient = () => ({
    auth: { getUser: async (t: string) => ({ data: { user: t === 'ela' ? { id: U, email: 'p@exemplo.com' } : null } }) },
    rpc: async (n: string, a: any) => { rpcs.push([n, a]); return { data: n === 'assinatura_de' ? conta : null, error: null }; },
    from: () => ({ select: () => ({ eq: (_: string, k: string) => ({ maybeSingle: async () => ({ data: segredos[k] ? { value: segredos[k] } : null }) }) }), upsert: async (r: any) => { segredos[r.key] = r.value; return { error: null }; } })
  });
  new Function('createClient', 'Deno', ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText)(createClient, { env: { get: (k: string) => env[k] }, serve: (f: any) => { fn = f; } });
});
beforeEach(() => {
  env = { SUPABASE_URL: 'https://x.supabase.co', STRIPE_SECRET_KEY: 'sk_live_x' }; segredos = { cron_secret: 'c', stripe_portal: 'bpc_1', stripe_aviso: 'whsec_1' }; pedidos = []; rpcs = [];
  conta = { plano: 'gratis', venda: true, cliente: null, ref: null };
  stripe = (_m, c) => c.includes('lookup_keys%5B3%5D') ? { data: [1, 3, 5, 7].map((n) => ({ id: `price_${n}`, product: `prod_${n}` })) } : c.startsWith('prices') ? { data: [{ id: 'price_1', product: 'prod_1', unit_amount: c.includes('anual') ? 86292 : 7990, currency: 'brl' }] } : c === 'customers' ? { id: 'cus_1' } : c === 'checkout/sessions' ? { url: 'https://checkout.stripe.com/x' } : c === 'billing_portal/sessions' ? { url: 'https://billing.stripe.com/x' } : { data: [], id: 'id_1', secret: 'whsec_novo' };
  vi.stubGlobal('fetch', async (u: string, o: any) => { const c = u.replace('https://api.stripe.com/v1/', ''); pedidos.push(`${o.method} ${c} ${o.body ?? ''}`); return new Response(JSON.stringify(stripe(o.method, c, decodeURIComponent(String(o.body ?? ''))))); });
});
const pedir = async (b: any, h: Record<string, string> = { authorization: 'Bearer ela' }) => { const r = await fn(new Request('https://x/f', { method: 'POST', headers: h, body: typeof b === 'string' ? b : JSON.stringify(b) })); return { st: r.status, ...(await r.json()) }; };
const fez = (t: string) => pedidos.some((p) => p.startsWith(t));

describe('ritual-pagar', () => {
  it('recusa sem chave, sem sessão, sem venda aberta e quem já tem a IA de graça', async () => {
    expect((await pedir({ action: 'assinar', plano: 'ia' }, {})).st).toBe(401);
    conta.venda = false; expect((await pedir({ action: 'assinar', plano: 'ia' })).st).toBe(503);
    conta = { plano: 'convite', venda: true }; expect((await pedir({ action: 'assinar', plano: 'ia' })).st).toBe(409);
    expect((await pedir({ action: 'gerenciar' })).st).toBe(404);
    expect((await pedir({ action: 'preparar' })).st).toBe(403);
    expect(pedidos).toEqual([]);
    env.STRIPE_SECRET_KEY = ''; expect((await pedir({ action: 'assinar', plano: 'ia' })).st).toBe(503);
  });
  it('assina: guarda o cliente antes, encerra compra aberta em outra aba e leva o código da pessoa', async () => {
    const antes = stripe; stripe = (m, c) => c.startsWith('checkout/sessions?') ? { data: [{ id: 'cs_velha' }] } : antes(m, c);
    expect((await pedir({ action: 'assinar', plano: 'ia' })).url).toContain('checkout.stripe.com');
    expect(rpcs.map((r) => r[0])).toEqual(['assinatura_de', 'assinatura_cliente']);
    expect(fez('POST checkout/sessions/cs_velha/expire')).toBe(true);
    const compra = decodeURIComponent(pedidos.at(-1)!);
    expect(compra).toContain(`subscription_data[metadata][user_id]=${U}`); expect(compra).toContain('customer=cus_1'); expect(compra).toContain('payment_method_types[0]=card');
  });
  it('convite: 20% nos 3 primeiros meses, só na primeira assinatura', async () => {
    const compra = () => decodeURIComponent(pedidos.at(-1)!);
    await pedir({ action: 'assinar', plano: 'ia' }); expect(compra()).not.toContain('discounts');
    conta = { ...conta, convidada: true, cliente: 'cus_1' };
    await pedir({ action: 'assinar', plano: 'ia' }); expect(compra()).toContain('discounts[0][coupon]=rittu_convite_20_3m');
    const antes = stripe, com = (status: string) => { stripe = (m, c) => c.startsWith('subscriptions?') ? { data: [{ status }] } : antes(m, c); };
    com('incomplete_expired'); await pedir({ action: 'assinar', plano: 'ia' }); expect(compra()).toContain('discounts');
    com('canceled'); await pedir({ action: 'assinar', plano: 'ia' }); expect(compra()).not.toContain('discounts');
    stripe = (m, c) => c.startsWith('coupons?') ? { data: [{ id: 'rittu_convite_20_3m' }, { id: 'rittu_convite_anual_20' }] } : antes(m, c); pedidos = [];
    await pedir({ action: 'preparar' }, { 'x-cron-secret': 'c' }); expect(fez('POST coupons')).toBe(false);
    stripe = antes; await pedir({ action: 'preparar' }, { 'x-cron-secret': 'c' });
    expect(decodeURIComponent(pedidos.find((x) => x.startsWith('POST coupons'))!)).toContain('percent_off=20&duration=repeating&duration_in_months=3');
  });
  it('mensal ou anual: cobra o preço certo, e o desconto do convite no anual é de 20%, uma vez', async () => {
    const quer = (ciclo?: string) => pedir({ action: 'assinar', plano: 'ia', ciclo });
    await quer(); expect(pedidos.some((p) => p.includes('ritual_ia_7990'))).toBe(true);
    conta = { ...conta, convidada: true }; pedidos = [];
    expect((await quer('anual')).url).toContain('checkout.stripe.com'); expect(pedidos.some((p) => p.includes('ritual_ia_anual_86292'))).toBe(true); expect(decodeURIComponent(pedidos.at(-1)!)).toContain('discounts[0][coupon]=rittu_convite_anual_20');
    expect(decodeURIComponent(pedidos.find((x) => x.startsWith('POST coupons'))!)).toContain('percent_off=20&duration=once');
    // Tela aberta na virada do prazo: o valor visto não é mais o cobrado, e nada segue para a Stripe.
    pedidos = []; expect(await pedir({ action: 'assinar', plano: 'ia', ciclo: 'anual', centavos: 95880 })).toMatchObject({ st: 409, error: expect.stringContaining('O preço mudou') }); expect(pedidos).toEqual([]);
    expect((await pedir({ action: 'assinar', plano: 'ia', ciclo: 'anual', centavos: 86292 })).url).toContain('checkout.stripe.com');
    expect((await quer('semanal')).st).toBe(400); expect((await pedir({ action: 'assinar', plano: 'constructor' })).st).toBe(400);
    // Preparar do zero: 12 preços em 8 produtos (o anual tem o preço com desconto e o cheio), um cupom para os 4 mensais, outro para os 4 anuais e o portal que já existia atualizado com todos.
    const criados: any[] = []; pedidos = [];
    let prod = 0;
    stripe = (m, c, b = '') => { if (c === 'prices') { criados.push({ id: `price_${criados.length + 1}`, product: b.match(/(?:^|&)product=(prod_\d+)/)?.[1] ?? `prod_${++prod}`, chave: b.match(/lookup_key=(\w+)/)![1] }); return criados.at(-1); } return c.startsWith('prices?') ? { data: criados.filter((p) => new URLSearchParams(c.slice(7)).toString().split('&').some((x) => x.endsWith(`=${p.chave}`))) } : { data: [], id: 'id_1', secret: 's' }; };
    await pedir({ action: 'preparar' }, { 'x-cron-secret': 'c' });
    const feitos = pedidos.map((p) => decodeURIComponent(p)), precos = feitos.filter((p) => p.startsWith('POST prices')); expect(precos).toHaveLength(12); expect(prod).toBe(8); expect(precos[1]).toContain('unit_amount=53892'); expect(precos[2]).toContain('unit_amount=59880'); expect(precos[2]).toContain('product=prod_2');
    expect(precos[0]).toContain('recurring[interval]=month'); expect(precos[1]).toContain('recurring[interval]=year');
    const cupom = feitos.find((p) => p.startsWith('POST coupons'))!; ['prod_1', 'prod_3', 'prod_5', 'prod_7'].forEach((p) => expect(cupom).toContain(p)); expect(cupom).not.toContain('prod_2');
    const doAno = feitos.filter((p) => p.startsWith('POST coupons'))[1]; ['prod_2', 'prod_4', 'prod_6', 'prod_8'].forEach((p) => expect(doAno).toContain(p)); expect(doAno).not.toContain('prod_1');
    const portal = feitos.find((p) => p.startsWith('POST billing_portal/configurations/bpc_1'))!; expect(portal).toContain('prod_8'); expect(portal).toContain('[prices][0]=price_2&'); expect(portal).not.toContain('price_3&'); expect(segredos.stripe_portal_anual).toBe('desconto');
    // Depois do Carnaval: o portal é refeito na primeira visita, com o preço cheio, sem criar nada, e a compra cobra 12 mensalidades.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-02-10T00:00:00-03:00') });
    try {
      const base = stripe; stripe = (m, c, b) => c.startsWith('billing_portal/sessions') ? { url: 'https://billing.stripe.com/x' } : base(m, c, b);
      for (const vez of [1, 0]) { pedidos = []; conta = { plano: 'ia', venda: true, cliente: 'cus_1' }; expect((await pedir({ action: 'gerenciar' })).url).toContain('billing.stripe.com'); expect(pedidos.filter((p) => p.startsWith('POST billing_portal/configurations'))).toHaveLength(vez); expect(fez('POST prices')).toBe(false); if (vez) expect(decodeURIComponent(pedidos.find((p) => p.startsWith('POST billing_portal/configurations'))!)).toContain('[prices][0]=price_3&'); }
      expect(segredos.stripe_portal_anual).toBe('cheio');
    } finally { vi.useRealTimers(); }
  });
  it('quem já assina, mesmo com cartão recusado, vai ao portal em vez de comprar de novo', async () => {
    conta.cliente = 'cus_1'; const antes = stripe; stripe = (m, c) => c.startsWith('subscriptions?') ? { data: [{ status: 'past_due' }] } : antes(m, c);
    expect((await pedir({ action: 'assinar', plano: 'ia_mais' })).url).toContain('billing.stripe.com');
    expect(fez('POST checkout/sessions')).toBe(false);
  });
  it('aviso falso não grava; verdadeiro relê a assinatura na Stripe', async () => {
    const corpo = JSON.stringify({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'active' } } });
    const t = Math.floor(Date.now() / 1000), sig = (s: string) => ({ 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', s).update(`${t}.${corpo}`).digest('hex')}` });
    expect((await pedir(corpo, sig('errado'))).st).toBe(400); expect(pedidos).toEqual([]);
    stripe = () => ({ id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: { user_id: U }, items: { data: [{ price: { lookup_key: 'ritual_ia_7990' }, current_period_end: t + 9999 }] } });
    expect((await pedir(corpo, sig('whsec_1'))).st).toBe(200);
    expect(rpcs[0][0]).toBe('assinatura_gravar'); expect(Date.parse(rpcs[0][1].p_ate)).toBeLessThanOrEqual(Date.now() + 1000); // vale o estado de lá, não o do aviso
  });
  it('preparar em produção não reaproveita o que foi criado com a chave de teste', async () => {
    segredos = { cron_secret: 'c' }; env.STRIPE_SECRET_KEY = 'sk_test_x';
    expect((await pedir({ action: 'preparar' }, { 'x-cron-secret': 'c' })).ok).toBe(true);
    expect(segredos).toMatchObject({ stripe_portal_teste: 'id_1', stripe_aviso_teste: 'whsec_novo' });
    env.STRIPE_SECRET_KEY = 'sk_live_x'; pedidos = [];
    await pedir({ action: 'preparar' }, { 'x-cron-secret': 'c' });
    expect(fez('POST webhook_endpoints')).toBe(true); expect(segredos.stripe_aviso).toBe('whsec_novo');
    pedidos = []; await pedir({ action: 'preparar' }, { 'x-cron-secret': 'c' }); expect(fez('POST webhook_endpoints')).toBe(false);
  });
  it('cancelar nos 7 dias: encerra, devolve o que foi pago e não devolve duas vezes', async () => {
    conta.cliente = 'cus_1'; const agora = Math.floor(Date.now() / 1000);
    let status = 'active', devolvidos: any[] = [];
    stripe = (m, c) => {
      if (c.startsWith('subscriptions?')) return { data: [{ id: 'sub_1', status, created: agora - 6 * 86_400, canceled_at: agora }] };
      if (m === 'DELETE') { status = 'canceled'; return { id: 'sub_1' }; }
      if (c.startsWith('invoices?')) return { data: [{ payments: { data: [{ status: 'paid', amount_paid: 6990, payment: { payment_intent: 'pi_1' } }] } }] };
      if (c.startsWith('refunds?')) return { data: devolvidos };
      if (c === 'refunds') { devolvidos = [{ amount: 6990, status: 'succeeded' }]; return { status: 'succeeded' }; }
      return {};
    };
    expect(await pedir({ action: 'cancelar' })).toMatchObject({ st: 200, reembolso: 6990 });
    expect(fez('DELETE subscriptions/sub_1')).toBe(true); expect(fez('POST refunds')).toBe(true);
    pedidos = []; expect((await pedir({ action: 'cancelar' })).reembolso).toBe(6990);
    expect(fez('POST refunds')).toBe(false); expect(fez('DELETE')).toBe(false);
  });
  it('cancelar depois do prazo: só desliga a renovação; em atraso, encerra; sem assinatura, avisa', async () => {
    expect((await pedir({ action: 'cancelar' })).st).toBe(404);
    conta.cliente = 'cus_1'; const agora = Math.floor(Date.now() / 1000);
    let status = 'active';
    stripe = (_m, c) => c.startsWith('subscriptions?') ? { data: [{ id: 'sub_1', status, created: agora - 20 * 86_400, items: { data: [{ current_period_end: agora + 999 }] } }] } : { data: [] };
    const r = await pedir({ action: 'cancelar' });
    expect(r).toMatchObject({ st: 200, reembolso: 0, ate: new Date((agora + 999) * 1000).toISOString() });
    expect(fez('POST subscriptions/sub_1 cancel_at_period_end=true')).toBe(true); expect(fez('POST refunds')).toBe(false); expect(fez('DELETE')).toBe(false);
    status = 'past_due'; pedidos = []; await pedir({ action: 'cancelar' }); expect(fez('DELETE subscriptions/sub_1')).toBe(true);
  });
  it('da segunda assinatura em diante, encerra e marca o pedido, sem estornar sozinho', async () => {
    conta.cliente = 'cus_1'; const agora = Math.floor(Date.now() / 1000);
    stripe = (_m, c) => {
      if (c.startsWith('subscriptions?')) return { data: [{ id: 'sub_2', status: 'active', created: agora - 86_400 }, { id: 'sub_1', status: 'canceled', created: agora - 90 * 86_400, canceled_at: agora - 60 * 86_400 }] };
      if (c.startsWith('invoices?')) return { data: [{ payments: { data: [{ status: 'paid', amount_paid: 6990, payment: { payment_intent: 'pi_2' } }] } }] };
      return { data: [] };
    };
    expect(await pedir({ action: 'cancelar' })).toMatchObject({ st: 200, reembolso: 0, pendente: 6990 });
    expect(pedidos.findIndex((p) => p.startsWith('POST subscriptions/sub_2 metadata'))).toBeLessThan(pedidos.findIndex((p) => p.startsWith('DELETE subscriptions/sub_2')));
    expect(fez('POST refunds')).toBe(false);
  });
  it('reembolso que falhou continua devido depois do prazo e o crédito de troca de plano é zerado', async () => {
    conta.cliente = 'cus_1'; const agora = Math.floor(Date.now() / 1000);
    stripe = (m, c) => {
      if (c.startsWith('subscriptions?')) return { data: [{ id: 'sub_1', status: 'canceled', created: agora - 10 * 86_400, canceled_at: agora - 5 * 86_400 }] };
      if (c.startsWith('invoices?')) return { data: [{ payments: { data: [{ status: 'paid', amount_paid: 19990, payment: { payment_intent: 'pi_1' } }] } }] };
      if (c.startsWith('refunds?')) return { data: [{ amount: 19990, status: 'failed' }] };
      if (c === 'refunds') return { status: 'pending' };
      if (m === 'GET' && c === 'customers/cus_1') return { balance: -16000 };
      return {};
    };
    expect(await pedir({ action: 'cancelar' })).toMatchObject({ st: 200, reembolso: 19990 });
    expect(fez('POST customers/cus_1/balance_transactions amount=16000')).toBe(true);
  });
});
