// A treinadora na aba Treino: ela conta como foi, o que é diferente nos treinos e nos dias, e o app se ajusta.
import { Acao } from '../ui/acao';
import { avisarSemIA, useSemIA } from '../ui/semia';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, History, Plus, Send, Sparkles, Undo2, X } from 'lucide-react';
import { Sheet } from '../ui/ui';
import { useSettings } from '../db/hooks';
import { update } from '../db/db';
import { toast, useApp } from '../state/store';
import { MicButton, appendText } from '../ui/Dictation';
import { aiAvailable } from '../domain/ai';
import { useAnexos } from '../ui/anexos';
import { fotosParaIA } from '../lib/image';
import { exerciseLine } from '../domain/strength';
import { addDays, isoWeekday, todayKey } from '../lib/dates';
import { approveProposal, archiveCoachChat, askCoach, loadCoachSessions, openCoachChat, saveCoachChat, todaSemana, undoCoach, type CoachMsg, type CoachProposal, type CoachSession } from '../domain/coach';
import type { WorkoutStep } from '../db/types';
import { PlanChat } from './specialist';

const DAYS = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const when = (t: number) => { const d = new Date(t); return `${DAYS[d.getDay() || 7]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}, ${d.toTimeString().slice(0, 5)}`; };
const EXAMPLES = [
  'Hoje não vou à yoga, monta um pedal de 45 min no lugar',
  'Toda musculação de terça e quinta à noite é LPO',
  'O pedal de hoje pesou mais do que parece, esforço 8',
  'Hoje não vou treinar, dormi mal'
];

/** Botão com o símbolo da IA, ao lado do título da aba. */
export function CoachButton() {
  const [open, setOpen] = useState(false);
  const ask = useApp((s) => s.ask);
  useEffect(() => { if (ask?.domain === 'training' && aiAvailable()) setOpen(true); }, [ask]);
  const semIA = useSemIA();
  if (semIA) return null;
  return (
    <>
      <button className="coach-btn" aria-label="Falar com a treinadora" onClick={() => (aiAvailable() ? setOpen(true) : avisarSemIA('a treinadora'))} data-testid="coach-open">
        <Sparkles size={17} /><span>Treinadora</span>
      </button>
      <CoachSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function CoachSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const [msgs, setMsgs] = useState<CoachMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const anexos = useAnexos('coach-photo-input', busy);
  const [planOpen, setPlanOpen] = useState(false);
  const [showKnown, setShowKnown] = useState(false);
  const [past, setPast] = useState<CoachSession[]>([]);
  const [viewing, setViewing] = useState<CoachSession | null>(null);
  const [showPast, setShowPast] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(false);

  // A rolagem é da folha (sh-body), não da lista: desce até a última mensagem.
  const toBottom = (smooth: boolean) => {
    const box = logRef.current?.closest('.sh-body') as HTMLElement | null;
    if (!box) return;
    const go = () => box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    go();
    requestAnimationFrame(() => requestAnimationFrame(go)); // de novo depois que o layout (e a animação da folha) assentar
  };

  useEffect(() => {
    if (!open) { opened.current = false; setViewing(null); setShowPast(false); return; }
    const ask = useApp.getState().ask;
    if (ask?.domain === 'training') { setInput(ask.text); if (ask.files?.length) void anexos.add(ask.files); useApp.getState().setAsk(undefined); }
    void (async () => { const m = await openCoachChat(); setPast(await loadCoachSessions()); agora.current = m; setMsgs(m); })(); // nessa ordem: abrir pode encerrar a conversa parada
  }, [open]);
  useEffect(() => {
    if (!open || viewing) return;
    // Ao abrir: direto no fim, sem animação. Depois: desce suave a cada mensagem enviada ou recebida.
    toBottom(opened.current);
    opened.current = true;
  }, [msgs.length, busy, open, viewing]);

  useEffect(() => { if (viewing) (logRef.current?.closest('.sh-body') ?? document.querySelector('[data-testid="coach"] .sh-body'))?.scrollTo({ top: 0 }); }, [viewing]);

  const newChat = async () => {
    if (busy) return;
    await archiveCoachChat(msgs);
    agora.current = []; setMsgs([]); setPast(await loadCoachSessions()); setShowPast(false); setViewing(null);
    inputRef.current?.focus();
  };

  // A lista mais recente: a resposta que chega não apaga o dia trocado ou o aprovo dado enquanto isso.
  const agora = useRef<CoachMsg[]>([]);
  const commit = (list: CoachMsg[]) => { agora.current = list; setMsgs(list); void saveCoachChat(list); };

  const send = async (raw?: string) => {
    const t = (raw ?? input).trim();
    const pics = raw ? [] : anexos.pics;
    if ((!t && !pics.length) || busy) return;
    const list = [...msgs, { from: 'me' as const, text: t, images: pics.length ? pics.map((p) => p.thumb) : undefined, at: Date.now() }];
    commit(list); setInput(''); anexos.clear(); setBusy(true);
    if (inputRef.current) inputRef.current.style.height = '';
    try {
      const { more, ...reply } = await askCoach(t, msgs, pics.length ? await fotosParaIA(pics.map((p) => p.file)) : undefined);
      commit([...agora.current, reply, ...(more ?? []).map((proposal, k) => ({ from: 'ai' as const, text: '', proposal, at: reply.at + k + 1 }))]);
    } catch (e: any) {
      commit([...agora.current, { from: 'ai', text: `Não consegui responder agora: ${e.message}`, at: Date.now() }]);
    } finally { setBusy(false); }
  };

  const [approving, setApproving] = useState<number | null>(null);
  const approve = async (i: number) => {
    const m = msgs[i];
    if (!m.proposal || approving !== null) return;
    setApproving(i);
    try {
      const r = await approveProposal(m.proposal);
      commit(agora.current.map((x, k) => (k === i ? { ...x, proposal: { ...m.proposal!, status: 'aprovado', sent: r.sent }, done: [...(x.done ?? []), ...r.done], undo: [...(x.undo ?? []), ...r.undo], undone: false } : x)));
      const run = m.proposal.modalityId === 'mod:corrida';
      toast(m.proposal.exercises ? 'Treino no app' : r.sent === 'enviado' ? (run ? 'Corrida no app e a caminho do relógio' : 'Treino no app e a caminho do MyWhoosh') : r.sent === 'falhou' ? 'Treino no app; o envio ao intervals falhou, tento de novo na próxima hora' : 'Treino no app', undefined, r.sent === 'falhou' ? 'error' : 'default');
    } catch (e: any) { toast(`Não consegui aplicar: ${e.message}`, undefined, 'error'); }
    finally { setApproving(null); }
  };
  const discard = (i: number) => commit(agora.current.map((x, k) => (k === i && x.proposal ? { ...x, proposal: { ...x.proposal, status: 'descartado' } } : x)));

  const change = (i: number, patch: Partial<CoachProposal>) => commit(agora.current.map((x, k) => (k === i && x.proposal ? { ...x, proposal: { ...x.proposal, ...patch } } : x)));

  const undo = async (i: number) => {
    await undoCoach(msgs[i]);
    commit(agora.current.map((m, k) => (k === i ? { ...m, undone: true } : m)));
    toast('Desfeito');
  };

  const rules = settings?.trainingRules ?? [];
  const prefs = (settings?.aiPrefs?.training ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
  const removePref = (p: string) => update<'settings'>('settings', { aiPrefs: { ...(settings?.aiPrefs ?? {}), training: prefs.filter((x) => x !== p).join('\n') || undefined } } as any);
  const removeRule = (id: string) => update<'settings'>('settings', { trainingRules: rules.filter((r) => r.id !== id) });
  const lastWithUndo = msgs.map((m) => !!m.undo?.length && !m.undone).lastIndexOf(true);

  return (
    <Sheet open={open} onClose={onClose} title="Treinadora" sub="Conte como foi e o que é diferente; eu ajusto no app" testId="coach"
      footer={viewing ? (
        <button className="btn btn-soft grow" onClick={() => setViewing(null)}><ArrowLeft size={16} /> Voltar à conversa de agora</button>
      ) : (
        <div className="composer-wrap">
        {anexos.strip}
        <div className="composer">
          <textarea ref={inputRef} value={input} rows={1} aria-label="Mensagem para a treinadora" data-testid="coach-input" placeholder="Conte para a treinadora…"
            onChange={(e) => { setInput(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`; }}
            onFocus={() => setTimeout(() => toBottom(true), 250)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); void send(); } }} />
          {anexos.button}
          <MicButton compact label="Falar" onText={(t) => setInput((x) => appendText(x, t))} />
          <button className="composer-send" onClick={() => void send()} disabled={(!input.trim() && !anexos.pics.length) || busy} aria-label="Enviar" data-testid="coach-send"><Send size={18} /></button>
        </div>
        {anexos.el}
        </div>
      )}>
      <div className="coach-bar">
        {(rules.length > 0 || prefs.length > 0) && !viewing && (
          <button className="link" onClick={() => setShowKnown(!showKnown)}>{showKnown ? 'Ocultar' : 'O que eu já sei'} ({rules.length + prefs.length})</button>
        )}
        <span className="grow" />
        {past.length > 0 && !viewing && <button className="link" onClick={() => setShowPast(!showPast)} data-testid="coach-past"><History size={14} style={{ verticalAlign: '-2px' }} /> Anteriores</button>}
        {msgs.some((m) => m.from === 'me') && !viewing && <button className="link" onClick={() => void newChat()} disabled={busy} data-testid="coach-new"><Plus size={14} style={{ verticalAlign: '-2px' }} /> Nova conversa</button>}
      </div>
      {showKnown && !viewing && (
        <div className="coach-known">
          <ul>
            {rules.map((r) => (
              <li key={r.id}>
                <span><b>Regra.</b> {r.text}{r.weekdays?.length ? ` - ${r.weekdays.map((d) => DAYS[d]).join(', ')}` : ''}{r.from || r.to ? ` - ${r.from ?? '00:00'}–${r.to ?? '23:59'}` : ''}</span>
                <Acao className="icon-btn" aria-label="Remover regra" onClick={() => removeRule(r.id)}><X size={16} /></Acao>
              </li>
            ))}
            {prefs.map((p) => (
              <li key={p}><span>{p}</span><button className="icon-btn" aria-label="Remover preferência" onClick={() => removePref(p)}><X size={16} /></button></li>
            ))}
          </ul>
        </div>
      )}
      {showPast && !viewing && (
        <ul className="coach-past" data-testid="coach-past-list">
          {past.map((c) => (
            <li key={c.id}>
              <button onClick={() => { setViewing(c); setShowPast(false); }}>
                <span className="small muted">{when(c.start)}</span>
                <b>{c.title || 'Conversa'}</b>
                {c.done.length ? <span className="small">{c.done.length} {c.done.length === 1 ? 'mudança' : 'mudanças'} no app</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      {viewing ? (
        <div className="chat" data-testid="coach-old">
          <p className="small muted" style={{ margin: '4px 0' }}>Conversa de {when(viewing.start)}, encerrada. O que mudou no app continua valendo.</p>
          {viewing.msgs.filter((m) => m.text || m.done?.length).map((m, i) => (
            <div key={i} className={`bubble ${m.from}`}>
              <p>{m.text}</p>
              {m.done?.length ? <div className="nf coach-done"><b>{m.undone ? 'Desfeito' : 'Mudei no app'}</b><ul className={m.undone ? 'struck' : ''}>{m.done.map((d, k) => <li key={k}>{d}</li>)}</ul></div> : null}
            </div>
          ))}
        </div>
      ) : (
      <div className="chat" data-testid="coach-log" ref={logRef}>
        {!msgs.length && (
          <div className="bubble ai">
            <p>Me conte o que o app precisa saber sobre os seus treinos: o que o relógio registra errado, o que muda em cada dia, como você se sentiu. Eu corrijo os registros, crio regras para as próximas vezes e guardo o que deve valer para os planos. Se o seu treinador mandou um treino novo, é só enviar o print: eu passo para o app e você confere antes de valer.</p>
            <div className="chips coach-ex">{EXAMPLES.map((e) => <button key={e} className="chip" onClick={() => void send(e)}>{e}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.from}`}>
            {m.images?.length ? <div className="bubble-pics">{m.images.map((src, k) => <img key={k} src={src} alt="Foto enviada" />)}</div> : null}
            {m.text && <p>{m.text}</p>}
            {m.done?.length ? (
              <div className="nf coach-done" data-testid="coach-done">
                <b>{m.undone ? 'Desfeito' : 'Mudei no app'}</b>
                <ul className={m.undone ? 'struck' : ''}>{m.done.map((d, k) => <li key={k}>{d}</li>)}</ul>
                {i === lastWithUndo && <Acao className="link" onClick={() => undo(i)} data-testid="coach-undo"><Undo2 size={14} style={{ verticalAlign: '-2px' }} /> Desfazer</Acao>}
              </div>
            ) : null}
            {m.proposal ? <ProposalCard p={m.proposal} busy={approving === i} onApprove={() => void approve(i)} onDiscard={() => discard(i)} onChange={(p) => change(i, p)} /> : null}
            {m.failed?.length ? <div className="nf"><b>Não consegui</b><ul>{m.failed.map((d, k) => <li key={k}>{d}</li>)}</ul></div> : null}
            {m.suggestion ? (
              <div className="nf">
                <b>Para o plano</b><span>{m.suggestion}</span>
                <button className="pill-act pa-blue" style={{ alignSelf: 'flex-start' }} onClick={() => setPlanOpen(true)}>Ajustar o plano</button>
              </div>
            ) : null}
          </div>
        ))}
        {busy && <div className="bubble ai typing"><Sparkles size={15} /> Lendo seus treinos…</div>}
      </div>
      )}
      <PlanChat domain="training" open={planOpen} onClose={() => setPlanOpen(false)} />
    </Sheet>
  );
}

const dur = (min: number) => { const t = Math.round(min * 60); return t < 60 ? `${t}s` : t % 60 ? `${Math.floor(t / 60)}min${t % 60}s` : `${t / 60} min`; };
const same = (a: WorkoutStep, b: WorkoutStep) => a.minutes === b.minutes && a.pct === b.pct && a.label === b.label;
/** Junta repetições seguidas (1 ou 2 blocos que se repetem) em "5× (30s forte / 30s leve)". */
function groupSteps(steps: WorkoutStep[]) {
  const out: { reps: number; steps: WorkoutStep[] }[] = [];
  let i = 0;
  while (i < steps.length) {
    let best = { len: 1, reps: 1 };
    for (const len of [2, 1]) {
      let reps = 1;
      while (i + (reps + 1) * len <= steps.length && steps.slice(i + reps * len, i + (reps + 1) * len).every((s, k) => same(s, steps[i + k]))) reps++;
      if (reps > 1 && reps * len > best.reps * best.len) best = { len, reps };
    }
    out.push({ reps: best.reps, steps: steps.slice(i, i + best.len) });
    i += best.reps * best.len;
  }
  return out;
}
const zone = (pct: number) => (pct < 56 ? 'Z1' : pct < 76 ? 'Z2' : pct < 91 ? 'Z3' : pct < 106 ? 'Z4' : pct < 121 ? 'Z5' : 'Z6');

/** O treino proposto, bloco a bloco (watts pelo FTP no pedal, alvo de FC na corrida); só entra no app, no MyWhoosh ou no relógio depois do aprovo. */
function ProposalCard({ p, busy, onApprove, onDiscard, onChange }: { p: CoachProposal; busy: boolean; onApprove: () => void; onDiscard: () => void; onChange: (p: Partial<CoachProposal>) => void }) {
  const settings = useSettings();
  const ftp = settings?.ftp;
  const day = `${DAYS[new Date(p.date + 'T12:00:00').getDay() || 7]} ${p.date.slice(8, 10)}/${p.date.slice(5, 7)}`;
  const max = Math.max(...(p.steps ?? []).map((s) => s.pct), 100);
  const pending = !p.status;
  // Corrida vai ao relógio (Garmin) com alvo de FC; pedal vai ao MyWhoosh com watts.
  const run = p.modalityId === 'mod:corrida';
  const dest = run ? 'relógio' : 'MyWhoosh';
  return (
    <div className={`nf coach-proposal${p.status === 'descartado' ? ' struck' : ''}`} data-testid="coach-proposal">
      <b>{p.status === 'aprovado' ? 'Aprovado' : p.status === 'descartado' ? 'Descartado' : 'Proposta de treino'}</b>
      <span><b>{p.name}</b> - {day}{p.time ? ` às ${p.time}` : ''} - {p.minutes} min</span>
      {p.steps?.length ? (
        <>
          <div className="cp-bars" aria-hidden="true">
            {p.steps.map((s, k) => <i key={k} style={{ flexGrow: s.minutes, height: `${Math.max(12, (s.pct / max) * 100)}%` }} className={`cp-${zone(s.pct).toLowerCase()}`} />)}
          </div>
          <ol className="cp-steps">
            {groupSteps(p.steps).map((g, k) => (
              <li key={k}>
                {g.reps > 1 && <span className="cp-reps">{g.reps}×</span>}
                {g.steps.map((s, j) => (
                  <span key={j} className={j ? 'cp-sub' : undefined}><span>{s.label}</span><span className="num">{run ? `${dur(s.minutes)}${s.target ? ` - ${s.target}` : ''}` : `${dur(s.minutes)} - ${s.pct}%${ftp ? ` - ${Math.round((ftp * s.pct) / 100)} W` : ''} - ${zone(s.pct)}`}</span></span>
                ))}
              </li>
            ))}
          </ol>
        </>
      ) : null}
      {p.exercises?.length ? (
        <ol className="cp-exs" data-testid="coach-exercises">
          {p.exercises.map((e) => <li key={e.id}><b>{e.name}</b><span className="num">{exerciseLine(e)}</span>{e.how ? <span className="small">{e.how}</span> : null}</li>)}
        </ol>
      ) : null}
      {p.note ? <span className="small">{p.note}</span> : null}
      {p.exercises?.length && pending ? (
        <div className="cp-quando">
          <span className="small">Em que dia entra</span>
          <div className="cp-dias sete" role="group" aria-label="Dia do treino">
            {Array.from({ length: 7 }, (_, k) => addDays(todayKey(), k)).concat(p.date > addDays(todayKey(), 6) ? [p.date] : []).map((d) => (
              // O que sai do dia depende do dia: ao trocar, o app confere de novo na hora de aprovar.
              <button key={d} className={`chip${d === p.date ? ' on' : ''}`} aria-pressed={d === p.date} disabled={busy} onClick={() => d !== p.date && onChange({ date: d, replaces: [] })} data-testid={`cp-dia-${d}`}><span>{DAYS[isoWeekday(d)]}</span><b className="num">{d.slice(8, 10)}</b></button>
            ))}
          </div>
          <div className="cp-dias" role="group" aria-label="Repetição">
            <button className={`chip${p.scope !== 'semana' ? ' on' : ''}`} aria-pressed={p.scope !== 'semana'} disabled={busy} onClick={() => onChange({ scope: 'dia' })} data-testid="cp-so-dia">Só neste dia</button>
            <button className={`chip${p.scope === 'semana' ? ' on' : ''}`} aria-pressed={p.scope === 'semana'} disabled={busy} onClick={() => onChange({ scope: 'semana' })} data-testid="cp-semana">{todaSemana(p.date).replace(/^./, (c) => c.toUpperCase())}</button>
          </div>
        </div>
      ) : null}
      {pending ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="pill-act pa-blue" onClick={onApprove} disabled={busy} data-testid="coach-approve"><Check size={14} style={{ verticalAlign: '-2px' }} /> {busy ? 'Enviando…' : p.steps?.length && (run || p.modalityId === 'mod:ciclismo') ? `Aprovar e mandar pro ${dest}` : 'Aprovar'}</button>
          <button className="link" onClick={onDiscard} disabled={busy}>Descartar</button>
        </div>
      ) : p.status === 'aprovado' ? (
        <span className="small muted">{p.sent === 'enviado' ? (run ? 'No intervals.icu: chega ao relógio na próxima sincronização do Garmin, em Treinos do dia.' : 'No intervals.icu: escolha no MyWhoosh em Treinos agendados.') : p.sent === 'falhou' ? 'O envio ao intervals falhou agora; o app tenta de novo na próxima hora.' : p.steps?.length && (run || p.modalityId === 'mod:ciclismo') ? `Conecte o intervals.icu em Ajustes para ir ao ${dest}.` : p.scope === 'semana' ? `Vale ${todaSemana(p.date)}, no plano da semana.` : 'Está no seu dia.'}</span>
      ) : null}
      {pending && <span className="tiny muted">Quer mudar algo? É só falar abaixo que eu refaço.</span>}
    </div>
  );
}
