// Movimento das páginas: o ponto que viaja, os avisos que entram no app, os vídeos e as escolhas. Cada parte só age onde existe.
import { iniciarPedido } from './pedido';
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));
const raiz = document.documentElement, menosMovimento = matchMedia('(prefers-reduced-motion: reduce)');
const faixa = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const suave = (t: number) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const CHAVE = 'rittu:parado', guardado = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
let parado = guardado() ? guardado() === '1' : menosMovimento.matches;

let marcado = false;
function pedir() { if (marcado) return; marcado = true; requestAnimationFrame(() => { marcado = false; andar(); }); }

/* ---------- Fase do lançamento: antes de 18/01/2027, 8h de Brasília, e depois ---------- */
const ABRE = Date.parse('2027-01-18T08:00:00-03:00');
const PROMO = Date.parse('2027-02-10T00:00:00-03:00'); // fim dos 10% do anual: terça de Carnaval, inclusive
let relogio = 0;
function fase() {
  const falta = ABRE - Date.now();
  $$('[data-fase]').forEach((e) => { e.hidden = (e.dataset.fase === 'depois') !== (falta <= 0); });
  $$('[data-promo]').forEach((e) => { e.hidden = (e.dataset.promo === 'sim') !== (Date.now() < PROMO); });
  // Quem espera com a página aberta vê o formulário aparecer, e o desconto do anual sair, na hora.
  const proximo = [ABRE, PROMO].find((t) => t > Date.now());
  clearTimeout(relogio); if (proximo) relogio = window.setTimeout(fase, Math.min(proximo - Date.now() + 50, 3600_000));
  pedir();
}
fase(); document.addEventListener('visibilitychange', () => { if (!document.hidden) fase(); });

/* ---------- O ponto: anda entre as âncoras da página, até virar o pingo do nome no rodapé ---------- */
const ponto = $('#hoje'), ancoras = $$('[data-hoje]'), dia = $('.dia');
interface Lugar { x: number; y: number; d: number }
const lugar = (e: HTMLElement): Lugar => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, d: r.width }; };
/** No dia, a primeira âncora é o sol da hora escolhida, e a troca de hora é animada. */
let solAntes: Lugar | undefined, trocaEm = 0;
const daVez = (i: number) => (i === 0 && dia ? $(`[data-sol="${dia.dataset.passo}"]`) : ancoras[dia ? i - 1 : i]);
function andar() {
  if (!raiz.classList.contains('anda')) return;
  const n = ancoras.length + (dia ? 1 : 0), fim = raiz.scrollHeight - innerHeight;
  const v = Array.from({ length: n }, (_, i) => (i ? Math.min(scrollY + daVez(i).getBoundingClientRect().top - innerHeight * .5, i === n - 1 ? fim : Infinity) : 0));
  let i = 0; while (i < n - 1 && scrollY >= v[i + 1] && v[i + 1] > 0) i++;
  let l = lugar(daVez(i));
  if (i === 0 && solAntes) { const t = suave(faixa(performance.now() - trocaEm, 0, 700)); l = { x: solAntes.x + (l.x - solAntes.x) * t, y: solAntes.y + (l.y - solAntes.y) * t, d: solAntes.d * (l.d / solAntes.d) ** t }; if (t < 1) pedir(); else solAntes = undefined; }
  if (i < n - 1 && scrollY > v[i]) { const b = lugar(daVez(i + 1)), t = suave(faixa((scrollY - v[i]) / (v[i + 1] - v[i]), .15, 1)); l = { x: l.x + (b.x - l.x) * t, y: l.y + (b.y - l.y) * t, d: l.d * (b.d / l.d) ** t }; }
  ponto.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) scale(${(l.d / 100).toFixed(4)})`;
}

/* ---------- Início: os avisos aparecem espalhados e entram no app, sem parar ---------- */
const chuva = $('.chuva'), cartoes = chuva ? $$('.aviso', chuva) : [], CICLO = 9000; let filmes: Animation[] = [];
function chover() {
  filmes.forEach((f) => f.cancel()); filmes = []; if (!chuva || parado) return;
  const f = $('.abre .fone').getBoundingClientRect();
  cartoes.forEach((c, i) => {
    const r = c.getBoundingClientRect(); if (!r.width) return; const x = f.left + f.width / 2 - r.left - r.width / 2, y = f.top + Math.min(f.height, innerHeight - f.top) / 2 - r.top - r.height / 2, s = `rotate(${i % 2 ? 2 : -2}deg)`;
    filmes.push(c.animate([{ opacity: 0, transform: `translateY(-34px) scale(.92) ${s}`, easing: 'cubic-bezier(.2,.8,.2,1)' }, { opacity: 1, transform: `translateY(0px) ${s}`, offset: .07, easing: 'linear' }, { opacity: 1, transform: `translateY(9px) ${s}`, offset: .5, easing: 'cubic-bezier(.6,0,.8,.4)' }, { opacity: 1, transform: `translate(${x * .8}px,${y * .8}px) scale(.42)`, offset: .6 }, { opacity: 0, transform: `translate(${x}px,${y}px) scale(.2)`, offset: .64 }, { opacity: 0, transform: `translate(${x}px,${y}px) scale(.2)` }], { duration: CICLO, delay: i * 330 - 700, iterations: Infinity, fill: 'both' }));
  });
}
if (chuva) { let l = 0, t = 0; new ResizeObserver(([e]) => { const w = e.contentRect.width; if (w === l) return; l = w; clearTimeout(t); t = window.setTimeout(chover, 150); }).observe(chuva); }

/* ---------- Vídeos: tocam à vista ---------- */
const videos = $$<HTMLVideoElement>('video[data-src]'), aVista = new Set<Element>();
function tocar() { for (const v of videos) { const vai = aVista.has(v) && !parado && !document.hidden && (!v.closest('.pilha-v') || v.classList.contains('on')); if (vai) { if (!v.src) v.src = v.dataset.src!; if (v.paused) { if (v.closest('.pilha-v')) v.currentTime = 0; v.play().catch(() => undefined); } } else if (!v.paused) v.pause(); } }
const olhar = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? aVista.add(e.target) : aVista.delete(e.target))); tocar(); }, { threshold: .05 }); videos.forEach((v) => olhar.observe(v));
document.addEventListener('visibilitychange', tocar);

/* ---------- Abas (áreas e horas do dia): toque, setas do teclado e endereço próprio (#dieta) ---------- */
function abas(lista: HTMLElement, aoTrocar?: (i: number, daPessoa: boolean) => void) {
  const bs = $$<HTMLButtonElement>('[role=tab]', lista); let atual = 0;
  const abrir = (i: number, foco = false, daPessoa = true) => { atual = i; bs.forEach((a, k) => { const on = k === i; a.setAttribute('aria-selected', String(on)); a.tabIndex = on ? 0 : -1; $('#' + a.getAttribute('aria-controls')).hidden = !on; if (on && foco) a.focus({ preventScroll: true }); if (on && lista.scrollWidth > lista.clientWidth) lista.scrollTo({ left: a.offsetLeft - lista.clientWidth / 2 + a.offsetWidth / 2, behavior: parado ? 'auto' : 'smooth' }); }); aoTrocar?.(i, daPessoa); pedir(); };
  bs.forEach((a, i) => { a.addEventListener('click', () => abrir(i)); a.addEventListener('keydown', (e) => { const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); abrir((i + d + bs.length) % bs.length, true); } }); });
  return { abrir, quantas: bs.length, atual: () => atual, bs };
}
const listaAreas = $('.abas'); if (listaAreas) { const a = abas(listaAreas, (i, p) => { if (p) history.replaceState(null, '', '#' + a.bs[i].id.slice(4)); }); const vir = () => { const i = a.bs.findIndex((b) => b.id === 'aba-' + location.hash.slice(1)); if (i >= 0) a.abrir(i, false, false); }; vir(); addEventListener('hashchange', vir); }
if (dia) {
  const clipes = $$<HTMLVideoElement>('video', dia); let sozinho = true;
  const h = abas($('.horas'), (i, daPessoa) => { if (daPessoa) sozinho = false; if (String(i) === dia.dataset.passo) return; solAntes = lugar(daVez(0)); trocaEm = performance.now(); dia.dataset.passo = String(i); clipes.forEach((v, k) => v.classList.toggle('on', k === i)); tocar(); });
  clipes.forEach((v) => { if (!parado) { v.src = v.dataset.src!; v.preload = 'auto'; } });
  // Passa sozinho para mostrar que há mais, uma volta só; o primeiro toque assume o comando.
  let voltas = 0; const t = setInterval(() => { if (!sozinho || ++voltas > 5) return clearInterval(t); if (parado || document.hidden || scrollY > innerHeight * .6 || dia.contains(document.activeElement)) return; h.abrir((h.atual() + 1) % h.quantas, false, false); }, 6500);
}

/* ---------- Tom da IA e cores ---------- */
const marcar = (l: HTMLButtonElement[], b: HTMLButtonElement) => l.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
const fala = $('.fala'), tons = $$<HTMLButtonElement>('.tons button'); tons.forEach((b) => b.addEventListener('click', () => { marcar(tons, b); fala.classList.remove('fala-n'); $('p', fala).textContent = b.dataset.fala!; void fala.offsetWidth; fala.classList.add('fala-n'); }));
const cores = $('#cores'); if (cores) {
  const amostras = $$<HTMLButtonElement>('.amostras button'); let dentro = false; const pintar = () => { ponto.style.background = dentro ? $('[aria-pressed=true]', cores).dataset.p! : ''; };
  amostras.forEach((b) => b.addEventListener('click', () => { marcar(amostras, b); cores.style.setProperty('--f', b.dataset.f!); cores.style.setProperty('--t', b.dataset.t!); pintar(); $$<HTMLImageElement>('[data-tela]', cores).forEach((t) => { const on = t.dataset.tela === b.dataset.cor; t.classList.toggle('on', on); t.alt = on ? `Tela Hoje da Rittu na cor ${b.dataset.cor}` : ''; }); }));
  new IntersectionObserver(([e]) => { dentro = e.isIntersecting; pintar(); }, { threshold: .25 }).observe(cores);
}

/* ---------- Planos e contratação: mensal ou anual, e qual plano mostrar ---------- */
const escolhe = $('[data-escolhe]'); if (escolhe) for (const [lista, dado] of [['.ciclos button', 'ciclo'], ['.escolha button', 'plano']] as const) {
  const bs = $$<HTMLButtonElement>(lista); bs.forEach((b) => b.addEventListener('click', () => { marcar(bs, b); escolhe.dataset[dado] = b.dataset[dado]!; pedir(); }));
  // A página de contratação abre no plano e no ciclo do valor tocado.
  const q = new URLSearchParams(location.search).get(dado), i = dado === 'plano' ? ['', 'completo', 'ia', 'ia_mais', 'ilimitado'].indexOf(q ?? '') : 0;
  if (q) bs.find((b) => b.dataset[dado] === (dado === 'plano' ? String(i) : q))?.click();
}

/* ---------- Os 49 lugares ---------- */
const lugares = $('.lugares'); if (lugares) { lugares.innerHTML = Array.from({ length: 49 }, (_, i) => `<i style="--i:${i}"></i>`).join(''); requestAnimationFrame(() => requestAnimationFrame(() => lugares.classList.add('on'))); }

/* ---------- Menu ---------- */
const menu = $('#menu'), mb = $<HTMLButtonElement>('.menu-b');
const menuAberto = (on: boolean) => { menu.hidden = !on; mb.setAttribute('aria-expanded', String(on)); mb.setAttribute('aria-label', on ? 'Fechar o menu' : 'Abrir o menu'); document.body.style.overflow = on ? 'hidden' : ''; $('main').inert = on; };
mb.addEventListener('click', () => menuAberto(menu.hidden)); $$('a', menu).forEach((a) => a.addEventListener('click', () => menuAberto(false)));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menuAberto(false); mb.focus(); } }); matchMedia('(min-width: 1000px)').addEventListener('change', () => menuAberto(false));

/* ---------- Pausar movimento: vale para todas as páginas ---------- */
const botao = $<HTMLButtonElement>('#parar');
function aplicar() { raiz.classList.toggle('parado', parado); raiz.classList.toggle('anda', !parado); botao.setAttribute('aria-pressed', String(parado)); botao.textContent = parado ? 'Ligar movimento' : 'Pausar movimento'; tocar(); chover(); pedir(); }
botao.addEventListener('click', () => { parado = !parado; try { localStorage.setItem(CHAVE, parado ? '1' : '0'); } catch { /* só nesta página */ } aplicar(); }); menosMovimento.addEventListener('change', (e) => { parado = e.matches; aplicar(); });

addEventListener('scroll', pedir, { passive: true }); addEventListener('resize', pedir); 
// O conteúdo pode mudar de lugar sem a página mudar de altura (uma dúvida aberta, por exemplo): observa também cada bloco.
const medir = new ResizeObserver(pedir); [document.body, ...$$('main .w, main .w > *')].forEach((e) => medir.observe(e)); document.addEventListener('toggle', pedir, true);
 void document.fonts?.ready.then(pedir);
aplicar(); if ($('#pedido')) iniciarPedido();
