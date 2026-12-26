// Posts do LinkedIn: confirmar que saiu e medir o alcance. O LinkedIn não deixa um app pessoal ler posts nem números,
// então a pessoa confirma com um toque e os números entram por print ou digitados.
import type { Post, PostMetrics } from '../db/types';
import { get, update } from '../db/db';
import { diffDays, isoWeekday, todayKey, WEEKDAY_LONG, type DateKey } from '../lib/dates';
import { askAI } from './ai';

/** Medir sempre na mesma idade é o que permite comparar um post com o outro. */
export const MARCOS = [2, 7] as const;
export type Marco = (typeof MARCOS)[number];
type Numeros = Pick<PostMetrics, 'impressoes' | 'usuarios_alcancados' | 'reacoes' | 'comentarios' | 'compartilhamentos' | 'visualizacoes_do_perfil' | 'seguidores_obtidos' | 'engajamentos'>;
export const CAMPOS: [keyof Numeros, string][] = [
  ['impressoes', 'Impressões'], ['usuarios_alcancados', 'Pessoas alcançadas'], ['reacoes', 'Reações'], ['comentarios', 'Comentários'],
  ['compartilhamentos', 'Compartilhamentos'], ['visualizacoes_do_perfil', 'Visitas ao perfil'], ['seguidores_obtidos', 'Seguidores novos'], ['engajamentos', 'Interações no total']
];

/** Quantos dias o post tinha na medição, pela data de hoje do post: se ela corrigir a data, a conta acompanha. */
export const idade = (p: Post, m: { date: DateKey; dias: number }) => (p.date ? Math.max(0, diffDays(p.date, m.date)) : m.dias);

export interface Pendente { post: Post; tipo: 'confirmar' | 'medir'; marco?: Marco }
/** O que espera a pessoa hoje: post programado que já devia ter saído e post na hora de medir. */
export function pendentes(posts: Post[], hoje: DateKey): Pendente[] {
  const vivos = posts.filter((p) => !p.deleted && p.date);
  const confirmar = vivos.filter((p) => p.status === 'agendado' && p.date! <= hoje && diffDays(p.date!, hoje) <= 30)
    .sort((a, b) => a.date!.localeCompare(b.date!)).map((post): Pendente => ({ post, tipo: 'confirmar' }));
  const medir = vivos.filter((p) => p.status === 'publicado').flatMap((post): Pendente[] => {
    const d = diffDays(post.date!, hoje);
    const marco: Marco | undefined = d >= 7 && d <= 21 ? 7 : d >= 2 && d < 7 ? 2 : undefined;
    if (!marco || post.semMedir?.includes(marco)) return [];
    if (post.metrics && !post.medidas) return []; // números que vieram de fora do app: não pede de novo
    return post.medidas?.some((m) => idade(post, m) >= marco) ? [] : [{ post, tipo: 'medir', marco }];
  }).sort((a, b) => a.post.date!.localeCompare(b.post.date!));
  return [...confirmar, ...medir];
}

/** Aceita só endereço do LinkedIn e guarda sem os parâmetros de rastreio. */
export function linkDoPost(texto: string): string | undefined {
  const t = texto.trim();
  if (!t) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return /(^|\.)(linkedin\.com|lnkd\.in)$/i.test(u.hostname) && u.pathname.length > 1 ? `https://${u.hostname}${u.pathname}` : undefined;
  } catch { return undefined; }
}

const inteiro = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
export const limpar = (r: Record<string, unknown> | undefined): Numeros => Object.fromEntries(CAMPOS.map(([k]) => [k, inteiro(r?.[k])]).filter(([, v]) => v !== undefined));

export async function lerPrints(post: Post, imagens: { mime: string; data: string }[]) {
  const r = await askAI<any>('post_read', { hoje: todayKey(), titulo: post.title, publicado_em: post.date }, imagens);
  const numeros = limpar(r);
  if (!Object.keys(numeros).length) throw new Error('Não achei os números nesse print. Use a tela de análise do post.');
  return { numeros, aviso: typeof r?.observacao === 'string' ? r.observacao.trim() : '' };
}

/** Guarda a medição de hoje. Medir de novo no mesmo dia completa; em outro dia, vira mais um ponto da evolução. */
export async function guardarNumeros(id: string, n: Numeros, hoje: DateKey = todayKey()) {
  const p = await get<'post'>(id);
  if (!p) return;
  const dias = p.date ? Math.max(0, diffDays(p.date, hoje)) : 0;
  const medidas = [...(p.medidas ?? []).filter((m) => m.date !== hoje), { date: hoje, dias, numeros: { ...(p.medidas?.find((m) => m.date === hoje)?.numeros ?? {}), ...n } }].sort((a, b) => a.date.localeCompare(b.date));
  await update<'post'>(id, { metrics: { ...(p.metrics ?? {}), ...n }, medidas });
}

/** Números na idade do marco, com folga de dois dias. Medido mais tarde que isso, guarda, mas não entra na comparação. */
export const noMarco = (p: Post, m: Marco) => (p.medidas ?? []).find((x) => idade(p, x) >= m && idade(p, x) <= m + 2)?.numeros;

/** Compara com a média dos outros posts na mesma idade. Com menos de três, a média não diz nada. */
export function comparar(p: Post, posts: Post[]): { marco: Marco; dele: number; media: number } | undefined {
  for (const m of [7, 2] as const) {
    const dele = noMarco(p, m)?.impressoes;
    const outros = posts.filter((x) => x.id !== p.id && !x.deleted).map((x) => noMarco(x, m)?.impressoes).filter((x): x is number => x != null);
    if (dele != null && outros.length >= 3) return { marco: m, dele, media: Math.round(outros.reduce((a, b) => a + b, 0) / outros.length) };
  }
  return undefined;
}

/** Para a especialista de Carreira: o que saiu, quando, em que formato e com que resultado. */
export const paraIA = (p: Post) => ({
  titulo: p.title, data: p.date, dia: p.date && WEEKDAY_LONG[isoWeekday(p.date)], pilar: p.pilar,
  formato: p.images?.length ? (p.images.length > 1 ? `carrossel de ${p.images.length}` : 'imagem') : p.imageNote ? 'com arte' : undefined,
  numeros: p.metrics && limpar(p.metrics as Record<string, unknown>), com_2_dias: noMarco(p, 2), com_7_dias: noMarco(p, 7)
});
