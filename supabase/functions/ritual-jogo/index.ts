// Apura o jogo da constância: moedas, sequência, troféus e o dia de IA livre ficam no banco, fora do alcance do aparelho.
// Os dias chegam do app, mas só hoje e ontem são aceitos.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { apurar, comprarProtetor, comprovados, comprovarMeta, limparDia, novoEstado, somar, usarDiaLivre, type Dia, type Estado, type ItemId } from './jogo.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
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
  const hoje = hojeEm(body?.tz);

  // A comprovação é conferida aqui, nos registros guardados: o que o app disser sobre ela não vale.
  const dias: Record<string, Dia> = {};
  if (body?.action === 'dias' && body.dias && typeof body.dias === 'object') {
    for (const k of [somar(hoje, -1), hoje]) {
      if (!body.dias[k]) continue;
      const { data, error } = await admin.from('records').select('kind, item:data->>item, inicio:data->>startTime, arquivo:data->>fileName')
        .eq('user_id', user.id).eq('deleted', false).in('kind', ['comprovante', 'workout']).eq('data->>date', k);
      if (error) return json({ error: 'Não consegui agora. Tente de novo.' }, 500);
      const d = limparDia(body.dias[k]);
      const fotos = (data ?? []).filter((r: any) => r.kind === 'comprovante' && r.item).map((r: any) => r.item as ItemId);
      dias[k] = { ...d, provas: comprovados(d.feitos, fotos, (data ?? []).some((r: any) => r.kind === 'workout' && (r.inicio || r.arquivo))) };
    }
  }

  // Duas tentativas: outro aparelho pode gravar no meio.
  for (let i = 0; i < 2; i++) {
    const lido = await admin.rpc('jogo_ler', { p_user: user.id });
    if (lido.error) return json({ error: 'Não consegui agora. Tente de novo.' }, 500);
    const antes: Estado = { ...novoEstado(), ...(lido.data?.estado ?? {}) };
    let depois: Estado, livre: string | null = null;
    try {
      depois = apurar(antes, dias, hoje, Array.isArray(body.metas) ? body.metas : []);
      if (body.action === 'meta') {
        const id = String(body.meta ?? '').slice(0, 80);
        const prova = await admin.from('records').select('id').eq('user_id', user.id).eq('id', `comprovante:${id}`).eq('deleted', false).maybeSingle();
        if (!prova.data) return json({ error: 'O comprovante ainda não chegou. Confira a conexão e tente de novo.' }, 400);
        depois = comprovarMeta(depois, id, hoje);
      }
      if (body.action === 'protetor') depois = comprarProtetor(depois, hoje);
      if (body.action === 'livre') { depois = usarDiaLivre(depois, hoje); livre = hoje; }
    } catch (e) { return json({ error: (e as Error).message }, 400); }
    const gravado = await admin.rpc('jogo_gravar', { p_user: user.id, p_estado: depois, p_versao: lido.data?.versao ?? 0, p_livre: livre });
    if (gravado.error) return json({ error: 'Não consegui agora. Tente de novo.' }, 500);
    // Dias velhos não voltam: só o que o app precisa para desenhar e contar.
    if (gravado.data) return json({ estado: depois, hoje, ontem: somar(hoje, -1) });
  }
  return json({ error: 'Não consegui agora. Tente de novo.' }, 409);
});
