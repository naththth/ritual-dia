import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', timeout: 90_000, workers: 1, reporter: [['list']],
  use: { baseURL: 'http://localhost:4175/', storageState: { cookies: [], origins: [{ origin: 'http://localhost:4175', localStorage: [{ name: 'rittu-sem-tour', value: '1' }] }] }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 393, height: 760 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} },
  webServer: { command: 'npx vite preview -c demo/vite.config.ts --port 4175 --strictPort', url: 'http://localhost:4175/', reuseExistingServer: false, cwd: '..' }
});
