// Tela "Seu mês": o relatório de quem está no Começo, com o que a IA leu e a comparação de planos. Só dados de exemplo.
import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import { dadosDeExemplo } from '../../src/domain/relatorio';

async function abrir(page: Page, dados: unknown) {
  await page.addInitScript((d) => { (window as any).__RITUAL_TEST_RELATORIO = d; }, dados);
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true, callMe: 'Alex' });
    await new Promise((r) => { tx.oncomplete = r; });
  });
}

test('com relatório: áreas, leitura, o que mais a IA lê e o plano que combina', async ({ page }) => {
  await abrir(page, dadosDeExemplo('Alex'));
  await page.goto('./#/indicadores'); await page.reload();
  await page.getByTestId('ind-mes').click();
  await expect(page.getByTestId('seu-mes')).toBeVisible();
  await expect(page.getByTestId('sm-leitura')).toBeVisible();
  await expect(page.getByTestId('sm-teasers')).toBeVisible();
  await expect(page.getByTestId('sm-planos').locator('article')).toHaveCount(5);
  await expect(page.getByText('Combina com o seu uso')).toHaveCount(1);
  await page.getByTestId('sm-ver-planos').click();
  await expect(page).toHaveURL(/#\/planos/);
});

test('sem relatório: a tela explica quando ele chega e o atalho não aparece', async ({ page }) => {
  await abrir(page, null);
  await page.goto('./#/indicadores'); await page.reload();
  await expect(page.getByTestId('ind-mes')).toHaveCount(0);
  await page.goto('./#/seu-mes'); await page.reload();
  await expect(page.getByTestId('sm-vazio')).toBeVisible();
});
