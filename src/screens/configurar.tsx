// As áreas que a pessoa deixou para depois na entrada: o selo no alto do Hoje e a lista, com uma tela por vez.
// As perguntas são as mesmas da entrada; cada tela concluída grava na hora e sai da lista.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useModulos, useSettings } from '../db/hooks';
import { get, update } from '../db/db';
import type { ModuleId, Profile, Settings } from '../db/types';
import { RESPOSTAS_INICIAIS, areasDoPasso, lentesDe, type PassoId, type Respostas } from '../domain/jornada';
import { moduloInfo } from '../domain/modulos';
import { useRecursos } from '../sync/recursos';
import { toast } from '../state/store';
import { Acao } from '../ui/acao';
import { Cena } from '../ui/cenas';
import { useSemIA } from '../ui/semia';
import { iconeModulo } from './common';
import { useAreasPendentes } from './informacoes';
import { Dimensao, TITULO, Tela, Vale, acPermitido, gravarAreas } from './jornada';

/** No canto do topo do Hoje, ao lado dos dias do convite, enquanto houver área deixada para depois. */
export function SeloDasAreas() {
  const nav = useNavigate();
  const n = useAreasPendentes().length;
  if (!n) return null;
  return (
    <button className="selo-convite selo-areas" onClick={() => nav('/configurar')} data-testid="selo-areas" aria-label={`Configurar áreas: ${n === 1 ? 'falta 1 tela' : `faltam ${n} telas`}`}>
      <SlidersHorizontal size={14} aria-hidden /><span>Configurar<span className="selo-resto"> áreas</span></span>
    </button>
  );
}

/** Parte do que a pessoa já tem, para nenhuma tela abrir vazia por cima de uma resposta dada em outro lugar. */
function respostasDe(s: Settings, mods: ModuleId[]): Respostas {
  const a = s.acomp ?? {}, sono = s.reminders?.sleep;
  return {
    ...RESPOSTAS_INICIAIS, mods, perfil: s.profile ?? {}, planos: a, livros: s.readingGoal,
    ac: { treino: a.treino?.modo, dieta: a.dieta?.modo, pele: a.pele?.modo }, acordar: sono?.wake, horas: sono?.hours ?? RESPOSTAS_INICIAIS.horas
  };
}

export function ConfigurarScreen() {
  const nav = useNavigate(), loc = useLocation();
  const [q] = useSearchParams();
  const s = useSettings();
  const mods = [...useModulos()];
  const faltam = useAreasPendentes();
  const semIA = useSemIA(), cortesia = useRecursos((x) => x.cortesia);
  const [r, setR] = useState<Respostas>();
  const [ocupado, setOcupado] = useState(false);
  const [lendo, setLendo] = useState(false);
  const aberta = faltam.find((x) => x === q.get('p'));
  useEffect(() => { window.scrollTo(0, 0); }, [aberta]);
  if (!s) return null;
  const resp: Respostas = { ...(r ?? respostasDe(s, mods)), mods };
  resp.ac = acPermitido(resp.ac, semIA, cortesia);
  const mudar = (f: (o: Respostas) => Respostas) => setR((o) => f(o ?? respostasDe(s, mods)));
  const lista = () => (loc.key === 'default' ? nav('/configurar', { replace: true }) : nav(-1));
  const tirar = async (sai: PassoId[]) => {
    const agora = (await get<'settings'>('settings')) ?? s;
    await update<'settings'>('settings', { setup: { ...(agora.setup ?? { at: Date.now() }), pendentes: (agora.setup?.pendentes ?? []).filter((x) => !sai.includes(x as PassoId)) } });
  };

  if (aberta) {
    const concluir = async () => {
      setOcupado(true);
      try { await gravarAreas(resp, s, [aberta]); lista(); await tirar([aberta]); }
      catch (e: any) { toast(`Não consegui guardar as respostas: ${e?.message ?? 'erro'}. Tente de novo.`, undefined, 'error'); }
      finally { setOcupado(false); }
    };
    const pode = aberta !== 'pauta' || lentesDe(resp.temas, resp.temaLivre).length > 0;
    return (
      <div className="screen no-nav wz" data-testid="configurar-tela" data-passo={aberta}>
        <div key={aberta} className="wz-passo">
          <Cena passo={aberta} r={resp} areas={areasDoPasso(aberta, mods)}><Dimensao passo={aberta} mods={mods} /></Cena>
          <h1 className="page-big">{TITULO[aberta]}</h1>
          <Vale passo={aberta} mods={mods} />
          <Tela passo={aberta} r={resp} onLendo={setLendo} onImportar={() => undefined} onPendente={() => undefined}
            set={(x) => mudar((o) => ({ ...o, ...x }))} setP={(x: Partial<Profile>) => mudar((o) => ({ ...o, perfil: { ...o.perfil, ...x } }))}
            setPlano={(a, x) => mudar((o) => ({ ...o, planos: { ...o.planos, [a]: typeof x === 'function' ? x(o.planos[a] ?? {}) : x } }))} />
        </div>
        <div className="wz-foot">
          <button className="btn btn-soft" disabled={ocupado || lendo} onClick={lista}>Voltar</button>
          <Acao className="btn btn-ink grow" disabled={!pode || ocupado || lendo} onClick={() => concluir()} data-testid="cf-concluir">{ocupado ? 'Guardando…' : lendo ? 'Lendo o plano…' : 'Concluir'}</Acao>
        </div>
      </div>
    );
  }
  return (
    <div className="screen no-nav wz" data-testid="configurar">
      <div className="page-head ph2"><button className="icon-btn" aria-label="Voltar para o Hoje" onClick={() => nav('/', { replace: true })}><ArrowLeft size={22} /></button></div>
      <h1 className="page-big ph-title">Configurar áreas</h1>
      {faltam.length ? <>
        <p className="small muted" style={{ margin: '0 0 16px' }}>Uma por vez, na ordem que quiser. O que você concluir já vale no app.</p>
        {faltam.map((x) => {
          const a = areasDoPasso(x, mods);
          return (
            <button key={x} className="lib-item" onClick={() => nav(`/configurar?p=${x}`)} data-testid={`cf-${x}`}>
              <span className="lib-icon">{iconeModulo(a[0], 20)}</span>
              <span className="grow inf"><b>{TITULO[x]}</b><span className="small muted">{a.map((m) => moduloInfo(m).nome).join(' e ')}</span></span>
              <ChevronRight size={18} aria-hidden />
            </button>
          );
        })}
        <Acao className="link small" style={{ margin: '12px 0 24px', alignSelf: 'flex-start' }} onClick={async () => { await tirar(faltam); nav('/', { replace: true }); }} data-testid="cf-dispensar">Tirar este lembrete do Hoje</Acao>
      </> : <>
        <p className="small muted" style={{ margin: '0 0 20px' }} data-testid="cf-pronto"><Check size={14} strokeWidth={3} aria-hidden style={{ verticalAlign: '-2px', marginRight: 6 }} />Nenhuma área esperando. Para mudar uma resposta: Menu, em Você, Perfil.</p>
        <button className="btn btn-ink btn-block" onClick={() => nav('/', { replace: true })} data-testid="cf-hoje">Ir para o Hoje</button>
      </>}
    </div>
  );
}
