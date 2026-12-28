import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp } from 'lucide-react';
import { applyImport, parseImport, type ParsedImport } from '../domain/import';
import { signInWithGoogle, supabase, syncNow, useSync } from '../sync/sync';
import { getMeta, update } from '../db/db';
import { Jornada } from './jornada';
import { toast } from '../state/store';
import { Chip } from '../ui/ui';
import { useSettings } from '../db/hooks';
import { Aceite } from '../ui/Aceite';
import { Cena } from '../ui/cenas';
import { Instalar } from '../ui/Instalar';
import { POLITICA, RESPOSTAS_INICIAIS, type PassoId, type Respostas } from '../domain/jornada';
import type { ModuleId } from '../db/types';
import { Wordmark } from '../ui/Brand';

export function Onboarding() {
  const { session, lastSync, state, error, ready } = useSync();
  const settings = useSettings();
  const [step, setStep] = useState<'start' | 'import' | 'wizard'>(settings?.importedAt ? 'import' : 'start');
  // Quem já tinha começado (fechou o app no meio) volta direto para onde parou.
  useEffect(() => { void getMeta<{ passo?: string }>('jornada').then((x) => { if (x?.passo && x.passo !== 'voce') setStep((a) => (a === 'start' ? 'wizard' : a)); }); }, []);
  // Até saber se há login, não mostra a entrada: gravar antes disso passaria à frente da conta.
  if (!ready) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100svh' }}><Wordmark /></div>;
  if (step === 'import') return <ImportStep />;
  // Com conta, espera a primeira leitura da nuvem: se já houver um Rittu lá, ele abre pronto; e gravar aqui antes
  // disso passaria por cima dos ajustes de quem só trocou de aparelho.
  if (session && !lastSync) return (
    <div className="screen no-nav" data-testid="onb-espera"><div className="hero"><Wordmark /><h1 style={{ marginTop: 36 }}>Buscando<b>seus dados</b></h1>
      <p>{state === 'error' || state === 'offline' ? (error ?? 'Sem conexão agora. Seus dados estão guardados; tente de novo com internet.') : 'Leva só alguns segundos.'}</p></div>
      {(state === 'error' || state === 'offline') && <button className="btn btn-ink btn-block" onClick={() => syncNow()}>Tentar de novo</button>}</div>
  );
  if (step === 'wizard' || session) return <Jornada onImportar={() => setStep('import')} />;
  return <Start onNovo={() => setStep('wizard')} onLocal={() => setStep('import')} />;
}

/** No computador, ao lado do convite: as mesmas cenas da entrada, já preenchidas com um exemplo. */
const EXEMPLO: Respostas = { ...RESPOSTAS_INICIAIS, nome: '', mods: ['treino', 'dieta', 'mente', 'habitos', 'leitura'], perfil: { training: { daysAvailable: [1, 3, 5, 6], minutesPerSession: 60 }, diet: { restrictions: [], mealsPerDay: 5 } }, acordar: '06:30', horas: 8, habitos: ['a', 'b', 'c'], livros: 12 };
function Vitrine() {
  const itens: [PassoId, ModuleId, string][] = [['treino', 'treino', 'A semana de treino'], ['sono', 'mente', 'O sono'], ['dieta', 'dieta', 'As refeições'], ['habitos', 'habitos', 'Os hábitos'], ['leitura', 'leitura', 'A meta de leitura'], ['ciclo', 'ciclo', 'O ciclo']];
  return <div className="vitrine" aria-hidden>{itens.map(([p, a, t]) => <Cena key={p} passo={p} r={EXEMPLO} areas={[a]}><p className="wz-dim"><span className="wz-dim-t">{t}</span></p></Cena>)}</div>;
}

// O Rittu é só com conta (decisão dela em 28/12/2026). Entrar sem ela existe apenas em desenvolvimento e nos testes.
const SEM_CONTA = !supabase || ['localhost', '127.0.0.1'].includes(window.location.hostname);

function Start({ onLocal, onNovo }: { onLocal: () => void; onNovo: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="screen no-nav entrada" data-testid="onboarding">
      <div className="ent-txt">
      <div className="hero">
        <Wordmark />
        <h1 style={{ marginTop: 36 }}>Bom te ver<b>hoje.</b></h1>
        <p>Entre com a conta Google do e-mail que recebeu o convite. Seu dia está onde você deixou.</p>
      </div>
      <div className="stack" style={{ marginTop: 28 }}>
        {supabase && (
          <button className="btn btn-ink btn-block" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await signInWithGoogle(); } catch (e: any) { toast(`Não foi possível entrar: ${e?.message ?? 'erro'}`, undefined, 'error'); setBusy(false); }
          }}>Entrar com Google</button>
        )}
        <p className="small" style={{ textAlign: 'center', margin: '8px 0 12px' }}>Ainda não tem convite? <a className="lk" href="https://rittuapp.com.br/convite/" data-testid="pedir-convite">Peça o seu</a></p>
        {SEM_CONTA && <button className="btn btn-line btn-block" onClick={onNovo} data-testid="start-novo">Começar só neste aparelho</button>}
        {SEM_CONTA && <button className="btn btn-ghost btn-block" onClick={onLocal} data-testid="start-local">Tenho um arquivo para importar</button>}
        <Instalar />
        <p className="small muted" style={{ textAlign: 'center' }}>Seus registros ficam na sua conta e aparecem em qualquer aparelho. <a className="lk" href="privacidade.html" target="_blank" rel="noopener">Como cuidamos dos seus dados</a></p>
      </div>
      </div>
      <Vitrine />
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
  const [aceite, setAceite] = useState(false);
  const pode = aceite || !!settings?.consent;
  const finish = async (toReview: boolean) => {
    if (settings) await update<'settings'>('settings', { onboarded: !toReview, ...(settings.consent ? {} : { consent: { at: Date.now(), v: POLITICA } }) });
    nav(toReview ? '/revisao' : '/', { replace: true });
  };
  return (
    <div className="screen no-nav" data-testid="import-step">
      <div className="hero" style={{ paddingTop: 24 }}>
        <Wordmark />
        <h1 style={{ marginTop: 28, fontSize: 42 }}>Trazer<b>seus dados</b></h1>
        <p>Escolha o arquivo de importação que está no seu celular. Ele é lido aqui mesmo; nada dele fica no código do app.</p>
      </div>
      {!parsed && !result && (
        <div className="stack">
          <button className="btn btn-ink btn-block" onClick={() => input.current?.click()} data-testid="pick-file"><FileUp size={18} />Escolher arquivo</button>
          <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => read(e.target.files?.[0])} data-testid="file-input" />
          {error && <p className="notice" role="alert">{error}</p>}
          <button className="btn btn-ghost btn-block" disabled={!pode} onClick={() => finish(false)}>Começar sem importar</button>
          {!settings?.consent && <Aceite on={aceite} onChange={setAceite} />}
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
          {!settings?.consent && <Aceite on={aceite} onChange={setAceite} />}
          <button className="btn btn-ink btn-block" style={{ marginTop: 14 }} disabled={!pode} onClick={() => finish(true)} data-testid="go-review">Revisar produtos</button>
          <button className="btn btn-ghost btn-block" disabled={!pode} onClick={() => finish(false)}>Fazer isso depois</button>
        </div>
      )}
    </div>
  );
}
