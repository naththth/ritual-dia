// O que a pessoa escreveu nos rituais e nos check-ins, para a leitura da semana: a manhã ao lado da noite,
// a nuvem de palavras (sem IA) e a conferência das frases que a IA cita.
import { all, byDateRange } from '../db/db';
import { addDays, type DateKey } from '../lib/dates';
import type { MindDay } from './mind';
import type { RitualDay, Task } from '../db/types';

export type Origem = 'am' | 'pm' | 'checkin';
export interface Escrito { date: DateKey; origem: Origem; pergunta?: string; texto: string }
export interface ManhaNoite {
  date: DateKey; manha?: Escrito; noite?: Escrito;
  foco: { titulo: string; feita: boolean }[];
  /** Concluídas no dia, fora as de foco. */
  feitas: string[];
  treinoMin: number;
}
/** Semanas que entram na nuvem: numa só, quase toda palavra apareceria uma vez. */
export const SEMANAS_NUVEM = 4;
/** Com menos respostas do que isso, a IA não procura um fio: seria palpite. */
export const MIN_FIO = 3;

const ORDEM: Record<Origem, number> = { am: 0, checkin: 1, pm: 2 };
export function escritosDe(rituais: RitualDay[], dias: MindDay[]): Escrito[] {
  const r = rituais.filter((x) => !x.deleted && x.a?.trim()).map((x): Escrito => ({ date: x.date, origem: x.period, pergunta: x.q, texto: x.a!.trim() }));
  const n = dias.flatMap((d) => (d.notes ?? []).filter((t) => t.trim()).map((t): Escrito => ({ date: d.date, origem: 'checkin', texto: t.trim() })));
  return [...r, ...n].sort((a, b) => a.date.localeCompare(b.date) || ORDEM[a.origem] - ORDEM[b.origem]);
}

export function manhaENoite(from: DateKey, rituais: RitualDay[], tarefas: Task[], dias: MindDay[]): ManhaNoite[] {
  const vivas = tarefas.filter((t) => !t.deleted);
  const escritos = escritosDe(rituais, []);
  return Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((date) => {
    const am = rituais.find((r) => !r.deleted && r.date === date && r.period === 'am');
    const foco = (am?.focus ?? []).map((id) => vivas.find((t) => t.id === id)).filter((t): t is Task => !!t);
    return {
      date, manha: escritos.find((e) => e.date === date && e.origem === 'am'), noite: escritos.find((e) => e.date === date && e.origem === 'pm'),
      foco: foco.map((t) => ({ titulo: t.title, feita: t.status === 'concluida' && !!t.completedDate && t.completedDate <= date })),
      feitas: vivas.filter((t) => t.status === 'concluida' && t.completedDate === date && !foco.includes(t)).map((t) => t.title),
      treinoMin: dias.find((d) => d.date === date)?.trainMin ?? 0
    };
  }).filter((d) => d.manha || d.noite || d.foco.length);
}

/* ---------------- Nuvem ---------------- */
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Palavras que ligam frases, mas não dizem do que se trata. Sem acento. */
const VAZIAS = new Set(`a o e as os um uma uns umas de do da dos das em no na nos nas num numa por pelo pela pelos pelas para pra pro pras pros com sem sob sobre ate entre desde apos
que quem qual quais quando onde como porque pois se mas mais menos muito muita muitos muitas pouco pouca tao tanto tanta tudo todo toda todos todas nada nenhum nenhuma algo algum alguma alguns algumas alguem ninguem
eu tu ele ela eles elas nos voce voces me mim te lhe gente meu minha meus minhas seu sua seus suas nosso nossa dele dela deles delas isso isto esse essa esses essas este esta estes estas aquele aquela aquilo
ser sou foi fui era eram sao seria sendo sido estar estou esta estao estava estive estado ter tenho tem teve tive tinha tendo tido haver ha houve ir vou vai vao indo fazer faco faz fez fiz fazendo feito feita fazia dar deu dei dado
poder posso pode pude querer quero quer quis queria realmente achar acho acha achei conseguir consigo consegue consegui conseguiu ficar fico fica fiquei ficou ficando ficar deixar deixa deixo saber sei sabe precisar preciso precisa
ja ainda agora hoje ontem amanha dia dias manha tarde noite hora horas vez vezes sempre nunca talvez tambem so apenas bem mal bom boa bons boas melhor pior nao sim ah oh ai la aqui ali entao assim depois antes enquanto durante colocar coloquei cada outro outra outros outras mesmo mesma coisa coisas certo
q oq pq tb tbm tmb vc vcs hj eh ne ta to pro hehe rs kk etc cabeca vem`.split(/\s+/));
/** Palavra que não cabe numa nuvem, grande e solta. A frase continua inteira na lista dos dias. */
const DELICADAS = /^(morr|mort|suicid|matar|mata$|mate|cort|machuc)/;

/** "Treinarrrr" vira "treinar"; rr e ss continuam. */
const semEsticar = (s: string) => s.replace(/([a-zà-ú])\1{2,}/g, '$1').replace(/([^rs\W])\1+(?=$)/g, '$1');
/** Junta a família: treino, treinar, treinei e treinando contam como uma só. */
export function familia(p: string): string {
  const s = semAcento(p);
  for (const f of ['ando', 'aria', 'arei', 'ados', 'adas', 'ado', 'ada', 'ar', 'ei', 'ou', 'os', 'as', 'es', 'o', 'a', 'e', 's']) {
    if (s.endsWith(f) && s.length - f.length >= 4) return s.slice(0, -f.length);
  }
  return s;
}
export interface PalavraNuvem { chave: string; palavra: string; n: number; onde: Escrito[] }

/** Conta em quantas respostas a palavra aparece, não quantas vezes foi escrita. Só entra o que voltou. */
export function nuvem(escritos: Escrito[], max = 16): PalavraNuvem[] {
  const m = new Map<string, { formas: Map<string, number>; onde: Set<Escrito> }>();
  const siglas = new Set<string>(); // LPO e DBC continuam em maiúsculas
  for (const e of escritos) for (const escrita of e.texto.match(/[a-zà-ú]+/gi) ?? []) {
    const p = semEsticar(escrita.toLowerCase()), s = semAcento(p);
    if (s.length < 3 || VAZIAS.has(s) || DELICADAS.test(s) || /^(he|ha|k|rs)+h?$/.test(s)) continue;
    if (/^[A-Z]{2,4}$/.test(escrita)) siglas.add(p);
    const c = familia(p), x = m.get(c) ?? { formas: new Map(), onde: new Set<Escrito>() };
    x.formas.set(p, (x.formas.get(p) ?? 0) + 1); x.onde.add(e); m.set(c, x);
  }
  const forma = (f: Map<string, number>) => { const p = [...f].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0]; return siglas.has(p) ? p.toUpperCase() : p; };
  return [...m].map(([chave, x]) => ({ chave, palavra: forma(x.formas), n: x.onde.size, onde: [...x.onde] }))
    .filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || a.palavra.localeCompare(b.palavra, 'pt')).slice(0, max);
}
/** As maiores no meio, as menores nas pontas. */
export const emNuvem = <T,>(xs: T[]): T[] => xs.reduce<T[]>((a, x, i) => (i % 2 ? [x, ...a] : [...a, x]), []);

/* ---------------- Fio da semana (IA) ---------------- */
export interface Fio { texto: string; citacoes: { data: DateKey; trecho: string }[] }
const plano = (s: string) => semAcento(s.toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim();
/** Só fica a citação que está mesmo no que a pessoa escreveu naquele dia. Sem nenhuma, o fio não aparece. */
export function conferirFio(f: any, escritos: Escrito[]): Fio | undefined {
  const texto = String(f?.texto ?? '').trim();
  if (!texto || escritos.length < MIN_FIO) return undefined;
  const citacoes = (Array.isArray(f?.citacoes) ? f.citacoes : []).map((c: any) => ({ data: String(c?.data ?? ''), trecho: String(c?.trecho ?? '').trim().replace(/^["“”']+|["“”']+$/g, '') }))
    .filter((c: Fio['citacoes'][number]) => plano(c.trecho) && escritos.some((e) => e.date === c.data && ` ${plano(e.texto)} `.includes(` ${plano(c.trecho)} `))).slice(0, 3);
  return citacoes.length ? { texto, citacoes } : undefined;
}

export async function dadosEscritos(from: DateKey, dias: MindDay[]) {
  const to = addDays(from, 6), ini = addDays(to, 1 - SEMANAS_NUVEM * 7);
  const [rituais, tarefas] = await Promise.all([byDateRange('ritual', ini, to), all('task')]);
  const mes = escritosDe(rituais, dias.filter((d) => d.date >= ini && d.date <= to));
  return { semana: mes.filter((e) => e.date >= from), dias: manhaENoite(from, rituais, tarefas, dias), nuvem: nuvem(mes) };
}
