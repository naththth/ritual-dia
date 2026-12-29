import { Acao, useOcupado } from '../ui/acao';
import { useEffect, useState } from 'react';
import { Bell, BellOff, Plus, Trash2, Moon, RefreshCw, Link2, Wrench } from 'lucide-react';
import { DEFAULT_SLEEP, bedFor, hoursLabel, scheduleFromSleep, sleepPlan, wakeFor } from '../domain/sleep';
import { addDays, todayKey, weekStart } from '../lib/dates';
import { useSettings } from '../db/hooks';
import { update, uid } from '../db/db';
import type { Reminders } from '../db/types';
import { Chip, TimeInput, Fold, Switch } from '../ui/ui';
import { toast } from '../state/store';
import { aparelho, notificacaoBloqueada, semNotificacao } from '../lib/aparelho';
import { instalado } from '../ui/Instalar';
import { disablePush, enablePush, pushStatus, testPush, syncIntervalsNow, saveDevRoutine, removeDevRoutine, testDevRoutine } from '../sync/services';
import { useSync } from '../sync/sync';
import { conectar, desconectar } from '../sync/conexoes';
import { useModulos } from '../db/hooks';
import { WEEKDAY_SHORT } from '../lib/dates';
import { DEFAULT_MEAL_TIMES, DEFAULT_SKIN_TIMES } from './today';

export const DEFAULT_REMINDERS: Reminders = { enabled: true, meals: true, skin: true, classes: true, water: false, morning: '06:45', evening: '21:45', custom: [] };

export function RemindersSection() {
  const settings = useSettings();
  const session = useSync((s) => s.session);
  const [status, setStatus] = useState<string>('…');
  const [busy, setBusy] = useState(false);
  const on = useModulos();
  const [label, setLabel] = useState('');
  const [time, setTime] = useState('09:00');
  const [days, setDays] = useState<number[]>([]);
  useEffect(() => { pushStatus().then(setStatus); }, []);
  if (!settings) return null;
  const r = { ...DEFAULT_REMINDERS, ...(settings.reminders ?? {}) };
  const setR = (p: Partial<Reminders>) => update<'settings'>('settings', { reminders: { ...r, ...p } });
  const meals = { ...DEFAULT_MEAL_TIMES, ...(settings.mealTimes ?? {}) };
  const skin = { ...DEFAULT_SKIN_TIMES, ...(settings.skinTimes ?? {}) };
  const toggle = (k: keyof Reminders) => setR({ [k]: !r[k] } as any);

  return (
    <>
    <SleepSection r={r} setR={setR} />
    <Fold title="Lembretes e horários" icon={<Bell size={19} />} testId="reminders"
      summary={[status === 'on' ? 'Notificações ligadas' : 'Notificações desligadas', on.has('dieta') ? `café ${meals.cafe ?? '–'}` : '', on.has('pele') ? `pele ${skin.am} e ${skin.pm}` : '', r.custom.length ? `${r.custom.length} lembretes seus` : ''].filter(Boolean).join(' - ')}>
      {!session ? <p className="small">Entre com Google para receber notificações no celular.</p> : (
        <div className="row wrap" style={{ gap: 8, margin: '8px 0' }}>
          {status === 'on' ? (
            <>
              <span className="small row" style={{ gap: 6 }}><Bell size={16} />Notificações ligadas neste aparelho</span>
              <Acao className="btn btn-soft btn-sm" onClick={async () => { try { await testPush(); toast('Notificação de teste enviada'); } catch (e: any) { toast(e.message, undefined, 'error'); } }}>Testar</Acao>
              <Acao className="btn btn-soft btn-sm" onClick={async () => { await disablePush(); setStatus('off'); toast('Notificações desligadas neste aparelho'); }}><BellOff size={15} />Desligar</Acao>
            </>
          ) : status === 'unsupported' ? (
            <span className="small">{semNotificacao(aparelho(), instalado())}</span>
          ) : status === 'denied' ? (
            <span className="small">{notificacaoBloqueada(aparelho())}</span>
          ) : (
            <Acao className="btn btn-ink btn-sm" disabled={busy} onClick={async () => {
              setBusy(true);
              try { await enablePush(); setStatus('on'); toast('Pronto. Você deve receber uma notificação de teste.', undefined, 'default', { important: true }); }
              catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); }
            }} data-testid="push-enable"><Bell size={16} />Ativar notificações</Acao>
          )}
        </div>
      )}
      <div className="chips" style={{ marginTop: 6 }}>
        {on.has('mente') && <Chip on={r.morning != null && r.morning !== ''} onClick={() => setR({ morning: r.morning ? '' : '06:45' })}>Abertura do dia</Chip>}
        {on.has('dieta') && <Chip on={r.meals} onClick={() => toggle('meals')}>Refeições</Chip>}
        {on.has('pele') && <Chip on={r.skin} onClick={() => toggle('skin')}>Cuidados</Chip>}
        {on.has('treino') && <Chip on={r.classes} onClick={() => toggle('classes')}>Aulas (1 h antes)</Chip>}
        {on.has('dieta') && <Chip on={r.water} onClick={() => toggle('water')}>Água</Chip>}
        {on.has('carreira') && <Chip on={r.posts !== false} onClick={() => setR({ posts: r.posts === false })}>Posts do LinkedIn</Chip>}
        {on.has('mente') && <Chip on={r.evening != null && r.evening !== ''} onClick={() => setR({ evening: r.evening ? '' : '21:45' })}>Fechar o dia</Chip>}
      </div>
      <span className="label">Horários</span>
      <div className="time-grid">
        {on.has('mente') && r.morning ? <TimeField label="Abertura do dia" value={r.morning} onChange={(v) => setR({ morning: v })} /> : null}
        {on.has('dieta') && (settings.mealTypes ?? []).map((m) => <TimeField key={m.id} label={m.label} value={meals[m.id] ?? ''} onChange={(v) => update<'settings'>('settings', { mealTimes: { ...meals, [m.id]: v } })} />)}
        {on.has('pele') && <><TimeField label="Rotina da manhã" value={skin.am} onChange={(v) => update<'settings'>('settings', { skinTimes: { ...skin, am: v } })} />
        <TimeField label="Rotina da noite" value={skin.pm} onChange={(v) => update<'settings'>('settings', { skinTimes: { ...skin, pm: v } })} /></>}
        {on.has('mente') && r.evening ? <TimeField label="Fechar o dia" value={r.evening} onChange={(v) => setR({ evening: v })} /> : null}
      </div>
      <p className="field-hint">Esses horários também organizam a linha do tempo do dia. Lembrete de refeição ou pele não chega se você já registrou.</p>

      <span className="label">Meus lembretes</span>
      {r.custom.map((c) => (
        <div key={c.id} className="row-item">
          <span className="grow"><span style={{ fontWeight: 650 }}>{c.label}</span><br /><span className="small muted">{c.time}{c.days.length ? `, ${c.days.map((d) => WEEKDAY_SHORT[d]).join(', ')}` : ', todos os dias'}</span></span>
          <button className="icon-btn" aria-label={`Remover ${c.label}`} onClick={() => setR({ custom: r.custom.filter((x) => x.id !== c.id) })}><Trash2 size={17} /></button>
        </div>
      ))}
      <div className="row" style={{ gap: 8 }}>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex.: tomar creatina" aria-label="Novo lembrete" style={{ flex: 2 }} />
        <TimeInput value={time} onChange={setTime} label="Horário" style={{ flex: 1 }} />
      </div>
      <div className="chips" style={{ marginTop: 8 }}>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => <Chip key={d} on={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{WEEKDAY_SHORT[d]}</Chip>)}
        <button className="btn btn-soft btn-sm" onClick={() => { if (!label.trim()) return; setR({ custom: [...r.custom, { id: uid(), label: label.trim(), time, days: [...days].sort() }] }); setLabel(''); setDays([]); }}><Plus size={16} />Adicionar</button>
      </div>
    </Fold>
    </>
  );
}

let openSleep = false;
function SleepSection({ r, setR: setR0 }: { r: Reminders; setR: (p: Partial<Reminders>) => Promise<unknown> }) {
  const settings = useSettings();
  const setR = (p: Partial<Reminders>) => { if (p.sleep && !r.sleep) openSleep = true; return setR0(p); };
  const sp = sleepPlan(r);
  if (!settings) return null;
  if (!sp) {
    return (
      <Fold id="sono" title="Sono" icon={<Moon size={19} />} testId="sleep" summary="Ainda sem horário de acordar">
        <p className="small" style={{ marginTop: 0 }}>Diga a que horas quer acordar e quantas horas quer dormir. O Rittu calcula a hora de deitar, avisa antes e organiza o resto do dia em volta.</p>
        <button className="btn btn-ink btn-sm" onClick={() => setR({ sleep: DEFAULT_SLEEP })} data-testid="sleep-start">Definir meu horário de sono</button>
      </Fold>
    );
  }
  const setS = (p: Partial<typeof sp>) => setR({ sleep: { ...sp, ...p } });
  // Referência: uma noite de dia útil (de segunda para terça).
  const ref = addDays(weekStart(todayKey()), 0);
  const bed = bedFor(sp, ref);
  const bedWeekend = sp.weekendWake ? bedFor(sp, addDays(ref, 4)) : undefined; // sexta para sábado
  const organize = async () => {
    const t = scheduleFromSleep(sp, ref);
    const meals = { ...DEFAULT_MEAL_TIMES, ...(settings.mealTimes ?? {}), cafe: t.cafe };
    await update<'settings'>('settings', { mealTimes: meals, skinTimes: { ...(settings.skinTimes ?? {}), am: t.skinAm, pm: t.skinPm }, reminders: { ...r, sleep: sp, morning: sp.alarm ? '' : t.morning, evening: t.evening } });
    toast(`Pronto: pele ${t.skinAm}, café ${t.cafe}, fechar o dia ${t.evening}, pele da noite ${t.skinPm}, deitar ${bed}`);
  };
  return (
    <Fold id="sono" title="Sono" icon={<Moon size={19} />} testId="sleep" defaultOpen={openSleep} summary={`Acordar ${sp.wake} - deitar ${bed} - ${hoursLabel(sp.hours)}`}>
      <div className="time-grid">
        <TimeField label="Acordar" value={sp.wake} onChange={(v) => setS({ wake: v })} />
        {sp.weekendWake ? <TimeField label="Acordar no fim de semana" value={sp.weekendWake} onChange={(v) => setS({ weekendWake: v })} /> : null}
      </div>
      <span className="label">Quanto quer dormir</span>
      <div className="chips">
        {[7, 7.5, 8, 8.5, 9].map((h) => <Chip key={h} on={sp.hours === h} onClick={() => setS({ hours: h })}>{hoursLabel(h)}</Chip>)}
      </div>
      <div className="sleep-result" data-testid="sleep-bed">
        <span className="small">Deitar e apagar a luz às</span>
        <span className="big-num num">{bed}</span>
        <span className="small">para dormir {hoursLabel(sp.hours)} e acordar às {wakeFor(sp, addDays(ref, 1))}{bedWeekend ? `. Sexta e sábado: ${bedWeekend}` : ''}.</span>
      </div>
      <p className="field-hint">A conta já inclui {sp.latency} min para pegar no sono. Para atletas em semana de treino, 8 h ou mais é o mais seguro para recuperar.</p>
      <div className="chips" style={{ marginTop: 6 }}>
        <Chip on={sp.alarm} onClick={() => setS({ alarm: !sp.alarm })}>Alarme para acordar</Chip>
        <Chip on={sp.bed} onClick={() => setS({ bed: !sp.bed })}>Aviso 15 min antes de deitar</Chip>
        <Chip on={!!sp.weekendWake} onClick={() => setS({ weekendWake: sp.weekendWake ? undefined : '07:30' })}>Outro horário no fim de semana</Chip>
      </div>
      <Acao className="btn btn-ink btn-block" style={{ marginTop: 12 }} onClick={organize} data-testid="sleep-organize">Organizar meus horários pelo sono</Acao>
      <p className="field-hint">Ajusta pele da manhã, café, abertura do dia, fechar o dia e pele da noite em volta desses horários. Almoço, lanche e jantar ficam como estão.</p>
      {sp.alarm && <p className="field-hint">O alarme do Rittu é uma notificação que toca e vibra até você tocar nela. {aparelho() === 'iphone' ? 'O iPhone pode silenciá-la no modo Foco e não a deixa vibrar sem parar' : 'O Android pode segurá-la no modo Não perturbe ou na economia de bateria'}, então deixe também o despertador do celular às {sp.wake} como garantia.</p>}
    </Fold>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="nutr-cell"><span>{label}</span><TimeInput value={value} onChange={onChange} label={`Horário: ${label}`} /></label>
  );
}

export function IntervalsSection() {
  const settings = useSettings();
  const session = useSync((s) => s.session);
  const [key, setKey] = useState('');
  const [athlete, setAthlete] = useState('');
  const [busy, setBusy] = useOcupado('intervals');
  if (!settings) return null;
  const conn = settings.intervals;
  const run = async () => {
    setBusy(true);
    try {
      const r = await syncIntervalsNow(30);
      await update<'settings'>('settings', { intervals: { ...(conn ?? {}), connected: true, lastSync: Date.now() } });
      toast(`${r.pushed} treinos enviados (MyWhoosh e relógio); ${r.activities} atividades e ${r.wellness} dias de sono e passos recebidos`, undefined, 'default', { important: true });
    } catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); }
  };
  return (
    <Fold title="Relógio e apps de treino" icon={<Link2 size={19} />} testId="intervals" summary={conn?.connected ? `Conectado pelo intervals.icu${conn.lastSync ? ` - ${new Date(conn.lastSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}`  : 'Garmin, Polar, Suunto, Coros, Wahoo, Zwift, MyWhoosh'}>
      {!session ? <p className="small">Entre com Google para conectar.</p> : conn?.connected ? (
        <>
          <p className="small" style={{ marginTop: 4 }}>Conectado pelo intervals.icu. A cada hora o Rittu envia os treinos planejados dos próximos 7 dias: os pedais aparecem no MyWhoosh e as corridas vão ao relógio, com alvo de FC em cada bloco. E recebe os treinos feitos, sono, VFC, FC de repouso e passos.{conn.lastSync ? ` Última atualização: ${new Date(conn.lastSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}</p>
          <div className="row wrap" style={{ gap: 8 }}>
            <Acao className="btn btn-ink btn-sm" onClick={run} disabled={busy} data-testid="intervals-sync"><RefreshCw size={15} />{busy ? 'Atualizando…' : 'Atualizar agora'}</Acao>
            <Acao className="btn btn-soft btn-sm" onClick={async () => { try { await desconectar('intervals'); await update<'settings'>('settings', { intervals: { connected: false } }); } catch (e: any) { toast(e.message, undefined, 'error'); } }}>Desconectar</Acao>
          </div>
        </>
      ) : (
        <>
          <p className="small" style={{ marginTop: 4 }}>A ponte é o intervals.icu, gratuito. Ele conversa com Garmin, Polar, Suunto, Coros, Wahoo, Zwift, MyWhoosh, Oura e outros: traz treinos, sono, variação cardíaca e passos, e leva os treinos do Rittu para o relógio e o rolo.</p>
          <ol className="small" style={{ paddingLeft: 18, margin: '6px 0 10px' }}>
            <li>Crie a conta em intervals.icu. Em Settings, conecte direto o seu relógio e os apps em que treina, sem passar pelo Strava.</li>
            <li>No fim da página Settings, em Developer Settings, gere a <b>API Key</b> e copie o <b>Athlete ID</b> (começa com "i").</li>
            <li>Cole aqui. A chave fica guardada só no servidor.</li>
          </ol>
          <input value={athlete} onChange={(e) => setAthlete(e.target.value)} placeholder="Athlete ID, ex.: i123456" aria-label="Athlete ID" />
          <input data-cod value={key} onChange={(e) => setKey(e.target.value)} placeholder="API Key" aria-label="API Key do intervals.icu" style={{ marginTop: 8 }} autoComplete="off" />
          <Acao className="btn btn-ink btn-sm" style={{ marginTop: 10 }} disabled={busy || key.trim().length < 10} onClick={async () => {
            setBusy(true);
            try { await conectar('intervals', key, { atleta: athlete }); setKey(''); await run(); }
            catch (e: any) { toast(e.message, undefined, 'error'); setBusy(false); }
          }}>Conectar</Acao>
        </>
      )}
    </Fold>
  );
}

/** Conexão com a tarefa do Claude que faz os ajustes pedidos nas telas. */
export function DevAssistSection() {
  const settings = useSettings();
  const session = useSync((s) => s.session);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  if (!settings) return null;
  const da = settings.devAssist ?? {};
  return (
    <Fold title="Ajustes do app com o Claude" icon={<Wrench size={19} />} testId="dev-settings" summary={`${da.connected ? 'Conectado' : 'Não conectado'} - aba ${da.hidden ? 'escondida' : 'visível'}`}>
      <Switch on={!da.hidden} onChange={(v) => update<'settings'>('settings', { devAssist: { ...da, hidden: !v } })} label="Mostrar a aba de ajuste nas telas" />
      {!session ? <p className="small">Entre com Google para conectar.</p> : da.connected ? (
        <>
          <p className="small" style={{ marginTop: 4 }}>Conectado. Cada "Finalizar ajuste" chama o Claude, que faz a mudança, testa, publica e responde na própria sessão.</p>
          <div className="row wrap" style={{ gap: 8 }}>
            <Acao className="btn btn-soft btn-sm" onClick={async () => { await removeDevRoutine(); await update<'settings'>('settings', { devAssist: { ...da, connected: false } }); toast('Desconectado'); }}>Desconectar</Acao>
          </div>
        </>
      ) : (
        <>
          <ol className="small" style={{ paddingLeft: 18, margin: '6px 0 10px' }}>
            <li>No computador, abra <b>claude.ai/code/routines</b> e entre na tarefa <b>Ajustes do Rittu</b>.</li>
            <li>Em <b>Select a trigger</b>, toque em <b>Add another trigger</b>, escolha <b>API</b> e depois <b>Generate token</b>.</li>
            <li>Copie o endereço e a chave (ela só aparece uma vez) e cole aqui. A chave fica guardada só no servidor.</li>
          </ol>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.anthropic.com/v1/claude_code/routines/trig_…/fire" aria-label="Endereço da tarefa" autoComplete="off" />
          <input data-cod value={token} onChange={(e) => setToken(e.target.value)} placeholder="Chave (sk-ant-…)" aria-label="Chave da tarefa" style={{ marginTop: 8 }} autoComplete="off" />
          <Acao className="btn btn-ink btn-sm" style={{ marginTop: 10 }} disabled={busy || !url.trim() || token.trim().length < 20} onClick={async () => {
            setBusy(true);
            try {
              await saveDevRoutine(url, token);
              await testDevRoutine();
              await update<'settings'>('settings', { devAssist: { ...da, connected: true } });
              setUrl(''); setToken(''); toast('Claude conectado');
            } catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); }
          }}>Conectar</Acao>
        </>
      )}
    </Fold>
  );
}
