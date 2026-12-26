// Lê a planilha de análises que o próprio LinkedIn exporta (.xlsx). Procura cada endereço de post seguido de data e número,
// sem depender do nome da aba nem do idioma.
import { strFromU8, unzipSync } from 'fflate';
import type { Post } from '../db/types';
import { create, get, update } from '../db/db';
import { diffDays, todayKey, type DateKey } from '../lib/dates';
import { guardarNumeros, linkDoPost } from './marca';

export interface LinhaPlanilha { url: string; date?: DateKey; impressoes?: number; engajamentos?: number }
const MAX = 15 * 1024 * 1024;

function abas(bytes: Uint8Array): string[][][] {
  // Só os textos e as abas; o teto de tamanho evita que um arquivo malicioso estoure a memória ao abrir.
  let soma = 0;
  const z = unzipSync(bytes, { filter: (f) => { if (!/^xl\/(sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name)) return false; soma += f.originalSize; if (soma > 60 * 1024 * 1024) throw new Error('Planilha grande demais.'); return true; } });
  const xml = (n: string) => new DOMParser().parseFromString(strFromU8(z[n]), 'application/xml');
  const texto = (e: Element) => Array.from(e.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
  const comuns = z['xl/sharedStrings.xml'] ? Array.from(xml('xl/sharedStrings.xml').getElementsByTagName('si')).map(texto) : [];
  return Object.keys(z).filter((n) => n.startsWith('xl/worksheets/')).map((n) => Array.from(xml(n).getElementsByTagName('row')).map((r) => {
    const linha: string[] = [];
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const col = [...(c.getAttribute('r') ?? '').replace(/\d/g, '')].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1;
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '', t = c.getAttribute('t');
      linha[col >= 0 ? col : linha.length] = t === 's' ? comuns[Number(v)] ?? '' : t === 'inlineStr' ? texto(c) : v;
    }
    return Array.from(linha, (x) => x ?? '');
  }));
}

/** Data da planilha: número do Excel, AAAA-MM-DD, ou com barras. 'mesAntes' vem do idioma do cabeçalho. */
export function dataDe(v: string, mesAntes: boolean): DateKey | undefined {
  const s = v.trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000).toISOString().slice(0, 10);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (iso) return iso.slice(1).join('-');
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (!m) return undefined;
  const a = Number(m[1]), b = Number(m[2]), [dia, mes] = a > 12 ? [a, b] : b > 12 ? [b, a] : mesAntes ? [b, a] : [a, b];
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? `${m[3]}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : undefined;
}
const numero = (v: string) => { const n = Number(v.trim().replace(/[.,\s](?=\d{3}(\D|$))/g, '')); return v.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined; };

export function lerLinhas(planilhas: string[][][]): LinhaPlanilha[] {
  const out = new Map<string, LinhaPlanilha>();
  for (const linhas of planilhas) {
    let cab: string[] = [];
    for (const l of linhas) {
      if (l.some((c) => /impress|engag|engaj/i.test(c)) && !l.some((c) => linkDoPost(c))) cab = l;
      const mesAntes = cab.some((c) => /publish date|post url/i.test(c));
      l.forEach((c, i) => {
        const url = /linkedin\.com|lnkd\.in/i.test(c) ? linkDoPost(c) : undefined;
        if (!url) return;
        const r = out.get(url) ?? { url };
        for (let k = i + 1; k <= i + 4 && k < l.length; k++) {
          if (/linkedin\.com|lnkd\.in/i.test(l[k])) break;
          const nome = cab[k] ?? '';
          if (/impress/i.test(nome)) r.impressoes = numero(l[k]) ?? r.impressoes;
          else if (/engag|engaj/i.test(nome)) r.engajamentos = numero(l[k]) ?? r.engajamentos;
          else r.date = dataDe(l[k], mesAntes) ?? r.date;
        }
        out.set(url, r);
      });
    }
  }
  return [...out.values()].filter((r) => r.impressoes != null || r.engajamentos != null);
}
export async function lerPlanilha(f: File): Promise<LinhaPlanilha[]> {
  if (f.size > MAX) throw new Error('Arquivo grande demais (máximo 15 MB).');
  let l: LinhaPlanilha[];
  try { l = lerLinhas(abas(new Uint8Array(await f.arrayBuffer()))); } catch (e: any) { throw new Error(/grande demais/.test(e?.message) ? e.message : 'Não consegui abrir. Use o arquivo .xlsx que o LinkedIn exporta.'); }
  if (!l.length) throw new Error('Não achei posts com números neste arquivo. No LinkedIn, use Exportar na análise dos posts.');
  return l;
}

const codigo = (u?: string) => u?.match(/(?:activity|share|ugcPost)[:-](\d{10,})/i)?.[1];
/** Liga cada linha a um post do app: pelo endereço, pelo código do post ou por ser o único publicado naquele dia. */
export function casar(linhas: LinhaPlanilha[], posts: Post[]): { linha: LinhaPlanilha; post?: Post }[] {
  const vivos = posts.filter((p) => !p.deleted), usados = new Set<string>();
  const certo = linhas.map((l) => { const p = vivos.find((x) => x.url === l.url || (!!codigo(l.url) && codigo(x.url) === codigo(l.url))); if (p) usados.add(p.id); return p; });
  return linhas.map((linha, i) => {
    if (certo[i]) return { linha, post: certo[i] };
    const doDia = vivos.filter((p) => !p.url && !usados.has(p.id) && p.date === linha.date && (p.status === 'publicado' || p.status === 'agendado'));
    if (!linha.date || doDia.length !== 1 || linhas.filter((x) => x.date === linha.date).length !== 1) return { linha };
    usados.add(doDia[0].id); return { linha, post: doDia[0] };
  });
}
export async function guardarPlanilha(pares: ReturnType<typeof casar>, criarNovos: boolean, hoje: DateKey = todayKey()) {
  let n = 0;
  for (const { linha: l, post } of pares) {
    if (!post && !criarNovos) continue;
    if (l.date && diffDays(l.date, hoje) < 0) continue;
    const id = post?.id ?? (await create('post', { title: `Post de ${l.date ? l.date.split('-').reverse().slice(0, 2).join('/') : 'data desconhecida'}`, status: 'publicado', date: l.date } as any)).id;
    const p = await get<'post'>(id);
    await update<'post'>(id, { status: 'publicado', date: p?.date ?? l.date, url: p?.url ?? l.url });
    await guardarNumeros(id, { ...(l.impressoes != null ? { impressoes: l.impressoes } : {}), ...(l.engajamentos != null ? { engajamentos: l.engajamentos } : {}) }, hoje);
    n++;
  }
  return n;
}
