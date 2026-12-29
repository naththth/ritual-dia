import { defineConfig, devices } from '@playwright/test';
// O motor do Safari com as medidas do iPhone, do iPad e do Mac. Instale uma vez: npx playwright install --with-deps webkit
// Não use page.reload() depois de navegar por toque: este WebKit cai com pushState + recarregar até numa página vazia (defeito dele, não do app).
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000, workers: 2, fullyParallel: true, reporter: [['list']],
  use: { ...devices['iPhone 15'], baseURL: 'http://localhost:4174/', storageState: { cookies: [], origins: [{ origin: 'http://localhost:4174', localStorage: [{ name: 'rittu-sem-tour', value: '1' }] }] }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' },
  projects: [
    { name: 'iphone', testMatch: /(responsivo|aparelhos|barras|training-cards|menu)\.spec\.ts/ },
    { name: 'mac', testMatch: /web\.spec\.ts/, use: { ...devices['Desktop Safari'] } }
  ],
  webServer: { command: 'npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174/', reuseExistingServer: true }
});
