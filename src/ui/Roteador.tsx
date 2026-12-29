// O roteador do app, igual ao HashRouter, com uma diferença: ao voltar, a tela sai de lado e a anterior aparece por baixo.
// Usa a transição de telas do navegador (View Transitions). Sem suporte, ou com "reduzir movimento", volta direto, como antes.
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Router, UNSAFE_createHashHistory as criarHistorico, type Location, type NavigationType } from 'react-router-dom';
import { irAoTopo } from './topo';

type Passo = { action: NavigationType; location: Location };

const GUARDA = 'rittu-rolagem';
/** Espera a tela anterior ganhar corpo antes de mostrá-la: os dados do aparelho chegam logo depois do primeiro desenho. */
const ESPERA_TELA = 220, ESPERA_ROLAGEM = 700;
const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const chaveDe = (l: Location) => `${l.key} ${l.pathname}`;

// Quando o próprio navegador já anima o gesto de voltar (iPhone, Android recente), o app não anima de novo.
let navegadorAnimou = false;
window.addEventListener('popstate', (e) => { navegadorAnimou = !!e.hasUAVisualTransition; }, true);
let voltaPedida = false;
/** Avisa que a próxima troca é uma volta, mesmo sem histórico (o Voltar que leva ao Hoje). */
export function marcarVolta() { voltaPedida = true; }

/** A tela que volta já estava ali: não repete as animações de entrada por cima do deslize. */
function semEntrada() {
  for (const a of document.getAnimations()) {
    if (!(a instanceof CSSAnimation) || a.effect?.getComputedTiming().iterations === Infinity) continue;
    const alvo = (a.effect as KeyframeEffect | null)?.target;
    if (alvo?.closest('.app')) a.finish();
  }
}

export function Roteador({ children }: { children: ReactNode }) {
  const ref = useRef<ReturnType<typeof criarHistorico>>();
  const historico = (ref.current ??= criarHistorico({ window, v5Compat: true }));
  const [passo, setPasso] = useState<Passo>({ action: historico.action, location: historico.location });
  const vez = useRef(0);
  const naTela = useRef(passo.location);
  const ordem = useRef<number>(window.history.state?.ordem ?? 0);
  const pontos = useRef<Map<string, number>>();
  if (!pontos.current) {
    try { pontos.current = new Map(JSON.parse(sessionStorage.getItem(GUARDA) ?? '[]')); } catch { pontos.current = new Map(); }
  }

  const devolver = useCallback(async (minha: number, y: number, limite: number) => {
    // Enquanto espera a tela crescer, um toque dela encerra a espera: quem rola é ela.
    let tocou = false;
    const toque = () => { tocou = true; };
    window.addEventListener('touchstart', toque, { passive: true });
    window.addEventListener('wheel', toque, { passive: true });
    const fim = Date.now() + limite;
    let altura = -1, parada = 0;
    try {
      for (;;) {
        if (tocou || vez.current !== minha) return;
        const h = document.documentElement.scrollHeight;
        parada = h === altura ? parada + 1 : 0;
        altura = h;
        const pronta = parada >= 2 && h - window.innerHeight >= y;
        window.scrollTo({ top: y, left: 0, behavior: 'instant' });
        if ((pronta && document.querySelector('.app .screen, .app .ritual')) || Date.now() > fim) return;
        await pausa(16);
      }
    } finally {
      window.removeEventListener('touchstart', toque);
      window.removeEventListener('wheel', toque);
    }
  }, []);

  useLayoutEffect(() => {
    // A rolagem de cada tela é guardada aqui: a do navegador mexeria na tela que ainda está saindo.
    window.history.scrollRestoration = 'manual';
    const guardar = () => { pontos.current!.set(chaveDe(naTela.current), window.scrollY); };
    const sair = () => {
      guardar();
      try { sessionStorage.setItem(GUARDA, JSON.stringify([...pontos.current!].slice(-60))); } catch { /* sem espaço: só perde o ponto */ }
    };
    window.addEventListener('pagehide', sair);
    if (window.history.state?.ordem == null) window.history.replaceState({ ...window.history.state, ordem: ordem.current }, '');
    const inicial = pontos.current!.get(chaveDe(naTela.current));
    if (inicial) void devolver(vez.current, inicial, ESPERA_ROLAGEM);

    const parar = historico.listen((ida) => {
      guardar();
      const { action } = ida;
      let { location } = ida;
      // Cada entrada do histórico leva a sua ordem. Tela aberta mudando só o endereço (location.hash) chega sem ela.
      const nova = action === 'POP' && window.history.state?.ordem == null;
      const agora = nova || action === 'PUSH' ? ordem.current + 1 : action === 'POP' ? window.history.state.ordem as number : ordem.current;
      const delta = agora - ordem.current;
      ordem.current = agora;
      if (nova) {
        // Sem idx, como o roteador deixaria: o botão Voltar dessa tela segue levando ao Hoje.
        window.history.replaceState({ idx: null, key: Math.random().toString(36).slice(2, 10), ordem: agora }, '');
        location = historico.location;
      } else if (action !== 'POP') window.history.replaceState({ ...window.history.state, ordem: agora }, '');
      const minha = ++vez.current;
      const antes = naTela.current;
      const pediu = voltaPedida;
      voltaPedida = false;
      const trocar = () => { naTela.current = location; setPasso({ action: action as unknown as NavigationType, location }); };
      const noHistorico = action === 'POP' && !nova;
      // Fechar uma folha ou trocar algo na própria tela não é voltar de tela.
      const voltou = antes.pathname !== location.pathname && (pediu || (noHistorico && delta < 0));
      if (!voltou && !(noHistorico && chaveDe(antes) !== chaveDe(location))) {
        if (nova) { flushSync(trocar); if (antes.pathname !== location.pathname) irAoTopo(); } else trocar();
        return;
      }

      const y = noHistorico ? pontos.current!.get(chaveDe(location)) ?? 0 : 0;
      const anima = voltou && !(noHistorico && navegadorAnimou) && !!document.startViewTransition
        && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!anima) { flushSync(trocar); void devolver(minha, y, ESPERA_ROLAGEM); return; }

      const raiz = document.documentElement;
      raiz.classList.add('voltando');
      const t = document.startViewTransition(async () => {
        if (vez.current !== minha) return; // já foi para outra tela
        flushSync(trocar);
        await devolver(minha, y, ESPERA_TELA);
        semEntrada();
      });
      t.ready.catch(() => undefined); // o navegador pode pular a animação; a troca acontece do mesmo jeito
      const acabou = () => {
        if (vez.current !== minha) return;
        raiz.classList.remove('voltando');
        // Tela que ainda não tinha a altura toda: termina de devolver o ponto.
        if (window.scrollY < y - 1 && document.documentElement.scrollHeight - window.innerHeight < y) void devolver(minha, y, ESPERA_ROLAGEM);
      };
      t.finished.then(acabou, acabou);
    });
    return () => { parar(); window.removeEventListener('pagehide', sair); };
  }, [historico, devolver]);

  return <Router location={passo.location} navigationType={passo.action} navigator={historico}>{children}</Router>;
}
