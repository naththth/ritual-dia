// Guarda o jogo. Com conta, quem apura é a função ritual-jogo (moedas e prêmios não se gravam no aparelho);
// sem conta, a mesma regra roda aqui e fica só neste aparelho, sem prêmios de IA.
import { create } from 'zustand';
import { all, get, getMeta, onLocalWrite, setMeta, upsert } from '../db/db';
import { apurar, comprarProtetor, comprovarMeta, novoEstado, somar, usarDiaLivre, type Dia, type Estado, type ItemId } from '../domain/jogo';
import { metasDoJogo, retratoDoDia } from '../domain/jogo-dia';
import { compressImage } from '../lib/image';
import { modulosDe } from '../domain/modulos';
import { todayKey } from '../lib/dates';
import { supabase, syncNow, useSync } from './sync';
import { atualizarRecursos } from './recursos';

export const useJogo = create<{ estado?: Estado; conta: boolean; erro?: string }>(() => ({ conta: false }));

async function chamar(body: Record<string, unknown>): Promise<Estado> {
  const { data, error } = await supabase!.functions.invoke('ritual-jogo', { body: { ...body, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } });
  if (error) { const b = await (error as any).context?.json?.().catch(() => null); throw new Error(b?.error ?? 'Não consegui agora. Tente de novo.'); }
  if (!data?.estado) throw new Error('Não consegui agora. Tente de novo.');
  return data.estado as Estado;
}
const chave = (uid?: string) => `jogo:${uid ?? 'local'}`;

async function retratos(): Promise<Record<string, Dia>> {
  const hoje = todayKey(), on = modulosDe(await get<'settings'>('settings'));
  return { [somar(hoje, -1)]: await retratoDoDia(somar(hoje, -1), on), [hoje]: await retratoDoDia(hoje, on) };
}

let fila: Promise<unknown> = Promise.resolve();
let ultimo = '';
/** Uma operação por vez, para uma resposta atrasada não passar por cima de outra. */
function naFila<T>(f: () => Promise<T>): Promise<T> { const r = fila.then(f); fila = r.catch(() => undefined); return r; }

async function guardar(estado: Estado, conta: boolean, uid?: string) {
  useJogo.setState({ estado, conta, erro: undefined });
  await setMeta(chave(uid), estado);
}

export function atualizarJogo(): Promise<void> {
  return naFila(async () => {
    const { session, lastSync } = useSync.getState();
    const uid = session?.user.id, conta = !!uid && !!supabase;
    const salvo = await getMeta<Estado>(chave(uid));
    if (!useJogo.getState().estado && salvo) useJogo.setState({ estado: salvo, conta });
    // Com conta, só depois de receber a nuvem: um aparelho ainda vazio mandaria o dia incompleto.
    if (conta && (!lastSync || !navigator.onLine)) return;
    const dias = await retratos(), hoje = todayKey();
    const metas = (await metasDoJogo(hoje)).filter((m) => !m.fora).map((m) => m.id);
    const pedido = `${uid}|${hoje}|${JSON.stringify(dias)}|${metas.join()}`;
    if (pedido === ultimo) return;
    try {
      const estado = conta ? await chamar({ action: 'dias', dias, metas }) : apurar({ ...novoEstado(), ...salvo }, dias, hoje, metas);
      ultimo = pedido;
      await guardar(estado, conta, uid);
    } catch (e: any) { useJogo.setState({ erro: e?.message }); }
  });
}

export function gastar(action: 'protetor' | 'livre'): Promise<void> {
  return naFila(async () => {
    const uid = useSync.getState().session?.user.id;
    if (uid && supabase) {
      await guardar(await chamar({ action }), true, uid);
      if (action === 'livre') await atualizarRecursos();
      return;
    }
    const e = (await getMeta<Estado>(chave())) ?? novoEstado();
    await guardar(action === 'protetor' ? comprarProtetor(e, todayKey()) : usarDiaLivre(e, todayKey()), false);
  });
}

async function lerFoto(arquivo: File, max: number, qualidade: number) {
  const { blob } = await compressImage(arquivo, max, qualidade);
  const image = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(image)));
  return { image, hash: [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('') };
}
async function semRepetir(hash: string, id: string) {
  if ((await all('comprovante')).some((c) => c.hash === hash && c.id !== id)) throw new Error('Essa foto já comprovou outra coisa. Tire uma nova.');
}

/** Foto de um item do dia (hoje ou ontem). Precisa ser do próprio dia em diante. */
export async function comprovarItem(date: string, item: ItemId, arquivo: File): Promise<void> {
  if (arquivo.lastModified && todayKey(new Date(arquivo.lastModified)) < date) throw new Error('Essa foto é de antes. Use uma de agora.');
  const foto = await lerFoto(arquivo, 480, 0.6), id = `comprovante:${date}:${item}`;
  await semRepetir(foto.hash, id);
  await upsert('comprovante', id, { date, item, ...foto });
  if (useSync.getState().session) await syncNow(); // o servidor confere se a foto chegou
  await atualizarJogo();
}

/** A foto do dia só serve para a conferência: depois de 14 dias ela é apagada, e o resultado fica no placar. */
async function limparFotos() {
  const corte = somar(todayKey(), -14);
  for (const c of await all('comprovante')) if (c.item && c.image && c.date < corte) await upsert('comprovante', c.id, { image: '' });
}

/** Guarda o comprovante nos registros dela e pede o prêmio. */
export async function comprovar(metaId: string, arquivo: File): Promise<void> {
  const foto = await lerFoto(arquivo, 1000, 0.75), id = `comprovante:${metaId}`;
  await semRepetir(foto.hash, id);
  await upsert('comprovante', id, { metaId, date: todayKey(), ...foto });
  return naFila(async () => {
    const uid = useSync.getState().session?.user.id;
    if (uid && supabase) {
      await syncNow(); // o servidor confere se o comprovante chegou
      await guardar(await chamar({ action: 'meta', meta: metaId }), true, uid);
      return;
    }
    const e = { ...novoEstado(), ...(await getMeta<Estado>(chave())) };
    await guardar(comprovarMeta(e, metaId, todayKey()), false);
  });
}

let ligado = false;
/** Recalcula ao abrir, depois de cada registro e quando a sincronização termina. */
export function iniciarJogo() {
  if (ligado) return;
  ligado = true;
  let t: ReturnType<typeof setTimeout> | undefined;
  const depois = () => { clearTimeout(t); t = setTimeout(() => void atualizarJogo().catch((e) => console.error(e)), 700); };
  onLocalWrite(depois);
  useSync.subscribe((s, a) => { if (s.lastSync !== a.lastSync || s.session?.user.id !== a.session?.user.id) depois(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') depois(); });
  depois();
  void limparFotos().catch((e) => console.error(e));
}
