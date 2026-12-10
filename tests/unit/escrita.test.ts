import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { regrasDeEscrita } from '../../src/domain/escrita';

describe('regras de escrita da IA', () => {
  it('completa nas especialistas, leve na Mente, nenhuma na leitura de foto', () => {
    expect(regrasDeEscrita('day_brief')!.join(' ')).toContain('até 20 palavras');
    expect(regrasDeEscrita('mind_care')).toHaveLength(1);
    expect(regrasDeEscrita('plate_read')).toBeUndefined();
  });
});

// Um nome para cada coisa (ver docs/glossario.md): o termo antigo não volta para as telas.
describe('glossário', () => {
  const arquivos = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`; return statSync(p).isDirectory() ? arquivos(p) : [p]; });
  const proibidos = [/'Pele da (manhã|noite)'/, />Pulei</, />Não deu</, />Salvar( \w+)?</, /'Salvar e seguir'/, /Novo registro</, />Anotar</];
  it('nenhuma tela usa o termo antigo', () => {
    const achados = arquivos('src/screens').flatMap((f) => proibidos.filter((r) => r.test(readFileSync(f, 'utf8'))).map((r) => `${f}: ${r}`));
    expect(achados).toEqual([]);
  });
});
