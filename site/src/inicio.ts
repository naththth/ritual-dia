// Movimento da página: o ponto que viaja, as duas cenas presas à rolagem, os vídeos e as escolhas. E o pedido de convite.
import { iniciarPedido } from './pedido';
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));
const raiz = document.documentElement, menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');
const faixa = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const suave = (t: number) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
let parado = menosMovimento.matches;

/* ---------- Fase do lançamento: antes de 18/01/2027, 8h de Brasília, e depois ---------- */
const abriu = Date.now() >= Date.parse('2027-01-18T08:00:00-03:00');
$$('[data-fase]').forEach((e) => { e.hidden = (e.dataset.fase === 'depois') !== abriu; });

/* ---------- Cenas ---------- */
const avisos = $('[data-cena=avisos]'), dia = $('[data-cena=dia]'), cartoes = $$('.aviso', avisos), t1 = $('.t1', avisos), t2 = $('.t2', avisos);
const andou = (s: HTMLElement) => { const r = s.getBoundingClientRect(); return faixa(-r.top, 0, r.height - innerHeight); };
function cenaAvisos() {
  const r = avisos.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return;
  const p = andou(avisos), alt = cartoes[0].offsetHeight, passo = Math.min(alt + 8, (innerHeight - 130 - alt) / 9), n = p / .46 * cartoes.length + .9;
  cartoes.forEach((c, i) => {
    const entra = suave(faixa(n, i, i + .9)), depois = Math.max(0, Math.min(cartoes.length, n) - i - 1), cai = faixa(p, .5 + (i % 5) * .012, .64 + (i % 5) * .012);
    const treme = parado ? 0 : faixa(p, .42, .5) * (cai ? 0 : 1) * Math.sin(p * 900 + i) * 5;
    c.style.opacity = String(entra * (cai >= 1 ? 0 : 1)); c.style.zIndex = String(i);
    c.style.transform = `translate(${treme}px, ${(depois * passo - (1 - entra) * 90 + cai ** 2 * innerHeight * 1.2).toFixed(1)}px) rotate(${((i % 2 ? 1 : -1) * (cai * 26 + (parado ? 0 : .5))).toFixed(2)}deg)`;
  });
  t1.style.opacity = String(faixa(p, .6, .66) * (1 - faixa(p, .73, .77))); t2.style.opacity = String(faixa(p, .77, .82));
}
const artigos = $$('.dia-t article', dia), horas = $$<HTMLButtonElement>('.horas button', dia), clipes = $$<HTMLVideoElement>('video', dia);
let passo = 0;
function cenaDia() {
  const novo = Math.min(4, Math.floor(andou(dia) * 5)); if (novo === passo) return; passo = novo; dia.dataset.passo = String(novo);
  [artigos, clipes].forEach((l) => l.forEach((e, i) => e.classList.toggle('on', i === novo)));
  horas.forEach((b, i) => (i === novo ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  tocar();
}
horas.forEach((b, i) => b.addEventListener('click', () => { const r = dia.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) * (i + .5) / 5 }); }));

/* ---------- O ponto ---------- */
const ponto = $('#hoje'), ancoras = $$('[data-hoje]'), nasceu = performance.now();
interface Lugar { x: number; y: number; d: number }
const lugar = (e: HTMLElement): Lugar => {
  if ('cheia' in e.dataset) return { x: innerWidth / 2, y: innerHeight / 2, d: Math.hypot(innerWidth, innerHeight) * 1.04 };
  const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, d: r.width };
};
/** Em que rolagem a âncora é a dona do ponto. */
const vez = (e: HTMLElement) => {
  if (e.dataset.em) { const r = e.closest('.cena')!.getBoundingClientRect(); return scrollY + r.top + (r.height - innerHeight) * Number(e.dataset.em); }
  const r = e.getBoundingClientRect(), alvo = 'cheia' in e.dataset ? .3 : .45;
  return Math.min(scrollY + r.top - innerHeight * alvo, raiz.scrollHeight - innerHeight);
};
function andar() {
  if (!raiz.classList.contains('anda')) return;
  const v = ancoras.map(vez); let i = 0; while (i < v.length - 1 && scrollY >= v[i + 1]) i++;
  let l = lugar(ancoras[i]);
  if (i < v.length - 1 && scrollY > v[i]) {
    const b = lugar(ancoras[i + 1]), naCena = ancoras[i].dataset.em && ancoras[i + 1].dataset.em, t = suave(faixa((scrollY - v[i]) / (v[i + 1] - v[i]), naCena ? .3 : .22, naCena ? .75 : 1));
    // O tamanho cresce por razão, não por soma: assim o ponto só toma a tela no fim do caminho.
    l = { x: l.x + (b.x - l.x) * t, y: l.y + (b.y - l.y) * t, d: l.d * (b.d / l.d) ** t };
  }
  const n = scrollY < 40 ? faixa(performance.now() - nasceu, 2250, 2750) : 1, mola = n < 1 ? 1 + 2.7 * (n - 1) ** 3 + 1.7 * (n - 1) ** 2 : 1;
  ponto.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) scale(${(l.d / 100 * Math.max(0, mola)).toFixed(4)})`;
  if (n < 1) pedir();
}

/* ---------- "de novo" ganha peso conforme a página anda ---------- */
const pesos = $('.pesos'), linhas = $$('span[class=""], span:not([class])', pesos).filter((e) => e.parentElement === pesos);
function pesar() {
  if (parado) return; const r = pesos.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return;
  const p = faixa(innerHeight - r.top, innerHeight * .15, innerHeight * .15 + r.height + innerHeight * .1);
  linhas.forEach((l, i) => l.style.setProperty('--w', String(Math.round(200 + 700 * (i / 4) * faixa(p, i * .12, i * .12 + .5)))));
}

/* ---------- Vídeos: carregam perto, tocam à vista ---------- */
const videos = $$<HTMLVideoElement>('video[data-src]'), aVista = new Set<Element>();
function tocar() { for (const v of videos) { const vai = aVista.has(v) && !parado && !document.hidden && (!v.closest('.pilha-v') || v.classList.contains('on')); if (vai) { if (!v.src) v.src = v.dataset.src!; if (v.paused) { if (v.closest('.pilha-v')) v.currentTime = 0; v.play().catch(() => undefined); } } else if (!v.paused) v.pause(); } }

const olhar = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? aVista.add(e.target) : aVista.delete(e.target))); tocar(); }, { threshold: .05 }); videos.forEach((v) => olhar.observe(v));
document.addEventListener('visibilitychange', tocar);
// Com a cena chegando, os cinco clipes já vão sendo baixados, para a troca não piscar.
new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting) && !parado) { clipes.forEach((v) => { if (!v.src) { v.src = v.dataset.src!; v.preload = 'auto'; } }); o.disconnect(); } }, { rootMargin: '100% 0px' }).observe(dia);

/* ---------- Áreas, tom da IA e cores ---------- */
const abas = $$<HTMLButtonElement>('[role=tab]');
function abrir(i: number, foco = false) { abas.forEach((a, k) => { const on = k === i; a.setAttribute('aria-selected', String(on)); a.tabIndex = on ? 0 : -1; $('#' + a.getAttribute('aria-controls')).hidden = !on; if (on && foco) a.focus(); }); pedir(); }
abas.forEach((a, i) => { a.addEventListener('click', () => abrir(i)); a.addEventListener('keydown', (e) => { const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); abrir((i + d + abas.length) % abas.length, true); } }); });
const fala = $('.fala'), marcar = (l: HTMLButtonElement[], b: HTMLButtonElement) => l.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
const tons = $$<HTMLButtonElement>('.tons button'); tons.forEach((b) => b.addEventListener('click', () => { marcar(tons, b); fala.classList.remove('fala-n'); $('p', fala).textContent = b.dataset.fala!; void fala.offsetWidth; fala.classList.add('fala-n'); }));
const cores = $('#cores'), amostras = $$<HTMLButtonElement>('.amostras button'); amostras.forEach((b) => b.addEventListener('click', () => { marcar(amostras, b); cores.style.setProperty('--f', b.dataset.f!); cores.style.setProperty('--t', b.dataset.t!); ponto.style.background = b.dataset.p!; $$<HTMLImageElement>('[data-tela]', cores).forEach((t) => { const on = t.dataset.tela === b.dataset.cor; t.classList.toggle('on', on); t.alt = on ? `Tela Hoje do Rittu na cor ${b.dataset.cor}` : ''; }); }));
// Fora da seção, o ponto volta a ser laranja.
new IntersectionObserver(([e]) => { ponto.style.background = e.isIntersecting ? $('[aria-pressed=true]', cores).dataset.p! : ''; }, { threshold: .25 }).observe(cores);

/* ---------- Os 49 lugares ---------- */
const lugares = $('.lugares'); lugares.innerHTML = Array.from({ length: 49 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
new IntersectionObserver(([e], o) => { if (e.isIntersecting) { lugares.classList.add('on'); o.disconnect(); } }, { threshold: .3 }).observe(lugares);

/* ---------- Menu e seção atual ---------- */
const menu = $('#menu'), mb = $<HTMLButtonElement>('.menu-b');
const menuAberto = (on: boolean) => { menu.hidden = !on; mb.setAttribute('aria-expanded', String(on)); mb.setAttribute('aria-label', on ? 'Fechar o menu' : 'Abrir o menu'); document.body.style.overflow = on ? 'hidden' : ''; $('main').inert = on; };
mb.addEventListener('click', () => menuAberto(menu.hidden)); $$('a', menu).forEach((a) => a.addEventListener('click', () => menuAberto(false)));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menuAberto(false); mb.focus(); } }); matchMedia('(min-width: 1000px)').addEventListener('change', () => menuAberto(false));
const links = $$<HTMLAnchorElement>('.topo-n a'), vistas = new IntersectionObserver((es) => es.forEach((e) => { const l = links.find((a) => a.hash === '#' + e.target.id); if (l) e.isIntersecting ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current'); }), { rootMargin: '-45% 0px -54% 0px' }); links.forEach((l) => vistas.observe($(l.hash)));

/* ---------- Pausar movimento ---------- */
const botao = $<HTMLButtonElement>('#parar');
function aplicar() { raiz.classList.toggle('parado', parado); raiz.classList.toggle('anda', !parado); botao.setAttribute('aria-pressed', String(parado)); botao.textContent = parado ? 'Ligar movimento' : 'Pausar movimento'; tocar(); pedir(); }
botao.addEventListener('click', () => { parado = !parado; aplicar(); }); menosMovimento.addEventListener('change', (e) => { parado = e.matches; aplicar(); });

let marcado = false;
function pedir() { if (marcado) return; marcado = true; requestAnimationFrame(() => { marcado = false; cenaAvisos(); cenaDia(); pesar(); andar(); }); }
addEventListener('scroll', pedir, { passive: true }); addEventListener('resize', pedir); new ResizeObserver(pedir).observe(document.body); void document.fonts?.ready.then(pedir);
aplicar(); iniciarPedido();
