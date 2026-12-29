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
  // Curto (pedido dela em 29/12/2026), mas com tudo o que a pessoa precisa autorizar de forma expressa.
  const aceite = (await page.locator('.aceite').textContent())!;
  for (const parte of ['18 anos', 'termos de uso', 'saúde', 'IA', 'fora do Brasil', 'relatório mensal', 'política de privacidade']) expect(aceite).toContain(parte);
  expect(aceite.length).toBeLessThan(250);
  await page.getByTestId('wz-aceite').check();
  await page.getByTestId('aceitar').click();
  await expect(page.getByTestId('consentimento')).toHaveCount(0);
});

const PAGINAS: [string, string, number][] = [['termos.html', 'Termos de uso da Rittu', 9], ['privacidade.html', 'Privacidade na Rittu', 7], ['faq.html', 'Perguntas frequentes', 10]];
for (const [arq, titulo, n] of PAGINAS) {
  test(`${arq}: os temas abrem ao toque, os atalhos levam à resposta e nada é cortado`, async ({ page }) => {
    for (const width of [320, 393, 1280]) {
      await page.setViewportSize({ width, height: 852 });
      await page.goto(`./${arq}`);
      await expect(page.locator('h1')).toHaveText(titulo);
      const itens = page.locator('details');
      await expect(itens).toHaveCount(n);
      await expect(page.locator('details[open]')).toHaveCount(0);
      expect(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').length))).toBe(2);
      for (let i = 0; i < n; i++) {
        await itens.nth(i).locator('summary').click();
        await expect(itens.nth(i).locator('.resp')).toBeVisible();
      }
      await page.waitForTimeout(500);
      expect(await medirEncaixe(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('.voltar')).toBeInViewport();
    }
    await page.goto(`./${arq}`);
    for (const fato of await page.locator('.fato').all()) {
      await fato.click();
      await expect(page.locator((await fato.getAttribute('href'))!)).toBeVisible();
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }
  });
}

test('perguntas: cancelar, excluir e reembolso só na última (pedido dela em 28/12/2026)', async ({ page }) => {
  await page.goto('./faq.html');
  await expect(page.locator('.resp').last()).toHaveAttribute('id', 'encerrar');
  const texto = (await page.locator('main').textContent())!;
  expect(texto.split('Como cancelo a assinatura')[0]).not.toMatch(/desist|cancel|reembols|7 dias/i);
  expect(texto).not.toMatch(/desist/i);
});

test('termos e privacidade: abrir tudo, e link direto para um tema', async ({ page }) => {
  await page.goto('./privacidade.html#lista');
  await expect(page.locator('#lista')).toBeInViewport();
  await page.locator('[data-tudo]').click();
  await expect(page.locator('details:not([open])')).toHaveCount(0);
  await page.locator('[data-tudo]').click();
  await expect(page.locator('details[open]')).toHaveCount(0);
});

test('voltar: retoma a tela de origem, fecha a janela do aceite e, sem origem, vai ao início', async ({ page, context }) => {
  await page.goto('./');
  await page.locator('a[href="privacidade.html"]').click();
  await expect(page.locator('h1')).toHaveText('Privacidade na Rittu');
  await page.locator('footer a[href="termos.html"]').click();
  await page.locator('.voltar').click();
  await expect(page.locator('h1')).toHaveText('Privacidade na Rittu');
  await page.locator('.voltar').click();
  await page.getByTestId('start-novo').click();
  await page.getByTestId('wz-nome').fill('Alex');
  const [outra] = await Promise.all([context.waitForEvent('page'), page.locator('a[href="termos.html"]').click()]);
  await outra.waitForLoadState();
  // A janela pode fechar antes de o clique terminar: o que vale é ela fechar.
  await Promise.all([outra.waitForEvent('close'), outra.locator('.voltar').click().catch(() => {})]);
  await expect(page.getByTestId('wz-nome')).toHaveValue('Alex');
  await page.goto('about:blank'); await page.goto('./faq.html');
  await page.locator('.voltar').click();
  await expect(page.getByTestId('start-novo')).toBeVisible();
});
