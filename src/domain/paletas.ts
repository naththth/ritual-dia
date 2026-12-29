// Paletas de cor: os valores ficam em src/styles/paletas.css (atributo data-paleta no <html>). Aqui, só o catálogo e a troca.
import type { PaletaId, Tema } from '../db/types';

export const PALETAS: { id: PaletaId; nome: string; cores: [string, string, string, string]; papel: string }[] = [
  // 'terra' segue como chave da padrão, para quem já tinha escolhido não precisar de migração. 'argila' saiu e cai nela.
  { id: 'terra', nome: 'Vinho', papel: '#F5EFEA', cores: ['#3D130D', '#F2743E', '#E3A857', '#D8DCBA'] },
  { id: 'mar', nome: 'Mar', papel: '#EFF4F4', cores: ['#0F2A36', '#5CC8C0', '#F2C14E', '#CFE0E6'] },
  { id: 'mata', nome: 'Mata', papel: '#F3F2E9', cores: ['#1F2A17', '#C9E45A', '#D9B36C', '#D5E0CC'] },
  { id: 'ameixa', nome: 'Ameixa', papel: '#F6F1F6', cores: ['#321A3A', '#F08CA0', '#B9AAF7', '#E8D9E6'] },
  { id: 'grafite', nome: 'Grafite', papel: '#F3F3F0', cores: ['#17191B', '#FF7A45', '#B7C4CF', '#DDE0DA'] }
];

const CHAVE = 'paleta', CHAVE_TEMA = 'tema';
const sistema = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined);
let atual: { id?: PaletaId; tema: Tema } = { tema: 'claro' };

/** Cor da barra de notificações: a mesma da barra de baixo do app (.bottombar), para as duas fecharem a tela como num app nativo.
    No escuro repete a conta de escuro-ajustes.css (62% do card com preto), menos na Vinho, que fica no vinho do manifesto
    nos dois temas para emendar com a barra de botões do Android. Essa barra não lê isto:
    usa o theme_color do manifesto (vite.config.ts), gravado na instalação. */
export function corDaBarra(id: PaletaId, escuro: boolean, card = ''): string {
  const p = PALETAS.find((x) => x.id === id) ?? PALETAS[0];
  if (!escuro || p.id === 'terra' || !/^#[0-9a-f]{6}$/i.test(card)) return p.cores[0];
  return '#' + [1, 3, 5].map((i) => Math.round(parseInt(card.slice(i, i + 2), 16) * .62).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Aplica na hora e guarda no aparelho, para a próxima abertura já nascer com a cor certa. */
export function aplicarPaleta(id: PaletaId | undefined, tema: Tema = atual.tema) {
  atual = { id, tema };
  const p = PALETAS.find((x) => x.id === id) ?? PALETAS[0];
  const el = document.documentElement;
  if (p.id === 'terra') delete el.dataset.paleta; else el.dataset.paleta = p.id;
  const escuro = tema === 'escuro' || (tema === 'auto' && !!sistema()?.matches);
  if (escuro) el.dataset.tema = 'escuro'; else delete el.dataset.tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', corDaBarra(p.id, escuro, getComputedStyle(el).getPropertyValue('--card').trim()));
  try { localStorage.setItem(CHAVE, p.id); localStorage.setItem(CHAVE_TEMA, tema); } catch { /* opcional */ }
}
export function paletaDoAparelho() {
  let id: string | null = null, tema: string | null = null;
  try { id = localStorage.getItem(CHAVE); tema = localStorage.getItem(CHAVE_TEMA); } catch { /* */ }
  aplicarPaleta((id ?? undefined) as PaletaId | undefined, tema === 'escuro' || tema === 'auto' ? tema : 'claro');
  // Em "conforme o aparelho", acompanha a troca do sistema com o app aberto.
  sistema()?.addEventListener?.('change', () => { if (atual.tema === 'auto') aplicarPaleta(atual.id); });
}
