import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import { create } from 'zustand';

/** Rede de segurança: resposta que nunca chega (celular em segundo plano, rede caída) não prende o botão para sempre.
 *  Fica acima do limite de espera da IA, em `askAI`. */
export const ESPERA_MAX = 180_000;

/** Botão que espera: tocou, trava até a ação responder (IA, integração, servidor ou banco). `onClick` precisa devolver a promessa.
 *  A trava é uma ref, e não só o estado, para o segundo toque não passar nem antes de a tela redesenhar. */
export function Acao({ onClick, disabled, ...resto }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { onClick: (e: MouseEvent<HTMLButtonElement>) => unknown }) {
  const presa = useRef(false), viva = useRef(true);
  const [ocupada, setOcupada] = useState(false);
  useEffect(() => { viva.current = true; return () => { viva.current = false; }; }, []);
  const tocar = (e: MouseEvent<HTMLButtonElement>) => {
    if (presa.current) return;
    const r = onClick(e);
    if (!r || typeof (r as Promise<unknown>).then !== 'function') return;
    presa.current = true;
    // Ação que termina num instante não chega a piscar apagada; a trava já vale desde o toque.
    const mostra = setTimeout(() => { if (viva.current) setOcupada(true); }, 120);
    const soltar = () => { clearTimeout(t); clearTimeout(mostra); presa.current = false; if (viva.current) setOcupada(false); };
    const t = setTimeout(soltar, ESPERA_MAX);
    // O erro segue o caminho de sempre (quem chamou trata, ou vai para o registro de erros).
    void (r as Promise<unknown>).finally(soltar);
  };
  return <button {...resto} disabled={disabled || ocupada} aria-busy={ocupada || undefined} onClick={tocar} />;
}

const useOcupados = create<Record<string, unknown>>(() => ({}));

/** Como `useState`, mas guardado fora da tela: sair e voltar no meio de um pedido encontra o botão ainda esperando.
 *  A chave diz qual é o pedido (com a data ou a semana, quando muda por dia). */
export function useOcupado<T = boolean>(chave: string, livre: T = false as T): [T, (v: T) => void] {
  const v = useOcupados((s) => (chave in s ? (s[chave] as T) : livre));
  const set = useCallback((x: T) => useOcupados.setState({ [chave]: x }), [chave]);
  return [v, set];
}
