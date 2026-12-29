import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
// O que muda de um aparelho para outro. Roda no Chrome (suíte normal) e no motor do Safari (npm run e2e:iphone).

async function entrar(page: Page) {
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles(path.resolve('tests/e2e/fixtures/sample.json'));
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const st = db.transaction('records', 'readwrite').objectStore('records'), g = st.get('settings');
    await new Promise((r) => { g.onsuccess = r; });
    await new Promise((r) => { st.put({ ...g.result, onboarded: true, reviewDone: true, callMe: 'Alex' }).onsuccess = r; });
  });
}

test('tocar num campo de número seleciona o valor: o que se digita entra no lugar', async ({ page }) => {
  await entrar(page);
  await page.goto('./#/ajustes'); await page.reload();
  await page.getByText('Lembretes e horários').click();
  const campo = page.getByTestId('reminders').locator('input[type=tel]').first();
  await expect(campo).toHaveValue(/\d\d:\d\d/);
  await campo.click();
  await page.waitForTimeout(80);
  expect(await campo.evaluate((e: HTMLInputElement) => [e.selectionStart, e.selectionEnd])).toEqual([0, 5]);
  await page.keyboard.press('Backspace');
  await expect(campo).toHaveValue('');
});

test('lista suspensa com o desenho do app, e nenhum campo que faça o iPhone dar zoom', async ({ page }) => {
  await entrar(page);
  await page.goto('./#/listas'); await page.reload();
  const sel = page.getByLabel('Situação');
  expect(await sel.evaluate((e) => getComputedStyle(e).appearance)).toBe('none');
  for (const r of ['#/listas', '#/peso', '#/ajustes', '#/mente/checkin', '#/perfil', '#/alimentacao/alimentos']) {
    await page.goto('./' + r); await page.waitForTimeout(400);
    const menores = await page.evaluate(() => Array.from(document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea')).filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.tagName} ${e.getAttribute('aria-label')}`));
    expect(menores, r).toEqual([]);
  }
});

test('ícone da Tela de Início do iPhone: 180 px e sem transparência', async ({ page }) => {
  await page.goto('./');
  const r = await page.evaluate(async () => {
    const im = new Image(); im.src = document.querySelector<HTMLLinkElement>('link[rel=apple-touch-icon]')!.href; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d')!; x.drawImage(im, 0, 0);
    return { w: im.width, canto: x.getImageData(0, 0, 1, 1).data[3] };
  });
  expect(r).toEqual({ w: 180, canto: 255 });
});

test.describe('com mouse', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1280, height: 800 } });
  test('Outro dia abre o calendário em qualquer ponto do botão', async ({ page }) => {
    await page.addInitScript(() => { (window as any).__abriu = 0; HTMLInputElement.prototype.showPicker = function () { (window as any).__abriu++; }; });
    await entrar(page);
    await page.goto('./#/listas'); await page.reload();
    await page.getByText('Arrumar').first().click();
    await page.getByLabel('Escolher outro dia').click({ position: { x: 14, y: 12 } });
    expect(await page.evaluate(() => (window as any).__abriu)).toBe(1);
  });
});

test('código de barras: a câmera lê o produto mesmo sem leitor no navegador (iPhone)', async ({ page }) => {
  // Câmera de mentira: um EAN-13 fictício desenhado, levemente torto.
  await page.addInitScript(() => {
    delete (window as any).BarcodeDetector;
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const R = (d: number) => L[d].replace(/./g, (b) => (b === '1' ? '0' : '1')), G = (d: number) => R(d).split('').reverse().join('');
    const n = '7891000100103'.split('').map(Number), pares = 'LGLGLG';
    const barras = `101${n.slice(1, 7).map((d, i) => (pares[i] === 'L' ? L[d] : G(d))).join('')}01010${n.slice(7).map(R).join('')}101`;
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d')!;
    const pinta = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#999'; x.fillRect(0, 0, 640, 480); x.translate(320, 240); x.rotate(0.05); x.fillStyle = '#eee'; x.fillRect(-230, -100, 460, 200); x.fillStyle = '#222'; [...barras].forEach((b, i) => { if (b === '1') x.fillRect(-190 + i * 4, -80, 4, 160); }); };
    pinta(); setInterval(pinta, 60);
    const md = navigator.mediaDevices ?? {}; md.getUserMedia = async () => (c as any).captureStream(15);
    Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true });
  });
  let pedido = '';
  await page.route(/openfoodfacts/, (r) => { pedido = r.request().url(); return r.fulfill({ json: { status: 1, product: { product_name: 'Produto de teste', nutriments: { 'energy-kcal_100g': 100 } } } }); });
  await entrar(page);
  await page.goto('./#/alimentacao/refeicao?m=almoco'); await page.reload();
  await page.locator('[data-testid=barcode-tile], [data-testid=barcode-open]').first().click();
  await expect.poll(() => pedido, { timeout: 15000 }).toContain('7891000100103');
  await expect(page.getByTestId('barcode-sheet')).toHaveCount(0);
});
