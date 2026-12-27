// Trazer o plano que um profissional fez: de que aplicativo ele vem, o arquivo ou os prints, e o texto para conferir.
// Serve na entrada (o texto fica no rascunho) e na tela de plano de cada área.
import { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import type { Acompanhamento, AreaAcomp } from '../db/types';
import { APPS_DE_PLANO, MAX_ARQUIVOS, appDePlano } from '../domain/apps-plano';
import { cortesiaPara, iaPara, porQueSemIA } from '../domain/ai';
import { lerPlano } from '../domain/plano-ler';
import { ACOMP, MAX_TEXTO } from '../domain/modulos';
import { useRecursos } from '../sync/recursos';
import { useSync } from '../sync/sync';
import { Opts } from './campos';

export type PlanoTrazido = Pick<Acompanhamento, 'app' | 'appNome' | 'plano'>;

export function TrazerPlano({ area, value, onChange, onLendo, onFora }: { area: AreaAcomp; value: PlanoTrazido; onChange: (x: PlanoTrazido | ((antes: PlanoTrazido) => PlanoTrazido)) => void; onLendo?: (lendo: boolean) => void; /** A pessoa saiu da tela durante a leitura: guarda o texto mesmo assim. */ onFora?: (texto: string) => Promise<void> }) {
  const file = useRef<HTMLInputElement>(null);
  const naTela = useRef(true);
  useEffect(() => { naTela.current = true; return () => { naTela.current = false; }; }, []);
  const [lendo, setLendo] = useState(false);
  const [msg, setMsg] = useState<{ t: string; erro?: boolean }>();
  useRecursos((r) => r.cortesia); useRecursos((r) => r.plano); useSync((s) => s.session); // refaz a conta de quem pode ler
  const apps = APPS_DE_PLANO[area], app = appDePlano(area, value.app), pode = iaPara(area);
  const ler = async (fs: File[]) => {
    if (!fs.length) return;
    setLendo(true); onLendo?.(true); setMsg(undefined);
    try {
      const r = await lerPlano(area, fs);
      if (!naTela.current && onFora) { await onFora(r.texto); return; }
      // O que a pessoa digitou enquanto a leitura corria continua lá.
      onChange((a) => ({ ...a, plano: [a.plano?.trim(), r.texto].filter(Boolean).join('\n\n') }));
      setMsg({ t: r.aviso });
    } catch (e: any) { setMsg({ t: e.message, erro: true }); }
    finally { setLendo(false); onLendo?.(false); if (file.current) file.current.value = ''; }
  };
  return (
    <div className="tp" data-testid={`tp-${area}`}>
      {apps.length > 0 && <>
        <span className="label">De onde vem o seu plano?</span>
        <Opts label="De onde vem o seu plano" value={value.app} onChange={(id) => onChange((a) => ({ ...a, app: id, appNome: id === 'outro' ? a.appNome : undefined }))} cols={2} options={apps.map((a) => [a.id, a.nome] as [string, string])} />
        {value.app === 'outro' && <input className="tp-qual" value={value.appNome ?? ''} maxLength={40} onChange={(e) => onChange((a) => ({ ...a, appNome: e.target.value }))} placeholder="Qual aplicativo?" aria-label="Qual aplicativo" data-testid={`tp-qual-${area}`} />}
        {app && <p className="tp-dica" data-testid={`tp-dica-${area}`}>{app.dica}</p>}
      </>}
      <button type="button" className={`btn ${value.plano?.trim() ? 'btn-soft tp-contorno' : 'btn-ink'} btn-block tp-enviar`} disabled={lendo || !pode} onClick={() => file.current?.click()} data-testid={`tp-enviar-${area}`}><FileUp size={18} />{lendo ? 'Lendo o plano…' : 'Enviar PDF, foto ou prints'}</button>
      <input ref={file} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => void ler(Array.from(e.target.files ?? []))} data-testid={`tp-arquivo-${area}`} />
      <p className="field-hint">{pode ? `Até ${MAX_ARQUIVOS} por vez. ${cortesiaPara(area) ? 'Seu plano inclui trazer um plano por área com a ajuda da IA.' : 'A leitura leva cerca de um minuto.'}` : `${porQueSemIA(area)} Você também pode colar o texto abaixo.`}</p>
      {msg && <p className={`tp-msg ${msg.erro ? 'erro' : ''}`} role="status" data-testid={`tp-msg-${area}`}>{msg.t}</p>}
      <label className="label" htmlFor={`plano-${area}`}>Plano recebido</label>
      <textarea id={`plano-${area}`} className="pf-text tp-texto" value={value.plano ?? ''} onChange={(e) => { const plano = e.target.value; onChange((a) => ({ ...a, plano })); }} placeholder={ACOMP[area].colar} data-testid={`plano-texto-${area}`} />
      {(value.plano?.length ?? 0) > MAX_TEXTO && <p className="tp-msg erro" role="status">O texto passou de 20 mil caracteres e o fim não iria para o app. Deixe só a parte que vale agora.</p>}
    </div>
  );
}
