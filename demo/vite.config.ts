import { defineConfig, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(__dirname, '..');

/** `funcao:ritual-ai` traz a função do servidor inteira, sem os imports do Deno, pronta para rodar no navegador.
 *  Assim o protótipo usa os mesmos prompts e as mesmas regras do app, sem cópia para manter. */
const funcoes = () => ({
  name: 'funcoes-do-servidor',
  resolveId: (id: string) => (id.startsWith('funcao:') ? '\0' + id : undefined),
  async load(id: string) {
    if (!id.startsWith('\0funcao:')) return;
    const nome = id.slice('\0funcao:'.length);
    const ts = readFileSync(resolve(raiz, `supabase/functions/${nome}/index.ts`), 'utf8').replace(/^import .*;$/gm, '');
    return (await transformWithEsbuild(`export default function (Deno, createClient, fetch, encodeBase64) {\n${ts}\n}`, `${nome}.ts`)).code;
  }
});

/** Navegação em memória no lugar do endereço "#/tela" (ver rota.tsx). O código do app não muda. */
const rota = () => ({
  name: 'rota-em-memoria', enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (id.endsWith('/src/App.tsx')) return code.replace("import { Roteador } from './ui/Roteador';", '') + `\nimport { HashRouter as Roteador } from '${resolve(__dirname, 'rota.tsx')}';`;
    if (id.endsWith('/screens/common.tsx')) return code.replace('window.history.state?.idx', '(window as any).__atras');
    if (id.endsWith('/library/LibraryScreen.tsx')) return code.replaceAll('window.location.hash', '((window as any).__rota ?? "")');
  }
});

export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: resolve(raiz, 'public'),
  plugins: [rota(), funcoes(), react()],
  define: { 'import.meta.env.VITE_SUPABASE_URL': '"https://prototipo.invalid"', 'import.meta.env.VITE_SUPABASE_KEY': '"prototipo"', 'import.meta.env.VITE_BASE': '"./"' },
  resolve: { alias: {
    '@supabase/supabase-js': resolve(__dirname, 'servidor.ts'),
    'virtual:pwa-register': resolve(__dirname, 'sem-pwa.ts')
  } },
  build: { outDir: resolve(raiz, 'dist-demo'), emptyOutDir: true, modulePreload: false, chunkSizeWarningLimit: 4000, rollupOptions: { output: { inlineDynamicImports: true } } }
});
