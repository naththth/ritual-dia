// Toque num botão de IA quando ela não está disponível: no plano sem IA, leva à tela dos planos; senão, diz o que falta.
import { toast } from '../state/store';
import { semIANoPlano } from '../domain/planos';
import { useRecursos } from '../sync/recursos';

export function avisarSemIA(quem: string) {
  if (semIANoPlano(useRecursos.getState().plano)) { window.location.hash = '#/planos'; return; }
  toast(`Entre com Google e conecte-se para falar com ${quem}.`, undefined, 'error');
}
