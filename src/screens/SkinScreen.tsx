import { Acao } from '../ui/acao';
import { useSemIA } from '../ui/semia';
import { UndoSlot } from '../ui/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Plus, Search, ScanFace, Camera, X, RotateCcw, ListOrdered } from 'lucide-react';
import { useApp } from '../state/store';
import { useAll, useByDate } from '../db/hooks';
import { PageHead , useBack } from './common';
import { SpecialistButton } from './specchat';
import { Chip, Seg, Sheet, Empty, Fold } from '../ui/ui';
import { GROUPS, SKIN_CONDITIONS, SKIN_SIGNALS, INTENSITY_LABEL, BODY_SIGNALS, HAIR_SIGNALS } from '../domain/defaults';
import { activesTogether, planFor, plannedSkin, plannedTraining } from '../domain/rules';
import { nightAdjust } from '../domain/skinAdapt';
import { effectiveSleep } from '../domain/wellness';
import { cycleInfo } from '../domain/cycle';
import { useCycle } from './cycle';
import { saveSkin, skinId, deleteRecord, skipPlanned } from '../domain/actions';
import { update, upsert } from '../db/db';
import { AREAS, OWNED, STEPS, applicationOrder, layerLabel, layerOf, productStep, shortUse, type Area, type Step } from '../domain/skinSteps';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { SpecialistLink } from './specchat';
import { ProductThumb } from '../ui/ProductThumb';
export { ProductThumb };
import type { Product, ProductGroup, SkinCondition } from '../db/types';
import { PhotoStrip } from './photos';
import { ProductForm } from './library/ProductForm';


export function SkinScreen() {
  const semIA = useSemIA();
  const date = useApp((s) => s.date);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const back = useBack();
  // Corpo e cabelo fazem parte da rotina da manhã ou da noite; links antigos para essas abas abrem a noite.
  const initial = params.get('p');
  const [period, setPeriod] = useState<'am' | 'pm'>(() => (initial === 'am' || initial === 'pm' ? initial : initial ? 'pm' : new Date().getHours() < 14 ? 'am' : 'pm'));
  const logs = useByDate('skin', date);
  const photos = useByDate('photo', date);
  const products = useAll('product');
  const plans = useAll('plan');
  const log = logs?.find((l) => l.period === period);
  const plan = planFor(plans ?? [], 'skin', date);
  const workouts = useByDate('workout', date);
  const wellness = useByDate('wellness', date);
  const tmpls = useAll('wtemplate');
  const skips = useByDate('skip', date);
  const dayExtras = useByDate('extra', date);
  const { stats: cStats, profile } = useCycle();

  const [recovery, setRecovery] = useState(false);
  const [condition, setCondition] = useState<SkinCondition | undefined>();
  const [signals, setSignals] = useState<Record<string, 1 | 2 | 3>>({});
  const [used, setUsed] = useState<string[]>([]);
  const [note, setNote] = useState('');
  /** Onde ela tocou em "adicionar": o seletor abre já filtrado por etapa e área. */
  const [picker, setPicker] = useState<{ step: Step; area: Area } | null>(null);
  const [loadedKey, setLoadedKey] = useState('');

  // Carrega o registro ao abrir o dia/período (ou quando chega de outro aparelho). Gravações feitas aqui não recarregam
  // o formulário por cima do que ela está tocando ou digitando.
  const key = `${date}:${period}:${log?.updatedAt ?? 'none'}`;
  const ownWrite = useRef(0);
  const snap = useRef('');
  /** Para qual dia e período o formulário foi carregado: evita gravar o de um período no outro ao trocar. */
  const [formDp, setFormDp] = useState('');
  useEffect(() => {
    if (!logs || key === loadedKey) return;
    setLoadedKey(key);
    if (log && log.updatedAt === ownWrite.current) return;
    setFormDp(`${date}:${period}`);
    setRecovery(!!log?.recovery);
    setCondition(log?.condition);
    setSignals(log?.signals ?? {});
    setUsed(log?.productIds ?? []);
    setNote(log?.note ?? '');
    snap.current = JSON.stringify([!!log?.recovery, log?.condition ?? null, log?.signals ?? {}, log?.productIds ?? [], log?.note ?? '']);
  }, [key, logs]);

  const [dropped, setDropped] = useState<string[]>([]);
  const dayMods = useMemo(() => ({ skips: skips ?? [], extras: dayExtras ?? [] }), [skips, dayExtras]);
  const basePlanned = useMemo(() => plannedSkin(plan, date, period, products ?? [], recovery, dayMods), [plan, date, period, products, recovery, dayMods]);
  const planned = basePlanned.filter((id) => !dropped.includes(id));
  // Ajuste da noite: pele de hoje, ativo da manhã, treino, sono e ciclo. Só aparece antes de registrar a noite.
  const adjustKey = `night-adjust:${date}`;
  const [choice, setChoice] = useState<string | null>(() => { try { return localStorage.getItem(adjustKey); } catch { return null; } });
  const adjust = useMemo(() => {
    if (period !== 'pm' || log || !products) return undefined;
    const skipped = new Set((skips ?? []).filter((x) => x.domain === 'training').map((x) => x.ref));
    const plannedW = plannedTraining(planFor(plans ?? [], 'training', date), date, dayExtras).map((id) => (tmpls ?? []).find((t) => t.id === id)).filter((t): t is NonNullable<typeof t> => !!t && !skipped.has(t.id));
    const w = (wellness ?? [])[0];
    return nightAdjust({
      plannedPm: plannedSkin(plan, date, 'pm', products, false, dayMods), recoveryPm: plan?.skin?.recovery?.pm ?? [], products,
      amLog: logs?.find((l) => l.period === 'am'), liveSignals: signals, liveCondition: condition,
      workouts: workouts ?? [], plannedWorkouts: plannedW, sleepH: effectiveSleep(w)?.h, phase: cycleInfo(date, cStats, profile)?.phase
    });
  }, [period, log, products, plan, date, logs, signals, condition, workouts, wellness, tmpls, plans, skips, dayExtras, dayMods, cStats, profile]);
  const decide = (c: 'applied' | 'kept') => { setChoice(c); try { localStorage.setItem(adjustKey, c); } catch { /* */ } };
  const applyAdjust = () => {
    if (!adjust) return;
    if (adjust.useRecovery) setRecovery(true); else setDropped(adjust.remove);
    setUsed((u) => u.filter((id) => !adjust.remove.includes(id)));
    decide('applied');
  };
  useEffect(() => { if (choice === 'applied' && adjust?.kind === 'swap' && !recovery && !dropped.length) { if (adjust.useRecovery) setRecovery(true); else setDropped(adjust.remove); } }, [choice, adjust?.kind]);
  const byId = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);
  // Revisão das camadas (nov/2026): roda uma vez por aparelho e põe cada camada na ordem da regra.
  useEffect(() => { void import('../domain/skinLayers').then((m) => m.migrateLayerRules()).catch(() => { /* */ }); }, []);
  /** O que ela tirou de hoje ("não vou usar"): sai da lista e do registro, e pode voltar com um toque. */
  const outToday = useMemo(() => (skips ?? []).filter((x) => x.domain === 'skin' && !x.deleted && x.ref.startsWith(`${period}:`)).map((x) => ({ skipId: x.id, id: x.ref.slice(period.length + 1) })).filter((x) => byId.has(x.id)), [skips, period, byId]);
  const leaveOut = (id: string) => {
    setUsed((u) => u.filter((x) => x !== id));
    void skipPlanned(date, 'skin', `${period}:${id}`, `${byId.get(id)?.name ?? 'Produto'} fora de hoje`);
  };
  const extras = used.filter((id) => !planned.includes(id));
  const alert = activesTogether(used, products ?? []);
  const toggle = (id: string) => setUsed((u) => (u.includes(id) ? u.filter((x) => x !== id) : [...u, id]));
  const areaOfId = (id: string) => (byId.get(id)?.area ?? 'rosto') as Area;
  const stepOfId = (id: string) => { const p = byId.get(id); return p ? productStep(p) : 'pos'; };
  // Combinado com a dermatologista para este dia: aparece marcado no produto.
  const byDerm = new Set((dayExtras ?? []).filter((e) => e.domain === 'skin' && e.ref.startsWith(`${period}:`)).map((e) => e.ref.slice(period.length + 1)));
  const shown = useMemo(() => applicationOrder([...planned, ...extras], byId), [planned.join(), extras.join(), byId]);
  const [reorder, setReorder] = useState<string | null>(null);
  /** Sobe ou desce um produto na ordem: passa para a camada do vizinho e as posições da camada são renumeradas. Vale para as próximas rotinas. */
  const move = async (list: string[], i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list]; [next[i], next[j]] = [next[j], next[i]];
    const layer = layerOf(byId.get(list[j])!);
    const same = next.filter((id) => id === list[i] || layerOf(byId.get(id)!) === layer);
    // Tudo de uma vez: a lista só redesenha quando a nova ordem inteira já está gravada.
    // Um patch por produto (duas gravações paralelas no mesmo registro se sobrescreveriam).
    await Promise.all(same.map((id, k) => update<'product'>(id, id === list[i] ? { layer, layerPos: (k + 1) * 10 } : { layerPos: (k + 1) * 10 })));
  };
  const pick = (id: string, target: { step: Step; area: Area }) => {
    const p = byId.get(id);
    // Escolhido numa etapa diferente da que o app deduziu: passa a ficar nessa etapa daqui em diante.
    if (p && !used.includes(id) && productStep(p) !== target.step) void update<'product'>(id, { step: target.step });
    toggle(id);
  };
  const hasBodyOrHair = planned.some((id) => areaOfId(id) !== 'rosto') || used.some((id) => areaOfId(id) !== 'rosto');
  const nSignals = Object.keys(signals).length;
  const toggleSignal = (id: string) => setSignals((x) => { const n = { ...x }; if (n[id]) delete n[id]; else n[id] = 1; return n; });

  const save = async (skipped = false) => {
    await saveSkin(date, period, {
      condition, signals, productIds: skipped ? [] : used, plannedIds: planned, recovery, note: note.trim() || undefined, skipped
    });
    back();
  };
  // Sem botão de salvar: cada toque (produto, sinal, condição) grava na hora; a observação, um instante depois de parar
  // de digitar. Ao sair da tela, o que faltava gravar grava antes.
  const flush = useRef<() => Promise<void>>(async () => undefined);
  flush.current = async () => {
    if (!loadedKey || formDp !== `${date}:${period}`) return;
    const now = JSON.stringify([recovery, condition ?? null, signals, used, note]);
    if (now === snap.current) return;
    snap.current = now;
    const rec = await upsert('skin', skinId(date, period), { date, period, condition, signals, productIds: used, plannedIds: planned, recovery, note: note || undefined, skipped: false });
    ownWrite.current = rec.updatedAt;
  };
  useEffect(() => {
    const prevNote = snap.current ? JSON.parse(snap.current)[4] : '';
    const id = setTimeout(() => void flush.current(), note !== prevNote ? 600 : 0);
    return () => clearTimeout(id);
  }, [recovery, condition, signals, used, note, formDp]);
  useEffect(() => () => { void flush.current(); }, []);

  return (
    <div className="screen no-nav with-save-bar" data-testid="skin-screen">
      <PageHead title={period === 'am' ? 'Rotina da manhã' : 'Rotina da noite'} right={<SpecialistButton domain="skin" />} />
      <Seg value={period} onChange={(p) => setPeriod(p)} options={[{ id: 'am', label: 'Manhã' }, { id: 'pm', label: 'Noite' }]} label="Período" />

      {adjust && choice !== 'kept' && !(choice === 'applied' && adjust.kind === 'swap') && (
        <section className={`night-adjust ${adjust.kind}`} data-testid="night-adjust" role="note">
          <b>{adjust.title}</b>
          <p className="small" style={{ margin: '4px 0 0' }}>Por quê: {adjust.reasons.join('; ')}.</p>
          <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
            {adjust.kind === 'swap' && <button className="pill-act pa-rose" onClick={applyAdjust} data-testid="night-adjust-apply">{adjust.useRecovery ? 'Usar a recuperação hoje' : 'Tirar hoje'}</button>}
            <button className="pill-act pa-ghost" onClick={() => decide('kept')} data-testid="night-adjust-keep">{adjust.kind === 'swap' ? 'Manter o plano' : 'Ok'}</button>
          </div>
        </section>
      )}
      {choice === 'applied' && adjust?.kind === 'swap' && <p className="small" style={{ margin: '14px 0 0' }} data-testid="night-adjust-done">Ajuste de hoje aplicado: sem ativo forte esta noite. <button className="link" style={{ minHeight: 0 }} onClick={() => { setDropped([]); setRecovery(false); decide('kept'); }}>Desfazer</button></p>}

      {planned.length > 0 && (
        <section className="skin-progress" data-testid="skin-progress">
          <div className="sp-ring" style={{ ['--p' as any]: `${shown.length ? Math.round((used.length / shown.length) * 100) : 0}` }}><span className="num">{used.length}<small>/{shown.length}</small></span></div>
          <div className="grow">
            <b>{used.length === 0 ? 'Nada marcado ainda' : used.length >= shown.length ? 'Tudo marcado' : `${shown.length - used.length} ${shown.length - used.length === 1 ? 'produto falta' : 'produtos faltam'}`}</b>
            <span className="small">{recovery ? 'Lista de recuperação' : 'Do seu plano para hoje'}, na ordem de aplicação</span>
          </div>
          <button className="pill-act pa-rose" onClick={() => setUsed((u) => Array.from(new Set([...u, ...planned])))} data-testid="skin-use-all" disabled={used.length >= shown.length}>Usei tudo</button>
        </section>
      )}
      <div className="row between" style={{ margin: '4px 0 0', gap: 8 }}>
        <span className="small muted">Pele irritada ou sensível hoje?</span>
        <button className={`chip ${recovery ? 'on c-rose' : ''}`} onClick={() => setRecovery(!recovery)} aria-pressed={recovery} style={{ minHeight: 36 }}>Modo recuperação</button>
      </div>
      {recovery && planned.length === 0 && <p className="notice calm">Você ainda não montou a lista de recuperação. Configure em Rotina de cuidados, aba Recuperação.</p>}
      {planned.length === 0 && !recovery && (
        <p className="notice calm">Sem plano para este dia. Marque abaixo o que usou ou <button className="link" style={{ minHeight: 0 }} onClick={() => nav('/cuidados/rotina')}>monte o plano</button>.</p>
      )}
      {STEPS.map((st) => {
        const ids = shown.filter((id) => byId.get(id) && stepOfId(id) === st.id);
        return (
          <section key={st.id} className="stage" data-testid={`stage-${st.id}`} aria-label={st.label}>
            <div className="stage-head">
              <h3>{st.label}</h3>
              <span className="hint">{st.hint}</span>
            </div>
            {/* Rosto, cabelo e corpo sempre à vista: o que está vazio mostra só o botão de adicionar. */}
            {AREAS.map((a) => {
              const list = ids.filter((id) => areaOfId(id) === a.id);
              if (!list.length) return null;
              const n = list.filter((id) => used.includes(id)).length;
              return (
                <div key={a.id} className="stage-area" data-testid={`skin-sec-${st.id}-${a.id}`}>
                  <h4 className="sec-cap">{a.label} <span>{list.length ? `${n} de ${list.length}` : 'nada hoje'}{list.length > 1 && <button className="link reorder-link" onClick={() => setReorder(reorder === `${st.id}-${a.id}` ? null : `${st.id}-${a.id}`)} data-testid={`reorder-${st.id}-${a.id}`}>{reorder === `${st.id}-${a.id}` ? 'Pronto' : 'Mudar ordem'}</button>}</span></h4>
                  {list.map((id, k) => reorder === `${st.id}-${a.id}` ? (
                    <div key={id} className="pick reorder" data-testid="reorder-row">
                      <span className="step-num" aria-hidden>{k + 1}</span>
                      <ProductThumb p={byId.get(id)!} />
                      <span className="grow"><span className="brand">{byId.get(id)!.brand}</span><br /><span className="nm">{byId.get(id)!.name}</span></span>
                      <button className="icon-btn" aria-label="Subir" disabled={k === 0} onClick={() => void move(list, k, -1)}><ArrowUp size={18} /></button>
                      <button className="icon-btn" aria-label="Descer" disabled={k === list.length - 1} onClick={() => void move(list, k, 1)}><ArrowDown size={18} /></button>
                    </div>
                  ) : (
                    <div key={id} className="pick-wrap">
                      <ProductPick p={byId.get(id)!} num={k + 1} on={used.includes(id)} onClick={() => toggle(id)} tag={!planned.includes(id) ? 'fora do plano' : byDerm.has(id) ? 'da dermato, hoje' : undefined} />
                      {planned.includes(id) && <button className="pick-out" aria-label={`Não vou usar ${byId.get(id)!.name} hoje`} title="Não vou usar hoje" onClick={() => leaveOut(id)} data-testid="skin-leave-out"><X size={15} strokeWidth={2.4} /></button>}
                    </div>
                  ))}
                  <button className="add-in" onClick={() => setPicker({ step: st.id, area: a.id })} data-testid={`skin-add-${st.id}-${a.id}`}><Plus size={16} />{list.length ? `Outro produto de ${a.label.toLowerCase()}` : `Adicionar produto de ${a.label.toLowerCase()}`}</button>
                </div>
              );
            })}
            {AREAS.some((a) => !ids.some((id) => areaOfId(id) === a.id)) && (
              <div className="stage-adds">
                {!ids.length && <span className="small muted">Nada nesta etapa hoje.</span>}
                {AREAS.filter((a) => !ids.some((id) => areaOfId(id) === a.id)).map((a) => (
                  <button key={a.id} className="mini-add" onClick={() => setPicker({ step: st.id, area: a.id })} data-testid={`skin-add-${st.id}-${a.id}`}><Plus size={14} />{a.label}</button>
                ))}
              </div>
            )}
          </section>
        );
      })}

      {outToday.length > 0 && (
        <div className="out-today" data-testid="skin-out-today">
          <span className="small muted">Fora de hoje, não entram no registro:</span>
          <div className="chips">
            {outToday.map((x) => <Acao key={x.skipId} className="chip out-chip" onClick={() => deleteRecord(x.skipId, `${byId.get(x.id)!.name} voltou para hoje`)} aria-label={`Trazer ${byId.get(x.id)!.name} de volta`}><RotateCcw size={14} />{byId.get(x.id)!.name}</Acao>)}
          </div>
        </div>
      )}

      {shown.some((id) => areaOfId(id) === 'rosto') && (
        <Fold title="Por que nessa ordem" icon={<ListOrdered size={19} />} testId="skin-order-why" summary="Do que lava ao que sela, do mais fino ao mais denso">
          <p className="small" style={{ margin: 0 }}>Primeiro o que lava: óleo ou micelar, depois a limpeza. Depois do banho, do preparo ao que sela. O tônico prepara a pele; o pontual na espinha e o ativo de tratamento (ácido, retinol, azelaico) entram com a pele ainda limpa e seca, antes das camadas de hidratação, para agir sem barreira. Em seguida essência e séruns, do mais aquoso ao mais denso, com vitamina C sempre primeiro; olhos; hidratante; o reparador ou óleo; e, de manhã, o protetor por último. Dentro de cada camada vale a mesma regra de textura; se quiser outra ordem, use Mudar ordem.</p>
        </Fold>
      )}

      <Fold title="Como está a pele" icon={<ScanFace size={19} />} tone="rose" testId="skin-signals"
        summary={[condition ? SKIN_CONDITIONS.find((c) => c.id === condition)?.label : '', nSignals ? `${nSignals} ${nSignals === 1 ? 'sinal' : 'sinais'}: ${Object.keys(signals).map((id) => [...SKIN_SIGNALS, ...BODY_SIGNALS, ...HAIR_SIGNALS].find((x) => x.id === id)?.label.toLowerCase()).filter(Boolean).slice(0, 3).join(', ')}` : 'Sem sinais marcados'].filter(Boolean).join(' - ')}>
      <span className="label" style={{ marginTop: 0 }}>Como está a pele</span>
      <div className="chips">
        {SKIN_CONDITIONS.map((c) => <Chip key={c.id} color="rose" on={condition === c.id} onClick={() => setCondition(condition === c.id ? undefined : c.id)}>{c.label}</Chip>)}
      </div>
      <span className="label">Sinais no rosto</span>
      <div className="chips">
        {SKIN_SIGNALS.map((x) => <Chip key={x.id} color="rose" on={!!signals[x.id]} testId={`sig-${x.id}`} onClick={() => toggleSignal(x.id)}>{x.label}</Chip>)}
      </div>
      {Object.keys(signals).filter((id) => SKIN_SIGNALS.some((x) => x.id === id)).length > 0 && (
        <div style={{ marginTop: 10 }}>
          {Object.entries(signals).filter(([id]) => SKIN_SIGNALS.some((x) => x.id === id)).map(([id, lvl]) => (
            <div key={id} className="row between" style={{ minHeight: 48 }}>
              <span className="small" style={{ fontWeight: 600 }}>{SKIN_SIGNALS.find((s) => s.id === id)?.label}</span>
              <div className="row" style={{ gap: 4 }}>
                {([1, 2, 3] as const).map((n) => (
                  <button key={n} className={`chip ${lvl === n ? 'on c-rose' : ''}`} style={{ minHeight: 38, padding: '0 12px', fontSize: 13.5 }} onClick={() => setSignals((x) => ({ ...x, [id]: n }))}>{INTENSITY_LABEL[n]}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {hasBodyOrHair && (
        <>
          <span className="label">Corpo e cabelo</span>
          <div className="chips" data-testid="body-hair-signals">
            {[...BODY_SIGNALS, ...HAIR_SIGNALS].map((x) => <Chip key={x.id} color="rose" on={!!signals[x.id]} testId={`sig-${x.id}`} onClick={() => toggleSignal(x.id)}>{x.label}</Chip>)}
          </div>
        </>
      )}

      </Fold>

      {!semIA && <div className="row between" style={{ marginTop: 14, gap: 10, flexWrap: 'wrap' }}>
        <span className="small muted" style={{ flex: '1 1 160px' }}>Quer mudar a rotina de hoje ou da semana?</span>
        <SpecialistLink domain="skin" label="Falar com a dermatologista" />
      </div>}

      {alert.length > 0 && (
        <p className="notice" style={{ marginTop: 12 }} role="note">
          Você marcou {alert.map((p) => p.name).join(' e ')} como ativos e eles estão juntos {({ rosto: 'no rosto', corpo: 'no corpo', cabelo: 'no couro cabeludo' } as Record<string, string>)[alert[0].area ?? 'rosto']} neste período. Confira se é isso mesmo. É só um lembrete, não uma recomendação.
        </p>
      )}

      <Fold title="Fotos e observação" icon={<Camera size={19} />} testId="skin-extras" defaultOpen={!!note}
        summary={[(photos ?? []).filter((p) => p.period === period).length ? `${(photos ?? []).filter((p) => p.period === period).length} fotos` : 'Sem fotos', note ? 'com observação' : ''].filter(Boolean).join(' - ')}>
        <PhotoStrip date={date} period={period} photos={(photos ?? []).filter((p) => p.period === period)} />
        <span className="label">Observação</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label="Observação" placeholder="Algo que mudou, reação, textura…" />
      </Fold>

      <UndoSlot scope="skin" />

      <div className="save-bar">
        {log ? (
          <Acao className="btn btn-soft" onClick={async () => { await deleteRecord(skinId(date, period), 'Registro da rotina apagado', 'skin'); }}>Apagar</Acao>
        ) : (
          <Acao className="btn btn-soft" onClick={() => save(true)}>Pular</Acao>
        )}
        <button className="btn btn-ink grow" onClick={async () => { await flush.current(); back(); }} data-testid="skin-save">Pronto{shown.length ? ` - ${used.length} de ${shown.length}` : ''}</button>
      </div>

      <ProductPicker open={!!picker} onClose={() => setPicker(null)} selected={used} onToggle={(id) => (picker ? pick(id, picker) : toggle(id))} area={picker?.area} step={picker?.step} />
    </div>
  );
}

export function ProductPick({ p, on, onClick, tag, num }: { p: Product; on: boolean; onClick: () => void; tag?: string; num?: number }) {
  if (!p) return null;
  return (
    <button className={`pick ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} data-testid="product-pick">
      <span className={`check ${on ? 'on' : ''}`} aria-hidden>{on && '✓'}</span>
      <ProductThumb p={p} />
      <span className="grow">
        {num != null && <span className="step-line" data-testid="step-line">Passo {num} - {layerLabel(layerOf(p))}</span>}
        <span className="brand">{p.brand}</span><br />
        <span className="nm">{p.name}</span>
        {num != null && shortUse(p) && <span className="use-line">{shortUse(p)}</span>}
        {tag && <><br /><span className="step-tag">{tag}</span></>}
      </span>
      {p.active && <span className="prio baixa">ativo</span>}
    </button>
  );
}

export function ProductPicker({ open, onClose, selected, onToggle, area, step }: { open: boolean; onClose: () => void; selected: string[]; onToggle: (id: string) => void; area?: 'rosto' | 'corpo' | 'cabelo'; step?: Step }) {
  const products = useAll('product');
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<ProductGroup | ''>('');
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (open) { setQ(''); setGroup(''); setAdding(false); } }, [open, area, step]);
  // Por padrão, tudo o que ela tem (em uso, guardado, para conferir); com o filtro, também o que acabou ou quer comprar.
  const list = (products ?? [])
    .filter((p) => showAll ? !['arquivado', 'de_outra'].includes(p.status) : OWNED.has(p.status))
    .filter((p) => !area || p.area === area)
    .filter((p) => !group || p.group === group)
    .filter((p) => !q || `${p.brand} ${p.name}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (step ? Number(productStep(b) === step) - Number(productStep(a) === step) : 0) || Number(b.status === 'em_uso') - Number(a.status === 'em_uso') || a.brand.localeCompare(b.brand));
  const areaLabel = AREAS.find((a) => a.id === area)?.label;
  const stepLabel = STEPS.find((s) => s.id === step)?.label.toLowerCase();
  const tagOf = (p: Product) => {
    const bits = [p.status !== 'em_uso' ? STATUS_SHORT[p.status] : '', step && productStep(p) !== step ? `passa para ${stepLabel}` : ''].filter(Boolean);
    return bits.length ? bits.join(' - ') : undefined;
  };
  return (
    <Sheet open={open} onClose={onClose} title={areaLabel ? `${areaLabel}${stepLabel ? ` - ${stepLabel}` : ''}` : 'Minha lista'} sub="Os produtos que você tem. Toque para marcar como usado." footer={<button className="btn btn-ink" onClick={onClose}>Pronto</button>}>
      {adding ? (
        <ProductForm initial={{ area: area ?? 'rosto', group: area === 'cabelo' ? 'cabelo' : area === 'corpo' ? 'corpo' : step === 'banho' ? 'limpeza' : 'hidratacao', step }} onDone={(p) => { setAdding(false); if (p) onToggle(p.id); }} />
      ) : (
        <>
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--ink-2)' }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto" style={{ paddingLeft: 40 }} aria-label="Buscar produto" />
          </div>
          {!area && (
            <div className="chips scroll" style={{ marginBottom: 10 }}>
              <Chip on={!group} onClick={() => setGroup('')}>Todos</Chip>
              {GROUPS.map((g) => <Chip key={g.id} color="rose" on={group === g.id} onClick={() => setGroup(group === g.id ? '' : g.id)}>{g.label}</Chip>)}
            </div>
          )}
          {list.map((p) => <ProductPick key={p.id} p={p} on={selected.includes(p.id)} onClick={() => onToggle(p.id)} tag={tagOf(p)} />)}
          {list.length === 0 && <Empty text={q ? 'Nenhum produto com esse nome.' : areaLabel ? `Nenhum produto de ${areaLabel.toLowerCase()} cadastrado.` : 'Nenhum produto com esse filtro.'} />}
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Só os que tenho' : 'Incluir os que acabaram'}</button>
            <button className="btn btn-soft btn-sm" onClick={() => setAdding(true)}><Plus size={16} />Cadastrar produto</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

const STATUS_SHORT: Record<string, string> = { guardado: 'guardado', conferir: 'para conferir', acabou: 'acabou', quero_comprar: 'quero comprar' };
