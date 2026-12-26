import { test, expect } from '@playwright/test';
import { medirEncaixe } from './fixtures/encaixe';

test('retirar a autorização trava o app; aceitar de novo libera', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
  const w = page.getByTestId('wizard');
  for (let i = 0; i < 18 && (await w.count()); i++) {
    const antes = await w.getAttribute('data-passo');
    if (antes === 'modulos') await page.getByTestId('md-tarefas').click();
    await page.getByTestId('wz-seguir').click();
    if (antes === 'pronto') break;
    await expect(w).not.toHaveAttribute('data-passo', antes!);
  }
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await page.goto('./#/ajustes');
  await page.getByTestId('privacidade').locator('.fold-head').click();
  await page.getByTestId('retirar-consentimento').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('consentimento')).toContainText('retirada');
  expect(await medirEncaixe(page)).toEqual([]);
  await page.reload();
  await expect(page.getByTestId('aceitar')).toBeDisabled();
  await expect(page.getByTestId('levar-dados')).toBeVisible();
  await page.getByTestId('wz-aceite').check();
  await page.getByTestId('aceitar').click();
  await expect(page.getByTestId('consentimento')).toHaveCount(0);
});

test('termos e política abrem', async ({ page }) => {
  for (const [arq, titulo] of [['termos.html', 'Termos de uso do Ritual'], ['privacidade.html', 'Privacidade no Ritual'], ['faq.html', 'Perguntas frequentes']]) {
    await page.goto(`./${arq}`);
    await expect(page.locator('h1')).toHaveText(titulo);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});
