// Anota falhas do app na tabela app_errors, para o monitor perceber quando algo está quebrando.
// Vai só a mensagem do erro (sem dados dos registros), no máximo 5 por abertura, e falha em silêncio.
import { supabase } from './sync';
import { anotarMarco, areaDaRota, areaSemSaude, useMedicao } from './uso';

const enviados = new Set<string>();

/** A área em que falhou vai junto, com Cuidados, Mente, Ciclo e Peso numa só, para não dizer nada de saúde de ninguém. Só com a medição ligada: sem ela, o erro vai sem lugar. */
const onde = () => (useMedicao.getState().ligada ? ` ${areaSemSaude(areaDaRota(window.location.hash.replace(/^#/, '').split('?')[0] || '/'))}` : '');

export function anotarErro(origem: string, erro: unknown) {
  const message = String((erro as Error)?.message ?? erro ?? '').slice(0, 500);
  if (/failed to fetch|load failed|networkerror|resizeobserver|aborterror/i.test(message)) return; // rede e avisos do navegador não são falha do app
  if (!supabase || !message || enviados.size >= 5 || enviados.has(message) || !navigator.onLine) return;
  enviados.add(message);
  const sb = supabase, area = onde();
  if (origem === 'tela' && area) anotarMarco('erro', area.trim());
  void sb.auth.getSession().then(({ data }) => (data.session ? sb.from('app_errors').insert({ source: `${origem}${area}`.slice(0, 40), message }) : null)).then(undefined, () => undefined);
}

export function vigiarErros() {
  window.addEventListener('error', (e) => anotarErro('janela', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => anotarErro('promessa', e.reason));
}
