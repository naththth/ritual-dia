// Tela nova abre em cima. O app é uma página só: sem isto, a tela aberta herda a rolagem da anterior.
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

export function irAoTopo() { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }

/** Vai ao topo a cada tela aberta por toque. Ao voltar, o navegador devolve a pessoa ao ponto em que estava. */
export function useAbrirNoTopo() {
  const { key, pathname } = useLocation();
  const tipo = useNavigationType();
  const antes = useRef(pathname);
  useLayoutEffect(() => {
    const mesma = antes.current === pathname;
    antes.current = pathname;
    // Trocar só o parâmetro da própria tela (aba, dia) ou fechar uma folha não é abrir tela.
    if (mesma && tipo !== 'PUSH') return;
    // Endereço mudado direto na barra (location.hash) chega como POP, mas sem o índice que o roteador grava.
    if (tipo === 'POP' && window.history.state?.idx != null) return;
    irAoTopo();
  }, [key, pathname]); // eslint-disable-line react-hooks/exhaustive-deps -- aberta por location.hash, a chave é sempre "default"
}
