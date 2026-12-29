// Módulos: cada pessoa escolhe o que acompanha. Sem escolha gravada, tudo fica ligado (como sempre foi).
// Desligar esconde a área no app inteiro (menu, barra, Hoje, lembretes, IA), mas nunca apaga o que já foi registrado.
import { areasDoPlano, type Plano } from './planos';
import type { Acompanhamento, AreaAcomp, ModuleId, Settings } from '../db/types';

export interface ModuloInfo { id: ModuleId; nome: string; curto: string; oque: string; rota: string; rotas: string[] }
export const MODULOS: ModuloInfo[] = [
  { id: 'treino', nome: 'Treino', curto: 'Treino', oque: 'Semana, cargas e treinos do relógio', rota: '/treino', rotas: ['/treino', '/plano/training'] },
  { id: 'dieta', nome: 'Dieta', curto: 'Dieta', oque: 'Refeições, água e macros', rota: '/alimentacao', rotas: ['/alimentacao', '/plano/food'] },
  { id: 'pele', nome: 'Cuidados', curto: 'Cuidados', oque: 'Pele, cabelo e produtos', rota: '/cuidados', rotas: ['/cuidados', '/pele', '/revisao', '/plano/skin'] },
  { id: 'mente', nome: 'Mente', curto: 'Mente', oque: 'Humor, sono, remédios e o Rittu do dia', rota: '/mente', rotas: ['/mente', '/ritual', '/diario'] },
  { id: 'habitos', nome: 'Hábitos e metas', curto: 'Hábitos', oque: 'Para rastrear o que você quiser', rota: '/habitos', rotas: ['/habitos', '/rastreadores'] },
  { id: 'tarefas', nome: 'Tarefas', curto: 'Tarefas', oque: 'O que fazer e quando', rota: '/listas', rotas: ['/listas', '/notas'] },
  { id: 'pauta', nome: 'Pauta', curto: 'Pauta', oque: '5 notícias por dia, dos seus temas', rota: '/pauta', rotas: ['/pauta'] },
  { id: 'carreira', nome: 'Carreira', curto: 'Carreira', oque: 'Trabalho e desenvolvimento', rota: '/carreira', rotas: ['/carreira', '/marca', '/captura'] },
  { id: 'leitura', nome: 'Leitura', curto: 'Leitura', oque: 'Estante e meta do ano', rota: '/leitura', rotas: ['/leitura'] },
  { id: 'ciclo', nome: 'Ciclo menstrual', curto: 'Ciclo', oque: 'Fases e sintomas', rota: '/ciclo', rotas: ['/ciclo'] }
];
export const TODOS: ModuleId[] = MODULOS.map((m) => m.id);
export const moduloInfo = (id: ModuleId) => MODULOS.find((m) => m.id === id)!;

type S = (Pick<Settings, 'modules' | 'bar'> & Partial<Pick<Settings, 'profile' | 'tratamento'>>) | undefined | null;
/** Ciclo menstrual só aparece para mulheres (pedido dela em 28/12/2026): vale o sexo do Perfil; sem ele, o tratamento no feminino ou o ciclo já acompanhado. */
export const temCiclo = (s: S) => (s?.profile?.sex ? s.profile.sex === 'F' : s?.tratamento === 'f' || !!s?.profile?.cycle?.tracks);
/** As áreas que fazem sentido oferecer a esta pessoa. */
export const modulosPara = (s: S) => MODULOS.filter((m) => m.id !== 'ciclo' || temCiclo(s));
/** O que a pessoa ligou, sem olhar o plano. É isto que se grava. */
export const ligadosPor = (s: S): ModuleId[] => (Array.isArray(s?.modules) ? s!.modules.filter((m) => TODOS.includes(m)) : TODOS);
/** Plano e áreas do grátis, vindos do banco (src/sync/recursos.ts). */
let limite: { plano?: Plano; areas?: ModuleId[] } = {};
export const definirLimite = (plano?: Plano, areas?: ModuleId[]) => { limite = { plano, areas }; };
/** O que aparece no app: o que ela ligou e o plano permite. */
export function modulosDe(s: S): Set<ModuleId> {
  const on = new Set(areasDoPlano(ligadosPor(s), limite.plano, limite.areas));
  if (!temCiclo(s)) on.delete('ciclo');
  return on;
}

/** Módulo dono da rota, quando há um. Serve para um link ou notificação antiga não abrir uma área desligada. */
export function moduloDaRota(path: string): ModuleId | undefined {
  return MODULOS.find((m) => m.rotas.some((r) => path === r || path.startsWith(`${r}/`)))?.id;
}

export const MAX_BARRA = 3;
/** Atalhos da barra de baixo: os que a pessoa escolheu; senão, os primeiros módulos ligados. O Ciclo não entra sozinho. */
export function barraDe(s: S): ModuleId[] {
  const on = modulosDe(s);
  const escolhidos = (s?.bar ?? []).filter((m) => on.has(m)).slice(0, MAX_BARRA);
  if (escolhidos.length) return escolhidos;
  return TODOS.filter((m) => on.has(m) && m !== 'ciclo').slice(0, MAX_BARRA);
}

/** Liga ou desliga um módulo, mantendo a ordem do catálogo e limpando a barra de atalhos. */
export function alternar(s: S, id: ModuleId): Pick<Settings, 'modules' | 'bar'> {
  const on = new Set(ligadosPor(s));
  if (on.has(id)) on.delete(id); else on.add(id);
  const modules = TODOS.filter((m) => on.has(m));
  return { modules, bar: s?.bar?.filter((m) => on.has(m)) };
}

/** Sem treino, dieta nem cuidados, o Hoje é de quem só quer rastrear: os hábitos sobem para lá. */
export const habitosNoHoje = (on: Set<ModuleId>) => on.has('habitos') && !on.has('treino') && !on.has('dieta') && !on.has('pele');

/* ---------- Quem define o plano ---------- */
export const ACOMP: Record<AreaAcomp, { titulo: string; pro: string; proCurto: string; ia: string; iaSub: string; livreSub: string; rota: string; colar: string }> = {
  treino: { titulo: 'Treino', pro: 'Tenho treinador ou assessoria', proCurto: 'Com treinador', ia: 'Quero que o app monte', iaSub: 'A treinadora do Rittu cria a semana com você', livreSub: 'Sem plano, só o que você fez', rota: '/treino/plano', colar: 'Ex.: Segunda: agachamento 4x6, supino 4x8. Terça: corrida leve de 40 min…' },
  dieta: { titulo: 'Dieta', pro: 'Tenho nutricionista', proCurto: 'Com nutricionista', ia: 'Quero que o app monte', iaSub: 'A nutricionista do Rittu cria o plano com você', livreSub: 'Sem plano, só o que você comeu', rota: '/alimentacao/plano', colar: 'Ex.: Café da manhã: 2 ovos, 1 fatia de pão integral. Almoço: 120 g de frango…' },
  pele: { titulo: 'Cuidados', pro: 'Tenho dermatologista', proCurto: 'Com dermatologista', ia: 'Quero que o app monte', iaSub: 'A dermatologista do Rittu cria a rotina com seus produtos', livreSub: 'Sem plano, só o que você usou', rota: '/cuidados/rotina', colar: 'Ex.: Manhã: limpeza, vitamina C, protetor. Noite: limpeza, adapaleno em dias alternados…' }
};
export const AREAS_ACOMP: AreaAcomp[] = ['treino', 'dieta', 'pele'];
export const AREA_DO_DOMINIO = { training: 'treino', food: 'dieta', skin: 'pele' } as const;

/** O que a pessoa escolheu; sem escolha, o que o perfil já dizia (tenho nutricionista, treinador, dermatologista). */
export function acompDe(s: Pick<Settings, 'acomp' | 'profile'> | undefined | null, area: AreaAcomp): Acompanhamento | undefined {
  const dito = s?.acomp?.[area];
  if (dito) return dito;
  const p = s?.profile;
  const pros = p?.health?.professionals ?? [];
  const tem = area === 'treino' ? p?.training?.followsCoach || pros.includes('Treinador ou assessoria')
    : area === 'dieta' ? p?.diet?.followsNutritionist || pros.includes('Nutricionista')
    : p?.skin?.followsDerm || pros.includes('Dermatologista');
  return tem ? { modo: 'pro' } : undefined;
}

/** Grava a escolha e mantém as respostas do perfil de acordo, porque a IA lê os dois. */
export function comAcomp(s: Pick<Settings, 'acomp' | 'profile'>, area: AreaAcomp, a: Acompanhamento): Pick<Settings, 'acomp' | 'profile'> {
  const pro = a.modo === 'pro';
  const p = { ...(s.profile ?? {}) };
  if (area === 'treino') p.training = { ...(p.training ?? {}), followsCoach: pro };
  if (area === 'dieta') p.diet = { ...(p.diet ?? { restrictions: [] }), followsNutritionist: pro };
  if (area === 'pele') p.skin = { ...(p.skin ?? { concerns: [] }), followsDerm: pro };
  const nome = area === 'treino' ? 'Treinador ou assessoria' : area === 'dieta' ? 'Nutricionista' : 'Dermatologista';
  const h = p.health ?? { professionals: [], meds: [] };
  const lista = h.professionals.filter((x) => x !== nome);
  p.health = { ...h, professionals: pro ? [...lista, nome] : lista };
  return { acomp: { ...(s.acomp ?? {}), [area]: a }, profile: p };
}

/** Até onde o texto do plano vai para a IA. */
export const MAX_TEXTO = 20000;
/** Vai para a IA quando o plano é de um profissional: ela passa para o app, não reescreve. */
export function planoDoProfissional(s: Pick<Settings, 'acomp' | 'profile'> | undefined, dominio: 'training' | 'food' | 'skin') {
  const a = acompDe(s, AREA_DO_DOMINIO[dominio]);
  if (a?.modo !== 'pro' || !a.plano?.trim()) return undefined;
  return {
    texto: a.plano.trim().slice(0, MAX_TEXTO),
    como_usar: 'Este é o plano definido pelo profissional que acompanha a pessoa. Ao montar, passe-o fielmente para o formato do app: mesmos dias, itens, quantidades, séries e cargas, sem acrescentar, trocar nem "melhorar". Pergunte só o que estiver ambíguo no texto. Se algo parecer divergente do perfil, avise em uma frase para a pessoa levar ao profissional, sem mudar por conta própria.'
  };
}
