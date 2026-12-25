import { describe, expect, it } from 'vitest';
import { deOutraConta } from '../../src/sync/sync';

describe('um aparelho, uma conta', () => {
  it('bloqueia só quando os dados são de outra conta', () => {
    expect(deOutraConta(undefined, 'a')).toBe(false);
    expect(deOutraConta('a', 'a')).toBe(false);
    expect(deOutraConta('a', 'b')).toBe(true);
  });
});
