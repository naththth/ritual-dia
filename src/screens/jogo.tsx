// Constância: o dia em moedas, a sequência, os troféus e a loja. No Hoje fica só o atalho.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Award, Camera, Check, Coins, Flame, Lock, Shield, Sparkles, Trophy } from 'lucide-react';
import { useSettings } from '../db/hooks';
import { update } from '../db/db';
import { BONUS_COMPLETO, BONUS_SEMANA, ITENS, MAX_PROTETORES, PRECO_PROTETOR, TROFEUS, VITRINE, PROVA_FOTO, provaDe, DIAS_DE_META, MOEDAS_META, valeEm, completo, emRitmo, metricas, moedasDoDia, saldo, sequencias, type Dia, type Estado } from '../domain/jogo';
import { atualizarJogo, comprovar, comprovarItem, gastar, useJogo } from '../sync/jogo';
import { useLiveQuery } from 'dexie-react-hooks';
import { metasDoJogo, type MetaDoJogo } from '../domain/jogo-dia';
import { usePhotoPicker } from '../ui/PhotoPicker';
import { useRecursos } from '../sync/recursos';
import { semIANoPlano } from '../domain/planos';
import { addDays, shortLabel, todayKey, weekDays, WEEKDAY_LETTER, isoWeekday } from '../lib/dates';
import { TopBar } from './common';

const num = (n: number) => n.toLocaleString('pt-BR');
const VAZIO: Dia = { alvo: [], feitos: [], provas: [] };

export function ConstanciaHoje() {
  const estado = useJogo((s) => s.estado);
  const nav = useNavigate();
  if (!estado) return null;
  const hoje = todayKey(), seq = sequencias(estado, hoje).atual, d = estado.dias[hoje] ?? VAZIO;
  const falta = d.alvo.length - d.feitos.length;
  const frase = !d.alvo.length ? 'Registre algo para começar' : completo(d) ? 'Dia completo' : emRitmo(d) ? `Em ritmo. ${falta === 1 ? 'Falta 1' : `Faltam ${falta}`} para fechar` : `${d.feitos.length} de ${d.alvo.length} no dia`;
  return (
    <button className="jg-atalho" onClick={() => nav('/constancia')} data-testid="jg-atalho">
      <span className={`jg-chama ${emRitmo(d) ? 'acesa' : ''}`}><Flame size={20} aria-hidden /></span>
      <span className="jg-at-t"><b>{seq === 1 ? '1 dia seguido' : `${seq} dias seguidos`}</b><span>{frase}</span></span>
      <span className="jg-moedas num"><Coins size={15} aria-hidden />{num(saldo(estado, hoje))}</span>
    </button>
  );
}

export function ConstanciaScreen() {
  const { estado, conta, erro } = useJogo();
  useEffect(() => { void atualizarJogo(); }, []);
  return (
    <div className="screen" data-testid="constancia-screen">
      <TopBar />
      <h1 className="page-big">Constância</h1>
      <p className="muted">Marcar mantém a sequência. Moeda e troféu, só com comprovação.</p>
      {erro && <p className="small" role="alert">{erro}</p>}
      {estado ? <Painel e={estado} conta={conta} /> : <p className="muted">Carregando…</p>}
    </div>
  );
}

function Painel({ e, conta }: { e: Estado; conta: boolean }) {
  const hoje = todayKey(), ontem = addDays(hoje, -1);
  const s = sequencias(e, hoje), moedas = saldo(e, hoje), d = e.dias[hoje] ?? VAZIO, m = metricas(e, hoje);
  const plano = useRecursos((r) => r.plano);
  const settings = useSettings();
  const quero: string[] = settings?.jogo?.quero ?? [];
  const [confirma, setConfirma] = useState<'protetor' | 'livre'>();
  const [aviso, setAviso] = useState('');
  const fazer = async (a: 'protetor' | 'livre') => {
    if (confirma !== a) { setConfirma(a); setAviso(''); return; }
    setConfirma(undefined);
    try { await gastar(a); } catch (x: any) { setAviso(x.message); }
  };
  const livreHoje = e.livres.includes(hoje), semIA = semIANoPlano(plano);
  const feitos = TROFEUS.filter((t) => e.trofeus[t.id]).length;
  return (
    <>
      <section className="jg-topo" aria-label="Sua sequência">
        <div className="jg-num"><Flame size={30} aria-hidden /><b className="num" data-testid="jg-seq">{s.atual}</b><span>{s.atual === 1 ? 'dia seguido' : 'dias seguidos'}</span></div>
        <div className="jg-num"><Coins size={30} aria-hidden /><b className="num" data-testid="jg-saldo">{num(moedas)}</b><span>moedas</span></div>
        <div className="jg-semana">
          {weekDays(hoje).map((k) => (
            <span key={k} className={`jg-dia ${completo(e.dias[k]) ? 'cheio' : emRitmo(e.dias[k]) ? 'ritmo' : e.protegidos.includes(k) ? 'prot' : ''} ${k === hoje ? 'eh-hoje' : ''}`}>
              <small>{WEEKDAY_LETTER[isoWeekday(k) - 1]}</small>
              <i>{completo(e.dias[k]) ? <Check size={15} strokeWidth={3} aria-label="completo" /> : emRitmo(e.dias[k]) ? <Flame size={14} aria-label="em ritmo" /> : e.protegidos.includes(k) ? <Shield size={14} aria-label="protegido" /> : null}</i>
            </span>
          ))}
        </div>
        <p className="small">Com 60% do dia a sequência segue. Recorde: {s.maior}. A cada 7 dias, mais {BONUS_SEMANA} moedas.</p>
      </section>

      <Dia e={e} k={hoje} titulo={`Hoje: ${moedasDoDia(d)} moedas`} />
      {d.alvo.length >= 3 && <p className="small muted">Tudo comprovado vale mais {BONUS_COMPLETO}.</p>}
      {(e.dias[ontem]?.feitos.length ?? 0) > (e.dias[ontem]?.provas.length ?? 0) && <Dia e={e} k={ontem} titulo="Ontem ainda dá para comprovar" soPendentes />}

      <h2 className="section-title jg-h">Troféus: {feitos} de {TROFEUS.length}</h2>
      <p className="small muted">Os raros dão um dia de IA livre.</p>
      <ul className="jg-trofeus">
        {TROFEUS.map((t) => {
          const tem = !!e.trofeus[t.id], v = Math.min(t.meta, t.de(m));
          return (
            <li key={t.id} className={`jg-trofeu ${tem ? 'tem' : ''} ${t.raro ? 'raro' : ''}`} data-testid={`jg-trofeu-${t.id}`}>
              <span className="jg-tro-ic" aria-hidden>{tem ? <Trophy size={22} /> : t.raro ? <Lock size={20} /> : <Award size={22} />}</span>
              <b>{t.nome}</b>
              <span className="jg-como">{t.como}</span>
              <span className="jg-barra" role="img" aria-label={`${v} de ${t.meta}`}><i style={{ width: `${(tem ? 1 : v / t.meta) * 100}%` }} /></span>
              <span className="jg-pe num">{tem ? 'Conquistado' : `${v} de ${t.meta}`}</span>
              <span className="jg-premio">{t.moedas} moedas{t.raro ? ' e IA livre' : ''}</span>
            </li>
          );
        })}
      </ul>

      <Metas e={e} />

      <h2 className="section-title jg-h">Loja do Rittu</h2>
      <div className="jg-poder">
        <Shield size={24} aria-hidden />
        <div><b>Protetor de sequência</b><span>Segura um dia perdido. Você tem {e.protetores} de {MAX_PROTETORES}.</span></div>
        <button className="btn btn-wine btn-sm" disabled={moedas < PRECO_PROTETOR || e.protetores >= MAX_PROTETORES} onClick={() => fazer('protetor')} data-testid="jg-protetor">{confirma === 'protetor' ? 'Confirmar' : `${PRECO_PROTETOR} moedas`}</button>
      </div>
      <div className="jg-poder">
        <Sparkles size={24} aria-hidden />
        <div>
          <b>Dia de IA livre</b>
          <span>{livreHoje ? 'Valendo hoje.' : !conta ? 'Precisa entrar na sua conta.' : !semIA ? `Guardados: ${e.diasLivres}. Seu plano já inclui IA.` : `Guardados: ${e.diasLivres}. Vem dos troféus raros.`}</span>
        </div>
        {conta && semIA && !livreHoje && <button className="btn btn-wine btn-sm" disabled={e.diasLivres < 1} onClick={() => fazer('livre')} data-testid="jg-livre">{confirma === 'livre' ? 'Confirmar' : 'Usar hoje'}</button>}
      </div>
      {aviso && <p className="small" role="alert">{aviso}</p>}

      <p className="small muted jg-h">Produtos em breve. Ainda não dá para trocar, e os preços podem mudar. Marque o que você gostaria de ver.</p>
      <ul className="jg-vitrine">
        {VITRINE.map((p) => (
          <li key={p.id}>
            <b>{p.nome}</b>
            <span className="num"><Coins size={13} aria-hidden />{num(p.moedas)}</span>
            <button className="pill-act pa-ghost" aria-pressed={quero.includes(p.id)} data-testid={`jg-quero-${p.id}`}
              onClick={() => update<'settings'>('settings', { jogo: { quero: quero.includes(p.id) ? quero.filter((x) => x !== p.id) : [...quero, p.id] } })}>
              {quero.includes(p.id) ? <><Check size={14} aria-hidden /> Quero</> : 'Eu quero'}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Os itens de um dia: fazer, e depois comprovar. */
function Dia({ e, k, titulo, soPendentes }: { e: Estado; k: string; titulo: string; soPendentes?: boolean }) {
  const d = e.dias[k] ?? VAZIO;
  const itens = ITENS.filter((i) => d.alvo.includes(i.id) && (!soPendentes || (d.feitos.includes(i.id) && !d.provas.includes(i.id))));
  return (
    <>
      <h2 className="section-title jg-h">{titulo}</h2>
      {!itens.length && <p className="muted">Nada para pontuar ainda.</p>}
      <ul className="jg-lista">{itens.map((i) => <Linha key={i.id} k={k} i={i} feito={d.feitos.includes(i.id)} provado={d.provas.includes(i.id)} />)}</ul>
    </>
  );
}

function Linha({ k, i, feito, provado }: { k: string; i: (typeof ITENS)[number]; feito: boolean; provado: boolean }) {
  const nav = useNavigate();
  const [estado, setEstado] = useState<string>('');
  const foto = usePhotoPicker({
    testId: `jg-prova-${i.id}`,
    onFiles: async (fs) => {
      setEstado('Enviando');
      try { await comprovarItem(k, provaDe(i.id), fs[0]); setEstado(''); } catch (x: any) { setEstado(x.message); }
    }
  });
  const pede = feito && !provado && !!PROVA_FOTO[i.id];
  const detalhe = estado || (provado ? 'Comprovado' : pede ? `Feito. ${PROVA_FOTO[i.id]}` : i.como);
  return (
    <li className={`jg-item ${provado ? 'ok' : ''}`}>
      <button className="jg-abre" onClick={() => (pede ? foto.open() : nav(i.rota))} data-testid={`jg-${i.id}`}>
        <span className="jg-marca" aria-hidden>{provado ? <Check size={16} strokeWidth={3} /> : pede ? <Camera size={16} /> : <ArrowRight size={16} />}</span>
        <span className="jg-txt"><b>{i.nome}</b><span>{detalhe}</span></span>
        <span className="jg-val num">+{i.moedas}</span>
      </button>
      {foto.el}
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
      <p className="small muted">Bateu uma meta sua, mostre com uma foto: {MOEDAS_META} moedas. Ela precisa estar registrada há {DIAS_DE_META} dias.</p>
      {metas.length === 0 && <button className="btn btn-line btn-sm" onClick={() => nav('/habitos')}>Criar uma meta</button>}
      {metas.map((m) => <Meta key={m.id} e={e} m={m} hoje={hoje} />)}
    </>
  );
}

function Meta({ e, m, hoje }: { e: Estado; m: MetaDoJogo; hoje: string }) {
  const [estado, setEstado] = useState<'' | 'enviando' | string>('');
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
