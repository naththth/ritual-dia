// Personalizar: o que acompanhar, atalhos da barra, quem define cada plano, cores e como a IA fala com a pessoa.
import { Acao } from '../ui/acao';
import { useCortesia, useSemIA } from '../ui/semia';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Check, Feather, ShieldCheck, Share2 } from 'lucide-react';
import { PageHead, iconeModulo } from './common';
import { useAll, useModulos, useSettings } from '../db/hooks';
import { get, update } from '../db/db';
import { ACOMP, AREAS_ACOMP, MAX_BARRA, MODULOS, acompDe, alternar, barraDe, comAcomp, moduloInfo, modulosPara } from '../domain/modulos';
import { AREA_COR } from '../domain/anel';
import { PALETAS } from '../domain/paletas';
import { iaPara } from '../domain/ai';
import { SO_COM_IA } from '../domain/planos';
import { useRecursos } from '../sync/recursos';
import { AreasDoGratis } from './planos';
import { useAutoSave } from '../ui/autosave';
import { TrazerPlano, type PlanoTrazido } from '../ui/TrazerPlano';
import type { Acompanhamento, AreaAcomp, ModuleId, PaletaId, Settings, Tema } from '../db/types';
import { ChatButton, type Domain } from './specialist';

export function ModulosGrid({ on, onToggle, semPauta, de }: { /** De quem são as áreas: decide se o ciclo é oferecido. */ de: Parameters<typeof modulosPara>[0]; on: Set<ModuleId>; onToggle: (id: ModuleId) => void; /** Plano sem IA: a Pauta não é oferecida. */ semPauta?: boolean }) {
  return (
    <div className="md-grid" role="group" aria-label="O que você quer acompanhar">
      {modulosPara(de).filter((m) => !semPauta || m.id !== SO_COM_IA).map((m) => (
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
  const semIA = useSemIA();
  return (
    <div className="pf-opts" role="radiogroup" aria-label={semIA ? 'Como falar com você' : 'Como a IA fala com você'} style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      {([['f', 'Feminino'], ['m', 'Masculino'], ['n', 'Neutro']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={(value ?? 'n') === k} className={(value ?? 'n') === k ? 'on' : ''} onClick={() => onChange(k)}><b>{l}</b></button>)}
    </div>
  );
}

/** As três opções de uma área. Usada aqui, na primeira abertura e no alto da tela de plano. */
export function OpcoesAcomp({ area, value, onChange }: { area: AreaAcomp; value?: Acompanhamento['modo']; onChange: (m: Acompanhamento['modo']) => void }) {
  const t = ACOMP[area];
  const semIA = useSemIA(), cortesia = useCortesia(area); // sem IA no plano, o app só promete montar enquanto houver a cortesia
  const ops = ([['pro', t.pro, 'O plano é o que essa pessoa definiu'], ['ia', t.ia, cortesia ? 'Cortesia: a IA monta um plano com você, uma vez, sem custo' : t.iaSub], ['livre', semIA ? 'Monto por conta própria' : 'Só quero registrar', semIA ? 'Ou só registro, sem plano' : t.livreSub]] as [Acompanhamento['modo'], string, string][]).filter(([k]) => !semIA || cortesia || k !== 'ia');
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
  const semIA = useSemIA(), cortesia = useCortesia(area);
  if (!settings) return null;
  const escolher = async (modo: Acompanhamento['modo']) => { const s = await get<'settings'>('settings'); if (s) await update<'settings'>('settings', comAcomp(s, area, { ...(s.acomp?.[area] ?? {}), modo, at: Date.now() })); setTrocar(false); };
  const t = ACOMP[area];
  const rotulo = a?.modo === 'pro' ? t.proCurto : a?.modo === 'livre' ? (semIA ? 'Você, por conta própria' : 'Só registrar') : a?.modo === 'ia' ? (semIA && !cortesia ? 'Você, por conta própria' : 'O app monta com você') : 'Ainda não escolhido';
  return (
    <section className="block b-paper qd" data-testid={`qd-${area}`}>
      <div className="row between" style={{ gap: 10 }}><span><span className="tiny muted">Quem define o plano</span><br /><b>{rotulo}</b></span><button className="link small" onClick={() => setTrocar(!trocar)} aria-expanded={trocar}>{trocar ? 'Fechar' : a ? 'Trocar' : 'Escolher'}</button></div>
      {trocar && <div style={{ marginTop: 10 }}><OpcoesAcomp area={area} value={a?.modo} onChange={escolher} /></div>}
      {!trocar && a?.modo === 'pro' && <PlanoDoPro area={area} a={a} />}
      {!trocar && a?.modo === 'pro' && <button className="link small" onClick={() => nav(`/resumo/${area}`)} data-testid={`qd-resumo-${area}`}><Share2 size={14} style={{ marginRight: 6 }} />Resumo para levar à consulta</button>}
    </section>
  );
}

function PlanoDoPro({ area, a }: { area: AreaAcomp; a: Acompanhamento }) {
  const [aberto, setAberto] = useState(false);
  const [v, setV] = useState<PlanoTrazido>({ app: a.app, appNome: a.appNome, plano: a.plano ?? '' });
  const plans = useAll('plan');
  const semIA = useSemIA();
  const salvar = async (n: PlanoTrazido) => {
    const s = await get<'settings'>('settings'), x = s?.acomp?.[area];
    if (s && ((x?.plano ?? '') !== (n.plano ?? '') || x?.app !== n.app || (x?.appNome ?? '') !== (n.appNome ?? ''))) await update<'settings'>('settings', { acomp: { ...(s.acomp ?? {}), [area]: { ...(x ?? {}), ...n, modo: 'pro', at: Date.now() } } });
  };
  useAutoSave(v, salvar, { ready: aberto, delay: 700 });
  const tem = !!plans?.some((p) => p.domain === DOMINIO[area]);
  const passar = <ChatButton domain={DOMINIO[area]} label="Passar este plano para o app" doPlano />;
  if (!aberto) return <>
    <button className="btn btn-soft tp-contorno btn-block" style={{ marginTop: 12 }} onClick={() => { setV({ app: a.app, appNome: a.appNome, plano: a.plano ?? '' }); setAberto(true); }} data-testid={`plano-abrir-${area}`}>{a.plano?.trim() ? 'Ver ou trocar o plano recebido' : 'Trazer o plano que recebi'}</button>
    {/* Chegou e ainda não virou plano no app: o próximo passo fica à vista. */}
    {a.plano?.trim() && plans && !tem ? passar : null}
  </>;
  return (
    <div style={{ marginTop: 12 }}>
      <TrazerPlano area={area} value={v} onChange={setV} onFora={async (texto) => {
        const x = (await get<'settings'>('settings'))?.acomp?.[area];
        await salvar({ app: x?.app, appNome: x?.appNome, plano: [x?.plano?.trim(), texto].filter(Boolean).join('\n\n') });
      }} />
      <p className="field-hint">{iaPara(area) || !semIA ? 'A IA passa este plano para o app como está, sem trocar nem acrescentar.' : 'O texto fica guardado aqui. Monte os dias abaixo a partir dele.'}</p>
      {v.plano?.trim() && iaPara(area) && passar}
    </div>
  );
}

export function ModuloDesligado({ id }: { id: ModuleId }) {
  const m = moduloInfo(id);
  const plano = useRecursos((r) => r.plano);
  const fora = plano === 'gratis' || (plano === 'completo' && id === SO_COM_IA);
  return (
    <div className="screen" data-testid="modulo-desligado">
      <PageHead title={m.nome} withDate={false} />
      <section className="block b-paper">
        <p style={{ marginTop: 0 }}>{fora ? 'Esta área está fora do seu plano.' : 'Esta área está desligada.'} O que você já registrou continua guardado.</p>
        {fora ? <a className="btn btn-ink" href="#/planos" data-testid="modulo-planos">Ver planos e áreas</a> : <Acao className="btn btn-ink" onClick={async () => { const agora = await get<'settings'>('settings'); if (agora) await update<'settings'>('settings', alternar(agora, id)); }} data-testid="modulo-ligar">Ligar {m.nome}</Acao>}
      </section>
    </div>
  );
}

export function DiaLeve() {
  return (
    <section className="block b-olive dl" data-testid="dia-leve">
      <span><b><Feather size={18} />Dia leve</b><span className="small">Só o essencial. Lembretes de refeição, água, pele e os do Rittu da manhã e da noite ficam em silêncio.</span></span>
      <Acao className="pill-act pa-ghost" onClick={() => update<'settings'>('settings', { diaLeve: undefined })}>Voltar ao normal</Acao>
    </section>
  );
}

export function PersonalizarScreen() {
  const plano = useRecursos((r) => r.plano);
  const semIA = useSemIA(), fatos = useAll('iafato');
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
      <p className="small muted">Desligar esconde a área no app todo, inclusive nos lembretes{semIA ? '' : ' e na IA'}. Nada é apagado.</p>
      {plano === 'gratis' ? <AreasDoGratis /> : <ModulosGrid de={s} on={on} onToggle={(id) => update<'settings'>('settings', alternar(s, id))} semPauta={plano === 'completo'} />}

      <h2 className="set-group">Atalhos da barra</h2>
      <p className="small muted">Até {MAX_BARRA}. Hoje e Registrar ficam sempre lá.</p>
      <div className="chips">{MODULOS.filter((m) => on.has(m.id)).map((m) => <button key={m.id} className={`chip ${barra.includes(m.id) ? 'on' : ''}`} aria-pressed={barra.includes(m.id)} onClick={() => naBarra(m.id)} data-testid={`barra-${m.id}`}>{m.curto}</button>)}</div>

      {AREAS_ACOMP.some((a) => on.has(a)) && <h2 className="set-group">Quem define o plano</h2>}
      {AREAS_ACOMP.filter((a) => on.has(a)).map((a) => <div key={a}><span className="label">{ACOMP[a].titulo}</span><QuemDefine area={a} /></div>)}

      <h2 className="set-group">Cores</h2>
      <TemaEscolha value={s.theme} onChange={(theme) => update<'settings'>('settings', { theme })} />
      <div style={{ height: 10 }} />
      <Paletas value={s.palette} onChange={(id) => update<'settings'>('settings', { palette: id })} />

      <h2 className="set-group">{semIA ? 'Como falar com você' : 'Como a IA fala com você'}</h2>
      <Tratamento value={s.tratamento} onChange={(v) => update<'settings'>('settings', { tratamento: v })} />
      {/* Quem já teve IA continua podendo ver e apagar o que ela aprendeu. */}
      {(!semIA || !!fatos?.length) && <a className="lib-item" href="#/ia" style={{ marginTop: 14 }}><span className="lib-icon"><Bot size={20} /></span><span className="grow"><b>Sua IA</b><br /><span className="small muted">Nome, jeito de falar e o que a IA sabe</span></span></a>}
      <a className="lib-item" href="#/perfil?s=sobre" style={{ marginTop: 14 }}><span className="lib-icon"><ShieldCheck size={20} /></span><span className="grow"><b>Contar mais sobre você</b><br /><span className="small muted">História, objetivos e saúde, no Perfil</span></span></a>
    </div>
  );
}
