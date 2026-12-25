// O visor do protótipo não aceita endereços "#/tela": a navegação fica só na memória da página.
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

function Rota({ children }: { children: ReactNode }) {
  const l = useLocation();
  (window as any).__rota = `#${l.pathname}${l.search}`;
  return <>{children}</>;
}
export const HashRouter = ({ children }: { children: ReactNode }) => <MemoryRouter><Rota>{children}</Rota></MemoryRouter>;
