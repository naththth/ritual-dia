// O jogo da constância: o que cada dia vale, a sequência, os troféus e a loja. Puro e sem imports:
// a função ritual-jogo usa uma cópia idêntica deste arquivo (conferida por teste).
export type ItemId = 'treino' | 'refeicoes' | 'agua' | 'macros' | 'pele_am' | 'pele_pm' | 'mente' | 'noite' | 'remedios' | 'habitos' | 'tarefas' | 'pauta' | 'leitura';
export interface Item { id: ItemId; nome: string; como: string; moedas: number; rota: string }
export const ITENS: Item[] = [
  { id: 'treino', nome: 'Treino do dia', como: 'O planejado, feito. Descanso previsto não conta contra', moedas: 20, rota: '/treino' },
  { id: 'refeicoes', nome: 'Refeições anotadas', como: 'Pelo menos duas no dia', moedas: 10, rota: '/alimentacao' },
  { id: 'agua', nome: 'Água na meta', como: 'Somar a sua meta do dia', moedas: 10, rota: '/alimentacao' },
  { id: 'macros', nome: 'Dieta na faixa', como: 'Calorias perto da meta e proteína batida', moedas: 15, rota: '/alimentacao' },
  { id: 'pele_am', nome: 'Cuidados da manhã', como: 'Marcar a rotina', moedas: 5, rota: '/cuidados' },
  { id: 'pele_pm', nome: 'Cuidados da noite', como: 'Marcar a rotina', moedas: 5, rota: '/cuidados' },
  { id: 'mente', nome: 'Check-in da manhã', como: 'Contar como acordou', moedas: 10, rota: '/mente' },
  { id: 'noite', nome: 'Check-in da noite', como: 'Fechar o dia', moedas: 10, rota: '/mente' },
  { id: 'remedios', nome: 'Remédios do dia', como: 'Marcar todas as tomadas', moedas: 10, rota: '/mente' },
  { id: 'habitos', nome: 'Hábitos', como: 'Marcar ao menos um', moedas: 10, rota: '/habitos' },
  { id: 'tarefas', nome: 'Tarefas do dia', como: 'Entregar todas as que você escolheu', moedas: 10, rota: '/listas' },
  { id: 'pauta', nome: 'Pauta', como: 'Ler ao menos uma notícia', moedas: 5, rota: '/pauta' },
  { id: 'leitura', nome: 'Leitura', como: 'Anotar as páginas do dia', moedas: 10, rota: '/leitura' }
];
const POR_ID = new Map(ITENS.map((i) => [i.id, i]));
export const BONUS_COMPLETO = 25, BONUS_SEMANA = 50, MINIMO_COMPLETO = 3, EM_RITMO = 0.6;
export const PRECO_PROTETOR = 200, MAX_PROTETORES = 2;
/** Meta comprovada com foto: só depois de 30 dias registrada, e no máximo 4 por ano. */
export const MOEDAS_META = 300, DIAS_DE_META = 30, METAS_POR_ANO = 4;
/** Prêmio (ritos, troca e dia de IA) é só de quem paga; a conta que administra entra para poder testar. */
export const PLANOS_COM_PREMIO = ['dona', 'completo', 'ia', 'ia_mais', 'ilimitado'];
export const temPremio = (plano?: string) => !!plano && PLANOS_COM_PREMIO.includes(plano);
/** O Rittu da manhã ou da noite só vale como check-in quando ela respondeu algo; passar as telas não conta. */
export const respondeu = (r: { a?: string; focus?: string[]; trained?: string }) => !!(r.a?.trim() || r.focus?.length || r.trained);

/** Marcar (feitos) mantém a sequência; moeda e troféu só saem do que tem comprovação (provas). */
export interface Dia { alvo: ItemId[]; feitos: ItemId[]; provas: ItemId[];
  /** O dia valeu com plano pago: só esses rendem ritos e selos que contam para prêmio. */ pago?: boolean }
/** Estes o próprio app comprova: o check-in é feito nele e ele sabe o que foi lido. */
export const PROVA_DO_APP: ItemId[] = ['mente', 'noite', 'pauta'];
export const PROVA_FOTO: Partial<Record<ItemId, string>> = {
  treino: 'Foto do treino ou da academia', refeicoes: 'Foto do prato', agua: 'Foto da garrafa ou do copo', macros: 'Foto do prato',
  pele_am: 'Foto da pele ou dos produtos', pele_pm: 'Foto da pele ou dos produtos', habitos: 'Foto do hábito feito', remedios: 'Foto da cartela ou do frasco', tarefas: 'Foto da entrega', leitura: 'Foto da página'
};
/** Dieta na faixa sai das refeições: a mesma foto do prato vale. */
export const provaDe = (i: ItemId): ItemId => (i === 'macros' ? 'refeicoes' : i);
/** O que a comprovação olha nos registros: fotos do dia e treino que veio do relógio ou de arquivo. */
export function comprovados(feitos: ItemId[], fotos: ItemId[], relogio: boolean, doApp: ItemId[] = PROVA_DO_APP): ItemId[] {
  return feitos.filter((i) => doApp.includes(i) || (i === 'treino' && relogio) || fotos.includes(provaDe(i)));
}
export interface Estado {
  inicio?: string; fechadoAte?: string;
  dias: Record<string, Dia>;
  protetores: number; protegidos: string[];
  compras: { item: string; custo: number; em: string }[];
  trofeus: Record<string, string>;
  diasLivres: number; livres: string[];
  /** Quando o jogo viu cada meta pela primeira vez, e quando ela foi comprovada. */
  vistas: Record<string, string>; pagas: Record<string, string>;
  /** Impressão de cada foto já aceita pelo servidor e o que ela comprovou: a mesma foto não vale duas vezes. */
  fotos?: Record<string, string>;
  /** O dia mais adiantado que o jogo já viu: trocar o fuso não reabre dias fechados. */
  visto?: string;
  /** Versão das regras já aplicada aos dias guardados. */
  regras?: number;
}
export const novoEstado = (): Estado => ({ dias: {}, protetores: 0, protegidos: [], compras: [], trofeus: {}, diasLivres: 0, livres: [], vistas: {}, pagas: {} });

export function somar(k: string, n: number): string {
  const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const validos = (ids: unknown): ItemId[] => (Array.isArray(ids) ? [...new Set(ids.filter((i): i is ItemId => POR_ID.has(i as ItemId)))] : []);
export const limparDia = (d: any): Dia => { const alvo = validos(d?.alvo); const feitos = validos(d?.feitos).filter((i) => alvo.includes(i)); return { alvo, feitos, provas: validos(d?.provas).filter((i) => feitos.includes(i)) }; };

export const emRitmo = (d?: Dia) => !!d && d.alvo.length > 0 && d.feitos.length / d.alvo.length >= EM_RITMO;
/** Para valer prêmio, o dia precisa ter pelo menos três itens: um só não sustenta sequência nem troféu. */
export const emRitmoComprovado = (d?: Dia) => !!d && d.alvo.length >= MINIMO_COMPLETO && d.provas.length / d.alvo.length >= EM_RITMO;
/** O que conta para a sequência que dá prêmio. */
export const valePremio = (d?: Dia) => !!d?.pago && emRitmoComprovado(d);
export const completo = (d?: Dia) => !!d && d.alvo.length >= MINIMO_COMPLETO && d.provas.length === d.alvo.length;
export const moedasDoDia = (d?: Dia) => (d ? d.provas.reduce((a, i) => a + (POR_ID.get(i)?.moedas ?? 0), 0) + (completo(d) ? BONUS_COMPLETO : 0) : 0);

/** Percorre os dias desde o começo. Hoje e ontem, ainda abertos, não quebram a sequência. */
export function sequencias(e: Estado, hoje: string, vale: (d?: Dia) => boolean = emRitmo) {
  let atual = 0, maior = 0, semanas = 0;
  const protegidos = new Set(e.protegidos), ontem = somar(hoje, -1);
  for (let k = e.inicio ?? hoje; k <= hoje; k = somar(k, 1)) {
    if (vale(e.dias[k])) { atual += 1; if (atual % 7 === 0) semanas += 1; maior = Math.max(maior, atual); }
    else if (!protegidos.has(k) && k < ontem) atual = 0;
  }
  return { atual, maior, semanas };
}

export type AreaSelo = 'constancia' | 'treino' | 'alimentacao' | 'equilibrio' | 'agua' | 'cuidados' | 'mente' | 'saude' | 'leitura' | 'rotina';
export type Metricas = Record<AreaSelo, number>;
/** Conta os dias de cada área. Para prêmio, só o que foi comprovado em dia de plano pago; no grátis, o que foi marcado. */
export function metricas(e: Estado, hoje: string, premio = true): Metricas {
  const m: Metricas = { constancia: 0, treino: 0, alimentacao: 0, equilibrio: 0, agua: 0, cuidados: 0, mente: 0, saude: 0, leitura: 0, rotina: 0 };
  for (const d of Object.values(e.dias)) {
    if (premio && !d.pago) continue;
    const v = premio ? d.provas : d.feitos, tem = (i: ItemId) => v.includes(i);
    if (tem('treino')) m.treino += 1;
    if (tem('refeicoes')) m.alimentacao += 1;
    if (tem('macros')) m.equilibrio += 1;
    if (tem('agua')) m.agua += 1;
    if (tem('pele_am') && tem('pele_pm')) m.cuidados += 1;
    if (tem('mente') || tem('noite')) m.mente += 1;
    if (tem('remedios')) m.saude += 1;
    if (tem('leitura') || tem('pauta')) m.leitura += 1;
    if (tem('habitos') || tem('tarefas')) m.rotina += 1;
  }
  m.constancia = sequencias(e, hoje, premio ? valePremio : emRitmo).maior;
  return m;
}

export interface Selo { id: string; area: AreaSelo; nivel: 1 | 2 | 3; nome: string; como: string; meta: number; moedas: number }
export const AREAS_SELO: { id: AreaSelo; nome: string; conta: string; selos: [string, string, string]; metas: [number, number, number] }[] = [
  { id: 'constancia', nome: 'Constância', conta: 'dias seguidos', selos: ['Semana inteira', 'Mês de rito', 'Cem dias'], metas: [7, 30, 100] },
  { id: 'treino', nome: 'Treino', conta: 'treinos', selos: ['Aquecimento', 'Base', 'Fôlego longo'], metas: [8, 40, 120] },
  { id: 'alimentacao', nome: 'Refeições', conta: 'dias anotados', selos: ['Primeiro prato', 'Mesa posta', 'Casa nutrida'], metas: [10, 45, 150] },
  { id: 'equilibrio', nome: 'Dieta na faixa', conta: 'dias na faixa', selos: ['Medida', 'Equilíbrio', 'Sintonia'], metas: [10, 45, 150] },
  { id: 'agua', nome: 'Água', conta: 'dias na meta', selos: ['Gole', 'Nascente', 'Correnteza'], metas: [10, 45, 150] },
  { id: 'cuidados', nome: 'Cuidados', conta: 'dias com manhã e noite', selos: ['Espelho', 'Viço', 'Rito de pele'], metas: [10, 45, 150] },
  { id: 'mente', nome: 'Mente', conta: 'dias com check-in', selos: ['Chegada', 'Presença', 'Calmaria'], metas: [10, 45, 150] },
  { id: 'saude', nome: 'Saúde', conta: 'dias de remédios em dia', selos: ['Em dia', 'Zelo', 'Relógio fino'], metas: [10, 45, 150] },
  { id: 'leitura', nome: 'Leitura e Pauta', conta: 'dias de leitura', selos: ['Marcador', 'Capítulo', 'Estante cheia'], metas: [10, 45, 150] },
  { id: 'rotina', nome: 'Rotina', conta: 'dias de hábitos ou tarefas', selos: ['Começo', 'Cadência', 'Construção'], metas: [10, 45, 150] }
];
const RITOS_DO_NIVEL = [50, 200, 500];
export const SELOS: Selo[] = AREAS_SELO.flatMap((a) => a.selos.map((nome, i) => ({
  id: `${a.id}${i + 1}`, area: a.id, nivel: (i + 1) as 1 | 2 | 3, nome, como: `${a.metas[i]} ${a.conta}`, meta: a.metas[i], moedas: RITOS_DO_NIVEL[i]
})));

export function saldo(e: Estado, hoje: string): number {
  const dias = Object.values(e.dias).filter((d) => d.pago).reduce((a, d) => a + moedasDoDia(d), 0);
  const selos = SELOS.filter((t) => e.trofeus[t.id]).reduce((a, t) => a + t.moedas, 0);
  const gasto = e.compras.reduce((a, c) => a + c.custo, 0);
  return Math.max(0, dias + selos + Object.keys(e.pagas).length * MOEDAS_META + sequencias(e, hoje, valePremio).semanas * BONUS_SEMANA - gasto);
}
export const selosConquistados = (e: Estado) => SELOS.filter((t) => e.trofeus[t.id]).length;

/** Módulos do app que alimentam cada área de selo. Constância vale para qualquer um. */
export const MODULOS_DA_AREA: Record<AreaSelo, string[]> = {
  constancia: [], treino: ['treino'], alimentacao: ['dieta'], equilibrio: ['dieta'], agua: ['dieta'], cuidados: ['pele'],
  mente: ['mente'], saude: ['mente'], leitura: ['leitura', 'pauta'], rotina: ['habitos', 'tarefas']
};
/** Sem a lista de módulos ligados (ausente = tudo), toda área está ligada. */
export const areaLigada = (a: AreaSelo, modulos?: Iterable<string>) => {
  if (!modulos || !MODULOS_DA_AREA[a].length) return true;
  const on = new Set(modulos);
  return MODULOS_DA_AREA[a].some((m) => on.has(m));
};

/** Loja: um produto Rittu por área, resgatado por cupom. Os valores em reais são referência interna, provisória, e não aparecem no app. */
export interface Produto { id: string; area: AreaSelo; nome: string; para: string; reais: number }
export const PRODUTOS: Produto[] = [
  { id: 'treino', area: 'treino', nome: 'Camiseta de treino Rittu', para: 'Leve e de secagem rápida, com o símbolo da marca no peito. Para o dia em que você foi mesmo sem vontade.', reais: 80 },
  { id: 'mesa', area: 'alimentacao', nome: 'Coqueteleira Rittu', para: '600 ml, tampa de rosca e marcação de medida. Vai do café da manhã ao pós-treino.', reais: 60 },
  { id: 'cuidado', area: 'cuidados', nome: 'Kit Cuidado Rittu', para: 'Raspador de língua em inox e nécessaire da marca, para fechar o dia com calma.', reais: 60 },
  { id: 'saude', area: 'saude', nome: 'Porta-remédios Rittu', para: 'Sete dias, manhã e noite, pequeno o bastante para ir na bolsa.', reais: 50 },
  { id: 'pausa', area: 'mente', nome: 'Caderno Rittu', para: 'Capa dura, elástico e folhas pontilhadas. Para o que não cabe no check-in.', reais: 50 },
  { id: 'leitura', area: 'leitura', nome: 'Kit Leitura Rittu', para: 'Marcador de metal e capa de tecido para o livro que você está lendo.', reais: 70 }
];
/** Dois caminhos, os dois longos: juntar selos (com o de prata da área) ou juntar muito rito. */
export const RITOS_COM_SELOS = 12000, SELOS_PARA_TROCAR = 14, RITOS_SEM_SELOS = 36000, TROCAS_POR_ANO = 2;
export type Caminho = 'selos' | 'ritos';
export const custoDe = (c: Caminho) => (c === 'selos' ? RITOS_COM_SELOS : RITOS_SEM_SELOS);
export const seloDaArea = (p: Produto) => SELOS.find((s) => s.id === `${p.area}2`)!;
const trocasNoAno = (e: Estado, hoje: string) => e.compras.filter((c) => c.item.startsWith('vale:') && c.em > somar(hoje, -365)).length;
/** Por qual caminho ela pode trocar hoje; sem nenhum, o motivo. */
export function podeTrocar(e: Estado, p: Produto, hoje: string, modulos?: Iterable<string>): { caminho?: Caminho; falta?: string } {
  if (!areaLigada(p.area, modulos)) return { falta: 'Essa área está desligada no seu app.' };
  if (trocasNoAno(e, hoje) >= TROCAS_POR_ANO) return { falta: `São até ${TROCAS_POR_ANO} trocas por ano.` };
  const ritos = saldo(e, hoje), selos = selosConquistados(e), area = !!e.trofeus[seloDaArea(p).id];
  if (ritos >= RITOS_COM_SELOS && selos >= SELOS_PARA_TROCAR && area) return { caminho: 'selos' };
  if (ritos >= RITOS_SEM_SELOS) return { caminho: 'ritos' };
  return { falta: 'Ainda falta.' };
}
export function trocar(e: Estado, produtoId: string, hoje: string, modulos?: Iterable<string>): { estado: Estado; custo: number; caminho: Caminho } {
  const p = PRODUTOS.find((x) => x.id === produtoId);
  if (!p) throw new Error('Esse prêmio não existe.');
  const { caminho, falta } = podeTrocar(e, p, hoje, modulos);
  if (!caminho) throw new Error(falta!);
  const custo = custoDe(caminho);
  return { estado: { ...e, compras: [...e.compras, { item: `vale:${p.id}`, custo, em: hoje }] }, custo, caminho };
}

/** Dias que já não mudam: se um deles furou a sequência e há protetor guardado, ele é usado. */
function fechar(e: Estado, hoje: string): Estado {
  if (!e.inicio) return e;
  const ate = somar(hoje, -2);
  let { protetores } = e, run = 0;
  const protegidos = new Set(e.protegidos);
  for (let k = e.inicio; k <= ate; k = somar(k, 1)) {
    if (emRitmo(e.dias[k])) run += 1;
    else if (!protegidos.has(k)) {
      if (run > 0 && protetores > 0 && (!e.fechadoAte || k > e.fechadoAte)) { protegidos.add(k); protetores -= 1; }
      else run = 0;
    }
  }
  return { ...e, protetores, protegidos: [...protegidos], fechadoAte: !e.fechadoAte || ate > e.fechadoAte ? ate : e.fechadoAte };
}

function premiar(e: Estado, hoje: string): Estado {
  const m = metricas(e, hoje), trofeus = { ...e.trofeus };
  let diasLivres = e.diasLivres;
  // Os selos de ouro dão um dia de IA livre.
  for (const t of SELOS) if (!trofeus[t.id] && m[t.area] >= t.meta) { trofeus[t.id] = hoje; if (t.nivel === 3) diasLivres += 1; }
  return { ...e, trofeus, diasLivres };
}

/** Recebe os dias ainda abertos (hoje e ontem). Nada anterior é reescrito, então não dá para preencher o passado. */
export function apurar(antes: Estado, dias: Record<string, Dia>, hoje: string, metas: string[] = [], pago = false): Estado {
  if (antes.visto && antes.visto > hoje) hoje = antes.visto;
  const inicio = antes.inicio ?? hoje, ontem = somar(hoje, -1);
  const novos = { ...antes.dias };
  // Quem já jogava antes da regra dos planos não perde o que acumulou, se tiver plano com prêmio.
  if (!antes.regras && pago) for (const [k, d] of Object.entries(novos)) novos[k] = { ...d, pago: true };
  for (const [k, d] of Object.entries(dias)) if ((k === hoje || k === ontem) && k >= inicio) novos[k] = { ...limparDia(d), ...(pago || antes.dias[k]?.pago ? { pago: true } : {}) };
  const vistas = { ...antes.vistas };
  for (const id of metas) if (typeof id === 'string' && id.length <= 80 && !vistas[id] && Object.keys(vistas).length < 60) vistas[id] = hoje;
  return premiar(fechar({ ...antes, inicio, dias: novos, vistas, visto: hoje, regras: 2 }, hoje), hoje);
}

export function comprarProtetor(e: Estado, hoje: string): Estado {
  if (e.protetores >= MAX_PROTETORES) throw new Error(`Dá para guardar até ${MAX_PROTETORES} protetores.`);
  if (saldo(e, hoje) < PRECO_PROTETOR) throw new Error('Faltam moedas para o protetor.');
  return { ...e, protetores: e.protetores + 1, compras: [...e.compras, { item: 'protetor', custo: PRECO_PROTETOR, em: hoje }] };
}

export function usarDiaLivre(e: Estado, hoje: string): Estado {
  if (e.livres.includes(hoje)) throw new Error('O dia livre de hoje já está valendo.');
  if (e.diasLivres < 1) throw new Error('Nenhum dia livre guardado. Os selos de ouro dão um.');
  return { ...e, diasLivres: e.diasLivres - 1, livres: [...e.livres, hoje] };
}

/** Em que dia a meta passa a valer; sem registro ainda, conta a partir de hoje. */
export const valeEm = (e: Estado, id: string, hoje: string) => somar(e.vistas[id] ?? hoje, DIAS_DE_META);

export function comprovarMeta(e: Estado, id: string, hoje: string): Estado {
  if (e.pagas[id]) throw new Error('Essa meta já foi premiada.');
  if (!e.vistas[id] || hoje < valeEm(e, id, hoje)) throw new Error(`A meta precisa estar registrada há ${DIAS_DE_META} dias para valer prêmio.`);
  if (Object.values(e.pagas).filter((d) => d > somar(hoje, -365)).length >= METAS_POR_ANO) throw new Error(`O prêmio vale para ${METAS_POR_ANO} metas por ano.`);
  return { ...e, pagas: { ...e.pagas, [id]: hoje } };
}

/** Meta que pode valer prêmio. 'fora' diz por que não entra no jogo. */
export interface MetaDoJogo { id: string; titulo: string; batida: boolean; prova: string; fora?: string }
const CORPO = /peso|emagre|gordura|medida|cintura/i;

export interface DadosDeMeta { settings?: any; goal: any[]; gentry: any[]; book: any[]; wellness: any[] }
const pesagens = (ws: any[]) => ws.filter((w) => !w.deleted && typeof w.weight === 'number' && w.weight > 20 && w.weight < 400)
  .map((w) => ({ date: String(w.date), kg: Number(w.weight) })).sort((a, b) => (a.date < b.date ? -1 : 1));

export function avaliarMetas({ settings: s, goal, gentry, book, wellness }: DadosDeMeta, hoje: string): MetaDoJogo[] {
  const altura = s?.profile?.heightCm;
  const saudavelKg = (kg: number) => !!altura && kg / (altura / 100) ** 2 >= 18.5;
  const semFaixa = altura ? 'Fica fora do jogo: só vale meta de peso em kg, dentro de uma faixa saudável.' : 'Informe sua altura no Perfil para essa meta poder valer.';
  const out: MetaDoJogo[] = goal.filter((g) => g.status !== 'arquivada').map((g) => {
    const alvo = g.targetValue, kg = /^kg$/i.test(g.unit ?? '');
    // Meta em kg sem ponto de partida é tratada como meta de corpo, por segurança.
    const corpo = CORPO.test(g.title) || (kg && alvo != null && (g.startValue == null || alvo < g.startValue));
    // Meta de corpo só conta se o alvo estiver em quilos e numa faixa saudável para a altura dela.
    const saudavel = kg && !!alvo && saudavelKg(alvo);
    // Último valor anotado; na meta que desce, chegar é ficar igual ou abaixo.
    const atual = gentry.filter((x) => x.goalId === g.id).sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.value;
    const chegou = atual != null && alvo != null && (g.startValue != null && alvo < g.startValue ? atual <= alvo : atual >= alvo);
    return {
      id: g.id, titulo: g.title,
      batida: g.status === 'concluida' || (g.type !== 'marcos' && chegou),
      prova: corpo ? 'Foto do visor da balança ou de um exame' : 'Foto ou documento que mostre o resultado',
      ...(corpo && !saudavel ? { fora: semFaixa } : {})
    };
  });
  // Objetivo de peso do Perfil, conferido pela última pesagem.
  const w = s?.profile?.weightGoal, ultima = pesagens(wellness).at(-1);
  if (w?.targetKg) {
    const inicio = w.startKg ?? s?.profile?.weightKg, sobe = inicio != null && w.targetKg > inicio;
    out.push({ id: `peso:${w.targetKg}`, titulo: `Chegar a ${String(w.targetKg).replace('.', ',')} kg`, prova: 'Foto do visor da balança ou de um exame',
      batida: !!ultima && (sobe ? ultima.kg >= w.targetKg : ultima.kg <= w.targetKg), ...(saudavelKg(w.targetKg) ? {} : { fora: semFaixa }) });
  }
  const ano = hoje.slice(0, 4), meta = s?.readingGoal ?? 0;
  if (meta >= 3) out.push({ id: `leitura:${ano}`, titulo: `Ler ${meta} livros em ${ano}`, batida: book.filter((b) => b.status === 'lido' && b.finishedAt?.startsWith(ano)).length >= meta, prova: 'Foto dos livros lidos' });
  return out;
}
