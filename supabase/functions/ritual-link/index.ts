import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Link para o profissional (nutricionista, treinador, dermatologista): vê o resumo que a pessoa escolheu mostrar e pode devolver o plano.
//  - criar, listar, cancelar, usado: só com a sessão da pessoa
//  - ver, devolver: sem conta, com a chave que está no endereço
// A chave nunca fica guardada, só o SHA-256 dela. Resposta igual para link inexistente, vencido ou cancelado.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const T = 'links_profissional';
const MAX_ATIVOS = 10, MAX_CORPO = 160_000;

/* link:início */
const limpo = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max) : '');
/** Só texto simples em seções: é tudo o que a página do profissional sabe mostrar. */
function resumoValido(r: any): { titulo: string; periodo: string; secoes: { titulo: string; linhas: string[] }[] } | null {
  if (!r || !Array.isArray(r.secoes)) return null;
  const secoes = r.secoes.slice(0, 12).map((s: any) => ({ titulo: limpo(s?.titulo, 80), linhas: (Array.isArray(s?.linhas) ? s.linhas : []).slice(0, 120).map((l: unknown) => limpo(l, 400)).filter(Boolean) })).filter((s: any) => s.titulo && s.linhas.length);
  return secoes.length ? { titulo: limpo(r.titulo, 80), periodo: limpo(r.periodo, 80), secoes } : null;
}
const chaveValida = (k: unknown): k is string => typeof k === 'string' && /^[A-Za-z0-9_-]{43}$/.test(k);
/* link:fim */

async function hash(k: string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))).map((b) => b.toString(16).padStart(2, '0')).join(''); }
function novaChave() { let s = ''; for (const b of crypto.getRandomValues(new Uint8Array(32))) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const publico = (l: any) => ({ id: l.id, area: l.area, para: l.para, criado_em: l.criado_em, expira_em: l.expira_em, cancelado: !!l.cancelado_em, visto_em: l.visto_em, visitas: l.visitas, devolucao: l.devolucao, devolvido_por: l.devolvido_por, devolvido_em: l.devolvido_em, usado_em: l.usado_em });

async function linkAberto(k: unknown) {
  if (!chaveValida(k)) return null;
  const { data, error } = await admin.from(T).select('*').eq('chave_hash', await hash(k)).maybeSingle();
  if (error) throw error;
  return data && !data.cancelado_em && data.resumo && new Date(data.expira_em).getTime() > Date.now() ? data : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  try {
    const cru = await req.text();
    if (cru.length > MAX_CORPO) return json({ error: 'Conteúdo grande demais.' }, 413);
    let body: any; try { body = JSON.parse(cru || '{}'); } catch { return json({ error: 'Pedido inválido.' }, 400); }
    const acao = body?.acao;

    if (acao === 'ver' || acao === 'devolver') {
      const l = await linkAberto(body.chave);
      if (!l) return json({ error: 'Este link não vale mais. Peça um novo a quem te enviou.' }, 404);
      if (acao === 'ver') {
        await admin.from(T).update({ visitas: l.visitas + 1, visto_em: new Date().toISOString() }).eq('id', l.id);
        return json({ area: l.area, para: l.para, resumo: l.resumo, expira_em: l.expira_em, devolvido_em: l.devolvido_em });
      }
      const texto = limpo(body.texto, 12000), nome = limpo(body.nome, 80);
      if (texto.length < 10) return json({ error: 'Escreva o plano antes de enviar.' }, 400);
      // Uma devolução por link, para ninguém trocar depois o que a pessoa já leu. A condição no banco evita corrida.
      const { data, error } = await admin.from(T).update({ devolucao: texto, devolvido_por: nome, devolvido_em: new Date().toISOString() }).eq('id', l.id).is('devolvido_em', null).select('id');
      if (error) throw error;
      if (!data?.length) return json({ error: 'Já foi enviado um plano por este link. Para mandar outro, peça um link novo.' }, 409);
      return json({ ok: true });
    }

    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: u } = token ? await admin.auth.getUser(token) : { data: null as any };
    const user = u?.user;
    if (!user) return json({ error: 'Entre com Google para usar este recurso.' }, 401);

    if (acao === 'criar') {
      const { data: pode } = await admin.rpc('pode_usar', { p_user: user.id });
      if (pode !== true) return json({ error: 'Seu acesso não está liberado.' }, 403);
      const resumo = resumoValido(body.resumo);
      if (!resumo || !['treino', 'dieta', 'pele'].includes(body.area)) return json({ error: 'Não há registros para mostrar neste período.' }, 400);
      const dias = [7, 30].includes(body.dias) ? body.dias : 7;
      const { count } = await admin.from(T).select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('cancelado_em', null).gt('expira_em', new Date().toISOString());
      if ((count ?? 0) >= MAX_ATIVOS) return json({ error: 'Você já tem 10 links ativos. Cancele um para criar outro.' }, 400);
      const chave = novaChave();
      const { data, error } = await admin.from(T).insert({ user_id: user.id, chave_hash: await hash(chave), area: body.area, para: limpo(body.para, 60), resumo, expira_em: new Date(Date.now() + dias * 864e5).toISOString() }).select('*').single();
      if (error) throw error;
      return json({ chave, link: publico(data) });
    }
    if (acao === 'listar') {
      const { data, error } = await admin.from(T).select('*').eq('user_id', user.id).order('criado_em', { ascending: false }).limit(30);
      if (error) throw error;
      return json({ links: (data ?? []).map(publico) });
    }
    if (acao === 'cancelar' || acao === 'usado') {
      const agora = new Date().toISOString();
      const { error } = await admin.from(T).update(acao === 'cancelar' ? { cancelado_em: agora, resumo: null } : { usado_em: agora }).eq('id', String(body.id ?? '')).eq('user_id', user.id);
      if (error) throw error;
      return json({ ok: true });
    }
    return json({ error: 'Ação desconhecida.' }, 400);
  } catch (e) {
    console.error('link', String((e as Error)?.message ?? e));
    return json({ error: 'Não consegui agora. Tente de novo em instantes.' }, 500);
  }
});
