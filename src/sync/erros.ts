// Anota falhas do app na tabela app_errors, para o monitor perceber quando algo está quebrando.
// Vai só a mensagem do erro (sem dados dos registros), no máximo 5 por abertura, e falha em silêncio.
import { supabase } from './sync';

const enviados = new Set<string>();

export function anotarErro(origem: string, erro: unknown) {
  const message = String((erro as Error)?.message ?? erro ?? '').slice(0, 500);
  if (/failed to fetch|load failed|networkerror|resizeobserver|aborterror/i.test(message)) return; // rede e avisos do navegador não são falha do app
  if (!supabase || !message || enviados.size >= 5 || enviados.has(message) || !navigator.onLine) return;
  enviados.add(message);
  const sb = supabase;
  void sb.auth.getSession().then(({ data }) => (data.session ? sb.from('app_errors').insert({ source: origem, message }) : null)).then(undefined, () => undefined);
}

export function vigiarErros() {
  window.addEventListener('error', (e) => anotarErro('janela', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => anotarErro('promessa', e.reason));
}
