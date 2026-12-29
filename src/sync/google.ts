// Login com Google que volta direto para o app. Pelo Supabase, a tela do Google mostrava o endereço do servidor; assim, mostra o da Rittu.
// O Google devolve a prova de quem é a pessoa depois do # do endereço; o Supabase confere a prova e abre a sessão.
const CLIENTE = '58855969573-vtsf6uacidcem15madglh5b53jq40p3c.apps.googleusercontent.com';
/** Só onde o endereço de volta está cadastrado no Google Cloud. Fora daqui, o login segue pelo Supabase. */
const CASA = 'https://app.rittuapp.com.br';
const CHAVE = 'rittu:login', VALE = 15 * 60_000;

export type Volta = { token: string; nonce: string } | { erro: string };
const sorteio = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
const resumo = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (b) => b.toString(16).padStart(2, '0')).join('');

export const loginDireto = (origem: string) => origem === CASA;

/** A ida anterior não voltou (o Google recusou ou a pessoa desistiu lá): a próxima vai pelo Supabase, para ninguém ficar do lado de fora. */
export function idaSemVolta(agora = Date.now()): boolean {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null'); localStorage.removeItem(CHAVE);
    return !!g && agora - g.em < VALE;
  } catch { return false; }
}

export async function irAoGoogle() {
  const nonce = sorteio(), state = sorteio();
  localStorage.setItem(CHAVE, JSON.stringify({ nonce, state, em: Date.now() }));
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: CLIENTE, redirect_uri: `${CASA}/`, response_type: 'id_token', scope: 'openid email profile', nonce: await resumo(nonce), state, prompt: 'select_account'
  })}`);
}

/** Lê a volta do Google. Só vale se foi este aparelho que pediu, há pouco: o `state` tem de ser o mesmo que saiu daqui. */
export function lerVolta(hash: string, guardado: string | null, agora: number): Volta | undefined {
  const h = new URLSearchParams(hash.replace(/^#/, '')), state = h.get('state'), token = h.get('id_token');
  if (!state || !(token || h.get('error'))) return undefined;
  let g: { nonce?: string; state?: string; em?: number } | null = null;
  try { g = JSON.parse(guardado ?? 'null'); } catch { /* guardado estragado: trata como volta vencida */ }
  if (!g?.nonce || g.state !== state || agora - (g.em ?? 0) > VALE) return { erro: 'vencido' };
  return token ? { token, nonce: g.nonce } : { erro: h.get('error')! };
}

let volta: Volta | undefined;
// Roda ao carregar, antes de as rotas lerem o #: a prova sai do endereço e do histórico na hora.
if (typeof window !== 'undefined' && loginDireto(window.location.origin)) {
  let guardado: string | null = null;
  try { guardado = localStorage.getItem(CHAVE); } catch { /* sem armazenamento: a volta conta como vencida, e a pessoa toca em Entrar de novo */ }
  volta = lerVolta(window.location.hash, guardado, Date.now());
  if (volta) {
    const instalado = window.matchMedia?.('(display-mode: standalone)').matches;
    window.history.replaceState(null, '', `${window.location.pathname}${instalado ? '?app=1' : ''}#/`);
    try { localStorage.removeItem(CHAVE); } catch { /* idem */ }
  }
}
/** Entrega a volta uma vez só. */
export const pegarVolta = () => { const v = volta; volta = undefined; return v; };
