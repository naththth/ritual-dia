// Check-in de manhã e de noite para qualquer pessoa: energia, corpo, mente e espírito, mais uma ou duas perguntas das áreas ligadas.
// Quem liga "Acompanhar oscilações de humor" (settings.mind.oscila) usa a escala de -3 a +3 e os avisos próprios dela (src/domain/mind.ts).
// As duas escalas ficam em campos separados: "ótima" (mente 5) nunca vira "acelerada" (mood +3), nem o contrário.
import { diffDays, isoWeekday, type DateKey } from '../lib/dates';
import type { ModuleId, MoodCheckin, Settings } from '../db/types';
import type { MindDay } from './mind';

export type P = 'am' | 'pm';
export const oscilaDe = (s?: Pick<Settings, 'mind'> | null) => !!s?.mind?.oscila;

/* ---------- As três escalas de todo dia ---------- */
export interface EscalaGeral { key: 'energy' | 'corpo' | 'mente'; label: string; /** Valor gravado no primeiro degrau. */ base: number; palavras: [string, string, string, string, string] }
/** Energia segue de 0 a 4, como sempre foi no app; corpo e mente vão de 1 a 5. */
export const ESCALAS: EscalaGeral[] = [
  { key: 'energy', label: 'Energia', base: 0, palavras: ['Sem energia', 'Pouca', 'Média', 'Boa', 'Muita'] },
  { key: 'corpo', label: 'Corpo', base: 1, palavras: ['Esgotado', 'Cansado', 'Normal', 'Bem', 'Ótimo'] },
  { key: 'mente', label: 'Mente', base: 1, palavras: ['Difícil', 'Pesada', 'Normal', 'Leve', 'Ótima'] }
];
export const palavraMente = (n?: number) => (n == null ? undefined : ESCALAS[2].palavras[Math.min(5, Math.max(1, Math.round(n))) - 1].toLowerCase());

export const SENTIDO = [{ id: 'sim', label: 'Sim' }, { id: 'pouco', label: 'Um pouco' }, { id: 'nao', label: 'Hoje não' }] as const;
export const SENTIDO_PERGUNTA = 'Hoje teve um momento que fez sentido para você?';

/* ---------- Perguntas das áreas, em rodízio ---------- */
export interface PerguntaArea { id: string; area: ModuleId; p: P; texto: string; opcoes: string[]; /** Só de segunda a sexta. */ util?: boolean }
export const PERGUNTAS: PerguntaArea[] = [
  { id: 'musculos', area: 'treino', p: 'am', texto: 'Como estão os músculos?', opcoes: ['Doloridos', 'Um pouco', 'Soltos'] },
  { id: 'trabalho_am', area: 'carreira', p: 'am', texto: 'Como está a cabeça para o trabalho?', opcoes: ['Cheia', 'Normal', 'Pronta'], util: true },
  { id: 'ciclo_am', area: 'ciclo', p: 'am', texto: 'Algum desconforto do ciclo?', opcoes: ['Nenhum', 'Um pouco', 'Bastante'] },
  { id: 'comida', area: 'dieta', p: 'pm', texto: 'Como foram as refeições hoje?', opcoes: ['Na correria', 'Normais', 'Com calma'] },
  { id: 'trabalho_pm', area: 'carreira', p: 'pm', texto: 'Como foi o trabalho?', opcoes: ['Pesado', 'Normal', 'Rendeu'], util: true },
  { id: 'movimento', area: 'treino', p: 'pm', texto: 'Mexer o corpo fez bem hoje?', opcoes: ['Não me mexi', 'Mais ou menos', 'Fez bem'] },
  { id: 'ciclo_pm', area: 'ciclo', p: 'pm', texto: 'O ciclo pesou no dia?', opcoes: ['Nada', 'Um pouco', 'Bastante'] }
];
/** Quantas por vez: a manhã é mais curta. */
export const MAX_AREAS: Record<P, number> = { am: 1, pm: 2 };

/** As perguntas de hoje: só das áreas ligadas, girando de um dia para o outro para nenhuma ficar de fora. */
export function perguntasDoDia(on: Set<ModuleId>, date: DateKey, p: P): PerguntaArea[] {
  const pool = PERGUNTAS.filter((q) => q.p === p && on.has(q.area) && (!q.util || isoWeekday(date) <= 5));
  const max = MAX_AREAS[p];
  if (pool.length <= max) return pool;
  const ini = (Math.abs(diffDays('2026-01-01', date)) * max) % pool.length;
  return Array.from({ length: max }, (_, k) => pool[(ini + k) % pool.length]);
}

/** O que marcou o dia, sem termos clínicos e só com o que combina com as áreas ligadas. */
export function marcasGerais(on: Set<ModuleId>): string[] {
  return ['Dia bom', 'Dia pesado', 'Família', 'Amigos', 'Descanso', 'Conflito', 'Viagem', 'Prova', 'Álcool', 'Dormi mal',
    ...(on.has('ciclo') ? ['Menstruação'] : []), ...(on.has('treino') ? ['Pouca vontade de treinar'] : [])];
}

/** Tudo o que o check-in grava, nas duas versões. O que já estava gravado na outra versão segue junto, sem se perder. */
export function camposDoCheckin(x: Partial<MoodCheckin>): Partial<MoodCheckin> {
  return {
    mood: x.mood, energy: x.energy, irritability: x.irritability, anxiety: x.anxiety, racing: x.racing, wake: x.wake,
    sleepQuality: x.sleepQuality, soreness: x.soreness, fatigue: x.fatigue, stress: x.stress, motivation: x.motivation, injury: x.injury,
    corpo: x.corpo, mente: x.mente, sentido: x.sentido, areas: x.areas, tags: x.tags ?? []
  };
}

/* ---------- Leitura: uma escala por vez ---------- */
/** Como as telas leem a mente de cada dia, conforme a versão da pessoa. */
export interface Leitura { oscila: boolean; nome: string; lo: number; meio: number; hi: number; am: (d: MindDay) => number | undefined; pm: (d: MindDay) => number | undefined; dia: (d: MindDay) => number | undefined; fmt: (n: number) => string }
const n1 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export function leituraDe(oscila: boolean): Leitura {
  const am = (d: MindDay) => (oscila ? d.moodAm : d.menteAm), pm = (d: MindDay) => (oscila ? d.moodPm : d.mentePm);
  return oscila
    ? { oscila, nome: 'humor', lo: -3, meio: 0, hi: 3, am, pm, dia: (d) => pm(d) ?? am(d), fmt: (n) => (n > 0 ? `+${n1(n)}` : n1(n)) }
    : { oscila, nome: 'mente', lo: 1, meio: 3, hi: 5, am, pm, dia: (d) => pm(d) ?? am(d), fmt: (n) => `${n1(n)} de 5` };
}

/** Os mesmos dados para a IA: cada versão manda só a sua escala, com a explicação ao lado. */
export function estadoParaIA(d: MindDay, oscila: boolean) {
  return oscila
    ? { humor_manha: d.moodAm, humor_noite: d.moodPm, energia: d.energy, ansiedade: d.anxiety, irritabilidade: d.irritability }
    : { mente_manha: d.menteAm, mente_noite: d.mentePm, corpo: d.corpo, energia: d.energy, momento_com_sentido: d.sentido, respostas_das_areas: d.respostas?.length ? d.respostas : undefined };
}
export const legendaIA = (oscila: boolean) => (oscila
  ? '-3 muito para baixo, 0 estável (o normal da pessoa), +3 muito acelerada; energia, irritabilidade, ansiedade e pensamento acelerado de 0 a 4'
  : 'esta pessoa usa a escala geral: mente e corpo de 1 (difícil, esgotado) a 5 (ótima, ótimo), 3 é normal e 5 é bom, sem nada a vigiar; energia de 0 a 4. Ela não acompanha oscilação de humor nem informou acompanhamento psiquiátrico: não fale em fase, aceleração nem em "seu psiquiatra"; se algo preocupar, sugira alguém de confiança ou um profissional de saúde. Em sinal de crise, indique o CVV 188');

/** A IA devolve o humor de -3 a +3; na versão geral, vira o degrau de mente correspondente. */
export const humorParaMente = (n: number) => (n <= -2 ? 1 : n === -1 ? 2 : n === 0 ? 3 : n === 1 ? 4 : 5);
