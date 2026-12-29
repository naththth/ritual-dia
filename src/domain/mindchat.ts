// A especialista da Mente: acompanha humor, sono, remédios, café, treino e alimentação, ajuda a nomear o que ela sente
// e prepara a pauta das consultas. Não é psiquiatra nem terapeuta e nunca mexe em medicação.
import { all, byDateRange, get, getKind, update, upsert } from '../db/db';
import { addDays, todayKey, type DateKey } from '../lib/dates';
import { askAI } from './ai';
import { estadoParaIA, humorParaMente, legendaIA } from './checkin';
import { chatMemory, rollbackAction, undoLog, type SpecMsg } from './specchat';
import { addCaffeine, drinksOf, loadMind, markDose, saveCheckin } from './mindload';
import { intakeLogId, moodId, observing } from './mind';
import { intakesForAI, otherSpecialists, todayDetail } from './panorama';
import type { MoodCheckin, Wellness } from '../db/types';

/** Hoje e ontem como já estão no app: a Mente vê antes de lançar, para não duplicar o que ela marcou. */
async function registeredMind(today: DateKey) {
  const from = addDays(today, -1);
  const [moods, coffee, logs, intakes, well] = await Promise.all([byDateRange('mood', from, today), byDateRange('caffeine', from, today), byDateRange('intakelog', from, today), all('intake'), byDateRange('wellness', from, today)]);
  const nm = (id: string) => { const i = intakes.find((x) => x.id === id); return i ? i.alias?.trim() || i.name : '?'; };
  return [from, today].map((d) => ({
    data: d,
    checkins: moods.filter((m) => m.date === d).map((m) => ({ periodo: m.period, humor: m.mood, mente: m.mente, corpo: m.corpo, energia: m.energy, ansiedade: m.anxiety })),
    cafes: coffee.filter((c) => c.date === d).map((c) => `${c.time} ${c.label}`),
    doses: logs.filter((l) => l.date === d).map((l) => `${nm(l.itemId)} ${l.slot}: ${l.status}`),
    sono: well.filter((w) => w.date === d).map((w) => ({ horas_relogio: w.sleepH, horas_dela: w.sleepManualH, deitou: w.sleepStart, acordou: w.sleepEnd }))[0]
  }));
}

export async function askMind(text: string, history: SpecMsg[], images?: { mime: string; data: string }[]): Promise<SpecMsg> {
  const today = todayKey();
  const [settings, mind, intakes, logs, changes, moods] = await Promise.all([
    get<'settings'>('settings'), loadMind(today, 42), all('intake'), byDateRange('intakelog', addDays(today, -13), today), all('medchange'), byDateRange('mood', addDays(today, -29), today)
  ]);
  const name = (i: { name: string; alias?: string }) => i.alias?.trim() || i.name;
  const drinks = await drinksOf();
  const detail = await todayDetail(today);
  const others = await otherSpecialists('mente');
  const ctx = {
    hoje: today, hora_agora: new Date().toTimeString().slice(0, 5),
    fala_dela: text, fotos_nesta_mensagem: images?.length || undefined,
    ...(await chatMemory('mind', history, 'especialista')),
    escala_humor: mind.oscila ? legendaIA(true) : `${legendaIA(false)}. Em registrar_checkin, use humor -2 difícil, -1 pesada, 0 normal, 1 leve e 2 ótima, e não preencha irritabilidade, ansiedade nem pensamento acelerado`,
    dias: mind.days.slice(-30).map((d) => ({
      data: d.date, ...estadoParaIA(d, mind.oscila), pensamento_acelerado: mind.oscila ? d.racing : undefined,
      acordou: d.wake, eventos: d.tags.length ? d.tags : undefined, o_que_ela_escreveu: d.notes?.length ? d.notes : undefined, sono_h: d.sleepH, inicio_sono: d.sleepStart, acordou_as: d.wakeTime, vfc: d.hrv,
      cafeina_mg: d.caffeineMg || undefined, ultimo_cafe: d.lastCaffeine, treino_min: d.trainMin || undefined, treino_planejado_min: d.plannedMin || undefined,
      kcal: d.mealsLogged ? Math.round(d.kcal ?? 0) : undefined, proteina_g: d.mealsLogged ? Math.round(d.protein ?? 0) : undefined, peso: d.weight,
      doses: d.dosesDue ? `${d.dosesTaken} de ${d.dosesDue}` : undefined
    })),
    avisos_ativos: mind.alerts.map((a) => ({ nivel: a.level, titulo: a.title, texto: a.text })),
    meta_de_deitar: mind.bed,
    o_que_ela_toma: intakes.filter((i) => i.active).map((i) => ({
      item_id: i.id, nome: name(i), tipo: i.type, dose: i.alias ? undefined : i.dose, horarios: i.times, regra: i.rule,
      ...(({ agenda, dias_da_semana, proxima_data, tem_hoje, ultima_tomada_registrada }) => ({ agenda, dias_da_semana, proxima_data, tem_hoje, ultima_tomada_registrada }))(intakesForAI([i], logs, today)[0]),
      tomadas_14_dias: `${logs.filter((l) => l.itemId === i.id && l.status === 'tomei').length} de ${i.times.length * 14}`,
      efeitos_anotados: logs.filter((l) => l.itemId === i.id && l.sideEffect).map((l) => `${l.date}: ${l.sideEffect}`)
    })),
    mudancas_do_medico: changes.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((c) => ({ data: c.date, o_que: c.text })),
    em_observacao_pos_ajuste: observing(changes, today) ? true : undefined,
    checkins_registrados_30_dias: moods.filter((m) => m.period === 'pm').length,
    preferencias_dela: settings?.aiPrefs?.mind ?? '',
    // O que já está registrado hoje e ontem, para não lançar de novo o que ela já marcou no app.
    registrado: await registeredMind(today),
    bebidas_com_cafeina: drinks.map((d) => ({ bebida_id: d.id, nome: d.label, mg: d.mg })),
    // O app como está agora, com o que ela mudou nas outras áreas (treino pulado ou trocado, refeições, conversas).
    hoje_e_proximos_dias: detail,
    conversas_com_as_outras_especialistas: others,
    observacao_sobre_os_dados: 'treino_planejado_min já desconta o que ela pulou. Antes de afirmar algo sobre treino ou alimentação de hoje, confira hoje_e_proximos_dias e as conversas com as outras especialistas: elas mostram o estado atual do app.'
  };
  const r = await askAI<any>('mind_coach', ctx, images);
  const { undo, snap } = undoLog();
  const done: string[] = [];
  const failed: string[] = [];
  const isDate = (d: unknown): d is DateKey => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today && d >= addDays(today, -6);
  const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
  const scale = (v: unknown, lo: number, hi: number) => { const n = Math.round(Number(v)); return v != null && v !== '' && Number.isFinite(n) && n >= lo && n <= hi ? n : undefined; };
  const dm = (d: DateKey) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  for (const a of Array.isArray(r?.acoes) ? r.acoes : []) {
    const mark = undo.length;
    try {
      if (a?.tipo === 'guardar_preferencia') {
        const tx = String(a.texto ?? '').trim();
        const s = await get<'settings'>('settings');
        if (!tx || !s) continue;
        await snap('settings');
        const cur = s.aiPrefs?.mind?.trim();
        await update<'settings'>('settings', { aiPrefs: { ...(s.aiPrefs ?? {}), mind: cur ? `${cur}\n${tx}` : tx } });
        done.push(`Guardei: ${tx}`);
      } else if (a?.tipo === 'registrar_checkin') {
        // Só as escalas: o texto livre do check-in é dela e fica fora da IA.
        const date = a.data, period = a.periodo === 'am' ? 'am' : a.periodo === 'pm' ? 'pm' : undefined;
        if (!isDate(date) || !period) { failed.push('Faltou dizer o dia ou se o check-in é da manhã ou da noite.'); continue; }
        const data: Partial<MoodCheckin> = {};
        const mood = scale(a.humor, -3, 3); if (mood != null) { if (mind.oscila) data.mood = mood; else data.mente = humorParaMente(mood); }
        for (const [k, f] of ([['energia', 'energy'], ['irritabilidade', 'irritability'], ['ansiedade', 'anxiety'], ['pensamento_acelerado', 'racing']] as const).slice(0, mind.oscila ? 4 : 1)) { const v = scale(a[k], 0, 4); if (v != null) data[f] = v; }
        if (mind.oscila && ['descansada', 'ok', 'cansada', 'acelerada'].includes(a.acordou)) data.wake = a.acordou;
        if (!Object.keys(data).length) continue;
        const id = moodId(date, period);
        await snap(id);
        await saveCheckin(date, period, { ...((await getKind('mood', id)) ?? {}), ...data });
        done.push(`Check-in da ${period === 'am' ? 'manhã' : 'noite'} de ${dm(date)} registrado.`);
      } else if (a?.tipo === 'registrar_sono') {
        const date = a.data;
        if (!isDate(date)) { failed.push('Faltou dizer de que noite é o sono.'); continue; }
        const h = Number(a.horas);
        const patch: Partial<Wellness> = { date };
        if (h > 0 && h <= 16) patch.sleepManualH = Math.round(h * 100) / 100;
        if (HM.test(a.deitou ?? '') && HM.test(a.acordou ?? '')) { patch.sleepStart = a.deitou; patch.sleepEnd = a.acordou; patch.timesConfirmed = true; }
        if (Object.keys(patch).length === 1) { failed.push('Faltaram as horas ou os horários do sono.'); continue; }
        const id = `wellness:${date}`;
        await snap(id);
        await upsert('wellness', id, patch);
        done.push(`Sono de ${dm(date)}: ${[patch.sleepManualH != null ? `${String(patch.sleepManualH).replace('.', ',')} h` : '', patch.sleepStart ? `${patch.sleepStart} a ${patch.sleepEnd}` : ''].filter(Boolean).join(', ')}.`);
      } else if (a?.tipo === 'registrar_cafeina') {
        const date = a.data;
        const drink = drinks.find((d) => d.id === a.bebida_id);
        const mg = drink?.mg ?? scale(a.mg, 1, 600);
        if (!isDate(date) || !mg) { failed.push('Faltou dizer a bebida ou o dia do café.'); continue; }
        const n = Math.min(Math.max(scale(a.quantidade, 1, 6) ?? 1, 1), 6);
        for (let k = 0; k < n; k++) { const c = await addCaffeine(date, drink?.label ?? (String(a.rotulo ?? '').trim() || 'Café'), mg, HM.test(a.horario ?? '') ? a.horario : undefined); undo.push({ id: c.id }); }
        done.push(`${n > 1 ? `${n}x ` : ''}${drink?.label ?? (String(a.rotulo ?? '').trim() || 'Café')} em ${dm(date)}${HM.test(a.horario ?? '') ? ` às ${a.horario}` : ''}.`);
      } else if (a?.tipo === 'registrar_dose') {
        const date = a.data;
        const item = intakes.find((i) => i.id === a.item_id && i.active);
        if (!isDate(date) || !item) { failed.push('Não achei o remédio ou o dia citado.'); continue; }
        const slot = item.times.includes(a.horario) ? a.horario : item.times.length === 1 ? item.times[0] : undefined;
        if (!slot) { failed.push(`Faltou dizer qual horário de ${name(item)}.`); continue; }
        const status = a.status === 'pulei' ? 'pulei' : 'tomei';
        const id = intakeLogId(date, item.id, slot);
        if (await getKind('intakelog', id)) continue;
        await snap(id); await snap(item.id);
        await markDose(item, date, slot, status);
        done.push(`${name(item)} das ${slot} de ${dm(date)}: ${status === 'tomei' ? 'tomado' : 'pulado'}.`);
      }
    } catch (e) { failed.push(await rollbackAction(undo, mark, e)); }
  }
  const pauta = Array.isArray(r?.pauta_consulta) ? r.pauta_consulta.map(String).filter(Boolean).slice(0, 8) : [];
  return {
    from: 'ai', at: Date.now(),
    text: String(r?.mensagem ?? '').trim() || 'Não consegui formular uma resposta agora.',
    done: done.length ? done : undefined, failed: failed.length ? failed : undefined, undo: undo.length ? undo : undefined,
    suggestion: pauta.length ? pauta.map((p: string) => `• ${p}`).join('\n') : undefined
  };
}
