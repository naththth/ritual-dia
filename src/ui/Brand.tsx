/** Marca do Rittu: a semana em roda, com o dia de hoje em destaque. A rotina que se repete. */
export function RitualMark({ size = 26, ring = 'currentColor', dot = 'var(--wine)' }: { size?: number; ring?: string; dot?: string }) {
  return (
    <svg className="rmark" width={size} height={size} viewBox="0 0 100 100" aria-hidden focusable="false">
      {Array.from({ length: 7 }, (_, i) => {
        const a = (-90 + (i * 360) / 7) * (Math.PI / 180);
        return <circle key={i} cx={(50 + 36 * Math.cos(a)).toFixed(1)} cy={(52 + 36 * Math.sin(a)).toFixed(1)} r={i ? 8 : 12} fill={i ? ring : dot} />;
      })}
    </svg>
  );
}

/** Traço do nome, também usado nas prévias de produto da Loja. */
export const TRACO_NOME = 'M8 162V62M8 100C8 76 28 61 62 62M100 62V162M148 30V128C148 151 163 162 190 162M134 64H186M236 30V128C236 151 251 162 278 162M222 64H274M322 62V116C322 145 343 162 370 162C397 162 418 145 418 116M418 62V162';

/** A roda da semana, grande e cortada no canto: o desenho dos cards do ritual. É máscara em CSS para nada passar da borda do card. */
export function RingArt() {
  return <span className="ring-art" aria-hidden />;
}

/** O nome, com desenho próprio (não é a letra do app): traço arredondado e o sol no pingo do i. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand ${className}`.trim()} aria-label="Rittu" role="img">
      <svg className="wordmark" viewBox="0 14 428 156" aria-hidden focusable="false">
        <path d={TRACO_NOME}
          fill="none" stroke="currentColor" strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="100" cy="28" r="12" fill="var(--wine)" />
      </svg>
    </span>
  );
}
