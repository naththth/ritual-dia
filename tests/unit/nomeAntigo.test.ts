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
