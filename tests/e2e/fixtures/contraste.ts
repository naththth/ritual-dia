import type { Page } from '@playwright/test';
/** Contraste de cada texto visível com o fundo de verdade, inclusive degradê (vale a pior parada). O axe pula fundo em degradê. */
export const medirContraste = (page: Page) => page.evaluate(() => {
  type C = [number, number, number, number];
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const g = cv.getContext('2d', { willReadFrequently: true })!, memo = new Map<string, C>();
  const cor = (s: string): C => { let c = memo.get(s); if (!c) { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = s; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; c = [d[0], d[1], d[2], d[3] / 255]; memo.set(s, c); } return c; };
  const sobre = (a: C, b: C): C => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1) as C;
  const lum = (c: C) => { const [r, v, b] = c.map((x) => { const y = x / 255; return y <= 0.04045 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * v + 0.0722 * b; };
  const razao = (a: C, b: C) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const paradas = (img: string) => (img.match(/(?:rgba?|color|oklch|oklab|hsla?)\([^()]*\)|#[0-9a-f]{3,8}/gi) ?? []).map(cor);
  const fundos = (el: Element | null): { cs: C[]; foto: boolean } => {
    if (!el) return { cs: [[255, 255, 255, 1]], foto: false };
    const st = getComputedStyle(el), f = cor(st.backgroundColor), img = st.backgroundImage;
    let camadas: C[] = [f];
    if (img.includes('gradient')) { const p = paradas(img); if (p.length) camadas = p.map((c) => (f[3] ? sobre(c, f) : c)); }
    const foto = img.includes('url(');
    if (camadas.every((c) => c[3] > 0.995)) return { cs: camadas, foto };
    const pai = fundos(el.parentElement);
    return { cs: camadas.flatMap((c) => pai.cs.map((p) => sobre(c, p))), foto: foto || pai.foto };
  };
  const out: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent!.trim(), el = n.parentElement!;
    if (!t || t === '●' || el.closest('svg, .sr-only, script, style, option, [data-cena], .toasts')) continue;
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    if (!r.width || !r.height || st.visibility === 'hidden' || r.right < 0) continue;
    if (el.closest('button:disabled, [aria-disabled=true]')) continue;
    let op = 1; for (let p: Element | null = el; p; p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
    if (op < 0.05) continue;
    const b = fundos(el); if (b.foto) continue;
    const c = cor(st.color), px = parseFloat(st.fontSize), grande = px >= 24 || (px >= 18.6 && Number(st.fontWeight) >= 700);
    const pior = Math.min(...b.cs.map((f) => razao(sobre([c[0], c[1], c[2], c[3] * op], f), f)));
    if (pior < (grande ? 3 : 4.5) - 0.05) out.push(`${pior.toFixed(1)} | ${el.tagName.toLowerCase()}.${String(el.className).split(' ').filter(Boolean).join('.')} < .${String(el.parentElement?.className ?? '').split(' ').filter(Boolean).join('.')} | ${t.slice(0, 30)}`);
  }
  return [...new Set(out)];
});
