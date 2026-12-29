// Planos: o que cada um traz, o uso da IA no mês, as 2 áreas do grátis e a porta para a página da Stripe.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Ticket } from 'lucide-react';
import { PageHead, iconeModulo } from './common';
import { useModulos, useSettings } from '../db/hooks';
import { update } from '../db/db';
import type { ModuleId } from '../db/types';
import { CATALOGO, DESCONTO, MAX_AREAS, anualComConvite, centavosDaCobranca, comDesconto, descontoAnual, diasDoConvite, economiaAnual, nomeDoPlano, precoAnual, reais, resumoDoPlano, SEMPRE, SO_COM_IA, type Ciclo, type Plano, type PlanoPago } from '../domain/planos';
import { MODULOS, TODOS, ligadosPor, moduloInfo } from '../domain/modulos';
import { atualizarRecursos, cancelarAssinatura, escolherAreas, paginaDePagamento, useRecursos } from '../sync/recursos';
import { toast } from '../state/store';
import { Chip, afterSheetClose, useConfirm } from '../ui/ui';

const DE_FORA: Partial<Record<Plano, [string, string]>> = {
  dona: ['Você administra o Rittu', 'Todas as áreas e a IA estão liberadas, sem cobrança.'],
  convite: ['Convite', 'Todas as áreas e a IA estão incluídas, sem custo.']
};
const SEM_PERDER = 'Depois, você segue no Começo, que é grátis, com 2 áreas à sua escolha. Nada do que registrou se perde.';
const data = (d: string) => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });

/** No Hoje: avisa nos 3 últimos dias do convite e, quando acaba, leva a escolher as 2 áreas. Escolhidas (ou com assinatura), some. */
export function AvisoDoConvite() {
  const r = useRecursos();
  const nav = useNavigate();
  const faltam = diasDoConvite(r.conviteAte);
  const acabou = r.plano === 'gratis' && !!r.conviteAte && !r.areas?.length;
  if (!acabou && !(r.plano === 'convite' && faltam > 0 && faltam <= 3)) return null;
  return (
    <button className="ia-hoje" onClick={() => nav('/planos')} data-testid="aviso-convite">
      <span className="ia-selo" aria-hidden><Ticket size={18} /></span>
      <span className="grow"><b>{acabou ? 'Seus 14 dias completos terminaram' : faltam === 1 ? 'Último dia com tudo liberado' : `Mais ${faltam} dias com tudo liberado`}</b><span className="small">{acabou ? 'Escolha as 2 áreas que continuam abertas' : 'Veja o que muda depois'}</span></span>
      <ArrowRight size={18} aria-hidden />
    </button>
  );
}

/** No Hoje: sempre diz em qual plano a pessoa está. No convite, mostra os dias que faltam e o que vem depois. */
export function PlanoNoHoje() {
  const r = useRecursos();
  const nav = useNavigate();
  if (!r.plano) return null;
  return (
    <button className="plano-hoje" onClick={() => nav('/planos')} data-testid="plano-hoje" data-plano={r.plano}>
      <span className="ia-selo" aria-hidden><Ticket size={16} /></span>
      <span className="grow"><b>Plano {nomeDoPlano(r.plano, r.conviteAte)}</b><span className="small">{resumoDoPlano(r.plano, r.conviteAte)}</span></span>
      <ArrowRight size={16} aria-hidden />
    </button>
  );
}

export function UsoDaIA() {
  const { teto, usos = 0, plano } = useRecursos();
  // No Ilimitado o teto é só uma trava contra abuso: não há o que acompanhar.
  if (!teto || plano === 'ilimitado') return null;
  const n = Math.min(usos, teto);
  return (
    <div className="uso" data-testid="uso-ia">
      <div className="uso-barra" role="progressbar" aria-label="Quanto do plano foi usado neste mês" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((n / teto) * 100)}><i style={{ width: `${(n / teto) * 100}%` }} /></div>
      <span className="small muted">Você já usou {Math.round((n / teto) * 100)}% da IA incluída neste mês. Renova no dia 1º.</span>
    </div>
  );
}

/** As 2 áreas do grátis. Preencher é livre; com as 2 ocupadas, tocar em outra pergunta qual sai. */
export function AreasDoGratis() {
  const s = useSettings();
  const vistas = useModulos();
  const { areas, trocou } = useRecursos();
  const [nova, setNova] = useState<ModuleId>();
  const [busy, setBusy] = useState(false);
  if (!s) return null;
  const minhas = areas ?? [];
  const usar = async (l: ModuleId[]) => {
    setBusy(true);
    try {
      await escolherAreas(l);
      const on = new Set([...ligadosPor(s), ...l]);
      await update<'settings'>('settings', { modules: TODOS.filter((m) => on.has(m)) });
      setNova(undefined);
    } catch (e: any) { toast(e.message, undefined, 'error'); } finally { setBusy(false); }
  };
  const tocar = (id: ModuleId) => {
    if (minhas.includes(id)) return;
    if (minhas.length < MAX_AREAS) { void usar([...minhas, id]); return; }
    if (trocou) { toast('Você já trocou uma área neste mês. A próxima troca abre no dia 1º.', undefined, 'default', { important: true }); return; }
    setNova(id);
  };
  return (
    <section data-testid="areas-gratis">
      <p className="small muted">{!minhas.length ? `Escolha ${MAX_AREAS} áreas. ${vistas.size > 1 ? 'Enquanto isso, ficam abertas as que você já usava.' : ''}` : minhas.length < MAX_AREAS ? 'Falta escolher mais uma.' : trocou ? 'Você já fez a troca deste mês. A próxima abre no dia 1º.' : 'Dá para trocar uma por mês. O que você registrou fica guardado.'}</p>
      <div className="ag-grid" role="group" aria-label="Áreas do plano Começo">
        <span className="ag on fixa"><span aria-hidden>{iconeModulo(SEMPRE, 18)}</span><b>{moduloInfo(SEMPRE).nome}</b><small>Sempre incluído</small></span>
        {MODULOS.filter((m) => m.id !== SEMPRE && m.id !== SO_COM_IA).map((m) => (
          <button key={m.id} className={`ag ${minhas.includes(m.id) ? 'on' : ''}`} aria-pressed={minhas.includes(m.id)} disabled={busy} onClick={() => tocar(m.id)} data-testid={`ag-${m.id}`}><span aria-hidden>{iconeModulo(m.id, 18)}</span><b>{m.nome}</b></button>
        ))}
      </div>
      {nova && (
        <div className="block b-paper" data-testid="ag-troca">
          <b>Qual sai para {moduloInfo(nova).nome} entrar?</b>
          <p className="small muted" style={{ margin: '4px 0 10px' }}>A área que sai some do app, e os registros dela ficam guardados.</p>
          <div className="row wrap" style={{ gap: 8 }}>
            {minhas.map((a) => <button key={a} className="btn btn-ink btn-sm" disabled={busy} onClick={() => void usar([...minhas.filter((x) => x !== a), nova])} data-testid={`ag-sai-${a}`}>{moduloInfo(a).nome}</button>)}
            <button className="link small" onClick={() => setNova(undefined)}>Deixar como está</button>
          </div>
        </div>
      )}
    </section>
  );
}

export function PlanosScreen() {
  const r = useRecursos();
  const [params, setParams] = useSearchParams();
  const [indo, setIndo] = useState<string>();
  const [confirmEl, ask] = useConfirm();
  const voltou = params.get('ok') === '1';
  // Depois do pagamento, o aviso da Stripe leva alguns segundos para chegar ao banco.
  useEffect(() => {
    void atualizarRecursos();
    if (!voltou) return;
    let n = 0;
    const t = setInterval(() => { if (useRecursos.getState().paga || ++n > 10) clearInterval(t); else void atualizarRecursos(); }, 3000);
    return () => clearInterval(t);
  }, [voltou]);
  const [ciclo, setCiclo] = useState<Ciclo>(params.get('ciclo') === 'anual' ? 'anual' : 'mensal');
  const anual = ciclo === 'anual';
  const abrir = async (acao: 'assinar' | 'gerenciar', plano?: PlanoPago) => {
    let visto: number | undefined;
    if (acao === 'assinar') {
      const c = CATALOGO.find((x) => x.id === plano)!;
      visto = centavosDaCobranca(c.preco, ciclo);
      if (!(await ask({ title: `Assinar o ${c.nome}?`, text: `${anual ? `${r.desconto ? `${anualComConvite(c.preco)} no primeiro ano e ${precoAnual(c.preco).ano} por ano depois` : `${precoAnual(c.preco).ano} por ano`}, cobrados de uma vez` : r.desconto ? `${comDesconto(c.preco)} por mês nos ${DESCONTO.meses} primeiros meses e ${c.preco} depois,` : `${c.preco} por mês`} no cartão, com renovação automática. Cancele quando quiser: não renova, e você usa até o fim do ${anual ? 'ano' : 'mês'} pago. Nos primeiros 7 dias, dá para desistir e receber tudo de volta.`, ok: 'Ir para o pagamento' }))) return;
    }
    setIndo(plano ?? 'gerenciar');
    try { const url = await paginaDePagamento(acao, plano, ciclo, visto); afterSheetClose(() => { window.location.href = url; }); } catch (e: any) { toast(e.message, undefined, 'error'); setIndo(undefined); }
  };
  // Veio da página de contratação do site: mostra o plano escolhido e, com a venda aberta, já pede a confirmação.
  const ver = params.get('ver'), aberto = useRef(false);
  const cicloPedido = params.get('ciclo');
  useEffect(() => { if (cicloPedido === 'anual' || cicloPedido === 'mensal') setCiclo(cicloPedido); }, [cicloPedido]);
  useEffect(() => {
    if (!ver || (cicloPedido && cicloPedido !== ciclo) || !r.plano || aberto.current) return;
    document.querySelector(`[data-testid="pl-${CSS.escape(ver)}"]`)?.scrollIntoView({ block: 'center' });
    if (!r.venda || r.paga || DE_FORA[r.plano] || !CATALOGO.some((c) => c.id === ver && c.id !== 'gratis')) return;
    aberto.current = true; setParams({}, { replace: true });
    void abrir('assinar', ver as PlanoPago);
  }, [ver, ciclo, cicloPedido, r.plano, r.venda, r.paga]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cancelada, setCancelada] = useState<string>();
  const [porEmail, setPorEmail] = useState(false);
  const cancelar = async () => {
    if (!(await ask({ title: 'Cancelar a assinatura?', text: 'Nos primeiros 7 dias, ela termina agora e você recebe o valor de volta: na primeira assinatura o reembolso é pedido na hora, nas seguintes ele é feito em até 5 dias. Depois disso, não renova, e o plano continua até o fim do mês ou do ano já pago. Seus registros ficam guardados.', ok: 'Cancelar assinatura', voltar: 'Manter' }))) return;
    setIndo('cancelar');
    try {
      const { reembolso, pendente, ate } = await cancelarAssinatura();
      setPorEmail(!!pendente);
      setCancelada(pendente ? `Assinatura cancelada e pedido de reembolso de ${reais(pendente)} registrado. Envie também o e-mail abaixo: a resposta sai em até 5 dias.`
        : reembolso ? `Assinatura cancelada. O reembolso de ${reais(reembolso)} foi pedido e volta para o mesmo cartão. A data na fatura depende do banco.`
        : ate ? `Assinatura cancelada. Não haverá nova cobrança, e o plano continua até ${new Date(ate).toLocaleDateString('pt-BR')}.`
          : 'Assinatura cancelada. Não haverá nova cobrança.');
    } catch (e: any) { toast(e.message, undefined, 'error'); }
    setIndo(undefined);
  };
  if (!r.plano) return (
    <div className="screen no-nav" data-testid="planos-screen"><PageHead title="Planos" withDate={false} /><p>Entre com Google, em Ajustes, para ver o seu plano.</p></div>
  );
  const fora = DE_FORA[r.plano];
  return (
    <div className="screen no-nav" data-testid="planos-screen" data-plano={r.plano}>
      <PageHead title="Planos" withDate={false} />
      {voltou && <p className="notice" role="status" data-testid="plano-voltou">{r.paga ? 'Assinatura confirmada. Seu plano já está valendo.' : 'Confirmando o pagamento. Leva alguns segundos.'}</p>}
      {cancelada && <p className="notice" role="status" data-testid="plano-cancelado">{cancelada}</p>}
      {porEmail && <a className="btn btn-ink btn-block" href="mailto:contato@rittuapp.com.br?subject=Reembolso%20do%20Rittu" data-testid="pedir-reembolso">Enviar pedido por e-mail</a>}
      <section className="block b-paper" data-testid="plano-atual"><small className="muted">Seu plano agora</small><b style={{ display: 'block', fontSize: '1.15em' }}>{nomeDoPlano(r.plano, r.conviteAte)}</b><p className="small" style={{ margin: '4px 0 0' }}>{resumoDoPlano(r.plano, r.conviteAte)}{r.plano === 'convite' && r.conviteAte ? ` Vale até ${data(r.conviteAte)}.` : ''}</p></section>
      {fora && <section className="block b-paper" data-testid="plano-fora"><b>{r.plano === 'convite' && r.conviteAte ? 'Seus 14 dias completos' : fora[0]}</b><p className="small" style={{ margin: '4px 0 0' }}>{fora[1]}{r.plano === 'convite' && r.conviteAte ? ` Valem até ${data(r.conviteAte)}. ${r.paga ? 'Depois, vale o plano que você assina.' : SEM_PERDER}` : ''}</p></section>}
      {ver && r.plano === 'convite' && r.conviteAte && <p className="notice" role="status" data-testid="plano-espera">Você ainda está nos 14 dias completos. A assinatura abre quando eles terminarem, e o plano que você escolheu está logo abaixo.</p>}
      {r.desconto && <section className="block b-honey" data-testid="plano-desconto"><b>{DESCONTO.porcento}% de desconto por ter vindo com convite</b><p className="small" style={{ margin: '4px 0 0' }}>Vale na sua primeira assinatura, em qualquer plano pago: nos {DESCONTO.meses} primeiros meses, no mensal, ou no primeiro ano inteiro, no anual{descontoAnual() ? `, somado aos ${descontoAnual()}% de lá` : ''}.</p></section>}
      <UsoDaIA />
      {r.plano === 'gratis' && <><h2 className="set-group">Suas áreas</h2><AreasDoGratis /></>}
      <h2 className="set-group">{r.plano === 'convite' && r.conviteAte ? 'Para depois dos 14 dias' : fora ? 'Os planos' : 'Escolha o seu'}</h2>
      <div className="chips" role="group" aria-label="Como pagar" style={{ marginBottom: 12 }}>
        <Chip on={!anual} onClick={() => setCiclo('mensal')} testId="ciclo-mensal">Mensal</Chip>
        <Chip on={anual} onClick={() => setCiclo('anual')} testId="ciclo-anual">Anual{descontoAnual() ? ` (desc. ${descontoAnual()}%)` : ''}</Chip>
      </div>
      <div className="pl-lista">
        {CATALOGO.map((c) => {
          const meu = r.plano === c.id;
          return (
            <section key={c.id} className={`pl ${meu ? 'meu' : ''}`} data-testid={`pl-${c.id}`} aria-label={`Plano ${c.nome}`}>
              <div className="pl-topo"><h3>{c.nome}</h3><span className="pl-preco"><b>{anual && c.id !== 'gratis' ? precoAnual(c.preco).mes : c.preco}</b>{c.id !== 'gratis' && <small>por mês</small>}</span></div>
              {anual && c.id !== 'gratis' && <p className="small" data-testid="preco-ano" style={{ margin: '2px 0 6px' }}><b>{precoAnual(c.preco).ano}</b> por ano, cobrados de uma vez.{descontoAnual() ? ` Só até o Carnaval, 9 de fevereiro: ${economiaAnual(c.preco)} a menos em 12 meses.` : ''}</p>}
              {r.desconto && c.id !== 'gratis' && <p className="small" data-testid="preco-convite" style={{ margin: '2px 0 6px' }}>Com o convite, <b>{anual ? anualComConvite(c.preco) : comDesconto(c.preco)}</b> {anual ? 'no primeiro ano' : `por mês nos ${DESCONTO.meses} primeiros meses`}.</p>}
              <p className="pl-acesso">{c.id === 'gratis' ? 'Sem pagar, você acessa:' : 'Com esse valor, você acessa:'}</p>
              <ul>{c.tem.map((t) => <li key={t}><Check size={15} strokeWidth={3} aria-hidden /><span>{t}</span></li>)}</ul>
              {c.nota && <p className="pl-nota small muted">{c.nota}</p>}
              {meu ? <span className="pl-meu">Seu plano</span>
                : !fora && c.id !== 'gratis' && r.venda ? <button className="btn btn-ink btn-block" disabled={!!indo} onClick={() => void abrir(r.paga ? 'gerenciar' : 'assinar', c.id as PlanoPago)} data-testid={`assinar-${c.id}`}>{indo === c.id ? 'Abrindo…' : r.paga ? 'Mudar para este' : `Assinar o ${c.nome}`}</button>
                : c.id === 'gratis' && r.paga ? <button className="btn btn-soft btn-block" disabled={!!indo} onClick={() => void cancelar()} data-testid="voltar-gratis">Voltar para o Começo</button> : null}
            </section>
          );
        })}
      </div>
      {r.gerencia && !r.paga && <p className="small" data-testid="plano-parado">Sua assinatura está parada. Se o cartão foi recusado, atualize abaixo.</p>}
      {r.gerencia && <button className="btn btn-soft btn-block" disabled={!!indo} onClick={() => void abrir('gerenciar')} data-testid="gerenciar">{indo === 'gerenciar' ? 'Abrindo…' : 'Cartão, recibos e troca de plano'}</button>}
      {r.gerencia && <button className="btn btn-soft btn-block" style={{ marginTop: 8 }} disabled={!!indo} onClick={() => void cancelar()} data-testid="cancelar-assinatura">{indo === 'cancelar' ? 'Cancelando…' : 'Cancelar assinatura'}</button>}
      {!fora && !r.venda && <p className="small muted" data-testid="sem-venda">A assinatura ainda não está à venda. Quando abrir, o botão aparece aqui.</p>}
      {!fora && <p className="small muted">As quantidades são por mês e renovam no dia 1º. Para ter mais, mude de plano.</p>}
      {!fora && <p className="small muted">Pagamento no cartão, pela Stripe. O Rittu não vê nem guarda os dados do cartão. Nos primeiros 7 dias, o cancelamento encerra na hora e o valor volta. Depois, a assinatura só deixa de renovar, e o plano continua até o fim do mês ou do ano pago. Nos dois casos, nenhum registro se perde.</p>}
      <p className="small"><a className="lk" href="faq.html" target="_blank" rel="noopener noreferrer" data-testid="planos-faq">Dúvidas, cancelamento e reembolso</a></p>
      {confirmEl}
    </div>
  );
}
