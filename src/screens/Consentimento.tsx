// Tela que aparece quando a política muda ou a autorização foi retirada.
import { Acao } from '../ui/acao';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { db } from '../db/db';
import { aceitar } from '../domain/consentimento';
import { levarDados } from '../domain/levar-dados';
import { apagarConta } from '../sync/services';
import { signOut, useSync } from '../sync/sync';
import { toast } from '../state/store';
import { Aceite } from '../ui/Aceite';
import { Wordmark } from '../ui/Brand';
import { useConfirm } from '../ui/ui';

export function Consentimento({ retirado }: { retirado: boolean }) {
  const [ok, setOk] = useState(false);
  const [confirmEl, ask] = useConfirm();
  const session = useSync((s) => s.session);
  const erro = (e: any) => toast(e.message, undefined, 'error');
  return (
    <div className="screen no-nav" data-testid="consentimento">
      <div className="hero" style={{ paddingTop: 24 }}>
        <Wordmark />
        <h1 style={{ marginTop: 28, fontSize: 40 }}>{retirado ? 'Autorização' : 'Seus dados,'}<b>{retirado ? 'retirada' : 'sua decisão'}</b></h1>
        <p>{retirado ? 'A IA, as integrações e os lembretes estão desligados. Seus registros continuam guardados até você excluir a conta. Para voltar a usar, autorize de novo.'
          : 'A política de privacidade foi atualizada e agora há termos de uso. Leia e confirme para continuar.'}</p>
      </div>
      <div className="stack">
        <Aceite on={ok} onChange={setOk} />
        <Acao className="btn btn-ink btn-block" disabled={!ok} data-testid="aceitar" onClick={() => aceitar().catch(erro)}>Continuar no Rittu</Acao>
        <Acao className="btn btn-line btn-block" data-testid="levar-dados" onClick={() => levarDados(false).catch(erro)}><Download size={17} />Baixar meus dados</Acao>
        {session && (
          <Acao className="btn btn-ghost btn-block" onClick={async () => {
            if (!(await ask({ title: 'Excluir sua conta?', text: 'Apaga seus registros, fotos e documentos da nuvem e deste aparelho. Não dá para desfazer.', ok: 'Excluir definitivamente', danger: true }))) return;
            try { await apagarConta(); await signOut().catch(() => undefined); await db.delete(); location.reload(); } catch (e: any) { erro(e); }
          }}>Excluir minha conta</Acao>
        )}
      </div>
      {confirmEl}
    </div>
  );
}
