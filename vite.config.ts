import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** Só no app publicado: o navegador recusa script de fora, script solto na página e eval. O dev do Vite precisa deles. */
const travaDeScripts = {
  name: 'trava-de-scripts',
  apply: 'build' as const,
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: "script-src 'self'; object-src 'none'; base-uri 'self'" }, injectTo: 'head-prepend' as const }]
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.VITE_BASE || '/';
  return {
    base,
    plugins: [
      react(),
      travaDeScripts,
      VitePWA({
        registerType: 'prompt',
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,png,svg,json}', '**/unbounded-latin-500*.woff2', '**/figtree-latin-wght*.woff2'],
          globIgnores: ['**/*latin-ext*', 'email/**', '**/data/marcas.json'] // marcas: só na primeira busca (nutrition.ts)
        },
        includeAssets: ['icons/*.png', 'icons/*.svg'],
        manifest: {
          id: base,
          name: 'Rittu',
          short_name: 'Rittu',
          description: 'Seu dia, registrado com poucos toques.',
          lang: 'pt-BR',
          start_url: base + '?app=1', // marca a janela do app instalado (as notificações abrem nela, não no Chrome)
          scope: base,
          display: 'standalone',
          orientation: 'natural',
          background_color: '#F5EFEA',
          // Vinho da barra de baixo: o Android pinta com ela a barra de botões do app instalado (domain/paletas.ts cuida da de cima).
          theme_color: '#3D130D',
          // Clique direito no ícone (PC) ou toque longo (celular): atalho direto para as tarefas.
          shortcuts: [{ name: 'Tarefas', short_name: 'Tarefas', url: base + '#/listas', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] }],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg}', '**/unbounded-latin-500*.woff2', '**/figtree-latin-wght*.woff2'],
          globIgnores: ['**/*latin-ext*', 'email/**'],
          navigateFallback: base + 'index.html',
          navigateFallbackDenylist: [/^\/auth/],
          runtimeCaching: []
        }
      })
    ],
    test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] }
  } as any;
});
