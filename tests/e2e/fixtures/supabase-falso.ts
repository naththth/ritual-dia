// Banco de mentira para a função ritual-jogo rodar no teste, com o mesmo código que vai para o servidor. Só dados fictícios.
export const createClient = () => {
  const banco = (globalThis as any).__bancoDoJogo;
  const ler = (r: any, c: string) => (c.startsWith('data->>') ? r.data?.[c.slice(7)] : r[c]);
  const consulta = () => {
    const filtros: ((r: any) => boolean)[] = [];
    let um = false;
    const q: any = {
      select: () => q, limit: () => q,
      eq: (c: string, v: unknown) => (filtros.push((r) => ler(r, c) === v), q),
      neq: (c: string, v: unknown) => (filtros.push((r) => ler(r, c) !== v), q),
      in: (c: string, v: unknown[]) => (filtros.push((r) => v.includes(ler(r, c))), q),
      maybeSingle: () => ((um = true), q),
      then: (ok: any, nao: any) => {
        const d = [...banco.linhas.values()].filter((r: any) => filtros.every((f) => f(r)));
        return Promise.resolve({ data: um ? d[0] ?? null : d, error: null }).then(ok, nao);
      }
    };
    return q;
  };
  const gravar = (a: any) => { banco.jogo = { estado: a.p_estado, versao: a.p_versao + 1 }; if (a.p_livre) banco.livre = a.p_livre; };
  return {
    auth: { getUser: async () => ({ data: { user: { id: banco.uid } } }) },
    from: () => consulta().eq('user_id', banco.uid).eq('deleted', false),
    rpc: async (nome: string, a: any) => {
      if (nome === 'jogo_ler') return { data: banco.jogo && structuredClone(banco.jogo), error: null };
      if (nome === 'jogo_gravar') { gravar(a); return { data: true, error: null }; }
      if (nome === 'jogo_resgatar') { gravar(a); banco.resgates.push({ id: `r${banco.resgates.length + 1}`, pedido_em: new Date().toISOString(), cupom: null, ...a.p_resgate }); return { data: true, error: null }; }
      if (nome === 'jogo_plano') return { data: banco.plano, error: null };
      if (nome === 'pode_usar') return { data: ['dona', 'ia', 'ia_mais', 'ilimitado'].includes(banco.plano), error: null };
      return { data: null, error: { message: 'desconhecida' } };
    }
  };
};
