// Prévia desenhada de cada produto da Loja, com a marca. Só formas: nenhuma foto.
// As cores são as da marca (--p-*, em jogo.css), iguais em qualquer paleta, como num produto de verdade.
import type { ReactNode } from 'react';
import { RitualMark, TRACO_NOME } from '../ui/Brand';

const escuro = 'var(--p-cafe)', claro = 'var(--p-creme)', laranja = 'var(--p-laranja)', ouro = 'var(--p-ouro)', salvia = 'var(--p-salvia)';
const luz = 'rgba(255, 255, 255, .18)';

/** Símbolo (a semana em roda) centrado em x, y. */
const Roda = ({ x, y, t, cor = claro, hoje = laranja }: { x: number; y: number; t: number; cor?: string; hoje?: string }) => (
  <g transform={`translate(${x - t / 2} ${y - t / 2})`}><RitualMark size={t} ring={cor} dot={hoje} /></g>
);
/** O nome, com largura w, centrado em x e com a base em y. */
const Nome = ({ x, y, w, cor = claro, sol = ouro }: { x: number; y: number; w: number; cor?: string; sol?: string }) => (
  <g transform={`translate(${x - w / 2} ${y - (w / 428) * 162}) scale(${w / 428})`}>
    <path d={TRACO_NOME} fill="none" stroke={cor} strokeWidth="17" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="100" cy="28" r="14" fill={sol} />
  </g>
);

const DESENHOS: Record<string, ReactNode> = {
  treino: <>
    <path d="M78 22 56 32 36 62 54 76 64 64v70q36 8 72 0V64l10 12 18-14-20-30-22-10q-22 20-44 0Z" fill={escuro} />
    <path d="M78 22q22 20 44 0" fill="none" stroke={laranja} strokeWidth="4" strokeLinecap="round" />
    <Roda x={100} y={64} t={28} />
    <Nome x={100} y={106} w={52} />
  </>,
  mesa: <>
    <rect x="80" y="10" width="40" height="16" rx="6" fill={laranja} />
    <path d="M72 26h56l6 14H66Z" fill={escuro} />
    <path d="M68 40h64l-7 92q-1 10-11 10H86q-10 0-11-10Z" fill={claro} stroke={escuro} strokeWidth="2.5" />
    <path d="M71 84h58l-4 48q-1 8-10 8H85q-9 0-10-8Z" fill={laranja} />
    <path d="M116 52h12M118 64h9M116 76h11" stroke={escuro} strokeWidth="2" strokeLinecap="round" />
    <path d="M78 48l5 80" stroke={claro} strokeWidth="5" strokeLinecap="round" opacity=".7" />
    <Roda x={100} y={100} t={24} cor={escuro} hoje={claro} />
    <Nome x={100} y={130} w={36} cor={escuro} sol={claro} />
  </>,
  cuidado: <>
    <path d="M46 62q0-8 8-8h72q8 0 8 8l6 68q1 10-10 10H50q-11 0-10-10Z" fill={escuro} />
    <path d="M48 66h84" stroke={ouro} strokeWidth="3" strokeDasharray="6 4" />
    <path d="M128 66l16 12" stroke={ouro} strokeWidth="4" strokeLinecap="round" />
    <Roda x={90} y={94} t={30} />
    <Nome x={90} y={132} w={50} />
    <path d="M142 138V66a16 34 0 0 1 32 0v72" fill="none" stroke={escuro} strokeWidth="9" strokeLinecap="round" />
    <path d="M142 138V66a16 34 0 0 1 32 0v72" fill="none" stroke={claro} strokeWidth="4" strokeLinecap="round" />
    <path d="M142 112v26M174 112v26" stroke={escuro} strokeWidth="11" strokeLinecap="round" />
  </>,
  saude: <>
    <rect x="22" y="44" width="156" height="78" rx="16" fill={claro} stroke={escuro} strokeWidth="2.5" />
    {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => (
      <g key={i} transform={`translate(${30 + i * 20.2} 52)`}>
        <rect width="18" height="30" rx="6" fill={ouro} />
        <rect y="34" width="18" height="28" rx="6" fill={salvia} />
        <text x="9" y="20" textAnchor="middle" fontSize="11" fontWeight="700" fill={escuro}>{d}</text>
      </g>
    ))}
    <rect x="62" y="116" width="76" height="28" rx="14" fill={escuro} />
    <Roda x={78} y={130} t={18} />
    <Nome x={112} y={136} w={42} />
  </>,
  pausa: <>
    <rect x="62" y="14" width="86" height="128" rx="9" fill={claro} stroke={escuro} strokeWidth="2" />
    <rect x="54" y="10" width="86" height="128" rx="9" fill={laranja} />
    <path d="M67 10v128" stroke={luz} strokeWidth="3" />
    <path d="M124 10v128" stroke={escuro} strokeWidth="6" />
    <path d="M98 138v14l5-5 5 5v-14Z" fill={ouro} />
    <Roda x={90} y={62} t={36} cor={escuro} hoje={claro} />
    <Nome x={90} y={110} w={50} cor={escuro} sol={claro} />
  </>,
  leitura: <>
    <path d="M38 30h82q8 0 8 8v100q0 8-8 8H38Z" fill={escuro} />
    <path d="M52 30v116" stroke={luz} strokeWidth="3" strokeDasharray="4 5" />
    <Roda x={90} y={72} t={32} />
    <Nome x={90} y={116} w={52} />
    <path d="M140 16q0-6 6-6h18q6 0 6 6v116l-15-12-15 12Z" fill={claro} stroke={escuro} strokeWidth="2.5" />
    <Roda x={155} y={38} t={18} cor={escuro} />
    <g transform="translate(155 80) rotate(-90)"><Nome x={0} y={6} w={38} cor={escuro} sol={laranja} /></g>
    <circle cx="155" cy="12" r="3" fill={ouro} />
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
