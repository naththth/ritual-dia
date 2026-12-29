import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
// Voltar de tela: a atual desliza para fora e a anterior aparece no ponto em que estava. Fechar folha não anima.
test.use({ viewport: { width: 360, height: 640 } });

async function abrir(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-04T12:00:00-03:00'));
  await page.addInitScript(() => {
    (window as any).__RITUAL_TEST_AI = () => ({});
    (window as any).__voltas = 0;
    const original = document.startViewTransition?.bind(document);
    if (original) document.startViewTransition = ((f: any) => { (window as any).__voltas++; return ((window as any).__t = original(f)); }) as any;
  });
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.evaluate(async () => {
    const req = indexedDB.open('ritual');
    const db: IDBDatabase = await new Promise((r) => { req.onsuccess = () => r(req.result); });
    const tx = db.transaction(['records'], 'readwrite');
    const st = tx.objectStore('records');
    const g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, reviewDone: true });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/');
  await page.reload();
  await expect(page.getByTestId('fab')).toBeVisible();
}
const voltas = (page: Page) => page.evaluate(() => (window as any).__voltas as number);
const rolagem = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const aba = (page: Page, nome: string) => page.locator('.bottombar').getByText(nome, { exact: true }).evaluate((el: HTMLElement) => (el.closest('a,button') as HTMLElement).click());

test('voltar desliza, devolve o ponto exato e limpa tudo no fim', async ({ page }) => {
  await abrir(page);
  await expect.poll(() => page.evaluate(() => { window.scrollTo(0, 420); return Math.round(window.scrollY); })).toBe(420);
  await aba(page, 'Dieta');
  await expect(page).toHaveURL(/alimentacao/);
  await page.waitForTimeout(400);
  expect(await voltas(page), 'ir não anima').toBe(0);
  expect(await rolagem(page)).toBe(0);
  if (process.env.SHOTS) {
    // Congela a transição no meio, para ver as duas telas.
    await page.evaluate(async () => {
      history.back();
      while (!(window as any).__t) await new Promise((r) => setTimeout(r, 5));
      await (window as any).__t.ready;
      for (const a of document.getAnimations()) if ((a.effect as any)?.pseudoElement?.includes('view-transition')) { a.pause(); a.currentTime = 70; }
    });
    await page.screenshot({ path: '/tmp/shots/voltar-meio.png' });
    await page.evaluate(() => { for (const a of document.getAnimations()) if ((a.effect as any)?.pseudoElement?.includes('view-transition')) a.play(); });
  } else await page.goBack();
  await expect.poll(() => voltas(page)).toBe(1);
  await expect(page.locator('html.voltando')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/$/);
  expect(await rolagem(page)).toBe(420);
});

test('fechar uma folha pelo voltar não anima nem muda a rolagem', async ({ page }) => {
  await abrir(page);
  await expect.poll(() => page.evaluate(() => { window.scrollTo(0, 300); return Math.round(window.scrollY); })).toBe(300);
  await page.getByTestId('fab').click();
  await expect(page.locator('.sheet')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.sheet')).toHaveCount(0);
  expect(await voltas(page)).toBe(0);
  expect(await rolagem(page)).toBe(300);
});

test('duas voltas seguidas terminam na tela certa', async ({ page }) => {
  await abrir(page);
  await aba(page, 'Treino');
  await expect(page).toHaveURL(/treino/);
  await aba(page, 'Dieta');
  await expect(page).toHaveURL(/alimentacao/);
  await page.evaluate(() => { history.back(); setTimeout(() => history.back(), 60); });
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await expect(page.locator('html.voltando')).toHaveCount(0);
});

test('botão Voltar desliza; com menos movimento, volta direto', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => { window.location.hash = '#/ajustes'; });
  await page.reload(); // aberta sem histórico do app: Voltar leva ao Hoje
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  expect(await voltas(page)).toBe(1);
  await expect(page.locator('html.voltando')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await aba(page, 'Dieta');
  await expect(page).toHaveURL(/alimentacao/);
  await page.goBack();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  expect(await voltas(page)).toBe(1);
});
