// Google Tasks: é onde as tarefas dela vivem, para ver e anotar também no PC. O Ritual guarda uma cópia de cada tarefa
// (o resto do app continua lendo as tarefas daqui, inclusive sem internet) e concilia nos dois sentidos:
// - lista DBC <-> categoria de trabalho da Carreira; lista Pessoal <-> todo o resto;
// - título, descrição (nota), dia (data), situação e subtarefas vão e voltam;
// - prioridade, lembrete com horário, etiquetas e o resto ficam só no Ritual (o Google não tem esses campos).
// Quem mudou por último ganha quando os dois lados mudaram a mesma tarefa.
import { create as createStore } from 'zustand';
import { db, get, notifyWrite, update } from '../db/db';
import { supabase, useSync } from '../sync/sync';
import { toKey, todayKey, type DateKey } from '../lib/dates';
import type { AnyRecord, GLink, Subtask, Task, TasksApp } from '../db/types';

export interface GTask { id: string; list: string; listName?: string; title: string; notes?: string; due?: string }
export type GTasksResult = { status: 'ok'; tasks: GTask[] } | { status: 'not_connected' | 'not_configured' };

/** Tarefa como o Google devolve (formato enxuto da função). */
export interface RTask {
  id: string; list: string; title: string; notes?: string; due?: string;
  status: 'needsAction' | 'completed'; completed?: string; parent?: string;
  deleted?: boolean; hidden?: boolean; updated: string; position?: string;
}
export interface RemoteTaskFields { title?: string; notes?: string; due?: string | null; status?: 'needsAction' | 'completed'; completed?: string | null }
export type Op =
  | { op: 'create'; list: string; task: RemoteTaskFields; parent?: string; parentRef?: number }
  | { op: 'patch'; list: string; id: string; task: RemoteTaskFields }
  | { op: 'move'; list: string; id: string; dest: string }
  | { op: 'delete'; list: string; id: string };
export interface OpResult { task?: RTask; ok?: boolean; error?: string; gone?: boolean }
export type SyncResponse = { status: 'ok'; lists: { dbc: string; pessoal: string }; tasks: RTask[];
  /** O app só devolve as concluídas recentes (Todoist): concluída que falta não é tarefa apagada. */
  parcial?: boolean; conta?: string } | { status: 'not_connected' | 'not_configured' };
export interface Api { sync(): Promise<SyncResponse>; batch(ops: Op[]): Promise<OpResult[]> }

export const PERSONAL_CAT = 'cat:pessoal';
export const WORK_CAT = 'cat:trabalho';

// Nos testes, a janela traz uma versão simulada.
const fake = () => (typeof window !== 'undefined' ? (window as any).__RITUAL_TEST_GTASKS : undefined) as undefined | ((action: string, body: any) => any);
export const gtasksTesting = () => !!fake();

/** App de tarefas da conta. Sem escolha, o Google Tasks, como sempre foi. */
export const NOME_APP: Record<TasksApp, string> = { google: 'Google Tasks', todoist: 'Todoist', ritual: 'Ritual' };
let app: TasksApp = 'google';
let conta = '';
/** Vínculo da tarefa com o app em uso. De outra conta do Todoist não vale. */
const elo = (t: Pick<Task, 'g' | 'td'>): GLink | undefined => (app === 'todoist' ? (t.td && (!conta || t.td.conta === conta) ? t.td : undefined) : t.g);
const comElo = (g: GLink): Partial<Task> => (app === 'todoist' ? { td: { ...g, conta } } : { g });
/** Subtarefa que nasceu lá leva o id de lá com este prefixo. */
const pre = () => (app === 'todoist' ? 'td:' : 'g:');

async function call(body: Record<string, unknown>) {
  const f = fake();
  if (f) return f(String(body.action), body);
  if (!supabase) throw new Error('Sincronização não configurada.');
  const { data, error } = app === 'todoist'
    ? await supabase.functions.invoke('ritual-conexoes', { body: { ...body, action: `todoist_${body.action}` } })
    : await supabase.functions.invoke('ritual-gtasks', { body });
  if (error) throw new Error(`Não consegui falar com o ${NOME_APP[app]} agora.`);
  if (data?.error) throw new Error(String(data.error));
  return data;
}

export const defaultApi: Api = {
  sync: () => call({ action: 'sync' }),
  batch: async (ops) => ((await call({ action: 'batch', ops })) as { results: OpResult[] }).results ?? []
};

/** Legado: o desfazer de conversas antigas da Carreira ainda usa. */
export async function updateGTask(list: string, id: string, patch: { due?: string | null; status?: 'completed' | 'needsAction' }) {
  await call({ action: 'update', list, id, ...patch });
}

/* ---------- Estado para a tela ---------- */
export type GState = 'local' | 'idle' | 'syncing' | 'ok' | 'not_connected' | 'not_configured' | 'error';
export const useGTasks = createStore<{ state: GState; last?: number; error?: string }>(() => ({ state: 'idle' }));

/* ---------- Conversão ---------- */
const isDone = (t: Task) => t.status !== 'pendente';

/** Retrato do que é conciliado com o Google. Se mudar, a tarefa precisa subir. */
export function shapeOf(t: Task, workCat: string) {
  const done = isDone(t);
  return JSON.stringify([
    t.title.trim(), (t.description ?? '').trim(), t.plannedDate ?? null, done, done ? t.completedDate ?? null : null,
    t.categoryId === workCat, (t.subtasks ?? []).map((s) => [s.id, s.title.trim(), !!s.done])
  ]);
}

/** Versão do lado do Google: a tarefa e as subtarefas (mudar uma subtarefa não muda a data da mãe). */
export function versionOf(r: RTask, kids: RTask[]) {
  return [r.updated, r.list, ...kids.map((k) => `${k.id}:${k.updated}`).sort()].join('|');
}

/** Dia de conclusão vira meio-dia de Brasília, para não trocar de dia no fuso. */
const completedAt = (d: DateKey) => `${d}T15:00:00.000Z`;

export function toRemote(t: Task): RemoteTaskFields {
  const done = isDone(t);
  return {
    title: t.title.trim(), notes: (t.description ?? '').trim(), due: t.plannedDate ?? null,
    status: done ? 'completed' : 'needsAction', completed: done ? completedAt(t.completedDate ?? todayKey()) : null
  };
}

const byPosition = (a: RTask, b: RTask) => (a.position ?? '').localeCompare(b.position ?? '');
const subGid = (t: Task, s: Subtask) => elo(t)?.subs?.[s.id] ?? (s.id.startsWith(pre()) ? s.id.slice(pre().length) : undefined);

/** Campos da tarefa daqui a partir do Google. Prioridade, lembrete e o resto não são tocados. */
export function fromRemote(r: RTask, kids: RTask[], lists: { dbc: string }, workCat: string, local?: Task): Partial<Task> {
  const done = r.status === 'completed';
  const back = new Map(Object.entries((local && elo(local))?.subs ?? {}).map(([sid, gid]) => [gid, sid]));
  return {
    title: r.title.trim() || 'Sem título',
    description: r.notes?.trim() || undefined,
    plannedDate: r.due ?? null,
    status: done ? (local?.status === 'arquivada' ? 'arquivada' : 'concluida') : 'pendente',
    completedDate: done ? (r.completed ? toKey(new Date(r.completed)) : local?.completedDate ?? todayKey()) : null,
    categoryId: r.list === lists.dbc ? workCat : local && local.categoryId !== workCat ? local.categoryId : PERSONAL_CAT,
    subtasks: kids.filter((k) => !k.deleted).sort(byPosition).map((k) => ({ id: back.get(k.id) ?? `${pre()}${k.id}`, title: k.title.trim(), done: k.status === 'completed' }))
  };
}

/** A tarefa tem algo para subir ao Google? */
export function needsPush(t: Task, workCat: string) {
  const g = elo(t);
  if (t.deleted) return !!g && !g.gone;
  // No Todoist, e na volta dele, o histórico concluído não é recriado.
  if (!g) return t.status !== 'arquivada' && ((app !== 'todoist' && !t.td) || t.status === 'pendente');
  return shapeOf(t, workCat) !== g.h;
}

/* ---------- Escrita local sem perder o que mudou no meio ---------- */
async function writeTask(id: string, patch: Partial<Task>, opts: { deleted?: boolean } = {}) {
  const cur = (await db.records.get(id)) as Task | undefined;
  if (!cur) return;
  await db.records.put({ ...cur, ...patch, ...(opts.deleted ? { deleted: 1 } : {}), updatedAt: Math.max(Date.now(), cur.updatedAt + 1), dirty: 1 } as AnyRecord);
}

/* ---------- Conciliação ---------- */
let running = false;
let lastPull = 0;
const PULL_EVERY = 60_000;

/**
 * Concilia as tarefas daqui com o Google Tasks. Sem nada para subir, só lê o Google a cada minuto (ou quando force).
 * Devolve quantas tarefas mudaram aqui ou lá.
 */
export async function syncGoogleTasks(opts: { force?: boolean; api?: Api; now?: () => number } = {}): Promise<number> {
  const api = opts.api ?? defaultApi;
  const now = opts.now ?? Date.now;
  if (running) return 0;
  app = (await get<'settings'>('settings'))?.tasksApp ?? 'google';
  // Só no Ritual: nada sai daqui.
  if (app === 'ritual') { useGTasks.setState({ state: 'local', error: undefined }); return 0; }
  const nome = NOME_APP[app];
  const daLa = (id: string) => id.startsWith(pre());
  const base = await get<'careerbase'>('careerbase');
  const workCat = base?.workCategoryId ?? WORK_CAT;
  const locals0 = (await db.records.where('kind').equals('task').toArray()) as Task[];
  if (!opts.force && now() - lastPull < PULL_EVERY && !locals0.some((t) => needsPush(t, workCat))) return 0;
  running = true;
  useGTasks.setState({ state: 'syncing', error: undefined });
  let changes = 0;
  try {
    const res = await api.sync();
    if (res.status !== 'ok') { useGTasks.setState({ state: res.status }); return 0; }
    lastPull = now();
    conta = res.conta ?? '';
    const { lists } = res;
    const listOf = (t: Task) => (t.categoryId === workCat ? lists.dbc : lists.pessoal);
    const kidsOf = new Map<string, RTask[]>();
    for (const r of res.tasks) if (r.parent) kidsOf.set(r.parent, [...(kidsOf.get(r.parent) ?? []), r]);
    const tops = new Map(res.tasks.filter((r) => !r.parent).map((r) => [r.id, r]));
    // Relê: a tela pode ter mudado algo enquanto o Google respondia.
    const locals = (await db.records.where('kind').equals('task').toArray()) as Task[];
    const linked = new Set<string>();
    // Quem trocou de app: a tarefa daqui reencontra a de lá pelo título, em vez de virar uma segunda.
    const locais = new Set(locals.map((t) => elo(t)?.id).filter((x): x is string => !!x));
    const soltas = [...tops.values()].filter((r) => !r.deleted && r.status !== 'completed' && !locais.has(r.id));
    const adotar = (t: Task) => {
      const i = soltas.findIndex((r) => r.title.trim().toLowerCase() === t.title.trim().toLowerCase() && r.list === listOf(t));
      return i < 0 ? undefined : soltas.splice(i, 1)[0];
    };
    const groups: { ops: Op[]; done: (rs: OpResult[]) => Promise<void> }[] = [];

    const createGroup = (t: Task) => {
      const list = listOf(t);
      const subs = t.subtasks ?? [];
      // Subtarefas entram de trás para frente: o Google põe cada nova no topo, então a ordem final fica igual.
      const ops: Op[] = [{ op: 'create', list, task: toRemote(t) }, ...[...subs].reverse().map((s) => ({ op: 'create' as const, list, parentRef: -1, task: { title: s.title.trim(), status: s.done ? 'completed' as const : 'needsAction' as const } }))];
      groups.push({ ops, done: async (rs) => {
        const top = rs[0]?.task;
        if (!top) return;
        const map: Record<string, string> = {};
        [...subs].reverse().forEach((s, i) => { const k = rs[i + 1]?.task; if (k) map[s.id] = k.id; });
        await writeTask(t.id, comElo({ id: top.id, list, v: '', h: shapeOf(t, workCat), subs: map }));
        changes++;
      } });
    };

    for (const t of locals) {
      const g0 = elo(t);
      if (!g0) {
        if (t.deleted || t.status === 'arquivada' || ((res.parcial || t.td) && t.status !== 'pendente')) continue;
        const igual = app === 'todoist' || t.td ? adotar(t) : undefined;
        if (igual) {
          linked.add(igual.id);
          // Junta as subtarefas pelo título e traz as que só existem lá: reencontrar não pode apagar nada.
          const subs: Record<string, string> = {}, lista = [...(t.subtasks ?? [])];
          for (const k of (kidsOf.get(igual.id) ?? []).filter((x) => !x.deleted)) {
            const s = lista.find((x) => !subs[x.id] && x.title.trim().toLowerCase() === k.title.trim().toLowerCase());
            if (s) subs[s.id] = k.id; else lista.push({ id: `${pre()}${k.id}`, title: k.title.trim(), done: k.status === 'completed' });
          }
          // Retrato vazio: na próxima rodada a versão daqui, que é a mais completa, sobe para a tarefa reencontrada.
          await writeTask(t.id, { subtasks: lista, ...comElo({ id: igual.id, list: igual.list, v: '', h: '', subs }) });
          changes++;
        } else createGroup(t);
        continue;
      }
      linked.add(g0.id);
      const r = tops.get(g0.id);
      const kids = r ? kidsOf.get(r.id) ?? [] : [];
      const localDirty = shapeOf(t, workCat) !== g0.h;
      if (t.deleted) {
        if (g0.gone) continue;
        if (!r || r.deleted) { await writeTask(t.id, comElo({ ...g0, gone: true }), { deleted: true }); continue; }
        const g = g0;
        groups.push({ ops: [{ op: 'delete', list: r.list, id: r.id }], done: async (rs) => { if (rs[0]?.ok) { await writeTask(t.id, comElo({ ...g, gone: true }), { deleted: true }); changes++; } } });
        continue;
      }
      if (!r && res.parcial && t.status !== 'pendente') continue; // concluída antiga: o app não lista mais
      if (!r || r.deleted) {
        // Sumiu do Google: se ela mexeu aqui depois (ou desfez uma exclusão), volta para lá; senão, sai daqui também.
        const back = r ? t.updatedAt > Date.parse(r.updated) : localDirty;
        if (back) { createGroup(t); continue; }
        await writeTask(t.id, comElo({ ...g0, gone: true }), { deleted: true });
        changes++;
        continue;
      }
      const v = versionOf(r, kids);
      const remoteChanged = v !== g0.v;
      if (remoteChanged && (!localDirty || Date.parse(r.updated) > t.updatedAt)) {
        const patch = fromRemote(r, kids, lists, workCat, t);
        const after = { ...t, ...patch } as Task;
        const subs: Record<string, string> = {};
        for (const s of after.subtasks) { const gid = subGid(t, s) ?? undefined; if (gid && !daLa(s.id)) subs[s.id] = gid; }
        const g: GLink = { id: r.id, list: r.list, v, h: shapeOf(after, workCat), subs };
        if (shapeOf(t, workCat) === g.h) await writeTask(t.id, comElo(g));
        else { await writeTask(t.id, { ...patch, ...comElo(g) }); changes++; }
        continue;
      }
      if (!localDirty) continue;
      // Sobe o que mudou aqui: troca de lista, campos e subtarefas.
      const target = listOf(t);
      const ops: Op[] = [];
      if (r.list !== target) ops.push({ op: 'move', list: r.list, id: r.id, dest: target });
      ops.push({ op: 'patch', list: target, id: r.id, task: toRemote(t) });
      const kidById = new Map(kids.filter((k) => !k.deleted).map((k) => [k.id, k]));
      const keep = new Set<string>();
      const newSubs: Subtask[] = [];
      const map: Record<string, string> = { ...(g0.subs ?? {}) };
      for (const s of t.subtasks ?? []) {
        const gid = subGid(t, s);
        const k = gid ? kidById.get(gid) : undefined;
        if (k) {
          keep.add(k.id);
          if (k.title.trim() !== s.title.trim() || (k.status === 'completed') !== s.done) ops.push({ op: 'patch', list: k.list, id: k.id, task: { title: s.title.trim(), status: s.done ? 'completed' : 'needsAction', completed: s.done ? new Date(now()).toISOString() : null } });
        } else newSubs.push(s);
      }
      for (const k of kidById.values()) if (!keep.has(k.id)) ops.push({ op: 'delete', list: k.list, id: k.id });
      const firstNew = ops.length;
      [...newSubs].reverse().forEach((s) => ops.push({ op: 'create', list: target, parent: r.id, task: { title: s.title.trim(), status: s.done ? 'completed' : 'needsAction' } }));
      const snapshot = shapeOf(t, workCat);
      groups.push({ ops, done: async (rs) => {
        const moved = r.list !== target ? rs[0]?.task : undefined;
        [...newSubs].reverse().forEach((s, i) => { const k = rs[firstNew + i]?.task; if (k) map[s.id] = k.id; });
        for (const sid of Object.keys(map)) if (!(t.subtasks ?? []).some((s) => s.id === sid)) delete map[sid];
        if (rs.some((x) => x.error)) {
          // Parte não subiu: guarda o que já foi criado e tenta o resto na próxima rodada.
          await writeTask(t.id, comElo({ ...g0, subs: map, list: moved?.list ?? g0.list }));
          return;
        }
        await writeTask(t.id, comElo({ id: moved?.id ?? r.id, list: target, v: '', h: snapshot, subs: map }));
        changes++;
      } });
    }

    // Novas no Google (anotadas no PC, no Gmail ou no app do Tasks): entram aqui.
    for (const r of tops.values()) {
      if (r.deleted || linked.has(r.id) || (res.parcial && r.status === 'completed')) continue;
      const id = `task:${app === 'todoist' ? 'td' : 'g'}:${r.id}`;
      if (await db.records.get(id)) continue;
      const kids = kidsOf.get(r.id) ?? [];
      const fields = fromRemote(r, kids, lists, workCat);
      const rec = { title: '', priority: 'media', tags: [], history: [{ at: now(), text: `Criada no ${nome}` }], ...fields } as Task;
      const t = { ...rec, id, kind: 'task', createdAt: now(), updatedAt: now(), deleted: 0, dirty: 1 } as Task;
      Object.assign(t, comElo({ id: r.id, list: r.list, v: versionOf(r, kids), h: shapeOf(t, workCat) }));
      await db.records.put(t as AnyRecord);
      changes++;
    }

    // Envia em lotes; cada grupo fica inteiro no mesmo lote (subtarefa nova precisa da mãe criada antes).
    let errors = 0;
    for (let i = 0; i < groups.length;) {
      const batch: typeof groups = [];
      const ops: Op[] = [];
      while (i < groups.length && (batch.length === 0 || ops.length + groups[i].ops.length <= 40)) {
        const gr = groups[i++];
        const start = ops.length;
        for (const o of gr.ops) ops.push(o.op === 'create' && o.parentRef === -1 ? { ...o, parentRef: start } : o);
        batch.push(gr);
      }
      const rs = await api.batch(ops);
      let at = 0;
      for (const gr of batch) {
        const slice = rs.slice(at, at + gr.ops.length);
        at += gr.ops.length;
        if (slice.some((x) => x?.error)) errors++;
        await gr.done(slice);
      }
    }
    if (changes) notifyWrite();
    useGTasks.setState({ state: errors ? 'error' : 'ok', last: now(), error: errors ? `Algumas tarefas não subiram para o ${nome} agora. O app tenta de novo.` : undefined });
    return changes;
  } catch (e) {
    useGTasks.setState({ state: 'error', error: (e as Error).message || `Não consegui falar com o ${nome} agora.` });
    return changes;
  } finally {
    running = false;
  }
}

/** Troca o app de tarefas. Nada é apagado no anterior; as pendentes passam a viver também no novo. */
export async function trocarAppDeTarefas(novo: TasksApp) {
  if (((await get<'settings'>('settings'))?.tasksApp ?? 'google') !== novo) await update<'settings'>('settings', { tasksApp: novo });
  lastPull = 0;
  await syncGoogleTasks({ force: true });
}

/** Para os testes: começa do zero. */
export function resetGoogleTasksSync() { running = false; lastPull = 0; app = 'google'; conta = ''; useGTasks.setState({ state: 'idle', last: undefined, error: undefined }); }

/** Pede uma rodada já (abrir a tela, botão Atualizar). Só roda logada ou nos testes. */
export function refreshGoogleTasks(force = true) {
  if (!useSync.getState().session && !gtasksTesting()) return;
  void syncGoogleTasks({ force });
}
