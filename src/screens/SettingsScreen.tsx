import { Acao } from '../ui/acao';
import { useSemIA } from '../ui/semia';
import { apagarConta } from '../sync/services';
import { runZones } from '../domain/periodization';
import { useApp } from '../state/store';
import { todayKey } from '../lib/dates';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Upload, RefreshCw, LogOut, Smartphone, FileUp, Plus, Target, Utensils, Sparkles, ShieldCheck, Palette, Link2, CreditCard, ListChecks, Lightbulb } from 'lucide-react';
import { PageHead, SyncDot } from './common';
import { useSettings, useDirtyCount } from '../db/hooks';
import { signInWithGoogle, signOut, supabase, syncNow, useSync } from '../sync/sync';
import { restoreBackup, validateBackup } from '../domain/backup';
import { levarDados } from '../domain/levar-dados';
import { retirarConsentimento } from '../domain/consentimento';
import { applyImport, parseImport } from '../domain/import';
import { db, getMeta, update } from '../db/db';
import { toast } from '../state/store';
import { Instalar } from '../ui/Instalar';
import { Chip, useConfirm, NumberInput, Fold, FoldLink, Switch } from '../ui/ui';
import { useRecursos } from '../sync/recursos';
import { nomeDoPlano, resumoDoPlano } from '../domain/planos';
import { pararMedicao, useMedicao } from '../sync/uso';
import { useReceberEmail } from '../sync/relatorio';
import { RemindersSection, DevAssistSection } from './settings-extra';

export function SettingsScreen() {
  const semIA = useSemIA();
  const nav = useNavigate();
  const settings = useSettings();
  const medicao = useMedicao((m) => !!m.ligada);
  const [receberEmail, mudarReceberEmail] = useReceberEmail();
  const comPlano = useRecursos((r) => !!r.plano);
  const planoAtual = useRecursos((r) => nomeDoPlano(r.plano, r.conviteAte));
  const planoResumo = useRecursos((r) => resumoDoPlano(r.plano, r.conviteAte));
  const { session, state, lastSync, error } = useSync();
  const dirty = useDirtyCount();
  const restoreInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [confirmEl, ask] = useConfirm();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [lastBackup, setLastBackup] = useState<number | undefined>();
  const [newMeal, setNewMeal] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const installed = window.matchMedia?.('(display-mode: standalone)').matches;
  // Vindo do Perfil (?s=sono): rola até a seção.
  const [params] = useSearchParams();
  const pronto = !!settings;
  useEffect(() => { const sec = params.get('s'); if (pronto && sec) setTimeout(() => document.getElementById(sec)?.scrollIntoView({ block: 'start' }), 80); }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    getMeta<number>('lastBackup').then(setLastBackup);
  }, []);

  const exportBackup = async (withPhotos: boolean) => {
    const baixou = await levarDados(withPhotos);
    setLastBackup(Date.now());
    if (baixou) toast('Backup gerado', undefined, 'default', { important: true });
  };
  const doRestore = async (f?: File) => {
    if (!f) return;
    try {
      const b = validateBackup(JSON.parse(await f.text()));
      const ok = await ask({ title: 'Restaurar este backup?', text: `${b.records.length} registros de ${new Date(b.exportedAt).toLocaleString('pt-BR')}. Para cada item, fica a versão mais recente; nada mais novo é sobrescrito.`, ok: 'Restaurar' });
      if (!ok) return;
      const r = await restoreBackup(b);
      toast(`Restaurado: ${r.applied} registros aplicados${r.photos ? `, ${r.photos} fotos` : ''}`, undefined, 'default', { important: true });
    } catch (e: any) {
      toast(e?.message ?? 'Não foi possível ler o backup.', undefined, 'error');
    } finally { if (restoreInput.current) restoreInput.current.value = ''; }
  };
  const doImport = async (f?: File) => {
    if (!f) return;
    try {
      const p = parseImport(JSON.parse(await f.text()));
      const r = await applyImport(p, p.preview.tagSuggestions.map((t) => t.tag));
      toast(`${r.created} itens importados; ${r.skipped} já existiam`, undefined, 'default', { important: true });
    } catch (e: any) { toast(e?.message ?? 'Arquivo inválido', undefined, 'error'); }
    finally { if (importInput.current) importInput.current.value = ''; }
  };

  const syncLabel: Record<string, string> = { local: 'Só neste aparelho', offline: 'Sem conexão. Tudo fica salvo aqui e sobe quando voltar.', syncing: 'Sincronizando…', synced: 'Tudo sincronizado', pending: `${dirty} alterações a enviar`, error: `Erro: ${error ?? ''}` };

  return (
    <div className="screen no-nav" data-testid="settings-screen">
      <PageHead title="Ajustes" withDate={false} />

      <section className="set-account">
        <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
          <span className="set-avatar">{session?.user.email?.[0]?.toUpperCase() ?? 'R'}</span>
          <div className="grow">
            <b>{session ? session.user.email : 'Conta e sincronização'}</b>
        <p className="small row" style={{ gap: 8, margin: '2px 0 6px' }}><SyncDot /> {session ? syncLabel[state] : 'Só neste aparelho'}</p>
        {session ? (
          <>
            {lastSync ? <p className="small muted" style={{ marginTop: 0 }}>Última sincronização às {new Date(lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p> : null}
            <div className="row wrap">
              <Acao className="btn btn-ink btn-sm" onClick={() => syncNow()}><RefreshCw size={16} />Sincronizar agora</Acao>
              <Acao className="btn btn-soft btn-sm" onClick={async () => { if (await ask({ title: 'Sair da conta?', text: 'Os dados continuam neste aparelho. A sincronização para até você entrar de novo.', ok: 'Sair' })) await signOut(); }}><LogOut size={16} />Sair</Acao>
            </div>
          </>
        ) : supabase ? (
          <>
            <p className="small muted" style={{ marginTop: 0 }}>Ao entrar, o que já está neste aparelho sobe para a sua nuvem privada.</p>
            <Acao className="btn btn-ink btn-sm" onClick={() => signInWithGoogle().catch((e) => toast(e.message, undefined, 'error'))}>Entrar com Google</Acao>
          </>
        ) : null}
          </div>
        </div>
      </section>

      <FoldLink title="Personalizar" icon={<Palette size={19} />} testId="set-personalizar" onClick={() => nav('/personalizar')} summary="O que acompanhar, atalhos, cores e quem define cada plano" />
      <FoldLink title="Rever o tour" icon={<Lightbulb size={19} />} testId="set-tour" onClick={() => { void update<'settings'>('settings', { guia: { tour: 'novo' } }).then(() => { useApp.getState().setDate(todayKey()); nav('/'); }); }} summary="Os pontos principais do Hoje, em menos de um minuto" />
      {comPlano && <FoldLink title="Planos" icon={<CreditCard size={19} />} testId="set-planos" onClick={() => nav('/planos')} summary={`Plano ${planoAtual}. ${planoResumo}`} />}

      <h2 className="set-group">Sua rotina</h2>
      <section className="block b-paper">
        <label className="label" htmlFor="call-me" style={{ marginTop: 0 }}>Como quer que o app te chame</label>
        <input id="call-me" defaultValue={settings?.callMe ?? ''} onBlur={(e) => update<'settings'>('settings', { callMe: e.target.value.trim() || undefined })} placeholder="Aparece na saudação do Hoje" data-testid="call-me" />
      </section>
      <RemindersSection />

      <h2 className="set-group">Metas e alimentação</h2>
      {settings && (
        <>
          <Fold title="Metas do dia" icon={<Target size={19} />} testId="set-targets"
            summary={[settings.targets?.kcal ? `${settings.targets.kcal} kcal` : 'Pelo plano alimentar', settings.targets?.p ? `${settings.targets.p} g de proteína` : '', settings.waterGoalMl ? `${(settings.waterGoalMl / 1000).toLocaleString('pt-BR')} L de água` : '', settings.ftp ? `FTP ${settings.ftp} W` : ''].filter(Boolean).join(' - ')}>
          <span className="label" style={{ marginTop: 0 }}>Calorias e macros</span>
          <div className="chips">
            <Chip on={settings.showNutrition !== false} onClick={() => update<'settings'>('settings', { showNutrition: true })}>Mostrar</Chip>
            <Chip on={settings.showNutrition === false} onClick={() => update<'settings'>('settings', { showNutrition: false })}>Ocultar</Chip>
          </div>
          <p className="field-hint">Sem metas próprias, o app compara o dia com o seu plano alimentar. {settings.targetsNote ? 'Metas calculadas a partir do seu perfil.' : ''}</p>
          <a className="btn btn-wine btn-sm" href="#/perfil" style={{ marginTop: 6, display: 'inline-flex' }}>{semIA ? 'Calcular pelo meu perfil' : 'Calcular com IA pelo meu perfil'}</a>
          <div className="nutr-grid" style={{ marginTop: 8 }}>
            {([['kcal', 'Meta kcal'], ['p', 'Proteína (g)'], ['c', 'Carbo (g)'], ['f', 'Gordura (g)']] as const).map(([k, l]) => (
              <label key={k} className="nutr-cell"><span>{l}</span>
                <NumberInput value={settings.targets?.[k]} int optional min={0} onChange={(n) => update<'settings'>('settings', { targets: { ...(settings.targets ?? {}), [k]: n } })} label={l} />
              </label>
            ))}
          </div>
          <span className="label">Meta de água por dia (mL)</span>
          <NumberInput value={settings.waterGoalMl} int optional min={0} max={8000} onChange={(n) => update<'settings'>('settings', { waterGoalMl: n })} label="Meta de água" />
          <span className="label">FTP no pedal (watts)</span>
          <NumberInput value={settings.ftp} int optional min={0} max={600} onChange={(n) => update<'settings'>('settings', { ftp: n })} label="FTP" />
          <p className="field-hint">Os treinos de pedal mostram cada bloco em watts a partir deste valor.</p>
          <span className="label">Limiar na corrida (FC, bpm)</span>
          <NumberInput value={settings.runLthr} int optional min={0} max={230} onChange={(n) => update<'settings'>('settings', { runLthr: n, runLthrAt: n ? todayKey() : undefined })} label="Limiar na corrida" />
          <p className="field-hint">{settings.runLthr ? `Zonas: ${Object.entries(runZones(settings.runLthr)).map(([z, r]) => `${z} ${r}`).join(' - ')}.` : 'Vem do teste de 30 min da periodização. Define as zonas de FC das corridas.'}</p>
          </Fold>
          <Fold title="Refeições e água" icon={<Utensils size={19} />} testId="set-meals"
            summary={`${settings.mealTypes.length} refeições - botões de ${settings.waterPresets.join(', ')} mL`}>
          <span className="label" style={{ marginTop: 0 }}>Refeições do dia</span>
          <div className="chips" style={{ marginBottom: 8 }}>
            {settings.mealTypes.map((m) => <Chip key={m.id} on onClick={async () => { if (settings.mealTypes.length > 1 && await ask({ title: `Remover "${m.label}"?`, text: 'Registros antigos continuam guardados.', ok: 'Remover' })) update<'settings'>('settings', { mealTypes: settings.mealTypes.filter((x) => x.id !== m.id) }); }}>{m.label} <span className="x">✕</span></Chip>)}
          </div>
          <div className="row"><input value={newMeal} onChange={(e) => setNewMeal(e.target.value)} placeholder="Nova refeição, ex.: Pré-treino" aria-label="Nova refeição" />
            <button className="btn btn-soft" aria-label="Adicionar refeição" onClick={() => { const l = newMeal.trim(); if (l) { update<'settings'>('settings', { mealTypes: [...settings.mealTypes, { id: l.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-'), label: l }] }); setNewMeal(''); } }}><Plus size={18} /></button></div>
          <span className="label">Botões de água (mL)</span>
          <div className="chips">
            {[150, 200, 250, 300, 400, 500, 750].map((ml) => {
              const on = settings.waterPresets.includes(ml);
              return <Chip key={ml} color="honey" on={on} onClick={() => update<'settings'>('settings', { waterPresets: (on ? settings.waterPresets.filter((x) => x !== ml) : [...settings.waterPresets, ml]).sort((a, b) => a - b) })}>{ml}</Chip>;
            })}
          </div>
          </Fold>
          <Fold title={semIA ? 'Tarefas' : 'IA e tarefas'} icon={semIA ? <ListChecks size={19} /> : <Sparkles size={19} />} testId="set-ai"
            summary={semIA ? 'Responsáveis possíveis' : [settings.autoBrief === false ? 'Prepara o dia quando você pede' : 'Prepara o dia ao abrir', settings.aiContext ? 'com contexto seu' : ''].filter(Boolean).join(' - ')}>
          {!semIA && <><span className="label" style={{ marginTop: 0 }}>O que a IA deve saber sobre você</span>
          <textarea defaultValue={settings.aiContext ?? ''} onBlur={(e) => update<'settings'>('settings', { aiContext: e.target.value })} placeholder="Ex.: treino às 6h nos dias de semana; pele piora perto da menstruação; prefiro rotinas curtas de manhã." aria-label="Contexto para a IA" />
          <span className="label">Preparar o dia sozinho ao abrir o app</span>
          <div className="chips">
            <Chip on={settings.autoBrief !== false} onClick={() => update<'settings'>('settings', { autoBrief: true })}>Sim</Chip>
            <Chip on={settings.autoBrief === false} onClick={() => update<'settings'>('settings', { autoBrief: false })}>Só quando eu pedir</Chip>
          </div></>}
          <span className="label">Responsáveis possíveis em tarefas</span>
          <div className="chips" style={{ marginBottom: 8 }}>{settings.owners.map((o) => <Chip key={o} on onClick={() => update<'settings'>('settings', { owners: settings.owners.filter((x) => x !== o) })}>{o} <span className="x">✕</span></Chip>)}</div>
          <div className="row"><input value={newOwner} onChange={(e) => setNewOwner(e.target.value)} placeholder="Outro nome" aria-label="Novo responsável" />
            <button className="btn btn-soft" aria-label="Adicionar responsável" onClick={() => { const v = newOwner.trim(); if (v) { update<'settings'>('settings', { owners: [...settings.owners, v] }); setNewOwner(''); } }}><Plus size={18} /></button></div>
          {(settings.skinProfile.length > 0 || settings.foodPrefs.length > 0) && (
            <>
              <span className="label">Contexto pessoal (só para listas e filtros)</span>
              <p className="small muted" style={{ margin: 0 }}>{[...settings.skinProfile, ...settings.foodPrefs].join(', ')}</p>
            </>
          )}
          </Fold>
        </>
      )}

      <h2 className="set-group">Conexões</h2>
      <FoldLink title="Integrações" icon={<Link2 size={19} />} testId="set-integracoes" onClick={() => nav('/integracoes')} summary="Relógio, treino, tarefas, agenda e arquivos" />
      {settings?.devAssist && <DevAssistSection />}

      <h2 className="set-group">Dados e aparelho</h2>
      <Fold title="Backup e restauração" icon={<Download size={19} />} testId="set-backup" summary={lastBackup ? `Último backup em ${new Date(lastBackup).toLocaleDateString('pt-BR')}` : 'Nenhum backup neste aparelho'}>
        <p className="small" style={{ marginTop: 4 }}>{lastBackup ? `Último backup: ${new Date(lastBackup).toLocaleDateString('pt-BR')}.` : 'Nenhum backup feito neste aparelho.'} No celular, o backup abre o compartilhamento para você guardar onde quiser.</p>
        <div className="row wrap">
          <Acao className="btn btn-ink btn-sm" onClick={() => exportBackup(false)} data-testid="backup-export"><Download size={16} />Fazer backup</Acao>
          <Acao className="btn btn-soft btn-sm" onClick={() => exportBackup(true)}><Download size={16} />Com fotos</Acao>
          <button className="btn btn-soft btn-sm" onClick={() => restoreInput.current?.click()}><Upload size={16} />Restaurar</button>
        </div>
        <input ref={restoreInput} type="file" accept="application/json,.json" hidden onChange={(e) => doRestore(e.target.files?.[0])} data-testid="restore-input" />
        <div className="row wrap" style={{ marginTop: 8 }}>
          <button className="btn btn-soft btn-sm" onClick={() => importInput.current?.click()}><FileUp size={16} />Importar arquivo de novo</button>
          <button className="btn btn-soft btn-sm" onClick={() => nav('/revisao')}>Revisar produtos</button>
        </div>
        <p className="tiny muted">Importar de novo não duplica nada: só entra o que ainda não existe.</p>
        <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={(e) => doImport(e.target.files?.[0])} />
      </Fold>
      <Fold title="Aparelho" icon={<Smartphone size={19} />} summary={installed ? 'Instalado como app' : 'Ainda não instalado'}>
        <div style={{ marginTop: 8 }}><Instalar /></div>
        <Acao className="btn btn-soft btn-sm" style={{ marginTop: 10 }} data-testid="check-update" onClick={async () => {
          const reg = await navigator.serviceWorker?.getRegistration();
          if (!reg) { location.reload(); return; }
          await reg.update().catch(() => undefined);
          if (reg.waiting || reg.installing) { toast('Atualizando…', undefined, 'default', { important: true }); reg.waiting?.postMessage({ type: 'SKIP_WAITING' }); setTimeout(() => location.reload(), 900); }
          else toast('Você já está na versão mais recente.', undefined, 'default', { important: true });
        }}>Procurar atualização</Acao>
        <p className="small" style={{ marginBottom: 0 }}>Armazenamento {persisted ? 'protegido contra limpeza automática' : 'comum (o navegador pode limpar se faltar espaço; mantenha a sincronização ou faça backups)'}.</p>
        <Acao className="btn btn-danger btn-sm" style={{ marginTop: 14 }} onClick={async () => {
          const ok = await ask({ title: 'Apagar os dados deste aparelho?', text: session ? 'Seus dados continuam na nuvem e voltam quando você entrar de novo. Alterações ainda não enviadas serão perdidas.' : 'Sem conta conectada, isso apaga tudo de forma definitiva. Faça um backup antes.', ok: 'Apagar daqui', danger: true });
          if (!ok) return;
          await signOut();
          await db.delete();
          location.reload();
        }}>Apagar dados deste aparelho</Acao>
      </Fold>
      <Fold title="Privacidade" icon={<ShieldCheck size={19} />} summary="O que é guardado e quem lê" testId="privacidade">
        <p className="small" style={{ marginTop: 0 }}>Seus registros ficam neste aparelho e, se você entrar com Google, numa nuvem em que cada conta só enxerga o que é dela. Quem administra o app tem acesso técnico ao banco.</p>
        <p className="small" style={{ marginBottom: 0 }}>Quando você usa a IA, o que é necessário para responder vai para o provedor do modelo (Anthropic, Google ou OpenAI). Integrações só valem se você ligar. <a className="lk" href="privacidade.html">Política de privacidade</a> - <a className="lk" href="termos.html" target="_blank" rel="noopener">Termos de uso</a></p>
        <span className="label">Inteligência artificial</span>
        <div className="chips"><Chip on={!settings?.semIA} onClick={() => void update<'settings'>('settings', { semIA: false })} testId="ia-ligada">Ligada</Chip><Chip on={!!settings?.semIA} onClick={() => void update<'settings'>('settings', { semIA: true })} testId="ia-desligada">Desligada</Chip></div>
        <p className="field-hint">Desligada, nada vai para os provedores de IA. O resto do app funciona igual.</p>
        {medicao && <Switch on={!settings?.semMedicao} label="Ajudar a melhorar a Rittu" hint="Conta só as áreas que você abre, nunca o que registra ou conversa." onChange={(v) => { void update<'settings'>('settings', { semMedicao: !v }); if (!v) void pararMedicao(); }} testId="medicao" />}
        {receberEmail !== undefined && <Switch on={receberEmail} label="Relatório do mês por e-mail" hint="Os números do seu mês e a leitura da IA, no dia 1. Vale também para novidades do app." onChange={(v) => { void mudarReceberEmail(v).catch((e) => toast(e.message, undefined, 'error')); }} testId="receber-email" />}
        {settings?.consent && <p className="small muted" style={{ marginBottom: 0 }}>Você autorizou o uso dos dados em {new Date(settings.consent.at).toLocaleDateString('pt-BR')}.</p>}
        {settings?.consent && (
          <Acao className="btn btn-soft btn-sm" style={{ marginTop: 10 }} data-testid="retirar-consentimento" onClick={async () => {
            if (!(await ask({ title: 'Retirar a autorização?', text: 'A IA e os lembretes param, as integrações são desconectadas e os links para profissionais são cancelados. Os registros ficam guardados até você excluir a conta.', ok: 'Retirar', danger: true }))) return;
            try { await retirarConsentimento(); } catch (e: any) { toast(e.message, undefined, 'error'); }
          }}>Retirar autorização</Acao>
        )}
        {session && (
          <Acao className="btn btn-danger btn-sm" style={{ marginTop: 14 }} data-testid="apagar-conta" onClick={async () => {
            if (!(await ask({ title: 'Excluir sua conta?', text: 'Apaga seus registros, fotos e documentos da nuvem e deste aparelho. Faça um backup antes, se quiser guardar.', ok: 'Continuar', danger: true }))) return;
            if (!(await ask({ title: 'Tem certeza?', text: 'Não dá para desfazer.', ok: 'Excluir definitivamente', danger: true }))) return;
            try {
              await apagarConta();
              await signOut().catch(() => undefined);
              await db.delete();
              location.reload();
            } catch (e: any) { toast(e.message, undefined, 'error'); }
          }}>Excluir minha conta</Acao>
        )}
      </Fold>
      <p className="tiny muted" style={{ textAlign: 'center' }}>Rittu 1.0</p>
      {confirmEl}
    </div>
  );
}
