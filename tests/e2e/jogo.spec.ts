import { test, expect } from '@playwright/test';
import path from 'node:path';

test.use({ timezoneId: 'America/Sao_Paulo' });

test('constância: registrar água rende moeda, atalho leva à tela, e a loja ainda não troca produto', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-21T12:00:00-03:00'));
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  await page.goto('./#/');
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true, waterGoalMl: 100 });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.reload();
  await expect(page.getByTestId('jg-atalho')).toContainText('0 dias seguidos');
  await page.getByTestId('water').click();
  await page.getByTestId('jg-atalho').click();
  await expect(page.getByTestId('constancia-screen')).toBeVisible();
  await expect(page.getByTestId('jg-agua')).toContainText('Feito. Foto da garrafa');
  await expect(page.getByTestId('jg-saldo')).toHaveText('0');
  await page.getByTestId('jg-prova-agua').setInputFiles({ name: 'garrafa.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.getByTestId('jg-agua')).toContainText('Comprovado');
  await expect(page.getByTestId('jg-saldo')).not.toHaveText('0');
  await expect(page.getByTestId('jg-protetor')).toBeDisabled();
  await page.getByTestId('jg-quero-camiseta').click();
  await expect(page.getByTestId('jg-quero-camiseta')).toHaveAttribute('aria-pressed', 'true');
  if (process.env.SHOTS) {
    await page.screenshot({ path: '/home/claude/shots/jogo.png', fullPage: true });
    await page.goto('./#/'); await page.waitForTimeout(600);
    await page.screenshot({ path: '/home/claude/shots/jogo-hoje.png' });
  }
});
