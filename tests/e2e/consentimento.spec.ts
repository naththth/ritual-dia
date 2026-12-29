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
  for (const [arq, titulo] of [['termos.html', 'Termos de uso do Rittu'], ['privacidade.html', 'Privacidade no Rittu'], ['faq.html', 'Perguntas frequentes']]) {
    await page.goto(`./${arq}`);
    await expect(page.locator('h1')).toHaveText(titulo);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test('perguntas frequentes: abrem ao toque, os atalhos levam à resposta e nada é cortado', async ({ page }) => {
  for (const width of [320, 393, 1280]) {
    await page.setViewportSize({ width, height: 852 });
    await page.goto('./faq.html');
    const itens = page.locator('details');
    await expect(itens).toHaveCount(9);
    await expect(page.locator('details[open]')).toHaveCount(0);
    expect(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').length))).toBe(2);
    for (let i = 0; i < 9; i++) {
      await itens.nth(i).locator('summary').click();
      await expect(itens.nth(i).locator('.resp')).toBeVisible();
    }
    await page.waitForTimeout(500);
    expect(await medirEncaixe(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.goto('./faq.html');
  await page.locator('.fato[href="#cancelar"]').click();
  await expect(page.locator('#cancelar')).toBeVisible();
});
