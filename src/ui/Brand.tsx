/** Marca do Ritual: um anel aberto no topo (o dia em ciclo) com um ponto na abertura (o agora). */
export function RitualMark({ size = 26, ring = 'var(--wine)', dot = 'var(--honey-2)' }: { size?: number; ring?: string; dot?: string }) {
  return (
    <svg className="rmark" width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <path d="M31.5 11.01A15 15 0 1 1 16.5 11.01" fill="none" stroke={ring} strokeWidth="4.4" strokeLinecap="round" />
      <circle cx="24" cy="9" r="2.9" fill={dot} />
    </svg>
  );
}

/** Símbolo + nome em minúsculas. O ponto da marca já faz o papel do ponto final antigo. */
export function Wordmark({ size = 26, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`brand ${className}`.trim()} aria-label="Ritual" role="img">
      <RitualMark size={size} />
      <span className="wordmark" aria-hidden>ritual</span>
    </span>
  );
}
