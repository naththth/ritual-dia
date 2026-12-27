// O selo desenhado: borda recortada, aros conforme o nível e o ícone da área. Só tokens, sem imagem.
import { Apple, BookOpen, Brain, Droplet, Dumbbell, Flame, ListChecks, Lock, Pill, Scale, Sparkles } from 'lucide-react';
import type { AreaSelo } from '../domain/jogo';

export const ICONE_AREA: Record<AreaSelo, typeof Flame> = {
  constancia: Flame, treino: Dumbbell, alimentacao: Apple, equilibrio: Scale, agua: Droplet, cuidados: Sparkles, mente: Brain, saude: Pill, leitura: BookOpen, rotina: ListChecks
};

const BORDA = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2, r = i % 2 ? 29 : 32;
  return `${(32 + r * Math.cos(a)).toFixed(2)},${(32 + r * Math.sin(a)).toFixed(2)}`;
}).join(' ');

export function SeloArt({ area, nivel, tem, tamanho = 62 }: { area: AreaSelo; nivel: 1 | 2 | 3; tem: boolean; tamanho?: number }) {
  const Icone = ICONE_AREA[area];
  return (
    <span className={`jg-selo n${nivel} ${tem ? 'tem' : ''}`} style={{ width: tamanho, height: tamanho }} aria-hidden>
      <svg viewBox="0 0 64 64">
        <polygon className="jg-selo-borda" points={BORDA} />
        {Array.from({ length: nivel }, (_, i) => <circle key={i} className="jg-selo-aro" cx="32" cy="32" r={24 - i * 3.5} />)}
      </svg>
      <span className="jg-selo-ic">{tem ? <Icone size={tamanho * 0.34} /> : <Lock size={tamanho * 0.28} />}</span>
    </span>
  );
}
