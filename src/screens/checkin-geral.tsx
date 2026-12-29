import '../styles/checkin.css';
// As perguntas do check-in para qualquer pessoa: energia, corpo, mente, espírito e as áreas ligadas. Um toque cada, tudo opcional.
// Serve ao Rittu da manhã e da noite e ao check-in da Mente. Regras e textos em src/domain/checkin.ts.
import { useModulos } from '../db/hooks';
import { ESCALAS, SENTIDO, SENTIDO_PERGUNTA, marcasGerais, perguntasDoDia, type EscalaGeral, type P } from '../domain/checkin';
import type { DateKey } from '../lib/dates';
import type { MoodCheckin } from '../db/types';
import { haptic } from '../state/store';
import { Chip } from '../ui/ui';

type Set_ = (x: Partial<MoodCheckin>) => void;

/** Cinco degraus que sobem com a resposta; a palavra ao lado diz o que o degrau significa. */
function Degraus({ e, value, onChange }: { e: EscalaGeral; value?: number; onChange: (n?: number) => void }) {
  const k = value == null ? -1 : value - e.base;
  return (
    <div className="dg" data-area={e.key}>
      <div className="dg-top"><b>{e.label}</b><span className={k >= 0 ? 'on' : ''}>{k >= 0 ? e.palavras[k] : 'Toque para marcar'}</span></div>
      <div className="dg-row" role="radiogroup" aria-label={e.label}>
        {e.palavras.map((w, i) => (
          <button key={w} type="button" role="radio" aria-checked={i === k} aria-label={w} className={`${i <= k ? 'fill' : ''} ${i === k ? 'on' : ''}`}
            onClick={() => { haptic(8); onChange(i === k ? undefined : e.base + i); }} data-testid={`g-${e.key}-${i + 1}`}><i style={{ height: `${40 + i * 15}%` }} /></button>
        ))}
      </div>
    </div>
  );
}

function Opcoes({ texto, opcoes, value, onChange, testId }: { texto: string; opcoes: readonly string[]; value?: number; onChange: (n?: number) => void; testId: string }) {
  return (
    <div className="dg-q">
      <b>{texto}</b>
      <div className="dg-seg" role="radiogroup" aria-label={texto} style={{ gridTemplateColumns: `repeat(${opcoes.length}, minmax(0, 1fr))` }}>
        {opcoes.map((o, i) => <button key={o} type="button" role="radio" aria-checked={value === i} className={value === i ? 'on' : ''} onClick={() => { haptic(8); onChange(value === i ? undefined : i); }} data-testid={`${testId}-${i}`}>{o}</button>)}
      </div>
    </div>
  );
}

export function CheckinGeral({ p, date, value, onChange }: { p: P; date: DateKey; value: Partial<MoodCheckin>; onChange: Set_ }) {
  const on = useModulos();
  const areas = value.areas ?? {};
  const responder = (id: string, n?: number) => { const x = { ...areas }; if (n == null) delete x[id]; else x[id] = n; onChange({ areas: x }); };
  return (
    <section className="dg-wrap" data-testid="checkin-geral">
      {/* Qualidade do sono usa a escala do intervals.icu (1 = ótimo, 4 = ruim), mostrada de ruim a ótimo. */}
      {p === 'am' && <Opcoes texto="Como foi o sono?" opcoes={['Ruim', 'Médio', 'Bom', 'Ótimo']} value={value.sleepQuality != null ? 4 - value.sleepQuality : undefined} onChange={(n) => onChange({ sleepQuality: n == null ? undefined : 4 - n })} testId="g-sono" />}
      <div className="dg-card">
        {ESCALAS.map((e) => <Degraus key={e.key} e={e} value={value[e.key]} onChange={(n) => onChange({ [e.key]: n })} />)}
      </div>
      {p === 'pm' && <Opcoes texto={SENTIDO_PERGUNTA} opcoes={SENTIDO.map((s) => s.label)} value={value.sentido ? SENTIDO.findIndex((s) => s.id === value.sentido) : undefined} onChange={(n) => onChange({ sentido: n == null ? undefined : SENTIDO[n].id })} testId="g-sentido" />}
      {perguntasDoDia(on, date, p).map((q) => <Opcoes key={q.id} texto={q.texto} opcoes={q.opcoes} value={areas[q.id]} onChange={(n) => responder(q.id, n)} testId={`g-area-${q.id}`} />)}
      {p === 'pm' && <div className="dg-q">
        <b>O que marcou o dia</b>
        <div className="chips">{marcasGerais(on).map((t) => <Chip key={t} on={value.tags?.includes(t)} onClick={() => onChange({ tags: value.tags?.includes(t) ? value.tags.filter((x) => x !== t) : [...(value.tags ?? []), t] })}>{t}</Chip>)}</div>
      </div>}
    </section>
  );
}
