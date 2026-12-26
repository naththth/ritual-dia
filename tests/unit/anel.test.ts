import { describe, expect, it } from 'vitest';
import { completos, pedacosDoDia, type DadosDoDia } from '../../src/domain/anel';
import type { ModuleId } from '../../src/db/types';

const vazio: DadosDoDia = {
  treino: { planejado: false, feito: false }, comeu: false, agua: false, peleAm: false, pelePm: false, humor: false,
  habitos: { tem: false, marcou: false }, tarefas: { escolhidas: 0, feitas: 0 }, pauta: { pronta: false, leu: false }, leitura: { lendo: false, leu: false }
};
const on = (...m: ModuleId[]) => new Set<ModuleId>(m);

describe('anel do dia', () => {
  it('só cobra o que faz sentido hoje', () => {
    const p = pedacosDoDia(on('treino', 'dieta', 'habitos', 'tarefas', 'pauta', 'leitura', 'ciclo'), vazio);
    expect(p.map((x) => x.id)).toEqual(['dieta']); // sem treino no plano, sem hábito, tarefa, pauta ou livro: ficam de fora
  });
  it('área desligada nunca entra, mesmo com registro', () => {
    expect(pedacosDoDia(on('mente'), { ...vazio, comeu: true, agua: true }).map((x) => x.id)).toEqual(['mente']);
  });
  it('enche aos poucos e conta só o que completou', () => {
    const p = pedacosDoDia(on('treino', 'dieta', 'pele', 'tarefas'), { ...vazio, treino: { planejado: true, feito: true }, comeu: true, peleAm: true, pelePm: true, tarefas: { escolhidas: 4, feitas: 1 } });
    expect(Object.fromEntries(p.map((x) => [x.id, x.cheio]))).toEqual({ treino: 1, dieta: 0.5, pele: 1, tarefas: 0.25 });
    expect(completos(p)).toBe(2);
  });
});
