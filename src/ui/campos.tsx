// Campos de resposta do perfil, usados no Perfil e na entrada de uma pessoa nova.
import { useEffect, useRef } from 'react';
import { NumberInput } from './ui';
import type { Profile } from '../db/types';

/** Escolha única em grade de botões do mesmo tamanho (alinha melhor que chips soltos). */
export function Opts<T extends string | number>({ value, options, onChange, cols, label }: { value?: T; options: [T, string, string?][]; onChange: (v: T) => void; cols?: number; label: string }) {
  return (
    <div className="pf-opts" role="radiogroup" aria-label={label} style={cols ? { gridTemplateColumns: `repeat(${cols}, 1fr)` } : undefined}>
      {options.map(([k, l, d]) => (
        <button key={String(k)} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>
          <b>{l}</b>{d && <small>{d}</small>}
        </button>
      ))}
    </div>
  );
}

/** Várias escolhas na mesma grade. */
export function MultiOpts({ values, options, onToggle, cols, label }: { values: string[]; options: [string, string][]; onToggle: (v: string) => void; cols?: number; label: string }) {
  return (
    <div className="pf-opts" role="group" aria-label={label} style={cols ? { gridTemplateColumns: `repeat(${cols}, 1fr)` } : undefined}>
      {options.map(([k, l]) => <button key={k} aria-pressed={values.includes(k)} className={values.includes(k) ? 'on' : ''} onClick={() => onToggle(k)}><b>{l}</b></button>)}
    </div>
  );
}

/** Campo numérico com a unidade dentro. */
export function NumField({ label, unit, value, onChange, decimal }: { label: string; unit: string; value?: number; onChange: (v?: number) => void; decimal?: boolean }) {
  return (
    <label className="pf-num">
      <span>{label}</span>
      <span className="pf-num-box">
        <NumberInput value={value} onChange={onChange} label={label} int={!decimal} optional min={0} />
        <i>{unit}</i>
      </span>
    </label>
  );
}

/** Texto que cresce com o conteúdo, para frases longas não sumirem para o lado. */
export function AutoText({ value, onChange, placeholder, label }: { value?: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; } }, [value]);
  return <textarea ref={ref} rows={1} className="pf-text" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />;
}

export const GOALS: [NonNullable<Profile['goal']>, string, string][] = [
  ['perder_gordura', 'Perder gordura', 'déficit calórico, proteína alta'],
  ['recomposicao', 'Recomposição', 'perder gordura e ganhar músculo'],
  ['ganhar_massa', 'Ganhar massa', 'superávit leve'],
  ['performance', 'Performance', 'render melhor nos treinos e provas'],
  ['manter', 'Manter', 'equilíbrio e constância']
];
export const RESTR = ['Sem lactose', 'Sem glúten', 'Vegetariana', 'Pouco açúcar', 'Sem carne vermelha', 'Sem frutos do mar'];
export const CONCERNS = ['Acne', 'Cravos', 'Textura', 'Manchas', 'Oleosidade', 'Sensibilidade', 'Rosácea', 'Linhas finas', 'Desidratação'];
export const SKIN = ['Oleosa', 'Mista', 'Normal', 'Seca'];
export const DIAS = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
export const ATIVIDADE: [NonNullable<Profile['activity']>, string, string][] = [['sedentario', 'Pouco movimento', 'escritório, home office'], ['leve', 'Leve', 'algumas caminhadas no dia'], ['moderado', 'Moderada', 'muito em pé ou andando'], ['alto', 'Alta', 'trabalho físico'], ['muito_alto', 'Muito alta', 'trabalho físico pesado']];
