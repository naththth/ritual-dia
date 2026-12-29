// Entrada de uma pessoa nova: o que perguntar antes do Hoje, de acordo com as áreas que ela escolheu.
// Só o essencial para cada área já abrir funcionando; o detalhe continua no Perfil e nos ajustes de cada uma.
import type { Acompanhamento, AreaAcomp, ModuleId, PaletaId, PautaCapa, PautaLente, Profile, Settings, Tema } from '../db/types';

export type PassoId = 'voce' | 'modulos' | 'quando' | 'corpo' | 'treino' | 'dieta' | 'pele' | 'ciclo' | 'sono' | 'habitos' | 'trabalho' | 'leitura' | 'pauta' | 'cores' | 'conexoes' | 'pronto';

export interface Respostas {
  aceite?: boolean; nome: string; trat: NonNullable<Settings['tratamento']>; place?: Settings['place'];
  mods: ModuleId[]; ac: Partial<Record<AreaAcomp, Acompanhamento['modo']>>; perfil: Profile;
  /** O plano que a pessoa já tem, trazido na própria entrada. */ planos: Partial<Record<AreaAcomp, Pick<Acompanhamento, 'app' | 'appNome' | 'plano'>>>;
  cicloInicio?: string; cicloDias?: number;
  acordar?: string; horas: number;
  habitos: string[]; trabalho: string; livros?: number;
  temas: string[]; temaLivre: string; contexto: string; hora: string;
  pal: PaletaId; tema: Tema;
  /** Áreas agora ou depois. Só "agora" abre as telas de cada área. */ quando?: 'agora';
}
export const RESPOSTAS_INICIAIS: Respostas = { nome: '', trat: 'n', mods: [], ac: {}, perfil: {}, planos: {}, horas: 8, habitos: [], trabalho: '', temas: [], temaLivre: '', contexto: '', hora: '06:30', pal: 'terra', tema: 'claro' };

/** Versão da política em public/privacidade.html. Mudou o que é guardado ou quem recebe: muda aqui também. */
export const POLITICA = '2026-12-29.2';
/** Precisa aceitar (de novo): política mudou, autorização retirada ou conta antiga que nunca aceitou. */
export const faltaAceite = (c: { v: string; revogado?: number } | undefined, comConta: boolean) => (c ? !!c.revogado || c.v < POLITICA : comConta);

/** Telas desta pessoa, na ordem. Integrações só com conta, porque a chave fica no servidor. */
export function passosDe(mods: ModuleId[], comConta: boolean, quando?: 'agora'): PassoId[] {
  const areas = telasDasAreas(mods);
  // Antes de escolher, só o básico: voce, modulos e a pergunta. Quem deixa para depois vai dali direto para o Hoje.
  if (areas.length && !quando) return ['voce', 'modulos', 'quando'];
  return ['voce', 'modulos', ...(areas.length ? ['quando' as const] : []), ...areas, 'cores', ...(comConta ? ['conexoes' as const] : []), 'pronto'];
}
/** As telas de pergunta das áreas escolhidas, na ordem. São as que podem ficar para depois. */
export function telasDasAreas(mods: ModuleId[]): PassoId[] {
  const on = new Set(mods);
  const p: PassoId[] = [];
  if (on.has('treino') || on.has('dieta')) p.push('corpo');
  if (on.has('treino')) p.push('treino');
  if (on.has('dieta')) p.push('dieta');
  if (on.has('pele')) p.push('pele');
  if (on.has('ciclo')) p.push('ciclo');
  if (on.has('mente') || on.has('treino')) p.push('sono');
  if (on.has('habitos')) p.push('habitos');
  if (on.has('carreira')) p.push('trabalho');
  if (on.has('leitura')) p.push('leitura');
  if (on.has('pauta')) p.push('pauta');
  return p;
}
/** O que ainda falta configurar: ficou para depois, a área segue ligada e a pessoa não preencheu por outro caminho. */
export const areasPendentes = (adiadas: string[] | undefined, mods: ModuleId[], preenchidas: string[]) =>
  adiadas?.length ? telasDasAreas(mods).filter((x) => adiadas.includes(x) && !preenchidas.includes(x)) : [];
/** Rascunho de antes de a pergunta existir, já no meio das áreas: segue de onde parou. */
export const quandoDoRascunho = (r: Respostas, passo: PassoId) => r.quando ?? (['voce', 'modulos', 'quando'].includes(passo) ? undefined : 'agora' as const);

/** Áreas a que as perguntas de uma tela servem, entre as que ela escolheu. Vazio = vale para o app todo. */
const AREAS_DO_PASSO: Partial<Record<PassoId, ModuleId[]>> = {
  corpo: ['treino', 'dieta'], treino: ['treino'], dieta: ['dieta'], pele: ['pele'], ciclo: ['ciclo'], sono: ['treino', 'mente'],
  habitos: ['habitos'], trabalho: ['carreira'], leitura: ['leitura'], pauta: ['pauta']
};
export const areasDoPasso = (p: PassoId, mods: ModuleId[]) => (AREAS_DO_PASSO[p] ?? []).filter((m) => mods.includes(m));

/** Temas de notícia para escolher com um toque. Viram as lentes da Pauta. */
export const TEMAS: { id: string; nome: string; capa: PautaCapa }[] = [
  { id: 'ia', nome: 'Tecnologia e IA', capa: 'carreira' },
  { id: 'negocios', nome: 'Negócios e mercado', capa: 'mercado' },
  { id: 'marketing', nome: 'Marketing e vendas', capa: 'carreira' },
  { id: 'economia', nome: 'Economia e dinheiro', capa: 'dinheiro' },
  { id: 'mundo', nome: 'Brasil e mundo', capa: 'mundo' },
  { id: 'saude', nome: 'Saúde e bem-estar', capa: 'saude' },
  { id: 'esporte', nome: 'Esporte e treino', capa: 'saude' },
  { id: 'ciencia', nome: 'Ciência', capa: 'vida' },
  { id: 'cultura', nome: 'Cultura e livros', capa: 'vida' },
  { id: 'beleza', nome: 'Moda e beleza', capa: 'vida' }
];
export function lentesDe(temas: string[], livre: string): PautaLente[] {
  const escolhidos = TEMAS.filter((t) => temas.includes(t.id)).map((t): PautaLente => ({ id: t.id, nome: t.nome, nivel: 'sempre', capa: t.capa }));
  const outros = livre.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 5).map((nome, i): PautaLente => ({ id: `meu${i + 1}`, nome, nivel: 'sempre', capa: 'vida' }));
  return [...escolhidos, ...outros];
}

/** Há resposta nesta tela? Usado quando a pessoa para no meio dela. */
export function respondida(p: PassoId, r: Respostas): boolean {
  const { heightCm, weightKg, birthYear, goal, activity, training, diet, skin, cycle } = r.perfil;
  switch (p) {
    case 'corpo': return !!(heightCm || weightKg || birthYear || goal || activity);
    case 'treino': return !!(training || r.ac.treino); case 'dieta': return !!(diet || r.ac.dieta); case 'pele': return !!(skin || r.ac.pele);
    case 'ciclo': return !!(r.cicloInicio || cycle); case 'sono': return !!r.acordar; case 'habitos': return r.habitos.length > 0;
    case 'trabalho': return !!r.trabalho.trim(); case 'leitura': return !!r.livros; case 'pauta': return lentesDe(r.temas, r.temaLivre).length > 0;
    default: return false;
  }
}

/** Junta ao perfil o que ela respondeu nas telas `passos`, sem apagar o que já existia nem gravar campo vazio. */
export function juntarPerfil(antes: Profile | undefined, r: Respostas, passos: PassoId[] = telasDasAreas(r.mods)): Profile {
  const on = new Set(passos), n = r.perfil, a = antes ?? {};
  const limpo = <T extends object>(o: T | undefined): Partial<T> => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined && v !== '')) as Partial<T>;
  const out: Profile = { ...a, ...(n.sex ? { sex: n.sex } : {}) };
  if (on.has('corpo')) { const { diet, training, skin, cycle, ...corpo } = n; void diet; void training; void skin; void cycle; Object.assign(out, limpo(corpo)); }
  if (on.has('treino') && n.training) out.training = { ...a.training, ...limpo(n.training) };
  if (on.has('dieta') && n.diet) out.diet = { restrictions: [], ...a.diet, ...limpo(n.diet) };
  if (on.has('pele') && n.skin) out.skin = { concerns: [], ...a.skin, ...limpo(n.skin) };
  if (on.has('ciclo')) out.cycle = { ...a.cycle, ...limpo(n.cycle), tracks: true };
  return out;
}

/** O que falta para as metas e os planos: o mínimo que a IA pede. */
export const corpoCompleto = (p?: Profile) => !!(p?.heightCm && p.weightKg && p.birthYear && p.sex && p.goal);
