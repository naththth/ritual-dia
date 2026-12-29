import { describe, expect, it } from 'vitest';
import { conferirFio, emNuvem, familia, manhaENoite, nuvem, type Escrito } from '../../src/domain/escritos';

const e = (date: string, texto: string, origem: Escrito['origem'] = 'am'): Escrito => ({ date, origem, texto });

describe('nuvem de palavras', () => {
  it('junta a família e letras esticadas, contando respostas', () => {
    const ns = nuvem([e('2026-11-02', 'Treinarrrrr treinar'), e('2026-11-03', 'um bom treino'), e('2026-11-04', 'Treinei no LPO'), e('2026-11-05', 'LPo'), e('2026-11-06', 'relatório')]);
    expect(ns.map((n) => [n.palavra, n.n])).toEqual([['treinar', 3], ['LPO', 2]]);
  });
  it('deixa fora palavra de ligação e palavra delicada', () => {
    expect(nuvem([e('2026-11-02', 'hoje eu queria morrer de calor'), e('2026-11-03', 'hoje eu queria morrer')])).toEqual([]);
  });
  it('não encurta demais a raiz', () => { expect(familia('casa')).toBe('casa'); expect(familia('relatórios')).toBe(familia('relatório')); });
  it('põe a maior no meio', () => { expect(emNuvem([1, 2, 3, 4, 5])).toEqual([4, 2, 1, 3, 5]); });
});

describe('fio da semana', () => {
  const es = [e('2026-11-02', 'Dormir cedo, sem falta!'), e('2026-11-03', 'Treinar'), e('2026-11-04', 'Nada')];
  it('só cita o que foi escrito, no dia certo', () => {
    const f = conferirFio({ texto: 'x', citacoes: [{ data: '2026-11-02', trecho: '"dormir cedo"' }, { data: '2026-11-03', trecho: 'dormir cedo' }, { data: '2026-11-04', trecho: 'inventada' }] }, es);
    expect(f?.citacoes).toEqual([{ data: '2026-11-02', trecho: 'dormir cedo' }]);
  });
  it('some sem citação válida ou com poucas respostas', () => {
    expect(conferirFio({ texto: 'x', citacoes: [{ data: '2026-11-02', trecho: 'outra' }] }, es)).toBeUndefined();
    expect(conferirFio({ texto: 'x', citacoes: [{ data: '2026-11-03', trecho: 'Treinar' }] }, es.slice(0, 2))).toBeUndefined();
    expect(conferirFio(null, es)).toBeUndefined();
  });
});

it('manhã e noite: foco concluído depois do dia fica em aberto', () => {
  const b = { createdAt: 1, updatedAt: 1 };
  const t = (id: string, completedDate: string | null) => ({ ...b, id, kind: 'task', title: id, status: completedDate ? 'concluida' : 'pendente', completedDate }) as any;
  const r = manhaENoite('2026-11-02', [{ ...b, id: 'r', kind: 'ritual', date: '2026-11-03', period: 'am', focus: ['a', 'b', 'sumiu'], seen: [] }], [t('a', '2026-11-03'), t('b', '2026-11-05'), t('c', '2026-11-03')], []);
  expect(r).toHaveLength(1);
  expect(r[0]).toMatchObject({ foco: [{ titulo: 'a', feita: true }, { titulo: 'b', feita: false }], feitas: ['c'], treinoMin: 0 });
});
