import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const FIXTURE = path.resolve('tests/e2e/fixtures/sample.json');
const MONDAY = new Date('2026-10-19T07:10:00-03:00');

async function onboard(page: Page) {
  await page.clock.setFixedTime(MONDAY);
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('import-preview')).toContainText('4 tarefas sem dia marcado');
  await page.getByTestId('do-import').click();
  await page.getByTestId('wz-aceite').check(); await page.getByTestId('go-review').click();
  for (const name of ['Gel de limpeza', 'Sérum calmante', 'Creme hidratante', 'Protetor FPS 50', 'Retinol']) {
    await page.getByRole('button', { name: `Tenho: ${name}`, exact: true }).click();
  }
  await page.getByTestId('review-plan').click();
  // rotina-base da manhã
  await page.getByTestId('edit-base').click();
  for (const name of ['Gel de limpeza', 'Creme hidratante', 'Protetor FPS 50']) {
    await page.locator('.sheet [data-testid=product-pick]', { hasText: name }).click();
  }
  await page.getByRole('button', { name: 'Pronto' }).click();
  await page.getByTestId('plan-save').click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
}

const produto = { code: '7890000000017', product_name: 'Biscoito Sem Tabela', brands: 'Teste', nutriments: {} };

test('busca junta TACO, IBGE, USDA e marcas, sem produto vazio', async ({ page }) => {
  await page.route(/openfoodfacts\.org/, (r) => r.fulfill({ json: { products: [produto] } }));
  await onboard(page);
  await page.goto('./#/alimentacao/refeicao?m=almoco');
  const busca = page.getByLabel('Buscar alimento', { exact: true });
  await busca.fill('hommus');
  await expect(page.getByTestId('taco-option').filter({ hasText: 'Homus' }).first()).toContainText('USDA');
  await busca.fill('esfiha de carne');
  await expect(page.getByTestId('taco-option').first()).toContainText('IBGE');
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/shots/tabelas-busca.png' });
  await busca.fill('whey dux');
  await expect(page.getByTestId('marca-option').first()).toContainText('kcal');
  await expect(page.getByText('Biscoito Sem Tabela')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/shots/tabelas-marcas.png' });
  // Medida caseira do IBGE já vem na ficha
  await busca.fill('esfiha de carne');
  await page.getByTestId('taco-option').first().click();
  await expect(page.getByTestId('qty-sheet')).toBeVisible();
  await expect(page.getByRole('radio', { name: /unidade/ })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/shots/tabelas-ficha.png' });
});

test('produto sem tabela nutricional aproveita os valores de um parecido', async ({ page }) => {
  await page.route(/openfoodfacts\.org\/api\/v2\/product/, (r) => r.fulfill({ json: { product: produto } }));
  await onboard(page);
  await page.goto('./#/alimentacao/refeicao?m=lanche');
  await page.getByTestId('label-tile').click();
  const form = page.getByTestId('food-form');
  await form.getByTestId('barcode-open').click();
  await page.getByLabel('Código de barras').last().fill(produto.code);
  await page.getByTestId('barcode-sheet').getByRole('button', { name: 'Buscar' }).click();
  await expect(form.getByLabel('Nome do alimento')).toHaveValue(/Biscoito Sem Tabela/);
  await form.getByLabel('Buscar alimento parecido').fill('biscoito maisena');
  if (process.env.SHOTS) await page.screenshot({ path: 'test-results/shots/tabelas-parecido.png' });
  await form.getByTestId('taco-option').first().click();
  await expect(form.getByLabel('Nome do alimento')).toHaveValue(/Biscoito Sem Tabela/);
  await expect(form.getByLabel('kcal', { exact: true })).not.toHaveValue('');
  await expect(form.getByTestId('sem-tabela')).toHaveCount(0);
});
