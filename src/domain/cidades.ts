// Cidades: os 5.570 municípios do Brasil vão no app (funciona sem internet). Fora do Brasil, a busca aberta do Open-Meteo.
// A cidade só vale quando escolhida da lista: clima e índice UV dependem das coordenadas dela.
import type { Settings } from '../db/types';

export type Cidade = NonNullable<Settings['place']>;
let cache: Promise<Cidade[]> | null = null;
export function carregarCidades(): Promise<Cidade[]> {
  cache ??= fetch(`${(import.meta as any).env?.BASE_URL ?? '/'}data/cidades.json`).then((r) => r.json())
    .then((d) => (d.cidades as [string, string, number, number][]).map(([name, uf, lat, lon]) => ({ name, uf, lat, lon })))
    .catch((e) => { cache = null; throw e; });
  return cache;
}
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const rotuloCidade = (c?: Pick<Cidade, 'name' | 'uf'>) => (c ? [c.name, c.uf].filter(Boolean).join(', ') : '');

/** Começo do nome primeiro, depois começo de outra palavra. "sao jose sp" e "São José, SP" também acham. */
export function filtrarCidades(todas: Cidade[], texto: string, max = 6): Cidade[] {
  const q = norm(texto);
  if (q.length < 2) return [];
  const nota = (c: Cidade) => { const n = norm(c.name), cheio = `${n} ${norm(c.uf ?? '')}`; return n === q || cheio === q ? 0 : cheio.startsWith(q) ? 1 : cheio.includes(` ${q}`) ? 2 : 9; };
  return todas.map((c) => ({ c, n: nota(c) })).filter((x) => x.n < 9).sort((a, b) => a.n - b.n).slice(0, max).map((x) => x.c);
}

export async function buscarNoMundo(texto: string): Promise<Cidade[]> {
  const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=pt&name=${encodeURIComponent(texto.trim())}`)).json();
  return (j?.results ?? []).map((c: any) => ({ name: c.name, uf: [c.admin1, c.country].filter(Boolean).join(', ') || undefined, lat: c.latitude, lon: c.longitude }));
}
