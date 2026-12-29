// Cenas da entrada: cada tela tem um desenho que muda na hora com a resposta. É o que faz dar vontade de preencher.
// Só cores da paleta, só transform e opacity no movimento.
import type { CSSProperties, ReactNode } from 'react';
import { CalendarDays, Check, Dumbbell, ListChecks, Watch } from 'lucide-react';
import type { ModuleId } from '../db/types';
import type { PassoId, Respostas } from '../domain/jornada';
import { TEMAS, telasDasAreas } from '../domain/jornada';
import { AREA_COR } from '../domain/anel';
import { TODOS } from '../domain/modulos';
import { bedFor, DEFAULT_SLEEP } from '../domain/sleep';
import { diffDays, todayKey } from '../lib/dates';
import { Anel } from './Anel';
import { Capa } from './capa';

const vai = (x: number, y = 0, s = 1): CSSProperties => ({ transform: `translate(${x}px, ${y}px) scale(${s})` });
const Svg = ({ children, rotulo, cobre }: { children: ReactNode; rotulo?: string; cobre?: boolean }) => <svg viewBox="0 0 340 150" preserveAspectRatio={cobre ? 'xMidYMax slice' : 'xMidYMid meet'} role={rotulo ? 'img' : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true} focusable="false">{children}</svg>;

const NOITE = { fundo: 'var(--lilac-ink)', tinta: 'var(--card)', forte: 'var(--honey-soft)' };
function coresDe(passo: PassoId, areas: ModuleId[]) {
  if (passo === 'sono') return NOITE;
  if (passo === 'corpo') return AREA_COR.treino;
  if (areas[0]) return AREA_COR[areas[0]];
  return { fundo: 'var(--peach)', tinta: 'var(--peach-ink)', forte: 'var(--wine-m)' };
}

export function Cena({ passo, r, areas, children }: { passo: PassoId; r: Respostas; areas: ModuleId[]; children?: ReactNode }) {
  const c = coresDe(passo, areas);
  return (
    <div className={`cena cena-${passo}`} style={{ ['--a' as string]: c.fundo, ['--b' as string]: c.tinta, ['--c' as string]: c.forte }}>
      {children}
      {/* O desenho tem o próprio espaço, abaixo do rótulo: se o rótulo quebra em duas linhas, o cartão cresce e nada se sobrepõe. */}
      <div className="cena-d"><Desenho passo={passo} r={r} /></div>
    </div>
  );
}

function Desenho({ passo, r }: { passo: PassoId; r: Respostas }) {
  const p = r.perfil;
  switch (passo) {
    case 'voce': {
      const nome = r.nome.trim();
      return <>
        <Svg cobre>
          <g className="mola" style={vai(258, nome ? 62 : 118)}><circle r="54" fill="var(--c)" opacity=".28" /><circle r="38" fill="var(--c)" /></g>
          <path d="M0 122Q70 92 150 114T340 98V150H0Z" fill="var(--b)" opacity=".28" /><path d="M0 138Q90 112 190 132T340 122V150H0Z" fill="var(--b)" />
        </Svg>
        <b className="cena-fala">{nome ? `Oi, ${nome}` : 'Oi'}</b>
      </>;
    }
    case 'modulos': return (
      <span className="cena-centro">
        <Anel size={132} grosso={8} pedacos={TODOS.filter((m) => m !== 'ciclo' || p.sex === 'F').map((m) => ({ id: m, nome: m, cor: AREA_COR[m].forte, cheio: r.mods.includes(m) ? 1 : 0 }))}>
          <b key={r.mods.length} className="vira cena-n num">{r.mods.length}</b><span className="cena-l">{r.mods.length === 1 ? 'área' : 'áreas'}</span>
        </Anel>
      </span>
    );
    case 'quando': { const n = telasDasAreas(r.mods).length; return (
      <span className="cena-centro">
        <Anel size={132} grosso={8} pedacos={r.mods.map((m) => ({ id: m, nome: m, cor: AREA_COR[m].forte, cheio: 0.35 }))}>
          <b className="cena-n num">{n}</b><span className="cena-l">{n === 1 ? 'tela' : 'telas'}</span>
        </Anel>
      </span>
    ); }
    case 'corpo': {
      const h = Math.min(220, Math.max(120, p.heightCm ?? 165));
      return <>
        <Svg rotulo={p.heightCm ? `Régua em ${p.heightCm} centímetros` : undefined}>
          <g className="mola lenta" style={vai(170 - (h - 120) * 9)}>
            {Array.from({ length: 101 }, (_, i) => <rect key={i} x={i * 9 - 1} y={i % 10 ? (i % 5 ? 118 : 108) : 94} width="2.2" height="70" rx="1.1" fill="var(--b)" opacity={i % 10 ? 0.4 : 1} />)}
          </g>
          <path d="M170 90l-8-13h16z" fill="var(--wine)" />
        </Svg>
        <span className="cena-dado"><b key={p.heightCm} className="vira num">{p.heightCm ?? '?'}</b> cm{p.weightKg ? <> e <b key={p.weightKg} className="vira num">{String(p.weightKg).replace('.', ',')}</b> kg</> : null}</span>
      </>;
    }
    case 'treino': {
      const d = p.training?.daysAvailable ?? [], m = p.training?.minutesPerSession ?? 45;
      return (
        <Svg rotulo={`${d.length} dias de treino na semana`}>
          {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((l, i) => { const on = d.includes(i + 1); return (
            <g key={i} transform={`translate(${26 + i * 44} 122)`}>
              <rect className="mola" x="0" y="-92" width="26" height="92" rx="13" fill={on ? 'var(--b)' : 'var(--b)'} opacity={on ? 1 : 0.16} style={{ transform: `scaleY(${on ? 0.34 + (m / 90) * 0.66 : 0.16})`, transformOrigin: '0 0', transitionDelay: `${i * 25}ms` }} />
              <text x="13" y="20" textAnchor="middle" className="cena-t">{l}</text>
            </g>
          ); })}
        </Svg>
      );
    }
    case 'dieta': {
      const n = p.diet?.mealsPerDay ?? 0;
      const cores = ['var(--wine)', 'var(--olive-2)', 'var(--rose-2)', 'var(--blue-2)', 'var(--wine-2)', 'var(--plum)'];
      return (
        <Svg rotulo={n ? `Prato dividido em ${n} refeições` : undefined}>
          <path d="M70 34v26a11 11 0 0 0 22 0V34M81 34v92" stroke="var(--b)" strokeWidth="6" strokeLinecap="round" fill="none" /><path d="M262 126V34c-16 6-20 30-18 50h18" stroke="var(--b)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="170" cy="78" r="62" fill="var(--card)" /><circle cx="170" cy="78" r="46" fill="var(--paper-2)" />
          {Array.from({ length: n }, (_, i) => {
            const a = (i / n) * 2 * Math.PI - Math.PI / 2 + 0.07, b = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2 - 0.07, x = (t: number, q: number) => 170 + q * Math.cos(t), y = (t: number, q: number) => 78 + q * Math.sin(t);
            return <path key={`${n}-${i}`} className="brota" style={{ transformOrigin: '170px 78px', animationDelay: `${i * 55}ms` }} d={`M${x(a, 12)} ${y(a, 12)}L${x(a, 46)} ${y(a, 46)}A46 46 0 0 1 ${x(b, 46)} ${y(b, 46)}L${x(b, 12)} ${y(b, 12)}Z`} fill={cores[i % 6]} />;
          })}
        </Svg>
      );
    }
    case 'pele': {
      const nivel = { Seca: [0.14, 0.2, 0.14], Normal: [0.52, 0.56, 0.52], Mista: [0.22, 0.86, 0.22], Oleosa: [0.86, 1, 0.86] }[p.skin?.type ?? ''] ?? [0, 0, 0];
      return (
        <Svg rotulo={p.skin?.type ? `Pele ${p.skin.type.toLowerCase()}` : undefined}>
          <defs><clipPath id="gota"><path d="M0-46C22-14 32 2 32 18A32 32 0 0 1-32 18C-32 2-22-14 0-46Z" /></clipPath></defs>
          {nivel.map((v, i) => (
            <g key={i} transform={`translate(${82 + i * 88} ${i === 1 ? 74 : 84}) scale(${i === 1 ? 1.1 : 0.88})`}>
              <g clipPath="url(#gota)"><rect x="-34" y="-48" width="68" height="100" fill="var(--card)" /><g className="mola lenta" style={{ ...vai(0, 52 - v * 92), transitionDelay: `${i * 70}ms` }}><path d="M-40 0q10-7 20 0t20 0 20 0 20 0v100h-80z" fill="var(--b)" /></g></g>
              <path d="M-15 16a16 16 0 0 0 10 15" stroke="var(--card)" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".7" />
            </g>
          ))}
        </Svg>
      );
    }
    case 'ciclo': {
      const n = p.cycle?.typicalLength ?? 28, per = Math.max(1, r.cicloDias ?? 5), hoje = r.cicloInicio ? (diffDays(r.cicloInicio, todayKey()) % n) : -1;
      return <>
        <Svg>
          {Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return <circle key={i} className="mola" cx={24 + t * 292} cy={124 - Math.sin(t * Math.PI) * 78} r={i === hoje ? 10 : i < per ? 6.5 : 4.5} fill={i < per ? 'var(--wine)' : 'var(--b)'} opacity={i < per || i === hoje ? 1 : 0.35} stroke={i === hoje ? 'var(--card)' : 'none'} strokeWidth="4" />; })}
        </Svg>
        {hoje >= 0 && <span className="cena-dado baixo">dia <b key={hoje} className="vira num">{hoje + 1}</b></span>}
      </>;
    }
    case 'sono': {
      const w = r.acordar, bed = w ? bedFor({ ...DEFAULT_SLEEP, wake: w, hours: r.horas }, todayKey()) : undefined;
      return <>
        <Svg>
          {[[40, 30], [92, 52], [150, 24], [214, 44], [300, 28], [262, 70]].map(([x, y], i) => <circle key={i} className="pisca" style={{ animationDelay: `${i * 0.7}s` }} cx={x} cy={y} r={i % 2 ? 1.6 : 2.4} fill="var(--c)" />)}
          <path d="M52 98Q170 0 288 98" fill="none" stroke="var(--card)" strokeOpacity=".28" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
          <path d="M52 98Q170 0 288 98" fill="none" stroke="var(--c)" strokeWidth="4" strokeLinecap="round" pathLength={1} className="traco" strokeDasharray={`${w ? r.horas / 9 : 0} 2`} />
          <g transform="translate(52 98)"><circle r="16" fill="var(--c)" /><circle cx="7" cy="-5" r="13" fill="var(--a)" /></g>
          <g className="mola" style={vai(288, w ? 98 : 128)}><circle r="15" fill="var(--honey)" />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <rect key={a} x="-1.6" y="-25" width="3.2" height="6" rx="1.6" fill="var(--honey)" transform={`rotate(${a})`} />)}</g>
        </Svg>
        {w && bed && <span className="cena-pontas"><b className="num">{bed}</b><b className="num">{w}</b></span>}
      </>;
    }
    case 'habitos': {
      const l = r.habitos.slice(0, 4);
      return (
        <Svg rotulo={`${r.habitos.length} rastreadores escolhidos`}>
          {[0, 1, 2, 3].map((k) => { const on = k < l.length; return (
            <g key={k} transform={`translate(20 ${22 + k * 29})`}>
              {Array.from({ length: 14 }, (_, i) => <rect key={i} className="mola" x={i * 21.6} width="17" height="19" rx="6" fill={on && i === 13 ? 'var(--wine)' : 'var(--b)'} opacity={on ? (i === 13 ? 1 : 0.42) : 0.12} style={{ transitionDelay: `${i * 14}ms` }} />)}
            </g>
          ); })}
        </Svg>
      );
    }
    case 'trabalho': return (
      <span className="cena-centro">
        <span key={r.trabalho ? 'com' : 'sem'} className="placa"><i aria-hidden /><b>{r.trabalho.trim() || 'Seu trabalho'}</b></span>
      </span>
    );
    case 'leitura': {
      const n = r.livros ?? 0, larg = Math.min(20, 292 / Math.max(n, 1) - 2.2), cores = ['var(--wine)', 'var(--b)', 'var(--blue-2)', 'var(--rose-2)', 'var(--olive-2)', 'var(--plum)'];
      return (
        <Svg rotulo={n ? `Estante com ${n} livros` : undefined}>
          <rect x="16" y="124" width="308" height="7" rx="3.5" fill="var(--b)" />
          {Array.from({ length: n }, (_, i) => { const h = 62 + ((i * 37) % 34); return <rect key={`${n}-${i}`} className="cresce" style={{ animationDelay: `${i * 18}ms` }} x={24 + i * (larg + 2.2)} y={124 - h} width={larg} height={h} rx={Math.min(3, larg / 3)} fill={cores[(i * 5) % 6]} />; })}
        </Svg>
      );
    }
    case 'pauta': {
      const t = TEMAS.filter((x) => r.temas.includes(x.id)).slice(-5);
      return (
        <span className="cena-leque" aria-hidden>
          {t.length ? t.map((x, i) => <span key={x.id} className="carta" style={{ ['--g' as string]: `${(i - (t.length - 1) / 2) * 11}deg`, ['--x' as string]: `${(i - (t.length - 1) / 2) * 44}px` }}><Capa capa={x.capa} round={14} /></span>)
            : <span className="carta vazia" style={{ ['--g' as string]: '-4deg', ['--x' as string]: '0px' }} />}
        </span>
      );
    }
    case 'cores': return (
      <Svg cobre>
        <circle className="mola" cx="250" cy="58" r="40" fill="var(--honey)" /><path d="M0 96Q80 58 170 90T340 72V150H0Z" fill="var(--rose)" /><path d="M0 116Q100 82 200 110T340 100V150H0Z" fill="var(--blue-2)" /><path d="M0 136Q90 108 190 130T340 122V150H0Z" fill="var(--ink)" />
        <circle cx="92" cy="44" r="16" fill="none" stroke="var(--wine)" strokeWidth="7" strokeDasharray="84 17" strokeDashoffset="-8" strokeLinecap="round" transform="rotate(-90 92 44)" />
      </Svg>
    );
    case 'conexoes': return (
      <span className="cena-centro liga">
        <Svg>{[[56, 44], [56, 108], [284, 44], [284, 108]].map(([x, y], i) => <path key={i} className="traco-in" style={{ animationDelay: `${i * 120}ms` }} d={`M170 76Q${(x + 170) / 2} ${y} ${x} ${y}`} fill="none" stroke="var(--b)" strokeWidth="3" strokeLinecap="round" pathLength={1} strokeDasharray="1" />)}</Svg>
        {[Watch, Dumbbell, ListChecks, CalendarDays].map((I, i) => <span key={i} className={`no no${i}`} aria-hidden><I size={22} /></span>)}
        <Anel size={76} grosso={10} pedacos={[{ id: 'x', nome: '', cor: 'var(--wine)', cheio: 1 }]} />
      </span>
    );
    case 'pronto': return (
      <span className="cena-centro">
        <Anel size={136} grosso={9} pedacos={r.mods.map((m) => ({ id: m, nome: m, cor: AREA_COR[m].forte, cheio: 1 }))}><span className="cena-ok"><Check size={40} strokeWidth={3} /></span></Anel>
      </span>
    );
  }
}
