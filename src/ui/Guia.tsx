// O tour do Hoje e as dicas das áreas. O tour é a única coisa do app que espera um toque por cima da tela: abre uma vez,
// sai em qualquer parada e volta só se a pessoa pedir em Ajustes. A dica fica dentro da página.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Lightbulb, X } from 'lucide-react';
import { useAll, useSettings } from '../db/hooks';
import { get, update } from '../db/db';
import type { Kind, ModuleId, Settings } from '../db/types';
import { DICAS, lugarDoBalao, mostraDica, paradasPara, type Parada } from '../domain/guia';
import { useAreasPendentes } from '../screens/informacoes';
import { Acao } from './acao';
import { useSemIA } from './semia';
import { afterSheetClose, useFolha } from './ui';

const visivel = (el: Element) => { const b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2 && getComputedStyle(el).visibility !== 'hidden'; };
const achar = (p: Parada) => p.alvo.flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)]).find(visivel);
const guardar = async (f: (g: NonNullable<Settings['guia']>) => Settings['guia']) => { const s = await get<'settings'>('settings'); await update<'settings'>('settings', { guia: f(s?.guia ?? {}) }); };
/** Os testes das outras telas entram com o tour desligado neste aparelho (playwright.config.ts). */
const desligado = () => { try { return localStorage.getItem('rittu-sem-tour') === '1'; } catch { return false; } };

export function TourDoHoje() {
  const nav = useNavigate();
  const s = useSettings();
  const semIA = useSemIA() || !!s?.semIA, pendentes = useAreasPendentes().length;
  const novo = s?.guia?.tour === 'novo' && !desligado();
  const [paradas, setParadas] = useState<Parada[]>([]);
  const [i, setI] = useState(0);
  // Espera o Hoje terminar de montar e qualquer janela fechar, para nenhuma parada apontar para o vazio.
  useEffect(() => {
    if (!novo || paradas.length) return;
    const t = setInterval(() => {
      if (document.querySelector('.sheet, .scrim, .drawer') || document.documentElement.classList.contains('voltando')) return;
      const l = paradasPara({ semIA, pendentes }).filter(achar);
      if (!l.length) return;
      window.scrollTo({ top: 0, behavior: 'instant' });
      setI(0); setParadas(l);
    }, 900);
    return () => clearInterval(t);
  }, [novo, paradas.length, semIA, pendentes]);
  const aberto = novo && paradas.length > 0;
  const fechar = () => { setParadas([]); void guardar((g) => ({ ...g, tour: 'visto' })); };
  useFolha(aberto, fechar);
  if (!aberto) return null;
  const configurar = paradas[i].id === 'configurar';
  return createPortal(<Balao key={paradas.length} p={paradas[i]} i={i} total={paradas.length} onSair={fechar}
    ok={configurar ? 'Configurar agora' : i === paradas.length - 1 ? 'Começar' : 'Próximo'} sair={configurar ? 'Depois' : 'Pular'}
    onOk={() => { if (i < paradas.length - 1) { setI(i + 1); return; } fechar(); if (configurar) afterSheetClose(() => nav('/configurar')); }} />, document.body);
}

function Balao({ p, i, total, ok, sair, onOk, onSair }: { p: Parada; i: number; total: number; ok: string; sair: string; onOk: () => void; onSair: () => void }) {
  const caixa = useRef<HTMLDivElement>(null), botao = useRef<HTMLButtonElement>(null);
  const [luz, setLuz] = useState<CSSProperties>(), [pos, setPos] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const el = achar(p);
    if (el) { const b = el.getBoundingClientRect(); if (b.top < 0 || b.bottom > window.innerHeight) el.scrollIntoView({ block: 'center', behavior: 'instant' }); }
    const medir = () => {
      const alvo = achar(p), c = caixa.current;
      if (!alvo || !c) return;
      const b = alvo.getBoundingClientRect(), m = 6;
      const x = Math.max(4, b.left - m), y = Math.max(4, b.top - m), fx = Math.min(window.innerWidth - 4, b.right + m), fy = Math.min(window.innerHeight - 4, b.bottom + m);
      const raio = parseFloat(getComputedStyle(alvo).borderTopLeftRadius) || 16;
      setLuz({ transform: `translate(${x}px, ${y}px)`, width: fx - x, height: fy - y, borderRadius: Math.min(raio, 28) + m });
      setPos(lugarDoBalao({ top: y, bottom: fy, left: x, width: fx - x }, { w: c.offsetWidth, h: c.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }));
    };
    medir();
    // O Hoje ainda pode crescer (dados chegando) e o celular pode girar.
    const t = setInterval(medir, 250);
    window.addEventListener('resize', medir);
    return () => { clearInterval(t); window.removeEventListener('resize', medir); };
  }, [p]);
  // Só depois de posicionado: escondido, o botão não aceita o foco.
  useEffect(() => { if (pos) botao.current?.focus({ preventScroll: true }); }, [p, !!pos]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="tour" data-testid="tour" data-parada={p.id} onKeyDown={(e) => { if (e.key === 'Escape') onSair(); }}>
      <div className="tour-luz" style={luz} aria-hidden />
      <div ref={caixa} className="tour-balao" role="dialog" aria-modal="true" aria-labelledby="tour-t" aria-describedby="tour-x" style={pos ?? { visibility: 'hidden' }}>
        <span className="small muted">{i + 1} de {total}</span>
        <h2 id="tour-t">{p.titulo}</h2>
        <p id="tour-x">{p.texto}</p>
        <div className="tour-pe">
          <button className="btn btn-soft" onClick={onSair} data-testid="tour-sair">{sair}</button>
          <button ref={botao} className="btn btn-ink grow" onClick={onOk} data-testid="tour-ok">{ok}</button>
        </div>
      </div>
    </div>
  );
}

const NADA: never[] = [];
/** Registros de até dois tipos, para saber se a pessoa já usou a área. undefined enquanto carrega. */
function useQuantos(kinds: Kind[]): number | undefined {
  const a = useAll(kinds[0] ?? 'settings'), b = useAll(kinds[1] ?? kinds[0] ?? 'settings');
  if (!a || !b) return undefined;
  return kinds.length ? a.length + b.length : NADA.length;
}

/** No alto da área, na primeira visita: por onde começar, com o lugar certo destacado. */
export function DicaDaArea({ area }: { area: ModuleId }) {
  const s = useSettings();
  const d = DICAS[area];
  const n = useQuantos(d.feito);
  const mostra = n !== undefined && mostraDica(s?.guia, area, n);
  useEffect(() => {
    if (!mostra) return;
    // Atributo, e não classe: a tela pode redesenhar o elemento a qualquer momento.
    const marcar = () => { const el = document.querySelector(d.alvo); if (el && !el.hasAttribute('data-guia-alvo')) { document.querySelectorAll('[data-guia-alvo]').forEach((x) => x.removeAttribute('data-guia-alvo')); el.setAttribute('data-guia-alvo', ''); } };
    marcar();
    const t = setInterval(marcar, 500);
    return () => { clearInterval(t); document.querySelectorAll('[data-guia-alvo]').forEach((x) => x.removeAttribute('data-guia-alvo')); };
  }, [mostra, d.alvo]);
  if (!mostra) return null;
  const ver = () => {
    const el = document.querySelector<HTMLElement>(d.alvo);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    el.removeAttribute('data-guia-alvo'); void el.offsetWidth; el.setAttribute('data-guia-alvo', ''); // o pulso recomeça
  };
  return (
    <section className="dica" data-testid={`dica-${area}`} aria-label="Por onde começar">
      <span className="dica-ic" aria-hidden><Lightbulb size={20} /></span>
      <div className="grow"><b>{d.titulo}</b><p>{d.texto}</p><button className="link small" onClick={ver}>Mostrar onde</button></div>
      <Acao className="icon-btn" aria-label="Fechar a dica" onClick={() => guardar((g) => ({ ...g, dicas: [...new Set([...(g.dicas ?? []), area])] }))}><X size={18} /></Acao>
    </section>
  );
}
