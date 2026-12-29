import { ErrorBoundary } from './ui/ErrorBoundary';
import { Drawer, Lateral } from './screens/drawer';
import { CareerWorkPage, CareerBrandPage, CareerGrowPage } from './screens/career';
import { lazy, Suspense, useEffect, useState, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './state/store';
import { AddButton } from './screens/common';
import { ensureDefaults } from './domain/defaults';
import { initSync, useSync } from './sync/sync';
import { useModulos, useSettings } from './db/hooks';
import { moduloDaRota } from './domain/modulos';
import { definirCortesias, definirPlano, definirIA } from './domain/ai';
import { useLargo } from './ui/largura';
import { useAbrirNoTopo } from './ui/topo';
import { Roteador } from './ui/Roteador';
import { aplicarPaleta } from './domain/paletas';
import { update as gravar } from './db/db';
import { ModuloDesligado, PersonalizarScreen } from './screens/personalizar';
import { IaScreen } from './screens/ia';
import { useRecursos } from './sync/recursos';
import { guardarEscolha, pegarEscolha } from './sync/escolha';
import { semIANoPlano } from './domain/planos';
import { PlanosScreen } from './screens/planos';
import { IntegracoesScreen } from './screens/integracoes';
import { ComprasScreen, ResumoScreen } from './screens/levar';
import { AvisoFixo, Toasts } from './ui/ui';
import { ConstanciaScreen, LojaScreen } from './screens/jogo';
import { SeuMesScreen } from './screens/seu-mes';
import { iniciarJogo } from './sync/jogo';
import { DayScreen } from './screens/DayScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { ListsScreen } from './screens/ListsScreen';
import { EvolutionScreen } from './screens/EvolutionScreen';
import { TrainingTab } from './screens/TrainingTab';
import { FoodTab } from './screens/FoodTab';
import { MoreScreen } from './screens/MoreScreen';
import { ReadingImportScreen, ReadingScreen } from './screens/ReadingScreen';
import { SkinScreen } from './screens/SkinScreen';
import { FoodScreen } from './screens/FoodScreen';
import { TrainingScreen } from './screens/TrainingScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { CycleScreen } from './screens/cycle';
import { WeightScreen } from './screens/WeightScreen';
import { IndicatorsScreen } from './screens/IndicatorsScreen';
import { LibraryScreen } from './screens/library/LibraryScreen';
import { PlanScreen } from './screens/PlanScreen';
import { TrainingPlanPage, TrainingSessionsPage, FoodPlanPage, FoodsPage, MealsPage, CareTodayPage, CarePlanPage, CareProductsPage, HabitsGoalsPage } from './screens/areas';
import { RastreadoresScreen } from './screens/rastreadores-ui';
import { Onboarding } from './screens/Onboarding';
import { ConfigurarScreen } from './screens/configurar';
import { Consentimento } from './screens/Consentimento';
import { faltaAceite } from './domain/jornada';
import { ProductReview } from './screens/ProductReview';
import { RegisterSheet } from './screens/RegisterSheet';
import { RitualScreen } from './screens/ritual';
import { PautaNewsScreen, PautaScreen, PautaSettingsScreen } from './screens/pauta';
import { WeekScreen } from './screens/week';
import { CheckinScreen, IntakeScreen, MindPanelPage, MindScreen, MindSettingsPage, ReportScreen } from './screens/mind';
import { registerSW } from 'virtual:pwa-register';
import { toast } from './state/store';
import { RitualMark, Wordmark } from './ui/Brand';
import { anotarTela } from './sync/uso';

/** Só a conta que administra abre. O servidor confere de novo em cada chamada. */
const Admin = lazy(() => import('./screens/admin'));

export function App() {
  const [booted, setBooted] = useState(false);
  const bootedRef = useRef(false);
  useEffect(() => {
    guardarEscolha();
    (async () => {
      try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
      try { await ensureDefaults(); } catch (e) { console.error(e); }
      import('./domain/classes').then((m) => m.reconcileClasses()).catch(() => undefined);
      // O app abre com o que está no aparelho; a sincronização corre por trás e nunca segura a abertura.
      bootedRef.current = true;
      setBooted(true);
      initSync().catch((e) => console.error(e));
    })();
    // Primeira vez que a Rittu aparece na tela de manhã: reserva para o "Acordei" do ritual da manhã.
    const seen = () => { if (document.visibilityState === 'visible') void import('./lib/wakeSignals').then((m) => m.noteSignal('open')); };
    seen();
    document.addEventListener('visibilitychange', seen);
    // Logada, confere se este aparelho continua inscrito para receber lembretes.
    let last: string | undefined;
    const unsub = useSync.subscribe((st) => { const id = st.session?.user.id; if (id && id !== last) { last = id; import('./sync/services').then((m) => m.healPush()); } });
    const update = registerSW({
      // Se a versão nova chegar enquanto o app ainda abre, troca na hora; depois de aberto, pergunta.
      onNeedRefresh() { if (!bootedRef.current) update(true); else toast('Versão nova da Rittu pronta', () => update(true), 'default', { label: 'Atualizar', sticky: true }); },
      // O navegador só procura versão nova quando o app é aberto do zero. Como ela deixa o app aberto em segundo plano,
      // procura também ao voltar para a tela e a cada 30 minutos.
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        const check = () => { if (navigator.onLine && document.visibilityState === 'visible') reg.update().catch(() => { /* tenta na próxima */ }); };
        document.addEventListener('visibilitychange', check);
        setInterval(check, 30 * 60_000);
      }
    });
    return () => { unsub(); document.removeEventListener('visibilitychange', seen); };
  }, []);
  if (!booted) return <div className="app" style={{ display: 'grid', placeItems: 'center', alignContent: 'center', gap: 22, minHeight: '100svh' }}><RitualMark size={72} ring="var(--ink)" /><Wordmark /></div>;
  return (
    <Roteador>
      <Shell />
    </Roteador>
  );
}

function Shell() {
  const settings = useSettings();
  const loc = useLocation();
  useAbrirNoTopo();
  const menu = useApp((st) => st.menu);
  const setMenu = useApp((st) => st.setMenu);
  const modulos = useModulos();
  const { session, lastSync } = useSync();
  const reg = useApp((st) => st.reg);
  const setReg = useApp((st) => st.setReg);
  // Deslizar a partir da borda esquerda abre o menu.
  useEffect(() => {
    let x0 = -1, y0 = 0;
    const start = (e: TouchEvent) => { const t = e.touches[0]; x0 = t.clientX < 22 ? t.clientX : -1; y0 = t.clientY; };
    const move = (e: TouchEvent) => { if (x0 < 0) return; const t = e.touches[0]; if (t.clientX - x0 > 60 && Math.abs(t.clientY - y0) < 50) { x0 = -1; useApp.getState().setMenu(true); } };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    return () => { window.removeEventListener('touchstart', start); window.removeEventListener('touchmove', move); };
  }, []);
  useEffect(() => { if (settings) aplicarPaleta(settings.palette, settings.theme ?? 'claro'); }, [settings?.palette, settings?.theme, !!settings]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { definirIA(!settings?.semIA); }, [settings?.semIA]);
  const plano = useRecursos((r) => r.plano);
  const livre = useRecursos((r) => r.livre);
  definirCortesias(useRecursos((r) => r.cortesia) ?? []);
  definirPlano(semIANoPlano(plano) && !livre); // antes de desenhar as telas, que perguntam se há IA
  // A IA pessoal lê os registros de tempos em tempos, sem atrapalhar a abertura.
  useEffect(() => {
    if (!settings?.onboarded || settings.semIA || (session && !lastSync)) return;
    const t = setTimeout(() => void import('./domain/iapessoal').then((m) => m.aprender()).catch((e) => console.error(e)), 20_000);
    return () => clearTimeout(t);
  }, [settings?.onboarded, settings?.semIA, !!session, !!lastSync]); // eslint-disable-line react-hooks/exhaustive-deps
  // Fuso do aparelho na conta, para lembretes e Pauta. Só depois da primeira sincronização: gravar antes disso num
  // aparelho novo faria os ajustes vazios daqui passarem por cima dos da nuvem.
  useEffect(() => {
    if (!settings?.onboarded || !session || !lastSync) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== settings.tz) void gravar<'settings'>('settings', { tz });
  }, [settings?.onboarded, settings?.tz, !!session, !!lastSync]); // eslint-disable-line react-hooks/exhaustive-deps
  // Agenda e Hevy: ao abrir e ao voltar ao app.
  const ligadas = `${!!settings?.conexoes?.agenda?.on}${!!settings?.conexoes?.hevy?.on}`;
  useEffect(() => {
    // Só depois da primeira sincronização: antes dela, os registros da nuvem ainda não chegaram.
    if (!ligadas.includes('true') || (session && !lastSync)) return;
    const run = () => { if (document.visibilityState === 'visible') void import('./sync/conexoes').then((m) => m.atualizarConexoes()); };
    run();
    document.addEventListener('visibilitychange', run);
    return () => document.removeEventListener('visibilitychange', run);
  }, [ligadas, !!session, !!lastSync]); // eslint-disable-line react-hooks/exhaustive-deps
  // O jogo só começa depois da entrada concluída.
  useEffect(() => { if (settings?.onboarded) iniciarJogo(); }, [settings?.onboarded]);
  // Plano escolhido no site: abre em Planos assim que a entrada e o aceite estiverem concluídos.
  const pronta = !!settings?.onboarded && !!plano && (!session || !!lastSync) && !faltaAceite(settings.consent, !!session);
  useEffect(() => { const e = pronta ? pegarEscolha() : undefined; if (e) window.location.hash = `#/planos?ver=${e.plano}&ciclo=${e.ciclo}`; }, [pronta]);
  const administra = useRecursos((r) => r.convites);
  const contar = !!settings?.onboarded && !loc.pathname.startsWith('/admin');
  useEffect(() => { if (contar) anotarTela(loc.pathname); }, [loc.pathname, contar]);
  const largo = useLargo();
  if (!settings) return null;
  const inOnboarding = !settings.onboarded || loc.pathname.startsWith('/boas-vindas');
  if (inOnboarding && !loc.pathname.startsWith('/revisao')) {
    return (<div className="app"><AvisoFixo /><Onboarding /><Toasts /></div>);
  }
  // Com conta, só decide depois da primeira leitura da nuvem, onde o aceite pode já estar.
  if ((!session || lastSync) && faltaAceite(settings.consent, !!session)) {
    return (<div className="app"><AvisoFixo /><Consentimento retirado={!!settings.consent?.revogado} /><Toasts /></div>);
  }
  if (loc.pathname.startsWith('/admin') && administra) {
    return (<><ErrorBoundary key={loc.pathname} inline><Suspense fallback={<div className="app"><p className="screen muted" role="status">Abrindo o admin…</p></div>}><Admin /></Suspense></ErrorBoundary><Toasts /></>);
  }
  // As telas da entrada que ficaram para depois: tela cheia, sem a barra de baixo, como na entrada.
  if (loc.pathname === '/configurar') return (<div className="app"><AvisoFixo /><ConfigurarScreen /><Toasts /></div>);
  // Cada área tem a cor do brilho no topo da tela.
  const p = loc.pathname;
  const area = p === '/' ? 'hoje' : p.startsWith('/mente') ? 'mente' : p.startsWith('/cuidados') || p.startsWith('/pele') ? 'cuidados' : p.startsWith('/evolucao') || p.startsWith('/indicadores') ? 'evolucao' : p.startsWith('/treino') ? 'treino' : p.startsWith('/alimentacao') ? 'comida' : p.startsWith('/semana') ? 'semana' : 'geral';
  const dono = moduloDaRota(p);
  const desligado = dono && !modulos.has(dono) ? dono : undefined;
  return (
    <div className={`app ${largo ? 'largo' : ''}`} data-area={area}>
      <AvisoFixo />
      {/* Erro numa tela fica só nela: a barra de baixo continua e trocar de tela limpa o erro. */}
      <ErrorBoundary key={loc.pathname} inline>
      {desligado ? <ModuloDesligado id={desligado} /> : <Routes>
        <Route path="/minha-constancia" element={<ConstanciaScreen />} />
        <Route path="/seu-mes" element={<SeuMesScreen />} />
        <Route path="/loja" element={<LojaScreen />} />
        <Route path="/personalizar" element={<PersonalizarScreen />} />
        <Route path="/ia" element={<IaScreen />} />
        <Route path="/planos" element={<PlanosScreen />} />
        <Route path="/integracoes" element={<IntegracoesScreen />} />
        <Route path="/informacoes" element={<Navigate to="/perfil?s=resumo" replace />} />
        <Route path="/compras" element={<ComprasScreen />} />
        <Route path="/resumo/:area" element={<ResumoScreen />} />
        <Route path="/" element={<DayScreen />} />
        <Route path="/calendario" element={<CalendarScreen />} />
        <Route path="/listas" element={<ListsScreen />} />
        <Route path="/evolucao" element={<EvolutionScreen />} />
        <Route path="/pele" element={<SkinScreen />} />
        <Route path="/alimentacao" element={<FoodTab />} />
        <Route path="/alimentacao/refeicao" element={<FoodScreen />} />
        <Route path="/treino" element={<TrainingTab />} />
        <Route path="/treino/registrar" element={<TrainingScreen />} />
        <Route path="/treino/plano" element={<TrainingPlanPage />} />
        <Route path="/treino/sessoes" element={<TrainingSessionsPage />} />
        <Route path="/alimentacao/plano" element={<FoodPlanPage />} />
        <Route path="/alimentacao/alimentos" element={<FoodsPage />} />
        <Route path="/alimentacao/refeicoes" element={<MealsPage />} />
        <Route path="/cuidados" element={<CareTodayPage />} />
        <Route path="/cuidados/rotina" element={<CarePlanPage />} />
        <Route path="/cuidados/produtos" element={<CareProductsPage />} />
        <Route path="/rastreadores" element={<RastreadoresScreen />} />
        <Route path="/habitos" element={<HabitsGoalsPage />} />
        <Route path="/ritual/:p" element={<RitualScreen />} />
        <Route path="/semana" element={<WeekScreen />} />
        <Route path="/mente" element={<MindScreen />} />
        <Route path="/mente/checkin" element={<CheckinScreen />} />
        <Route path="/mente/tomo" element={<IntakeScreen />} />
        <Route path="/mente/relatorio" element={<ReportScreen />} />
        <Route path="/mente/painel" element={<MindPanelPage />} />
        <Route path="/mente/ajustes" element={<MindSettingsPage />} />
        <Route path="/mais" element={<MoreScreen />} />
        <Route path="/diario" element={<Navigate to="/mente/painel" replace />} />
        {/* Notas saiu: o que é anotação vira tarefa (Tarefas ou, do trabalho, Google Tasks na DBC). */}
        <Route path="/notas" element={<Navigate to="/listas" replace />} />
        <Route path="/leitura" element={<ReadingScreen />} />
        <Route path="/leitura/importar" element={<ReadingImportScreen />} />
        <Route path="/ajustes" element={<SettingsScreen />} />
        <Route path="/perfil" element={<ProfileScreen />} />
        <Route path="/ciclo" element={<CycleScreen />} />
        <Route path="/peso" element={<WeightScreen />} />
        <Route path="/indicadores" element={<IndicatorsScreen />} />
        <Route path="/marca" element={<Navigate to="/carreira/marca" replace />} />
        <Route path="/carreira" element={<CareerWorkPage />} />
        <Route path="/carreira/marca" element={<CareerBrandPage />} />
        <Route path="/carreira/conquistas" element={<Navigate to="/carreira" replace />} />
        <Route path="/carreira/oportunidades" element={<Navigate to="/carreira" replace />} />
        <Route path="/carreira/crescer" element={<CareerGrowPage />} />
        <Route path="/captura" element={<Navigate to="/carreira" replace />} />
        <Route path="/pauta" element={<PautaScreen />} />
        <Route path="/pauta/ajustes" element={<PautaSettingsScreen />} />
        <Route path="/pauta/:date/:id" element={<PautaNewsScreen />} />
        <Route path="/biblioteca/:section" element={<LibraryScreen />} />
        <Route path="/plano/:domain" element={<PlanScreen />} />
        <Route path="/revisao" element={<ProductReview />} />
        <Route path="*" element={<DayScreen />} />
      </Routes>}
      </ErrorBoundary>
      <AddButton />
      <RegisterSheet open={reg} onClose={() => setReg(false)} />
      {largo && <Lateral />}
      <Drawer open={menu} onClose={() => setMenu(false)} />
      <Toasts />
    </div>
  );
}
