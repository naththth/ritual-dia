// Minha constância (sequência, o dia, selos e metas) e a Loja. No Hoje fica só o atalho.
// No plano grátis há sequência e selos; ritos, fotos, metas com prêmio e trocas são dos planos pagos.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Camera, Check, Coins, Copy, Flame, Gift, Heart, Lock, Shield, Sparkles, Trophy } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AREAS_SELO, BONUS_COMPLETO, BONUS_SEMANA, DIAS_DE_META, ITENS, MAX_PROTETORES, MOEDAS_META, PRECO_PROTETOR, PRODUTOS, PROVA_FOTO,
  RITOS_COM_SELOS, RITOS_SEM_SELOS, SELOS, SELOS_PARA_TROCAR, TROCAS_POR_ANO, emRitmo, metricas, moedasDoDia, podeTrocar, provaDe,
  areaLigada, saldo, seloDaArea, selosConquistados, sequencias, temPremio, valeEm, type Dia, type Estado, type Produto
} from '../domain/jogo';
import { atualizarJogo, comprovar, comprovarItem, enviarCupom, gastar, lerResgates, pedirTroca, useJogo, type Resgate } from '../sync/jogo';
import { metasDoJogo, type MetaDoJogo } from '../domain/jogo-dia';
import { usePhotoPicker } from '../ui/PhotoPicker';
import { useRecursos } from '../sync/recursos';
import { semIANoPlano } from '../domain/planos';
import { addDays, shortLabel, todayKey, weekDays, WEEKDAY_LETTER, isoWeekday } from '../lib/dates';
import { SeloArt } from './selo';
import { ProdutoArte } from './produto';
import { useModulos, useSettings } from '../db/hooks';
import { update } from '../db/db';
import { TopBar } from './common';

const num = (n: number) => n.toLocaleString('pt-BR');
const VAZIO: Dia = { alvo: [], feitos: [], provas: [] };
const parte = (d?: Dia) => (d?.alvo.length ? d.feitos.length / d.alvo.length : 0);
const atraso = (i: number) => ({ '--i': i }) as CSSProperties;

/** Número que sobe até o valor, para a conquista ser vista. */
function Conta({ valor }: { valor: number }) {
  const [v, setV] = useState(0);
  const atual = useRef(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { atual.current = valor; setV(valor); return; }
    const de = atual.current, t0 = performance.now();
    let q = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      atual.current = Math.round(de + (valor - de) * (1 - (1 - p) ** 3));
      setV(atual.current);
      if (p < 1) q = requestAnimationFrame(passo);
    };
    q = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(q);
  }, [valor]);
  return <>{num(v)}</>;
}

function Faiscas() {
  return <span className="jg-faiscas" aria-hidden>{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ '--a': `${i * 36}deg`, '--i': i } as CSSProperties} />)}</span>;
}

export function ConstanciaHoje() {
  const estado = useJogo((s) => s.estado);
  const premio = temPremio(useRecursos((r) => r.plano));
  const nav = useNavigate();
  if (!estado) return null;
  const hoje = todayKey(), seq = sequencias(estado, hoje).atual, d = estado.dias[hoje] ?? VAZIO;
  const falta = d.alvo.length - d.feitos.length;
  const frase = !d.alvo.length ? 'Registre algo para começar' : !falta ? 'Dia fechado' : emRitmo(d) ? `Em ritmo. ${falta === 1 ? 'Falta 1' : `Faltam ${falta}`} para fechar` : `${d.feitos.length} de ${d.alvo.length} no dia`;
  return (
    <button className="jg-atalho" onClick={() => nav('/minha-constancia')} data-testid="jg-atalho">
      <span className={`jg-chama ${emRitmo(d) ? 'acesa' : ''}`}><Flame size={20} aria-hidden /></span>
      <span className="jg-at-t"><b>{seq === 1 ? '1 dia seguido' : `${seq} dias seguidos`}</b><span>{frase}</span></span>
      {premio ? <span className="jg-moedas num"><Coins size={15} aria-hidden />{num(saldo(estado, hoje))}</span> : <ArrowRight size={16} aria-hidden />}
    </button>
  );
}

export function ConstanciaScreen() {
  const { estado, erro } = useJogo();
  const conta = useJogo((s) => s.conta);
  useEffect(() => { void atualizarJogo(); }, []);
  return (
    <div className="screen jg-tela" data-testid="constancia-screen">
      <TopBar />
      <h1 className="page-big">Minha constância</h1>
      {erro && <p className="small" role="alert">{erro}</p>}
      {estado ? <Painel e={estado} conta={conta} /> : <p className="muted">Carregando…</p>}
    </div>
  );
}

function Painel({ e, conta }: { e: Estado; conta: boolean }) {
  const hoje = todayKey(), ontem = addDays(hoje, -1), nav = useNavigate();
  const plano = useRecursos((r) => r.plano), premio = temPremio(plano);
  const s = sequencias(e, hoje), d = e.dias[hoje] ?? VAZIO, p = parte(d);
  const mira = produtoDe(useSettings()?.jogo?.quero?.[0] ?? '');
  return (
    <>
      <section className="jg-topo" aria-label="Sua sequência">
        <span className="jg-brasas" aria-hidden>{Array.from({ length: 7 }, (_, i) => <i key={i} style={atraso(i)} />)}</span>
        <div className="jg-anel">
          <svg viewBox="0 0 120 120" aria-hidden>
            <circle cx="60" cy="60" r="52" className="jg-trilho" />
            {p > 0 && <circle cx="60" cy="60" r="52" className="jg-arco" pathLength={100} style={{ '--p': 100 - p * 100 } as CSSProperties} />}
          </svg>
          <div className="jg-miolo">
            <Flame size={26} aria-hidden className={s.atual ? 'jg-fogo' : ''} />
            <b className="num" data-testid="jg-seq">{s.atual}</b>
            <span>{s.atual === 1 ? 'dia seguido' : 'dias seguidos'}</span>
          </div>
        </div>
        <div className="jg-placar">
          {premio
            ? <div><b className="num"><Coins size={20} aria-hidden className="jg-gira" /><span data-testid="jg-saldo"><Conta valor={saldo(e, hoje)} /></span></b><span>ritos</span></div>
            : <div><b className="num">{Math.round(p * 100)}%</b><span>do dia</span></div>}
          <div><b className="num"><Trophy size={20} aria-hidden /><Conta valor={seus(e, hoje, premio)} /></b><span>selos</span></div>
          <div><b className="num"><Flame size={20} aria-hidden />{s.maior}</b><span>recorde</span></div>
        </div>
        <div className="jg-semana">
          {weekDays(hoje).map((k, i) => {
            const x = e.dias[k], cheio = !!x?.alvo.length && x.feitos.length === x.alvo.length;
            return (
              <div key={k} className={`jg-wd ${cheio ? 'cheio' : emRitmo(x) ? 'ritmo' : ''} ${k === hoje ? 'agora' : ''}`} style={atraso(i)}>
                <span className="jg-wd-l">{WEEKDAY_LETTER[isoWeekday(k)]}</span>
                <span className="jg-wd-b">{cheio ? <Check size={15} strokeWidth={3} aria-label="completo" /> : emRitmo(x) ? <Flame size={14} aria-label="em ritmo" /> : e.protegidos.includes(k) ? <Shield size={14} aria-label="protegido" /> : null}</span>
              </div>
            );
          })}
        </div>
        <p>Com 60% do dia a sequência segue.{premio ? ` A cada 7 dias comprovados, mais ${BONUS_SEMANA} ritos.` : ''}</p>
      </section>

      {premio ? (
        <button className="jg-chamada" onClick={() => nav('/loja')} data-testid="jg-ir-loja"><Gift size={22} aria-hidden /><span><b>Loja</b><span>{mira ? `Na sua mira: ${mira.nome}` : 'Troque selos e ritos por produtos Rittu'}</span></span><ArrowRight size={18} aria-hidden /></button>
      ) : (
        <button className="jg-chamada" onClick={() => nav('/planos')} data-testid="jg-assinar"><Lock size={22} aria-hidden /><span><b>Prêmios a partir do plano Completo</b><span>Sua sequência e seus selos seguem no grátis</span></span><ArrowRight size={18} aria-hidden /></button>
      )}

      <OQueConta e={e} k={hoje} titulo={premio ? `Hoje: ${moedasDoDia(d)} ritos` : 'Hoje'} premio={premio} />
      {premio && d.alvo.length >= 3 && <p className="small muted">Ritos e selos pedem comprovação. Tudo comprovado vale mais {BONUS_COMPLETO}.</p>}
      {premio && (e.dias[ontem]?.feitos.length ?? 0) > (e.dias[ontem]?.provas.length ?? 0) && <OQueConta e={e} k={ontem} titulo="Ontem ainda dá para comprovar" soPendentes premio />}

      <Selos e={e} premio={premio} />
      {premio && <Metas e={e} />}
      {premio && <Poderes e={e} conta={conta} semIA={semIANoPlano(plano)} />}
    </>
  );
}

/** No grátis os selos saem do que foi marcado; com prêmio, só do que o servidor conferiu. */
const temSelo = (e: Estado, m: ReturnType<typeof metricas>, id: string, premio: boolean) => {
  const s = SELOS.find((x) => x.id === id)!;
  return premio ? !!e.trofeus[id] : m[s.area] >= s.meta;
};
const seus = (e: Estado, hoje: string, premio: boolean) => { const m = metricas(e, hoje, premio); return SELOS.filter((s) => temSelo(e, m, s.id, premio)).length; };

function Selos({ e, premio }: { e: Estado; premio: boolean }) {
  const hoje = todayKey(), m = metricas(e, hoje, premio), on = useModulos();
  return (
    <>
      <h2 className="section-title jg-h">Selos: {seus(e, hoje, premio)} de {SELOS.length}</h2>
      <p className="small muted">{premio ? 'Cada área tem três. Os de ouro dão um dia de IA livre.' : 'Cada área tem três. Vão acendendo conforme você registra.'}</p>
      <ul className="jg-areas">
        {AREAS_SELO.map((a, i) => {
          const selos = SELOS.filter((s) => s.area === a.id), prox = selos.find((s) => !temSelo(e, m, s.id, premio));
          const v = Math.min(m[a.id], prox?.meta ?? m[a.id]), ligada = areaLigada(a.id, on);
          return (
            <li key={a.id} className={`jg-area ${ligada ? '' : 'desligada'}`} style={atraso(i)} data-testid={`jg-area-${a.id}`}>
              <b>{a.nome}</b>
              <div className="jg-trio">
                {selos.map((s) => {
                  const tem = temSelo(e, m, s.id, premio);
                  return (
                    <div key={s.id} className={`jg-um ${tem ? 'tem' : ''}`} data-testid={`jg-selo-${s.id}`}>
                      <SeloArt area={s.area} nivel={s.nivel} tem={tem} />
                      <span className="jg-um-n">{s.nome}</span>
                      <span className="jg-um-m num">{s.meta}</span>
                    </div>
                  );
                })}
              </div>
              <span className="jg-barra" role="img" aria-label={`${v} de ${prox?.meta ?? v}`}><i style={{ width: `${prox ? (v / prox.meta) * 100 : 100}%` }} /></span>
              <span className="jg-prox">{!prox ? 'Os três conquistados' : ligada ? `${v} de ${prox.meta} ${a.conta} para ${prox.nome}` : 'Área desligada no seu app: não avança'}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Os itens de um dia: fazer, e depois comprovar. */
function OQueConta({ e, k, titulo, soPendentes, premio }: { e: Estado; k: string; titulo: string; soPendentes?: boolean; premio: boolean }) {
  const d = e.dias[k] ?? VAZIO;
  const itens = ITENS.filter((i) => d.alvo.includes(i.id) && (!soPendentes || (d.feitos.includes(i.id) && !d.provas.includes(i.id))));
  return (
    <>
      <h2 className="section-title jg-h">{titulo}</h2>
      {!itens.length && <p className="muted">Nada para pontuar ainda.</p>}
      <ul className="jg-lista">{itens.map((i, n) => <Linha key={i.id} n={n} k={k} i={i} feito={d.feitos.includes(i.id)} provado={d.provas.includes(i.id)} premio={premio} />)}</ul>
    </>
  );
}

function Linha({ n, k, i, feito, provado, premio }: { n: number; k: string; i: (typeof ITENS)[number]; feito: boolean; provado: boolean; premio: boolean }) {
  const nav = useNavigate();
  const [estado, setEstado] = useState('');
  const ok = premio ? provado : feito;
  // A comemoração é só para o que ficou pronto com a tela aberta.
  const [antes] = useState(ok);
  const foto = usePhotoPicker({
    testId: `jg-prova-${i.id}`,
    onFiles: async (fs) => {
      setEstado('Enviando');
      try { await comprovarItem(k, provaDe(i.id), fs[0]); setEstado(''); } catch (x: any) { setEstado(x.message); }
    }
  });
  const pede = premio && feito && !provado && !!PROVA_FOTO[i.id];
  const detalhe = estado || (ok ? (premio ? 'Comprovado' : 'Feito') : pede ? `Feito. ${PROVA_FOTO[i.id]}` : i.como);
  return (
    <li className={`jg-item ${ok ? 'ok' : ''} ${pede ? 'pede' : ''}`} style={atraso(n)}>
      <button className="jg-abre" onClick={() => (pede ? foto.open() : nav(i.rota))} data-testid={`jg-${i.id}`}>
        <span className="jg-marca" aria-hidden>{ok ? <Check size={16} strokeWidth={3} /> : pede ? <Camera size={16} /> : <ArrowRight size={16} />}{ok && !antes && <Faiscas />}</span>
        <span className="jg-txt"><b>{i.nome}</b><span>{detalhe}</span></span>
        {premio && <span className={`jg-val num ${ok && !antes ? 'sobe' : ''}`}>+{i.moedas}</span>}
      </button>
      {premio && foto.el}
    </li>
  );
}

/** Metas de resultado: valem uma vez, com foto. */
function Metas({ e }: { e: Estado }) {
  const hoje = todayKey(), nav = useNavigate();
  const metas = useLiveQuery(() => metasDoJogo(hoje), [hoje]);
  if (!metas) return null;
  return (
    <>
      <h2 className="section-title jg-h">Metas comprovadas</h2>
      <p className="small muted">Bateu uma meta sua, mostre com uma foto: {MOEDAS_META} ritos. Ela precisa estar registrada há {DIAS_DE_META} dias.</p>
      {metas.length === 0 && <button className="btn btn-line btn-sm" onClick={() => nav('/habitos')}>Criar uma meta</button>}
      {metas.map((m) => <Meta key={m.id} e={e} m={m} hoje={hoje} />)}
    </>
  );
}

function Meta({ e, m, hoje }: { e: Estado; m: MetaDoJogo; hoje: string }) {
  const [estado, setEstado] = useState('');
  const foto = usePhotoPicker({
    testId: `jg-foto-${m.id}`,
    onFiles: async (fs) => {
      setEstado('enviando');
      try { await comprovar(m.id, fs[0]); setEstado(''); } catch (x: any) { setEstado(x.message); }
    }
  });
  const paga = e.pagas[m.id], vale = valeEm(e, m.id, hoje), pode = !m.fora && m.batida && !paga && !!e.vistas[m.id] && hoje >= vale;
  const situacao = m.fora ?? (paga ? `Comprovada em ${shortLabel(paga)}` : hoje < vale ? `Pode valer prêmio a partir de ${shortLabel(vale)}` : m.batida ? m.prova : 'Ainda em andamento');
  return (
    <div className="jg-poder" data-testid={`jg-meta-${m.id}`}>
      {paga ? <Trophy size={24} aria-hidden /> : <Camera size={24} aria-hidden />}
      <div><b>{m.titulo}</b><span>{estado && estado !== 'enviando' ? estado : situacao}</span></div>
      {pode && <button className="btn btn-wine btn-sm" disabled={estado === 'enviando'} onClick={foto.open}>{estado === 'enviando' ? 'Enviando' : 'Comprovar'}</button>}
      {foto.el}
    </div>
  );
}

function Poderes({ e, conta, semIA }: { e: Estado; conta: boolean; semIA: boolean }) {
  const hoje = todayKey(), ritos = saldo(e, hoje), livreHoje = e.livres.includes(hoje);
  const [confirma, setConfirma] = useState<'protetor' | 'livre'>();
  const [aviso, setAviso] = useState('');
  const fazer = async (a: 'protetor' | 'livre') => {
    if (confirma !== a) { setConfirma(a); setAviso(''); return; }
    setConfirma(undefined);
    try { await gastar(a); } catch (x: any) { setAviso(x.message); }
  };
  return (
    <>
      <h2 className="section-title jg-h">Reforços</h2>
      <div className="jg-poder">
        <Shield size={24} aria-hidden />
        <div><b>Protetor de sequência</b><span>Segura um dia perdido. Você tem {e.protetores} de {MAX_PROTETORES}.</span></div>
        <button className="btn btn-wine btn-sm" disabled={ritos < PRECO_PROTETOR || e.protetores >= MAX_PROTETORES} onClick={() => fazer('protetor')} data-testid="jg-protetor">{confirma === 'protetor' ? 'Confirmar' : `${PRECO_PROTETOR} ritos`}</button>
      </div>
      <div className="jg-poder">
        <Sparkles size={24} aria-hidden />
        <div>
          <b>Dia de IA livre</b>
          <span>{livreHoje ? 'Valendo hoje.' : !conta ? 'Precisa entrar na sua conta.' : !semIA ? `Guardados: ${e.diasLivres}. Seu plano já inclui IA.` : `Guardados: ${e.diasLivres}. Vem dos selos de ouro.`}</span>
        </div>
        {conta && semIA && !livreHoje && <button className="btn btn-wine btn-sm" disabled={e.diasLivres < 1} onClick={() => fazer('livre')} data-testid="jg-livre">{confirma === 'livre' ? 'Confirmar' : 'Usar hoje'}</button>}
      </div>
      {aviso && <p className="small" role="alert">{aviso}</p>}
    </>
  );
}

/* ---------- Loja ---------- */
export function LojaScreen() {
  const { estado, conta } = useJogo();
  const plano = useRecursos((r) => r.plano), premio = temPremio(plano), dona = plano === 'dona';
  const nav = useNavigate();
  const [pedidos, setPedidos] = useState<{ meus: Resgate[]; pendentes: Resgate[] }>({ meus: [], pendentes: [] });
  const [aviso, setAviso] = useState('');
  const [soFavoritos, setSoFavoritos] = useState(false);
  const on = useModulos(), settings = useSettings();
  const quero = (settings?.jogo?.quero ?? []).filter((id) => produtoDe(id));
  const favoritar = (id: string) => void update<'settings'>('settings', { jogo: { ...settings?.jogo, quero: quero.includes(id) ? quero.filter((x) => x !== id) : [...quero, id] } });
  const vitrine = soFavoritos ? PRODUTOS.filter((p) => quero.includes(p.id)) : PRODUTOS;
  const ler = () => lerResgates(dona).then(setPedidos).catch((x) => setAviso(x.message));
  useEffect(() => { void atualizarJogo(); }, []);
  useEffect(() => { if (conta) void ler(); }, [conta, dona]);
  if (!estado) return <div className="screen"><TopBar /><h1 className="page-big">Loja</h1><p className="muted">Carregando…</p></div>;
  const hoje = todayKey(), ritos = saldo(estado, hoje), selos = selosConquistados(estado);
  return (
    <div className="screen jg-tela" data-testid="loja-screen">
      <TopBar />
      <h1 className="page-big">Loja</h1>
      <p className="muted">Produtos Rittu para quem sustenta o ritmo. Toque no coração do que você quer conquistar.</p>
      {premio ? (
        <div className="jg-bolso">
          <div><b className="num"><Coins size={20} aria-hidden className="jg-gira" /><Conta valor={ritos} /></b><span>ritos</span></div>
          <div><b className="num"><Trophy size={20} aria-hidden /><Conta valor={selos} /></b><span>selos</span></div>
        </div>
      ) : (
        <button className="jg-chamada" onClick={() => nav('/planos')} data-testid="jg-assinar"><Lock size={22} aria-hidden /><span><b>Trocas a partir do plano Completo</b><span>No grátis dá para ver os prêmios</span></span><ArrowRight size={18} aria-hidden /></button>
      )}
      <div className="jg-filtro" role="group" aria-label="Filtrar produtos">
        <button className={`chip ${soFavoritos ? '' : 'on'}`} aria-pressed={!soFavoritos} onClick={() => setSoFavoritos(false)}>Todos</button>
        <button className={`chip ${soFavoritos ? 'on' : ''}`} aria-pressed={soFavoritos} onClick={() => setSoFavoritos(true)} data-testid="jg-favoritos"><Heart size={15} aria-hidden /> Favoritos ({quero.length})</button>
      </div>
      {aviso && <p className="small" role="alert">{aviso}</p>}
      {!vitrine.length && <p className="muted">Nada na sua mira ainda. Toque no coração de um produto.</p>}
      <ul className="jg-loja">
        {vitrine.map((p, i) => <Vale key={p.id} p={p} i={i} e={estado} ritos={ritos} selos={selos} pode={premio && conta} on={on} favorito={quero.includes(p.id)} favoritar={() => favoritar(p.id)} aoTrocar={ler} />)}
      </ul>
      <div className="jg-regra">
        <b>Como conquistar</b>
        <p><strong>Com selos:</strong> {num(RITOS_COM_SELOS)} ritos e {SELOS_PARA_TROCAR} selos, contando o de prata da área.</p>
        <p><strong>Só com ritos:</strong> {num(RITOS_SEM_SELOS)} ritos.</p>
        <p className="small muted">A área do produto precisa estar ligada no seu app. A troca gera um cupom do produto, até {TROCAS_POR_ANO} por ano. As imagens são prévias e os valores podem mudar.</p>
      </div>
      {premio && !conta && <p className="small muted">Para trocar, entre na sua conta.</p>}

      {pedidos.meus.length > 0 && <>
        <h2 className="section-title jg-h">Seus cupons</h2>
        {pedidos.meus.map((r) => <MeuVale key={r.id} r={r} />)}
      </>}
      {dona && pedidos.pendentes.length > 0 && <>
        <h2 className="section-title jg-h">Pedidos para enviar</h2>
        {pedidos.pendentes.map((r) => <Pendente key={r.id} r={r} aoEnviar={ler} />)}
      </>}
    </div>
  );
}

const produtoDe = (id: string) => PRODUTOS.find((p) => p.id === id);

function Vale({ p, i, e, ritos, selos, pode, on, favorito, favoritar, aoTrocar }: { p: Produto; i: number; e: Estado; ritos: number; selos: number; pode: boolean; on: Set<string>; favorito: boolean; favoritar: () => void; aoTrocar: () => void }) {
  const selo = seloDaArea(p), situacao = podeTrocar(e, p, todayKey(), on), ligada = areaLigada(p.area, on), nav = useNavigate();
  const [passo, setPasso] = useState<'' | 'confirmar' | 'enviando'>('');
  const [aviso, setAviso] = useState('');
  const pct = Math.min(1, ritos / RITOS_COM_SELOS);
  const trocar = async () => {
    if (passo !== 'confirmar') { setPasso('confirmar'); return; }
    setPasso('enviando');
    try { await pedirTroca(p.id); setPasso(''); aoTrocar(); } catch (x: any) { setPasso(''); setAviso(x.message); }
  };
  return (
    <li className={`jg-vale a-${p.area} ${favorito ? 'quero' : ''}`} style={atraso(i)} data-testid={`jg-vale-${p.id}`}>
      <div className="jg-vitrine">
        <ProdutoArte id={p.id} />
        <span className="jg-etiqueta">{favorito ? 'Na sua mira' : 'Prévia'}</span>
        <button className="jg-coracao" onClick={favoritar} aria-pressed={favorito} aria-label={favorito ? `Tirar ${p.nome} dos favoritos` : `Favoritar ${p.nome}`} data-testid={`jg-quero-${p.id}`}><Heart size={20} aria-hidden fill={favorito ? 'currentColor' : 'none'} /></button>
      </div>
      <div className="jg-vale-corpo">
        <b className="jg-vale-nome">{p.nome}</b>
        <p>{p.para}</p>
        <span className="jg-preco num"><Coins size={18} aria-hidden />{num(RITOS_COM_SELOS)} <small>ritos + selos</small></span>
        <span className="jg-barra" role="img" aria-label={`${num(Math.min(ritos, RITOS_COM_SELOS))} de ${num(RITOS_COM_SELOS)} ritos`}><i style={{ width: `${pct * 100}%` }} /></span>
        {ligada && <div className="jg-falta">
          <span>{ritos >= RITOS_COM_SELOS ? 'Ritos: ok' : `Faltam ${num(RITOS_COM_SELOS - ritos)} ritos`}</span>
          <span>{selos >= SELOS_PARA_TROCAR ? 'Selos: ok' : `${selos} de ${SELOS_PARA_TROCAR} selos`}</span>
          <span>{e.trofeus[selo.id] ? `${selo.nome}: ok` : `Falta o selo ${selo.nome}`}</span>
        </div>}
        {aviso && <p className="small" role="alert">{aviso}</p>}
        {!ligada
          ? <button className="btn btn-line btn-sm" onClick={() => nav('/personalizar')}>Ligar a área para concorrer</button>
          : pode && situacao.caminho
            ? <button className="btn btn-wine btn-sm" disabled={passo === 'enviando'} onClick={trocar} data-testid={`jg-trocar-${p.id}`}>{passo === 'confirmar' ? `Confirmar: ${num(situacao.caminho === 'selos' ? RITOS_COM_SELOS : RITOS_SEM_SELOS)} ritos` : passo === 'enviando' ? 'Enviando' : 'Trocar'}</button>
            : <span className="jg-trava"><Lock size={14} aria-hidden /> {situacao.caminho ? 'Disponível nos planos pagos' : situacao.falta}</span>}
      </div>
    </li>
  );
}

function MeuVale({ r }: { r: Resgate }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="jg-poder">
      <Gift size={24} aria-hidden />
      <div><b>{produtoDe(r.produto)?.nome ?? r.produto}</b><span className="jg-codigo">{r.cupom ? r.cupom : `Pedido em ${shortLabel(todayKey(new Date(r.pedido_em)))}. O código aparece aqui.`}</span></div>
      {r.cupom && <button className="btn btn-line btn-sm" onClick={() => { void navigator.clipboard?.writeText(r.cupom!); setCopiado(true); }}><Copy size={14} aria-hidden /> {copiado ? 'Copiado' : 'Copiar'}</button>}
    </div>
  );
}

function Pendente({ r, aoEnviar }: { r: Resgate; aoEnviar: () => void }) {
  const [cupom, setCupom] = useState('');
  const [aviso, setAviso] = useState('');
  return (
    <form className="jg-pedido" onSubmit={async (ev) => { ev.preventDefault(); try { await enviarCupom(r.id, cupom); aoEnviar(); } catch (x: any) { setAviso(x.message); } }}>
      <b>{produtoDe(r.produto)?.nome ?? r.produto}</b>
      <span className="small muted">{r.quem}</span>
      <input value={cupom} onChange={(ev) => setCupom(ev.target.value)} placeholder="Código do cupom" aria-label="Código do cupom" data-testid="jg-cupom" />
      <button className="btn btn-wine btn-sm" disabled={cupom.trim().length < 3} data-testid="jg-enviar">Enviar</button>
      {aviso && <span className="small" role="alert">{aviso}</span>}
    </form>
  );
}
