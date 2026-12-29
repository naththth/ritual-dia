import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
// Tela aberta por toque começa em cima; voltar devolve ao ponto em que se estava.
test.use({ viewport: { width: 360, height: 640 } });

const rolagem = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
/** Rola até o fim e confere que rolou, para o teste não passar numa tela que nem rola. */
async function descer(page: Page) {
  await expect.poll(() => page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); return Math.round(window.scrollY); })).toBeGreaterThan(80);
}
async function abrir(page: Page, hora: string) {
  await page.clock.setFixedTime(new Date(`2026-11-04T${hora}:00-03:00`));
  await page.addInitScript(() => { (window as any).__RITUAL_TEST_AI = () => ({}); });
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
    st.put({ ...g.result, onboarded: true, tratamento: 'f', reviewDone: true });
    await new Promise((r) => { tx.oncomplete = r; });
  });
  await page.goto('./#/');
  await page.reload();
}

for (const [p, hora, salvar] of [['am', '07:30', 'rt-checkin-save'], ['pm', '21:30', 'rt-checkin-save']] as const) {
  test(`ritual ${p}: abre em cima, e cada passo também`, async ({ page }) => {
    await abrir(page, hora);
    const hero = page.getByTestId(`ritual-hero-${p}`);
    await expect(hero).toBeVisible();
    await descer(page);
    // Toque sem o Playwright rolar a tela até o botão.
    await hero.evaluate((el: HTMLElement) => el.click());
    await expect(page.getByTestId(`ritual-${p}`).locator('.rt-title')).toBeInViewport();
    await page.waitForTimeout(400);
    expect(await rolagem(page)).toBe(0);
    await descer(page);
    await page.getByTestId(salvar).click();
    await expect(page.getByTestId(salvar)).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(await rolagem(page)).toBe(0);
  });
}

test('telas do menu e atalhos por endereço abrem em cima; voltar devolve ao ponto anterior', async ({ page }) => {
  await abrir(page, '12:00');
  await expect(page.getByTestId('fab')).toBeVisible();
  for (const r of ['/ajustes', '/perfil', '/treino', '/alimentacao', '/indicadores']) {
    await descer(page);
    await page.evaluate((x) => { window.location.hash = `#${x}`; }, r);
    await page.waitForTimeout(400);
    expect(await rolagem(page), r).toBe(0);
  }
  await page.goto('./#/ajustes');
  await page.waitForTimeout(400);
  await descer(page);
  const antes = await rolagem(page);
  const link = page.getByRole('navigation').getByRole('button', { name: 'Hoje' }).or(page.getByRole('navigation').getByRole('link', { name: 'Hoje' })).first();
  await link.evaluate((el: HTMLElement) => el.click());
  await expect(page).toHaveURL(/#\/$/);
  await page.waitForTimeout(400);
  expect(await rolagem(page)).toBe(0);
  await page.goBack();
  await expect.poll(() => rolagem(page)).toBeGreaterThan(antes / 2);
});

test('Dieta: refeição, plano, alimentos e refeições prontas abrem em cima', async ({ page }) => {
  await abrir(page, '12:00');
  await page.goto('./#/alimentacao');
  const refeicoes = page.locator('[data-testid^="add-"]');
  await expect(refeicoes.first()).toBeVisible();
  // A última refeição do dia fica no fim da tela: é de lá que a rolagem vinha junto.
  await descer(page);
  await refeicoes.last().evaluate((el: HTMLElement) => el.click());
  await expect(page).toHaveURL(/alimentacao\/refeicao/);
  await page.waitForTimeout(500);
  expect(await rolagem(page), 'refeição').toBe(0);
  // As abas da área, tocadas a partir do fim da tela.
  const abas = page.getByTestId('area-nav-alimentacao').getByRole('tab');
  await page.goto('./#/alimentacao');
  await expect(refeicoes.first()).toBeVisible();
  const n = await abas.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 1; i < n; i++) {
    const r = await abas.nth(i).innerText();
    await page.goto('./#/alimentacao');
    await expect(refeicoes.first()).toBeVisible();
    await descer(page);
    await abas.nth(i).evaluate((el: HTMLElement) => el.click());
    await expect(page).not.toHaveURL(/alimentacao$/);
    await page.waitForTimeout(500);
    expect(await rolagem(page), r).toBe(0);
  }
});

test('horário do sono: o anel de foco contorna o cartão, com respiro em volta do texto', async ({ page }) => {
  await abrir(page, '07:30');
  await page.getByTestId('ritual-hero-am').click();
  const campo = page.getByLabel('Acordei às');
  await campo.click();
  const m = await campo.evaluate((el) => {
    const c = el.closest('label')!; const a = el.getBoundingClientRect(), b = c.getBoundingClientRect();
    return { campo: getComputedStyle(el).outlineStyle, cartao: getComputedStyle(c).outlineStyle, esquerda: a.left - b.left, baixo: b.bottom - a.bottom };
  });
  expect(m.campo).toBe('none');
  expect(m.cartao).toBe('solid');
  expect(m.esquerda).toBeGreaterThanOrEqual(10);
  expect(m.baixo).toBeGreaterThanOrEqual(8);
  if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: '/tmp/shots/topo-horario.png' }); }
});
