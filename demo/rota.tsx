// O visor do protótipo não aceita endereços "#/tela": a navegação fica só na memória da página.
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom';

const vistas: string[] = [];
function Rota({ children }: { children: ReactNode }) {
  const l = useLocation(), tipo = useNavigationType();
  // Quantas telas há para trás: o botão Voltar do app usa isso.
  const i = vistas.lastIndexOf(l.key);
  if (tipo === 'POP' && i >= 0) vistas.length = i + 1;
  else if (vistas.at(-1) !== l.key) { if (tipo === 'REPLACE') vistas.pop(); vistas.push(l.key); }
  (window as any).__rota = `#${l.pathname}${l.search}`;
  (window as any).__atras = vistas.length - 1;
  return <>{children}</>;
}
export const HashRouter = ({ children }: { children: ReactNode }) => <MemoryRouter><Rota>{children}</Rota></MemoryRouter>;
