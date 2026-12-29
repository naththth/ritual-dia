// Check-in para qualquer pessoa: a versão geral é o padrão; a de oscilação é opcional e as duas não se misturam.
import { test, expect, type Page } from '@playwright/test';
import { semear } from './fixtures/semear';

const foto = async (page: Page, n: string) => { if (process.env.SHOTS) await page.screenshot({ path: `/tmp/shots/${n}.png`, fullPage: true }); };
const mood = (page: Page, id: string) => page.evaluate(async (k) => {
  const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
  const g = db.transaction('records').objectStore('records').get(k);
  return await new Promise<any>((r) => { g.onsuccess = () => r(g.result); });
}, id);

for (const width of [320, 393]) test(`noite geral em ${width} px: energia, corpo, mente, sentido e áreas`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await semear(page, { plano: 'completo', cortesia: [] });
  await page.goto('./#/ritual/pm'); await page.reload();
  const tela = page.getByTestId('ritual-pm');
  await expect(page.getByTestId('checkin-geral')).toBeVisible();
  await expect(tela).not.toContainText(/Irritabilidade|acelerad|Gasto impulsivo|seu normal/);
  await expect(page.getByTestId('rt-mood-0')).toHaveCount(0);
  await page.getByTestId('g-energy-3').click();
  await page.getByTestId('g-corpo-2').click();
  await page.getByTestId('g-mente-5').click();
  await page.getByTestId('g-sentido-0').click();
  expect(await page.locator('[data-testid^="g-area-"]').count()).toBeLessThanOrEqual(6);
  await page.locator('[data-testid^="g-area-"]').first().click();
  await foto(page, `geral-noite-${width}`);
  await page.getByTestId('rt-checkin-save').click();
  await expect(tela).toContainText('O dia em resumo');
  const m = await mood(page, 'mood:2026-12-21:pm');
  expect(m).toMatchObject({ energy: 2, corpo: 2, mente: 5, sentido: 'sim' });
  expect(m.mood).toBeUndefined();
  expect(Object.keys(m.areas)).toHaveLength(1);
  await page.goto('./#/mente');
  await expect(page.getByTestId('mood-hero')).toContainText('Ótima');
  await expect(page.getByTestId('checkin-pm')).toContainText('Mente ótima');
  await foto(page, `geral-mente-${width}`);
  await page.getByRole('tab', { name: 'Painel' }).click();
  await expect(page.getByTestId('mind-panel')).toContainText('mente, média');
  await expect(page.getByTestId('baseline')).toHaveCount(0);
  await foto(page, `geral-painel-${width}`);
});

test('manhã geral e a troca para a versão de oscilação, sem perder registro', async ({ page }) => {
  await semear(page, { plano: 'completo', cortesia: [] });
  await page.goto('./#/ritual/am'); await page.reload();
  await page.getByTestId('g-sono-3').click();
  await page.getByTestId('g-energy-5').click();
  await page.getByTestId('g-corpo-4').click();
  await page.getByTestId('g-mente-4').click();
  await foto(page, 'geral-manha');
  await page.getByTestId('rt-checkin-save').click();
  await expect(page.getByTestId('ritual-am')).toContainText('Antes de sair');
  expect(await mood(page, 'mood:2026-12-21:am')).toMatchObject({ sleepQuality: 1, energy: 4, corpo: 4, mente: 4 });
  await page.goto('./#/mente/ajustes');
  await expect(page.getByTestId('oscila')).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('oscila').click();
  await expect(page.getByTestId('oscila')).toHaveAttribute('aria-checked', 'true');
  await foto(page, 'geral-ajuste');
  await page.goto('./#/ritual/am');
  await page.getByTestId('rt-tab-acordar').click();
  await expect(page.getByTestId('rt-mood-1')).toBeVisible();
  await expect(page.getByTestId('checkin-geral')).toHaveCount(0);
  await page.getByTestId('rt-mood-1').click();
  await page.getByTestId('rt-checkin-save').click();
  await expect(page.getByTestId('ritual-am')).toContainText('Antes de sair');
  // As duas escalas convivem no registro, cada uma no seu campo.
  expect(await mood(page, 'mood:2026-12-21:am')).toMatchObject({ mood: 1, mente: 4, corpo: 4 });
});
