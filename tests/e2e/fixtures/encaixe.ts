import type { Page } from '@playwright/test';

/** O que sai da tela, fica cortado ou se sobrepõe. Listas que rolam para o lado de propósito ficam de fora. */
export function medirEncaixe(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const nome = (el: Element) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className?.toString?.() ?? '').trim().replace(/\s+/g, '.')} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    const rola = (el: Element) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
    const visivel = (el: Element) => { if (!(el as any).checkVisibility({ contentVisibilityAuto: true }) || (el.closest('details:not([open])') && !el.closest('summary'))) return false; const s = getComputedStyle(el), b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && !el.closest('.sr-only, [hidden], [aria-hidden="true"], .lateral'); };
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`página rola para o lado: ${document.documentElement.scrollWidth} > ${innerWidth}`);
    const els = Array.from(document.querySelectorAll('button, a, h1, h2, h3, p, b, span, small, label, input, select, textarea, li'));
    for (const el of els) {
      if (!visivel(el) || rola(el)) continue;
      if (el.matches('.tn-art')) continue; // desenho do prato no próximo item: sangra de propósito e o card recorta
      const b = el.getBoundingClientRect(), s = getComputedStyle(el);
      if (b.right > innerWidth + 1 || b.left < -1) { out.push(`sai da tela (${Math.round(b.left)} a ${Math.round(b.right)}): ${nome(el)}`); continue; }
      const temTexto = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!temTexto || el.matches('input, select, textarea')) continue;
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && s.overflowX !== 'visible') out.push(`texto cortado na largura (${el.scrollWidth} em ${el.clientWidth}): ${nome(el)}`);
      else if (el.clientHeight && el.scrollHeight > el.clientHeight + 3 && s.overflowY === 'hidden') out.push(`texto cortado na altura: ${nome(el)}`);
      // texto que passa da caixa que o contém (botão, etiqueta, card)
      const caixa = el.closest('button, .chip, .block, .card, .sheet');
      if (caixa && caixa !== el) { const c = caixa.getBoundingClientRect(); if (b.right > c.right + 1.5 || b.left < c.left - 1.5) out.push(`texto passa da caixa: ${nome(el)}`); }
      else if (caixa === el && el.scrollWidth > el.clientWidth + 1) out.push(`texto maior que o botão: ${nome(el)}`);
    }
    // textos um por cima do outro, e texto por baixo de um desenho
    const solto = (el: Element) => { for (let p: Element | null = el; p; p = p.parentElement) if (/(fixed|sticky)/.test(getComputedStyle(p).position)) return true; return false; };
    const textos: { el: Element; r: DOMRect }[] = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement!;
      if (!n.textContent!.trim() || el.closest('svg, option, select') || !visivel(el) || solto(el) || rola(el)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) if (r.width > 1) textos.push({ el, r });
    }
    const cruza = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * 0.4;
    for (let i = 0; i < textos.length; i++) for (let j = i + 1; j < textos.length; j++) {
      const a = textos[i], b = textos[j];
      if (a.el !== b.el && !a.el.contains(b.el) && !b.el.contains(a.el) && cruza(a.r, b.r)) out.push(`textos sobrepostos: ${nome(a.el)} e ${nome(b.el)}`);
    }
    for (const g of Array.from(document.querySelectorAll('.bw-glass'))) for (const t of textos) if (cruza(t.r, g.getBoundingClientRect())) out.push(`desenho cobre o texto: ${nome(t.el)}`);
    return Array.from(new Set(out));
  });
}
