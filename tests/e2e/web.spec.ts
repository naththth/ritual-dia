import { test, expect } from '@playwright/test';
import path from 'node:path';
const ROTAS = ['#/', '#/treino', '#/alimentacao', '#/alimentacao/refeicao?m=almoco', '#/cuidados', '#/pele?p=am', '#/mente', '#/ritual/pm', '#/indicadores', '#/evolucao', '#/semana', '#/peso', '#/listas', '#/habitos', '#/carreira/marca', '#/pauta', '#/leitura', '#/calendario', '#/ajustes', '#/personalizar', '#/informacoes', '#/resumo/treino'];
for (const largura of [820, 1000, 1440, 1920]) test(`tela larga, ${largura} px: nada passa da borda e o menu certo aparece`, async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: largura, height: 860 });
  await page.goto('./');
  if (largura >= 1000) await expect(page.locator('.vitrine .cena').first()).toBeVisible();
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const tx = db.transaction('records', 'readwrite'), st = tx.objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    st.put({ ...g.result, onboarded: true, tratamento: 'f', reviewDone: true }); await new Promise((r) => { tx.oncomplete = r; });
  });
  const ruins: string[] = [];
  for (const r of ROTAS) {
    await page.goto('./' + r); await page.reload(); await page.waitForTimeout(350);
    ruins.push(...await page.evaluate((rota) => {
      const esq = document.querySelector('.lateral')?.getBoundingClientRect().right ?? 0, out: string[] = [];
      for (const el of Array.from(document.querySelectorAll('.screen button, .screen h1, .screen h2, .screen p, .screen input, .screen .block, .ritual button, .ritual h1'))) {
        if (el.closest('.chips.scroll, .ind-tabs, .sr-only, .li-gallery, .photo-strip, [hidden]')) continue;
        const b = el.getBoundingClientRect(); if (b.width && b.height && (b.right > innerWidth + 1 || b.left < esq - 1)) out.push(`${rota} ${el.tagName}.${el.className} ${Math.round(b.left)}-${Math.round(b.right)}`);
      }
      return out;
    }, r));
  }
  expect(ruins).toEqual([]);
  await page.goto('./#/');
  if (largura >= 1000) {
    await expect(page.locator('.bottombar')).toBeHidden();
    await page.getByTestId('lateral').getByTestId('dr-treino').click();
    await expect(page).toHaveURL(/#\/treino$/);
    await page.getByTestId('lt-registrar').click();
    const s = (await page.locator('.sheet').boundingBox())!; // janela no meio, inteira na tela
    expect(s.y).toBeGreaterThan(10); expect(s.y + s.height).toBeLessThan(860);
  } else await expect(page.locator('.bottombar')).toBeVisible();
});

test('instalar pelo navegador: o botão aparece quando o navegador oferece', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('instalar')).toHaveCount(0);
  await page.evaluate(() => { const e: any = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { (window as any).__pediu = true; }; window.dispatchEvent(e); });
  await page.getByTestId('instalar').click();
  expect(await page.evaluate(() => (window as any).__pediu)).toBe(true);
});
