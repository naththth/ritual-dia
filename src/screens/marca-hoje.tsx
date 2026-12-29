// "Saiu?" e "Como foi?": as duas perguntas que mantêm o LinkedIn em dia. Aparecem no Hoje e em Carreira, só quando há algo a responder.
import { Acao } from '../ui/acao';
import { useSemIA } from '../ui/semia';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Camera, Check, ExternalLink, Linkedin, X } from 'lucide-react';
import { useAll } from '../db/hooks';
import { update } from '../db/db';
import { shortLabel, todayKey } from '../lib/dates';
import { shrinkImage } from '../lib/image';
import { aiAvailable } from '../domain/ai';
import { CAMPOS, comparar, guardarNumeros, idade, lerPrints, limpar, linkDoPost, pendentes } from '../domain/marca';
import { NumField } from '../ui/campos';
import { usePhotoPicker } from '../ui/PhotoPicker';
import { toast } from '../state/store';
import type { Post } from '../db/types';

export function PostsPendentes({ onAbrir }: { onAbrir: (id: string, numeros?: boolean) => void }) {
  const posts = useAll('post');
  const lista = pendentes(posts ?? [], todayKey());
  const x = lista[0];
  if (!x) return null;
  const { post } = x;
  const saiu = async () => {
    await update<'post'>(post.id, { status: 'publicado' });
    toast('Post em Publicados', async () => { await update<'post'>(post.id, { status: 'agendado' }); }, 'default', { important: true });
  };
  return (
    <section className="block b-blue pq" data-testid="post-pendente">
      <span className="pq-t"><Linkedin size={18} aria-hidden />{x.tipo === 'confirmar' ? 'O post saiu?' : `Como foi com ${x.marco} dias no ar?`}</span>
      <b className="pq-n">{post.title}</b>
      <span className="small">{x.tipo === 'confirmar' ? 'Programado para' : 'Publicado em'} {shortLabel(post.date!)}{lista.length > 1 ? `. Depois deste, ${lista.length === 2 ? 'mais 1 post' : `mais ${lista.length - 1} posts`}` : ''}</span>
      <div className="pq-a">
        {x.tipo === 'confirmar' ? <>
          <Acao className="btn btn-ink btn-sm" onClick={() => saiu()} data-testid="post-saiu"><Check size={17} />Saiu</Acao>
          <button className="btn btn-sm btn-line" onClick={() => onAbrir(post.id)} data-testid="post-remarcar"><CalendarDays size={16} />Mudar data</button>
        </> : <>
          <button className="btn btn-ink btn-sm" onClick={() => onAbrir(post.id, true)} data-testid="post-medir"><Camera size={17} />Pôr números</button>
          <Acao className="btn btn-sm btn-line" onClick={() => update<'post'>(post.id, { semMedir: [...(post.semMedir ?? []), x.marco!] })} data-testid="post-nao-medir"><X size={16} />Pular</Acao>
        </>}
      </div>
    </section>
  );
}

/** Link do post publicado: opcional, abre o post com um toque. */
export function LinkDoPost({ post }: { post: Post }) {
  const [t, setT] = useState(post.url ?? '');
  const ruim = !!t.trim() && !linkDoPost(t);
  const gravar = () => { if (ruim) return; const url = linkDoPost(t); if (url !== post.url) void update<'post'>(post.id, { url }); if (url) setT(url); };
  return <>
    <label className="rt-label" htmlFor="post-url">Link do post</label>
    <input id="post-url" type="url" inputMode="url" value={t} placeholder="Cole o link do LinkedIn" autoComplete="off" onChange={(e) => setT(e.target.value)} onBlur={gravar} data-testid="post-url" />
    {ruim && <p className="field-hint" role="status">Este link não é do LinkedIn, então não foi guardado.</p>}
    {post.url && !ruim && <a className="link small" href={post.url} target="_blank" rel="noreferrer">Abrir no LinkedIn <ExternalLink size={14} style={{ marginLeft: 5 }} aria-hidden /></a>}
  </>;
}

/** Números do post: lê do print ou digita, confere e guarda. */
export function NumerosDoPost({ post, posts, foco }: { post: Post; posts: Post[]; /** Veio do "Pôr números": abre já nesta parte. */ foco?: boolean }) {
  const [f, setF] = useState<ReturnType<typeof limpar> | null>(null);
  const [lendo, setLendo] = useState(false);
  const [aviso, setAviso] = useState('');
  const pick = usePhotoPicker({ multiple: true, testId: 'post-print', onFiles: async (fs) => {
    const arquivos = Array.from(fs).slice(0, 4);
    setLendo(true); setAviso('');
    try {
      const r = await lerPrints(post, await Promise.all(arquivos.map((x) => shrinkImage(x))));
      setF((o) => ({ ...(o ?? {}), ...r.numeros }));
      setAviso([r.aviso, 'Confira com o print antes de guardar.'].filter(Boolean).join(' '));
    } catch (e: any) { setAviso(e?.message ?? 'Não consegui ler o print. Tente de novo ou digite os números.'); }
    finally { setLendo(false); }
  } });
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!foco) return; const t = setTimeout(() => caixa.current?.scrollIntoView({ block: 'center' }), 60); return () => clearTimeout(t); }, [foco]);
  const c = comparar(post, posts);
  const pontos = (post.medidas ?? []).filter((m) => m.numeros.impressoes != null);
  const n = (v: number) => v.toLocaleString('pt-BR');
  const semIA = useSemIA();
  const tem = !!f && Object.keys(limpar(f)).length > 0;
  return (
    <div ref={caixa} data-testid="post-numeros">
      {c && <p className="small" style={{ margin: '10px 0 0' }}>Com {c.marco} dias, {n(c.dele)} impressões. A média dos seus outros posts é {n(c.media)}.</p>}
      {pontos.length > 1 && <p className="small muted" style={{ margin: '6px 0 0' }}>{pontos.map((m) => `${idade(post, m)} ${idade(post, m) === 1 ? 'dia' : 'dias'}: ${n(m.numeros.impressoes!)}`).join(', ')} impressões.</p>}
      <span className="rt-label">{post.metrics ? 'Atualizar números' : 'Números do post'}</span>
      <div className="row wrap" style={{ gap: 8 }}>
        {!semIA && <button className="btn btn-ink btn-sm" disabled={lendo || !aiAvailable()} onClick={pick.open} data-testid="post-ler"><Camera size={17} />{lendo ? 'Lendo…' : 'Ler do print'}</button>}
        {!f && <button className="btn btn-sm btn-line" onClick={() => setF({})} data-testid="post-digitar">Digitar</button>}
      </div>
      {pick.el}
      <p className="field-hint" role="status">{aviso || (semIA ? 'Os números estão na análise do post, no LinkedIn.' : aiAvailable() ? 'No LinkedIn, abra a análise do post e tire um print. Cabem até 4 por vez.' : 'Para ler prints, entre com Google. Dá para digitar agora.')}</p>
      {f && <>
        <div className="pf-grid" style={{ marginTop: 10 }}>{CAMPOS.map(([k, l]) => <NumField key={k} label={l} unit="" value={f[k] ?? undefined} onChange={(v) => setF({ ...f, [k]: v })} />)}</div>
        <Acao className="btn btn-ink btn-block" style={{ marginTop: 14 }} disabled={!tem || lendo} onClick={async () => { await guardarNumeros(post.id, limpar(f)); setF(null); setAviso(''); toast('Números guardados'); }} data-testid="post-guardar">Guardar números</Acao>
      </>}
    </div>
  );
}
