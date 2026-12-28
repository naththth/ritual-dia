import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Assinatura pela Stripe, só cartão, por mês ou por ano. Desligada até existir STRIPE_SECRET_KEY e ritual.abertura.venda = true.
//  - assinar, gerenciar: com a sessão da pessoa; devolvem o endereço da página da Stripe (o cartão nunca passa por aqui)
//  - cancelar: com a sessão da pessoa; nos 7 dias encerra e devolve o valor (automático só na primeira assinatura;
//    nas seguintes o pedido fica marcado na Stripe e o estorno é manual), depois só desliga a renovação
//  - preparar: só com o segredo do agendador; cria preços, portal e o endereço de avisos na Stripe, uma vez
//  - aviso da Stripe (cabeçalho stripe-signature): confere a assinatura do aviso e relê a assinatura na Stripe antes de gravar

/* erro:início — igual em todas as funções (tests/unit/errosServidor.test.ts). */
/** Recado escrito por nós para a pessoa ler. Qualquer outro erro é técnico: fica só no log. */
class Aviso extends Error {}
/** O que vai para a tela quando algo falha: nunca a mensagem crua do banco ou dos provedores. */
function paraTela(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (e instanceof Aviso) return m;
  console.error('erro', m.slice(0, 600));
  if (/402|credits are depleted|prepayment|billing|quota/i.test(m)) return 'Os créditos da IA acabaram. Recarregue no Google AI Studio (Faturamento) ou troque a chave no Supabase.';
  if (/429|rate limit|RESOURCE_EXHAUSTED/i.test(m)) return 'A IA atingiu o limite de uso por agora. Tente de novo em alguns minutos.';
  if (/503|overloaded|high demand/i.test(m)) return 'A IA está sobrecarregada agora. Tente de novo em instantes.';
  if (/cortada|MAX_TOKENS|sem JSON/i.test(m)) return 'A resposta da IA veio incompleta. Tente de novo; se repetir, me avise.';
  if (/API key not valid|invalid (x-)?api[- ]key|401/i.test(m)) return 'A chave da IA não foi aceita. Confira o segredo no Supabase.';
  const icu = m.match(/intervals\.icu respondeu \d+/);
  return icu ? `${icu[0]}. Tente de novo em instantes.` : 'Não consegui agora. Tente de novo em instantes.';
}
/* erro:fim */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
/** Teste e produção da Stripe têm portal e avisos próprios: cada chave guarda os seus. */
const modo = () => (/^(sk|rk)_test_/.test(Deno.env.get('STRIPE_SECRET_KEY') ?? '') ? '_teste' : '');
const APP = () => Deno.env.get('APP_URL') ?? 'https://app.rittuapp.com.br/';

/* pagar:início — testado em tests/unit/planos.test.ts. Os valores também aparecem em src/domain/planos.ts. */
const PRECOS: Record<string, { nome: string; centavos: number }> = {
  completo: { nome: 'Rotina', centavos: 4990 },
  ia: { nome: 'Ritmo', centavos: 7990 },
  ia_mais: { nome: 'Rito', centavos: 11990 },
  ilimitado: { nome: 'Rito Livre', centavos: 20990 }
};
/** 10% a menos no anual até o Carnaval de 2027 (09/02, inclusive). Depois, o ano custa 12 mensalidades. Igual a FIM_DO_ANUAL, em src/domain/planos.ts. */
const FIM_DO_ANUAL = Date.parse('2027-02-10T00:00:00-03:00');
/** Mensal, ou anual cobrado de uma vez. A chave leva o valor: preço novo nasce com chave nova. */
type Ciclo = 'mensal' | 'anual';
const CICLOS: Ciclo[] = ['mensal', 'anual'];
function precoDoCiclo(plano: string, ciclo: Ciclo, agora = Date.now()): { chave: string; centavos: number; intervalo: 'month' | 'year' } {
  const centavos = ciclo === 'anual' ? Math.round(PRECOS[plano].centavos * 12 * (agora < FIM_DO_ANUAL ? 0.9 : 1)) : PRECOS[plano].centavos;
  return { chave: `ritual_${plano}_${ciclo === 'anual' ? 'anual_' : ''}${centavos}`, centavos, intervalo: ciclo === 'anual' ? 'year' : 'month' };
}
/** Todas as chaves de um plano, com e sem o desconto do anual: assinatura antiga continua reconhecida depois do prazo. */
const chavesDo = (plano: string) => [precoDoCiclo(plano, 'mensal'), precoDoCiclo(plano, 'anual', 0), precoDoCiclo(plano, 'anual', FIM_DO_ANUAL)];
/** Quem entrou por convite, na primeira assinatura: 20% nos 3 primeiros meses, no mensal, ou no primeiro ano inteiro, no anual. Igual a DESCONTO, em src/domain/planos.ts. */
const CUPOM = { id: 'rittu_convite_20_3m', porcento: 20, meses: 3 };
const CUPOM_ANUAL = { id: 'rittu_convite_anual_20', porcento: CUPOM.porcento };
/** Dias a mais depois do vencimento, para o cartão ser cobrado de novo sem cortar a pessoa. */
const FOLGA = 3 * 86_400;
/** Confere a assinatura do aviso (HMAC-SHA256 de "t.corpo") e recusa aviso com mais de 5 minutos. */
async function avisoValido(corpo: string, cabecalho: string, segredo: string, agora = Date.now()): Promise<boolean> {
  const partes = cabecalho.split(',').map((p) => p.trim().split('='));
  const t = partes.find(([k]) => k === 't')?.[1] ?? '';
  if (!/^\d+$/.test(t) || !segredo || Math.abs(agora / 1000 - Number(t)) > 300) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const certo = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${corpo}`)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  return partes.some(([n, v]) => { if (n !== 'v1' || v?.length !== certo.length) return false; let d = 0; for (let i = 0; i < certo.length; i++) d |= v.charCodeAt(i) ^ certo.charCodeAt(i); return d === 0; });
}
/** O que gravar a partir da assinatura da Stripe. null = não é nossa ou ainda não foi paga. */
function lerAssinatura(s: any, agora = Date.now()): { user: string; plano: string; ate: string; ref: string; cliente: string } | null {
  const item = s?.items?.data?.[0], user = String(s?.metadata?.user_id ?? '');
  const plano = Object.keys(PRECOS).find((p) => chavesDo(p).some((c) => c.chave === item?.price?.lookup_key)) ?? (PRECOS[item?.price?.metadata?.plano] ? item.price.metadata.plano : undefined);
  if (!plano || !/^[0-9a-f-]{36}$/i.test(user) || s.status === 'incomplete') return null;
  const fim = Number(item?.current_period_end ?? s.current_period_end) || 0;
  const vale = ['active', 'trialing', 'past_due'].includes(s.status);
  // Em atraso, a folga conta do começo do período não pago: a Stripe já virou o mês.
  const inicio = Number(item?.current_period_start ?? s.current_period_start) || 0;
  const ate = !vale ? Math.floor(agora / 1000) : s.status === 'past_due' ? inicio + FOLGA : fim + (s.cancel_at_period_end ? 0 : FOLGA);
  return { user, plano, ate: new Date(ate * 1000).toISOString(), ref: String(s.id), cliente: String(s.customer?.id ?? s.customer) };
}
/** Campos aninhados no formato que a Stripe lê: a[b][0]=c. */
function formulario(o: any, prefixo = ''): [string, string][] {
  return Object.entries(o).flatMap(([k, v]): [string, string][] => {
    const nome = prefixo ? `${prefixo}[${k}]` : k;
    return v === undefined || v === null ? [] : typeof v === 'object' ? formulario(v, nome) : [[nome, String(v)]];
  });
}
/** Arrependimento (art. 49 do CDC): até o fim do 7º dia depois do dia da contratação, no horário de Brasília. */
function fimDoPrazo(criada: number): number {
  return (Math.floor((criada - 3 * 3600) / 86_400) + 8) * 86_400 + 3 * 3600;
}
type ChamarStripe = (metodo: 'GET' | 'POST' | 'DELETE', caminho: string, dados?: any, repetir?: string) => Promise<any>;
/** Cancela o que houver. No prazo: encerra já e devolve tudo o que foi pago (também completa um reembolso que tenha falhado antes).
 *  Depois: não renova, e o período pago continua; com pagamento em atraso, encerra já, para não tentar cobrar de novo. */
async function cancelar(cliente: string, stripe: ChamarStripe, agora = Date.now()): Promise<{ refs: string[]; reembolso: number; pendente: number; ate?: string }> {
  const subs = (await stripe('GET', 'subscriptions', { customer: cliente, status: 'all', limit: 100 })).data ?? [];
  const refs: string[] = [];
  let reembolso = 0, pendente = 0, ate: string | undefined, noPrazo = false;
  // Só a primeira assinatura da pessoa é reembolsada sozinha, para o "assina, usa e cancela" não se repetir sem ninguém ver.
  const primeira = subs.filter((s: any) => !String(s.status).startsWith('incomplete')).sort((a: any, b: any) => a.created - b.created)[0]?.id;
  for (const s of subs) {
    const viva = ['active', 'trialing', 'past_due', 'unpaid'].includes(s.status);
    const prazo = fimDoPrazo(Number(s.created));
    // Já encerrada vale a data em que foi encerrada: um reembolso que falhou continua devido depois do 7º dia.
    const devido = viva ? agora / 1000 < prazo : s.status === 'canceled' && Number(s.canceled_at) < prazo;
    if (devido) {
      const automatico = s.id === primeira;
      // Marca antes de encerrar: assinatura encerrada não aceita mais anotação.
      if (viva && !automatico) await stripe('POST', `subscriptions/${s.id}`, { metadata: { reembolso: 'pedido' } });
      if (viva) await stripe('DELETE', `subscriptions/${s.id}`); // primeiro para a cobrança
      const faturas = (await stripe('GET', 'invoices', { subscription: s.id, status: 'paid', limit: 100, expand: ['data.payments'] })).data ?? [];
      let total = 0, aDevolver = 0, novo = false;
      for (const p of faturas.flatMap((f: any) => f.payments?.data ?? [])) {
        const pi = p.payment?.payment_intent;
        if (p.status !== 'paid' || !pi) continue;
        const todos = (await stripe('GET', 'refunds', { payment_intent: pi, limit: 100 })).data ?? [];
        const ja = todos.filter((r: any) => !['failed', 'canceled'].includes(r.status)).reduce((t: number, r: any) => t + r.amount, 0), falta = Number(p.amount_paid) - ja;
        if (falta > 0 && !automatico) { aDevolver += falta; continue; }
        if (falta > 0) {
          // A chave conta também as tentativas que falharam: nova tentativa não recebe a resposta antiga guardada pela Stripe.
          const r = await stripe('POST', 'refunds', { payment_intent: pi, amount: falta, reason: 'requested_by_customer' }, `reembolso-${pi}-${ja}-${todos.length}`);
          if (r.status === 'failed') throw new Aviso('A assinatura foi cancelada, mas o reembolso não passou. Escreva para o e-mail de contato.');
          novo = true;
        }
        total += Math.max(ja, Number(p.amount_paid));
      }
      // Assinatura antiga, já devolvida, não entra de novo na conta.
      if (!viva && !novo && !aDevolver && agora / 1000 - Number(s.canceled_at) > 2 * 86_400) continue;
      reembolso += total; pendente += aDevolver; noPrazo ||= automatico;
    } else if (viva) {
      if (s.status === 'past_due' || s.status === 'unpaid') await stripe('DELETE', `subscriptions/${s.id}`);
      else {
        if (!s.cancel_at_period_end) await stripe('POST', `subscriptions/${s.id}`, { cancel_at_period_end: true });
        const fim = Number(s.items?.data?.[0]?.current_period_end ?? s.current_period_end) || 0;
        if (fim) ate = new Date(fim * 1000).toISOString();
      }
    } else continue;
    refs.push(String(s.id));
  }
  // Troca para um plano mais barato deixa crédito na Stripe: devolvido o valor, o crédito sai junto.
  if (noPrazo) {
    const saldo = Number((await stripe('GET', `customers/${cliente}`)).balance) || 0;
    if (saldo < 0) await stripe('POST', `customers/${cliente}/balance_transactions`, { amount: -saldo, currency: 'brl' }, `credito-${cliente}-${saldo}-${refs.join('-')}`);
  }
  return { refs, reembolso, pendente, ate };
}
/* pagar:fim */

async function stripe(metodo: 'GET' | 'POST' | 'DELETE', caminho: string, dados: any = {}, repetir?: string): Promise<any> {
  const corpo = new URLSearchParams(formulario(dados)).toString();
  const r = await fetch(`https://api.stripe.com/v1/${caminho}${metodo === 'GET' && corpo ? `?${corpo}` : ''}`, {
    method: metodo, signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${Deno.env.get('STRIPE_SECRET_KEY')}`, 'Stripe-Version': '2025-03-31.basil', 'content-type': 'application/x-www-form-urlencoded', ...(repetir ? { 'Idempotency-Key': repetir } : {}) },
    body: metodo === 'POST' ? corpo : undefined
  });
  const b = await r.json();
  if (!r.ok) { console.error('stripe', caminho, r.status, String(b?.error?.message ?? '').slice(0, 200)); throw new Aviso('A Stripe não respondeu como esperado. Tente de novo em instantes.'); }
  return b;
}
const segredo = async (key: string) => (await admin.from('app_secrets').select('value').eq('key', key).maybeSingle()).data?.value as string | undefined;
async function guardarSegredo(key: string, value: string) { const { error } = await admin.from('app_secrets').upsert({ key, value }); if (error) throw new Aviso('Não consegui guardar a configuração.'); }
async function precoDe(plano: string, ciclo: Ciclo): Promise<string> {
  const p = precoDoCiclo(plano, ciclo);
  const achado = (await stripe('GET', 'prices', { lookup_keys: [p.chave], active: true, limit: 1 })).data?.[0];
  if (achado?.unit_amount === p.centavos && achado.currency === 'brl') return achado.id;
  throw new Aviso('Este plano ainda não está à venda.');
}
async function usuario(req: Request) {
  const { data } = await admin.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
  return data.user ?? null;
}
/** Relê na Stripe em vez de confiar no conteúdo do aviso: aviso repetido ou fora de ordem grava sempre o estado atual. */
async function gravar(ref: string) {
  const em = new Date().toISOString();
  const s = lerAssinatura(await stripe('GET', `subscriptions/${encodeURIComponent(ref)}`));
  if (!s) return;
  const { error } = await admin.rpc('assinatura_gravar', { p_user: s.user, p_plano: s.plano, p_ate: s.ate, p_ref: s.ref, p_cliente: s.cliente, p_em: em });
  if (error) throw error;
}

/** Cria o cupom do convite se faltar. Procura na lista: pedir direto um cupom que não existe volta como erro.
 *  Cada um vale só para os produtos do seu ciclo: quem já usou o desconto no mensal e troca para o anual no portal não leva outro sobre o ano. */
async function garantirCupom(ciclo: Ciclo): Promise<string> {
  const id = ciclo === 'anual' ? CUPOM_ANUAL.id : CUPOM.id;
  const cupons = (await stripe('GET', 'coupons', { limit: 100 })).data ?? [];
  if (cupons.some((c: any) => c.id === id)) return id;
  const precos = (await stripe('GET', 'prices', { lookup_keys: Object.keys(PRECOS).map((p) => precoDoCiclo(p, ciclo).chave), active: true, limit: 10 })).data ?? [];
  const products = [...new Set(precos.map((p: any) => String(p.product)))];
  if (products.length < Object.keys(PRECOS).length) throw new Aviso('Este plano ainda não está à venda.');
  const regra = ciclo === 'anual' ? { percent_off: CUPOM_ANUAL.porcento, duration: 'once' } : { percent_off: CUPOM.porcento, duration: 'repeating', duration_in_months: CUPOM.meses };
  await stripe('POST', 'coupons', { id, name: 'Convite Rittu', ...regra, applies_to: { products } }, `cupom-${id}`);
  return id;
}

/** Qual preço do anual o portal está oferecendo. Virou o prazo, o portal é refeito na primeira visita. */
const faseDoAnual = (agora = Date.now()) => (agora < FIM_DO_ANUAL ? 'desconto' : 'cheio');

async function preparar() {
  const agora = Date.now(); // um relógio só: a marca gravada no fim é a dos preços que foram para o portal
  const produtos: { product: string; prices: string[] }[] = [];
  // Mensal e anual em produtos separados, para cada um ter o seu cupom do convite.
  for (const [plano, p] of Object.entries(PRECOS)) for (const ciclo of CICLOS) {
    // O anual nasce com os dois preços no mesmo produto, o do desconto e o cheio: no dia da virada, nada precisa ser criado. O portal oferece só o que vale agora.
    const versoes = ciclo === 'anual' ? [precoDoCiclo(plano, ciclo, 0), precoDoCiclo(plano, ciclo, FIM_DO_ANUAL)] : [precoDoCiclo(plano, ciclo)];
    let product: string | undefined;
    for (const c of versoes) {
      let preco = (await stripe('GET', 'prices', { lookup_keys: [c.chave], active: true, limit: 1 })).data?.[0];
      preco ??= await stripe('POST', 'prices', { currency: 'brl', unit_amount: c.centavos, recurring: { interval: c.intervalo }, lookup_key: c.chave, metadata: { plano }, ...(product ? { product } : { product_data: { name: `Rittu ${p.nome}${ciclo === 'anual' ? ' anual' : ''}` } }) }, `preco-${c.chave}`);
      product ??= String(preco.product);
      if (c.chave === precoDoCiclo(plano, ciclo, agora).chave) produtos.push({ product: String(preco.product), prices: [preco.id] });
    }
  }
  for (const ciclo of CICLOS) await garantirCupom(ciclo);
  // O portal que já existe também recebe os preços de agora: sem isso, a troca de plano cobraria os antigos.
  const features = { invoice_history: { enabled: true }, payment_method_update: { enabled: true }, subscription_cancel: { enabled: false }, subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'always_invoice', products: produtos } };
  const enderecos = { business_profile: { privacy_policy_url: `${APP()}privacidade.html` }, default_return_url: `${APP()}#/planos` };
  const existente = await segredo(`stripe_portal${modo()}`);
  if (existente) await stripe('POST', `billing_portal/configurations/${existente}`, { ...enderecos, features });
  else {
    const portal = await stripe('POST', 'billing_portal/configurations', { ...enderecos, features });
    await guardarSegredo(`stripe_portal${modo()}`, portal.id);
  }
  await guardarSegredo(`stripe_portal_anual${modo()}`, faseDoAnual(agora));
  if (!(await segredo(`stripe_aviso${modo()}`))) {
    const w = await stripe('POST', 'webhook_endpoints', { url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/ritual-pagar`, api_version: '2025-03-31.basil', enabled_events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'] });
    await guardarSegredo(`stripe_aviso${modo()}`, w.secret);
  }
  return { ok: true, precos: produtos.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const corpo = await req.text();
    if (corpo.length > 500_000) return json({ error: 'Pedido grande demais.' }, 413);
    const assinado = req.headers.get('stripe-signature');
    if (assinado) {
      if (!(await avisoValido(corpo, assinado, (await segredo(`stripe_aviso${modo()}`)) ?? ''))) return json({ error: 'Aviso não reconhecido.' }, 400);
      const e = JSON.parse(corpo), o = e.data?.object ?? {};
      const ref = e.type === 'checkout.session.completed' ? o.subscription : String(e.type).startsWith('customer.subscription.') ? o.id : undefined;
      if (typeof ref === 'string') await gravar(ref);
      return json({ ok: true });
    }
    const { action, plano, ciclo = 'mensal', centavos } = JSON.parse(corpo || '{}');
    if (!Deno.env.get('STRIPE_SECRET_KEY')) return json({ error: 'A assinatura ainda não está à venda.' }, 503);
    if (action === 'preparar') {
      const certo = await segredo('cron_secret');
      if (!certo || req.headers.get('x-cron-secret') !== certo) return json({ error: 'forbidden' }, 403);
      return json(await preparar());
    }
    const user = await usuario(req);
    if (!user) return json({ error: 'Entre com Google para assinar.' }, 401);
    const { data: a, error } = await admin.rpc('assinatura_de', { p_user: user.id });
    if (error) throw new Aviso('Não consegui conferir o seu plano. Tente de novo.');
    const portal = async (customer: string) => {
      if ((await segredo(`stripe_portal_anual${modo()}`)) !== faseDoAnual()) await preparar();
      return (await stripe('POST', 'billing_portal/sessions', { customer, configuration: await segredo(`stripe_portal${modo()}`), return_url: `${APP()}#/planos`, locale: 'pt-BR' })).url;
    };
    if (action === 'gerenciar') return a.cliente ? json({ url: await portal(a.cliente) }) : json({ error: 'Você ainda não tem assinatura.' }, 404);
    if (action === 'cancelar') {
      const feito = a.cliente ? await cancelar(a.cliente, stripe) : undefined;
      if (!feito?.refs.length) return json({ error: 'Não há assinatura ativa para cancelar.' }, 404);
      // O aviso da Stripe também grava; aqui é só para a tela já mostrar certo. Falha não desfaz o cancelamento.
      for (const ref of feito.refs) await gravar(ref).catch((e) => console.error('gravar depois de cancelar', String(e?.message ?? e)));
      return json({ ok: true, reembolso: feito.reembolso, pendente: feito.pendente, ate: feito.ate });
    }
    if (action !== 'assinar' || !Object.hasOwn(PRECOS, plano) || !CICLOS.includes(ciclo)) return json({ error: 'Pedido desconhecido.' }, 400);
    // A tela pode ter ficado aberta na virada do prazo do anual: ninguém paga um valor diferente do que viu.
    if (centavos !== undefined && centavos !== precoDoCiclo(plano, ciclo).centavos) return json({ error: 'O preço mudou. Confira o valor novo e toque de novo.' }, 409);
    if (!a.venda) return json({ error: 'A assinatura ainda não está à venda.' }, 503);
    if (['dona', 'convite'].includes(a.plano)) return json({ error: a.plano === 'dona' ? 'A sua conta já tem a IA incluída, sem custo.' : 'Seus 14 dias completos ainda estão valendo, sem custo. Assine quando eles terminarem.' }, 409);
    // Quem já assina troca de plano no portal: abrir outra compra criaria duas cobranças.
    // O cliente nasce antes da compra e com chave repetível: duas abas abertas caem no mesmo, e a segunda compra é barrada aqui.
    // Vai para o banco na hora: quem apagar a conta no meio da compra também tem a cobrança encerrada.
    const cliente: string = a.cliente ?? (await stripe('POST', 'customers', { email: user.email, metadata: { user_id: user.id } }, `cliente-${user.id}`)).id;
    if (!a.cliente) { const g = await admin.rpc('assinatura_cliente', { p_user: user.id, p_cliente: cliente }); if (g.error) throw new Aviso('Não consegui preparar a compra. Tente de novo.'); }
    const abertas = (await stripe('GET', 'subscriptions', { customer: cliente, status: 'all', limit: 20 })).data ?? [];
    if (abertas.some((s: any) => ['active', 'trialing', 'past_due', 'unpaid'].includes(s.status))) return json({ url: await portal(cliente) });
    // Só a primeira assinatura leva o desconto do convite, mensal ou anual; compra que não chegou a ser paga não conta.
    const desconto = !!a.convidada && !abertas.some((s: any) => !String(s.status).startsWith('incomplete'));
    const cupom = desconto ? await garantirCupom(ciclo) : undefined;
    // Compra aberta em outra aba é encerrada: só uma pode ser paga.
    for (const s of (await stripe('GET', 'checkout/sessions', { customer: cliente, status: 'open', limit: 20 })).data ?? []) await stripe('POST', `checkout/sessions/${s.id}/expire`);
    const sessao = await stripe('POST', 'checkout/sessions', {
      mode: 'subscription', locale: 'pt-BR', payment_method_types: ['card'], line_items: [{ price: await precoDe(plano, ciclo), quantity: 1 }],
      customer: cliente, client_reference_id: user.id, discounts: cupom ? [{ coupon: cupom }] : undefined, subscription_data: { metadata: { user_id: user.id } },
      success_url: `${APP()}#/planos?ok=1`, cancel_url: `${APP()}#/planos`
    });
    return json({ url: sessao.url });
  } catch (e) {
    console.error(e);
    return json({ error: paraTela(e) }, 502);
  }
});
