// Telas abertas, para entender onde as pessoas param. Só a área e quantas vezes, nunca o que há dentro dela.
// Nada sai do aparelho se a medição estiver desligada no banco (ritual.abertura.medicao), se a pessoa recusou em Ajustes ou na conta que administra.
import { create } from 'zustand';
import { db } from '../db/db';
import { supabase, useSync } from './sync';

const ROTAS: [string, string][] = [['/treino', 'treino'], ['/plano/training', 'treino'], ['/alimentacao', 'dieta'], ['/plano/food', 'dieta'], ['/compras', 'dieta'], ['/cuidados', 'pele'], ['/pele', 'pele'], ['/plano/skin', 'pele'], ['/revisao', 'pele'], ['/mente', 'mente'], ['/ritual', 'mente'], ['/diario', 'mente'], ['/ciclo', 'ciclo'], ['/peso', 'peso'], ['/habitos', 'habitos'], ['/rastreadores', 'habitos'], ['/listas', 'tarefas'], ['/pauta', 'pauta'], ['/carreira', 'carreira'], ['/leitura', 'leitura'], ['/indicadores', 'indicadores'], ['/evolucao', 'indicadores'], ['/semana', 'indicadores'], ['/seu-mes', 'indicadores'], ['/ia', 'ia'], ['/minha-constancia', 'constancia'], ['/loja', 'loja'], ['/planos', 'planos'], ['/integracoes', 'integracoes'], ['/ajustes', 'ajustes'], ['/personalizar', 'ajustes'], ['/perfil', 'perfil']];
export const areaDaRota = (p: string) => (p === '/' ? 'hoje' : ROTAS.find(([r]) => p === r || p.startsWith(`${r}/`))?.[1] ?? 'outras');
/** Cuidados, Mente, Ciclo e Peso viram uma área só antes de sair do aparelho: abrir cada uma já diria algo de saúde. */
export const areaSemSaude = (a: string) => (['pele', 'mente', 'ciclo', 'peso'].includes(a) ? 'cuidado' : a);

/** undefined = ainda não perguntou. */
export const useMedicao = create<{ ligada?: boolean }>(() => ({ ligada: (typeof window !== 'undefined' && (window as any).__RITUAL_TEST_MEDICAO) || undefined }));
type Marco = { marco: 'entrada' | 'entrada_fim' | 'viu_planos' | 'assinar' | 'cancelou' | 'motivo' | 'erro'; detalhe?: string };
let areas: Record<string, number> = {}, marcos: Marco[] = [], dono: string | undefined, relogio: ReturnType<typeof setTimeout> | undefined;

/** Desligou em Ajustes: para de contar e apaga o que já tinha sido contado. */
export async function pararMedicao() { areas = {}; marcos = []; if (supabase && dono) { const { error } = await supabase.rpc('uso_apagar'); if (error) console.error(error); } }
async function recusou() { return !!((await db.records.get('settings')) as any)?.semMedicao; }
async function perguntar(uid: string) {
  if (!supabase || (window as any).__RITUAL_TEST_MEDICAO) return;
  const { data, error } = await supabase.rpc('medicao_ligada');
  if (useSync.getState().session?.user.id !== uid || error) return;
  useMedicao.setState({ ligada: data === true });
  if (data !== true) { areas = {}; marcos = []; }
}
useSync.subscribe((s) => {
  const id = s.session?.user.id;
  if (id === dono) return;
  // Outra conta no mesmo aparelho não herda o que ficou por enviar.
  if (dono) { areas = {}; marcos = []; }
  dono = id; useMedicao.setState({ ligada: undefined });
  if (id) setTimeout(() => void perguntar(id), 0);
});
function agendar() { relogio ??= setTimeout(() => { relogio = undefined; void enviar(); }, 60_000); }
export function anotarTela(rota: string) { if (useMedicao.getState().ligada === false) return; const a = areaSemSaude(areaDaRota(rota)); areas[a] = (areas[a] ?? 0) + 1; agendar(); }
export function anotarMarco(marco: Marco['marco'], detalhe?: string) { if (useMedicao.getState().ligada === false || marcos.length >= 20) return; marcos.push({ marco, detalhe }); agendar(); }
export async function enviar() {
  if (!useMedicao.getState().ligada || !dono || !navigator.onLine || (!Object.keys(areas).length && !marcos.length)) return;
  const a = areas, m = marcos, uid = dono; areas = {}; marcos = [];
  if (await recusou() || uid !== dono) return;
  const teste = (window as any).__RITUAL_TEST_USO as undefined | ((a: unknown, m: unknown) => void);
  if (teste) { teste(a, m); return; }
  const { error } = await supabase!.rpc('uso_anotar', { p_areas: a, p_marcos: m });
  if (error && uid === dono) { for (const [k, n] of Object.entries(a)) areas[k] = (areas[k] ?? 0) + n; marcos = [...m, ...marcos].slice(0, 20); }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void enviar(); });
