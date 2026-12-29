// O relatório do mês da própria pessoa (supabase/sql/relatorio.sql, meu_relatorio). Só quem está no Começo tem um; para os outros, nada aparece.
import { useEffect, useState } from 'react';
import type { Dados } from '../domain/relatorio';
import { supabase, useSync } from './sync';

const teste = () => (typeof window !== 'undefined' ? (window as any).__RITUAL_TEST_RELATORIO as Dados | null | undefined : undefined);

/** Lê o último relatório. undefined = ainda carregando; null = não há. */
export function useMeuRelatorio(): Dados | null | undefined {
  const sessao = useSync((s) => s.session?.user.id);
  const [d, setD] = useState<Dados | null | undefined>(() => (teste() === undefined ? undefined : teste()));
  useEffect(() => {
    if (teste() !== undefined) return;
    if (!sessao || !supabase) { setD(null); return; }
    let vivo = true;
    void Promise.resolve(supabase.rpc('meu_relatorio')).then(({ data, error }) => { if (vivo) setD(!error && data && data.v === 1 ? (data as Dados) : null); }, () => { if (vivo) setD(null); });
    return () => { vivo = false; };
  }, [sessao]);
  return d;
}

/** Ajustes, Privacidade: receber o relatório do mês e as novidades por e-mail. undefined = ainda não sei. */
export function useReceberEmail(): [boolean | undefined, (v: boolean) => Promise<void>] {
  const sessao = useSync((s) => s.session?.user.id);
  const [v, setV] = useState<boolean | undefined>();
  useEffect(() => {
    if (!sessao || !supabase) { setV(undefined); return; }
    let vivo = true;
    void Promise.resolve(supabase.rpc('meu_email_novidades')).then(({ data, error }) => { if (vivo && !error && typeof data === 'boolean') setV(data); }, () => undefined);
    return () => { vivo = false; };
  }, [sessao]);
  const mudar = async (novo: boolean) => {
    if (!supabase) return;
    const antes = v; setV(novo);
    const { error } = await supabase.rpc('mudar_email_novidades', { p_recebe: novo });
    if (error) { setV(antes); throw new Error('Não consegui mudar agora. Tente de novo.'); }
  };
  return [v, mudar];
}
