// Retirar a autorização (LGPD, art. 8º, § 5º): para tudo o que trata dados sozinho. Os registros ficam guardados
// até ela baixar ou excluir a conta.
import { get, update } from '../db/db';
import { supabase, syncNow, useSync } from '../sync/sync';
import { disablePush } from '../sync/services';
import { desconectar } from '../sync/conexoes';
import { cancelarLink, linksDisponiveis, listarLinks } from '../sync/links';
import { POLITICA } from './jornada';

export async function retirarConsentimento() {
  const s = await get<'settings'>('settings');
  if (!s) return;
  const sessao = useSync.getState().session;
  if (sessao && !navigator.onLine) throw new Error('Para retirar a autorização é preciso estar com internet.');
  if (linksDisponiveis()) for (const l of await listarLinks()) if (!l.cancelado) await cancelarLink(l.id);
  if (sessao && supabase) {
    for (const servico of ['intervals', 'todoist', 'hevy', 'agenda', 'google_tasks'] as const) await desconectar(servico);
    const { error } = await supabase.from('push_subs').delete().eq('user_id', sessao.user.id);
    if (error) throw new Error('Não consegui desligar os lembretes. Tente de novo.');
    await disablePush().catch(() => undefined);
  }
  await update<'settings'>('settings', {
    semIA: true,
    intervals: { ...s.intervals, connected: false },
    conexoes: {},
    consent: { at: s.consent?.at ?? Date.now(), v: s.consent?.v ?? POLITICA, revogado: Date.now(), iaDesligada: !!s.semIA }
  });
  if (sessao) await syncNow();
}

export async function aceitar() {
  const s = await get<'settings'>('settings');
  await update<'settings'>('settings', { consent: { at: Date.now(), v: POLITICA }, ...(s?.consent?.revogado ? { semIA: !!s.consent.iaDesligada } : {}) });
}
