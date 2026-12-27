import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

test.use({ timezoneId: 'America/Sao_Paulo', viewport: { width: 360, height: 780 } });

const FOTO = { name: 'garrafa.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };

async function semear(page: Page, plano?: string) {
  await page.clock.setFixedTime(new Date('2026-12-26T12:00:00-03:00'));
  if (plano) await page.addInitScript((p) => { (window as any).__RITUAL_TEST_RECURSOS = { links: false, convites: false, plano: p }; }, plano);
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
}
const foto = async (page: Page, nome: string) => { if (process.env.SHOTS) { await page.waitForTimeout(1600); await page.screenshot({ path: `/home/claude/shots/${nome}.png`, fullPage: true }); } };

test('plano pago: foto vira rito, selos aparecem e a loja ainda está longe', async ({ page }) => {
  await semear(page, 'completo');
  await expect(page.getByTestId('jg-agua')).toContainText('Feito. Foto da garrafa');
  await expect(page.getByTestId('jg-saldo')).toHaveText('0');
  await page.getByTestId('jg-prova-agua').setInputFiles(FOTO);
  await expect(page.getByTestId('jg-agua')).toContainText('Comprovado');
  await expect(page.getByTestId('jg-saldo')).not.toHaveText('0');
  await expect(page.getByTestId('jg-selo-treino1')).toContainText('Aquecimento');
  await expect(page.getByTestId('jg-protetor')).toBeDisabled();
  await foto(page, 'pago');
  await page.getByTestId('jg-ir-loja').click();
  await expect(page.getByTestId('jg-vale-treino')).toContainText('Faltam');
  await expect(page.getByTestId('jg-vale-treino')).toContainText('12.000');
  await expect(page.getByTestId('loja-screen')).not.toContainText('R$');
  await expect(page.getByTestId('jg-trocar-treino')).toHaveCount(0);
  await expect(page.getByTestId('jg-vale-treino')).toContainText('Camiseta de treino Rittu');
  await page.getByTestId('jg-quero-pausa').click();
  await expect(page.getByTestId('jg-vale-pausa')).toContainText('Na sua mira');
  await foto(page, 'loja');
  await page.getByTestId('jg-favoritos').click();
  await expect(page.locator('.jg-vale')).toHaveCount(1);
  await page.goto('./#/minha-constancia');
  await expect(page.getByTestId('jg-ir-loja')).toContainText('Na sua mira: Caderno Rittu');
});

test('plano grátis: sequência e selos, sem rito, foto ou troca', async ({ page }) => {
  await semear(page);
  await expect(page.getByTestId('jg-agua')).toContainText('Feito');
  await expect(page.getByTestId('jg-saldo')).toHaveCount(0);
  await expect(page.getByTestId('jg-prova-agua')).toHaveCount(0);
  await expect(page.getByTestId('jg-assinar')).toContainText('plano Completo');
  await foto(page, 'gratis');
  await page.goto('./#/loja');
  await expect(page.getByTestId('jg-vale-leitura')).toContainText('Kit Leitura Rittu');
  await expect(page.getByTestId('jg-trocar-leitura')).toHaveCount(0);
});
