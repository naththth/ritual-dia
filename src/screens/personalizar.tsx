// Personalizar: o que acompanhar, atalhos da barra, quem define cada plano, cores e como a IA fala com a pessoa.
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Check, FileUp, Feather, ShieldCheck, Share2 } from 'lucide-react';
import { PageHead, iconeModulo } from './common';
import { useModulos, useSettings } from '../db/hooks';
import { get, update } from '../db/db';
import { ACOMP, AREAS_ACOMP, MAX_BARRA, MODULOS, acompDe, alternar, barraDe, comAcomp, moduloInfo } from '../domain/modulos';
import { AREA_COR } from '../domain/anel';
import { PALETAS } from '../domain/paletas';
import { aiAvailable, askAI } from '../domain/ai';
import { SO_COM_IA, semIANoPlano } from '../domain/planos';
import { useRecursos } from '../sync/recursos';
import { AreasDoGratis } from './planos';
import { shrinkImage } from '../lib/image';
import { useAutoSave } from '../ui/autosave';
import { toast } from '../state/store';
import type { Acompanhamento, AreaAcomp, ModuleId, PaletaId, Settings, Tema } from '../db/types';
import { ChatButton, type Domain } from './specialist';

export function ModulosGrid({ on, onToggle, semPauta }: { on: Set<ModuleId>; onToggle: (id: ModuleId) => void; /** Plano sem IA: a Pauta não é oferecida. */ semPauta?: boolean }) {
  return (
    <div className="md-grid" role="group" aria-label="O que você quer acompanhar">
      {MODULOS.filter((m) => !semPauta || m.id !== SO_COM_IA).map((m) => (
        <button key={m.id} className={`md ${on.has(m.id) ? 'on' : ''}`} aria-pressed={on.has(m.id)} style={{ ['--mc-a' as string]: AREA_COR[m.id].fundo, ['--mc-b' as string]: AREA_COR[m.id].tinta, ['--mc-c' as string]: AREA_COR[m.id].forte }} onClick={() => onToggle(m.id)} data-testid={`md-${m.id}`}>
          <span className="md-ic">{iconeModulo(m.id, 20)}</span>
          <span className="md-ok" aria-hidden>{on.has(m.id) && <Check size={14} strokeWidth={3.2} />}</span>
          <b>{m.nome}</b><small>{m.oque}</small>
        </button>
      ))}
    </div>
  );
}

export function Paletas({ value, onChange }: { value?: PaletaId; onChange: (id: PaletaId) => void }) {
  const v = value ?? 'terra';
  return (
    <div className="pal-grid" role="radiogroup" aria-label="Paleta de cores">
      {PALETAS.map((p) => (
        <button key={p.id} role="radio" aria-checked={v === p.id} className={`pal ${v === p.id ? 'on' : ''}`} style={{ background: p.papel, color: p.cores[0] }} onClick={() => onChange(p.id)} data-testid={`pal-${p.id}`}>
          <span className="pal-c" aria-hidden>{p.cores.map((c) => <i key={c} style={{ background: c }} />)}</span>
          <b>{p.nome}</b>
        </button>
      ))}
    </div>
  );
}

export function TemaEscolha({ value, onChange }: { value?: Tema; onChange: (v: Tema) => void }) {
  return (
    <div className="pf-opts" role="radiogroup" aria-label="Tema" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      {([['claro', 'Claro'], ['escuro', 'Escuro'], ['auto', 'Do aparelho']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={(value ?? 'claro') === k} className={(value ?? 'claro') === k ? 'on' : ''} onClick={() => onChange(k)} data-testid={`tema-${k}`}><b>{l}</b></button>)}
    </div>
  );
}

export function Tratamento({ value, onChange }: { value?: Settings['tratamento']; onChange: (v: NonNullable<Settings['tratamento']>) => void }) {
  return (
    <div className="pf-opts" role="radiogroup" aria-label="Como a IA fala com você" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      {([['f', 'Feminino'], ['m', 'Masculino'], ['n', 'Neutro']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={(value ?? 'n') === k} className={(value ?? 'n') === k ? 'on' : ''} onClick={() => onChange(k)}><b>{l}</b></button>)}
    </div>
  );
}

/** As três opções de uma área. Usada aqui, na primeira abertura e no alto da tela de plano. */
export function OpcoesAcomp({ area, value, onChange }: { area: AreaAcomp; value?: Acompanhamento['modo']; onChange: (m: Acompanhamento['modo']) => void }) {
  const t = ACOMP[area];
  const semIA = useRecursos((r) => semIANoPlano(r.plano)); // sem IA no plano, o app não promete montar
  const ops = ([['pro', t.pro, 'O plano é o que essa pessoa definiu'], ['ia', t.ia, t.iaSub], ['livre', 'Só quero registrar', t.livreSub]] as [Acompanhamento['modo'], string, string][]).filter(([k]) => !semIA || k !== 'ia');
  return (
    <div className="pf-opts" role="radiogroup" aria-label={`Quem define: ${t.titulo}`} style={{ gridTemplateColumns: '1fr' }}>
      {ops.map(([k, l, d]) => <button key={k} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)} data-testid={`ac-${area}-${k}`}><b>{l}</b><small>{d}</small></button>)}
    </div>
  );
}

const DOMINIO: Record<AreaAcomp, Domain> = { treino: 'training', dieta: 'food', pele: 'skin' };

/** Alto da tela de plano: quem define, e o plano do profissional colado, fotografado ou em PDF, pronto para passar ao app. */
export function QuemDefine({ area }: { area: AreaAcomp }) {
  const nav = useNavigate();
  const settings = useSettings();
  const a = acompDe(settings, area);
  const [trocar, setTrocar] = useState(false);
  if (!settings) return null;
  const escolher = async (modo: Acompanhamento['modo']) => { const s = await get<'settings'>('settings'); if (s) await update<'settings'>('settings', comAcomp(s, area, { ...(s.acomp?.[area] ?? {}), modo, at: Date.now() })); setTrocar(false); };
  const t = ACOMP[area];
  const rotulo = a?.modo === 'pro' ? t.proCurto : a?.modo === 'livre' ? 'Só registrar' : a?.modo === 'ia' ? 'O app monta com você' : 'Ainda não escolhido';
  return (
    <section className="block b-paper qd" data-testid={`qd-${area}`}>
      <div className="row between" style={{ gap: 10 }}><span><span className="tiny muted">Quem define o plano</span><br /><b>{rotulo}</b></span><button className="link small" onClick={() => setTrocar(!trocar)} aria-expanded={trocar}>{trocar ? 'Fechar' : a ? 'Trocar' : 'Escolher'}</button></div>
      {trocar && <div style={{ marginTop: 10 }}><OpcoesAcomp area={area} value={a?.modo} onChange={escolher} /></div>}
      {!trocar && a?.modo === 'pro' && <PlanoDoPro area={area} plano={a.plano} />}
      {!trocar && a?.modo === 'pro' && <button className="link small" onClick={() => nav(`/resumo/${area}`)} data-testid={`qd-resumo-${area}`}><Share2 size={14} style={{ marginRight: 6 }} />Resumo para levar à consulta</button>}
    </section>
  );
}

function PlanoDoPro({ area, plano }: { area: AreaAcomp; plano?: string }) {
  const [aberto, setAberto] = useState(false);
  const [txt, setTxt] = useState(plano ?? '');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const salvar = async (v: string) => { const s = await get<'settings'>('settings'); if (s && (s.acomp?.[area]?.plano ?? '') !== v) await update<'settings'>('settings', { acomp: { ...(s.acomp ?? {}), [area]: { ...(s.acomp?.[area] ?? {}), modo: 'pro', plano: v, at: Date.now() } } }); };
  useAutoSave(txt, salvar, { ready: aberto, delay: 700 });
  const ler = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setBusy(true);
    try {
      const imgs: { mime: string; data: string }[] = [];
      for (const f of Array.from(fs).slice(0, 4)) {
        if (f.type === 'application/pdf') {
          if (f.size > 12 * 1024 * 1024) throw new Error('PDF grande demais (máximo 12 MB).');
          const b = new Uint8Array(await f.arrayBuffer()); let s = '';
          for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
          imgs.push({ mime: 'application/pdf', data: btoa(s) });
        } else { const s = await shrinkImage(f, 2000); imgs.push({ mime: s.mime, data: s.data }); }
      }
      const r = await askAI<any>('plano_ler', { area: area === 'pele' ? 'cuidados com a pele' : area }, imgs);
      if (!r.texto?.trim()) throw new Error(r.aviso || 'Não encontrei um plano neste arquivo.');
      const novo = [txt.trim(), String(r.texto).trim()].filter(Boolean).join('\n\n');
      setTxt(novo); await salvar(novo);
    } catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };
  if (!aberto) return <button className="btn btn-soft btn-block" style={{ marginTop: 12 }} onClick={() => setAberto(true)} data-testid={`plano-abrir-${area}`}>{plano?.trim() ? 'Ver ou trocar o plano recebido' : 'Trazer o plano que recebi'}</button>;
  return (
    <div style={{ marginTop: 12 }}>
      <label className="label" style={{ marginTop: 0 }} htmlFor={`plano-${area}`}>Plano recebido</label>
      <textarea id={`plano-${area}`} className="pf-text" style={{ minHeight: 150, resize: 'vertical' }} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={ACOMP[area].colar} data-testid={`plano-texto-${area}`} />
      <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
        <button className="btn btn-soft btn-sm" disabled={busy || !aiAvailable()} onClick={() => file.current?.click()}><FileUp size={16} />{busy ? 'Lendo…' : 'Ler de foto ou PDF'}</button>
      </div>
      <input ref={file} type="file" accept="application/pdf,image/*" multiple hidden onChange={(e) => ler(e.target.files)} />
      <p className="field-hint">Confira o texto lido. A IA passa este plano para o app como está, sem trocar nem acrescentar.</p>
      {txt.trim() && <ChatButton domain={DOMINIO[area]} label="Passar este plano para o app" doPlano />}
    </div>
  );
}

export function ModuloDesligado({ id }: { id: ModuleId }) {
  const s = useSettings();
  const m = moduloInfo(id);
  const plano = useRecursos((r) => r.plano);
  const fora = plano === 'gratis' || (plano === 'completo' && id === SO_COM_IA);
  return (
    <div className="screen" data-testid="modulo-desligado">
      <PageHead title={m.nome} withDate={false} />
      <section className="block b-paper">
        <p style={{ marginTop: 0 }}>{fora ? 'Esta área está fora do seu plano.' : 'Esta área está desligada.'} O que você já registrou continua guardado.</p>
        {fora ? <a className="btn btn-ink" href="#/planos" data-testid="modulo-planos">Ver planos e áreas</a> : <button className="btn btn-ink" onClick={() => update<'settings'>('settings', alternar(s, id))} data-testid="modulo-ligar">Ligar {m.nome}</button>}
      </section>
    </div>
  );
}

export function DiaLeve() {
  return (
    <section className="block b-olive dl" data-testid="dia-leve">
      <span><b><Feather size={18} />Dia leve</b><span className="small">Só o essencial. Lembretes de refeição, água, pele e os do Rittu da manhã e da noite ficam em silêncio.</span></span>
      <button className="pill-act pa-ghost" onClick={() => update<'settings'>('settings', { diaLeve: undefined })}>Voltar ao normal</button>
    </section>
  );
}

export function PersonalizarScreen() {
  const plano = useRecursos((r) => r.plano);
  const s = useSettings();
  const on = useModulos();
  if (!s) return null;
  const barra = barraDe(s);
  const naBarra = (id: ModuleId) => {
    const n = barra.includes(id) ? barra.filter((x) => x !== id) : [...barra, id].slice(-MAX_BARRA);
    if (n.length) void update<'settings'>('settings', { bar: [...n, ...(s.bar ?? []).filter((x) => !on.has(x))] }); // atalho de área fora do plano volta com ela
  };
  return (
    <div className="screen no-nav" data-testid="personalizar-screen">
      <PageHead title="Personalizar" withDate={false} />
      <h2 className="set-group" style={{ marginTop: 0 }}>O que você acompanha</h2>
      <p className="small muted">Desligar esconde a área no app todo, inclusive nos lembretes e na IA. Nada é apagado.</p>
      {plano === 'gratis' ? <AreasDoGratis /> : <ModulosGrid on={on} onToggle={(id) => update<'settings'>('settings', alternar(s, id))} semPauta={plano === 'completo'} />}

      <h2 className="set-group">Atalhos da barra</h2>
      <p className="small muted">Até {MAX_BARRA}. Hoje e Registrar ficam sempre lá.</p>
      <div className="chips">{MODULOS.filter((m) => on.has(m.id)).map((m) => <button key={m.id} className={`chip ${barra.includes(m.id) ? 'on' : ''}`} aria-pressed={barra.includes(m.id)} onClick={() => naBarra(m.id)} data-testid={`barra-${m.id}`}>{m.curto}</button>)}</div>

      {AREAS_ACOMP.some((a) => on.has(a)) && <h2 className="set-group">Quem define o plano</h2>}
      {AREAS_ACOMP.filter((a) => on.has(a)).map((a) => <div key={a}><span className="label">{ACOMP[a].titulo}</span><QuemDefine area={a} /></div>)}

      <h2 className="set-group">Cores</h2>
      <TemaEscolha value={s.theme} onChange={(theme) => update<'settings'>('settings', { theme })} />
      <div style={{ height: 10 }} />
      <Paletas value={s.palette} onChange={(id) => update<'settings'>('settings', { palette: id })} />

      <h2 className="set-group">Como a IA fala com você</h2>
      <Tratamento value={s.tratamento} onChange={(v) => update<'settings'>('settings', { tratamento: v })} />
      <a className="lib-item" href="#/ia" style={{ marginTop: 14 }}><span className="lib-icon"><Bot size={20} /></span><span className="grow"><b>Sua IA</b><br /><span className="small muted">Nome, jeito de falar e o que a IA sabe</span></span></a>
      <a className="lib-item" href="#/perfil?s=sobre" style={{ marginTop: 14 }}><span className="lib-icon"><ShieldCheck size={20} /></span><span className="grow"><b>Contar mais sobre você</b><br /><span className="small muted">História, objetivos e saúde, no Perfil</span></span></a>
    </div>
  );
}
