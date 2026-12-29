// Mandar o resumo por link e receber o plano de volta. Fica na tela de resumo; no Hoje, só o aviso de que chegou.
import { Acao } from '../ui/acao';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Link2, Share2 } from 'lucide-react';
import { ACOMP } from '../domain/modulos';
import type { Resumo } from '../domain/resumo';
import type { AreaAcomp } from '../db/types';
import { cancelarLink, criarLink, devolucaoNova, esquecerDevolucao, linksDisponiveis, listarLinks, usarDevolucao, type LinkPro } from '../sync/links';
import { get } from '../db/db';
import { useSync } from '../sync/sync';
import { Seg, useConfirm } from '../ui/ui';
import { toast } from '../state/store';

const dia = (s: string) => new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

export function LinkProfissional({ area, resumo }: { area: AreaAcomp; resumo: Resumo }) {
  const session = useSync((s) => s.session);
  const [fora, setFora] = useState<string[]>([]);
  const [para, setPara] = useState('');
  const [dias, setDias] = useState<'7' | '30'>('7');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState<LinkPro[]>();
  const [confirmEl, ask] = useConfirm();
  const pode = linksDisponiveis();
  const carregar = () => { if (linksDisponiveis()) void listarLinks().then((l) => setLinks(l.filter((x) => x.area === area && !x.cancelado))).catch(() => setLinks(undefined)); };
  useEffect(carregar, [area, !!session]); // eslint-disable-line react-hooks/exhaustive-deps
  const secoes = resumo.secoes.filter((s) => !fora.includes(s.titulo));
  const criar = async () => {
    setBusy(true);
    try { setUrl(await criarLink(area, { ...resumo, secoes }, para.trim(), Number(dias) as 7 | 30)); carregar(); }
    catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); }
  };
  const enviar = async () => {
    if (navigator.share) { try { await navigator.share({ title: resumo.titulo, url }); return; } catch (e: any) { if (e?.name === 'AbortError') return; } }
    await copiar();
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(url); toast('Link copiado', undefined, 'default', { important: true }); } catch { toast('Não consegui copiar. Segure o endereço para selecionar.', undefined, 'error'); } };
  return (
    <section className="block b-paper lv no-print" data-testid="link-pro">
      <h2>Mandar por link</h2>
      <p className="small muted" style={{ margin: '0 0 4px' }}>Quem te acompanha vê este resumo sem criar conta e pode devolver o plano por lá. Só enxerga o que você marcar.</p>
      {!pode ? <p className="small">Entre com Google, em Ajustes, para criar um link.</p> : url ? <>
        <p className="lk-url" data-testid="link-url">{url}</p>
        <p className="small muted" style={{ margin: '0 0 10px' }}>Guarde agora: por segurança, o endereço não aparece de novo.</p>
        <div className="row wrap" style={{ gap: 8 }}><Acao className="btn btn-ink btn-sm" onClick={() => enviar()}><Share2 size={16} />Enviar</Acao><button className="btn btn-soft btn-sm" onClick={() => void copiar()}><Copy size={16} />Copiar</button><button className="btn btn-sm btn-ghost" onClick={() => setUrl('')}>Pronto</button></div>
      </> : <>
        <span className="label">O que mostrar</span>
        <div className="chips" role="group" aria-label="O que mostrar">{resumo.secoes.map((s) => <button key={s.titulo} type="button" className={`chip ${fora.includes(s.titulo) ? '' : 'on'}`} aria-pressed={!fora.includes(s.titulo)} onClick={() => setFora((f) => (f.includes(s.titulo) ? f.filter((x) => x !== s.titulo) : [...f, s.titulo]))}>{s.titulo}</button>)}</div>
        <label className="label" htmlFor="lk-para">Para quem <span className="muted small">(opcional)</span></label>
        <input id="lk-para" value={para} maxLength={60} onChange={(e) => setPara(e.target.value)} placeholder="Ex.: Dra. Paula" data-testid="link-para" />
        <span className="label">Vale por</span>
        <Seg value={dias} onChange={setDias} options={[{ id: '7', label: '7 dias' }, { id: '30', label: '30 dias' }]} label="Validade" />
        <Acao className="btn btn-ink btn-block" style={{ marginTop: 14 }} disabled={busy || !secoes.length} onClick={() => criar()} data-testid="link-criar"><Link2 size={17} />{busy ? 'Criando…' : 'Criar link'}</Acao>
        <p className="field-hint">Qualquer pessoa com o endereço consegue abrir. Mande só para quem te atende.</p>
      </>}
      {!!links?.length && <>
        <span className="label">Links criados</span>
        {links.map((l) => <Linha key={l.id} l={l} onMudou={carregar} onCancelar={async () => {
          if (!(await ask({ title: 'Cancelar este link?', text: `Ele para de abrir na hora e o resumo é apagado do servidor.${l.devolucao && !l.usado_em ? ' O plano que chegou por ele também some: use antes, se quiser guardar.' : ''}`, ok: 'Cancelar link', danger: true }))) return;
          try { await cancelarLink(l.id); esquecerDevolucao(); carregar(); } catch (e: any) { toast(e.message, undefined, 'error'); }
        }} />)}
      </>}
      {confirmEl}
    </section>
  );
}

function Linha({ l, onMudou, onCancelar }: { l: LinkPro; onMudou: () => void; onCancelar: () => void }) {
  const venceu = new Date(l.expira_em).getTime() < Date.now();
  return (
    <div className="lk-row" data-testid="link-linha">
      <b>{l.para || 'Sem nome'}</b>
      <span className="small muted">Criado em {dia(l.criado_em)}, {venceu ? 'vencido' : `vale até ${dia(l.expira_em)}`}. {l.visto_em ? `Aberto em ${dia(l.visto_em)}` : 'Ainda não foi aberto'}.</span>
      {l.devolucao && <Devolucao l={l} onMudou={onMudou} />}
      {!venceu && <button className="link small" onClick={onCancelar} data-testid="link-cancelar">Cancelar link</button>}
    </div>
  );
}

function Devolucao({ l, onMudou }: { l: LinkPro; onMudou?: () => void }) {
  const nav = useNavigate();
  const [confirmEl, ask] = useConfirm();
  const usar = async () => {
    const antes = (await get<'settings'>('settings'))?.acomp?.[l.area]?.plano?.trim();
    if (antes && !(await ask({ title: 'Trocar o plano atual?', text: 'O plano que você já tinha recebido nesta área é substituído por este.', ok: 'Trocar' }))) return;
    try { await usarDevolucao(l); esquecerDevolucao(); onMudou?.(); toast('Plano recebido. Agora é só passar para o app.'); nav(ACOMP[l.area].rota); }
    catch (e: any) { toast(e.message, undefined, 'error'); }
  };
  return (
    <div className="lk-dev" data-testid="link-devolucao">
      <span className="small"><b>Plano enviado{l.devolvido_por ? ` por ${l.devolvido_por}` : ''}</b></span>
      <p className="lk-txt">{l.devolucao}</p>
      {l.usado_em ? <span className="small muted">Já está no app.</span> : <Acao className="btn btn-ink btn-sm" onClick={() => usar()} data-testid="link-usar"><Check size={16} />Usar este plano</Acao>}
      {confirmEl}
    </div>
  );
}

export function PlanoChegou() {
  const session = useSync((s) => s.session);
  const [l, setL] = useState<LinkPro>();
  useEffect(() => { let vivo = true; void devolucaoNova().then((x) => { if (vivo) setL(x); }).catch(() => undefined); return () => { vivo = false; }; }, [!!session]);
  if (!l) return null;
  return (
    <section className="block b-olive" data-testid="plano-chegou">
      <div className="bh"><h2>Chegou o plano de {ACOMP[l.area].titulo.toLowerCase()}</h2></div>
      <Devolucao l={l} onMudou={() => setL(undefined)} />
    </section>
  );
}
