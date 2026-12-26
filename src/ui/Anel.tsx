// O anel do Ritual em pedaços: a marca do app (anel aberto no topo, ponto na abertura) virando progresso.
import type { ReactNode } from 'react';
import type { Pedaco } from '../domain/anel';

const R = 38, ABRE = 58; // graus da abertura no topo, como na marca
const ponto = (g: number) => { const a = ((g - 90) * Math.PI) / 180; return `${(50 + R * Math.cos(a)).toFixed(2)} ${(50 + R * Math.sin(a)).toFixed(2)}`; };
const arco = (de: number, ate: number) => `M${ponto(de)}A${R} ${R} 0 ${ate - de > 180 ? 1 : 0} 1 ${ponto(ate)}`;

export function Anel({ pedacos, size = 88, grosso = 9, children, rotulo }: { pedacos: Pedaco[]; size?: number; grosso?: number; children?: ReactNode; rotulo?: string }) {
  const n = Math.max(1, pedacos.length);
  const vao = n > 1 ? grosso * 1.9 : 0; // folga para as pontas redondas não encostarem
  const cada = (360 - ABRE - vao * (n - 1)) / n;
  const tudo = pedacos.length > 0 && pedacos.every((p) => p.cheio >= 0.999);
  return (
    <span className={`anel ${tudo ? 'tudo' : ''}`} style={{ width: size, height: size }} role={rotulo ? 'img' : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false">
        {pedacos.map((p, i) => {
          const de = ABRE / 2 + i * (cada + vao), d = arco(de, de + cada);
          return (
            <g key={p.id} style={{ ['--i' as string]: i }}>
              <path d={d} className="anel-t" fill="none" strokeWidth={grosso} strokeLinecap="round" />
              <path d={d} className={`anel-c ${p.cheio > 0 ? 'on' : ''}`} fill="none" stroke={p.cor} strokeWidth={grosso} strokeLinecap="round" pathLength={1} strokeDasharray={`${p.cheio} 2`} />
            </g>
          );
        })}
        <circle className="anel-p" cx="50" cy="12" r={grosso * 0.62} />
      </svg>
      {children != null && <span className="anel-m">{children}</span>}
    </span>
  );
}
