// Entrada de uma pessoa nova: uma tela curta por área escolhida, antes do Hoje. O que ela responde já vai para o lugar
// certo (perfil, ciclo, sono, Pauta, rastreadores), então cada área abre funcionando. Tudo dá para pular e mudar depois.
import { Acao } from '../ui/acao';
import { useSemIA } from '../ui/semia';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, getMeta, setMeta, update } from '../db/db';
import { useSettings } from '../db/hooks';
import type { AreaAcomp, ModuleId, Profile, Settings } from '../db/types';
import { ACOMP, TODOS, comAcomp, moduloInfo } from '../domain/modulos';
import { RESPOSTAS_INICIAIS, TEMAS, areasDoPasso, juntarPerfil, POLITICA, lentesDe, passosDe, quandoDoRascunho, respondida, telasDasAreas, type PassoId, type Respostas } from '../domain/jornada';
import { PREFS_PADRAO, requestPauta, savePrefs } from '../domain/pauta';
import { aplicarPaleta } from '../domain/paletas';
import { IDEIAS, criarIdeia } from '../domain/rastreadores';
import { DEFAULT_SLEEP, bedFor, hoursLabel } from '../domain/sleep';
import { addDays, todayKey } from '../lib/dates';
import { useSync } from '../sync/sync';
import { toast } from '../state/store';
import { Wordmark } from '../ui/Brand';
import { TimeInput } from '../ui/ui';
import { ATIVIDADE, AutoText, CONCERNS, DIAS, GOALS, MultiOpts, NumField, Opts, RESTR, SKIN } from '../ui/campos';
import { TrazerPlano, type PlanoTrazido } from '../ui/TrazerPlano';
import { Aceite } from '../ui/Aceite';
import { CampoCidade } from '../ui/CampoCidade';
import { CampoEsportes } from '../ui/CampoEsportes';
import { garantirModalidades } from '../domain/esportes';
import { anotarMarco } from '../sync/uso';
import { Anel } from '../ui/Anel';
import { Cena } from '../ui/cenas';
import { AREA_COR } from '../domain/anel';
import { iconeModulo } from './common';
import { MAX_AREAS, SEMPRE, areasDoPlano, semIANoPlano } from '../domain/planos';
import { escolherAreas, useRecursos } from '../sync/recursos';
import { ModulosGrid, OpcoesAcomp, Paletas, TemaEscolha, Tratamento } from './personalizar';
import { definirTrabalho } from './career';
import { setCycleDay } from './cycle';
import { Conexoes } from './integracoes';
import { ListaInformacoes } from './informacoes';
import { DEFAULT_REMINDERS } from './settings-extra';

export const TITULO: Record<PassoId, string> = {
  voce: 'Quem é você?', modulos: 'O que quer acompanhar?', quando: 'Configurar as áreas agora?', corpo: 'Seu corpo e objetivo', treino: 'Como você treina?', dieta: 'Como você come?', pele: 'Como é sua pele?', ciclo: 'Como é seu ciclo?', sono: 'Como você dorme?',
  habitos: 'O que quer rastrear?', trabalho: 'Onde você trabalha?', leitura: 'Quanto quer ler?', pauta: 'O que quer ler nas notícias?', cores: 'Que cor é a sua?', conexoes: 'Quer ligar algum app?', pronto: 'Sua Rittu está pronto'
};
/** Rascunho no aparelho: fechar o app no meio, ou sair para autorizar o Google, não perde as respostas. */
const META = 'jornada';
interface Rascunho { r: Respostas; passo: PassoId; salvo?: boolean; /** Telas por que já passou. */ feitos?: PassoId[] }

/** Rascunho de antes de `feitos` existir: as telas de área anteriores à que estava aberta já foram respondidas. */
const telasAntes = (x: Rascunho) => { const l = telasDasAreas(x.r.mods), i = l.indexOf(x.passo); return i > 0 ? l.slice(0, i) : i < 0 && quandoDoRascunho(x.r, x.passo) ? l : []; };

/** Grava as respostas das telas `passos`, cada uma no lugar em que o app já procura por ela. O resto fica como estava. */
export async function gravarAreas(r: Respostas, base: Settings, passos: PassoId[], junto: Partial<Settings> = {}) {
  const tem = new Set(passos);
  let s: Settings = { ...((await get<'settings'>('settings')) ?? base) };
  s = { ...s, profile: { ...juntarPerfil(s.profile, r, passos), updatedAt: Date.now() } };
  for (const a of ['treino', 'dieta', 'pele'] as const) if (tem.has(a)) s = { ...s, ...comAcomp(s, a, { ...(s.acomp?.[a] ?? {}), ...(r.ac[a] === 'pro' ? r.planos[a] : {}), modo: r.ac[a] ?? 'ia', at: Date.now() }) };
  const sono = r.acordar && tem.has('sono')
    ? { reminders: { ...DEFAULT_REMINDERS, ...(s.reminders ?? {}), sleep: { ...DEFAULT_SLEEP, alarm: false, ...(s.reminders?.sleep ?? {}), wake: r.acordar, hours: r.horas } } } : {};
  await update<'settings'>('settings', { acomp: s.acomp, profile: s.profile, ...(tem.has('leitura') && r.livros ? { readingGoal: r.livros } : {}), ...sono, ...junto });
  if (tem.has('treino') && r.perfil.training?.sports?.length) await garantirModalidades(r.perfil.training.sports);
  if (tem.has('ciclo') && r.cicloInicio) { // sem os dias de fluxo, só o início: nada que ela não tenha dito
    for (let i = 0; i < Math.min(12, Math.max(1, r.cicloDias ?? 1)); i++) { const d = addDays(r.cicloInicio, i); if (d <= todayKey()) await setCycleDay(d, { flow: 'medio' }); }
  }
  if (tem.has('habitos')) { let ordem = 1; for (const i of IDEIAS.filter((x) => r.habitos.includes(x.nome))) await criarIdeia(i, ordem++); }
  if (tem.has('trabalho')) await definirTrabalho(r.trabalho);
  const lentes = tem.has('pauta') ? lentesDe(r.temas, r.temaLivre) : [];
  if (lentes.length) {
    await savePrefs({ ...PREFS_PADRAO, hora: r.hora, lentes, contexto: r.contexto.trim() });
    // A primeira edição já começa a ser montada enquanto ela termina.
    if (useSync.getState().session) void requestPauta().catch(() => undefined);
  }
}
/** Fim da entrada: o básico, as respostas das telas `gravar` e a lista das que ficaram para depois. */
const salvar = (r: Respostas, base: Settings, gravar: PassoId[], adiadas: PassoId[]) => gravarAreas(r, base, gravar, {
  ...(r.nome.trim() ? { callMe: r.nome.trim() } : {}), tratamento: r.trat, modules: TODOS.filter((m) => r.mods.includes(m)), bar: undefined, palette: r.pal, theme: r.tema,
  ...(r.place ? { place: r.place } : {}), setup: { at: Date.now(), ...(adiadas.length ? { pendentes: adiadas } : {}) }, consent: { at: Date.now(), v: POLITICA }, guia: { tour: 'novo' }
});
/** Quem monta cada plano, dentro do que o plano da pessoa permite: sem IA, só o profissional, a cortesia ou registrar. */
export const acPermitido = (ac: Respostas['ac'], semIA: boolean, cortesia?: string[]): Respostas['ac'] => semIA
  ? Object.fromEntries((['treino', 'dieta', 'pele'] as const).map((a) => [a, ac[a] === 'pro' ? 'pro' : a !== 'pele' && cortesia?.includes(a) ? ac[a] ?? 'ia' : 'livre'])) as Respostas['ac'] : ac;

export function Jornada({ onImportar }: { onImportar: () => void }) {
  const nav = useNavigate();
  const settings = useSettings();
  const session = useSync((x) => x.session);
  const semIA = useSemIA(), cortesia = useRecursos((x) => x.cortesia);
  const plano = useRecursos((x) => x.plano);
  const [d, setD] = useState<Rascunho | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const sentido = useRef(false); // voltando? a tela entra pelo outro lado
  const [pendente, setPendente] = useState(false); // cidade digitada e ainda não escolhida na lista
  const [lendo, setLendo] = useState(false); // plano do profissional sendo lido: espera o texto antes de seguir
  useEffect(() => { void getMeta<Rascunho>(META).then((x) => setD(x?.r ? { ...x, feitos: x.feitos ?? telasAntes(x), r: { ...RESPOSTAS_INICIAIS, ...x.r, quando: quandoDoRascunho(x.r, x.passo) } } : { r: RESPOSTAS_INICIAIS, passo: 'voce' })); }, []);
  useEffect(() => { if (d) void setMeta(META, d); }, [d]);
  useEffect(() => { window.scrollTo(0, 0); }, [d?.passo]);
  useEffect(() => { if (d?.passo) anotarMarco('entrada', d.passo); }, [d?.passo]);
  if (!d || !settings) return null;
  // O plano limita a escolha: no grátis, 2 áreas além de hábitos; sem IA, nada de Pauta nem de plano montado pelo app.
  const ac = acPermitido(d.r.ac, semIA, cortesia);
  const r: Respostas = { ...d.r, mods: areasDoPlano(d.r.mods, plano), ac };
  const set = (x: Partial<Respostas>) => setD((o) => o && { ...o, r: { ...o.r, ...x } });
  const setP = (x: Partial<Profile>) => setD((o) => o && { ...o, r: { ...o.r, perfil: { ...o.r.perfil, ...x } } });
  const setPlano = (a: AreaAcomp, x: PlanoTrazido | ((antes: PlanoTrazido) => PlanoTrazido)) => setD((o) => o && { ...o, r: { ...o.r, planos: { ...o.r.planos, [a]: typeof x === 'function' ? x(o.r.planos[a] ?? {}) : x } } });
  const passos = passosDe(r.mods, !!session, r.quando), areas = telasDasAreas(r.mods);
  // Voltando da autorização do Google, a conta demora um instante: quem já guardou nunca recomeça do zero.
  // Sem o aceite não se passa da primeira tela, nem com um rascunho de antes de ele existir.
  const achado = r.aceite || d.salvo ? passos.indexOf(d.passo) : 0;
  const pos = achado >= 0 ? achado : d.salvo ? passos.length - 1 : 0;
  const passo = passos[pos];
  const ir = (n: number) => { sentido.current = n < pos; setD((o) => o && { ...o, passo: passos[n], feitos: n > pos ? [...new Set([...(o.feitos ?? []), passo])] : o.feitos }); };
  const abrir = async () => {
    await update<'settings'>('settings', { onboarded: true });
    await setMeta(META, null);
    anotarMarco('entrada_fim');
    nav('/', { replace: true });
    window.scrollTo(0, 0);
  };
  const guardar = async (gravar: PassoId[], adiadas: PassoId[]) => {
    setOcupado(true);
    try {
      await salvar(r, settings, gravar, adiadas);
      // Se o banco não responder agora, o app abre com as mesmas áreas e a escolha é refeita em Planos.
      if (plano === 'gratis') await escolherAreas(r.mods.filter((m) => m !== SEMPRE)).catch((e) => console.error(e));
      return true;
    } catch (e: any) { toast(`Não consegui guardar as respostas: ${e?.message ?? 'erro'}. Tente de novo.`, undefined, 'error'); return false; }
    finally { setOcupado(false); }
  };
  const seguir = async () => {
    if (passo === 'pronto') { await abrir(); return; }
    if (passo === 'quando') { sentido.current = false; setD({ ...d, r: { ...d.r, quando: 'agora' }, passo: areas[0] }); return; }
    if (passo === 'cores' && !d.salvo) { if (await guardar(areas, [])) setD({ ...d, salvo: true, passo: passos[pos + 1] }); return; }
    ir(pos + 1);
  };
  // Vale na pergunta e no meio do caminho: o que já respondeu fica, o resto vai para o selo do Hoje. A tela em que parou
  // também é gravada, mas continua na lista enquanto faltar algo nela.
  const depois = async () => {
    const feitas = areas.filter((x) => d.feitos?.includes(x));
    const gravar = areas.filter((x) => feitas.includes(x) || (x === passo && respondida(x, d.r)));
    if (await guardar(gravar, areas.filter((x) => !feitas.includes(x)))) await abrir();
  };
  const naArea = areas.includes(passo) && !d.salvo;
  const pode = passo === 'voce' ? !!r.aceite : passo === 'pauta' ? lentesDe(r.temas, r.temaLivre).length > 0 : passo !== 'modulos' || r.mods.some((m) => plano !== 'gratis' || m !== SEMPRE); // no grátis, hábitos já vêm; a Pauta pede ao menos um tema
  // Depois de guardar, o caminho é só para a frente: voltar criaria os mesmos registros de novo.
  const volta = pos > 0 && !d.salvo;
  return (
    <div className="screen no-nav wz" data-testid="wizard" data-passo={passo}>
      {/* O progresso é a própria marca: cada resposta completa um pedaço do anel, na cor da área. */}
      <div className="wz-topo"><Wordmark /><span className="wz-onde"><span className="small muted">{pos + 1} de {passos.length}</span><Anel size={46} grosso={10} pedacos={passos.map((x, k) => ({ id: x, nome: x, cor: corDoPasso(x, r.mods), cheio: k <= pos ? 1 : 0 }))} /></span></div>
      <div key={passo} className={`wz-passo ${sentido.current ? 'volta' : ''}`}>
        <Cena passo={passo} r={r} areas={areasDoPasso(passo, r.mods)}><Dimensao passo={passo} mods={r.mods} /></Cena>
        <h1 className="page-big">{TITULO[passo]}</h1>
        <Vale passo={passo} mods={r.mods} />
        <Tela passo={passo} r={r} set={set} setP={setP} setPlano={setPlano} onLendo={setLendo} onImportar={onImportar} onPendente={setPendente} />
        {naArea && <Acao className="link small wz-depois" disabled={ocupado || lendo} onClick={() => depois()} data-testid="wz-depois">Configurar o resto depois</Acao>}
      </div>
      <div className={`wz-foot ${passo === 'quando' ? 'duas-linhas' : ''}`}>
        {volta && <button className="btn btn-soft" disabled={lendo} onClick={() => ir(pos - 1)}>Voltar</button>}
        {passo === 'quando' && <Acao className="btn btn-soft grow" disabled={ocupado} onClick={() => depois()} data-testid="wz-depois">Configurar depois</Acao>}
        <Acao className="btn btn-ink grow" disabled={!pode || ocupado || pendente || lendo} onClick={() => seguir()} data-testid="wz-seguir">{ocupado ? 'Guardando…' : lendo ? 'Lendo o plano…' : passo === 'pronto' ? 'Abrir a minha Rittu' : passo === 'quando' ? 'Configurar agora' : 'Continuar'}</Acao>
      </div>
    </div>
  );
}

/** De quem são estas perguntas: a área que ela escolheu, com o mesmo ícone e nome da tela de escolha. */
export function Dimensao({ passo, mods }: { passo: PassoId; mods: ModuleId[] }) {
  const areas = areasDoPasso(passo, mods);
  if (!areas.length) return <p className="wz-dim"><span className="wz-dim-t">{GERAL[passo]}</span></p>;
  return (
    <div className="wz-dim" data-testid="wz-area">
      <span className="wz-dim-t">Configurando {areas.length > 1 ? 'as áreas' : 'a área'}</span>
      <span className="wz-dim-a">{areas.map((a) => <span key={a} className="wz-area">{iconeModulo(a, 18)}{moduloInfo(a).nome}</span>)}</span>
    </div>
  );
}
/** Até onde vão estas respostas, dito em uma linha. */
export function Vale({ passo, mods }: { passo: PassoId; mods: ModuleId[] }) {
  const n = areasDoPasso(passo, mods).map((a) => moduloInfo(a).nome);
  return n.length ? <p className="small muted wz-vale" data-testid="wz-vale">Vale só para {n.join(' e ')}.</p> : null;
}
const corDoPasso = (p: PassoId, mods: ModuleId[]) => { const a = areasDoPasso(p, mods)[0]; return a ? AREA_COR[a].forte : 'var(--wine-m)'; };
const GERAL: Partial<Record<PassoId, string>> = { voce: 'Sobre você', modulos: 'Suas áreas', quando: 'Suas áreas', cores: 'Aparência do app', conexoes: 'Para o app todo', pronto: 'Resumo' };

const Rot = ({ children, extra }: { children: ReactNode; extra?: string }) => <span className="label">{children}{extra && <span className="muted small"> ({extra})</span>}</span>;
const Lead = ({ children }: { children: ReactNode }) => <p className="small muted wz-lead">{children}</p>;
const alterna = (l: string[] = [], v: string) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

export function Tela({ passo, r, set, setP, setPlano, onLendo, onImportar, onPendente }: { setPlano: (a: AreaAcomp, x: PlanoTrazido | ((antes: PlanoTrazido) => PlanoTrazido)) => void; onLendo: (x: boolean) => void; onPendente: (p: boolean) => void; passo: PassoId; r: Respostas; set: (x: Partial<Respostas>) => void; setP: (x: Partial<Profile>) => void; onImportar: () => void }) {
  const p = r.perfil;
  const plano = useRecursos((x) => x.plano), semIA = useSemIA();
  const marcar = (id: ModuleId) => {
    if (r.mods.includes(id)) { set({ mods: r.mods.filter((x) => x !== id) }); return; }
    if (plano === 'gratis' && id !== SEMPRE && r.mods.filter((x) => x !== SEMPRE).length >= MAX_AREAS) { toast(`O plano Começo tem ${MAX_AREAS} áreas. Desmarque uma para escolher outra.`, undefined, 'default', { important: true }); return; }
    set({ mods: [...r.mods, id] });
  };
  const tr = p.training ?? {}, diet = p.diet ?? { restrictions: [] }, skin = p.skin ?? { concerns: [] }, cyc = p.cycle ?? {};
  const quem = (a: 'treino' | 'dieta' | 'pele') => <>
    <Rot>Quem define o plano</Rot>
    <OpcoesAcomp area={a} value={r.ac[a] ?? 'ia'} onChange={(m) => set({ ac: { ...r.ac, [a]: m } })} />
    {r.ac[a] === 'pro' && <div className="wz-plano"><TrazerPlano area={a} value={r.planos[a] ?? {}} onChange={(x) => setPlano(a, x)} onLendo={onLendo} /><p className="field-hint">Se preferir, traga depois: o Hoje lembra. Com o texto aqui, falta só passar para o app, em {ACOMP[a].titulo}, na aba Plano.</p></div>}
  </>;
  switch (passo) {
    case 'voce': return <>
      <label className="label" htmlFor="wz-nome">Como quer que o app te chame</label>
      <input id="wz-nome" value={r.nome} onChange={(e) => set({ nome: e.target.value })} placeholder="Seu nome ou apelido" autoComplete="given-name" data-testid="wz-nome" />
      <Rot>{semIA ? 'Como falar com você' : 'Como a IA fala com você'}</Rot>
      <Tratamento value={r.trat} onChange={(trat) => set({ trat })} />
      <Rot extra="para as metas e o ciclo">Sexo biológico</Rot>
      <Opts label="Sexo biológico" value={p.sex} onChange={(v) => set({ perfil: { ...p, sex: v }, mods: v === 'F' ? r.mods : r.mods.filter((m) => m !== 'ciclo') })} options={[['F', 'Feminino'], ['M', 'Masculino']]} cols={2} />
      <label className="label" htmlFor="wz-cidade">Sua cidade <span className="muted small">(para clima e índice UV)</span></label>
      <CampoCidade id="wz-cidade" value={r.place} onChange={(place) => set({ place })} onPendente={onPendente} />
      <Aceite on={!!r.aceite} onChange={(aceite) => set({ aceite })} />
      <button className="link small" style={{ marginTop: 16, alignSelf: 'flex-start' }} onClick={onImportar}>Tenho um arquivo da Rittu para importar</button>
    </>;
    case 'modulos': return <>
      <Lead>{plano === 'gratis' ? `No plano Começo, escolha ${MAX_AREAS} áreas. Hábitos e metas não entram na conta.` : 'Só o que vai usar. Dá para mudar quando quiser.'}</Lead>
      <ModulosGrid de={{ profile: { sex: p.sex ?? 'M' } }} on={new Set(r.mods)} onToggle={marcar} semPauta={semIANoPlano(plano)} />
    </>;
    case 'quando': { const n = telasDasAreas(r.mods).length; return <>
      <Lead>{n === 1 ? 'É uma tela curta' : `São ${n} telas curtas`}, para cada área já abrir do seu jeito.</Lead>
      <p className="small wz-quando">Se preferir entrar logo, deixe para depois: o app abre agora e o botão <b>Configurar</b> fica no alto do Hoje. Você faz uma área por vez, na ordem que quiser.</p>
    </>; }
    case 'corpo': return <>
      <Lead>Base das suas metas e dos seus planos. Não sabe? Deixe em branco.</Lead>
      <div className="pf-grid" style={{ marginTop: 14 }}>
        <NumField label="Altura" unit="cm" value={p.heightCm} onChange={(v) => setP({ heightCm: v })} />
        <NumField label="Peso" unit="kg" value={p.weightKg} onChange={(v) => setP({ weightKg: v })} decimal />
        <NumField label="Ano de nascimento" unit="" value={p.birthYear} onChange={(v) => setP({ birthYear: v })} />
      </div>
      <Rot>Objetivo</Rot>
      <Opts label="Objetivo" value={p.goal} onChange={(v) => setP({ goal: v })} cols={1} options={GOALS} />
      <Rot>Atividade fora dos treinos</Rot>
      <Opts label="Atividade fora dos treinos" value={p.activity} onChange={(v) => setP({ activity: v })} cols={1} options={ATIVIDADE} />
    </>;
    case 'treino': return <>
      <Rot>O que você pratica</Rot>
      <CampoEsportes values={tr.sports ?? []} onChange={(sports) => setP({ training: { ...tr, sports } })} />
      {quem('treino')}
      <Rot>Dias em que pode treinar</Rot>
      <MultiOpts label="Dias disponíveis" values={(tr.daysAvailable ?? []).map(String)} onToggle={(v) => setP({ training: { ...tr, daysAvailable: alterna((tr.daysAvailable ?? []).map(String), v).map(Number).sort() } })} cols={7} options={[1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), DIAS[n]])} />
      <Rot>Tempo por treino</Rot>
      <Opts label="Tempo por sessão" value={tr.minutesPerSession} onChange={(m) => setP({ training: { ...tr, minutesPerSession: m } })} cols={4} options={[30, 45, 60, 90].map((m) => [m, `${m} min`] as [number, string])} />
      <Rot extra="opcional">Onde treina</Rot>
      <AutoText label="Equipamento" value={tr.equipment} onChange={(v) => setP({ training: { ...tr, equipment: v } })} placeholder="Ex.: academia completa, rua, halteres em casa" />
      <Rot extra="opcional">Dores ou limitações</Rot>
      <AutoText label="Limitações" value={tr.limitations} onChange={(v) => setP({ training: { ...tr, limitations: v } })} placeholder="O que o plano deve respeitar" />
    </>;
    case 'dieta': return <>
      {quem('dieta')}
      <Rot>Restrições</Rot>
      <MultiOpts label="Restrições" values={diet.restrictions} onToggle={(v) => setP({ diet: { ...diet, restrictions: alterna(diet.restrictions, v) } })} cols={2} options={RESTR.map((x) => [x, x])} />
      <Rot>Refeições por dia</Rot>
      <Opts label="Refeições por dia" value={diet.mealsPerDay} onChange={(n) => setP({ diet: { ...diet, mealsPerDay: n } })} cols={4} options={[3, 4, 5, 6].map((n) => [n, String(n)] as [number, string])} />
      <Rot extra="opcional">Não come de jeito nenhum</Rot>
      <AutoText label="Alimentos que não gosta" value={diet.dislikes} onChange={(v) => setP({ diet: { ...diet, dislikes: v } })} placeholder="O plano evita esses alimentos" />
    </>;
    case 'pele': return <>
      {quem('pele')}
      <Rot>Tipo de pele</Rot>
      <Opts label="Tipo de pele" value={skin.type} onChange={(t) => setP({ skin: { ...skin, type: t } })} cols={4} options={SKIN.map((t) => [t, t] as [string, string])} />
      <Rot>O que incomoda</Rot>
      <MultiOpts label="Queixas" values={skin.concerns} onToggle={(c) => setP({ skin: { ...skin, concerns: alterna(skin.concerns, c) } })} cols={2} options={CONCERNS.map((c) => [c, c])} />
      <p className="field-hint">Os produtos que você usa entram depois, por foto da embalagem, em Cuidados.</p>
    </>;
    case 'ciclo': return <>
      <Lead>Para estimar a fase e a próxima data. Vale um dia aproximado.</Lead>
      <div className="pf-grid" style={{ marginTop: 16 }}>
        <label className="pf-num"><span>Início da última</span><input type="date" value={r.cicloInicio ?? ''} max={todayKey()} min={addDays(todayKey(), -120)} onChange={(e) => set({ cicloInicio: e.target.value && e.target.value <= todayKey() ? e.target.value : undefined })} aria-label="Início da última menstruação" data-testid="wz-ciclo" /></label>
        <NumField label="Dias de fluxo" unit="dias" value={r.cicloDias} onChange={(v) => set({ cicloDias: v })} />
      </div>
      <Rot extra="se souber">De uma menstruação à outra</Rot>
      <Opts label="Duração do ciclo" value={cyc.typicalLength} onChange={(n) => setP({ cycle: { ...cyc, typicalLength: n } })} cols={4} options={[[26, '26 dias'], [28, '28 dias'], [30, '30 dias'], [32, '32 dias']]} />
      <Rot>Usa anticoncepcional hormonal</Rot>
      <Opts label="Anticoncepcional hormonal" value={cyc.hormonalContraception == null ? undefined : cyc.hormonalContraception ? 's' : 'n'} onChange={(v) => setP({ cycle: { ...cyc, hormonalContraception: v === 's' } })} cols={2} options={[['s', 'Sim', 'o app não estima fases'], ['n', 'Não']]} />
    </>;
    case 'sono': return <>
      <Lead>O app calcula a hora de deitar.</Lead>
      <Rot>Acorda às</Rot>
      <TimeInput value={r.acordar ?? ''} onChange={(acordar) => set({ acordar })} label="Horário de acordar" />
      <Rot>Quanto quer dormir</Rot>
      <Opts label="Horas de sono" value={r.horas} onChange={(horas) => set({ horas })} cols={4} options={[7, 7.5, 8, 9].map((h) => [h, hoursLabel(h)] as [number, string])} />
      {r.acordar && <p className="field-hint" data-testid="wz-deitar">Para isso, deite às {bedFor({ ...DEFAULT_SLEEP, wake: r.acordar, hours: r.horas }, todayKey())}.</p>}
    </>;
    case 'habitos': return <>
      <Lead>Um toque por dia em cada um. Dá para criar outros depois.</Lead>
      <div style={{ marginTop: 14 }}><MultiOpts label="O que rastrear" values={r.habitos} onToggle={(v) => set({ habitos: alterna(r.habitos, v) })} cols={2} options={IDEIAS.map((i) => [i.nome, i.nome])} /></div>
    </>;
    case 'trabalho': return <>
      <label className="label" htmlFor="wz-trab">Onde trabalha hoje</label>
      <input id="wz-trab" value={r.trabalho} onChange={(e) => set({ trabalho: e.target.value })} placeholder="Nome da empresa ou do seu negócio" autoComplete="organization" data-testid="wz-trabalho" />
      <p className="field-hint">Separa as tarefas do trabalho das pessoais.</p>
    </>;
    case 'leitura': return <>
      <Rot>Livros por ano</Rot>
      <Opts label="Livros por ano" value={r.livros} onChange={(livros) => set({ livros })} cols={4} options={[[6, '6'], [12, '12'], [24, '24'], [36, '36']]} />
      <p className="field-hint">É a sua meta. Dá para colocar outro número em Leitura.</p>
    </>;
    case 'pauta': return <>
      <Lead>Cinco notícias por dia, só dos temas que você marcar.</Lead>
      <Rot extra="marque pelo menos um">Temas</Rot>
      <MultiOpts label="Temas" values={r.temas} onToggle={(v) => set({ temas: alterna(r.temas, v) })} cols={2} options={TEMAS.map((t) => [t.id, t.nome])} />
      <Rot extra="separe por vírgula">Outros temas</Rot>
      <AutoText label="Outros temas" value={r.temaLivre} onChange={(temaLivre) => set({ temaLivre })} placeholder="Ex.: agronegócio, vinhos" />
      <Rot extra="opcional">O que ajuda a escolher</Rot>
      <AutoText label="Contexto da Pauta" value={r.contexto} onChange={(contexto) => set({ contexto })} placeholder="Ex.: trabalho com vendas e quero investir melhor" />
      <Rot>Pronta às</Rot>
      <TimeInput value={r.hora} onChange={(hora) => set({ hora })} label="Horário da Pauta" />
    </>;
    case 'cores': return <>
      <Rot>Tema</Rot><TemaEscolha value={r.tema} onChange={(tema) => { set({ tema }); aplicarPaleta(r.pal, tema); }} />
      <Rot>Paleta</Rot><Paletas value={r.pal} onChange={(pal) => { set({ pal }); aplicarPaleta(pal, r.tema); }} />
    </>;
    case 'conexoes': return <><Lead>Pode ser depois. O app funciona sem nenhum.</Lead><Conexoes /></>;
    case 'pronto': return <><Lead>Para mudar ou completar qualquer resposta: Menu, em Você, Perfil.</Lead><div style={{ marginTop: 12 }}><ListaInformacoes /></div></>;
  }
}
