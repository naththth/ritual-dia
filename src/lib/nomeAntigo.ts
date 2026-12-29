// Parte das funções do servidor ainda escreve o nome antigo do app e dos planos. O que chega de lá passa por aqui antes de aparecer.
export const comNomeNovo = <T>(v: T): T => {
  if (typeof v === 'string') return v.replace('planos IA, IA Mais e Ilimitado', 'planos Ritmo, Rito e Rito Livre').replace('plano Completo', 'plano Rotina').replace('plano Grátis', 'plano Começo').replace(/\bRitual(?= d[ae] (?:manhã|noite))/g, 'Rittu').replace(/\b([NnDd]?)([Oo]) Ritual\b/g, (_, c, o) => `${c}${o === 'O' ? 'A' : 'a'} Rittu`).replace(/^Ritual$/, 'Rittu') as T;
  if (Array.isArray(v)) return v.map(comNomeNovo) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, comNomeNovo(x)])) as T;
  return v;
};
