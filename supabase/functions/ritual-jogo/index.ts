// Apura o jogo da constância: moedas, sequência, troféus e o dia de IA livre ficam no banco, fora do alcance do aparelho.
// Os dias chegam do app, mas só hoje e ontem são aceitos.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { apurar, avaliarMetas, comprarProtetor, comprovados, comprovarMeta, limparDia, novoEstado, respondeu, somar, temPremio, trocar, usarDiaLivre, type Dia, type Estado, type ItemId } from './jogo.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const FALHA = 'Não consegui agora. Tente de novo.';
const imagemValida = (s: unknown): s is string => typeof s === 'string' && s.startsWith('data:image/') && s.length > 2000;
async function impressao(s: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function hojeEm(tz: unknown): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: String(tz), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método não aceito.' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: 'Entre na sua conta.' }, 401);
  const texto = await req.text();
  if (texto.length > 8000) return json({ error: 'Pedido grande demais.' }, 413);
  let body: any;
  try { body = JSON.parse(texto); } catch { return json({ error: 'Pedido inválido.' }, 400); }
  // O estado vem antes: ele guarda o dia mais adiantado já visto e as fotos já usadas.
  const inicial = await admin.rpc('jogo_ler', { p_user: user.id });
  if (inicial.error) return json({ error: FALHA }, 500);
  const plano = await admin.rpc('jogo_plano', { p_user: user.id });
  if (plano.error) return json({ error: FALHA }, 500);
  const premio = temPremio(plano.data);
  const visto = (inicial.data?.estado as Estado | undefined)?.visto ?? '';
  const doFuso = hojeEm(body?.tz), hoje = visto > doFuso ? visto : doFuso;

  const registros = () => admin.from('records').select('id, data').eq('user_id', user.id).eq('deleted', false);
  // As metas também são conferidas aqui, com a mesma regra do app.
  const lidos = await admin.from('records').select('id, kind, data').eq('user_id', user.id).eq('deleted', false).in('kind', ['settings', 'goal', 'gentry', 'book', 'wellness']).limit(5000);
  if (lidos.error) return json({ error: FALHA }, 500);
  const de = (kind: string) => (lidos.data ?? []).filter((r: any) => r.kind === kind).map((r: any) => ({ ...r.data, id: r.id }));
  const ligados = (de('settings')[0] as any)?.modules;
  const modulos: string[] | undefined = Array.isArray(ligados) ? ligados : undefined;
  const metas = avaliarMetas({ settings: de('settings')[0], goal: de('goal'), gentry: de('gentry'), book: de('book'), wellness: de('wellness') }, hoje).filter((m) => !m.fora);

  /** Aceita a foto se for uma imagem e nunca tiver comprovado outra coisa. */
  const novas: Record<string, string> = {};
  const jaUsadas = (inicial.data?.estado as Estado | undefined)?.fotos ?? {};
  async function aceitar(id: string, data: any): Promise<boolean> {
    if (!imagemValida(data?.image)) return false;
    const h = await impressao(data.image), dono = jaUsadas[h] ?? novas[h];
    if (dono) return dono === id;
    if (typeof data.hash === 'string') {
      const igual = await admin.from('records').select('id').eq('user_id', user!.id).eq('kind', 'comprovante').eq('data->>hash', data.hash).neq('id', id).limit(1);
      if (igual.error || igual.data.length) return false;
    }
    novas[h] = id;
    return true;
  }

  // A comprovação é conferida nos registros guardados: o que o app disser sobre ela não vale.
  const dias: Record<string, Dia> = {};
  if (body?.action === 'dias' && body.dias && typeof body.dias === 'object') {
    for (const k of [somar(hoje, -1), hoje]) {
      if (!body.dias[k]) continue;
      const [fotos, treinos, humor, pauta, ritos] = await Promise.all([
        registros().eq('kind', 'comprovante').eq('data->>date', k).limit(30),
        registros().eq('kind', 'workout').eq('data->>date', k).limit(50),
        registros().eq('kind', 'mood').eq('data->>date', k).limit(4),
        registros().eq('id', `pauta:${k}`),
        registros().eq('kind', 'ritual').eq('data->>date', k).limit(4)
      ]);
      if (fotos.error || treinos.error || humor.error || pauta.error || ritos.error) return json({ error: FALHA }, 500);
      const d = limparDia(body.dias[k]);
      const comFoto: ItemId[] = [];
      for (const f of fotos.data ?? []) {
        const data = f.data as any;
        if (data?.item && f.id === `comprovante:${k}:${data.item}` && await aceitar(f.id, data)) comFoto.push(data.item);
      }
      const doApp: ItemId[] = [];
      const periodos = [...(humor.data ?? []), ...(ritos.data ?? []).filter((r: any) => respondeu(r.data ?? {}))].map((r: any) => r.data?.period);
      if (periodos.includes('am')) doApp.push('mente');
      if (periodos.includes('pm')) doApp.push('noite');
      if (((pauta.data?.[0]?.data as any)?.lidas?.length ?? 0) > 0) doApp.push('pauta');
      const relogio = (treinos.data ?? []).some((r: any) => r.data?.startTime || r.data?.fileName);
      dias[k] = { ...d, provas: comprovados(d.feitos, comFoto, relogio, doApp) };
    }
  }

  // Duas tentativas: outro aparelho pode gravar no meio.
  for (let i = 0; i < 2; i++) {
    const lido = i === 0 ? inicial : await admin.rpc('jogo_ler', { p_user: user.id });
    if (lido.error) return json({ error: FALHA }, 500);
    const antes: Estado = { ...novoEstado(), ...(lido.data?.estado ?? {}) };
    let depois: Estado, livre: string | null = null, resgate: Record<string, unknown> | null = null;
    try {
      depois = apurar(antes, dias, hoje, metas.map((m) => m.id), premio);
      if (['meta', 'protetor', 'livre', 'trocar'].includes(body.action) && !premio) return json({ error: 'Os prêmios são a partir do plano Completo.' }, 403);
      if (body.action === 'trocar') {
        const t = trocar(depois, String(body.produto ?? ''), hoje, modulos);
        depois = t.estado; resgate = { produto: String(body.produto), ritos: t.custo, caminho: t.caminho };
      }
      if (body.action === 'meta') {
        const id = String(body.meta ?? '').slice(0, 80);
        const meta = metas.find((m) => m.id === id);
        if (!meta?.batida) return json({ error: 'Essa meta ainda não aparece como batida.' }, 400);
        const prova = await registros().eq('id', `comprovante:${id}`).maybeSingle();
        const data = prova.data?.data as any;
        if (!data || data.metaId !== id || !(await aceitar(`comprovante:${id}`, data))) return json({ error: 'O comprovante não chegou ou já foi usado. Envie uma foto nova.' }, 400);
        depois = comprovarMeta(depois, id, hoje);
      }
      if (body.action === 'protetor') depois = comprarProtetor(depois, hoje);
      if (body.action === 'livre') {
        const ja = await admin.rpc('pode_usar', { p_user: user.id });
        if (ja.error) return json({ error: FALHA }, 500);
        if (ja.data) return json({ error: 'Sua IA já está liberada hoje.' }, 400);
        // O banco libera a IA pelo dia de São Paulo; o dia livre é gravado na mesma data.
        livre = hojeEm('America/Sao_Paulo');
        depois = usarDiaLivre(depois, livre);
      }
    } catch (e) { return json({ error: (e as Error).message }, 400); }
    depois = { ...depois, fotos: { ...(depois.fotos ?? {}), ...novas } };
    const base = { p_user: user.id, p_estado: depois, p_versao: lido.data?.versao ?? 0 };
    // Troca e saldo são gravados juntos: ou os dois entram, ou nenhum.
    const gravado = resgate ? await admin.rpc('jogo_resgatar', { ...base, p_resgate: resgate }) : await admin.rpc('jogo_gravar', { ...base, p_livre: livre });
    if (gravado.error) return json({ error: FALHA }, 500);
    // Dias velhos não voltam: só o que o app precisa para desenhar e contar.
    if (gravado.data) return json({ estado: depois, hoje, ontem: somar(hoje, -1), premio });
  }
  return json({ error: 'Não consegui agora. Tente de novo.' }, 409);
});
