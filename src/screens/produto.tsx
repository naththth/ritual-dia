// Prévia desenhada de cada produto da Loja, com a marca. Só formas e tokens: nenhuma foto.
import type { ReactNode } from 'react';

/** Anel da marca (mesmo desenho do RitualMark) numa posição do desenho. */
const Anel = ({ x, y, s, cor = 'var(--peach)', ponto = 'var(--honey-2)' }: { x: number; y: number; s: number; cor?: string; ponto?: string }) => (
  <g transform={`translate(${x - 24 * s} ${y - 24 * s}) scale(${s})`}>
    <path d="M31.5 11.01A15 15 0 1 1 16.5 11.01" fill="none" stroke={cor} strokeWidth="4.4" strokeLinecap="round" />
    <circle cx="24" cy="9" r="2.9" fill={ponto} />
  </g>
);
const Nome = ({ x, y, s = 13, cor = 'var(--paper)' }: { x: number; y: number; s?: number; cor?: string }) => (
  <text x={x} y={y} textAnchor="middle" fontSize={s} fill={cor} className="jg-marca-txt">rittu</text>
);
const escuro = 'var(--ink)', claro = 'var(--card)', luz = 'color-mix(in srgb, var(--card) 22%, transparent)';

const DESENHOS: Record<string, ReactNode> = {
  treino: <>
    <path d="M78 22 56 32 36 62 54 76 64 64v70q36 8 72 0V64l10 12 18-14-20-30-22-10q-22 20-44 0Z" fill={escuro} />
    <path d="M78 22q22 20 44 0" fill="none" stroke="var(--peach-2)" strokeWidth="4" strokeLinecap="round" />
    <path d="M70 70v56" stroke={luz} strokeWidth="5" strokeLinecap="round" />
    <Anel x={100} y={68} s={0.62} />
    <Nome x={100} y={99} />
  </>,
  mesa: <>
    <rect x="80" y="10" width="40" height="16" rx="6" fill="var(--wine)" />
    <path d="M72 26h56l6 14H66Z" fill={escuro} />
    <path d="M68 40h64l-7 92q-1 10-11 10H86q-10 0-11-10Z" fill={claro} stroke={escuro} strokeWidth="2.5" />
    <path d="M71 84h58l-4 48q-1 8-10 8H85q-9 0-10-8Z" fill="var(--peach)" />
    <path d="M116 52h12M118 64h9M116 76h11" stroke={escuro} strokeWidth="2" strokeLinecap="round" />
    <path d="M78 48l5 80" stroke="var(--paper-2)" strokeWidth="5" strokeLinecap="round" opacity=".7" />
    <Anel x={100} y={96} s={0.62} cor={escuro} ponto="var(--wine)" />
    <Nome x={100} y={125} cor={escuro} />
  </>,
  cuidado: <>
    <path d="M46 62q0-8 8-8h72q8 0 8 8l6 68q1 10-10 10H50q-11 0-10-10Z" fill={escuro} />
    <path d="M48 66h84" stroke="var(--honey-2)" strokeWidth="3" strokeDasharray="6 4" />
    <path d="M128 66l16 12" stroke="var(--honey-2)" strokeWidth="4" strokeLinecap="round" />
    <Anel x={90} y={98} s={0.72} />
    <Nome x={90} y={130} />
    <path d="M142 138V66a16 34 0 0 1 32 0v72" fill="none" stroke={escuro} strokeWidth="9" strokeLinecap="round" />
    <path d="M142 138V66a16 34 0 0 1 32 0v72" fill="none" stroke={claro} strokeWidth="4" strokeLinecap="round" />
    <path d="M142 112v26M174 112v26" stroke="var(--wine)" strokeWidth="11" strokeLinecap="round" />
  </>,
  saude: <>
    <rect x="22" y="44" width="156" height="78" rx="16" fill={claro} stroke={escuro} strokeWidth="2.5" />
    {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => (
      <g key={i} transform={`translate(${30 + i * 20.2} 52)`}>
        <rect width="18" height="30" rx="6" fill="var(--honey)" />
        <rect y="34" width="18" height="28" rx="6" fill="var(--olive)" />
        <text x="9" y="20" textAnchor="middle" fontSize="11" fontWeight="700" fill={escuro}>{d}</text>
      </g>
    ))}
    <rect x="62" y="116" width="76" height="28" rx="14" fill={escuro} />
    <Anel x={80} y={130} s={0.4} />
    <Nome x={112} y={135} />
  </>,
  pausa: <>
    <rect x="62" y="14" width="86" height="128" rx="9" fill="var(--paper-2)" stroke={escuro} strokeWidth="2" />
    <rect x="54" y="10" width="86" height="128" rx="9" fill={escuro} />
    <path d="M67 10v128" stroke={luz} strokeWidth="3" />
    <path d="M124 10v128" stroke="var(--peach-2)" strokeWidth="6" />
    <path d="M98 138v14l5-5 5 5v-14Z" fill="var(--honey-2)" />
    <Anel x={95} y={64} s={0.85} />
    <Nome x={95} y={106} s={15} />
  </>,
  leitura: <>
    <path d="M38 30h82q8 0 8 8v100q0 8-8 8H38Z" fill="var(--wine)" />
    <path d="M52 30v116" stroke={luz} strokeWidth="3" strokeDasharray="4 5" />
    <Anel x={90} y={76} s={0.75} cor="var(--paper)" />
    <Nome x={90} y={112} />
    <path d="M140 16q0-6 6-6h18q6 0 6 6v116l-15-12-15 12Z" fill={claro} stroke={escuro} strokeWidth="2.5" />
    <Anel x={155} y={40} s={0.38} cor={escuro} ponto="var(--wine)" />
    <text transform="translate(160 84) rotate(-90)" textAnchor="middle" fontSize="13" fill={escuro} className="jg-marca-txt">rittu</text>
    <circle cx="155" cy="12" r="3" fill="var(--honey-2)" />
  </>
};

export function ProdutoArte({ id }: { id: string }) {
  return (
    <svg className="jg-arte" viewBox="0 0 200 160" aria-hidden focusable="false">
      <ellipse cx="100" cy="150" rx="68" ry="6" className="jg-sombra" />
      <g className="jg-peca">{DESENHOS[id]}</g>
    </svg>
  );
}
