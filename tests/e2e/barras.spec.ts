import { expect, test } from '@playwright/test';

// A barra de notificações do celular tem de ser da cor da barra de baixo do app, em toda paleta e tema.
const hex = (c: string) => {
  const srgb = c.startsWith('color(');
  return (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((n) => Math.round(Number(n) * (srgb ? 255 : 1)));
};
for (const paleta of ['terra', 'mar', 'mata', 'ameixa', 'grafite']) for (const tema of ['claro', 'escuro']) {
  test(`barra do celular na cor do app: ${paleta}, ${tema}`, async ({ page }) => {
    await page.addInitScript(([p, t]) => { localStorage.setItem('paleta', p); localStorage.setItem('tema', t); }, [paleta, tema]);
    await page.goto('./');
    await expect(page.locator('#root > *').first()).toBeVisible();
    const { meta, barra } = await page.evaluate(() => {
      const n = document.createElement('nav'); n.className = 'bottombar'; document.body.append(n);
      const d = document.createElement('i'); d.style.color = document.querySelector('meta[name="theme-color"]')!.getAttribute('content')!; document.body.append(d);
      return { meta: getComputedStyle(d).color, barra: getComputedStyle(n).backgroundColor };
    });
    const a = hex(meta), b = hex(barra);
    a.forEach((v, i) => expect(Math.abs(v - b[i]), `${meta} x ${barra}`).toBeLessThanOrEqual(1));
    // A barra de botões do Android tem a cor do manifesto e não muda com o tema: na Vinho, o menu emenda com ela no claro e no escuro.
    if (paleta === 'terra') expect(b).toEqual([0x3D, 0x13, 0x0D]);
  });
}
test('manifesto: a barra de botões usa o vinho do app', async ({ request }) => {
  const m = await (await request.get('manifest.webmanifest')).json();
  expect(m.theme_color).toBe('#3D130D');
  expect(m.background_color).toBe('#F5EFEA');
});
