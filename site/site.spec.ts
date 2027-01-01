import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const PAGINAS = ['./', './como-funciona/', './areas/', './ia/', './planos/', './duvidas/', './convite/', './assinar/'];
// Os testes rodam com os pedidos já abertos; o de antes da abertura muda o relógio.
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2027-02-20T10:00:00-03:00')); });
const vigiar = (page: Page) => { const e: string[] = []; page.on('pageerror', (x) => e.push(x.message)); page.on('console', (m) => m.type() === 'error' && e.push(m.text())); return e; };

for (const [w, h] of [[320, 568], [360, 740], [390, 844], [768, 1024], [844, 390], [1024, 700], [1366, 768], [1440, 900], [1920, 1080]]) test(`cabe em ${w} x ${h}`, async ({ page }) => {
  test.setTimeout(120_000); const erros = vigiar(page); await page.setViewportSize({ width: w, height: h });
  for (const u of [...PAGINAS, './404.html']) {
    await page.goto(u); await page.waitForTimeout(250);
    const medir = () => page.evaluate(() => { const o: string[] = []; if (document.documentElement.scrollWidth > innerWidth) o.push('rola para o lado'); for (const e of document.querySelectorAll<HTMLElement>('h1, h2, h3, p, li, a, button, summary, input, label')) { if (e.closest('[aria-hidden=true], .so-leitor, .pote, .abas') || e.matches('.so-leitor, .pular')) continue; const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (s.visibility === 'hidden' || !r.width) continue; if (r.right > innerWidth + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 2 && s.display !== 'inline') o.push(`${e.tagName} ${e.textContent!.slice(0, 40)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return o; });
    expect(await medir(), u).toEqual([]);
    if (u.includes('como')) for (let i = 0; i < 5; i++) { await page.locator('.horas button').nth(i).click(); expect(await medir(), `hora ${i}`).toEqual([]); }
    if (u.includes('areas')) for (const b of await page.getByRole('tab').all()) { await b.click(); expect(await medir()).toEqual([]); }
    // Nada de rolagem sem fim: no computador, no máximo três telas e meia de 900 px; o título e o que fazer aparecem de cara.
    const alt = await page.evaluate(() => document.documentElement.scrollHeight); if (w >= 1366) expect(alt, u).toBeLessThan(3.6 * Math.max(h, 768)); if (w >= 360 && w < 700) expect(alt, u).toBeLessThan(3400);
    if (h >= 700) { const b = (await page.locator('h1:visible, .passo:visible h2').first().boundingBox())!; await page.evaluate(() => scrollTo(0, 0)); expect(b.y + b.height).toBeLessThan(h); }
  }
  expect(erros.filter((e) => !/404/.test(e))).toEqual([]);
});

test('no computador, a primeira tela de cada página mostra o essencial inteiro', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  for (const [u, alvos] of [['./', ['.abre h1', '.abre .acoes', '.abre .fone']], ['./como-funciona/', ['.horas', '.passo h2', '.dia .fone']], ['./areas/', ['h1', '.abas', '.area h3', '.area ul']], ['./ia/', ['h1', '.tons', '.fala', '.tres']], ['./planos/', ['h1', '.ciclos', '.compara thead']], ['./convite/', ['h1', '#email', '#pedido [type=submit]']]] as const) {
    await page.goto(u); await page.waitForTimeout(700);
    for (const a of alvos) { const b = (await page.locator(a + ':visible').first().boundingBox())!; expect(b.y, `${u} ${a}`).toBeGreaterThan(60); expect(b.y + b.height, `${u} ${a}`).toBeLessThanOrEqual(768); }
  }
});
test('menu: todas as páginas a um toque, no computador e no celular', async ({ page }) => {
  await page.goto('./'); await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.keyboard.press('Escape'); await expect(page.locator('#menu')).toBeHidden();
  await page.getByRole('button', { name: 'Abrir o menu' }).click(); await page.locator('#menu').getByText('planos').click(); await expect(page).toHaveURL(/planos\/$/); await expect(page.locator('#menu [aria-current=page]')).toHaveText('planos');
  await page.setViewportSize({ width: 1366, height: 768 });
  for (const [n, u] of [['Como funciona', 'como-funciona'], ['Áreas', 'areas'], ['IA', 'ia'], ['Planos', 'planos'], ['Dúvidas', 'duvidas']]) { await page.locator('.topo-n').getByText(n, { exact: true }).click(); await expect(page).toHaveURL(new RegExp(`/${u}/$`)); await expect(page.locator('.topo-n [aria-current=page]')).toHaveText(n); }
  await page.locator('.topo').getByText('Pedir convite').click(); await expect(page.locator('#email')).toBeVisible(); await expect(page.locator('.topo').getByText('Entrar', { exact: true })).toHaveAttribute('href', 'https://app.rittuapp.com.br/'); await page.request.get(new URL('../entrar/', page.url()).href).then(async (r) => expect(await r.text()).toContain('url=https://app.rittuapp.com.br/'));
});
test('áreas têm endereço próprio, e as horas passam sozinhas até o primeiro toque', async ({ page }) => {
  await page.goto('./areas/#leitura'); await expect(page.locator('#area-leitura')).toBeVisible();
  await page.getByRole('tab', { name: 'leitura' }).focus(); await page.keyboard.press('ArrowLeft'); await expect(page.locator('#area-carreira')).toBeVisible(); await expect(page).toHaveURL(/#carreira$/); await expect(page.locator('#area-leitura')).toBeHidden();
  await page.getByRole('button', { name: 'mar', exact: true }).click(); await expect(page.locator('[data-tela=mar]')).toHaveClass('on');
  await page.goto('./como-funciona/'); await expect(page.locator('.dia')).toHaveAttribute('data-passo', '1', { timeout: 9000 });
  await page.getByRole('tab', { name: /22h/ }).click(); await expect(page.getByText('fecha à noite.')).toBeVisible(); await page.waitForTimeout(7000); await expect(page.locator('.dia')).toHaveAttribute('data-passo', '3');
});
test('início: os avisos se movem; pausar para tudo e vale na página seguinte', async ({ page }) => {
  await page.goto('./'); await page.waitForTimeout(400); expect(await page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect).target?.classList.contains('aviso')).length)).toBeGreaterThan(5);
  await page.getByRole('button', { name: 'Pausar movimento' }).click(); expect(await page.evaluate(() => document.getAnimations().length)).toBe(0); await expect(page.locator('#hoje')).toBeHidden();
  await page.goto('./ia/'); await expect(page.getByRole('button', { name: 'Ligar movimento' })).toBeVisible(); await page.getByRole('button', { name: 'acolhedora' }).click(); await expect(page.locator('.fala')).toContainText('A noite foi curta');
});
test('o rodapé de toda página traz o e-mail de contato', async ({ page }) => {
  for (const u of PAGINAS) {
    await page.goto(u);
    const l = page.locator('footer.fim a.mail');
    await expect(l, u).toHaveAttribute('href', 'mailto:contato@rittuapp.com.br');
    await expect(l, u).toHaveText('contato@rittuapp.com.br');
  }
});

test('o ponto chega ao pingo do nome no fim de cada página', async ({ page }) => {
  for (const u of PAGINAS) { await page.goto(u); await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' })); await page.waitForTimeout(300); const [a, b] = await Promise.all(['#hoje', '.pingo-h'].map((s) => page.locator(s).boundingBox())); expect(Math.abs(a!.x - b!.x), u).toBeLessThan(3); expect(Math.abs(a!.y - b!.y), u).toBeLessThan(3); }
});
test('planos: compara os cinco no computador, troca mensal e anual e, no celular, mostra um por vez', async ({ page }) => {
  await page.goto('./planos/'); const t = page.locator('.compara'); await expect(t.locator('thead th:visible')).toHaveCount(1); await expect(t.locator('thead th:visible')).toContainText('R$ 79,90'); await expect(t.locator('tbody tr').nth(5).locator('td:visible')).toHaveText('Até 60 por mês');
  await page.getByRole('button', { name: 'rito livre' }).click(); await page.getByRole('button', { name: /Anual/ }).click(); await expect(t.locator('thead th:visible')).toContainText('R$ 188,91'); await expect(t.locator('thead th:visible')).toContainText('R$ 2.266,92 por ano', { useInnerText: true }); await expect(t.locator('tbody tr').nth(5).locator('td:visible')).toHaveText('Sem limite');
  await page.setViewportSize({ width: 1366, height: 768 }); await expect(t.locator('thead th:visible')).toHaveCount(5); await expect(t).toContainText('R$ 44,91'); await page.getByRole('button', { name: 'Mensal' }).click(); await expect(t.locator('.pr:visible b')).toHaveText(['Grátis', 'R$ 49,90', 'R$ 79,90', 'R$ 119,90', 'R$ 209,90']);
});
test('pedir convite: avisa o que falta, corrige o Gmail e confirma', async ({ page }) => {
  let corpo: any; await page.route('**/rest/v1/rpc/pedir_convite', (r) => { corpo = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
  await page.goto('./convite/'); const enviar = page.locator('#pedido [type=submit]');
  await enviar.click(); await expect(page.locator('#email-e')).toContainText('Escreva'); await expect(page.locator('#contato-e')).toBeVisible(); await expect(page.locator('#email')).toBeFocused();
  await page.locator('#email').fill('alex@gmial.com'); await page.locator('#indicado').focus(); await page.getByRole('button', { name: 'Era alex@gmail.com?' }).click(); await expect(page.locator('#email')).toHaveValue('alex@gmail.com');
  await page.locator('.chip', { hasText: 'treino' }).click(); await page.locator('.chip', { hasText: 'cuidados' }).click(); await page.locator('#indicado').fill(' Bia '); await page.locator('[name=contato]').check(); await enviar.click();
  await expect(page.locator('#feito')).toContainText('alex@gmail.com');
  expect(corpo).toEqual({ p_email: 'alex@gmail.com', p_areas: ['treino', 'pele'], p_indicado: 'Bia', p_contato: true });
});
test('pedir convite: falha não apaga o que foi preenchido', async ({ page }) => {
  await page.route('**/rest/v1/rpc/pedir_convite', (r) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'Muitos pedidos deste lugar hoje.' } }));
  await page.goto('./convite/'); await page.locator('#email').fill('alex@exemplo.com'); await page.locator('[name=contato]').check(); await page.locator('#pedido [type=submit]').click();
  await expect(page.locator('#geral-e')).toHaveText('Muitos pedidos deste lugar hoje.'); await expect(page.locator('#email')).toHaveValue('alex@exemplo.com'); await expect(page.locator('#pedido [type=submit]')).toBeEnabled();
});
test('a fase do lançamento muda sozinha', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-15T07:59:00-03:00')); await page.goto('./'); await expect(page.getByText('Abre em 15 de fevereiro, por convite.')).toBeVisible();
  await page.clock.setFixedTime(new Date('2027-02-15T08:01:00-03:00')); await page.reload(); await expect(page.getByText('Aberto por convite.')).toBeVisible();
});
test('acessibilidade, com e sem movimento, e links que existem', async ({ page, request }) => {
  test.setTimeout(180_000); const urls = new Set<string>();
  for (const [w, h] of [[390, 844], [1366, 768]]) for (const m of ['reduce', 'no-preference'] as const) for (const u of PAGINAS) {
    await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ reducedMotion: m }); await page.goto(u); await page.waitForTimeout(700);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${w} ${m} ${u} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    for (const x of await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a[href], img[src], video')].flatMap((e) => [(e as HTMLAnchorElement).href, (e as HTMLImageElement).currentSrc, e.dataset.src && new URL(e.dataset.src, location.href).href, (e as HTMLVideoElement).poster]).filter((x): x is string => !!x && x.startsWith(location.origin)))) urls.add(x.split('#')[0]);
  }
  for (const u of urls) expect((await request.get(u)).status(), u).toBe(200);
});

test('planos sem script: os dois preços aparecem e a tabela rola para o lado sem espremer', async ({ browser, baseURL }) => {
  const c = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 }, baseURL }); const page = await c.newPage(); await page.goto('./planos/');
  await expect(page.locator('.pr.anual small', { hasText: '862,92' })).toContainText('R$ 862,92 por ano', { useInnerText: true }); await expect(page.locator('.pr.mensal b', { hasText: 'R$ 79,90' })).toBeVisible(); await expect(page.locator('.ciclos')).toBeHidden();
  expect((await page.locator('.compara').boundingBox())!.width).toBeGreaterThan(800); await c.close();
});

test('contratação: o valor tocado abre o plano e o ciclo certos, e a venda fechada leva ao convite', async ({ page }) => {
  await page.goto('./planos/'); await page.getByRole('button', { name: 'Anual (desc. 10%)' }).click(); await expect(page.getByText('10% a menos por 12 meses')).toBeVisible();
  await page.locator('a.pr:visible').click(); await expect(page).toHaveURL(/assinar\/\?plano=ia&ciclo=anual/);
  const c = page.locator('.contrato:visible'); await expect(c).toHaveCount(1); await expect(c.locator('.anual .valor b')).toHaveText('R$ 862,92', { useInnerText: true }); await expect(page.locator('body')).not.toContainText(/nbsp|RR\$/); await expect(c).toContainText('R$ 95,88 a menos'); await expect(c).toContainText('R$ 690,34 no primeiro ano', { useInnerText: true }); await expect(c).toContainText('até completar o ano pago');
  await page.getByRole('button', { name: 'rotina' }).click(); await page.getByRole('button', { name: 'Mensal' }).click(); await expect(c).toContainText('R$ 49,90'); await expect(c).toContainText('até o fim do mês pago');
  await page.locator('.caixa').getByRole('link', { name: 'Pedir convite' }).click(); await expect(page.locator('#email')).toBeVisible();
});

test('planos no computador: nome, valor e botão das cinco colunas ficam na mesma altura, no mensal e no anual', async ({ page }) => {
  for (const width of [900, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto('./planos/');
    for (const ciclo of ['Mensal', 'Anual (desc. 10%)']) {
      await page.getByRole('button', { name: ciclo }).click();
      for (const alvo of ['.pl-n', '.pl-f', '.pr b', '.pr .per', '.pr .ir']) {
        const y = await page.locator(`.compara ${alvo}:visible`).evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect(y, `${width} ${ciclo} ${alvo}`).toHaveLength(5); expect(Math.max(...y) - Math.min(...y), `${width} ${ciclo} ${alvo}`).toBeLessThanOrEqual(1);
      }
      const x = await page.locator('.compara tr:first-child').evaluateAll((trs) => trs.map((t) => Math.round(t.children[3].getBoundingClientRect().left))); expect(Math.abs(x[0] - x[1])).toBeLessThanOrEqual(1);
    }
  }
});
test('dúvidas: abrir uma pergunta não move o título, e o ponto continua no fim da frase', async ({ page }) => {
  await page.setViewportSize({ width: 1456, height: 1060 }); await page.goto('./duvidas/'); await page.waitForTimeout(600);
  const topo = () => page.locator('h1').evaluate((e) => Math.round(e.getBoundingClientRect().top)), antes = await topo();
  for (let i = 0; i < await page.locator('.duvidas summary').count(); i++) {
    await page.locator('.duvidas summary').nth(i).click(); expect(await topo()).toBe(antes);
    await expect.poll(() => page.evaluate(() => { const c = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [a, b] = [c('#hoje'), c('h1 [data-hoje]')]; return Math.hypot(a[0] - b[0], a[1] - b[1]); })).toBeLessThan(2);
  }
});

test('antes de 15/02, 8h: o convite mostra a data no lugar do formulário, que abre na hora', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-02-15T07:59:00-03:00')); await page.goto('./convite/');
  await expect(page.getByText('15 de fevereiro', { exact: true })).toBeVisible(); await expect(page.locator('#pedido')).toBeHidden(); await expect(page.locator('h1')).toHaveText('peça o seu convite dia 15.');
  for (const width of [320, 390, 1024, 1440]) { await page.setViewportSize({ width, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll<HTMLElement>('.espera *')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline')), String(width)).toBe(true); }
  const ics = await page.request.get(new URL((await page.getByRole('link', { name: 'Colocar na agenda' }).getAttribute('href'))!, page.url()).href); expect(await ics.text()).toContain('DTSTART:20270215T110000Z');
  await page.clock.setFixedTime(new Date('2027-02-15T08:00:01-03:00')); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#email')).toBeVisible(); await expect(page.locator('.espera')).toBeHidden();
});

test('depois de 14/03, os 10% do anual somem sozinhos do site', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-15T00:00:01-03:00'));
  await page.goto('./planos/'); await page.locator('.ciclos').getByRole('button', { name: 'Anual' }).click(); const v = page.locator('.compara a.pr:visible'); await expect(v).toContainText('R$ 958,80 por ano', { useInnerText: true }); expect(await page.locator('main').innerText()).not.toMatch(/14 de março|10%/);
  await v.click(); await page.waitForURL(/assinar/); await expect(page.locator('.contrato:visible')).toContainText('R$ 767,04'); expect(await page.locator('main').innerText()).not.toMatch(/14 de março|10%/);
  await page.goto('./duvidas/'); await page.getByText('Quanto custa?').click(); expect(await page.locator('main').innerText()).not.toMatch(/14 de março|10%/);
});
test('página aberta na noite de 14/03 troca o preço do anual sozinha', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-14T23:59:50-03:00') }); await page.goto('./planos/'); await page.locator('.ciclos').getByRole('button', { name: 'Anual' }).click();
  const v = page.locator('.compara a.pr:visible'); await expect(v).toContainText('R$ 862,92 por ano', { useInnerText: true }); await page.clock.runFor(15_000); await expect(v).toContainText('R$ 958,80 por ano', { useInnerText: true });
});

test('dúvidas: reembolso só na última pergunta, e ninguém fala em desistir', async ({ page }) => {
  for (const u of ['./duvidas/', './planos/']) { await page.goto(u); expect(await page.locator('main').textContent()).not.toMatch(/desist/i); }
  await page.goto('./duvidas/');
  const itens = await page.locator('.duvidas details').allTextContents();
  expect(itens.pop()).toMatch(/reembolso.*7 dias/s);
  expect(itens.join(' ')).not.toMatch(/reembols|7 dias/i);
});
