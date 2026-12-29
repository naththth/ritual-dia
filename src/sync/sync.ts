import { idaSemVolta, irAoGoogle, loginDireto, pegarVolta } from './google';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { db, getMeta, onLocalWrite, putClean, setMeta } from '../db/db';
import type { AnyRecord, Photo, Settings } from '../db/types';
import { create as createStore } from 'zustand';
import { toast } from '../state/store';

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

// Trava do login dentro da própria página, no lugar da trava do navegador (navigator.locks), que no app instalado
// às vezes fica presa e deixa tudo esperando: abertura, IA e sincronização.
let lockChain: Promise<unknown> = Promise.resolve();
async function pageLock<R>(_name: string, _timeout: number, fn: () => Promise<R>): Promise<R> {
  const run = lockChain.then(() => Promise.race([fn(), new Promise<R>((_, rej) => setTimeout(() => rej(new Error('Login demorou para responder.')), 15000))]));
  lockChain = run.catch(() => undefined);
  return run;
}

export const supabase: SupabaseClient | null = URL_ && KEY
  ? createClient(URL_, KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, lock: pageLock as any } })
  : null;

export type SyncState = 'local' | 'offline' | 'syncing' | 'synced' | 'pending' | 'error';

interface SyncStore {
  session: Session | null;
  state: SyncState;
  lastSync?: number;
  /** true quando a autorização do Google Tasks acabou de ser guardada; false se falhou. */
  gtasksSaved?: boolean;
  error?: string;
  ready: boolean;
}
export const useSync = createStore<SyncStore>(() => ({ session: null, state: 'local', ready: false }));

const BUCKET = 'skin-photos';
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;

function toRow(r: AnyRecord, userId: string) {
  const { id, kind, updatedAt, deleted, dirty: _d, ...rest } = r as any;
  return { id, user_id: userId, kind, data: rest, deleted: !!deleted, client_updated_at: new Date(updatedAt).toISOString() };
}
function fromRow(row: any): AnyRecord {
  return { ...row.data, id: row.id, kind: row.kind, deleted: row.deleted ? 1 : 0, updatedAt: new Date(row.client_updated_at).getTime(), dirty: 0 } as AnyRecord;
}

export const deOutraConta = (dono: string | undefined, atual: string) => !!dono && dono !== atual;

export function scheduleSync(delay = 1200) {
  if (!supabase || !useSync.getState().session) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

export async function syncNow(): Promise<void> {
  const session = useSync.getState().session;
  if (!supabase || !session) return;
  if (!navigator.onLine) { useSync.setState({ state: 'offline' }); return; }
  if (running) { again = true; return; }
  running = true;
  useSync.setState({ state: 'syncing', error: undefined });
  try {
    const userId = session.user.id;
    // Um aparelho guarda os dados de uma conta só: sem isto, entrar com outra conta subiria os dados da anterior.
    const dono = await getMeta<string>('conta');
    if (deOutraConta(dono, userId)) throw new Error('Este aparelho guarda os dados de outra conta. Em Ajustes, toque em "Apagar dados deste aparelho" e entre de novo.');
    if (!dono) await setMeta('conta', userId);

    if (!(await getMeta<string>(`pull:${userId}`))) await puxar(userId, true);

    // 1) envia o que mudou localmente
    const dirty = await db.records.where('dirty').equals(1).toArray();
    for (let i = 0; i < dirty.length; i += 200) {
      const chunk = dirty.slice(i, i + 200);
      const { error } = await supabase.from('records').upsert(chunk.map((r) => toRow(r, userId)), { onConflict: 'user_id,id' });
      if (error) throw error;
      await db.transaction('rw', db.records, async () => {
        for (const r of chunk) {
          const cur = await db.records.get(r.id);
          if (cur && cur.updatedAt === r.updatedAt) await db.records.put({ ...cur, dirty: 0 });
        }
      });
    }

    // 2) envia fotos pendentes
    await uploadPhotos(userId);

    // 3) recebe o que mudou no servidor
    await puxar(userId);
    // Musculação do relógio no horário de uma aula vira a aula (o Garmin não tem LPO).
    try { const { reconcileClasses } = await import('../domain/classes'); if (await reconcileClasses()) again = true; } catch (e) { console.error(e); }
    // Tarefas: concilia com o Google Tasks (lê a cada minuto; sobe na hora o que mudou aqui).
    try { const { syncGoogleTasks } = await import('../domain/gtasks'); await syncGoogleTasks(); } catch (e) { console.error(e); }

    const left = await db.records.where('dirty').equals(1).count();
    useSync.setState({ state: left ? 'pending' : 'synced', lastSync: Date.now() });
  } catch (e: any) {
    useSync.setState({ state: navigator.onLine ? 'error' : 'offline', error: e?.message ?? String(e) });
  } finally {
    running = false;
    if (again) { again = false; scheduleSync(300); }
  }
}

/** O que a entrada de uma pessoa nova grava. Numa conta que já existe, esses registros já têm dono: os da nuvem. */
const DA_ENTRADA = new Set(['settings', 'newsprefs', 'careerbase', 'category', 'cycle']);
export function nuvemVence(local: Pick<AnyRecord, 'dirty' | 'updatedAt'> | undefined, remote: Pick<AnyRecord, 'kind' | 'deleted' | 'updatedAt'>, contaPronta: boolean) {
  return !local || !local.dirty || (contaPronta && !remote.deleted && DA_ENTRADA.has(remote.kind)) || local.updatedAt <= remote.updatedAt;
}
/** Rastreadores sugeridos na entrada e ainda sem uso: a conta que já existe tem os dela. */
async function tirarRastreadoresDaEntrada() {
  const usados = new Set((await db.records.where('kind').equals('tlog').toArray()).map((x: any) => x.trackerId));
  const sobra = (await db.records.where('kind').equals('tracker').toArray()).filter((t) => t.dirty && t.id.startsWith('tracker:ideia:') && !usados.has(t.id));
  await db.records.bulkDelete(sobra.map((t) => t.id));
}

/** Recebe o que mudou no servidor desde a última leitura. Na primeira de um aparelho, os ajustes da conta valem sobre os
 *  que acabaram de ser criados aqui: quem começou sem entrar não pode apagar módulos e perfil da própria conta. */
async function puxar(userId: string, primeira = false) {
  if (!supabase) return;
  // Conta que já tem uma Rittu: na primeira leitura, vale o que está na nuvem sobre o que a entrada acabou de gravar aqui.
  let contaPronta = false;
  if (primeira) {
    const { data, error } = await supabase.from('records').select('data').eq('id', 'settings').eq('deleted', false).maybeSingle();
    if (error) throw error;
    contaPronta = !!(data?.data as Settings | undefined)?.onboarded;
    if (contaPronta) await tirarRastreadoresDaEntrada();
  }
  // Cursor composto (horário + id): linhas gravadas no mesmo instante não ficam para trás entre páginas.
  const saved = (await getMeta<string>(`pull:${userId}`)) ?? '1970-01-01T00:00:00Z';
  let [cursor, lastId] = saved.includes('|') ? saved.split('|') : [saved, ''];
  for (;;) {
    let q = supabase.from('records').select('*');
    q = lastId ? q.or(`server_updated_at.gt."${cursor}",and(server_updated_at.eq."${cursor}",id.gt."${lastId}")`) : q.gt('server_updated_at', cursor);
    const { data, error } = await q.order('server_updated_at', { ascending: true }).order('id', { ascending: true }).limit(500);
    if (error) throw error;
    if (!data?.length) break;
    const incoming: AnyRecord[] = [];
    for (const row of data) {
      const remote = fromRow(row);
      const local = await db.records.get(remote.id);
      if (nuvemVence(local, remote, contaPronta)) incoming.push(remote);
    }
    if (incoming.length) await putClean(incoming);
    cursor = data[data.length - 1].server_updated_at;
    lastId = data[data.length - 1].id;
    if (data.length < 500) break;
  }
  await setMeta(`pull:${userId}`, lastId ? `${cursor}|${lastId}` : cursor);
}

async function uploadPhotos(userId: string) {
  if (!supabase) return;
  const pending = await db.blobs.where('uploaded').equals(0).toArray();
  for (const b of pending) {
    const meta = (await db.records.get(b.id)) as Photo | undefined;
    if (!meta || meta.deleted) continue;
    const path = `${userId}/${meta.date}/${b.id.replace(/[^a-zA-Z0-9-]/g, '_')}.jpg`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, b.blob, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    await db.blobs.update(b.id, { uploaded: 1 });
    const cur = (await db.records.get(b.id)) as Photo;
    await db.records.put({ ...cur, storagePath: path, updatedAt: cur.updatedAt + 1, dirty: 1 });
  }
}

/** Busca a foto: primeiro no aparelho, depois no armazenamento privado. */
export async function loadPhoto(p: Photo): Promise<Blob | undefined> {
  const local = await db.blobs.get(p.id);
  if (local) return local.blob;
  if (!supabase || !p.storagePath || !useSync.getState().session) return undefined;
  const { data, error } = await supabase.storage.from(BUCKET).download(p.storagePath);
  if (error || !data) return undefined;
  await db.blobs.put({ id: p.id, blob: data, uploaded: 1 });
  return data;
}

export async function deletePhotoRemote(p: Photo) {
  if (supabase && p.storagePath && useSync.getState().session) {
    await supabase.storage.from(BUCKET).remove([p.storagePath]);
  }
  await db.blobs.delete(p.id);
}

export async function signInWithGoogle() {
  if (!supabase) throw new Error('Sincronização não configurada.');
  if (loginDireto(window.location.origin) && !idaSemVolta()) return irAoGoogle();
  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
  if (error) throw error;
}

const GTASKS_FLAG = 'gtasks-connect';
/** Entra de novo com Google pedindo também acesso às tarefas (Google Tasks), com autorização duradoura. */
export async function connectGoogleTasks() {
  if (!supabase) throw new Error('Sincronização não configurada.');
  try { localStorage.setItem(GTASKS_FLAG, String(Date.now())); } catch { /* */ }
  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, scopes: 'https://www.googleapis.com/auth/tasks', queryParams: { access_type: 'offline', prompt: 'consent' } } });
  if (error) throw error;
}
/** Volta do login com tarefas: guarda a autorização no servidor (nunca no aparelho). */
async function saveGoogleTasksToken(session: Session) {
  let flag = '';
  try { flag = localStorage.getItem(GTASKS_FLAG) ?? ''; } catch { /* */ }
  const rt = (session as any).provider_refresh_token as string | undefined;
  if (!flag || !rt || !supabase) return;
  const { error } = await supabase.rpc('save_user_secret', { p_provider: 'google_tasks', p_secret: rt, p_meta: { scope: 'tasks' } });
  try { localStorage.removeItem(GTASKS_FLAG); } catch { /* */ }
  useSync.setState({ gtasksSaved: !error });
  if (!error) setTimeout(() => void import('../domain/gtasks').then((m) => m.trocarAppDeTarefas('google')), 0);
}

export async function signOut() {
  if (!supabase) return;
  await supabase.auth.signOut();
  useSync.setState({ session: null, state: 'local' });
}

/** Volta do login recusada: diz o motivo em português e limpa o endereço. */
export function erroDeEntrada(busca: string, hash: string): string | undefined {
  const q = new URLSearchParams(busca), h = new URLSearchParams(hash.replace(/^#\/?/, ''));
  const d = q.get('error_description') ?? h.get('error_description');
  if (!d && !q.get('error') && !h.get('error')) return undefined;
  if (/signups? not allowed|database error saving new user|cadastro fechado/i.test(d ?? '')) return 'Esse e-mail ainda não foi convidado. Peça o seu convite no site da Rittu e entre quando ele chegar.';
  return 'Não consegui entrar com Google. Tente de novo.';
}

/** O site abre o app com ?entrar=google (contratação, em site/assinar). */
export const pediuEntrada = (busca: string) => new URLSearchParams(busca).get('entrar') === 'google';

export async function initSync() {
  const recusa = erroDeEntrada(window.location.search, window.location.hash);
  if (recusa) {
    window.history.replaceState(window.history.state, '', window.location.pathname + '#/');
    toast(recusa, undefined, 'error', { sticky: true });
  }
  const doSite = pediuEntrada(window.location.search);
  // Sai do endereço antes de tudo: voltar ou recarregar não dispara o login outra vez.
  if (doSite) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash);
  if (!supabase) { useSync.setState({ ready: true, state: 'local' }); return; }
  // getSession pode demorar (renovação do login sem rede); não deixa a sincronização travar por isso.
  const { data } = await Promise.race([
    supabase.auth.getSession(),
    new Promise<{ data: { session: null } }>((r) => setTimeout(() => r({ data: { session: null } }), 6000))
  ]) as any;
  // Voltou do Google direto para o app: o Supabase confere a prova e abre a sessão.
  const volta = pegarVolta();
  if (volta) {
    const r = 'erro' in volta ? { data: { session: null }, error: { message: volta.erro } }
      : await Promise.race([
        supabase.auth.signInWithIdToken({ provider: 'google', token: volta.token, nonce: volta.nonce }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Login demorou para responder.')), 15000))
      ]).catch((e) => ({ data: { session: null }, error: e as Error }));
    if (r.error) console.error('Login com Google:', r.error.message);
    if (r.data.session) data.session = r.data.session;
    else if (!data.session) toast(erroDeEntrada(`?${new URLSearchParams({ error: 'login', error_description: r.error?.message ?? '' })}`, '')!, undefined, 'error', { sticky: true });
  }
  // Veio do botão "Entrar com Google" do site e ainda não tem sessão: segue direto para o Google.
  if (doSite && !data.session && navigator.onLine) await signInWithGoogle().catch((e) => { console.error(e); toast('Não consegui abrir o Google. Toque em Entrar com Google.', undefined, 'error'); });
  useSync.setState({ session: data.session, state: data.session ? 'pending' : 'local', ready: true });
  // limpa ?code= da URL após o retorno do login
  if (window.location.search.includes('code=')) {
    const keepApp = new URLSearchParams(window.location.search).get('app') === '1' || window.matchMedia?.('(display-mode: standalone)').matches;
    window.history.replaceState(window.history.state, '', window.location.pathname + (keepApp ? '?app=1' : '') + window.location.hash);
  }
  supabase.auth.onAuthStateChange((_e, session) => {
    const had = useSync.getState().session;
    useSync.setState({ session, state: session ? 'pending' : 'local' });
    // fora do callback: chamar o Supabase dentro dele pode travar o login
    if (session && !had) setTimeout(() => void syncNow(), 0);
    if (session) setTimeout(() => void saveGoogleTasksToken(session), 0);
  });
  onLocalWrite(() => scheduleSync());
  window.addEventListener('online', () => scheduleSync(200));
  window.addEventListener('offline', () => useSync.getState().session && useSync.setState({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(200); });
  setInterval(() => scheduleSync(0), 90_000);
  if (data.session) await syncNow();
}
