// Contas da tela de admin (só para quem administra). Puro: recebe o que public.admin_painel() devolve (supabase/sql/admin.sql).
// Aqui não chega conversa, registro nem o que a IA sabe de alguém: só cadastro, plano, características e telas abertas.
import { addDays, type DateKey } from '../lib/dates';
import { nomeDoPlano, type Plano } from './planos';

export interface AssinaturaAdmin { ref: string; status: string; plano: Plano | null; ciclo: 'mensal' | 'anual'; centavos: number; criada_em: string; renova_em: string | null; cancela_no_fim: boolean; cancelada_em: string | null; encerrada_em: string | null; fatura_centavos: number | null; tentativas: number | null; proxima_tentativa: string | null; teste: boolean }
export interface Marco { marco: string; detalhe: string; em: string }
export interface Pessoa {
  id: string; email: string; nome?: string | null; criada: string; visto?: string | null; plano: Plano; convite_ate?: string | null; plano_ate?: string | null; cliente?: string | null;
  entrou: boolean; semIA: boolean; avisos: boolean; novidades: boolean; ia_mes: number; ia_teto?: number | null; erros: number;
  assinatura?: AssinaturaAdmin | null; assinaturas: number; emails: { tipo: string; estado: string; em: string }[];
  /** Só com a medição ligada. */ sexo?: 'F' | 'M' | null; nascimento?: number | null; uf?: string | null; uso?: [DateKey, string, number][]; marcos?: Marco[];
}
export interface Modelo { tipo: string; nome: string; quando: string; assunto: string; corpo: string; novidade: boolean; aprovado_em?: string | null }
export interface EmailFila { id: number; para: string; tipo: string; estado: 'pendente' | 'enviando' | 'enviado' | 'falhou' | 'dispensado'; erro?: string | null; assunto: string; corpo?: string | null; criado_em: string; mudou_em: string }
export interface Painel {
  agora: string; hoje: DateKey; medicao: boolean; aberto: boolean; venda: boolean; pessoas: Pessoa[];
  erros: { origem: string; texto: string; vezes: number; pessoas: number; ultimo: string }[]; saude: { ok: boolean; agendador: boolean; funcoes: boolean; backup: boolean; app: boolean };
  ia: { modelo: string; n: number; entrada: number; saida: number }[]; convites: number; fila: number; cupons: number; modelos: Modelo[]; emails: EmailFila[];
}

export const AREA_NOME: Record<string, string> = { hoje: 'Hoje', treino: 'Treino', dieta: 'Dieta', cuidado: 'Saúde e cuidados', habitos: 'Hábitos', tarefas: 'Tarefas', pauta: 'Pauta', carreira: 'Carreira', leitura: 'Leitura', indicadores: 'Indicadores', ia: 'Sua IA', constancia: 'Constância', loja: 'Loja', planos: 'Planos', integracoes: 'Integrações', ajustes: 'Ajustes', perfil: 'Perfil', outras: 'Outras telas' };
/** Telas de passagem: não dizem o que a pessoa veio fazer. */
const PASSAGEM = ['hoje', 'ajustes', 'perfil', 'outras', 'planos', 'integracoes'];
const PASSO_NOME: Record<string, string> = { voce: 'Primeira tela', modulos: 'Escolha das áreas', quando: 'Configurar agora ou depois', corpo: 'Corpo e objetivo', treino: 'Treino', dieta: 'Dieta', cuidado: 'Saúde e cuidados', habitos: 'Hábitos', trabalho: 'Trabalho', leitura: 'Leitura', pauta: 'Pauta', cores: 'Cores', conexoes: 'Integrações', pronto: 'Tela final' };
export const MOTIVOS: [string, string][] = [['preco', 'O preço'], ['pouco_uso', 'Usei pouco'], ['faltou', 'Faltou algo que eu queria'], ['dificil', 'Achei difícil de usar'], ['erro', 'Tive problema no app'], ['outro_app', 'Vou usar outro app'], ['pausa', 'É só uma pausa']];
const NOME_MARCO: Record<string, string> = { entrada: 'Chegou à etapa', entrada_fim: 'Concluiu a entrada', viu_planos: 'Abriu Planos', assinar: 'Foi para o pagamento', cancelou: 'Cancelou a assinatura', motivo: 'Motivo da saída', erro: 'Erro em' };
export function textoDoMarco(m: Marco): string {
  const d = m.marco === 'entrada' ? PASSO_NOME[m.detalhe] : m.marco === 'motivo' ? MOTIVOS.find(([k]) => k === m.detalhe)?.[1] : m.marco === 'erro' ? AREA_NOME[m.detalhe] : m.marco === 'assinar' ? nomeDoPlano(m.detalhe as Plano) : '';
  return `${NOME_MARCO[m.marco] ?? m.marco}${d ? `: ${d}` : ''}`;
}

export type Situacao = 'entrada' | 'teste' | 'gratis' | 'pagante' | 'atraso' | 'cancelando' | 'saiu';
export const SITUACAO: Record<Situacao, string> = { entrada: 'Não concluiu a entrada', teste: 'Em teste', gratis: 'Começo', pagante: 'Assinante', atraso: 'Pagamento pendente', cancelando: 'Cancelou, ainda ativo', saiu: 'Encerrou o plano' };
export function situacao(p: Pessoa): Situacao {
  const s = p.assinatura;
  if (s?.status === 'past_due' || s?.status === 'unpaid') return 'atraso';
  if (s && ['active', 'trialing'].includes(s.status)) return s.cancela_no_fim ? 'cancelando' : 'pagante';
  if (s?.status === 'canceled') return 'saiu';
  if (!p.entrou) return 'entrada';
  return p.plano === 'convite' ? 'teste' : 'gratis';
}
const DIA = 86_400_000;
export const diasDesde = (iso: string | null | undefined, agora: string) => (iso ? Math.floor((Date.parse(agora) - Date.parse(iso)) / DIA) : undefined);
export const diasAte = (iso: string | null | undefined, agora: string) => (iso ? Math.ceil((Date.parse(iso) - Date.parse(agora)) / DIA) : undefined);
/** Dias do calendário com o app aberto, de `de` a `ate`, inclusive. */
export const diasAtivos = (p: Pessoa, de: DateKey, ate: DateKey) => new Set((p.uso ?? []).filter(([d]) => d >= de && d <= ate).map(([d]) => d)).size;

/** Receita por mês das assinaturas ativas, pelo preço de tabela: o anual entra dividido por 12 e o desconto do convite não é abatido. */
export const receitaMensal = (ps: Pessoa[]) => Math.round(ps.filter((p) => ['pagante', 'cancelando'].includes(situacao(p))).reduce((t, p) => t + p.assinatura!.centavos / (p.assinatura!.ciclo === 'anual' ? 12 : 1), 0));

export interface Sinal { texto: string; peso: 1 | 2 | 3 }
/** O que sugere que a pessoa pode sair. Regra simples e explicada, não previsão. */
export function sinais(p: Pessoa, b: Pick<Painel, 'agora' | 'hoje' | 'medicao'>): Sinal[] {
  const s = situacao(p), out: Sinal[] = [];
  if (s === 'saiu') return out;
  if (s === 'cancelando') out.push({ texto: 'Cancelou, e o plano ainda está valendo', peso: 3 });
  if (s === 'atraso') out.push({ texto: 'Pagamento recusado', peso: 3 });
  const parada = diasDesde(p.visto, b.agora);
  if (parada !== undefined && parada >= 7) out.push({ texto: `Sem abrir o app há ${parada} dias`, peso: parada >= 14 ? 3 : 2 });
  if (s === 'entrada' && (diasDesde(p.criada, b.agora) ?? 0) >= 1) out.push({ texto: 'Criou a conta e não concluiu a entrada', peso: 2 });
  if (s === 'teste') { const f = diasAte(p.convite_ate, b.agora); if (f !== undefined && f <= 3) out.push({ texto: f <= 1 ? 'Teste acaba em até 1 dia' : `Teste acaba em ${f} dias`, peso: 1 }); }
  if (b.medicao) {
    const antes = diasAtivos(p, addDays(b.hoje, -27), addDays(b.hoje, -14)), agora = diasAtivos(p, addDays(b.hoje, -13), b.hoje);
    if (antes >= 4 && agora * 2 <= antes) out.push({ texto: `Uso caiu de ${antes} para ${agora} dias em duas semanas`, peso: 2 });
  }
  if (p.erros >= 3) out.push({ texto: `${p.erros} erros em 30 dias`, peso: 1 });
  return out;
}
export const risco = (p: Pessoa, b: Pick<Painel, 'agora' | 'hoje' | 'medicao'>) => { const t = sinais(p, b).reduce((x, s) => x + s.peso, 0); return t >= 3 ? 'alto' : t === 2 ? 'medio' : undefined; };

export const ordenar = (m: Map<string, number>): [string, number][] => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
/** Quantas pessoas abriram cada área no período. Conta gente, não toques: quem abre dez vezes não pesa por dez. */
export function areasPorGente(ps: Pessoa[], de: DateKey, ate: DateKey): [string, number][] {
  const m = new Map<string, number>();
  for (const p of ps) for (const a of new Set((p.uso ?? []).filter(([d, x]) => d >= de && d <= ate && !PASSAGEM.includes(x)).map(([, x]) => x))) m.set(a, (m.get(a) ?? 0) + 1);
  return ordenar(m);
}
export function faixaDeIdade(nascimento: number | null | undefined, hoje: DateKey): string {
  const i = nascimento ? Number(hoje.slice(0, 4)) - nascimento : undefined;
  return i === undefined || i < 0 || i > 110 ? 'Não informou' : i < 18 ? 'Menos de 18' : i < 25 ? '18 a 24' : i < 35 ? '25 a 34' : i < 45 ? '35 a 44' : i < 55 ? '45 a 54' : '55 ou mais';
}
export const nomeDoSexo = (s?: string | null) => (s === 'F' ? 'Mulheres' : s === 'M' ? 'Homens' : 'Não informou');
export function contar(ps: Pessoa[], f: (p: Pessoa) => string): [string, number][] { const m = new Map<string, number>(); for (const p of ps) m.set(f(p), (m.get(f(p)) ?? 0) + 1); return ordenar(m); }

/** Com menos do que isto em um dos lados, comparar grupos engana mais do que ajuda. */
export const MINIMO = 5;
/** Quem cancelou, ou viu o teste acabar e não assinou. */
export const saida = (p: Pessoa, agora: string): string | undefined => {
  const s = situacao(p);
  if (s === 'cancelando' || s === 'saiu') return p.assinatura!.cancelada_em ?? p.assinatura!.encerrada_em ?? undefined;
  return s === 'gratis' && p.convite_ate && p.convite_ate < agora ? p.convite_ate : undefined;
};
const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
export interface Comparacao { nome: string; saiu: number; ficou: number; formato: 'numero' | 'porcento' }
/** Quem saiu ao lado de quem assinou e ficou, sempre na mesma janela: a primeira semana de cada pessoa. Só entra quem já teve uma semana medida. */
export function comparar(ps: Pessoa[], b: Pick<Painel, 'agora' | 'hoje'>): { saiu: number; ficou: number; linhas: Comparacao[] } {
  const inicio = (p: Pessoa) => dataLocal(p.criada);
  const medidas = ps.filter((p) => p.uso?.length && addDays(inicio(p), 7) <= b.hoje && p.uso[0][0] <= addDays(inicio(p), 1));
  const foi = medidas.filter((p) => saida(p, b.agora)), ficou = medidas.filter((p) => situacao(p) === 'pagante');
  const semana = (p: Pessoa): [DateKey, DateKey] => [inicio(p), addDays(inicio(p), 6)];
  const linha = (nome: string, f: (p: Pessoa) => number, formato: Comparacao['formato'] = 'numero'): Comparacao => ({ nome, saiu: media(foi.map(f)), ficou: media(ficou.map(f)), formato });
  return { saiu: foi.length, ficou: ficou.length, linhas: [
    linha('Dias com o app aberto na 1ª semana', (p) => diasAtivos(p, ...semana(p))),
    linha('Áreas usadas na 1ª semana', (p) => areasPorGente([p], ...semana(p)).length),
    linha('Concluíram a entrada', (p) => (p.entrou ? 100 : 0), 'porcento'),
    linha('Ligaram os avisos no celular', (p) => (p.avisos ? 100 : 0), 'porcento'),
    linha('Erros nos últimos 30 dias', (p) => p.erros)
  ] };
}
/** O dia no relógio de Brasília, onde o banco conta os dias de uso. */
export const dataLocal = (iso: string): DateKey => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) as DateKey;
/** O que as pessoas abriram nos 7 dias antes de sair. */
export function antesDeSair(ps: Pessoa[], agora: string): [string, number][] {
  const m = new Map<string, number>();
  for (const p of ps) { const s = saida(p, agora); if (!s) continue; const d = dataLocal(s); for (const [a, n] of areasPorGente([p], addDays(d, -7), d)) m.set(a, (m.get(a) ?? 0) + n); }
  return ordenar(m);
}
export const motivos = (ps: Pessoa[]) => contar(ps.filter((p) => p.marcos?.some((m) => m.marco === 'motivo')), (p) => MOTIVOS.find(([k]) => k === p.marcos!.find((m) => m.marco === 'motivo')!.detalhe)?.[1] ?? 'Outro');
/** Última etapa de quem criou a conta e não concluiu a entrada. */
export const ondeParou = (ps: Pessoa[]) => contar(ps.filter((p) => !p.entrou && p.marcos?.some((m) => m.marco === 'entrada')), (p) => PASSO_NOME[p.marcos!.find((m) => m.marco === 'entrada')!.detalhe] ?? 'Outra etapa');
export const porDia = (ps: Pessoa[], hoje: DateKey, n = 28): [DateKey, number][] => Array.from({ length: n }, (_, i) => { const d = addDays(hoje, i - n + 1); return [d, ps.filter((p) => p.uso?.some(([x]) => x === d)).length]; });
