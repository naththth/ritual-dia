// Toque num botão de IA quando ela não está disponível: no plano gratuito, leva à tela que explica; senão, diz o que falta.
import { toast } from '../state/store';
import { useRecursos } from '../sync/recursos';

export function avisarSemIA(quem: string) {
  if (useRecursos.getState().plano === 'gratis') { window.location.hash = '#/ia'; return; }
  toast(`Entre com Google e conecte-se para falar com ${quem}.`, undefined, 'error');
}
