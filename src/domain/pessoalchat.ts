// A conversa com a IA pessoal: responde olhando tudo, guarda o que a pessoa conta, propõe registros e chama a especialista certa.
import { get, getKind, remove } from '../db/db';
import { WEEKDAY_LONG, isoWeekday, todayKey } from '../lib/dates';
import { askAI } from './ai';
import { contextoDeRegistro, lerRegistros } from './captura';
import { fatosVisiveis, guardarFato, retrato } from './iapessoal';
import { modulosDe } from './modulos';
import { todayDetail } from './panorama';
import { chatMemory, rollbackAction, undoLog, type SpecMsg } from './specchat';

const ESPECIALISTA = { training: 'treino', food: 'dieta', skin: 'pele', mind: 'mente' } as const;
export type Encaminhar = { domain: keyof typeof ESPECIALISTA; text: string };

export async function askPessoal(text: string, history: SpecMsg[], images?: { mime: string; data: string }[]): Promise<SpecMsg> {
  const today = todayKey();
  const s = await get<'settings'>('settings');
  const on = modulosDe(s);
  const fatos = await fatosVisiveis(s);
  const { base, ctx: registrar } = await contextoDeRegistro();
  const r = await askAI<any>('ia_pessoal', {
    hoje: today, dia_da_semana: WEEKDAY_LONG[isoWeekday(today)], hora_agora: new Date().toTimeString().slice(0, 5), fala_dela: text, fotos_nesta_mensagem: images?.length || undefined,
    ...(await chatMemory('pessoal', history, 'você')),
    ja_sabe: fatos.map((f) => ({ id: f.id, area: f.area, texto: f.texto })),
    hoje_e_proximos_dias: on.has('treino') || on.has('dieta') ? await todayDetail(today) : undefined,
    ultimos_28_dias: await retrato(),
    para_registrar: registrar,
    especialistas: Object.entries(ESPECIALISTA).filter(([, m]) => on.has(m)).map(([k]) => k)
  }, images);
  const { undo, snap } = undoLog();
  const done: string[] = [], failed: string[] = [];
  // Esquecer vem antes: numa troca, o antigo abre espaço para o novo.
  for (const id of (Array.isArray(r?.esquecer) ? r.esquecer : []).slice(0, 5)) {
    const f = await getKind('iafato', id);
    if (f) { await snap(f.id); await remove(f.id); done.push(`Esqueci: ${f.texto}`); }
  }
  for (const g of (Array.isArray(r?.guardar) ? r.guardar : []).slice(0, 5)) {
    const mark = undo.length;
    try { const f = await guardarFato(g?.area, g?.texto, 'contou'); if (f) { undo.push({ id: f.id }); done.push(`Guardei: ${f.texto}`); } } catch (e) { failed.push(await rollbackAction(undo, mark, e)); }
  }
  const registros = lerRegistros(r, base);
  const d = r?.encaminhar?.para as Encaminhar['domain'], pedido = String(r?.encaminhar?.pedido ?? '').trim().slice(0, 500);
  return {
    from: 'ai', at: Date.now(), text: String(r?.mensagem ?? '').trim() || 'Não consegui formular uma resposta agora.',
    done: done.length ? done : undefined, failed: failed.length ? failed : undefined, undo: undo.length ? undo : undefined,
    registros: registros.length ? registros : undefined,
    encaminhar: ESPECIALISTA[d] && on.has(ESPECIALISTA[d]) && pedido ? { domain: d, text: pedido } : undefined
  };
}
