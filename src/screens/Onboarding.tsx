import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp } from 'lucide-react';
import { applyImport, parseImport, type ParsedImport } from '../domain/import';
import { signInWithGoogle, supabase, syncNow, useSync } from '../sync/sync';
import { get, update } from '../db/db';
import { ACOMP, AREAS_ACOMP, TODOS, comAcomp } from '../domain/modulos';
import { aplicarPaleta } from '../domain/paletas';
import { ModulosGrid, OpcoesAcomp, Paletas, Tratamento } from './personalizar';
import type { Acompanhamento, AreaAcomp, ModuleId, PaletaId, Settings } from '../db/types';
import { toast } from '../state/store';
import { Chip } from '../ui/ui';
import { useSettings } from '../db/hooks';
import { Wordmark } from '../ui/Brand';

export function Onboarding() {
  const { session, lastSync, state, error } = useSync();
  const settings = useSettings();
  const [step, setStep] = useState<'start' | 'import' | 'wizard'>(settings?.importedAt ? 'import' : 'start');
  if (step === 'import') return <ImportStep />;
  // Com conta, espera a primeira leitura da nuvem: se já houver um Ritual lá, ele abre pronto; e gravar aqui antes
  // disso passaria por cima dos ajustes de quem só trocou de aparelho.
  if (session && !lastSync) return (
    <div className="screen no-nav" data-testid="onb-espera"><div className="hero"><Wordmark size={32} /><h1 style={{ marginTop: 36 }}>Buscando<b>seus dados</b></h1>
      <p>{state === 'error' || state === 'offline' ? (error ?? 'Sem conexão agora. Seus dados estão guardados; tente de novo com internet.') : 'Leva só alguns segundos.'}</p></div>
      {(state === 'error' || state === 'offline') && <button className="btn btn-ink btn-block" onClick={() => syncNow()}>Tentar de novo</button>}</div>
  );
  if (step === 'wizard' || session) return <Comecar onImportar={() => setStep('import')} />;
  return <Start onNovo={() => setStep('wizard')} onLocal={() => setStep('import')} />;
}

function Start({ onLocal, onNovo }: { onLocal: () => void; onNovo: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="screen no-nav" data-testid="onboarding">
      <div className="hero">
        <Wordmark size={32} />
        <h1 style={{ marginTop: 36 }}>Seu dia,<b>do seu jeito.</b></h1>
        <p>Treino, dieta, cuidados, mente, tarefas, notícias ou só um hábito. Você escolhe o que acompanhar e o app se monta em volta disso.</p>
      </div>
      <div className="stack" style={{ marginTop: 28 }}>
        {supabase && (
          <button className="btn btn-ink btn-block" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await signInWithGoogle(); } catch (e: any) { toast(`Não foi possível entrar: ${e?.message ?? 'erro'}`, undefined, 'error'); setBusy(false); }
          }}>Entrar com Google</button>
        )}
        <button className="btn btn-line btn-block" onClick={onNovo} data-testid="start-novo">Começar só neste aparelho</button>
        <button className="btn btn-ghost btn-block" onClick={onLocal} data-testid="start-local">Tenho um arquivo para importar</button>
        <p className="small muted" style={{ textAlign: 'center' }}>Com a conta, seus registros ficam na nuvem, aparecem em qualquer aparelho e a IA é liberada. <a className="lk" href="privacidade.html" target="_blank" rel="noopener">Como cuidamos dos seus dados</a></p>
      </div>
    </div>
  );
}

const PASSOS = ['Você', 'O que acompanhar', 'Seus planos', 'As cores'];
/** Quatro passos curtos. Tudo pode mudar depois em Personalizar; nada é obrigatório. */
function Comecar({ onImportar }: { onImportar: () => void }) {
  const nav = useNavigate();
  const settings = useSettings();
  const [i, setI] = useState(0);
  const [nome, setNome] = useState('');
  const [trat, setTrat] = useState<Settings['tratamento']>('n');
  const [on, setOn] = useState<Set<ModuleId>>(() => new Set());
  const [ac, setAc] = useState<Partial<Record<AreaAcomp, Acompanhamento['modo']>>>({});
  const [pal, setPal] = useState<PaletaId>('terra');
  const areas = AREAS_ACOMP.filter((a) => on.has(a));
  const ordem = [0, 1, ...(areas.length ? [2] : []), 3];
  const pos = ordem.indexOf(i);
  useEffect(() => { window.scrollTo(0, 0); }, [i]);
  const concluir = async () => {
    let s = (await get<'settings'>('settings')) ?? settings!;
    for (const a of areas) s = { ...s, ...comAcomp(s, a, { modo: ac[a] ?? 'ia', at: Date.now() }) };
    await update<'settings'>('settings', {
      callMe: nome.trim() || s.callMe, tratamento: trat, modules: TODOS.filter((m) => on.has(m)), bar: undefined, acomp: s.acomp, profile: s.profile, palette: pal,
      setup: { at: Date.now() }, onboarded: true
    });
    nav('/', { replace: true });
    window.scrollTo(0, 0); // a escolha das cores rola a tela; o Hoje abre do topo
  };
  const pode = i !== 1 || on.size > 0;
  return (
    <div className="screen no-nav wz" data-testid="wizard">
      <div className="row between"><Wordmark size={24} /><span className="small muted">{pos + 1} de {ordem.length}</span></div>
      <div className="pp-bar" aria-hidden>{ordem.map((x, k) => <i key={x} className={k <= pos ? 'on' : ''} />)}</div>
      <h1 className="page-big" style={{ margin: '18px 0 8px' }}>{PASSOS[i]}</h1>
      {i === 0 && <>
        <label className="label" htmlFor="wz-nome">Como quer que o app te chame</label>
        <input id="wz-nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome ou apelido" autoComplete="given-name" data-testid="wz-nome" />
        <span className="label">Como a IA fala com você</span>
        <Tratamento value={trat} onChange={setTrat} />
        <button className="link small" style={{ marginTop: 16 }} onClick={onImportar}>Tenho um arquivo do Ritual para importar</button>
      </>}
      {i === 1 && <>
        <p className="small muted">Escolha só o que vai usar. Quer apenas rastrear uma coisa? Marque Hábitos e metas.</p>
        <ModulosGrid on={on} onToggle={(id) => setOn((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
      </>}
      {i === 2 && <>
        <p className="small muted">Se alguém já te acompanha, o app segue o plano dessa pessoa. Se não, as especialistas montam com você.</p>
        {areas.map((a) => <div key={a}><span className="label">{ACOMP[a].titulo}</span><OpcoesAcomp area={a} value={ac[a] ?? 'ia'} onChange={(m) => setAc((x) => ({ ...x, [a]: m }))} /></div>)}
      </>}
      {i === 3 && <Paletas value={pal} onChange={(id) => { setPal(id); aplicarPaleta(id); }} />}
      <div className="wz-foot">
        {pos > 0 && <button className="btn btn-soft" onClick={() => setI(ordem[pos - 1])}>Voltar</button>}
        <button className="btn btn-ink grow" disabled={!pode} onClick={() => (pos === ordem.length - 1 ? void concluir() : setI(ordem[pos + 1]))} data-testid="wz-seguir">{pos === ordem.length - 1 ? 'Abrir o meu Ritual' : 'Continuar'}</button>
      </div>
      {i === 0 && <p className="tiny muted" style={{ marginTop: 14 }}>O Ritual é para maiores de 18 anos e não substitui acompanhamento de saúde.</p>}
    </div>
  );
}

function ImportStep() {
  const nav = useNavigate();
  const settings = useSettings();
  const input = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);
  const read = async (f?: File) => {
    if (!f) return;
    setError('');
    try {
      const p = parseImport(JSON.parse(await f.text()));
      setParsed(p);
      setTags(p.preview.tagSuggestions.map((t) => t.tag));
    } catch (e: any) {
      setError(e?.message?.startsWith('Arquivo') ? e.message : 'Não consegui ler esse arquivo. Confira se é o JSON de importação.');
    } finally { if (input.current) input.current.value = ''; }
  };
  const finish = async (toReview: boolean) => {
    if (settings) await update<'settings'>('settings', { onboarded: !toReview });
    nav(toReview ? '/revisao' : '/', { replace: true });
  };
  return (
    <div className="screen no-nav" data-testid="import-step">
      <div className="hero" style={{ paddingTop: 24 }}>
        <Wordmark size={32} />
        <h1 style={{ marginTop: 28, fontSize: 42 }}>Trazer<b>seus dados</b></h1>
        <p>Escolha o arquivo de importação que está no seu celular. Ele é lido aqui mesmo; nada dele fica no código do app.</p>
      </div>
      {!parsed && !result && (
        <div className="stack">
          <button className="btn btn-ink btn-block" onClick={() => input.current?.click()} data-testid="pick-file"><FileUp size={18} />Escolher arquivo</button>
          <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => read(e.target.files?.[0])} data-testid="file-input" />
          {error && <p className="notice" role="alert">{error}</p>}
          <button className="btn btn-ghost btn-block" onClick={() => finish(false)}>Começar sem importar</button>
        </div>
      )}
      {parsed && !result && (
        <div className="block b-paper" data-testid="import-preview">
          <h2 style={{ fontSize: 20, marginBottom: 8 }}>O que vai entrar</h2>
          <p className="small" style={{ margin: 0 }}>{parsed.preview.tasks} tarefas sem dia marcado, {parsed.preview.habits} hábitos, {parsed.preview.goals} meta, {parsed.preview.products} produtos de pele para revisar e {parsed.preview.foods} alimentos sugeridos.</p>
          {parsed.preview.tagSuggestions.length > 0 && (
            <>
              <span className="label">Etiquetas sugeridas para facilitar a busca</span>
              {parsed.preview.tagSuggestions.map((t) => (
                <div key={t.tag} style={{ marginBottom: 10 }}>
                  <Chip on={tags.includes(t.tag)} onClick={() => setTags(tags.includes(t.tag) ? tags.filter((x) => x !== t.tag) : [...tags, t.tag])}>{t.tag}</Chip>
                  <div className="tiny muted" style={{ marginTop: 4 }}>{t.titles.join('; ')}</div>
                </div>
              ))}
            </>
          )}
          <button className="btn btn-ink btn-block" style={{ marginTop: 14 }} data-testid="do-import" onClick={async () => setResult(await applyImport(parsed, tags))}>Importar</button>
          <button className="btn btn-ghost btn-block" onClick={() => setParsed(null)}>Escolher outro arquivo</button>
        </div>
      )}
      {result && (
        <div className="block b-olive" data-testid="import-done">
          <h2 style={{ fontSize: 22 }}>Pronto</h2>
          <p style={{ margin: '6px 0 14px' }}>{result.created} itens importados{result.skipped ? `; ${result.skipped} já existiam e não foram duplicados` : ''}. Agora vamos conferir quais produtos de pele você tem hoje.</p>
          <button className="btn btn-ink btn-block" onClick={() => finish(true)} data-testid="go-review">Revisar produtos</button>
          <button className="btn btn-ghost btn-block" onClick={() => finish(false)}>Fazer isso depois</button>
        </div>
      )}
    </div>
  );
}
