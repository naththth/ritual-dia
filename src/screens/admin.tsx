// Admin: um segundo aplicativo, só para a conta que administra. Carregado à parte: ninguém mais baixa estas telas ao abrir o app.
// Mostra cadastro, plano, características e telas abertas. Conversas, registros e o que a IA sabe de cada pessoa não chegam aqui (supabase/sql/admin.sql).
import { Acao } from '../ui/acao';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, ArrowLeft, ArrowUpRight, Check, ChevronRight, CreditCard, Ellipsis, Gift, HeartPulse, LayoutDashboard, Mail, RefreshCw, Search, Send, TriangleAlert, UserPlus, Users } from 'lucide-react';
import '../styles/admin.css';
import { antesDeSair, AREA_NOME, areasPorGente, comparar, contar, diasAte, diasAtivos, diasDesde, faixaDeIdade, MINIMO, motivos, nomeDoSexo, ondeParou, porDia, receitaMensal, risco, saida, sinais, situacao, SITUACAO, textoDoMarco, type EmailFila, type Modelo, type Painel, type Pessoa, type Situacao } from '../domain/admin';
import { nomeDoPlano, reais } from '../domain/planos';
import { addDays, shortLabel } from '../lib/dates';
import { toast } from '../state/store';
import { criarNovidade, enviarEmails, gerarRelatorios, guardarModelo, lerPainel, lerRelatorios, mudarEmail, previaRelatorio, receberNovidades, relerStripe, testarEmail, type Ligacoes, type ResumoRelatorios } from '../sync/admin';
import { enviarCupom, lerResgates, type Resgate } from '../sync/jogo';
import { PRODUTOS } from '../domain/jogo';
import { Chip, Seg, Switch, useConfirm } from '../ui/ui';
import { Wordmark } from '../ui/Brand';
import { useLargo } from '../ui/largura';
import { Convites } from './convites-ui';
import { carta } from '../../supabase/functions/ritual-admin/carta';
import { assuntoDe, dadosDeExemplo, emailHtml } from '../domain/relatorio';

const dia = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).replace('.', '') : 'Sem data');
const quando = (iso: string | null | undefined, agora: string) => { const d = diasDesde(iso, agora); return d === undefined ? 'Nunca abriu' : d <= 0 ? 'Hoje' : d === 1 ? 'Ontem' : `Há ${d} dias`; };
const numero = (n: number, casas = 0) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;
const erro = (e: any) => toast(e?.message ?? 'Não consegui agora. Tente de novo.', undefined, 'error');

interface Ctx { p: Painel; lig?: Ligacoes; ler: () => Promise<void>; lendo: boolean }

const MENU = [
  { to: '/admin', nome: 'Início', icon: LayoutDashboard }, { to: '/admin/pessoas', nome: 'Pessoas', icon: Users }, { to: '/admin/comportamento', nome: 'Uso', icon: Activity }, { to: '/admin/emails', nome: 'E-mails', icon: Mail },
  { to: '/admin/assinaturas', nome: 'Assinaturas', icon: CreditCard }, { to: '/admin/convites', nome: 'Convites', icon: UserPlus }, { to: '/admin/cupons', nome: 'Cupons da Loja', icon: Gift }, { to: '/admin/sistema', nome: 'Sistema', icon: HeartPulse }
];

export default function Admin() {
  const largo = useLargo();
  const nav = useNavigate();
  const avulsa = ['/admin/convites', '/admin/cupons'].includes(useLocation().pathname);
  const [p, setP] = useState<Painel>();
  const [lig, setLig] = useState<Ligacoes>();
  const [falha, setFalha] = useState('');
  const [lendo, setLendo] = useState(false);
  const ler = useCallback(async () => {
    setLendo(true);
    try { setP(await lerPainel()); setFalha(''); } catch (e: any) { setFalha(e.message); } finally { setLendo(false); }
  }, []);
  // Abre com o que o banco já sabe; a Stripe é relida por trás e, quando chega, o painel se refaz.
  const tudo = useCallback(async () => { await ler(); try { setLig(await relerStripe()); await ler(); } catch (e) { console.error(e); setLig({ correio: false, ligada: true, falhou: true }); } }, [ler]);
  useEffect(() => { void tudo(); }, [tudo]);
  const ctx: Ctx | undefined = p && { p, lig, ler, lendo };
  const pend = p?.emails.filter((e) => e.estado === 'pendente' || e.estado === 'falhou').length ?? 0;
  const item = (m: typeof MENU[number], cls: string) => (
    <NavLink key={m.to} to={m.to} end={m.to === '/admin'} className={({ isActive }) => `${cls} ${isActive ? 'on' : ''}`} data-testid={`adm-${m.to.split('/')[2] ?? 'inicio'}`}>
      <m.icon size={cls === 'bn-tab' ? 22 : 20} aria-hidden /><span>{m.nome}</span>{m.nome === 'E-mails' && pend > 0 && <i className="adm-num" aria-label={`${pend} para enviar`}>{pend}</i>}
    </NavLink>
  );
  return (
    <div className={`app adm ${largo ? 'largo' : ''}`} data-area="geral" data-testid="admin">
      {largo && <nav className="lateral" aria-label="Menu do admin">
        <div className="adm-marca"><Wordmark className="dr-brand" /><b>Admin</b></div>
        {MENU.map((m) => item(m, 'dr-item'))}
        <button className="dr-item adm-sair" onClick={() => nav('/')} data-testid="adm-voltar"><ArrowLeft size={20} aria-hidden /><span>Voltar ao meu app</span></button>
      </nav>}
      <main className="screen adm-tela">
        {!largo && <div className="adm-topo"><button className="link small" onClick={() => nav('/')} data-testid="adm-voltar"><ArrowLeft size={17} aria-hidden /> Meu app</button><b className="small">Admin</b></div>}
        {falha && !avulsa && <p className="notice" role="alert">{falha} <Acao className="link" onClick={() => tudo()}>Tentar de novo</Acao></p>}
        {!ctx && !falha && !avulsa && <p className="muted" role="status">Abrindo o admin…</p>}
        {/* Convites e cupons têm leitura própria: funcionam mesmo se o painel não abrir. */}
        {avulsa && <Routes>
          <Route path="/admin/convites" element={<><Titulo t="Convites" /><section className="block b-paper"><Convites /></section></>} />
          <Route path="/admin/cupons" element={<Cupons ler={ler} />} />
        </Routes>}
        {ctx && !avulsa && <Routes>
          <Route path="/admin" element={<Inicio {...ctx} tudo={tudo} />} />
          <Route path="/admin/pessoas" element={<Pessoas {...ctx} />} />
          <Route path="/admin/pessoas/:id" element={<Ficha {...ctx} />} />
          <Route path="/admin/assinaturas" element={<Assinaturas {...ctx} />} />
          <Route path="/admin/comportamento" element={<Comportamento {...ctx} />} />
          <Route path="/admin/emails" element={<Emails {...ctx} />} />
          <Route path="/admin/sistema" element={<Sistema {...ctx} />} />
          <Route path="/admin/mais" element={<Mais {...ctx} />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>}
      </main>
      {!largo && <nav className="bottombar" aria-label="Menu do admin">{MENU.slice(0, 4).map((m) => item(m, 'bn-tab'))}<NavLink to="/admin/mais" className={({ isActive }) => `bn-tab ${isActive ? 'on' : ''}`} data-testid="adm-mais"><Ellipsis size={22} aria-hidden /><span>Mais</span></NavLink></nav>}
    </div>
  );
}

/* ---------- Peças ---------- */
function Titulo({ t, sub, children }: { t: string; sub?: ReactNode; children?: ReactNode }) {
  return <header className="adm-tit"><div><h1 className="page-big">{t}</h1>{sub && <p className="small muted">{sub}</p>}</div>{children}</header>;
}
function Num({ n, k, nota, to }: { n: ReactNode; k: string; nota?: string; to?: string }) {
  const dentro = <><span className="adm-k">{k}</span><b className="adm-n">{n}</b>{nota && <span className="small muted">{nota}</span>}</>;
  return to ? <NavLink className="adm-card" to={to}>{dentro}</NavLink> : <div className="adm-card">{dentro}</div>;
}
/** Barras deitadas de uma cor só, com o valor ao lado: o número é lido, a barra só ajuda a comparar. */
function Barras({ v, de, vazio, sufixo }: { v: [string, number][]; de?: number; vazio: string; sufixo?: (n: number) => string }) {
  if (!v.length) return <p className="small muted">{vazio}</p>;
  const max = de ?? Math.max(...v.map(([, n]) => n));
  return <ul className="adm-barras">{v.map(([nome, n]) => <li key={nome}><span>{nome}</span><b>{sufixo ? sufixo(n) : numero(n)}</b><i aria-hidden><u style={{ width: `${max ? Math.max(2, (n / max) * 100) : 0}%` }} /></i></li>)}</ul>;
}
function Colunas({ v }: { v: [string, number][] }) {
  const [sel, setSel] = useState<number>();
  const max = Math.max(1, ...v.map(([, n]) => n)), s = sel === undefined ? undefined : v[sel];
  return <figure className="adm-col">
    <figcaption className="small" aria-live="polite">{s ? `${shortLabel(s[0])}: ${plural(s[1], 'pessoa', 'pessoas')}` : `Maior dia: ${plural(Math.max(...v.map(([, n]) => n)), 'pessoa', 'pessoas')}`}</figcaption>
    <div role="group" aria-label="Pessoas por dia" onMouseLeave={() => setSel(undefined)}>{v.map(([d, n], i) => <button key={d} className={sel === i ? 'on' : ''} aria-label={`${shortLabel(d)}: ${plural(n, 'pessoa', 'pessoas')}`} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)}><u style={{ height: `${(n / max) * 100}%` }} /></button>)}</div>
    <div className="adm-eixo small muted" aria-hidden><span>{shortLabel(v[0][0])}</span><span>{shortLabel(v[v.length - 1][0])}</span></div>
  </figure>;
}
const TOM: Record<Situacao, string> = { entrada: 'n', teste: 'a', gratis: 'n', pagante: 'v', atraso: 'r', cancelando: 'r', saiu: 'n' };
const Selo = ({ s }: { s: Situacao }) => <span className={`adm-selo t-${TOM[s]}`}>{(s === 'atraso' || s === 'cancelando') && <TriangleAlert size={13} aria-hidden />}{SITUACAO[s]}</span>;
const SemMedicao = () => <section className="block b-paper" data-testid="sem-medicao"><b>A medição ainda não começou</b><p className="small" style={{ margin: '4px 0 0' }}>Sexo, idade, áreas usadas e o caminho até o cancelamento aparecem aqui depois que a política de privacidade contar que o app usa essas informações para entender o uso.</p></section>;
const nomeDe = (p: Pessoa) => p.nome || p.email;

/* ---------- Início ---------- */
function Inicio({ p, lig, lendo, tudo }: Ctx & { tudo: () => Promise<void> }) {
  const conta = (s: Situacao) => p.pessoas.filter((x) => situacao(x) === s).length;
  const semana = p.pessoas.filter((x) => (diasDesde(x.visto, p.agora) ?? 99) < 7).length;
  const pend = p.emails.filter((e) => e.estado === 'pendente').length, falhou = p.emails.filter((e) => e.estado === 'falhou').length;
  const emRisco = p.pessoas.filter((x) => risco(x, p) === 'alto');
  const fazer: [string, string, string][] = [];
  if (conta('atraso')) fazer.push([plural(conta('atraso'), 'pagamento pendente', 'pagamentos pendentes'), 'O cartão foi recusado', '/admin/assinaturas']);
  if (falhou) fazer.push([plural(falhou, 'e-mail falhou', 'e-mails falharam'), 'Veja o motivo antes de repetir', '/admin/emails']);
  if (pend) fazer.push([plural(pend, 'e-mail espera você', 'e-mails esperam você'), 'Só sai com o seu toque', '/admin/emails']);
  if (p.fila) fazer.push([plural(p.fila, 'pedido de convite', 'pedidos de convite'), 'Vieram pelo site', '/admin/convites']);
  if (p.cupons) fazer.push([plural(p.cupons, 'cupom para enviar', 'cupons para enviar'), 'Trocas feitas na Loja', '/admin/cupons']);
  if (!p.saude.ok) fazer.push(['Algo no sistema pede atenção', 'Veja o que parou', '/admin/sistema']);
  return <div data-testid="adm-tela-inicio">
    <Titulo t="Visão geral" sub={`Atualizado às ${new Date(p.agora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}><Acao className="btn btn-soft btn-sm" disabled={lendo} onClick={() => tudo()}><RefreshCw size={16} aria-hidden />Atualizar</Acao></Titulo>
    <div className="adm-grade">
      <Num n={numero(p.pessoas.length)} k="Contas" nota="Sem contar a sua" to="/admin/pessoas" />
      <Num n={numero(semana)} k="Ativas em 7 dias" nota="Abriram o app" to="/admin/pessoas" />
      <Num n={numero(conta('teste'))} k="Em teste" nota="14 dias completos" to="/admin/pessoas" />
      <Num n={numero(conta('pagante') + conta('cancelando') + conta('atraso'))} k="Assinantes" nota={p.venda ? 'Venda aberta' : 'Venda ainda fechada'} to="/admin/assinaturas" />
      <Num n={reais(receitaMensal(p.pessoas))} k="Receita por mês" nota={lig?.teste ? 'Valores de teste da Stripe' : 'Preço de tabela'} to="/admin/assinaturas" />
      <Num n={numero(conta('cancelando') + conta('saiu'))} k="Cancelaram" nota="Desde o começo" to="/admin/comportamento" />
    </div>
    <div className="adm-duas">
      <section className="block b-paper"><h2>Pede ação</h2>{fazer.length ? <ul className="adm-lista">{fazer.map(([t, s, to]) => <li key={t}><NavLink to={to}><span><b>{t}</b><small>{s}</small></span><ChevronRight size={18} aria-hidden /></NavLink></li>)}</ul> : <p className="small muted">Nada pendente agora.</p>}</section>
      <section className="block b-paper"><h2>Podem sair</h2>{emRisco.length ? <ul className="adm-lista">{emRisco.slice(0, 6).map((x) => <li key={x.id}><NavLink to={`/admin/pessoas/${x.id}`}><span><b>{nomeDe(x)}</b><small>{sinais(x, p)[0]?.texto}</small></span><ChevronRight size={18} aria-hidden /></NavLink></li>)}</ul> : <p className="small muted">Ninguém com sinal forte de saída.</p>}</section>
    </div>
    {p.medicao && p.pessoas.length > 0 && <section className="block b-paper"><h2>Pessoas por dia</h2><p className="small muted">Últimos 28 dias</p><Colunas v={porDia(p.pessoas, p.hoje)} /></section>}
  </div>;
}

/* ---------- Pessoas ---------- */
type Filtro = 'todas' | 'risco' | Situacao;
function Pessoas({ p }: Ctx) {
  const [busca, setBusca] = useState(''), [f, setF] = useState<Filtro>('todas');
  const q = busca.trim().toLowerCase();
  const lista = p.pessoas.filter((x) => (f === 'todas' || (f === 'risco' ? !!risco(x, p) : situacao(x) === f)) && (!q || `${x.nome ?? ''} ${x.email}`.toLowerCase().includes(q)));
  const opcoes: [Filtro, string][] = [['todas', 'Todas'], ['risco', 'Podem sair'], ...(Object.keys(SITUACAO) as Situacao[]).filter((s) => p.pessoas.some((x) => situacao(x) === s)).map((s): [Filtro, string] => [s, SITUACAO[s]])];
  return <div data-testid="adm-tela-pessoas">
    <Titulo t="Pessoas" sub={`${numero(lista.length)} de ${plural(p.pessoas.length, 'conta', 'contas')}`} />
    <label className="adm-busca"><Search size={18} aria-hidden /><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou e-mail" aria-label="Buscar por nome ou e-mail" data-testid="adm-busca" /></label>
    <div className="chips" role="group" aria-label="Situação">{opcoes.map(([k, n]) => <Chip key={k} on={f === k} onClick={() => setF(k)}>{n}</Chip>)}</div>
    {!lista.length && <p className="muted">{p.pessoas.length ? 'Ninguém com esse filtro.' : 'Quando a primeira pessoa criar a conta, ela aparece aqui.'}</p>}
    <ul className="adm-pessoas">{lista.map((x) => { const s = sinais(x, p); return (
      <li key={x.id}><NavLink to={`/admin/pessoas/${x.id}`} data-testid="adm-pessoa">
        <span className="adm-quem"><b>{nomeDe(x)}</b>{x.nome && <small>{x.email}</small>}</span>
        <span className="adm-p-selo"><Selo s={situacao(x)} /></span>
        <span className="adm-p-dado"><small>Plano</small>{nomeDoPlano(x.plano)}</span>
        <span className="adm-p-dado"><small>Último acesso</small>{quando(x.visto, p.agora)}</span>
        {s.length > 0 && <span className="adm-p-sinal small">{s[0].texto}{s.length > 1 ? ` e mais ${s.length - 1}` : ''}</span>}
      </NavLink></li>); })}</ul>
  </div>;
}

function Dados({ v }: { v: [string, ReactNode][] }) { return <dl className="adm-dados">{v.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>; }
const NOME_EMAIL = (p: Painel, t: string) => p.modelos.find((m) => m.tipo === t)?.nome ?? t;
const ESTADO: Record<EmailFila['estado'], string> = { pendente: 'Na fila', enviando: 'Enviando', enviado: 'Enviado', falhou: 'Falhou', dispensado: 'Dispensado' };

function Ficha({ p, ler }: Ctx) {
  const { id } = useParams();
  const x = p.pessoas.find((q) => q.id === id);
  if (!x) return <><Titulo t="Pessoa" /><p>Esta conta não existe mais.</p><NavLink className="btn btn-soft" to="/admin/pessoas">Ver todas</NavLink></>;
  const s = sinais(x, p), a = x.assinatura, sit = situacao(x);
  return <div data-testid="adm-tela-ficha">
    <NavLink className="link small adm-volta" to="/admin/pessoas"><ArrowLeft size={16} aria-hidden /> Pessoas</NavLink>
    <Titulo t={nomeDe(x)} sub={x.email}><Selo s={sit} /></Titulo>
    {s.length > 0 && <section className="block b-honey"><h2>Sinais de saída</h2><ul className="adm-sinais">{s.map((k) => <li key={k.texto}>{k.texto}</li>)}</ul></section>}
    <div className="adm-duas">
      <section className="block b-paper"><h2>Cadastro</h2><Dados v={[
        ['Conta criada', dia(x.criada)], ['Último acesso', quando(x.visto, p.agora)], ['Entrada', x.entrou ? 'Concluída' : 'Não concluída'], ['Avisos no celular', x.avisos ? 'Ligados' : 'Desligados'], ['IA', x.semIA ? 'Desligada pela pessoa' : x.ia_teto === 0 ? 'Fora do plano' : 'Ligada'], ['Usos de IA no mês', `${numero(x.ia_mes)}${x.ia_teto ? ` de ${numero(x.ia_teto)}` : ''}`],
        ...(p.medicao ? [['Sexo', x.sexo === 'F' ? 'Feminino' : x.sexo === 'M' ? 'Masculino' : 'Não informou'], ['Idade', faixaDeIdade(x.nascimento, p.hoje)], ['Estado', x.uf || 'Não informou']] as [string, string][] : [])]} />
        <Switch on={x.novidades} label="Pode receber novidades" hint="Desligue se a pessoa pedir para sair. Avisos da conta continuam." onChange={(v) => void receberNovidades(x.id, v).then(ler).catch(erro)} />
      </section>
      <section className="block b-paper"><h2>Plano</h2><Dados v={[
        ['Plano atual', nomeDoPlano(x.plano)], ...(x.convite_ate ? [['Teste completo', `${(diasAte(x.convite_ate, p.agora) ?? 0) > 0 ? 'Até' : 'Terminou em'} ${dia(x.convite_ate)}`]] as [string, string][] : []),
        ...(a ? [['Assinatura', `${nomeDoPlano(a.plano ?? undefined)}, ${a.ciclo}`], ['Valor', reais(a.centavos)], ['Assinou em', dia(a.criada_em)], [a.cancela_no_fim ? 'Vale até' : a.status === 'canceled' ? 'Encerrou em' : 'Renova em', dia(a.status === 'canceled' ? a.encerrada_em : a.renova_em)], ...(a.cancelada_em ? [['Cancelou em', dia(a.cancelada_em)]] : []), ...(sit === 'atraso' ? [['Em aberto', reais(a.fatura_centavos ?? 0)], ['Nova tentativa', a.proxima_tentativa ? dia(a.proxima_tentativa) : 'Nenhuma marcada']] : [])] as [string, string][] : [['Assinatura', 'Nunca assinou']] as [string, string][])]} />
        {x.cliente && <a className="btn btn-soft btn-sm" target="_blank" rel="noopener" href={`https://dashboard.stripe.com/${a?.teste ? 'test/' : ''}customers/${encodeURIComponent(x.cliente)}`}>Abrir na Stripe <ArrowUpRight size={16} aria-hidden /></a>}
      </section>
      {p.medicao && <section className="block b-paper"><h2>O que mais usa</h2><p className="small muted">Dias com cada área aberta, em 28 dias. {plural(diasAtivos(x, addDays(p.hoje, -27), p.hoje), 'dia', 'dias')} com o app aberto.</p><Barras v={porArea(x, addDays(p.hoje, -27))} de={28} vazio="Ainda sem uso medido." /></section>}
      {p.medicao && <section className="block b-paper"><h2>Caminho no app</h2>{x.marcos?.length ? <ol className="adm-linha">{x.marcos.slice(0, 15).map((m, i) => <li key={i}><span>{textoDoMarco(m)}</span><small>{dia(m.em)}</small></li>)}</ol> : <p className="small muted">Nenhum passo registrado.</p>}</section>}
      <section className="block b-paper"><h2>E-mails</h2>{x.emails.length ? <ol className="adm-linha">{x.emails.map((e, i) => <li key={i}><span>{NOME_EMAIL(p, e.tipo)}</span><small>{ESTADO[e.estado as EmailFila['estado']]}, {dia(e.em)}</small></li>)}</ol> : <p className="small muted">Nenhum e-mail enviado.</p>}</section>
    </div>
  </div>;
}
function porArea(x: Pessoa, de: string): [string, number][] {
  const m = new Map<string, Set<string>>();
  for (const [d, a] of x.uso ?? []) if (d >= de && !['ajustes', 'perfil', 'outras', 'integracoes'].includes(a)) m.set(a, (m.get(a) ?? new Set()).add(d));
  return [...m].map(([a, s]): [string, number] => [AREA_NOME[a] ?? a, s.size]).sort((a, b) => b[1] - a[1]);
}

/* ---------- Assinaturas ---------- */
function Assinaturas({ p, lig }: Ctx) {
  const com = p.pessoas.filter((x) => x.assinatura), ordem: Situacao[] = ['atraso', 'cancelando', 'pagante', 'saiu'];
  const n = (s: Situacao) => com.filter((x) => situacao(x) === s).length;
  return <div data-testid="adm-tela-assinaturas">
    <Titulo t="Assinaturas" sub={lig?.falhou ? 'A Stripe não respondeu agora. Os dados são da última leitura.' : lig?.teste ? 'A Stripe está em modo de teste: nenhum valor é real.' : lig && !lig.ligada ? 'A Stripe ainda não está ligada.' : 'Lidas da Stripe'}><a className="btn btn-soft btn-sm" target="_blank" rel="noopener" href={`https://dashboard.stripe.com/${lig?.teste ? 'test/' : ''}subscriptions`}>Stripe <ArrowUpRight size={16} aria-hidden /></a></Titulo>
    <div className="adm-grade"><Num n={reais(receitaMensal(p.pessoas))} k="Receita por mês" nota="Preço de tabela, sem descontos" /><Num n={numero(n('pagante'))} k="Em dia" /><Num n={numero(n('atraso'))} k="Pagamento pendente" /><Num n={numero(n('cancelando'))} k="Cancelaram, ainda ativas" /></div>
    {!com.length && <p className="muted">Nenhuma assinatura ainda. {p.venda ? '' : 'A venda está fechada.'}</p>}
    {ordem.map((s) => { const l = com.filter((x) => situacao(x) === s); return l.length ? <section key={s} className="block b-paper"><h2>{SITUACAO[s]}</h2><ul className="adm-lista">{l.map((x) => { const a = x.assinatura!; return <li key={x.id}><NavLink to={`/admin/pessoas/${x.id}`}><span><b>{nomeDe(x)}</b><small>{nomeDoPlano(a.plano ?? undefined)}, {reais(a.centavos)} {a.ciclo === 'anual' ? 'por ano' : 'por mês'}. {s === 'atraso' ? `${plural(a.tentativas ?? 0, 'tentativa', 'tentativas')} de cobrança` : s === 'cancelando' ? `Vale até ${dia(a.renova_em)}` : s === 'saiu' ? `Encerrou em ${dia(a.encerrada_em)}` : `Renova em ${dia(a.renova_em)}`}</small></span><ChevronRight size={18} aria-hidden /></NavLink></li>; })}</ul></section> : null; })}
    {com.length > 0 && <section className="block b-paper"><h2>Por plano</h2><Barras v={contar(com.filter((x) => situacao(x) !== 'saiu'), (x) => nomeDoPlano(x.assinatura!.plano ?? undefined))} vazio="Nenhuma assinatura ativa." /></section>}
  </div>;
}

/* ---------- Uso e cancelamento ---------- */
function Comportamento({ p }: Ctx) {
  const [aba, setAba] = useState<'quem' | 'areas' | 'saida'>('saida');
  const [grupo, setGrupo] = useState('Todas');
  const c = useMemo(() => comparar(p.pessoas, p), [p]);
  const de = addDays(p.hoje, -27);
  const sairam = p.pessoas.filter((x) => saida(x, p.agora));
  const doGrupo = p.pessoas.filter((x) => grupo === 'Todas' || nomeDoSexo(x.sexo) === grupo || faixaDeIdade(x.nascimento, p.hoje) === grupo);
  const nomes = (v: [string, number][]): [string, number][] => v.map(([a, n]) => [AREA_NOME[a] ?? a, n]);
  const fmt = (n: number, f: string) => (f === 'porcento' ? `${numero(n)}%` : numero(n, 1));
  if (!p.medicao) return <div data-testid="adm-tela-uso"><Titulo t="Uso e cancelamento" /><SemMedicao /></div>;
  const grupos = ['Todas', ...contar(p.pessoas, (x) => nomeDoSexo(x.sexo)).map(([k]) => k), ...contar(p.pessoas, (x) => faixaDeIdade(x.nascimento, p.hoje)).map(([k]) => k)].filter((k, i, l) => k !== 'Não informou' && l.indexOf(k) === i);
  return <div data-testid="adm-tela-uso">
    <Titulo t="Uso e cancelamento" sub="Telas abertas, nunca o que está dentro delas" />
    <Seg label="Ver" value={aba} onChange={setAba} options={[{ id: 'saida', label: 'Por que saem' }, { id: 'areas', label: 'O que usam' }, { id: 'quem', label: 'Quem são' }]} />
    {aba === 'saida' && <>
      <div className="adm-grade"><Num n={numero(sairam.filter((x) => x.assinatura).length)} k="Cancelaram o plano" /><Num n={numero(sairam.filter((x) => !x.assinatura).length)} k="Não assinaram após o teste" /></div>
      <section className="block b-paper"><h2>Quem saiu e quem ficou</h2>{c.saiu < MINIMO || c.ficou < MINIMO ? <p className="small muted" data-testid="poucos">A comparação aparece com pelo menos {MINIMO} pessoas em cada grupo. Hoje são {c.saiu} que saíram e {c.ficou} que assinam, com a primeira semana medida.</p> : <div className="adm-tab"><table><thead><tr><th>Em média</th><th>Saíram ({c.saiu})</th><th>Assinam ({c.ficou})</th></tr></thead><tbody>{c.linhas.map((l) => <tr key={l.nome}><th>{l.nome}</th><td>{fmt(l.saiu, l.formato)}</td><td>{fmt(l.ficou, l.formato)}</td></tr>)}</tbody></table></div>}</section>
      <div className="adm-duas">
        <section className="block b-paper"><h2>Motivo que contaram</h2><Barras v={motivos(p.pessoas)} vazio="Ninguém respondeu ainda. A pergunta aparece ao cancelar e é opcional." /></section>
        <section className="block b-paper"><h2>Na semana antes de sair</h2><p className="small muted">Pessoas que abriram cada área</p><Barras v={nomes(antesDeSair(p.pessoas, p.agora))} vazio="Ainda sem saídas medidas." /></section>
        <section className="block b-paper"><h2>Onde a entrada para</h2><p className="small muted">Última etapa de quem não concluiu</p><Barras v={ondeParou(p.pessoas)} vazio="Ninguém parou no meio da entrada." /></section>
        <section className="block b-paper"><h2>Quem saiu, por idade</h2><Barras v={contar(sairam, (x) => faixaDeIdade(x.nascimento, p.hoje))} vazio="Ainda sem saídas." /></section>
        <section className="block b-paper"><h2>Quem saiu, por sexo</h2><Barras v={contar(sairam, (x) => nomeDoSexo(x.sexo))} vazio="Ainda sem saídas." /></section>
      </div>
    </>}
    {aba === 'areas' && <>
      <div className="chips" role="group" aria-label="Grupo">{grupos.map((g) => <Chip key={g} on={grupo === g} onClick={() => setGrupo(g)}>{g}</Chip>)}</div>
      <section className="block b-paper"><h2>Áreas por pessoas</h2><p className="small muted">Quantas de {plural(doGrupo.length, 'pessoa', 'pessoas')} abriram, em 28 dias. Cuidados, Mente, Ciclo e Peso aparecem juntos.</p><Barras v={nomes(areasPorGente(doGrupo, de, p.hoje))} de={doGrupo.length} vazio="Ainda sem uso medido." /></section>
    </>}
    {aba === 'quem' && <div className="adm-duas">
      <section className="block b-paper"><h2>Sexo</h2><Barras v={contar(p.pessoas, (x) => nomeDoSexo(x.sexo))} de={p.pessoas.length} vazio="Nenhuma conta ainda." /></section>
      <section className="block b-paper"><h2>Idade</h2><Barras v={contar(p.pessoas, (x) => faixaDeIdade(x.nascimento, p.hoje))} de={p.pessoas.length} vazio="Nenhuma conta ainda." /></section>
      <section className="block b-paper"><h2>Estado</h2><Barras v={contar(p.pessoas, (x) => x.uf || 'Não informou')} de={p.pessoas.length} vazio="Nenhuma conta ainda." /></section>
      <section className="block b-paper"><h2>Situação</h2><Barras v={contar(p.pessoas, (x) => SITUACAO[situacao(x)])} de={p.pessoas.length} vazio="Nenhuma conta ainda." /></section>
    </div>}
  </div>;
}

/* ---------- E-mails ---------- */
function Emails({ p, lig, ler }: Ctx) {
  const [aba, setAba] = useState<'fila' | 'textos' | 'feitos'>('fila');
  const [ocupado, setOcupado] = useState(false);
  const [confirmEl, ask] = useConfirm();
  const [rel, setRel] = useState<ResumoRelatorios>();
  useEffect(() => { lerRelatorios().then(setRel).catch(() => undefined); }, [p.emails.length]);
  const fila = p.emails.filter((e) => e.estado === 'pendente' || e.estado === 'falhou' || e.estado === 'enviando'), feitos = p.emails.filter((e) => e.estado === 'enviado' || e.estado === 'dispensado');
  const aprovado = (t: string) => !!p.modelos.find((m) => m.tipo === t)?.aprovado_em;
  // "Enviar todos" não leva os que falharam: cada falha pede um olhar.
  const prontos = fila.filter((e) => e.estado === 'pendente' && aprovado(e.tipo));
  const mandar = async (l: EmailFila[]) => {
    const n = Math.min(l.length, 20);
    if (!(await ask({ title: n === 1 ? 'Enviar este e-mail?' : `Enviar ${n} e-mails?`, text: n === 1 ? `Vai para ${l[0].para}, com o assunto "${l[0].assunto}".` : `Para: ${l.slice(0, n).map((e) => e.para).join(', ')}.`, ok: 'Enviar' }))) return;
    setOcupado(true);
    try { const r = await enviarEmails(l.slice(0, n).map((e) => e.id)); if (r.falhas.length) toast(r.falhas[0], undefined, 'error'); else toast(plural(r.enviados, 'e-mail enviado', 'e-mails enviados'), undefined, 'default', { important: true }); } catch (e) { erro(e); }
    await ler(); setOcupado(false);
  };
  return <div data-testid="adm-tela-emails">
    <Titulo t="E-mails" sub="O app monta a fila. Cada envio espera o seu toque." />
    {lig && !lig.falhou && !lig.correio && <section className="block b-honey" data-testid="sem-zoho"><b>Falta ligar o Zoho</b><p className="small" style={{ margin: '4px 0 0' }}>Crie uma senha de aplicativo no Zoho, para contato@rittuapp.com.br, e guarde no Supabase, em Edge Functions, Secrets, com o nome <code data-cod>ZOHO_SENHA</code>. Enquanto isso, dá para ler e aprovar os textos.</p></section>}
    <Seg label="Ver" value={aba} onChange={setAba} options={[{ id: 'fila', label: `Para enviar${fila.length ? ` (${fila.length})` : ''}` }, { id: 'textos', label: 'Textos' }, { id: 'feitos', label: 'Enviados' }]} />
    {aba === 'fila' && <>
      <ResumoDosRelatorios r={rel} ler={ler} depois={() => lerRelatorios().then(setRel).catch(() => undefined)} ask={ask} />
      {prontos.length > 1 && <Acao className="btn btn-ink btn-block" disabled={ocupado || !lig?.correio} onClick={() => mandar(prontos)} data-testid="adm-enviar-todos"><Send size={17} aria-hidden />{ocupado ? 'Enviando…' : `Enviar ${prontos.length > 20 ? 'os 20 primeiros' : `os ${prontos.length} prontos`}`}</Acao>}
      {!fila.length && <p className="muted">Nada na fila. Convites, boas-vindas, avisos do teste, de pagamento e de cancelamento aparecem aqui na hora certa.</p>}
      {fila.map((e) => <article key={e.id} className="block b-paper adm-email" data-testid="adm-email">
        <div className="adm-e-topo"><span className="adm-selo t-n">{NOME_EMAIL(p, e.tipo)}</span>{e.estado !== 'pendente' && <span className="adm-selo t-r"><TriangleAlert size={13} aria-hidden />{ESTADO[e.estado]}</span>}</div>
        <b>{e.assunto}</b><span className="small muted">Para {e.para}</span>
        {e.erro && <p className="small" role="alert">{e.erro}</p>}
        {e.tipo === 'relatorio_mensal' ? <PreviaDoRelatorio id={e.id} /> : e.corpo && <Previa tipo={e.tipo} assunto={e.assunto} corpo={e.corpo} rotulo="Ver o e-mail" />}
        <div className="row wrap" style={{ gap: 8 }}>
          {aprovado(e.tipo) ? <Acao className="btn btn-ink btn-sm" disabled={ocupado || !lig?.correio || e.estado === 'enviando'} onClick={() => mandar([e])} data-testid="adm-enviar"><Send size={15} aria-hidden />{e.estado === 'falhou' ? 'Enviar de novo' : 'Enviar'}</Acao> : <button className="btn btn-soft btn-sm" onClick={() => setAba('textos')} data-testid="adm-aprovar-antes">Aprovar o texto antes</button>}
          {e.corpo && <button className="btn btn-soft btn-sm" onClick={() => void navigator.clipboard.writeText(`${e.assunto}\n\n${e.corpo}`).then(() => toast('Texto copiado', undefined, 'default', { important: true }), () => toast('Não consegui copiar.', undefined, 'error'))}>Copiar</button>}
          <Acao className="link small" disabled={ocupado} onClick={() => mudarEmail(e.id, 'dispensado').then(ler).catch(erro)}>Não enviar</Acao>
        </div>
      </article>)}
    </>}
    {aba === 'textos' && <>
      <p className="small muted">Use <code data-cod>{'{nome}'}</code>, <code data-cod>{'{data}'}</code> e <code data-cod>{'{plano}'}</code> onde o dado da pessoa deve entrar. No relatório do mês, <code data-cod>{'{mes}'}</code> vira o nome do mês, e o texto é só a abertura: os números, a leitura e os planos vêm prontos. Mudar um texto derruba a aprovação anterior.</p>
      {p.modelos.map((m) => <Texto key={m.tipo} m={m} ler={ler} correio={!!lig?.correio} ask={ask} />)}
    </>}
    {aba === 'feitos' && (feitos.length ? <section className="block b-paper"><ol className="adm-linha">{feitos.map((e) => <li key={e.id}><span>{e.assunto}<small>{e.para}</small></span><small>{ESTADO[e.estado]}, {dia(e.mudou_em)}{e.estado === 'dispensado' && <> <Acao className="link" onClick={() => mudarEmail(e.id, 'pendente').then(ler).catch(erro)}>Voltar à fila</Acao></>}</small></li>)}</ol></section> : <p className="muted">Nenhum e-mail enviado ainda.</p>)}
    {confirmEl}
  </div>;
}
/** O relatório do mês com dados de exemplo, montado pelo mesmo arquivo que a função usa para enviar (o texto do editor entra como abertura). */
const htmlDoRelatorio = (assunto: string, corpo: string) => {
  const ex = dadosDeExemplo('Ana'), links = { app: '#', planos: '#', seumes: '#' };
  return emailHtml(ex, { assunto: assuntoDe(assunto, ex), abertura: corpo, links, sair: '#', contato: 'contato@rittuapp.com.br' });
};
const exemplo = (t: string) => t.replace(/\{nome\}/g, 'Ana').replace(/\{data\}/g, '31/01/2027').replace(/\{plano\}/g, 'Ritmo');
/** O e-mail como chega, montado pelo mesmo arquivo que a função usa para enviar. Sem script, e a altura acompanha o conteúdo. */
function Previa({ tipo, assunto, corpo, rotulo, html }: { tipo: string; assunto: string; corpo: string; rotulo: string; html?: string }) {
  const [aberta, setAberta] = useState(false), [alto, setAlto] = useState(600);
  const medir = (f: HTMLIFrameElement) => { const d = f.contentDocument; if (d?.body) setAlto(Math.ceil(d.body.scrollHeight)); };
  return <details className="adm-previa" onToggle={(e) => setAberta(e.currentTarget.open)}><summary className="small">{rotulo}</summary>
    {aberta && <iframe title={`Prévia: ${assunto}`} sandbox="allow-same-origin" srcDoc={(html ?? carta(tipo, assunto, corpo).html).replaceAll('https://app.rittuapp.com.br/email/', `${window.location.origin}${import.meta.env.BASE_URL}email/`)} style={{ height: alto }} onLoad={(e) => { const f = e.currentTarget; medir(f); setTimeout(() => medir(f), 600); }} data-testid="adm-previa" />}
  </details>;
}
function Texto({ m, ler, correio, ask }: { m: Modelo; ler: () => Promise<void>; correio: boolean; ask: (o: { title: string; text?: string; ok: string }) => Promise<boolean> }) {
  const [assunto, setAssunto] = useState(m.assunto), [corpo, setCorpo] = useState(m.corpo), [ocupado, setOcupado] = useState(false);
  const mudou = assunto.trim() !== m.assunto || corpo.trim() !== m.corpo;
  const fazer = async (f: () => Promise<unknown>, ok?: string) => { setOcupado(true); try { await f(); if (ok) toast(ok, undefined, 'default', { important: true }); await ler(); } catch (e) { erro(e); } setOcupado(false); };
  // Sair do campo já grava, como no resto do app; aprovar é um toque à parte.
  // Não apaga o botão enquanto grava: o toque em Aprovar vem logo depois de sair do campo e se perderia. Aprovar espera a gravação.
  const gravando = useRef<Promise<unknown>>(Promise.resolve());
  const guardar = () => { if (mudou && !ocupado) gravando.current = guardarModelo(m.tipo, assunto, corpo, false).catch(erro); };
  const aprovar = () => fazer(async () => { await gravando.current; await guardarModelo(m.tipo, assunto, corpo, true); });
  const falta = corpo.includes('[Escreva aqui');
  return <details className="block b-paper adm-texto" data-testid={`adm-texto-${m.tipo}`}>
    <summary><span><b>{m.nome}</b><small>{m.quando}</small></span>{m.aprovado_em && !mudou ? <span className="adm-selo t-v"><Check size={13} aria-hidden />Aprovado</span> : <span className="adm-selo t-a">Para aprovar</span>}</summary>
    <label className="label" htmlFor={`as-${m.tipo}`}>Assunto</label><input id={`as-${m.tipo}`} value={assunto} maxLength={150} onChange={(e) => setAssunto(e.target.value)} onBlur={guardar} />
    <label className="label" htmlFor={`co-${m.tipo}`}>Texto</label><textarea id={`co-${m.tipo}`} value={corpo} maxLength={5000} rows={14} onChange={(e) => setCorpo(e.target.value)} onBlur={guardar} />
    <Previa tipo={m.tipo} assunto={exemplo(assunto)} corpo={exemplo(corpo)} rotulo="Ver como chega" html={m.tipo === 'relatorio_mensal' ? htmlDoRelatorio(assunto, corpo) : undefined} />
    <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
      {(!m.aprovado_em || mudou) && <Acao className="btn btn-ink btn-sm" disabled={ocupado || falta} onClick={() => aprovar()} data-testid={`adm-aprovar-${m.tipo}`}><Check size={16} aria-hidden />Aprovar o texto</Acao>}
      <Acao className="btn btn-soft btn-sm" disabled={ocupado || !correio} onClick={() => fazer(async () => { await gravando.current; await testarEmail(m.tipo); }, 'Teste enviado para o seu e-mail')}>Mandar um teste para mim</Acao>
      {m.tipo === 'novidade' && m.aprovado_em && !mudou && <Acao className="btn btn-soft btn-sm" disabled={ocupado} onClick={async () => { if (await ask({ title: 'Pôr na fila para todas as contas?', text: 'Entra um e-mail para cada pessoa que aceita novidades. Nada sai até você enviar.', ok: 'Pôr na fila' })) void fazer(criarNovidade, 'Novidade na fila'); }}>Pôr na fila para todos</Acao>}
    </div>
    {falta && <p className="small muted">Troque o trecho entre colchetes para poder aprovar.</p>}
  </details>;
}

/** O relatório do mês como a pessoa vai ver, num quadro à parte: nada do e-mail se mistura com a tela. */
function PreviaDoRelatorio({ id }: { id: number }) {
  const [v, setV] = useState<{ assunto: string; html: string }>(), [lendo, setLendo] = useState(false);
  return <div>
    {!v && <Acao className="btn btn-soft btn-sm" disabled={lendo} onClick={async () => { setLendo(true); try { setV(await previaRelatorio(id)); } catch (e) { erro(e); } setLendo(false); }} data-testid="adm-previa">{lendo ? 'Abrindo…' : 'Ver como a pessoa recebe'}</Acao>}
    {v && <><button className="link small" onClick={() => setV(undefined)}>Fechar a prévia</button>
      <iframe title={`Prévia: ${v.assunto}`} srcDoc={v.html} sandbox="" style={{ width: '100%', height: 560, border: '1px solid var(--line)', borderRadius: 12, background: '#fff', marginTop: 8 }} data-testid="adm-previa-quadro" /></>}
  </div>;
}

/** Cliques e quem assinou depois de receber o relatório; e o botão que monta os relatórios do mês que acabou. */
function ResumoDosRelatorios({ r, ler, depois, ask }: { r?: ResumoRelatorios; ler: () => Promise<void>; depois: () => void; ask: ReturnType<typeof useConfirm>[1] }) {
  const [ocupado, setOcupado] = useState(false);
  if (!r) return null;
  const gerar = async () => {
    if (!(await ask({ title: 'Montar os relatórios do mês?', text: 'Gera os números e a leitura de quem está no Começo e teve pelo menos 10 dias de registro. Nada é enviado: cada e-mail entra na fila e espera o seu toque.', ok: 'Montar' }))) return;
    setOcupado(true);
    try { const g = await gerarRelatorios(); toast(g.gerado ? `${plural(g.gerado, 'relatório montado', 'relatórios montados')} (${g.mes})` : `Nenhum relatório novo para ${g.mes}`, undefined, 'default', { important: true }); await ler(); depois(); } catch (e) { erro(e); }
    setOcupado(false);
  };
  const pct = (a: number, b: number) => (b ? `${numero(Math.round(a / b * 100))}%` : '-');
  return <section className="block b-paper" data-testid="adm-relatorios"><h2>Relatório do mês</h2>
    <p className="small muted">Para quem está no Começo, todo dia 1. Só clique e conversão: abertura não é medida.</p>
    <ol className="adm-linha">
      <li><span>Montados</span><small>{numero(r.gerados)}{r.na_fila ? `, ${plural(r.na_fila, 'espera envio', 'esperam envio')}` : ''}</small></li>
      <li><span>Enviados</span><small>{numero(r.enviados)}</small></li>
      <li><span>Clicaram em algum botão</span><small>{numero(r.clicaram)} ({pct(r.clicaram, r.enviados)})</small></li>
      <li><span>Assinaram em até 30 dias</span><small>{numero(r.assinaram)} ({pct(r.assinaram, r.enviados)}), {numero(r.assinaram_clicando)} depois de clicar</small></li>
    </ol>
    <Acao className="btn btn-soft btn-sm" disabled={ocupado} onClick={gerar} data-testid="adm-gerar-relatorios">{ocupado ? 'Montando…' : 'Montar os relatórios do mês'}</Acao>
  </section>;
}

/* ---------- Cupons, sistema e mais ---------- */
function Cupons({ ler }: Pick<Ctx, 'ler'>) {
  const [l, setL] = useState<Resgate[]>();
  const carregar = useCallback(() => lerResgates(true).then((r) => setL(r.pendentes)).catch(erro), []);
  useEffect(() => { void carregar(); }, [carregar]);
  return <div data-testid="adm-tela-cupons"><Titulo t="Cupons da Loja" sub="Trocas de ritos que esperam o código" />
    {l && !l.length && <p className="muted">Nenhum cupom para enviar.</p>}
    {l?.map((r) => <Cupom key={r.id} r={r} feito={() => { void carregar(); void ler(); }} />)}
  </div>;
}
function Cupom({ r, feito }: { r: Resgate; feito: () => void }) {
  const [c, setC] = useState(''), [ocupado, setOcupado] = useState(false);
  return <form className="block b-paper adm-email" onSubmit={async (e) => { e.preventDefault(); setOcupado(true); try { await enviarCupom(r.id, c); feito(); } catch (x) { erro(x); } setOcupado(false); }}>
    <b>{PRODUTOS.find((x) => x.id === r.produto)?.nome ?? r.produto}</b><span className="small muted">{r.quem}, pedido em {dia(r.pedido_em)}</span>
    <input value={c} onChange={(e) => setC(e.target.value)} placeholder="Código do cupom" aria-label="Código do cupom" data-testid="jg-cupom" />
    <button className="btn btn-ink btn-sm" disabled={ocupado || c.trim().length < 3} data-testid="jg-enviar">Enviar o código</button>
  </form>;
}
function Sistema({ p, lig }: Ctx) {
  const itens: [string, boolean][] = [['Lembretes e tarefas automáticas', p.saude.agendador], ['Funções do servidor', p.saude.funcoes], ['Cópia de segurança', p.saude.backup], ['App sem excesso de erros', p.saude.app], ['Stripe', !!lig?.ligada && !lig.falhou], ['Envio pelo Zoho', !!lig?.correio]];
  return <div data-testid="adm-tela-sistema"><Titulo t="Sistema" sub={`Cadastro ${p.aberto ? 'aberto a todos' : 'só por convite'}. Venda ${p.venda ? 'aberta' : 'fechada'}.`} />
    <div className="adm-duas">
      <section className="block b-paper"><h2>Funcionando</h2><ul className="adm-saude">{itens.map(([n, ok]) => <li key={n}>{ok ? <Check size={17} aria-hidden /> : <TriangleAlert size={17} aria-hidden />}<span>{n}</span><b>{ok ? 'Certo' : 'Ver'}</b></li>)}</ul></section>
      <section className="block b-paper"><h2>IA neste mês</h2><p className="small muted">Chamadas de todas as contas, incluindo a sua</p><Barras v={p.ia.map((x): [string, number] => [x.modelo, x.n])} vazio="Nenhuma chamada neste mês." /></section>
    </div>
    <section className="block b-paper"><h2>Erros nas telas</h2><p className="small muted">Últimos 30 dias, do mais recente ao mais antigo</p>{p.erros.length ? <ol className="adm-linha">{p.erros.map((e, i) => <li key={i}><span><code data-cod>{e.texto}</code><small>{plural(e.vezes, 'vez', 'vezes')}, {plural(e.pessoas, 'conta', 'contas')}</small></span><small>{dia(e.ultimo)}</small></li>)}</ol> : <p className="small muted">Nenhum erro registrado.</p>}</section>
  </div>;
}
function Mais({ p }: Ctx) {
  const nota: Record<string, string> = { '/admin/assinaturas': 'Pagamentos, renovações e cancelamentos', '/admin/convites': p.fila ? plural(p.fila, 'pedido na fila', 'pedidos na fila') : 'Quem pode entrar', '/admin/cupons': p.cupons ? plural(p.cupons, 'cupom para enviar', 'cupons para enviar') : 'Trocas de ritos', '/admin/sistema': p.saude.ok ? 'Tudo funcionando' : 'Algo pede atenção' };
  return <><Titulo t="Mais" /><section className="block b-paper"><ul className="adm-lista">{MENU.slice(4).map((m) => <li key={m.to}><NavLink to={m.to}><m.icon size={20} aria-hidden /><span><b>{m.nome}</b><small>{nota[m.to]}</small></span><ChevronRight size={18} aria-hidden /></NavLink></li>)}</ul></section></>;
}
