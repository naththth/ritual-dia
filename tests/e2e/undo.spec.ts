import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

async function entrar(page: Page) {
  await page.clock.install({ time: new Date('2026-10-20T20:00:00-03:00') });
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite');
    const st = tx.objectStore('records');
    const g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true });
    st.put({ id: 'workout:teste', kind: 'workout', date: '2026-10-20', modalityId: 'mod:lpo', duration: 60, deleted: 0, dirty: 0, updatedAt: 5, createdAt: 5 });
    st.put({ id: 'meal:2026-10-20:almoco', kind: 'meal', date: '2026-10-20', mealType: 'almoco', items: [{ foodId: 'food:x', portion: '100 g', grams: 100 }], deleted: 0, dirty: 0, updatedAt: 5, createdAt: 5 });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/');
  await page.reload();
  await expect(page.getByTestId('fab')).toBeVisible();
}

// Exclusão sem confirmação precisa de volta à vista: o Desfazer aparece no lugar.
test('excluir um treino deixa Desfazer no lugar e traz o treino de volta', async ({ page }) => {
  await entrar(page);
  await page.goto('./#/treino/registrar');
  const excluir = page.getByRole('button', { name: 'Excluir treino' });
  await excluir.click();
  const volta = page.getByTestId('undo-workout');
  await expect(volta).toContainText('Treino excluído');
  await expect(excluir).toHaveCount(0);
  await volta.getByRole('button', { name: 'Desfazer' }).click();
  await expect(excluir).toHaveCount(1);
});

test('Registrar destaca quatro itens e Indicadores reúne as telas em abas', async ({ page }) => {
  await entrar(page);
  await page.getByTestId('fab').click();
  await expect(page.locator('.reg-big')).toHaveCount(4);
  await page.getByRole('button', { name: 'Fechar' }).click();
  await page.goto('./#/indicadores');
  await page.getByTestId('ind-tab-peso').click();
  await expect(page.getByTestId('weight-screen')).toBeVisible();
});

test('Desfazer também no Treino (aba) e na refeição', async ({ page }) => {
  await entrar(page);
  await page.goto('./#/treino');
  await page.getByTestId('workout-card').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Excluir treino' }).click();
  await page.getByTestId('undo-workout').getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByTestId('workout-card')).toHaveCount(1);
  await page.goto('./#/alimentacao/refeicao?m=almoco');
  const apagar = page.getByRole('button', { name: 'Apagar refeição' });
  await apagar.click();
  await expect(apagar).toHaveCount(0);
  await page.getByTestId('undo-meal').getByRole('button', { name: 'Desfazer' }).click();
  await expect(apagar).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(apagar).toBeVisible();
});

test('apagar a rotina de cuidados fica na tela e dá para desfazer', async ({ page }) => {
  await entrar(page);
  await page.goto('./#/pele?d=2026-10-20&p=am');
  await page.getByRole('button', { name: 'Pular', exact: true }).click(); // grava o registro do período
  await expect(page.getByTestId('skin-screen')).toHaveCount(0);
  await page.goto('./#/pele?d=2026-10-20&p=am');
  const apagar = page.getByRole('button', { name: 'Apagar', exact: true });
  await apagar.click();
  await expect(apagar).toHaveCount(0);
  await page.waitForTimeout(1200);
  await expect(apagar).toHaveCount(0); // o auto-save não recria o que ela apagou
  await page.getByTestId('undo-skin').getByRole('button', { name: 'Desfazer' }).click();
  await expect(apagar).toBeVisible();
});
