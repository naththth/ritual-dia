// A semana da dieta tem 7 dias: quem não treina no domingo também come no domingo.
// A IA às vezes pula o dia sem treino; aqui o que faltou é completado antes de a pessoa ver o rascunho.
type Dia = Record<string, string | null>;
export interface RascunhoDieta { refeicoes?: { key: string }[]; week?: Record<string, Dia>; dias_livres?: number[]; [k: string]: unknown }

const DIAS = [1, 2, 3, 4, 5, 6, 7];
/** Vai no contexto do pedido. Com o plano de um profissional não vai: ali se passa só o que está escrito. */
export const REGRA_DA_SEMANA = 'week precisa ter os 7 dias, de "1" (segunda) a "7" (domingo), cada um com todas as refeições. Dia sem treino também tem refeições. Só deixe um dia sem refeições se a pessoa pedir, e nesse caso liste o número dele em "dias_livres" (ex.: [7]).';

const livresDe = (r: RascunhoDieta) => (Array.isArray(r.dias_livres) ? r.dias_livres.map(Number).filter((d) => DIAS.includes(d)) : []);

/** Preenche dia vazio com o de dois dias antes, para manter a alternância; se também estiver vazio, com o mais próximo antes dele. */
export function completarSemana(r: RascunhoDieta): { plano: RascunhoDieta; copias: Record<number, number> } {
  const chaves = new Set((r.refeicoes ?? []).map((m) => m.key));
  const tem = (d: number) => Object.values(r.week?.[String(d)] ?? {}).some((k) => k != null && chaves.has(String(k)));
  const livres = livresDe(r);
  const week: Record<string, Dia> = { ...(r.week ?? {}) };
  const copias: Record<number, number> = {};
  for (const d of DIAS) {
    if (tem(d) || livres.includes(d)) continue;
    const de = [2, 1, 3, 4, 5, 6].map((n) => ((d - n + 6) % 7) + 1).find(tem);
    if (!de) continue;
    week[String(d)] = { ...r.week![String(de)] };
    copias[d] = de;
  }
  return { plano: { ...r, week }, copias };
}

/** Junta o ajuste ao rascunho dia a dia: se a IA devolve só o domingo, os outros seis continuam. */
export function juntarAjuste(atual: RascunhoDieta, alt: RascunhoDieta): RascunhoDieta {
  const out: RascunhoDieta = { ...atual, ...alt };
  if (Array.isArray(alt.refeicoes)) {
    const novas = new Set(alt.refeicoes.map((m) => m.key));
    out.refeicoes = [...alt.refeicoes, ...(atual.refeicoes ?? []).filter((m) => !novas.has(m.key))];
  }
  const cheio = (d: number) => Object.values(alt.week?.[String(d)] ?? {}).some(Boolean);
  // Dia devolvido vazio num ajuste foi esvaziado de propósito.
  const vazios = DIAS.filter((d) => alt.week?.[String(d)] && !cheio(d));
  out.dias_livres = [...new Set([...livresDe(Array.isArray(alt.dias_livres) ? alt : atual), ...vazios])].filter((d) => !cheio(d));
  out.week = { ...(atual.week ?? {}), ...(alt.week ?? {}) };
  for (const d of out.dias_livres) out.week[String(d)] = {};
  // Refeição que nenhum dia usa mais não vira favorita.
  if (Array.isArray(alt.refeicoes)) {
    const novas = new Set(alt.refeicoes.map((m) => m.key));
    const usadas = new Set(Object.values(out.week).flatMap((x) => Object.values(x ?? {})));
    out.refeicoes = out.refeicoes!.filter((m) => novas.has(m.key) || usadas.has(m.key));
  }
  return out;
}
