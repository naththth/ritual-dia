import { readFileSync } from 'node:fs';
import ts from 'typescript';
import ICAL from 'ical.js';
import { describe, expect, it } from 'vitest';
import { agendaPorDia, hevyParaTreino, lerDietaCsv } from '../../src/domain/conexoes';

const src = readFileSync('supabase/functions/ritual-conexoes/index.ts', 'utf8');
const js = ts.transpileModule(src.slice(src.indexOf('/* agendaIcal:início'), src.indexOf('/* agendaIcal:fim */')), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const srv = new Function(`${js}; return { enderecoAgenda, lerAgenda };`)() as { enderecoAgenda(v: string): string | undefined; lerAgenda(i: any, t: string, a: string, b: string, o?: string): any[] };

describe('agenda externa', () => {
  it('só aceita endereços de agenda conhecidos', () => {
    expect(srv.enderecoAgenda('https://calendar.google.com/calendar/ical/x/private-1/basic.ics')).toBeTruthy();
    expect(srv.enderecoAgenda('webcal://p01-caldav.icloud.com/published/2/abc')).toMatch(/^https:/);
    for (const ruim of ['http://calendar.google.com/a', 'https://calendar.google.com.golpe.com/a', 'https://169.254.169.254/latest', 'https://evil-icloud.com/a', 'https://calendar.google.com:8443/a', 'https://a:b@outlook.live.com/x', 'file:///etc/passwd', 'x']) expect(srv.enderecoAgenda(ruim), ruim).toBeUndefined();
  });
  const cal = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Teste',
    'BEGIN:VTIMEZONE', 'TZID:E. South America Standard Time', 'BEGIN:STANDARD', 'DTSTART:16010101T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Reunião fixa', 'DTSTART;TZID=E. South America Standard Time:20260105T090000', 'DTEND;TZID=E. South America Standard Time:20260105T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=E. South America Standard Time:20260112T090000', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=E. South America Standard Time:20260119T090000', 'SUMMARY:Reunião movida', 'DTSTART;TZID=E. South America Standard Time:20260120T150000', 'DTEND;TZID=E. South America Standard Time:20260120T160000', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Viagem', 'DTSTART;VALUE=DATE:20260114', 'DTEND;VALUE=DATE:20260116', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:c', 'SUMMARY:Cancelada', 'STATUS:CANCELLED', 'DTSTART:20260114T120000Z', 'DTEND:20260114T130000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  it('abre repetições, exceções, dia todo e fuso do Outlook', () => {
    const ev = srv.lerAgenda(ICAL, cal, '2026-01-12', '2026-01-26');
    const t = ev.map((e) => `${e.titulo} ${e.inicio}`);
    expect(t).toContain('Reunião movida 2026-01-20T18:00:00.000Z');
    expect(t).toContain('Reunião fixa 2026-01-26T12:00:00.000Z');
    expect(t.some((x) => x.includes('2026-01-12T') || x.includes('2026-01-19T') || x.startsWith('Cancelada'))).toBe(false);
    expect(ev[0].origem).toBe('Teste');
    const dias = agendaPorDia(ev, '2026-01-12', '2026-01-26');
    expect(Object.keys(dias)).toContain('2026-01-14');
    expect(dias['2026-01-15'][0]).toMatchObject({ titulo: 'Viagem', diaTodo: true });
    expect(dias['2026-01-16']).toBeUndefined(); // o fim do dia inteiro é exclusivo
  });
});

describe('Hevy', () => {
  it('ignora aquecimento e guarda cargas e repetições por série', () => {
    const w = hevyParaTreino({ id: 'h1', title: 'Pernas', start_time: '2026-01-10T12:00:00Z', end_time: '2026-01-10T12:50:00Z', exercises: [{ title: 'Agachamento', sets: [{ type: 'warmup', weight_kg: 20, reps: 10 }, { type: 'normal', weight_kg: 60, reps: 8, rpe: 8 }, { type: 'normal', weight_kg: 65, reps: 6, rpe: 9 }] }, { title: 'Só aquecimento', sets: [{ type: 'warmup', reps: 5 }] }] })!;
    expect(w).toMatchObject({ duration: 50, rpe: 9, intensity: 'intensa', modalityId: 'mod:musculacao' });
    expect(w.exercises).toHaveLength(1);
    expect(w.exercises![0]).toMatchObject({ sets: 2, reps: 8, setReps: [8, 6], loadKg: 65, setLoads: [60, 65] });
    expect(hevyParaTreino({ id: 'x', start_time: 'nada' })).toBeUndefined();
  });
});

describe('histórico de dieta em CSV', () => {
  it('MyFitnessPal: soma por refeição, com aspas e milhar', () => {
    const l = lerDietaCsv('Date,Meal,Calories,Fat (g),Carbohydrates (g),Protein (g)\n2026-01-02,Breakfast,"1,050",10,40,20\n2026-01-02,Dinner,600.5,20,50,35\n2026-01-02,Dinner,100,0,10,5\n');
    expect(l).toHaveLength(2);
    expect(l[0].n.kcal).toBe(1050);
    expect(l.find((x) => x.refeicao === 'jantar')!.n).toEqual({ kcal: 700.5, p: 40, c: 60, f: 20 });
  });
  it('Cronometer: colunas próprias e total do dia', () => {
    expect(lerDietaCsv('Date,Energy (kcal),Carbs (g),Fat (g),Protein (g)\n2026-01-02,1800,200,60,110')[0]).toMatchObject({ refeicao: 'almoco', n: { kcal: 1800, p: 110, c: 200, f: 60 } });
  });
  it('mês/dia e dia/mês, vírgula decimal e arquivo estranho', () => {
    expect(lerDietaCsv('Date,Type,Calories\n01/02/2026,Lunch,500')[0].date).toBe('2026-01-02');
    expect(lerDietaCsv('Data;Refeição;Calorias\n01/02/2026;Almoço;512,5')[0]).toMatchObject({ date: '2026-02-01', refeicao: 'almoco', n: { kcal: 512.5 } });
    expect(() => lerDietaCsv('nome,idade\nfulana,30')).toThrow(/Não reconheci/);
  });
});
