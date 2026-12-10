/** Mensagem de erro para ela: o que houve e o que fazer. As nossas (em português) passam como estão. */
export function erroClaro(msg: string): string {
  const m = msg ?? '';
  if (/failed to fetch|networkerror|load failed|network request/i.test(m)) return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  if (/timeout|timed out|aborted/i.test(m)) return 'A resposta demorou demais. Tente de novo.';
  if (/jwt|unauthorized|refresh token|(status|http|error|code)\D{0,12}40[13]\b/i.test(m)) return 'Sua entrada expirou. Saia e entre de novo com Google, em Ajustes.';
  if (/non-2xx|edge function|internal server|(status|http|error|code)\D{0,12}50\d\b|unexpected token|undefined|cannot read|violates|permission denied/i.test(m)) return 'Não deu certo do lado do servidor. Tente de novo em alguns minutos.';
  return m || 'Não deu certo. Tente de novo.';
}
