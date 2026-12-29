import { describe, expect, it } from 'vitest';
import { aparelhoDe, notificacaoBloqueada, semNotificacao } from '../../src/lib/aparelho';
import { lerPixels } from '../../src/lib/codigoDeBarras';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

describe('orientações por aparelho', () => {
  it('reconhece iPhone, iPad (que se diz Mac), Android e computador', () => {
    expect(aparelhoDe(IPHONE, 'iPhone', 5)).toBe('iphone');
    expect(aparelhoDe(MAC, 'MacIntel', 5)).toBe('iphone');
    expect(aparelhoDe(MAC, 'MacIntel', 0)).toBe('computador');
    expect(aparelhoDe('Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/141.0', 'Linux armv8l', 5)).toBe('android');
  });
  it('quem está no iPhone não recebe orientação de Android', () => {
    for (const t of [semNotificacao('iphone', false), semNotificacao('iphone', true), notificacaoBloqueada('iphone')]) expect(t).not.toContain('Android');
    expect(semNotificacao('iphone', false)).toContain('Adicionar à Tela de Início');
  });
});

/** Desenha um EAN-13 em RGBA, como sairia de um quadro da câmera. */
function ean13(cod: string, mod: number, claro: number, escuro: number) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const R = (d: number) => L[d].replace(/./g, (b) => (b === '1' ? '0' : '1')), G = (d: number) => R(d).split('').reverse().join('');
  const n = cod.split('').map(Number);
  const barras = '101' + n.slice(1, 7).map((d, i) => (P[n[0]][i] === 'L' ? L[d] : G(d))).join('') + '01010' + n.slice(7).map(R).join('') + '101';
  const w = (barras.length + 24) * mod, h = 240, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = barras[Math.floor(x / mod) - 12] === '1' && y > 30 && y < 210 ? escuro : claro, i = (y * w + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  return { px, w, h };
}
describe('leitor de código de barras', () => {
  it('lê o código, inclusive com pouco contraste', () => {
    for (const [c, e] of [[255, 0], [190, 80]]) { const { px, w, h } = ean13('7891000100103', 4, c, e); expect(lerPixels(px, w, h)).toBe('7891000100103'); }
  });
  it('lê o código deitado, como numa lata', () => {
    const { px, w, h } = ean13('7891000100103', 4, 230, 30), g = new Uint8ClampedArray(px.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g.set(px.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (x * h + (h - 1 - y)) * 4);
    expect(lerPixels(g, h, w)).toBe('7891000100103');
  });
  it('sem código na imagem, não inventa', () => {
    expect(lerPixels(new Uint8ClampedArray(320 * 240 * 4).fill(200), 320, 240)).toBeUndefined();
  });
});
