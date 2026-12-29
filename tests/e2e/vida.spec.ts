import { test, expect, type Page } from '@playwright/test';
// O anel do dia, as cenas da entrada e o acabamento: o que se preenche responde na hora, e nada rola para o lado.
async function entrar(page: Page) { await page.clock.setFixedTime(new Date('2026-12-21T10:00:00-03:00')); await page.goto('./'); await page.getByTestId('start-novo').click(); }
async function abrir(page: Page, mods: string[]) {
  await entrar(page);
  await page.getByTestId('wz-nome').fill('Alex'); await page.getByTestId('wz-aceite').check();
  await expect(page.locator('.cena-fala')).toHaveText('Oi, Alex');
  await page.getByTestId('wz-seguir').click();
  for (const m of mods) await page.getByTestId(`md-${m}`).click();
}
/** Quantos px o conteúdo passa da borda da tela (desenhos de fundo e listas que rolam ficam de fora). */
const larguraDoConteudo = (page: Page) => page.evaluate(() => {
  let sobra = 0;
  for (const el of Array.from(document.querySelectorAll('button, h1, h2, h3, p, input, textarea, label, .cena, .block'))) {
    if (el.closest('.chips.scroll, .ind-tabs, .sr-only, [aria-hidden=true]')) continue;
    const r = el.getBoundingClientRect(); if (r.width && r.height) sobra = Math.max(sobra, r.right - innerWidth, -r.left, el instanceof HTMLButtonElement ? el.scrollWidth - el.clientWidth - 1 : 0);
  }
  return Math.max(0, Math.round(sobra));
});

test('cena da entrada acompanha a resposta e o anel do dia enche ao registrar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await abrir(page, ['treino', 'dieta', 'mente']);
  await expect(page.locator('.cena-n')).toHaveText('3');
  expect(await page.locator('.cena .anel-c.on').count()).toBe(3);
  for (let i = 0; i < 12; i++) {
    const passo = await page.getByTestId('wizard').getAttribute('data-passo');
    await page.waitForTimeout(500);
    expect(await larguraDoConteudo(page), `rolagem lateral em ${passo}`).toBe(0);
    // O rótulo da área fica acima do desenho, mesmo quebrado em duas linhas.
    const [rotulo, desenho] = await Promise.all(['.cena .wz-dim', '.cena-d'].map(async (s) => (await page.locator(s).boundingBox())!));
    expect(rotulo.y + rotulo.height, `rótulo sobre o desenho em ${passo}`).toBeLessThanOrEqual(desenho.y);
    if (passo === 'corpo') { await page.getByLabel('Altura').fill('180'); await page.getByLabel('Peso').fill('75,5'); }
    if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `/home/claude/shots/v-${String(i).padStart(2, '0')}-${passo}.png` }); }
    if (passo === 'dieta') { await page.getByRole('radio', { name: '5', exact: true }).click(); await expect(page.locator('.cena .brota')).toHaveCount(5); }
    await page.getByTestId('wz-seguir').click();
    if (passo === 'pronto') break;
    await expect(page.getByTestId('wizard')).not.toHaveAttribute('data-passo', passo!);
  }
  const anel = page.getByTestId('anel-dia');
  await expect(anel).toHaveAccessibleName(/0 de 2 áreas registradas\. Falta Dieta, Mente/);
  expect(await larguraDoConteudo(page)).toBe(0);
  // Dia futuro não tem o que registrar: o anel some.
  await page.getByRole('button', { name: /22/ }).first().click();
  await expect(anel).toHaveCount(0);
  await page.getByRole('button', { name: /21/ }).first().click();
  await expect(anel).toBeVisible();
  await page.goto('./#/mente/checkin');
  await page.getByTestId('g-mente-4').click();
  await page.getByTestId('checkin-save').click();
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await expect(anel).toHaveAccessibleName(/1 de 2 áreas registradas\. Falta Dieta/);
  await anel.click();
  await expect(page.locator('.sheet')).toBeVisible();
});

test('esporte escolhido na entrada aparece primeiro ao registrar treino', async ({ page }) => {
  await abrir(page, ['treino']);
  while ((await page.getByTestId('wizard').getAttribute('data-passo')) !== 'treino') { const antes = await page.getByTestId('wizard').getAttribute('data-passo'); await page.getByTestId('wz-seguir').click(); await expect(page.getByTestId('wizard')).not.toHaveAttribute('data-passo', antes!); }
  await page.getByTestId('esporte-busca').fill('bjj');
  await page.keyboard.press('Enter');
  await expect(page.locator('.esp-tag')).toHaveText(['Jiu-jitsu']);
  for (let i = 0; i < 6 && await page.getByTestId('wizard').count(); i++) { const p = await page.getByTestId('wizard').getAttribute('data-passo'); await page.getByTestId('wz-seguir').click(); if (p === 'pronto') break; await expect(page.getByTestId('wizard')).not.toHaveAttribute('data-passo', p!); }
  await expect(page.getByTestId('day-screen')).toBeVisible();
  await page.goto('./#/treino/registrar'); await page.getByTestId('workout-new').click();
  await expect(page.getByTestId('workout-form').locator('.chips').first().locator('.chip').first()).toHaveText('Jiu-jitsu');
  await page.goto('./#/perfil?s=treino');
  await expect(page.locator('.esp-tag')).toHaveText(['Jiu-jitsu']);
});

test('foco visível no campo e prévia do link', async ({ page }) => {
  await entrar(page);
  await page.getByTestId('wz-nome').focus();
  await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  expect(await page.getByTestId('wz-nome').evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
  const img = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect((await page.request.get(`./icons/${img!.split('/').pop()}`)).status()).toBe(200);
});
