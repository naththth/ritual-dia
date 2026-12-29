// Relatório do mês de quem está no Começo (pedido dela em 29/12/2026): os números do mês nas áreas que a pessoa usa, uma leitura
// da IA sobre eles, o que mais a IA cruzaria e o que cada plano abre. Um e-mail por mês, aprovado por ela antes de sair.
// Bloco puro e sem imports: a mesma cópia vive em supabase/functions/ritual-relatorio e ritual-admin
// (tests/unit/relatorio.test.ts confere que são idênticas). Mudou aqui, copie para as duas e publique as funções.
//
// Regras de privacidade: nada de Mente, ciclo, peso, sono, exames nem do que a IA aprendeu sobre a pessoa. Só as áreas abaixo.

export type AreaId = 'treino' | 'dieta' | 'pele' | 'habitos' | 'tarefas' | 'leitura';
export interface Linha { rotulo: string; valor: string }
export interface AreaDados { id: AreaId; titulo: string; dias: number; linhas: Linha[] }
export interface Cruzamento { id: string; titulo: string; areas: AreaId[]; fato: string }
export interface Dados {
  v: 1;
  /** Mês coberto, AAAA-MM. */
  mes: string;
  nomeMes: string;
  nome: string;
  /** Dias do mês com algum registro nas áreas deste relatório. */
  dias: number;
  /** Áreas abertas no plano da pessoa. */
  areas: AreaDados[];
  /** Áreas com registro no mês que o plano dela não mostra. */
  fora: { id: AreaId; titulo: string; dias: number }[];
  /** A leitura completa deste mês: só entre áreas abertas. */
  cruzamento?: Cruzamento;
  /** O que mais a IA cruzaria: só o título, nunca o resultado. */
  teasers: { id: string; titulo: string }[];
  recomendado: { plano: 'completo' | 'ia'; motivo: string };
  leitura: string[];
  leituraDe: 'ia' | 'regra';
}

export const TITULO: Record<AreaId, string> = { treino: 'Treino', dieta: 'Dieta', pele: 'Cuidados', habitos: 'Hábitos e metas', tarefas: 'Tarefas', leitura: 'Leitura' };
/** Quantos dias com registro o mês precisa ter para virar relatório. */
export const MIN_DIAS = 10;
/** Quantos dias cada lado de uma comparação precisa ter. */
const MIN_LADO = 3;

/* ---------- Datas ---------- */
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dois = (n: number) => String(n).padStart(2, '0');
/** O mês anterior ao de hoje (AAAA-MM-DD local), como AAAA-MM. */
export function mesAnterior(hoje: string): string {
  const a = Number(hoje.slice(0, 4)), m = Number(hoje.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${dois(m - 1)}`;
}
export const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
export function limites(mes: string): { de: string; ate: string } {
  const a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
  return { de: `${mes}-01`, ate: `${mes}-${dois(new Date(Date.UTC(a, m, 0)).getUTCDate())}` };
}
const noMes = (d: unknown, de: string, ate: string) => typeof d === 'string' && d >= de && d <= ate;

/* ---------- Porções e calorias (mesma conta do app, src/domain/nutrition.ts) ---------- */
const ALIAS: Record<string, string> = { un: 'un', unidade: 'un', unidades: 'un', fatia: 'fatia', fatias: 'fatia', colher: 'colher', colheres: 'colher', copo: 'copo', copos: 'copo', porcao: 'porcao', porcoes: 'porcao' };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function porcao(label: string): { q: number; unit: string } | null {
  const m = norm(label).match(/^(\d+(?:[.,]\d+)?)\s*([a-z]+)/);
  if (!m) return null;
  const raw = m[2].replace(/\.$/, '');
  return { q: Number(m[1].replace(',', '.')), unit: raw === 'g' ? 'g' : ALIAS[raw] ?? raw };
}
function gramas(food: any, portion: string, explicit?: number): number | undefined {
  if (explicit && explicit > 0) return explicit;
  if (!food) return undefined;
  const exata = (food.measures ?? []).find((m: any) => norm(m.label) === norm(portion));
  if (exata) return exata.grams;
  const p = porcao(portion);
  if (!p) return undefined;
  if (p.unit === 'g') return p.q;
  for (const m of food.measures ?? []) {
    const mp = porcao(m.label);
    if (mp && mp.unit === p.unit && mp.q > 0) return (m.grams / mp.q) * p.q;
  }
  return undefined;
}

/* ---------- Formatação ---------- */
const n0 = (v: number) => Math.round(v).toLocaleString('pt-BR');
const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const tempo = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${dois(Math.round(min % 60))} min` : `${Math.round(min)} min`);
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const media = (xs: number[]) => (xs.length ? soma(xs) / xs.length : undefined);
const plural = (n: number, um: string, varios: string) => `${n0(n)} ${n === 1 ? um : varios}`;

type Rec = Record<string, any>;

/** Os números do mês. recs: registros da pessoa já sem os apagados ({ id, kind, ...dados }). abertas: áreas que o plano mostra. */
export function calcular(recs: Rec[], abertas: AreaId[], mes: string, nome: string): Dados {
  const { de, ate } = limites(mes);
  const por = (kind: string) => recs.filter((r) => r.kind === kind && !r.deleted);
  const alimentos = new Map(por('food').map((f) => [f.id, f]));
  const modalidades = new Map(por('modality').map((m) => [m.id, m.name as string]));

  const treinos = por('workout').filter((w) => noMes(w.date, de, ate));
  const refeicoes = por('meal').filter((m) => noMes(m.date, de, ate) && (m.items ?? []).length);
  const aguas = por('water').filter((w) => noMes(w.date, de, ate));
  const marcas = por('hlog').filter((h) => noMes(h.date, de, ate) && h.done);
  const tarefas = por('task').filter((t) => noMes(t.completedDate, de, ate));
  const leituras = por('readlog').filter((l) => noMes(l.date, de, ate));
  const cuidados = por('skin').filter((s) => noMes(s.date, de, ate) && !s.skipped);

  // Por dia: o que cada área registrou.
  const diaTreino = new Set(treinos.map((w) => w.date as string));
  const kcalDia = new Map<string, { kcal: number; p: number }>();
  for (const m of refeicoes) {
    let k = 0, p = 0, contou = false;
    for (const it of m.items ?? []) {
      const food = alimentos.get(it.foodId);
      if (!food?.n) continue;
      const g = gramas(food, String(it.portion ?? ''), it.grams);
      if (g == null) continue;
      contou = true; k += food.n.kcal * g / 100; p += (food.n.p ?? 0) * g / 100;
    }
    if (contou) { const a = kcalDia.get(m.date) ?? { kcal: 0, p: 0 }; kcalDia.set(m.date, { kcal: a.kcal + k, p: a.p + p }); }
  }
  const diaRefeicao = new Set(refeicoes.map((m) => m.date as string));
  const aguaDia = new Map<string, number>();
  for (const w of aguas) aguaDia.set(w.date, (aguaDia.get(w.date) ?? 0) + (Number(w.ml) || 0));
  const marcaDia = new Map<string, number>();
  for (const h of marcas) marcaDia.set(h.date, (marcaDia.get(h.date) ?? 0) + 1);
  const tarefaDia = new Map<string, number>();
  for (const t of tarefas) tarefaDia.set(t.completedDate, (tarefaDia.get(t.completedDate) ?? 0) + 1);
  const diaLeitura = new Set(leituras.map((l) => l.date as string));
  const diaCuidado = new Set(cuidados.map((s) => s.date as string));

  const diasDe: Record<AreaId, Set<string>> = {
    treino: diaTreino, dieta: new Set([...diaRefeicao, ...aguaDia.keys()]), habitos: new Set(marcaDia.keys()), tarefas: new Set(tarefaDia.keys()), leitura: diaLeitura, pele: diaCuidado
  };

  const area = (id: AreaId): AreaDados | undefined => {
    const dias = diasDe[id].size;
    if (!dias) return undefined;
    const linhas: Linha[] = [];
    if (id === 'treino') {
      linhas.push({ rotulo: 'Treinos', valor: n0(treinos.length) });
      const min = soma(treinos.map((w) => Number(w.duration) || 0));
      if (min) linhas.push({ rotulo: 'Tempo em treino', valor: tempo(min) });
      const km = soma(treinos.map((w) => Number(w.metrics?.distanceKm ?? w.distanceKm) || 0));
      if (km > 0) linhas.push({ rotulo: 'Distância', valor: `${n1(km)} km` });
      const cont = new Map<string, number>();
      for (const w of treinos) { const nm = modalidades.get(w.modalityId); if (nm) cont.set(nm, (cont.get(nm) ?? 0) + 1); }
      const topo = [...cont].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      if (topo && cont.size > 1) linhas.push({ rotulo: 'Modalidade mais frequente', valor: topo[0] });
      const rpe = treinos.map((w) => Number(w.rpe)).filter((x) => x > 0);
      if (rpe.length >= 3) linhas.push({ rotulo: 'Esforço médio', valor: `${n1(media(rpe)!)} de 10` });
    } else if (id === 'dieta') {
      linhas.push({ rotulo: 'Dias com refeição registrada', valor: n0(diaRefeicao.size) });
      if (kcalDia.size >= 5) {
        linhas.push({ rotulo: 'Calorias, média dos dias registrados', valor: `${n0(media([...kcalDia.values()].map((x) => x.kcal))!)} kcal` });
        const p = media([...kcalDia.values()].map((x) => x.p))!;
        if (p > 0) linhas.push({ rotulo: 'Proteína, média dos dias registrados', valor: `${n0(p)} g` });
      }
      if (aguaDia.size >= 3) linhas.push({ rotulo: 'Água, média dos dias registrados', valor: `${n1(media([...aguaDia.values()])! / 1000)} L` });
    } else if (id === 'habitos') {
      const ativos = por('habit').filter((h) => !h.archived).length;
      if (ativos) linhas.push({ rotulo: 'Hábitos acompanhados', valor: n0(ativos) });
      linhas.push({ rotulo: 'Marcações concluídas', valor: n0(marcas.length) });
      const cont = new Map<string, number>();
      for (const h of marcas) cont.set(h.habitId, (cont.get(h.habitId) ?? 0) + 1);
      const [idTopo, nTopo] = [...cont].sort((a, b) => b[1] - a[1])[0] ?? [];
      const titulo = por('habit').find((h) => h.id === idTopo)?.title;
      if (titulo && cont.size > 1) linhas.push({ rotulo: 'Mais constante', valor: `${String(titulo).slice(0, 40)} (${plural(nTopo, 'vez', 'vezes')})` });
    } else if (id === 'tarefas') {
      linhas.push({ rotulo: 'Tarefas concluídas', valor: n0(tarefas.length) });
    } else if (id === 'leitura') {
      const pg = soma(leituras.map((l) => Number(l.pages) || 0));
      if (pg) linhas.push({ rotulo: 'Páginas lidas', valor: n0(pg) });
    } else {
      linhas.push({ rotulo: 'Dias com cuidados registrados', valor: n0(diaCuidado.size) });
    }
    if (id !== 'tarefas' && id !== 'pele') linhas.push({ rotulo: 'Dias com registro', valor: n0(dias) });
    else if (id === 'tarefas') linhas.push({ rotulo: 'Dias com tarefa concluída', valor: n0(dias) });
    return { id, titulo: TITULO[id], dias, linhas };
  };

  const ORDEM: AreaId[] = ['treino', 'dieta', 'pele', 'habitos', 'tarefas', 'leitura'];
  // Hábitos e metas vêm sempre, em qualquer plano.
  const liberadas = new Set<AreaId>([...abertas, 'habitos']);
  const areas = ORDEM.filter((id) => liberadas.has(id)).map(area).filter((a): a is AreaDados => !!a);
  const fora = ORDEM.filter((id) => !liberadas.has(id)).map(area).filter((a): a is AreaDados => !!a && a.dias >= 3).map((a) => ({ id: a.id, titulo: a.titulo, dias: a.dias }));

  const todosDias = new Set<string>();
  for (const id of ORDEM) for (const d of diasDe[id]) todosDias.add(d);

  /* ---------- Cruzamentos: só quando há dias dos dois lados ---------- */
  const candidatos: (Cruzamento & { ok: boolean })[] = [];
  const partir = (valor: (d: string) => number | undefined) => {
    const com: number[] = [], sem: number[] = [];
    for (const d of todosDias) { const v = valor(d); if (v == null) continue; (diaTreino.has(d) ? com : sem).push(v); }
    return com.length >= MIN_LADO && sem.length >= MIN_LADO ? { com: media(com)!, sem: media(sem)!, nCom: com.length, nSem: sem.length } : undefined;
  };
  const kc = partir((d) => kcalDia.get(d)?.kcal);
  if (kc) candidatos.push({ id: 'treino-dieta', titulo: 'Treino e alimentação', areas: ['treino', 'dieta'], ok: true,
    fato: `Nos ${plural(kc.nCom, 'dia', 'dias')} com treino e refeições registradas, a média foi de ${n0(kc.com)} kcal; nos ${plural(kc.nSem, 'dia', 'dias')} sem treino, ${n0(kc.sem)} kcal.` });
  const ag = partir((d) => aguaDia.get(d));
  if (ag) candidatos.push({ id: 'treino-agua', titulo: 'Treino e hidratação', areas: ['treino', 'dieta'], ok: true,
    fato: `Nos ${plural(ag.nCom, 'dia', 'dias')} com treino e água registrada, a média foi de ${n1(ag.com / 1000)} L; nos ${plural(ag.nSem, 'dia', 'dias')} sem treino, ${n1(ag.sem / 1000)} L.` });
  const hb = partir((d) => (diasDe.habitos.size ? marcaDia.get(d) ?? 0 : undefined));
  if (hb) candidatos.push({ id: 'treino-habitos', titulo: 'Treino e hábitos', areas: ['treino', 'habitos'], ok: true,
    fato: `Nos ${plural(hb.nCom, 'dia', 'dias')} com treino, você concluiu em média ${n1(hb.com)} hábitos por dia; nos ${plural(hb.nSem, 'dia', 'dias')} sem treino, ${n1(hb.sem)}.` });
  const tf = partir((d) => (diasDe.tarefas.size ? tarefaDia.get(d) ?? 0 : undefined));
  if (tf) candidatos.push({ id: 'treino-tarefas', titulo: 'Treino e tarefas', areas: ['treino', 'tarefas'], ok: true,
    fato: `Nos ${plural(tf.nCom, 'dia', 'dias')} com treino, você concluiu em média ${n1(tf.com)} tarefas por dia; nos ${plural(tf.nSem, 'dia', 'dias')} sem treino, ${n1(tf.sem)}.` });

  const cabe = (c: Cruzamento) => c.areas.every((a) => liberadas.has(a));
  const completo = candidatos.find(cabe);
  const teasers = candidatos.filter((c) => c !== completo).slice(0, 3).map((c) => ({ id: c.id, titulo: c.titulo }));
  const cruzamento = completo ? { id: completo.id, titulo: completo.titulo, areas: completo.areas, fato: completo.fato } : undefined;

  const dados: Dados = { v: 1, mes, nomeMes: nomeDoMes(mes), nome, dias: todosDias.size, areas, fora, cruzamento, teasers, recomendado: { plano: 'ia', motivo: '' }, leitura: [], leituraDe: 'regra' };
  dados.recomendado = escolherPlano(dados, candidatos.length);
  dados.leitura = leituraDeRegra(dados);
  return dados;
}

/** Qual plano destacar para esta pessoa, sempre com um motivo tirado do que ela registrou. */
export function escolherPlano(d: Pick<Dados, 'fora' | 'dias' | 'nomeMes' | 'areas'>, cruzamentos: number): Dados['recomendado'] {
  const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}` : xs[0]);
  if (d.fora.length) return { plano: 'ia', motivo: `Em ${d.nomeMes} você também registrou em ${lista(d.fora.map((f) => f.titulo.toLowerCase()))}, áreas que o Começo não mostra. No Ritmo elas entram, e a IA lê tudo junto.` };
  if (cruzamentos >= 2) return { plano: 'ia', motivo: `Seus registros de ${d.nomeMes} já permitem ${cruzamentos} cruzamentos entre áreas. No Ritmo, a IA lê todos, todo mês.` };
  if (d.dias >= 20) return { plano: 'ia', motivo: `Você registrou em ${d.dias} dias de ${d.nomeMes}. Essa constância dá à IA muito o que ler.` };
  return { plano: 'completo', motivo: 'Para registrar em todas as áreas, sem limite de duas, a Rotina abre as 9.' };
}

/* ---------- Leitura ---------- */
/** Texto sem IA, só com os números. É o que vale quando a IA falha ou escreve algo que não bate. */
export function leituraDeRegra(d: Dados): string[] {
  const a = d.areas.map((x) => `${x.titulo.toLowerCase()} em ${plural(x.dias, 'dia', 'dias')}`);
  const p1 = `Em ${d.nomeMes}, você registrou em ${plural(d.dias, 'dia', 'dias')}${a.length ? `: ${a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0]}` : ''}.`;
  return d.cruzamento ? [p1, d.cruzamento.fato] : [p1];
}

/** Os fatos que a IA pode usar. Nada além disto vai ao prompt. */
export function fatosParaIA(d: Dados): string {
  const linhas = [`mês: ${d.nomeMes}`, `dias com registro: ${d.dias}`];
  for (const a of d.areas) linhas.push(`${a.titulo}: ${a.linhas.map((l) => `${l.rotulo} = ${l.valor}`).join('; ')}`);
  if (d.cruzamento) linhas.push(`cruzamento (${d.cruzamento.titulo}): ${d.cruzamento.fato}`);
  return linhas.join('\n');
}

export const SISTEMA_IA = [
  'Você escreve, em português do Brasil, a leitura do mês de uma pessoa que usa o Rittu, a partir dos números que recebe.',
  'Use só os números recebidos, escritos como vieram. Não invente nem calcule valores novos, não compare com outras pessoas e não cite o que não foi enviado.',
  'Descreva o que os números mostram e, no máximo, o que vale observar no mês seguinte. Não faça diagnóstico, não prescreva dieta, treino, dose nem remédio, e não julgue o corpo. Se algo pedir cuidado de saúde, diga só que vale conversar com um profissional.',
  'Escreva dois parágrafos curtos, de até 60 palavras cada, em texto corrido, direto e maduro. Sem emojis, listas, exclamações, clichês motivacionais ou jargão. Use traço (-), nunca ponto médio.',
  'Responda só com JSON: {"leitura":["parágrafo 1","parágrafo 2"]}.'
].join('\n');

const NUM = /\d+(?:[.,]\d+)?/g;
const numeros = (t: string) => (t.match(NUM) ?? []).map((n) => n.replace(',', '.').replace(/^0+(?=\d)/, ''));
/** Todo número do texto da IA precisa existir nos fatos (o mês e o ano contam). Texto que inventa número é descartado. */
export function conferirLeitura(texto: unknown, d: Dados): string[] | null {
  if (!Array.isArray(texto) || texto.length < 1 || texto.length > 3) return null;
  const ps = texto.map((p) => (typeof p === 'string' ? p.trim() : ''));
  if (ps.some((p) => p.length < 20 || p.length > 600)) return null;
  const ok = new Set([...numeros(fatosParaIA(d)), ...numeros(d.mes)]);
  const milhares = new Set([...ok].map((n) => n.replace('.', '')));
  for (const p of ps) {
    if (/[•·]|[\u{1F300}-\u{1FAFF}]|!/u.test(p)) return null;
    for (const n of numeros(p)) if (!ok.has(n) && !milhares.has(n)) return null;
  }
  return ps;
}

/* ---------- O que cada plano abre ---------- */
/** Igual a CATALOGO em src/domain/planos.ts, sem preço (tests/unit/relatorio.test.ts compara). Quem lê entende o máximo incluído em cada plano. */
export const PLANOS: { id: 'gratis' | 'completo' | 'ia' | 'ia_mais' | 'ilimitado'; nome: string; tem: string[] }[] = [
  { id: 'gratis', nome: 'Começo', tem: ['2 áreas à sua escolha', 'Hábitos e metas sempre incluídos', 'Troca de 1 área por mês', 'Cortesia da IA, uma vez por área: traz o plano do seu profissional ou monta seu treino e sua dieta'] },
  { id: 'completo', nome: 'Rotina', tem: ['Todas as 9 áreas de registro', 'Liberdade para ligar e desligar áreas', 'Metas de calorias calculadas pelo seu perfil', 'Cortesia da IA, uma vez por área: traz o plano do seu profissional ou monta seu treino e sua dieta', 'Sem outros recursos de IA'] },
  { id: 'ia', nome: 'Ritmo', tem: ['Todas as 9 áreas de registro', 'Notícias selecionadas, todos os dias', 'Até 60 fotos de refeição analisadas por mês', 'Até 60 mensagens por mês à sua IA e às especialistas', 'Até 12 treinos comentados por mês', 'Até 10 criações ou ajustes de planos por mês'] },
  { id: 'ia_mais', nome: 'Rito', tem: ['Todas as 9 áreas de registro', 'Notícias todos os dias, com análise mais aprofundada', 'Até 120 fotos de refeição analisadas por mês', 'Até 150 mensagens por mês à sua IA e às especialistas', 'Até 30 treinos comentados por mês', 'Até 20 criações ou ajustes de planos por mês'] },
  { id: 'ilimitado', nome: 'Rito Livre', tem: ['Todas as 9 áreas de registro', 'Notícias todos os dias, com análise mais aprofundada', 'Fotos de refeição sem limite', 'Mensagens sem limite à sua IA e às especialistas', 'Treinos comentados sem limite', 'Criação e ajuste de planos sem limite'] }
];

/* ---------- E-mail ---------- */
export interface OpcoesDoEmail {
  assunto: string;
  /** Texto de abertura aprovado por ela; {nome} vira o primeiro nome. */
  abertura: string;
  links: { app: string; planos: string; seumes: string };
  sair: string;
  contato: string;
}
export const ASSUNTO_PADRAO = 'Seu {mes} no Rittu';
const ABERTURA_PADRAO = 'Olá, {nome}! Este é o resumo do seu mês, feito com o que você registrou no Rittu.';
export const assuntoDe = (modelo: string, d: Pick<Dados, 'nomeMes' | 'nome'>) => (modelo || ASSUNTO_PADRAO).replace(/\{mes\}/g, d.nomeMes.split(' de ')[0]).replace(/\{nome\}/g, d.nome).replace(/, ,/g, ',').replace(/\s{2,}/g, ' ').trim();
const abre = (t: string, nome: string) => (t || ABERTURA_PADRAO).replace(/, \{nome\}/g, nome ? `, ${nome}` : '').replace(/\{nome\}/g, nome);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const COR = { papel: '#F5EFEA', cartao: '#FFFFFF', tinta: '#3D130D', suave: '#65433E', apagada: '#927873', vinho: '#974325', botao: '#F2743E', linha: '#E6DDD8', destaque: '#F8E7DB' };
const FONTE = "Helvetica, Arial, sans-serif";
const TITULOS = "Georgia, 'Times New Roman', serif";

function blocoArea(a: AreaDados): string {
  const linhas = a.linhas.map((l) => `<tr><td style="padding:6px 0;color:${COR.suave};font-size:14px;line-height:20px">${esc(l.rotulo)}</td><td align="right" style="padding:6px 0;color:${COR.tinta};font-size:15px;font-weight:bold;line-height:20px">${esc(l.valor)}</td></tr>`).join('');
  return `<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.cartao};border-radius:14px"><tr><td style="padding:16px 18px"><div style="font-family:${TITULOS};font-size:18px;color:${COR.tinta};padding-bottom:6px">${esc(a.titulo)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${linhas}</table></td></tr></table></td></tr>`;
}
function blocoPlano(p: (typeof PLANOS)[number], recomendado: boolean, motivo: string): string {
  const fundo = recomendado ? COR.destaque : COR.cartao;
  const itens = p.tem.map((t) => `<div style="padding:2px 0;color:${COR.suave};font-size:14px;line-height:20px">- ${esc(t)}</div>`).join('');
  const selo = recomendado ? `<div style="padding:0 0 8px;color:${COR.vinho};font-size:13px;font-weight:bold;line-height:18px">Combina com o seu uso: ${esc(motivo)}</div>` : '';
  const aqui = p.id === 'gratis' ? `<span style="color:${COR.apagada};font-size:13px;font-weight:normal"> (o seu plano agora)</span>` : '';
  return `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${fundo};border-radius:14px"><tr><td style="padding:16px 18px">${selo}<div style="font-family:${TITULOS};font-size:18px;color:${COR.tinta};padding-bottom:6px">${esc(p.nome)}${aqui}</div>${itens}</td></tr></table></td></tr>`;
}

/** O e-mail em HTML: tabelas e estilo direto, porque Gmail e Outlook ignoram o resto. Sem faixa colorida na lateral dos blocos. */
export function emailHtml(d: Dados, o: OpcoesDoEmail): string {
  const leitura = d.leitura.map((p) => `<p style="margin:0 0 12px;color:${COR.tinta};font-size:16px;line-height:25px">${esc(p)}</p>`).join('');
  const rotuloLeitura = d.leituraDe === 'ia' ? 'Leitura escrita pela IA do Rittu' : 'O mês em poucas palavras';
  const teasers = d.teasers.length
    ? `<tr><td style="padding:8px 0 4px"><div style="font-family:${TITULOS};font-size:20px;color:${COR.tinta};padding-bottom:4px">O que mais a IA lê no seu mês</div><div style="color:${COR.suave};font-size:14px;line-height:21px;padding-bottom:10px">Cruzamentos que o seu mês já permite. A leitura completa de cada um fica nos planos com IA.</div></td></tr>`
      + d.teasers.map((t) => `<tr><td style="padding:0 0 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.cartao};border-radius:12px"><tr><td style="padding:13px 16px;color:${COR.tinta};font-size:15px;line-height:20px">${esc(t.titulo)}</td><td align="right" style="padding:13px 16px;color:${COR.apagada};font-size:13px;white-space:nowrap">Planos com IA</td></tr></table></td></tr>`).join('') : '';
  const cruz = d.cruzamento ? `<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.destaque};border-radius:14px"><tr><td style="padding:16px 18px"><div style="color:${COR.vinho};font-size:13px;font-weight:bold;padding-bottom:4px">${esc(d.cruzamento.titulo)}</div><div style="color:${COR.tinta};font-size:15px;line-height:23px">${esc(d.cruzamento.fato)}</div></td></tr></table></td></tr>` : '';
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.assunto)}</title></head>
<body style="margin:0;padding:0;background:${COR.papel};font-family:${FONTE}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.papel}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:0 4px 18px"><div style="font-family:${TITULOS};font-size:26px;color:${COR.tinta};font-weight:bold">rittu</div><div style="color:${COR.apagada};font-size:14px;padding-top:2px">Seu mês: ${esc(d.nomeMes)}</div></td></tr>
<tr><td style="padding:0 4px 18px;color:${COR.tinta};font-size:16px;line-height:25px">${esc(abre(o.abertura, d.nome))}</td></tr>
${d.areas.map(blocoArea).join('')}
<tr><td style="padding:10px 0 6px"><div style="font-family:${TITULOS};font-size:20px;color:${COR.tinta};padding-bottom:2px">Como a IA lê o seu mês</div><div style="color:${COR.apagada};font-size:13px;padding-bottom:10px">${esc(rotuloLeitura)}</div></td></tr>
${cruz}
<tr><td style="padding:0 4px 14px">${leitura}</td></tr>
${teasers}
<tr><td style="padding:14px 0 4px"><div style="font-family:${TITULOS};font-size:20px;color:${COR.tinta};padding-bottom:4px">O que cada plano abre</div><div style="color:${COR.suave};font-size:14px;line-height:21px;padding-bottom:10px">Cada plano inclui o que está listado, até o máximo de cada item. Para ter mais, é só passar para o seguinte.</div></td></tr>
${PLANOS.map((p) => blocoPlano(p, p.id === d.recomendado.plano, d.recomendado.motivo)).join('')}
<tr><td align="center" style="padding:14px 0 8px"><a href="${esc(o.links.planos)}" style="display:inline-block;background:${COR.botao};color:${COR.tinta};font-weight:bold;font-size:16px;text-decoration:none;padding:14px 26px;border-radius:999px">Ver os planos no app</a></td></tr>
<tr><td align="center" style="padding:6px 0 22px"><a href="${esc(o.links.seumes)}" style="color:${COR.vinho};font-size:14px">Abrir este relatório no app</a></td></tr>
<tr><td style="padding:16px 4px 0;border-top:1px solid ${COR.linha};color:${COR.apagada};font-size:12px;line-height:18px">Você recebe este e-mail porque usa o Rittu e autorizou o tratamento dos seus dados com IA ao entrar. Os números e a leitura saem só do que você registrou. Dúvidas? Responda a este e-mail ou escreva para ${esc(o.contato)}.<br><a href="${esc(o.sair)}" style="color:${COR.apagada}">Não quero mais receber o relatório do mês</a></td></tr>
</table></td></tr></table></body></html>`;
}

/** A mesma coisa em texto, para quem lê sem HTML. */
export function emailTexto(d: Dados, o: OpcoesDoEmail): string {
  const l = [abre(o.abertura, d.nome), '', `SEU MÊS: ${d.nomeMes.toUpperCase()}`, ''];
  for (const a of d.areas) { l.push(a.titulo); for (const x of a.linhas) l.push(`- ${x.rotulo}: ${x.valor}`); l.push(''); }
  l.push('COMO A IA LÊ O SEU MÊS', ...(d.cruzamento ? [`${d.cruzamento.titulo}: ${d.cruzamento.fato}`, ''] : []), ...d.leitura, '');
  if (d.teasers.length) l.push('O QUE MAIS A IA LÊ NO SEU MÊS', ...d.teasers.map((t) => `- ${t.titulo} (planos com IA)`), '');
  l.push('O QUE CADA PLANO ABRE');
  for (const p of PLANOS) { l.push(`${p.nome}${p.id === d.recomendado.plano ? ` - combina com o seu uso: ${d.recomendado.motivo}` : ''}`, ...p.tem.map((t) => `- ${t}`), ''); }
  l.push(`Ver os planos: ${o.links.planos}`, `Abrir este relatório no app: ${o.links.seumes}`, '', `Para não receber mais: ${o.sair}`, o.contato);
  return l.join('\n');
}

/* ---------- Links do e-mail: assinados, para só valerem os que o servidor mandou ---------- */
export type Destino = 'app' | 'planos' | 'seumes';
export const DESTINOS: Record<Destino, string> = { app: 'https://app.rittuapp.com.br/', planos: 'https://app.rittuapp.com.br/#/planos', seumes: 'https://app.rittuapp.com.br/#/seu-mes' };
export const PAGINA_SAIR = 'https://app.rittuapp.com.br/relatorio-sair.html';
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Assinatura curta (HMAC-SHA256) de um texto, com o segredo do servidor. */
export async function assinar(segredo: string, texto: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto))).slice(0, 32);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Os links de um e-mail: cada botão passa pelo servidor, que conta o clique e segue para o app. base = endereço de ritual-relatorio. */
export async function linksDoEmail(segredo: string, base: string, user: string, mes: string) {
  const um = async (d: Destino) => `${base}?c=${user}.${mes}.${d}.${await assinar(segredo, `${user}|${mes}|${d}`)}`;
  const sig = await assinar(segredo, `${user}|sair`);
  return { links: { app: await um('app'), planos: await um('planos'), seumes: await um('seumes') }, sair: `${PAGINA_SAIR}#${user}.${sig}`, saiUmClique: `${base}?s=${user}.${sig}` };
}
/** Confere o token de um clique. Devolve quem, que mês e para onde; null se não for um link nosso. */
export async function lerClique(segredo: string, token: string): Promise<{ user: string; mes: string; destino: Destino } | null> {
  const [user, mes, destino, sig] = token.split('.');
  if (!UUID.test(user ?? '') || !/^\d{4}-\d{2}$/.test(mes ?? '') || !(destino in DESTINOS) || !sig) return null;
  return sig === (await assinar(segredo, `${user}|${mes}|${destino}`)) ? { user, mes, destino: destino as Destino } : null;
}
/** Confere o token de "não quero mais receber". */
export async function lerSair(segredo: string, token: string): Promise<string | null> {
  const [user, sig] = token.split('.');
  return UUID.test(user ?? '') && sig && sig === (await assinar(segredo, `${user}|sair`)) ? user : null;
}

/** Um mês de mentira, para o teste do e-mail que ela manda para si e para o teste de desenho. */
export function dadosDeExemplo(nome = 'Ana'): Dados {
  const d: Dados = {
    v: 1, mes: '2027-02', nomeMes: 'fevereiro de 2027', nome, dias: 21,
    areas: [
      { id: 'treino', titulo: 'Treino', dias: 12, linhas: [{ rotulo: 'Treinos', valor: '12' }, { rotulo: 'Tempo em treino', valor: '9 h 40 min' }, { rotulo: 'Modalidade mais frequente', valor: 'Musculação' }, { rotulo: 'Dias com registro', valor: '12' }] },
      { id: 'dieta', titulo: 'Dieta', dias: 18, linhas: [{ rotulo: 'Dias com refeição registrada', valor: '18' }, { rotulo: 'Calorias, média dos dias registrados', valor: '2.040 kcal' }, { rotulo: 'Dias com registro', valor: '18' }] }
    ],
    fora: [],
    cruzamento: { id: 'treino-dieta', titulo: 'Treino e alimentação', areas: ['treino', 'dieta'], fato: 'Nos 11 dias com treino e refeições registradas, a média foi de 2.210 kcal; nos 7 dias sem treino, 1.820 kcal.' },
    teasers: [{ id: 'treino-agua', titulo: 'Treino e hidratação' }, { id: 'treino-habitos', titulo: 'Treino e hábitos' }],
    recomendado: { plano: 'ia', motivo: 'Seus registros de fevereiro de 2027 já permitem 3 cruzamentos entre áreas. No Ritmo, a IA lê todos, todo mês.' },
    leitura: [], leituraDe: 'regra'
  };
  d.leitura = leituraDeRegra(d);
  return d;
}
