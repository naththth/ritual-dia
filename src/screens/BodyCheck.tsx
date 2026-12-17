// Corpo no check-in da manhã: as mesmas perguntas e opções do intervals.icu. Tudo opcional, um toque cada.
import { useState } from 'react';
import { BODY_SCALES, INJURY_OPTIONS, energyFromFatigue } from '../domain/mind';
import type { MoodCheckin } from '../db/types';

export function BodyCheck({ value, onChange }: { value: Partial<MoodCheckin>; onChange: (p: Partial<MoodCheckin>) => void }) {
  const [injuryOpen, setInjuryOpen] = useState(false);
  const row = (key: string, label: string, options: readonly string[]) => {
    const v = (value as any)[key] as number | undefined;
    const pick = (n: number) => {
      const next = v === n ? undefined : n;
      onChange((key === 'fatigue' ? { fatigue: next, energy: energyFromFatigue(next) } : { [key]: next }) as Partial<MoodCheckin>);
    };
    return (
      <div key={key} className="bk-row">
        <b>{label}</b>
        <div className="bk-seg" role="radiogroup" aria-label={label}>
          {options.map((o, i) => <button key={o} type="button" role="radio" aria-checked={v === i + 1} className={v === i + 1 ? 'on' : ''} onClick={() => pick(i + 1)} data-testid={`body-${key}-${i + 1}`}>{o}</button>)}
        </div>
      </div>
    );
  };
  return (
    <section className="bk" data-testid="body-check">
      {BODY_SCALES.map((s) => row(s.key, s.label, s.options))}
      {injuryOpen || value.injury != null
        ? row('injury', 'Lesão', INJURY_OPTIONS)
        : <button type="button" className="link bk-injury" onClick={() => setInjuryOpen(true)} data-testid="body-injury">Marcar uma lesão</button>}
    </section>
  );
}
