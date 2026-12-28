import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', timeout: 60_000, workers: 1, reporter: [['list']],
  use: { baseURL: 'http://localhost:4181/', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 390, height: 844 }, launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} },
  webServer: { command: 'npx vite preview -c site/vite.config.mjs --port 4181 --strictPort', url: 'http://localhost:4181/', reuseExistingServer: false, cwd: '..' }
});
