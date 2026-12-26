// Em Ajustes, só para quem administra: liberar um e-mail, mandar o convite e retirar.
import { useEffect, useState } from 'react';
import { Copy, UserPlus } from 'lucide-react';
import { convidar, desconvidar, listarConvites, textoDoConvite, type Convite } from '../sync/convites';
import { useConfirm } from '../ui/ui';
import { toast } from '../state/store';

export function Convites() {
  const [lista, setLista] = useState<Convite[]>();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmEl, ask] = useConfirm();
  const erro = (e: any) => toast(e.message, undefined, 'error');
  const carregar = () => listarConvites().then(setLista).catch(erro);
  useEffect(() => { void carregar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const liberar = async () => {
    setBusy(true);
    try { await convidar(email.trim().toLowerCase()); setEmail(''); await carregar(); } catch (e) { erro(e); } finally { setBusy(false); }
  };
  const copiar = async (e: string) => {
    try { await navigator.clipboard.writeText(textoDoConvite(e)); toast('Convite copiado', undefined, 'default', { important: true }); }
    catch { toast('Não consegui copiar o convite.', undefined, 'error'); }
  };
  return (
    <div data-testid="convites">
      <p className="small" style={{ marginTop: 0 }}>Só entra quem tem o e-mail nesta lista, com a conta Google desse e-mail. A IA de quem entra é paga por você, com limite diário por pessoa.</p>
      <form onSubmit={(e) => { e.preventDefault(); void liberar(); }}>
        <label className="label" htmlFor="convite-email">E-mail Google da pessoa</label>
        <input id="convite-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="convite-email" />
        <button type="submit" className="btn btn-ink btn-block" style={{ marginTop: 10 }} disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())} data-testid="convite-criar"><UserPlus size={17} />{busy ? 'Liberando…' : 'Convidar'}</button>
      </form>
      {lista && !lista.length && <p className="small muted">Ninguém convidado ainda.</p>}
      {lista?.map((c) => (
        <div key={c.email} className="convite" data-testid="convite-linha">
          <b>{c.email}</b>
          <span className="small muted">{c.entrou ? 'Já entrou' : 'Ainda não entrou'}</span>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn btn-soft btn-sm" onClick={() => void copiar(c.email)}><Copy size={15} />Copiar convite</button>
            <button className="link small" onClick={async () => {
              const text = c.entrou ? 'A pessoa deixa de usar a IA e as integrações pagas. A conta e os registros dela continuam, e só ela pode apagar.' : 'Esse e-mail não vai conseguir criar conta.';
              if (!(await ask({ title: 'Retirar o convite?', text, ok: 'Retirar', danger: true }))) return;
              try { await desconvidar(c.email); await carregar(); } catch (e) { erro(e); }
            }}>Retirar</button>
          </div>
        </div>
      ))}
      {confirmEl}
    </div>
  );
}
