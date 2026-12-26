// Instalar pelo navegador: no Android e no computador, com um toque; no iPhone, com o passo a passo (a Apple não deixa abrir sozinho).
import { useSyncExternalStore } from 'react';
import { Download, Share } from 'lucide-react';

let convite: any = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; avisar(); });
  window.addEventListener('appinstalled', () => { convite = null; avisar(); });
}
export const instalado = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const iphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const useConvite = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => convite);
export async function pedirInstalacao() { const c = convite; if (!c) return; convite = null; avisar(); await c.prompt(); }

export function Instalar({ compacto }: { compacto?: boolean }) {
  const c = useConvite();
  if (instalado()) return null;
  if (c) return <button className={`btn ${compacto ? 'btn-soft btn-sm' : 'btn-line'} btn-block`} onClick={() => void pedirInstalacao()} data-testid="instalar"><Download size={18} />Instalar o Ritual</button>;
  if (iphone() && !compacto) return <p className="small muted inst" data-testid="instalar-ios"><Share size={17} aria-hidden />No iPhone, abra no Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.</p>;
  return compacto ? null : <p className="small muted inst" data-testid="instalar-menu"><Download size={17} aria-hidden />Para instalar, abra o menu do navegador e escolha Instalar app ou Adicionar à tela inicial.</p>;
}
