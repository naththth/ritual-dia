// Toque num botão de IA quando ela não está disponível: no plano sem IA, leva à tela dos planos; senão, diz o que falta.
import { toast } from '../state/store';
import { semIANoPlano } from '../domain/planos';
import type { AreaAcomp } from '../db/types';
import { useRecursos } from '../sync/recursos';

/** Plano sem IA (e sem dia livre): as telas não oferecem nem citam o que ele não tem. */
export const useSemIA = () => useRecursos((r) => semIANoPlano(r.plano) && !r.livre);
/** Cortesia de montar aberta nesta área: a IA cria um plano com a pessoa, uma vez. Só treino e dieta (a de pele só lê o plano do dermatologista). */
export const useCortesia = (area: string) => useRecursos((r) => semIANoPlano(r.plano) && !r.livre && area !== 'pele' && !!r.cortesia?.includes(area as AreaAcomp));

export function avisarSemIA(quem: string) {
  if (semIANoPlano(useRecursos.getState().plano)) { window.location.hash = '#/planos'; return; }
  toast(`Entre com Google e conecte-se para falar com ${quem}.`, undefined, 'error');
}
