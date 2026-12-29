import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

// Serviços do Ritual que precisam rodar no servidor:
//  - cron: a cada 5 min envia lembretes (inclui alarme de acordar e aviso de deitar)
//  - intervals_sync / cron de hora em hora: envia pedais planejados ao intervals.icu (que repassa ao MyWhoosh)
//    e corridas planejadas com alvo de FC (que o intervals manda ao Garmin, sem passar pelo MyWhoosh)
//    e traz atividades, sono, VFC e passos
//  - push_test: notificação de teste (usuária logada)
//  - vapid: chave pública para assinar notificações

/* erro:início — igual em todas as funções (tests/unit/errosServidor.test.ts). */
/** Recado escrito por nós para a pessoa ler. Qualquer outro erro é técnico: fica só no log. */
class Aviso extends Error {}
/** O que vai para a tela quando algo falha: nunca a mensagem crua do banco ou dos provedores. */
function paraTela(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (e instanceof Aviso) return m;
  console.error('erro', m.slice(0, 600));
  if (/402|credits are depleted|prepayment|billing|quota/i.test(m)) return 'Os créditos da IA acabaram. Recarregue no Google AI Studio (Faturamento) ou troque a chave no Supabase.';
  if (/429|rate limit|RESOURCE_EXHAUSTED/i.test(m)) return 'A IA atingiu o limite de uso por agora. Tente de novo em alguns minutos.';
  if (/503|overloaded|high demand/i.test(m)) return 'A IA está sobrecarregada agora. Tente de novo em instantes.';
  if (/cortada|MAX_TOKENS|sem JSON/i.test(m)) return 'A resposta da IA veio incompleta. Tente de novo; se repetir, me avise.';
  if (/API key not valid|invalid (x-)?api[- ]key|401/i.test(m)) return 'A chave da IA não foi aceita. Confira o segredo no Supabase.';
  const icu = m.match(/intervals\.icu respondeu \d+/);
  return icu ? `${icu[0]}. Tente de novo em instantes.` : 'Não consegui agora. Tente de novo em instantes.';
}
/* erro:fim */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS'
};
const J = { ...CORS, 'Content-Type': 'application/json' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: J });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const TZ = 'America/Sao_Paulo';
const APP_URL = 'https://app.rittuapp.com.br/';

async function secret(key: string) {
  const { data } = await admin.from('app_secrets').select('value').eq('key', key).maybeSingle();
  return data?.value as string | undefined;
}

/** Fuso da pessoa (o app grava o do aparelho); sem ele ou com valor inválido, o de Brasília. */
function fuso(tz: unknown): string {
  if (typeof tz !== 'string' || !tz) return TZ;
  try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); return tz; } catch { return TZ; }
}
async function fusoDe(userId: string): Promise<string> {
  const { data } = await admin.from('records').select('tz:data->>tz').eq('user_id', userId).eq('id', 'settings').eq('deleted', false).maybeSingle();
  return fuso((data as any)?.tz);
}
function nowParts(d = new Date(), tz = TZ) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1;
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute), weekday: wd };
}
const toMin = (t?: string) => (t && /^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : undefined);
const addDays = (k: string, n: number) => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function userRecords(userId: string, kinds: string[]) {
  const { data } = await admin.from('records').select('id, kind, data, deleted').eq('user_id', userId).in('kind', kinds).eq('deleted', false);
  return (data ?? []).map((r: any) => ({ id: r.id, kind: r.kind, ...r.data }));
}

function planFor(plans: any[], domain: string, date: string) {
  return plans.filter((p) => p.domain === domain && p.validFrom <= date).sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1))[0];
}

/* ---------------- Lembretes ---------------- */
/* posts:início */
/** Posts do LinkedIn: no dia, às 18h, se saiu; com 2 e 7 dias, ao meio-dia, os números. Mesma regra de src/domain/marca.ts. */
function lembretesDePosts(posts: any[], hoje: string): { key: string; at: number; title: string; body: string; url: string }[] {
  const dias = (d: string) => Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${d}T12:00:00Z`)) / 86400000);
  return posts.filter((p) => p.date).flatMap((p) => {
    const d = dias(p.date);
    if (p.status === 'agendado' && d === 0) return [{ key: `post-${p.id}`, at: 18 * 60, title: 'O post de hoje saiu?', body: p.title, url: '#/' }];
    if (p.status !== 'publicado' || (d !== 2 && d !== 7) || (p.semMedir ?? []).includes(d)) return [];
    if ((p.metrics && !p.medidas) || (p.medidas ?? []).some((m: any) => Date.parse(`${m.date}T12:00:00Z`) - Date.parse(`${p.date}T12:00:00Z`) >= d * 86400000)) return [];
    return [{ key: `post-${p.id}-${d}`, at: 12 * 60, title: `Post com ${d} dias no ar`, body: `${p.title}. Mande o print dos números.`, url: '#/' }];
  });
}
/* posts:fim */
interface Due { key: string; title: string; body: string; url: string; alarm?: boolean }

async function dueReminders(userId: string, now: ReturnType<typeof nowParts>, tz: string): Promise<Due[]> {
  const recs = await userRecords(userId, ['settings', 'plan', 'mtemplate', 'wtemplate', 'food', 'water', 'meal', 'skin', 'intake', 'intakelog', 'mood', 'task']);
  const settings = recs.find((r) => r.kind === 'settings') ?? {};
  const r = { enabled: true, meals: true, skin: true, classes: true, water: false, morning: '06:45', evening: '21:45', custom: [] as any[], ...(settings.reminders ?? {}) };
  if (!r.enabled) return [];
  // Módulo desligado não manda lembrete; no dia leve, só remédio, sono, aula, tarefa com hora e o que ela mesma criou.
  // No plano Grátis, só as áreas escolhidas (supabase/sql/planos.sql); sem resposta do banco, valem as ligadas.
  let abertas = (await admin.rpc('areas_abertas', { p_user: userId })).data as string[] | null;
  // Sem escolha feita, as 2 primeiras que ela já usava, como em areasDoPlano (src/domain/planos.ts).
  if (abertas && !abertas.length) abertas = (Array.isArray(settings.modules) ? settings.modules : ['treino', 'dieta']).filter((m: string) => m !== 'habitos' && m !== 'pauta').slice(0, 2);
  const tem = (m: string) => (abertas ? m === 'habitos' || abertas.includes(m) : !Array.isArray(settings.modules) || settings.modules.includes(m));
  const leve = settings.diaLeve === now.date;
  const out: (Due & { at: number })[] = [];
  const mealTimes = { cafe: '07:30', almoco: '12:30', lanche: '16:00', jantar: '20:00', ceia: '22:00', ...(settings.mealTimes ?? {}) };
  const skinTimes = { am: '07:00', pm: '21:30', ...(settings.skinTimes ?? {}) };
  const plans = recs.filter((x) => x.kind === 'plan');
  const today = recs.filter((x) => x.date === now.date);
  const foodName = (id: string) => recs.find((x) => x.kind === 'food' && x.id === id)?.name ?? '';

  // Sono: mesma conta de src/domain/sleep.ts
  if (r.sleep) {
    const sp = { wake: '06:00', hours: 8, latency: 15, alarm: true, bed: true, ...r.sleep };
    const wdOf = (k: string) => { const d = new Date(k + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; };
    const wakeFor = (k: string) => (wdOf(k) >= 6 && sp.weekendWake ? sp.weekendWake : sp.wake);
    const hrs = `${Math.floor(sp.hours)} h${sp.hours % 1 ? ` ${Math.round((sp.hours % 1) * 60)}` : ''}`;
    const wake = wakeFor(now.date);
    // Meta de deitar em etapas (bedGoal) manda no horário quando existe.
    const bedMin = toMin(sp.bedGoal) ?? (((toMin(wakeFor(addDays(now.date, 1)))! - sp.hours * 60 - sp.latency) % 1440) + 1440) % 1440;
    const bed = `${String(Math.floor(bedMin / 60)).padStart(2, '0')}:${String(bedMin % 60).padStart(2, '0')}`;
    if (sp.alarm) {
      const ids: string[] = planFor(plans, 'training', now.date)?.training?.[String(now.weekday)] ?? [];
      const tr = ids.map((id) => recs.find((x) => x.kind === 'wtemplate' && x.id === id)).filter(Boolean).map((t: any) => t.time ? `${t.name} às ${t.time}` : t.name);
      out.push({ key: 'wake', at: toMin(wake)!, alarm: true, title: `Bom dia. São ${wake}.`, body: [tr.length && tem('treino') ? `Hoje: ${tr.join(', ')}.` : '', tem('mente') ? 'O ritual da manhã está pronto.' : ''].filter(Boolean).join(' ') || 'Seu dia está no app.', url: tem('mente') ? '#/ritual/am' : '#/' });
    }
    if (sp.bed) out.push({ key: 'bed', at: bedMin - 15, title: `Deitar às ${bed}`, body: sp.bedGoal ? `Faltam 15 min. Tela longe e luz baixa: deitar no horário é o que mais protege o humor e o sono.` : `Faltam 15 min. Tela longe e luz baixa para dormir ${hrs} e acordar às ${wakeFor(addDays(now.date, 1))}.`, url: '#/' });
    // Treino da noite que terminou perto da hora de deitar: um aviso só, logo depois do treino, com o caminho mais curto até a cama.
    if (sp.bed && now.min >= 17 * 60) {
      const { data: ws } = await admin.from('records').select('data').eq('user_id', userId).eq('kind', 'workout').eq('deleted', false).eq('data->>date', now.date);
      const ends = (ws ?? []).map((x: any) => x.data).filter((w: any) => w?.startTime && w?.duration)
        .map((w: any) => nowParts(new Date(new Date(w.startTime).getTime() + w.duration * 60_000), tz).min);
      const end = ends.length ? Math.max(...ends) : undefined;
      // Só quando sobra menos de 2 h até deitar. O treino chega pela sincronização de hora em hora, então o aviso sai
      // na primeira rodada depois que ele aparece (e uma vez por dia), desde que ainda faltem 10 min para deitar.
      if (end != null && end <= bedMin && bedMin - end <= 120 && now.min >= end + 5 && now.min < bedMin - 10) {
        const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const left = bedMin - now.min;
        out.push({ key: 'bed-after-training', at: now.min, title: `Treino feito. Deitar às ${bed}`,
          body: left <= 60
            ? `Faltam ${left} min até deitar. Banho morno, jantar leve e a rotina da noite só com limpeza e hidratante.`
            : `O treino terminou às ${hm(end)}. Dá tempo de jantar com calma: banho morno, jantar leve e rotina da noite enxuta para deitar às ${bed}.`,
          url: '#/' });
      }
    }
  }
  if (r.morning && tem('mente') && !leve) out.push({ key: 'morning', at: toMin(r.morning)!, title: 'Ritual da manhã', body: 'Como acordou, o básico e o foco do dia. Uns 2 minutos.', url: '#/ritual/am' });
  if (r.evening && tem('mente') && !leve && !today.some((x) => x.kind === 'mood' && x.period === 'pm')) out.push({ key: 'evening', at: toMin(r.evening)!, title: 'Ritual da noite', body: 'Como foi, o resumo e o que leva para amanhã. Uns 2 minutos.', url: '#/ritual/pm' });
  // Remédios e vitaminas: no horário e, se ainda não marcou, de novo 1 h depois.
  if (r.meds !== false && tem('mente')) {
    const slots = new Map<string, string[]>();
    for (const it of recs.filter((x) => x.kind === 'intake' && x.active)) {
      if (it.createdAt && new Date(it.createdAt).toISOString().slice(0, 10) > now.date) continue;
      if (it.freq === 'semanal' && !(it.days ?? []).includes(now.weekday)) continue;
      if (it.freq === 'intervalo') {
        const gap = it.startDate && it.everyDays ? Math.round((Date.parse(now.date + 'T12:00:00Z') - Date.parse(it.startDate + 'T12:00:00Z')) / 86400000) : -1;
        if (gap < 0 || gap % it.everyDays !== 0) continue;
      }
      for (const t of it.times ?? []) {
        if (today.some((x) => x.kind === 'intakelog' && x.itemId === it.id && x.slot === t)) continue;
        slots.set(t, [...(slots.get(t) ?? []), it.alias || it.name]);
      }
    }
    for (const [t, names] of slots) {
      const at = toMin(t);
      if (at == null) continue;
      out.push({ key: `dose-${t}`, at, title: `Hora de tomar, ${t}`, body: names.join(', '), url: '#/mente' });
      out.push({ key: `dose-${t}-late`, at: at + 60, title: 'Ainda não marcado', body: `${names.join(', ')} (${t}). Tomou? Marque no app.`, url: '#/mente' });
    }
  }
  if (r.meals && tem('dieta') && !leve) {
    const fp = planFor(plans, 'food', now.date)?.food?.[String(now.weekday)] ?? {};
    for (const mt of settings.mealTypes ?? []) {
      const at = toMin(mealTimes[mt.id]);
      if (at == null) continue;
      if (today.some((x) => x.kind === 'meal' && x.mealType === mt.id && x.items?.length)) continue;
      const tpl = fp[mt.id] ? recs.find((x) => x.kind === 'mtemplate' && x.id === fp[mt.id]) : undefined;
      if (!tpl && !['cafe', 'almoco', 'jantar'].includes(mt.id)) continue;
      out.push({ key: `meal-${mt.id}`, at, title: `${mt.label}, ${mealTimes[mt.id]}`, body: tpl ? tpl.items.map((i: any) => `${foodName(i.foodId)} ${i.portion}`).join(', ') : 'Toque para registrar.', url: `#/alimentacao/refeicao?m=${mt.id}` });
    }
  }
  if (r.skin && tem('pele') && !leve) {
    for (const p of ['am', 'pm'] as const) {
      if (today.some((x) => x.kind === 'skin' && x.period === p)) continue;
      out.push({ key: `skin-${p}`, at: toMin(skinTimes[p])!, title: p === 'am' ? 'Pele da manhã' : 'Pele da noite', body: 'Sua rotina do dia está no app.', url: `#/pele?p=${p}` });
    }
  }
  if (r.classes && tem('treino')) {
    const ids: string[] = planFor(plans, 'training', now.date)?.training?.[String(now.weekday)] ?? [];
    for (const id of ids) {
      const t = recs.find((x) => x.kind === 'wtemplate' && x.id === id);
      const at = toMin(t?.time);
      if (!t || at == null) continue;
      out.push({ key: `class-${id}`, at: at - 60, title: `${t.name}`, body: `Começa às ${t.time}. Hora de se preparar.`, url: '#/treino' });
    }
  }
  if (r.water && settings.waterGoalMl && tem('dieta') && !leve) {
    const ml = today.filter((x) => x.kind === 'water').reduce((a: number, w: any) => a + (w.ml ?? 0), 0);
    for (const h of [10, 12, 14, 16, 18]) {
      const expected = Math.round((settings.waterGoalMl * (h - 7)) / 13);
      if (ml < expected * 0.8) out.push({ key: `water-${h}`, at: h * 60, title: 'Água', body: `${(ml / 1000).toLocaleString('pt-BR')} L até agora, de ${(settings.waterGoalMl / 1000).toLocaleString('pt-BR')} L.`, url: '#/alimentacao' });
    }
  }
  // Tarefas com horário no dia planejado (anotadas no celular ou na captura rápida do PC).
  if (tem('tarefas')) for (const t of recs.filter((x) => x.kind === 'task' && x.status === 'pendente' && x.plannedDate === now.date && x.remindAt)) {
    const at = toMin(t.remindAt);
    if (at != null) out.push({ key: `task-${t.id}`, at, title: t.title, body: t.nextStep ? `Próximo passo: ${t.nextStep}` : `Marcado para ${t.remindAt}.`, url: '#/listas' });
  }
  if (r.posts !== false && tem('carreira') && !leve) {
    // Sem as imagens: elas pesam e o lembrete não usa.
    const { data: ps } = await admin.from('records').select('id, title:data->title, status:data->status, date:data->date, metrics:data->metrics, medidas:data->medidas, semMedir:data->semMedir')
      .eq('user_id', userId).eq('kind', 'post').eq('deleted', false).gte('data->>date', addDays(now.date, -7)).lte('data->>date', now.date);
    out.push(...lembretesDePosts(ps ?? [], now.date));
  }
  // O profissional devolveu o plano pelo link: avisa uma vez, quando chega.
  const { data: chegou } = await admin.from('links_profissional').update({ avisado: true }).eq('user_id', userId).eq('avisado', false).not('devolvido_em', 'is', null).is('cancelado_em', null).select('id, para, devolvido_por');
  for (const l of chegou ?? []) out.push({ key: `link-${l.id}`, at: now.min, title: 'Seu plano chegou', body: `${l.devolvido_por || l.para || 'O profissional'} respondeu pelo link.`, url: '#/' });
  for (const c of r.custom ?? []) {
    if (c.days?.length && !c.days.includes(now.weekday)) continue;
    const at = toMin(c.time);
    if (at != null) out.push({ key: `custom-${c.id}`, at, title: c.label, body: c.note ?? '', url: '#/' });
  }
  // janela de 10 min para tolerar atrasos do agendador
  return out.filter((d) => d.at <= now.min && now.min < d.at + 10);
}

async function sendReminders() {
  const pub = await secret('vapid_public');
  const priv = await secret('vapid_private');
  if (!pub || !priv) return { sent: 0 };
  webpush.setVapidDetails('mailto:ritual@users.noreply.github.com', pub, priv);
  const { data: subs } = await admin.from('push_subs').select('*');
  const byUser = new Map<string, any[]>();
  for (const s of subs ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  let sent = 0;
  for (const [userId, list] of byUser) {
    const tz = await fusoDe(userId);
    const now = nowParts(new Date(), tz);
    const due = await dueReminders(userId, now, tz);
    for (const d of due) {
      const { error } = await admin.from('push_sent').insert({ user_id: userId, key: d.key, day: now.date });
      if (error) continue; // já enviado hoje
      for (const s of list) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: d.title, body: d.body, url: APP_URL + d.url, tag: d.key, alarm: !!d.alarm }), { TTL: d.alarm ? 900 : 1800, urgency: d.alarm ? 'high' : 'normal' });
          sent++;
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint);
        }
      }
    }
  }
  return { sent };
}

/* ---------------- intervals.icu (ponte com MyWhoosh e Garmin) ---------------- */
const SPORT: Record<string, string> = {
  Ride: 'mod:ciclismo', VirtualRide: 'mod:ciclismo', GravelRide: 'mod:ciclismo', MountainBikeRide: 'mod:ciclismo',
  Run: 'mod:corrida', VirtualRun: 'mod:corrida', TrailRun: 'mod:corrida', Walk: 'mod:caminhada', Hike: 'mod:caminhada',
  Swim: 'mod:natacao', OpenWaterSwim: 'mod:natacao', WeightTraining: 'mod:musculacao', Workout: 'mod:musculacao', Yoga: 'mod:yoga'
};
/* esportes:início (mesma tabela de src/domain/esportes.ts) */
const DO_RELOGIO: Record<string, string> = {
  tennis: 'Tênis', tabletennis: 'Tênis de mesa', padel: 'Padel', pickleball: 'Pickleball', squash: 'Squash', badminton: 'Badminton', golf: 'Golfe',
  soccer: 'Futebol', football: 'Futebol', basketball: 'Basquete', volleyball: 'Vôlei', handball: 'Handebol', rugby: 'Rugby', americanfootball: 'Futebol americano', baseball: 'Beisebol',
  rowing: 'Remo', virtualrow: 'Remo', kayaking: 'Canoagem', canoeing: 'Canoagem', standuppaddling: 'Stand up paddle', standuppaddleboarding: 'Stand up paddle', surfing: 'Surfe', kitesurf: 'Kitesurf', kitesurfing: 'Kitesurf',
  rockclimbing: 'Escalada', boxing: 'Boxe', mixedmartialarts: 'MMA', crossfit: 'CrossFit', pilates: 'Pilates', highintensityintervaltraining: 'HIIT', hiit: 'HIIT', dance: 'Dança',
  skateboard: 'Skate', inlineskate: 'Patinação', inlineskating: 'Patinação', iceskate: 'Patinação', iceskating: 'Patinação', horsebackriding: 'Hipismo', alpineski: 'Esqui e snowboard', alpineskiing: 'Esqui e snowboard', snowboard: 'Esqui e snowboard', snowboarding: 'Esqui e snowboard',
  trailrun: 'Corrida de trilha', hike: 'Trilha', hiking: 'Trilha'
};
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Só usa um esporte que a pessoa já tem na lista dela; senão, vale o padrão de SPORT. */
function modalidadeDoRelogio(tipo: string | undefined, mods: { id: string; name?: string; archived?: boolean }[]): string | undefined {
  const nome = DO_RELOGIO[String(tipo ?? '').toLowerCase().replace(/[^a-z]/g, '')];
  return nome && mods.find((m) => !m.archived && semAcento(m.name ?? '') === semAcento(nome))?.id;
}
/* esportes:fim */
const num = (...v: any[]) => { for (const x of v) if (typeof x === 'number' && !Number.isNaN(x)) return x; return undefined; };
const round1 = (x?: number) => (x == null ? undefined : Math.round(x * 10) / 10);

/** Texto de treino no formato do intervals.icu: cada bloco vira "- 10m 55%" (percentual do FTP). */
function workoutText(t: any) {
  // Duração em minutos e segundos ("30s", "1m30s"): intervalos curtos não podem virar 1 minuto.
  const dur = (min: number) => { const secs = Math.max(5, Math.round(min * 60)); const m = Math.floor(secs / 60), r = secs % 60; return `${m ? `${m}m` : ''}${r ? `${r}s` : ''}`; };
  return (t.steps ?? []).map((s: any) => `${s.label}\n- ${dur(Number(s.minutes))} ${Math.round(s.pct)}%`).join('\n\n');
}

/* runWorkout:início — corrida no relógio. Bloco puro, testado em tests/unit/runWorkout.test.ts (o teste lê este trecho). */
// O intervals.icu não entende FC em bpm absoluto no texto do treino: entende % da FC máxima ("70-76% HR") e zonas ("Z2 HR").
// Por isso o alvo escrito pela treinadora ("FC 135-148 bpm", "abaixo de 145 bpm", "Z2") vira % da FC máxima da corrida
// configurada no intervals; o Garmin recebe de volta a faixa em bpm e avisa quando ela sai dela.
interface RunHr { maxHr: number; zones?: number[] }
const RUN_HR_MIN = 60, RUN_HR_MAX = 230;
function runHrRange(raw: string, hr: RunHr): [number, number] | 'zona' | undefined {
  const t = raw.toLowerCase().replace(/[–—]/g, '-');
  const ok = (n: number) => n >= RUN_HR_MIN && n <= RUN_HR_MAX;
  const fc = /\bfc\b|bpm|batimento|frequ[eê]ncia card/.test(t);
  if (fc) {
    const r = t.match(/(\d{2,3})\s*(?:-|a|até|ate|e)\s*(\d{2,3})/);
    if (r && ok(+r[1]) && ok(+r[2]) && +r[1] < +r[2]) return [+r[1], +r[2]];
    const up = t.match(/(?:abaixo d[eo]|at[eé]|menos de|menor que|no m[aá]ximo|m[aá]x(?:imo)?\.?|<|≤)\s*(\d{2,3})/);
    if (up && ok(+up[1])) return [Math.round(hr.maxHr * 0.5), +up[1]];
    const lo = t.match(/(?:acima d[eo]|mais de|maior que|no m[ií]nimo|>|≥)\s*(\d{2,3})/);
    if (lo && ok(+lo[1])) return [+lo[1], Math.min(hr.maxHr, +lo[1] + 12)];
  }
  if (/\bz(?:ona)?\s*[1-5]\b/.test(t)) return 'zona';
  return undefined;
}
/** Alvo de FC de um bloco no formato do intervals ("69.6-76.3% HR" ou "Z2 HR"), ou nada (bloco livre, por esforço). */
function runHrTarget(step: { label?: string; target?: string }, hr: RunHr): string | undefined {
  for (const txt of [step.target ?? '', step.label ?? '']) {
    const r = runHrRange(txt, hr);
    if (!r) continue;
    if (r === 'zona') {
      const z = txt.toLowerCase().replace(/[–—]/g, '-').match(/\bz(?:ona)?\s*([1-5])(?:\s*(?:-|a|e)\s*z?(?:ona)?\s*([1-5]))?\b/)!;
      const a = +z[1], b = z[2] ? +z[2] : a;
      if (a === b || !hr.zones?.length) return `Z${a} HR`;
      const lo = a === 1 ? Math.round(hr.maxHr * 0.5) : hr.zones[a - 2] + 1, hi = hr.zones[Math.min(b, hr.zones.length) - 1];
      return lo < hi ? `${pctHr(lo, hr)}-${pctHr(hi, hr)}% HR` : `Z${a} HR`;
    }
    return `${pctHr(r[0], hr)}-${pctHr(r[1], hr)}% HR`;
  }
  return undefined;
}
// Arredonda para cima na 1ª casa: o intervals converte de volta truncando, e assim o relógio recebe o bpm exato.
const pctHr = (bpm: number, hr: RunHr) => String(Math.ceil((bpm / hr.maxHr) * 1000 - 1e-9) / 10);
/** Nome curto do bloco para a tela do relógio: sem parênteses, números, zonas ou o alvo escrito (o alvo vai à parte). */
function runStepName(label: string) {
  let s = String(label ?? '').split(/[(:;,/·]| - /)[0];
  s = s.split(/\b(?:fc|bpm|mantendo|ritmo|pace|esfor[cç]o|zona|z\d|rpe|abaixo|acima|at[eé])\b/i)[0];
  s = s.replace(/\d+([.,]\d+)?\s*(min|km\/h|km|bpm|x|s)?\b/gi, ' ').replace(/\s{2,}/g, ' ').trim().replace(/\s+(de|da|do|em|a|com|e|no|na)$/i, '').trim();
  return (s ? s[0].toUpperCase() + s.slice(1) : 'Bloco').slice(0, 32);
}
const runDur = (min: number) => { const secs = Math.max(5, Math.round(min * 60)); const m = Math.floor(secs / 60), r = secs % 60; return `${m ? `${m}m` : ''}${r ? `${r}s` : ''}`; };
/** Texto do treino de corrida: repetições seguidas viram "Nx", cada bloco com nome, duração e faixa de FC. */
function runWorkoutText(steps: { label: string; minutes: number; target?: string }[], hr: RunHr) {
  const lines = steps.filter((s) => Number(s.minutes) > 0).map((s) => `- ${runStepName(s.label)} ${runDur(Number(s.minutes))}${(() => { const t = runHrTarget(s, hr); return t ? ` ${t}` : ''; })()}`);
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    let best = { len: 1, reps: 1 };
    for (let len = 1; len <= 3 && i + len * 2 <= lines.length; len++) {
      let reps = 1;
      while (i + (reps + 1) * len <= lines.length && lines.slice(i + reps * len, i + (reps + 1) * len).every((l, k) => l === lines[i + k])) reps++;
      if (reps > 1 && reps * len > best.reps * best.len) best = { len, reps };
    }
    if (best.reps > 1) out.push(`${best.reps}x\n${lines.slice(i, i + best.len).join('\n')}`);
    else out.push(lines[i]);
    i += best.reps * best.len;
  }
  return out.join('\n\n');
}
/* runWorkout:fim */

/* nutriWellness:início — alimentação, água e café do dia no wellness do intervals.icu (o Aura lê de lá).
   Bloco puro, testado em tests/unit/nutriWellness.test.ts (o teste lê este trecho). Mesma conta de porções do app (src/domain/nutrition.ts). */
const NW_ALIAS: Record<string, string> = { un: 'un', unidade: 'un', unidades: 'un', fatia: 'fatia', fatias: 'fatia', colher: 'colher', colheres: 'colher', copo: 'copo', copos: 'copo', porcao: 'porcao', porcoes: 'porcao' };
/** Código do campo personalizado de cafeína (mg) criado no wellness do intervals.icu. */
const NW_CAFFEINE_FIELD = 'Caffeine';
/** Marca do erro de quem ficou sem o campo: aí não adianta insistir nos outros dias da mesma rodada. */
const NW_SEM_CAMPO = 'campo de cafeína indisponível';
const nwNorm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function nwPortion(label: string): { q: number; unit: string } | null {
  const m = nwNorm(label).match(/^(\d+(?:[.,]\d+)?)\s*([a-z]+)/);
  if (!m) return null;
  const raw = m[2].replace(/\.$/, '');
  return { q: Number(m[1].replace(',', '.')), unit: raw === 'g' ? 'g' : NW_ALIAS[raw] ?? raw };
}
function nwGrams(food: any, portion: string, explicit?: number): number | undefined {
  if (explicit && explicit > 0) return explicit;
  if (!food) return undefined;
  const exact = (food.measures ?? []).find((m: any) => nwNorm(m.label) === nwNorm(portion));
  if (exact) return exact.grams;
  const p = nwPortion(portion);
  if (!p) return undefined;
  if (p.unit === 'g') return p.q;
  for (const m of food.measures ?? []) {
    const mp = nwPortion(m.label);
    if (mp && mp.unit === p.unit && mp.q > 0) return (m.grams / mp.q) * p.q;
  }
  return undefined;
}
/** Totais do dia nos campos do wellness do intervals.icu. Só entra o que ela registrou: sem refeição, sem calorias. */
function nutriWellness(date: string, recs: any[]): Record<string, number> {
  const foods = new Map(recs.filter((r) => r.kind === 'food').map((r) => [r.id, r]));
  const out: Record<string, number> = {};
  const meals = recs.filter((r) => r.kind === 'meal' && r.date === date);
  if (meals.length) {
    let kcal = 0, p = 0, c = 0, f = 0, contados = 0;
    for (const m of meals) for (const it of m.items ?? []) {
      const food: any = foods.get(it.foodId);
      if (!food?.n) continue;
      const g = nwGrams(food, String(it.portion ?? ''), it.grams);
      if (g == null) continue;
      const k = g / 100;
      contados++;
      kcal += food.n.kcal * k; p += food.n.p * k; c += food.n.c * k; f += food.n.f * k;
    }
    // Sem nenhum item calculável não vai zero: um zero apagaria o que o intervals.icu já tem.
    if (contados) {
      out.kcalConsumed = Math.round(kcal);
      out.carbohydrates = Math.round(c * 10) / 10;
      out.protein = Math.round(p * 10) / 10;
      out.fatTotal = Math.round(f * 10) / 10;
    }
  }
  const water = recs.filter((r) => r.kind === 'water' && r.date === date);
  if (water.length) out.hydrationVolume = Math.round(water.reduce((a, w) => a + (Number(w.ml) || 0), 0) / 10) / 100; // litros
  const caf = recs.filter((r) => r.kind === 'caffeine' && r.date === date);
  if (caf.length) out[NW_CAFFEINE_FIELD] = Math.round(caf.reduce((a, x) => a + (Number(x.mg) || 0), 0));
  return out;
}
/** Só os campos que mudaram em relação ao que o intervals.icu já tem. */
function nutriDiff(want: Record<string, number>, have: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(want)) { const h = have?.[k]; if (typeof h !== 'number' || Math.abs(h - v) > 0.001) out[k] = v; }
  return out;
}
/** Envia a cafeína do dia. O campo é personalizado e não vem de fábrica: se a conta ainda não tem (ou foi apagado),
    cria uma vez, privado, e envia de novo. Vale para qualquer pessoa que conecte o intervals.icu. */
async function enviarCafeina(call: (path: string, init?: any) => Promise<any>, date: string, mg: number): Promise<void> {
  const enviar = () => call(`wellness/${date}`, { method: 'PUT', body: JSON.stringify({ [NW_CAFFEINE_FIELD]: mg }) });
  try { await enviar(); return; } catch (e) { if (!/ 422: .*unrecognized wellness field/is.test(String(e))) throw e; }
  try {
    const itens: any[] = (await call('custom-item')) ?? [];
    if (!itens.some((i) => i?.type === 'INPUT_FIELD' && i?.content?.code === NW_CAFFEINE_FIELD)) {
      await call('custom-item', { method: 'POST', body: JSON.stringify({ type: 'INPUT_FIELD', visibility: 'PRIVATE', name: 'Cafeína', description: 'Cafeína do dia em mg, enviada pelo Ritual', content: { code: NW_CAFFEINE_FIELD, type: 'numeric', units: 'mg' } }) });
    }
    await enviar();
  } catch (e) { throw new Error(`${NW_SEM_CAMPO}: ${String(e)}`); }
}
/* nutriWellness:fim */

/* icuMap:início — conversões entre o Ritual e o intervals.icu. Bloco puro, testado em tests/unit/icuMap.test.ts (o teste lê este trecho).
   Escalas subjetivas do intervals.icu: 1 a 4, sempre 1 = melhor e 4 = pior (fadiga, estresse, humor, motivação, dor). */
/** Check-in da manhã (ou, sem ele, o da noite do mesmo dia) vira fadiga, estresse e humor no wellness.
   Humor só do lado de baixo: a escala dela vai de depressão a euforia, e euforia não é "ótimo" na escala do intervals. */
function moodToIcu(date: string, moods: any[]): Record<string, number> {
  const m = moods.find((x) => x.date === date && x.period === 'am') ?? moods.find((x) => x.date === date && x.period === 'pm');
  if (!m) return {};
  const out: Record<string, number> = {};
  // Corpo: ela responde nas próprias escalas do intervals.icu, então vai como está.
  for (const k of ['sleepQuality', 'soreness', 'fatigue', 'stress', 'motivation', 'injury']) if (m[k] >= 1 && m[k] <= 4) out[k] = m[k];
  // Check-ins sem a pergunta de fadiga (os antigos e o da noite) usam a energia ou como acordou.
  const e = typeof m.energy === 'number' ? m.energy : undefined; // 0 (sem energia) a 4
  if (out.fatigue == null) {
    if (e != null) out.fatigue = e >= 4 ? 1 : e >= 3 ? 2 : e >= 2 ? 3 : 4;
    else if (m.wake === 'descansada') out.fatigue = 1;
    else if (m.wake === 'cansada') out.fatigue = 3;
  }
  const md = typeof m.mood === 'number' ? m.mood : undefined; // -3 (depressão) a +3 (euforia)
  if (md != null && md < 0) out.mood = md <= -2 ? 4 : 3;
  // Versão geral do check-in: mente de 1 (difícil) a 5 (ótima). Quem acompanha oscilação não tem esse campo.
  if (md == null && m.mente >= 1 && m.mente <= 5) out.mood = Math.min(4, 6 - m.mente);
  return out;
}
/** Fase do ciclo estimada para um dia, pela mesma conta do app (src/domain/cycle.ts): folicular, ovulando ou lútea.
   Menstruação não entra aqui: só vai o que ela marcou. Sem estimativa com anticoncepcional hormonal ou ciclo atrasado. */
function cycleEstimate(date: string, bleed: string[], cfg: any): string | undefined {
  if (cfg?.hormonalContraception) return undefined;
  const diff = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);
  const days = [...new Set(bleed)].sort();
  const starts: string[] = [];
  for (const d of days) if (!starts.length || diff(d, starts[starts.length - 1]) >= 10 && !days.some((x) => x < d && diff(d, x) < 10)) starts.push(d);
  const start = [...starts].reverse().find((x) => x <= date);
  if (!start) return undefined;
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : undefined);
  const len = avg(starts.slice(1).map((x, i) => diff(x, starts[i])).filter((n) => n >= 18 && n <= 45).slice(-6)) ?? cfg?.typicalLength ?? 28;
  const set = new Set(days);
  const runs = starts.map((x) => { let n = 0; while (set.has(new Date(Date.parse(`${x}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10))) n++; return n; }).filter((n) => n > 0).slice(-6);
  const period = avg(runs) ?? cfg?.typicalPeriod ?? 5;
  const day = diff(date, start) + 1;
  const ovu = len - 14;
  if (day <= period || day > len + 3) return undefined;
  return day < ovu - 1 ? 'FOLLICULAR' : day <= ovu + 1 ? 'OVULATING' : 'LUTEAL';
}
/** Campos extras do wellness que vêm do relógio pelo intervals.icu. */
function wellnessExtras(w: any): Record<string, any> {
  const n = (v: any) => (typeof v === 'number' && !Number.isNaN(v) ? v : undefined);
  const out: Record<string, any> = {
    spO2: n(w.spO2), sleepingHR: n(w.avgSleepingHR), respiration: n(w.respiration), vo2max: n(w.vo2max), bodyFat: n(w.bodyFat),
    systolic: n(w.systolic), diastolic: n(w.diastolic), glucose: n(w.bloodGlucose), sleepQuality: n(w.sleepQuality), rampRate: n(w.rampRate),
    soreness: n(w.soreness), motivation: n(w.motivation), injury: n(w.injury),
    cyclePhase: typeof w.menstrualPhase === 'string' ? w.menstrualPhase : undefined,
    cyclePhasePredicted: typeof w.menstrualPhasePredicted === 'string' ? w.menstrualPhasePredicted : undefined
  };
  for (const k of Object.keys(out)) if (out[k] == null) delete out[k];
  return out;
}
/** Métricas extras do treino calculadas pelo intervals.icu: zonas (minutos), desacoplamento, eficiência, FTP estimado, carboidrato gasto. */
function activityExtras(a: any): Record<string, any> {
  const n = (v: any) => (typeof v === 'number' && !Number.isNaN(v) ? v : undefined);
  const out: Record<string, any> = {};
  if (Array.isArray(a.icu_zone_times) && a.icu_zone_times.length) {
    out.zones = Object.fromEntries(a.icu_zone_times.filter((z: any) => z?.id && /^Z\d$/.test(z.id)).map((z: any) => [z.id, Math.round((Number(z.secs) || 0) / 60)]));
  }
  if (Array.isArray(a.icu_hr_zone_times) && a.icu_hr_zone_times.length) out.hrZones = Object.fromEntries(a.icu_hr_zone_times.map((s: any, i: number) => [`Z${i + 1}`, Math.round((Number(s) || 0) / 60)]));
  const dec = n(a.decoupling); if (dec != null) out.decoupling = Math.round(dec * 10) / 10;
  const ef = n(a.icu_efficiency_factor); if (ef != null) out.ef = Math.round(ef * 100) / 100;
  const eftp = n(a.icu_rolling_ftp); if (eftp) out.eftp = Math.round(eftp);
  const carbs = n(a.carbs_used); if (carbs) out.carbsUsed = Math.round(carbs);
  const strain = n(a.strain_score); if (strain != null) out.strain = Math.round(strain);
  return out;
}
/** Melhores potências (5 s, 1, 5, 20 e 60 min) de uma curva do intervals.icu. */
function bestPower(curve: any): Record<string, number> {
  const out: Record<string, number> = {};
  const secs: number[] = curve?.secs ?? [], vals: number[] = curve?.values ?? [];
  for (const [label, t] of [['5s', 5], ['1min', 60], ['5min', 300], ['20min', 1200], ['60min', 3600]] as const) {
    const i = secs.indexOf(t);
    if (i >= 0 && vals[i]) out[label] = Math.round(vals[i]);
  }
  return out;
}
/** Peso de cada dia: o da pesagem ou, sem ela, o último registrado. 'carried' marca o repetido, que não é pesagem.
    'sent' são os pesos repetidos que já foram enviados para o dia. */
function dayWeight(my: any, have: any, last: number | undefined, sent: number[] = []): { kg?: number; carried?: boolean } {
  const real = Number(my?.weight);
  const theirs = typeof have?.weight === 'number' ? have.weight : undefined;
  if (real > 20 && real < 400) return my.weightManual || theirs == null ? { kg: Math.round(real * 10) / 10 } : {};
  // O que já está lá só é trocado se foi um peso repetido por aqui.
  if (last != null && (theirs == null || sent.includes(theirs))) return { kg: last, carried: true };
  return {};
}
/** Comentário do treino como mensagem na atividade: o que ela escreveu, com a marca do Ritual. */
function activityComment(w: any): string | undefined {
  const parts = [w.feeling, w.note].map((x: any) => String(x ?? '').trim()).filter(Boolean);
  return parts.length ? `Ritual: ${parts.join(' - ')}` : undefined;
}
/** O que ela comeu no treino vai numa mensagem própria: pode ser anotado depois do comentário. */
function fuelComment(w: any): string | undefined {
  const t = String(w.fuel ?? '').trim();
  return t ? `Ritual, no treino: ${t}${Number(w.carbsIn) > 0 ? ` (${Math.round(w.carbsIn)} g de carboidrato)` : ''}` : undefined;
}
/** Atividade do intervals.icu de um treino: pelo id ou, numa aula que recebeu os dados do relógio, pelo horário (5 min). */
function activityFor(id: string, data: any, activities: any[]): any {
  const byId = activities.find((a) => `workout:icu:${a.id}` === id);
  if (byId) return byId;
  const t = Date.parse(data?.startTime ?? '');
  if (Number.isNaN(t)) return undefined;
  return activities.find((a) => a.source !== 'STRAVA' && Math.abs(Date.parse(a.start_date ?? a.start_date_local ?? '') - t) < 5 * 60_000);
}
/* icuMap:fim */

/** Registros de alimentação, água e café a partir de uma data, com os alimentos usados neles.
    Filtrar por data e por alimento evita o corte de 1.000 linhas por consulta, que deixaria a soma incompleta. */
async function nutriRecords(userId: string, oldest: string) {
  const base = () => admin.from('records').select('id, kind, data').eq('user_id', userId).eq('deleted', false);
  const dia = await base().in('kind', ['meal', 'water', 'caffeine']).gte('data->>date', oldest);
  if (dia.error) throw new Error(dia.error.message);
  const ids = [...new Set((dia.data ?? []).flatMap((r: any) => (r.data?.items ?? []).map((i: any) => i.foodId)).filter(Boolean))];
  const foods = ids.length ? await base().eq('kind', 'food').in('id', ids) : { data: [], error: null };
  if (foods.error) throw new Error(foods.error.message);
  return [...(dia.data ?? []), ...(foods.data ?? [])].map((r: any) => ({ id: r.id, kind: r.kind, ...r.data }));
}

async function syncIntervals(userId: string, days = 14) {
  const { data: sec } = await admin.from('user_secrets').select('secret, meta').eq('user_id', userId).eq('provider', 'intervals').maybeSingle();
  if (!sec) return { error: 'Chave do intervals.icu não cadastrada.' };
  const auth = 'Basic ' + btoa(`API_KEY:${sec.secret}`);
  const athlete = sec.meta?.athleteId || '0';
  const today = nowParts(new Date(), await fusoDe(userId)).date;
  const oldest = addDays(today, -days);
  const call = async (path: string, init: RequestInit = {}) => {
    const r = await fetch(path.startsWith('/') ? `https://intervals.icu/api/v1${path}` : `https://intervals.icu/api/v1/athlete/${athlete}/${path}`, { ...init, headers: { authorization: auth, accept: 'application/json', 'content-type': 'application/json', ...(init.headers ?? {}) } });
    if (r.status === 401 || r.status === 403) throw new Aviso('O intervals.icu recusou a chave. Confira a chave e o ID de atleta.');
    if (!r.ok) throw new Error(`intervals.icu respondeu ${r.status}: ${(await r.text()).slice(0, 160)}`);
    const txt = await r.text();
    return txt ? JSON.parse(txt) : null;
  };

  // 0) O FTP do Ritual é a referência: os blocos em % viram watts no MyWhoosh a partir do FTP do intervals.
  const recs0 = await userRecords(userId, ['settings']);
  const ftp = Number(recs0.find((x) => x.kind === 'settings')?.ftp) || 0;
  let ftpSynced: number | undefined;
  const ss: any[] = (await call('sport-settings')) ?? [];
  // FC máxima da corrida (Ajustes do intervals): base dos alvos de FC que vão ao Garmin.
  const runSet = ss.find((x) => (x.types ?? []).includes('Run'));
  const runHr: RunHr | undefined = Number(runSet?.max_hr) > 100 ? { maxHr: Number(runSet.max_hr), zones: Array.isArray(runSet.hr_zones) ? runSet.hr_zones.map(Number) : undefined } : undefined;
  if (ftp > 50) {
    const ride = ss.find((x) => (x.types ?? []).includes('VirtualRide') || (x.types ?? []).includes('Ride'));
    if (ride && ride.ftp !== ftp) { await call(`sport-settings/${ride.id}`, { method: 'PUT', body: JSON.stringify({ ftp }) }); ftpSynced = ftp; }
  }

  // 1) Envia os pedais (o intervals repassa ao MyWhoosh) e as corridas (o intervals repassa ao Garmin) dos próximos 7 dias.
  const recs = await userRecords(userId, ['plan', 'wtemplate', 'skip', 'extra']);
  const plans = recs.filter((x) => x.kind === 'plan');
  // Treinos do dia: plano semanal + avulsos combinados com a treinadora para aquela data.
  const dayIds = (d: string) => {
    const wd = ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
    const base: string[] = planFor(plans, 'training', d)?.training?.[String(wd)] ?? [];
    const add = recs.filter((x) => x.kind === 'extra' && x.date === d).map((x) => String(x.ref));
    return Array.from(new Set([...base, ...add]));
  };
  const events: any[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    for (const id of dayIds(d)) {
      const t = recs.find((x) => x.kind === 'wtemplate' && x.id === id);
      if (!t || recs.some((x) => x.kind === 'skip' && x.date === d && x.ref === id)) continue;
      // Pedal: blocos em % do FTP, vai ao MyWhoosh. Corrida: blocos com alvo de FC, vai ao relógio como treino de corrida
      // (tipo Run, que o MyWhoosh não pega). Corrida antiga pode ter os blocos em 'steps'; a nova guarda em 'runSteps'.
      if (t.modalityId === 'mod:ciclismo' && t.steps?.length) {
        events.push({ category: 'WORKOUT', type: 'VirtualRide', start_date_local: `${d}T00:00:00`, name: t.name, description: workoutText(t), external_id: `ritual:${d}:${id}`, moving_time: t.steps.reduce((a: number, s: any) => a + s.minutes * 60, 0) });
      } else if (t.modalityId === 'mod:corrida' && runHr) {
        const rs: any[] = t.runSteps?.length ? t.runSteps : t.steps ?? [];
        if (!rs.length) continue;
        events.push({ category: 'WORKOUT', type: 'Run', start_date_local: `${d}T00:00:00`, name: t.name, description: runWorkoutText(rs, runHr), external_id: `ritual:${d}:${id}`, moving_time: Math.round(rs.reduce((a: number, s: any) => a + Number(s.minutes) * 60, 0)) });
      }
    }
  }
  if (events.length) await call('events/bulk?upsert=true', { method: 'POST', body: JSON.stringify(events) });
  // remove do calendário o que o Ritual tinha enviado e saiu do plano
  const keep = new Set(events.map((e) => e.external_id));
  const existingEv: any[] = (await call(`events?oldest=${today}&newest=${addDays(today, 7)}&category=WORKOUT`)) ?? [];
  for (const ev of existingEv) if (String(ev.external_id ?? '').startsWith('ritual:') && !keep.has(ev.external_id)) await call(`events/${ev.id}`, { method: 'DELETE' }).catch(() => null);

  // 2) Traz sono, VFC, FC de repouso e passos; preserva o que foi digitado à mão quando o intervals não tem o dado.
  const [wellness, activities] = await Promise.all([call(`wellness?oldest=${oldest}&newest=${today}`), call(`activities?oldest=${oldest}&newest=${today}`)]);
  // 2a) Leva alimentação, água e café registrados no Ritual ao wellness do intervals.icu (de onde o Aura lê).
  // Uma falha aqui nunca derruba a sincronização: o resto segue e o erro volta no resultado.
  let nutriPushed = 0;
  let nutriError: string | undefined;
  let cafParou = false;
  try {
    const nrecs = await nutriRecords(userId, oldest);
    const haveBy = new Map((wellness ?? []).map((w: any) => [String(w.id ?? '').slice(0, 10), w]));
    for (let d = oldest; d <= today; d = addDays(d, 1)) {
      // Um dia com erro não impede o envio dos seguintes.
      try {
        const diff = nutriDiff(nutriWellness(d, nrecs), haveBy.get(d));
        if (!Object.keys(diff).length) continue;
        const { [NW_CAFFEINE_FIELD]: caf, ...base } = diff;
        if (Object.keys(base).length) await call(`wellness/${d}`, { method: 'PUT', body: JSON.stringify(base) });
        // Campo personalizado: criado sozinho quando falta. Se nem assim der, só a cafeína fica de fora (e só insiste nos outros dias se a falha foi passageira).
        if (caf != null && !cafParou) await enviarCafeina(call, d, caf).catch((e) => { nutriError = String(e); cafParou = nutriError.includes(NW_SEM_CAMPO); console.error('nutrição (cafeína)', d, nutriError); });
        nutriPushed++;
      } catch (e) { nutriError = String(e); console.error('nutrição', d, nutriError); }
    }
  } catch (e) { nutriError = String(e); console.error('nutrição', nutriError); }
  // 2b) Check-in (fadiga, estresse e humor baixo) e peso digitado no Ritual também vão ao wellness, para o treinador ver pelo Aura.
  let wellPushed = 0;
  let wellError: string | undefined;
  // Pesos repetidos já enviados, por dia. Ficam na chave (o app não escreve aqui), e nunca entram como pesagem.
  const carried: Record<string, number[]> = { ...(sec.meta?.carried ?? {}) };
  try {
    const mr = await admin.from('records').select('data').eq('user_id', userId).eq('kind', 'mood').eq('deleted', false).gte('data->>date', oldest);
    if (mr.error) throw new Error(mr.error.message);
    const moods = (mr.data ?? []).map((r: any) => r.data);
    const { data: myWell } = await admin.from('records').select('id, data').eq('user_id', userId).eq('kind', 'wellness').eq('deleted', false).gte('data->>date', oldest);
    const mineBy = new Map((myWell ?? []).map((r: any) => [r.data?.date, r.data]));
    // Último peso antes do período, para os primeiros dias sem pesagem.
    const before = await admin.from('records').select('data').eq('user_id', userId).eq('kind', 'wellness').eq('deleted', false).lt('data->>date', oldest).gt('data->weight', 0).order('data->>date', { ascending: false }).limit(1);
    if (before.error) throw new Error(before.error.message);
    let lastKg: number | undefined = Number(before.data?.[0]?.data?.weight) || undefined;
    // Menstruação marcada no app (o que veio do próprio intervals.icu não volta).
    // O histórico inteiro entra porque a fase estimada depende dos ciclos anteriores.
    const cr = await admin.from('records').select('data').eq('user_id', userId).eq('kind', 'cycle').eq('deleted', false).order('data->>date', { ascending: false }).limit(400);
    if (cr.error) throw new Error(cr.error.message);
    const cycleDays = (cr.data ?? []).map((r: any) => r.data).filter((c: any) => c?.flow);
    const period = new Set(cycleDays.filter((c: any) => c.source !== 'intervals').map((c: any) => c.date));
    const flowDays = new Set(cycleDays.map((c: any) => c.date));
    const bleed: string[] = cycleDays.filter((c: any) => c.flow !== 'spotting').map((c: any) => c.date);
    const st = await admin.from('records').select('data').eq('user_id', userId).eq('kind', 'settings').eq('deleted', false).limit(1);
    if (st.error) throw new Error(st.error.message);
    const cycleCfg = st.data?.[0]?.data?.profile?.cycle;
    const haveBy = new Map((wellness ?? []).map((w: any) => [String(w.id ?? '').slice(0, 10), w]));
    for (let d = oldest; d <= today; d = addDays(d, 1)) {
      try {
        const have: any = haveBy.get(d) ?? {};
        const want: Record<string, number> = moodToIcu(d, moods);
        const my: any = mineBy.get(d);
        const w = dayWeight(my, have, lastKg, carried[d]);
        if (w.kg != null) want.weight = w.kg;
        // A referência para os dias seguintes é sempre uma pesagem de verdade.
        // (pesagem apagada no app também não serve de referência)
        const real = Number(my?.weight) || (!my?.weightManual && typeof have.weight === 'number' && !carried[d]?.includes(have.weight) ? have.weight : 0);
        if (real > 20 && real < 400) lastKg = Math.round(real * 10) / 10;
        // Só o que ela digitou: sono corrigido à mão, gordura corporal e abdômen.
        if (Number(my?.sleepManualH) > 0) want.sleepSecs = Math.round(my.sleepManualH * 3600);
        if (my?.bodyFatManual && Number(my.bodyFat) > 0) want.bodyFat = my.bodyFat;
        if (Number(my?.abdomen) > 0) want.abdomen = my.abdomen;
        const diff: Record<string, number | string> = nutriDiff(want, have);
        if (period.has(d) && have.menstrualPhase !== 'PERIOD') diff.menstrualPhase = 'PERIOD';
        // A fase estimada só preenche campo vazio: o que já está lá (marcado por ela ou pelo relógio) fica.
        const phase = !flowDays.has(d) && !have.menstrualPhase ? cycleEstimate(d, bleed, cycleCfg) : undefined;
        if (phase) diff.menstrualPhase = phase;
        if (!Object.keys(diff).length) continue;
        // A marca é gravada antes do envio: sem ela, o peso repetido voltaria na sincronização como se fosse pesagem.
        if (w.carried && diff.weight != null) {
          carried[d] = [...new Set([...(carried[d] ?? []), w.kg!])].slice(-5);
          const mark = await admin.from('user_secrets').update({ meta: { ...(sec.meta ?? {}), carried } }).eq('user_id', userId).eq('provider', 'intervals');
          if (mark.error) throw new Error(mark.error.message);
        }
        await call(`wellness/${d}`, { method: 'PUT', body: JSON.stringify(diff) });
        wellPushed++;
      } catch (e) { wellError = String(e); console.error('check-in', d, wellError); }
    }
  } catch (e) { wellError = String(e); console.error('check-in', wellError); }
  const { data: manual } = await admin.from('records').select('id, data').eq('user_id', userId).eq('kind', 'wellness').gte('data->>date', oldest);
  const prev = new Map((manual ?? []).map((r: any) => [r.id, r.data]));
  const rows: any[] = [];
  const ts = Date.now();
  const nowIso = new Date().toISOString();
  for (const w of wellness ?? []) {
    const date = String(w.id ?? w.date ?? '').slice(0, 10);
    if (!date) continue;
    const sleepSecs = num(w.sleepSecs, w.sleep_secs);
    const fresh: any = {
      steps: num(w.steps), sleepH: sleepSecs ? Math.round((sleepSecs / 3600) * 100) / 100 : num(w.sleepHours),
      sleepScore: num(w.sleepScore), restingHR: num(w.restingHR, w.resting_hr), hrv: num(w.hrv, w.hrvSDNN), weight: num(w.weight),
      ctl: num(w.ctl), atl: num(w.atl), readiness: num(w.readiness), stress: num(w.stress) != null && num(w.stress)! > 4 ? num(w.stress) : undefined,
      ...wellnessExtras(w)
    };
    for (const k of Object.keys(fresh)) if (fresh[k] == null) delete fresh[k];
    if (!Object.keys(fresh).length) continue;
    const old = prev.get(`wellness:${date}`) ?? {};
    if (old.weightManual || carried[date]?.includes(fresh.weight)) delete fresh.weight;
    if (old.sleepManualH) delete fresh.sleepH;
    if (old.bodyFatManual) delete fresh.bodyFat;
    rows.push({ id: `wellness:${date}`, user_id: userId, kind: 'wellness', deleted: false, client_updated_at: nowIso, data: { ...old, ...fresh, date, source: 'intervals', createdAt: old.createdAt ?? ts, updatedAt: ts } });
  }
  // Menstruação registrada no Garmin/intervals vira dia de ciclo, sem sobrescrever (nem recriar) o que ela marcou ou apagou no app.
  const periodDays = (wellness ?? []).filter((w: any) => w.menstrualPhase === 'PERIOD').map((w: any) => String(w.id ?? '').slice(0, 10)).filter(Boolean);
  if (periodDays.length) {
    const { data: have } = await admin.from('records').select('id').eq('user_id', userId).eq('kind', 'cycle').in('id', periodDays.map((d: string) => `cycle:${d}`));
    const got = new Set((have ?? []).map((r: any) => r.id));
    for (const d of periodDays) if (!got.has(`cycle:${d}`)) rows.push({ id: `cycle:${d}`, user_id: userId, kind: 'cycle', deleted: false, client_updated_at: nowIso, data: { date: d, flow: 'medio', symptoms: [], source: 'intervals', createdAt: ts, updatedAt: ts } });
  }
  const { data: existing } = await admin.from('records').select('id, data').eq('user_id', userId).eq('kind', 'workout').eq('deleted', false).gte('data->>date', oldest);
  const fitStarts = (existing ?? []).filter((r: any) => r.data?.metrics?.source === 'fit' && r.data?.startTime).map((r: any) => new Date(r.data.startTime).getTime());
  let acts = 0;
  // O mesmo treino pode chegar por duas origens (MyWhoosh e Garmin): fica um só, o que tem potência.
  const sorted = [...(activities ?? [])].sort((x: any, y: any) => Number(!!y.icu_weighted_avg_watts) - Number(!!x.icu_weighted_avg_watts));
  // O do Hevy fica de fora: tem as cargas, mas não os dados do relógio; o app junta os dois depois.
  // Qualquer treino já gravado com horário (do relógio, do arquivo ou uma aula que recebeu os dados do relógio).
  const icuOthers = (existing ?? []).filter((r: any) => r.data?.startTime && !String(r.id).startsWith('workout:hevy:')).map((r: any) => ({ id: r.id, t: new Date(r.data.startTime).getTime() }));
  const existingById = new Map((existing ?? []).map((r: any) => [r.id, r.data]));
  // Removidos por ela ou juntados a uma aula: não voltam.
  const { data: gone } = await admin.from('records').select('id').eq('user_id', userId).eq('kind', 'workout').eq('deleted', true).like('id', 'workout:icu:%');
  const goneIds = new Set((gone ?? []).map((r: any) => r.id));
  const minhas = await userRecords(userId, ['modality']);
  const taken: number[] = [];
  for (const a of sorted) {
    if (!a?.id || !a.start_date_local) continue;
    // Atividades vindas do Strava chegam vazias pela API (regra do Strava): não servem para nada aqui.
    if (a.source === 'STRAVA' || !String(a.id).startsWith('i') || !(num(a.moving_time, a.elapsed_time) ?? 0)) continue;
    const start = new Date(a.start_date ?? a.start_date_local).getTime();
    if (fitStarts.some((t: number) => Math.abs(t - start) < 5 * 60_000)) continue; // já veio pelo arquivo
    if (taken.some((t) => Math.abs(t - start) < 5 * 60_000)) continue; // duplicado nesta leva
    if (goneIds.has(`workout:icu:${a.id}`)) continue;
    if (icuOthers.some((o: any) => o.id !== `workout:icu:${a.id}` && Math.abs(o.t - start) < 5 * 60_000)) continue; // já existe pela outra origem
    taken.push(start);
    const moving = num(a.moving_time, a.elapsed_time) ?? 0;
    const np = num(a.icu_weighted_avg_watts, a.weighted_average_watts);
    const ftp = num(a.icu_ftp);
    const date = String(a.start_date_local).slice(0, 10);
    const doRelogio = modalidadeDoRelogio(a.type, minhas) ?? SPORT[a.type] ?? 'mod:musculacao';
    let modalityId = doRelogio;
    const dayTpls = dayIds(date).map((id: string) => recs.find((x) => x.kind === 'wtemplate' && x.id === id)).filter(Boolean);
    // O relógio não tem LPO: musculação perto do horário de uma aula planejada é a aula.
    let reclassifiedFrom: string | undefined;
    if (modalityId === 'mod:musculacao') {
      const hhmm = String(a.start_date_local).slice(11, 16);
      const m = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
      const cls = dayTpls.find((t: any) => t.time && t.modalityId !== 'mod:musculacao' && (() => { const d = m - (Number(t.time.slice(0, 2)) * 60 + Number(t.time.slice(3, 5))); return d >= -45 && d <= 90; })());
      if (cls) { reclassifiedFrom = modalityId; modalityId = cls.modalityId; }
    }
    const planned = dayTpls.find((t: any) => t?.modalityId === modalityId);
    // O que ela escreveu ou ajustou no app (esforço, comentário, modalidade corrigida) nunca é sobrescrito pela sincronização.
    const prev: any = existingById.get(`workout:icu:${a.id}`) ?? {};
    // 'exercises' são as séries e cargas que ela lança na musculação: o relógio não sabe, então nunca vêm daqui.
    // 'locked' traz os campos que ela corrigiu (à mão ou conversando com a treinadora): esses também ficam.
    const keepKeys = ['rpe', 'feeling', 'fuel', 'carbsIn', 'muscles', 'exercises', 'note', 'combo', 'restType', 'classChecked', 'reclassifiedFrom', 'reclassifiedBy', 'locked', 'createdAt', ...(Array.isArray(prev.locked) ? prev.locked : [])];
    const keep = Object.fromEntries(keepKeys.filter((k) => prev[k] !== undefined).map((k) => [k, prev[k]]));
    if (prev.classChecked || prev.modalityId && prev.modalityId !== doRelogio) { modalityId = prev.modalityId; }
    rows.push({ id: `workout:icu:${a.id}`, user_id: userId, kind: 'workout', deleted: false, client_updated_at: nowIso, data: {
      date, createdAt: ts, updatedAt: ts, startTime: a.start_date ?? a.start_date_local, reclassifiedFrom, classChecked: reclassifiedFrom ? true : undefined,
      modalityId, duration: Math.round(moving / 60), templateId: prev.templateId ?? planned?.id, fromPlan: prev.fromPlan ?? !!planned,
      intensity: np && ftp ? (np / ftp < 0.7 ? 'leve' : np / ftp < 0.85 ? 'moderada' : 'intensa') : 'moderada',
      distanceKm: a.distance ? Math.round(a.distance / 10) / 100 : undefined, name: a.name,
      metrics: {
        source: 'intervals', sport: a.type, distanceKm: a.distance ? Math.round(a.distance / 10) / 100 : undefined,
        kcal: num(a.calories), avgHr: num(a.average_heartrate), maxHr: num(a.max_heartrate),
        avgPower: num(a.icu_average_watts, a.average_watts), np, if: np && ftp ? Math.round((np / ftp) * 100) / 100 : undefined,
        tss: num(a.icu_training_load), avgCadence: round1(num(a.average_cadence)), ascentM: round1(num(a.total_elevation_gain)), ftpUsed: ftp,
        avgSpeed: round1(num(a.average_speed) != null ? num(a.average_speed)! * 3.6 : undefined), movingSec: Math.round(moving) || undefined,
        ...activityExtras(a)
      },
      ...keep
    } });
    acts++;
  }
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin.from('records').upsert(rows.slice(i, i + 200), { onConflict: 'user_id,id' });
    if (error) throw new Error(error.message);
  }
  // 3) Esforço percebido e comentário de cada treino vão para a atividade no intervals.icu (o Aura e o treinador veem lá).
  let rpePushed = 0, commentsPushed = 0, carbsPushed = 0;
  let actError: string | undefined;
  try {
    const { data: mine } = await admin.from('records').select('id, data').eq('user_id', userId).eq('kind', 'workout').eq('deleted', false).gte('data->>date', oldest);
    for (const r of mine ?? []) {
      const a: any = activityFor(r.id, r.data, activities ?? []);
      if (!a) continue;
      const aid = String(a.id);
      try {
        const rpe = Number(r.data?.rpe);
        if (rpe >= 1 && rpe <= 10 && a.icu_rpe !== rpe) { await call(`/activity/${aid}`, { method: 'PUT', body: JSON.stringify({ icu_rpe: rpe }) }); rpePushed++; }
        const carbs = Math.round(Number(r.data?.carbsIn));
        if (carbs > 0 && a.carbs_ingested !== carbs) { await call(`/activity/${aid}`, { method: 'PUT', body: JSON.stringify({ carbs_ingested: carbs }) }); carbsPushed++; }
        // Uma mensagem de cada tipo por atividade: texto editado depois não vira mensagem repetida.
        const texts = [['Ritual:', activityComment(r.data ?? {})], ['Ritual, no treino:', fuelComment(r.data ?? {})]].filter((x) => x[1]) as [string, string][];
        if (texts.length) {
          const msgs: any[] = (await call(`/activity/${aid}/messages`)) ?? [];
          for (const [mark, content] of texts) if (!msgs.some((m: any) => String(m.content ?? '').trim().startsWith(mark))) { await call(`/activity/${aid}/messages`, { method: 'POST', body: JSON.stringify({ content }) }); commentsPushed++; }
        }
      } catch (e) { actError = String(e); console.error('atividade', aid, actError); }
    }
  } catch (e) { actError = String(e); console.error('atividade', actError); }

  // 4) Do intervals.icu para o Ritual: FTP estimado, melhores potências dos últimos 90 dias e provas e notas do calendário.
  let statsError: string | undefined;
  try {
    const stats: any = { updatedAt: ts };
    const eftps = (activities ?? []).map((a: any) => ({ d: String(a.start_date_local ?? ''), v: num(a.icu_rolling_ftp) })).filter((x: any) => x.v).sort((x: any, y: any) => (x.d < y.d ? 1 : -1));
    if (eftps.length) stats.eftp = Math.round(eftps[0].v);
    const pc: any = await call('power-curves.json?type=Ride&curves=90d').catch(() => null);
    const curve = pc?.list?.[0];
    const best = curve ? bestPower(curve) : {};
    if (Object.keys(best).length) stats.bestPower90d = best;
    // Se a busca do calendário falhar, o que já estava guardado fica como está.
    const evs: any[] | null = await call(`events?oldest=${today}&newest=${addDays(today, 180)}&category=RACE_A,RACE_B,RACE_C,NOTE,TARGET,HOLIDAY,SICK,INJURED`).catch((e) => { statsError = String(e); return null; });
    if (evs) stats.calendar = evs.filter((e: any) => !String(e.external_id ?? '').startsWith('ritual:')).map((e: any) => ({ date: String(e.start_date_local ?? '').slice(0, 10), end: e.end_date_local ? String(e.end_date_local).slice(0, 10) : undefined, category: e.category, name: e.name, description: e.description ? String(e.description).slice(0, 500) : undefined }));
    const old = await admin.from('records').select('data').eq('user_id', userId).eq('id', 'icustats').maybeSingle();
    if (old.error) throw new Error(old.error.message);
    const up = await admin.from('records').upsert([{ id: 'icustats', user_id: userId, kind: 'icustats', deleted: false, client_updated_at: nowIso, data: { ...(old.data?.data ?? {}), ...stats, createdAt: old.data?.data?.createdAt ?? ts } }], { onConflict: 'user_id,id' });
    if (up.error) throw new Error(up.error.message);
  } catch (e) { statsError = String(e); console.error('resumo', statsError); }

  await admin.from('user_secrets').update({ meta: { ...(sec.meta ?? {}), carried, lastSync: nowIso } }).eq('user_id', userId).eq('provider', 'intervals');
  return { wellness: (wellness ?? []).length, activities: acts, pushed: events.length, runs: events.filter((e) => e.type === 'Run').length, ftpSynced, nutriPushed, nutriError: nutriError && paraTela(nutriError), wellPushed, wellError: wellError && paraTela(wellError), rpePushed, carbsPushed, commentsPushed, actError: actError && paraTela(actError), statsError: statsError && paraTela(statsError) };
}

/** Remove todos os arquivos da pessoa num armazenamento (as pastas são listadas uma a uma). */
async function apagarPasta(bucket: string, prefixo: string) {
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).list(prefixo, { limit: 100 });
    if (error) throw new Aviso('Não consegui apagar os arquivos. Tente de novo.');
    if (!data?.length) return;
    const arquivos = data.filter((i: any) => i.id).map((i: any) => `${prefixo}/${i.name}`);
    for (const pasta of data.filter((i: any) => !i.id)) await apagarPasta(bucket, `${prefixo}/${pasta.name}`);
    if (arquivos.length) {
      const r = await admin.storage.from(bucket).remove(arquivos);
      if (r.error) throw new Aviso('Não consegui apagar os arquivos. Tente de novo.');
    } else return;
  }
}

async function userFrom(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user ?? null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = new URL(req.url);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const action = url.searchParams.get('action') ?? body.action;

    if (action === 'vapid') return json({ key: await secret('vapid_public') });

    // Diagnóstico da publicação: hash do código que está rodando, para conferir com o do repositório.
    if (action === 'source_hash') {
      if (req.headers.get('x-cron-secret') !== (await secret('cron_secret'))) return json({ error: 'forbidden' }, 403);
      const src = await Deno.readFile(new URL(import.meta.url));
      const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', src))).map((b) => b.toString(16).padStart(2, '0')).join('');
      return json({ sha256: h, bytes: src.length });
    }

    // Apaga a conta e tudo dela. Pede a palavra de confirmação e só vale para a própria sessão.
    if (action === 'apagar_conta') {
      const user = await userFrom(req);
      if (!user) return json({ error: 'Entre com Google.' }, 401);
      if (body.confirmo !== 'APAGAR') return json({ error: 'Confirmação ausente.' }, 400);
      // A conta que administra o app não se apaga por aqui: levaria junto o histórico inteiro num toque.
      const primeira = await admin.rpc('e_a_primeira_conta', { p_user: user.id });
      if (primeira.error) throw new Aviso('Não consegui conferir a conta. Tente de novo.');
      if (primeira.data) return json({ error: 'Esta é a conta que administra o app e não pode ser apagada por aqui.' }, 403);
      // Assinatura ativa é cancelada antes: ninguém continua pagando por uma conta que não existe.
      const ass = await admin.rpc('assinatura_de', { p_user: user.id });
      if (ass.error) throw new Aviso('Não consegui conferir a assinatura. Tente de novo.');
      if (ass.data?.cliente) {
        const chave = { authorization: `Bearer ${Deno.env.get('STRIPE_SECRET_KEY')}` };
        // Apagar o cliente na Stripe encerra na hora todas as assinaturas dele. 404 = já não existe.
        const r = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(ass.data.cliente)}`, { method: 'DELETE', headers: chave, signal: AbortSignal.timeout(20_000) });
        if (!r.ok && r.status !== 404) throw new Aviso('Não consegui cancelar a assinatura agora, então nada foi apagado. Tente de novo em instantes.');
      }
      for (const bucket of ['skin-photos', 'health-docs']) await apagarPasta(bucket, user.id);
      const sobras = await admin.rpc('apagar_sobras', { p_user: user.id });
      if (sobras.error) throw new Aviso('Não consegui apagar. Tente de novo.');
      const fim = await admin.auth.admin.deleteUser(user.id);
      if (fim.error) throw new Aviso('Não consegui apagar a conta. Tente de novo.');
      return json({ ok: true });
    }

    if (action === 'cron') {
      if (req.headers.get('x-cron-secret') !== (await secret('cron_secret'))) return json({ error: 'forbidden' }, 403);
      const out: any = { reminders: await sendReminders() };
      if (nowParts().min % 60 < 5 || body.sync === true) {
        const { data: users } = await admin.from('user_secrets').select('user_id').eq('provider', 'intervals');
        out.intervals = [];
        for (const u of users ?? []) { try { out.intervals.push(await syncIntervals(u.user_id, Number(body.days) || 3)); } catch (e) { out.intervals.push({ error: String(e) }); } }
      }
      return json(out);
    }

    const user = await userFrom(req);
    if (!user) return json({ error: 'Entre com Google para usar este recurso.' }, 401);

    if (action === 'intervals_sync') return json(await syncIntervals(user.id, Number(body.days) || 30));
    // Ajustes do app com o Claude: a sessão finalizada chama a tarefa do Claude Code pelo endereço dela.
    if (action === 'dev_ping' || action === 'dev_finish') {
      const { data: sec } = await admin.from('user_secrets').select('secret, meta').eq('user_id', user.id).eq('provider', 'claude_routine').maybeSingle();
      if (!sec?.secret || !sec.meta?.url) return json({ error: 'Conecte o Claude em Ajustes primeiro.' }, 400);
      if (!/^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[A-Za-z0-9]+\/fire$/.test(String(sec.meta.url))) return json({ error: 'Endereço do Claude inválido. Conecte de novo em Ajustes.' }, 400);
      if (action === 'dev_ping') return json({ ok: true });
      const id = String(body.id ?? '');
      const { data: rec } = await admin.from('records').select('id, data').eq('user_id', user.id).eq('id', id).eq('kind', 'devreq').eq('deleted', false).maybeSingle();
      if (!rec) return json({ error: 'Sessão de ajuste não encontrada no servidor. Tente de novo em instantes.' }, 404);
      const r = await fetch(sec.meta.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${sec.secret}`, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
        body: JSON.stringify({ text: `Sessão de ajuste ${id} finalizada no Ritual (tela: ${rec.data?.screen ?? '?'}). Comece por ela e depois pegue as outras finalizadas que estiverem na fila.` })
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: r.status === 401 ? 'A chave do Claude não vale mais. Gere outra e conecte de novo em Ajustes.' : r.status === 429 ? 'Muitos ajustes nesta hora; o Claude pega este no próximo.' : `O Claude respondeu ${r.status}.` }, 502);
      return json({ url: out.claude_code_session_url });
    }
    if (action === 'push_test') {
      const pub = await secret('vapid_public'); const priv = await secret('vapid_private');
      webpush.setVapidDetails('mailto:ritual@users.noreply.github.com', pub!, priv!);
      const { data: subs } = await admin.from('push_subs').select('*').eq('user_id', user.id);
      let ok = 0;
      for (const s of subs ?? []) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: 'Ritual', body: 'Lembretes ligados neste aparelho.', url: APP_URL, tag: 'test' })); ok++; }
        catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint); }
      }
      return json({ sent: ok });
    }
    return json({ error: 'Ação desconhecida' }, 400);
  } catch (e) {
    return json({ error: paraTela(e) }, 500);
  }
});
