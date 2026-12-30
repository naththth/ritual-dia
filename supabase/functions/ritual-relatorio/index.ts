import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { calcular, conferirLeitura, DESTINOS, fatosParaIA, lerClique, lerSair, MIN_DIAS, mesAnterior, SISTEMA_IA, type AreaId, type Dados } from "./relatorio.ts";

// Relatório do mês de quem está no Começo (29/12/2026). verify_jwt false, autenticação própria:
//  - POST { action: 'gerar', mes? }: x-cron-secret (agendador, dia 1) ou login dela. Monta os números do mês, pede a leitura ao Haiku e guarda em ritual.relatorios.
//    Nada sai por e-mail daqui: o e-mail entra na fila e espera o toque dela (ritual-admin).
//  - GET ?c=<token>: conta o clique de um botão do e-mail e segue para o app. O token é assinado com o segredo do agendador.
//  - POST ?s=<token>: "não quero mais receber" (a página relatorio-sair.html do app e o botão do próprio e-mail do Gmail).
// Só vão ao prompt os números das áreas do plano da pessoa. Mente, ciclo, peso, sono, exames e o que a IA aprendeu nunca entram.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const LEVE = () => Deno.env.get('ANTHROPIC_MODEL_LEVE') ?? 'claude-haiku-5-5';
/** Quantas pessoas por chamada: a função tem tempo limitado. Quem sobra é pego na chamada seguinte (o agendador chama três vezes). */
const POR_CHAMADA = 30;
const SIMULTANEAS = 3;
const AREAS: AreaId[] = ['treino', 'dieta', 'pele', 'tarefas', 'leitura'];

const segredo = async () => String((await admin.from('app_secrets').select('value').eq('key', 'cron_secret').maybeSingle()).data?.value ?? '');
const hojeLocal = () => new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });

/** Todas as linhas de uma consulta, de mil em mil (o servidor corta em 1000). */
async function todas(q: (de: number, ate: number) => PromiseLike<{ data: any[] | null; error: any }>): Promise<any[]> {
  const out: any[] = [];
  for (let de = 0; de < 20_000; de += 1000) {
    const { data, error } = await q(de, de + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}
const achatar = (r: any) => ({ ...(r.data ?? {}), id: r.id, kind: r.kind });

async function registrosDoMes(user: string, de: string, ate: string) {
  const base = () => admin.from('records').select('id, kind, data').eq('user_id', user).eq('deleted', false);
  const [datados, tarefas, catalogo] = await Promise.all([
    todas((a, b) => base().in('kind', ['workout', 'meal', 'water', 'hlog', 'readlog', 'skin']).gte('data->>date', de).lte('data->>date', ate).order('id').range(a, b)),
    todas((a, b) => base().eq('kind', 'task').gte('data->>completedDate', de).lte('data->>completedDate', ate).order('id').range(a, b)),
    todas((a, b) => base().in('kind', ['food', 'modality', 'habit']).order('id').range(a, b))
  ]);
  return [...datados, ...tarefas, ...catalogo].map(achatar);
}
async function primeiroNome(user: string): Promise<string> {
  const { data } = await admin.from('records').select('nome:data->>callMe').eq('user_id', user).eq('id', 'settings').maybeSingle();
  const dito = String((data as any)?.nome ?? '').replace(/[\r\n{}<>]/g, '').trim();
  if (dito) return dito.slice(0, 40);
  const u = await admin.auth.admin.getUserById(user).catch(() => null);
  const m = (u as any)?.data?.user?.user_metadata;
  return String(m?.full_name ?? m?.name ?? '').replace(/[\r\n{}<>]/g, '').trim().split(' ')[0].slice(0, 40);
}

/** As áreas do plano: a escolha da pessoa; sem escolha, as duas em que ela mais registrou no mês (como o app faz). */
function abertasDe(escolhidas: string[], recs: any[], mes: string, nome: string): AreaId[] {
  const doPlano = escolhidas.filter((a): a is AreaId => (AREAS as string[]).includes(a));
  if (doPlano.length) return doPlano.slice(0, 2);
  const ranque = calcular(recs, AREAS, mes, nome).areas.filter((a) => a.id !== 'habitos').sort((a, b) => b.dias - a.dias);
  return ranque.slice(0, 2).map((a) => a.id);
}

/** A leitura em duas voltas no máximo: se a primeira vier com número que não existe, tenta uma vez mais; depois, fica o texto por regra. */
async function pedirLeitura(d: Dados): Promise<string[] | null> {
  const chave = Deno.env.get('ANTHROPIC_API_KEY');
  if (!chave) return null;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(30_000),
        headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: LEVE(), max_tokens: 2000, system: SISTEMA_IA, messages: [{ role: 'user', content: `${fatosParaIA(d)}\n\nResponda só com o objeto JSON pedido, começando em { e terminando em }.` }] })
      });
      const b = await r.json();
      if (!r.ok) throw new Error(`Anthropic ${r.status}: ${String(b?.error?.message ?? '').slice(0, 120)}`);
      await admin.rpc('ai_gasto', { p_fn: 'relatorio', p_modelo: LEVE(), p_entrada: Number(b.usage?.input_tokens) || 0, p_saida: Number(b.usage?.output_tokens) || 0 });
      const texto = (b.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
      const achado = conferirLeitura(JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1))?.leitura, d);
      if (achado) return achado;
      // Só o motivo, nunca o texto: o que a pessoa registrou não vai para o log.
      console.error('leitura recusada', String(b.stop_reason ?? ''), Number(b.usage?.output_tokens) || 0);
    } catch (e) { console.error('leitura', String((e as Error)?.message ?? e).slice(0, 200)); }
  }
  return null;
}

async function gerarUm(alvo: { user: string; areas: string[] }, mes: string, de: string, ate: string): Promise<'gerado' | 'poucos' | 'falhou'> {
  try {
    const [recs, nome] = await Promise.all([registrosDoMes(alvo.user, de, ate), primeiroNome(alvo.user)]);
    const d = calcular(recs, abertasDe(alvo.areas ?? [], recs, mes, nome), mes, nome);
    if (d.dias < MIN_DIAS) { await admin.rpc('relatorio_pular', { p_user: alvo.user, p_mes: mes }); return 'poucos'; }
    const leitura = await pedirLeitura(d);
    if (leitura) { d.leitura = leitura; d.leituraDe = 'ia'; }
    const { error } = await admin.rpc('relatorio_gravar', { p_user: alvo.user, p_mes: mes, p_dados: d });
    if (error) throw error;
    return 'gerado';
  } catch (e) { console.error('gerar', String((e as Error)?.message ?? e).slice(0, 200)); return 'falhou'; }
}

async function gerar(mesPedido: unknown) {
  const mes = typeof mesPedido === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : mesAnterior(hojeLocal());
  const de = `${mes}-01`, ate = `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
  const { data: alvos, error } = await admin.rpc('relatorio_alvos', { p_mes: mes });
  if (error) throw error;
  const fila: { user: string; areas: string[] }[] = (alvos ?? []).slice(0, POR_CHAMADA);
  const conta = { gerado: 0, poucos: 0, falhou: 0 };
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, fila.length) }, async () => {
    while (i < fila.length) { const alvo = fila[i++]; conta[await gerarUm(alvo, mes, de, ate)]++; }
  }));
  // Quem sobrou por causa do limite é pego na chamada seguinte; quem teve poucos dias não volta à lista do mês.
  const { error: e2 } = await admin.rpc('admin_montar');
  if (e2) console.error('admin_montar', e2.message);
  return { mes, candidatos: (alvos ?? []).length, ...conta };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = new URL(req.url);
    // Clique num botão do e-mail: conta e segue para o app. Link que não é nosso vai para o início do app, sem contar.
    if (req.method === 'GET' && url.searchParams.has('c')) {
      const t = await lerClique(await segredo(), url.searchParams.get('c') ?? '');
      if (t) await admin.rpc('relatorio_clique', { p_user: t.user, p_mes: t.mes, p_destino: t.destino }).then(() => undefined, () => undefined);
      return new Response(null, { status: 302, headers: { Location: t ? DESTINOS[t.destino] : DESTINOS.app, 'Cache-Control': 'no-store' } });
    }
    // Não quero mais receber. Só POST: leitor de e-mail que abre o link por conta própria não descadastra ninguém.
    if (req.method === 'POST' && url.searchParams.has('s')) {
      const user = await lerSair(await segredo(), url.searchParams.get('s') ?? '');
      if (!user) return json({ error: 'Link inválido.' }, 400);
      const { error } = await admin.rpc('relatorio_sair', { p_user: user });
      if (error) throw error;
      return json({ ok: true });
    }
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    const b = JSON.parse((await req.text()).slice(0, 5_000) || '{}');
    const agendador = req.headers.get('x-cron-secret');
    if (agendador) {
      const s = await segredo();
      if (!s || s !== agendador || b.action !== 'gerar') return json({ error: 'forbidden' }, 403);
    } else {
      const { data: quem } = await admin.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
      if (!quem?.user) return json({ error: 'Entre com Google.' }, 401);
      const { data: dona, error: naoSei } = await admin.rpc('e_a_primeira_conta', { p_user: quem.user.id });
      if (naoSei || dona !== true) return json({ error: 'Só quem administra o app usa esta ação.' }, 403);
    }
    if (b.action !== 'gerar') return json({ error: 'Pedido desconhecido.' }, 400);
    return json({ ok: true, ...(await gerar(b.mes)) });
  } catch (e) {
    console.error(e);
    return json({ error: 'Não consegui agora. Tente de novo em instantes.' }, 502);
  }
});
