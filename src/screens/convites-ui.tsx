// Em Ajustes, só para quem administra: liberar um e-mail, mandar o convite e retirar.
import { Acao } from '../ui/acao';
import { useEffect, useState } from 'react';
import { Copy, UserPlus } from 'lucide-react';
import { apagarPedido, convidar, desconvidar, listarConvites, listarPedidos, textoDoConvite, type Convite, type Pedido } from '../sync/convites';
import { TODOS, moduloInfo } from '../domain/modulos';
import type { ModuleId } from '../db/types';
import { useConfirm } from '../ui/ui';
import { toast } from '../state/store';

export function Convites() {
  const [lista, setLista] = useState<Convite[]>();
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmEl, ask] = useConfirm();
  const erro = (e: any) => toast(e.message, undefined, 'error');
  // Sem a lista de espera no banco (pedidos.sql ainda não rodou), a parte dos pedidos só não aparece.
  const carregar = () => Promise.all([listarConvites().then(setLista).catch(erro), listarPedidos().then(setPedidos).catch((e) => console.error(e))]);
  useEffect(() => { void carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const liberar = async () => {
    setBusy(true);
    try { await convidar(email.trim().toLowerCase()); setEmail(''); await carregar(); } catch (e) { erro(e); } finally { setBusy(false); }
  };
  const copiar = async (e: string) => {
    try { await navigator.clipboard.writeText(textoDoConvite(e)); toast('Convite copiado', undefined, 'default', { important: true }); }
    catch { toast('Não consegui copiar o convite.', undefined, 'error'); }
  };
  const fila = pedidos.filter((p) => !p.convidado);
  return (
    <div data-testid="convites">
      <p className="small" style={{ marginTop: 0 }}>Só entra quem tem o e-mail nesta lista, com a conta Google desse e-mail. São 14 dias com tudo liberado, com a IA paga por você e limite diário por pessoa. Depois, a pessoa segue no plano Começo.</p>
      <form onSubmit={(e) => { e.preventDefault(); void liberar(); }}>
        <label className="label" htmlFor="convite-email">E-mail Google da pessoa</label>
        <input id="convite-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="convite-email" />
        <button type="submit" className="btn btn-ink btn-block" style={{ marginTop: 10 }} disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())} data-testid="convite-criar"><UserPlus size={17} />{busy ? 'Liberando…' : 'Convidar'}</button>
      </form>
      {fila.length > 0 && <section data-testid="pedidos">
        <h3 className="label">Pedidos pelo site: {fila.length} na fila</h3>
        {fila.map((p, i) => (
          <div key={p.email} className="convite" data-testid="pedido-linha">
            <b>{i + 1}. {p.email}</b>
            <span className="small muted">{new Date(p.pedido_em).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}{p.areas.length ? ` - ${p.areas.filter((a) => TODOS.includes(a as ModuleId)).map((a) => moduloInfo(a as ModuleId).curto).join(', ')}` : ''}</span>
            {p.indicado_por && <span className="small">Indicação de {p.indicado_por}</span>}
            <div className="row wrap" style={{ gap: 8 }}>
              <Acao className="btn btn-soft btn-sm" disabled={busy} data-testid="pedido-convidar" onClick={async () => { setBusy(true); try { await convidar(p.email); await carregar(); } catch (e) { erro(e); } finally { setBusy(false); } }}><UserPlus size={15} />Convidar</Acao>
              <Acao className="link small" data-testid="pedido-apagar" onClick={async () => {
                if (!(await ask({ title: 'Apagar o pedido?', text: 'A pessoa sai da fila e os dados do pedido são apagados.', ok: 'Apagar', danger: true }))) return;
                try { await apagarPedido(p.email); await carregar(); } catch (e) { erro(e); }
              }}>Apagar</Acao>
            </div>
          </div>
        ))}
        <h3 className="label">Convidados</h3>
      </section>}
      {lista && !lista.length && <p className="small muted">Ninguém convidado ainda.</p>}
      {lista?.map((c) => (
        <div key={c.email} className="convite" data-testid="convite-linha">
          <b>{c.email}</b>
          <span className="small muted">{c.entrou ? 'Já entrou' : 'Ainda não entrou'}</span>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn btn-soft btn-sm" onClick={() => void copiar(c.email)}><Copy size={15} />Copiar convite</button>
            <Acao className="link small" onClick={async () => {
              const text = c.entrou ? 'A pessoa deixa de usar a IA e as integrações pagas. A conta e os registros dela continuam, e só ela pode apagar.' : 'Esse e-mail não vai conseguir criar conta.';
              if (!(await ask({ title: 'Retirar o convite?', text, ok: 'Retirar', danger: true }))) return;
              try { await desconvidar(c.email); await carregar(); } catch (e) { erro(e); }
            }}>Retirar</Acao>
          </div>
        </div>
      ))}
      {confirmEl}
    </div>
  );
}
