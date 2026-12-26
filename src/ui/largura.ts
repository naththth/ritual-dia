import { useSyncExternalStore } from 'react';
const q = typeof matchMedia === 'function' ? matchMedia('(min-width: 1000px)') : undefined;
/** Tela de computador ou tablet deitado: menu fixo ao lado e conteúdo em colunas. O mesmo corte está em web.css. */
export const useLargo = () => useSyncExternalStore((f) => { q?.addEventListener('change', f); return () => q?.removeEventListener('change', f); }, () => !!q?.matches);
