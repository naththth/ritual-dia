import { Acao } from './acao';
import { useEffect, useLayoutEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check as CheckIcon, X } from 'lucide-react';
import { useApp, type UndoScope } from '../state/store';
import { selecionarTudo } from '../lib/aparelho';

/* ----- Folha inferior com integração ao botão voltar do Android ----- */
let sheetDepth = 0;
let pendingBacks = 0;
window.addEventListener('popstate', () => { if (pendingBacks > 0) pendingBacks--; });

/** Executa fn quando não houver "voltar" de folha pendente no histórico. */
export function whenHistoryIdle(fn: () => void) {
  if (pendingBacks === 0) { fn(); return; }
  const start = Date.now();
  const tick = () => (pendingBacks === 0 || Date.now() - start > 600 ? fn() : setTimeout(tick, 16));
  setTimeout(tick, 16);
}

/** O que toda janela por cima da tela precisa: o Voltar do aparelho fecha, o fundo não rola nem recebe foco.
 *  Devolve se ela já assentou, para o toque repetido no botão que a abriu não fechá-la. */
export function useFolha(open: boolean, onClose: () => void) {
  const abriu = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    abriu.current = false;
    const assenta = setTimeout(() => { abriu.current = true; }, 600);
    sheetDepth++;
    const marker = { sheet: sheetDepth, t: Date.now() + Math.random() };
    window.history.pushState({ ...(window.history.state ?? {}), ritualSheet: marker }, '');
    let closedByBack = false;
    const onPop = () => {
      const cur = window.history.state?.ritualSheet;
      if (cur && cur.sheet >= marker.sheet) return; // ainda estou (ou uma folha acima de mim) no topo
      closedByBack = true;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const root = document.getElementById('root') as (HTMLElement & { inert: boolean }) | null;
    if (root) { root.inert = true; root.setAttribute('aria-hidden', 'true'); }
    return () => {
      clearTimeout(assenta);
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prevOverflow;
      sheetDepth--;
      if (root && sheetDepth === 0) { root.inert = false; root.removeAttribute('aria-hidden'); }
      if (!closedByBack && window.history.state?.ritualSheet?.t === marker.t) { pendingBacks++; window.history.back(); }
    };
  }, [open]);
  return abriu;
}

export function Sheet({ open, onClose, title, sub, children, footer, testId, firme }: {
  open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; footer?: ReactNode; testId?: string;
  /** Esperando resposta: tocar fora não fecha (o X e o voltar, sim). */
  firme?: boolean;
}) {
  const abriu = useFolha(open, onClose);
  if (!open) return null;
  return createPortal(
    <>
      {/* Quem toca várias vezes no botão que abriu a folha acerta o fundo: esses toques não a fecham. */}
      <div className="scrim" onClick={() => { if (!firme && abriu.current) onClose(); }} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} data-testid={testId}>
        <div className="grab" />
        <div className="sh-head">
          <h3>{title}{sub && <span className="sub">{sub}</span>}</h3>
          <button className="icon-btn" aria-label="Fechar" onClick={onClose}><X size={22} /></button>
        </div>
        <div className="sh-body">{children}</div>
        {footer && <div className="sh-foot">{footer}</div>}
      </div>
    </>,
    document.body
  );
}

/** O que fica preso no pé da tela. O aviso passageiro mede e fica acima do mais alto, em qualquer tamanho de tela. */
const NO_PE = '.bottombar, .bottombar .bh-c, .save-bar, .chat-input, .sheet .sh-foot, .wz-foot';

function alturaDoPe(): number {
  let topo = window.innerHeight;
  document.querySelectorAll(NO_PE).forEach((el) => {
    const b = el.getBoundingClientRect();
    // Só conta o que está mesmo na metade de baixo da tela.
    if (b.height && b.top < window.innerHeight && b.top > window.innerHeight / 2) topo = Math.min(topo, b.top);
  });
  return window.innerHeight - topo;
}

/** Avisos passageiros (erro e o que precisa de explicação): somem sozinhos. */
export function Toasts() {
  const toasts = useApp((s) => s.toasts).filter((t) => !t.sticky);
  const dismiss = useApp((s) => s.dismiss);
  const [pe, setPe] = useState<number>();
  const algum = toasts.length > 0;
  useLayoutEffect(() => {
    if (!algum) return;
    const medir = () => setPe(alturaDoPe());
    medir();
    // Folha que abre ou fecha e barra que entra mudam o pé sem redimensionar a janela.
    const t = setInterval(medir, 250);
    window.addEventListener('resize', medir);
    return () => { clearInterval(t); window.removeEventListener('resize', medir); };
  }, [algum]);
  return (
    <div className="toasts" aria-live="polite" style={pe === undefined ? undefined : { bottom: `calc(${Math.round(pe)}px + 14px${pe ? '' : ' + var(--safe-b)'})` }}>
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone === 'error' ? 'error' : ''}`} role="status">
          <span className="grow">{t.text}</span>
          {t.undo && (
            <Acao onClick={async () => { dismiss(t.id); await t.undo!(); }}>{t.label ?? 'Desfazer'}</Acao>
          )}
        </div>
      ))}
    </div>
  );
}

/** Aviso que espera a pessoa (versão nova): ocupa lugar no topo da tela e empurra o conteúdo, sem cobrir nada. */
export function AvisoFixo() {
  const avisos = useApp((s) => s.toasts).filter((t) => t.sticky);
  const dismiss = useApp((s) => s.dismiss);
  if (!avisos.length) return null;
  return (
    <div className="aviso-fixo no-print" data-testid="aviso-fixo">
      {avisos.map((t) => (
        <div key={t.id} className={`af-linha ${t.tone === 'error' ? 'error' : ''}`} role="status">
          <span className="grow">{t.text}</span>
          {t.undo && <Acao className="af-acao" onClick={async () => { dismiss(t.id); await t.undo!(); }}>{t.label ?? 'Desfazer'}</Acao>}
          <button className="af-x" aria-label="Fechar aviso" onClick={() => dismiss(t.id)}><X size={18} /></button>
        </div>
      ))}
    </div>
  );
}

/** Linha de Desfazer no lugar de onde o item saiu: sem aviso por cima da tela. */
export function UndoSlot({ scope }: { scope: UndoScope }) {
  const undos = useApp((s) => s.undos);
  const drop = useApp((s) => s.dropUndo);
  const mine = undos.filter((u) => u.scope === scope);
  if (!mine.length) return null;
  // Se a linha nascer fora da vista (lista longa), a tela rola o mínimo para mostrá-la.
  return (
    <div key={mine[mine.length - 1].id} ref={(el) => el?.scrollIntoView({ block: 'nearest' })} className="undo-slot" role="status" data-testid={`undo-${scope}`}>
      {mine.map((u) => (
        <div key={u.id} className="undo-row">
          <span className="grow">{u.text}</span>
          <Acao type="button" onClick={async () => { drop(u.id); await u.run(); }}>Desfazer</Acao>
        </div>
      ))}
    </div>
  );
}

export function Check({ on, round, label, onToggle }: { on: boolean; round?: boolean; label: string; onToggle: () => void }) {
  return (
    <button className="check-hit" role="checkbox" aria-checked={on} aria-label={label} onClick={onToggle}>
      <span className={`check ${on ? 'on' : ''} ${round ? 'round' : ''}`}>{on && <CheckIcon size={18} strokeWidth={3} />}</span>
    </button>
  );
}

export function Chip({ on, onClick, children, color, testId }: { on?: boolean; onClick?: () => void; children: ReactNode; color?: string; testId?: string }) {
  return (
    <button type="button" className={`chip ${on ? 'on' : ''} ${color ? 'c-' + color : ''}`} aria-pressed={!!on} onClick={onClick} data-testid={testId}>
      {children}
    </button>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Empty({ art, text, action }: { art?: ReactNode; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {art}
      <p>{text}</p>
      {action}
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, suffix, label }: { value: number; onChange: (n: number) => void; step?: number; min?: number; suffix?: string; label: string }) {
  return (
    <div className="row" aria-label={label}>
      <button className="btn btn-soft btn-sm" aria-label={`Diminuir ${label}`} onClick={() => onChange(Math.max(min, +(value - step).toFixed(2)))}>−</button>
      <span className="num" style={{ minWidth: 72, textAlign: 'center', fontWeight: 700, fontSize: 18 }}>{value}{suffix}</span>
      <button className="btn btn-soft btn-sm" aria-label={`Aumentar ${label}`} onClick={() => onChange(+(value + step).toFixed(2))}>+</button>
    </div>
  );
}

/* Ilustrações de traço único para estados vazios (desenhadas para o Rittu) */
export function ArtCup() {
  return (
    <svg width="84" height="64" viewBox="0 0 84 64" fill="none" stroke="var(--wine)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 26h40v14c0 9-8 16-20 16s-20-7-20-16V26z" />
      <path d="M58 30c8 0 10 4 10 7s-3 7-10 7" />
      <path d="M30 18c0-4 4-4 4-8M40 18c0-4 4-4 4-8" />
      <path d="M8 60h68" strokeDasharray="2 5" />
    </svg>
  );
}
export function ArtLeaf() {
  return (
    <svg width="84" height="64" viewBox="0 0 84 64" fill="none" stroke="var(--wine)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 52C20 28 38 12 66 10c0 26-16 42-40 42" />
      <path d="M20 52C32 40 44 30 56 22" />
      <path d="M8 58h68" strokeDasharray="2 5" />
    </svg>
  );
}
export function ArtShoe() {
  return (
    <svg width="84" height="64" viewBox="0 0 84 64" fill="none" stroke="var(--wine)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 46V30c6 0 10-6 12-12 6 4 10 10 20 12l20 6c6 2 8 6 8 10H12z" />
      <path d="M28 26l4 4M34 22l4 4" />
      <path d="M8 58h68" strokeDasharray="2 5" />
    </svg>
  );
}

/* ----- Confirmação ----- */


export function useConfirm(): [ReactNode, (opts: { title: string; text?: string; ok: string; voltar?: string; danger?: boolean }) => Promise<boolean>] {
  const [state, setState] = useState<null | { title: string; text?: string; ok: string; voltar?: string; danger?: boolean; resolve: (v: boolean) => void }>(null);
  const ask = useCallback((opts: { title: string; text?: string; ok: string; voltar?: string; danger?: boolean }) =>
    new Promise<boolean>((resolve) => setState({ ...opts, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  const el = (
    <Sheet open={!!state} onClose={() => close(false)} title={state?.title ?? ''}
      footer={<>
        <button className="btn btn-soft" onClick={() => close(false)}>{state?.voltar ?? 'Cancelar'}</button>
        <button className={`btn ${state?.danger ? 'btn-wine' : 'btn-ink'}`} onClick={() => close(true)} data-testid="confirm-ok">{state?.ok}</button>
      </>}>
      {state?.text && <p style={{ marginTop: 4 }}>{state.text}</p>}
    </Sheet>
  );
  return [el, ask];
}

/** Executa fn depois que a folha terminar de devolver o histórico (evita que o "voltar" desfaça a navegação). */
export function afterSheetClose(fn: () => void) {
  setTimeout(() => whenHistoryIdle(fn), 0);
}

// type="tel" abre o teclado de números em qualquer aparelho, mesmo onde o inputMode é ignorado. Decimal fica em texto por causa da vírgula.
/** Campo numérico que deixa apagar e digitar à vontade. Enquanto ela digita, o texto fica como está
 *  (pode ficar vazio, pode ter vírgula no meio); só número válido e dentro dos limites é repassado.
 *  Ao sair do campo: aplica mínimo e máximo, ou volta ao último valor se ficou vazio e o campo é obrigatório. */
export function NumberInput({ value, onChange, min, max, int, optional, lazy, label, placeholder, className, style, testId, onCommit }: {
  /** lazy: só confirma ao sair do campo (para valores que reorganizam a tela, como número de séries). */
  lazy?: boolean; value?: number; onChange: (n?: number) => void; min?: number; max?: number; int?: boolean; optional?: boolean;
  label: string; placeholder?: string; className?: string; style?: React.CSSProperties; testId?: string; onCommit?: (n?: number) => void;
}) {
  const fmt = (n?: number) => (n == null || Number.isNaN(n) ? '' : String(n).replace('.', ','));
  const [txt, setTxt] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(fmt(value)); }, [value]);
  const parse = (s: string) => {
    if (s.trim() === '') return undefined;
    const n = Number(s.replace(',', '.'));
    if (Number.isNaN(n)) return undefined;
    return int ? Math.round(n) : n;
  };
  const inRange = (n: number) => (min == null || n >= min) && (max == null || n <= max);
  return (
    <input type={int ? 'tel' : 'text'} inputMode={int ? 'numeric' : 'decimal'} autoComplete="off" value={txt} placeholder={placeholder}
      aria-label={label} className={className} style={style} data-testid={testId}
      onFocus={(e) => { focused.current = true; selecionarTudo(e); }}
      onChange={(e) => {
        const clean = int ? e.target.value.replace(/\D/g, '') : e.target.value.replace(/[^\d,.]/g, '').replace(/([,.].*)[,.]/, '$1');
        setTxt(clean);
        if (lazy) return;
        const n = parse(clean);
        if (n == null) { if (clean === '' && optional) onChange(undefined); return; }
        if (inRange(n) && n !== value) onChange(n);
      }}
      onBlur={() => {
        focused.current = false;
        let n = parse(txt);
        if (n == null) {
          if (optional) { setTxt(''); if (value != null) onChange(undefined); onCommit?.(undefined); }
          else setTxt(fmt(value));
          return;
        }
        if (min != null) n = Math.max(min, n);
        if (max != null) n = Math.min(max, n);
        setTxt(fmt(n));
        if (n !== value) onChange(n);
        onCommit?.(n);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}

/** Liga e desliga, com o texto do lado. Substitui a caixinha nativa, que no Android aparece azul e fora de escala. */
export function Switch({ on, onChange, label, hint, testId }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`switch-row ${on ? 'on' : ''}`} onClick={() => onChange(!on)} data-testid={testId}>
      <span className="grow"><span className="sw-l">{label}</span>{hint && <span className="sw-h">{hint}</span>}</span>
      <span className="switch" aria-hidden><i /></span>
    </button>
  );
}

/** Seção recolhível: título, resumo do que já está preenchido e o conteúdo só quando aberta.
 *  Tira das telas longas (Ajustes, Perfil) a rolagem sem fim. */
export function Fold({ title, summary, icon, tone = 'paper', defaultOpen, children, testId, id, bodyClass }: {
  bodyClass?: string; title: ReactNode; summary?: ReactNode; icon?: ReactNode; tone?: 'paper' | 'rose' | 'honey' | 'blue' | 'olive' | 'wine' | 'ink';
  defaultOpen?: boolean; children: ReactNode; testId?: string; id?: string;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  return (
    <section className={`fold f-${tone} ${open ? 'open' : ''}`} data-testid={testId} id={id}>
      <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon && <span className="fold-ic">{icon}</span>}
        <span className="fold-t">
          <b>{title}</b>
          {summary && !open && <span className="fold-s">{summary}</span>}
        </span>
        <span className="fold-chev" aria-hidden />
      </button>
      {open && <div className={`fold-body ${bodyClass ?? ''}`}>{children}</div>}
    </section>
  );
}

/** Card que leva a outra tela, com o mesmo desenho do Fold fechado (fonte, ícone e recuo), para os dois conviverem na mesma lista. */
export function FoldLink({ title, summary, icon, onClick, testId }: { title: ReactNode; summary?: ReactNode; icon?: ReactNode; onClick: () => void; testId?: string }) {
  return (
    <div className="fold f-paper">
      <button type="button" className="fold-head" onClick={onClick} data-testid={testId}>
        {icon && <span className="fold-ic">{icon}</span>}
        <span className="fold-t">
          <b>{title}</b>
          {summary && <span className="fold-s">{summary}</span>}
        </span>
        <span className="fold-chev vai" aria-hidden />
      </button>
    </div>
  );
}

/** Campo de horário com teclado numérico: digita "0640" e vira 06:40. Evita o relógio do sistema, que no Android
 *  não abre o teclado direto e às vezes estoura o texto. Confirma ao sair do campo. */
export function TimeInput({ value, onChange, label, style }: { value: string; onChange: (v: string) => void; label: string; style?: React.CSSProperties }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const format = (raw: string) => {
    const d = raw.replace(/\D/g, '').slice(0, 4);
    return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
  };
  const commit = () => {
    const d = v.replace(/\D/g, '');
    if (!d) { setV(value); return; }
    const h = d.length <= 2 ? Number(d) : Number(d.slice(0, d.length - 2));
    const m = d.length <= 2 ? 0 : Number(d.slice(-2));
    if (h > 23 || m > 59 || Number.isNaN(h)) { setV(value); return; }
    const out = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    setV(out);
    if (out !== value) onChange(out);
  };
  return (
    <input type="tel" inputMode="numeric" autoComplete="off" placeholder="hh:mm" maxLength={5} value={v} aria-label={label} style={style}
      onFocus={selecionarTudo}
      onChange={(e) => setV(format(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}
