// A marca é feminina (decisão dela, 29/12/2026): a Rittu, na Rittu, da Rittu.
import { expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const arquivos = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(path.join(d, e.name)) : /\.(tsx?|m?js|mts|html|sql|ics)$/.test(e.name) ? [path.join(d, e.name)] : []));
it('nenhum texto trata a Rittu no masculino', () => {
  // jogo.ts: só um comentário, igual no app e na função; muda junto no próximo deploy da ritual-jogo.
  const errados = ['src', 'public', 'site', 'supabase'].flatMap(arquivos).filter((f) => !/jogo\.ts$|node_modules|dist/.test(f)).flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/(?<![\wÀ-ú-])(?:o|do|no|ao|pelo|um|seu|meu|nosso|este|esse)(?:\s|%20|<b>)+Rittu\b/gi)].map((m) => `${f}: ${m[0]}`));
  expect(errados).toEqual([]);
});
