import { describe, expect, it } from 'vitest';
import { comNomeNovo } from '../../src/lib/nomeAntigo';

describe('nome antigo vindo do servidor', () => {
  it('troca a marca em avisos e respostas', () => {
    expect(comNomeNovo({ title: 'Ritual da manhã', body: 'x' }).title).toBe('Rittu da manhã');
    expect(comNomeNovo('Ritual')).toBe('Rittu');
    expect(comNomeNovo({ mensagem: 'Isso foge do que eu faço no Ritual.' }).mensagem).toBe('Isso foge do que eu faço no Rittu.');
  });
  it('não mexe na palavra comum', () => {
    expect(comNomeNovo('Um ritual antes de dormir')).toBe('Um ritual antes de dormir');
  });
});
describe('nomes dos planos que ainda vêm do servidor', () => {
  it('troca pelos novos', () => {
    expect(comNomeNovo('A IA faz parte dos planos IA, IA Mais e Ilimitado.')).toBe('A IA faz parte dos planos Ritmo, Rito e Rito Livre.');
    expect(comNomeNovo('Os prêmios são a partir do plano Completo.')).toBe('Os prêmios são a partir do plano Rotina.');
  });
});
