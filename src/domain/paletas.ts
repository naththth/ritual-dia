// Paletas de cor: os valores ficam em src/styles/paletas.css (atributo data-paleta no <html>). Aqui, só o catálogo e a troca.
import type { PaletaId } from '../db/types';

export const PALETAS: { id: PaletaId; nome: string; cores: [string, string, string, string]; papel: string }[] = [
  { id: 'terra', nome: 'Terra', papel: '#EFE6D3', cores: ['#2A1A10', '#AB4A24', '#EDC15A', '#B3CEC6'] },
  { id: 'mar', nome: 'Mar', papel: '#E3EBEF', cores: ['#10222E', '#1D6382', '#F0C987', '#A9CFD6'] },
  { id: 'mata', nome: 'Mata', papel: '#E8ECDD', cores: ['#17251A', '#3C6B3F', '#E3C567', '#B9D3BC'] },
  { id: 'ameixa', nome: 'Ameixa', papel: '#F1E7EC', cores: ['#2A1424', '#8A2F62', '#F0C3A0', '#C9C6E4'] },
  { id: 'grafite', nome: 'Grafite', papel: '#ECECEA', cores: ['#1B1D21', '#3B4CA8', '#E6CF8B', '#BCCBD8'] },
  { id: 'argila', nome: 'Argila', papel: '#F4E8E1', cores: ['#31190F', '#B23F32', '#F2B98A', '#C3CDB8'] }
];

const CHAVE = 'paleta';
/** Aplica na hora e guarda no aparelho, para a próxima abertura já nascer com a cor certa. */
export function aplicarPaleta(id: PaletaId | undefined) {
  const p = PALETAS.find((x) => x.id === id) ?? PALETAS[0];
  const el = document.documentElement;
  if (p.id === 'terra') delete el.dataset.paleta; else el.dataset.paleta = p.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.papel);
  try { localStorage.setItem(CHAVE, p.id); } catch { /* opcional */ }
}
export function paletaDoAparelho() {
  let id: string | null = null;
  try { id = localStorage.getItem(CHAVE); } catch { /* */ }
  aplicarPaleta((id ?? undefined) as PaletaId | undefined);
}
