import { test, expect } from '@playwright/test';
import path from 'node:path';
test.use({ timezoneId: 'America/Sao_Paulo', viewport: { width: 360, height: 760 } });

test('post programado: confirma, guarda o link e lê os números do print', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-21T18:10:00-03:00'));
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = (task: string) => (task === 'post_read' ? { impressoes: 1204, reacoes: 31, comentarios: null, observacao: '' } : {}); });
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true });
    const b = { kind: 'post', createdAt: 5, updatedAt: 5, dirty: 0, deleted: 0 };
    st.put({ ...b, id: 'post:1', title: 'Post de teste com um título comprido para ver se quebra direito', status: 'agendado', date: '2026-12-19' });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/'); await page.reload();
  const card = page.getByTestId('post-pendente');
  await expect(card).toContainText('O post saiu?');
  if (process.env.SHOTS) { await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await page.screenshot({ path: '/home/claude/shots/p-1.png' }); }
  await page.getByTestId('post-saiu').click();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  // Já tem dois dias no ar: a próxima pergunta é sobre os números.
  await expect(card).toContainText('Como foi com 2 dias no ar?');
  if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: '/home/claude/shots/p-2.png' }); }
  await page.getByTestId('post-medir').click();
  await expect(page.getByTestId('post-ler')).toBeInViewport();
  await page.getByTestId('post-url').fill('https://example.com/x'); await page.getByTestId('post-url').blur();
  await expect(page.getByText('Este link não é do LinkedIn')).toBeVisible();
  await page.getByTestId('post-url').fill('https://www.linkedin.com/posts/teste-1?utm_source=share'); await page.getByTestId('post-url').blur();
  await expect(page.getByRole('link', { name: 'Abrir no LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/posts/teste-1');
  await page.getByTestId('post-print').setInputFiles(path.resolve('public/icons/icon-192.png'));
  await expect(page.getByLabel('Impressões')).toHaveValue('1204');
  await expect(page.getByText('Confira com o print antes de guardar.')).toBeVisible();
  await page.getByLabel('Comentários').fill('4');
  if (process.env.SHOTS) { await page.getByTestId('post-numeros').scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await page.screenshot({ path: '/home/claude/shots/p-3.png' }); }
  await page.getByTestId('post-guardar').click();
  await expect(page.getByTestId('post-metrics')).toContainText('1.204');
  if (process.env.SHOTS) { await page.getByTestId('post-metrics').scrollIntoViewIfNeeded(); await page.waitForTimeout(3500); await page.screenshot({ path: '/home/claude/shots/p-4.png' }); }
  await page.locator('.sheet').getByRole('button', { name: 'Fechar' }).first().click();
  await expect(card).toHaveCount(0);
  await page.goto('./#/carreira/marca');
  await expect(page.getByTestId('brand-posts')).toContainText('Publicados (1)');
  await expect(page.getByTestId('brand-posts')).not.toContainText('de –');
});
