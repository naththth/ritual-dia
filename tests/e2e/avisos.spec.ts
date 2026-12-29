import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { medirEncaixe } from './fixtures/encaixe';

// Aviso de versão nova pelo caminho real: o sw.js do build muda duas vezes com o app aberto.
// Por mexer no build, este arquivo não pode rodar junto com os outros (a configuração já usa um worker só).
const SW = 'dist/sw.js';
const TAMANHOS: [number, number][] = [[320, 568], [360, 704], [393, 852], [430, 932], [768, 1024], [844, 390], [1280, 800]];

async function entrar(page: Page) {
  await page.goto('./');
  await page.getByTestId('start-local').click();
  await page.getByTestId('file-input').setInputFiles('tests/e2e/fixtures/sample.json');
  await page.getByTestId('do-import').click();
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((r) => { const q = indexedDB.open('ritual'); q.onsuccess = () => r(q.result); });
    const st = db.transaction('records', 'readwrite').objectStore('records');
    const g = st.get('settings'); await new Promise((r) => { g.onsuccess = r; });
    await new Promise((r) => { st.put({ ...g.result, onboarded: true, reviewDone: true, callMe: 'Alex' }).onsuccess = r; });
  });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto('./#/'); await page.reload();
  await expect(page.locator('.topbar').first()).toBeVisible();
}

const cruza = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

test('versão nova: um aviso só, sem cobrir nada, em qualquer tamanho', async ({ page }) => {
  const original = fs.readFileSync(SW, 'utf8');
  try {
    await entrar(page);
    for (const n of [1, 2]) {
      fs.writeFileSync(SW, `${original}\n// versão de teste ${n}`);
      await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r!.update(); });
      await expect(page.getByTestId('aviso-fixo')).toBeVisible();
      await page.waitForTimeout(1200);
    }
    await expect(page.getByText('Versão nova da Rittu pronta')).toHaveCount(1);
    for (const [width, height] of TAMANHOS) {
      await page.setViewportSize({ width, height });
      for (const rota of ['#/', '#/treino', '#/alimentacao/refeicao?m=almoco', '#/ajustes']) {
        await page.evaluate((h) => { location.hash = h; }, rota);
        await page.waitForTimeout(350);
        await page.evaluate(() => scrollTo(0, 0));
        if (process.env.SHOTS) await page.screenshot({ path: `/home/claude/shots/aviso-${width}-${rota.replace(/[^a-z]+/gi, '_')}.png` });
        const r = await page.evaluate(() => {
          const c = (s: string) => document.querySelector(s)?.getBoundingClientRect().toJSON();
          const a = document.querySelector('[data-testid=aviso-fixo]')!;
          return { aviso: c('[data-testid=aviso-fixo]'), depois: a.nextElementSibling!.getBoundingClientRect().toJSON(), menu: c('.bottombar'), preso: getComputedStyle(a).position };
        });
        expect(r.preso, 'o aviso ocupa lugar na página').toBe('static');
        expect(cruza(r.aviso, r.depois), `${width} ${rota}: aviso sobre a tela`).toBe(false);
        if (r.menu?.height) expect(cruza(r.aviso, r.menu), `${width} ${rota}: aviso sobre o menu`).toBe(false);
        expect(await medirEncaixe(page), `${width} ${rota}`).toEqual([]);
      }
    }
    // O ritual guiado não é interrompido; ao sair, o aviso volta.
    await page.evaluate(() => { location.hash = '#/ritual/pm'; });
    await expect(page.getByTestId('ritual-pm')).toBeVisible();
    await expect(page.getByTestId('aviso-fixo')).toBeHidden();
    await page.evaluate(() => { location.hash = '#/'; });
    await expect(page.getByTestId('aviso-fixo')).toBeVisible();
    await page.getByRole('button', { name: 'Fechar aviso' }).click();
    await expect(page.getByTestId('aviso-fixo')).toHaveCount(0);
  } finally { fs.writeFileSync(SW, original); }
});

/** O aviso passageiro não encosta em nada do que está preso no pé da tela. */
async function livreDoPe(page: Page, onde: string, avisar: () => Promise<void>) {
  for (const [width, height] of TAMANHOS) {
    await page.setViewportSize({ width, height });
    await avisar();
    await expect(page.locator('.toast').first()).toBeVisible();
    await page.waitForTimeout(400); // a medida se refaz a cada 250 ms
    if (process.env.SHOTS) await page.screenshot({ path: `/home/claude/shots/passageiro-${onde}-${width}.png` });
    const r = await page.evaluate(() => ({
      aviso: document.querySelector('.toast')?.getBoundingClientRect().toJSON(), alto: innerHeight,
      pe: ['.bottombar', '.bh-c', '.save-bar'].map((s) => document.querySelector(s)?.getBoundingClientRect().toJSON()).filter((b) => b?.height)
    }));
    expect(r.aviso, `${onde} ${width}: aviso na tela`).toBeTruthy();
    expect(r.aviso.bottom).toBeLessThanOrEqual(r.alto);
    for (const b of r.pe) expect(cruza(r.aviso, b), `${onde} ${width}: aviso sobre o pé da tela`).toBe(false);
  }
}

test('aviso passageiro fica acima do menu', async ({ page }) => {
  await entrar(page);
  await page.evaluate(() => { location.hash = '#/pauta/ajustes'; });
  await expect(page.getByTestId('pauta-settings')).toBeVisible();
  const nao = page.locator('[data-testid^="lente-"]:not([data-testid="lente-nova"])').getByRole('tab', { name: 'Não' });
  // Tentar desligar o último tema avisa na hora; repetir o toque avisa de novo.
  await livreDoPe(page, 'menu', async () => { for (let i = 0, n = await nao.count(); i < n; i++) if ((await nao.nth(i).getAttribute('aria-selected')) !== 'true') await nao.nth(i).click(); });
});

test('aviso passageiro fica acima da barra da refeição', async ({ page }) => {
  await entrar(page);
  await page.evaluate(() => { location.hash = '#/alimentacao/refeicao?m=almoco'; });
  await expect(page.locator('.save-bar')).toBeVisible();
  await livreDoPe(page, 'refeicao', async () => {
    await page.getByRole('button', { name: 'Copiar do dia anterior' }).click();
    await page.getByRole('button', { name: 'Copiar', exact: true }).click();
  });
});
