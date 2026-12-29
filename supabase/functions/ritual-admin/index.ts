import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.16";
import { carta } from "./carta.ts";

// Tela de admin: só a conta que administra (ou o agendador, para reler a Stripe). verify_jwt false, autenticação própria.
//  - stripe: relê as assinaturas na Stripe e guarda um retrato (ritual.stripe_espelho), sem dado de cartão
//  - enviar: manda pelo Zoho os e-mails da fila que ela liberou; o texto precisa estar aprovado
//  - teste: manda um modelo para o e-mail dela, aprovado ou não
// Segredos: STRIPE_SECRET_KEY e ZOHO_SENHA (senha de aplicativo do Zoho). ZOHO_USUARIO e ZOHO_SERVIDOR só se mudarem.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const PLANOS = ['completo', 'ia', 'ia_mais', 'ilimitado'];
const data = (s: unknown) => (Number(s) > 0 ? new Date(Number(s) * 1000).toISOString() : null);

/** O que interessa de uma assinatura da Stripe. null = não é do Rittu. */
function retrato(s: any) {
  const item = s?.items?.data?.[0], preco = item?.price, user = String(s?.metadata?.user_id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(user) || String(s.status).startsWith('incomplete')) return null;
  const chave = String(preco?.lookup_key ?? '').match(/^ritual_(completo|ia_mais|ia|ilimitado)_/)?.[1];
  const f = s.latest_invoice && typeof s.latest_invoice === 'object' ? s.latest_invoice : undefined;
  return {
    ref: String(s.id), user_id: user, status: String(s.status), plano: PLANOS.includes(preco?.metadata?.plano) ? preco.metadata.plano : chave ?? null,
    ciclo: preco?.recurring?.interval === 'year' ? 'anual' : 'mensal', centavos: Number(preco?.unit_amount) || 0,
    criada_em: data(s.created), renova_em: data(item?.current_period_end ?? s.current_period_end), cancela_no_fim: !!s.cancel_at_period_end,
    cancelada_em: data(s.canceled_at), encerrada_em: data(s.ended_at),
    fatura: f?.id ?? null, fatura_status: f?.status ?? null, fatura_centavos: f ? Number(f.amount_remaining) || 0 : null, tentativas: f ? Number(f.attempt_count) || 0 : null, proxima_tentativa: data(f?.next_payment_attempt)
  };
}
async function lerStripe() {
  const chave = Deno.env.get('STRIPE_SECRET_KEY');
  if (!chave) return { ligada: false, lidas: 0 };
  const teste = /^(sk|rk)_test_/.test(chave), lista: any[] = [];
  let depois = '';
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`https://api.stripe.com/v1/subscriptions?status=all&limit=100&expand[0]=data.latest_invoice${depois ? `&starting_after=${depois}` : ''}`, { headers: { authorization: `Bearer ${chave}`, 'Stripe-Version': '2025-03-31.basil' }, signal: AbortSignal.timeout(20_000) });
    const b = await r.json();
    if (!r.ok) { console.error('stripe', r.status, String(b?.error?.message ?? '').slice(0, 200)); throw new Error('stripe'); }
    lista.push(...(b.data ?? []));
    if (!b.has_more || !b.data?.length) break;
    depois = b.data.at(-1).id;
  }
  const nossas = lista.map(retrato).filter(Boolean);
  const { error } = await admin.rpc('admin_espelhar', { p_lista: nossas, p_teste: teste });
  if (error) throw error;
  return { ligada: true, teste, lidas: nossas.length };
}

function correio() {
  const pass = Deno.env.get('ZOHO_SENHA');
  if (!pass) return null;
  const user = Deno.env.get('ZOHO_USUARIO') ?? 'contato@rittuapp.com.br';
  // Porta 465: o Supabase não deixa sair pelas portas 25 e 587.
  const t = nodemailer.createTransport({ host: Deno.env.get('ZOHO_SERVIDOR') ?? 'smtppro.zoho.com', port: 465, secure: true, auth: { user, pass }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 });
  return { mandar: (para: string, assunto: string, corpo: string, tipo?: string, titulo = assunto) => { const c = carta(tipo, titulo, corpo); return t.sendMail({ from: { name: 'Nathalie, do Rittu', address: user }, to: para, subject: assunto, text: c.texto, html: c.html }); }, fechar: () => t.close() };
}
/** O motivo em português, sem repassar o texto cru do servidor de e-mail. */
function motivo(e: any): string {
  console.error('correio', String(e?.code ?? ''), String(e?.responseCode ?? ''), String(e?.message ?? e).slice(0, 200));
  if (e?.code === 'EAUTH' || e?.responseCode === 535) return 'O Zoho não aceitou a senha de aplicativo.';
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EDNS'].includes(e?.code)) return 'O Zoho não respondeu. Confira nos enviados antes de repetir.';
  if (e?.code === 'EENVELOPE' || e?.responseCode === 550) return 'O endereço ou o remetente foi recusado.';
  return 'O Zoho recusou o envio.';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const b = JSON.parse((await req.text()).slice(0, 20_000) || '{}');
    const agendador = req.headers.get('x-cron-secret');
    if (agendador) {
      const { data: s } = await admin.from('app_secrets').select('value').eq('key', 'cron_secret').maybeSingle();
      if (!s?.value || s.value !== agendador || b.action !== 'stripe') return json({ error: 'forbidden' }, 403);
      const lido = await lerStripe().catch((e) => { console.error(e); return { falhou: true }; });
      const { error } = await admin.rpc('admin_montar'); // a fila anda mesmo com a Stripe fora do ar
      if (error) throw error;
      return json({ ok: true, ...lido });
    }
    const { data: quem } = await admin.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
    if (!quem?.user) return json({ error: 'Entre com Google.' }, 401);
    const { data: dona, error: naoSei } = await admin.rpc('e_a_primeira_conta', { p_user: quem.user.id });
    if (naoSei || dona !== true) return json({ error: 'Só quem administra o app usa esta tela.' }, 403);

    if (b.action === 'stripe') {
      try { return json({ ok: true, correio: !!Deno.env.get('ZOHO_SENHA'), ...(await lerStripe()) }); }
      catch (e) { console.error(e); return json({ ok: true, correio: !!Deno.env.get('ZOHO_SENHA'), ligada: true, falhou: true, lidas: 0 }); }
    }
    if (b.action !== 'enviar' && b.action !== 'teste') return json({ error: 'Pedido desconhecido.' }, 400);
    const c = correio();
    if (!c) return json({ error: 'Falta ligar o Zoho: guarde a senha de aplicativo no Supabase.' }, 503);
    try {
      if (b.action === 'teste') {
        const { data: m } = await admin.rpc('email_exemplo', { p_tipo: String(b.tipo ?? ''), p_user: quem.user.id });
        if (!m) return json({ error: 'E-mail desconhecido.' }, 404);
        try { await c.mandar(quem.user.email!, `[Teste] ${m.assunto}`, m.corpo, String(b.tipo), m.assunto); } catch (e) { return json({ error: motivo(e) }, 502); }
        return json({ ok: true });
      }
      const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter((n: number) => Number.isSafeInteger(n) && n > 0))].slice(0, 20);
      let enviados = 0; const falhas: string[] = [];
      for (const id of ids) {
        const { data: m, error } = await admin.rpc('email_reservar', { p_id: id });
        if (error || !m) { falhas.push('Um e-mail não saiu: o texto não está aprovado ou o aviso perdeu a validade.'); continue; }
        let erro: string | null = null;
        try { await c.mandar(m.para, m.assunto, m.corpo, m.tipo); enviados++; } catch (e) { erro = motivo(e); falhas.push(erro); }
        const g = await admin.rpc('email_resultado', { p_id: id, p_erro: erro });
        if (g.error) console.error('email_resultado', id, g.error.message);
      }
      return json({ ok: true, enviados, falhas: [...new Set(falhas)] });
    } finally { c.fechar(); }
  } catch (e) {
    console.error(e);
    return json({ error: 'Não consegui agora. Tente de novo em instantes.' }, 502);
  }
});
