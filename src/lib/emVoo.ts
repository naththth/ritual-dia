/** Pedido igual a um que ainda não voltou espera a mesma resposta, em vez de sair de novo. */
export function emVoo() {
  const abertos = new Map<string, Promise<unknown>>();
  return <T,>(chave: string, fazer: () => Promise<T>): Promise<T> => {
    const ja = abertos.get(chave);
    if (ja) return ja as Promise<T>;
    const p = fazer().finally(() => { if (abertos.get(chave) === p) abertos.delete(chave); });
    abertos.set(chave, p);
    return p;
  };
}
