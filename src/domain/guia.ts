// Primeiro uso (pedido dela em 29/12/2026): o tour do Hoje, uma vez só, e a dica da primeira visita a cada área.
// Só entra o que a pessoa tem na tela: parada sem elemento visível é pulada.
import type { Kind, ModuleId, Settings } from '../db/types';

export interface Parada { id: string; /** Seletores, em ordem: vale o primeiro visível. */ alvo: string[]; titulo: string; texto: string }
const PARADAS: (Parada & { quando?: (c: Contexto) => boolean })[] = [
  { id: 'semana', alvo: ['.daystrip .weekstrip'], titulo: 'Sua semana', texto: 'Toque em um dia para ver o que está planejado ou completar o que ficou para trás.' },
  { id: 'ia', alvo: ['[data-testid="ia-hoje"]'], titulo: 'Fale com Rittu', texto: 'Pergunte ou conte o que fez, com as suas palavras.', quando: (c) => !c.semIA },
  { id: 'numeros', alvo: ['[data-testid="today-stats"]'], titulo: 'O dia em números', texto: 'Os cards se atualizam conforme você registra. Toque em um para abrir a área.' },
  { id: 'registrar', alvo: ['.bottombar [data-testid="fab"]', '[data-testid="fab"]', '[data-testid="lt-registrar"]'], titulo: 'Tudo entra por aqui', texto: 'Aconteceu, toque em Registrar e escolha o que quer anotar.' },
  { id: 'menu', alvo: ['.topbar .menu-btn', '.lateral'], titulo: 'O resto fica no menu', texto: 'Todas as suas áreas, os indicadores, o perfil e os ajustes.' },
  { id: 'configurar', alvo: ['[data-testid="selo-areas"]'], titulo: 'Deixe do seu jeito', texto: 'Falta contar um pouco sobre as áreas que escolheu. É uma tela curta por vez.', quando: (c) => c.pendentes > 0 }
];
export interface Contexto { semIA: boolean; pendentes: number }
export const paradasPara = (c: Contexto): Parada[] => PARADAS.filter((p) => !p.quando || p.quando(c));

export interface Dica { titulo: string; texto: string; alvo: string; /** Com um registro destes, a pessoa já pegou o jeito e a dica sai. */ feito: Kind[] }
export const DICAS: Record<ModuleId, Dica> = {
  treino: { titulo: 'Comece pelo primeiro treino', texto: 'Treinou hoje? Toque em Registrar. Quem usa relógio pode ligar em Ajustes, Integrações, e os treinos entram sozinhos.', alvo: '[data-guia="treino"]', feito: ['workout'] },
  dieta: { titulo: 'Comece pela próxima refeição', texto: 'Abra a refeição e escolha os alimentos. As calorias e os macros do dia se somam sozinhos.', alvo: '.meal-card:not(.logged)', feito: ['meal'] },
  pele: { titulo: 'Comece pelos seus produtos', texto: 'Na aba Produtos, cadastre o que você já tem em casa. A rotina é montada com eles.', alvo: '[data-guia="/cuidados/produtos"]', feito: ['product'] },
  mente: { titulo: 'Comece pelo check-in', texto: 'Leva menos de um minuto: como acordou, de manhã, e como foi o dia, à noite.', alvo: '[data-guia="checkin"]', feito: ['mood'] },
  habitos: { titulo: 'Um toque por dia', texto: 'Escolha algo para acompanhar. Depois, é só marcar aqui ou no Hoje.', alvo: '[data-testid="rk-ideias"], [data-testid="rk-novo"]', feito: ['tracker', 'habit'] },
  tarefas: { titulo: 'Anote a primeira tarefa', texto: 'Toque no + e escolha um dia. Quando ele chegar, a tarefa aparece no Hoje.', alvo: '[aria-label="Nova tarefa"]', feito: ['task'] },
  pauta: { titulo: 'Cinco notícias por dia', texto: 'Toque em uma para ler o resumo e por que importa para você. Temas e horário mudam no ícone do alto.', alvo: '[data-testid="pauta-ajustes"]', feito: [] },
  carreira: { titulo: 'Anote o que tem para entregar', texto: 'Escreva a tarefa e escolha o dia. Ela também aparece no Hoje.', alvo: '[data-testid="quick-add"]', feito: ['task'] },
  leitura: { titulo: 'Adicione o livro que está lendo', texto: 'Busque pelo título e toque em Estou lendo. Depois, é só registrar a página.', alvo: '[aria-label="Buscar livro"]', feito: ['book'] },
  ciclo: { titulo: 'Registre a última menstruação', texto: 'É a partir dela que o app acompanha o seu ciclo.', alvo: '[data-testid="period-new"]', feito: ['cycle'] }
};
/** Quem já usava o app antes do tour não tem `guia`: nada aparece sem ela pedir em Ajustes. */
export const mostraDica = (g: Settings['guia'], area: ModuleId, registros: number) => !!g && !g.dicas?.includes(area) && registros === 0;

/** Onde o balão cabe: abaixo do destaque, acima dele ou, com um destaque alto demais, no pé da tela. */
export function lugarDoBalao(alvo: { top: number; bottom: number; left: number; width: number }, balao: { w: number; h: number }, tela: { w: number; h: number }) {
  const folga = 14, borda = 16;
  const left = Math.max(borda, Math.min(alvo.left + alvo.width / 2 - balao.w / 2, tela.w - balao.w - borda));
  if (tela.h - alvo.bottom >= balao.h + folga + borda) return { left, top: alvo.bottom + folga };
  if (alvo.top >= balao.h + folga + borda) return { left, top: alvo.top - folga - balao.h };
  return { left, top: Math.max(borda, tela.h - balao.h - borda) };
}
