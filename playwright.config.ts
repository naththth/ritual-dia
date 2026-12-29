import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  // Na máquina do GitHub, mais lenta, um teste que oscila tem nova chance.
  retries: process.env.CI ? 2 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4174/',
    // O tour do primeiro uso cobriria o Hoje em todos os testes; guia.spec.ts liga de novo.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4174', localStorage: [{ name: 'rittu-sem-tour', value: '1' }] }] },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    acceptDownloads: true,
    // Sem acesso ao download do Playwright, dá para apontar para um Chrome já instalado.
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}
  },
  webServer: { command: 'npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174/', reuseExistingServer: true }
});
