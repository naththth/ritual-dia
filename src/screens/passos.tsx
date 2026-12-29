// Primeiros passos: o que falta para o app funcionar do jeito que a pessoa escolheu. Some sozinho quando tudo está pronto.
import { Acao } from '../ui/acao';
import { useCortesia, useSemIA } from '../ui/semia';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronRight, X } from 'lucide-react';
import { useAll, useModulos, useRecord, useSettings } from '../db/hooks';
import { update } from '../db/db';
import { useSync, signInWithGoogle, supabase } from '../sync/sync';
import { acompDe } from '../domain/modulos';
import { corpoCompleto } from '../domain/jornada';
import { toast } from '../state/store';
import { useAreasPendentes } from './informacoes';

interface Passo { id: string; titulo: string; sub: string; feito: boolean; ir: () => void }
export function PrimeirosPassos() {
  const nav = useNavigate();
  const s = useSettings();
  const on = useModulos();
  // Sem IA no plano, montar com o app só é um passo enquanto houver a cortesia.
  const semIA = useSemIA(), monta = { treino: useCortesia('treino'), dieta: useCortesia('dieta'), pele: false };
  const session = useSync((x) => x.session);
  const plans = useAll('plan'), products = useAll('product'), habits = useAll('habit'), trackers = useAll('tracker');
  const prefs = useRecord<'newsprefs'>('newsprefs'), ciclo = useAll('cycle'), base = useRecord<'careerbase'>('careerbase');
  // Com áreas deixadas para depois, quem lembra é o selo do topo: um lembrete só.
  const adiadas = useAreasPendentes();
  if (!s?.setup || s.setup.dispensado || adiadas.length > 0 || !plans || !products || !habits || !trackers || prefs === undefined || !ciclo || base === undefined) return null;
  const tem = (d: string) => plans.some((p) => p.domain === d);
  const treino = acompDe(s, 'treino'), dieta = acompDe(s, 'dieta'), pele = acompDe(s, 'pele');
  const chegou = (a: typeof treino) => a?.modo === 'pro' && !!a.plano?.trim();
  const p: Passo[] = [];
  const cabe = (modo: string, a: 'treino' | 'dieta' | 'pele') => modo === 'pro' || (modo === 'ia' && (!semIA || monta[a]));
  const com = (quem: string) => (semIA ? 'Cortesia: a IA monta com você, sem custo' : `Numa conversa curta com ${quem}`);
  if (supabase) p.push({ id: 'conta', titulo: 'Entrar com Google', sub: 'Guarda seus dados na nuvem', feito: !!session, ir: () => signInWithGoogle().catch((e) => toast(e.message, undefined, 'error')) });
  if (on.has('treino') || on.has('dieta')) p.push({ id: 'perfil', titulo: 'Contar sobre seu corpo e objetivo', sub: 'Base das metas e dos planos', feito: corpoCompleto(s.profile), ir: () => nav('/perfil?s=corpo-base') });
  if (on.has('treino') && treino && cabe(treino.modo, 'treino')) p.push({ id: 'treino', titulo: chegou(treino) ? 'Passar seu treino para o app' : treino.modo === 'pro' ? 'Trazer o plano do seu treinador' : 'Montar sua semana de treino', sub: chegou(treino) ? 'O plano já chegou. Falta organizar por dia' : treino.modo === 'pro' ? 'Envie PDF, foto ou prints' : com('a treinadora'), feito: tem('training'), ir: () => nav('/treino/plano') });
  if (on.has('dieta') && dieta && cabe(dieta.modo, 'dieta')) p.push({ id: 'dieta', titulo: chegou(dieta) ? 'Passar sua dieta para o app' : dieta.modo === 'pro' ? 'Trazer a dieta do seu nutricionista' : 'Montar seu plano alimentar', sub: chegou(dieta) ? 'O plano já chegou. Falta organizar por dia' : dieta.modo === 'pro' ? 'Envie PDF, foto ou prints' : com('a nutricionista'), feito: tem('food'), ir: () => nav('/alimentacao/plano') });
  if (on.has('pele')) {
    p.push({ id: 'produtos', titulo: 'Cadastrar os produtos que você usa', sub: 'Pode ser por foto da embalagem', feito: products.length > 0, ir: () => nav('/cuidados/produtos') });
    if (pele && cabe(pele.modo, 'pele') && products.length) p.push({ id: 'pele', titulo: chegou(pele) ? 'Passar sua rotina de cuidados para o app' : pele.modo === 'pro' ? 'Trazer a rotina do seu dermatologista' : 'Montar sua rotina de cuidados', sub: chegou(pele) ? 'O plano já chegou. Falta organizar por dia' : pele.modo === 'pro' ? 'Envie PDF, foto ou prints' : 'Com os produtos que você já tem', feito: tem('skin'), ir: () => nav('/cuidados/rotina') });
  }
  if (on.has('ciclo')) p.push({ id: 'ciclo', titulo: 'Registrar a última menstruação', sub: 'Para estimar a fase e a próxima data', feito: ciclo.some((c) => c.flow), ir: () => nav('/ciclo') });
  if (on.has('habitos')) p.push({ id: 'habitos', titulo: 'Escolher o que rastrear', sub: 'Um hábito, um sintoma, um número', feito: habits.length > 0 || trackers.length > 0, ir: () => nav('/habitos') });
  if (on.has('pauta')) p.push({ id: 'pauta', titulo: 'Escolher os temas das notícias', sub: 'A Pauta só começa depois disso', feito: !!prefs, ir: () => nav('/pauta/ajustes') });
  if (on.has('carreira')) p.push({ id: 'trabalho', titulo: 'Dizer onde você trabalha', sub: 'Separa as tarefas do trabalho das pessoais', feito: !!base?.workCategoryId, ir: () => nav('/carreira') });
  if (on.has('treino') || on.has('tarefas')) p.push({ id: 'conexoes', titulo: 'Conectar seus aplicativos', sub: 'Relógio, tarefas e agenda', feito: !!s.intervals?.connected || !!s.conexoes?.hevy?.on || !!s.conexoes?.agenda?.on || !!s.conexoes?.todoist?.on, ir: () => nav('/integracoes') });
  const falta = p.filter((x) => !x.feito);
  if (!falta.length) return null;
  const feitos = p.length - falta.length;
  return (
    <section className="block b-paper pp" data-testid="primeiros-passos" aria-label="Primeiros passos">
      <div className="bh"><h2>Primeiros passos</h2><Acao className="icon-btn" aria-label="Dispensar os primeiros passos" onClick={() => update<'settings'>('settings', { setup: { ...s.setup!, dispensado: true } })}><X size={20} /></Acao></div>
      <div className="pp-bar" role="img" aria-label={`${feitos} de ${p.length} prontos`}>{p.map((x) => <i key={x.id} className={x.feito ? 'on' : ''} />)}</div>
      {falta.slice(0, 3).map((x, i) => (
        <button key={x.id} className={`pp-row ${i === 0 ? 'agora' : ''}`} onClick={x.ir} data-testid={`pp-${x.id}`}><span className="grow"><b>{x.titulo}</b><span className="small">{x.sub}</span></span><ChevronRight size={18} /></button>
      ))}
      <p className="tiny muted" style={{ margin: '8px 0 0' }}>{feitos ? <><Check size={12} strokeWidth={3} style={{ verticalAlign: '-1px', marginRight: 4 }} />{feitos} de {p.length} prontos. </> : null}Faça no seu tempo: o app já funciona sem isso.</p>
      <button className="link small" style={{ marginTop: 8 }} onClick={() => nav('/perfil?s=resumo')} data-testid="pp-informacoes">Ver tudo o que já preenchi</button>
    </section>
  );
}
