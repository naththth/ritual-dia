// Servidor de mentira do protótipo, no lugar da biblioteca do Supabase. Nada sai do navegador, a não ser o pedido à IA,
// que é feito pela conta Claude de quem abriu a página. As funções de IA são as de verdade (supabase/functions).
import rodarAi from 'funcao:ritual-ai';
import rodarMind from 'funcao:ritual-mind';
import rodarPlan from 'funcao:ritual-plan';

export type Session = any;
export type SupabaseClient = any;

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PRE = 'proto:';
const ler = <T,>(k: string, padrao: T): T => { try { return JSON.parse(localStorage.getItem(PRE + k) ?? 'null') ?? padrao; } catch { return padrao; } };
const gravar = (k: string, v: unknown) => { try { if (v == null) localStorage.removeItem(PRE + k); else localStorage.setItem(PRE + k, JSON.stringify(v)); } catch { /* sem armazenamento: vale até fechar */ } };

/** Apaga tudo do protótipo e abre de novo, como na primeira vez. */
export async function recomecar() {
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* */ }
  const { db } = await import('../src/db/db');
  await Promise.race([db.delete().catch(() => undefined), espera(3000)]);
  location.reload();
}

/* ---------------- Login ---------------- */
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
const PESSOA = { id: '00000000-0000-4000-8000-000000000001', email: 'pessoa.nova@exemplo.com' };
const TOKEN = `${b64({ alg: 'none' })}.${b64({ role: 'authenticated', sub: PESSOA.id })}.x`;
let sessao: any = ler('sessao', null);
const ouvintes = new Set<(e: string, s: any) => void>();
const mudarSessao = (e: string, s: any) => { sessao = s; gravar('sessao', s && { ...s, provider_refresh_token: undefined }); ouvintes.forEach((f) => f(e, s)); };

function perguntarLogin(tarefas: boolean) {
  return new Promise<boolean>((ok) => {
    const el = document.createElement('div');
    el.className = 'proto-login';
    el.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="pl-t"><h2 id="pl-t">Login simulado</h2>
      <p>${tarefas ? 'No app, o Google pede aqui a permissão para ler e atualizar as tarefas.' : 'No app, abre aqui a tela do Google para escolher a conta.'} No protótipo, entra uma pessoa fictícia, sem senha.</p>
      <button type="button" class="sim" data-testid="login-sim">Entrar como pessoa nova</button><button type="button" class="nao">Cancelar</button></div>`;
    const fim = (v: boolean) => { el.remove(); ok(v); };
    el.querySelector('.sim')!.addEventListener('click', () => fim(true));
    el.querySelector('.nao')!.addEventListener('click', () => fim(false));
    document.body.append(el);
    (el.querySelector('.sim') as HTMLElement).focus();
  });
}

const auth = {
  getSession: async () => ({ data: { session: sessao }, error: null }),
  onAuthStateChange: (f: (e: string, s: any) => void) => { ouvintes.add(f); return { data: { subscription: { unsubscribe: () => ouvintes.delete(f) } } }; },
  signInWithOAuth: async ({ options }: any) => {
    const tarefas = /tasks/.test(options?.scopes ?? '');
    if (!(await perguntarLogin(tarefas))) return { error: new Error('login cancelado') };
    await espera(500);
    if (tarefas) gravar('gtasks', true);
    mudarSessao('SIGNED_IN', { access_token: TOKEN, user: PESSOA, provider_refresh_token: tarefas ? 'prototipo' : undefined });
    return { error: null };
  },
  signOut: async () => { mudarSessao('SIGNED_OUT', null); return { error: null }; }
};

/* ---------------- Banco ---------------- */
/** Só o que o "servidor" cria (a Pauta) desce para o app; o que o app envia já está no aparelho. */
let descer: any[] = [];
const linha = (id: string, kind: string, data: any) => { const t = new Date().toISOString(); descer.push({ id, kind, data, deleted: false, client_updated_at: t, server_updated_at: t }); };

function consulta(tabela: string, servidor = false) {
  let modo = 'select', id = '';
  const q: any = {
    then: (ok: any, erro: any) => (async () => {
      if (modo !== 'select') return { data: null, error: null };
      await espera(350);
      if (tabela !== 'records') return { data: [], error: null };
      const data = descer; descer = [];
      return { data, error: null };
    })().then(ok, erro),
    maybeSingle: async () => {
      // As funções de IA leem os ajustes da pessoa (tratamento, módulos, quem define cada plano).
      if (tabela !== 'records' || id !== 'settings' || !servidor) return { data: null, error: null };
      const { get } = await import('../src/db/db');
      return { data: { data: await get<'settings'>('settings') }, error: null };
    }
  };
  for (const m of ['select', 'gt', 'gte', 'lt', 'lte', 'or', 'order', 'limit', 'is', 'in', 'filter']) q[m] = () => q;
  q.eq = (k: string, v: string) => { if (k === 'id') id = v; return q; };
  for (const m of ['insert', 'upsert', 'update', 'delete']) q[m] = () => { modo = m; return q; };
  return q;
}

const arquivos = new Map<string, Blob>();
const storage = { from: () => ({
  upload: async (p: string, b: Blob) => { arquivos.set(p, b); return { data: { path: p }, error: null }; },
  download: async (p: string) => (arquivos.has(p) ? { data: arquivos.get(p), error: null } : { data: null, error: new Error('Arquivo não encontrado') }),
  createSignedUrl: async (p: string) => (arquivos.has(p) ? { data: { signedUrl: URL.createObjectURL(arquivos.get(p)!) }, error: null } : { data: null, error: new Error('Arquivo não encontrado') }),
  remove: async (ps: string[]) => { ps.forEach((p) => arquivos.delete(p)); return { data: null, error: null }; }
}) };

/* ---------------- IA ---------------- */
/** As funções chamam a API da Anthropic; aqui o pedido vai ao Claude da própria página. */
async function fetchDaIA(url: string, init: any) {
  const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });
  if (!String(url).startsWith('https://api.anthropic.com/')) return resp(404, { error: { message: 'Fora do protótipo.' } });
  const { system, messages } = JSON.parse(init.body);
  const partes: any[] = typeof messages[0].content === 'string' ? [{ type: 'text', text: messages[0].content }] : messages[0].content;
  try {
    const sample = await Promise.race([(window as any).claude?.use?.('sample') ?? null, espera(20000).then(() => null)]);
    if (!sample) throw new Error('A IA não abriu nesta tela. Abra o protótipo pelo app do Claude, com a sua conta.');
    const anexos = partes.filter((p) => p.type !== 'text');
    if (anexos.some((p) => p.type !== 'image' || p.source?.media_type === 'application/pdf')) throw new Error('No protótipo a IA lê só foto. O PDF funciona no app.');
    const images = await Promise.all(anexos.map(async (p) => new Blob([Uint8Array.from(atob(p.source.data), (c) => c.charCodeAt(0))], { type: p.source.media_type })));
    const r = await sample(`${system}\n\n${partes.filter((p) => p.type === 'text').map((p) => p.text).join('\n')}`, { modelTier: 'default', cache: false, ...(images.length ? { images } : {}) });
    return resp(200, { content: [{ type: 'text', text: r.text }] });
  } catch (e: any) {
    const msg = e?.code === 'rate_limited' ? 'O limite de uso do Claude foi atingido. Tente mais tarde.' : e?.code === 'not_granted' ? 'Para testar a IA, permita que a página use o Claude.' : e?.message ?? String(e);
    return resp(502, { error: { message: msg } });
  }
}
const encodeBase64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
type Funcao = (deno: any, cc: any, f: any, b: any) => void;
function subir(fn: Funcao) {
  let atende: (r: Request) => Promise<Response> = async () => new Response('{}');
  const env: Record<string, string> = { ANTHROPIC_API_KEY: 'prototipo', SUPABASE_URL: 'https://prototipo.invalid', SUPABASE_SERVICE_ROLE_KEY: 'prototipo' };
  fn({ env: { get: (k: string) => env[k] }, serve: (h: any) => { atende = h; } }, () => ({ rpc: async () => ({ data: true, error: null }), from: (t: string) => consulta(t, true), storage }), fetchDaIA, encodeBase64);
  return async (body: unknown) => (await atende(new Request('https://prototipo.invalid/', { method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }))).json();
}

/* ---------------- Tarefas, integrações e Pauta ---------------- */
const tarefas = (chave: string, conta?: string) => (body: any) => {
  const lista: any[] = ler(chave, []);
  const agora = new Date().toISOString();
  if (body.action === 'sync') return { status: 'ok', lists: { dbc: 'trabalho', pessoal: 'pessoal' }, tasks: lista, ...(conta ? { conta } : {}) };
  const results: any[] = [];
  for (const op of body.ops ?? []) {
    const i = lista.findIndex((t) => t.id === op.id);
    if (op.op === 'create') { const t = { status: 'needsAction', title: '', ...op.task, id: `t${Date.now()}${Math.random().toString(36).slice(2, 7)}`, list: op.list, updated: agora, parent: typeof op.parentRef === 'number' ? results[op.parentRef]?.task?.id : op.parent }; lista.push(t); results.push({ task: t }); }
    else if (i < 0) results.push(op.op === 'delete' ? { ok: true } : { error: 'não encontrada', gone: true });
    else if (op.op === 'delete') { lista.splice(i, 1); results.push({ ok: true }); }
    else { lista[i] = { ...lista[i], ...(op.op === 'move' ? { list: op.dest } : op.task), updated: agora }; results.push({ task: lista[i] }); }
  }
  gravar(chave, lista);
  return { results };
};
const gtasks = tarefas('tarefas-google'), todoist = tarefas('tarefas-todoist', 'prototipo');

const dia = (mais = 0) => { const d = new Date(); d.setDate(d.getDate() + mais); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function conexoes(body: any) {
  if (String(body.action).startsWith('todoist_')) return todoist({ ...body, action: body.action.slice(8) });
  if (body.action === 'conectar') return { ok: true, nome: 'Conta de exemplo' };
  if (body.action === 'agenda') return { eventos: [0, 1, 3].map((n) => ({ id: `ex${n}`, inicio: `${dia(n)}T15:00`, fim: `${dia(n)}T16:00`, titulo: 'Compromisso de exemplo' })) };
  if (body.action === 'hevy') return { treinos: [] };
  return { ok: true };
}

/** Uma edição de exemplo com os temas que a pessoa escolheu. */
async function noticias() {
  const hoje = dia();
  const { get } = await import('../src/db/db');
  const lentes = ((await get<'newsprefs'>('newsprefs'))?.lentes ?? []).filter((l) => l.nivel !== 'nao');
  if (!lentes.length) return { error: 'Escolha os temas da Pauta primeiro.' };
  setTimeout(() => linha(`pauta:${hoje}`, 'pauta', {
    date: hoje, status: 'pronta', geradaEm: Date.now(), createdAt: Date.now(), lidas: [],
    itens: [0, 1, 2, 3, 4].map((k) => ({ l: lentes[k % lentes.length], k })).map(({ l, k }) => ({
      id: `${hoje}-${k + 1}`, lente: l.id, titulo: `Exemplo de notícia sobre ${l.nome}`, fonte: 'Fonte de exemplo', url: 'https://example.com/', data: hoje, minutos: 3,
      resumo: 'Texto de exemplo. No app, aqui fica o resumo da matéria com o fato, quem está envolvido e o número que importa.',
      porque: 'Texto de exemplo. No app, a editora explica por que a notícia interessa a esta pessoa.',
      impactos: [{ area: 'vida', nivel: 'medio', texto: 'Texto de exemplo do impacto nesta área.' }], acao: '', verificado: true
    }))
  }), 4000);
  return { status: 'gerando' };
}

/** A busca de cidade e o clima não saem do protótipo: qualquer nome é aceito, sem previsão. */
const fetchReal = window.fetch.bind(window);
window.fetch = (async (u: any, i?: any) => {
  const url = String(u?.url ?? u);
  if (url.includes('geocoding-api.open-meteo.com')) return new Response(JSON.stringify({ results: [{ name: new URL(url).searchParams.get('name'), latitude: -15.8, longitude: -47.9 }] }));
  if (url.includes('api.open-meteo.com')) return new Response('{}');
  return fetchReal(u, i);
}) as typeof fetch;

const FUNCOES: Record<string, (body: any) => any> = {
  'ritual-ai': subir(rodarAi), 'ritual-mind': subir(rodarMind), 'ritual-plan': subir(rodarPlan),
  'ritual-gtasks': (b) => (ler('gtasks', false) ? gtasks(b) : { status: 'not_connected' }),
  'ritual-conexoes': conexoes, 'ritual-news': noticias,
  'ritual-food': (b) => (b.action === 'search' ? { items: [] } : b.action === 'images_batch' ? { done: 0, left: 0 } : { item: null }),
  'ritual-svc': (b) => (b.action === 'intervals_sync' ? { wellness: 0, activities: 0, pushed: 0 } : { ok: true, sent: 0 })
};

export const createClient = (_u?: string, _k?: string, _o?: any): any => ({
  auth, storage, from: (t: string) => consulta(t), rpc: async () => ({ data: true, error: null }),
  functions: { invoke: async (nome: string, { body }: any) => {
    await espera(300);
    try { return { data: await FUNCOES[nome](body), error: null }; }
    catch (e: any) { return { data: null, error: { message: e?.message ?? String(e) } }; }
  } }
});
