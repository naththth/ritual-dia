// O jogo da constância: o que cada dia vale, a sequência, os troféus e a loja. Puro e sem imports:
// a função ritual-jogo usa uma cópia idêntica deste arquivo (conferida por teste).
export type ItemId = 'treino' | 'refeicoes' | 'agua' | 'macros' | 'pele_am' | 'pele_pm' | 'mente' | 'habitos' | 'tarefas' | 'pauta' | 'leitura';
export interface Item { id: ItemId; nome: string; como: string; moedas: number; rota: string }
export const ITENS: Item[] = [
  { id: 'treino', nome: 'Treino do dia', como: 'O planejado, feito. Descanso previsto não conta contra', moedas: 20, rota: '/treino' },
  { id: 'refeicoes', nome: 'Refeições anotadas', como: 'Pelo menos duas no dia', moedas: 10, rota: '/alimentacao' },
  { id: 'agua', nome: 'Água na meta', como: 'Somar a sua meta do dia', moedas: 10, rota: '/alimentacao' },
  { id: 'macros', nome: 'Dieta na faixa', como: 'Calorias perto da meta e proteína batida', moedas: 15, rota: '/alimentacao' },
  { id: 'pele_am', nome: 'Cuidados da manhã', como: 'Marcar a rotina', moedas: 5, rota: '/cuidados' },
  { id: 'pele_pm', nome: 'Cuidados da noite', como: 'Marcar a rotina', moedas: 5, rota: '/cuidados' },
  { id: 'mente', nome: 'Check-in', como: 'Contar como você está', moedas: 10, rota: '/mente' },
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

/** Marcar (feitos) mantém a sequência; moeda e troféu só saem do que tem comprovação (provas). */
export interface Dia { alvo: ItemId[]; feitos: ItemId[]; provas: ItemId[] }
/** Estes o próprio app comprova: o check-in é feito nele e ele sabe o que foi lido. */
export const PROVA_DO_APP: ItemId[] = ['mente', 'pauta'];
export const PROVA_FOTO: Partial<Record<ItemId, string>> = {
  treino: 'Foto do treino ou da academia', refeicoes: 'Foto do prato', agua: 'Foto da garrafa ou do copo', macros: 'Foto do prato',
  pele_am: 'Foto da pele ou dos produtos', pele_pm: 'Foto da pele ou dos produtos', habitos: 'Foto do hábito feito', tarefas: 'Foto da entrega', leitura: 'Foto da página'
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

export interface Metricas { maior: number; completos: number; itens: Partial<Record<ItemId, number>>; pele: number }
export function metricas(e: Estado, hoje: string): Metricas {
  const itens: Partial<Record<ItemId, number>> = {};
  let completos = 0, pele = 0;
  for (const d of Object.values(e.dias)) {
    if (completo(d)) completos += 1;
    for (const i of d.provas) itens[i] = (itens[i] ?? 0) + 1;
    if (d.provas.includes('pele_am') && d.provas.includes('pele_pm')) pele += 1;
  }
  return { maior: sequencias(e, hoje, emRitmoComprovado).maior, completos, itens, pele };
}

export interface Trofeu { id: string; nome: string; como: string; meta: number; de: (m: Metricas) => number; moedas: number; raro?: boolean }
export const TROFEUS: Trofeu[] = [
  { id: 'primeiro', nome: 'Primeiro anel', como: '1 dia completo', meta: 1, de: (m) => m.completos, moedas: 20 },
  { id: 'semana', nome: 'Semana inteira', como: '7 dias seguidos comprovados', meta: 7, de: (m) => m.maior, moedas: 70 },
  { id: 'vinte1', nome: 'Três semanas', como: '21 dias seguidos comprovados', meta: 21, de: (m) => m.maior, moedas: 200 },
  { id: 'mes', nome: 'Mês de rito', como: '30 dias seguidos comprovados', meta: 30, de: (m) => m.maior, moedas: 300, raro: true },
  { id: 'redondo', nome: 'Trinta redondos', como: '30 dias completos', meta: 30, de: (m) => m.completos, moedas: 300, raro: true },
  { id: 'treino', nome: 'Base construída', como: '50 treinos do plano', meta: 50, de: (m) => m.itens.treino ?? 0, moedas: 250, raro: true },
  { id: 'mesa', nome: 'Mesa em dia', como: '30 dias de dieta na faixa', meta: 30, de: (m) => m.itens.macros ?? 0, moedas: 250, raro: true },
  { id: 'agua', nome: 'Fonte', como: '30 dias de água na meta', meta: 30, de: (m) => m.itens.agua ?? 0, moedas: 150 },
  { id: 'cuidado', nome: 'Ritual de pele', como: '30 dias com manhã e noite', meta: 30, de: (m) => m.pele, moedas: 150 },
  { id: 'presenca', nome: 'Presença', como: '30 check-ins', meta: 30, de: (m) => m.itens.mente ?? 0, moedas: 150 },
  { id: 'paginas', nome: 'Páginas viradas', como: '30 dias de leitura', meta: 30, de: (m) => m.itens.leitura ?? 0, moedas: 150 },
  { id: 'cem', nome: 'Cem dias', como: '100 dias seguidos comprovados', meta: 100, de: (m) => m.maior, moedas: 1000, raro: true }
];

export function saldo(e: Estado, hoje: string): number {
  const dias = Object.values(e.dias).reduce((a, d) => a + moedasDoDia(d), 0);
  const trofeus = TROFEUS.filter((t) => e.trofeus[t.id]).reduce((a, t) => a + t.moedas, 0);
  const gasto = e.compras.reduce((a, c) => a + c.custo, 0);
  return Math.max(0, dias + trofeus + Object.keys(e.pagas).length * MOEDAS_META + sequencias(e, hoje, emRitmoComprovado).semanas * BONUS_SEMANA - gasto);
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
  for (const t of TROFEUS) if (!trofeus[t.id] && t.de(m) >= t.meta) { trofeus[t.id] = hoje; if (t.raro) diasLivres += 1; }
  return { ...e, trofeus, diasLivres };
}

/** Recebe os dias ainda abertos (hoje e ontem). Nada anterior é reescrito, então não dá para preencher o passado. */
export function apurar(antes: Estado, dias: Record<string, Dia>, hoje: string, metas: string[] = []): Estado {
  if (antes.visto && antes.visto > hoje) hoje = antes.visto;
  const inicio = antes.inicio ?? hoje, ontem = somar(hoje, -1);
  const novos = { ...antes.dias };
  for (const [k, d] of Object.entries(dias)) if ((k === hoje || k === ontem) && k >= inicio) novos[k] = limparDia(d);
  const vistas = { ...antes.vistas };
  for (const id of metas) if (typeof id === 'string' && id.length <= 80 && !vistas[id] && Object.keys(vistas).length < 60) vistas[id] = hoje;
  return premiar(fechar({ ...antes, inicio, dias: novos, vistas, visto: hoje }, hoje), hoje);
}

export function comprarProtetor(e: Estado, hoje: string): Estado {
  if (e.protetores >= MAX_PROTETORES) throw new Error(`Dá para guardar até ${MAX_PROTETORES} protetores.`);
  if (saldo(e, hoje) < PRECO_PROTETOR) throw new Error('Faltam moedas para o protetor.');
  return { ...e, protetores: e.protetores + 1, compras: [...e.compras, { item: 'protetor', custo: PRECO_PROTETOR, em: hoje }] };
}

export function usarDiaLivre(e: Estado, hoje: string): Estado {
  if (e.livres.includes(hoje)) throw new Error('O dia livre de hoje já está valendo.');
  if (e.diasLivres < 1) throw new Error('Nenhum dia livre guardado. Os troféus raros dão um.');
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

/** Vitrine: os produtos ainda não existem. Os preços em moedas são provisórios e nada é cobrado. */
export const VITRINE: { id: string; nome: string; moedas: number }[] = [
  { id: 'raspador', nome: 'Raspador de língua', moedas: 4000 },
  { id: 'garrafa', nome: 'Garrafa', moedas: 8000 },
  { id: 'meia', nome: 'Meia de treino', moedas: 6000 },
  { id: 'camiseta', nome: 'Camiseta', moedas: 15000 },
  { id: 'shorts', nome: 'Shorts', moedas: 18000 },
  { id: 'parceiro', nome: 'Kit de marca parceira', moedas: 12000 }
];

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
