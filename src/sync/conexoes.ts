// Integrações por conta. A chave de cada serviço vai para o servidor, que confere e guarda; o app nunca a lê de volta.
import { supabase, useSync } from './sync';
import { all, byDateRange, db, get, getMeta, notifyWrite, remove, setMeta, update, upsert } from '../db/db';
import { addDays, todayKey } from '../lib/dates';
import { agendaPorDia, hevyParaTreino, type EventoServidor, type HevyWorkout } from '../domain/conexoes';
import type { Conexao, Workout } from '../db/types';

export type Servico = 'intervals' | 'todoist' | 'hevy' | 'agenda';
const fake = () => (typeof window !== 'undefined' ? (window as any).__RITUAL_TEST_CONEXOES : undefined) as undefined | ((action: string, body: any) => any);
export const conexoesEmTeste = () => !!fake();

async function chamar<T = any>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const f = fake();
  if (f) { const r = await f(action, body); if (r?.error) throw new Error(r.error); return r; }
  if (!supabase || !useSync.getState().session) throw new Error('Entre com Google para conectar.');
  if (!navigator.onLine) throw new Error('Sem conexão agora.');
  const { data, error } = await supabase.functions.invoke('ritual-conexoes', { body: { action, ...body } });
  if (error) {
    const b = await (error as any).context?.json?.().catch(() => null);
    throw new Error(b?.error ?? 'Não consegui falar com o serviço agora. Tente de novo.');
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export const conectar = (servico: Servico, chave: string, extra: Record<string, unknown> = {}) => chamar<{ ok: true; nome?: string }>('conectar', { servico, chave, ...extra });
export const desconectar = (servico: Servico | 'google_tasks') => chamar('desconectar', { servico });

export async function marcarConexao(k: 'hevy' | 'agenda' | 'todoist', c: Conexao | undefined) {
  const s = await get<'settings'>('settings');
  await update<'settings'>('settings', { conexoes: { ...(s?.conexoes ?? {}), [k]: c } });
}

/* ---------- Agenda ---------- */
export async function puxarAgenda() {
  const de = todayKey(), ate = addDays(de, 14);
  const r = await chamar<{ eventos: EventoServidor[] }>('agenda', { de, ate });
  const dias = agendaPorDia(r.eventos ?? [], de, ate);
  const antes = await byDateRange('agenda', de, addDays(ate, 1));
  for (const d of antes) if (!dias[d.date]) await remove(d.id);
  for (const [date, eventos] of Object.entries(dias)) {
    const cur = antes.find((x) => x.date === date);
    if (JSON.stringify(cur?.eventos) !== JSON.stringify(eventos)) await upsert('agenda', `agenda:${date}`, { date, eventos });
  }
  await marcaHora('agenda');
  return Object.values(dias).reduce((a, x) => a + x.length, 0);
}
export async function limparAgenda() { for (const d of await all('agenda')) await remove(d.id); }

/* ---------- Hevy ---------- */
export async function puxarHevy(dias = 30) {
  const r = await chamar<{ treinos: HevyWorkout[] }>('hevy', { desde: addDays(todayKey(), -dias) });
  let n = 0;
  for (const h of r.treinos ?? []) {
    const w = hevyParaTreino(h);
    if (!w) continue;
    const id = `workout:hevy:${h.id}`;
    const jaTem = await db.records.get(id);
    if (jaTem) continue; // já entrou (ou foi apagado aqui): não volta sozinho
    // Mesmo treino já veio do relógio: completa com os exercícios em vez de duplicar.
    const t0 = Date.parse(w.startTime!);
    const doDia = (await byDateRange('workout', w.date, w.date)) as Workout[];
    if (doDia.some((x) => x.exercises?.some((e) => e.id.startsWith(`hevy-${h.id}-`)))) continue;
    const irmao = doDia.find((x) => combina(x, t0));
    if (irmao) await update<'workout'>(irmao.id, { exercises: w.exercises });
    else await upsert('workout', id, w);
    n++;
  }
  await juntarHevy();
  await marcaHora('hevy');
  if (n) notifyWrite();
  return n;
}

/** Horário da última leitura: fica só no aparelho, para não gravar ajustes à toa. */
const marcaHora = (k: 'agenda' | 'hevy') => setMeta(`conexao:${k}`, Date.now());
/** Ao abrir o app ou voltar a ele: agenda a cada 30 min, Hevy a cada hora. Falha fica quieta e tenta na próxima. */
let atualizando = false;
export async function atualizarConexoes() {
  if (atualizando || (!fake() && (!useSync.getState().session || !navigator.onLine))) return;
  atualizando = true;
  try {
    const c = (await get<'settings'>('settings'))?.conexoes;
    const passou = async (k: 'agenda' | 'hevy', min: number) => Date.now() - ((await getMeta<number>(`conexao:${k}`)) ?? 0) > min * 60_000;
    if (c?.agenda?.on && await passou('agenda', 30)) await puxarAgenda().catch(() => undefined);
    if (c?.hevy?.on && await passou('hevy', 60)) await puxarHevy(14).catch(() => undefined);
    else if (c?.hevy?.on) await juntarHevy();
  } finally { atualizando = false; }
}
/** O Hevy pode chegar antes do relógio: quando o mesmo treino aparece depois com os dados dele, os dois viram um. */
async function juntarHevy() {
  for (const h of (await all('workout')).filter((w) => w.id.startsWith('workout:hevy:') && w.startTime && w.date >= addDays(todayKey(), -30))) {
    const par = ((await byDateRange('workout', h.date, h.date)) as Workout[]).find((x) => combina(x, Date.parse(h.startTime!)));
    if (!par) continue;
    await update<'workout'>(par.id, { exercises: h.exercises, rpe: par.rpe ?? h.rpe, feeling: par.feeling ?? h.feeling });
    await remove(h.id);
  }
}
const combina = (x: Workout, t0: number) => !!x.startTime && !x.id.startsWith('workout:hevy:') && !x.exercises?.length && ['mod:musculacao', 'mod:lpo'].includes(x.modalityId) && Math.abs(Date.parse(x.startTime) - t0) < 45 * 60_000;
