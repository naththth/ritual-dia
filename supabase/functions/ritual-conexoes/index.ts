import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import ICAL from "npm:ical.js@2.2.1";

// Integrações por conta. Cada pessoa conecta a própria conta; a chave é conferida no serviço antes de ser guardada em
// user_secrets e nunca volta para o app. verify_jwt = true: o gateway já validou o login.
// - conectar / desconectar: intervals, todoist, hevy, agenda (endereço secreto iCal), google_tasks (só desconectar)
// - todoist_sync / todoist_batch: mesmo formato da ritual-gtasks, para o app conciliar do mesmo jeito
// - hevy: treinos de força desde uma data. - agenda: compromissos de um período, já com as repetições abertas

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const J = { ...CORS, 'Content-Type': 'application/json' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: J });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
/** Erro com texto para a pessoa; o resto vira mensagem genérica, para não vazar endereço nem chave. */
class Aviso extends Error {}

function userId(req: Request): string | null {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const p = JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
    return p.role === 'authenticated' && p.sub ? String(p.sub) : null;
  } catch { return null; }
}
async function segredo(uid: string, provider: string): Promise<string | undefined> {
  const { data, error } = await admin.from('user_secrets').select('secret').eq('user_id', uid).eq('provider', provider).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.secret as string | undefined;
}
async function guardar(uid: string, provider: string, secret: string, meta: Record<string, unknown>) {
  const { error } = await admin.from('user_secrets').upsert({ user_id: uid, provider, secret, meta, updated_at: new Date().toISOString() }, { onConflict: 'user_id,provider' });
  if (error) throw new Error(error.message);
}
const pedir = (url: string, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(15000) });

/* agendaIcal:início — leitura do iCalendar e trava de endereço. Bloco puro, testado em tests/unit/conexoes.test.ts. */
/** Só endereços de agenda conhecidos: a função nunca busca um endereço qualquer a pedido de alguém. */
function enderecoAgenda(v: string): string | undefined {
  try {
    const u = new URL(v.trim().replace(/^webcals?:\/\//i, 'https://'));
    const h = u.hostname.toLowerCase();
    const ok = h === 'calendar.google.com' || h === 'outlook.live.com' || h === 'outlook.office.com' || h === 'outlook.office365.com' || h === 'www.trainingpeaks.com' || /^([a-z0-9-]+\.)*icloud\.com$/.test(h);
    return u.protocol === 'https:' && ok && !u.port && !u.username && !u.password ? u.toString() : undefined;
  } catch { return undefined; }
}
/** Compromissos entre duas datas, com repetições, exceções e fusos resolvidos. */
function lerAgenda(ical: any, txt: string, de: string, ate: string, origem?: string) {
  const comp = new ical.Component(ical.parse(txt));
  for (const tz of comp.getAllSubcomponents('vtimezone')) ical.TimezoneService.register(tz);
  const nomeDaAgenda = comp.getFirstPropertyValue('x-wr-calname');
  // Folga de um dia em cada ponta: o fuso da pessoa pode puxar o compromisso para o dia vizinho.
  const ini = Date.parse(`${de}T00:00:00Z`) - 864e5, fim = Date.parse(`${ate}T00:00:00Z`) + 2 * 864e5;
  const vevents = comp.getAllSubcomponents('vevent');
  const excecoes = new Map<string, any[]>();
  for (const v of vevents) if (v.hasProperty('recurrence-id')) { const u = String(v.getFirstPropertyValue('uid')); excecoes.set(u, [...(excecoes.get(u) ?? []), v]); }
  const out: any[] = [];
  const por = (ev: any, s: any, e: any, k: string) => {
    if (String(ev.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return;
    const t0 = s.toJSDate().getTime(), t1 = e ? e.toJSDate().getTime() : t0;
    if (t1 < ini || t0 > fim) return;
    const dia = s.isDate;
    out.push({ id: `${ev.uid}|${k}`.slice(0, 200), titulo: String(ev.summary ?? '').slice(0, 160), inicio: dia ? s.toString() : s.toJSDate().toISOString(), fim: e ? (dia ? e.toString() : e.toJSDate().toISOString()) : undefined, diaTodo: dia || undefined, local: ev.location ? String(ev.location).slice(0, 120) : undefined, origem: origem || (nomeDaAgenda ? String(nomeDaAgenda).slice(0, 60) : undefined) });
  };
  for (const v of vevents) {
    if (v.hasProperty('recurrence-id') || !v.hasProperty('dtstart')) continue;
    const ev = new ical.Event(v);
    for (const x of excecoes.get(ev.uid) ?? []) ev.relateException(x);
    if (!ev.isRecurring()) { por(ev, ev.startDate, ev.endDate, 'u'); continue; }
    const it = ev.iterator();
    // Teto alto o bastante para uma repetição diária de mais de 10 anos.
    for (let n = 0; n < 5000; n++) {
      const prox = it.next();
      if (!prox || prox.toJSDate().getTime() > fim) break;
      if (prox.toJSDate().getTime() < ini - 31 * 864e5) continue;
      const o = ev.getOccurrenceDetails(prox);
      por(o.item, o.startDate, o.endDate, o.recurrenceId.toString());
    }
    if (out.length > 1500) break;
  }
  return out;
}
/* agendaIcal:fim */

async function baixarAgenda(url: string): Promise<string> {
  let atual = url;
  for (let i = 0; i < 4; i++) {
    const seguro = enderecoAgenda(atual);
    if (!seguro) throw new Aviso('Esse endereço de agenda não é aceito.');
    const r = await pedir(seguro, { redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) { await r.body?.cancel(); atual = new URL(r.headers.get('location') ?? '', seguro).toString(); continue; }
    if (!r.ok) { await r.body?.cancel(); throw new Aviso('A agenda não abriu. Confira se copiou o endereço secreto no formato iCal.'); }
    // Lê até 8 MB: agenda maior que isso travaria a função.
    const leitor = r.body!.getReader(); const partes: Uint8Array[] = []; let total = 0;
    for (;;) { const { value, done } = await leitor.read(); if (done) break; total += value.length; if (total > 8_000_000) { await leitor.cancel(); throw new Aviso('Essa agenda é grande demais para ler.'); } partes.push(value); }
    const tudo = new Uint8Array(total); let at = 0; for (const p of partes) { tudo.set(p, at); at += p.length; }
    const txt = new TextDecoder().decode(tudo);
    if (!/BEGIN:VCALENDAR/i.test(txt.slice(0, 500))) throw new Aviso('O endereço abriu, mas não é uma agenda iCal.');
    return txt;
  }
  throw new Aviso('O endereço da agenda redireciona demais.');
}

/* ---------------- Todoist ---------------- */
const TD = 'https://api.todoist.com/api/v1';
function todoist(token: string) {
  return async (path: string, init: RequestInit = {}) => {
    const r = await pedir(`${TD}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    if (r.status === 401 || r.status === 403) throw new Aviso('O Todoist recusou a chave. Conecte de novo em Integrações.');
    return r;
  };
}
type Td = ReturnType<typeof todoist>;
async function tdLista(td: Td, path: string, chave: 'results' | 'items'): Promise<any[]> {
  const out: any[] = []; let cursor = '';
  for (let i = 0; i < 40; i++) {
    const r = await td(`${path}${path.includes('?') ? '&' : '?'}limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    // Falha no meio derruba a leitura toda: lista pela metade faria o app achar que tarefas foram apagadas.
    if (!r.ok) throw new Aviso(`O Todoist respondeu ${r.status}. Tente de novo em instantes.`);
    const b = await r.json();
    out.push(...(b[chave] ?? []));
    if (!b.next_cursor) return out;
    cursor = b.next_cursor;
  }
  throw new Aviso('Há tarefas demais no Todoist para ler de uma vez.');
}
async function nomeDoTrabalho(uid: string) {
  const { data } = await admin.from('records').select('data').eq('user_id', uid).eq('id', 'careerbase').eq('deleted', false).maybeSingle();
  return String((data?.data as any)?.workName ?? '').trim() || 'Trabalho';
}
/** Projeto do trabalho que ainda não existe: só é criado quando a primeira tarefa for para lá. */
const TRABALHO_NOVO = 'trabalho-novo';
const magro = (t: any, trabalho: string | undefined, entrada: string) => ({
  id: String(t.id), list: trabalho && String(t.project_id) === trabalho ? trabalho : entrada, title: String(t.content ?? ''), notes: t.description || undefined,
  due: t.due?.date ? String(t.due.date).slice(0, 10) : undefined, status: t.checked || t.completed_at ? 'completed' : 'needsAction',
  completed: t.completed_at || undefined, parent: t.parent_id ? String(t.parent_id) : undefined, updated: String(t.updated_at ?? t.added_at ?? ''), position: String(t.child_order ?? 0).padStart(8, '0')
});
async function tdBase(td: Td, uid: string) {
  const [u, projetos, nome] = await Promise.all([td('/user'), tdLista(td, '/projects', 'results'), nomeDoTrabalho(uid)]);
  if (!u.ok) throw new Aviso('O Todoist não respondeu agora.');
  const eu = await u.json();
  if (!eu?.id) throw new Aviso('O Todoist não respondeu agora.');
  const entrada = String(eu.inbox_project_id ?? projetos.find((p) => p.inbox_project)?.id ?? '');
  if (!entrada) throw new Aviso('Não encontrei a caixa de entrada do Todoist.');
  const trabalho = projetos.find((p) => String(p.name ?? '').trim().toLowerCase() === nome.toLowerCase());
  return { eu: String(eu.id ?? ''), entrada, trabalho: trabalho ? String(trabalho.id) : undefined, nome };
}
async function todoistSync(uid: string, td: Td) {
  const b = await tdBase(td, uid);
  const ate = new Date(), de = new Date(ate.getTime() - 85 * 864e5);
  const [abertas, feitas] = await Promise.all([
    tdLista(td, '/tasks', 'results'),
    tdLista(td, `/tasks/completed/by_completion_date?since=${encodeURIComponent(de.toISOString())}&until=${encodeURIComponent(ate.toISOString())}`, 'items')
  ]);
  // Em projeto compartilhado, tarefa de outra pessoa não é tarefa dela.
  const minhas = abertas.filter((t) => !t.responsible_uid || String(t.responsible_uid) === b.eu);
  const abertasIds = new Set(minhas.map((t) => String(t.id)));
  const tasks = [...minhas, ...feitas.filter((t) => !abertasIds.has(String(t.id))).map((t) => ({ ...t, checked: true }))].filter((t) => !t.is_deleted).map((t) => magro(t, b.trabalho, b.entrada));
  return { status: 'ok', parcial: true, conta: b.eu, lists: { dbc: b.trabalho ?? TRABALHO_NOVO, pessoal: b.entrada }, tasks };
}
const okId = (v: unknown) => typeof v === 'string' && /^[\w-]+$/.test(v);
const okDia = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
async function todoistBatch(uid: string, td: Td, ops: any[]) {
  let criado: string | undefined;
  const projeto = async (list: string) => {
    if (list !== TRABALHO_NOVO) return list;
    if (!criado) {
      const b = await tdBase(td, uid);
      if (b.trabalho) criado = b.trabalho;
      else { const r = await td('/projects', { method: 'POST', body: JSON.stringify({ name: b.nome }) }); if (!r.ok) throw new Aviso('Não consegui criar o projeto do trabalho no Todoist.'); criado = String((await r.json()).id); }
    }
    return criado;
  };
  const results: any[] = [];
  for (const op of ops) {
    try {
      const falha = (r: Response) => results.push({ error: `Todoist ${r.status}`, gone: r.status === 404 || undefined });
      if (!okId(op?.list)) { results.push({ error: 'lista inválida' }); continue; }
      if (op.op === 'create') {
        const parent = typeof op.parentRef === 'number' ? results[op.parentRef]?.task?.id : op.parent;
        if ((op.parentRef != null || op.parent) && !okId(parent)) { results.push({ error: 'sem tarefa mãe' }); continue; }
        const pid = await projeto(op.list);
        const r = await td('/tasks', { method: 'POST', body: JSON.stringify({ content: String(op.task?.title ?? '').slice(0, 500) || 'Sem título', description: String(op.task?.notes ?? '').slice(0, 8000), ...(parent ? { parent_id: parent } : { project_id: pid }), ...(okDia(op.task?.due) ? { due_date: op.task.due } : {}) }) });
        if (!r.ok) { falha(r); continue; }
        const t = await r.json();
        if (op.task?.status === 'completed') await td(`/tasks/${t.id}/close`, { method: 'POST' });
        results.push({ task: { ...magro(t, undefined, pid), list: pid } });
      } else if (op.op === 'patch') {
        if (!okId(op.id)) { results.push({ error: 'tarefa inválida' }); continue; }
        const g = await td(`/tasks/${op.id}`);
        if (!g.ok) { falha(g); continue; }
        const cur = magro(await g.json(), undefined, op.list), t = op.task ?? {};
        // Só o que mudou: reenviar a mesma data apagaria a repetição de uma tarefa recorrente.
        const muda: Record<string, unknown> = {};
        if (typeof t.title === 'string' && t.title && t.title !== cur.title) muda.content = t.title.slice(0, 500);
        if (typeof t.notes === 'string' && t.notes !== (cur.notes ?? '')) muda.description = t.notes.slice(0, 8000);
        if ('due' in t && (t.due ?? undefined) !== cur.due) { if (okDia(t.due)) muda.due_date = t.due; else muda.due_string = 'no date'; }
        // Reabrir vem antes de editar: tarefa concluída não aceita mudança de data.
        if (t.status === 'needsAction' && cur.status === 'completed') { const r = await td(`/tasks/${op.id}/reopen`, { method: 'POST' }); if (!r.ok) { falha(r); continue; } }
        if (Object.keys(muda).length) { const r = await td(`/tasks/${op.id}`, { method: 'POST', body: JSON.stringify(muda) }); if (!r.ok) { falha(r); continue; } }
        if (t.status === 'completed' && cur.status !== 'completed') { const r = await td(`/tasks/${op.id}/close`, { method: 'POST' }); if (!r.ok) { falha(r); continue; } }
        results.push({ ok: true });
      } else if (op.op === 'move') {
        if (!okId(op.id) || !okId(op.dest)) { results.push({ error: 'tarefa inválida' }); continue; }
        const pid = await projeto(op.dest);
        const r = await td(`/tasks/${op.id}/move`, { method: 'POST', body: JSON.stringify({ project_id: pid }) });
        if (!r.ok) { falha(r); continue; }
        results.push({ task: { ...magro(await r.json(), undefined, pid), id: String(op.id), list: pid } });
      } else if (op.op === 'delete') {
        if (!okId(op.id)) { results.push({ error: 'tarefa inválida' }); continue; }
        const r = await td(`/tasks/${op.id}`, { method: 'DELETE' });
        if (r.ok || r.status === 404) results.push({ ok: true }); else falha(r);
      } else results.push({ error: 'operação desconhecida' });
    } catch (e) { if (e instanceof Aviso && /recusou/.test(e.message)) throw e; results.push({ error: e instanceof Aviso ? e.message : 'falhou' }); }
  }
  return { status: 'ok', results };
}

/* ---------------- Hevy ---------------- */
async function hevy(chave: string, desde: string) {
  const out: any[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await pedir(`https://api.hevyapp.com/v1/workouts?page=${page}&pageSize=10`, { headers: { 'api-key': chave, accept: 'application/json' } });
    if (r.status === 401 || r.status === 403) throw new Aviso('O Hevy recusou a chave. Ela exige a assinatura Hevy Pro.');
    if (r.status === 404 && page > 1) break; // passou da última página
    if (!r.ok) throw new Aviso(`O Hevy respondeu ${r.status}. Tente de novo em instantes.`);
    const b = await r.json();
    const ws: any[] = b.workouts ?? [];
    out.push(...ws.filter((w) => String(w.start_time ?? '').slice(0, 10) >= desde));
    if (!ws.length || page >= Number(b.page_count ?? 1) || ws.every((w) => String(w.start_time ?? '').slice(0, 10) < desde)) break;
  }
  return out;
}

/* ---------------- Conectar ---------------- */
async function conectar(uid: string, body: any) {
  const chave = String(body.chave ?? '').trim();
  if (chave.length < 10 || chave.length > 1000) throw new Aviso('A chave parece incompleta. Copie de novo, inteira.');
  if (body.servico === 'intervals') {
    const atleta = String(body.atleta ?? '').trim() || '0';
    if (!/^(0|i?\d+)$/.test(atleta)) throw new Aviso('O Athlete ID começa com "i" e segue com números.');
    const r = await pedir(`https://intervals.icu/api/v1/athlete/${atleta}`, { headers: { authorization: 'Basic ' + btoa(`API_KEY:${chave}`), accept: 'application/json' } });
    if (!r.ok) throw new Aviso([401, 403, 404].includes(r.status) ? 'O intervals.icu recusou a chave. Confira a chave e o Athlete ID.' : `O intervals.icu respondeu ${r.status}. Tente de novo em instantes.`);
    const a = await r.json().catch(() => ({}));
    await guardar(uid, 'intervals', chave, { athleteId: atleta });
    return { ok: true, nome: a?.name ? String(a.name).slice(0, 60) : undefined };
  }
  if (body.servico === 'todoist') {
    const r = await todoist(chave)('/user');
    if (!r.ok) throw new Aviso(`O Todoist respondeu ${r.status}. Tente de novo em instantes.`);
    const u = await r.json();
    await guardar(uid, 'todoist', chave, {});
    return { ok: true, nome: u?.full_name ? String(u.full_name).slice(0, 60) : undefined };
  }
  if (body.servico === 'hevy') { await hevy(chave, '9999-12-31'); await guardar(uid, 'hevy', chave, {}); return { ok: true }; }
  if (body.servico === 'agenda') {
    const url = enderecoAgenda(chave);
    if (!url) throw new Aviso('Aceito agendas do Google, Outlook, iCloud e TrainingPeaks. Copie o endereço iCal delas.');
    const txt = await baixarAgenda(url);
    const nome = txt.match(/^X-WR-CALNAME:(.+)$/im)?.[1]?.trim().slice(0, 60);
    const antes: { url: string; nome?: string }[] = JSON.parse((await segredo(uid, 'agenda')) ?? '[]');
    const lista = [...antes.filter((x) => x.url !== url), { url, nome }];
    if (lista.length > 5) throw new Aviso('O limite é de 5 agendas. Desconecte para começar de novo.');
    await guardar(uid, 'agenda', JSON.stringify(lista), {});
    return { ok: true, nome: lista.map((x) => x.nome).filter(Boolean).join(', ') || undefined, total: lista.length };
  }
  throw new Aviso('Serviço desconhecido.');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const uid = userId(req);
    if (!uid) return json({ error: 'Entre com Google.' }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action === 'conectar') return json(await conectar(uid, body));
    if (body.action === 'desconectar') {
      if (!['intervals', 'todoist', 'hevy', 'agenda', 'google_tasks'].includes(body.servico)) throw new Aviso('Serviço desconhecido.');
      const { error } = await admin.from('user_secrets').delete().eq('user_id', uid).eq('provider', body.servico);
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }
    if (body.action === 'todoist_sync' || body.action === 'todoist_batch') {
      const chave = await segredo(uid, 'todoist');
      if (!chave) return json({ status: 'not_connected' });
      const td = todoist(chave);
      return json(body.action === 'todoist_sync' ? await todoistSync(uid, td) : await todoistBatch(uid, td, Array.isArray(body.ops) ? body.ops.slice(0, 60) : []));
    }
    if (body.action === 'hevy') {
      const chave = await segredo(uid, 'hevy');
      if (!chave) throw new Aviso('Conecte o Hevy em Integrações.');
      return json({ treinos: await hevy(chave, okDia(body.desde) ? body.desde : '2000-01-01') });
    }
    if (body.action === 'agenda') {
      if (!okDia(body.de) || !okDia(body.ate) || Date.parse(body.ate) - Date.parse(body.de) > 62 * 864e5 || body.ate < body.de) throw new Aviso('Período inválido.');
      const lista: { url: string; nome?: string }[] = JSON.parse((await segredo(uid, 'agenda')) ?? '[]');
      if (!lista.length) throw new Aviso('Conecte uma agenda em Integrações.');
      // Uma agenda fora do ar interrompe tudo: devolver só as outras apagaria do app os compromissos dela.
      const partes = await Promise.all(lista.map(async (a) => lerAgenda(ICAL, await baixarAgenda(a.url), body.de, body.ate, a.nome)));
      return json({ eventos: partes.flat() });
    }
    return json({ error: 'Ação desconhecida' }, 400);
  } catch (e) {
    if (e instanceof Aviso) return json({ error: e.message }, 400);
    console.error((e as Error)?.name, String((e as Error)?.message ?? e).replace(/https?:\/\/\S+/g, '[endereço]').slice(0, 300));
    return json({ error: 'Não consegui falar com o serviço agora. Tente de novo.' }, 502);
  }
});
