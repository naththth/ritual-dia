// Como a IA escreve para ela (princípios do Inglês Técnico Simplificado, adaptados ao português).
// Vai junto de cada pedido, para valer em todas as especialistas. Mesmos nomes das telas.

/** Tarefas em que o texto é editorial ou de acolhimento: só frase curta e clareza. */
const LEVE = new Set(['mind_coach', 'mind_care', 'ritual_am', 'ritual_pm', 'ia_pessoal']);
/** Leituras de documento e foto: devolvem dados, não conversa. */
const SEM_TEXTO = new Set(['label_read', 'doc_read', 'product_read', 'plate_read', 'captura', 'plano_ler', 'post_read', 'ia_aprender']);

const COMPLETA = [
  'Estas regras valem para todo texto que ela vai ler e prevalecem sobre o tamanho pedido em frases.',
  'Instrução com até 20 palavras; explicação com até 25. Uma instrução por frase.',
  'Comece pelo que fazer; o motivo vem na frase seguinte. Se houver condição, ela abre a frase.',
  'Voz ativa e verbo no lugar de substantivo. Palavra do dia a dia no lugar de termo técnico; se o termo for necessário, explique na primeira vez (ex.: variação cardíaca, VFC).',
  'Um assunto por parágrafo. Não repita o que ela já vê na tela.',
  'Em alerta: primeiro a ação, depois o risco.',
  'Exceção: rascunho de post segue o tom e o tamanho da base dela, sem estas regras.',
  'Use os nomes do app: Hoje, Treino, Dieta, Cuidados, Rotina da manhã, Rotina da noite, Registrar, "Hoje não".'
];
const CURTA = ['Frases de até 25 palavras, claras e acolhedoras, sem termo técnico.'];

export function regrasDeEscrita(task: string): string[] | undefined {
  if (SEM_TEXTO.has(task)) return undefined;
  return LEVE.has(task) ? CURTA : COMPLETA;
}
