import { erroClaro } from '../lib/erros';
import { create } from 'zustand';
import { todayKey, type DateKey } from '../lib/dates';

export interface Toast {
  id: number;
  text: string;
  undo?: () => void | Promise<void>;
  tone?: 'default' | 'error';
  /** Texto do botão (padrão: "Desfazer"). */
  label?: string;
  /** Fica na tela até ela tocar. */
  sticky?: boolean;
}
/** important: aviso essencial (erro, versão nova, algo que não aconteceu e precisa de explicação).
 *  Confirmações do que ela acabou de fazer não aparecem: se fez, é porque queria; desfaz tirando a seleção. */
type ToastOpts = { label?: string; sticky?: boolean; important?: boolean };

export type UndoScope = 'workout' | 'meal' | 'skin' | 'task' | 'book' | 'caffeine' | 'change' | 'devitem' | 'measure';
export interface Undo { id: number; scope: UndoScope; text: string; run: () => void | Promise<void> }

interface AppState {
  date: DateKey;
  setDate: (d: DateKey) => void;
  toasts: Toast[];
  toast: (text: string, undo?: Toast['undo'], tone?: Toast['tone'], opts?: ToastOpts) => void;
  dismiss: (id: number) => void;
  /** Pedido para abrir uma especialista com o texto já escrito (vindo da leitura da semana ou do conselho). */
  ask?: { domain: 'training' | 'skin' | 'food' | 'mind'; text: string; files?: File[] };
  setAsk: (a?: { domain: 'training' | 'skin' | 'food' | 'mind'; text: string; files?: File[] }) => void;
  /** Menu lateral aberto. */
  menu: boolean;
  setMenu: (v: boolean) => void;
  /** Folha "Registrar" (o + do topo) aberta. */
  reg: boolean;
  setReg: (v: boolean) => void;
  /** Exclusões que ainda dá para desfazer, mostradas no lugar de onde o item saiu. */
  undos: Undo[];
  pushUndo: (scope: UndoScope, text: string, run: () => void | Promise<void>) => void;
  dropUndo: (id: number) => void;
}

let seq = 1;

/** Quanto tempo a linha de Desfazer fica na tela depois de uma exclusão. */
const UNDO_MS = 8000;

export const useApp = create<AppState>((set, get) => ({
  date: todayKey(),
  setDate: (date) => set({ date }),
  menu: false,
  setMenu: (menu) => set({ menu }),
  reg: false,
  setReg: (reg) => set({ reg }),
  undos: [],
  pushUndo: (scope, text, run) => {
    const id = seq++;
    set({ undos: [...get().undos, { id, scope, text, run }] });
    setTimeout(() => get().dropUndo(id), UNDO_MS);
  },
  dropUndo: (id) => set({ undos: get().undos.filter((u) => u.id !== id) }),
  toasts: [],
  toast: (text, undo, tone = 'default', opts = {}) => {
    if (tone !== 'error' && !opts.sticky && !opts.important) return;
    if (tone === 'error') text = erroClaro(text);
    const id = seq++;
    // O aviso de versão nova (fixo) nunca é empurrado para fora por outro aviso.
    // Aviso igual a um que já está na tela troca de lugar com ele: o mesmo recado nunca aparece duas vezes.
    const cur = get().toasts.filter((t) => t.text !== text);
    set({ toasts: [...cur.filter((t) => t.sticky), ...cur.filter((t) => !t.sticky).slice(-1), { id, text, undo, tone, ...opts }] });
    if (!opts.sticky) setTimeout(() => get().dismiss(id), undo ? 6000 : 3200);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  ask: undefined,
  setAsk: (ask) => set({ ask })
}));

export const toast = (text: string, undo?: Toast['undo'], tone?: Toast['tone'], opts?: ToastOpts) => useApp.getState().toast(text, undo, tone, opts);
/** Aviso essencial que precisa aparecer mesmo sem ser erro. */
export const notice = (text: string, undo?: Toast['undo'], opts?: Omit<ToastOpts, 'important'>) => useApp.getState().toast(text, undo, 'default', { ...opts, important: true });

export function haptic(ms = 12) {
  try { navigator.vibrate?.(ms); } catch { /* sem vibração */ }
}
