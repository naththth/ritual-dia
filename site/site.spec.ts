import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const vigiar = (page: Page) => { const e: string[] = []; page.on('pageerror', (x) => e.push(x.message)); page.on('console', (m) => m.type() === 'error' && e.push(m.text())); return e; };

for (const [w, h] of [[320, 568], [360, 740], [390, 844], [768, 1024], [844, 390], [1024, 700], [1440, 900], [1920, 1080]]) test(`cabe em ${w} x ${h}`, async ({ page }) => {
  const erros = vigiar(page); await page.setViewportSize({ width: w, height: h });
  for (const u of ['./', './entrar/', './404.html']) {
    await page.goto(u); await page.waitForTimeout(300);
    const passo = page.locator('.horas button');
    const medir = () => page.evaluate(() => { const o: string[] = []; if (document.documentElement.scrollWidth > innerWidth) o.push('rola para o lado'); for (const e of document.querySelectorAll<HTMLElement>('h1 .agora, h2, h3, p, li, a, button, summary, input, label')) { if (e.closest('[aria-hidden=true], .so-leitor, .pote, .avisos .pilha') || e.matches('.so-leitor, .pular')) continue; const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (s.visibility === 'hidden' || !r.width) continue; if (r.right > innerWidth + 1 || r.left < -1) o.push(`${e.tagName} ${e.textContent!.slice(0, 40)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return o; });
    expect(await medir()).toEqual([]);
    if (u === './') for (let i = 0; i < 5; i++) { // no palco preso à rolagem, o texto de cada hora precisa caber inteiro
      await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; }); await page.evaluate((i) => { const r = document.querySelector('#dia')!.getBoundingClientRect(); scrollTo(0, scrollY + r.top + (r.height - innerHeight) * (i + .5) / 5); }, i);
      await expect(passo.nth(i)).toHaveAttribute('aria-current', 'true');
      const [t, f] = await Promise.all([page.locator('.dia-t article.on').boundingBox(), page.locator('.dia .fone').boundingBox()]);
      expect(t!.y).toBeGreaterThan(60); expect(t!.y + t!.height).toBeLessThan(h); if (w < 900) expect(t!.y + t!.height).toBeLessThanOrEqual(f!.y + 1);
    }
  }
  expect(erros.filter((e) => !/404/.test(e))).toEqual([]);
});

test('pedir convite: avisa o que falta, corrige o Gmail e confirma', async ({ page }) => {
  let corpo: any; await page.route('**/rest/v1/rpc/pedir_convite', (r) => { corpo = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
  await page.goto('./#convite'); const enviar = page.locator('#pedido [type=submit]');
  await enviar.click(); await expect(page.locator('#email-e')).toContainText('Escreva'); await expect(page.locator('#contato-e')).toBeVisible(); await expect(page.locator('#email')).toBeFocused();
  await page.locator('#email').fill('alex@gmial.com'); await page.locator('#indicado').focus(); await page.getByRole('button', { name: 'Era alex@gmail.com?' }).click(); await expect(page.locator('#email')).toHaveValue('alex@gmail.com');
  await page.locator('.chip', { hasText: 'treino' }).click(); await page.locator('.chip', { hasText: 'cuidados' }).click(); await page.locator('#indicado').fill(' Bia '); await page.locator('[name=contato]').check(); await enviar.click();
  await expect(page.locator('#feito')).toContainText('alex@gmail.com');
  expect(corpo).toEqual({ p_email: 'alex@gmail.com', p_areas: ['treino', 'pele'], p_indicado: 'Bia', p_contato: true });
});
test('pedir convite: falha não apaga o que foi preenchido', async ({ page }) => {
  await page.route('**/rest/v1/rpc/pedir_convite', (r) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'Muitos pedidos deste lugar hoje.' } }));
  await page.goto('./#convite'); await page.locator('#email').fill('alex@exemplo.com'); await page.locator('[name=contato]').check(); await page.locator('#pedido [type=submit]').click();
  await expect(page.locator('#geral-e')).toHaveText('Muitos pedidos deste lugar hoje.'); await expect(page.locator('#email')).toHaveValue('alex@exemplo.com'); await expect(page.locator('#pedido [type=submit]')).toBeEnabled();
});
test('menu, áreas, tom, cores e pausa', async ({ page }) => {
  await page.goto('./'); await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.keyboard.press('Escape'); await expect(page.locator('#menu')).toBeHidden();
  await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.locator('#menu').getByText('áreas').click(); await expect(page.locator('#menu')).toBeHidden();
  await page.getByRole('tab', { name: 'treino' }).focus(); await page.keyboard.press('ArrowRight'); await expect(page.getByRole('tab', { name: 'dieta' })).toBeFocused(); await expect(page.locator('#area-dieta')).toBeVisible(); await expect(page.locator('#area-treino')).toBeHidden();
  await page.getByRole('button', { name: 'acolhedora' }).click(); await expect(page.locator('.fala')).toContainText('A noite foi curta');
  await page.getByRole('button', { name: 'mar', exact: true }).click(); await expect(page.locator('[data-tela=mar]')).toHaveClass('on');
  await expect(page.locator('#hoje')).toBeVisible(); await page.getByRole('button', { name: 'Pausar movimento' }).click(); await expect(page.locator('#hoje')).toBeHidden(); expect(await page.evaluate(() => Array.from(document.querySelectorAll('video')).every((v) => v.paused))).toBe(true);
});
test('a fase do lançamento muda sozinha', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-18T07:59:00-03:00')); await page.goto('./'); await expect(page.getByText('Abre em 18 de janeiro, por convite.')).toBeVisible();
  await page.clock.setFixedTime(new Date('2027-01-18T08:01:00-03:00')); await page.reload(); await expect(page.getByText('Aberto por convite.')).toBeVisible();
});
test('acessibilidade, com e sem movimento, e links que existem', async ({ page, request }) => {
  for (const m of ['reduce', 'no-preference'] as const) for (const u of ['./', './entrar/']) {
    await page.emulateMedia({ reducedMotion: m }); await page.goto(u); await page.waitForTimeout(2600);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${m} ${u} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  }
  await page.goto('./'); const urls = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], img[src], video')].flatMap((e) => [e.getAttribute('href'), e.getAttribute('src'), e.dataset.src, e.getAttribute('poster')]).filter((x): x is string => !!x && !/^(http|#)/.test(x)));
  for (const u of new Set(urls)) expect((await request.get(u)).status(), u).toBe(200);
  for (const a of await page.locator('a[href^="#"]').evaluateAll((l) => l.map((x) => x.getAttribute('href')!))) await expect(page.locator(a)).toHaveCount(1);
});
