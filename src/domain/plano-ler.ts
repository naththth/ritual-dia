// Lê PDF, foto ou prints do plano que um profissional fez e devolve o texto, como está no original.
import type { AreaAcomp } from '../db/types';
import { shrinkImage } from '../lib/image';
import { askAI } from './ai';
import { avisoDaLeitura, separarArquivos } from './apps-plano';

const MAX_PDF = 12 * 1024 * 1024;
/** O servidor recusa acima de 19 milhões de caracteres. */
const MAX_JUNTOS = 18_000_000;

async function preparar(f: File): Promise<{ mime: string; data: string }> {
  if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
    if (f.size > MAX_PDF) throw new Error('PDF grande demais (máximo 12 MB). Envie só as páginas do plano ou prints delas.');
    const b = new Uint8Array(await f.arrayBuffer()); let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return { mime: 'application/pdf', data: btoa(s) };
  }
  try { return await shrinkImage(f, 2000); } catch { throw new Error(`Não consegui abrir ${f.name}. Envie em JPG, PNG ou PDF.`); }
}

export async function lerPlano(area: AreaAcomp, arquivos: File[]): Promise<{ texto: string; aviso: string }> {
  const { vao, sobraram } = separarArquivos(arquivos);
  const imgs: { mime: string; data: string }[] = [];
  for (const f of vao) imgs.push(await preparar(f));
  if (imgs.reduce((a, i) => a + i.data.length, 0) > MAX_JUNTOS) throw new Error('Juntos, os arquivos ficaram pesados demais. Envie em duas vezes: o texto novo entra embaixo.');
  const r = await askAI<any>('plano_ler', { area: area === 'pele' ? 'cuidados com a pele' : area }, imgs);
  const texto = String(r?.texto ?? '').trim();
  if (!texto) throw new Error(r?.aviso || 'Não encontrei um plano neste arquivo.');
  return { texto, aviso: avisoDaLeitura(vao.length, sobraram, texto) };
}
